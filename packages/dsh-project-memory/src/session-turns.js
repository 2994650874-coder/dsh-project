import { readBatchSources } from './batch-sources.js'
import { captureEvidence } from './extract.js'

/** Index host turn boundaries. Ordinals are independent of memory batches. */
function indexEvents(index, events) {
  for (const event of events) {
    if (event.type === 'turn/start') {
      const number = event.data?.turn ?? event.turn
      index.open = {
        number: Number.isSafeInteger(number) && number > 0 ? number : index.turns.length + 1,
        start: event.seq,
      }
      index.turns.push(index.open)
    } else if (event.type === 'turn/end' && index.open) {
      index.open.end = event.seq
      const reason = event.data?.reason?.kind ?? event.reason?.kind
      index.open.completed = reason === 'completed' || reason === 'stop'
      index.open = undefined
    }
  }
}

function newIndex() {
  return { turns: [], open: undefined, next: 0 }
}

/** DSH retains the real turn numbering even when earlier memories were removed. */
export function createSessionTurns(ctx) {
  const liveIndexes = new WeakMap()

  function liveSession(id) {
    return ctx.get?.('sessions')?.get?.(id) ?? ctx.get?.('agents')?.get?.(id)?.session
  }

  async function inspect(id, signal, use) {
    const session = liveSession(id)
    if (typeof session?.snapshotEvents === 'function') {
      let index = liveIndexes.get(session)
      if (!index || session.seq < index.next) {
        index = newIndex()
        liveIndexes.set(session, index)
      }
      if (!Number.isSafeInteger(session.seq) || session.seq > index.next) {
        const events = session.snapshotEvents(index.next)
        indexEvents(index, events)
        index.next = (events.at(-1)?.seq ?? index.next - 1) + 1
      }
      return use(index.turns, (start, end) => session.snapshotEvents(start, end),
        ctx.get?.('workingDirectory')?.get?.(session) ?? session.header?.cwd)
    }
    const persisted = ctx.get?.('sessionPersistence')
    if (!persisted?.open) return undefined
    let handle
    try {
      handle = await persisted.open(id, 'read', { signal })
      const { events } = await handle.read(0)
      signal?.throwIfAborted()
      const index = newIndex()
      indexEvents(index, events)
      const changed = events.findLast(event => event.type === 'working-directory/change'
        || event.type === 'workspace-root/change')
      return use(index.turns, (start, end = Infinity) => events.filter(event => event.seq >= start && event.seq < end),
        changed?.data?.cwd ?? changed?.data?.path ?? handle.header?.cwd)
    } catch (error) {
      signal?.throwIfAborted()
      if (error?.name === 'AbortError') throw error
      return undefined
    } finally {
      await handle?.close()?.catch(() => undefined)
    }
  }

  return {
    async forkBoundary(id) {
      const session = liveSession(id)
      const count = session?.inheritedEventCount
      if (Number.isSafeInteger(count) && count > 0) {
        return { cut: count - 1, directory: ctx.get?.('workingDirectory')?.get?.(session) ?? session.header?.cwd }
      }
      const persistence = ctx.get?.('sessionPersistence')
      if (!persistence?.open) return undefined
      const handle = await persistence.open(id, 'read')
      try {
        return Number.isSafeInteger(handle.inheritedEventCount) && handle.inheritedEventCount > 0
          ? { cut: handle.inheritedEventCount - 1, directory: handle.header?.cwd } : undefined
      } finally {
        await handle.close()
      }
    },
    directory(id, signal) {
      const session = liveSession(id)
      if (session) return ctx.get?.('workingDirectory')?.get?.(session) ?? session.header?.cwd
      return inspect(id, signal, (_turns, _events, directory) => directory)
    },
    async locate(id, pairs, signal) {
      return await inspect(id, signal, turns => {
        let index = 0
        return pairs.map(pair => {
          while (index < turns.length && turns[index].end < pair.user) index++
          const turn = turns[index]
          return turn?.completed && turn.start < pair.user && pair.assistant < turn.end
            ? turn.number : undefined
        })
      }) ?? pairs.map(() => undefined)
    },
    messageTurn(id, messageId, signal) {
      return inspect(id, signal, (turns, events) => {
        const rows = events(0)
        const reply = rows.find(event => event.type === 'assistant/message' && event.data?.message?.id === messageId)
        const evidence = captureEvidence(reply)
        if (evidence?.kind !== 'assistant') return undefined
        const turn = turns.find(item => item.completed && item.start < reply.seq && reply.seq < item.end)
        if (!turn) return undefined
        const users = rows.filter(event => event.seq > turn.start && event.seq < reply.seq
          && event.type === 'user/message' && event.data?.source?.kind === 'user')
        if (!users.length) return undefined
        return { position: { number: turn.number, user: users[0].seq, assistant: reply.seq,
          additionalUsers: users.slice(1).map(event => event.seq) }, preview: evidence.text }
      })
    },
    async read(id, number, signal) {
      const pair = await inspect(id, signal, (turns, events) => {
        const turn = turns.find(item => item.number === number)
        if (!turn || turn.end === undefined) return undefined
        const users = []
        let assistant
        for (const event of events(turn.start, turn.end)) {
          const item = captureEvidence(event)
          if (item?.kind === 'user') users.push(item.seq)
          if (event.type === 'assistant/message') assistant = item?.seq
        }
        if (!users.length || assistant === undefined) return undefined
        const [user, ...additionalUsers] = users
        return { user, additionalUsers, assistant }
      })
      signal?.throwIfAborted()
      if (!pair) return undefined
      const [turn] = await readBatchSources(ctx, id, [pair])
      return { number, ...turn }
    },
  }
}
