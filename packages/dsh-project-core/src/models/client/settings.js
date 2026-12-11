import * as React from 'react'
import { modelApi, modelRequest } from './api.js'
import { LocalModelsSection } from './LocalModelsSection.js'
import { OllamaModelSection } from './OllamaModelSection.js'
import { t } from './locales.js'

const h = React.createElement
const layoutCss = `
  .project-model-form { container-type: inline-size; }
  .project-model-field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 234px); gap: 6px 16px; align-items: center; }
  .project-model-local summary::-webkit-details-marker { display: none; }
  .project-model-local[open] .project-model-disclosure { transform: rotate(90deg); }
  @container (max-width: 375px) {
    .project-model-field { grid-template-columns: minmax(0, 1fr); }
  }
`
const divider = '1px solid var(--dsw-alias-border-l2)'
const settingGroup = { display: 'grid', gap: 8, paddingTop: 12, borderTop: divider }
const sectionHeading = { margin: 0, fontSize: 14, fontWeight: 600 }

async function readComponentSettings(path) {
  try {
    const response = await fetch(path, { signal: AbortSignal.timeout(2000) })
    return response.ok ? await response.json() : undefined
  } catch {
    return undefined
  }
}

async function loadModelForm() {
  const { settings, providers, suggestions } = await modelRequest('')
  if (!settings?.local || !suggestions) throw new Error('项目引擎需要重新加载。请退出 DSH 后重新打开。')
  const needsEmbed = settings.embed.provider === 'legacy'
  const needsRerank = settings.rerank.mode === 'legacy'
  if (!needsEmbed && !needsRerank) return { settings, providers, suggestions }

  const [knowledgeResponse, memory] = await Promise.all([
    readComponentSettings('/project-knowledge/config'),
    readComponentSettings('/project-memory/config'),
  ])
  const knowledge = knowledgeResponse?.ok === true ? knowledgeResponse.value : undefined
  const componentsRead = Boolean(knowledge?.embeddingProvider && memory?.embed)
  let { embed, rerank, ollama } = settings
  let importedOllama = false

  if (needsEmbed) {
    const configured = [
      knowledge?.embeddingProvider && knowledge.embeddingProvider !== 'none' ? {
        provider: knowledge.embeddingProvider,
        model: knowledge.embeddingModel,
        baseUrl: knowledge.embeddingBaseUrl,
      } : undefined,
      memory?.embed?.model && memory.embed.provider !== 'off' ? memory.embed : undefined,
    ].filter(Boolean)
    const first = configured[0]
    const addressOf = value => value?.trim().replace(/\/+$/, '') || 'http://127.0.0.1:11434'
    const address = addressOf(first?.baseUrl)
    importedOllama = Boolean(first?.model && configured.every(source =>
      source.provider === 'ollama' && source.model === first.model && addressOf(source.baseUrl) === address,
    ) && (!ollama.baseUrl || addressOf(ollama.baseUrl) === address))
    if (importedOllama) {
      embed = { ...embed, provider: 'ollama', model: first.model, baseUrl: address, dshProvider: '' }
      ollama = { ...ollama, baseUrl: address }
    } else {
      embed = { ...embed, provider: componentsRead && configured.length === 0 ? 'off' : '' }
    }
  }

  if (needsRerank) {
    const oldRank = knowledge?.rerankModel
    const otherRank = memory?.rerank?.model
    rerank = oldRank?.startsWith('local:') && !otherRank
      ? { ...rerank, mode: 'local', model: oldRank.slice(6).trim() }
      : { ...rerank, mode: componentsRead && !oldRank && !otherRank ? 'off' : '' }
  }

  return {
    settings: { ...settings, embed, rerank, ollama }, providers, suggestions,
    notice: importedOllama
      ? '已带入原有 Ollama 地址和模型。保存后，两库会共用这里的设置。'
      : '保存后，两库会开始使用这里选定的设置。',
  }
}

