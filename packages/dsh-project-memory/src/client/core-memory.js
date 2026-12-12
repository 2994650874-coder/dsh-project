import React from 'react'
import { coreContent, overviewCard, styles } from './styles.js'
import { Btn } from './primitives.js'
import { EditMemoryText } from './dialogs.js'
import { ConflictChoices } from './conflict-choices.js'
import { MemoryAssistantSettings } from './memory-assistant-settings.js'
import { batchTurnLabel } from './turn-labels.js'
import { cacheHitRate } from './session-stats.js'

const h = React.createElement
const sectionCard = { ...overviewCard, padding: 22, gap: 16 }
const decisionStatus = { ...styles.meta, display: 'inline-flex', alignItems: 'center', gap: 6,
  color: 'var(--dsw-alias-state-error-primary, #a63c2b)' }
const modules = [
  ['preference', 'preference', '协作偏好', '暂无协作偏好'],
  ['decision', 'direction', '项目方向', '暂无项目方向'],
  ['constraint', 'prohibition', '禁止行为', '暂无禁止行为'],
]

async function requestProjectInstructions(projectId, change, signal) {
  const endpoint = '/project-ui/instructions'
  const response = await fetch(change ? endpoint : endpoint + '?' + new URLSearchParams({ projectId }),
    change ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...change }), signal }
      : { signal })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '无法读取项目指令')
  return result
}

