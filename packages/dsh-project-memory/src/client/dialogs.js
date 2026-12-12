import React from 'react'
import { BatchUsage } from './session-stats.js'
import { createPortal } from 'react-dom'
import { styles } from './styles.js'
import { Btn, sourceLabel } from './primitives.js'
import { call } from './api.js'
import { batchTurnLabel } from './turn-labels.js'

const h = React.createElement

function AnchoredMenu({ anchor, onClose, children }) {
  const ref = React.useRef(null)
  React.useLayoutEffect(() => {
    const menu = ref.current
    const at = anchor.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, at.right - menu.offsetWidth))
    const top = at.bottom + menu.offsetHeight + 12 <= window.innerHeight ? at.bottom + 4 : Math.max(8, at.top - menu.offsetHeight - 4)
    Object.assign(menu.style, { left: left + 'px', top: top + 'px', visibility: 'visible' })
  }, [anchor, children])
  React.useLayoutEffect(() => { ref.current?.querySelector('button')?.focus() }, [anchor])
  React.useEffect(() => {
    const dismiss = event => { if (!anchor.contains(event.target) && !ref.current?.contains(event.target)) onClose() }
    const onKey = event => { if (event.key === 'Escape') { onClose(); anchor.focus() } }
    document.addEventListener('mousedown', dismiss)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', dismiss)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [anchor, onClose])
  return createPortal(h('div', { ref, style: { ...styles.card, position: 'fixed', zIndex: 1000, visibility: 'hidden',
    minWidth: 174, padding: 6, gap: 1, boxShadow: '0 4px 12px #0002' }, onClick: event => event.stopPropagation() }, children), document.body)
}

function PanelDrawer({ title, onClose, children, confirm, floating }) {
  const ref = React.useRef(null)
  React.useEffect(() => {
    const previous = document.activeElement
    ref.current?.querySelector('button')?.focus()
    return () => { if (previous?.isConnected) previous.focus?.() }
  }, [])
  function keys(event) {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return }
    if (event.key !== 'Tab') return
    const focusable = ref.current?.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]')
    if (!focusable?.length) return
    const first = focusable[0], last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return h('div', { style: confirm || floating ? { ...styles.drawerScrim, alignItems: 'center', justifyContent: 'center' } : styles.drawerScrim,
    onClick: event => { if (event.target === event.currentTarget) onClose() },
  }, h('section', { ref, role: 'dialog', 'aria-label': title, 'aria-modal': true, onKeyDown: keys,
    style: confirm ? { ...styles.card, width: 'min(380px, 90%)' } : floating ? { ...styles.drawer, width: 'min(760px, 90%)', height: 'auto', maxHeight: '85%', borderRadius: 12, overflow: 'hidden' } : styles.drawer,
  },
    h('div', { style: { ...styles.header, padding: confirm ? 0 : '12px 16px', borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
      h('h2', { style: styles.title }, title), h(Btn, { onClick: onClose, variant: 'ghost' }, '关闭')),
    h('div', { style: confirm ? { display: 'grid', gap: 12 } : styles.drawerBody }, children),
  ))
}

function EditMemoryText({ title, label, initialContent, maxLength, allowEmpty = false, onClose, onSave }) {
  const inputId = React.useId()
  const [content, setContent] = React.useState(initialContent)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const close = () => { if (!busy) onClose() }
  async function save() {
    setBusy(true)
    setError('')
    try { await onSave(content.trim()) } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setBusy(false)
    }
  }
  return h(PanelDrawer, { title, floating: true, onClose: close },
    h('label', { htmlFor: inputId, style: styles.factKey }, label),
    h('textarea', { id: inputId, value: content, maxLength, disabled: busy, rows: 8,
      style: { ...styles.button, width: '100%', boxSizing: 'border-box', resize: 'vertical', font: 'inherit', cursor: 'text' },
      onChange: event => setContent(event.target.value) }),
    error && h('div', { role: 'alert', style: styles.error }, error),
    h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
      h(Btn, { variant: 'ghost', onClick: close, disabled: busy }, '取消'),
      h(Btn, { onClick: () => void save(), disabled: busy || (!allowEmpty && !content.trim()) || content.trim() === initialContent }, busy ? '保存中…' : '保存'),
    ),
  )
}

