import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function installSessionArchiveTracking(ctx, store, dshHome, log) {
  const file = join(dshHome, 'dsh-project-memory-archives.json')
  const sealed = new Set()
  const requested = new Map()
  const restoring = new Map()
  let archived = new Set()
  let active = true

  try {
    const ids = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('Invalid archive state')
    for (const id of ids) sealed.add(id)
  } catch (error) {
    if (error?.code !== 'ENOENT') log.warn?.('[dsh-project-memory] could not load sealed sessions', error?.message)
  }
  store.setArchivedSessions(sealed)

  function publish() {
    store.setArchivedSessions(sealed)
    const temp = file + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(temp, JSON.stringify([...sealed]) + '\n')
      renameSync(temp, file)
    } catch (error) {
      log.warn?.('[dsh-project-memory] could not persist sealed sessions', error?.message)
    } finally {
      try { rmSync(temp, { force: true }) } catch {}
    }
  }

  async function confirmRestore(id, token) {
    try {
      const sessions = ctx.get?.('sessions')
      if (!sessions?.get?.(id)) {
        const persistence = ctx.get?.('sessionPersistence')
        if (!persistence?.open) return
        const handle = await persistence.open(id, 'read')
        await handle.close()
      }
      if (active && restoring.get(id) === token && !archived.has(id)) {
        sealed.delete(id)
        publish()
      }
    } catch (error) {
      log.warn?.('[dsh-project-memory] could not confirm session restoration', error?.message)
    } finally {
      if (restoring.get(id) === token) restoring.delete(id)
    }
  }

  function observe(ids) {
    const previous = archived
    archived = new Set(ids)
    let changed = false
    for (const id of archived) {
      restoring.delete(id)
      if (!sealed.has(id)) {
        sealed.add(id)
        changed = true
      }
    }
    for (const [id, expiresAt] of requested) {
      if (Date.now() > expiresAt) { requested.delete(id); continue }
      if (previous.has(id) && !archived.has(id) && sealed.has(id)) {
        requested.delete(id)
        const token = Symbol()
        restoring.set(id, token)
        void confirmRestore(id, token)
      }
    }
    if (changed) publish()
  }

  try {
    const initial = ctx.get?.('workspaceRegistry')?.archivedSessionIds
    if (Array.isArray(initial)) observe(initial)
  } catch {}

  ctx.on('workspace/session-unarchiving', ({ sessionId }) => {
    if (sealed.has(sessionId) && archived.has(sessionId)) requested.set(sessionId, Date.now() + 60_000)
  })
  ctx.on('domain/changed', change => {
    if (change.domain === 'workspace' && change.table === '' && change.operation === 'put'
        && Array.isArray(change.value?.archivedSessionIds)) observe(change.value.archivedSessionIds)
  })
  ctx.effect(() => () => {
    active = false
    restoring.clear()
    requested.clear()
  }, 'memory.archiveTracking')
}
