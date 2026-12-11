import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryStore } from '../src/store.js'
import { createExtractor } from '../src/extractor.js'
import { createModelRuntime } from '../src/recall.js'
import { createMemoryTools } from '../src/tools.js'
import { registeredProviders } from '../src/recall.js'
import { createSessionImport } from '../src/import.js'
import { createAutoRecall } from '../src/autorecall.js'
import { createRecallHistory } from '../src/recall-history.js'
import { createSessionTurns } from '../src/session-turns.js'
import { createSessionRecall } from '../src/session-recall.js'
import { createSessionTransfer } from '../src/storage/session-transfer.js'
import { createSessionLineage } from '../src/storage/session-lineage.js'
import { createProjectContext } from '../../dsh-project-core/src/context.js'

function database(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-regression-'))
  const store = new MemoryStore(dir)
  t.after(() => {
    store.closeAll()
    rmSync(dir, { recursive: true, force: true })
  })
  return store
}

test('explicit project memory survives removing its source while the same batch still receives a summary', async t => {
  const store = database(t)
  const [recall, remember, forget] = createMemoryTools({ store, scopeOf: () => ({ scope: 'a' }),
    canRecord: (project, session) => store.canCaptureSession(project, session) })
  const source = { sessionId: 'source' }
  const other = { sessionId: 'other' }
  const fact = await remember.execute({ factKey: 'review-command', content: 'Use the confirmed review command.' }, source)
  assert.equal(store.sessionsForManagement('a').length, 0)
  assert.equal(store.list('a')[0].write_origin, 'agent')

  const coreCandidate = {
    factKey: 'review-command', content: 'Unconfirmed review command.', category: 'decision',
    action: 'correct', sourceSession: 'source', core: true, targetId: fact.id, targetVersion: 1,
  }
  const sessionFact = { factKey: 'session-only', content: 'This detail is tied to the source.',
    sourceSession: 'source', category: 'procedure' }
  store.commitExtraction('a', 'source', 20, [coreCandidate, sessionFact], undefined, Date.now(),
    [{ source: 18, end: 20, summary: 'The conversation confirmed how to review.' }])
  assert.equal(store.sessionBatches('a', 'source').length, 1)
  assert.equal(store.coreIds('a').has(fact.id), false)
  assert.equal(store.read('a', fact.id).version, 1)

  store.setArchivedSessions(['source'])
  assert.equal(store.blockedForManagement('a').has(fact.id), false)
  assert.equal((await recall.execute({ memoryId: fact.id }, other)).found, true)
  store.setSessionPolicy('a', 'source', 'remove')
  await assert.rejects(() => remember.execute({ factKey: 'source-test', content: 'Do not keep.' }, source), /已暂停记录/)
  assert.deepEqual(store.list('a').map(row => row.id), [fact.id])
  assert.equal(store.readManagement('a', fact.id).source_session, 'source')
  assert.equal(store.sessionBatches('a', 'source').length, 0)
  const saved = store.editIndependentMemory('a', fact.id, 1, 'Use the revised review command.')
  assert.equal(store.read('a', fact.id).write_origin, 'agent')
  assert.equal(saved.version, 2)
  assert.equal((await forget.execute({ memoryId: fact.id }, other)).forgotten, true)
  assert.equal((await recall.execute({ memoryId: fact.id }, other)).found, false)
})

