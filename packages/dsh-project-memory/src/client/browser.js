import React from 'react'
import { styles } from './styles.js'
import { memoryTime, formatMemoryTime } from './presentation.js'
import { AnchoredMenu } from './dialogs.js'
import { IndependentMemories } from './independent-memories.js'
import { MemoryCard } from './card.js'
import { SessionStats } from './session-stats.js'
import { ExtractionPaused, SessionOverview } from './session-overview.js'
import { CoreMemory, SessionSummaries } from './core-memory.js'
import { avatarColor } from '../../../dsh-project-core/src/client/avatar-color.js'
import { exampleSessions } from './examples.js'
import { orderSessionTree } from './session-tree.js'

const h = React.createElement
const SEALED_VIEW = Symbol('sealed')
const coreMark = { title: '核心记忆' }
const sealedMark = { title: '封存记忆', archived: true }
const archiveHint = '如需启用，请将对话移出归档。'
const isSealed = group => Boolean(group?.archived || group?.mode === 'blocked')
const maxBranchIndent = 18
const branchGutter = 14
const branchNodeX = -8
const branchColor = 'color-mix(in srgb, var(--dsw-alias-label-secondary, #927e65) 52%, transparent)'
const branchStroke = '1px solid ' + branchColor
const branchRail = {
  position: 'absolute', pointerEvents: 'none', insetBlockStart: 'calc(-1 * var(--pm-sidebar-row-gap) - 1px)',
  insetBlockEnd: -1, borderInlineStart: branchStroke,
}

function branchLines({ continuing, hasNextSibling, hasChildren, depth }, indent) {
  if (!depth && !hasChildren) return null
  const parentX = branchNodeX - indent
  return h(React.Fragment, null,
    continuing.map(level => h('span', {
      key: level, 'aria-hidden': true,
      style: { ...branchRail, insetInlineStart: parentX - (depth - level) * indent },
    })),
    hasNextSibling ? h('span', { 'aria-hidden': true, style: { ...branchRail, insetInlineStart: parentX } }) : null,
    depth ? h('span', { className: 'pm-branch-elbow', 'aria-hidden': true, style: {
      ...branchRail, insetInlineStart: parentX, width: indent, boxSizing: 'border-box',
      insetBlockEnd: '50%', borderBlockEnd: branchStroke,
      ...(hasNextSibling ? { borderInlineStart: 0 } : { borderEndStartRadius: 4 }),
    } }) : null,
    hasChildren ? h('span', { 'aria-hidden': true, style: { ...branchRail, insetInlineStart: branchNodeX, insetBlockStart: '50%' } }) : null,
    h('span', { className: 'pm-branch-node', 'aria-hidden': true, style: {
      position: 'absolute', pointerEvents: 'none', insetInlineStart: branchNodeX - 2, insetBlockStart: 'calc(50% - 2px)',
      width: 5, height: 5, boxSizing: 'border-box', border: branchStroke, borderRadius: '50%',
      background: depth ? 'var(--dsw-alias-bg-layer-1)' : branchColor,
    } }),
  )
}

function waitingLabel(progress, now) {
  if (progress?.waiting) return '待整理 ' + progress.waiting.turns + '/' + progress.waiting.target + ' 轮'
  const seconds = Math.ceil((progress?.deadline - now) / 1000)
  if (!(seconds > 0)) return ''
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' 后整理'
}

