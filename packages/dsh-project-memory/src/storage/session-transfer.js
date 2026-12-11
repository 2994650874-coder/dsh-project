import { existsSync } from 'node:fs'
import { join } from 'node:path'

const sessionTables = [
  'memory_session_summary', 'memory_batch_detail', 'memory_session_overview',
  'memory_session_usage', 'memory_batch_usage', 'memory_cursor', 'memory_session_policy',
  'memory_session_removed', 'memory_task', 'memory_inbox', 'memory_turn_boundary', 'memory_branch_edges',
]

function insert(db, table, row, conflict = 'IGNORE') {
  const columns = Object.keys(row)
  db.prepare(`INSERT OR ${conflict} INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
    .run(...Object.values(row))
}

function readSessionTransfer(db, sessionId) {
  const tables = sessionTables.map(table => [table, db.prepare(`SELECT * FROM ${table} WHERE session_id = ?`).all(sessionId)])
  const memories = db.prepare(`SELECT * FROM memories
    WHERE source_session = ? AND fact_key GLOB 'turn-summary-*'
      AND id NOT IN (SELECT memory_id FROM memory_core)
      AND id NOT IN (SELECT memory_id FROM memory_branch_prefix WHERE memory_id IS NOT NULL)`).all(sessionId)
  const shadows = db.prepare('SELECT memory_id AS id FROM memory_branch_prefix WHERE session_id = ? AND memory_id IS NOT NULL').all(sessionId)
  return {
    tables, memories, shadows,
    dependencies: ['memory_versions', 'memory_evidence', 'memory_quarantine'].map(table => [
      table, memories.flatMap(row => db.prepare(`SELECT * FROM ${table} WHERE memory_id = ?`).all(row.id)),
    ]),
  }
}

function copySessionTransfer(store, target, projectId, job, saved, restorePrefix) {
  store.transaction(target, () => {
    if (target.prepare('SELECT 1 FROM memory_session_transfer_receipts WHERE id = ?').get(job.id)) return
    const stopped = target.prepare('SELECT 1 FROM memory_session_removed WHERE session_id = ?').get(job.session_id)
    if (stopped) throw Error('The destination has a deletion record for this conversation')
    for (const row of saved.memories) {
      const existing = target.prepare('SELECT id, content FROM memories WHERE project_id = ? AND fact_key = ?')
        .get(projectId, row.fact_key)
      if (existing && (existing.id !== row.id || existing.content !== row.content)) {
        throw Error('The destination already has a different summary for this batch')
      }
      insert(target, 'memories', { ...row, project_id: projectId })
      store.syncFts(target, row.id)
    }
    for (const [table, rows] of saved.dependencies) for (const row of rows) insert(target, table, row)
    for (const [table, rows] of saved.tables) for (const row of rows) {
      if ('project_id' in row) row.project_id = projectId
      if (table === 'memory_task') {
        row.lease_id = null
        row.lease_until = null
      }
      if (table === 'memory_batch_detail') {
        // Core decisions in the origin remain there, including the details of their write.
        const detail = JSON.parse(row.detail_json)
        row.detail_json = JSON.stringify({ ...detail, outcomes: [], rejected: [] })
      }
      if (table === 'memory_cursor') {
        store.setCursor(projectId, job.session_id, row.last_seq)
      } else if (table === 'memory_session_overview') {
        target.prepare(`INSERT INTO memory_session_overview (session_id, source_seq, summary) VALUES (?, ?, ?)
          ON CONFLICT(session_id) DO UPDATE SET source_seq = excluded.source_seq, summary = excluded.summary
          WHERE excluded.source_seq > memory_session_overview.source_seq`).run(row.session_id, row.source_seq, row.summary)
      } else {
        insert(target, table, row)
      }
    }
    restorePrefix?.(target, projectId, job.session_id, saved.prefix)
    target.prepare('DELETE FROM memory_session_transfers WHERE session_id = ? AND completed_at IS NOT NULL').run(job.session_id)
    target.prepare('INSERT INTO memory_session_transfer_receipts VALUES (?)').run(job.id)
  })
}

function removeTransferred(store, source, job, saved, preserveDependents) {
  store.transaction(source, () => {
    preserveDependents?.(source)
    for (const [table] of saved.tables) source.prepare(`DELETE FROM ${table} WHERE session_id = ?`).run(job.session_id)
    for (const row of [...saved.memories, ...saved.shadows]) {
      for (const [table] of saved.dependencies) source.prepare(`DELETE FROM ${table} WHERE memory_id = ?`).run(row.id)
      source.prepare('DELETE FROM memory_fts WHERE rowid = (SELECT rowid FROM memories WHERE id = ?)').run(row.id)
      source.prepare('DELETE FROM memories WHERE id = ?').run(row.id)
    }
    source.prepare('DELETE FROM memory_branch_prefix WHERE session_id = ?').run(job.session_id)
    source.prepare('UPDATE memory_session_transfers SET completed_at = ? WHERE id = ?').run(Date.now(), job.id)
  })
}

/** The destination's durable receipt always precedes source removal. */
export function createSessionTransfer({ store, registry, lineage, id = () => crypto.randomUUID(), log }) {
  let touching = new Map()
  const reported = new Set()
  function refresh() {
    const pending = []
    touching = new Map()
    for (const project of registry.list()) {
      if (!existsSync(join(store.dirFor(project.id), 'memory.sqlite'))) continue
      const source = store.dbFor(project.id)
      for (const job of source.prepare('SELECT * FROM memory_session_transfers WHERE completed_at IS NULL ORDER BY rowid').all()) {
        pending.push({ projectId: project.id, source, job })
        for (const key of [project.id, job.target_id]) {
          if (!touching.has(key)) touching.set(key, new Set())
          touching.get(key).add(job.session_id)
        }
      }
    }
    return pending
  }
  function drain() {
    const waiting = new Set()
    for (const { projectId, source, job } of refresh().sort((a, b) => a.job.move_seq - b.job.move_seq)) {
      if (waiting.has(job.session_id)) continue
      waiting.add(job.session_id)
      if (!registry.get(job.target_id)) continue
      if (source.prepare('SELECT 1 FROM memory_task WHERE session_id = ? AND lease_until > ?').get(job.session_id, Date.now())) continue
      try {
        const target = store.dbFor(job.target_id)
        const saved = readSessionTransfer(source, job.session_id)
        saved.prefix = lineage?.inherited(projectId, job.session_id) ?? []
        copySessionTransfer(store, target, job.target_id, job, saved, lineage?.restore)
        const usedDestination = target.prepare(`SELECT 1 FROM memory_inbox
          WHERE session_id = ? AND json_extract(event_json, '$.kind') = 'user' LIMIT 1`).get(job.session_id)
        if (usedDestination) lineage?.activate(job.target_id, job.session_id)
        removeTransferred(store, source, job, saved, () => lineage?.preserveDependents(source, projectId, job.session_id))
        reported.delete(job.id)
        waiting.delete(job.session_id)
        store.notifyManagement(projectId)
        store.notifyManagement(job.target_id)
      } catch (error) {
        if (!reported.has(job.id)) log?.warn?.('[dsh-project-memory] session transfer pending', error?.message)
        reported.add(job.id)
      }
    }
    refresh()
  }

  return {
    blocked(projectId) { return touching.get(projectId) ?? [] },
    request(sessionId, sourceId, targetId, sequence) {
      if (!sourceId || !targetId || sourceId === targetId || !registry.get(sourceId) || !registry.get(targetId)
        || !Number.isSafeInteger(sequence)) return
      const incoming = refresh().some(entry => entry.job.session_id === sessionId && entry.job.target_id === sourceId)
      if (!incoming && !existsSync(join(store.dirFor(sourceId), 'memory.sqlite'))) return
      const source = store.dbFor(sourceId)
      const saved = readSessionTransfer(source, sessionId)
      if (!incoming && !saved.memories.length && !saved.tables.some(([, rows]) => rows.length)) return
      source.prepare('INSERT OR IGNORE INTO memory_session_transfers (id, session_id, target_id, move_seq) VALUES (?,?,?,?)')
        .run(id(), sessionId, targetId, sequence)
      drain()
    },
    drain,
  }
}