function MemoryDetail({ record, titles, onClose }) {
  const detail = record.detail
  const currentVersion = detail?.version ?? record.memory.version
  const versions = (detail?.versions ?? []).filter(version => version.version !== currentVersion)
  const label = item => {
    let sourceRefs
    try { sourceRefs = JSON.parse(item.source_event_seqs ?? '[]') } catch {}
    return sourceLabel({ sourceSession: item.source_session, sourceTitle: titles[item.source_session]
      ?? (item.source_session === record.memory.sourceSession ? record.memory.sourceTitle : undefined),
      sourceEventStart: item.source_event_start, sourceRefs: Array.isArray(sourceRefs) ? sourceRefs : undefined })
  }
  return h(PanelDrawer, { title: '记忆详情', onClose },
    Number.isSafeInteger(currentVersion) ? h('strong', null, '第 ' + currentVersion + ' 版 · 当前版本') : null,
    h('div', { style: styles.content }, detail?.content ?? record.memory.content),
    detail?.source_session || record.memory.sourceSession ? h('div', { style: styles.meta },
      '来源 ' + (detail ? label(detail) : sourceLabel(record.memory))) : null,
    record.error ? h('div', { role: 'alert', style: styles.error }, record.error) : null,
    record.loading ? h('p', { style: styles.subtitle }, '正在读取版本和证据…') : null,
    versions.length ? h('strong', null, '历史版本') : null,
    versions.map(version => h('article', { key: version.version, style: styles.card },
      h('strong', null, '第 ' + version.version + ' 版'), h('div', { style: styles.content }, version.content),
      h('span', { style: styles.meta }, label(version)))),
    (detail?.evidence ?? []).map(evidence => h('article', { key: evidence.id, style: styles.card },
      h('strong', null, evidence.stance === 'oppose' ? '分歧证据' : '来源证据'),
      h('div', { style: styles.content }, evidence.content), h('span', { style: styles.meta }, label(evidence)))),
  )
}

function RecallTest({ projectId, onClose, onOpen, titles }) {
  const [query, setQuery] = React.useState('')
  const [result, setResult] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [recent, setRecent] = React.useState([])
  const seq = React.useRef(0)
  React.useEffect(() => () => { seq.current++ }, [])
  async function search(input) {
    const text = input.trim()
    if (!text) return
    const id = ++seq.current
    setQuery(text); setBusy(true); setResult(null); setError('')
    try {
      const data = await call('projects/' + encodeURIComponent(projectId) + '/search', { query: text })
      if (seq.current !== id) return
      setResult(data)
      setRecent(previous => [text, ...previous.filter(item => item !== text)].slice(0, 8))
    } catch (cause) {
      if (seq.current === id) setError(cause instanceof Error ? cause.message : String(cause))
    } finally { if (seq.current === id) setBusy(false) }
  }
  return h(PanelDrawer, { title: '召回测试', onClose },
    h('form', { style: styles.cardRow, onSubmit: event => { event.preventDefault(); void search(query) } },
      h('input', { value: query, maxLength: 2000, onChange: event => setQuery(event.target.value),
        'aria-label': '测试查询', placeholder: '输入一句话测试记忆召回', style: { ...styles.button, flex: 1, minWidth: 0, cursor: 'text' } }),
      h('button', { type: 'submit', style: styles.button, disabled: busy || !query.trim() }, busy ? '检索中…' : '检索')),
    recent.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4 } },
      recent.map(item => h(Btn, { key: item, variant: 'ghost', disabled: busy, onClick: () => void search(item) }, item))) : null,
    error ? h('p', { role: 'alert', style: styles.error }, error) : null,
    result ? h(React.Fragment, null,
      h('div', { style: styles.subtitle }, result.hits.length + ' 条命中 · ' + result.elapsedMs + ' 毫秒 · '
        + (result.semantic ? '已获得查询向量' : '关键词检索') + (result.ranked ? ' · 已重排' : '')),
      result.hits.length === 0 ? h('p', { style: styles.empty }, '没有命中可召回的记忆。') : null,
      result.hits.map(memory => h('article', { key: memory.id, style: styles.card },
        h('div', { style: styles.content }, memory.content),
        h('span', { style: styles.meta }, '来源 ' + sourceLabel({ ...memory, sourceTitle: titles[memory.sourceSession] })),
        h(Btn, { onClick: () => onOpen(memory), variant: 'ghost' }, '查看详情'),
      )),
    ) : null,
  )
}

