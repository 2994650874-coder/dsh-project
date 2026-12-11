/**
 * Offline tests for the memory tools, auto-recall and extractor.
 *
 * Exercises the model-facing surface without a Harness: project scoping, the
 * four verbs, the auto-recall fold, and the extractor's idempotence. No model
 * call and no Ollama is required (the semantic lane degrades to lexical).
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/plugins.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryStore } from '../src/store.js'
import { createMemoryTools } from '../src/tools.js'
import { createAutoRecall } from '../src/autorecall.js'
import { createExtractor } from '../src/extractor.js'
import { readBatchOutput } from '../src/turn-extraction.js'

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

const container = await mkdtemp(join(tmpdir(), 'dsh-memory-plugins-'))
const store = new MemoryStore(container)

// A fixed project mapping: session "s-in-a" → proj-a; "s-out" → none.
const scopeOf = (sessionId) => {
  if (sessionId === 's-in-a') return { scope: 'proj-a', projectName: 'Alpha' }
  return undefined
}

const execFor = (sessionId) => ({ sessionId, agent: { id: sessionId, session: { id: sessionId } } })

const tools = createMemoryTools({ store, scopeOf, embedConfig: {} })
const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]))

await test('tool write then search round-trips inside the project', async () => {
  await byName.projectMemory_remember.execute({ factKey: 'Build Cmd', content: '- pnpm run build', action: 'upsert' }, execFor('s-in-a'))
  const out = await byName.projectMemory_recall.execute({ query: 'how do I build' }, execFor('s-in-a'))
  assert.ok(out.hits.length >= 1)
  assert.ok(out.hits.some(hit => hit.factKey === 'build-cmd'))
})

await test('tool rejects a session outside any project', async () => {
  await assert.rejects(
    () => byName.projectMemory_recall.execute({ query: 'anything' }, execFor('s-out')),
    /session is in none/,
  )
})

await test('tool rejects a mismatched projectId', async () => {
  await assert.rejects(
    () => byName.projectMemory_recall.execute({ query: 'anything', projectId: 'proj-b' }, execFor('s-in-a')),
    /limited to the current project/,
  )
})

await test('read returns the full record with versions', async () => {
  const out = await byName.projectMemory_recall.execute({ query: 'build' }, execFor('s-in-a'))
  const hit = out.hits[0]
  const read = await byName.projectMemory_recall.execute({ memoryId: hit.id }, execFor('s-in-a'))
  assert.equal(read.found, true)
  assert.ok(Array.isArray(read.memory.versions))
  assert.ok(read.memory.versions.length >= 1)
})

await test('remember with action correct bumps the version', async () => {
  const before = await byName.projectMemory_recall.execute({ query: 'build' }, execFor('s-in-a'))
  const id = before.hits[0].id
  const version = before.hits[0].version
  await byName.projectMemory_remember.execute({ factKey: 'build-cmd', content: '- pnpm run build --no-cache', action: 'correct' }, execFor('s-in-a'))
  const read = await byName.projectMemory_recall.execute({ memoryId: id }, execFor('s-in-a'))
  assert.equal(read.memory.version, version + 1)
})

await test('forget removes from recall', async () => {
  await byName.projectMemory_remember.execute({ factKey: 'temp-x', content: '- temp fact' }, execFor('s-in-a'))
  const out = await byName.projectMemory_recall.execute({ query: 'temp fact' }, execFor('s-in-a'))
  const hit = out.hits.find(h => h.factKey === 'temp-x')
  assert.ok(hit !== undefined, 'temp-x should be recallable before forget')
  await byName.projectMemory_forget.execute({ memoryId: hit.id }, execFor('s-in-a'))
  const after = await byName.projectMemory_recall.execute({ query: 'temp fact' }, execFor('s-in-a'))
  assert.ok(!after.hits.some(h => h.id === hit.id))
})

await test('read refuses a forgotten row even by known ID (Codex 复现)', async () => {
  await byName.projectMemory_remember.execute({ factKey: 'gone-forever', content: '- gone' }, execFor('s-in-a'))
  const out = await byName.projectMemory_recall.execute({ query: 'gone' }, execFor('s-in-a'))
  const hit = out.hits.find(h => h.factKey === 'gone-forever')
  assert.ok(hit !== undefined, 'gone-forever exists before forget')
  await byName.projectMemory_forget.execute({ memoryId: hit.id }, execFor('s-in-a'))
  const read = await byName.projectMemory_recall.execute({ memoryId: hit.id }, execFor('s-in-a'))
  assert.equal(read.found, false, 'known ID cannot read a forgotten row')
})

await test('search output omits unknown source seq fields instead of null (Codex 复现)', async () => {
  // 手记/无来源序号的条目必须省略 sourceEventStart/End，而不是输出 null，
  // 否则宿主按 number 类型校验会拒绝（策划书 §3 "来源范围不明时…可省略未知数值字段"）。
  await byName.projectMemory_remember.execute({ factKey: 'hand-note', content: '- handwritten fact' }, execFor('s-in-a'))
  const out = await byName.projectMemory_recall.execute({ query: 'handwritten' }, execFor('s-in-a'))
  const hit = out.hits.find(h => h.factKey === 'hand-note')
  assert.ok(hit !== undefined)
  assert.equal('sourceEventStart' in hit, false, 'unknown start is omitted, not null')
  assert.equal('sourceEventEnd' in hit, false, 'unknown end is omitted, not null')
})

// ── auto-recall ───────────────────────────────────────────────────────────

const autoRecall = createAutoRecall({ store, scopeOf, embedConfig: {} })

await test('auto-recall folds evidence into a user turn inside a project', async () => {
  store.putMemory('proj-a', { factKey: 'deploy-target', content: '- deploy to staging first', action: 'upsert' })
  const decision = { kind: 'enter', messages: [
    { id: 'm1', role: 'user', content: [{ type: 'text', text: 'where do I deploy' }], source: { kind: 'user' } },
  ] }
  const next = async () => decision
  const payload = { agent: { id: 's-in-a', session: { id: 's-in-a' } }, messages: decision.messages, signal: undefined }
  const result = await autoRecall.onPreStep(payload, next)
  assert.equal(result.kind, 'enter')
  assert.ok(result.messages.length > decision.messages.length, 'a background message was folded in')
  const background = result.messages.find(m => m.source?.kind === 'dsh-project-memory')
  assert.ok(background !== undefined)
  assert.ok(background.content[0].text.includes('deploy-target'))
})

await test('auto-recall injects nothing outside a project', async () => {
  const decision = { kind: 'enter', messages: [
    { id: 'm1', role: 'user', content: [{ type: 'text', text: 'where do I deploy' }], source: { kind: 'user' } },
  ] }
  const next = async () => decision
  const payload = { agent: { id: 's-out', session: { id: 's-out' } }, messages: decision.messages, signal: undefined }
  const result = await autoRecall.onPreStep(payload, next)
  assert.equal(result.messages.length, 1)
})

await test('auto-recall treats plugin context as not user input', async () => {
  const decision = { kind: 'enter', messages: [
    { id: 'm1', role: 'user', content: [{ type: 'text', text: 'some injected context' }], source: { kind: 'dsh-project-memory' } },
  ] }
  const next = async () => decision
  const payload = { agent: { id: 's-in-a', session: { id: 's-in-a' } }, messages: decision.messages, signal: undefined }
  const result = await autoRecall.onPreStep(payload, next)
  assert.equal(result.messages.length, 1, 'our own background never re-triggers')
})

// ── extractor ─────────────────────────────────────────────────────────────

await test('extractor ignores sessions outside a project', () => {
  const extractor = createExtractor({ store, scopeOf, resolveModel: () => undefined, llm: undefined, embedConfig: {} })
  extractor.onEvent({ id: 's-out' }, { type: 'turn/end', seq: 5 })
  // Nothing queued, nothing thrown: best-effort.
  assert.ok(true)
})

await test('a complete turn without a model leaves a retryable task and its cursor unadvanced', async () => {
  const session = { id: 'unconfigured' }, project = 'no-model'
  const worker = createExtractor({ store, scopeOf: () => ({ scope: project }), resolveModel: () => undefined })
  try {
    worker.onEvent(session, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: '测试问题' } })
    worker.onEvent(session, { type: 'assistant/message', seq: 2, data: { message: { content: '测试回答' } } })
    await worker.onSessionIdle(session, 3, 'completed')
    assert.equal(store.pendingTaskCount(project), 1)
    assert.equal(store.sessionsForManagement(project)[0].progress, 'retry')
    assert.equal(store.cursor(project, session.id), undefined)
  } finally { worker.stop() }
})

await test('batch output distinguishes corrections and unresolved conflicts', () => {
  const { updates } = readBatchOutput(JSON.stringify({ batch_summary: '审计结果', direction: [{ action: 'correct' }],
    conflicts: [{ category: 'decision' }] }))
  assert.deepEqual(updates.map(item => item.action), ['correct', 'dispute'])
})

store.closeAll()
await rm(container, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
