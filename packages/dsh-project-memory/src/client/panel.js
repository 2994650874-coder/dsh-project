import React from 'react'
import { styles } from './styles.js'
import { BASE, call } from './api.js'
import { Btn } from './primitives.js'
import { MemoryCleanup } from './memory-cleanup.js'
import { EditIndependentMemory } from './independent-memories.js'
import { MemoryBrowser } from './browser.js'
import { exampleMemories, exampleCoreExtras } from './examples.js'
import { STATUS_LABEL } from './presentation.js'
import { MemoryDetail, PanelDrawer, RecallTest, BatchDetail } from './dialogs.js'
import { notifyFavoriteChange } from './favorites.js'

const h = React.createElement
const demoFavorite = { id: 'example-favorite-reply', title: '知识库子节点总结需求',
  preview: '先补悬空节点，再核对已有章节里的引用。这样可以先把断掉的路径接上。',
  turn: { number: 158, user: { seq: 2011, text: '我们先整理现有内容，还是先建立子节点？' },
    assistant: { seq: 2019, text: '先补悬空节点，再核对已有章节里的引用。这样可以先把断掉的路径接上。' } } }

function MemoryPanel({ projectId, projectName, onClose, appearance }) {
  const [memories, setMemories] = React.useState(null)
  const [coreMemories, setCoreMemories] = React.useState([])
  const [sessionStates, setSessionStates] = React.useState([])
  const [titles, setTitles] = React.useState({})
  const [titleRevision, setTitleRevision] = React.useState(0)
  const [drawer, setDrawer] = React.useState(null)
  const [confirmation, setConfirmation] = React.useState(null)
  const [confirmBusy, setConfirmBusy] = React.useState(false)
  const detailSeq = React.useRef(0)
  const [demoStates, setDemoStates] = React.useState([{ id: 'preview-04', archived: true }])
  const [removedDemos, setRemovedDemos] = React.useState([])
  const [demoResolutions, setDemoResolutions] = React.useState({})
  const [demoEdits, setDemoEdits] = React.useState({})
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [status, setStatus] = React.useState('')
  const request = React.useRef(0)
  const [showExamples, setShowExamples] = React.useState(false)
  const [favorites, setFavorites] = React.useState([])

  const refresh = React.useCallback(async () => {
    const id = ++request.current
    try {
      const data = await call(`projects/${encodeURIComponent(projectId)}/list${status ? '?status=' + status : ''}`)
      if (id !== request.current) return
      if (!Array.isArray(data.memories)) throw new Error('记忆服务没有返回记忆列表')
      setMemories(data.memories)
      setCoreMemories(Array.isArray(data.coreMemories) ? data.coreMemories : [])
      setSessionStates(Array.isArray(data.sessions) ? data.sessions : [])
      setFavorites(Array.isArray(data.favorites) ? data.favorites : [])
      setError('')
    } catch (cause) {
      if (id !== request.current) return
      setError(cause instanceof Error ? cause.message : String(cause))
      setMemories(previous => previous ?? [])
    }
  }, [projectId, status])

  React.useEffect(() => {
    setMemories(null)
    setCoreMemories([])
    void refresh()
    return () => { request.current += 1 }
  }, [refresh])

  React.useEffect(() => {
    if (!projectId || typeof EventSource !== 'function') return
    const source = new EventSource(BASE + '/projects/' + encodeURIComponent(projectId) + '/archive-feed')
    let timer
    source.onmessage = () => {
      if (timer !== undefined) return
      timer = window.setTimeout(() => { timer = undefined; void refresh() }, 120)
    }
    source.addEventListener('titles', () => setTitleRevision(value => value + 1))
    return () => { window.clearTimeout(timer); source.close() }
  }, [projectId, refresh])

  const titleIds = JSON.stringify(sessionStates.map(item => item.id).sort())
  React.useEffect(() => {
    if (!projectId) return
    let stop = false
    const ids = JSON.parse(titleIds)
    async function resolveTitles() {
      for (let index = 0; !stop && index < ids.length; index += 12) {
        const query = new URLSearchParams(ids.slice(index, index + 12).map(id => ['id', id]))
        try {
          const data = await call('projects/' + encodeURIComponent(projectId) + '/titles?' + query)
          if (!stop) setTitles(previous => ({ ...previous, ...data.titles }))
        } catch { /* Keep existing titles or show the source ID. */ }
      }
    }
    void resolveTitles()
    return () => { stop = true }
  }, [projectId, titleIds, titleRevision])

  const withTitle = memory => ({ ...memory, sourceTitle: memory.sourceTitle || titles[memory.sourceSession],
    conflicts: memory.conflicts?.map(item => ({ ...item, sourceTitle: item.sourceTitle || titles[item.sourceSession] })),
    conflictCase: memory.conflictCase ? { ...memory.conflictCase, choices: memory.conflictCase.choices.map(item => ({
      ...item, sourceTitle: item.sourceTitle || titles[item.sourceSession],
    })) } : undefined,
  })
  function closeDrawer() { detailSeq.current++; setDrawer(null) }
  function confirmAction(title, description, action) { setConfirmation({ title, description, action }) }
  async function runConfirmed() {
    setConfirmBusy(true)
    try { await confirmation.action(); setConfirmation(null) } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setConfirmBusy(false) }
  }
  async function retryExtraction(sessionId) {
    if (showExamples) {
      setDemoStates(previous => [...previous.filter(item => item.id !== sessionId),
        { ...previous.find(item => item.id === sessionId), id: sessionId, progress: 'queued' }])
      return
    }
    try {
      await call('projects/' + encodeURIComponent(projectId) + '/retry-extraction', { sessionId })
      await refresh()
      setNotice('已重新排队，将按原顺序继续整理。')
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
  }
  async function openBatch(sessionId, batch) {
    const id = ++detailSeq.current
    const record = { kind: 'batch', batch, loading: !showExamples }
    setDrawer(record)
    if (showExamples) {
      setDrawer({ ...record, detail: batch.detail })
      return
    }
    try {
      const detail = await call('projects/' + encodeURIComponent(projectId) + '/batch-detail?' + new URLSearchParams({ sessionId, batchId: batch.id }))
      if (id === detailSeq.current) setDrawer({ ...record, loading: false, detail })
    } catch (cause) {
      if (id === detailSeq.current) setDrawer({ ...record, loading: false, error: cause instanceof Error ? cause.message : String(cause) })
    }
  }

  async function openDetail(memory) {
    const id = ++detailSeq.current
    const record = { kind: 'detail', memory: withTitle(memory), loading: !showExamples }
    setDrawer(record)
    if (showExamples) return
    try {
      const detail = await read(memory.id)
      if (id === detailSeq.current) setDrawer({ ...record, loading: false, detail })
    } catch (cause) {
      if (id === detailSeq.current) setDrawer({ ...record, loading: false, error: cause instanceof Error ? cause.message : String(cause) })
    }
  }

  async function openFavorite(favorite) {
    const id = ++detailSeq.current
    const record = { kind: 'favorite', favorite, loading: !showExamples }
    if (showExamples) {
      setDrawer({ ...record, detail: { turns: [favorite.turn] } })
      return
    }
    setDrawer(record)
    try {
      const data = await call('projects/' + encodeURIComponent(projectId) + '/favorites?' + new URLSearchParams({ id: favorite.id }))
      if (id === detailSeq.current) setDrawer({ ...record, loading: false,
        detail: data.turn?.assistant?.text ? { turns: [data.turn] } : undefined,
        error: data.turn?.assistant?.text ? undefined : '原对话已移除或不在当前项目。收藏片段仍可查看。' })
    } catch (cause) {
      if (id === detailSeq.current) setDrawer({ ...record, loading: false, error: String(cause.message ?? cause) })
    }
  }

  async function removeFavorite(favorite) {
    if (showExamples) {
      setDemoEdits(previous => ({ ...previous, [favorite.id]: null }))
      return
    }
    try {
      const change = await call('projects/' + encodeURIComponent(projectId) + '/favorites', { id: favorite.id })
      notifyFavoriteChange(change)
      setFavorites(previous => previous.filter(item => item.id !== favorite.id))
      await refresh()
    } catch (cause) { setError(String(cause.message ?? cause)) }
  }

  async function changeSessionPolicy(sessionId, mode) {
    if (showExamples) {
      if (mode === 'remove') {
        setRemovedDemos(previous => [...previous, sessionId])
        setDemoStates(previous => previous.filter(item => item.id !== sessionId))
      } else setDemoStates(previous => [...previous.filter(item => item.id !== sessionId),
        { id: sessionId, archived: previous.find(item => item.id === sessionId)?.archived ?? false, mode }])
      return
    }
    try {
      await call('projects/' + encodeURIComponent(projectId) + '/session-policy', { sessionId, mode })
      const notices = { blocked: '已禁用这段对话的记忆功能。', normal: '已恢复这段对话的记忆功能。', remove: '已删除这段对话的记忆。' }
      setNotice(notices[mode] ?? '已更新该对话的记忆设置。')
      await refresh()
    } catch (error) {
      if (mode === 'remove') throw error
      setError(error instanceof Error ? error.message : String(error))
    }
  }

  const forget = async (memoryId) => {
    await call(`projects/${encodeURIComponent(projectId)}/forget`, { memoryId })
    setNotice('已遗忘该记忆，它将退出召回。')
    await refresh()
  }
  const archive = async (memoryId) => {
    await call(`projects/${encodeURIComponent(projectId)}/archive`, { memoryId })
    setNotice('已归档该记忆，它不再参与日常召回。')
    await refresh()
  }
  const read = async (memoryId) => {
    const data = await call(`projects/${encodeURIComponent(projectId)}/read?memoryId=${encodeURIComponent(memoryId)}`)
    return data.memory
  }

  async function resolveConflict(memoryId, conflict, choiceId) {
    if (showExamples) {
      const choice = conflict.choices.find(item => item.id === choiceId)
      setDemoResolutions(previous => ({ ...previous, [memoryId]: { choice, conflict,
        version: (previous[memoryId]?.version ?? exampleMemories.find(item => item.id === memoryId).version) + 1,
      } }))
      return
    }
    let result
    try {
      result = await call('projects/' + encodeURIComponent(projectId) + '/resolve-conflict', {
        memoryId, revision: conflict.revision, choiceId,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return
    }
    setNotice('已采用选定结论，当前为第 ' + result.version + ' 版。')
    await refresh()
  }

  function exampleWithResolution(memory) {
    const decided = demoResolutions[memory.id]
    const sourcePaused = demoStates.some(item => item.id === memory.sourceSession && (item.archived || item.mode === 'blocked'))
    if (decided) return { ...memory, sourcePaused, status: 'active', version: decided.version, content: decided.choice.content,
      sourceTitle: decided.choice.sourceTitle, sourceEventStart: decided.choice.sourceEventStart,
      conflictCase: { ...decided.conflict, selectedId: decided.choice.id } }
    return { ...memory, sourcePaused }
  }

  const visibleExamples = showExamples ? exampleMemories
    .filter(memory => demoEdits[memory.id] !== null && (memory.writeOrigin === 'agent' || !removedDemos.includes(memory.sourceSession)))
    .map(memory => ({ ...exampleWithResolution(memory), ...demoEdits[memory.id] })) : []

  async function saveIndependentMemory(content) {
    const { memory, preview } = drawer
    if (preview) {
      setDemoEdits(previous => ({ ...previous, [memory.id]: { ...previous[memory.id], content, version: memory.version + 1 } }))
    } else {
      await call('projects/' + encodeURIComponent(projectId) + '/edit', {
        memoryId: memory.id, version: memory.version, content,
      })
      setNotice('已保存记忆。')
    }
    closeDrawer()
    if (!preview) await refresh()
  }

  function deleteIndependentMemory(memory) {
    if (showExamples) {
      confirmAction('删除这条记忆', '将从示例中移除这条记忆。', () => {
        setDemoEdits(previous => ({ ...previous, [memory.id]: null }))
      })
      return
    }
    confirmAction('删除这条记忆', '删除后，这条记忆将从首页移除并停止参与召回。', () => forget(memory.id))
  }

  async function toggleRecall(memoryId, enabled) {
    if (showExamples) {
      setDemoEdits(previous => ({ ...previous, [memoryId]: { ...previous[memoryId], enabled } }))
      return
    }
    try {
      await call('projects/' + encodeURIComponent(projectId) + '/recall', { memoryId, enabled })
      setMemories(previous => previous?.map(memory => memory.id === memoryId ? { ...memory, enabled } : memory) ?? previous)
      await refresh()
    } catch (cause) { setError(String(cause.message ?? cause)) }
  }

  async function exportMemory() {
    try {
      const data = await call(`projects/${encodeURIComponent(projectId)}/export`)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const download = document.createElement('a')
      download.href = url
      download.download = 'project-memory-' + projectId + '.json'
      download.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) {
      setError(String(cause.message ?? cause))
    }
  }

  return h('div', { style: styles.page },
    projectId === ''
      ? h('div', { style: styles.empty }, '请从项目卡片打开记忆面板。项目记忆属于某个项目，没有独立的全机通道。')
      : h(React.Fragment, null,
        h('div', { style: styles.header },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
            h('h1', { style: styles.title }, '记忆库'),
            projectName ? h('span', { style: styles.owner, title: projectName },
              '归属：', h('strong', { style: { color: 'var(--dsw-alias-label-primary)', overflow: 'hidden', textOverflow: 'ellipsis' } }, projectName),
            ) : null,
          ),
          h('div', { style: { display: 'flex', gap: '8px', flexShrink: 0 } },
            h(Btn, { onClick: () => setShowExamples(value => !value) }, showExamples ? '返回真实记忆' : '预览示例'),
            showExamples ? null : h(Btn, { onClick: () => setDrawer({ kind: 'cleanup' }) }, '记忆清理'),
            showExamples ? null : h(Btn, { onClick: exportMemory }, '导出'),
            h(Btn, { variant: 'ghost', onClick: onClose }, '关闭'),
          ),
        ),
        error !== '' ? h('div', { style: styles.error }, error) : null,
        notice !== '' ? h('div', { style: styles.notice }, notice) : null,
        showExamples ? h('p', { style: styles.subtitle, role: 'status' }, '示例预览 · 数据仅用于展示') : null,
        h(MemoryBrowser, {
          key: showExamples ? 'examples' : 'real',
          projectId,
          memories: showExamples ? visibleExamples : memories?.map(withTitle) ?? null,
          sessionStates: showExamples ? demoStates : sessionStates.map(item => ({ ...item, title: titles[item.id] })),
          coreMemories: showExamples ? [
            ...visibleExamples.filter(memory => ['example-0', 'example-1', 'example-2'].includes(memory.id)),
            ...exampleCoreExtras,
          ].filter(memory => memory.writeOrigin === 'agent' || (!removedDemos.includes(memory.sourceSession) && !memory.sourcePaused && !demoStates.some(item => item.id === memory.sourceSession && (item.archived || item.mode === 'blocked')))) : coreMemories.filter(memory => !memory.sourcePaused).map(withTitle),
          removedExamples: removedDemos,
          onRetry: retryExtraction, onSessionAction: changeSessionPolicy, onConfirm: confirmAction, appearance, preview: showExamples,
          onOpen: openDetail, onOpenBatch: openBatch,
          onForget: id => confirmAction('遗忘这条记忆', '遗忘后，这条记忆将退出召回。', () => forget(id)),
          onEdit: memory => setDrawer({ kind: 'edit', memory, preview: showExamples }),
          onDelete: deleteIndependentMemory,
          favorites: showExamples ? (demoEdits[demoFavorite.id] === null ? [] : [demoFavorite]) : favorites,
          onOpenFavorite: openFavorite, onRemoveFavorite: removeFavorite,
          onArchive: archive, onToggleRecall: toggleRecall, onResolve: resolveConflict,
          recallTest: showExamples ? null : h(Btn, { onClick: () => setDrawer({ kind: 'recall' }), variant: 'ghost' }, '召回测试'),
          filter: showExamples ? null : h('select', {
            'aria-label': '记忆状态', value: status, onChange: event => setStatus(event.target.value), style: styles.button,
          }, [['', '当前记忆'], ...Object.entries(STATUS_LABEL)].map(([value, label]) => h('option', { key: value, value }, label))),
        }),
        drawer?.kind === 'cleanup' ? h(MemoryCleanup, { key: projectId, projectId, titles, onClose: closeDrawer, onChanged: refresh }) : null,
        drawer?.kind === 'recall' ? h(RecallTest, { projectId, onOpen: openDetail, onClose: closeDrawer, titles }) : null,
        drawer?.kind === 'batch' || drawer?.kind === 'favorite' ? h(BatchDetail, { record: drawer, onClose: closeDrawer }) : null,
        drawer?.kind === 'edit' ? h(EditIndependentMemory, { key: drawer.memory.id, memory: drawer.memory, onClose: closeDrawer,
          onSave: saveIndependentMemory,
        }) : null,
        drawer?.kind === 'detail' ? h(MemoryDetail, { record: drawer, onClose: closeDrawer, titles }) : null,
        confirmation ? h(PanelDrawer, { title: confirmation.title, confirm: true, onClose: () => { if (!confirmBusy) setConfirmation(null) } },
          h('p', { style: styles.subtitle }, confirmation.description),
          h('div', { style: styles.cardRow },
            h(Btn, { onClick: () => setConfirmation(null), disabled: confirmBusy }, '取消'),
            h(Btn, { onClick: () => void runConfirmed(), disabled: confirmBusy, variant: 'danger' }, '确认')),
        ) : null,
      ),
  )
}

export { MemoryPanel }
