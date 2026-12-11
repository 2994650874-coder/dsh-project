import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { LOCAL_MODELS, MODEL_SUGGESTIONS } from '../lib/models/runtime.js'

const storage = {
  embed: { provider: 'local', model: 'Xenova/bge-small-zh-v1.5', modelRoot: '', baseUrl: '', dshProvider: '' },
  rerank: { mode: 'local', model: 'Xenova/bge-reranker-base', baseUrl: '', dshProvider: '' },
  ollama: { baseUrl: 'http://127.0.0.1:11434' },
  local: { hfEndpoint: 'https://example.test', cacheDir: '', idleTimeoutMs: 0, rerankTimeoutMs: 60000 },
}
const calls = []
let state
const element = (type, props, ...children) => ({ type, props: props ?? {}, children })
const jsx = (type, props) => element(type, props, props?.children)
const React = {
  Fragment: Symbol('fragment'), createElement: element,
  useState(initial) {
    const frame = state
    const slot = frame.index++
    if (!(slot in frame.cells)) frame.cells[slot] = typeof initial === 'function' ? initial() : initial
    return [frame.cells[slot], next => { frame.cells[slot] = typeof next === 'function' ? next(frame.cells[slot]) : next }]
  },
  useId() { return 'project-model-test-form' },
  useRef(value) { return React.useState(() => ({ current: value }))[0] },
  useEffect(effect, deps) {
    const frame = state
    const slot = frame.index++
    if (!frame.deps[slot] || deps.some((term, index) => !Object.is(term, frame.deps[slot][index]))) {
      frame.deps[slot] = deps
      effect()
    }
  },
  useCallback(callback) { return callback },
}
function component(type, props) {
  const frame = { index: 0, cells: [], deps: [] }
  return () => {
    frame.index = 0
    const prior = state
    state = frame
    try { return type(props) } finally { state = prior }
  }
}
let client
runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
  AbortSignal, URLSearchParams, fetch: async (url, options) => {
    calls.push({ url, body: options?.body ? JSON.parse(options.body) : undefined })
    let response
    if (url === '/project-ui/models') {
      if (calls.at(-1).body) Object.assign(storage, calls.at(-1).body)
      response = { settings: storage, suggestions: MODEL_SUGGESTIONS, providers: [] }
    } else if (url === '/project-ui/models/local') {
      response = { models: LOCAL_MODELS.map(model => ({ ...model, status: 'ready', health: 'healthy', message: '', progress: 100 })) }
    } else if (url.startsWith('/project-ui/models/ollama/tags?')) {
      response = { models: [{ name: 'bge-m3:latest' }, { name: 'qwen3:latest' }] }
    } else if (url.startsWith('/project-ui/models/ollama/pulls?')) {
      response = { pulls: [] }
    } else {
      throw new Error('Unexpected client route: ' + url)
    }
    return { ok: true, json: async () => response }
  },
  window: { __ModuleLoader__: { load(module) { client = module } }, setInterval() { return 1 }, clearInterval() {} },
})
const slots = []
client.factory(module => {
  if (module === 'react') return React
  if (module === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: React.Fragment }
  throw new Error('Unexpected renderer dependency: ' + module)
}).apply({ get: () => undefined, effect: callback => callback(),
  slots: { inject: (_, register) => register(), register(options, render) { slots.push({ options, render }); return () => {} } },
})
const slot = slots.find(record => record.options.name === 'plugins.bundle.config')
const panel = slot.render({ view: 'page', renderSlot: name => name }).children[0]
const render = component(panel.type, panel.props)
const flush = () => new Promise(setImmediate)
const find = (current, pred) => {
  if (Array.isArray(current)) return current.flatMap(item => find(item, pred))
  if (!current || typeof current !== 'object') return []
  return [...(pred(current) ? [current] : []), ...find(current.children, pred)]
}
const labels = value => Array.isArray(value) ? value.flatMap(labels) : typeof value === 'string' ? [value]
  : value && typeof value === 'object' ? labels(value.children) : []
