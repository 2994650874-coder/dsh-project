import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ProjectModelsApi } from './api.js'
import type { Translate } from './locales.js'
import { C, style } from './theme.js'

/** Manage the Ollama instance used by the project engine. */
export function OllamaModelSection({ api, t, address, addressField }: {
  api: ProjectModelsApi; t: Translate; address: string; addressField: ReactNode
}): JSX.Element {
  const currentAddress = useRef(address)
  const refreshSeq = useRef(0)
  const [installed, setInstalled] = useState<Array<{ name: string; size?: number }> | undefined>(undefined)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [pulls, setPulls] = useState<Array<{ model: string; status: string; progress: number; message: string }>>([])
  const watchedPulls = useRef(new Map<string, Set<string>>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')

  /**
   * Read the installed list for one address.
   *
   * A refusal is the normal state on a machine without Ollama running, so the
   * message names the address instead of reporting a bare network error.
   */
  const refresh = useCallback(async (base: string): Promise<void> => {
    if (currentAddress.current !== base) return
    const seq = ++refreshSeq.current
    const isCurrent = () => seq === refreshSeq.current && currentAddress.current === base
    setBusy(true)
    setError('')
    try {
      const result = await api.listOllamaModels(base)
      if (!isCurrent()) return
      setInstalled(Array.isArray(result?.models) ? result.models : [])
    } catch (cause) {
      if (!isCurrent()) return
      setInstalled([])
      setError((cause instanceof Error ? cause.message : String(cause))
        + '（若持续连接失败，请确认 Ollama 已启动，或检查上方地址）')
    } finally {
      if (isCurrent()) setBusy(false)
    }
  }, [api])

  useEffect(() => {
    currentAddress.current = address
    setInstalled(undefined)
    setPulls([])
    void refresh(address)
  }, [refresh, address])

  // Recommendations come from the engine so the list cannot drift from what
  // retrieval recognises. A failure leaves it empty rather than alarming.
  useEffect(() => {
    let live = true
    void api.getModelSuggestions().then(result => {
      if (!live) return
      const merged = [...(result?.ollamaEmbedding ?? []), ...(result?.ollamaVision ?? [])]
      setSuggestions([...new Set(merged)])
    }).catch(() => {})
    return () => { live = false }
  }, [api])

  // Poll while anything is in flight. The interval is cleared on unmount so an
  // idle page does no work.
  //
  // Two calls per tick, for two different questions. `listActiveOllamaPulls`
  // answers "which pulls are still running" — the cheap list the cards render
  // from. When it reports that a pull we were watching has left the list,
  // `getOllamaPullStatus` answers the follow-up: did it finish or fail? Without
  // that second question a dropdown-failed pull looks exactly like a successful
  // one, because both simply stop being active.
  useEffect(() => {
    let live = true
    let polling = false
    const tick = async (): Promise<void> => {
      if (polling) return
      polling = true
      try {
        const result = await api.listActiveOllamaPulls(address)
        if (!live || currentAddress.current !== address) return
        const active = Array.isArray(result?.pulls) ? result.pulls : []
        const watched = watchedPulls.current.get(address) ?? new Set<string>()
        watchedPulls.current.set(address, watched)
        for (const entry of active) watched.add(entry.model)
        const disappeared = [...watched].filter(model => !active.some(entry => entry.model === model))
        setPulls(active)

        // A pull that just left the active list: ask the engine how it ended.
        for (const model of disappeared) {
          const outcome = await api.getOllamaPullStatus(model, address)
          if (!live || currentAddress.current !== address) return
          if (outcome.status === 'pulling') continue
          watched.delete(model)
          if (outcome.status === 'ready') void refresh(address)
          if (outcome.status === 'error') {
            setError(`${model}：${outcome.message !== '' ? outcome.message : t('ollamaPullFailed')}`)
          }
        }

      } catch {
        // A transient poll failure must not clear the list on screen.
      } finally {
        polling = false
      }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), 1500)
    return () => { live = false; window.clearInterval(timer) }
  }, [address, api, refresh, t])

  const startPull = async (model: string): Promise<void> => {
    const name = model.trim()
    if (name === '') return
    setError('')
    try {
      await api.pullOllamaModel(name, address)
      const watched = watchedPulls.current.get(address) ?? new Set<string>()
      watched.add(name)
      watchedPulls.current.set(address, watched)
      if (currentAddress.current === address) setDraft('')
    } catch (cause) {
      if (currentAddress.current === address) setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  /**
   * Cancel an in-flight pull.
   *
   * A pull runs in the engine, not in this component, so cancelling is a request
   * rather than a local state reset: the poll above sees the entry leave
   * listActiveOllamaPulls within one tick. Without this button a stuck pull
   * could only be stopped by closing the whole panel.
   */
  const cancelPull = async (model: string): Promise<void> => {
    setError('')
    try {
      await api.cancelOllamaPull(model, address)
      watchedPulls.current.get(address)?.delete(model)
      if (currentAddress.current === address) setPulls(previous => previous.filter(pull => pull.model !== model))
    } catch (cause) {
      if (currentAddress.current === address) setError(cause instanceof Error ? cause.message : String(cause))
    }
  }
  const remove = async (model: string): Promise<void> => {
    setError('')
    try {
      await api.deleteOllamaModel(model, address)
      void refresh(address)
    } catch (cause) {
      if (currentAddress.current === address) setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const formatSize = (bytes?: number): string => {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return ''
    const gb = bytes / (1024 ** 3)
    if (gb >= 1) return `${gb.toFixed(1)} GB`
    return `${(bytes / (1024 ** 2)).toFixed(0)} MB`
  }

  return (
    <section style={{ display: 'grid', gap: 8, marginBottom: 14, padding: 16,
      border: '1px solid ' + C.border, borderRadius: 12, background: C.surface }}>
      <h4 style={{ margin: 0, color: C.text }}>{t('ollamaTitle')}</h4>
      <p style={{ margin: 0, color: C.muted, fontSize: 12 }}>{t('ollamaHint')}</p>
      {addressField}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" style={style.ghostButton} disabled={busy} onClick={() => void refresh(address)}>
          {busy ? t('ollamaRefreshing') : t('ollamaRefresh')}
        </button>
      </div>

      {installed !== undefined && (
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {installed.length === 0
            ? <div style={{ fontSize: 12, color: C.muted }}>{t('ollamaNoneInstalled')}</div>
            : installed.map(entry => (
              <div key={entry.name} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.text }}>{entry.name}</span>
                <span style={{ color: C.muted, fontSize: 12 }}>{formatSize(entry.size)}</span>
                <button
                  type="button"
                  style={{ ...style.ghostButton, color: C.danger, padding: '2px 8px' }}
                  onClick={() => void remove(entry.name)}
                >
                  {t('delete')}
                </button>
              </div>
            ))}
        </div>
      )}

      {suggestions.length > 0 && (
        <div>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>{t('ollamaSuggested')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {suggestions.map(name => (
              <button type="button"
                key={name}
                onClick={() => setDraft(name)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 12,
                  border: `1px solid ${C.border}`,
                  background: 'transparent',
                  color: C.text,
                  font: 'inherit',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <input
          style={{ ...style.input, flex: 1 }}
          placeholder={t('ollamaPullPlaceholder')}
          value={draft}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault()
            void startPull(draft)
          }}
        />
        <button type="button" style={style.ghostButton} disabled={draft.trim() === ''} onClick={() => void startPull(draft)}>
          {t('ollamaPull')}
        </button>
      </div>

      {pulls.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {pulls.map(pull => (
            <div key={pull.model} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: C.muted }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {pull.model} · {pull.status}{pull.message !== '' ? ` · ${pull.message}` : ''}
                {Number.isFinite(pull.progress) && pull.progress > 0 ? ` · ${Math.round(pull.progress)}%` : ''}
              </span>
              <button
                type="button"
                style={{ ...style.ghostButton, padding: '2px 8px' }}
                onClick={() => void cancelPull(pull.model)}
              >
                {t('cancel')}
              </button>
            </div>
          ))}
        </div>
      )}

      {error !== '' && <div style={style.error}>{error}</div>}
    </section>
  )
}
