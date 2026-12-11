/**
 * `@local/dsh-project-ui` — host half.
 *
 * Serves one small JSON endpoint the browser half reads:
 *
 *   GET  /plugins/dsh-project-ui/projects      -> { projects: [...] }
 *   GET  /plugins/dsh-project-ui/check         -> read-only project knowledge check
 *   POST /plugins/dsh-project-ui/projects      -> create { name, roots }
 *   POST /plugins/dsh-project-ui/attach        -> { projectId, sessionId }
 *   POST /plugins/dsh-project-ui/detach        -> { sessionId }
 *   POST /plugins/dsh-project-ui/delete        -> { projectId }
 *   POST /plugins/dsh-project-ui/rename        -> { projectId, name }
 *   POST /plugins/dsh-project-ui/instructions  -> { projectId, instructions }
 *
 * The route exists instead of a Typert Remote because a third-party plugin
 * cannot register a generated Remote descriptor; the WebServer route registry
 * is the public seam a non-official package can use. The data itself is owned
 * by `@local/dsh-project-core`'s registry, reached through the `projectRegistry`
 * service — this package never opens the storage domain itself.
 *
 * The endpoint is loopback-only by construction: it is served by the same
 * WebServer that serves the GUI, and it refuses any request whose Host header
 * is not a loopback literal, so a remote page cannot drive it.
 *
 * @module @local/dsh-project-ui
 */

import { projectModelRequest } from './src/model-routes.js'

/** Loader entry name. */
export const name = 'dsh-project-ui'

/** Services this plugin needs. `projectRegistry` comes from the core bundle. */
export const inject = ['webServer', 'projectRegistry']

/** Route prefix owned by this package. */
const BASE = '/project-ui'

/** Largest accepted request body, in bytes. */
const BODY_LIMIT = 64 * 1024

/** Loopback host literals the endpoint answers to. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/**
 * Activation.
 * @param {object} ctx cordis context
 * @returns {void}
 */
export function apply(ctx) {
  const registry = ctx.projectRegistry
  if (registry === undefined) {
    ctx.logger?.warn?.('[dsh-project-ui] projectRegistry is unavailable; the panel will show an error')
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: BASE,
    handler: (req, res) => handle(req, res, registry, ctx),
  }), 'project-ui.routes')
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {object | undefined} registry
 * @param {object} ctx
 */
