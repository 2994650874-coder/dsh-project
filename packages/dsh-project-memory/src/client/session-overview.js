import React from 'react'
import { styles } from './styles.js'
import { Btn } from './primitives.js'
import { turnRanges } from './turn-labels.js'

const h = React.createElement
const divider = '1px solid var(--dsw-alias-border-l2)'
const prose = { ...styles.content, lineHeight: 1.65, wordBreak: 'normal', overflowWrap: 'anywhere' }

function overviewLines(overview) {
  const parts = [...overview.matchAll(/(已完成|未完成|接续)[：:]/gu)]
  if (!parts.length || overview.slice(0, parts[0].index).trim()) return []
  return parts.map((part, index) => ({
    label: part[1],
    text: overview.slice(part.index + part[0].length, parts[index + 1]?.index).trim().replace(/[；;]$/u, ''),
  }))
}

export function SessionOverview({ overview, overviewTurns }) {
  const lines = overviewLines(overview)
  return h('section', { style: styles.card, 'aria-label': '会话概览' },
    h('h3', { style: styles.title }, '会话概览'),
    lines.length ? h('dl', { style: { margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '5px 14px' } },
      lines.map(({ label, text }, index) => h(React.Fragment, { key: index },
        h('dt', { style: { ...prose, fontWeight: 600 } }, label),
        h('dd', { style: { ...prose, margin: 0 } }, text))))
      : h('p', { style: { ...prose, margin: 0 } }, overview),
    overviewTurns?.length ? h('div', { style: { ...styles.meta, borderTop: divider, paddingTop: 8 } },
      '更新于回合 ' + turnRanges(overviewTurns)) : null,
  )
}

export function ExtractionPaused({ failure, failedBatchTurns, onRetry }) {
  const tone = 'var(--dsw-alias-brand-primary, #a3663e)'
  const title = (failedBatchTurns?.length ? '回合 ' + turnRanges(failedBatchTurns) + ' · ' : '') + '整理暂停'
  return h('section', { style: { ...styles.card, ...styles.cardRow, flexDirection: 'row', flexWrap: 'wrap',
    background: `color-mix(in srgb, ${tone} 8%, var(--dsw-alias-bg-layer-1))` }, 'aria-label': '整理暂停' },
    h('div', { style: { display: 'grid', gap: 5, minWidth: 0 } },
      h('strong', { style: { color: tone } }, title),
      h('p', { style: { ...prose, margin: 0 } }, (failure || '后台整理失败') + '。批次已保留。')),
    h(Btn, { onClick: onRetry }, '重试整理'),
  )
}
