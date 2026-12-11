/** Observe the same host method as DSH's message and sidebar fork actions. */
export function observeSessionFork(controller, record, log) {
  const original = controller?.fork
  if (typeof original !== 'function') return () => {}
  const own = Object.hasOwn(controller, 'fork')
  async function forkWithLineage(request, ...args) {
    const result = await Reflect.apply(original, this, [request, ...args])
    try {
      await record({ parentSessionId: request?.sessionId, sessionId: result?.sessionId })
    } catch (error) {
      log?.warn?.('[dsh-project-memory] could not record the successful DSH fork', error?.message)
    }
    return result
  }
  controller.fork = forkWithLineage
  return () => {
    if (controller.fork !== forkWithLineage) return
    if (own) controller.fork = original
    else delete controller.fork
  }
}

export function installSessionForkTracking(ctx, { registry, lineage, sessionTurns, log }) {
  async function record({ parentSessionId, sessionId }) {
    if (typeof sessionId !== 'string' || typeof parentSessionId !== 'string') return
    const boundary = await sessionTurns.forkBoundary(sessionId)
    if (!boundary) return
    const project = registry.projectOfPath(boundary.directory)
    const origin = registry.projectOfPath(await sessionTurns.directory(parentSessionId))
    if (!project || project.id !== origin?.id) return
    lineage.register(project.id, { sessionId, parentSessionId, cut: boundary.cut })
  }
  const install = scope => {
    const controller = scope.get?.('sessionController')
    if (controller) scope.effect(() => observeSessionFork(controller, record, log), 'memory.sessionForkTracking')
  }
  if (typeof ctx.inject === 'function') ctx.inject(['sessionController'], install)
  else install(ctx)
  ctx.on('session/created', session => {
    // Other host fork entry points may persist the identity themselves.
    const header = session.header
    if (header?.origin === 'subagent' || !header?.parentSession) return
    const project = registry.projectOfPath(header.cwd)
    const count = session.inheritedEventCount
    if (!project || !Number.isSafeInteger(count) || count < 1) return
    try {
      lineage.register(project.id, { sessionId: session.id, parentSessionId: header.parentSession, cut: count - 1 })
    } catch (error) {
      log?.warn?.('[dsh-project-memory] could not record host fork metadata', error?.message)
    }
  })
}
