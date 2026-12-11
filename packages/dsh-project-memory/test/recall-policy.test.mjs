import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { createAutoRecall } from '../src/autorecall.js'
import { readBatchSources } from '../src/batch-sources.js'
import { createExtractor } from '../src/extractor.js'
import { MemoryStore } from '../src/store.js'
import { normalizePolicy } from '../src/settings.js'

test('time mode batches durable evidence across turns and only begins when the oldest event is due', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-policy-'))
  const store = new MemoryStore(dir)
  const initialTime = Date.now()
  let clock = initialTime
  let modelRuns = 0
  const session = { id: 'fixture' }
  const harvest = createExtractor({
    store, scopeOf: () => ({ scope: 'p' }),
    llm: { async *stream() { modelRuns++; yield { type: 'text-delta', text: '{"batch_summary":"confirmed"}' } } },
    resolveModel: () => ({ provider: 'fixture', model: 'fixture' }),
    getPolicy: () => ({ captureMode: 'interval', intervalMinutes: 1 }),
    now: () => clock,
  })
  try {
    for (const seq of [1, 3]) {
      harvest.onEvent(session, {
        type: 'user/message', seq, time: clock,
        data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'A durable decision ' + seq }] },
      })
      harvest.onEvent(session, { type: 'assistant/message', seq: seq + 1, data: { message: { content: 'Answer' } } })
      await harvest.onSessionIdle(session, seq + 1)
      clock += 20000
    }
    assert.deepEqual(store.pendingProjects(), ['p'])
    assert.equal(modelRuns, 0)
    clock = initialTime + 59999
    await harvest.drainTasks()
    assert.equal(modelRuns, 0)
    clock++
    await harvest.drainTasks()
    assert.equal(modelRuns, 1)
    assert.equal(store.cursor('p', session.id).last_seq, 4)
    assert.equal(store.pendingTaskCount('p'), 0)
  } finally {
    harvest.stop()
    store.closeAll()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('three-turn mode counts completed rounds per conversation and carries work across restarts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-three-turns-'))
  let store = new MemoryStore(dir)
  const calls = []
  let clock = Date.now()
  function extractor() {
    return createExtractor({ store, scopeOf: () => ({ scope: 'p' }),
      llm: { async *stream(request) { calls.push(request); yield { type: 'text-delta', text: '{"batch_summary":"confirmed"}' } } },
      resolveModel: () => ({ provider: 'fixture', model: 'fixture' }),
      getPolicy: () => normalizePolicy({ turnsPerBatch: 3 }), now: () => clock })
  }
  let harvest = extractor()
  const session = { id: 'a' }, other = { id: 'b' }
  function record(session, seq) {
    harvest.onEvent(session, { type: 'user/message', seq, time: clock,
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'User decision ' + seq }] } })
    harvest.onEvent(session, { type: 'assistant/message', seq: seq + 1, data: { message: { content: 'Answer' } } })
  }
  try {
    record(session, 1); await harvest.onSessionIdle(session, 2)
    await harvest.onSessionIdle(session, 2)
    record(other, 1); await harvest.onSessionIdle(other, 2)
    record(session, 3); await harvest.onSessionIdle(session, 4)
    clock += 60000
    await harvest.drainTasks()
    assert.equal(calls.length, 0)
    harvest.stop(); store.closeAll()
    store = new MemoryStore(dir); harvest = extractor()
    record(session, 5); record(session, 7)
    await harvest.onSessionIdle(session, 6)
    assert.equal(calls.length, 1)
    const text = calls[0].messages[1].content[0].text
    assert.match(text, /User decision 1/)
    assert.match(text, /User decision 3/)
    assert.match(text, /User decision 5/)
    assert.doesNotMatch(text, /User decision 7/)
    assert.equal(store.cursor('p', 'a').last_seq, 6)
    assert.equal(store.cursor('p', 'b'), undefined)
  } finally { harvest.stop(); store.closeAll(); rmSync(dir, { recursive: true, force: true }) }
})

