import { createHash } from 'node:crypto'
import { postJson } from './net.js'
import { embedLocalModel, rerankCandidates } from '../../lib/models/runtime.js'
export { registeredProviders } from './providers.js'

const OLLAMA_DEFAULT = 'http://127.0.0.1:11434'
const MAX_DIMENSIONS = 4096

function configuration(raw, resolveProvider) {
  const provider = raw?.provider || 'ollama'
  const model = typeof raw?.model === 'string' ? raw.model.trim() : ''
  if (!model || provider === 'off') return undefined
  const selected = { ...raw, provider, model }
  if (provider === 'local') return selected
  if (raw.dshProvider && provider === 'api') {
    const binding = resolveProvider?.(raw.dshProvider)
    return binding ? { ...selected, ...binding } : undefined
  }
  const baseUrl = raw.baseUrl?.trim().replace(/\/+$/, '') || (provider === 'ollama' ? OLLAMA_DEFAULT : '')
  return baseUrl ? { ...selected, baseUrl } : undefined
}

export function embeddingProfile(config) {
  const effective = configuration(config)
  if (!effective) return undefined
  const { provider, baseUrl, model, credentialRef, revision, modelRoot } = effective
  return createHash('sha256').update(JSON.stringify([
    provider, baseUrl ?? '', model, credentialRef ?? '', revision ?? '', modelRoot ?? '', 'normalized-v1',
  ])).digest('hex')
}

function validVector(row) {
  return Array.isArray(row) && row.length > 0 && row.length <= MAX_DIMENSIONS
    && row.every(Number.isFinite) && row.some(value => value !== 0)
}

export function normalize(vector) {
  const length = Math.hypot(...vector)
  return length > 0 && Number.isFinite(length) ? vector.map(value => value / length) : undefined
}

function matchApiVectors(data, size) {
  if (!Array.isArray(data) || data.length !== size) return undefined
  if (data.every(row => row?.index === undefined)) return data.map(row => row?.embedding)
  const ordered = Array(size).fill(undefined)
  for (const row of data) {
    if (!Number.isSafeInteger(row.index) || row.index < 0 || row.index >= size || ordered[row.index] !== undefined
        || !validVector(row.embedding)) return undefined
    ordered[row.index] = row.embedding
  }
  return ordered
}

async function tokenFor(config, resolveCredential) {
  if (!config.credentialRef) return undefined
  const token = await resolveCredential?.(config.credentialRef)
  if (!token) throw new Error('Embedding or reranking credential is not configured')
  return token
}

async function requestEmbedding(config, texts, { signal, timeoutMs, resolveCredential } = {}) {
  const missing = () => texts.map(() => undefined)
  if (!config || !texts.length || signal?.aborted) return missing()
  const deadline = AbortSignal.timeout(timeoutMs ?? 3500)
  const requestSignal = signal ? AbortSignal.any([deadline, signal]) : deadline
  try {
    let rows
    if (config.provider === 'local') {
      rows = await embedLocalModel(config.model, texts, requestSignal, config.modelRoot || undefined)
    } else {
      const isApi = config.provider === 'api'
      const path = isApi ? '/embeddings' : '/api/embed'
      const token = await tokenFor(config, resolveCredential)
      const result = await postJson(config.baseUrl + path, {
        model: config.model, input: texts,
      }, { timeoutMs, signal: requestSignal, token })
      rows = isApi ? matchApiVectors(result?.data, texts.length) : result?.embeddings
    }
    if (!Array.isArray(rows) || rows.length !== texts.length) return missing()
    const dimension = rows.find(validVector)?.length
    return rows.map(row => validVector(row) && row.length === dimension ? normalize(row) : undefined)
  } catch {
    return missing()
  }
}

export function createModelRuntime(settings, { resolveProvider, resolveCredential } = {}) {
  const controller = new AbortController()
  const embed = configuration(settings.embed, resolveProvider)
  const localReranker = settings.rerank?.mode === 'local' ? settings.rerank : undefined
  const rerankConfig = !localReranker && settings.rerank?.model ? configuration({
    provider: 'api', ...settings.rerank,
  }, resolveProvider) : undefined
  const linkSignal = signal => signal ? AbortSignal.any([signal, controller.signal]) : controller.signal

  async function score(query, hits, signal, timeoutMs = 600) {
    if ((!rerankConfig && !localReranker) || hits.length < 2 || timeoutMs < 80) return undefined
    try {
      const deadline = AbortSignal.any([linkSignal(signal), AbortSignal.timeout(timeoutMs)])
      if (localReranker) {
        const items = hits.map((hit, index) => ({ id: String(index), text: hit.content }))
        const scores = await rerankCandidates('', 'local:' + localReranker.model, '', query, items, {
          topN: items.length, timeoutMs: Math.min(timeoutMs, localReranker.timeoutMs ?? timeoutMs), signal: deadline,
        })
        const ordered = items.map(item => scores.get(item.id))
        return ordered.every(Number.isFinite) ? ordered : undefined
      }
      const token = await tokenFor(rerankConfig, resolveCredential)
      const answer = await postJson(rerankConfig.baseUrl + '/rerank', {
        model: rerankConfig.model, query, documents: hits.map(hit => hit.content),
        top_n: hits.length,
      }, { token, timeoutMs, signal: deadline })
      if (!Array.isArray(answer?.results) || answer.results.length !== hits.length) return undefined
      const scores = Array(hits.length).fill(undefined)
      for (const row of answer.results) {
        if (!Number.isSafeInteger(row?.index) || row.index < 0 || row.index >= hits.length
            || !Number.isFinite(row.relevance_score) || scores[row.index] !== undefined) return undefined
        scores[row.index] = row.relevance_score
      }
      return scores
    } catch {
      return undefined
    }
  }

  return {
    profile: embeddingProfile(embed ? { ...embed, dshProvider: '' } : undefined),
    async embedQuery(text, signal, timeoutMs = 2500) {
      const [vector] = await requestEmbedding(embed, [text], { resolveCredential, signal: linkSignal(signal), timeoutMs })
      return vector
    },
    async embedBatch(texts, signal, timeoutMs = 25000) {
      return await requestEmbedding(embed, texts, { resolveCredential, signal: linkSignal(signal), timeoutMs })
    },
    score,
    async rerank(query, hits, signal, timeoutMs = 600) {
      const scores = await score(query, hits, signal, timeoutMs)
      if (!scores) return hits
      return hits.map((hit, index) => ({ hit, score: scores[index] }))
        .sort((a, b) => b.score - a.score).map(item => item.hit)
    },
    dispose() {
      controller.abort()
    },
  }
}

// Compatibility for direct callers of the original Ollama adapter.
export async function embedQuery(config, text, signal) {
  const [vector] = await requestEmbedding(configuration(config), [text], { signal, timeoutMs: 2500 })
  return vector
}
export async function embedBatch(config, texts, signal) {
  return await requestEmbedding(configuration(config), texts, { signal, timeoutMs: 25000 })
}
export function embedConfigured(config) {
  return Boolean(configuration(config))
}
