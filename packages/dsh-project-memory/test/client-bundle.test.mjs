import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

test('the shipped client is current and registers settings and the project-scoped panel', async () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../build-client.mjs', import.meta.url)), '--check'])
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const savedSettings = []
  let module
  runInNewContext(readFileSync(new URL('../' + manifest.exports['./client'], import.meta.url), 'utf8'), {
    EventTarget, CustomEvent,
    window: { __ModuleLoader__: { load(definition) { module = definition } } },
    fetch: async (url, options) => {
      assert.equal(url, '/project-memory/config')
      assert.equal(options.method, 'PUT')
      const { policy } = JSON.parse(options.body)
      savedSettings.push(policy)
      return { ok: true, json: async () => ({ policy }) }
    },
  })
  assert.equal(module.id, manifest.name)
  const project = { id: 'isolated-test-project', name: '测试项目' }
  const registrations = []
  let useState = initial => [initial, () => {}]
  const plugin = module.factory(name => {
    if (name === 'react-dom') return { createPortal: () => {} }
    assert.equal(name, 'react')
    return {
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
      useState: initial => useState(initial),
      useRef: current => ({ current }),
      useId: () => 'favorite-tooltip-test',
      useEffect: () => {},
      useCallback: callback => callback,
      createElement: (type, props, ...children) => ({ type, props, children }),
    }
  })
  plugin.apply({
    effect: register => register(),
    get: key => key === 'projectView' ? { get: () => project } : undefined,
    slots: {
      inject(name, register) { assert.ok(['project.settings', 'main', 'conversation.chat.assistant-actions'].includes(name)); return register() },
      register(options, render) { registrations.push({ options, render }); return () => {} },
    },
  })
  assert.equal(registrations.find(item => item.options.id === 'memory').render.name, 'MemorySettingsPanel')
  const favoriteSlot = registrations.find(item => item.options.id === 'project-favorite-reply')
  assert.equal(favoriteSlot.options.name, 'conversation.chat.assistant-actions')
  const favoriteAction = favoriteSlot.render({ ...favoriteSlot.options.inject('session-example'), messageId: 'answer-1' })
  assert.equal(favoriteAction.props.messageId, 'answer-1')
  assert.equal(favoriteAction.type(favoriteAction.props), null)
  let actionIndex = 0
  useState = () => [[{ projectId: 'p', messageIds: ['answer-1'] }, false, '', null][actionIndex++], () => {}]
  const favoriteButton = favoriteAction.type(favoriteAction.props).children[0]
  assert.equal(favoriteButton.props['aria-pressed'], true)
  assert.equal(favoriteButton.props.title, undefined)
  assert.equal(typeof favoriteButton.props.onMouseEnter, 'function')
  useState = initial => [initial, () => {}]
  const panel = registrations.find(item => item.options.key === 'project-memory').render()
  assert.equal(panel.props.projectId, project.id)
  assert.equal(panel.props.projectName, project.name)
  assert.equal(panel.props.appearance, undefined)

  function* nodes(node) {
    if (Array.isArray(node)) {
      for (const child of node) yield* nodes(child)
    } else if (node && typeof node === 'object') {
      yield node
      yield* nodes(node.children)
    }
  }
  const settings = registrations.find(item => item.options.id === 'memory').render
  const settingsState = [true, { autoRecall: false, recallLimit: 3, captureMode: 'turn', turnsPerBatch: 3, intervalMinutes: 5 }]
  function renderSettings() {
    let cursor = 0
    useState = initial => {
      const index = cursor++
      if (!(index in settingsState)) settingsState[index] = initial
      return [settingsState[index], value => {
        settingsState[index] = typeof value === 'function' ? value(settingsState[index]) : value
      }]
    }
    return [...nodes(settings())]
  }
  const byText = (tree, label) => tree.find(node => node.children.includes(label))
  let settingsTree = renderSettings()
  assert.ok(byText(settingsTree, '整理频率'))
  assert.equal(byText(settingsTree, '每轮自动召回条数上限'), undefined)
  settingsTree.find(node => node.props?.role === 'switch').props.onChange({ target: { checked: true } })
  settingsTree.find(node => node.type === 'select' && node.props.value === 'turn').props.onChange({ target: { value: 'interval' } })
  settingsTree = renderSettings()
  assert.ok(byText(settingsTree, '每轮自动召回条数上限'))
  assert.ok(byText(settingsTree, '整理间隔（分钟）'))
  assert.equal(byText(settingsTree, '整理频率'), undefined)
  await settingsTree.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.deepEqual(savedSettings, [{ autoRecall: true, recallLimit: 3, captureMode: 'interval', turnsPerBatch: 3, intervalMinutes: 5 }])
  assert.ok(byText(renderSettings(), '已保存。'))
  useState = initial => [initial, () => {}]

  const body = panel.type(panel.props).children[0]
  const browser = [...nodes(body.type(body.props))].find(node => node.type?.name === 'MemoryBrowser')
  assert.ok(browser)
  const panelState = []
  let panelCursor = 0
  function renderPanel() {
    panelCursor = 0
    useState = initial => {
      const index = panelCursor++
      if (!(index in panelState)) panelState[index] = initial
      return [panelState[index], value => {
        panelState[index] = typeof value === 'function' ? value(panelState[index]) : value
      }]
    }
    return [...nodes(body.type({ ...body.props, appearance: { RowMoreMenu } }))]
  }
  function previewCards(tree) {
    const view = tree.find(node => node.type?.name === 'MemoryBrowser')
    useState = initial => [initial, () => {}]
    const section = [...nodes(view.type(view.props))].find(node => node.type?.name === 'IndependentMemories')
    return [...nodes(section.type(section.props))]
  }
  const showPreview = renderPanel().find(node => node.children.includes('预览示例') && node.props?.onClick)
  showPreview.props.onClick()
  let cards = previewCards(renderPanel())
  const recallSwitch = cards.find(node => node.props?.role === 'switch' && node.children.includes('已启用'))
  assert.ok(recallSwitch)
  recallSwitch.props.onClick()
  cards = previewCards(renderPanel())
  assert.ok(cards.find(node => node.props?.role === 'switch' && !node.props['aria-checked']))
  const favoriteMenu = cards.find(node => node.type === RowMoreMenu && node.props.label.endsWith('的收藏操作'))
  assert.deepEqual(Array.from(favoriteMenu.props.entries, item => item.label), ['删除'])
  const favoriteCard = cards.find(node => node.type === 'article' && [...nodes(node)].includes(favoriteMenu))
  assert.equal(favoriteCard.props.style.gridTemplateColumns, 'minmax(0, 1fr)')
  const favoritePreview = [...nodes(favoriteCard)].find(node => node.type === 'button' && node.props?.title?.startsWith('先补悬空节点'))
  const { display, width, overflow, textOverflow } = favoritePreview.props.style
  assert.deepEqual({ display, width, overflow, textOverflow },
    { display: 'block', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis' })
  cards.find(node => node.type === 'button' && node.children.includes('知识库子节点总结需求')).props.onClick()
  assert.equal(renderPanel().find(node => node.type?.name === 'BatchDetail').props.record.kind, 'favorite')
  cards.find(node => node.props?.['aria-label'] === '取消收藏').props.onClick()
  cards = previewCards(renderPanel())
  assert.equal(cards.find(node => node.props?.['aria-label'] === '取消收藏'), undefined)
  const disabledSwitch = cards.find(node => node.props?.role === 'switch' && node.children.includes('未启用'))
  disabledSwitch.props.onClick()
  cards = previewCards(renderPanel())
  let cardMenu = cards.find(node => node.type === RowMoreMenu)
  assert.equal(cardMenu.props.label, '回归测试范围的更多操作')
  assert.deepEqual(Array.from(cardMenu.props.entries, entry => entry.label), ['编辑', '删除'])
  assert.equal(cards.find(node => node.type === 'article').props.style.minHeight, 202.5)
  assert.ok(cards.some(node => node.props?.style?.gridTemplateColumns === 'repeat(auto-fill, min(100%, 315px))'))
  const card = [...nodes(cards.find(node => node.type === 'article'))]
  const preview = card.find(node => node.props?.['aria-label'] === '查看记忆详情：回归测试范围')
  assert.equal(preview.props.style.whiteSpace, 'nowrap')
  assert.equal(preview.props.style.textOverflow, 'ellipsis')
  preview.props.onClick()
  const memoryDetail = renderPanel().find(node => node.type?.name === 'MemoryDetail')
  const detailRecord = { ...memoryDetail.props.record, detail: { version: 2, content: '当前记忆正文',
    versions: [{ version: 2, content: '当前记忆正文' }, { version: 1, content: '历史记忆正文' }] } }
  const details = [...nodes(memoryDetail.type({ ...memoryDetail.props, record: detailRecord }))]
  assert.equal(details.filter(node => node.children.includes('当前记忆正文')).length, 1)
  assert.ok(details.some(node => node.children.includes('第 2 版 · 当前版本')))
  assert.ok(details.some(node => node.children.includes('历史记忆正文')))
  const header = [...nodes(card.find(node => node.type === 'header'))]
  assert.ok(header.includes(cardMenu))
  const footer = [...nodes(card.find(node => node.type === 'footer'))]
  const attributes = footer.find(node => node.children.includes('操作流程 · 第 2 版 · 主动记忆'))
  assert.equal(attributes.props.onClick, undefined)
  assert.ok(footer.some(node => node.children.includes('已启用')))
  assert.ok(cards.some(node => node.children.includes('未启用')))
  assert.ok(footer.some(node => node.children.includes('来源 发布前最终确认 · #27')))
  cardMenu.props.entries[0].onSelect()
  const edit = renderPanel().find(node => node.type?.name === 'EditIndependentMemory')
  await edit.props.onSave('改后的示例正文')
  cards = previewCards(renderPanel())
  assert.ok(cards.some(node => node.children.includes('改后的示例正文')))
  cardMenu = cards.find(node => node.type === RowMoreMenu)
  cardMenu.props.entries[1].onSelect()
  renderPanel().find(node => node.children.includes('确认') && node.props?.onClick).props.onClick()
  await Promise.resolve()
  assert.equal(previewCards(renderPanel()).some(node => node.type === RowMoreMenu && node.props.label === '回归测试范围的更多操作'), false)

  const activeMemory = { id: 'a-record', version: 1, status: 'active', sourceSession: 'a' }
  const sealedMemory = { id: 'b-record', version: 1, status: 'active', sourceSession: 'b' }
  const activeSession = { id: 'a', title: 'A' }
  const sealedSession = { id: 'b', title: 'B', archived: true }
  const browserState = []
  const actions = []
  function RowMoreMenu() {}
  let cursor
  useState = initial => {
    const index = cursor++
    if (!(index in browserState)) browserState[index] = initial
    return [browserState[index], value => { browserState[index] = value }]
  }
  function render(sessionStates = [activeSession, sealedSession], overrides = {}) {
    cursor = 0
    return [...nodes(browser.type({ ...browser.props, memories: [activeMemory, sealedMemory], sessionStates,
      appearance: { RowMoreMenu }, onConfirm: (title, _description, run) => actions.push({ title, run }),
      onSessionAction: (id, mode) => actions.push({ id, mode }), ...overrides,
    }))]
  }
  const button = (tree, label) => tree.find(node => node.type === 'button' && [...nodes(node)].some(child => child.children.includes(label)))
  const session = (tree, title) => tree.find(node => node.props?.role === 'button' && node.props.title === title)
  const mark = (tree, title) => tree.find(node => node.props?.['aria-hidden'] === true && node.children[0] === title)?.props.style
  const recordIds = tree => tree.filter(node => node.type?.name === 'MemoryCard').map(node => node.props.memory.id)

  let tree = render()
  assert.equal(button(tree, '核心记忆').props['aria-pressed'], true)
  assert.equal(button(tree, '封存记忆').props['aria-pressed'], false)
  assert.match(mark(tree, 'A').background, /^#[0-9a-f]{6}$/)
  assert.equal(session(tree, 'B'), undefined)
  assert.deepEqual(recordIds(tree), [])
  assert.ok(tree.some(node => node.type?.name === 'CoreMemory' && node.props.memories.length === 0))
  const coreGroup = tree.find(node => node.props?.['aria-label'] === '搜索与核心记忆')
  assert.ok(button([...nodes(coreGroup)], '核心记忆'))
  assert.equal(button([...nodes(coreGroup)], '封存记忆'), undefined)
  assert.equal(button(tree, '查看封存记忆'), undefined)
  assert.ok(tree.some(node => node.children.includes('从对话中提取为持久化记忆')))
  assert.ok(tree.some(node => node.children.includes('封存记忆仅保存不参与召回')))
  const noProgress = render([{ ...activeSession, turnProgress: { summarized: 0 } }, sealedSession])
  assert.ok([...nodes(session(noProgress, 'A'))].every(node => !node.children.includes('已整理 0 轮')))
  const firstPending = render([{ ...activeSession, turnProgress: { summarized: 0, waiting: { turns: 1, target: 3 } } }, sealedSession])
  assert.ok([...nodes(session(firstPending, 'A'))].some(node => node.children.includes('待整理 1/3 轮')))
  const lockedOrigin = render([{ ...activeSession, locked: true, turnProgress: { summarized: 0 } }, sealedSession])
  const originRow = [...nodes(session(lockedOrigin, 'A'))]
  assert.ok(originRow.some(node => node.children.includes('已被下游对话锁定')))
  assert.ok(originRow.every(node => !node.children.some(content => typeof content === 'string' && content.includes('已整理 0 轮'))))
  const waitingTree = render([{ ...activeSession, turnProgress: { summarized: 6, waiting: { turns: 1, target: 2 } } }, sealedSession])
  const waitingRow = [...nodes(session(waitingTree, 'A'))]
  assert.ok(waitingRow.some(node => node.children.includes('已整理 6 轮')))
  const waitingNote = waitingRow.find(node => node.children.includes('待整理 1/2 轮'))
  assert.ok(waitingNote)
  assert.equal(waitingNote.props.style.background, undefined)
  const metadata = waitingRow.find(node => node.children.includes('已整理 6 轮'))
  const labels = waitingRow.find(node => node.children.includes(metadata))
  assert.ok(labels.children.includes(waitingNote), 'the wait text has its own row in the label grid')
  const branchTree = render([
    activeSession,
    { id: 'c', title: '子对话', parentId: 'a' },
    { id: 'd', title: '末尾分支', parentId: 'a' },
    { id: 'e', title: '下游分支', parentId: 'c' },
    { id: 'f', title: '母对话不可见', parentId: 'missing' },
  ])
  const branchRow = title => branchTree.find(node => node.props?.className?.includes('pm-session-row') && session([...nodes(node)], title))
  const elbow = title => [...nodes(branchRow(title))].find(node => node.props?.className === 'pm-branch-elbow')
  const branchNode = title => [...nodes(branchRow(title))].find(node => node.props?.className === 'pm-branch-node')
  assert.equal(elbow('A'), undefined)
  assert.equal(elbow('母对话不可见'), undefined)
  assert.equal(branchNode('母对话不可见'), undefined)
  assert.ok(branchNode('A'))
  for (const title of ['子对话', '下游分支']) {
    const { insetInlineStart, width } = branchNode(title).props.style
    assert.ok(insetInlineStart + width < 0, 'the branch node is outside the card')
  }
  assert.deepEqual(['A', '子对话', '下游分支'].map(title => branchRow(title).props.style.marginInlineStart), [14, 32, 50])
  assert.equal(elbow('末尾分支').props.style.borderEndStartRadius, 4)
  assert.equal(elbow('下游分支').props['aria-hidden'], true)
  assert.ok([...nodes(branchRow('下游分支'))].some(node => node.props?.style?.insetInlineStart === -44))
  const running = render([{ ...activeSession, progress: 'running', turnProgress: { summarized: 6 } }, sealedSession])
  assert.ok([...nodes(session(running, 'A'))].every(node => !node.children.includes('整理中')))
  const timed = render([{ ...activeSession, turnProgress: { summarized: 6, deadline: Date.now() + 60000 } }, sealedSession])
  assert.ok([...nodes(session(timed, 'A'))].some(node => node.children.some(content => typeof content === 'string' && content.endsWith(' 后整理'))))
  tree = render()
  session(tree, 'A').props.onKeyDown({ key: 'Enter', preventDefault() {} })
  tree = render()
  assert.deepEqual(recordIds(tree), ['a-record'])
  button(tree, '封存记忆').props.onClick()

  tree = render()
  assert.equal(button(tree, '封存记忆').props['aria-pressed'], true)
  assert.equal(session(tree, 'A'), undefined)
  assert.ok(session(tree, 'B'))
  assert.equal(mark(tree, 'B').filter, 'grayscale(1)')
  assert.deepEqual(recordIds(tree), ['b-record'])
  assert.equal(tree.find(node => node.type === 'footer'), undefined)
  session(tree, 'B').props.onKeyDown({ key: 'Enter', preventDefault() {} })
  tree = render()
  assert.equal(session(tree, 'B').props['aria-pressed'], true)
  assert.deepEqual(recordIds(tree), ['b-record'])
  button(tree, '核心记忆').props.onClick()
  tree = render([activeSession, { ...sealedSession, archived: false }])
  assert.ok(session(tree, 'B'))
  assert.equal(mark(tree, 'B').filter, undefined)
  assert.deepEqual(recordIds(tree), [])
  const menu = tree.find(node => node.type === RowMoreMenu && node.props.label === 'A的更多操作')
  const entries = Array.from(menu.props.entries)
  assert.deepEqual(entries.map(entry => entry.key), ['blocked', 'separator', 'remove'])
  assert.equal(entries[0].label, '禁用记忆功能')
  assert.equal(entries[0].danger, false)
  assert.equal(entries[2].danger, true)
  entries[2].onSelect()
  assert.equal(actions[0].title, '删除对话记忆')
  assert.equal(actions.length, 1)
  await actions[0].run()
  assert.deepEqual(actions[1], { id: 'a', mode: 'remove' })
  const disabledSession = { ...activeSession, mode: 'blocked' }
  tree = render([disabledSession, sealedSession])
  assert.equal(session(tree, 'A'), undefined)
  assert.deepEqual(recordIds(tree), [])
  button(tree, '封存记忆').props.onClick()
  tree = render([disabledSession, sealedSession])
  assert.deepEqual(recordIds(tree), ['a-record', 'b-record'])
  assert.equal(mark(tree, 'A').filter, 'grayscale(1)')
  assert.ok(tree.some(node => node.children.includes('已禁用记忆')))
  assert.ok(tree.some(node => node.children.includes('对话已归档')))
  const archivedMore = tree.find(node => node.type === 'button' && node.props?.title === '如需启用，请将对话移出归档。')
  assert.equal(archivedMore.props['aria-disabled'], true)
  assert.equal(tree.some(node => node.type === RowMoreMenu && node.props.label === 'B的更多操作'), false)
  const disabledMenu = tree.find(node => node.type === RowMoreMenu && node.props.label === 'A的更多操作')
  assert.equal(disabledMenu.props.entries[0].label, '启用记忆功能')
  disabledMenu.props.entries[0].onSelect()
  assert.deepEqual(actions[2], { id: 'a', mode: 'normal' })
  tree = render()
  assert.equal(session(tree, 'A'), undefined)
  assert.deepEqual(recordIds(tree), ['b-record'])
  button(tree, '核心记忆').props.onClick()
  assert.ok(session(render(), 'A'))
  button(tree, '封存记忆').props.onClick()
  tree = render([activeSession, { ...sealedSession, mode: 'blocked' }])
  assert.equal(tree.some(node => node.type === RowMoreMenu && node.props.label === 'B的更多操作'), false)
  tree = render([activeSession, { ...sealedSession, archived: false, mode: 'blocked' }])
  assert.equal(tree.find(node => node.type === RowMoreMenu && node.props.label === 'B的更多操作').props.entries[0].key, 'normal')
  button(tree, '核心记忆').props.onClick()
  const activeCore = { id: 'direction', category: 'decision', status: 'active', content: '现行方向', writeOrigin: 'extraction' }
  const disputeCore = { id: 'dispute', status: 'disputed', factKey: '模型选择',
    conflictCase: { choices: [{ id: 'one', content: '方案一' }, { id: 'two', content: '方案二' }] } }
  const openCore = memories => {
    const node = render(undefined, { coreMemories: memories, onResolve: (...args) => actions.push(args) })
      .find(item => item.type?.name === 'CoreMemory')
    cursor = 0
    return [...nodes(node.type(node.props))]
  }
  const ready = openCore([activeCore, disputeCore])
  assert.equal(ready.find(node => node.children.includes('现行方向')).props.style.fontSize, 12)
  assert.ok(ready.some(node => node.children.includes('待选择')))
  assert.ok(ready.every(node => !node.children.includes('自动整理')))
  for (const label of ['协作偏好', '项目方向', '禁止行为', '冲突记忆']) {
    assert.ok(ready.some(node => node.props?.['aria-label'] === label), label)
  }
  assert.equal(ready.find(node => node.props?.['aria-label'] === '协作偏好').props.className, 'pm-core-wide')
  assert.ok(!ready.some(node => node.props?.['aria-label'] === '当前进度'))
  assert.ok(ready.some(node => node.type?.name === 'MemoryAssistantSettings'))
  const choiceNode = ready.find(node => node.type?.name === 'ConflictChoices')
  assert.equal(choiceNode.props.choices.length, 2)
  assert.equal(choiceNode.props.divided, true)
  const conflictRows = [...nodes(choiceNode.type(choiceNode.props))]
  assert.equal(conflictRows.find(node => node.children.includes('方案一')).props.style.fontSize, 12)
  choiceNode.props.onChoose('two')
  assert.equal(actions.at(-1)[2], 'two')
  assert.equal(openCore([activeCore]).some(node => node.props?.['aria-label'] === '冲突记忆'), false)
  const settledCore = { ...activeCore, conflictCase: { choices: disputeCore.conflictCase.choices, selectedId: 'two' } }
  const settledTree = openCore([settledCore])
  assert.equal(settledTree.find(node => node.props?.title === '重新选择争议结论').props['aria-expanded'], false)
  settledTree.find(node => node.props?.title === '重新选择争议结论').props.onClick()
  const reopened = openCore([settledCore]).find(node => node.type?.name === 'ConflictChoices')
  assert.equal(reopened.props.selectedId, 'two')
  reopened.props.onChoose('one')
  assert.equal(actions.at(-1)[2], 'one')
  const sourceWithSummary = { ...activeSession, summaries: [{ turns: [{ number: 1, summary: '用户确认方向' }, { number: 2, summary: '用户提出待办' }] }] }
  tree = render([sourceWithSummary, sealedSession])
  session(tree, 'A').props.onKeyDown({ key: 'Enter', preventDefault() {} })
  tree = render([sourceWithSummary, sealedSession])
  assert.deepEqual(recordIds(tree), [])
  const timeline = tree.find(node => node.type?.name === 'SessionSummaries')
  assert.ok([...nodes(timeline.type(timeline.props))].some(node => node.children.includes('回合 1–2')))
  const refreshed = { ...activeSession, progress: 'failed', failedBatchTurns: [7, 8, 9],
    overview: '已完成：整理清单；未完成：完整回归；接续：先跑测试。', overviewTurns: [4, 5, 6],
    summaries: [{ id: 'new', turnNumbers: [4, 5, 6], summary: '已整理清单', extractionStats: {
      uncachedTokens: 70, cacheReadTokens: 30, cacheWriteTokens: 0,
    } }, { id: 'old', turnNumbers: [1, 2, 3], summary: '旧批次' }] }
  const updated = render([refreshed, sealedSession])
  const order = updated.filter(node => ['SessionStats', 'ExtractionPaused', 'SessionOverview', 'SessionSummaries'].includes(node.type?.name))
  assert.deepEqual(order.map(node => node.type.name), ['SessionStats', 'ExtractionPaused', 'SessionOverview', 'SessionSummaries'])
  const [, pause, overview, batches] = order
  assert.ok([...nodes(pause.type(pause.props))].some(node => node.children.includes('回合 7–9 · 整理暂停')))
  const overviewNodes = [...nodes(overview.type(overview.props))]
  assert.ok(overviewNodes.some(node => node.type === 'dt' && node.children.includes('未完成')))
  assert.ok(overviewNodes.some(node => node.children.includes('更新于回合 4–6')))
  const batchNodes = [...nodes(batches.type(batches.props))]
  for (const label of ['整理缓存命中 30%', '整理缓存命中 —']) {
    assert.ok(batchNodes.some(node => node.type === 'footer' && node.children.includes(label)))
  }
  assert.equal(batchNodes.filter(node => node.props?.style?.WebkitLineClamp === 2).length, 2)
})
