/** Optional evidence is admitted once for the step under a single deadline. */
export const AUTO_RECALL_BUDGET_MS = 1000

export function createProjectContext({ registry, logger, budgetMs = AUTO_RECALL_BUDGET_MS }) {
  const lanes = new Map()
  const movement = new WeakMap()

  function scope(agent) {
    const sessionId = agent?.session?.id ?? agent?.id
    return sessionId ? registry.projectOfSession(sessionId)?.id : undefined
  }

  function epoch(session) {
    if (typeof session?.snapshotEvents !== 'function') return undefined
    let cursor = movement.get(session)
    if (!cursor) {
      cursor = { next: 0, epoch: -1 }
      movement.set(session, cursor)
    }
    if (cursor.next === session.seq) return cursor.epoch
    for (const event of session.snapshotEvents(cursor.next)) {
      if (event.type === 'working-directory/change' || event.type === 'workspace-root/change') cursor.epoch = event.seq
      cursor.next = event.seq + 1
    }
    return cursor.epoch
  }

  async function onPreStep(payload, next) {
    const enabled = [...lanes.entries()].sort(([left], [right]) => left.localeCompare(right))
    const base = await next()
    if (base.kind !== 'enter' || payload.signal?.aborted) return base

    const projectId = scope(payload.agent)
    let evidence = []
    if (projectId && base.messages.length && enabled.length) {
      const initialEpoch = epoch(payload.agent?.session)
      const isCurrent = () => scope(payload.agent) === projectId && epoch(payload.agent?.session) === initialEpoch
      const deadlineAt = Date.now() + budgetMs
      const controller = new AbortController()
      const signal = payload.signal ? AbortSignal.any([payload.signal, controller.signal]) : controller.signal
      const vectors = new Map()
      const embeddingDeadlineAt = deadlineAt - Math.min(420, Math.floor(budgetMs * 0.42))
      const responseDeadlineAt = deadlineAt - Math.min(35, Math.floor(budgetMs * 0.1))
      /** @type {import('../contracts.js').ProjectRecallTurn} */
      const turn = {
        projectId, isCurrent, signal, deadlineAt, embeddingDeadlineAt, responseDeadlineAt,
        until(task, endsAt, fallback) {
          return resultUntil(task, signal, endsAt, fallback)
        },
        embedQuery(runtime, input) {
          const text = input.trim()
          const profile = runtime?.profile
          if (!text || !profile || signal.aborted) return Promise.resolve(undefined)
          const key = JSON.stringify([profile, text])
          if (!vectors.has(key)) {
            const time = embeddingDeadlineAt - Date.now()
            const lookup = time > 0
              ? resultUntil(Promise.resolve().then(() => runtime.embedQuery(text, signal, time)),
                  signal, embeddingDeadlineAt, undefined)
              : Promise.resolve(undefined)
            vectors.set(key, lookup)
          }
          return vectors.get(key)
        },
      }
      const ready = new Map()
      // A stuck provider gets no extra time and its late result cannot mutate
      // this turn. A finished branch remains usable if another branch times out.
      const timeout = setTimeout(() => controller.abort(), budgetMs)
      let stop
      const cancellation = new Promise(resolve => {
        stop = resolve
        if (signal.aborted) resolve()
        else signal.addEventListener('abort', resolve, { once: true })
      })
      try {
        const jobs = enabled.map(async ([name, lane]) => {
          try {
            if (signal.aborted) return
            const result = await lane.prepare?.(payload, turn)
            if (result?.message && !signal.aborted && Date.now() <= deadlineAt) ready.set(name, result)
          } catch (error) {
            if (!signal.aborted) logger?.warn?.('[dsh-project] ' + name + ' automatic retrieval skipped', error?.message)
          }
        })
        await Promise.race([Promise.allSettled(jobs), cancellation])
        if (!payload.signal?.aborted && isCurrent()) {
          evidence = enabled.flatMap(([name, lane]) => {
            const result = ready.get(name)
            return result && lanes.get(name) === lane ? [result] : []
          })
        }
      } finally {
        clearTimeout(timeout)
        signal.removeEventListener('abort', stop)
        controller.abort()
      }
    }

    payload.signal?.throwIfAborted()
    const messages = []
    const accepted = new Set()
    for (const item of evidence) {
      try {
        if (item.isCurrent?.() === false) continue
        const key = JSON.stringify(item.message.content)
        if (accepted.has(key)) continue
        // Commit only admitted evidence. turn.signal is for retrieval and may
        // already be aborted after the search window closes.
        item.commit?.()
        accepted.add(key)
        messages.push(item.message)
      } catch (error) {
        logger?.warn?.('[dsh-project] evidence could not be admitted', error?.message)
      }
    }
    if (!messages.length) return base
    return { ...base, messages: foldEvidence(base.messages, payload.messages ?? [], messages) }
  }

  return {
    /** @type {import('../contracts.js').ProjectContextService<Parameters<typeof onPreStep>[0]>['register']} */
    register(id, lane) {
      lanes.set(id, lane)
      return () => {
        if (lanes.get(id) === lane) lanes.delete(id)
      }
    },
    onPreStep,
  }
}

function resultUntil(task, signal, endsAt, fallback) {
  return new Promise(resolve => {
    let timer
    const finish = value => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      resolve(value)
    }
    const cancel = () => finish(fallback)
    task.then(finish, cancel)
    const remaining = endsAt - Date.now()
    if (signal.aborted || remaining <= 0) cancel()
    else {
      signal.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(cancel, remaining)
    }
  })
}

function foldEvidence(messages, claimed, evidence) {
  for (let index = messages.length - 1; index >= 0; index--) {
    if (claimed.includes(messages[index])) {
      return [...messages.slice(0, index + 1), ...evidence, ...messages.slice(index + 1)]
    }
  }
  return [...messages, ...evidence]
}
