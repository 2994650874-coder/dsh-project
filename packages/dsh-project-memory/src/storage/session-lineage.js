import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

function key(snapshot) {
  return JSON.stringify([snapshot.originProject, snapshot.originSession, snapshot.originBatch, snapshot.version])
}

function snapshotId(snapshot) {
  return createHash('sha256').update(key(snapshot)).digest('hex').slice(0, 30)
}

function clip(snapshot, cut) {
  if (!Number.isSafeInteger(snapshot.endSeq) || !snapshot.turns.length || snapshot.sourceSeq > cut) return undefined
  if (snapshot.endSeq <= cut) return snapshot
  const turns = snapshot.turns.filter(turn =>
    Number.isSafeInteger(turn.assistant) && turn.assistant <= cut && turn.user <= cut)
  if (!turns.length) return undefined
  // A mixed summary may mention events from beyond the actual fork point.
  return { ...snapshot, turns, endSeq: turns.at(-1).assistant, summary: null, memoryId: undefined }
}

export function createSessionLineage({ store, registry }) {
  const hasStore = projectId => registry.get(projectId) && existsSync(join(store.dirFor(projectId), 'memory.sqlite'))

  function edge(projectId, sessionId) {
    if (!hasStore(projectId)) return undefined
    return store.dbFor(projectId).prepare('SELECT * FROM memory_branch_edges WHERE session_id = ?').get(sessionId)
  }

  function snapshots(projectId, sessionId) {
    if (!hasStore(projectId)) return []
    return store.dbFor(projectId).prepare('SELECT detail_json, memory_id FROM memory_branch_prefix WHERE session_id = ?').all(sessionId)
      .map(row => ({ ...JSON.parse(row.detail_json), memoryId: row.memory_id ?? undefined }))
  }

  function sourcePrefix(branch, visited) {
    const projectId = branch.parent_project_id
    const parent = branch.parent_session_id
    if (!hasStore(projectId)) return []
    return [...inherited(projectId, parent, visited, true), ...store.sessionBatches(projectId, parent, { inherited: true }).map(batch => ({
      originProject: projectId, originSession: parent, originBatch: batch.id,
      version: batch.version, memoryId: batch.memoryId, sourceSeq: batch.sourceSeq, endSeq: batch.endSeq,
      turns: batch.turns, summary: batch.summary,
    }))].flatMap(item => clip(item, branch.cut_seq) ?? [])
  }

  function inherited(projectId, sessionId, visited = new Set(), includePending = false) {
    const identity = JSON.stringify([projectId, sessionId])
    if (visited.has(identity)) return []
    const branch = edge(projectId, sessionId)
    const saved = snapshots(projectId, sessionId)
    if (!branch) return saved
    if (!includePending && !branch.activated) return []
    visited.add(identity)
    // Live references never cross project boundaries. Moves carry bounded copies.
    if (branch.parent_project_id !== projectId) return saved
    const live = sourcePrefix(branch, visited)
    const liveByBatch = new Map(live.map(item => [key(item), item]))
    for (const item of saved) {
      if (!liveByBatch.has(key(item))) liveByBatch.set(key(item), item)
    }
    return [...liveByBatch.values()].sort((a, b) => a.sourceSeq - b.sourceSeq)
  }

  function register(projectId, { sessionId, parentSessionId, cut }) {
    if (!registry.get(projectId) || !sessionId || !parentSessionId || sessionId === parentSessionId
      || !Number.isSafeInteger(cut) || cut < 0) throw Error('Invalid host fork identity')
    const existing = edge(projectId, sessionId)
    if (existing && (existing.parent_project_id !== projectId || existing.parent_session_id !== parentSessionId || existing.cut_seq !== cut)) {
      throw Error('The conversation already has a different verified fork origin')
    }
    if (existing) return
    let ancestor = parentSessionId
    const chain = new Set([sessionId])
    while (ancestor) {
      if (chain.has(ancestor)) throw Error('The verified branch relationship would create a cycle')
      chain.add(ancestor)
      const parent = edge(projectId, ancestor)
      ancestor = parent?.parent_project_id === projectId ? parent.parent_session_id : undefined
    }
    store.dbFor(projectId).prepare(`INSERT INTO memory_branch_edges
      (session_id, parent_project_id, parent_session_id, cut_seq) VALUES (?, ?, ?, ?)`)
      .run(sessionId, projectId, parentSessionId, cut)
  }

  function activate(projectId, sessionId) {
    const branch = edge(projectId, sessionId)
    if (!branch || branch.activated) return
    const db = store.dbFor(projectId)
    store.transaction(db, () => {
      db.prepare('UPDATE memory_branch_edges SET activated = 1 WHERE session_id = ?').run(sessionId)
      if (branch.parent_project_id !== projectId) restore(db, projectId, sessionId, sourcePrefix(branch, new Set()))
    })
    store.notifyManagement()
  }

  // Called in the destination SQLite transaction, before its transfer receipt.
  function restore(target, projectId, sessionId, incoming, departingOrigin) {
    const put = target.prepare(`INSERT INTO memory_branch_prefix
      (session_id, origin_project_id, origin_session_id, origin_batch_id, origin_version, memory_id, detail_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id, origin_project_id, origin_session_id, origin_batch_id, origin_version) DO UPDATE
      SET memory_id = excluded.memory_id, detail_json = excluded.detail_json
      WHERE memory_branch_prefix.memory_id IS NULL AND excluded.memory_id IS NOT NULL`)
    for (const snapshot of incoming) {
      const local = snapshot.originProject === projectId && store.sessionBatches(projectId, snapshot.originSession, { inherited: true })
        .find(row => row.id === snapshot.originBatch)
      const same = local && local.version === snapshot.version
      const retained = snapshot.originProject === projectId && target.prepare(`
        SELECT m.status, m.recall_enabled FROM memory_session_summary s JOIN memories m
          ON m.source_session = s.session_id AND m.source_event_start = s.source_seq AND m.fact_key GLOB 'turn-summary-*'
        WHERE s.session_id = ? AND s.batch_id = ?
      `).get(snapshot.originSession, snapshot.originBatch)
      const withheld = retained && (retained.recall_enabled === 0 || ['forgotten', 'archived'].includes(retained.status))
      const historical = snapshot.historical || Boolean(local && !same)
      const referencesLocal = same && snapshot.summary !== null && local.endSeq === snapshot.endSeq
        && snapshot.originSession !== departingOrigin
      let memoryId
      if (!referencesLocal && !historical && !withheld && snapshot.summary) {
        const factKey = 'turn-summary-' + createHash('sha256').update(JSON.stringify([sessionId, key(snapshot)])).digest('hex').slice(0, 30)
        const saved = store.putMemory(projectId, { factKey, content: snapshot.summary, sourceSession: sessionId,
          sourceEventStart: snapshot.sourceSeq, sourceEventEnd: snapshot.endSeq })
        memoryId = saved?.id
      }
      const data = { ...snapshot, id: 'prefix-' + snapshotId(snapshot), memoryId: undefined, historical,
        summary: withheld ? null : snapshot.summary }
      put.run(sessionId, snapshot.originProject, snapshot.originSession, snapshot.originBatch, snapshot.version,
        memoryId ?? null, JSON.stringify(data))
    }
  }

  function locked(sessionId) {
    const branches = registry.list().flatMap(project => !hasStore(project.id) ? [] : store.dbFor(project.id)
      .prepare('SELECT * FROM memory_branch_edges').all())
    const byChild = new Map(branches.map(row => [row.session_id, row]))
    for (let branch of branches) {
      const visited = new Set()
      if (!branch.activated) continue
      while (branch && !visited.has(branch.session_id)) {
        if (branch.parent_session_id === sessionId) return true
        visited.add(branch.session_id)
        branch = byChild.get(branch.parent_session_id)
      }
    }
    return false
  }

  return {
    edge, register, activate, locked, inherited, restore,
    discardSnapshots(projectId, sessionId) {
      store.dbFor(projectId).prepare('DELETE FROM memory_branch_prefix WHERE session_id = ?').run(sessionId)
    },
    preserveDependents(db, projectId, movingId) {
      const children = db.prepare('SELECT session_id FROM memory_branch_edges WHERE parent_project_id = ? AND parent_session_id = ? AND activated <> 0')
        .all(projectId, movingId)
      for (const { session_id: id } of children) restore(db, projectId, id, inherited(projectId, id), movingId)
    },
    childIds() {
      return [...new Set(registry.list().flatMap(project => !hasStore(project.id) ? [] : store.dbFor(project.id)
        .prepare('SELECT session_id FROM memory_branch_edges').all().map(row => row.session_id)))]
    },
    releaseMissing(ids) {
      const pending = new Set(ids)
      let changed
      do {
        changed = false
        for (const id of pending) {
          if (locked(id)) continue
          pending.delete(id)
          for (const { id: projectId } of registry.list()) {
            if (!hasStore(projectId)) continue
            const result = store.dbFor(projectId).prepare('DELETE FROM memory_branch_edges WHERE session_id = ?').run(id)
            changed ||= result.changes > 0
          }
        }
        if (changed) store.notifyManagement()
      } while (changed && pending.size)
    },
    entries(projectId, sessionId) {
      return inherited(projectId, sessionId).map(snapshot => ({
        ...snapshot, id: 'prefix-' + snapshotId(snapshot),
        turnNumbers: snapshot.turns.flatMap(turn => Number.isSafeInteger(turn.number) ? [turn.number] : []),
      }))
    },
    prefixMemory(projectId, memoryId) {
      if (!hasStore(projectId)) return undefined
      const row = store.dbFor(projectId).prepare('SELECT detail_json FROM memory_branch_prefix WHERE memory_id = ?').get(memoryId)
      return row ? JSON.parse(row.detail_json) : undefined
    },
  }
}
