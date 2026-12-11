import React from 'react'
import { coreContent, styles } from './styles.js'
import { sourceLabel } from './primitives.js'

const h = React.createElement

const dividedChoice = { ...styles.conflictChoice, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingBlock: 14 }
const dividedSource = { ...styles.meta, overflowWrap: 'anywhere' }

export function ConflictChoices({ choices, selectedId, divided = false, disputed, busy, onChoose }) {
  return h('div', { style: divided ? { display: 'grid' } : styles.conflict },
      choices.length ? choices.map(item => h('div', {
        key: item.id, style: divided ? dividedChoice : { ...(disputed ? styles.conflictSource : styles.card), ...styles.conflictChoice },
      },
        h('div', { style: { minWidth: 0 } },
          h('div', { style: divided ? dividedSource : { ...styles.subtitle, fontWeight: 600, overflowWrap: 'anywhere' } }, sourceLabel(item)),
          h('div', { style: divided ? coreContent : styles.content }, item.content),
        ),
        selectedId === item.id ? h('span', { style: styles.meta }, '当前采用') : onChoose ? h('button', {
          type: 'button', className: divided ? 'pm-conflict-action pm-conflict-action--core' : 'pm-conflict-action', disabled: busy || item.selectable === false,
          onClick: () => onChoose(item.id),
        }, item.selectable === false ? '来源已暂停' : '采用此结论') : null,
      )) : h('span', { style: styles.meta }, '这条旧记忆没有保存可列出的争议来源。'),
  )
}
