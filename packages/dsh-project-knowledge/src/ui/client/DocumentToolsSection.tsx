import { useCallback, useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { KnowledgeApi } from './api.js'
import { C, style } from './theme.js'
import { IconDownload, IconRefresh, IconScanText, IconTrash } from './icons.js'
import type { Translate } from './locales.js'
import { MineruDeploymentSection } from './MineruDeploymentSection.js'
import type { DirectoryActions } from './directory-actions.js'

export function DocumentToolsSection({ api, t, directoryActions }: {
  api: KnowledgeApi
  t: Translate
  directoryActions?: DirectoryActions
}): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [ocrStatus, setOcrStatus] = useState({ status: 'idle', progress: 0, message: '' })
  const [ocrBusy, setOcrBusy] = useState(false)
  const refresh = useCallback(async (): Promise<void> => {
    try {
      setOcrStatus(await api.getOcrStatus())
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }, [api])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, 1000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const downloadOcr = useCallback(async (): Promise<void> => {
    setOcrBusy(true)
    setError(null)
    try {
      await api.downloadOcr()
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setOcrBusy(false)
    }
  }, [api, refresh])

  const removeOcr = useCallback(async (): Promise<void> => {
    setOcrBusy(true)
    setError(null)
    try {
      await api.removeOcr()
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setOcrBusy(false)
    }
  }, [api, refresh])

  const ocrReady = ocrStatus.status === 'ready'

  return (
    <div>
      <MineruDeploymentSection api={api} t={t} pickDirectory={directoryActions?.pickDirectory} />
      {error !== null && <div style={style.error}>{error}</div>}
      {/* Local OCR — scanned PDFs (Cherry's local-document posture) */}
      <div style={{ ...cardStyle, marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40,
              borderRadius: 12, flexShrink: 0, background: ocrReady ? accentSoft : C.surface2,
              color: ocrReady ? C.accent : C.muted,
            }}
          >
            <IconScanText size={18} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{t('ocrTitle')}</span>
              {ocrReady && <span style={readyBadge}>{t('ready')}</span>}
            </div>
            <p style={{ marginTop: 2, fontSize: 12, color: C.muted, lineHeight: 1.5 }}>{t('ocrDesc')}</p>
          </div>
          {ocrReady && (
            <button
              className="kb-dangerbtn"
              style={style.iconOnlyButton}
              title={t('ocrRemove')}
              aria-label={t('ocrRemove')}
              disabled={ocrBusy}
              onClick={() => void removeOcr()}
            >
              <IconTrash size={14} />
            </button>
          )}
        </div>

        {ocrStatus.status === 'error' && ocrStatus.message !== '' && (
          <p style={{ marginTop: 8, fontSize: 12, color: C.danger, lineHeight: 1.5 }}>{ocrStatus.message}</p>
        )}

        {ocrStatus.status === 'downloading' && (
          <div style={{ marginTop: 12 }}>
            <div style={{ height: 6, width: '100%', borderRadius: 999, background: C.surface2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${ocrStatus.progress}%`, borderRadius: 999, background: C.accent, transition: 'width 0.2s' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 12, color: C.muted }}>
              <span>{t('localModelDownloading')}</span>
              <span>{Math.floor(ocrStatus.progress)}%</span>
            </div>
          </div>
        )}

        {!ocrReady && ocrStatus.status !== 'downloading' && (
          <div style={{ marginTop: 12, borderTop: `1px solid ${C.border}`, paddingTop: 12 }}>
            <button
              className="kb-btn"
              style={{ ...style.button, width: '100%', justifyContent: 'center' }}
              disabled={ocrBusy}
              onClick={() => void downloadOcr()}
            >
              {ocrStatus.status === 'error' ? <IconRefresh size={13} /> : <IconDownload size={13} />}
              {ocrStatus.status === 'error' ? t('localModelRetry') : t('ocrDownload')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const cardStyle: CSSProperties = {
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: 16,
  background: C.surface,
}

const accentSoft = 'color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 10%, transparent)'

const readyBadge: CSSProperties = {
  fontSize: 12,
  lineHeight: 1.5,
  padding: '0 6px',
  borderRadius: 999,
  background: C.surface2,
  color: C.muted,
  flexShrink: 0,
}