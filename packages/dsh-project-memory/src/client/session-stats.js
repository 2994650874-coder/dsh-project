import React from 'react'
import { styles } from './styles.js'

const h = React.createElement
const formatNumber = new Intl.NumberFormat('zh-CN')
const formatPercent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

export function cacheHitRate(stats) {
  const totalInput = stats ? stats.uncachedTokens + stats.cacheReadTokens + stats.cacheWriteTokens : 0
  return totalInput > 0 ? formatPercent.format(stats.cacheReadTokens / totalInput) : '—'
}

function extractionUsageLines(stats) {
  return stats ? [
    '缓存明细覆盖 ' + stats.cacheSamples + ' / ' + stats.requests + ' 次请求',
    ...(stats.cacheSamples ? [
      '未缓存输入 ' + formatNumber.format(stats.uncachedTokens) + ' token',
      '缓存读取 ' + formatNumber.format(stats.cacheReadTokens) + ' token',
      ...(stats.cacheWriteTokens ? ['缓存写入 ' + formatNumber.format(stats.cacheWriteTokens) + ' token'] : []),
    ] : []),
    ...(stats.usageSamples ? ['输出 ' + formatNumber.format(stats.outputTokens) + ' token（覆盖 ' + stats.usageSamples + ' 次请求）'] : []),
  ] : ['尚无该范围的整理用量记录。']
}

export function BatchUsage({ stats }) {
  return h('section', { style: styles.card, 'aria-label': '本批整理用量' },
    h('strong', null, '整理缓存命中 ' + cacheHitRate(stats)),
    stats ? h('div', { style: styles.content }, '整理请求 ' + formatNumber.format(stats.requests) + ' 次（含重试）') : null,
    extractionUsageLines(stats).map(line => h('div', { key: line, style: styles.content }, line)),
  )
}

export function SessionStats({ stats, memoryCount }) {
  return h('div', { style: { ...styles.sessionStats, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 12 }, 'aria-label': '对话整理统计' },
    h(Stat, { label: '整理请求', value: stats ? formatNumber.format(stats.requests) : '—', title: '含失败和重试，从用量统计启用后累积。' }),
    h(Stat, { label: '已获得记忆', value: formatNumber.format(memoryCount), title: '该来源当前保留的记忆，更新版本不重复计数。' }),
    h(Stat, { label: '历史缓存命中率', value: cacheHitRate(stats), title: extractionUsageLines(stats).join('\n') }),
  )
}

function Stat({ label, value, title }) {
  return h('div', { style: styles.sessionStat, title, tabIndex: 0, 'aria-label': label + ' ' + value + '。' + title },
    h('strong', null, value), h('span', { style: styles.meta }, label),
  )
}
