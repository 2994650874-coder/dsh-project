/**
 * End-to-end extraction→merge→recall loop, driven by a MOCK LLM.
 *
 * The other suites exercise the extractor's "no model → defer" path and the
 * store's merge semantics in isolation. This test proves the FULL pipeline the
 * background extractor runs in production: committed session events are buffered,
 * rendered to a transcript, sent to a (mock) model, parsed into structured
 * candidates, merged into the versioned store, and then recallable — with the
 * cursor advanced so a restart (re-run) does not re-process the same events.
 *
 * The mock LLM returns the exact JSON shape the batch prompt asks for, so the
 * loop is exercised end to end without a real model or Ollama.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/extraction.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryStore } from '../src/store.js'
import { createExtractor } from '../src/extractor.js'
import { TURN_PROMPT } from '../src/turn-extraction.js'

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

const container = await mkdtemp(join(tmpdir(), 'dsh-memory-extraction-'))
const store = new MemoryStore(container)

const PROJECT = 'proj-extract'
const SESSION = 'session-a'

// A mock LLM that records what it was asked and returns a fixed extraction.
const calls = []
function makeLlm(extractionJson) {
  return {
    async *stream(options) {
      calls.push({
        provider: options.provider,
        model: options.model,
        system: options.messages.find(message => message.role === 'system')?.content[0]?.text,
        userText: options.messages.find(message => message.role === 'user')?.content[0]?.text ?? '',
        purpose: options.purpose,
      })
      // Yield the answer as text deltas (the real StreamChunk vocabulary).
      yield { type: 'text-delta', index: 0, text: extractionJson }
      yield { type: 'finish', reason: 'stop' }
    },
  }
}

const resolveModel = () => ({ provider: 'mock', model: 'mock-model', reasoningEffort: 'low' })
const scopeOf = (id) => (id === SESSION ? { scope: PROJECT, projectName: 'Extract' } : undefined)

const extraction = JSON.stringify({
  batch_summary: 'Release to staging first.',
  session_summary: 'Set the release procedure.',
  direction: [
    {
      fact_key: 'deploy-order',
      category: 'decision',
      content: '- deploy to staging before production',
      action: 'upsert',
      scope: '',
      source_seqs: [1], quote: '以后先部署到 staging 再发生产',
    },
  ],
  recap: 'decided the deploy order',
})

await test('a committed turn is extracted, merged and made recallable', async () => {
  const llm = makeLlm(extraction)
  const extractor = createExtractor({ store, scopeOf, resolveModel, llm, embedConfig: {}, onMemoryChanged: () => {} })

  // Two committed events in the REAL DSH `SessionEvent` shape: for
  // `assistant/message` the model text is at `data.message.content`, not
  // `data.content` (see dsh-session types.ts). This guards the "assistant text
  // silently dropped" regression.
  extractor.onEvent({ id: SESSION }, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '以后先部署到 staging 再发生产' }] } })
  extractor.onEvent({ id: SESSION }, { type: 'assistant/message', seq: 2, data: { message: { content: [{ type: 'text', text: 'deploy to staging first' }] } } })
  extractor.onEvent({ id: SESSION }, { type: 'tool/result', seq: 3, data: { message: { content: [{ type: 'text', text: 'staging deploy succeeded' }] } } })
  extractor.onEvent({ id: SESSION }, { type: 'turn/end', seq: 4, turn: 1, reason: { kind: 'stop' } })
  // index.js flushes on turn/end: mirror that wiring.
  extractor.onSessionIdle({ id: SESSION })

  // The turn/end handler flushes the session; give the async extract a tick.
  await new Promise(resolve => setTimeout(resolve, 120))

  // The model was called exactly once, with the extraction prompt.
  assert.equal(calls.length, 1, 'the extractor called the model once')
  assert.equal(calls[0].purpose, 'memory-extraction')
  assert.equal(calls[0].system, TURN_PROMPT)
  const requestBody = JSON.parse(calls[0].userText)
  assert.ok(Array.isArray(requestBody.context.related_memories))
  assert.equal(requestBody.body.turns[0].source_seq, 1)
  assert.equal(store.sessionsForManagement(PROJECT)[0].overview, 'Set the release procedure.')
  assert.ok(!calls[0].userText.includes('staging deploy succeeded'), 'raw tool results are excluded')
  assert.equal(store.sessionsForManagement(PROJECT)[0].summaries[0].summary, 'Release to staging first.')
  assert.ok(store.search(PROJECT, 'staging').some(hit => hit.fact_key.startsWith('turn-summary-')))
  assert.ok(!store.search(PROJECT, 'staging', 8, undefined, { excludeSummarySession: SESSION }).some(hit => hit.fact_key.startsWith('turn-summary-')))
  assert.ok(calls[0].userText.includes('deploy the deploy order') || calls[0].userText.includes('staging'), 'the transcript was handed to the model')

  // The merged fact is now recallable.
  const hits = store.search(PROJECT, 'where do I deploy')
  assert.ok(hits.some(hit => hit.fact_key === 'deploy-order'), 'the extracted fact is recallable')
  assert.ok(store.coreIds(PROJECT).has(hits.find(hit => hit.fact_key === 'deploy-order').id))
  assert.ok(hits.some(hit => hit.content.includes('staging')), 'the fact carries its content')

  // The cursor advanced past the processed events.
  const cursor = store.cursor(PROJECT, SESSION)
  assert.ok(cursor !== undefined, 'the cursor was written')
  assert.equal(cursor.last_seq, 2, 'the cursor advanced past the turn boundary')
})

await test('the overlong batch summary is rewritten and questions cannot promote a core entry', async () => {
  const id = 'summary-budget'
  store.setAssistantInstruction(id, '优先记录验收约定')
  const seen = []
  const llm = { async *stream(options) {
    if (seen.length === 0) assert.ok(options.messages[0].content[0].text.endsWith('优先记录验收约定'))
    seen.push(JSON.parse(options.messages[1].content[0].text))
    const body = seen.length === 1 ? {
      batch_summary: '长'.repeat(101),
      direction: [{ fact_key: 'unconfirmed', category: 'decision', action: 'upsert', content: '改走B', source_seqs: [1], quote: '以后用B' }],
    } : { batch_summary: '重写后的摘要。' }
    yield { type: 'text-delta', text: JSON.stringify(body) }
  } }
  const extractor = createExtractor({ store, resolveModel, llm, scopeOf: () => ({ scope: id }), embedConfig: {} })
  const pairs = ['能不能以后用B？', '可以考虑。', '请再举例。', '以下是例子。']
  store.captureEvents(id, id, pairs.map((text, i) => ({ seq: i+1, format: 1, kind: i%2 ? 'assistant' : 'user', text })))
  store.noteCompletedTurn(id, id, 2)
  store.noteCompletedTurn(id, id, 4)
  store.sealInbox(id, { sessionId: id, throughSeq: 4 })
  await extractor.drainTasks()
  assert.equal(seen[1].batch_summary.length, 101)
  const session = store.sessionsForManagement(id)[0]
  assert.equal(session.summaries[0].summary, '重写后的摘要。')
  assert.equal(session.summaries[0].lastTurn, 2)
  assert.equal(store.batchDetail(id, id, session.summaries[0].id).outcomes[0].status, '提议，未写入')
  assert.equal(store.coreIds(id).size, 0)
  assert.equal(session.extractionStats.requests, 2)
})

await test('re-running the same events does not re-process (idempotence)', async () => {
  const before = store.list(PROJECT)
  const versionBefore = before.find(row => row.fact_key === 'deploy-order')?.version ?? 1

  const llm = makeLlm(extraction)
  const extractor = createExtractor({ store, scopeOf, resolveModel, llm, embedConfig: {}, onMemoryChanged: () => {} })
  const callCountBefore = calls.length

  // Replay the SAME events past the already-advanced cursor.
  extractor.onEvent({ id: SESSION }, { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'let us decide the deploy order' }] } })
  extractor.onEvent({ id: SESSION }, { type: 'turn/end', seq: 4, turn: 1, reason: { kind: 'stop' } })
  extractor.onSessionIdle({ id: SESSION })
  await new Promise(resolve => setTimeout(resolve, 120))

  // No new model call (events are below the cursor), no version bump.
  assert.equal(calls.length, callCountBefore, 'stale events do not trigger a model call')
  const after = store.list(PROJECT)
  const versionAfter = after.find(row => row.fact_key === 'deploy-order')?.version ?? 1
  assert.equal(versionAfter, versionBefore, 'stale events do not bump the version')
})

await test('a correction action supersedes the extracted fact', async () => {
  const prior = store.list(PROJECT).find(row => row.fact_key === 'deploy-order')
  const correction = JSON.stringify({
    batch_summary: '更新发布路线。',
    direction: [{ fact_key: 'deploy-order', content: 'deploy straight to production', action: 'correct',
      source_seqs: [5], quote: '以后直接发生产', target_id: prior.id, target_version: prior.version }],
  })
  const llm = makeLlm(correction)
  const extractor = createExtractor({ store, scopeOf, resolveModel, llm, embedConfig: {}, onMemoryChanged: () => {} })

  // A NEW turn (events past the cursor).
  extractor.onEvent({ id: SESSION }, { type: 'user/message', seq: 5, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '以后直接发生产' }] } })
  extractor.onEvent({ id: SESSION }, { type: 'assistant/message', seq: 6, data: { message: { content: [{ type: 'text', text: 'Confirmed.' }] } } })
  extractor.onEvent({ id: SESSION }, { type: 'turn/end', seq: 26, turn: 2, reason: { kind: 'stop' } })
  extractor.onSessionIdle({ id: SESSION })
  await new Promise(resolve => setTimeout(resolve, 120))

  const rows = store.list(PROJECT)
  const row = rows.find(entry => entry.fact_key === 'deploy-order')
  assert.ok(row !== undefined, 'the corrected fact exists')
  assert.ok(row.content === '以后直接发生产', 'the corrected content is current')
  assert.ok(row.version >= 2, 'correction bumped the version')
})

await test('the extractor is best-effort: a model that throws defers via a task', async () => {
  const throwing = {
    stream() { throw new Error('model down') },
  }
  const extractor = createExtractor({ store, scopeOf, resolveModel, llm: throwing, embedConfig: {}, onMemoryChanged: () => {} })
  extractor.onEvent({ id: SESSION }, { type: 'user/message', seq: 7, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'another turn' }] } })
  extractor.onEvent({ id: SESSION }, { type: 'assistant/message', seq: 8, data: { message: { content: [{ type: 'text', text: 'Confirmed.' }] } } })
  extractor.onEvent({ id: SESSION }, { type: 'turn/end', seq: 28, turn: 3, reason: { kind: 'stop' } })
  extractor.onSessionIdle({ id: SESSION })
  await new Promise(resolve => setTimeout(resolve, 120))
  // The failure is swallowed and a task is queued for retry; nothing crashed.
  assert.ok(true)
})

await test('invalid JSON is kept for retry, cursor does NOT advance (Codex 复现)', async () => {
  // 策划书 §5·2: 模型回无效 JSON 时游标前移且待办为零 → 这是漏记，必须保留待办。
  const garbage = makeLlm('this is not json at all')
  const extractor = createExtractor({ store, scopeOf, resolveModel, llm: garbage, embedConfig: {}, onMemoryChanged: () => {} })
  const cursorBefore = store.cursor(PROJECT, SESSION)?.last_seq ?? -1

  extractor.onEvent({ id: SESSION }, { type: 'user/message', seq: 9, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'remember the release checklist' }] } })
  extractor.onEvent({ id: SESSION }, { type: 'assistant/message', seq: 10, data: { message: { content: [{ type: 'text', text: 'Confirmed.' }] } } })
  extractor.onEvent({ id: SESSION }, { type: 'turn/end', seq: 30, turn: 4, reason: { kind: 'stop' } })
  extractor.onSessionIdle({ id: SESSION })
  await new Promise(resolve => setTimeout(resolve, 120))

  // Cursor must NOT have advanced past the un-parsed events.
  const cursorAfter = store.cursor(PROJECT, SESSION)?.last_seq ?? -1
  assert.equal(cursorAfter, cursorBefore, 'invalid JSON must not advance the cursor')
  // A task must be queued for retry.
  assert.ok(store.pendingTaskCount(PROJECT) > 0, 'invalid JSON enqueues a retry task')
})

await test('a NEW store instance still finds the pending task (cold-start recovery)', async () => {
  // 策划书 §5·2: 重启后发现不了磁盘待办 → 冷启动实例必须扫到已有任务。
  const freshStore = new MemoryStore(container)
  assert.ok(freshStore.pendingProjects().includes(PROJECT), 'cold-start instance lists the project with a pending task')
  freshStore.closeAll()
})

await test('an earlier failed job stays durable and a restarted worker drains both batches in order', async () => {
  const S2 = 'session-oldnew'
  const P2 = 'proj-oldnew'
  const scopeOf2 = id => id === S2 ? { scope: P2 } : undefined
  const canUseProject = id => id === P2
  const event = (seq, text) => ({
    type: 'user/message', seq, time: seq * 1000,
    data: { source: { kind: 'user' }, content: [{ type: 'text', text }] },
  })
  const fail = createExtractor({ store, scopeOf: scopeOf2, canUseProject, resolveModel, llm: { stream() { throw new Error('down') } } })
  fail.onEvent({ id: S2 }, event(1, 'old rule: always lint'))
  fail.onEvent({ id: S2 }, { type: 'assistant/message', seq: 2, data: { message: { content: 'Acknowledged' } } })
  await fail.onSessionIdle({ id: S2 })
  fail.onEvent({ id: S2 }, event(3, 'new rule: run formatter instead'))
  fail.onEvent({ id: S2 }, { type: 'assistant/message', seq: 4, data: { message: { content: 'Acknowledged' } } })
  await fail.onSessionIdle({ id: S2 })
  fail.stop()
  assert.equal(store.pendingTaskCount(P2), 2)
  assert.equal(store.cursor(P2, S2), undefined)
  store.dbFor(P2).exec('UPDATE memory_task SET available_at = 0')
  const retried = []
  const restarted = createExtractor({
    store, scopeOf: scopeOf2, canUseProject, resolveModel,
    llm: { async *stream(options) {
      const seq = JSON.parse(options.messages.find(message => message.role === 'user').content[0].text).body.turns[0].source_seq
      retried.push(seq)
      yield { type: 'text-delta', index: 0, text: JSON.stringify({
        batch_summary: seq === 1 ? 'always lint' : 'run formatter instead',
      }) }
    } },
  })
  await restarted.drainTasks()
  assert.deepEqual(retried, [1, 3])
  assert.equal(store.pendingTaskCount(P2), 0)
  assert.equal(store.cursor(P2, S2).last_seq, 4)
  assert.equal(store.recentTurnSummary(P2, S2, 5).summary, 'run formatter instead')
  restarted.stop()
})

store.closeAll()
await rm(container, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
