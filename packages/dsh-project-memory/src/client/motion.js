import React from 'react'
import { MemoryPanel } from './panel.js'

const h = React.createElement

const panelMotionCss = `
@keyframes pm-slide-in { from { opacity: 0; transform: translateX(-12px) } to { opacity: 1; transform: none } }
@keyframes pm-slide-out {
  from { opacity: 1; transform: none }
  60% { opacity: 1; transform: translateX(-14px) }
  to { opacity: 0; transform: translateX(-24px) }
}
.pm-panel-in { animation: pm-slide-in 0.24s ease-out }
.pm-core-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(230px, 42%)), 1fr)); gap: 16px }
.pm-core-wide { grid-column: 1 / -1 }
.pm-core-edit-heading { min-block-size: 32px }
.pm-core-edit {
  display: grid; place-items: center; flex: none; inline-size: 44px; block-size: 44px;
  margin-block: -6px; margin-inline-end: -8px; padding: 0; border: 0; border-radius: 8px;
  background: transparent; color: var(--dsw-alias-label-secondary, #674f3b); cursor: pointer;
}
.pm-core-edit:hover { color: var(--dsw-alias-label-primary, #25201b); background: var(--dsw-alias-interactive-bg-hover) }
.pm-core-edit:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, #4176e6); outline-offset: -4px }
.pm-assistant-tip { position: relative; }
.pm-assistant-tip [role="tooltip"] { position: absolute; display: none; inset-inline-end: 0; top: calc(100% + 6px);
  z-index: 20; width: min(340px, 60vw); padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px; background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary);
  box-shadow: 0 5px 16px #0003; pointer-events: none; font-size: 12px; line-height: 1.6; }
.pm-assistant-tip-above [role="tooltip"] { top: auto; bottom: calc(100% + 6px); }
.pm-assistant-tip:hover [role="tooltip"], .pm-assistant-tip-label:focus-visible + [role="tooltip"] { display: block }
.pm-session-select:focus-visible { box-shadow: inset 0 0 0 2px var(--dsw-alias-state-business-primary, #4176e6) }
.pm-session-row:hover { background: var(--kb-hover, color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 9%, transparent)) }
.pm-favorite-action { color: var(--dsw-alias-label-tertiary); }
.pm-favorite-action:not(:disabled):is(:hover, :focus-visible) { background: var(--dsw-alias-interactive-bg-hover); }
.pm-favorite-tooltip { position: fixed; z-index: 12000; transform: translateX(-50%); pointer-events: none;
  padding: 4px 7px; border-radius: var(--dsw-radius-sm, 5px); font-size: 12px; line-height: 1.35;
  white-space: nowrap; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-1); }
.pm-conflict-action {
  border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary, #25201b);
  padding: 4px 10px; min-height: 28px; font: inherit; font-size: 12px; white-space: nowrap;
  cursor: pointer; transition: background 0.15s ease, color 0.15s ease;
}
.pm-conflict-action:not(:disabled):is(:hover, :focus-visible) {
  color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #a6683f));
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.pm-conflict-action:focus-visible { outline: 2px solid currentColor; outline-offset: 2px }
.pm-conflict-action--core {
  font-size: 13px; font-weight: 600; margin-inline-end: -10px;
  color: var(--dsw-alias-brand-primary, #875333);
}
.pm-conflict-action:disabled { opacity: 0.5; cursor: default }
.pm-settings-number::-webkit-inner-spin-button, .pm-settings-number::-webkit-outer-spin-button {
  -webkit-appearance: none; margin: 0;
}
.pm-scroll::-webkit-scrollbar { width: 8px; height: 8px }
.pm-scroll::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l2, #c7ccd4); border-radius: 999px }
.pm-sash { position: relative; z-index: 6 }
.pm-sash::before { content: ''; position: absolute; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: 2px; background: transparent; transition: background 0.15s ease }
.pm-sash:hover::before, .pm-sash:focus-visible::before { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 45%, transparent) }
.pm-panel-out { animation: pm-slide-out 0.11s ease-in forwards; pointer-events: none }
@media (prefers-reduced-motion: reduce) {
  .pm-panel-in, .pm-panel-out { animation: none }
}
`
const EXIT_FALLBACK_MS = 220

function installPanelMotion() {
  if (typeof document === 'undefined' || document.getElementById('pm-panel-motion')) return
  const style = document.createElement('style')
  style.id = 'pm-panel-motion'
  style.textContent = panelMotionCss
  document.head.appendChild(style)
}

function AnimatedMemoryPanel({ onClose, ...props }) {
  const [closing, setClosing] = React.useState(false)
  const requested = React.useRef(false)
  const finished = React.useRef(false)
  const timer = React.useRef(null)

  function clearExitTimer() {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
  }

  function finish() {
    if (finished.current) return
    finished.current = true
    clearExitTimer()
    onClose()
  }

  function close() {
    if (requested.current) return
    requested.current = true
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      finish()
      return
    }
    setClosing(true)
    timer.current = window.setTimeout(finish, EXIT_FALLBACK_MS)
  }

  React.useEffect(() => clearExitTimer, [])

  return h('div', {
    className: closing ? 'pm-panel-out' : 'pm-panel-in',
    style: { position: 'relative', height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' },
    onAnimationEnd: closing ? event => {
      if (event.target === event.currentTarget && event.animationName === 'pm-slide-out') finish()
    } : undefined,
  }, h(MemoryPanel, { ...props, onClose: close }))
}

export { installPanelMotion, AnimatedMemoryPanel }
