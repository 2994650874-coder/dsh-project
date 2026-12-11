import React from 'react'
import { call } from './api.js'
import { PanelDrawer } from './dialogs.js'
import { Btn } from './primitives.js'
import { styles } from './styles.js'

const h = React.createElement

export function MemoryCleanup({ projectId, titles, onClose, onChanged }) {
  const endpoint = 'projects/' + encodeURIComponent(projectId) + '/cleanup'
  const [scan, setScan] = React.useState(null)
  const [scanning, setScanning] = React.useState(true)
  const [cleaning, setCleaning] = React.useState(false)
  const [removed, setRemoved] = React.useState(null)
  const [error, setError] = React.useState('')

  const scanSessions = React.useCallback(async () => {
    setScanning(true)
    setScan(null)
    setError('')
    try { setScan(await call(endpoint)) }
    catch (cause) { setError(cause.message) }
    finally { setScanning(false) }
  }, [endpoint])

  React.useEffect(() => { void scanSessions() }, [scanSessions])

  async function clean() {
    const ids = scan.missing
    setCleaning(true)
    setError('')
    let count = 0
    let checked = 0
    try {
      for (; checked < ids.length; checked += 100) {
        const result = await call(endpoint, { sessionIds: ids.slice(checked, checked + 100) })
        count += result.removed.length
      }
      setRemoved({ count, kept: ids.length - count })
      setScan(null)
    } catch (cause) {
      setError(cause.message)
      setScan(null)
      if (count) setRemoved({ count, kept: null })
    } finally {
      if (count) await onChanged()
      setCleaning(false)
    }
  }

  return h(PanelDrawer, { title: '记忆清理', floating: true, onClose: () => { if (!cleaning) onClose() } },
    h('p', { style: styles.subtitle }, '自动核对会话记忆对应的本机 DSH 对话是否仍然存在。'),
    h('p', { style: styles.subtitle }, '对话已从本机移除时，可清理对应的会话记忆和列表记录。'),
    scanning && h('p', { style: styles.subtitle, role: 'status' }, '正在核对本机对话…'),
    error && h('div', { style: styles.error, role: 'alert' }, error),
    removed && h('p', { style: styles.notice, role: 'status' },
      '已清理 ' + removed.count + ' 条会话记录。' + (removed.kept ? ' 有 ' + removed.kept + ' 条在复核后保留。' : '')),
    scan?.unverified.length > 0 && h('p', { style: styles.subtitle }, '有 ' + scan.unverified.length + ' 条会话暂时无法核对，已保留。'),
    scan && scan.missing.length === 0 && h('p', { style: styles.empty }, '没有确认可清理的会话。'),
    scan?.missing.length > 0 && h('div', { style: styles.card },
      h('strong', { style: styles.factKey }, '发现 ' + scan.missing.length + ' 条待清理会话'),
      h('ul', { style: { margin: 0, paddingInlineStart: 20, overflowWrap: 'anywhere' } },
        scan.missing.map(id => h('li', { key: id, style: styles.content }, titles[id] ? titles[id] + ' · ' + id : id))),
    ),
    h('div', { style: { display: 'flex', justifyContent: 'flex-end' } },
      scan?.missing.length > 0
        ? h(Btn, { onClick: clean, variant: 'danger', disabled: cleaning }, cleaning ? '正在清理…' : '确认清理')
        : !scanning && h(Btn, { onClick: () => { setRemoved(null); void scanSessions() } }, '重新核对'),
    ),
  )
}
