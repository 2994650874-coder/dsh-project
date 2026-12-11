/** POST JSON with one deadline covering headers and the response body. */
export async function postJson(url, body, { token, signal, timeoutMs } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs ?? 3000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = 'Bearer ' + token
  const response = await fetch(url, {
    method: 'POST', headers, body: JSON.stringify(body), signal: requestSignal, redirect: 'error',
  })
  if (!response.ok) return undefined
  return await response.json()
}
