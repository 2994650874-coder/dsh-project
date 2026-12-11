/**
 * Host-side HTTP surface tests: the memory panel route, project scoping, and
 * forget/archive actions, driven through a minimal fake webServer.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/http.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MemoryStore } from '../src/store.js'
import { installMemoryRoutes } from '../src/http.js'
import { createSessionTurns } from '../src/session-turns.js'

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

const tmp = mkdtempSync(join(tmpdir(), 'dsh-memory-http-'))
const store = new MemoryStore(tmp)
const registry = {
  get: (id) => (id === 'proj-a' ? { id: 'proj-a', name: 'A' } : undefined),
  projectOfPath: cwd => cwd === '/project-a' ? { id: 'proj-a' } : undefined,
  projectOfSession: id => registry.projectOfPath(services.sessions?.get(id)?.effectiveDirectory),
}

let handler = null
const services = {}
const ctx = {
  logger: { info: () => {}, warn: () => {} },
  effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {} },
  get: (name) => (name === 'webServer' ? { register: ({ handler: h }) => { handler = h } } : services[name]),
}

installMemoryRoutes(ctx, store, registry, undefined, undefined, createSessionTurns(ctx))
assert.ok(handler !== undefined, 'handler was registered')

/** @param {string} url */
function req(url, method = 'GET', body = undefined) {
  return {
    method,
    url,
    headers: { host: '127.0.0.1' },
    [Symbol.asyncIterator]: async function* () {
      if (body !== undefined) yield Buffer.from(body)
    },
  }
}

/** @returns {Promise<{status:number, body:any}>} */
function drive(request) {
  return new Promise((resolve) => {
    let status = 0
    let payload = ''
    const res = {
      writeHead: (code) => { status = code },
      end: (data) => {
        payload = typeof data === 'string' ? data : Buffer.from(data).toString('utf8')
        resolve({ status, body: JSON.parse(payload) })
      },
    }
    handler(request, res).catch(error => resolve({ status: 500, body: { error: error.message } }))
  })
}

// Seed one fact.
store.putMemory('proj-a', { factKey: 'deploy-target', content: '- deploy to staging', action: 'upsert' })

await test('favorites address a real completed reply without creating a memory', async () => {
  const events = [
    { seq: 0, type: 'turn/start', data: { turn: 8 } },
    { seq: 1, type: 'user/message', data: { source: { kind: 'user' }, text: '哪里继续？' } },
    { seq: 2, type: 'assistant/message', data: { message: { id: 'answer-1', content: '先补悬空节点' } } },
    { seq: 3, type: 'turn/end', data: { reason: { kind: 'completed' } } },
  ]
  const session = { seq: 4, header: { cwd: '/project-a' }, effectiveDirectory: '/project-a',
    snapshotEvents: (start = 0, end = Infinity) => events.filter(row => row.seq >= start && row.seq < end) }
  services.sessions = new Map([['session-favorite', session]])
  const route = '/project-memory/favorites/session'
  const input = { sessionId: 'session-favorite', messageId: 'answer-1', saved: true, projectId: 'proj-a' }
  const post = (url, body) => drive(req(url, 'POST', JSON.stringify(body)))
  const favorites = '/project-memory/projects/proj-a/favorites'
  const messages = []
  let closeFeed
  await handler(req(route + '-feed?sessionId=session-favorite'), {
    writeHead: status => assert.equal(status, 200),
    write: line => messages.push(JSON.parse(line.slice(6))),
    once: (event, close) => { assert.equal(event, 'close'); closeFeed = close },
  })
  try {
    assert.equal(messages.at(-1).projectId, 'proj-a')
    assert.equal((await post(route, { ...input, projectId: 'wrong' })).status, 404)
    const { body } = await post(route, input)
    assert.ok(body.id)
    assert.equal((await post(route, input)).body.id, body.id)
    assert.deepEqual((await drive(req(route + '?sessionId=session-favorite'))).body.messageIds, ['answer-1'])
    assert.deepEqual(messages.at(-1).messageIds, ['answer-1'])
    assert.equal(store.search('proj-a', '悬空节点', 10).length, 0)
    const detail = await drive(req(favorites + '?id=' + body.id))
    assert.equal(detail.body.turn.number, 8)
    assert.equal(detail.body.turn.user.text, '哪里继续？')
    assert.equal(detail.body.turn.assistant.text, '先补悬空节点')
    session.effectiveDirectory = '/other'
    store.notifyManagement(undefined, 'favorite-scope')
    assert.deepEqual(messages.at(-1), { messageIds: [] })
    assert.deepEqual((await drive(req(route + '?sessionId=session-favorite'))).body, { messageIds: [] })
    assert.equal((await post(route, input)).status, 404)
    assert.equal((await drive(req(favorites + '?id=' + body.id))).body.turn, undefined)
    session.effectiveDirectory = '/project-a'
    store.notifyManagement(undefined, 'favorite-scope')
    assert.deepEqual(messages.at(-1).messageIds, ['answer-1'])
    assert.equal((await post(favorites, { id: body.id })).body.saved, false)
    assert.equal((await drive(req(favorites))).body.favorites.length, 0)
    assert.equal((await post(route, { ...input, saved: false })).body.saved, false)
  } finally { closeFeed(); delete services.sessions }
})

