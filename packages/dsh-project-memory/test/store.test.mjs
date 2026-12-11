/**
 * Offline tests for the versioned SQLite memory store.
 *
 * Exercises the durable rules that matter: FTS5 lexical recall, vector cosine
 * recall, merge/correct/dispute semantics, forget/archive, cursor idempotence,
 * and scope isolation between projects. No Harness and no model call is required.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/store.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SCHEMA_VERSION, MemoryStore, MEMORY_STATUS, hashScope } from '../src/store.js'
import { normalize } from '../src/recall.js'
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

const container = await mkdtemp(join(tmpdir(), 'dsh-memory-store-'))
const store = new MemoryStore(container)
const storeB = new MemoryStore(container)

await test('putMemory inserts a new fact as active v1', () => {
  const row = store.putMemory('proj-a', { factKey: 'Retry Policy', content: '- 4xx is a warning, not an error', action: 'upsert' })
  assert.equal(row.version, 1)
  assert.equal(row.status, MEMORY_STATUS.ACTIVE)
})

await test('lexical search finds a fact by keyword', () => {
  const hits = store.search('proj-a', '4xx warning')
  assert.ok(hits.length >= 1)
  assert.ok(hits.some(hit => hit.content.includes('warning')))
})

await test('upsert merges a compatible duplicate without version churn content loss', () => {
  store.putMemory('proj-a', { factKey: 'retry-policy', content: '- 4xx is a warning, not an error', action: 'upsert' })
  const row = store.read('proj-a', store.list('proj-a')[0].id)
  assert.ok(row.version >= 2)
  assert.ok(row.content.includes('warning'))
})

await test('correct supersedes the old version and stays active', () => {
  const before = store.list('proj-a')[0]
  const result = store.putMemory('proj-a', { factKey: 'retry-policy', content: '- 5xx is the only error', action: 'correct' })
  assert.equal(result.status, MEMORY_STATUS.ACTIVE)
  assert.equal(result.version, before.version + 1)
  const row = store.read('proj-a', before.id)
  assert.ok(row.content.includes('5xx'))
  assert.ok(row.versions.length >= 2)
})

await test('dispute marks the row disputed and records opposing evidence', () => {
  const before = store.list('proj-a', MEMORY_STATUS.ACTIVE)[0]
  const result = store.putMemory('proj-a', { factKey: 'retry-policy', content: '- actually all codes error', action: 'dispute' })
  assert.equal(result.status, MEMORY_STATUS.DISPUTED)
  const row = store.read('proj-a', before.id)
  assert.ok(row.evidence.some(entry => entry.stance === 'oppose'))
})

await test('scoped exception does not displace the general rule', () => {
  store.putMemory('proj-a', { factKey: 'retry-policy', content: '- 5xx is the only error', action: 'correct' })
  const general = store.list('proj-a', MEMORY_STATUS.ACTIVE).find(row => row.fact_key === 'retry-policy')
  store.putMemory('proj-a', { factKey: 'retry-policy', content: '- 429 also errors, only during off-peak', action: 'upsert', scope: 'off-peak' })
  const after = store.list('proj-a', MEMORY_STATUS.ACTIVE)
  // The general rule is intact, unmodified, and its id unchanged.
  assert.ok(after.some(row => row.id === general.id), 'general rule id unchanged')
  const generalNow = store.read('proj-a', general.id)
  assert.equal(generalNow.content, '- 5xx is the only error', 'general rule content must not absorb the scoped exception')
  // The scoped exception exists as its own fact with the scope recorded.
  const scoped = after.find(row => row.fact_key !== 'retry-policy' && row.scope === 'off-peak')
  assert.ok(scoped !== undefined, 'a scoped exception row exists')
  assert.ok(scoped.content.includes('429'), 'the scoped exception carries its own content')
})

await test('forget removes from recall and plants a re-import guard', () => {
  store.putMemory('proj-a', { factKey: 'temp-decision', content: '- never do X', action: 'upsert' })
  const row = store.list('proj-a', MEMORY_STATUS.ACTIVE).find(r => r.fact_key === 'temp-decision')
  store.forget('proj-a', row.id)
  assert.equal(store.isForgotten('proj-a', 'temp-decision'), true)
  const hits = store.search('proj-a', 'never do X')
  assert.ok(!hits.some(hit => hit.id === row.id))
})

await test('archive keeps the row out of the daily index but readable', () => {
  store.putMemory('proj-a', { factKey: 'archived-note', content: '- old habit', action: 'upsert' })
  const row = store.list('proj-a', MEMORY_STATUS.ACTIVE).find(r => r.fact_key === 'archived-note')
  store.archive('proj-a', row.id)
  const archived = store.list('proj-a', MEMORY_STATUS.ARCHIVED)
  assert.ok(archived.some(r => r.id === row.id))
})

await test('cursor advances and is idempotent per (project, session)', () => {
  store.setCursor('proj-a', 'session-1', 12)
  const cursor = store.cursor('proj-a', 'session-1')
  assert.equal(cursor.session_id, 'session-1')
  assert.equal(cursor.last_seq, 12)
  store.setCursor('proj-a', 'session-1', 12)
  assert.equal(store.cursor('proj-a', 'session-1').last_seq, 12)
})

await test('cursor is monotonic: a stale setCursor cannot rewind (Codex 复现镜像)', () => {
  // 策划书 §5·2: 较新回合成功后，旧待办重试不能把游标往回调。
  store.setCursor('proj-a', 'session-mono', 10)
  store.setCursor('proj-a', 'session-mono', 3)
  assert.equal(store.cursor('proj-a', 'session-mono').last_seq, 10, 'cursor must not rewind')
})

await test('two sessions in one project keep independent cursors', () => {
  store.setCursor('proj-a', 'session-1', 12)
  store.setCursor('proj-a', 'session-2', 4)
  assert.equal(store.cursor('proj-a', 'session-1').last_seq, 12)
  assert.equal(store.cursor('proj-a', 'session-2').last_seq, 4)
  assert.equal(store.cursor('proj-a', 'session-3'), undefined)
})

await test('projects are isolated: proj-b cannot see proj-a facts', () => {
  storeB.putMemory('proj-b', { factKey: 'unrelated', content: '- totally different fact' })
  const hits = storeB.search('proj-b', 'warning')
  assert.ok(!hits.some(hit => hit.content.includes('warning')))
  // proj-a still sees its own corrected fact ("5xx") — isolation is about
  // cross-project leakage, not about the earlier "warning" wording.
  const aHits = store.search('proj-a', '5xx only error')
  assert.ok(aHits.length >= 1)
})

await test('explicit re-remember revives a forgotten fact', () => {
  // The forget tombstone guards SILENT re-import (the extractor skips the key),
  // but an explicit `projectMemory_remember` is a conscious re-assert and must
  // bring the fact back to active — not leave it a permanent kill switch.
  const created = store.putMemory('proj-a', { factKey: 'revive-me', content: '- original' })
  store.forget('proj-a', created.id)
  assert.ok(store.isForgotten('proj-a', 'revive-me'), 'tombstone recorded')
  assert.equal(store.list('proj-a').some(r => r.id === created.id), false, 'forgotten row leaves active list')
  const revived = store.putMemory('proj-a', { factKey: 'revive-me', content: '- reasserted' })
  assert.equal(revived.status, MEMORY_STATUS.ACTIVE, 're-remember must revive')
  assert.equal(revived.id, created.id, 'same row revived, not a duplicate')
  assert.equal(store.isForgotten('proj-a', 'revive-me'), false, 'tombstone cleared')
  const row = store.read('proj-a', created.id)
  assert.equal(row.status, MEMORY_STATUS.ACTIVE)
  assert.ok(row.content.includes('reasserted'))
})

await test('model-facing read refuses a forgotten row, management read still sees it (Codex 复现)', () => {
  // 策划书 §6: 模型用已知 ID 也读不到已忘记内容；管理面板仍可查看状态/历史。
  const created = store.putMemory('proj-a', { factKey: 'forgotten-secret', content: '- secret gone' })
  store.forget('proj-a', created.id)
  assert.equal(store.read('proj-a', created.id), undefined, 'read refuses forgotten')
  assert.equal(store.isForgotten('proj-a', 'forgotten-secret'), true, 'tombstone still recorded')
  const mgmt = store.readManagement('proj-a', created.id)
  assert.ok(mgmt !== undefined, 'management read still sees the row')
  assert.equal(mgmt.status, MEMORY_STATUS.FORGOTTEN)
})

await test('vector recall finds a fact by semantic similarity', () => {
  // Stamp a vector on a fresh fact, then query a paraphrased form.
  const vector = normalize(Array.from({ length: 8 }, (_, i) => (i === 0 ? 1 : 0.1)))
  store.putMemory('proj-a', {
    factKey: 'build-command',
    content: '- build with pnpm run build',
    action: 'upsert',
    embedding: vector,
  })
  const queryVector = normalize(Array.from({ length: 8 }, (_, i) => (i === 0 ? 0.9 : 0.15)))
  const hits = store.search('proj-a', 'how do I compile the project', 5, queryVector)
  assert.ok(hits.some(hit => hit.fact_key === 'build-command'))
})

await test('vector recall degrades to lexical when no vector is supplied', () => {
  const hits = store.search('proj-a', 'pnpm run build')
  assert.ok(hits.some(hit => hit.fact_key === 'build-command'))
})

await test('per-memory recall toggle preserves status and content and excludes both recall lanes', () => {
  const row = store.putMemory('proj-a', { factKey: 'toggle-example', content: 'unique recall toggle example', embedding: [1, 0] })
  assert.equal(store.setRecallEnabled('proj-a', row.id, false), true)
  assert.equal(store.read('proj-a', row.id), undefined)
  assert.equal(store.readManagement('proj-a', row.id).recall_enabled, 0)
  assert.equal(store.currentReference('proj-a', row.id).version, row.version)
  assert.ok(!store.search('proj-a', 'unique recall toggle example', 8, [1, 0]).some(hit => hit.id === row.id))
  assert.equal(store.setRecallEnabled('proj-a', row.id, true), true)
  assert.ok(store.search('proj-a', 'unique recall toggle example').some(hit => hit.id === row.id))
})

await test('conversation policies pause capture, archive recall reversibly, and clear leased work', () => {
  const p = 'proj-session-policy', id = 'session-policy-a'
  const original = store.putMemory(p, { factKey: 'policy-example', content: 'unique conversation policy example', sourceSession: id })
  assert.equal(store.captureEvents(p, id, [{ seq: 1, kind: 'user', text: 'ask' }, { seq: 2, kind: 'assistant', text: 'answer' }]), 2)
  store.noteCompletedTurn(p, id)
  store.sealInbox(p, { sessionId: id })
  const task = store.claimTask(p)
  assert.ok(task)
  store.setArchivedSessions([id])
  assert.equal(store.read(p, original.id), undefined)
  assert.equal(store.search(p, 'unique conversation policy example').length, 0)
  assert.equal(store.sessionsForManagement(p)[0].archived, true)
  assert.equal(store.captureEvent(p, id, { seq: 3 }), 0)
  assert.equal(store.commitExtraction(p, id, 2, [], task), false)
  store.setArchivedSessions([])
  assert.equal(store.read(p, original.id).status, 'active')
  store.setSessionPolicy(p, id, 'paused', 3)
  assert.ok(store.read(p, original.id))
  assert.equal(store.captureEvent(p, id, { seq: 4 }), 0)
  store.setSessionPolicy(p, id, 'blocked', 4)
  assert.equal(store.read(p, original.id), undefined)
  store.setSessionPolicy(p, id, 'normal', 5)
  assert.ok(store.read(p, original.id))
  assert.equal(store.captureEvent(p, id, { seq: 5 }), 0)
  assert.equal(store.captureEvent(p, id, { seq: 6, kind: 'user', text: 'ask' }), 1)
  store.captureEvent(p, id, { seq: 7, kind: 'assistant', text: 'answer' })
  store.noteCompletedTurn(p, id)
  store.sealInbox(p, { sessionId: id })
  const stale = store.claimTask(p)
  store.setSessionPolicy(p, id, 'clear', 6)
  assert.equal(store.readManagement(p, original.id), undefined)
  assert.equal(store.commitExtraction(p, id, 6, [], stale), false)
  assert.equal(store.captureEvent(p, id, { seq: 8 }), 1)
})

await test('vector maintenance skips sealed sources and drops work that finishes after sealing', () => {
  const id = store.writeMemory('embedding-policy', {
    factKey: 'test-setting', content: 'Synthetic embedding backfill fact', sourceSession: 'archived-origin',
  }).id
  const profile = 'audit-embedding-v1'
  const ids = () => store.pendingEmbeddings('embedding-policy', profile).map(row => row.id)
  assert.deepEqual(ids(), [id])
  store.setArchivedSessions(['archived-origin'])
  try {
    assert.deepEqual(ids(), [])
    store.saveEmbedding('embedding-policy', id, 1, profile, [1, 0])
  } finally {
    store.setArchivedSessions([])
  }
  assert.deepEqual(ids(), [id])
  store.saveEmbedding('embedding-policy', id, 1, profile, [1, 0])
  assert.deepEqual(ids(), [])
})

await test('store schema refuses an unknown version', () => {
  // Open a DB, bump its schema_version, and confirm refusal (the honest fail).
  const db = store.dbFor('proj-a')
  db.prepare(`UPDATE meta SET value = '999' WHERE key = 'schema_version'`).run()
  db.close()
  store.dbs.delete('proj-a')
  assert.throws(() => store.dbFor('proj-a'), /schema version 999/)
  // Restore for remaining teardown.
  store.dbs.delete('proj-a')
})

await test('store migrates v1 to the current version and adds source and queue columns', () => {
  // Open a fresh project DB, force it back to v1 with the OLD memory_versions
  // shape (no source_event columns), then reopen and confirm migration adds them.
  const store2 = new MemoryStore(container)
  const db2 = store2.dbFor('proj-migrate')
  // Simulate a v1 DB: drop the new columns and stamp v1.
  db2.exec('ALTER TABLE memories DROP COLUMN recall_enabled')
  db2.exec('ALTER TABLE memory_versions DROP COLUMN source_event_start')
  db2.exec('ALTER TABLE memory_versions DROP COLUMN source_event_end')
  db2.prepare(`UPDATE meta SET value = '1' WHERE key = 'schema_version'`).run()
  db2.close()
  store2.dbs.delete('proj-migrate')
  // Reopen: migration should add the columns and stamp the current schema version.
  const db3 = store2.dbFor('proj-migrate')
  const cols = db3.prepare(`PRAGMA table_info(memory_versions)`).all().map(c => c.name)
  assert.ok(cols.includes('source_event_start'), 'source_event_start added')
  assert.ok(cols.includes('source_event_end'), 'source_event_end added')
  const ver = db3.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get().value
  assert.equal(Number(ver), SCHEMA_VERSION)
  assert.ok(db3.prepare('PRAGMA table_info(memories)').all().some(col => col.name === 'recall_enabled'))
  store2.closeAll()
})

// ── extract helpers still behave ─────────────────────────────────────────

await test('batch output requires a batch summary and rejects old or malformed answers', () => {
  assert.equal(readBatchOutput('{"batch_summary":"summary"}').batchSummary, 'summary')
  assert.throws(() => readBatchOutput('{"memories":[]}'))
  assert.throws(() => readBatchOutput('not json'))
})

await test('hashScope is deterministic', () => {
  assert.equal(hashScope('off-peak'), hashScope('off-peak'))
  assert.notEqual(hashScope('off-peak'), hashScope('on-peak'))
})

store.closeAll()
storeB.closeAll()
await rm(container, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
