const PILL_HEIGHT = 26

const styles = {
  page: {
    display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px', boxSizing: 'border-box',
    height: '100%', minHeight: 0, position: 'relative', overflow: 'hidden', color: 'var(--dsw-alias-label-primary)',
    background: 'var(--dsw-alias-bg-layer-1)', fontSize: '14px',
  },
  header: { flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' },
  title: { margin: 0, fontSize: '16px', fontWeight: 600, flexShrink: 0 },
  owner: {
    display: 'inline-flex', alignItems: 'center', minWidth: 0, maxWidth: 200, gap: 4,
    padding: '3px 10px', borderRadius: 10, border: '1px solid var(--dsw-alias-border-l2)',
    color: 'var(--dsw-alias-label-secondary)', fontSize: 12, whiteSpace: 'nowrap',
  },
  subtitle: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-secondary)' },
  button: {
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px',
    borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2)',
    background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
    fontSize: '13px', cursor: 'pointer',
  },
  ghostButton: {
    padding: '4px 8px', borderRadius: '6px', border: '1px solid transparent',
    background: 'transparent', color: 'var(--dsw-alias-label-secondary)',
    fontSize: '12px', cursor: 'pointer',
  },
  dangerButton: {
    padding: '4px 8px', borderRadius: '6px', border: '1px solid transparent',
    background: 'transparent', color: 'var(--dsw-alias-state-error-primary)',
    fontSize: '12px', cursor: 'pointer',
  },
  card: {
    border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '12px', padding: '14px',
    display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--dsw-alias-bg-layer-1)',
  },
  cardRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' },
  factKey: { fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-all' },
  meta: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' },
  content: { fontSize: '13px', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', wordBreak: 'break-all' },
  scope: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)', fontStyle: 'italic' },
  empty: {
    padding: '28px', textAlign: 'center', borderRadius: '12px',
    border: '1px solid var(--dsw-alias-border-l2)',
    color: 'var(--dsw-alias-label-secondary)', fontSize: '13px',
  },
  error: {
    padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--dsw-alias-state-error-primary)',
    color: 'var(--dsw-alias-state-error-primary)', fontSize: '13px',
  },
  notice: {
    padding: '8px 12px', borderRadius: '8px', color: 'var(--dsw-alias-state-success-primary)', fontSize: '12px',
  },
  browser: { display: 'flex', flex: 1, minHeight: 0, borderTop: '1px solid var(--dsw-alias-border-l2)' },
  sidebar: {
    '--pm-sidebar-row-gap': '6px',
    flexShrink: 0, maxWidth: '48%', minWidth: 0, minHeight: 0, overflowY: 'auto', boxSizing: 'border-box', display: 'grid', alignContent: 'start', gap: 'var(--pm-sidebar-row-gap)',
    padding: '14px 14px 14px 0', borderInlineEnd: '1px solid var(--dsw-alias-border-l2)',
  },
  timeline: { flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', display: 'grid', alignContent: 'start', gap: 14, padding: '14px 0 14px 14px' },
  timelineHeader: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  sessionStats: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, paddingBlock: 8 },
  sessionStat: { display: 'grid', textAlign: 'center', alignContent: 'start', gap: 4, fontVariantNumeric: 'tabular-nums' },
  timelineRows: { display: 'grid', gap: 8 },
  sessionMark: {
    display: 'inline-grid', placeItems: 'center', width: 30, height: 30, flexShrink: 0, borderRadius: 8,
    background: 'var(--dsw-alias-brand-primary, #a6683f)',
    color: '#fff', fontSize: 13, fontWeight: 700,
  },
  sidebarOverview: {
    display: 'grid', gap: 6, padding: 5, minWidth: 0,
    border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 10,
  },
  sessionButton: {
    display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 10px',
    textAlign: 'left', border: 0, borderRadius: 8,
    font: 'inherit', color: 'inherit', background: 'transparent', cursor: 'pointer',
  },
  cardLayout: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '5px 12px', alignItems: 'start' },
  pills: { display: 'grid', justifyItems: 'end', gap: 5 },
  cardSource: { display: 'flex', flexWrap: 'wrap', gap: '4px 10px', alignItems: 'center', minHeight: PILL_HEIGHT },
  cardStatus: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', minHeight: PILL_HEIGHT },
  pill: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
    width: '7.5em', height: PILL_HEIGHT, padding: '0 6px', lineHeight: '1.25',
    fontFamily: 'inherit', fontSize: 12, color: 'var(--dsw-alias-label-primary)',
    border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 999, cursor: 'pointer',
    background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'nowrap',
  },
  conflict: { display: 'grid', gap: 10, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 10 },
  conflictChoice: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 12, alignItems: 'center' },
  conflictSource: { border: '1px solid var(--dsw-alias-state-error-primary, #b94038)', borderRadius: 8, padding: '8px 10px' },
  dangerPill: { color: 'var(--dsw-alias-state-error-primary, #b94038)', background: 'color-mix(in srgb, currentColor 13%, var(--dsw-alias-bg-layer-1))' },
  drawerScrim: { position: 'absolute', inset: 0, display: 'flex', justifyContent: 'flex-end', zIndex: 30, background: '#0003' },
  drawer: { width: 'min(460px, 100%)', height: '100%', minWidth: 0, display: 'flex', flexDirection: 'column',
    background: 'var(--dsw-alias-bg-layer-1)', borderInlineStart: '1px solid var(--dsw-alias-border-l2)' },
  drawerBody: { flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', alignContent: 'start', gap: 12, padding: 16 },
}

const overviewCard = {
  ...styles.card,
  borderRadius: 15,
  boxShadow: '0 1px 2px #0001',
  minWidth: 0,
  boxSizing: 'border-box',
}
const coreContent = { ...styles.content, fontSize: 12, lineHeight: '22px', wordBreak: 'normal', overflowWrap: 'anywhere' }

export { coreContent, overviewCard, styles }