test('waiting progress follows the saved turn count or timer and disappears when a batch starts', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-turn-progress-'))
  const store = new MemoryStore(dir)
  let clock = Date.now()
  const start = clock
  let policy = normalizePolicy({ turnsPerBatch: 3 })
  const captured = []
  const worker = createExtractor({ store, scopeOf: () => ({ scope: 'p' }), now: () => clock,
    getPolicy: () => policy, resolveModel: () => ({ provider: 'fixture', model: 'fixture' }),
    llm: { async *stream(request) {
      captured.push(request)
      assert.deepEqual(progress(), { summarized: captured.length === 1 ? 0 : 2 })
      yield { type: 'text-delta', text: '{"batch_summary":"confirmed"}' }
    } },
  })
  t.after(() => { worker.stop(); store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  const session = { id: 'a' }
  const progress = () => store.sessionsForManagement('p', policy)[0]?.turnProgress
  async function record(seq) {
    worker.onEvent(session, { type: 'user/message', seq, data: { source: { kind: 'user' }, content: 'Input ' + seq } })
    worker.onEvent(session, { type: 'assistant/message', seq: seq + 1, data: { message: { content: 'Answer' } } })
    await worker.onSessionIdle(session, seq + 1)
  }
  await record(1)
  assert.deepEqual(progress(), { summarized: 0, waiting: { turns: 1, target: 3 } })
  policy = normalizePolicy({ turnsPerBatch: 1 })
  assert.deepEqual(progress(), { summarized: 0 })
  policy = normalizePolicy({ turnsPerBatch: 2 })
  assert.deepEqual(progress(), { summarized: 0, waiting: { turns: 1, target: 2 } })
  await record(3)
  assert.equal(captured.length, 1)
  assert.match(captured[0].messages[1].content[0].text, /Input 1.*Input 3/)
  assert.deepEqual(progress(), { summarized: 2 })
  policy = normalizePolicy({ captureMode: 'interval', intervalMinutes: 2 })
  clock = start + 1000
  await record(5)
  assert.deepEqual(progress(), { summarized: 2, deadline: start + 121000 })
  clock = start + 120999
  await worker.drainTasks()
  assert.equal(captured.length, 1)
  clock += 1
  await worker.drainTasks()
  assert.equal(captured.length, 2)
  assert.deepEqual(progress(), { summarized: 3 })
})

test('automatic recall can be disabled and a numeric result cap is enforced', async () => {
  const query = 'deployment procedure'
  let active = false
  const hits = [1, 2, 3].map(id => ({ id, fact_key: 'deployment-' + id, content: query,
    version: 1, status: 'active', score: 1, lane: 'lexical' }))
  let searches = 0
  const recall = createAutoRecall({
    store: {
      search() { searches++; return hits },
      currentReference(_, id) { return hits.find(hit => hit.id === id) },
    },
    scopeOf: () => ({ scope: 'p' }),
    getPolicy: () => normalizePolicy({ autoRecall: active, recallLimit: 1 }),
  })
  const input = {
    agent: { id: 'active' },
    messages: [{ source: { kind: 'user' }, content: [{ type: 'text', text: query }] }],
  }
  assert.equal(await recall.prepare(input), undefined)
  assert.equal(searches, 0)
  active = true
  const hasResult = await recall.prepare(input)
  assert.equal(hasResult.message.source.references.length, 1)
  assert.equal(searches, 1)
})

test('interval ignores tools and waits across a restart until the final answer closes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-pairing-'))
  let store = new MemoryStore(dir), clock = Date.now()
  const calls = [], session = { id: 'a' }
  const worker = () => createExtractor({ store, scopeOf: () => ({ scope: 'p' }), now: () => clock,
    getPolicy: () => ({ captureMode: 'interval', intervalMinutes: 1 }),
    resolveModel: () => ({ provider: 'mock', model: 'mock' }),
    llm: { async *stream(request) {
      calls.push(request)
      yield { type: 'text-delta', text: '{"batch_summary":"完整问答"}' }
    } },
  })
  let harvest = worker()
  t.after(() => { harvest.stop(); store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  const user = (seq, text) => harvest.onEvent(session, { type: 'user/message', seq, data: { source: { kind: 'user' }, content: text } })
  const answer = (seq, content, interrupted) => harvest.onEvent(session, { type: 'assistant/message', seq, data: { interrupted, message: { content } } })
  const tool = seq => harvest.onEvent(session, { type: 'tool/result', seq, data: { message: { content: 'PRIVATE TOOL OUTPUT' } } })
  const end = (seq, reason) => harvest.onSessionIdle(session, seq, reason)
  tool(1); await end(2, 'completed')
  user(3, 'abandoned'); answer(4, 'partial', true); await end(5, 'aborted')
  user(6, 'question')
  answer(7, [{ type: 'text', text: 'intermediate' }, { type: 'tool-call', name: 'demo' }])
  tool(8)
  clock += 60001
  await harvest.drainTasks()
  await harvest.onSessionDisposed(session)
  assert.equal(calls.length, 0)
  harvest.stop(); store.closeAll(); store = new MemoryStore(dir); harvest = worker()
  answer(9, [{ type: 'reasoning', text: 'hidden' }, { type: 'text', text: 'final' }])
  await end(10, 'completed')
  assert.equal(calls.length, 1)
  assert.deepEqual(JSON.parse(calls[0].messages[1].content[0].text).body.turns,
    [{ source_seq: 6, user: 'question', assistant: 'final' }])
  assert.equal(calls[0].maxTokens, 1600)
  assert.equal(store.cursor('p', 'a').last_seq, 9)
})