render()
await flush()
render()
await flush()
let tree = render()
const opts = find(tree, node => node.type === 'option')
assert.ok(opts.some(opt => labels(opt).join('').includes('Qwen3 Embedding 0.6B')))
assert.ok(opts.some(opt => labels(opt).join('').includes('BGE Small zh v1.5')))
assert.ok(opts.some(opt => labels(opt).join('').includes('BGE Reranker Base')))
assert.equal(tree.type, 'section')
assert.deepEqual(labels(tree.children[0]), ['项目引擎设置'])
const detail = tree.children.find(node => node?.type === 'details')
assert.ok(tree.children.some(node => node?.type === 'form'))
assert.equal(find(tree.children.find(node => node?.type === 'form'), node => node === detail).length, 0)
assert.equal(detail.type, 'details')
assert.deepEqual(labels(detail.children[0]).filter(label => label !== '›'), ['本地模型管理'])
assert.equal(detail.props.style.border, undefined)
assert.match(detail.props.style.borderTop, /^1px solid /)
assert.equal(find(tree, node => ['LocalModelsSection', 'OllamaModelSection'].includes(node.type?.name)).length, 0)
detail.props.onToggle({ currentTarget: { open: true } })
tree = render()
const localNode = find(tree, node => node.type?.name === 'LocalModelsSection')[0]
assert.ok(localNode)
const renderLocal = component(localNode.type, localNode.props)
renderLocal()
await flush()
const localPanel = renderLocal()
for (const label of ['Hugging Face 镜像站', '本地模型缓存目录', '本地重排超时', '添加自定义本地']) {
  assert.ok(labels(localPanel).join(' ').includes(label), label)
}
for (const card of find(localPanel, node => node.type?.name === 'ModelCard')) {
  const body = card.type(card.props)
  assert.ok(labels(body).some(label => label.includes(card.props.model.name)))
}
const embedSelector = find(tree, node => node.type === 'select' && node.props.value === 'local')[0]
embedSelector.props.onChange({ target: { value: 'ollama' } })
render()
await flush()
tree = render()
const choices = find(tree, node => node.type === 'datalist').flatMap(node => find(node, child => child.type === 'option'))
assert.ok(choices.some(opt => opt.props.value === 'bge-m3:latest'))
assert.ok(choices.some(opt => opt.props.value === 'qwen3-embedding:0.6b'))
assert.ok(!choices.some(opt => opt.props.value === 'qwen3:latest'))
const expandedDetails = tree.children.find(node => node?.type === 'details')
assert.equal(find(tree, node => node.type === 'details').length, 1)
const [ollamaNode, localModelsNode] = expandedDetails.children[1].children
assert.equal(ollamaNode.type?.name, 'OllamaModelSection')
assert.equal(localModelsNode.type?.name, 'LocalModelsSection')
const form = tree.children.find(node => node?.type === 'form')
const [addressInput] = find(ollamaNode.props.addressField, node => node.type === 'input')
assert.equal(addressInput.props.form, form.props.id)
const renderOllama = component(ollamaNode.type, ollamaNode.props)
renderOllama()
await flush()
const ollamaPanel = renderOllama()
assert.ok(labels(ollamaPanel).includes('bge-m3:latest'), 'installed Ollama models render')
assert.ok(labels(ollamaPanel).includes('Ollama 设置'), 'the module uses its new title')
assert.ok(labels(ollamaPanel).includes('Ollama 地址'), 'the address appears in the module')
const newAddress = 'http://127.0.0.1:11435'
addressInput.props.onChange({ target: { value: newAddress } })
const updatedForm = render().children.find(node => node?.type === 'form')
await updatedForm.props.onSubmit({ preventDefault() {}, nativeEvent: {} })
assert.equal(calls.find(call => call.body)?.body.ollama.baseUrl, newAddress)
assert.equal(find(render(), node => node.type?.name === 'OllamaModelSection')[0].props.address, newAddress)
assert.ok(calls.every(call => call.url.startsWith('/project-ui/models')))
console.log('Shipped client renders the independent model catalogs, local administration and filtered Ollama selection.')