async function handle(req, res, registry, ctx) {
  try {
    if (!isLoopbackRequest(req)) {
      return send(res, 403, { error: 'forbidden: loopback only' })
    }
    if (registry === undefined) {
      return send(res, 503, { error: 'project registry unavailable' })
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    const action = url.pathname.slice(BASE.length).replace(/^\/+/, '')

    if (req.method === 'GET' && (action === 'projects' || action === '')) {
      return send(res, 200, { projects: registry.list().map(presentProject) })
    }
    if (action === 'instructions' || action === 'models' || action.startsWith('models/')) {
      const site = req.headers['sec-fetch-site']
      const origin = req.headers.origin
      if ((req.socket?.remoteAddress && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress))
        || site === 'cross-site' || (origin && origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host)) {
        return send(res, 403, { error: 'forbidden: local settings only' })
      }
    }
    if (req.method === 'GET' && action === 'instructions') {
      return send(res, 200, registry.getProjectInstructions(url.searchParams.get('projectId')))
    }
    if (action === 'models' || action.startsWith('models/')) {
      const models = ctx.get?.('projectModels')
      if (!models) return send(res, 503, { error: '项目公共模型设置不可用' })
      const payload = await projectModelRequest(req, action, url, models, readJson)
      return payload === undefined
        ? send(res, 404, { error: 'unknown model settings action' })
        : send(res, 200, payload)
    }
    if (req.method === 'GET' && action === 'check') {
      const knowledge = ctx.get?.('projectKnowledge')
      return send(res, 200, {
        projects: await checkProjects(registry, knowledge),
        checksUnregistered: typeof knowledge?.checkUnregisteredProjectData === 'function',
      })
    }
    if (req.method !== 'POST') {
      return send(res, 405, { error: `method ${req.method} not allowed` })
    }
    const body = await readJson(req)
    switch (action) {
      case 'projects': {
        const project = await registry.create({
          name: body.name,
          roots: body.roots,
          instructions: typeof body.instructions === 'string' ? body.instructions : '',
        })
        return send(res, 200, { project: presentProject(project) })
      }
      case 'attach': {
        const changed = await registry.attachSession(body.projectId, body.sessionId)
        return send(res, 200, { changed })
      }
      case 'detach': {
        const changed = await registry.detachSession(body.sessionId)
        return send(res, 200, { changed })
      }
      case 'delete': {
        if (registry.get(body.projectId) === undefined) return send(res, 404, { error: 'project not found' })
        const knowledge = ctx.get?.('projectKnowledge')
        const memory = ctx.get?.('projectMemory')
        if (typeof knowledge?.deleteProjectData !== 'function') {
          return send(res, 503, { error: 'project knowledge is unavailable; project was retained' })
        }
        if (typeof memory?.deleteProjectData !== 'function') {
          return send(res, 503, { error: '记忆组件不可用，项目已保留。启用记忆组件后可重试。' })
        }
        if (!await registry.checkDeletionWritable(body.projectId)) return send(res, 404, { error: 'project not found' })
        let removed
        try {
          removed = await knowledge.deleteProjectData(body.projectId, () =>
            memory.deleteProjectData(body.projectId, () => registry.delete(body.projectId)))
        } catch (error) {
          ctx.logger?.warn?.('[dsh-project-ui] project deletion failed', error)
          return send(res, 500, { error: '项目删除未完成。请排除存储故障后重试。' })
        }
        if (!removed) return send(res, 409, { error: 'project could not be removed' })
        return send(res, 200, { removed })
      }
      case 'rename': {
        const project = await registry.update(body.projectId, { name: body.name })
        return send(res, 200, { project: presentProject(project) })
      }
      case 'instructions': {
        const sections = await registry.editProjectInstructions(body.projectId, body)
        return send(res, 200, { sections })
      }
      default:
        return send(res, 404, { error: `unknown action: ${action}` })
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    ctx.logger?.warn?.(`[dsh-project-ui] ${message}`)
    return send(res, 400, { error: message })
  }
}

async function checkProjects(registry, knowledge) {
  const projects = []
  for (const { id, name } of registry.list()) {
    const result = typeof knowledge?.checkProjectData === 'function'
      ? await knowledge.checkProjectData(id)
      : { status: 'unavailable', issues: ['项目知识库服务不可用。'] }
    if (registry.get(id) !== undefined) projects.push({ id, name, ...result })
  }
  if (typeof knowledge?.checkUnregisteredProjectData === 'function') {
    projects.push(...await knowledge.checkUnregisteredProjectData(() => registry.list().map(project => project.id)))
  }
  return projects
}

function presentProject(project) {
  return {
    id: project.id,
    name: project.name,
    roots: project.roots.map(root => ({ path: root.path, role: root.role })),
    primaryRoot: project.roots.find(root => root.role === 'primary')?.path ?? project.roots[0]?.path ?? '',
    instructions: project.instructions,
  }
}

/**
 * Refuse a request whose Host header is not a loopback literal. The GUI is
 * reached over loopback; a DNS-rebinding page would carry its own host name.
 * @param {import('node:http').IncomingMessage} req
 * @returns {boolean}
 */
function isLoopbackRequest(req) {
  const host = req.headers.host
  if (typeof host !== 'string') return false
  const name = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0]
  return LOOPBACK.has(name.toLowerCase())
}

/**
 * Read a bounded JSON body.
 * @param {import('node:http').IncomingMessage} req
 * @returns {Promise<any>}
 */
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
  if (parsed === null || typeof parsed !== 'object') throw new Error('body must be a JSON object')
  return parsed
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 * @returns {void}
 */
function send(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}