export function ProjectModelSettings({ styles, directoryActions }) {
  const formId = React.useId()
  const [draft, setDraft] = React.useState(null)
  const [providers, setProviders] = React.useState([])
  const [suggestions, setSuggestions] = React.useState({})
  const [localModels, setLocalModels] = React.useState([])
  const [ollamaModels, setOllamaModels] = React.useState([])
  const [localAdvanced, setLocalAdvanced] = React.useState(false)
  const [setupNotice, setSetupNotice] = React.useState('')
  const [ollamaAddress, setOllamaAddress] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState('')
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    let mounted = true
    loadModelForm().then(data => {
      if (mounted) {
        setDraft(data.settings)
        setOllamaAddress(data.settings.ollama.baseUrl)
        setProviders(data.providers ?? [])
        setSuggestions(data.suggestions ?? {})
        setSetupNotice(data.notice ?? '')
      }
    }).catch(cause => { if (mounted) setError(String(cause.message ?? cause)) })
    return () => { mounted = false }
  }, [])

  const usesLocal = draft?.embed.provider === 'local' || draft?.rerank.mode === 'local'
  const usesOllama = draft?.embed.provider === 'ollama'
  React.useEffect(() => {
    if (!usesLocal) return
    let live = true
    void modelApi.listLocalModels().then(models => { if (live) setLocalModels(models) }).catch(() => {})
    return () => { live = false }
  }, [usesLocal])
  React.useEffect(() => {
    if (!usesOllama) return
    let live = true
    setOllamaModels([])
    void modelApi.listOllamaModels(ollamaAddress || 'http://127.0.0.1:11434').then(({ models }) => {
      if (live) setOllamaModels(models.map(model => model.name))
    }).catch(() => {})
    return () => { live = false }
  }, [usesOllama, ollamaAddress])

  function update(lane, key, value) {
    setDraft(previous => {
      const next = { ...previous[lane], [key]: value }
      if (key === 'provider' || key === 'mode') next.model = ''
      if (lane === 'embed' && (key === 'provider' || key === 'model')) next.modelRoot = ''
      return { ...previous, [lane]: next }
    })
    setMessage('')
  }

  function input(lane, key, label, placeholder, options = []) {
    return h('label', { className: 'project-model-field' }, h('span', null, label),
      h('input', {
        style: styles.input, value: draft[lane][key], placeholder, spellCheck: false,
        form: lane === 'ollama' ? formId : undefined,
        list: options.length ? 'project-models-' + lane + '-' + key : undefined,
        onChange: event => update(lane, key, event.target.value),
      }),
      options.length ? h('datalist', { id: 'project-models-' + lane + '-' + key },
        options.map(name => h('option', { key: name, value: name }))) : null,
    )
  }

  function select(lane, key, label, options, placeholder, labelStyle) {
    const current = draft[lane][key]
    const values = options.some(option => option[0] === current)
      ? options : [...options, [current, current === '' ? placeholder : current + '（暂不可用）']]
    return h('label', { className: 'project-model-field' }, h('span', { style: labelStyle }, label),
      h('select', {
        style: styles.input, value: current, required: placeholder !== undefined,
        onChange: event => update(lane, key, event.target.value),
      }, values.map(([value, text]) => h('option', { key: value, value, disabled: value === '' && placeholder !== undefined }, text))),
    )
  }

  function service(lane, capability) {
    return h(React.Fragment, null,
      select(lane, 'dshProvider', '服务', [['', '手动填写兼容地址'], ...providers.map(route => [route.id, route.name])]),
      draft[lane].dshProvider ? null : input(lane, 'baseUrl', '服务地址', 'https://…/v1 · ' + capability),
    )
  }

  function localModel(lane, kind) {
    const known = localModels.filter(model => model.kind === kind)
    const defaults = kind === 'embedding' ? suggestions.local ?? []
      : (suggestions.rerank ?? []).filter(model => model.startsWith('local:')).map(model => model.slice(6))
    const status = {
      ready: '已就绪', not_downloaded: '待下载', downloading: '下载中', validating: '验证中',
      unhealthy: '需要验证', error: '暂不可用',
    }
    const options = known.length > 0 ? known.map(model => [model.id, model.name + ' · ' + status[model.status]])
      : defaults.map(id => [id, id])
    return h(React.Fragment, null,
      select(lane, 'model', '本地模型', options, '选择本地模型'),
      h('p', { style: { ...styles.muted, margin: 0 } }, '在「本地模型管理」里下载和验证模型。'),
    )
  }

  async function save(check = false) {
    if (!draft.embed.provider || !draft.rerank.mode) {
      setError('请先选择嵌入和重排方式。')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { embed, rerank, ollama } = draft
      const result = await modelRequest('', { embed, rerank, ollama })
      setDraft(result.settings)
      setOllamaAddress(result.settings.ollama.baseUrl)
      setSetupNotice('')
      if (check) {
        const status = await modelRequest('check', {})
        const name = value => ({ off: '已关闭', ready: '可用', unavailable: '暂不可用' })[value] ?? value
        const dimensions = status.dimensions > 0 ? ' · ' + status.dimensions + ' 维' : ''
        setMessage('嵌入 ' + name(status.embedding) + dimensions + ' ｜ 重排 ' + name(status.rerank))
      } else {
        setMessage('已保存。')
      }
    } catch (cause) {
      setError(String(cause.message ?? cause))
    } finally {
      setBusy(false)
    }
  }

  const ollamaOptions = [...new Set([
    ...ollamaModels.filter(id => /embed|bge|e5|gte/i.test(id) && !/rerank/i.test(id)),
    ...(suggestions.ollamaEmbedding ?? []),
  ])]
  return h('section', { className: 'project-model-form', style: { ...styles.card, display: 'grid', gap: 12, padding: 18, marginBottom: 14 } },
    h('h3', { style: { margin: 0, fontSize: 16 } }, '项目引擎设置'),
    h('style', null, layoutCss),
    h('p', { style: { ...styles.muted, margin: 0 } }, '知识库和记忆库共用以下模型。'),
    draft ? h('form', { id: formId, style: { display: 'grid', gap: 12 },
      onSubmit: event => { event.preventDefault(); return save() },
    },
      h('section', { style: settingGroup, 'aria-label': '嵌入模型' },
        h('h4', { style: sectionHeading }, '嵌入模型'),
        select('embed', 'provider', '通道', [
          ['api', '兼容 API'], ['local', '本地内嵌'], ['ollama', 'Ollama'], ['off', '关闭嵌入（关键词检索）'],
        ], '选择嵌入通道'),
        draft.embed.provider === 'api' ? service('embed', '/embeddings') : null,
        draft.embed.provider === 'local' ? localModel('embed', 'embedding') : null,
        draft.embed.provider === 'api' || draft.embed.provider === 'ollama' ? input('embed', 'model', '模型名称', '选择或填写模型名称',
          draft.embed.provider === 'ollama' ? ollamaOptions : suggestions.embedding ?? []) : null,
        h('p', { style: { ...styles.muted, margin: 0 } }, '更换后，记忆向量会在后台更新。知识库重建索引前仍可用关键词搜索。'),
      ),
      h('section', { style: settingGroup, 'aria-label': '重排模型' },
        select('rerank', 'mode', '重排模型', [
          ['api', '兼容 API'], ['local', '本地内嵌'], ['off', '关闭'],
        ], '选择重排通道', sectionHeading),
        draft.rerank.mode === 'api' ? service('rerank', '/rerank') : null,
        draft.rerank.mode === 'local' ? localModel('rerank', 'reranking') : null,
        draft.rerank.mode === 'api' ? input('rerank', 'model', '模型名称', '选择或填写模型名称',
          (suggestions.rerank ?? []).filter(id => !id.startsWith('local:'))) : null,
      ),
    ) : error ? null : h('div', { style: styles.muted }, '正在读取模型设置…'),
    draft ? h('details', {
      className: 'project-model-local', style: { borderTop: divider, paddingTop: 4 },
      onToggle: event => setLocalAdvanced(event.currentTarget.open),
    },
      h('summary', { style: { ...sectionHeading, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        listStyle: 'none', gap: 8, paddingBlock: 8, cursor: 'pointer' } },
        '本地模型管理', h('span', { className: 'project-model-disclosure', 'aria-hidden': true, style: styles.muted }, '›')),
      localAdvanced ? h('div', { style: { marginTop: 8 } },
        h(OllamaModelSection, { api: modelApi, t, address: ollamaAddress || 'http://127.0.0.1:11434',
          addressField: input('ollama', 'baseUrl', 'Ollama 地址', 'http://127.0.0.1:11434'),
        }),
        h(LocalModelsSection, { api: modelApi, t, directoryActions, onModelsChange: setLocalModels }),
      ) : null,
    ) : null,
    error ? h('div', { role: 'alert', style: styles.error }, error) : null,
    setupNotice ? h('p', { style: { ...styles.muted, margin: 0 } }, setupNotice) : null,
    draft ? h('div', { style: { ...styles.row, flexWrap: 'wrap', justifyContent: 'flex-end' } },
      message ? h('span', { role: 'status', style: { ...styles.muted, flex: '1 1 auto' } }, message) : null,
      h('button', { type: 'button', form: formId, style: styles.button, disabled: busy,
        onClick: event => { if (event.currentTarget.form?.reportValidity()) void save(true) } }, '保存并检测'),
      h('button', { type: 'submit', form: formId, style: styles.buttonPrimary, disabled: busy }, busy ? '处理中…' : '保存'),
    ) : null,
  )
}