test('one session catalog identifies the original DSH turns and the tool reads a real gap directly', async t => {
  const store = database(t)
  const events = [
    { type: 'turn/start', seq: 20, data: { turn: 7 } },
    { type: 'user/message', seq: 21, data: { source: { kind: 'user' }, content: 'seventh prompt' } },
    { type: 'assistant/message', seq: 22, data: { message: { content: 'seventh answer' } } },
    { type: 'turn/end', seq: 23, data: { reason: { kind: 'completed' } } },
    { type: 'turn/start', seq: 24, data: { turn: 8 } },
    { type: 'user/message', seq: 25, data: { source: { kind: 'user' }, content: 'unindexed prompt' } },
    { type: 'assistant/message', seq: 26, data: { message: { content: 'unindexed answer' } } },
    { type: 'turn/end', seq: 27, data: { reason: { kind: 'completed' } } },
  ]
  const session = { id: 'one', seq: 28, header: { cwd: '/a' },
    snapshotEvents: (start = 0, end = 28) => events.filter(event => event.seq >= start && event.seq < end) }
  const other = { id: 'other', header: { cwd: '/other' } }
  const ctx = { get: name => name === 'sessions' ? new Map([['one', session], ['other', other]]) : undefined }
  const sessionTurns = createSessionTurns(ctx)
  const position = { user: 21, assistant: 22 }
  assert.deepEqual(await sessionTurns.locate('one', [position]), [7])
  store.commitExtraction('a', 'one', 22, [], undefined, Date.now(), [{
    source: 21, end: 22, summary: 'Indexed batch',
  }], { source: 21, summary: 'Indexed batch', turns: [{ ...position, number: 7 }], rejected: [] })
  const registry = { get: id => id === 'a', projectOfPath: () => ({ id: 'a' }) }
  const recall = createSessionRecall({ ctx, registry, store, sessionTurns })
  const [tool] = createMemoryTools({ store, scopeOf: () => ({ scope: 'a' }),
    readSessionCatalog: recall.catalog, readSessionTurn: recall.read })
  const exec = { sessionId: 'one' }
  const catalog = await tool.execute({ sessionId: 'one' }, exec)
  assert.deepEqual(catalog.batches[0].turnNumbers, [7])
  assert.ok(catalog.batches[0].memoryId)
  assert.equal((await tool.execute({ sessionId: 'one', turn: 7 }, exec)).original.assistant.text, 'seventh answer')
  assert.equal((await tool.execute({ sessionId: 'one', turn: 8 }, exec)).original.assistant.text, 'unindexed answer')
  assert.equal((await tool.execute({ sessionId: 'one', turn: 8 }, { sessionId: 'other' })).unavailable, true)
  assert.equal((await tool.execute({ sessionId: 'one', turn: 9 }, exec)).unavailable, true)
  assert.equal(store.sessionsForManagement('a')[0].summaries[0].firstTurn, 7)
  store.setSessionPolicy('a', 'one', 'blocked')
  assert.equal((await tool.execute({ sessionId: 'one' }, exec)).unavailable, true)
})

test('cross-project transfer retries after a source failure without duplicating summaries or moving project core', t => {
  const store = database(t)
  const projects = [{ id: 'a' }, { id: 'b' }]
  const registry = { list: () => projects, get: id => projects.find(project => project.id === id) }
  const batch = { source: 21, summary: 'move this batch', overview: 'carry this overview',
    turns: [{ user: 21, assistant: 23, number: 8 }], rejected: [] }
  store.commitExtraction('a', 'moving', 23, [], undefined, Date.now(), [{
    source: 21, end: 23, summary: batch.summary,
  }], batch)
  const original = store.sessionBatches('a', 'moving')[0]
  assert.ok(original.memoryId)
  store.noteExtractionRequest('a', 'moving', original.id)
  store.noteExtractionUsage('a', 'moving', { inputTokens: 70, cacheReadTokens: 30, outputTokens: 5 }, original.id)
  const fact = store.writeMemory('a', { factKey: 'project-only', content: 'keep this in origin', sourceSession: 'moving' })
  store.dbFor('a').prepare('INSERT INTO memory_core VALUES (?, NULL)').run(fact.id)
  const explicit = store.writeMemory('a', { factKey: 'review-policy', content: 'Review policy stays in A.',
    sourceSession: 'moving', writeOrigin: 'agent' })
  store.captureEvents('a', 'moving', [
    { format: 1, seq: 31, kind: 'user', text: 'waiting question' },
    { format: 1, seq: 33, kind: 'assistant', text: 'waiting answer' },
  ], true)
  const source = store.dbFor('a')
  source.exec(`CREATE TRIGGER failing_cleanup BEFORE DELETE ON memory_session_summary
    BEGIN SELECT RAISE(ABORT, 'temporary source failure'); END;`)
  const move = createSessionTransfer({ store, registry })
  move.request('moving', 'a', 'b', 37)
  assert.equal(store.sessionBatches('a', 'moving').length, 1)
  assert.equal(store.sessionBatches('b', 'moving')[0].memoryId, original.memoryId)
  assert.equal(store.read('b', explicit.id), undefined)
  assert.deepEqual([...move.blocked('b')], ['moving'])
  source.exec('DROP TRIGGER failing_cleanup')
  createSessionTransfer({ store, registry }).drain()
  assert.equal(store.sessionBatches('a', 'moving').length, 0)
  assert.equal(store.sessionBatches('b', 'moving').length, 1)
  assert.equal(store.sessionOverview('b', 'moving'), batch.overview)
  assert.equal(store.batchUsage('a', 'moving', original.id), undefined)
  assert.equal(store.batchUsage('b', 'moving', original.id).cacheReadTokens, 30)
  assert.equal(store.cursor('b', 'moving').last_seq, 23)
  assert.equal(store.dbFor('b').prepare('SELECT last_seq FROM memory_turn_boundary WHERE session_id = ?').get('moving').last_seq, 33)
  assert.ok(store.read('a', fact.id))
  assert.equal(store.read('b', fact.id), undefined)
  move.request('moving', 'b', 'a', 44)
  assert.equal(store.sessionBatches('a', 'moving')[0].memoryId, original.memoryId)
  assert.equal(store.sessionBatches('b', 'moving').length, 0)
  assert.equal(store.batchUsage('a', 'moving', original.id).requests, 1)
})

