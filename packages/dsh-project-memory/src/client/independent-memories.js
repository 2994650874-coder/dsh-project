import React from 'react'
import { AnchoredMenu, PanelDrawer } from './dialogs.js'
import { Btn, sourceLabel } from './primitives.js'
import { CATEGORY_LABEL } from './presentation.js'
import { overviewCard, styles } from './styles.js'
import { FavoriteStar } from './favorites.js'

const h = React.createElement
const originLabels = { agent: '主动记忆', extraction: '自动整理' }
const row = { display: 'flex', gap: 8, alignItems: 'flex-start', justifyContent: 'space-between' }
const noFavorites = []
const cardStyle = { ...overviewCard, minHeight: 202.5, padding: '16px 18px', gap: 6 }
const previewStyle = { ...styles.ghostButton, ...styles.content, display: 'block', boxSizing: 'border-box',
  width: '100%', minWidth: 0, padding: 0, textAlign: 'left', alignSelf: 'start',
  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

export function IndependentMemories({ memories, onOpen, onEdit, onDelete, More, onToggleRecall,
  favorites = noFavorites, onOpenFavorite, onRemoveFavorite }) {
  const [menu, setMenu] = React.useState(null)
  const [busy, setBusy] = React.useState(null)
  if (!memories.length && !favorites.length) return null
  const closeMenu = () => setMenu(null)
  async function toggle(memory, enabled) {
    setBusy(memory.id)
    try { await onToggleRecall(memory.id, enabled) } finally { setBusy(null) }
  }
  return h('section', { 'aria-label': '独立记忆', style: { display: 'grid', gap: 12, marginTop: 8 } },
    h('h3', { style: styles.title }, '独立记忆'),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, min(100%, 315px))', gap: 12 } },
      memories.map(memory => {
        const [category] = CATEGORY_LABEL[memory.category] ?? CATEGORY_LABEL.general
        const heading = memory.content.split('\n', 1)[0]
        const title = (/^[a-z0-9_-]+$/i.test(memory.factKey) ? heading.replace(/^[-*#]+\s*/u, '') : memory.factKey) || category
        const attributes = [category, '第 ' + memory.version + ' 版', originLabels[memory.writeOrigin]].filter(Boolean)
        const enabled = memory.enabled !== false
        const open = menu?.id === memory.id
        const entries = [
          { key: 'edit', label: '编辑', onSelect: () => onEdit(memory) },
          { key: 'delete', label: '删除', danger: true, onSelect: () => onDelete(memory) },
        ]
        const moreLabel = title + '的更多操作'
        return h('article', { key: memory.id, style: cardStyle },
          h('header', { style: styles.cardRow },
            h('button', { type: 'button', onClick: () => onOpen(memory), title,
              style: { ...styles.ghostButton, ...styles.title, color: 'var(--dsw-alias-label-primary)', minWidth: 0, flexShrink: 1,
                padding: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, title),
            More ? h(More, { label: moreLabel, entries }) : h('button', {
              type: 'button', className: 'kb-iconbtn', title: moreLabel, 'aria-label': moreLabel, 'aria-expanded': open,
              style: { ...styles.ghostButton, flexShrink: 0, width: 30, height: 30, padding: 0, fontSize: 16 },
              onClick: event => setMenu(open ? null : { id: memory.id, anchor: event.currentTarget }),
            }, '⋮'),
            !More && open && h(AnchoredMenu, { anchor: menu.anchor, onClose: closeMenu }, entries.map(item =>
              h(Btn, { key: item.key, variant: item.danger ? 'danger' : 'ghost',
                onClick: () => { closeMenu(); item.onSelect() } }, item.label))),
          ),
          h('button', { type: 'button', 'aria-label': '查看记忆详情：' + title,
            style: previewStyle, onClick: () => onOpen(memory) }, memory.content),
          h('footer', { style: { ...styles.meta, display: 'grid', gap: 7, marginTop: 'auto', minWidth: 0,
            borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 10 } },
            h('div', { style: { ...styles.cardRow, flexWrap: 'wrap', gap: '4px 10px' } },
              h('span', { style: { overflowWrap: 'anywhere' } }, attributes.join(' · ')),
              h('button', { type: 'button', role: 'switch', 'aria-checked': enabled, 'aria-label': '参与记忆召回',
                title: '切换这条记忆是否参与召回', disabled: busy !== null || !onToggleRecall,
                onClick: () => void toggle(memory, !enabled), className: 'kb-iconbtn',
                style: { ...styles.ghostButton, padding: '2px 4px', font: 'inherit', display: 'inline-flex',
                  alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                  color: enabled ? 'var(--dsw-alias-state-success-primary, #357048)' : styles.meta.color } },
                h('span', { 'aria-hidden': true, style: { width: 6, height: 6, borderRadius: '50%', background: 'currentColor' } }),
                enabled ? '已启用' : '未启用')),
            memory.sourceSession && h('div', { style: { overflowWrap: 'anywhere' } }, '来源 ' + sourceLabel(memory))),
        )
      }),
      favorites.map(favorite => {
        const open = menu?.id === favorite.id
        const label = favorite.title + '的收藏操作'
        const entries = [{ key: 'delete', label: '删除', danger: true, onSelect: () => onRemoveFavorite(favorite) }]
        return h('article', { key: 'favorite:' + favorite.id, style: { ...cardStyle, gridTemplateColumns: 'minmax(0, 1fr)' } },
          h('header', { style: styles.cardRow },
            h('button', { type: 'button', onClick: () => onOpenFavorite(favorite), title: favorite.title,
              style: { ...styles.ghostButton, ...styles.title, color: 'var(--dsw-alias-label-primary)', minWidth: 0,
                padding: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, favorite.title),
            More ? h(More, { label, entries }) : h('button', { type: 'button', 'aria-label': label, 'aria-expanded': open,
              className: 'kb-iconbtn', style: { ...styles.ghostButton, flexShrink: 0 },
              onClick: event => setMenu(open ? null : { id: favorite.id, anchor: event.currentTarget }) }, '⋮'),
            !More && open ? h(AnchoredMenu, { anchor: menu.anchor, onClose: closeMenu },
              h(Btn, { variant: 'danger', onClick: () => { closeMenu(); onRemoveFavorite(favorite) } }, '删除')) : null,
          ),
          h('button', { type: 'button', onClick: () => onOpenFavorite(favorite), title: favorite.preview,
            style: previewStyle }, favorite.preview),
          h('footer', { style: { ...styles.meta, ...styles.cardRow, marginTop: 'auto',
            borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 10 } },
            h('div', { style: { display: 'grid', gap: 5 } }, h('span', null, '收藏对话内容'), h('span', null, '不参与记忆')),
            h('button', { type: 'button', 'aria-label': '取消收藏', title: '取消收藏', className: 'kb-iconbtn',
              style: { ...styles.ghostButton, color: 'var(--dsw-alias-brand-primary, #a3663e)' },
              onClick: () => onRemoveFavorite(favorite) }, h(FavoriteStar, { filled: true })),
          ),
        )
      }),
    ),
  )
}

export function EditIndependentMemory({ memory, onClose, onSave }) {
  const inputId = React.useId()
  const [content, setContent] = React.useState(memory.content)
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
  return h(PanelDrawer, { title: '编辑记忆', floating: true, onClose: close },
    h('label', { htmlFor: inputId, style: styles.factKey }, '记忆正文'),
    h('textarea', { id: inputId, value: content, maxLength: 2400, disabled: busy, rows: 8,
      style: { ...styles.button, width: '100%', boxSizing: 'border-box', resize: 'vertical', font: 'inherit', cursor: 'text' },
      onChange: event => setContent(event.target.value) }),
    error && h('div', { role: 'alert', style: styles.error }, error),
    h('div', { style: { ...row, justifyContent: 'flex-end' } },
      h(Btn, { variant: 'ghost', onClick: close, disabled: busy }, '取消'),
      h(Btn, { onClick: () => void save(), disabled: busy || !content.trim() || content.trim() === memory.content }, busy ? '保存中…' : '保存'),
    ),
  )
}
