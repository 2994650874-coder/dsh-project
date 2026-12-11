/**
 * `@local/dsh-project-core` — the project container for DeepSeek Harness.
 *
 * A project has a stable id, a primary root, and optional instructions.
 * The host session's current directory determines which project applies.
 *
 * Runtime constraints this plugin is built around (all verified against the
 * installed DSH 0.2.2-rc.3):
 *
 * - A third-party plugin cannot import `@deepseek-ai/*` packages; they live in
 *   the app ASAR and are not resolvable from the profile. So this package has
 *   no dependency on host-private packages. The model engine has its own
 *   optional native inference dependencies.
 * - Capabilities arrive through `ctx` only: `ctx.storageDomain` for persistence,
 *   `ctx.tools` for model tools, `ctx.systemPrompt` for the project section.
 *
 * Every registration is owned by this plugin's context and removed on unload.
 *
 * @module @local/dsh-project-core
 */

import { projectsDomainSpec } from './src/domain.js'
import { ProjectRegistry } from './src/registry.js'
import { createProjectTools } from './src/tools.js'
import { reconcileSessionMove } from './src/session-move.js'
import { projectInstructionContext } from './src/project-instructions.js'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createProjectContext } from './src/context.js'
import { createProjectModelService } from './src/models/service.js'

/** Loader entry name. */
export const name = 'dsh-project-core'

/** Services this plugin needs before it may activate. */
export const inject = ['storageDomain', 'tools', 'systemPrompt']

/**
 * Activation.
 * @param {object} ctx cordis context
 * @param {object} [config] row config from `cordis.patch.yml`
 * @returns {Promise<void>}
 */