test('an unused fork never locks its origin; an active nested fork protects its exact dependency chain', t => {
  const store = database(t)
  const project = { id: 'a' }
  const registry = { list: () => [project], get: () => project }
  const lineage = createSessionLineage({ store, registry })
  store.lineage = lineage
  const parent = 'parent'
  const batch = { source: 10, summary: 'contains a conclusion from turn nine',
    turns: [{ user: 10, assistant: 12, number: 8 }, { user: 14, assistant: 16, number: 9 }], rejected: [] }
  store.commitExtraction('a', parent, 16, [], undefined, Date.now(), [{ source: 10, end: 16, summary: batch.summary }], batch)
  lineage.register('a', { sessionId: 'intermediate', parentSessionId: parent, cut: 13 })
  lineage.register('a', { sessionId: 'leaf', parentSessionId: 'intermediate', cut: 13 })
  assert.equal(lineage.locked(parent), false)
  assert.deepEqual(lineage.entries('a', 'leaf'), [])
  lineage.activate('a', 'leaf')
  assert.equal(lineage.locked(parent), true)
  assert.equal(lineage.locked('intermediate'), true)
  assert.equal(lineage.edge('a', 'intermediate').activated, 0)
  const clipped = lineage.entries('a', 'leaf')[0]
  assert.equal(clipped.summary, null)
  assert.deepEqual(clipped.turnNumbers, [8])
  store.setArchivedSessions([parent])
  assert.equal(store.sessionsForManagement('a').find(row => row.id === parent).archived, false)
  assert.equal(store.canCaptureSession('a', parent), false)
  assert.throws(() => store.setSessionPolicy('a', parent, 'remove'), /仍有分支/)
  store.setSessionPolicy('a', 'leaf', 'remove')
  assert.equal(lineage.locked(parent), true)
  lineage.releaseMissing(['intermediate', 'leaf'])
  assert.equal(lineage.locked(parent), false)
  assert.equal(store.sessionsForManagement('a').find(row => row.id === parent).archived, true)
})

test('a branch with a newer origin reattaches that origin without indexing its old copied version', t => {
  const store = database(t)
  const projects = [{ id: 'a' }, { id: 'b' }]
  const registry = { list: () => projects, get: id => projects.find(project => project.id === id) }
  const lineage = createSessionLineage({ store, registry })
  store.lineage = lineage
  const batch = { source: 30, summary: 'old zircon choice', turns: [{ user: 30, assistant: 32, number: 8 }], rejected: [] }
  store.commitExtraction('a', 'parent', 32, [], undefined, Date.now(), [{ source: 30, end: 32, summary: batch.summary }], batch)
  lineage.register('a', { sessionId: 'branch', parentSessionId: 'parent', cut: 33 })
  lineage.activate('a', 'branch')
  const origin = store.sessionBatches('a', 'parent')[0]
  const move = createSessionTransfer({ store, registry, lineage })
  move.request('branch', 'a', 'b', 41)
  assert.equal(store.search('b', 'zircon').length, 1)
  store.writeMemory('a', { factKey: store.read('a', origin.memoryId).fact_key, action: 'correct',
    content: 'new cobalt choice', sourceSession: 'parent', sourceEventStart: 30, sourceEventEnd: 32 })
  move.request('branch', 'b', 'a', 47)
  assert.equal(store.search('a', 'zircon').length, 0)
  assert.equal(store.search('a', 'cobalt')[0].id, origin.memoryId)
  assert.ok(lineage.entries('a', 'branch').find(row => row.historical && !row.memoryId))
  assert.equal(store.search('b', 'zircon').length, 0)
  move.request('parent', 'a', 'b', 51)
  assert.ok(lineage.entries('a', 'branch').find(row => row.summary === 'new cobalt choice'))
})

