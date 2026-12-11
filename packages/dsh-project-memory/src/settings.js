import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const SETTINGS_FILENAME = 'dsh-project-memory.json'
export const SETTINGS_VERSION = 3
const METHODS = new Set(['api', 'local', 'ollama', 'off'])
const MODEL_ID = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)?$/u

function string(value, limit = 512) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function normalizeLane(raw) {
  return {
    baseUrl: string(raw?.baseUrl), model: string(raw?.model),
    dshProvider: string(raw?.dshProvider, 120),
  }
}

export function normalizePolicy(value) {
  const integer = (number, floor, ceiling, fallback) => Number.isSafeInteger(number)
    ? Math.max(floor, Math.min(ceiling, number)) : fallback
  return {
    autoRecall: value?.autoRecall !== false,
    recallLimit: integer(value?.recallLimit, 1, 5, 3),
    captureMode: value?.captureMode === 'interval' ? 'interval' : 'turn',
    turnsPerBatch: [1, 2, 3].includes(value?.turnsPerBatch) ? value.turnsPerBatch : 3,
    intervalMinutes: integer(value?.intervalMinutes, 1, 120, 5),
  }
}

export function normalizeSettings(raw) {
  const embed = raw?.embed
  return {
    embed: {
      ...normalizeLane(embed),
      provider: METHODS.has(embed?.provider) ? embed.provider : 'ollama',
      modelRoot: string(embed?.modelRoot, 1200),
      revision: string(embed?.revision, 100),
    },
    rerank: normalizeLane(raw?.rerank),
    policy: normalizePolicy(raw?.policy),
  }
}

export function loadMemorySettings(dshHome) {
  try {
    const saved = JSON.parse(readFileSync(join(dshHome, SETTINGS_FILENAME), 'utf8'))
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return normalizeSettings(saved)
  } catch {
    // Preserve the patch defaults when no usable settings have been saved.
  }
  return undefined
}

export function validatedBaseUrl(input, auth = false) {
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
    throw new Error('模型服务地址需使用不含凭据、查询或片段的 HTTP(S) URL')
  }
  if (auth && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('带凭据的模型服务需使用 HTTPS 或本机地址')
  }
  return url.href.replace(/\/+$/, '')
}

export function validateMemorySettings(settings) {
  const next = normalizeSettings(settings)
  const { embed, rerank } = next
  if (embed.provider === 'local' && embed.model) {
    if (!MODEL_ID.test(embed.model)) throw new Error('本地模型名称格式无效')
    if (embed.modelRoot && !isAbsolute(embed.modelRoot)) throw new Error('模型目录需要填写绝对路径')
  }
  if (embed.baseUrl && (embed.provider === 'ollama' || (embed.provider === 'api' && !embed.dshProvider))) {
    embed.baseUrl = validatedBaseUrl(embed.baseUrl)
  }
  if (embed.provider === 'api' && embed.model && !embed.dshProvider && !embed.baseUrl) {
    throw new Error('请选择 DSH 已注册服务，或填写兼容 API 地址')
  }
  if (rerank.baseUrl && !rerank.dshProvider) rerank.baseUrl = validatedBaseUrl(rerank.baseUrl)
  if (rerank.model && !rerank.baseUrl && !rerank.dshProvider) throw new Error('请填写重排服务地址或选用 DSH 已注册服务')
  return next
}

export function saveMemorySettings(dshHome, settings, { policyOnly = false } = {}) {
  const normalized = policyOnly ? normalizeSettings(settings) : validateMemorySettings(settings)
  const path = join(dshHome, SETTINGS_FILENAME)
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(tmp, JSON.stringify({ version: SETTINGS_VERSION, ...normalized }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
  return normalized
}

export function resolveMemorySettings(dshHome, patch) {
  return loadMemorySettings(dshHome) ?? normalizeSettings(patch)
}

export function resolveEmbedConfig(dshHome, patchEmbed) {
  return resolveMemorySettings(dshHome, { embed: patchEmbed }).embed
}
