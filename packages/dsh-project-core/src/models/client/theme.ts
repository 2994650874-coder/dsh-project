import type { CSSProperties } from 'react'

export const C = {
  text: 'var(--dsw-alias-label-primary)',
  muted: 'var(--dsw-alias-label-secondary)',
  border: 'var(--dsw-alias-border-l2)',
  surface: 'var(--dsw-alias-bg-layer-1)',
  surface2: 'var(--dsw-alias-bg-layer-2)',
  accent: 'var(--dsw-alias-brand-primary, #a6683f)',
  success: 'var(--dsw-alias-state-success-primary, #2b8645)',
  danger: 'var(--dsw-alias-state-error-primary, #bf4238)',
}

const button: CSSProperties = {
  border: '1px solid ' + C.border, borderRadius: 7, background: C.surface,
  color: C.text, font: 'inherit', padding: '5px 10px', cursor: 'pointer',
}

export const style = {
  button,
  ghostButton: button,
  iconOnlyButton: button,
  input: {
    border: '1px solid ' + C.border, color: C.text, background: C.surface,
    borderRadius: 7, padding: '6px 8px', font: 'inherit',
  },
  error: { padding: 8, borderRadius: 8, color: C.danger, background: C.surface2, overflowWrap: 'anywhere' },
  empty: { padding: 8, color: C.muted },
} satisfies Record<string, CSSProperties>