test('archiving a fork source preserves inherited history but blocks future recall', t => {
  const store = database(t)
  const parent = 'session-parent'
  const memory = store.writeMemory('a', { factKey: 'release-plan', content: 'Zircon release plan', sourceSession: parent })
  const events = [
    { seq: 0, type: 'system/message', data: { message: { content: [] } } },
    { seq: 1, type: 'user/message', data: { source: {
      kind: 'dsh-project-memory', projectId: 'a', references: [memory],
    } } },
    { seq: 2, type: 'assistant/message', data: {} },
  ]
  const agent = { session: {
    id: 'session-fork', inheritedEventCount: 3, seq: 3, surface: { nodes: [0, 1, 2] },
    snapshotEvents: (start, end) => events.slice(start, end),
  } }
  const history = createRecallHistory({ store })
  assert.equal(history.retained(agent, 'a').get(memory.id), memory.version)

  store.setArchivedSessions(new Set([parent]))
  assert.equal(store.read('a', memory.id), undefined)
  assert.equal(store.search('a', 'zircon').length, 0)
  assert.equal(history.retained(agent, 'a').size, 0)
  assert.equal(events.length, 3)
  assert.deepEqual(agent.session.surface.nodes, [0, 1, 2])
})

test('memory recall dedup follows the current surface rather than the full event log', () => {
  const marker = id => ({
    kind: 'dsh-project-memory', projectId: 'a',
    references: [{ id, version: 1, status: 'active' }],
  })
  const events = [
    { seq: 0, type: 'user/message', data: { source: marker('old') } },
    { seq: 1, type: 'user/message', data: { source: marker('retained') } },
  ]
  const checked = []
  const history = createRecallHistory({ store: {
    currentReference(_scope, id) {
      checked.push(id)
      return { version: 1, status: 'active' }
    },
  } })
  const session = { seq: 2, surface: { nodes: [1] }, snapshotEvents: start => events.slice(start) }
  assert.deepEqual([...history.retained({ session }, 'a')], [['retained', 1]])
  session.surface.nodes = [0]
  assert.deepEqual([...history.retained({ session }, 'a')], [['old', 1]])
  assert.deepEqual(checked, ['retained', 'old'])
})

test('only an active dependent branch can read archived prefixes, even after their copies move projects', async t => {
  const store = database(t)
  const parent = 'parent', child = 'child', other = 'unrelated', foreign = 'foreign'
  const registry = { list: () => [{ id: 'a' }, { id: 'b' }], get: id => ({ id }),
    projectOfPath: directory => ({ id: directory.slice(1) }) }
  const lineage = createSessionLineage({ store, registry })
  store.lineage = lineage
  for (const [number, source, finish, summary] of [
    [7, 3, 5, 'orchid archived choice'],
    [8, 13, 15, 'marigold after the fork'],
  ]) {
    store.commitExtraction('a', parent, finish, [], undefined, Date.now(),
      [{ source, end: finish, summary }], { source, summary, turns: [{ number, user: source, assistant: finish }], rejected: [] })
  }
  const [archivedBatch] = store.sessionBatches('a', parent)
  const events = [
    { type: 'user/message', seq: 3, data: { source: { kind: 'user' }, content: 'question before fork' } },
    { type: 'assistant/message', seq: 5, data: { message: { content: 'answer before fork' } } },
  ]
  const directories = new Map([[parent, '/a'], [child, '/a'], [other, '/a'], [foreign, '/b']])
  const ctx = { get: key => key === 'sessions' ? new Map([[child, {
    snapshotEvents: (start, end) => events.filter(event => event.seq >= start && event.seq < end),
  }]]) : undefined }
  const sessionTurns = { directory: async id => directories.get(id),
    read: async () => ({ user: { seq: 3, text: 'question before fork' }, assistant: { seq: 5, text: 'answer before fork' } }) }
  const recall = createSessionRecall({ ctx, registry, store, sessionTurns })
  const [tool] = createMemoryTools({ store, scopeOf: id => ({ scope: directories.get(id).slice(1) }),
    readSessionCatalog: recall.catalog, readSessionTurn: recall.read })
  const run = (from, args) => tool.execute(args, { sessionId: from })

  lineage.register('a', { sessionId: child, parentSessionId: parent, cut: 10 })
  store.setArchivedSessions([parent])
  assert.equal((await run(child, { sessionId: parent })).unavailable, true)
  lineage.activate('a', child)
  const parentInTree = store.sessionsForManagement('a').find(row => row.id === parent)
  assert.equal(parentInTree.locked, true)
  assert.equal(parentInTree.archived, false)
  assert.throws(() => store.setSessionPolicy('a', parent, 'remove'), /仍有分支/)
  assert.equal((await run(other, { query: 'orchid' })).hits.length, 0)
  assert.equal((await run(other, { memoryId: archivedBatch.memoryId })).found, false)
  assert.equal((await run(other, { sessionId: parent })).unavailable, true)
  assert.deepEqual((await run(other, { sessionId: child })).batches, [])
  assert.equal((await run(other, { sessionId: child, turn: 7 })).unavailable, true)
  const permitted = await run(child, { sessionId: parent })
  assert.deepEqual(permitted.batches.map(item => [item.summary, item.memoryId]), [['orchid archived choice', null]])
  assert.equal((await run(child, { sessionId: parent, turn: 7 })).original.assistant.text, 'answer before fork')
  assert.equal((await run(child, { sessionId: parent, turn: 8 })).unavailable, true)

  const transfer = createSessionTransfer({ store, registry, lineage })
  transfer.request(child, 'a', 'b', 25)
  directories.set(child, '/b')
  const copy = lineage.entries('b', child).find(row => row.summary === 'orchid archived choice' && row.memoryId)
  assert.ok(copy)
  assert.equal((await run(foreign, { query: 'orchid' })).hits.length, 0)
  assert.equal((await run(foreign, { memoryId: copy.memoryId })).found, false)
  assert.deepEqual((await run(foreign, { sessionId: child })).batches, [])
  assert.equal((await run(foreign, { sessionId: child, turn: 7 })).unavailable, true)
  assert.equal((await run(child, { sessionId: parent, turn: 7 })).original.assistant.text, 'answer before fork')
})

