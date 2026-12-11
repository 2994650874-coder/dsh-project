import React from 'react'
import { styles } from './styles.js'

const h = React.createElement

function Btn({ children, onClick, variant, disabled }) {
  const base = variant === 'danger' ? styles.dangerButton : variant === 'ghost' ? styles.ghostButton : styles.button
  return h('button', {
    type: 'button',
    disabled: disabled === true,
    onClick,
    style: disabled === true ? { ...base, opacity: 0.5, cursor: 'default' } : base,
  }, children)
}

const pillHelpStyle = {
  position: 'absolute', top: 'calc(100% + 5px)', right: 0, zIndex: 10,
  width: 'max-content', maxWidth: 'min(210px, 43vw)', padding: '8px 10px',
  border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8,
  color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-bg-layer-1)',
  boxShadow: '0 4px 12px #0002', fontSize: 12, lineHeight: 1.5, whiteSpace: 'normal', pointerEvents: 'none',
}

function InfoPill({ label, help }) {
  const id = React.useId()
  const [hovered, setHovered] = React.useState(false)
  const [focused, setFocused] = React.useState(false)
  const open = hovered || focused
  return h('span', {
    tabIndex: 0, 'aria-describedby': open ? id : undefined,
    style: { ...styles.pill, position: 'relative', cursor: 'default',
    },
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
    onFocus: event => setFocused(event.currentTarget.matches(':focus-visible')),
    onBlur: () => setFocused(false),
    onKeyDown: event => {
      if (event.key !== 'Escape') return
      setHovered(false)
      setFocused(false)
    },
  },
    h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label),
    open ? h('span', { id, role: 'tooltip', style: pillHelpStyle }, help) : null,
  )
}

function sourceLabel(source) {
  const seqs = (source.sourceRefs ?? []).map(ref => ref.seq)
  if (!seqs.length && Number.isSafeInteger(source.sourceEventStart)) seqs.push(source.sourceEventStart)
  const title = source.sourceTitle || source.sourceSession || '未记录来源对话'
  return title + (seqs.length ? ' · #' + seqs.join(', #') : '')
}

export { Btn, InfoPill, sourceLabel }
