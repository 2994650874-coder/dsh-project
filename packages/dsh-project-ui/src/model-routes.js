// The enclosing project route validates that the request is local.
export async function projectModelRequest(req, action, url, models, readJson) {
  const local = models.localModels
  const ollama = models.ollama
  if (req.method === 'GET') {
    switch (action) {
      case 'models':
        return { settings: models.getSettings(), providers: models.listProviders(), suggestions: models.suggestions }
      case 'models/local':
        return { models: await local.list(), cacheDir: local.currentCacheDir() }
      case 'models/ollama/tags':
        return { models: await ollama.list(ollama.address(url.searchParams.get('baseUrl'))) }
      case 'models/ollama/pulls':
        return { pulls: ollama.pulls(ollama.address(url.searchParams.get('baseUrl'))) }
      case 'models/ollama/status':
        return ollama.status(url.searchParams.get('model') ?? '', ollama.address(url.searchParams.get('baseUrl')))
      default:
        return undefined
    }
  }
  if (req.method !== 'POST') return undefined
  const body = await readJson(req)
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  if (action.startsWith('models/ollama/') && !id) throw new Error('请填写 Ollama 模型名称')
  const path = typeof body.path === 'string' ? body.path : ''
  switch (action) {
    case 'models': return { settings: models.save(body) }
    case 'models/check': return await models.check()
    case 'models/local/settings': {
      const settings = models.getSettings()
      return { settings: models.save({ ...settings, local: { ...settings.local, ...body } }) }
    }
    case 'models/local/download': return await local.download(id)
    case 'models/local/cancel': return await local.cancel(id)
    case 'models/local/remove': return await local.remove(id)
    case 'models/local/self-test': return await local.selfTest(id)
    case 'models/local/custom': return await local.customReranker(id)
    case 'models/local/cache-directory': return await local.cacheDirectory(path)
    case 'models/local/copy-cache': return await local.copyCache(path)
    case 'models/ollama/pull':
      void ollama.pull(id, ollama.address(body.baseUrl)).catch(() => {})
      return { started: true }
    case 'models/ollama/cancel':
      ollama.cancel(id, ollama.address(body.baseUrl))
      return { cancelled: true }
    case 'models/ollama/remove':
      await ollama.remove(id, ollama.address(body.baseUrl))
      return { removed: true }
    default:
      return undefined
  }
}
