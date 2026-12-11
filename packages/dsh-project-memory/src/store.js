/**
 * Project memory storage — one SQLite file per project.
 *
 * Layout: `<container>/<projectId>/memory/memory.sqlite`.
 *
 * This replaces the old markdown-file prototype with a queryable, versioned
 * store. It uses `node:sqlite` (DatabaseSync), the same engine the knowledge
 * base uses, so the memory plugin stays zero-dependency. Retrieval has two
 * lanes: an FTS5 trigram lexical index and an optional float32 vector column
 * (brute-force cosine scan, no ANN index) — see {@link recall.js}.
 *
 * Data model follows 项目记忆策划书 §4.2 minimum fields:
 *   projectId, memoryId (stable fact key), category, status, version,
 *   applicability scope, source session + event range, agent, time,
 *   and supersede / conflict relations.
 *
 * One row per fact key holds the CURRENT conclusion; `memory_versions` keeps
 * every generation so "why did this change" stays answerable. `memory_cursor`
 * makes the extraction pass idempotent across restarts; `memory_task` holds
 * deferred work so a crash mid-merge can retry without reprocessing events.
 *
 * @module @local/dsh-project-memory/src/store
 */

import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { searchMemory, containsScope } from './storage/search.js'
import { factKeyOf, isTurnSummaryKey } from './fact-key.js'
import { batchTurnEvents, completeTurns } from './turn-extraction.js'
import { initializeMemorySchema } from './storage/schema.js'

export { SCHEMA_VERSION } from './storage/schema.js'

/** Statuses a current memory row may carry. */
export const MEMORY_STATUS = Object.freeze({
  ACTIVE: 'active',
  DISPUTED: 'disputed',
  ARCHIVED: 'archived',
  FORGOTTEN: 'forgotten',
})

/** Max float32 vector bytes we store per memory row (dim * 4). */
export const MAX_EMBEDDING_BYTES = 4096 * 4
const MAX_EXTRACTION_ATTEMPTS = 5
const usageColumns = `requests, usage_samples AS usageSamples, cache_samples AS cacheSamples,
  uncached_tokens AS uncachedTokens, cache_read_tokens AS cacheReadTokens,
  cache_write_tokens AS cacheWriteTokens, output_tokens AS outputTokens`

/**
 * Open (or create) the memory store for one project.
 *
 * `DatabaseSync` is synchronous and cheap to open per project; the knowledge
 * engine opens its own per-project SQLite the same way, so no global pool is
 * needed. One DB per project id, opened lazily and cached.
 */
export class MemoryStore {
  /** @param {string} containerRoot absolute project-container root */
  constructor(containerRoot) {
    this.containerRoot = containerRoot
    /** @type {Map<string, import('node:sqlite').DatabaseSync>} */
    this.dbs = new Map()
    this.deletingProjects = new Set()
  }

  /**
   * Directory for one project's memory files.
   * @param {string} projectId
   */
  dirFor(projectId) {
    return join(this.containerRoot, safeSegment(projectId), 'memory')
  }

  /** @param {string} projectId */
  dbFor(projectId) {
    if (this.deletingProjects.has(projectId)) throw new Error('project memory is being removed')
    const existing = this.dbs.get(projectId)
    if (existing !== undefined) return existing
    const dir = this.dirFor(projectId)
    mkdirSync(dir, { recursive: true })
    const db = new DatabaseSync(join(dir, 'memory.sqlite'))
    try {
      db.exec('PRAGMA busy_timeout = 3000;')
      db.exec('PRAGMA foreign_keys = ON;')
      db.function('memory_scope_matches', { deterministic: true }, (text, scope) => Number(containsScope(text, scope)))
      initializeMemorySchema(db, operation => this.transaction(db, operation))
      db.exec('PRAGMA journal_mode = WAL;')
    } catch (error) {
      // A version-mismatch is a hard refuse; do not leak the open handle or
      // track a store the caller will never use.
      db.close()
      throw error
    }
    this.dbs.set(projectId, db)
    return db
  }

  transaction(db, operation) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  /** Close every open DB (teardown). */
  archivedSessions = new Set()
  archiveListeners = new Map()

  isLineageLocked(sessionId) {
    return this.lineage?.locked(sessionId) === true
  }

  notifyManagement(projectId, event) {
    for (const listener of this.archiveListeners.keys()) listener(projectId, event)
  }

  setArchivedSessions(ids) {
    const next = new Set(ids)
    if (next.size === this.archivedSessions.size && [...next].every(id => this.archivedSessions.has(id))) return
    this.archivedSessions = next
    this.notifyManagement()
  }

  sessionMode(projectId, sessionId) {
    const db = this.dbFor(projectId)
    if (db.prepare('SELECT 1 FROM memory_session_removed WHERE session_id = ?').get(sessionId)) return 'removed'
    return db.prepare('SELECT mode FROM memory_session_policy WHERE session_id = ?').get(sessionId)?.mode ?? 'normal'
  }

  canCaptureSession(projectId, sessionId) {
    return !this.archivedSessions.has(sessionId) && this.sessionMode(projectId, sessionId) === 'normal'
  }

  blockedMemoryIds(db, includeQuarantine = true, archivedAncestor) {
    const sources = this.blockedSourcesForResolution(db, archivedAncestor)
    const quarantine = 'SELECT memory_id FROM memory_quarantine' + (includeQuarantine ? '' : ' WHERE 0')
    if (sources === '[]') return JSON.stringify(db.prepare(quarantine).all().map(row => row.memory_id))
    const rows = db.prepare(`${quarantine} UNION SELECT id FROM memories
      WHERE write_origin IS NOT 'agent' AND id IN (
        SELECT id FROM memories WHERE source_session IN (SELECT value FROM json_each($sources))
        UNION SELECT memory_id FROM memory_versions WHERE source_session IN (SELECT value FROM json_each($sources))
        UNION SELECT memory_id FROM memory_evidence WHERE source_session IN (SELECT value FROM json_each($sources))
        UNION SELECT memory_id FROM memory_branch_prefix WHERE origin_session_id IN (SELECT value FROM json_each($sources))
      )`).all({ $sources: sources })
    return JSON.stringify(rows.map(row => row.memory_id))
  }

  blockedForManagement(projectId) {
    return new Set(JSON.parse(this.blockedMemoryIds(this.dbFor(projectId), false)))
  }

  noteExtractionRequest(projectId, sessionId, batchId) {
    const db = this.dbFor(projectId)
    this.transaction(db, () => {
      db.prepare(`INSERT INTO memory_session_usage (session_id, requests) VALUES (?, 1)
        ON CONFLICT(session_id) DO UPDATE SET requests = requests + 1`).run(sessionId)
      if (batchId) db.prepare(`INSERT INTO memory_batch_usage (session_id, batch_id, requests) VALUES (?, ?, 1)
        ON CONFLICT(session_id, batch_id) DO UPDATE SET requests = requests + 1`).run(sessionId, batchId)
    })
  }

