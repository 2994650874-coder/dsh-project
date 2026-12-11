/**
 * Host-integration smoke test: drives index.js through a minimal fake Cordis
 * context to prove the plugin wires up and its entry points cohere, without a
 * real DSH process.
 *
 * Exercises: apply() activation, tool registration gated by project, the
 * auto-recall fold, the background extractor deferral, and the injected summary
 * section — the same surfaces a real harness would touch.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/host.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { installSessionArchiveTracking } from '../src/session-archive.js'

const results = []
async function test(title, fn) {
  try {
    await fn()
    results.push(`PASS  ${title}`)
  } catch (error) {
    results.push(`FAIL  ${title}\n      ${error.message}`)
    process.exitCode = 1
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'dsh-memory-host-'))
process.env.DSH_HOME = tmp

const PROJECT = 'proj-host'
const SESSION_IN = 'session-in'
const SESSION_OUT = 'session-out'

const registered = []
const sections = []
const eventListeners = new Map()
const guards = []

const services = {
  projectRegistry: {
    get: id => id === PROJECT ? { id, name: 'Host' } : undefined,
    list: () => [{ id: PROJECT, name: 'Host' }],
    projectOfSession: (sid) => (sid === SESSION_IN ? { id: PROJECT, name: 'Host' } : undefined),
  },
  agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: 'high' }) },
}

const effectDisposers = []
// Capture disposers so we can close the store before tearing down tmpdir.
const ctx = {
  logger: { info: () => {}, warn: () => {}, error: () => {} },
  effect(fn, _label) {
    const disposer = fn()
    effectDisposers.push(() => { try { typeof disposer === 'function' && disposer() } catch {} })
    return typeof disposer === 'function' ? disposer : () => {}
  },
  get: name => services[name],
  provide: (name, value) => { services[name] = value },
  tools: {
    register(def, opts) {
      registered.push({ def, opts })
      return () => {}
    },
    guard(fn) { guards.push(fn); return () => {} },
  },
  systemPrompt: {
    section: section => { sections.push({ ...section, kind: 'section' }); return () => {} },
    context: context => { sections.push({ ...context, kind: 'context' }); return () => {} },
  },
  llm: { stream() { throw new Error('not called in this smoke test') } },
  on(name, listener) {
    if (!eventListeners.has(name)) eventListeners.set(name, [])
    eventListeners.get(name).push(listener)
    return () => {}
  },
}

const plugin = await import(pathToFileURL(join(import.meta.dirname, '..', 'index.js')).href)
plugin.apply(ctx, { root: join(tmp, 'project-container'), embed: {} })

await test('apply registers three projectMemory_* tools', () => {
  const names = registered.map(entry => entry.def.name).filter(name => name.startsWith('projectMemory_'))
  assert.equal(names.length, 3)
  assert.deepEqual(names.sort(), ['projectMemory_forget', 'projectMemory_recall', 'projectMemory_remember'])
})

await test('every tool is gated by the project when() predicate', () => {
  for (const entry of registered) {
    const when = entry.opts?.when
    assert.equal(typeof when, 'function', `${entry.def.name} has a when predicate`)
    assert.equal(when({ agent: { session: { id: SESSION_IN } } }), true)
    assert.equal(when({ agent: { session: { id: SESSION_OUT } } }), false)
  }
})

await test('an execution guard denies memory tools outside a project', () => {
  const guard = guards[0]
  const denied = guard({ name: 'projectMemory_recall', sessionId: SESSION_OUT, agent: { session: { id: SESSION_OUT } } })
  assert.ok(typeof denied === 'string')
  assert.equal(guard({ name: 'projectMemory_recall', sessionId: SESSION_IN, agent: { session: { id: SESSION_IN } } }), undefined)
  assert.equal(guard({ name: 'bash', sessionId: SESSION_IN, agent: { session: { id: SESSION_IN } } }), undefined)
})

await test('a deleted archived source stays sealed across reload until a real restore', async () => {
  const allows = registered.find(entry => entry.def.name === 'projectMemory_recall').opts.when
  const payload = { agent: { session: { id: SESSION_IN } } }
  const publish = archivedSessionIds => {
    for (const fn of eventListeners.get('domain/changed')) fn({
      domain: 'workspace', table: '', operation: 'put', value: { archivedSessionIds },
    })
  }
  publish([SESSION_IN])
  assert.equal(allows(payload), false)
  publish([])
  assert.equal(allows(payload), false, 'absence from the list alone must not unseal')
  let afterReload
  installSessionArchiveTracking({
    get: name => name === 'workspaceRegistry' ? { archivedSessionIds: [] } : undefined,
    on() {}, effect() {},
  }, { setArchivedSessions(ids) { afterReload = new Set(ids) } }, tmp, {})
  assert.ok(afterReload.has(SESSION_IN), 'the sealed source survives a host reload')

  const restoring = eventListeners.get('workspace/session-unarchiving')[0]
  publish([SESSION_IN])
  restoring({ sessionId: SESSION_IN })
  publish([])
  assert.equal(allows(payload), false, 'a missing source fails closed even if there was an intent')

  services.sessions = { get: id => id === SESSION_IN ? { id } : undefined }
  publish([SESSION_IN])
  restoring({ sessionId: SESSION_IN })
  assert.equal(allows(payload), false, 'intent does not unseal before the committed change')
  publish([SESSION_IN, 'another-archived-session'])
  assert.equal(allows(payload), false)
  publish([])
  assert.equal(allows(payload), true, 'a committed restore of an existing session re-enables memory')
  delete services.sessions
})

await test('no unconditional memory prompt section is registered', () => {
  assert.equal(sections.find(item => item.name === 'memory'), undefined)
})

await test('agent/pre-step and session/event listeners are wired', () => {
  assert.ok((eventListeners.get('agent/pre-step') ?? []).length === 1)
  assert.ok((eventListeners.get('session/event') ?? []).length === 1)
  assert.ok((eventListeners.get('session/disposed') ?? []).length === 1)
  assert.equal(eventListeners.has('llm/stream'), false)
})

// ── end-to-end: write via a tool, then the summary section picks it up ────

const rememberTool = registered.find(entry => entry.def.name === 'projectMemory_remember').def

await test('a remembered fact reaches only a relevant pre-step', async () => {
  await rememberTool.execute(
    { factKey: 'deploy-target', content: '- deploy to staging first' },
    { sessionId: SESSION_IN, agent: { id: SESSION_IN, session: { id: SESSION_IN } } },
  )
  const agent = { id: SESSION_IN, session: { id: SESSION_IN } }
  const preStep = eventListeners.get('agent/pre-step')[0]
  const call = async text => {
    const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text }] }]
    return await preStep({ agent, messages }, async () => ({ kind: 'enter', messages }))
  }
  const unrelated = await call('what is the price of apples')
  assert.equal(unrelated.messages.length, 1)
  const relevant = await call('which deploy target')
  assert.ok(relevant.messages.some(message => message.source.kind === 'dsh-project-memory'))
})

await test('the search tool recalls the remembered fact', async () => {
  const searchTool = registered.find(entry => entry.def.name === 'projectMemory_recall').def
  const out = await searchTool.execute(
    { query: 'where do I deploy' },
    { sessionId: SESSION_IN, agent: { id: SESSION_IN, session: { id: SESSION_IN } } },
  )
  assert.ok(out.hits.some(hit => hit.factKey === 'deploy-target'))
})

await test('correction and forgetting change recall without rewriting a DSH conversation', async () => {
  const events = []
  const session = {
    id: SESSION_IN, get seq() { return events.length }, surface: { nodes: [0] },
    snapshotEvents: (start = 0, end) => events.slice(start, end),
    append() { assert.fail('Memory must not append or replace DSH history') },
  }
  const agent = { id: SESSION_IN, session }
  const exec = { sessionId: SESSION_IN, agent }
  const recall = registered.find(entry => entry.def.name === 'projectMemory_recall').def
  const first = await rememberTool.execute({ factKey: 'release-window', content: 'Release on Tuesday.' }, exec)
  const reference = { id: first.id, version: first.version, status: first.status }
  events.push({ seq: 0, type: 'user/message', data: {
    source: { kind: 'dsh-project-memory', projectId: PROJECT, references: [reference] },
  } })
  const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text: 'Count the stars in the sky.' }] }]
  const preStep = eventListeners.get('agent/pre-step')[0]
  const next = async () => ({ kind: 'enter', messages })
  await rememberTool.execute({ factKey: 'release-window', content: 'Release on Thursday.', action: 'correct' }, exec)
  assert.equal((await recall.execute({ memoryId: first.id }, exec)).memory.content, 'Release on Thursday.')
  assert.deepEqual(await preStep({ agent, messages }, next), await next())
  assert.equal(services.projectMemory.forget(PROJECT, first.id), true)
  assert.equal((await recall.execute({ memoryId: first.id }, exec)).found, false)
  assert.deepEqual(await preStep({ agent, messages }, next), await next())
  assert.equal(events.length, 1)
})

await test('the projectMemory service is provided for the panel and deletion', () => {
  const memory = services.projectMemory
  assert.equal(typeof memory, 'object')
  assert.equal(typeof memory.list, 'function')
  assert.equal(typeof memory.read, 'function')
  assert.equal(typeof memory.forget, 'function')
  assert.equal(typeof memory.archive, 'function')
  assert.equal(typeof memory.deleteProjectData, 'function')
  const listed = memory.list(PROJECT)
  assert.ok(listed.some(row => row.fact_key === 'deploy-target'))
})

for (const dispose of effectDisposers) dispose()
rmSync(tmp, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
