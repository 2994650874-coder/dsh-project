const BASE = '/project-memory'

async function call(action, body) {
  const response = await fetch(BASE + '/' + action, body === undefined
    ? { headers: { accept: 'application/json' } }
    : {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || ('HTTP ' + response.status))
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('记忆服务返回了无法读取的响应')
  }
  return payload
}

export { BASE, call }