function useProjectInstructions(projectId, preview) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const active = React.useRef()
  const revision = React.useRef(0)
  React.useEffect(() => {
    if (!projectId || preview) return undefined
    const controller = new AbortController()
    active.current = controller
    const refresh = () => {
      const request = ++revision.current
      requestProjectInstructions(projectId, undefined, controller.signal)
        .then(value => { if (!controller.signal.aborted && request === revision.current) setData(value) })
        .catch(cause => { if (!controller.signal.aborted && request === revision.current) setError(cause.message) })
    }
    setData(null)
    setError('')
    refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [projectId, preview])
  async function save(change, showCardError = true) {
    const signal = active.current?.signal
    revision.current++
    setBusy(true)
    setError('')
    try {
      const result = await requestProjectInstructions(projectId, change, signal)
      revision.current++
      setData(current => ({ ...current, ...result }))
      return true
    } catch (cause) {
      if (!showCardError) throw cause
      if (!signal?.aborted) setError(cause.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { data, error, busy, save }
}

export function CoreMemory({ memories, onResolve, preview, projectId }) {
  const [busyId, setBusyId] = React.useState(null)
  const [expandedId, setExpandedId] = React.useState(null)
  const [editor, setEditor] = React.useState(null)
  const rules = useProjectInstructions(projectId, preview)
  const disputed = memories.filter(memory => memory.status === 'disputed' && memory.category !== 'checkpoint')
  async function choose(memory, choiceId) {
    setBusyId(memory.id)
    try { await onResolve(memory.id, memory.conflictCase, choiceId) } finally { setBusyId(null) }
  }
  return h('div', { className: 'pm-core-grid' },
    modules.map(([category, section, label, empty]) => {
      const current = memories.filter(memory => memory.category === category && memory.status === 'active')
      const fullWidth = category === 'preference'
      const value = rules.data?.sections?.[section] ?? ''
      const editable = !preview && rules.data !== null
      return h('section', { key: category, className: fullWidth ? 'pm-core-wide' : undefined,
        style: { ...sectionCard, minHeight: fullWidth ? 110 : 126 }, 'aria-label': label },
        h('div', { style: styles.cardRow, className: editable ? 'pm-core-edit-heading' : undefined },
          h('h3', { style: styles.title }, label),
          editable && h('button', {
            type: 'button', disabled: rules.busy, className: 'pm-core-edit', title: '编辑' + label, 'aria-label': '编辑' + label,
            onClick: () => setEditor({ section, label, value, projectId }),
          }, h('svg', {
            width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
            strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
          },
            h('path', { d: 'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h9m4 0h3' }),
            h('path', { d: 'M15 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-5 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z' }),
          ))),
        editable && h('p', { style: { ...coreContent, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, value || empty),
        editable && current.length > 0 && h('div', { style: styles.meta }, '整理候选'),
        current.length ? current.map(memory => h('div', { key: memory.id },
          h('div', { style: styles.cardRow },
            h('span', { style: { ...coreContent, maxInlineSize: fullWidth ? '44em' : '19em', textWrap: 'pretty' } }, memory.content),
            editable && !value.split('\n\n').includes(memory.content.trim()) && h(Btn, {
              disabled: rules.busy, onClick: () => void rules.save({ section, operation: 'append', instructions: memory.content }),
            }, '采纳为指令'),
            memory.conflictCase?.selectedId && h('button', { type: 'button', style: styles.pill,
              title: '重新选择争议结论', 'aria-expanded': expandedId === memory.id,
              onClick: () => setExpandedId(expandedId === memory.id ? null : memory.id),
            }, '已处理')),
          expandedId === memory.id && memory.conflictCase?.selectedId && h(ConflictChoices, {
            choices: memory.conflictCase.choices, selectedId: memory.conflictCase.selectedId,
            divided: true, disputed: false, busy: busyId !== null, onChoose: choiceId => void choose(memory, choiceId),
          })))
          : !editable && h('p', { style: { ...coreContent, margin: 0 } }, empty),
      )
    }),
    editor && editor.projectId === projectId && !preview && h(EditMemoryText, {
      key: editor.section, title: '编辑' + editor.label, label: editor.label,
      initialContent: editor.value, allowEmpty: true, onClose: () => setEditor(null),
      onSave: async instructions => {
        await rules.save({ section: editor.section, operation: 'replace', instructions, expected: editor.value }, false)
        setEditor(null)
      },
    }),
    rules.error && h('p', { role: 'alert', className: 'pm-core-wide', style: styles.subtitle }, rules.error),
    (rules.data?.legacyText || rules.data?.legacyFile) && h('details', { className: 'pm-core-wide', style: sectionCard },
      h('summary', null, '旧项目指令 · 待归类'),
      rules.data.legacyFile && h('p', null, rules.data.legacyFile),
      rules.data.legacyText && h('p', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, rules.data.legacyText)),
    !preview && memories.length === 0 ? h('p', { className: 'pm-core-wide', style: styles.subtitle }, '新的核心记忆会随对话整理出现在这里。') : null,
    disputed.length ? h('section', { className: 'pm-core-wide', style: sectionCard, 'aria-label': '冲突记忆' },
      h('header', { style: styles.cardRow },
        h('h3', { style: styles.title }, '冲突记忆'),
        h('span', { style: decisionStatus },
          h('span', { 'aria-hidden': true, style: { width: 6, height: 6, borderRadius: '50%', background: 'currentColor' } }),
          '待选择')),
      disputed.map(memory => h('div', { key: memory.id, style: { display: 'grid', gap: 10, minWidth: 0 } },
        h('h4', { style: { ...styles.subtitle, fontSize: 14, fontWeight: 500, color: 'var(--dsw-alias-label-primary)', overflowWrap: 'anywhere' } }, memory.factKey),
        memory.conflictReason && h('p', { style: { ...coreContent, margin: 0 } }, memory.conflictReason),
        h(ConflictChoices, { choices: memory.conflictCase?.choices ?? [], divided: true, disputed: true, busy: busyId !== null,
          onChoose: memory.conflictCase && onResolve ? choiceId => void choose(memory, choiceId) : undefined }),
      )),
    ) : null,
    projectId && !preview ? h(MemoryAssistantSettings, { key: projectId, projectId }) : null,
  )
}

export function SessionSummaries({ batches, onOpenBatch }) {
  let covered = 0
  let known = true
  return h('div', { style: styles.timelineRows, 'aria-label': '会话摘要时间线' },
    batches.map(batch => {
      if (typeof batch.summary === 'string') {
        const uncovered = []
        if (known && batch.turnNumbers?.length) {
          for (const number of batch.turnNumbers) {
            if (number > covered + 1) uncovered.push(covered + 1 === number - 1
              ? String(number - 1) : covered + 1 + '–' + (number - 1))
            covered = Math.max(covered, number)
          }
        } else {
          known = false
        }
        return h(React.Fragment, { key: batch.id },
          uncovered.length ? h('p', { style: styles.subtitle }, '回合 ' + uncovered.join('、') + ' · 暂无整理记录') : null,
          h('article', { style: styles.card },
            h('header', { style: styles.cardRow },
              h('strong', null, batchTurnLabel(batch)),
              h(Btn, { variant: 'ghost', onClick: () => onOpenBatch?.(batch) }, '详情'),
            ),
            h('div', { style: { ...styles.content, display: '-webkit-box', WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 2, overflow: 'hidden', blockSize: '3.1em', lineHeight: 1.55, wordBreak: 'normal',
              overflowWrap: 'anywhere' } }, batch.summary),
            h('footer', { style: { ...styles.meta, marginTop: 4 } },
              '整理缓存命中 ' + cacheHitRate(batch.extractionStats),
              batch.historical ? ' · 分支创建时的版本' : null),
          ),
        )
      }
      known = false
      const { turns } = batch
      const first = turns[0]
      const last = turns.at(-1)
      const range = first.number === last.number ? String(first.number) : first.number + '–' + last.number
      return h('details', { key: first.number, style: styles.card, open: true },
        h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, '回合 ' + range),
        turns.map(turn => h('div', { key: turn.number, style: { paddingBlock: 6 } },
          h('div', { style: styles.meta }, '回合 ' + turn.number + (turn.source ? ' · 来源 #' + turn.source : '')),
          h('div', { style: styles.content }, turn.summary),
        )),
      )
    }),
  )
}
