import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { MemoryStore } from '../src/store.js'
import { createMemoryTools } from '../src/tools.js'
import { createExtractor } from '../src/extractor.js'
import { createAutoRecall } from '../src/autorecall.js'
import { validateCoreUpdates } from '../src/turn-extraction.js'

function database(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-memory-audit-'))
  const store = new MemoryStore(dir)
  t.after(() => { store.closeAll(); rmSync(dir, { recursive: true, force: true }) })
  return store
}

test('Chinese names remain distinct through the tool and unsupported keys never merge', async t => {
  const store = database(t)
  const tools = createMemoryTools({ store, scopeOf: () => ({ scope: 'p' }) })
  const remember = tools.find(item => item.name === 'projectMemory_remember')
  const save = (factKey, content) => remember.execute({ factKey, content }, { sessionId: 's' })
  const first = await save('部署流程', '蓝绿部署')
  const second = await save('发布顺序', '先做回归')
  assert.notEqual(first.id, second.id)
  assert.equal((await save('部署流程', '保留回滚点')).id, first.id)
  await assert.rejects(save('!!!', '不应写入'))
  await assert.rejects(save('项'.repeat(81), '不应截断合并'))
  assert.equal(store.list('p').length, 2)
  assert.equal(store.read('p', second.id).content, '先做回归')
})

test('short literal, scoped and cross-session hits remain available underneath stronger ineligible matches', async t => {
  const store = database(t)
  const good = store.writeMemory('p', { factKey: 'turn-summary-foreign', content: '蓝绿部署流程 Canary',
    sourceSession: 'other', embedding: [0.9, 0.1] })
  for (let i = 0; i < 22; i++) {
    store.writeMemory('p', { factKey: 'turn-summary-own-' + i, content: '部署流程 Canary', sourceSession: 'current', embedding: [1, 0] })
    store.writeMemory('p', { factKey: 'out-of-scope-' + i, content: '部署流程 Canary', scope: 'nightly', embedding: [1, 0] })
  }
  const options = { excludeSummarySession: 'current', scopeText: '部署' }
  for (const query of ['部署', '部署流程', 'Canary']) {
    assert.equal(store.search('p', query, 1, undefined, options)[0].id, good.id, query)
  }
  assert.equal(store.search('p', '不同问法', 1, [1, 0], options)[0].id, good.id)
  const auto = createAutoRecall({ store, scopeOf: () => ({ scope: 'p' }) })
  const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text: '部署' }] }]
  const result = await auto.onPreStep({ agent: { id: 'current' }, messages }, async () => ({ kind: 'enter', messages }))
  assert.equal(result.messages[1].source.references[0].id, good.id)
  store.setRecallEnabled('p', good.id, false)
  assert.deepEqual(store.search('p', '部署', 1, undefined, options), [])
})

test('paused core is absent from the extraction request, restored on enable, and protected from an in-flight update', async t => {
  const store = database(t)
  const target = store.writeMemory('p', { factKey: 'stable', content: '以后用中文回复。', sourceSession: 'policy' })
  store.dbFor('p').prepare('INSERT INTO memory_core(memory_id) VALUES (?)').run(target.id)
  const bodies = []
  const worker = createExtractor({ store, scopeOf: () => ({ scope: 'p' }), resolveModel: () => ({ provider: 'test', model: 'test' }),
    llm: { async *stream(request) {
      const body = JSON.parse(request.messages[1].content[0].text)
      bodies.push(body)
      if (bodies.length === 3) store.setRecallEnabled('p', target.id, false)
      const change = { fact_key: 'stable', content: '以后用英语回复。', quote: '以后用英语回复。', action: 'correct',
        target_id: target.id, target_version: target.version, source_seqs: [body.body.turns[0].source_seq] }
      yield { type: 'text-delta', text: JSON.stringify({ batch_summary: '合成摘要', direction: bodies.length === 3 ? [change] : [] }) }
    } },
  })
  t.after(() => worker.stop())
  async function round(seq) {
    const session = { id: 'source' }
    worker.onEvent(session, { type: 'user/message', seq, data: { source: { kind: 'user' }, content: '以后用英语回复。' } })
    worker.onEvent(session, { type: 'assistant/message', seq: seq + 1, data: { message: { content: '收到。' } } })
    await worker.onSessionIdle(session, seq + 2, 'completed')
  }
  store.setRecallEnabled('p', target.id, false)
  await round(1)
  assert.deepEqual(bodies[0].context.related_memories, [])
  store.setRecallEnabled('p', target.id, true)
  await round(4)
  assert.deepEqual(bodies[1].context.related_memories.map(row => row.id), [target.id])
  await round(7)
  const saved = store.readManagement('p', target.id)
  assert.equal(saved.content, '以后用中文回复。')
  assert.equal(saved.version, target.version)
  store.setRecallEnabled('p', target.id, true)
  store.setArchivedSessions(['policy'])
  await round(10)
  assert.deepEqual(bodies[3].context.related_memories, [])
})

test('core content preserves the confirmed sentence including negation, while proposals remain session material', () => {
  function validate(text, quote) {
    const item = { fact_key: '答复语言', content: '以后用英语。', category: 'preference', action: 'upsert', quote, source_seqs: [5] }
    return validateCoreUpdates([item], [{ users: [{ seq: 5, text }] }], [])
  }
  assert.equal(validate('请始终以中文回复。', '请始终以中文回复。')[0].content, '请始终以中文回复。')
  assert.equal(validate('以后不要改用英语。', '以后不要改用英语')[0].content, '以后不要改用英语。')
  for (const text of ['能不能以后用英语？', '假设以后用英语。', '就按这个做。']) {
    assert.deepEqual(validate(text, text), [])
  }
})

test('a persistent failure stops model calls across restarts, while explicit retry drains in order', async t => {
  const store = database(t)
  const stage = (session, seq) => {
    store.captureEvents('p', session, [{ seq, kind: 'user', format: 1, text: '测试' },
      { seq: seq + 1, kind: 'assistant', format: 1, text: '好的' }], true)
    store.sealInbox('p', { sessionId: session })
  }
  stage('stalled', 1); stage('stalled', 3); stage('other', 1)
  for (let attempt = 1; attempt <= 5; attempt++) {
    const now = Date.now() + attempt * 600000
    const work = store.claimTask('p', now)
    assert.equal(work.session_id, 'stalled')
    assert.equal(work.payload.lastSeq, 2)
    store.retryTask('p', work, '整理请求超时', now)
  }
  store.closeAll()
  const other = store.claimTask('p', Date.now() + 99999999)
  assert.equal(other.session_id, 'other')
  store.commitExtraction('p', 'other', 2, [], other)
  assert.equal(store.claimTask('p', Date.now() + 99999999), undefined)
  assert.equal(store.sessionsForManagement('p').find(row => row.id === 'stalled').progress, 'failed')
  assert.equal(store.cursor('p', 'stalled'), undefined)
  assert.equal(store.resumeExtraction('p', 'stalled'), true)
  assert.equal(store.resumeExtraction('p', 'stalled'), false)
  for (const seq of [2, 4]) {
    const task = store.claimTask('p')
    assert.equal(task.payload.lastSeq, seq)
    assert.equal(store.commitExtraction('p', 'stalled', seq, [], task), true)
  }
  assert.equal(store.pendingTaskCount('p'), 0)
})
