import React from 'react'
import { createPortal } from 'react-dom'
import { BASE, call } from './api.js'
import { styles } from './styles.js'

const h = React.createElement
const sessionFeeds = new Map()
const tooltipText = '项目功能：收藏回复'
const favoriteStyle = { ...styles.ghostButton, display: 'inline-grid', placeItems: 'center', width: 28, height: 28, padding: 0 }

export function FavoriteStar({ filled }) {
  return h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': true },
    h('path', { d: 'M12 2.8 14.8 8.7 21.2 9.5 16.55 14.05 17.65 20.45 12 17.4 6.35 20.45 7.45 14.05 2.8 9.5 9.2 8.7Z',
      fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.55, strokeLinejoin: 'round' }))
}

export function notifyFavoriteChange(value) {
  const feed = sessionFeeds.get(value.sessionId)
  if (!feed?.state?.projectId || value.projectId !== feed.state.projectId || !value.messageId) return
  const messageIds = new Set(feed.state.messageIds)
  if (value.saved) messageIds.add(value.messageId)
  else messageIds.delete(value.messageId)
  feed.update({ ...feed.state, messageIds: [...messageIds] })
}

function subscribeSession(sessionId, listener) {
  let feed = sessionFeeds.get(sessionId)
  if (!feed) {
    const listeners = new Set()
    const source = new EventSource(BASE + '/favorites/session-feed?' + new URLSearchParams({ sessionId }))
    feed = { state: null, listeners, source, update(state) {
      feed.state = state
      for (const notify of listeners) notify(state)
    } }
    source.onmessage = event => feed.update(JSON.parse(event.data))
    source.onerror = () => feed.update(null)
    sessionFeeds.set(sessionId, feed)
  }
  feed.listeners.add(listener)
  listener(feed.state)
  return () => {
    feed.listeners.delete(listener)
    if (!feed.listeners.size) {
      feed.source.close()
      sessionFeeds.delete(sessionId)
    }
  }
}

export function FavoriteReplyAction({ sessionId, messageId }) {
  const [state, setState] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [anchor, setAnchor] = React.useState(null)
  const tipId = React.useId()
  React.useEffect(() => {
    setState(null)
    setError('')
    if (sessionId && typeof EventSource === 'function') return subscribeSession(sessionId, setState)
  }, [sessionId])
  React.useEffect(() => {
    if (!anchor) return
    const hide = () => setAnchor(null)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide) }
  }, [anchor])
  if (!state?.projectId) return null
  const saved = state.messageIds.includes(messageId)
  const label = saved ? '取消收藏回复' : '收藏回复'
  async function toggle() {
    setBusy(true)
    setError('')
    try {
      notifyFavoriteChange(await call('favorites/session', { sessionId, messageId, saved: !saved, projectId: state.projectId }))
    } catch (cause) {
      setError(String(cause.message ?? cause))
    } finally { setBusy(false) }
  }
  const showTip = event => {
    const box = event.currentTarget.getBoundingClientRect()
    setAnchor({ left: Math.min(window.innerWidth - 82, Math.max(82, box.left + box.width / 2)), top: box.bottom + 5 })
  }
  const hideTip = () => setAnchor(null)
  return h(React.Fragment, null,
    h('button', { type: 'button', 'aria-label': label, 'aria-pressed': saved, 'aria-describedby': anchor ? tipId : undefined,
      disabled: busy, className: 'pm-favorite-action', style: { ...favoriteStyle,
        color: saved ? 'var(--dsw-alias-brand-primary, #a3663e)' : undefined },
      onMouseEnter: showTip, onMouseLeave: hideTip, onFocus: showTip, onBlur: hideTip,
      onKeyDown: event => { if (event.key === 'Escape') hideTip() },
      onClick: () => void toggle() }, h(FavoriteStar, { filled: saved })),
    anchor ? createPortal(h('span', { id: tipId, role: 'tooltip', className: 'pm-favorite-tooltip', style: anchor }, tooltipText), document.body) : null,
    error ? h('span', { role: 'status', style: styles.error }, error) : null)
}
