import { homedir } from 'node:os'
import { join } from 'node:path'
import { MemoryStore } from './src/store.js'
import { createMemoryTools } from './src/tools.js'
import { readBatchSources } from './src/batch-sources.js'
import { createSessionTurns } from './src/session-turns.js'
import { createSessionRecall } from './src/session-recall.js'
import { createSessionMoves } from './src/session-moves.js'
import { createSessionTransfer } from './src/storage/session-transfer.js'
import { createSessionLineage } from './src/storage/session-lineage.js'
import { installSessionForkTracking } from './src/session-fork.js'
import { checkMemorySessions } from './src/session-cleanup.js'
import { sanitizedText } from './src/extract.js'
import { createExtractor } from './src/extractor.js'
import { createAutoRecall } from './src/autorecall.js'
import { createRecallHistory } from './src/recall-history.js'
import { createModelRuntime, registeredProviders } from './src/recall.js'
import { installMemoryRoutes } from './src/http.js'
import { createSessionImport } from './src/import.js'
import { installSessionArchiveTracking } from './src/session-archive.js'
import { resolveMemorySettings, saveMemorySettings } from './src/settings.js'

export const name = 'dsh-project-memory'
export const inject = ['tools', 'llm', 'projectRegistry']

export function apply(ctx, config = {}) {
  const log = ctx.logger ?? console
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const root = config.root?.trim() || join(dshHome, 'project-container')
  const store = new MemoryStore(root)
  /** @type {import('@local/dsh-project-core/contracts').ProjectRegistryService} */
  const registry = ctx.get('projectRegistry')
  installSessionArchiveTracking(ctx, store, dshHome, log)
  const lineage = createSessionLineage({ store, registry })
  store.lineage = lineage
  const transfer = createSessionTransfer({ store, registry, lineage, log })
  const sessionMoves = createSessionMoves(registry, transfer)
  ctx.provide('projectMemorySessionMoves', sessionMoves)
  /** @type {import('@local/dsh-project-core/contracts').ProjectModelService | undefined} */
  const projectModels = ctx.get?.('projectModels')
  /** @type {import('@local/dsh-project-core/contracts').ProjectContextService<Parameters<typeof autoRecall.prepare>[0]> | undefined} */
  const projectContext = ctx.get?.('projectContext')
  const canUseProject = projectId => registry.get(projectId) !== undefined && !store.deletingProjects.has(projectId)
  let settings = resolveMemorySettings(dshHome, config)
  let runtime
  let settingsFingerprint

  function sessionFor(sessionId) {
    return ctx.get?.('sessions')?.get?.(sessionId) ?? ctx.get?.('agents')?.get?.(sessionId)?.session
  }

  function scopeOf(sessionId, session = sessionFor(sessionId)) {
    if (!sessionId) return undefined
    const project = registry.projectOfSession(sessionId)
    if (!project || !canUseProject(project.id)) return undefined
    return { scope: project.id, projectName: project.name ?? '', epoch: recallHistory.workspaceEpoch(session) }
  }

  function resolveModel(sessionId) {
    const agent = ctx.get?.('agents')?.get?.(sessionId)
    const selection = agent?.model?.current?.() ?? ctx.get?.('agentDefaultModel')?.currentSelection?.()
    if (typeof selection?.provider === 'string' && typeof selection?.model === 'string') return selection
    return undefined
  }

  async function resolveCredential(ref) {
    const value = await ctx.get?.('credentials')?.resolve?.(ref)
    return value?.value
  }

  function memoryScopeOf(sessionId, session) {
    const scope = scopeOf(sessionId, session)
    return scope && !store.archivedSessions.has(sessionId) && store.sessionMode(scope.scope, sessionId) !== 'blocked' ? scope : undefined
  }
  const recallHistory = createRecallHistory({ store })
  function getRuntime() {
    if (projectModels) return projectModels.forMemory(settings)
    const providerIds = [settings.embed, settings.rerank].map(lane => lane.dshProvider).filter(Boolean)
    const routes = providerIds.length > 0 ? registeredProviders(ctx) : new Map()
    const fingerprint = JSON.stringify([settings, providerIds.map(id => routes.get(id))])
    if (runtime && settingsFingerprint === fingerprint) return runtime
    runtime?.dispose()
    settingsFingerprint = fingerprint
    runtime = createModelRuntime(settings, { dshHome, resolveCredential, resolveProvider: id => routes.get(id) })
    return runtime
  }
  const sessionTurns = createSessionTurns(ctx)
  const sessionRecall = createSessionRecall({ ctx, registry, store, sessionTurns })
  installSessionForkTracking(ctx, { registry, lineage, sessionTurns, log })
  let running = true
  let checkingBranches
  let anotherCheck = false
  function verifyBranchSources() {
    anotherCheck = true
    checkingBranches ??= Promise.resolve().then(async () => {
      while (running && anotherCheck) {
        anotherCheck = false
        const ids = lineage.childIds()
        if (!ids.length) continue
        const { missing } = await checkMemorySessions(ctx, ids)
        if (running) lineage.releaseMissing(missing)
      }
    }).catch(error => log.warn?.('[dsh-project-memory] could not verify branch sources', error?.message))
      .finally(() => { checkingBranches = undefined })
    return checkingBranches
  }
  ctx.on('domain/changed', change => {
    if (change.domain === 'workspace') void verifyBranchSources()
  })
  const memoryTools = createMemoryTools({
    store, scopeOf: memoryScopeOf, getRuntime, onMemoryChanged: id => store.notifyManagement(id),
    canRecord: (projectId, id) => store.canCaptureSession(projectId, id),
    readSessionCatalog: sessionRecall.catalog,
    readSessionTurn: sessionRecall.read,
    async readSummarySources(projectId, selected) {
      if (!selected.fact_key?.startsWith('turn-summary-')) return undefined
      const batch = lineage.prefixMemory(projectId, selected.id)
        ?? store.batchDetailAtSource(projectId, selected.source_session, selected.source_event_start)
      if (!batch) return undefined
      const turns = await readBatchSources(ctx, selected.source_session, batch.turns)
      return turns.flatMap(({ user, additionalUsers = [], assistant }) => [
        [user, 'user'], ...additionalUsers.map(item => [item, 'user']), [assistant, 'assistant'],
      ]).map(([item, kind]) => ({
        seq: item.seq, kind, ...(item.text ? { text: sanitizedText(item.text).slice(0, 1600) } : {}),
      }))
    },
    userEvidence: exec => {
      const source = recallHistory.recentUserInput(exec?.agent)
      if (!source) return {}
      const { seq, time, kind, text, messageId } = source
      return {
        sourceEventStart: seq, sourceEventEnd: seq, sourceTime: time,
        sourceRefs: [{ seq, kind, text, ...(time ? { time } : {}), ...(messageId ? { messageId } : {}) }],
      }
    },
  })

  const memoryAllowedHere = context => {
    const agent = context?.agent
    return memoryScopeOf(agent?.session?.id ?? agent?.id, agent?.session) !== undefined
  }
  for (const definition of memoryTools) {
    ctx.effect(() => ctx.tools.register(definition, { when: memoryAllowedHere }), 'memory.tool:' + definition.name)
  }
  ctx.tools.guard(exec => {
    if (exec.name.startsWith('projectMemory_') && memoryScopeOf(exec.sessionId ?? exec.agent?.session?.id, exec.agent?.session) === undefined) {
      return 'project memory is not open for this workspace'
    }
    return undefined
  })
  ctx.provide?.('projectMemoryToolNames', Object.freeze(memoryTools.map(tool => tool.name)))

  ctx.provide?.('projectMemory', {
    list: projectId => store.list(projectId),
    read: (projectId, memoryId) => store.read(projectId, memoryId),
    readManagement: (projectId, memoryId) => store.readManagement(projectId, memoryId),
    forget: (projectId, memoryId) => store.forget(projectId, memoryId),
    archive: (projectId, memoryId) => store.archive(projectId, memoryId),
    deleteProjectData: (projectId, commitRemoval) => store.removeProject(projectId, commitRemoval),
  })
  const sessionImport = createSessionImport({ ctx, registry, store, onQueued: () => { void extractor.drainTasks() } })
  installMemoryRoutes(ctx, store, registry, {
    getRuntime,
    get: () => settings,
    providers: () => [...registeredProviders(ctx)].map(([id, route]) => ({ id, name: route.name })),
    async check() {
      const current = getRuntime()
      const vector = await current.embedQuery('project memory embedding capability check', undefined, 5000)
      return { embedding: vector ? 'ready' : 'unavailable', dimensions: vector?.length ?? 0 }
    },
    save(next) {
      const policyOnly = next?.embed === undefined && next?.rerank === undefined
      settings = saveMemorySettings(dshHome, { ...settings, ...next }, { policyOnly })
      store.notifyManagement()
      void extractor.drainTasks()
      return settings
    },
  }, sessionImport, sessionTurns, sessionId => scopeOf(sessionId)?.scope)

  ctx.on('domain/changed', change => {
    if (change.domain === 'workspace' || change.domain === 'projects') store.notifyManagement(undefined, 'favorite-scope')
  })
  ctx.on('session/created', () => store.notifyManagement(undefined, 'favorite-scope'))

  const autoRecall = createAutoRecall({
    store, scopeOf: memoryScopeOf, getRuntime,
    relevantHistory: recallHistory.retained,
    recentUserInput: recallHistory.recentUserInput,
    getPolicy: () => settings.policy,
  })
  if (projectContext) {
    ctx.effect(() => projectContext.register('memory', { prepare: autoRecall.prepare }), 'memory.automaticContext')
  } else {
    ctx.on('agent/pre-step', autoRecall.onPreStep)
  }

  const extractor = createExtractor({
    store, scopeOf, canUseProject, resolveModel, llm: ctx.llm, getRuntime, log,
    getPolicy: () => settings.policy,
    locateTurns: sessionTurns.locate,
    transferring: transfer.blocked,
  })
  ctx.on('session/event', (session, event) => {
    try {
      if (event.type === 'user/message' && event.data?.source?.kind === 'user' && session.isOwnSeq?.(event.seq) !== false) {
        const projectId = scopeOf(session.id, session)?.scope
        if (projectId) {
          try { lineage.activate(projectId, session.id) } catch (error) {
            log.warn?.('[dsh-project-memory] could not activate the used branch', error?.message)
          }
        }
      }
      extractor.onEvent(session, event)
      if (event.type === 'session/title') {
        const project = scopeOf(session.id, session)?.scope
        if (project) store.notifyManagement(project, 'titles')
      }
      if (event.type === 'working-directory/change' || event.type === 'workspace-root/change') {
        store.notifyManagement(undefined, 'favorite-scope')
      }
      if (event.type === 'turn/end' && session.isOwnSeq?.(event.seq) !== false) void extractor.onSessionIdle(session, event.seq, event.data?.reason?.kind ?? event.reason?.kind)
      sessionMoves.onEvent(session, event)
    } catch (error) {
      log.warn?.('[dsh-project-memory] could not record session evidence', error?.message)
    }
  })
  ctx.on('session/disposed', session => {
    store.notifyManagement(undefined, 'favorite-scope')
    try {
      void extractor.onSessionDisposed(session)
    } catch (error) {
      log.warn?.('[dsh-project-memory] could not close session evidence batch', error?.message)
    }
  })

  let indexJob
  let nextIndexAt = 0
  let indexOffset = 0
  function maintain() {
    try { transfer.drain() } catch (error) {
      log.warn?.('[dsh-project-memory] could not resume pending conversation transfers', error?.message)
    }
    void extractor.drainTasks()
    if (indexJob || Date.now() < nextIndexAt) return
    const selected = getRuntime()
    if (!selected.profile) return
    const projects = registry.list()
    if (projects.length === 0) return
    const projectId = projects[indexOffset % projects.length].id
    indexOffset += 1
    indexJob = (async () => {
      const required = store.pendingEmbeddings(projectId, selected.profile)
      if (!required.length) return
      const vectors = await selected.embedBatch(required.map(row => row.content))
      if (!running || getRuntime() !== selected || !canUseProject(projectId)) return
      if (vectors.every(vector => vector === undefined)) nextIndexAt = Date.now() + 30000
      for (const [index, row] of required.entries()) {
        store.saveEmbedding(projectId, row.id, row.version, selected.profile, vectors[index])
      }
    })().catch(error => log.warn?.('[dsh-project-memory] vector index maintenance failed', error?.message))
      .finally(() => { indexJob = undefined })
  }

  const timer = setInterval(maintain, 5000)
  timer.unref?.()
  ctx.effect(() => () => {
    running = false
    clearInterval(timer)
    extractor.stop()
    runtime?.dispose()
    store.closeAll()
  }, 'memory.storeClose')
  maintain()
  void verifyBranchSources()
  log.info?.('[dsh-project-memory] ready')
}
