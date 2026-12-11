import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createModelRuntime } from './recall.js'
import { registeredProviders } from './providers.js'
import { loadProjectModelSettings, normalizeLocalModelSettings, saveProjectModelSettings, validatedBaseUrl } from './settings.js'
import {
  MODEL_SUGGESTIONS, activeOllamaPulls, cancelOllamaPull, copyLocalModelCache, deleteOllamaModel, disposeLocalModelWorker,
  disposeLocalRerankProcess, getOllamaPullStatus, hasActiveLocalModelDownload, hasActiveLocalRerankDownload, listLocalModels, listOllamaModels, localModelCacheDir,
  cancelLocalModelDownload, deleteLocalModel, downloadLocalModel, prepareLocalModelCacheDirectory,
  pullOllamaModel, registerCustomLocalReranker, selfTestLocalModel, setHfEndpoint,
  setLocalModelCacheDir, setLocalRerankIdleTimeoutMs, setLocalWorkerIdleTimeoutMs,
} from '../../lib/models/runtime.js'

const DEFAULT_LOCAL = normalizeLocalModelSettings()

/** Own the model configuration, workers and transports for both project engines. */
export function createProjectModelService(ctx, dshHome) {
  let settings = loadProjectModelSettings(dshHome)
  let copyInProgress = false
  let localOperations = 0
  let combined
  const bindings = new Map()
  const pullAddresses = new Set()
  const defaultCache = join(dshHome, 'cache', 'dsh-knowledge', 'local-models')

  // Upgrades from the first shared-model release may have used its private
  // cache before the common directory was configurable.
  if (!settings.local && settings.embed.provider === 'local' && !settings.embed.modelRoot) {
    const oldRoot = join(dshHome, 'project-memory-models')
    if (existsSync(join(oldRoot, settings.embed.model, 'config.json'))) {
      settings = { ...settings, embed: { ...settings.embed, modelRoot: oldRoot } }
    }
  }

  function view() {
    return { ...settings, local: settings.local ?? DEFAULT_LOCAL }
  }

  function configureLocal() {
    const { local } = view()
    setHfEndpoint(local.hfEndpoint)
    setLocalModelCacheDir(local.cacheDir || defaultCache)
    setLocalWorkerIdleTimeoutMs(local.idleTimeoutMs)
    setLocalRerankIdleTimeoutMs(local.idleTimeoutMs)
  }

  function clearBindings() {
    for (const { runtime } of bindings.values()) runtime.dispose()
    bindings.clear()
    combined = undefined
  }

  function commit(input) {
    settings = saveProjectModelSettings(dshHome, input)
    configureLocal()
    clearBindings()
    return view()
  }

  configureLocal()

  function providers() {
    return registeredProviders(ctx)
  }

  function get(slot, lanes) {
    if (lanes.embed?.provider === 'local' && !lanes.embed.modelRoot) {
      const previousRoot = join(dshHome, 'project-memory-models')
      const modelRoot = slot === 'memory' && existsSync(join(previousRoot, lanes.embed.model, 'config.json'))
        ? previousRoot : localModelCacheDir()
      lanes = { ...lanes, embed: { ...lanes.embed, modelRoot } }
    }
    const needsCredentials = [lanes.embed, lanes.rerank].some(lane => lane?.dshProvider)
    const routes = needsCredentials ? providers() : new Map()
    const fingerprint = JSON.stringify([lanes, [...routes]])
    const previous = bindings.get(slot)
    if (previous?.fingerprint === fingerprint) return previous.runtime
    previous?.runtime.dispose()
    const runtime = createModelRuntime(lanes, {
      resolveProvider: id => routes.get(id),
      async resolveCredential(ref) {
        const result = await ctx.get?.('credentials')?.resolve?.(ref)
        return result?.value
      },
    })
    bindings.set(slot, { fingerprint, runtime })
    return runtime
  }

  /** @returns {ReturnType<import('../../contracts.js').ProjectModelService['current']>} */
  function current() {
    const active = view()
    const { embed, rerank, ollama, local } = active
    const runtime = get('shared', {
      embed: embed.provider === 'legacy' ? { provider: 'off' }
        : embed.provider === 'ollama' ? { ...embed, baseUrl: ollama.baseUrl } : embed,
      rerank: rerank.mode === 'api' || rerank.mode === 'local'
        ? { ...rerank, timeoutMs: local.rerankTimeoutMs } : undefined,
    })
    return { settings: active, runtime }
  }

  /** @type {import('../../contracts.js').ProjectModelService['forMemory']} */
  function forMemory(legacy) {
    const { settings: active, runtime: shared } = current()
    const embedLegacy = active.embed.provider === 'legacy'
    const rankLegacy = active.rerank.mode === 'legacy'
    if (!embedLegacy && !rankLegacy) return shared
    const previous = get('memory', {
      embed: embedLegacy ? legacy.embed : { provider: 'off' },
      rerank: rankLegacy ? legacy.rerank : undefined,
    })
    if (embedLegacy && rankLegacy) return previous
    const embed = embedLegacy ? previous : shared
    const rank = rankLegacy ? previous : shared
    if (combined?.embed !== embed || combined?.rank !== rank) {
      combined = {
        embed, rank,
        runtime: {
          profile: embed.profile, embedQuery: embed.embedQuery, embedBatch: embed.embedBatch,
          rerank: rank.rerank, score: rank.score,
        },
      }
    }
    return combined.runtime
  }

  const localBusy = () => localOperations > 0 || hasActiveLocalModelDownload() || hasActiveLocalRerankDownload()

  async function runLocalOperation(action) {
    if (copyInProgress) throw new Error('缓存目录正在切换')
    localOperations++
    try {
      return await action()
    } finally {
      localOperations--
    }
  }

  const localModels = {
    list: listLocalModels,
    currentCacheDir: localModelCacheDir,
    cacheDirectory: prepareLocalModelCacheDirectory,
    download: id => runLocalOperation(() => downloadLocalModel(id)),
    cancel: cancelLocalModelDownload,
    remove: id => runLocalOperation(() => deleteLocalModel(id)),
    customReranker: id => runLocalOperation(() => registerCustomLocalReranker(id)),
    selfTest: id => runLocalOperation(() => selfTestLocalModel(id)),
    async copyCache(target) {
      if (copyInProgress || localBusy()) throw new Error('请先等待本地模型操作完成')
      copyInProgress = true
      try {
        await Promise.all([disposeLocalModelWorker(), disposeLocalRerankProcess()])
        const result = await copyLocalModelCache(target.trim() || defaultCache)
        const next = commit({ ...view(), local: { ...view().local, cacheDir: result.to } })
        return { ...result, settings: next }
      } finally {
        copyInProgress = false
      }
    },
  }

  return {
    current,
    forMemory,
    localModels,
    suggestions: MODEL_SUGGESTIONS,
    ollama: {
      list: listOllamaModels,
      address(value) {
        return validatedBaseUrl(typeof value === 'string' && value.trim()
          ? value.trim() : view().ollama.baseUrl || 'http://127.0.0.1:11434')
      },
      pull(model, address) {
        pullAddresses.add(address)
        return pullOllamaModel(model, address)
      },
      cancel: cancelOllamaPull,
      remove: deleteOllamaModel,
      status: getOllamaPullStatus,
      pulls: activeOllamaPulls,
    },
    getSettings: view,
    listProviders: () => [...providers()].map(([id, route]) => ({ id, name: route.name })),
    inheritLocalSettings(legacy) {
      if (settings.local !== undefined) return
      const local = normalizeLocalModelSettings(legacy)
      if (JSON.stringify(local) !== JSON.stringify(DEFAULT_LOCAL)) commit({ ...view(), local })
    },
    verifyCachedRerankers(ids) {
      const active = view().rerank
      const wanted = new Set(active.mode === 'local' ? [active.model] : active.mode === 'legacy' ? ids : [])
      if (wanted.size === 0) return
      void listLocalModels().then(models => {
        for (const model of models) {
          if (wanted.has(model.id) && model.kind === 'reranking' && model.status === 'unhealthy' && model.health === 'unchecked') {
            void localModels.selfTest(model.id).catch(() => {})
          }
        }
      }).catch(() => {})
    },
    save(input) {
      if (copyInProgress) throw new Error('缓存目录正在切换')
      const next = normalizeLocalModelSettings(input?.local ?? view().local)
      const active = view().local
      if (localBusy() && (next.cacheDir !== active.cacheDir || next.hfEndpoint !== active.hfEndpoint)) {
        throw new Error('请先等待本地模型操作完成')
      }
      return commit({ ...input, local: next })
    },
    async check() {
      const { settings: active, runtime } = current()
      const [vector, rank] = await Promise.all([
        runtime.embedQuery('project model check', undefined, active.embed.provider === 'local' ? 30000 : 5000),
        runtime.score('release', [{ content: 'A release checklist' }, { content: 'A recipe' }], undefined,
          active.rerank.mode === 'local' ? active.local.rerankTimeoutMs : 5000),
      ])
      return {
        embedding: ['legacy', 'off'].includes(active.embed.provider) ? active.embed.provider : vector ? 'ready' : 'unavailable',
        dimensions: vector?.length ?? 0,
        rerank: ['legacy', 'off'].includes(active.rerank.mode) ? active.rerank.mode : rank ? 'ready' : 'unavailable',
      }
    },
    async dispose() {
      clearBindings()
      for (const address of pullAddresses) {
        for (const { model } of activeOllamaPulls(address)) cancelOllamaPull(model, address)
      }
      await Promise.all([disposeLocalModelWorker(), disposeLocalRerankProcess()])
    },
  }
}
