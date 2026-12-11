import React from 'react'
import { styles } from './styles.js'
import { Btn, sourceLabel } from './primitives.js'
import { memoryTime, formatMemoryTime } from './presentation.js'
import { InfoPill } from './primitives.js'
import { ConflictChoices } from './conflict-choices.js'
import { CATEGORY_LABEL, STATUS_LABEL, STATUS_HELP } from './presentation.js'

const h = React.createElement

function MemoryCard({ memory, onOpen, onForget, onArchive, onToggleRecall, onResolve, showSourceTime, preview }) {
  const [conflictOpen, setConflictOpen] = React.useState(false)
  const dispute = memory.status === 'disputed'
  const conflict = memory.conflictCase
  const choices = conflict?.choices ?? (dispute && memory.conflicts?.length ? [{ ...memory, id: 'current' }, ...memory.conflicts] : [])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  const [previewEnabled, setPreviewEnabled] = React.useState(memory.enabled !== false)
  const canToggle = memory.status === 'active' || memory.status === 'disputed'
  const enabled = canToggle && (preview ? previewEnabled : memory.enabled !== false)
  const pausedBySource = enabled && memory.sourcePaused
  const [category, categoryHelp] = Object.hasOwn(CATEGORY_LABEL, memory.category)
    ? CATEGORY_LABEL[memory.category] : CATEGORY_LABEL.general
  const title = /^[a-z0-9][a-z0-9_-]*$/i.test(memory.factKey)
    ? memory.content.replace(/^\s*(?:[-*#]+\s*)?/u, '').split('\n')[0].slice(0, 55) || category
    : memory.factKey

  const run = async (fn) => {
    setBusy(true)
    setError('')
    try { await fn() } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally { setBusy(false) }
  }

  return h('div', { style: styles.card },
    h('div', { style: styles.cardLayout },
      h('div', { style: { minWidth: 0, display: 'grid', gap: 8 } },
        h('button', {
          type: 'button', title: memory.factKey, onClick: () => onOpen(memory),
          style: { ...styles.factKey, border: 0, background: 'transparent', padding: 0, textAlign: 'start', cursor: 'pointer' },
        }, '▸ ' + title),
        memory.scope ? h('span', { style: styles.scope }, '适用范围：' + memory.scope) : null,
        h('div', { style: styles.content }, memory.content),
      ),
      h('div', { style: styles.pills },
        h('button', {
          type: 'button', role: 'switch', 'aria-label': '参与记忆召回', 'aria-checked': enabled,
          disabled: busy || !canToggle,
          title: pausedBySource ? '单条开关已启用，来源对话状态暂时阻止召回' : canToggle ? '切换此条记忆是否参与召回' : '归档或遗忘的记忆已退出召回',
          onClick: () => preview ? setPreviewEnabled(value => !value) : void run(() => onToggleRecall(memory.id, !enabled)),
          style: { ...styles.pill,
            ...(pausedBySource ? { color: 'var(--dsw-alias-label-secondary)' } : enabled ? { color: 'var(--dsw-alias-state-success-primary, #237a48)',
              background: 'color-mix(in srgb, currentColor 13%, var(--dsw-alias-bg-layer-1))' } : styles.dangerPill),
            cursor: canToggle ? 'pointer' : 'default',
          },
        }, pausedBySource ? '暂停召回' : enabled ? '已启用' : '未启用'),
        h(InfoPill, { label: '第 ' + memory.version + ' 版', help: '当前显示这条记忆的第 ' + memory.version + ' 个版本。打开详情可查看历史。' }),
        h(InfoPill, { label: category, help: categoryHelp }),
      ),
      h('div', { style: styles.cardSource },
        h('span', { style: { ...styles.meta, overflowWrap: 'anywhere', minWidth: 0 } }, showSourceTime && memoryTime(memory)
          ? formatMemoryTime(memoryTime(memory)) + (memory.sourceEventStart == null ? '' : ' · #' + memory.sourceEventStart)
          : memory.sourceSession
          ? '来源 ' + sourceLabel(memory) : ''),
        h('span', { style: { display: 'flex', gap: '6px', marginInlineStart: 'auto' } },
          !preview && (memory.status === 'active' || memory.status === 'disputed')
            ? h(Btn, { variant: 'ghost', disabled: busy, onClick: () => run(() => onArchive(memory.id)) }, '归档')
            : null,
          !preview && memory.status !== 'forgotten' ? h(Btn, { variant: 'danger', disabled: busy, onClick: () => run(() => onForget(memory.id)) }, '遗忘') : null,
        ),
      ),
      h('div', { style: styles.cardStatus },
        dispute || conflict?.selectedId ? h('button', {
          type: 'button', 'aria-expanded': conflictOpen, onClick: () => setConflictOpen(value => !value),
          title: dispute ? undefined : '点击可重新选择',
          style: { ...styles.pill, ...(dispute ? styles.dangerPill : {}) },
        }, dispute ? '有争议' : '已处理') : Object.hasOwn(STATUS_HELP, memory.status) ? h(InfoPill, {
          label: STATUS_LABEL[memory.status], help: STATUS_HELP[memory.status],
        }) : null,
      ),
    ),
    (dispute || conflict?.selectedId) && conflictOpen ? h(ConflictChoices, {
      choices, selectedId: conflict?.selectedId, disputed: dispute, busy,
      onChoose: conflict && (choiceId => void run(() => onResolve(memory.id, conflict, choiceId))),
    }) : null,
    error !== '' ? h('div', { style: styles.error }, error) : null,
  )
}

export { MemoryCard }
