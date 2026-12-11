import React from 'react'
import { call } from './api.js'
import { styles } from './styles.js'

const h = React.createElement
const standardColor = {
  ...styles.button, borderColor: 'transparent',
  background: 'var(--dsw-alias-brand-primary, #a6683f)', color: 'var(--dsw-alias-label-inverse, #fff)',
}
const resetButton = { ...styles.button, background: 'transparent' }
const sectionSpacing = 12
const footerActions = { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, paddingBlockStart: sectionSpacing, userSelect: 'none' }
const principle = '记忆插件按已配置的整理频率，通过 DSH 向生成模型发起后台整理请求（memory-extraction）。返回的摘要用作检索线索。需要引用准确原话或核实争议时，再按来源回查。'

export function MemoryAssistantSettings({ projectId }) {
  const [settings, setSettings] = React.useState(null)
  const [draft, setDraft] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [feedback, setFeedback] = React.useState(null)
  const inputId = React.useId()
  const endpoint = 'projects/' + encodeURIComponent(projectId) + '/assistant-settings'

  async function update(instruction) {
    setBusy(true)
    setFeedback(null)
    try {
      const data = await call(endpoint, instruction === undefined ? undefined : { instruction })
      setSettings(data)
      setDraft(data.instruction)
      if (instruction !== undefined) setFeedback({ text: '已保存' })
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : String(error) })
    } finally { setBusy(false) }
  }

  return h('div', { className: 'pm-core-wide', style: { position: 'relative' } },
    h('details', { style: styles.card,
      onToggle: event => { if (event.currentTarget.open && !settings && !busy) void update() },
    },
      h('summary', { style: { display: 'flex', alignItems: 'center', minBlockSize: 35, listStyle: 'none', cursor: 'pointer', paddingInlineEnd: 72, userSelect: 'none' } },
        h('h3', { style: { ...styles.title, lineHeight: '28px' } }, '记忆助手设置'),
      ),
      settings ? h('form', { style: { display: 'grid', marginBlockStart: sectionSpacing },
        onSubmit: event => {
          event.preventDefault()
          if (!busy && draft !== settings.instruction) void update(draft === settings.defaultInstruction ? '' : draft)
        },
      },
        h(RequestSection, { title: '提示词', rules: settings.sections?.prompt?.rules },
          !settings.sections && settings.fixedRules && h('p', { style: styles.content }, settings.fixedRules),
          h('label', { htmlFor: inputId, style: { ...styles.factKey, marginBlockStart: 12 } }, '项目整理侧重点'),
          h('textarea', { id: inputId, value: draft, maxLength: settings.maxLength, rows: 5,
            onChange: event => { setDraft(event.target.value); setFeedback(null) },
            style: { ...styles.button, width: '100%', boxSizing: 'border-box', cursor: 'text', resize: 'vertical', fontFamily: 'inherit' },
          }),
        ),
        h(RequestSection, { title: '上下文', organized: true, rules: settings.sections?.context?.rules }),
        h(RequestSection, { title: '正文', organized: true, rules: settings.sections?.body?.rules,
          detail: settings.responseRules?.length ? h(AssistantTip, { label: '详情', above: true, position: { marginInlineStart: 'auto' } },
            h('span', { style: { ...styles.factKey, display: 'block' } }, '返回格式'),
            settings.responseRules.map(rule => h('span', {
              key: rule, style: { display: 'block', marginBlockStart: 6, overflowWrap: 'anywhere' },
            }, rule)),
          ) : null,
        }),
        h('div', { style: footerActions },
          typeof settings.defaultInstruction === 'string' && h('button', {
            type: 'button', disabled: busy || draft === settings.defaultInstruction,
            style: resetButton,
            onClick: () => { setDraft(settings.defaultInstruction); setFeedback(null) },
          }, '重置'),
          h('button', { type: 'submit', disabled: busy || draft === settings.instruction,
            style: { ...standardColor, opacity: busy || draft === settings.instruction ? 0.55 : 1 } }, busy ? '保存中…' : '保存'),
        ),
      ) : busy ? h('p', { style: styles.subtitle }, '正在读取请求指令…')
        : feedback ? h('button', { type: 'button', style: styles.button, onClick: () => void update() }, '重新读取') : null,
      feedback && h('p', { style: feedback.error ? styles.error : styles.notice, role: feedback.error ? 'alert' : 'status' }, feedback.text),
    ),
    h(AssistantTip, { label: '原理', position: { position: 'absolute', insetBlockStart: 15, insetInlineEnd: 15 } }, principle),
  )
}

const ruleText = { ...styles.content, margin: 0, lineHeight: 1.65, overflowWrap: 'anywhere', wordBreak: 'normal' }

const sectionHeading = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }
const organizedTitle = { ...styles.title, inlineSize: '3em', textAlign: 'center' }
const organizedBadge = { ...styles.owner, maxWidth: 'none', padding: '2px 8px', fontSize: 11, borderRadius: 999 }

function AssistantTip({ label, position, above, children }) {
  const id = React.useId()
  return h('span', { className: above ? 'pm-assistant-tip pm-assistant-tip-above' : 'pm-assistant-tip', style: position },
    h('span', { className: 'pm-assistant-tip-label', tabIndex: 0, 'aria-describedby': id,
      style: { ...styles.button, background: 'transparent', minHeight: 30, boxSizing: 'border-box',
        fontSize: 14, lineHeight: 1.5, color: 'var(--dsw-alias-label-primary)', cursor: 'default', userSelect: 'none',
      } }, label),
    h('span', { id, role: 'tooltip' }, children),
  )
}

function RequestSection({ title, organized, rules, detail, children }) {
  return h('section', { 'aria-label': title, style: { display: 'grid', gap: 8, paddingBlockStart: organized ? 6 : 10, paddingBlockEnd: 10,
    borderBottom: '1px solid var(--dsw-alias-border-l2)' } },
    h('div', { style: organized ? { ...sectionHeading, marginBlockEnd: sectionSpacing } : sectionHeading },
      h('h4', { style: organized ? organizedTitle : styles.title }, title),
      organized && h('span', { style: organizedBadge }, '由 DSH 和插件组织'),
      detail,
    ),
    rules?.map(rule => h('p', { key: rule, style: ruleText }, rule)),
    children,
  )
}
