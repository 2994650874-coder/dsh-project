/** Check host-wide session existence without searching the current project's sidebar. */
export async function checkMemorySessions(ctx, sessionIds) {
  const persistence = ctx.get?.('sessionPersistence')
  const missing = []
  const unverified = []
  for (const id of sessionIds) {
    try {
      if (typeof persistence?.open !== 'function') {
        unverified.push(id)
        continue
      }
      const handle = await persistence.open(id, 'read', { signal: AbortSignal.timeout(5000) })
      await handle.close()
    } catch (error) {
      // The installed DSH persistence backend uses this typed refusal only
      // when it cannot locate the requested durable session. Other I/O
      // failures, timeouts, and unsupported formats are inconclusive.
      if (error?.name === 'SessionPersistenceNotFoundError' && error.sessionId === id) missing.push(id)
      else unverified.push(id)
    }
  }
  return { missing, unverified }
}
