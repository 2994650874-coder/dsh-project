import { extractText } from './extract.js'

export async function readBatchSources(ctx, sessionId, turns) {
  const wanted = new Map(turns.flatMap(turn => [
    [turn.user, 'user'], ...(turn.additionalUsers ?? []).map(seq => [seq, 'user']), [turn.assistant, 'assistant'],
  ]))
  const found = new Map()
  function collect(events) {
    for (const event of events ?? []) {
      const kind = wanted.get(event.seq)
      const text = kind === 'user' && event.type === 'user/message' && event.data?.source?.kind === 'user'
        ? extractText(event.data)
        : kind === 'assistant' && event.type === 'assistant/message' ? extractText(event.data?.message) : ''
      if (text) found.set(event.seq, text)
    }
  }
  const session = ctx.get?.('sessions')?.get?.(sessionId) ?? ctx.get?.('agents')?.get?.(sessionId)?.session
  if (typeof session?.snapshotEvents === 'function') {
    for (const seq of wanted.keys()) {
      try { collect(session.snapshotEvents(seq, seq + 1)) } catch { /* Try persistence for this event. */ }
    }
  }
  if (found.size < wanted.size) {
    let handle
    try {
      handle = await ctx.get?.('sessionPersistence')?.open?.(sessionId, 'read')
      if (handle) for (const seq of wanted.keys()) {
        if (!found.has(seq)) collect((await handle.read(seq, 1)).events)
      }
    } catch { /* Deleted or unreadable sources have an explicit empty state. */ }
    finally { await handle?.close()?.catch(() => undefined) }
  }
  return turns.map(turn => ({
    ...(Number.isSafeInteger(turn.number) ? { number: turn.number } : {}),
    user: { seq: turn.user, text: found.get(turn.user) ?? null },
    ...(turn.additionalUsers?.length ? { additionalUsers: turn.additionalUsers.map(seq => ({ seq, text: found.get(seq) ?? null })) } : {}),
    assistant: { seq: turn.assistant, text: found.get(turn.assistant) ?? null },
  }))
}