await test('list returns a project\'s memories', async () => {
  const out = await drive(req('/project-memory/projects/proj-a/list'))
  assert.equal(out.status, 200)
  assert.ok(Array.isArray(out.body.memories))
  assert.ok(out.body.memories.some(m => m.factKey === 'deploy-target'))
})

await test('list returns 404 for an unknown project', async () => {
  const out = await drive(req('/project-memory/projects/nope/list'))
  assert.equal(out.status, 404)
})

await test('read returns a memory with versions', async () => {
  const list = await drive(req('/project-memory/projects/proj-a/list'))
  const id = list.body.memories[0].id
  const out = await drive(req(`/project-memory/projects/proj-a/read?memoryId=${id}`))
  assert.equal(out.status, 200)
  assert.ok(Array.isArray(out.body.memory.versions))
})

await test('forget marks the memory forgotten', async () => {
  const list = await drive(req('/project-memory/projects/proj-a/list'))
  const id = list.body.memories[0].id
  const out = await drive(req('/project-memory/projects/proj-a/forget', 'POST', JSON.stringify({ memoryId: id })))
  assert.equal(out.status, 200)
  assert.equal(out.body.forgotten, true)
  const after = await drive(req('/project-memory/projects/proj-a/list'))
  assert.ok(!after.body.memories.some(m => m.id === id), 'forgotten memory leaves the active list')
})

await test('dispute list includes both origins and preserves disabled memories for management', async () => {
  const initial = store.putMemory('proj-a', { factKey: 'model-selection', content: 'BGE-M3', sourceSession: 'session-a' })
  store.putMemory('proj-a', { factKey: 'model-selection', action: 'dispute', content: 'Qwen3',
    sourceSession: 'session-b', sourceRefs: [{ seq: 18, text: 'Qwen3' }] })
  const recall = enabled => drive(req('/project-memory/projects/proj-a/recall', 'POST', JSON.stringify({ memoryId: initial.id, enabled })))
  assert.equal((await recall(false)).status, 200)
  const list = await drive(req('/project-memory/projects/proj-a/list?status=disputed'))
  const item = list.body.memories.find(memory => memory.id === initial.id)
  assert.equal(item.enabled, false)
  assert.equal(item.status, 'disputed')
  assert.equal(item.sourceSession, 'session-a')
  assert.equal(item.conflicts[0].sourceSession, 'session-b')
  assert.equal(item.conflicts[0].sourceRefs[0].seq, 18)
  assert.equal((await recall(true)).status, 200)
  assert.equal(store.read('proj-a', initial.id).status, 'disputed')
  store.putMemory('proj-a', { factKey: 'model-selection', action: 'correct', content: 'BGE-M3' })
  assert.equal(store.conflictEvidence('proj-a').length, 0)
})

await test('management can resolve titles, show pending progress, and run read-only recall', async () => {
  const base = '/project-memory/projects/proj-a/'
  const id = 'session-ui'
  services.sessionTitle = { get: session => ({ title: session.title }) }
  services.sessions = new Map([[id, { title: '记忆界面演示' }]])
  store.putMemory('proj-a', { factKey: 'ui-recall-example', content: 'unique ui recall proof', sourceSession: id })
  store.captureEvent('proj-a', id, { seq: 5 })
  const list = await drive(req(base + 'list?status=archived'))
  const session = list.body.sessions.find(row => row.id === id)
  assert.equal(session.count, 1)
  assert.equal(session.progress, 'queued')
  const titles = await drive(req(base + 'titles?id=' + id + '&id=other-project'))
  assert.deepEqual(titles.body.titles, { [id]: '记忆界面演示' })
  const search = () => drive(req(base + 'search', 'POST', JSON.stringify({ query: 'unique ui recall proof' })))
  assert.ok((await search()).body.hits.some(hit => hit.sourceSession === id))
  store.setArchivedSessions([id])
  assert.ok(!(await search()).body.hits.some(hit => hit.sourceSession === id))
  store.setArchivedSessions([])
})

