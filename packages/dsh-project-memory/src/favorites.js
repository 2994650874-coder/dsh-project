import { randomUUID } from 'node:crypto'
import { readBatchSources } from './batch-sources.js'

const columns = 'id, session_id AS sessionId, message_id AS messageId, title, preview, created_at AS createdAt'

export function createFavorites({ ctx, store, registry, sessionTurns, sessionProject = id => registry.projectOfSession?.(id)?.id }) {
  const dbFor = projectId => store.dbFor(projectId)
  const validSession = id => typeof id === 'string' && id.length <= 160 && /^session-[\w-]+$/.test(id)
  const activeProject = id => validSession(id) ? sessionProject(id) : undefined
  const liveSession = id => ctx.get?.('sessions')?.get?.(id) ?? ctx.get?.('agents')?.get?.(id)?.session
  async function owningProject(sessionId) {
    if (!validSession(sessionId)) return undefined
    if (liveSession(sessionId)) return activeProject(sessionId)
    const directory = await sessionTurns?.directory(sessionId, AbortSignal.timeout(5000))
    return typeof directory === 'string' ? registry.projectOfPath?.(directory)?.id : undefined
  }
  function notify(projectId) { store.notifyManagement(projectId, 'favorites') }
  function remove(projectId, id) {
    const row = dbFor(projectId).prepare(`SELECT ${columns} FROM memory_favorites WHERE id=?`).get(id)
    if (dbFor(projectId).prepare('DELETE FROM memory_favorites WHERE id=?').run(id).changes) notify(projectId)
    return { id, projectId, sessionId: row?.sessionId, messageId: row?.messageId, saved: false }
  }
  return {
    list(projectId) {
      return dbFor(projectId).prepare(`SELECT ${columns} FROM memory_favorites ORDER BY created_at DESC, id`).all()
    },
    session(sessionId) {
      const projectId = activeProject(sessionId)
      return { projectId, messageIds: projectId ? dbFor(projectId)
        .prepare('SELECT message_id AS id FROM memory_favorites WHERE session_id=?').all(sessionId).map(row => row.id) : [] }
    },
    async change(body) {
      const { sessionId, messageId, saved, projectId: expectedProject } = body ?? {}
      if (typeof messageId !== 'string' || !messageId || messageId.length > 200 || typeof saved !== 'boolean') return undefined
      const projectId = activeProject(sessionId)
      if (!projectId || projectId !== expectedProject || !registry.get(projectId)) return undefined
      const db = dbFor(projectId)
      const existing = db.prepare('SELECT id FROM memory_favorites WHERE session_id=? AND message_id=?').get(sessionId, messageId)
      if (!saved) return existing ? remove(projectId, existing.id) : { projectId, sessionId, messageId, saved: false }
      if (existing) return { id: existing.id, projectId, sessionId, messageId, saved: true }
      const turn = await sessionTurns.messageTurn(sessionId, messageId, AbortSignal.timeout(5000))
      if (!turn || activeProject(sessionId) !== projectId || !registry.get(projectId)) return undefined
      const live = liveSession(sessionId)
      const title = (live ? ctx.get?.('sessionTitle')?.get?.(live)?.title : undefined) || '对话 · ' + sessionId.slice(-8)
      const current = dbFor(projectId)
      current.prepare('INSERT OR IGNORE INTO memory_favorites VALUES (?,?,?,?,?,?,?)').run(
        randomUUID(), sessionId, messageId, title.slice(0, 240), turn.preview.replace(/\s+/g, ' ').slice(0, 260),
        JSON.stringify(turn.position), Date.now())
      notify(projectId)
      return { id: current.prepare('SELECT id FROM memory_favorites WHERE session_id=? AND message_id=?').get(sessionId, messageId).id,
        projectId, sessionId, messageId, saved: true }
    },
    async read(projectId, id) {
      const row = dbFor(projectId).prepare(`SELECT ${columns}, turn_json AS turnJson FROM memory_favorites WHERE id=?`).get(id)
      if (!row) return undefined
      const { turnJson, ...favorite } = row
      const position = JSON.parse(turnJson)
      if (await owningProject(row.sessionId) !== projectId) return { favorite, number: position.number }
      const [turn] = await readBatchSources(ctx, row.sessionId, [position])
      if (await owningProject(row.sessionId) !== projectId || !registry.get(projectId)) return undefined
      return { favorite, number: position.number, turn }
    },
    remove,
  }
}
