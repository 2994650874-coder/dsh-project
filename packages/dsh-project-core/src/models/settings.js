import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const filename = 'dsh-project-models.json'
const embedModes = new Set(['legacy', 'api', 'local', 'ollama', 'off'])
const rankModes = new Set(['legacy', 'api', 'local', 'off'])
const localModelId = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)?$/u
const text = (value, length = 512) => typeof value === 'string' ? value.trim().slice(0, length) : ''

export function validatedBaseUrl(input, auth = false) {
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
    throw new Error('模型服务地址需使用不含凭据、参数或片段的 HTTP(S) URL')
  }
  if (auth && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('带凭据的模型服务应使用 HTTPS 或本机地址')
  }
  return url.href.replace(/\/+$/, '')
}

function remoteLane(raw) {
  return { baseUrl: text(raw?.baseUrl), model: text(raw?.model), dshProvider: text(raw?.dshProvider, 120) }
}

export function normalizeLocalModelSettings(raw) {
  const integer = (value, fallback, min, max) => Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.trunc(value))) : fallback
  return {
    hfEndpoint: text(raw?.hfEndpoint),
    cacheDir: text(raw?.cacheDir, 1200),
    idleTimeoutMs: integer(raw?.idleTimeoutMs, 60000, 0, 86400000),
    rerankTimeoutMs: integer(raw?.rerankTimeoutMs, 60000, 10000, 300000),
  }
}

export function normalizeProjectModelSettings(raw) {
  const provider = embedModes.has(raw?.embed?.provider) ? raw.embed.provider : 'legacy'
  const mode = rankModes.has(raw?.rerank?.mode) ? raw.rerank.mode : 'legacy'
  return {
    embed: {
      ...remoteLane(raw?.embed), provider,
      modelRoot: text(raw?.embed?.modelRoot, 1200), revision: text(raw?.embed?.revision, 100),
    },
    rerank: { ...remoteLane(raw?.rerank), mode },
    ollama: { baseUrl: text(raw?.ollama?.baseUrl ?? (provider === 'ollama' ? raw?.embed?.baseUrl : '')) },
    local: raw?.local === undefined ? undefined : normalizeLocalModelSettings(raw.local),
  }
}

export function loadProjectModelSettings(dshHome) {
  try {
    return normalizeProjectModelSettings(JSON.parse(readFileSync(join(dshHome, filename), 'utf8')))
  } catch {
    return normalizeProjectModelSettings()
  }
}

function validateRemote(lane) {
  if (!lane.model) throw new Error('请填写要调用的模型名称')
  if (!lane.dshProvider) {
    if (!lane.baseUrl) throw new Error('请选择 DSH 服务或填写兼容 API 地址')
    lane.baseUrl = validatedBaseUrl(lane.baseUrl)
  }
}

export function saveProjectModelSettings(dshHome, raw) {
  const settings = normalizeProjectModelSettings(raw)
  const { embed, rerank, ollama, local } = settings
  if (local?.hfEndpoint) local.hfEndpoint = validatedBaseUrl(local.hfEndpoint)
  if (local?.cacheDir && !isAbsolute(local.cacheDir) && !/^~(?:[\\/]|$)/.test(local.cacheDir)) {
    throw new Error('本地模型缓存目录应为绝对路径')
  }
  if (ollama.baseUrl) ollama.baseUrl = validatedBaseUrl(ollama.baseUrl)
  if (embed.provider === 'api') validateRemote(embed)
  if (embed.provider === 'ollama') {
    if (!embed.model) throw new Error('请填写 Ollama 嵌入模型名称')
    if (embed.baseUrl) embed.baseUrl = validatedBaseUrl(embed.baseUrl)
  }
  if (embed.provider === 'local') {
    if (!localModelId.test(embed.model) || embed.model.includes('..')) throw new Error('请填写有效的本地模型名称')
    if (embed.modelRoot && !isAbsolute(embed.modelRoot)) throw new Error('本地模型目录应为绝对路径')
  }
  if (rerank.mode === 'api') validateRemote(rerank)
  if (rerank.mode === 'local' && (!localModelId.test(rerank.model) || rerank.model.includes('..'))) {
    throw new Error('请选择已登记的本地重排模型')
  }
  const destination = join(dshHome, filename)
  const temp = `${destination}.${randomUUID()}.tmp`
  try {
    writeFileSync(temp, JSON.stringify({ version: 1, ...settings }, null, 2) + '\n', { mode: 0o600 })
    renameSync(temp, destination)
  } finally {
    rmSync(temp, { force: true })
  }
  return settings
}