test('moves keep the conversation and switch its project resources without starting a series', async t => {
  const store = database(t)
  const notes = Object.fromEntries(['a', 'b'].map(id => [id, store.writeMemory(id, {
    factKey: 'zircon-' + id, content: 'Zircon plan in ' + id,
  })]))
  let scope = 'a'
  const resolve = () => scope ? { scope } : undefined
  const history = createRecallHistory({ store })
  const context = createProjectContext({ registry: { projectOfSession: () => scope ? { id: scope } : undefined } })
  const tools = createMemoryTools({ store, scopeOf: resolve })
  const recall = tools.find(tool => tool.name === 'projectMemory_recall')
  const events = []
  const session = {
    id: 'moving', get seq() { return events.length }, surface: { nodes: [] },
    snapshotEvents: (start = 0, end) => events.slice(start, end),
    append(type, data, options = {}) {
      const seq = events.length
      events.push({ seq, type, data, ...options })
      session.surface.nodes.push(seq)
    },
  }
  const agent = { session }
  const record = () => session.append('user/message', { source: {
    kind: 'dsh-project-memory', projectId: scope, references: [notes[scope]],
  } })
  const lastDiscussion = { role: 'assistant', content: [{ type: 'text', text: 'Established decision before the move.' }] }
  session.append('system/message', { message: { content: [] } })
  record()
  session.append('assistant/message', { message: lastDiscussion })
  const autoRecall = createAutoRecall({ store, scopeOf: resolve, relevantHistory: history.retained })
  context.register('memory', { prepare: autoRecall.prepare })
  async function move(target, eventType) {
    scope = target
    if (eventType) session.append(eventType, {})
    const before = events.length
    const previousNodes = [...session.surface.nodes]
    const messages = [lastDiscussion]
    const decision = await context.onPreStep({ agent, messages }, async () => ({ kind: 'enter', messages }))
    assert.equal(decision.startsRequestSeries, undefined)
    assert.equal(decision.messages[0], lastDiscussion)
    assert.equal(events.length, before)
    assert.deepEqual(session.surface.nodes, previousNodes)
    if (scope) {
      assert.deepEqual((await recall.execute({ query: 'zircon' }, { agent })).hits.map(row => row.id), [notes[scope].id])
      record()
    } else {
      await assert.rejects(recall.execute({ query: 'zircon' }, { agent }), /in none/)
    }
  }
  await move('b', 'working-directory/change')
  await move(undefined, 'workspace-root/change')
  await move('a', 'working-directory/change')
  // Header-only workspace moves can arrive without a new directory event.
  await move('b')
})