export async function apply(ctx, config = {}) {
  const log = ctx.logger ?? console
  const domain = await ctx.storageDomain.open(projectsDomainSpec)
  ctx.effect(() => () => domain.close(), 'projects.domainClose')

  const registry = new ProjectRegistry({
    domain,
    newId: () => crypto.randomUUID(),
    // Read the host projection so a reopened or moved session uses its current directory.
    sessionCwd: (sessionId) => sessionCwd(ctx, sessionId),
  })

  // Expose the registry so the UI half, the memory half and the knowledge half
  // reach projects through one service instead of re-reading the domain.
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const models = createProjectModelService(ctx, dshHome)
  const projectContext = createProjectContext({ registry, logger: log })
  ctx.provide('projectModels', models)
  ctx.provide('projectContext', projectContext)
  ctx.on?.('agent/pre-step', projectContext.onPreStep)
  ctx.effect(() => () => models.dispose(), 'projects.modelClose')
  /** @satisfies {import('./contracts.js').ProjectRegistryService} */
  const projectRegistry = registry
  ctx.provide('projectRegistry', projectRegistry)
  ctx.provide('projectSessionMoves', {
    afterMove: input => reconcileSessionMove(ctx, input,
      detail => {
        /** @type {import('./contracts.js').ProjectMemorySessionMovesService | undefined} */
        const memoryMoves = ctx.get?.('projectMemorySessionMoves')
        memoryMoves?.afterMove(detail)
      }),
  })


  // Model-facing tools. Registered on this plugin's context, so unloading the
  // plugin removes them.
  const tools = createProjectTools(registry)
  for (const definition of tools) {
    ctx.effect(() => ctx.tools.register(definition), `projects.tool:${definition.name}`)
  }

  ctx.effect(() => ctx.systemPrompt.context({
    name: 'project:current',
    order: 100,
    required: true,
    interpolate: false,
    text(assembly) {
      const sessionId = sessionIdOf(assembly)
      if (sessionId === '') return ''
      const project = registry.projectOfSession(sessionId)
      if (project === undefined) {
        return 'Current workspace is outside any project. Continue the existing conversation. Project knowledge and project memory tools are unavailable.'
      }
      const agent = assembly.agent ?? assembly.scope
      const names = new Set(ctx.tools.schemas(agent, assembly.toolSet).map(tool => tool.name))
      const capabilities = []
      if ([...names].some(name => name.startsWith('projectKnowledge_'))) {
        capabilities.push('project knowledge (projectKnowledge_*)')
      }
      const memoryTools = ctx.get?.('projectMemoryToolNames')?.filter(name => names.has(name))
      if (memoryTools?.length > 0) {
        capabilities.push('project memory (' + memoryTools.join(', ') + ')')
      }
      const identity = 'Current project: ' + JSON.stringify(project.name) + '. Continue the existing conversation. New project knowledge and memory calls use this project only.'
      if (capabilities.length === 0) return identity
      return identity + ' Available project tools: ' + capabilities.join('; ') + '.'
        + ' For this project\'s materials or memories, prefer the corresponding project tools over general tools.'
    },
  }), 'projects.runtimeContext')

  ctx.on?.('agent/pre-step', projectInstructionContext(registry), { prepend: true })

  log.info?.(`[dsh-project-core] ready with ${registry.list().length} project(s)`)

  // ── the panel half rides this row ──────────────────────────────────────────
  //
  // `@local/dsh-project-ui` used to be its own row on the Plugins page, which
  // made the project feature look like two independently switchable parts. It is
  // not: the panel's HTTP routes read the same registry this plugin provides, and
  // switching either one off leaves the other useless. Loading it from here makes
  // the dependency structural instead of a promise in a comment — one row, one
  // switch, and the Plugins page describes the feature as the user experiences it.
  //
  // `ctx.plugin()` (not a plain dynamic import) is what gives the child its own
  // fiber: unloading this row unloads the child, and the child's own `inject`
  // (`webServer`, `projectRegistry`) still gates it. A failed load is logged and
  // swallowed — a broken panel must not take the registry down with it, because
  // every other project feature depends on the registry.
  //
  // The fiber is awaited so this row's own readiness means "registry up AND panel
  // mounted". Nothing below depends on it, but the loader treats a rejected
  // `apply` as FAILED, and a silent PENDING child is exactly how the knowledge
  // half lost its store resolver.
  try {
    let uiModule
    try {
      uiModule = import.meta.resolve('@local/dsh-project-ui')
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
      // A linked deployment resolves modules from the real package directory.
      uiModule = new URL('../dsh-project-ui/index.js', import.meta.url).href
    }
    const { apply: applyUi, name: uiName, inject: uiInject } = await import(uiModule)
    await ctx.plugin({ name: uiName, inject: uiInject, apply: applyUi })
  } catch (error) {
    log.warn?.(`[dsh-project-core] panel half unavailable: ${error?.message ?? error}`)
  }
}

/**
 * Read one session's current working directory without failing.
 * @param {object} ctx cordis context
 * @param {string} sessionId
 * @returns {string | undefined}
 */
function sessionCwd(ctx, sessionId) {
  try {
    const session = ctx.get('sessions')?.get(sessionId)
    if (session === undefined) return undefined
    const directory = ctx.get('workingDirectory')?.get(session)
    return typeof directory === 'string' && directory !== '' ? directory : undefined
  } catch {
    return undefined
  }
}

/**
 * Resolve the session id a prompt assembly is being built for.
 *
 * `AssembleContext` carries `agent` directly and also uses it as `scope`
 * (`assembleContextFor` returns `{ agent, scope: agent }`), so the agent object
 * is the primary source. Older or foreign callers may pass a bare scope key;
 * when neither yields a session id the provider contributes nothing rather than
 * guessing.
 *
 * @param {object} assembleContext
 * @returns {string} session id, or an empty string when unknown
 */
function sessionIdOf(assembleContext) {
  const agent = assembleContext?.agent ?? assembleContext?.scope
  const direct = agent?.session?.id
  if (typeof direct === 'string' && direct !== '') return direct
  const byId = agent?.id
  if (typeof byId === 'string' && byId !== '') return byId
  if (typeof agent === 'string' && agent !== '') return agent
  return ''
}
