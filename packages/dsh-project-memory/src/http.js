import { performance } from 'node:perf_hooks'
import { projectSource } from './source.js'
import { readBatchSources } from './batch-sources.js'
import { sanitizedText } from './extract.js'
import { isTurnSummaryKey } from './fact-key.js'
import { checkMemorySessions } from './session-cleanup.js'
import { createFavorites } from './favorites.js'
import { DEFAULT_ASSISTANT_INSTRUCTION, MAX_ASSISTANT_INSTRUCTION, REQUIRED_TURN_RULES, MEMORY_REQUEST_SECTIONS, MEMORY_RESPONSE_RULES } from './turn-extraction.js'

const BASE = '/project-memory'

/** Loopback host literals the endpoint answers to. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Largest accepted request body, in bytes. */
const BODY_LIMIT = 16 * 1024

/**
 * Register the memory panel's HTTP routes.
 *
 * @param {object} ctx cordis context
 * @param {import('./store.js').MemoryStore} store
 * @param {object} registry the project registry (`projectRegistry` service)
 * @param {object} [settings] settings read/write hooks
 * @param {() => { embed: { baseUrl: string, model: string } }} [settings.get]
 * @param {(next: { embed: { baseUrl: string, model: string } }) => void} [settings.save]
 */
export function installMemoryRoutes(ctx, store, registry, settings, sessionImport, sessionTurns, sessionProject) {
  const webServer = ctx.get?.('webServer')
  if (webServer === undefined) {
    ctx.logger?.warn?.('[dsh-project-memory] webServer is unavailable; the memory panel has no HTTP surface')
    return
  }
  const favorites = createFavorites({ ctx, store, registry, sessionTurns, sessionProject })
  ctx.effect(() => webServer.register({
    kind: 'prefix',
    path: BASE,
    handler: (req, res) => handle(req, res, store, registry, settings, ctx, sessionImport, favorites, sessionTurns),
  }), 'project-memory.routes')
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
async function handle(req, res, store, registry, settings, ctx, sessionImport, favorites, sessionTurns) {
  try {
    if (!isLoopbackRequest(req)) return send(res, 403, { error: 'forbidden: loopback only' })
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.slice(BASE.length).replace(/^\/+/, '')

    if (path === 'config/providers' && req.method === 'GET') {
      return send(res, 200, { providers: settings?.providers?.() ?? [] })
    }
    if (path === 'config/check' && req.method === 'POST' && settings?.check) {
      return send(res, 200, await settings.check())
    }
    if (path === 'config') {
      if (settings?.get === undefined || settings?.save === undefined) {
        return send(res, 404, { error: 'memory settings are unavailable' })
      }
      if (req.method === 'GET') return send(res, 200, settings.get())
      if (req.method === 'PUT') {
        const body = await readJson(req)
        const next = settings.save(body) ?? settings.get()
        return send(res, 200, next)
      }
      return send(res, 405, { error: `method ${req.method} not allowed` })
    }

    if (path === 'favorites/session' && req.method === 'GET') {
      const sessionId = url.searchParams.get('sessionId')
      return send(res, 200, await favorites.session(sessionId))
    }
    if (path === 'favorites/session-feed' && req.method === 'GET') {
      const sessionId = url.searchParams.get('sessionId')
      if (!sessionId || sessionId.length > 160) return send(res, 400, { error: '缺少会话。' })
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
      let previous
      const publish = (_project, event) => {
        if (event && event !== 'favorites' && event !== 'favorite-scope') return
        if (res.destroyed || res.writableEnded || res.writableNeedDrain) return
        const next = JSON.stringify(favorites.session(sessionId))
        if (next !== previous) {
          previous = next
          res.write('data: ' + next + '\n\n')
        }
      }
      store.archiveListeners.set(publish, () => { if (!res.destroyed && !res.writableEnded) res.end() })
      res.once('close', () => store.archiveListeners.delete(publish))
      publish()
      return
    }
    if (path === 'favorites/session' && req.method === 'POST') {
      const result = await favorites.change(await readJson(req))
      return send(res, result ? 200 : 404, result ?? { error: '当前项目中找不到可收藏的回复。' })
    }
    const match = /^projects\/([^/]+)\/(list|read|edit|forget|archive|export|preview-import|import|recall|session-policy|assistant-settings|batch-detail|archive-feed|search|titles|resolve-conflict|cleanup|retry-extraction|favorites)$/.exec(path)
    if (match === null) return send(res, 404, { error: 'unknown memory action' })

    const projectId = decodeURIComponent(match[1])
    const action = match[2]

    // The route must only serve a project that actually exists: memory belongs to
    // a project, and a deleted project must not expose a ghost memory store.
    if (typeof registry?.get !== 'function' || registry.get(projectId) === undefined) {
      return send(res, 404, { error: 'project not found' })
    }
    if (action === 'favorites' && req.method === 'GET') {
      const id = url.searchParams.get('id')
      if (!id) return send(res, 200, { favorites: favorites.list(projectId) })
      const result = await favorites.read(projectId, id)
      return send(res, result ? 200 : 404, result ?? { error: '收藏已移除。' })
    }
    if (action === 'favorites' && req.method === 'POST') {
      const { id } = await readJson(req) ?? {}
      if (typeof id !== 'string' || !id) return send(res, 400, { error: '请选择收藏。' })
      return send(res, 200, favorites.remove(projectId, id))
    }

    if (action === 'cleanup') {
      const children = store.lineage?.childIds() ?? []
      if (children.length) store.lineage.releaseMissing((await checkMemorySessions(ctx, children)).missing)
      const known = new Set(store.sessionsForManagement(projectId).filter(row => !row.locked).map(row => row.id))
      if (req.method === 'GET') {
        const checked = await checkMemorySessions(ctx, known)
        if (!registry.get(projectId)) return send(res, 404, { error: '项目已不存在' })
        return send(res, 200, checked)
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
      const { sessionIds } = await readJson(req)
      if (!Array.isArray(sessionIds) || sessionIds.length === 0 || sessionIds.some(id => typeof id !== 'string')) {
        return send(res, 400, { error: '请先核对要清理的会话' })
      }
      const checked = await checkMemorySessions(ctx, [...new Set(sessionIds)].filter(id => known.has(id)))
      if (!registry.get(projectId)) return send(res, 404, { error: '项目已不存在' })
      for (const id of checked.missing) store.setSessionPolicy(projectId, id, 'remove')
      if (checked.missing.length) store.notifyManagement(projectId)
      return send(res, 200, { removed: checked.missing, unverified: checked.unverified })
    }

    if (action === 'assistant-settings') {
      if (req.method === 'POST') {
        const { instruction } = await readJson(req)
        if (typeof instruction !== 'string' || instruction.trim().length > MAX_ASSISTANT_INSTRUCTION) {
          return send(res, 400, { error: '请求指令最多 ' + MAX_ASSISTANT_INSTRUCTION + ' 字。' })
        }
        store.setAssistantInstruction(projectId, instruction.trim())
      } else if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
      return send(res, 200, { instruction: store.assistantInstruction(projectId) ?? DEFAULT_ASSISTANT_INSTRUCTION,
        defaultInstruction: DEFAULT_ASSISTANT_INSTRUCTION, maxLength: MAX_ASSISTANT_INSTRUCTION, fixedRules: REQUIRED_TURN_RULES,
        sections: MEMORY_REQUEST_SECTIONS, responseRules: MEMORY_RESPONSE_RULES })
    }

    if (req.method === 'GET' && action === 'batch-detail') {
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const batchId = url.searchParams.get('batchId') ?? ''
      const readDetail = () => store.batchDetail(projectId, sessionId, batchId)
        ?? store.lineage?.entries(projectId, sessionId).find(item => item.id === batchId)
      const batch = readDetail()
      if (!batch) return send(res, 404, { error: '找不到该批次' })
      const turns = await readBatchSources(ctx, sessionId, batch.turns)
      if (!registry.get(projectId) || !readDetail()) return send(res, 404, { error: '找不到该批次' })
      const outcomes = (batch.outcomes ?? []).map(({ replacedVersion, ...outcome }) => {
        if (!replacedVersion) return outcome
        const previous = store.readManagement(projectId, replacedVersion.id)?.versions
          .find(item => item.version === replacedVersion.version)
        return previous ? { ...outcome, replaced: previous.content } : outcome
      })
      return send(res, 200, { summary: batch.summary, overview: batch.overview, replacedOverview: batch.replacedOverview,
        inherited: Boolean(batch.originSession), outcomes, turns, extractionStats: store.batchUsage(projectId, sessionId, batchId) })
    }

    if (req.method === 'GET' && action === 'archive-feed') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
      const notify = (changedProject, event) => {
        if (event === 'favorite-scope') return
        if ((!changedProject || changedProject === projectId) && !res.destroyed && !res.writableEnded) {
          if (res.writableNeedDrain) return
          res.write(event === 'titles' ? 'event: titles\ndata: updated\n\n' : 'data: updated\n\n')
        }
      }
      store.archiveListeners.set(notify, () => { if (!res.destroyed && !res.writableEnded) res.end() })
      res.once('close', () => store.archiveListeners.delete(notify))
      notify()
      return
    }
    if (req.method === 'GET' && action === 'titles') {
      const known = new Set(store.sessionsForManagement(projectId).map(row => row.id))
      const ids = [...new Set(url.searchParams.getAll('id'))].filter(id => known.has(id)).slice(0, 12)
      const titleService = ctx.get?.('sessionTitle')
      const queryService = ctx.get?.('sessionQuery')
      const entries = await Promise.all(ids.map(async id => {
        try {
          const titleOf = session => titleService?.get?.(session)?.title
            ?? session.snapshotEvents?.().findLast(event => event.type === 'session/title')?.data?.title
          const live = ctx.get?.('sessions')?.get?.(id) ?? ctx.get?.('agents')?.get?.(id)?.session
          const title = live ? titleOf(live) : await queryService?.inspectSession?.(id, titleOf)
          return typeof title === 'string' && title.trim() ? [id, title] : undefined
        } catch { return undefined }
      }))
      return send(res, 200, { titles: Object.fromEntries(entries.filter(Boolean)) })
    }
    if (req.method === 'GET' && action === 'list') {
      const status = url.searchParams.get('status')
      if (status !== null && !['active', 'disputed', 'archived', 'forgotten'].includes(status)) {
        return send(res, 400, { error: 'invalid memory status' })
      }
      const rows = store.list(projectId, status ?? undefined)
      const coreIds = store.coreIds(projectId)
      const conflictReasons = store.coreConflictReasons(projectId)
      const core = (status === null ? rows : store.list(projectId)).filter(row => coreIds.has(row.id))
      const evidence = new Map()
      if ([...rows, ...core].some(row => row.status === 'disputed')) {
        for (const item of store.conflictEvidence(projectId)) {
          const list = evidence.get(item.memory_id) ?? []
          list.push(item)
          evidence.set(item.memory_id, list)
        }
      }
      const blocked = store.blockedForManagement(projectId)
      const resolutions = store.currentResolutions(projectId)
      const blockedSources = store.blockedResolutionSources(projectId)
      const present = row => ({
        ...presentMemory(row, evidence.get(row.id)?.map(item => ({ id: item.id, content: item.content, ...projectSource(item, { excerpts: false }) }))),
        sourcePaused: blocked.has(row.id),
        conflictReason: conflictReasons.get(row.id),
        conflictCase: presentConflict(store.conflictCase(projectId, row, evidence.get(row.id) ?? [], resolutions.get(row.id) ?? null, blockedSources)),
      })
      const sessions = store.sessionsForManagement(projectId, settings?.get?.()?.policy)
      if (sessionTurns) {
        await Promise.all(sessions.filter(session => session.progress === 'failed').map(async session => {
          const positions = store.failedBatchPositions(projectId, session.id)
          if (!positions.length) return
          const numbers = await sessionTurns.locate(session.id, positions, AbortSignal.timeout(1500)).catch(() => [])
          if (numbers.length === positions.length && numbers.every(Number.isSafeInteger)) session.failedBatchTurns = numbers
        }))
      }
      return send(res, 200, { sessions,
        memories: rows.map(present), coreMemories: core.map(present), favorites: favorites.list(projectId) })
    }
    if (req.method === 'GET' && action === 'export') {
      const memories = ['active', 'disputed', 'archived', 'forgotten'].flatMap(status =>
        store.list(projectId, status).map(row => store.readManagement(projectId, row.id)).filter(Boolean))
      return send(res, 200, { projectId, format: 1, memories })
    }
    if (req.method === 'GET' && action === 'read') {
      const memoryId = url.searchParams.get('memoryId') ?? ''
      if (memoryId === '') return send(res, 400, { error: 'memoryId is required' })
      const memory = store.readManagement(projectId, memoryId)
      return memory === undefined ? send(res, 404, { error: 'memory not found' }) : send(res, 200, { memory })
    }
    if (req.method !== 'POST') return send(res, 405, { error: `method ${req.method} not allowed` })

    const body = await readJson(req)
    if (action === 'preview-import' && sessionImport) return send(res, 200, await sessionImport.preview(projectId, body.sessionId))
    if (action === 'import' && sessionImport) return send(res, 200, await sessionImport.import(projectId, body))
    if (action === 'search') {
      const query = typeof body.query === 'string' ? body.query.trim() : ''
      if (!query || query.length > 2000) return send(res, 400, { error: '请输入 1 到 2000 字的查询' })
      const started = performance.now()
      const runtime = settings?.getRuntime?.()
      const signal = AbortSignal.timeout(5500)
      let vector
      try { vector = await runtime?.embedQuery(query, signal, 2200) } catch {}
      const stableRuntime = () => runtime === settings?.getRuntime?.()
      const search = vector => store.search(projectId, query, 10, vector, {
        embeddingProfile: runtime?.profile, scopeText: query, deadlineAt: Date.now() + 700,
      }).filter(hit => hit.lane !== 'vector' || hit.score >= 0.5)
      if (!stableRuntime()) vector = undefined
      let hits = search(vector)
      let ranked = false
      if (runtime && stableRuntime() && hits.length > 1) {
        const candidates = hits
        try { hits = await runtime.rerank(query, hits, signal, 1500) } catch { hits = candidates }
        ranked = hits !== candidates
      }
      if (!stableRuntime()) { vector = undefined; ranked = false; hits = search(undefined) }
      if (!registry.get(projectId)) return send(res, 404, { error: '项目已不存在' })
      hits = hits.filter(hit => {
        const current = store.currentReference(projectId, hit.id)
        return current?.version === hit.version && current.status === hit.status && current.recall_enabled !== 0
      })
      return send(res, 200, { hits: hits.map(hit => presentMemory(hit)), semantic: Boolean(vector), ranked, elapsedMs: Math.round(performance.now() - started) })
    }
    if (action === 'retry-extraction') {
      if (typeof body.sessionId !== 'string' || !store.resumeExtraction(projectId, body.sessionId)) {
        return send(res, 409, { error: '当前会话没有可恢复的失败批次，或已暂停记录。' })
      }
      return send(res, 200, { queued: true })
    }
    if (action === 'session-policy') {
      const { sessionId, mode } = body
      if (typeof sessionId !== 'string' || !['normal', 'paused', 'blocked', 'clear', 'remove'].includes(mode)) {
        return send(res, 400, { error: '无效的对话记忆操作' })
      }
      if (mode === 'remove' && store.sessionMode(projectId, sessionId) === 'removed') return send(res, 200, { ok: true })
      if ((mode === 'clear' || mode === 'remove') && store.isLineageLocked(sessionId)) {
        return send(res, 409, { error: '仍有分支引用这段会话记忆' })
      }
      if (!store.sessionsForManagement(projectId).some(row => row.id === sessionId)) return send(res, 404, { error: '找不到这条对话' })
      const live = ctx.get?.('sessions')?.get?.(sessionId) ?? ctx.get?.('agents')?.get?.(sessionId)?.session
      store.setSessionPolicy(projectId, sessionId, mode, Number.isSafeInteger(live?.seq) ? live.seq - 1 : -1)
      store.notifyManagement(projectId)
      return send(res, 200, { ok: true })
    }
    const memoryId = typeof body.memoryId === 'string' ? body.memoryId : ''
    if (memoryId === '') return send(res, 400, { error: 'memoryId is required' })
    if (action === 'resolve-conflict') {
      if (typeof body.revision !== 'string' || typeof body.choiceId !== 'string') {
        return send(res, 400, { error: '请选择一条争议结论' })
      }
      const settled = store.resolveConflict(projectId, memoryId, body.revision, body.choiceId)
      if (!settled) return send(res, 409, { error: '争议已更新或该来源不可用，请刷新后重新选择。' })
      store.notifyManagement(projectId)
      return send(res, 200, settled)
    }
    if (action === 'recall') {
      if (typeof body.enabled !== 'boolean') return send(res, 400, { error: '请指定是否启用记忆' })
      if (!store.setRecallEnabled(projectId, memoryId, body.enabled)) {
        return send(res, 409, { error: '这条记忆当前无法切换启用状态' })
      }
      store.notifyManagement(projectId)
      return send(res, 200, { enabled: body.enabled })
    }
    if (action === 'edit') {
      const content = typeof body.content === 'string' ? body.content.trim() : ''
      if (!content || content.length > 2400 || !Number.isSafeInteger(body.version)) {
        return send(res, 400, { error: '请输入 1 到 2400 个字符的记忆正文。' })
      }
      const saved = store.editIndependentMemory(projectId, memoryId, body.version, sanitizedText(content))
      if (!saved) return send(res, 409, { error: '记忆已更新或当前不可编辑，请刷新后重试。' })
      store.notifyManagement(projectId)
      return send(res, 200, saved)
    }
    if (action === 'forget') {
      const forgotten = store.forget(projectId, memoryId)
      if (forgotten) store.notifyManagement(projectId)
      return send(res, 200, { forgotten })
    }
    if (action === 'archive') {
      const archived = store.archive(projectId, memoryId)
      if (archived) store.notifyManagement(projectId)
      return send(res, 200, { archived })
    }
    return send(res, 404, { error: `unknown memory action: ${action}` })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    ctx.logger?.warn?.(`[dsh-project-memory] ${message}`)
    return send(res, 400, { error: message })
  }
}

/** Project a memory row for the panel (strip DB internals, add fact_key). */
function presentConflict(record) {
  if (!record) return undefined
  return { ...record, choices: record.choices.map(choice => ({
    id: choice.id, content: choice.content, selectable: choice.selectable, ...projectSource(choice, { excerpts: false }),
  })) }
}

function presentMemory(memory, conflicts) {
  return {
    id: memory.id,
    factKey: memory.fact_key,
    turnSummary: isTurnSummaryKey(memory.fact_key),
    writeOrigin: memory.write_origin ?? undefined,
    category: memory.category,
    status: memory.status,
    version: memory.version,
    content: memory.content,
    scope: memory.scope,
    ...projectSource(memory, { excerpts: false }),
    updatedAt: memory.updated_at,
    enabled: memory.recall_enabled !== 0,
    ...(conflicts ? { conflicts } : {}),
  }
}

/**
 * Refuse a request whose Host header is not a loopback literal.
 * @param {import('node:http').IncomingMessage} req
 * @returns {boolean}
 */
function isLoopbackRequest(req) {
  const host = req.headers.host
  if (typeof host !== 'string') return false
  const address = req.socket?.remoteAddress
  if (address && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== 'http://' + host && origin !== 'https://' + host) return false
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
  return LOOPBACK.has(name.toLowerCase())
}

/** Read a bounded JSON body. */
async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new Error(`request body exceeds ${BODY_LIMIT} bytes`)
    chunks.push(chunk)
  }
  if (size === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  const parsed = JSON.parse(text)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object')
  return parsed
}

/** @param {import('node:http').ServerResponse} res */
function send(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}