test('three long completed turns split between pairs; an unfinished fourth stays pending', t => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-pair-budget-')), store = new MemoryStore(dir)
  t.after(() => { store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  for (let i = 0; i < 3; i++) {
    const user = 1 + i * 3
    store.captureEvents('p', 'a', [
      { format: 1, seq: user, kind: 'user', text: '问'.repeat(2400) },
      { format: 1, seq: user + 1, kind: 'assistant', text: '答'.repeat(2400) },
    ])
    store.noteCompletedTurn('p', 'a', user + 2)
  }
  store.captureEvent('p', 'a', { format: 1, seq: 10, kind: 'user', text: 'waiting' })
  store.sealCompletedTurns('p', 3)
  const tasks = store.dbFor('p').prepare('SELECT payload FROM memory_task ORDER BY rowid').all().map(r => JSON.parse(r.payload))
  assert.deepEqual(tasks.map(j => j.events.map(e => e.seq)), [[1,2,4,5], [7,8]])
  assert.equal(store.sealInbox('p', { sessionId: 'a' }), 0)
  assert.equal(store.dbFor('p').prepare('SELECT seq FROM memory_inbox WHERE task_id IS NULL').get().seq, 10)
})

test('one host turn keeps both user messages, verifies their separate sources and counts once', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-multiple-inputs-'))
  const store = new MemoryStore(dir)
  const calls = [], session = { id: 'multi-input' }
  const events = [
    { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: '以后先验收。' } },
    { type: 'assistant/message', seq: 2, data: { message: { content: '中间回复' } } },
    { type: 'user/message', seq: 3, data: { source: { kind: 'user' }, content: '今后保留测试结果。' } },
    { type: 'assistant/message', seq: 4, data: { message: { content: '收到两项要求。' } } },
  ]
  const worker = createExtractor({ store, scopeOf: () => ({ scope: 'p' }),
    resolveModel: () => ({ provider: 'fixture', model: 'fixture' }),
    llm: { async *stream(request) {
      calls.push(JSON.parse(request.messages[1].content[0].text).body.turns)
      yield { type: 'text-delta', text: JSON.stringify({ batch_summary: '先验收，保留结果。',
        direction: [
          { fact_key: 'accept-first', content: '先验收。', action: 'upsert', source_seqs: [1], quote: '以后先验收。' },
          { fact_key: 'keep-results', content: '保留测试结果。', action: 'upsert', source_seqs: [3], quote: '今后保留测试结果。' },
        ] }) }
    } },
  })
  t.after(() => { worker.stop(); store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  for (const event of events) worker.onEvent(session, event)
  await worker.onSessionIdle(session, 5, 'completed')
  assert.deepEqual(calls, [[{ source_seq: 1, user: '以后先验收。',
    additional_users: [{ source_seq: 3, user: '今后保留测试结果。' }], assistant: '收到两项要求。' }]])
  const [batch] = store.sessionsForManagement('p')[0].summaries
  assert.deepEqual([batch.firstTurn, batch.lastTurn], [1, 1])
  const detail = store.batchDetail('p', session.id, batch.id)
  assert.deepEqual(detail.turns, [{ user: 1, assistant: 4, additionalUsers: [3] }])
  assert.equal(store.coreIds('p').size, 2)
  const host = { get: key => key === 'sessions' ? new Map([[session.id, { snapshotEvents: () => events }]]) : undefined }
  assert.deepEqual(await readBatchSources(host, session.id, detail.turns), [{
    user: { seq: 1, text: '以后先验收。' }, additionalUsers: [{ seq: 3, text: '今后保留测试结果。' }],
    assistant: { seq: 4, text: '收到两项要求。' },
  }])
})

test('v9 upgrade preserves complete queued pairs and acknowledges tool-only legacy jobs without a request', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-v9-queue-'))
  let store = new MemoryStore(dir)
  t.after(() => { store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  const p = 'old', session = 's'
  const ev = (seq, kind, text) => ({ format: 1, seq, kind, text })
  store.enqueueTask(p, session, 'extract', { lastSeq: 1, events: [ev(1, 'tool', 'old tools')] })
  store.enqueueTask(p, session, 'extract', { lastSeq: 5, events: [ev(2, 'user', 'question'), ev(3, 'tool', 'private'),
    ev(4, 'assistant', 'final'), ev(5, 'user', 'unanswered')] })
  store.dbFor(p).exec("UPDATE meta SET value = '9' WHERE key = 'schema_version'")
  store.closeAll()
  store = new MemoryStore(dir)
  const calls = []
  const worker = createExtractor({ store, scopeOf: () => ({ scope: p }), resolveModel: () => ({ provider: 'mock', model: 'mock' }),
    llm: { async *stream(request) { calls.push(request); yield { type: 'text-delta', text: '{"batch_summary":"one pair"}' } } } })
  await worker.drainTasks()
  worker.stop()
  assert.equal(calls.length, 1)
  assert.deepEqual(JSON.parse(calls[0].messages[1].content[0].text).body.turns,
    [{ source_seq: 2, user: 'question', assistant: 'final' }])
  assert.equal(store.pendingTaskCount(p), 0)
  assert.equal(store.cursor(p, session).last_seq, 5)
})

test('batch provenance reads exact events from the live session and only missing ones from storage', async () => {
  const liveReads = []
  const diskReads = []
  let closed = 0
  const ctx = { get(service) {
    if (service === 'sessions') return { get: id => id === 'origin' ? { snapshotEvents(start, end) {
      liveReads.push([start, end])
      return start === 7 ? [{ seq: 7, type: 'user/message', data: { source: { kind: 'user' }, content: '第一句话' } }] : []
    } } : undefined }
    if (service === 'sessionPersistence') return { async open(id, mode) {
      assert.deepEqual([id, mode], ['origin', 'read'])
      return { async read(seq, count) {
        diskReads.push([seq, count])
        return { events: seq === 13 ? [{ seq, type: 'assistant/message', data: { message: { content: '最终回答' } } }] : [] }
      }, async close() { closed++ } }
    } }
  } }
  const result = await readBatchSources(ctx, 'origin', [{ user: 7, additionalUsers: [10], assistant: 13 }])
  assert.deepEqual(liveReads, [[7, 8], [10, 11], [13, 14]])
  assert.deepEqual(diskReads, [[10, 1], [13, 1]])
  assert.equal(closed, 1)
  assert.deepEqual(result, [{ user: { seq: 7, text: '第一句话' }, additionalUsers: [{ seq: 10, text: null }],
    assistant: { seq: 13, text: '最终回答' } }])
})
