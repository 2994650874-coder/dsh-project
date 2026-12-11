import { captureEvidence } from './extract.js'

const RECALL = 'dsh-project-memory'
// Existing session logs retain the tool names used before recall was unified.
const READ_TOOLS = new Set(['projectMemory_recall', 'projectMemory_search', 'projectMemory_read'])

function sourceOf(event) {
  return (event.type === 'user/message' ? event.data : event.data?.message)?.source
}

function hasValidReference(ref) {
  return typeof ref.id === 'string' && Number.isSafeInteger(ref.version) && typeof ref.status === 'string'
}

/** Read-only history of memory already delivered. Used for recall deduplication and workspace epochs. */
export function createRecallHistory({ store }) {
  const history = new WeakMap()

  function scan(session) {
    if (typeof session?.snapshotEvents !== 'function') return undefined
    let state = history.get(session)
    if (!state) {
      state = { nextSeq: 0, epoch: -1, exposure: new Map(), calls: new Set() }
      history.set(session, state)
    }
    if (state.nextSeq === session.seq) return state
    for (const event of session.snapshotEvents(state.nextSeq)) {
      const source = sourceOf(event)
      if (event.type === 'working-directory/change' || event.type === 'workspace-root/change') state.epoch = event.seq
      if (event.type === 'user/message' && source?.kind === RECALL) {
        state.exposure.set(event.seq, source)
      }
      if (event.type === 'tool/call' && READ_TOOLS.has(event.data?.name)) state.calls.add(event.data.callId)
      if (event.type === 'tool/result' && state.calls.delete(source?.callId) && !event.data?.isError) {
        state.exposure.set(event.seq, event.data?.meta?.projectMemory ?? event.data?.presentationMeta?.projectMemory)
      }
      if (event.type === 'tool/ptc-dispatch' && READ_TOOLS.has(event.data?.name) && !event.data?.isError) {
        // Nested tool results may reappear in the parent tool's output.
        state.exposure.set(event.seq, event.data?.meta?.projectMemory ?? event.data?.presentationMeta?.projectMemory)
      }
      state.nextSeq = event.seq + 1
    }
    return state
  }

  function isCurrentReference(marker, scope) {
    if (!marker || marker.projectId !== scope || !Array.isArray(marker.references)) return false
    return marker.references.every(ref => {
      if (!hasValidReference(ref)) return false
      const row = store.currentReference(scope, ref.id)
      return row && row.version === ref.version && row.status === ref.status && row.status !== 'forgotten' && row.recall_enabled !== 0
    })
  }

  function retained(agent, scope) {
    const session = agent?.session
    const state = scan(session)
    if (state === undefined) return undefined
    const seen = new Map()
    for (const seq of session.surface?.nodes ?? []) {
      const marker = state.exposure.get(seq)
      if (!isCurrentReference(marker, scope)) continue
      for (const ref of marker.references) seen.set(ref.id, ref.version)
    }
    return seen
  }

  function recentUserInput(agent, maxChars = 600) {
    const session = agent?.session
    const state = scan(session)
    if (!state) return undefined
    const nodes = session.surface?.nodes ?? []
    for (let index = nodes.length - 1; index >= 0 && index >= nodes.length - 12; index--) {
      const seq = nodes[index]
      if (seq <= state.epoch) break
      const source = captureEvidence(session.snapshotEvents(seq, seq + 1)[0])
      if (source?.kind === 'user') return { ...source, text: source.text.slice(0, maxChars) }
    }
    return undefined
  }

  return { workspaceEpoch: session => scan(session)?.epoch, retained, recentUserInput }
}
