import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import type { EmbeddingProvider, RerankErrorDetail } from './types.js'

const find = createRequire(import.meta.url)
let entry: URL
try {
  entry = pathToFileURL(find.resolve('@local/dsh-project-core/model-management'))
} catch (error) {
  if (!['MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  // A linked DSH installation can expose the three packages as sibling folders.
  entry = new URL('../../../dsh-project-core/lib/models/runtime.js', import.meta.url)
}

interface LocalModelStatus {
  model: string
  status: 'idle' | 'downloading' | 'ready' | 'error'
  progress: number
  message: string
  runtimeState?: 'unloaded' | 'loading' | 'loaded' | 'error'
  loadStartedAt?: number
  loadDurationMs?: number
}

interface Candidate { id: string; text: string }
interface RankOptions { topN?: number; timeoutMs?: number; deadlineAt?: number; retries?: number; signal?: AbortSignal }
interface ModelCatalog {
  readonly embedding: readonly string[]
  readonly local: readonly string[]
  readonly rerank: readonly string[]
  readonly ollamaEmbedding: readonly string[]
  readonly ollamaVision: readonly string[]
}

export type { LocalModelStatus }

export const {
  DEFAULT_LOCAL_MODEL, LOCAL_MODELS, MODEL_SUGGESTIONS, embedTexts, getLocalModelStatus,
  localRerankChildIsWarm, isLocalModelDownloaded, markLocalModelError, listOllamaModels,
  rerankCandidates, rerankErrorDetail, rerankTechnicalMessage, expandHomePath,
  applyGlobalProxy, describeNetworkError, httpFetch, NETWORK_HINT,
} = await import(entry.href) as {
  DEFAULT_LOCAL_MODEL: string
  LOCAL_MODELS: readonly { id: string; kind: string; dimensions?: number }[]
  MODEL_SUGGESTIONS: ModelCatalog
  embedTexts(provider: EmbeddingProvider, baseUrl: string, model: string, key: string, texts: readonly string[], signal?: AbortSignal): Promise<number[][]>
  getLocalModelStatus(model: string): LocalModelStatus
  localRerankChildIsWarm(): boolean
  isLocalModelDownloaded(model: string): Promise<boolean>
  markLocalModelError(model: string, message: string): void
  listOllamaModels(address: string): Promise<Array<{ name: string; size?: number }>>
  rerankCandidates(baseUrl: string, model: string, apiKey: string, query: string, candidates: readonly Candidate[], options?: RankOptions): Promise<Map<string, number>>
  rerankErrorDetail(error: unknown): RerankErrorDetail
  rerankTechnicalMessage(error: unknown): string
  expandHomePath(path: string): string
  applyGlobalProxy(): void
  describeNetworkError(error: unknown): string
  httpFetch(url: string, options?: import('./net.js').HttpFetchOptions): Promise<Response>
  NETWORK_HINT: string
}