  noteExtractionUsage(projectId, sessionId, usage, batchId) {
    const isCount = value => Number.isSafeInteger(value) && value >= 0
    if (!isCount(usage?.inputTokens) || !isCount(usage?.outputTokens)) return
    const hasCache = isCount(usage.cacheReadTokens)
    const db = this.dbFor(projectId)
    const changes = `SET usage_samples = usage_samples + 1, cache_samples = cache_samples + ?,
        uncached_tokens = uncached_tokens + ?, cache_read_tokens = cache_read_tokens + ?,
        cache_write_tokens = cache_write_tokens + ?, output_tokens = output_tokens + ?`
    const values = [Number(hasCache), hasCache ? usage.inputTokens : 0, hasCache ? usage.cacheReadTokens : 0,
      hasCache && isCount(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0, usage.outputTokens]
    this.transaction(db, () => {
      db.prepare(`UPDATE memory_session_usage ${changes} WHERE session_id = ?`).run(...values, sessionId)
      if (batchId) db.prepare(`UPDATE memory_batch_usage ${changes} WHERE session_id = ? AND batch_id = ?`)
        .run(...values, sessionId, batchId)
    })
  }

  batchUsage(projectId, sessionId, batchId) {
    return this.dbFor(projectId).prepare(`SELECT ${usageColumns} FROM memory_batch_usage WHERE session_id = ? AND batch_id = ?`)
      .get(sessionId, batchId)
  }

  failedBatchPositions(projectId, sessionId) {
    const task = this.dbFor(projectId).prepare(`SELECT payload FROM memory_task WHERE session_id = ? AND attempts >= ?
      ORDER BY created_at, rowid LIMIT 1`).get(sessionId, MAX_EXTRACTION_ATTEMPTS)
    const events = task ? JSON.parse(task.payload).events ?? [] : []
    return completeTurns(events).map(({ users, assistant }) => ({ user: users[0].seq, assistant: assistant.seq }))
  }

  assistantInstruction(projectId) {
    return this.dbFor(projectId).prepare("SELECT value FROM meta WHERE key = 'assistant_instruction'").get()?.value
  }

  setAssistantInstruction(projectId, instruction) {
    const db = this.dbFor(projectId)
    if (!instruction) db.prepare("DELETE FROM meta WHERE key = 'assistant_instruction'").run()
    else db.prepare("INSERT INTO meta (key, value) VALUES ('assistant_instruction', ?) "
      + 'ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(instruction)
  }

  sessionOverview(projectId, sessionId) {
    return this.dbFor(projectId).prepare('SELECT summary FROM memory_session_overview WHERE session_id = ?').get(sessionId)?.summary
  }

  batchDetail(projectId, sessionId, batchId) {
    const db = this.dbFor(projectId)
    const row = db.prepare('SELECT detail_json FROM memory_batch_detail WHERE session_id = ? AND batch_id = ?').get(sessionId, batchId)
    return row ? JSON.parse(row.detail_json) : undefined
  }

  batchDetailAtSource(projectId, sessionId, sourceSeq) {
    const row = this.dbFor(projectId).prepare('SELECT detail_json FROM memory_batch_detail WHERE session_id = ? AND source_seq = ?')
      .get(sessionId, sourceSeq)
    return row ? JSON.parse(row.detail_json) : undefined
  }

  /** Inherited reads are internal to lineage traversal and are clipped to the verified fork. */
  sessionBatches(projectId, sessionId, { inherited = false } = {}) {
    const db = this.dbFor(projectId)
    const rows = db.prepare(`
      SELECT s.batch_id AS id, m.content AS summary, d.detail_json, m.id AS memoryId, m.version,
        s.source_seq AS sourceSeq, m.source_event_end AS endSeq
      FROM memory_session_summary s
      JOIN memories m ON m.project_id = ? AND m.source_session = s.session_id
        AND m.source_event_start = s.source_seq AND m.fact_key GLOB 'turn-summary-*'
      LEFT JOIN memory_batch_detail d ON d.session_id = s.session_id AND d.batch_id = s.batch_id
      WHERE s.session_id = ? AND m.status IN ('active', 'disputed') AND m.recall_enabled <> 0
        AND (m.expires_at IS NULL OR m.expires_at > ?)
        AND m.id NOT IN (SELECT value FROM json_each(?))
      ORDER BY s.source_seq
    `).all(projectId, sessionId, Date.now(), this.blockedMemoryIds(db, true, inherited ? sessionId : undefined))
    return rows.map(({ detail_json, ...row }) => ({
      ...row, turns: detail_json ? JSON.parse(detail_json).turns ?? [] : [],
    }))
  }

  recentTurnSummary(projectId, sessionId, beforeSeq) {
    return this.dbFor(projectId).prepare('SELECT source_seq AS source, summary FROM memory_session_summary '
      + 'WHERE session_id = ? AND source_seq < ? ORDER BY source_seq DESC LIMIT 1').get(sessionId, beforeSeq)
  }

  coreConflictReasons(projectId) {
    return new Map(this.dbFor(projectId).prepare('SELECT memory_id, conflict_reason FROM memory_core WHERE conflict_reason IS NOT NULL').all()
      .map(row => [row.memory_id, row.conflict_reason]))
  }

  recentRecallableCore(projectId, limit) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    return db.prepare(`
      SELECT m.id, m.fact_key, m.version, m.content, m.scope FROM memory_core c JOIN memories m ON m.id = c.memory_id
      WHERE m.project_id = ? AND m.status IN ('active','disputed') AND m.category <> 'checkpoint'
        AND m.recall_enabled = 1 AND m.id NOT IN (SELECT value FROM json_each(?))
      ORDER BY m.updated_at DESC, m.id LIMIT ?
    `).all(projectId, this.blockedMemoryIds(db), limit)
  }

  coreIds(projectId) {
    return new Set(this.dbFor(projectId).prepare("SELECT c.memory_id FROM memory_core c JOIN memories m ON m.id = c.memory_id WHERE m.category <> 'checkpoint'").all().map(row => row.memory_id))
  }

  sessionsForManagement(projectId, policy) {
    const db = this.dbFor(projectId)
    // Keep replay protection and recording policy after removing a management entry.
    const rows = db.prepare(`
      WITH sources(session_id) AS (
        SELECT session_id FROM memory_session_policy
        UNION SELECT session_id FROM memory_cursor
        UNION SELECT session_id FROM memory_inbox
        UNION SELECT session_id FROM memory_task
        UNION SELECT session_id FROM memory_session_usage
        UNION SELECT session_id FROM memory_session_summary
        UNION SELECT session_id FROM memory_branch_edges WHERE activated <> 0
        UNION SELECT parent_session_id FROM memory_branch_edges WHERE parent_project_id = ? AND activated <> 0
        UNION SELECT source_session FROM memories WHERE source_session <> '' AND write_origin IS NOT 'agent'
        UNION SELECT v.source_session FROM memory_versions v JOIN memories m ON m.id = v.memory_id
          WHERE v.source_session <> '' AND m.write_origin IS NOT 'agent'
        UNION SELECT e.source_session FROM memory_evidence e JOIN memories m ON m.id = e.memory_id
          WHERE e.source_session <> '' AND m.write_origin IS NOT 'agent'
      )
      SELECT session_id FROM sources
      WHERE session_id NOT IN (SELECT session_id FROM memory_session_removed)
        AND session_id NOT IN (SELECT session_id FROM memory_session_transfers WHERE completed_at IS NOT NULL)
    `).all(projectId)
    const now = Date.now()
    const inbox = new Set(db.prepare('SELECT DISTINCT session_id FROM memory_inbox WHERE task_id IS NULL').all().map(row => row.session_id))
    // Use the same oldest closed-turn input as the extraction timer.
    const waiting = new Map(db.prepare(`
      WITH closed AS (
        SELECT b.session_id, COUNT(*) AS turns, MAX(b.last_seq) AS last_seq
        FROM memory_turn_boundary b JOIN memory_inbox i ON i.session_id = b.session_id AND i.seq = b.last_seq
        WHERE i.task_id IS NULL GROUP BY b.session_id
      )
      SELECT c.session_id AS id, c.turns, (
        SELECT i.captured_at FROM memory_inbox i
        WHERE i.session_id = c.session_id AND i.task_id IS NULL AND i.seq <= c.last_seq ORDER BY i.seq LIMIT 1
      ) AS startedAt FROM closed c
    `).all().map(({ id, ...progress }) => [id, progress]))
    const tasks = new Map(db.prepare(`
      SELECT session_id, MAX(lease_until > ?) AS running, MAX(attempts > 0) AS retry,
        MAX(CASE WHEN attempts >= ? THEN COALESCE(last_error, '整理失败') END) AS failure
      FROM memory_task GROUP BY session_id
    `).all(now, MAX_EXTRACTION_ATTEMPTS).map(row => [row.session_id, row]))
    const counts = new Map(db.prepare("SELECT source_session, COUNT(*) AS count FROM memories "
      + "WHERE status <> 'forgotten' AND write_origin IS NOT 'agent' AND id NOT IN (SELECT memory_id FROM memory_quarantine) GROUP BY source_session").all().map(row => [row.source_session, row.count]))
    const usage = new Map(db.prepare(`
      SELECT session_id AS id, ${usageColumns}
      FROM memory_session_usage
    `).all().map(({ id, ...stats }) => [id, stats]))
    const summaries = new Map()
    const overviews = new Map(db.prepare('SELECT session_id, summary, source_seq FROM memory_session_overview').all().map(row => [row.session_id, row]))
    const overviewTurns = new Map()
    const batchUsage = new Map(db.prepare(`SELECT session_id, batch_id, ${usageColumns} FROM memory_batch_usage`).all()
      .map(({ session_id, batch_id, ...stats }) => [JSON.stringify([session_id, batch_id]), stats]))
    const details = new Map(db.prepare(`SELECT session_id, batch_id, turn_count,
      json_extract(detail_json, '$.turns') AS turns FROM memory_batch_detail`).all()
      .map(row => [JSON.stringify([row.session_id, row.batch_id]), row]))
    for (const row of db.prepare('SELECT * FROM memory_session_summary ORDER BY session_id, source_seq').all()) {
      const identifier = JSON.stringify([row.session_id, row.batch_id])
      const detail = details.get(identifier)
      const count = detail?.turn_count
      const session = summaries.get(row.session_id) ?? { batches: [], number: 0 }
      summaries.set(row.session_id, session)
      if (count) {
        const numbers = detail.turns ? JSON.parse(detail.turns).map(turn => turn.number) : []
        const turnNumbers = numbers.length === count && numbers.every(Number.isSafeInteger) ? numbers : undefined
        session.batches.push({ id: row.batch_id, firstTurn: turnNumbers?.[0] ?? session.number + 1,
          lastTurn: turnNumbers?.at(-1) ?? session.number + count, summary: row.summary,
          extractionStats: batchUsage.get(identifier),
          ...(turnNumbers ? { turnNumbers } : {}) })
        if (turnNumbers && overviews.get(row.session_id)?.source_seq === row.source_seq) overviewTurns.set(row.session_id, turnNumbers)
        session.number += count
      } else {
        if (session.batches.at(-1)?.id !== row.batch_id) session.batches.push({ id: row.batch_id, turns: [] })
        session.batches.at(-1).turns.push({ number: ++session.number, source: row.source_seq, summary: row.summary })
      }
    }
    return rows.map(({ session_id: id }) => {
      const task = tasks.get(id)
      const progress = task?.running ? 'running' : task?.failure ? 'failed' : task?.retry ? 'retry' : task || inbox.has(id) ? 'queued' : undefined
      const locked = this.isLineageLocked(id)
      const branch = this.lineage?.edge(projectId, id)
      const prefix = this.lineage?.entries(projectId, id).map(({ turns, ...source }) => ({
        ...source, prefix: true, summary: source.summary ?? '已继承原话，未生成独立摘要。',
      })) ?? []
      const settled = summaries.get(id)
      const own = settled?.batches
      const next = waiting.get(id)
      const eligible = next && this.canCaptureSession(projectId, id)
      const turnProgress = { summarized: settled?.number ?? 0 }
      if (eligible && policy?.captureMode === 'interval') {
        turnProgress.deadline = next.startedAt + policy.intervalMinutes * 60000
      } else if (eligible && policy?.turnsPerBatch > 1 && next.turns < policy.turnsPerBatch) {
        turnProgress.waiting = { turns: next.turns, target: policy.turnsPerBatch }
      }
      return { id, count: counts.get(id) ?? 0, archived: this.archivedSessions.has(id) && !locked, locked,
        ...(branch?.activated ? { parentId: branch.parent_project_id === projectId ? branch.parent_session_id : undefined,
          branchFrom: branch.parent_session_id, forkCut: branch.cut_seq } : {}),
        mode: this.sessionMode(projectId, id), progress, turnProgress, failure: task?.failure || undefined, extractionStats: usage.get(id),
        summaries: prefix.length ? [...prefix, ...(own ?? [])] : own,
        overview: overviews.get(id)?.summary, overviewTurns: overviewTurns.get(id) }
    })
  }

  setSessionPolicy(projectId, sessionId, action, lastLiveSeq = -1) {
    if ((action === 'clear' || action === 'remove') && this.isLineageLocked(sessionId)) {
      throw Error('仍有分支引用这段会话记忆')
    }
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      const mode = this.sessionMode(projectId, sessionId)
      if (mode === 'removed' || action === mode) return
      const clearsMemories = action === 'clear' || action === 'remove'
      if (!clearsMemories) {
        if (action === 'normal') db.prepare('DELETE FROM memory_session_policy WHERE session_id = ?').run(sessionId)
        else db.prepare('INSERT INTO memory_session_policy VALUES (?, ?) ON CONFLICT(session_id) DO UPDATE SET mode = excluded.mode').run(sessionId, action)
      }
      const pending = db.prepare('SELECT MAX(seq) AS seq FROM memory_inbox WHERE session_id = ?').get(sessionId)?.seq
      this.setCursor(projectId, sessionId, Math.max(lastLiveSeq, pending ?? -1))
      db.prepare('DELETE FROM memory_inbox WHERE session_id = ?').run(sessionId)
      db.prepare('DELETE FROM memory_turn_boundary WHERE session_id = ?').run(sessionId)
      db.prepare('DELETE FROM memory_batch_usage WHERE session_id = ? AND batch_id IN (SELECT id FROM memory_task WHERE session_id = ?)').run(sessionId, sessionId)
      db.prepare('DELETE FROM memory_task WHERE session_id = ?').run(sessionId)
      if (!clearsMemories) return
      db.prepare('DELETE FROM memory_session_summary WHERE session_id = ?').run(sessionId)
      db.prepare('DELETE FROM memory_batch_detail WHERE session_id = ?').run(sessionId)
      db.prepare('DELETE FROM memory_batch_usage WHERE session_id = ?').run(sessionId)
      db.prepare('DELETE FROM memory_session_overview WHERE session_id = ?').run(sessionId)
      if (action === 'remove') {
        db.prepare('INSERT OR IGNORE INTO memory_session_removed VALUES (?)').run(sessionId)
        db.prepare('DELETE FROM memory_session_usage WHERE session_id = ?').run(sessionId)
      }
      const related = db.prepare(`SELECT id AS memory_id FROM memories
        WHERE write_origin IS NOT 'agent' AND id IN (
          SELECT id FROM memories WHERE source_session = $session
          UNION SELECT memory_id FROM memory_versions WHERE source_session = $session
          UNION SELECT memory_id FROM memory_evidence WHERE source_session = $session
        )`).all({ $session: sessionId })
      const sources = db.prepare('SELECT source_session FROM memories WHERE id = ? UNION '
        + 'SELECT source_session FROM memory_versions WHERE memory_id = ? UNION SELECT source_session FROM memory_evidence WHERE memory_id = ?')
      for (const { memory_id: id } of related) {
        if (sources.all(id, id, id).some(row => row.source_session !== sessionId)) {
          db.prepare('INSERT OR IGNORE INTO memory_quarantine VALUES (?)').run(id)
          continue
        }
        db.prepare('DELETE FROM memory_fts WHERE rowid = (SELECT rowid FROM memories WHERE id = ?)').run(id)
        db.prepare('DELETE FROM memory_versions WHERE memory_id = ?').run(id)
        db.prepare('DELETE FROM memory_evidence WHERE memory_id = ?').run(id)
        db.prepare('DELETE FROM memories WHERE id = ?').run(id)
      }
      this.lineage?.discardSnapshots(projectId, sessionId)
    })
  }

  closeAll() {
    const closeListeners = [...this.archiveListeners.values()]
    this.archiveListeners.clear()
    for (const close of closeListeners) close()
    for (const db of this.dbs.values()) db.close()
    this.dbs.clear()
  }

  /**
   * Clear the memory directory and prevent reopening it until the registry
   * finishes removing the project.
   * @param {string} projectId
   * @param {() => Promise<boolean>} commitRemoval
   */
  async removeProject(projectId, commitRemoval) {
    if (this.deletingProjects.has(projectId)) throw new Error('project memory is already being removed')
    this.deletingProjects.add(projectId)
    try {
      this.dbs.get(projectId)?.close()
      this.dbs.delete(projectId)
      rmSync(this.dirFor(projectId), { recursive: true, force: true })
      return await commitRemoval()
    } finally {
      this.deletingProjects.delete(projectId)
    }
  }

  // ── memories ──────────────────────────────────────────────────────────────

  /**
   * Insert or merge one fact into its project's memory.
   *
   * Merge rules (策划书 §4.2) are enforced here so the extractor and the
   * explicit tool share one behaviour:
   *  - compatible duplicate → merge source, keep one active row
   *  - explicit correction → new version supersedes the old, old loses recall
   *  - scoped ("仅这次") → keep the general rule, record the exception separately
   *  - conflict → mark disputed, retain support + oppose evidence
   *
   * @param {string} projectId
   * @param {object} entry
   * @param {string} entry.factKey stable key
   * @param {string} entry.content durable takeaway
   * @param {'upsert'|'correct'|'dispute'} [entry.action]
   * @param {string} [entry.category]
   * @param {string} [entry.scope] applicability condition; non-empty keeps a
   *   general rule intact and records this as a scoped exception
   * @param {string} [entry.sourceSession]
   * @param {number} [entry.sourceEventStart]
   * @param {number} [entry.sourceEventEnd]
   * @param {string} [entry.agent]
   * @param {number[]} [entry.embedding] optional vector
   * @returns {{id: string, version: number, status: string}} the settled row
   */
  writeMemory(projectId, entry) {
    return this.transaction(this.dbFor(projectId), () => this.putMemory(projectId, entry))
  }

  putMemory(projectId, entry) {
    const db = this.dbFor(projectId)
    const now = Date.now()
    const action = ['correct', 'dispute', 'archive'].includes(entry.action) ? entry.action : 'upsert'
    const scope = typeof entry.scope === 'string' ? entry.scope.trim() : ''
    const suffix = scope === '' ? '' : '__' + hashScope(scope)
    const providedKey = suffix !== '' && entry.factKey?.endsWith(suffix) ? entry.factKey.slice(0, -suffix.length) : entry.factKey
    const baseKey = factKeyOf(providedKey)
    if (!baseKey) throw new Error('记忆标识须含文字或数字，规范化后最多 80 个字符。')
    const effectiveKey = baseKey + suffix
    if (entry.writeOrigin === 'agent' && isTurnSummaryKey(effectiveKey)) throw new Error('记忆标识不能使用会话摘要保留前缀。')
    const existing = db.prepare('SELECT * FROM memories WHERE project_id = ? AND fact_key = ?').get(projectId, effectiveKey)
    if (existing?.write_origin === 'agent' && entry.automatic) return undefined
    if (existing && entry.automatic && (existing.recall_enabled === 0 || JSON.parse(this.blockedMemoryIds(db)).includes(existing.id))) return undefined
    if (existing && db.prepare('SELECT 1 FROM memory_quarantine WHERE memory_id = ?').get(existing.id)) {
      return { id: existing.id, version: existing.version, status: existing.status }
    }
    const source = {
      ...entry,
      scope,
      sourceTime: Number.isSafeInteger(entry.sourceTime) ? entry.sourceTime : (entry.automatic ? null : now),
      sourceRefs: Array.isArray(entry.sourceRefs) ? entry.sourceRefs : [],
    }
    if (entry.automatic && existing?.status !== MEMORY_STATUS.FORGOTTEN) {
      const tombstone = this.forgottenEvidence(db, projectId, source)
      if (tombstone) return tombstone
    }
    if (existing !== undefined && entry.automatic) {
      const existingResult = { id: existing.id, version: existing.version, status: existing.status }
      if ([MEMORY_STATUS.FORGOTTEN, MEMORY_STATUS.ARCHIVED].includes(existing.status) || (existing.expires_at ?? Infinity) <= now) return existingResult
      const decision = this.latestResolution(db, existing.id)
      if (decision && Number.isSafeInteger(source.sourceTime) && source.sourceTime <= decision.decided_at) {
        this.addEvidence(db, existing.id, existing.version, 'historical', entry.content, source)
        return existingResult
      }
      if (decision?.version === existing.version && existing.status === MEMORY_STATUS.ACTIVE && action === 'upsert') {
        this.addEvidence(db, existing.id, existing.version, 'support', entry.content, source)
        return existingResult
      }
      if (olderEvidence(source, existing)) {
        this.addEvidence(db, existing.id, existing.version, 'historical', entry.content, source)
        return existingResult
      }
    }

    if (action === 'archive') {
      if (!existing || existing.status === MEMORY_STATUS.FORGOTTEN) return undefined
      db.prepare('UPDATE memories SET status = ?, updated_at = ? WHERE id = ?').run(MEMORY_STATUS.ARCHIVED, now, existing.id)
      this.addEvidence(db, existing.id, existing.version, 'retire', entry.content, source)
      this.syncFts(db, existing.id)
      return { id: existing.id, version: existing.version, status: MEMORY_STATUS.ARCHIVED }
    }

    if (existing !== undefined && action === 'dispute') {
      db.prepare('UPDATE memories SET status = ?, updated_at = ? WHERE id = ?').run(MEMORY_STATUS.DISPUTED, now, existing.id)
      this.addEvidence(db, existing.id, existing.version, 'oppose', entry.content, source)
      return { id: existing.id, version: existing.version, status: MEMORY_STATUS.DISPUTED }
    }

    const replace = existing === undefined || action === 'correct'
      || [MEMORY_STATUS.FORGOTTEN, MEMORY_STATUS.ARCHIVED].includes(existing.status)
    const content = replace ? entry.content : mergeContent(existing.content, entry.content)
    const status = action === 'dispute' || (!replace && existing.status === MEMORY_STATUS.DISPUTED)
      ? MEMORY_STATUS.DISPUTED : MEMORY_STATUS.ACTIVE
    if (entry.automatic && !replace && content === existing.content && entry.expiresAt === undefined) {
      this.addEvidence(db, existing.id, existing.version, 'support', entry.content, source)
      return { id: existing.id, version: existing.version, status: existing.status }
    }
    const expiresAt = Number.isSafeInteger(entry.expiresAt) ? entry.expiresAt : (replace ? null : existing.expires_at)
    const version = (existing?.version ?? 0) + 1
    const id = existing?.id ?? randomUUID()
    const vector = encodeEmbedding(entry.embedding)
    const reuseVector = vector === null && content === existing?.content
    const embedding = reuseVector ? existing.embedding : (content === entry.content ? vector : null)
    const profile = embedding === null ? null : (reuseVector ? existing.embedding_profile : (entry.embeddingProfile ?? null))

    const values = [
      sampleCategory(entry.category, existing?.category), status, version, content, scope,
      source.sourceSession ?? '', source.sourceEventStart ?? null, source.sourceEventEnd ?? null,
      source.agent ?? '', now, embedding, profile, expiresAt, source.sourceTime,
      JSON.stringify(source.sourceRefs), entry.writeOrigin ?? (entry.automatic ? 'extraction' : existing?.write_origin ?? null),
    ]
    if (existing === undefined) {
      db.prepare(`
        INSERT INTO memories (category, status, version, content, scope, source_session,
          source_event_start, source_event_end, agent, updated_at, embedding, embedding_profile,
          expires_at, source_time, source_event_seqs, write_origin, id, project_id, fact_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(...values, id, projectId, effectiveKey, now)
    } else {
      db.prepare(`
        UPDATE memories SET category=?, status=?, version=?, content=?, scope=?, source_session=?,
          source_event_start=?, source_event_end=?, agent=?, updated_at=?, embedding=?,
          embedding_profile=?, expires_at=?, source_time=?, source_event_seqs=?, write_origin=? WHERE id=?
      `).run(...values, id)
      db.prepare('UPDATE memory_versions SET superseded_by = ? WHERE memory_id = ? AND version = ?')
        .run(String(version), id, existing.version)
    }
    this.appendVersion(db, id, version, { ...source, content }, status)
    if (!replace && existing.source_session && existing.content !== entry.content) {
      this.addEvidence(db, id, version, 'support', existing.content, {
        sourceSession: existing.source_session, sourceTime: existing.source_time,
        sourceRefs: parseSourceRefs(existing.source_event_seqs),
      })
    }
    this.syncFts(db, id)
    return { id, version, status }
  }

  appendVersion(db, memoryId, version, entry, status) {
    db.prepare(`
      INSERT INTO memory_versions (memory_id, version, content, scope, status, source_session,
        source_event_start, source_event_end, agent, created_at, source_time, source_event_seqs)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(memoryId, version, entry.content, entry.scope, status, entry.sourceSession ?? '',
      entry.sourceEventStart ?? null, entry.sourceEventEnd ?? null, entry.agent ?? '', Date.now(),
      entry.sourceTime, JSON.stringify(entry.sourceRefs))
  }

  addEvidence(db, memoryId, version, stance, content, source) {
    db.prepare(`
      INSERT INTO memory_evidence (id, memory_id, stance, content, source_session, created_at,
        source_event_seqs, source_time, memory_version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), memoryId, stance, content, source.sourceSession ?? '', Date.now(),
      JSON.stringify(source.sourceRefs), source.sourceTime, version)
  }

  forgottenEvidence(db, projectId, source) {
    const rows = db.prepare(`
      SELECT m.id, m.status, m.version, v.content, v.source_session,
             v.source_event_start, v.source_event_end, v.source_event_seqs
      FROM memories m JOIN memory_versions v ON v.memory_id = m.id
      WHERE m.project_id = ? AND m.status = 'forgotten'
        AND (v.source_session = ? OR trim(v.content) = ?)
    `).all(projectId, source.sourceSession ?? '', source.content.trim())
    const refs = new Set(source.sourceRefs.map(ref => ref.seq))
    return rows.find(row => {
      if (row.content.trim() === source.content.trim()) return true
      if (!refs.size || row.source_session !== source.sourceSession) return false
      const past = parseSourceRefs(row.source_event_seqs)
      if (past.length) return past.some(ref => refs.has(ref.seq))
      return Number.isSafeInteger(row.source_event_start) && Number.isSafeInteger(row.source_event_end) &&
        [...refs].some(seq => seq >= row.source_event_start && seq <= row.source_event_end)
    })
  }

  expireDue(db, projectId) {
    const now = Date.now()
    const due = db.prepare(`SELECT id FROM memories
      WHERE project_id = ? AND status IN ('active', 'disputed') AND expires_at <= ?`).all(projectId, now)
    if (!due.length) return
    this.transaction(db, () => {
      db.prepare(`UPDATE memories SET status = 'archived'
        WHERE project_id = ? AND status IN ('active', 'disputed') AND expires_at <= ?`).run(projectId, now)
      for (const row of due) this.syncFts(db, row.id)
    })
  }

  /**
   * Search one project's active memory. Lexical always runs; vector runs only
   * when embeddings exist and a query vector is supplied.
   * @param {string} projectId
   * @param {string} query
   * @param {number} limit
   * @param {number[]} [queryVector]
   * @returns {Array<object>} rows ordered best-first, with a `score`
   */
  search(projectId, query, limit = 8, queryVector, options = {}) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    const params = { $project: projectId, $blocked: this.blockedMemoryIds(db),
      $exclude: options.excludeSummarySession || null, $scope: options.scopeText ?? null }
    return searchMemory(db, query, limit, queryVector, params, options).map(row => this.projectRow(row))
  }

  /**
   * Read one memory row plus its full version history and evidence.
   *
   * A forgotten row is refused here: the explicit forget must apply the SAME
   * read restriction as recall (策划书 §3·会话移动 "明确忘记的内容应经过同样的
   * 读取限制", §6 "模型用已知 ID 也读不到已忘记内容"). Only management
   * surfaces (panel) may still inspect a forgotten row for status/history.
   *
   * @param {string} projectId
   * @param {string} memoryId
   * @returns {object | undefined}
   */
  read(projectId, memoryId) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    const row = db.prepare(`
      SELECT id, fact_key, category, status, version, content, scope,
             source_session, source_event_start, source_event_end, agent,
             created_at, updated_at, source_time, source_event_seqs, recall_enabled, write_origin
      FROM memories WHERE project_id = ? AND id = ?
    `).get(projectId, memoryId)
    if (row === undefined) return undefined
    if (row.status === MEMORY_STATUS.FORGOTTEN || row.recall_enabled === 0 || JSON.parse(this.blockedMemoryIds(db)).includes(memoryId)) return undefined
    const versions = db.prepare(`
      SELECT version, content, scope, status, superseded_by, source_session,
             source_event_start, source_event_end, agent, created_at, source_time, source_event_seqs
      FROM memory_versions WHERE memory_id = ? ORDER BY version DESC
    `).all(memoryId)
    const evidence = db.prepare(`
      SELECT id, memory_version, stance, content, source_session, created_at, source_time, source_event_seqs
      FROM memory_evidence WHERE memory_id = ? ORDER BY created_at DESC
    `).all(memoryId)
    return this.projectRow({ ...row, versions, evidence })
  }

  /**
   * Management read: like {@link read}, but forgotten rows stay inspectable so
   * the panel can show status/history/sources of a forgotten item (the user must
   * be able to see WHAT was forgotten and WHY). Only the management HTTP surface
   * calls this; model-facing `read` refuses forgotten.
   */
  readManagement(projectId, memoryId) {
    const db = this.dbFor(projectId)
    if (db.prepare('SELECT 1 FROM memory_quarantine WHERE memory_id = ?').get(memoryId)) return undefined
    this.expireDue(db, projectId)
    const row = db.prepare(`
      SELECT id, fact_key, category, status, version, content, scope,
             source_session, source_event_start, source_event_end, agent,
             created_at, updated_at, source_time, source_event_seqs, recall_enabled, write_origin
      FROM memories WHERE project_id = ? AND id = ?
        AND (write_origin = 'agent' OR source_session NOT IN (SELECT session_id FROM memory_session_removed))
    `).get(projectId, memoryId)
    if (row === undefined) return undefined
    const versions = db.prepare(`
      SELECT version, content, scope, status, superseded_by, source_session,
             source_event_start, source_event_end, agent, created_at, source_time, source_event_seqs
      FROM memory_versions WHERE memory_id = ? ORDER BY version DESC
    `).all(memoryId)
    const evidence = db.prepare(`
      SELECT id, memory_version, stance, content, source_session, created_at, source_time, source_event_seqs
      FROM memory_evidence WHERE memory_id = ? ORDER BY created_at DESC
    `).all(memoryId)
    return this.projectRow({ ...row, versions, evidence })
  }

  /** List a project's memories for the management surface. */
  list(projectId, status) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    if (status === undefined) {
      const rows = db.prepare(`
        SELECT id, fact_key, category, status, version, content, scope,
               source_session, source_event_start, source_event_end, agent,
               created_at, updated_at, source_time, source_event_seqs, expires_at, recall_enabled, write_origin
        FROM memories WHERE project_id = ? AND status IN ('active', 'disputed')
          AND id NOT IN (SELECT memory_id FROM memory_quarantine)
          AND (write_origin = 'agent' OR source_session NOT IN (SELECT session_id FROM memory_session_removed))
        ORDER BY updated_at DESC
      `).all(projectId)
      return rows.map(row => this.projectRow(row))
    }
    const rows = db.prepare(`
      SELECT id, fact_key, category, status, version, content, scope,
             source_session, source_event_start, source_event_end, agent,
             created_at, updated_at, source_time, source_event_seqs, expires_at, recall_enabled, write_origin
      FROM memories WHERE project_id = ? AND status = ? AND id NOT IN (SELECT memory_id FROM memory_quarantine)
        AND (write_origin = 'agent' OR source_session NOT IN (SELECT session_id FROM memory_session_removed))
      ORDER BY updated_at DESC
    `).all(projectId, status)
    return rows.map(row => this.projectRow(row))
  }

  /**
   * Forget a memory: stop recall, record a tombstone so re-import cannot
   * silently bring it back. The row stays (status forgotten) for the guard.
   */
  editIndependentMemory(projectId, memoryId, expectedVersion, content) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    return this.transaction(db, () => {
      const row = db.prepare(`
        SELECT * FROM memories WHERE project_id = ? AND id = ? AND status = 'active'
          AND id NOT IN (SELECT memory_id FROM memory_core UNION SELECT memory_id FROM memory_quarantine)
          AND (write_origin = 'agent' OR source_session NOT IN (SELECT session_id FROM memory_session_removed))
      `).get(projectId, memoryId)
      if (!row || row.version !== expectedVersion || isTurnSummaryKey(row.fact_key)) return undefined
      if (content === row.content) return { version: row.version }
      const saved = this.putMemory(projectId, {
        factKey: row.fact_key, category: row.category, scope: row.scope, action: 'correct', content,
        sourceSession: row.source_session, sourceEventStart: row.source_event_start,
        sourceEventEnd: row.source_event_end, sourceTime: row.source_time,
        sourceRefs: parseSourceRefs(row.source_event_seqs), agent: row.agent, expiresAt: row.expires_at,
      })
      if (row.source_time === null) {
        db.prepare('UPDATE memories SET source_time = NULL WHERE id = ?').run(memoryId)
        db.prepare('UPDATE memory_versions SET source_time = NULL WHERE memory_id = ? AND version = ?').run(memoryId, saved.version)
      }
      return saved
    })
  }

  forget(projectId, memoryId) {
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      const changed = db.prepare(`UPDATE memories SET status = ?, updated_at = ? WHERE project_id = ? AND id = ?`)
        .run(MEMORY_STATUS.FORGOTTEN, Date.now(), projectId, memoryId).changes > 0
      if (changed) this.syncFts(db, memoryId)
      return changed
    })
  }

  setRecallEnabled(projectId, memoryId, enabled) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    return db.prepare(
      "UPDATE memories SET recall_enabled = ? WHERE project_id = ? AND id = ? AND status IN ('active', 'disputed')",
    ).run(Number(enabled), projectId, memoryId).changes > 0
  }

  conflictEvidence(projectId, memoryId = null) {
    const db = this.dbFor(projectId)
    return db.prepare(
      "SELECT e.id, e.memory_id, e.content, e.source_session, e.source_event_seqs, e.source_time "
      + "FROM memory_evidence e JOIN memories m ON m.id = e.memory_id "
      + "WHERE m.project_id = ? AND (? IS NULL OR m.id = ?) AND m.status = 'disputed' AND e.stance = 'oppose' "
      + "AND (e.memory_version IS NULL OR e.memory_version >= COALESCE((SELECT MAX(v.version) FROM memory_versions v WHERE v.memory_id = m.id AND v.status = 'active'), 0)) ORDER BY e.created_at, e.id",
    ).all(projectId, memoryId, memoryId)
  }

  latestResolution(db, id) {
    return db.prepare('SELECT * FROM memory_resolution WHERE memory_id = ? ORDER BY version DESC LIMIT 1').get(id)
  }

  currentResolutions(projectId) {
    const rows = this.dbFor(projectId).prepare("SELECT r.* FROM memory_resolution r JOIN memories m ON r.memory_id = m.id "
      + "AND r.version = m.version WHERE m.project_id = ? AND m.status = 'active'").all(projectId)
    return new Map(rows.map(row => [row.memory_id, row]))
  }

  conflictCase(projectId, row, evidence, currentResolution, blockedSources) {
    const db = this.dbFor(projectId)
    let choices
    let selectedId
    if (row.status === MEMORY_STATUS.DISPUTED) {
      const opposing = evidence ?? this.conflictEvidence(projectId, row.id)
      if (!opposing.length) return undefined
      choices = [{ ...row, id: 'current' }, ...opposing].map(item => ({
        id: item.id, content: item.content, source_session: item.source_session,
        source_event_start: item.source_event_start, source_event_end: item.source_event_end,
        source_event_seqs: item.source_event_seqs, source_time: item.source_time,
      }))
    } else if (row.status === MEMORY_STATUS.ACTIVE) {
      const resolution = currentResolution === undefined ? this.latestResolution(db, row.id) : currentResolution
      if (!resolution || resolution.version !== row.version) return undefined
      selectedId = resolution.selected_id
      choices = JSON.parse(resolution.candidates_json)
    } else return undefined
    const blocked = blockedSources ?? new Set(JSON.parse(this.blockedSourcesForResolution(db)))
    const revision = createHash('sha256').update(JSON.stringify([row.id, row.version, row.status, choices.map(item => item.id)])).digest('hex')
    return { revision, selectedId, choices: choices.map(item => ({ ...item, selectable: !blocked.has(item.source_session) })) }
  }

  blockedResolutionSources(projectId) {
    return new Set(JSON.parse(this.blockedSourcesForResolution(this.dbFor(projectId))))
  }

  blockedSourcesForResolution(db, archivedAncestor) {
    const rows = db.prepare("SELECT session_id FROM memory_session_policy WHERE mode = 'blocked' "
      + 'UNION SELECT session_id FROM memory_session_removed').all()
    const archived = [...this.archivedSessions].filter(id => id !== archivedAncestor)
    return JSON.stringify([...archived, ...rows.map(row => row.session_id)])
  }

  resolveConflict(projectId, memoryId, revision, choiceId) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    return this.transaction(db, () => {
      const row = db.prepare('SELECT * FROM memories WHERE project_id = ? AND id = ? AND id NOT IN (SELECT memory_id FROM memory_quarantine)').get(projectId, memoryId)
      if (!row) return undefined
      const conflict = this.conflictCase(projectId, row)
      if (conflict?.revision !== revision) return undefined
      const chosen = conflict.choices.find(item => item.id === choiceId && item.selectable)
      if (!chosen) return undefined
      if (conflict.selectedId === choiceId) return { id: row.id, version: row.version, status: row.status }
      const refs = parseSourceRefs(chosen.source_event_seqs)
      const seqs = refs.map(ref => ref.seq).filter(Number.isSafeInteger)
      const result = this.putMemory(projectId, {
        factKey: row.fact_key, scope: row.scope, category: row.category, content: chosen.content, action: 'correct',
        expiresAt: row.expires_at, sourceSession: chosen.source_session, sourceRefs: refs, sourceTime: chosen.source_time,
        sourceEventStart: chosen.source_event_start ?? (seqs.length ? Math.min(...seqs) : undefined),
        sourceEventEnd: chosen.source_event_end ?? (seqs.length ? Math.max(...seqs) : undefined),
      })
      db.prepare('INSERT INTO memory_resolution VALUES (?, ?, ?, ?, ?)').run(result.id, result.version,
        choiceId, JSON.stringify(conflict.choices.map(({ selectable, ...item }) => item)), Date.now())
      return result
    })
  }

  /** Archive a memory: out of the daily index, still viewable. */
  archive(projectId, memoryId) {
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      const changed = db.prepare(`UPDATE memories SET status = ?, updated_at = ? WHERE project_id = ? AND id = ? AND status <> 'forgotten'`)
        .run(MEMORY_STATUS.ARCHIVED, Date.now(), projectId, memoryId).changes > 0
      if (changed) this.syncFts(db, memoryId)
      return changed
    })
  }

  /** True when the fact key carries a forget tombstone (re-import guard). */
  isForgotten(projectId, factKey) {
    const db = this.dbFor(projectId)
    const row = db.prepare(
      `SELECT 1 FROM memories WHERE project_id = ? AND fact_key = ? AND status = 'forgotten'`,
    ).get(projectId, factKey)
    return row !== undefined
  }

  currentReference(projectId, memoryId) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    if (JSON.parse(this.blockedMemoryIds(db)).includes(memoryId)) return undefined
    return db.prepare(
      'SELECT id, version, status, recall_enabled FROM memories WHERE project_id = ? AND id = ?',
    ).get(projectId, memoryId)
  }

  pendingEmbeddings(projectId, profile, limit = 12) {
    const db = this.dbFor(projectId)
    this.expireDue(db, projectId)
    return db.prepare(`
      SELECT id, version, content FROM memories
      WHERE project_id = ? AND status IN ('active', 'disputed')
        AND recall_enabled = 1 AND id NOT IN (SELECT value FROM json_each(?))
        AND (embedding IS NULL OR embedding_profile IS NOT ?)
      ORDER BY updated_at DESC LIMIT ?
    `).all(projectId, this.blockedMemoryIds(db), profile, limit)
  }

  saveEmbedding(projectId, memoryId, version, profile, vector) {
    const embedding = encodeEmbedding(vector)
    if (embedding === null) return
    const db = this.dbFor(projectId)
    db.prepare(`
      UPDATE memories SET embedding = ?, embedding_profile = ?
      WHERE project_id = ? AND id = ? AND version = ? AND status IN ('active', 'disputed')
        AND recall_enabled = 1 AND id NOT IN (SELECT value FROM json_each(?))
    `).run(embedding, profile, projectId, memoryId, version, this.blockedMemoryIds(db))
  }

  // ── extraction cursor & tasks ─────────────────────────────────────────────

  /** @param {string} projectId */
  cursor(projectId, sessionId) {
    const db = this.dbFor(projectId)
    return db.prepare(
      `SELECT session_id, last_seq FROM memory_cursor WHERE project_id = ? AND session_id = ?`,
    ).get(projectId, sessionId)
  }

  /**
   * Advance the extraction cursor for one (project, session).
   *
   * Monotonic: the cursor never moves backwards. When a newer turn's extraction
   * commits first and an older deferred turn retries later, the older retry must
   * NOT rewind the cursor — that would re-open already-consumed events and make
   * the newer success look unfinished (策划书 §5·2 "较新回合成功后旧待办被出队
   * 跳过" 的镜像故障). The committed value is `max(stored, lastSeq)`.
   */
  setCursor(projectId, sessionId, lastSeq) {
    const db = this.dbFor(projectId)
    const current = db.prepare(
      `SELECT last_seq FROM memory_cursor WHERE project_id = ? AND session_id = ?`,
    ).get(projectId, sessionId)
    const committed = Math.max(current?.last_seq ?? -1, lastSeq)
    db.prepare(`
      INSERT INTO memory_cursor (project_id, session_id, last_seq, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(project_id, session_id) DO UPDATE SET
        last_seq = excluded.last_seq, updated_at = excluded.updated_at
    `).run(projectId, sessionId, committed, Date.now())
  }

  /** Enqueue a deferred extraction task (survives restart for retry). */
  enqueueTask(projectId, sessionId, kind, payload) {
    const db = this.dbFor(projectId)
    const id = randomUUID()
    db.prepare(`
      INSERT INTO memory_task (id, project_id, session_id, kind, payload, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, projectId, sessionId, kind, JSON.stringify(payload), Date.now())
    return id
  }

  /** Persist a reduced, authorized event before handing it to the background worker. */
  captureEvent(projectId, sessionId, event, now = Date.now()) {
    if (!this.canCaptureSession(projectId, sessionId)) return 0
    this.dbFor(projectId).prepare('DELETE FROM memory_session_transfers WHERE session_id = ? AND completed_at IS NOT NULL')
      .run(sessionId)
    const db = this.dbFor(projectId)
    return db.prepare(`
      INSERT OR IGNORE INTO memory_inbox (session_id, seq, captured_at, event_json)
      SELECT ?, ?, ?, ? WHERE ? > COALESCE((
        SELECT last_seq FROM memory_cursor WHERE project_id = ? AND session_id = ?
      ), -1)
    `).run(sessionId, event.seq, now, JSON.stringify(event), event.seq, projectId, sessionId).changes
  }

  captureEvents(projectId, sessionId, events, closedPairs = false) {
    return this.transaction(this.dbFor(projectId), () => {
      let queued = 0
      for (const event of events) {
        queued += this.captureEvent(projectId, sessionId, event)
        if (closedPairs && event.kind === 'assistant') this.dbFor(projectId).prepare(
          'INSERT OR IGNORE INTO memory_turn_boundary SELECT session_id, seq FROM memory_inbox WHERE session_id = ? AND seq = ? AND task_id IS NULL',
        ).run(sessionId, event.seq)
      }
      return queued
    })
  }

  /** Keep all user messages and the final answer within one host turn. Timers never close turns. */
  noteCompletedTurn(projectId, sessionId, endSeq = Number.MAX_SAFE_INTEGER, reason = 'completed') {
    const db = this.dbFor(projectId)
    if (!Number.isSafeInteger(endSeq)) return false
    return this.transaction(db, () => {
      const rows = db.prepare(`SELECT seq, event_json FROM memory_inbox
        WHERE session_id = ? AND task_id IS NULL AND seq <= ?
          AND seq > COALESCE((SELECT MAX(last_seq) FROM memory_turn_boundary WHERE session_id = ?), -1)
        ORDER BY seq`).all(sessionId, endSeq, sessionId)
      if (!rows.length) return
      const events = rows.map(row => JSON.parse(row.event_json))
      const hasUser = events.some(event => event.kind === 'user')
      const assistant = events.at(-1)
      const complete = (reason === 'completed' || reason === 'stop') && hasUser && assistant.kind === 'assistant' && Boolean(assistant.text)
      db.prepare(`DELETE FROM memory_inbox WHERE session_id = ? AND task_id IS NULL AND seq BETWEEN ? AND ?
        AND (? = 0 OR (seq <> ? AND json_extract(event_json, '$.kind') IS NOT 'user'))`).run(
          sessionId, rows[0].seq, rows.at(-1).seq, Number(Boolean(complete)), assistant.seq)
      if (complete) db.prepare('INSERT OR IGNORE INTO memory_turn_boundary VALUES (?, ?)').run(sessionId, assistant.seq)
      return Boolean(complete)
    })
  }

  sealCompletedTurns(projectId, count) {
    const db = this.dbFor(projectId)
    for (const { session_id } of db.prepare('SELECT DISTINCT session_id FROM memory_turn_boundary').all()) {
      if (!this.canCaptureSession(projectId, session_id)) continue
      const ready = db.prepare('SELECT last_seq FROM memory_turn_boundary WHERE session_id = ? ORDER BY last_seq LIMIT ?')
        .all(session_id, count)
      if (ready.length === count) this.sealInbox(projectId, { sessionId: session_id, throughSeq: ready.at(-1).last_seq })
    }
  }

  /** Pack closed turns only. A size or count boundary always falls between two answers. */
  sealInbox(projectId, { sessionId, idleBefore = Date.now(), oldestBefore, throughSeq, batchBytes = 14000 } = {}) {
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      const sessions = db.prepare(`SELECT i.session_id, MAX(b.last_seq) AS last_seq
        FROM memory_turn_boundary b JOIN memory_inbox i ON i.session_id = b.session_id AND i.seq = b.last_seq
        WHERE i.task_id IS NULL AND (? IS NULL OR i.session_id = ?) AND b.last_seq <= ?
        GROUP BY i.session_id`).all(sessionId ?? null, sessionId ?? null, throughSeq ?? Number.MAX_SAFE_INTEGER)
      let sealed = 0
      for (const { session_id: id, last_seq: last } of sessions) {
        if (!this.canCaptureSession(projectId, id)) continue
        const rows = db.prepare(`SELECT seq, event_json, captured_at FROM memory_inbox
          WHERE session_id = ? AND task_id IS NULL AND seq <= ? ORDER BY seq`).all(id, last)
        if (sessionId === undefined && (oldestBefore === undefined
          ? rows.at(-1).captured_at > idleBefore : rows[0].captured_at > oldestBefore)) continue
        const events = rows.map(row => JSON.parse(row.event_json))
        for (const batch of batchTurnEvents(events, batchBytes)) {
          const end = batch.at(-1).seq
          const taskId = this.enqueueTask(projectId, id, 'extract', { events: batch, lastSeq: end })
          db.prepare('UPDATE memory_inbox SET task_id = ? WHERE session_id = ? AND task_id IS NULL AND seq <= ?')
            .run(taskId, id, end)
          db.prepare('DELETE FROM memory_turn_boundary WHERE session_id = ? AND last_seq <= ?').run(id, end)
          sealed++
        }
      }
      return sealed
    })
  }

  /** A lease is recoverable after process death. It never consumes the underlying task. */
  claimTask(projectId, now = Date.now(), leaseMs = 120000, transferring = []) {
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      const row = db.prepare(`
        SELECT t.* FROM memory_task t
        WHERE t.project_id = ? AND t.available_at <= ? AND t.attempts < ?
          AND t.session_id NOT IN (SELECT value FROM json_each(?))
          AND t.session_id NOT IN (SELECT value FROM json_each(?))
          AND t.session_id NOT IN (SELECT session_id FROM memory_session_policy WHERE mode <> 'normal')
          AND t.session_id NOT IN (SELECT session_id FROM memory_session_removed)
          AND NOT EXISTS (SELECT 1 FROM memory_task busy WHERE busy.project_id = t.project_id AND busy.lease_until > ?)
          AND NOT EXISTS (
            SELECT 1 FROM memory_task earlier
            WHERE earlier.project_id = t.project_id AND earlier.session_id = t.session_id
              AND (earlier.created_at < t.created_at OR (earlier.created_at = t.created_at AND earlier.rowid < t.rowid))
          )
        ORDER BY t.created_at, t.rowid LIMIT 1
      `).get(projectId, now, MAX_EXTRACTION_ATTEMPTS, JSON.stringify([...this.archivedSessions]), JSON.stringify([...transferring]), now)
      if (row === undefined) return undefined
      const leaseId = randomUUID()
      db.prepare(`
        UPDATE memory_task SET lease_id = ?, lease_until = ? WHERE id = ?
      `).run(leaseId, now + leaseMs, row.id)
      return { ...row, lease_id: leaseId, lease_until: now + leaseMs, payload: JSON.parse(row.payload) }
    })
  }

  retryTask(projectId, task, issue, now = Date.now()) {
    const db = this.dbFor(projectId)
    const attempts = task.attempts + 1
    const delay = 1000 * Math.min(300, 2 ** Math.min(attempts, 9))
    db.prepare(`
      UPDATE memory_task
      SET attempts = ?, available_at = ?, lease_id = NULL, lease_until = NULL, last_error = ?
      WHERE id = ? AND lease_id = ?
    `).run(attempts, now + delay, String(issue).slice(0, 180), task.id, task.lease_id)
  }

  resumeExtraction(projectId, sessionId) {
    if (!this.canCaptureSession(projectId, sessionId)) return false
    const result = this.dbFor(projectId).prepare(`
      UPDATE memory_task SET attempts = 0, available_at = 0, last_error = NULL
      WHERE project_id = ? AND session_id = ? AND attempts >= ? AND COALESCE(lease_until, 0) <= ?
    `).run(projectId, sessionId, MAX_EXTRACTION_ATTEMPTS, Date.now())
    if (result.changes) this.notifyManagement(projectId)
    return result.changes > 0
  }

  pendingTaskCount(projectId) {
    const db = this.dbFor(projectId)
    return db.prepare('SELECT count(*) AS n FROM memory_task WHERE project_id = ?').get(projectId).n
  }

  /** Cold starts discover staged events and leased or unclaimed jobs on disk. */
  pendingProjects(canUseProject = () => true) {
    const candidates = new Set(this.dbs.keys())
    try {
      for (const entry of readdirSync(this.containerRoot, { withFileTypes: true })) {
        if (entry.isDirectory()) candidates.add(entry.name)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    return [...candidates].filter(id => {
      if (!canUseProject(id) || !existsSync(join(this.dirFor(id), 'memory.sqlite'))) return false
      const db = this.dbFor(id)
      return db.prepare('SELECT 1 AS value FROM memory_task UNION ALL SELECT 1 FROM memory_inbox LIMIT 1').get() !== undefined
    })
  }

  /** Store facts, progress and the acknowledgement in the same transaction. */
  commitExtraction(projectId, sessionId, lastSeq, entries, task, now = Date.now(), summaries = [], batch) {
    const db = this.dbFor(projectId)
    return this.transaction(db, () => {
      if (task !== undefined && db.prepare(`
        SELECT 1 FROM memory_task WHERE id = ? AND lease_id = ? AND lease_until >= ?
      `).get(task.id, task.lease_id, now) === undefined) return false
      if (!this.canCaptureSession(projectId, sessionId)) {
        if (task) db.prepare('UPDATE memory_task SET lease_id = NULL, lease_until = NULL WHERE id = ? AND lease_id = ?').run(task.id, task.lease_id)
        return false
      }
      const outcomes = []
      for (const entry of entries) {
        let current
        if (entry.targetId) {
          current = db.prepare(`SELECT id, version, content FROM memories WHERE project_id = ? AND id = ?
            AND status IN ('active', 'disputed')`).get(projectId, entry.targetId)
          if (!current || current.version !== entry.targetVersion) {
            outcomes.push({ category: entry.category, content: entry.content, status: '来源版本已变化，未写入' })
            continue
          }
        }
        const result = this.putMemory(projectId, { ...entry, automatic: true })
        const applied = entry.core && result && (entry.action === 'dispute'
          ? result.status === 'disputed' && db.prepare('SELECT 1 FROM memory_evidence WHERE memory_id = ? AND stance = ? AND source_session = ? AND content = ? AND source_event_seqs = ?')
            .get(result.id, 'oppose', sessionId, entry.content, JSON.stringify(entry.sourceRefs))
          : ['active', 'disputed'].includes(result.status) && db.prepare('SELECT instr(content, ?) AS contains FROM memories WHERE id = ?').get(entry.content, result.id)?.contains > 0)
        if (applied) {
          db.prepare('INSERT INTO memory_core (memory_id, conflict_reason) VALUES (?, ?) '
            + 'ON CONFLICT(memory_id) DO UPDATE SET conflict_reason = COALESCE(excluded.conflict_reason, conflict_reason)')
            .run(result.id, entry.conflictReason ?? null)
          const status = entry.action === 'dispute' ? '已标记争议' : '已保留为核心记忆'
          const updated = current?.id === result.id && result.version > current.version
            ? db.prepare('SELECT content FROM memories WHERE id = ?').get(result.id)?.content : undefined
          outcomes.push({ category: entry.category, content: updated ?? entry.content, status,
            ...(updated !== undefined && updated !== current.content
              ? { replacedVersion: { id: current.id, version: current.version } } : {}),
          })
        } else if (entry.core) outcomes.push({ category: entry.category, content: entry.content, status: '未写入' })
      }
      const insert = db.prepare('INSERT OR IGNORE INTO memory_session_summary VALUES (?, ?, ?, ?)')
      for (const item of summaries) {
        if (insert.run(sessionId, item.source, task?.id ?? String(lastSeq), item.summary).changes === 0) continue
        const key = 'turn-summary-' + createHash('sha256').update(JSON.stringify([sessionId, item.source])).digest('hex').slice(0, 30)
        this.putMemory(projectId, { factKey: key, content: item.summary, sourceSession: sessionId,
          sourceEventStart: item.source, sourceEventEnd: item.end ?? item.source, automatic: true })
      }
      if (batch) {
        const previousOverview = batch.overview ? this.sessionOverview(projectId, sessionId) : undefined
        const applied = batch.overview && db.prepare(`
          INSERT INTO memory_session_overview VALUES (?, ?, ?)
          ON CONFLICT(session_id) DO UPDATE SET summary = excluded.summary, source_seq = excluded.source_seq
          WHERE excluded.source_seq > memory_session_overview.source_seq
        `).run(sessionId, batch.overview, batch.source).changes > 0
        const overview = applied && batch.overview !== previousOverview ? batch.overview : null
        db.prepare('INSERT OR IGNORE INTO memory_batch_detail VALUES (?, ?, ?, ?, ?)').run(sessionId, task?.id ?? String(lastSeq),
          batch.source, batch.turns.length, JSON.stringify({ ...batch, overview,
            ...(overview && previousOverview ? { replacedOverview: previousOverview } : {}),
            outcomes: [...outcomes, ...batch.rejected],
          }))
      }
      if (Number.isSafeInteger(lastSeq) && lastSeq >= 0) this.setCursor(projectId, sessionId, lastSeq)
      if (task !== undefined) {
        db.prepare('DELETE FROM memory_inbox WHERE task_id = ?').run(task.id)
        db.prepare('DELETE FROM memory_task WHERE id = ?').run(task.id)
      }
      return true
    })
  }

  /**
   * Keep the standalone FTS5 table in sync with one memory row. FTS stores its
   * own copy of the search text keyed by `rowid` (the memories row's implicit
   * rowid), so updates delete the old row first.
   */
  syncFts(db, memoryId) {
    const row = db.prepare(`SELECT rowid, fact_key, scope, content, status FROM memories WHERE id = ?`).get(memoryId)
    if (row === undefined) return
    db.prepare(`DELETE FROM memory_fts WHERE rowid = ?`).run(row.rowid)
    if (![MEMORY_STATUS.ACTIVE, MEMORY_STATUS.DISPUTED].includes(row.status)) return
    const text = `${row.fact_key}\n${row.scope}\n${row.content}`
    db.prepare(`INSERT INTO memory_fts (rowid, content) VALUES (?, ?)`).run(row.rowid, text)
  }

  /** Strip DB-internal fields for a clean row. */
  projectRow(row) {
    const { embedding, ...rest } = row
    return rest
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

function parseSourceRefs(value) {
  try {
    const refs = JSON.parse(value ?? '[]')
    return Array.isArray(refs) ? refs : []
  } catch {
    return []
  }
}

function olderEvidence(incoming, existing) {
  if (incoming.sourceSession && incoming.sourceSession === existing.source_session
      && Number.isSafeInteger(incoming.sourceEventEnd) && Number.isSafeInteger(existing.source_event_end)) {
    return incoming.sourceEventEnd < existing.source_event_end
  }
  return Number.isSafeInteger(incoming.sourceTime) && Number.isSafeInteger(existing.source_time)
    && incoming.sourceTime < existing.source_time
}

function sampleCategory(incoming, existing) {
  return incoming ?? existing ?? 'general'
}



/** Deterministic suffix for a scoped exception's fact key. */
export function hashScope(scope) {
  return createHash('sha256').update(scope).digest('hex').slice(0, 10)
}

/** Merge a duplicate note without duplicating identical text. */
function mergeContent(existing, incoming) {
  if (existing === incoming) return existing
  if (existing.includes(incoming)) return existing
  if (incoming.includes(existing)) return incoming
  return `${existing}\n${incoming}`
}

/** Encode a float32 vector to a little-endian BLOB (or null when absent). */
function encodeEmbedding(vector) {
  if (!Array.isArray(vector) || vector.length === 0) return null
  if (vector.some(value => !Number.isFinite(value))) return null
  const bytes = vector.length * 4
  if (bytes > MAX_EMBEDDING_BYTES) return null
  const buffer = Buffer.alloc(bytes)
  for (let index = 0; index < vector.length; index += 1) {
    buffer.writeFloatLE(vector[index], index * 4)
  }
  return buffer
}

/** Safe single path segment for a project id. */
function safeSegment(projectId) {
  if (typeof projectId !== 'string' || projectId === '') return '_unknown'
  const cleaned = projectId.replace(/[^A-Za-z0-9_-]/g, '_')
  return cleaned === '' || /^[._]+$/.test(cleaned) ? '_unknown' : cleaned
}
