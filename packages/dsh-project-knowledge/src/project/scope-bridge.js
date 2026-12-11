/**
 * Project scope for the engine's own knowledge tools.
 *
 * The eight `projectKnowledge_*` tools belong to this package's engine row, and
 * this bridge does not re-register them. They are the upstream implementation,
 * so an upstream update merges cleanly — reimplementing them here would fork
 * behaviour that has to be re-reconciled on every release, and the last attempt
 * at that dropped `projectKnowledge_list_documents`, which is what answers
 * "what is in my knowledge?".
 *
 * What the upstream tools do not know is *which project* a call belongs to. They
 * resolve bases through the engine's store, and the engine selects a store from
 * an async-scoped project id. Inside a project the HTTP routes already run under
 * that scope, but a tool call arrives outside it, so every `projectKnowledge_*`
 * call would resolve against no store at all.
 *
 * `tools/execute` is the seam for exactly this: a waterfall wrapped around
 * dispatch, receiving the calling agent. Wrapping each `projectKnowledge_*` call
 * in the caller's project scope is the whole job, and it needs no edit to the
 * upstream body.
 *
 * @module @local/dsh-project-knowledge/src/scope-bridge
 */

/**
 * Tool-name prefix owned by this engine.
 *
 * Must match the `name:` values in `src/tool-knowledge`. It is a prefix rather
 * than a set so a tool added later is covered without editing this file, and it
 * is checked against the *renamed* tools — reading `knowledge_` here would stop
 * matching every tool after the `projectKnowledge_*` rename and silently drop
 * project scoping, which fails as "the search found nothing", not as an error.
 */
const ENGINE_TOOL_PREFIX = 'projectKnowledge_'

/** Resolve membership for both tool admission and dispatch; each call checks live scope. */
export function resolveKnowledgeProjectId(ctx, agent, executionSessionId) {
  const sessionId = executionSessionId ?? agent?.session?.id
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  try {
    return ctx.get?.('projectRegistry')?.projectOfSession?.(sessionId)?.id
  } catch {
    return undefined
  }
}

/**
 * Run the engine's own knowledge tools inside the caller's project scope.
 *
 * Recheck membership at dispatch. A session can move after admission.
 *
 * @param {object} ctx cordis context
 * @param {object} deps
 * @param {() => object | undefined} deps.engine the knowledge engine, or undefined
 * @param {object} deps.log logger
 * @returns {void}
 */
export function installProjectScopeBridge(ctx, deps) {
  const { engine, log } = deps

  /**
   * Wrap one dispatch so the engine sees the caller's project.
   * @param {any} exec dispatch execution carrying the calling agent
   * @param {() => Promise<any>} next continues the waterfall
   * @returns {Promise<any>}
   */
  async function dispatchInProjectScope(exec, next) {
    const name = typeof exec?.name === 'string' ? exec.name : ''
    if (!name.startsWith(ENGINE_TOOL_PREFIX)) return next()

    const projectId = resolveKnowledgeProjectId(ctx, exec.agent, exec.sessionId)
    if (projectId === undefined) throw new Error('knowledge requires an active project session (kb-scope)')

    const service = engine()
    if (service === undefined) throw new Error('project knowledge service is unavailable')

    const storeDir = service.projectStoreDirFor?.(projectId)
    if (storeDir === undefined) throw new Error('project knowledge storage is unavailable')

    try {
      return await service.withProjectStore(projectId, { storeDir }, next)
    } catch (error) {
      // A store that will not open is the engine's failure to report, not this
      // bridge's: rethrow so the model sees the real reason instead of an empty
      // result that looks like "the project has no documents".
      log?.warn?.(`[dsh-project-knowledge] ${name} failed in project ${projectId}: ${error?.message ?? error}`)
      throw error
    }
  }

  // `ctx.on` IS an effect: the listener is removed when this plugin unloads, so
  // no manual `removeListener` is needed. The listener receives `(payload, next)`
  // and returning `next()` keeps the waterfall going, which is how the engine's
  // own `tools/pre-execute` listener is written.
  ctx.on('tools/execute', dispatchInProjectScope)
}