await test('resolving and reselecting a disputed memory updates recall and retains evidence', async () => {
  const base = '/project-memory/projects/proj-a/'
  const project = 'proj-a'
  const original = store.putMemory(project, { factKey: 'dispute-resolution', content: 'original unique decision text', sourceSession: 'first' })
  const challenge = (content, sourceSession, sourceTime) => store.putMemory(project, {
    factKey: 'dispute-resolution', content, sourceSession, sourceTime, action: 'dispute', automatic: true,
  })
  const record = async () => (await drive(req(base + 'list'))).body.memories.find(row => row.id === original.id)
  const settle = (revision, choiceId) => drive(req(base + 'resolve-conflict', 'POST', JSON.stringify({ memoryId: original.id, revision, choiceId })))
  challenge('alternative unique decision text', 'second', Date.now() + 1000)
  const attempted = (await record()).conflictCase
  challenge('third unique decision text', 'third', Date.now() + 2000)
  assert.equal((await settle(attempted.revision, attempted.choices[1].id)).status, 409)
  const dispute = (await record()).conflictCase
  const alternative = dispute.choices.find(choice => choice.sourceSession === 'second')
  assert.equal((await settle(dispute.revision, alternative.id)).body.version, 2)
  assert.equal(store.read(project, original.id).content, 'alternative unique decision text')
  assert.ok(!store.search(project, 'original').some(hit => hit.id === original.id))
  const settled = (await record()).conflictCase
  assert.equal(settled.selectedId, alternative.id)
  assert.equal((await settle(settled.revision, alternative.id)).body.version, 2)
  assert.equal((await settle(settled.revision, 'current')).body.version, 3)
  const history = store.read(project, original.id)
  assert.equal(history.content, 'original unique decision text')
  assert.equal(history.versions.length, 3)
  assert.equal(history.evidence.filter(row => row.stance === 'oppose').length, 2)
  challenge('old delayed decision evidence', 'fourth', Date.now() - 1000)
  assert.equal((await record()).status, 'active')
  challenge('new later disagreement', 'fourth', Date.now() + 3000)
  const reopened = await record()
  assert.equal(reopened.status, 'disputed')
  assert.equal(reopened.conflictCase.choices.length, 2)
})

await test('disabling is reversible and deleting excludes future capture across reopen', async () => {
  const project = 'proj-a', source = 'remove-source', other = 'other-remove-source'
  const base = '/project-memory/projects/proj-a/'
  const policy = mode => drive(req(base + 'session-policy', 'POST', JSON.stringify({ sessionId: source, mode })))
  const list = async () => (await drive(req(base + 'list'))).body
  const hasSource = data => data.sessions.some(row => row.id === source)
  const standalone = store.putMemory(project, {
    factKey: 'remove-only-source', content: 'test removal single source', sourceSession: source,
  }).id
  const shared = store.putMemory(project, {
    factKey: 'remove-shared-source', content: 'test removal shared source', sourceSession: source,
  }).id
  store.putMemory(project, {
    factKey: 'remove-shared-source', content: 'disputed alternative for shared source',
    sourceSession: other, sourceTime: Date.now() + 1000, automatic: true, action: 'dispute',
  })
  store.setCursor(project, source, 10)
  assert.equal((await policy('blocked')).status, 200)
  assert.ok(hasSource(await list()))
  assert.ok(store.readManagement(project, standalone))
  assert.equal(store.read(project, standalone), undefined)
  assert.equal(store.captureEvent(project, source, { seq: 11 }), 0)
  services.sessions = new Map([[source, { seq: 12 }]])
  assert.equal((await policy('normal')).status, 200)
  assert.ok(store.read(project, standalone))
  assert.equal(store.captureEvent(project, source, { seq: 11 }), 0)
  assert.equal(store.captureEvent(project, source, { seq: 12 }), 1)
  services.sessions = undefined
  store.setArchivedSessions([source])
  assert.equal((await policy('clear')).status, 200)
  assert.ok(hasSource(await list()))
  assert.equal(store.readManagement(project, standalone), undefined)
  assert.equal(store.readManagement(project, shared), undefined)
  assert.equal((await policy('remove')).status, 200)
  assert.ok(!hasSource(await list()))
  assert.ok((await list()).sessions.some(row => row.id === other))
  store.closeAll()
  assert.ok(!hasSource(await list()))
  store.setArchivedSessions([])
  assert.equal(store.captureEvent(project, source, { seq: 10 }), 0)
  assert.ok(!hasSource(await list()))
  assert.equal(store.captureEvent(project, source, { seq: 13 }), 0)
  assert.ok(!hasSource(await list()))
  assert.ok(store.blockedResolutionSources(project).has(source))
  assert.equal((await policy('normal')).status, 404)
  assert.equal((await policy('remove')).status, 200)
})

