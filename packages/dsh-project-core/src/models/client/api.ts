import type { LocalModelSummary } from '../runtime/localModels.js'

export type { LocalModelSummary }
export type LocalModelStatus = LocalModelSummary

export interface LocalSettings {
  hfEndpoint: string
  cacheDir: string
  idleTimeoutMs: number
  rerankTimeoutMs: number
}

interface ModelSuggestions {
  embedding: string[]
  rerank: string[]
  ollamaEmbedding: string[]
  ollamaVision: string[]
}

interface OllamaStatus {
  status: string
  progress: number
  message: string
}

export async function modelRequest<T>(action: string, body?: object): Promise<T> {
  const response = await fetch('/project-ui/models' + (action ? '/' + action : ''), body === undefined
    ? { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) }
    : {
        method: 'POST', body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        signal: AbortSignal.timeout(360000),
      })
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) throw new Error(data?.error ?? ('HTTP ' + response.status))
  return data as T
}

function ollamaQuery(path: string, baseUrl: string, model?: string): string {
  const query = new URLSearchParams({ baseUrl })
  if (model !== undefined) query.set('model', model)
  return 'ollama/' + path + '?' + query
}

export class ProjectModelsApi {
  async getConfig(): Promise<LocalSettings> {
    return (await modelRequest<{ settings: { local: LocalSettings } }>('')).settings.local
  }

  async setConfig(patch: Partial<LocalSettings>): Promise<LocalSettings> {
    return (await modelRequest<{ settings: { local: LocalSettings } }>('local/settings', patch)).settings.local
  }

  async getModelSuggestions(): Promise<ModelSuggestions> {
    return (await modelRequest<{ suggestions: ModelSuggestions }>('')).suggestions
  }

  async listLocalModels(): Promise<LocalModelSummary[]> {
    return (await modelRequest<{ models: LocalModelSummary[] }>('local')).models
  }

  downloadLocalModel(id: string) { return modelRequest('local/download', { id }) }
  cancelLocalModel(id: string) { return modelRequest('local/cancel', { id }) }
  removeLocalModel(id: string) { return modelRequest('local/remove', { id }) }
  selfTestLocalModel(id: string) { return modelRequest('local/self-test', { id }) }
  registerCustomLocalReranker(id: string) { return modelRequest('local/custom', { id }) }
  prepareLocalModelCacheDirectory(path: string) { return modelRequest<{ path: string }>('local/cache-directory', { path }) }
  copyLocalModels(path: string) { return modelRequest<{ copied: number; skipped: number; to: string }>('local/copy-cache', { path }) }

  listOllamaModels(address: string) {
    return modelRequest<{ models: Array<{ name: string; size?: number }> }>(ollamaQuery('tags', address))
  }
  listActiveOllamaPulls(address: string) {
    return modelRequest<{ pulls: Array<OllamaStatus & { model: string }> }>(ollamaQuery('pulls', address))
  }
  getOllamaPullStatus(id: string, address: string) {
    return modelRequest<OllamaStatus>(ollamaQuery('status', address, id))
  }
  pullOllamaModel(id: string, baseUrl: string) { return modelRequest('ollama/pull', { id, baseUrl }) }
  cancelOllamaPull(id: string, baseUrl: string) { return modelRequest('ollama/cancel', { id, baseUrl }) }
  deleteOllamaModel(id: string, baseUrl: string) { return modelRequest('ollama/remove', { id, baseUrl }) }
}

export const modelApi = new ProjectModelsApi()