function BatchDetail({ record, onClose }) {
  const { detail, batch } = record
  const favorite = record.kind === 'favorite'
  const labels = { preference: '协作偏好', decision: '项目方向', constraint: '禁止行为' }
  const outcomeText = { ...styles.content, wordBreak: 'normal', overflowWrap: 'anywhere' }
  const replacedPill = { ...styles.owner, display: 'inline-block', maxWidth: '100%', boxSizing: 'border-box',
    borderRadius: 999, whiteSpace: 'normal', overflowWrap: 'anywhere', color: styles.meta.color, marginInlineStart: 8 }
  const replaced = text => text && h('span', { style: replacedPill }, '被替换：' + text)
  const label = title => h('strong', null, title + '：')
  return h(PanelDrawer, { title: favorite ? record.favorite.title + ' · 收藏详情' : batchTurnLabel(batch) + ' · 整理详情', onClose, floating: true },
    favorite ? (!record.loading && !detail ? h('p', { style: styles.content }, record.favorite.preview) : null)
      : h('section', { style: styles.card }, h('strong', null, '批次摘要'), h('div', { style: styles.content }, batch.summary)),
    !favorite ? h(BatchUsage, { stats: detail?.extractionStats ?? batch.extractionStats }) : null,
    record.loading && h('p', { style: styles.subtitle }, '正在读取原话…'),
    record.error && h('p', { style: styles.error, role: 'alert' }, record.error),
    detail?.turns?.map((turn, index) => h('section', { key: turn.user.seq, style: styles.card },
      h('strong', null, Number.isSafeInteger(turn.number ?? batch.turnNumbers?.[index])
        ? '回合 ' + (turn.number ?? batch.turnNumbers[index]) : '已整理回合 ' + (batch.firstTurn + index)),
      [['用户', turn.user], ...(turn.additionalUsers ?? []).map(item => ['用户', item]), ['助手', turn.assistant]].map(([label, item]) => h('article', { key: item.seq },
        h('span', { style: styles.meta }, label + ' · #' + item.seq),
        h('div', { style: styles.content }, item.text ?? '原话暂不可用。'),
      )),
    )),
    !favorite && detail && !detail.inherited && h('section', { style: styles.card },
      h('strong', null, '处理结果'),
      ...['preference', 'decision', 'constraint'].map(category => {
        const outcomes = detail.outcomes.filter(item => item.category === category)
        return h('div', { key: category }, outcomes.length
          ? outcomes.map((item, index) => h('div', { key: index },
            index === 0 && label(labels[category]),
            h('span', { style: outcomeText }, item.status + ' · ' + item.content),
            replaced(item.replaced),
          ))
          : h(React.Fragment, null, label(labels[category]), h('span', { style: outcomeText }, '无改动')))
      }),
      h('div', null, label('会话级摘要'),
        h('span', { style: outcomeText }, detail.overview ?? '无改动'), replaced(detail.replacedOverview),
      ),
    ),
  )
}

export { AnchoredMenu, PanelDrawer, EditMemoryText, MemoryDetail, RecallTest, BatchDetail }
