import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile(new URL('../../dsh-project-core/lib/client.js', import.meta.url), 'utf8')
const primary = 'F:/work/demo'
const extra = 'F:/work/common'
const project = {
  id: 'project-A', name: 'A', instructions: '', sessions: [],
  roots: [{ path: primary, role: 'primary' }, { path: extra, role: 'secondary' }],
}

function projectPanel({ paths = [primary], phase = 'ready', workspaceAvailable = true,
  sessionId = 'selected-session', changed = true } = {}) {
  const calls = []
  const opened = []
  let contents
  let state
  const service = workspaceAvailable ? {
    workspaces: { list: { getSnapshot: () => ({
      phase,
      items: paths.map((path, index) => ({
        path, workspaceId: 'workspace-' + index, sessionIds: ['older-session', 'another-window-session'],
      })),
    }) } },
    async openWorkspace(id, beforeOpen) {
      opened.push(id)
      if (sessionId !== null) beforeOpen(sessionId)
    },
  } : undefined
  let nextId = 0
  const react = {
    createElement(type, props, ...children) { return { type, props, children } },
    useState(initial) { return [state?.length ? state.shift() : initial, () => {}] },
    useCallback(fn) { return fn },
    useEffect() {},
    useRef(current) { return { current } },
    useId() { return 'test-id-' + ++nextId },
    useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
  }
  runInNewContext(source, {
    window: { __ModuleLoader__: { load(descriptor) {
      descriptor.factory(name => name === 'react/jsx-runtime' ? {} : react).apply({
        get: key => key === 'uiWorkspace' ? service : undefined,
        provide() {},
        effect: callback => callback(),
        slots: {
          inject: (_name, register) => register(),
          register: (registration, component) => {
            if (registration.name === 'main') contents = { ...registration, component }
          },
        },
      })
    } } },
    async fetch(path, request) {
      calls.push({ path, body: JSON.parse(request.body) })
      return { ok: true, json: async () => ({ changed }) }
    },
  })
  const props = contents.inject()
  return {
    calls,
    opened,
    open: (roots = [primary, extra]) => props.openProjectSession(roots),
    card() {
      state = [[project]]
      const tree = contents.component(props)
      const card = find(tree, node => node.props?.project === project)
      assert.ok(card)
      state = [project.name, false, '', false, '', '', true]
      return card.type(card.props)
    },
  }
}

function find(node, match) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, match)
      if (found) return found
    }
    return undefined
  }
  if (!node || typeof node !== 'object') return
  if (match(node)) return node
  return find(node.children, match)
}

test('primary workspace opens the confirmed session without writing membership', async () => {
  const panel = projectPanel({ paths: [extra, 'f:\\work\\demo\\'] })
  const result = await panel.open()
  assert.equal(result.ok, true)
  assert.equal(result.sessionId, 'selected-session')
  assert.deepEqual(panel.opened, ['workspace-1'])
  assert.deepEqual(panel.calls, [])
})

test('an existing workspace draft is reused without writing membership', async () => {
  const panel = projectPanel({ sessionId: 'older-session' })
  assert.equal((await panel.open()).sessionId, 'older-session')
  assert.deepEqual(panel.calls, [])
})

test('navigation without a selected session reports failure', async () => {
  const panel = projectPanel({ sessionId: null })
  assert.equal((await panel.open()).ok, false)
  assert.deepEqual(panel.calls, [])
})

for (const [name, options] of [
  ['absent primary', { paths: [extra] }],
  ['loading workspaces', { phase: 'loading' }],
  ['missing workspace service', { workspaceAvailable: false }],
]) {
  test(name + ' cannot open a project session', async () => {
    const panel = projectPanel(options)
    assert.equal((await panel.open()).ok, false)
    assert.deepEqual(panel.opened, [])
    assert.deepEqual(panel.calls, [])
  })
}

test('the workspace status and open button update together as the primary workspace is added and removed', () => {
  const paths = [extra]
  const panel = projectPanel({ paths })
  const button = card => find(card, node => node.children.includes('开启对话'))
  const status = card => find(card, node => node.props?.role === 'status')
  let card = panel.card()
  assert.equal(button(card).props.disabled, true)
  assert.equal(status(card).children[0].children[0], '① 项目容器已就绪（根目录：' + primary + '）')
  assert.match(status(card).children[1].children[0], /对应工作区未就绪/)
  assert.equal(status(card).children[0].props.style.color, 'var(--dsw-alias-state-success-primary)')
  assert.equal(status(card).children[1].props.style.color, 'var(--dsw-alias-state-error-primary)')
  assert.equal(find(card, node => node.children.includes(primary)), undefined)
  paths.push(primary)
  card = panel.card()
  assert.equal(button(card).props.disabled, false)
  assert.equal(status(card).children[0].children[0], '项目已就绪')
  assert.equal(status(card).children[0].props.style, undefined)
  assert.equal(status(card).children.length, 1)
  assert.equal(find(card, node => node.children.includes(primary)), undefined)
  assert.ok(find(card, node => node.children.includes(extra)))
  paths.pop()
  card = panel.card()
  assert.equal(button(card).props.disabled, true)
  assert.match(status(card).children[1].children[0], /对应工作区未就绪/)
})

test('the card shows a pending check while workspaces load', () => {
  const card = projectPanel({ phase: 'loading', paths: [] }).card()
  assert.equal(find(card, node => node.children.includes('开启对话')).props.disabled, true)
  assert.ok(find(card, node => node.children.includes('② 正在检查对应工作区…')))
})

test('the card reports unavailable workspaces and keeps navigation disabled', () => {
  const card = projectPanel({ workspaceAvailable: false }).card()
  assert.equal(find(card, node => node.children.includes('开启对话')).props.disabled, true)
  assert.ok(find(card, node => node.children.includes('② 对应工作区未就绪。工作区列表不可用。')))
})
