/**
 * Label/control rows and the toggle switch, shared by both settings pages.
 *
 * `global-config.tsx` (machine-wide) and `rag-config.tsx` (per base) are separate
 * pages with separate data, but they answer questions of the same shape — a label
 * with a hint on the left, one control on the right — so the row and the switch
 * were written twice and then drifted.
 *
 * Only the parts that were byte-identical are here. Each page's `Section` is NOT
 * shared: the machine-wide page draws its sections as bordered cards and the
 * per-base page draws them as plain groups, and folding those into one component
 * would force a layout change in one of them for no reason.
 *
 * @module @local/dsh-project-knowledge/client/form-controls
 */

import type { ReactNode } from 'react'
import { C } from './theme.js'

/** One labelled setting: text on the left, control on the right. */
export function FieldRow(props: { label: string; hint?: string; children: ReactNode }): JSX.Element {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, color: C.text }}>{props.label}</div>
        {props.hint !== undefined && <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.5, marginTop: 2 }}>{props.hint}</div>}
      </div>
      <div style={{ flexShrink: 0 }}>{props.children}</div>
    </div>
  )
}

/**
 * An accessible on/off switch.
 *
 * A real `<button role="switch">` rather than a styled checkbox: the label and
 * hint sit beside it in a flex row, and this is what exposes the current state to
 * a screen reader.
 */
export function Switch(props: { checked: boolean; onChange: (next: boolean) => void }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
      style={{
        width: 40,
        height: 22,
        borderRadius: 11,
        border: 'none',
        cursor: 'pointer',
        padding: 0,
        background: props.checked ? C.accent : C.border,
        position: 'relative',
        transition: 'background 120ms',
      }}
    >
      <span style={{
        position: 'absolute',
        top: 2,
        left: props.checked ? 20 : 2,
        width: 18,
        height: 18,
        borderRadius: 9,
        background: '#fff',
        transition: 'left 120ms',
      }} />
    </button>
  )
}