await test('session extraction statistics preserve attempts and only include observed cache counters', async () => {
  const project = 'proj-a', source = 'stats-source'
  const memory = store.putMemory(project, { factKey: 'stats-source-fact', content: 'retained note', sourceSession: source })
  for (let i = 0; i < 3; i++) store.noteExtractionRequest(project, source)
  store.noteExtractionUsage(project, source, { inputTokens: 20, outputTokens: 6 })
  store.noteExtractionUsage(project, source, { inputTokens: 9, cacheReadTokens: 80, cacheWriteTokens: 11, outputTokens: 4 })
  store.closeAll()
  const list = async () => (await drive(req('/project-memory/projects/proj-a/list'))).body
  const result = (await list()).sessions.find(item => item.id === source)
  assert.equal(result.count, 1)
  assert.deepEqual(result.extractionStats, { requests: 3, usageSamples: 2, cacheSamples: 1,
    uncachedTokens: 9, cacheReadTokens: 80, cacheWriteTokens: 11, outputTokens: 10 })
  store.forget(project, memory.id)
  assert.equal((await list()).sessions.find(item => item.id === source).count, 0)
  store.setSessionPolicy(project, source, 'remove')
  store.noteExtractionUsage(project, source, { inputTokens: 2, cacheReadTokens: 0, outputTokens: 1 })
  assert.equal((await list()).sessions.some(item => item.id === source), false)
})

await test('assistant settings save per project, persist, validate and reset to the default', async () => {
  const path = '/project-memory/projects/proj-a/assistant-settings'
  const read = () => drive(req(path))
  const save = instruction => drive(req(path, 'POST', JSON.stringify({ instruction })))
  const initial = (await read()).body
  assert.ok(initial.instruction)
  assert.equal((await save('优先记录验收约定')).status, 200)
  store.closeAll()
  const saved = (await read()).body
  assert.equal(saved.instruction, '优先记录验收约定')
  assert.equal(saved.defaultInstruction, initial.instruction)
  assert.equal((await drive(req('/project-memory/projects/nope/assistant-settings'))).status, 404)
  assert.equal((await save('a'.repeat(initial.maxLength + 1))).status, 400)
  assert.deepEqual((await save('')).body, initial)
})

await test('batch detail reads only the source events authorized by that batch', async () => {
  const id = 'source-for-batch'
  store.commitExtraction('proj-a', id, 5, [], undefined, Date.now(), [{ source: 1, end: 4, summary: '批次摘要' }],
    { source: 1, summary: '批次摘要', overview: '会话目标', turns: [{ user: 1, assistant: 4 }], rejected: [] })
  const batchUsage = { inputTokens: 70, cacheReadTokens: 30, outputTokens: 8 }
  store.noteExtractionRequest('proj-a', id, '5')
  store.noteExtractionUsage('proj-a', id, batchUsage, '5')
  store.noteExtractionRequest('proj-a', id, 'newer')
  store.noteExtractionUsage('proj-a', id, { inputTokens: 200, outputTokens: 4 }, 'newer')
  store.closeAll()
  services.sessions = new Map([[id, { snapshotEvents: () => [
    { seq: 1, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '原用户消息' }] } },
    { seq: 2, type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '不在该批授权范围' }] } },
    { seq: 4, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '原助手回答' }] } } },
  ] }]])
  const query = '/project-memory/projects/proj-a/batch-detail?sessionId=' + id + '&batchId=5'
  const result = await drive(req(query))
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.turns, [{ user: { seq: 1, text: '原用户消息' }, assistant: { seq: 4, text: '原助手回答' } }])
  assert.equal(result.body.overview, '会话目标')
  const stored = (await drive(req('/project-memory/projects/proj-a/list'))).body.sessions.find(session => session.id === id)
  assert.equal(stored.extractionStats.requests, 2)
  assert.equal(stored.summaries[0].extractionStats.requests, 1)
  assert.equal(result.body.extractionStats.cacheReadTokens, 30)
  assert.equal(result.body.extractionStats.requests, 1)
  services.sessions = undefined
  assert.equal((await drive(req(query))).body.turns[0].user.text, null)
  store.setSessionPolicy('proj-a', id, 'remove')
  assert.equal((await drive(req(query))).status, 404)
  assert.equal(store.batchUsage('proj-a', id, '5'), undefined)
})

