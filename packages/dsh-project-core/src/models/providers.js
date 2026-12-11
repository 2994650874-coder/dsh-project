import { validatedBaseUrl } from './settings.js'

/** Read the DSH route's configured address and reference as a single binding. */
export function registeredProviders(ctx) {
  let llm
  try { llm = ctx.llm } catch { /* available via ctx.get when not injected */ }
  llm ??= ctx.get?.('llm')
  const active = new Set((llm?.listProviders?.() ?? []).map(entry => entry.id))
  const entries = (llm?.listConfigurableProviders?.() ?? []).filter(entry => active.has(entry.provider) && !entry.error)
  if (!entries.length) return new Map()
  const forms = ctx.get?.('settings')?.describe?.({ redactSecrets: true }) ?? []
  const values = new Map(forms.map(item => [item.ns, item.value]))
  const result = new Map()
  for (const entry of entries) {
    let profile = values.get(entry.settingsNs)
    for (const key of entry.settingsPath) profile = profile?.[key]
    const address = profile?.baseURL ?? entry.defaultBaseURL
    const refs = (entry.nativeAuth?.env ?? []).filter(ref => /(?:_API_KEY|_TOKEN)$/u.test(ref))
    const credentialRef = profile?.apiKeyEnv ?? (refs.length === 1 ? refs[0] : undefined)
    if (credentialRef !== undefined && !/^[A-Za-z_][A-Za-z0-9_]*$/u.test(credentialRef)) continue
    if (typeof address !== 'string') continue
    try {
      result.set(entry.provider, {
        name: entry.displayName,
        baseUrl: validatedBaseUrl(address, Boolean(credentialRef)),
        credentialRef,
      })
    } catch {
      // Authentication and endpoint are resolved together. Unknown bindings
      // remain unavailable rather than using another provider's credentials.
    }
  }
  return result
}
