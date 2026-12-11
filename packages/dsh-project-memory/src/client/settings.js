import React from 'react'
import { BASE, call } from './api.js'

const h = React.createElement

const layoutCss = `
  .pm-settings-body { container-type: inline-size; }
  .pm-settings-field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 234px); align-items: center; gap: 6px 16px; }
  .pm-settings-switch {
    appearance: none; margin: 0; flex: none; width: 36px; height: 20px; padding: 2px;
    border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; cursor: pointer;
    background: var(--dsw-alias-bg-layer-3, #d8d0c4);
  }
  .pm-settings-switch::before {
    content: ""; display: block; height: 14px; width: 14px; border-radius: 50%;
    background: var(--dsw-alias-label-inverse, #fff);
  }
  .pm-settings-switch:checked { background: var(--dsw-alias-brand-primary, #a6683f); }
  .pm-settings-switch:checked::before { transform: translateX(16px); }
  .pm-settings-switch:focus-visible, .pm-settings-field :is(select, input):focus-visible {
    outline: 2px solid var(--dsw-alias-brand-primary, #a6683f); outline-offset: 2px;
  }
  @container (max-width: 375px) { .pm-settings-field { grid-template-columns: minmax(0, 1fr); } }
`
const divider = '1px solid var(--dsw-alias-border-l2)'

const settingsStyles = {
  section: {
    border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '14px',
    background: 'var(--dsw-alias-bg-layer-2)', overflow: 'hidden', marginTop: '14px',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    width: '100%', padding: '14px 16px', border: 'none', background: 'transparent',
    cursor: 'pointer', font: 'inherit', textAlign: 'left',
    color: 'var(--dsw-alias-label-primary)',
  },
  title: { fontSize: '15px', fontWeight: 600 },
  arrow: { color: 'var(--dsw-alias-label-tertiary)', width: 12, height: 12 },
  body: { display: 'flex', flexDirection: 'column', gap: '12px', padding: '0 16px 14px' },
  group: { borderTop: divider, paddingTop: 12, display: 'grid', gap: 8 },
  recallRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cardTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
  hint: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.6 },
  label: { fontSize: '13px', color: 'var(--dsw-alias-label-primary)' },
  input: {
    border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '8px', padding: '7px 10px',
    fontSize: '13px', background: 'var(--dsw-alias-bg-layer-1)',
    color: 'var(--dsw-alias-label-primary)', width: '100%', boxSizing: 'border-box',
  },
  footer: { display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', borderTop: divider, paddingTop: 10 },
  save: {
    display: 'inline-flex', alignItems: 'center', gap: '5px', border: '1px solid transparent',
    borderRadius: '8px', padding: '6px 14px',
    background: 'var(--dsw-alias-brand-primary, #a6683f)',
    color: 'var(--dsw-alias-label-primary-foreground, #fff)', cursor: 'pointer',
    fontSize: '13px', fontWeight: 600, alignSelf: 'flex-start',
  },
  error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '12px' },
  saved: { color: 'var(--dsw-alias-state-success-primary)', fontSize: '12px' },
}

function MemorySettingsPanel() {
  const [open, setOpen] = React.useState(false)
  const [policy, setPolicy] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    if (!open || policy) return
    let live = true
    call('config').then(data => {
      if (!data.policy) throw new Error('重新加载 DSH 后可以使用这组设置。')
      if (live) { setPolicy(data.policy); setError('') }
    }).catch(cause => { if (live) setError(String(cause.message ?? cause)) })
    return () => { live = false }
  }, [open, policy])

  function change(key, value) {
    setPolicy(previous => ({ ...previous, [key]: value,
      ...(key === 'captureMode' && value === 'interval' && !Number.isSafeInteger(previous.intervalMinutes) ? { intervalMinutes: 5 } : {}),
    }))
    setSaved(false)
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(BASE + '/config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ policy }),
      })
      const data = await response.json()
      if (!response.ok || !data.policy) throw new Error(data.error || '记忆设置未保存')
      setPolicy(data.policy)
      setSaved(true)
    } catch (cause) {
      setError(String(cause.message ?? cause))
    } finally {
      setBusy(false)
    }
  }

  const numeric = (key, label, max) => h('label', { className: 'pm-settings-field' },
    h('span', { style: settingsStyles.label }, label),
    h('input', {
      type: 'number', min: 1, max, step: 1, required: true, className: 'pm-settings-number',
      style: { ...settingsStyles.input, appearance: 'textfield' },
      value: policy[key], onChange: event => change(key, event.target.value === '' ? '' : Number(event.target.value)),
    }),
  )

  return h('section', { style: settingsStyles.section },
    h('button', {
      type: 'button', onClick: () => setOpen(value => !value), 'aria-expanded': open, style: settingsStyles.header,
    },
      h('span', { style: settingsStyles.title }, '记忆库设置'),
      h('svg', { viewBox: '0 0 12 12', 'aria-hidden': true, style: settingsStyles.arrow },
        h('path', { d: open ? 'M3 4.5 6 7.5 9 4.5' : 'M4.5 3 7.5 6 4.5 9', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' })),
    ),
    open ? h('div', { className: 'pm-settings-body', style: settingsStyles.body },
      h('style', null, layoutCss),
      policy ? h('form', { style: { display: 'grid', gap: 12 }, onSubmit: save },
        h('section', { style: settingsStyles.group },
          h('label', { style: settingsStyles.recallRow },
            h('span', { style: settingsStyles.cardTitle }, '自动召回记忆'),
            h('input', { type: 'checkbox', role: 'switch', className: 'pm-settings-switch',
              checked: policy.autoRecall, onChange: event => change('autoRecall', event.target.checked) }),
          ),
          policy.autoRecall ? numeric('recallLimit', '每轮自动召回条数上限', 5) : null,
        ),
        h('section', { style: settingsStyles.group },
          h('h3', { style: settingsStyles.cardTitle }, '自动整理记忆'),
          h('label', { className: 'pm-settings-field' },
            h('span', { style: settingsStyles.label }, '整理方式'),
            h('select', {
              style: settingsStyles.input, value: policy.captureMode,
              onChange: event => change('captureMode', event.target.value),
            },
              h('option', { value: 'turn' }, '按轮次'),
              h('option', { value: 'interval' }, '按时间'),
            ),
          ),
          policy.captureMode === 'interval' ? numeric('intervalMinutes', '整理间隔（分钟）', 120) : h('label', { className: 'pm-settings-field' },
            h('span', { style: settingsStyles.label }, '整理频率'),
            h('select', { style: settingsStyles.input, value: policy.turnsPerBatch ?? 1,
              onChange: event => change('turnsPerBatch', Number(event.target.value)),
            },
              h('option', { value: 1 }, '每轮'),
              h('option', { value: 2 }, '每 2 轮'),
              h('option', { value: 3 }, '每 3 轮'),
            ),
          ),
          policy.captureMode === 'interval' ? h('p', { style: { ...settingsStyles.hint, margin: 0 } },
            '从该对话最早一轮待整理的完整问答开始计时。') : null,
        ),
        h('div', { style: settingsStyles.footer },
          saved ? h('span', { role: 'status', style: settingsStyles.saved }, '已保存。') : null,
          h('button', { type: 'submit', style: settingsStyles.save, disabled: busy }, busy ? '保存中…' : '保存'),
        ),
      ) : !error ? '正在读取设置…' : null,
      error ? h('div', { role: 'alert', style: settingsStyles.error }, error) : null,
    ) : null,
  )
}

export { MemorySettingsPanel }