test('a project change and return invalidates an in-flight active query', async t => {
  const store = database(t)
  store.writeMemory('a', { factKey: 'rollout', content: 'The rollout canary is PRIVATE-A.' })
  let current = { scope: 'a', epoch: 0 }
  const result = Promise.withResolvers()
  const runtime = { embedQuery: () => result.promise, rerank: async (_, hits) => hits }
  const tools = createMemoryTools({ store, scopeOf: () => current, getRuntime: () => runtime })
  const search = tools.find(tool => tool.name === 'projectMemory_recall')
  const promise = search.execute({ query: 'rollout' }, { sessionId: 's' })
  current = { scope: 'b', epoch: 1 }
  current = { scope: 'a', epoch: 2 }
  result.resolve(undefined)
  await assert.rejects(promise, /workspace changed/)
})

test('captures each user event in its original project, even if one turn flushes both', async t => {
  const store = database(t)
  const session = { id: 'session-shared' }
  let project = 'a'
  const extractor = createExtractor({
    store, scopeOf: () => ({ scope: project }), resolveModel: () => ({ provider: 'fixture', model: 'test' }),
    llm: { async *stream(options) {
      const turns = JSON.parse(options.messages[1].content[0].text).body.turns
      assert.equal(turns.length, 1)
      yield { type: 'text-delta', text: JSON.stringify({ batch_summary: turns[0].user }) }
    } },
  })
  t.after(() => extractor.stop())
  for (const [scope, seq] of [['a', 1], ['b', 3]]) {
    project = scope
    extractor.onEvent(session, {
      type: 'user/message', seq, time: seq * 1000,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Rule approved in project ' + scope }] },
    })
    extractor.onEvent(session, { type: 'assistant/message', seq: seq + 1, data: { message: { content: 'Accepted in ' + scope } } })
  }
  await extractor.onSessionIdle(session)
  assert.equal(store.list('a')[0].content, 'Rule approved in project a')
  assert.equal(store.list('b')[0].content, 'Rule approved in project b')
})

test('late evidence cannot replace a correction and the exact older version remains directly addressable', async t => {
  const store = database(t)
  const first = store.writeMemory('a', {
    factKey: 'release-rule', content: 'Use magenta.', sourceTime: 1000, sourceSession: 'session-source',
    sourceEventStart: 1, sourceEventEnd: 1, sourceRefs: [{ seq: 1, kind: 'user', text: 'Use magenta.' }],
  })
  const correction = store.writeMemory('a', {
    factKey: 'release-rule', content: 'Use cyan.', action: 'correct', sourceTime: 3000,
    sourceSession: 'session-other-source', sourceEventStart: 7, sourceEventEnd: 7,
    sourceRefs: [{ seq: 7, kind: 'user', text: 'Use cyan.' }],
  })
  const late = store.writeMemory('a', {
    factKey: 'release-rule', content: 'Use purple.', action: 'correct', sourceTime: 2000, automatic: true,
    sourceSession: 'session-third-source', sourceEventStart: 2, sourceEventEnd: 2,
  })
  assert.equal(late.version, correction.version)
  const reader = createMemoryTools({ store, scopeOf: () => ({ scope: 'a' }) })
    .find(tool => tool.name === 'projectMemory_recall')
  const now = await reader.execute({ memoryId: first.id }, { sessionId: 'test' })
  assert.equal(now.memory.content, 'Use cyan.')
  assert.equal(now.memory.sourceRefs[0].seq, 7)
  assert.ok(!JSON.stringify(now).includes('Use magenta.'))
  const old = await reader.execute({ memoryId: first.id, version: first.version }, { sessionId: 'test' })
  assert.equal(old.memory.content, 'Use magenta.')
  assert.deepEqual(old.memory.sourceRefs[0], { seq: 1, kind: 'user', text: 'Use magenta.' })
  assert.equal(old.memory.sourceSession, 'session-source')
  store.forget('a', first.id)
  assert.equal((await reader.execute({ memoryId: first.id, version: first.version }, { sessionId: 'test' })).found, false)
})

