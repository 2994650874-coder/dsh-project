import { readBatchSources } from './batch-sources.js'
import { sanitizedText } from './extract.js'

function snippet(message) {
  return message ? { seq: message.seq, text: message.text ? sanitizedText(message.text).slice(0, 1600) : null } : undefined
}

function hasTurn(batches, position) {
  return batches.some(batch => batch.turns.some(turn =>
    turn.number === position.number && turn.user === position.user && turn.assistant === position.assistant))
}

export function createSessionRecall({ ctx, registry, store, sessionTurns }) {
  async function authorize(projectId, sessionId, exec, original = false) {
    if (!registry.get(projectId) || store.archivedSessions.has(sessionId)) return undefined
    const mode = store.sessionMode(projectId, sessionId)
    if (mode === 'blocked') return undefined
    const caller = exec?.sessionId ?? exec?.agent?.session?.id
    if (mode === 'removed' && (!original || caller !== sessionId)) return undefined
    const directory = await sessionTurns.directory(sessionId, exec?.signal)
    if (typeof directory !== 'string' || registry.projectOfPath(directory)?.id !== projectId) return undefined
    return directory
  }

  function inheritedBatches(projectId, sessionId, caller) {
    const entries = store.lineage?.entries(projectId, sessionId) ?? []
    return entries.filter(batch => caller === sessionId || !store.archivedSessions.has(batch.originSession))
  }

  async function archivedPrefix(projectId, sessionId, caller, signal) {
    if (!caller || caller === sessionId) return undefined
    const directory = await authorize(projectId, caller, { sessionId: caller, signal })
    if (directory === undefined || !store.archivedSessions.has(sessionId)) return undefined
    const batches = inheritedBatches(projectId, caller, caller).filter(batch => batch.originSession === sessionId)
    return batches.length ? { directory, batches } : undefined
  }

  function presentInherited(batch) {
    return { id: batch.id, summary: batch.summary,
      memoryId: store.archivedSessions.has(batch.originSession) ? null : batch.memoryId ?? null,
      turnNumbers: batch.turnNumbers, sourceSession: batch.originSession,
      inherited: true, historical: batch.historical === true }
  }

  return {
    async catalog(projectId, sessionId, exec) {
      const caller = exec?.sessionId ?? exec?.agent?.session?.id
      if (store.archivedSessions.has(sessionId)) {
        const access = await archivedPrefix(projectId, sessionId, caller, exec?.signal)
        return access ? { batches: access.batches.map(presentInherited) } : undefined
      }
      if (!await authorize(projectId, sessionId, exec)) return undefined
      const inherited = inheritedBatches(projectId, sessionId, caller).map(presentInherited)
      const own = store.sessionBatches(projectId, sessionId).map(batch => ({
        id: batch.id, summary: batch.summary, memoryId: batch.memoryId,
        turnNumbers: batch.turns.flatMap(turn => Number.isSafeInteger(turn.number) ? [turn.number] : []),
      }))
      return { batches: [...inherited, ...own] }
    },
    async read(projectId, sessionId, number, exec) {
      const caller = exec?.sessionId ?? exec?.agent?.session?.id
      const restricted = store.archivedSessions.has(sessionId)
      const access = restricted ? await archivedPrefix(projectId, sessionId, caller, exec?.signal) : undefined
      const directory = restricted ? access?.directory : await authorize(projectId, sessionId, exec, true)
      if (!directory) return undefined
      const batches = restricted ? access.batches
        : [...store.sessionBatches(projectId, sessionId), ...inheritedBatches(projectId, sessionId, caller)]
      const position = batches.flatMap(batch => batch.turns).find(turn => turn.number === number)
      let original
      if (position) {
        const [stored] = await readBatchSources(ctx, restricted ? caller : sessionId, [position])
        original = stored
      } else if (!restricted) {
        // Another conversation cannot recover a branch's protected prefix through the raw-log fallback.
        if (caller !== sessionId && await sessionTurns.directory(caller, exec?.signal) !== directory) return undefined
        original = await sessionTurns.read(sessionId, number, exec?.signal)
        const cut = store.lineage?.edge?.(projectId, sessionId)?.cut_seq
        if (caller !== sessionId && Number.isSafeInteger(cut) && original?.user?.seq <= cut) return undefined
      }
      if (!original) return undefined
      if (restricted) {
        const current = await archivedPrefix(projectId, sessionId, caller, exec?.signal)
        if (current?.directory !== directory || !hasTurn(current.batches, position)) return undefined
      } else {
        if (await authorize(projectId, sessionId, exec, true) !== directory) return undefined
        if (position && !hasTurn([...store.sessionBatches(projectId, sessionId),
          ...inheritedBatches(projectId, sessionId, caller)], position)) return undefined
      }
      return { original: {
        user: snippet(original.user), assistant: snippet(original.assistant),
        ...(original.additionalUsers?.length ? { additionalUsers: original.additionalUsers.map(snippet) } : {}),
      } }
    },
  }
}