function MemoryBrowser({ projectId, memories, coreMemories = [], sessionStates = [], removedExamples = [], onRetry, onSessionAction, onConfirm, onOpen, onForget, onEdit, onDelete, onArchive, onToggleRecall, onResolve, onOpenBatch, recallTest, filter, appearance, preview, favorites, onOpenFavorite, onRemoveFavorite }) {
  const [navWidth, setNavWidth] = React.useState(272)
  const stopDrag = React.useRef(null)
  const timeline = React.useRef(null)
  React.useEffect(() => () => stopDrag.current?.(), [])

  function onNavResizeStart(event) {
    if (event.button !== 0) return
    event.preventDefault()
    stopDrag.current?.()
    const startX = event.clientX
    const startWidth = navWidth
    const onMove = event => setNavWidth(Math.min(360, Math.max(220, startWidth + event.clientX - startX)))
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      stopDrag.current = null
    }
    stopDrag.current = onUp
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  const [selection, setSelection] = React.useState(null)
  const [query, setQuery] = React.useState('')
  const [openMenu, setOpenMenu] = React.useState(null)
  const [now, setNow] = React.useState(Date.now())
  const groups = new Map()
  if (preview) {
    for (const [id, example] of Object.entries(exampleSessions)) {
      if (!removedExamples.includes(id)) groups.set(id, { id, ...example, memories: [], recent: 0 })
    }
  }
  for (const session of sessionStates) {
    const group = groups.get(session.id) ?? { id: session.id, memories: [], recent: 0 }
    groups.set(session.id, { ...group, ...session })
  }
  for (const memory of memories ?? []) {
    if (memory.writeOrigin === 'agent') continue
    const id = memory.sourceSession || ''
    if (!groups.has(id)) groups.set(id, { id, memories: [], recent: 0 })
    const group = groups.get(id)
    group.memories.push(memory)
    group.recent = Math.max(group.recent, memoryTime(memory))
  }
  const selected = selection === SEALED_VIEW || groups.has(selection) ? selection : null
  const activeGroup = groups.get(selected)
  const showSealed = selected === SEALED_VIEW || isSealed(activeGroup)
  const showCore = selected === null
  const summaries = activeGroup?.summaries
  const coreIds = new Set(coreMemories.map(memory => memory.id))
  const independent = showCore ? (memories ?? []).filter(memory =>
    memory.status === 'active' && !memory.turnSummary && !coreIds.has(memory.id)
    && (memory.writeOrigin === 'agent' || (!memory.sourcePaused && !isSealed(groups.get(memory.sourceSession))))) : []
  const sealedRows = showSealed ? memories?.filter(memory => memory.writeOrigin !== 'agent' && isSealed(groups.get(memory.sourceSession))) ?? null : null
  const sessions = [...groups.values()].filter(group => isSealed(group) === showSealed)
    .sort((a, b) => Number(Boolean(b.progress || b.pending)) - Number(Boolean(a.progress || a.pending)) || b.recent - a.recent)
  const hasCountdown = sessions.some(group => group.turnProgress?.deadline > now)
  React.useEffect(() => {
    if (!hasCountdown) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasCountdown])
  const search = query.trim().toLowerCase()
  const visible = orderSessionTree(sessions.filter(group =>
    (group.id + ' ' + (group.title || (!group.id ? '未记录来源' : ''))).toLowerCase().includes(search)))
  const deepestBranch = visible.reduce((depth, group) => Math.max(depth, group.depth), 1)
  const branchIndent = Math.min(maxBranchIndent, (navWidth - 164) / deepestBranch)
  const rows = memories === null ? null : activeGroup
    ? [...activeGroup.memories].sort((a, b) => memoryTime(b) - memoryTime(a) || (b.sourceEventStart ?? 0) - (a.sourceEventStart ?? 0))
    : sealedRows

  function select(id) {
    setSelection(id)
    if (timeline.current) timeline.current.scrollTop = 0
  }

  function selectOverview(id) {
    if ((id === SEALED_VIEW) !== showSealed) setQuery('')
    select(id)
  }

  function sessionMark(group) {
    const letter = group.title?.trim().charAt(0) || '聊'
    const color = avatarColor(group.title || group.id || '未记录来源')
    return h('span', { style: { ...styles.sessionMark, background: color, filter: isSealed(group) ? 'grayscale(1)' : undefined }, 'aria-hidden': true }, letter)
  }

  function overviewButton(id, mark, description, active) {
    return h('button', {
      type: 'button', 'aria-pressed': active, className: 'pm-session-select',
      onClick: () => selectOverview(id),
      onMouseDown: event => { if (event.button === 0) event.preventDefault() },
      style: { ...styles.sessionButton, outline: 'none', fontWeight: active ? 600 : 400,
        background: active ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #a6683f) 10%, transparent)' : 'transparent',
      },
    }, sessionMark(mark), h('span', { style: { display: 'grid', gap: 3, minWidth: 0 } }, mark.title,
      h('span', { style: { ...styles.meta, fontWeight: 400 } }, description)))
  }

  function sessionContent(group, label, shortLabel) {
    const active = group.id === selected
    const status = [
      group.archived && '对话已归档', group.mode === 'blocked' && '已禁用记忆', group.mode === 'paused' && '已停止记录',
    ].filter(Boolean)
    const summarized = group.turnProgress?.summarized
    const progress = summarized > 0 ? '已整理 ' + summarized + ' 轮' : ''
    const wait = status.length ? '' : waitingLabel(group.turnProgress, now)
    const metadata = [group.locked && '已被下游对话锁定', group.branchFrom && '分支', ...status, !status.length && progress]
      .filter(Boolean).join(' · ')
    return h('div', {
      role: 'button', tabIndex: 0, title: label, 'aria-label': label, 'aria-pressed': active,
      className: 'pm-session-select',
      onMouseDown: event => { if (event.button === 0) event.preventDefault() },
      onKeyDown: event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        select(group.id)
      },
      style: { ...styles.sessionButton, opacity: isSealed(group) ? 0.65 : 1,
        padding: 0, minWidth: 0, flex: 1,
        outline: 'none',
      },
    },
      sessionMark(group),
      h('span', { style: { display: 'grid', gap: 3, minWidth: 0, overflowWrap: 'anywhere' } },
        h('span', { style: { fontWeight: active ? 600 : 400 } }, shortLabel ?? label),
        metadata ? h('span', { style: styles.meta }, metadata) : null,
        wait ? h('span', { style: { ...styles.meta, color: 'var(--dsw-alias-brand-primary, #8b5636)' } }, wait) : null,
      ),
    )
  }

  function sessionRow(group) {
    const title = group.title || group.id || '未记录来源'
    const shortTitle = group.title || (group.id.startsWith('session-') ? '对话 · ' + group.id.slice(-8) : title)
    const menuOpen = openMenu?.id === group.id
    const close = () => setOpenMenu(null)
    const entry = (label, mode) => ({ key: mode, label, danger: mode === 'remove',
      onSelect: () => {
        close()
        if (mode === 'remove') onConfirm('删除对话记忆',
          '将清除这段对话的已有记忆、移除列表条目，并停止整理这段对话的新消息。DSH 中的原对话会保留。',
          async () => {
            await onSessionAction(group.id, mode)
            if (selected === group.id) select(showSealed ? SEALED_VIEW : null)
          })
        else void onSessionAction(group.id, mode)
      },
    })
    const disabled = group.mode === 'blocked' || group.mode === 'paused'
    const entries = [
      entry(disabled ? '启用记忆功能' : '禁用记忆功能', disabled ? 'normal' : 'blocked'),
      ...(group.locked ? [] : [{ key: 'separator' }, entry('删除对话记忆', 'remove')]),
    ]
    const active = group.id === selected
    const rowStyle = appearance?.baseCard ?? { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid transparent' }
    const activeStyle = appearance?.baseCardActive ?? { background: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #a6683f) 10%, transparent)' }
    const More = appearance?.RowMoreMenu
    const moreStyle = { ...styles.ghostButton, width: 26, height: 26, padding: 0, fontSize: 16, flexShrink: 0,
      display: 'inline-flex', justifyContent: 'center', alignItems: 'center',
    }
    return h('div', {
      key: group.id, className: 'kb-row kb-card pm-session-row', onClick: () => select(group.id),
      style: { ...rowStyle, ...(active ? activeStyle : { background: undefined }), minWidth: 0, position: 'relative',
        marginInlineStart: branchGutter + group.depth * branchIndent },
    },
      branchLines(group, branchIndent),
      sessionContent(group, title, shortTitle),
      group.id && onSessionAction ? group.archived ? h('button', {
        type: 'button', 'aria-disabled': true, 'aria-label': title + '的更多操作。' + archiveHint, title: archiveHint,
        style: { ...moreStyle, opacity: 0.45, cursor: 'default' },
        onClick: event => event.stopPropagation(),
      }, '⋮') : More ? h(More, { label: title + '的更多操作', entries }) : h('button', { type: 'button',
        'aria-label': title + '的更多操作', 'aria-expanded': menuOpen, title: '更多操作',
        style: moreStyle,
        onClick: event => {
          event.stopPropagation()
          setOpenMenu(menuOpen ? null : { id: group.id, anchor: event.currentTarget })
        },
      }, '⋮') : null,
      !group.archived && !More && menuOpen ? h(AnchoredMenu, { anchor: openMenu.anchor, onClose: close }, entries.map(item =>
        item.label ? h('button', { type: 'button', key: item.key, onClick: item.onSelect,
          style: { ...(item.danger ? styles.dangerButton : styles.ghostButton), textAlign: 'left', width: '100%', padding: '7px 10px' },
        }, item.label) : h('div', { key: item.key, style: { borderTop: '1px solid var(--dsw-alias-border-l2)', margin: '4px 8px' } }),
      )) : null,
    )
  }

  return h('div', { style: styles.browser },
    h('nav', { className: 'pm-scroll', style: { ...styles.sidebar, width: navWidth }, 'aria-label': '来源对话' },
      h('div', { role: 'group', 'aria-label': '搜索与核心记忆', style: styles.sidebarOverview },
        h('input', {
          type: 'search', value: query, placeholder: '搜索对话标题或 ID', 'aria-label': '搜索来源对话',
          onChange: event => setQuery(event.target.value),
          style: { ...styles.button, minWidth: 0, width: '100%', boxSizing: 'border-box', cursor: 'text' },
        }),
        overviewButton(null, coreMark, '从对话中提取为持久化记忆', showCore),
      ),
      h('div', { style: styles.sidebarOverview },
        overviewButton(SEALED_VIEW, sealedMark, '封存记忆仅保存不参与召回', selected === SEALED_VIEW),
      ),
      visible.map(sessionRow),
      memories !== null && query.trim() && visible.length === 0
        ? h('p', { style: styles.subtitle }, '没有匹配的对话。') : null,
    ),
    h('div', {
      className: 'pm-sash', onMouseDown: onNavResizeStart, role: 'separator', tabIndex: 0,
      'aria-label': '调整对话栏宽度', 'aria-orientation': 'vertical',
      'aria-valuemin': 220, 'aria-valuemax': 360, 'aria-valuenow': navWidth,
      onKeyDown: event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        setNavWidth(value => Math.min(360, Math.max(220, value + (event.key === 'ArrowRight' ? 12 : -12))))
      },
      style: { width: 8, cursor: 'col-resize', flexShrink: 0, background: 'transparent', borderRight: '1px solid var(--dsw-alias-border-l2)' },
    }),
    h('section', { ref: timeline, className: 'pm-scroll', style: styles.timeline, 'aria-label': '记忆时间线' },
      h('header', { style: styles.timelineHeader },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
          sessionMark(activeGroup ?? (showSealed ? sealedMark : coreMark)),
          h('div', { style: { minWidth: 0 } },
            h('h2', { style: { ...styles.title, fontSize: showCore ? 21 : 16 } },
              activeGroup?.title || (activeGroup ? (activeGroup.id ? '对话记忆' : '未记录来源') : showSealed ? sealedMark.title : coreMark.title)),
            activeGroup?.id && !preview ? h('p', { style: { ...styles.subtitle, overflowWrap: 'anywhere' } }, activeGroup.id) : null,
          ),
        ),
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } }, recallTest, !showCore && filter),
      ),
      activeGroup && h(SessionStats, {
        stats: activeGroup.extractionStats, memoryCount: activeGroup.count ?? activeGroup.memories.filter(memory => memory.status !== 'forgotten').length,
      }),
      activeGroup?.progress === 'failed' && !showSealed && h(ExtractionPaused, {
        failure: activeGroup.failure, failedBatchTurns: activeGroup.failedBatchTurns, onRetry: () => onRetry(activeGroup.id),
      }),
      activeGroup?.overview && h(SessionOverview, { overview: activeGroup.overview, overviewTurns: activeGroup.overviewTurns }),
      rows === null || summaries ? null : h('div', { style: { display: 'flex', gap: 16, flexWrap: 'wrap', ...styles.subtitle } },
        !activeGroup && h('span', null, h('strong', null, rows.length), ' 条记忆'),
        h('span', null, h('strong', null, rows.filter(memory => memory.status === 'disputed').length), ' 条有争议'),
      ),
      showCore ? h(React.Fragment, null,
        h(CoreMemory, { projectId, memories: coreMemories, onResolve, preview }),
        h(IndependentMemories, { memories: independent, onOpen, onEdit, onDelete, onToggleRecall,
          favorites, onOpenFavorite, onRemoveFavorite, More: appearance?.RowMoreMenu }),
      )
        : summaries?.length ? h(SessionSummaries, { batches: summaries, onOpenBatch: batch => onOpenBatch?.(activeGroup.id, batch) }) : h('div', { style: styles.timelineRows }, rows === null ? h('div', { style: styles.empty }, '加载中…')
        : rows.length === 0 ? h('div', { style: styles.empty }, activeGroup?.pending || activeGroup?.progress === 'running' ? '正在整理这条对话。' : activeGroup?.progress === 'queued' ? '这条对话正在等待整理。' : activeGroup?.progress === 'retry' ? '后台整理等待重试。' : showSealed && !search ? '当前筛选下没有封存记忆。' : '当前筛选下没有记忆。')
          : rows.map(memory => h(MemoryCard, {
              key: memory.id + ':' + memory.version + ':' + memory.status, memory, onOpen, onForget, onArchive, onToggleRecall, onResolve,
              showSourceTime: activeGroup !== undefined, preview,
            }))),
    ),
  )
}

export { MemoryBrowser }
