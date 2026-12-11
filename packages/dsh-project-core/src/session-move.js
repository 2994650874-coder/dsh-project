import { projectDirectoryKey } from './paths.js'

/**
 * Reconcile a completed move explicitly reported by a cooperating host plugin.
 * The destination must already own the persisted session. Only an offline
 * session with a stale directory event needs a new event.
 */
export async function reconcileSessionMove(ctx, { sessionId, targetWorkspaceId } = {}, onMove) {
  if (typeof sessionId !== 'string' || !sessionId.trim()
    || typeof targetWorkspaceId !== 'string' || !targetWorkspaceId.trim()) {
    throw new TypeError('sessionId and targetWorkspaceId are required')
  }
  const workspaces = ctx.get('workspaceRegistry')
  const target = workspaces?.list().find(workspace =>
    (workspace.id ?? workspace.workspaceId) === targetWorkspaceId)
  const targetPath = target?.path
  const targetKey = projectDirectoryKey(targetPath)
  if (targetKey === '') throw new Error('The target workspace does not exist')

  function requireDestinationMembership() {
    const ids = target.record?.sessionIds ?? target.sessionIds
    if (!ids?.includes(sessionId)) {
      throw new Error('The target workspace does not contain this session')
    }
  }

  const persistence = ctx.get('sessionPersistence')
  if (typeof persistence?.open !== 'function') throw new Error('Session persistence is unavailable')
  requireDestinationMembership()

  async function readDirectory(handle) {
    if (projectDirectoryKey(handle.header?.cwd) !== targetKey) {
      throw new Error('The persisted session is not in the reported target workspace')
    }
    const { events } = await handle.read(0)
    const change = events.findLast(event => event.type === 'working-directory/change')
    const cwd = change?.data?.cwd ?? handle.header.cwd
    const previous = change && events.findLast(event => event.seq < change.seq
      && event.type === 'working-directory/change'
      && projectDirectoryKey(event.data?.cwd) !== projectDirectoryKey(cwd))
    return { cwd, events, previousDirectory: previous?.data?.cwd, sequence: change?.seq }
  }

  function publish(previousDirectory, sequence) {
    if (typeof previousDirectory !== 'string' || !Number.isSafeInteger(sequence)) return
    try {
      onMove?.({ sessionId, previousDirectory, directory: targetPath, sequence })
    } catch (error) {
      ctx.logger?.warn?.('[dsh-project-core] memory transfer could not be queued: ' + String(error))
    }
  }

  const reader = await persistence.open(sessionId, 'read')
  try {
    const observed = await readDirectory(reader)
    if (projectDirectoryKey(observed.cwd) === targetKey) {
      publish(observed.previousDirectory, observed.sequence)
      return { corrected: false }
    }
  } finally {
    await reader.close()
  }

  function requireReleasedSession() {
    if (ctx.get('sessions')?.get(sessionId) || ctx.get('agents')?.get(sessionId)) {
      throw new Error('Close the session before reconciling its directory')
    }
  }

  requireReleasedSession()
  const writer = await persistence.open(sessionId, 'write')
  let previousDirectory, sequence
  try {
    requireReleasedSession()
    requireDestinationMembership()
    const { cwd, events } = await readDirectory(writer)
    if (projectDirectoryKey(cwd) === targetKey) return { corrected: false }
    previousDirectory = cwd
    sequence = (events.at(-1)?.seq ?? -1) + 1
    await writer.append([{
      type: 'working-directory/change',
      seq: sequence,
      time: Date.now(),
      data: { cwd: targetPath },
    }])
    await writer.flush()
  } finally {
    await writer.close()
  }

  const verified = await persistence.open(sessionId, 'read')
  try {
    const { cwd, events } = await readDirectory(verified)
    if (projectDirectoryKey(cwd) !== targetKey) {
      throw new Error('The session still uses a directory outside the reported target workspace')
    }
    const projectionCache = ctx.get('sessionProjectionCache')
    if (typeof projectionCache?.coldSnapshot === 'function') {
      try {
        if (projectionCache.coldSnapshot.length === 1) await projectionCache.coldSnapshot(sessionId)
        else await projectionCache.coldSnapshot(verified.header, verified.inheritedEventCount ?? 0, events)
      } catch (error) {
        ctx.logger?.warn?.('[dsh-project-core] moved session cache refresh failed: ' + String(error))
      }
    }
  } finally {
    await verified.close()
  }
  publish(previousDirectory, sequence)
  return { corrected: true }
}