await test('paused batch uses the host turn numbers and leaves older batch stats absent', async () => {
  const id = 'session-paused-batch'
  const payload = { events: [{ kind: 'user', seq: 7 }, { kind: 'assistant', seq: 8 }] }
  const rows = [
    { seq: 6, type: 'turn/start', data: { turn: 28 } },
    { seq: 9, type: 'turn/end', data: { reason: { kind: 'completed' } } },
  ]
  store.commitExtraction('proj-a', id, 5, [], undefined, Date.now(), [{ source: 2, end: 4, summary: '旧批次' }],
    { source: 2, summary: '旧批次', overview: '已完成：旧批次', turns: [{ user: 2, assistant: 4, number: 27 }], rejected: [] })
  const db = store.dbFor('proj-a')
  db.prepare(`INSERT INTO memory_task (id, project_id, session_id, kind, payload, created_at, attempts, last_error)
    VALUES (?,?,?,'extract',?,?,5,?)`).run('paused-demo', 'proj-a', id, JSON.stringify(payload), Date.now(), '测试暂停')
  services.sessions = new Map([[id, { seq: 10, snapshotEvents: (start = 0, end = Infinity) =>
    rows.filter(row => row.seq >= start && row.seq < end) }]])
  try {
    const result = (await drive(req('/project-memory/projects/proj-a/list'))).body.sessions.find(session => session.id === id)
    assert.deepEqual(result.failedBatchTurns, [28])
    assert.deepEqual(result.overviewTurns, [27])
    assert.equal(result.summaries[0].extractionStats, undefined)
  } finally {
    store.setSessionPolicy('proj-a', id, 'remove')
    delete services.sessions
  }
})

await test('batch detail shows the actual replaced core version and session overview', async () => {
  const project = 'proj-a'
  const sessionId = 'replacement-detail'
  const original = store.putMemory(project, {
    factKey: 'replacement-test-direction', content: '旧方向', category: 'decision', sourceSession: sessionId,
  })
  const commit = (source, overview, entries = []) => store.commitExtraction(project, sessionId, source + 1, entries,
    undefined, Date.now(), [], { source, summary: '批次摘要', overview, rejected: [], turns: [{ user: source, assistant: source + 1 }] })
  const detail = async lastSeq => (await drive(req('/project-memory/projects/proj-a/batch-detail?sessionId=' + sessionId + '&batchId=' + lastSeq))).body
  const update = { factKey: 'replacement-test-direction', content: '新方向', category: 'decision', core: true,
    action: 'correct', targetId: original.id, targetVersion: original.version, sourceSession: sessionId, sourceTime: Date.now() + 1 }

  commit(1, '旧会话摘要')
  assert.equal((await detail(2)).replacedOverview, undefined)
  commit(3, '新会话摘要', [update])
  const replaced = await detail(4)
  assert.equal(replaced.overview, '新会话摘要')
  assert.equal(replaced.replacedOverview, '旧会话摘要')
  assert.deepEqual(replaced.outcomes, [{ category: 'decision', content: '新方向', status: '已保留为核心记忆', replaced: '旧方向' }])
  commit(5, '新会话摘要', [update])
  const unchanged = await detail(6)
  assert.equal(unchanged.overview, null)
  assert.equal(unchanged.replacedOverview, undefined)
  assert.equal(unchanged.outcomes[0].status, '来源版本已变化，未写入')
  assert.equal(unchanged.outcomes[0].replaced, undefined)
  store.setSessionPolicy(project, sessionId, 'remove')
})

