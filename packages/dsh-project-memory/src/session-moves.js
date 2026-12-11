function movedDirectory(event) {
  if (event.type === 'working-directory/change') return event.data?.cwd
  if (event.type === 'workspace-root/change') return event.data?.path ?? event.data?.cwd
}

/** Observe host-confirmed directory changes without modifying the conversation. */
export function createSessionMoves(registry, transfer) {
  const live = new WeakMap()
  /** @param {import('@local/dsh-project-core/contracts').ProjectMemorySessionMove} move */
  function afterMove({ sessionId, previousDirectory, directory, sequence }) {
    const before = registry.projectOfPath(previousDirectory)?.id
    const after = registry.projectOfPath(directory)?.id
    if (before && after && before !== after) transfer.request(sessionId, before, after, sequence)
  }
  function onEvent(session, event) {
    if (!session?.id || session.isOwnSeq?.(event.seq) === false) return
    let state = live.get(session)
    if (!state) {
      const prior = session.snapshotEvents?.(0, event.seq) ?? []
      state = {
        directory: prior.map(movedDirectory).findLast(Boolean) ?? session.header?.cwd,
        open: prior.findLast(item => item.type === 'turn/start' || item.type === 'turn/end')?.type === 'turn/start',
        moves: [],
      }
      live.set(session, state)
    }
    if (event.type === 'turn/start') state.open = true
    const directory = movedDirectory(event)
    if (directory) {
      state.moves.push({ sessionId: session.id, previousDirectory: state.directory, directory, sequence: event.seq })
      state.directory = directory
    }
    if (event.type === 'turn/end') state.open = false
    if (state.open) return
    while (state.moves.length) {
      afterMove(state.moves[0])
      state.moves.shift()
    }
  }
  return { afterMove, onEvent }
}
