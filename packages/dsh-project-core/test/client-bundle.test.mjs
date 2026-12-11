import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

test('the shipped project client matches its UI source', () => {
  const builder = fileURLToPath(new URL('../build-client.mjs', import.meta.url))
  execFileSync(process.execPath, [builder, '--check'], { stdio: 'pipe' })
})

test('the shipped settings page keeps save and save-and-check distinct', async () => {
  const manifestUrl = new URL('../package.json', import.meta.url)
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'))
  const entry = new URL(manifest.exports['./client'], manifestUrl)
  let client
  const calls = []
  const modelSettings = {
    embed: { provider: 'ollama', model: 'bge-m3:latest' },
    rerank: { mode: 'off' }, ollama: { baseUrl: 'http://127.0.0.1:11434' },
  }
  runInNewContext(readFileSync(entry, 'utf8'), {
    window: { __ModuleLoader__: { load(definition) { client = definition } } },
    AbortSignal,
    fetch: async (path, options) => {
      calls.push({ path, body: JSON.parse(options.body) })
      return { ok: true, json: async () => path.endsWith('/check')
        ? { embedding: 'ready', rerank: 'off' } : { settings: modelSettings } }
    },
  })
  assert.equal(client.id, manifest.name)
  const registered = []
  const slots = {
    inject(name, register) { return register() },
    register(options, render) { registered.push({ options, render }); return () => {} },
  }
  let stateCall = 0
  const plugin = client.factory(name => {
    if (name === 'react/jsx-runtime') return {}
    assert.equal(name, 'react')
    return {
      Fragment: Symbol('Fragment'),
      createElement(type, props, ...children) { return { type, props, children } },
      useId: () => 'fixture-model-form',
      useState: initial => [stateCall++ === 0 ? modelSettings : initial, () => {}],
      useEffect: () => {},
    }
  })
  plugin.apply({ slots, get: () => undefined, effect: callback => callback() })
  const settings = registered.find(entry =>
    entry.options.name === 'plugins.bundle.config' && entry.options.key === '@local/dsh-project',
  )
  assert.ok(settings)
  const section = settings.options.children['project.settings']
  assert.equal(section.kind, 'list')
  assert.equal(section.scope, 'root')
  const page = settings.render({ view: 'page', renderSlot: name => name })
  assert.equal(page.children[0].type.name, 'ProjectModelSettings')
  assert.equal(page.children[1], 'project.settings')
  assert.deepEqual(Object.keys(settings.options.children), ['project.settings'])

  function* nodes(value) {
    if (Array.isArray(value)) { for (const child of value) yield* nodes(child); return }
    if (!value || typeof value !== 'object') return
    yield value
    yield* nodes(value.children)
  }
  const [modelPanel] = page.children
  const elements = [...nodes(modelPanel.type(modelPanel.props))]
  const form = elements.find(node => node.type === 'form')
  const save = elements.find(node => node.type === 'button' && node.children.includes('保存'))
  const check = elements.find(node => node.type === 'button' && node.children.includes('保存并检测'))
  assert.equal(form.props.id, save.props.form)
  assert.equal(form.props.id, check.props.form)
  assert.ok(elements.find(node => node.type === 'summary' && node.children.includes('本地模型管理')))
  check.props.onClick({ currentTarget: { form: { reportValidity: () => false } } })
  assert.deepEqual(calls, [])
  form.props.onSubmit({ preventDefault() {} })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [{ path: '/project-ui/models', body: modelSettings }])
  check.props.onClick({ currentTarget: { form: { reportValidity: () => true } } })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls.slice(1), [
    { path: '/project-ui/models', body: modelSettings },
    { path: '/project-ui/models/check', body: {} },
  ])
})