await test('cleanup previews missing sessions and rechecks before removing project records', async () => {
  const project = 'proj-a'
  const path = '/project-memory/projects/proj-a/cleanup'
  const missing = new Set(['cleanup-gone', 'cleanup-restored', 'cleanup-stale-live'])
  const ids = [...missing, 'cleanup-live', 'cleanup-archived', 'cleanup-unreadable']
  for (const id of ids) store.setCursor(project, id, 2)
  store.setArchivedSessions(new Set(['cleanup-archived']))
  services.sessions = new Map([['cleanup-live', {}], ['cleanup-stale-live', {}]])
  services.sessionPersistence = {
    async open(id, mode) {
      assert.equal(mode, 'read')
      if (id === 'cleanup-unreadable') throw Object.assign(new Error('Access denied'), { code: 'EACCES' })
      if (missing.has(id)) throw Object.assign(new Error('Session not found'), {
        name: 'SessionPersistenceNotFoundError', sessionId: id,
      })
      return { async close() {} }
    },
  }
  try {
    const preview = await drive(req(path))
    assert.equal(preview.status, 200)
    assert.deepEqual(preview.body.missing.sort(), ['cleanup-gone', 'cleanup-restored', 'cleanup-stale-live'])
    assert.deepEqual(preview.body.unverified, ['cleanup-unreadable'])
    assert.equal(store.sessionMode(project, 'cleanup-gone'), 'normal')
    missing.delete('cleanup-restored')
    const confirmed = await drive(req(path, 'POST', JSON.stringify({ sessionIds: [...ids, 'unowned'] })))
    assert.equal(confirmed.status, 200)
    assert.deepEqual(confirmed.body.removed.sort(), ['cleanup-gone', 'cleanup-stale-live'])
    const remaining = new Set(store.sessionsForManagement(project).map(row => row.id))
    assert.equal(remaining.has('cleanup-gone'), false)
    for (const id of ids.filter(id => !confirmed.body.removed.includes(id))) assert.equal(remaining.has(id), true)
    assert.equal(store.canCaptureSession(project, 'cleanup-gone'), false)
  } finally {
    delete services.sessions
    delete services.sessionPersistence
    store.setArchivedSessions(new Set())
  }
})

await test('editing independent memory versions its text, preserves its source and rejects stale edits', async () => {
  const project = 'proj-a'
  const route = '/project-memory/projects/proj-a'
  const original = store.writeMemory(project, {
    factKey: 'manual-note-test', category: 'procedure', sourceSession: 'edit-source',
    sourceEventStart: 31, sourceEventEnd: 32, content: 'old memory sentence',
  })
  const summary = store.writeMemory(project, { factKey: 'turn-summary-' + 'd'.repeat(30), content: 'batch summary' })
  store.setRecallEnabled(project, original.id, false)
  async function edit(record, content) {
    return drive(req(route + '/edit', 'POST', JSON.stringify({ memoryId: record.id, version: record.version, content })))
  }
  assert.equal((await edit(summary, 'rewrite batch')).status, 409)
  assert.equal((await edit(original, 'replacement memory sentence')).status, 200)
  assert.equal((await edit(original, 'stale request')).status, 409)
  const memory = store.readManagement(project, original.id)
  assert.equal(memory.version, 2)
  assert.equal(memory.content, 'replacement memory sentence')
  assert.equal(memory.source_session, 'edit-source')
  assert.equal(memory.source_event_start, 31)
  assert.equal(memory.recall_enabled, 0)
  assert.ok(memory.versions.some(version => version.content === 'old memory sentence'))
  const list = (await drive(req(route + '/list'))).body.memories
  assert.equal(list.find(item => item.id === summary.id).turnSummary, true)
  assert.equal(list.find(item => item.id === original.id).turnSummary, false)
  for (const record of [original, summary]) {
    assert.equal((await drive(req(route + '/forget', 'POST', JSON.stringify({ memoryId: record.id })))).status, 200)
  }
})

await test('a non-loopback Host header is refused', async () => {
  const request = req('/project-memory/projects/proj-a/list')
  request.headers.host = 'evil.example.com'
  const out = await drive(request)
  assert.equal(out.status, 403)
})

store.closeAll()
rmSync(tmp, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