test('equal-dimension embeddings from a previously selected model are excluded until reindexing', t => {
  const store = database(t)
  const row = store.writeMemory('a', {
    factKey: 'rollout-policy', content: 'Keep the canary staging lane.', embedding: [1, 0], embeddingProfile: 'old',
  })
  assert.equal(store.search('a', 'different words', 5, [1, 0], { embeddingProfile: 'new' }).length, 0)
  assert.equal(store.search('a', 'rollout', 5, undefined, { embeddingProfile: 'new' })[0].id, row.id)
  const missing = store.pendingEmbeddings('a', 'new')
  assert.equal(missing[0].id, row.id)
  store.saveEmbedding('a', row.id, row.version + 1, 'new', [1, 0])
  assert.equal(store.pendingEmbeddings('a', 'new').length, 1)
  store.saveEmbedding('a', row.id, row.version, 'new', [1, 0])
  assert.equal(store.search('a', 'different words', 5, [1, 0], { embeddingProfile: 'new' })[0].id, row.id)
})

test('a sealed or leased event cannot be packed a second time', t => {
  const store = database(t)
  const event = { format: 1, seq: 5, time: 1000, kind: 'user', text: 'Keep this decision.' }
  store.captureEvent('a', 's', { ...event, seq: 4 })
  store.captureEvent('a', 's', { ...event, kind: 'assistant' })
  store.noteCompletedTurn('a', 's', 5)
  assert.equal(store.sealInbox('a', { sessionId: 's' }), 1)
  const task = store.claimTask('a', Date.now(), 3000)
  assert.ok(task)
  store.captureEvent('a', 's', event)
  assert.equal(store.sealInbox('a', { sessionId: 's' }), 0)
  assert.equal(store.pendingTaskCount('a'), 1)
  const later = Date.now() + 4000
  const newLease = store.claimTask('a', later)
  assert.notEqual(newLease.lease_id, task.lease_id)
  assert.equal(store.commitExtraction('a', 's', 5, [], task, later), false)
  assert.equal(store.commitExtraction('a', 's', 5, [], newLease, later), true)
  assert.equal(store.pendingTaskCount('a'), 0)
  store.captureEvent('a', 's', event)
  assert.equal(store.sealInbox('a', { sessionId: 's' }), 0)
})

test('confirmed duplicates keep both sources on one version and expired or forgotten facts stay out', t => {
  const store = database(t)
  const first = store.writeMemory('a', {
    factKey: 'release-lane', content: 'Cyan is the release lane.', sourceSession: 's1', sourceTime: 100,
    sourceEventStart: 4, sourceEventEnd: 4, sourceRefs: [{ seq: 4, kind: 'user' }],
  })
  const second = store.writeMemory('a', {
    factKey: 'release-lane', content: 'Cyan is the release lane.', automatic: true, sourceSession: 's2', sourceTime: 200,
    sourceEventStart: 8, sourceEventEnd: 8, sourceRefs: [{ seq: 8, kind: 'user' }],
  })
  assert.equal(second.version, first.version)
  assert.ok(store.read('a', first.id).evidence.some(row => row.source_session === 's2' && row.memory_version === 1))
  const expired = store.writeMemory('a', { factKey: 'temporary-lane', content: 'Obsolete fallback lane.', expiresAt: Date.now() - 1000 })
  assert.equal(store.search('a', 'obsolete').length, 0)
  assert.equal(store.readManagement('a', expired.id).status, 'archived')
  store.forget('a', first.id)
  store.writeMemory('a', {
    factKey: 'use-cyan-new-key', content: 'Choose cyan as the lane.', automatic: true, sourceSession: 's1', sourceTime: 100,
    sourceRefs: [{ seq: 4, kind: 'user' }],
  })
  assert.equal(store.list('a').length, 0)
  assert.equal(store.read('a', first.id), undefined)
})

test('a paraphrase recalls a vector match even when there is no literal match', async t => {
  const store = database(t)
  const runtime = {
    profile: 'test-model-space', async embedQuery() { return [1, 0] },
    async rerank(_, hits) { return hits },
  }
  const seeded = store.writeMemory('a', {
    factKey: 'release-lint', content: 'lint before deploy', embedding: [1, 0],
    embeddingProfile: runtime.profile,
  })
  const messages = [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'publish preflight' }] }]
  assert.equal(store.search('a', 'publish preflight').length, 0)
  const auto = createAutoRecall({ store, getRuntime: () => runtime, scopeOf: () => ({ scope: 'a' }) })
  const decision = await auto.onPreStep({ agent: { id: 's2' }, messages }, async () => ({ kind: 'enter', messages }))
  const recall = decision.messages.find(message => message.source.kind === 'dsh-project-memory')
  assert.ok(recall.content[0].text.includes(seeded.id))
})

test('the saved-chat importer previews authorized own events, rejects movement and cannot double-enqueue', async t => {
  const store = database(t)
  const sessionId = 'session-3f124262-e1bf-48f4-a786-0915955c92d7'
  const project = { id: 'a', updatedAt: '2026-01-01T00:00:00Z' }
  const events = [{ type: 'user/message', seq: 3, time: Date.parse('2026-01-05T00:00:00Z'),
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Always verify release.' }] } }]
  events.push({ type: 'user/message', seq: 4, time: events[0].time, data: { source: { kind: 'user' }, content: 'Also keep the results.' } },
    { type: 'assistant/message', seq: 5, time: events[0].time, data: { message: { content: 'Acknowledged' } } },
    { type: 'turn/end', seq: 6, time: events[0].time, data: { reason: { kind: 'completed' } } })
  const service = createSessionImport({
    ctx: { get: () => ({ open: async () => ({
      header: { cwd: '/a' }, inheritedEventCount: 1, read: async () => ({ events }), close: async () => {},
    }) }) },
    registry: { get: id => id === 'a' ? project : undefined, projectOfPath: path => path === '/a' ? project : undefined },
    store, onQueued() {},
  })
  const preview = await service.preview('a', sessionId)
  assert.deepEqual([preview.count, preview.firstSeq, preview.lastSeq], [3, 3, 5])
  assert.equal(store.pendingTaskCount('a'), 0)
  assert.equal((await service.import('a', { sessionId, token: preview.token })).queued, 3)
  assert.equal((await service.import('a', { sessionId, token: preview.token })).queued, 0)
  assert.equal(store.pendingTaskCount('a'), 1)
  assert.deepEqual(store.claimTask('a').payload.events.map(event => event.seq), [3, 4, 5])
  events.push({ type: 'working-directory/change', seq: 7, data: { cwd: '/b' } })
  await assert.rejects(service.preview('a', sessionId), /跨过项目边界/)
})

test('compatible APIs reuse only the bound DSH address and credential and keep a fallback when reranking fails', async t => {
  const requests = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const input = JSON.parse(Buffer.concat(chunks).toString())
    requests.push({ path: req.url, auth: req.headers.authorization, input })
    res.setHeader('content-type', 'application/json')
    if (req.url.endsWith('/embeddings')) {
      return res.end(JSON.stringify({ data: input.input.map((_, index) => ({ index, embedding: [index + 1, 1] })).reverse() }))
    }
    if (input.query === 'bad') return res.end(JSON.stringify({ results: [{ index: 99, relevance_score: 1 }] }))
    return res.end(JSON.stringify({ results: [{ index: 1, relevance_score: 0.9 }, { index: 0, relevance_score: 0.1 }] }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const baseURL = `http://127.0.0.1:${server.address().port}/v1`
  const routes = registeredProviders({
    llm: {
      listProviders: () => [{ id: 'fixture' }],
      listConfigurableProviders: () => [{
        provider: 'fixture', displayName: 'Fixture', settingsNs: 'llm', settingsPath: ['providers', 'fixture'],
      }],
    },
    get: () => ({ describe: () => [{ ns: 'llm', value: { providers: { fixture: { baseURL, apiKeyEnv: 'TEST_ROUTE_API_KEY' } } } }] }),
  })
  const runtime = createModelRuntime({
    embed: { provider: 'api', dshProvider: 'fixture', model: 'embeddings', baseUrl: 'https://unused.invalid' },
    rerank: { dshProvider: 'fixture', model: 'reranker' },
  }, {
    resolveProvider: id => routes.get(id),
    resolveCredential: ref => ref === 'TEST_ROUTE_API_KEY' ? 'synthetic-only' : undefined,
  })
  t.after(() => runtime.dispose())
  const rows = await runtime.embedBatch(['first', 'second'])
  assert.ok(rows[1][0] > rows[0][0])
  const hits = [{ content: 'first' }, { content: 'second' }]
  assert.deepEqual(await runtime.rerank('good', hits), [hits[1], hits[0]])
  assert.deepEqual(await runtime.rerank('bad', hits), hits)
  assert.deepEqual(requests.map(req => req.path), ['/v1/embeddings', '/v1/rerank', '/v1/rerank'])
  assert.ok(requests.every(req => req.auth === 'Bearer synthetic-only'))
})
