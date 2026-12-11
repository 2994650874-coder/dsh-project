/**
 * Machine-wide knowledge settings: how this installation parses, chunks, embeds
 * and retrieves, independent of any single base.
 *
 * These used to live inside each base's 设置 page, where every base had to repeat
 * them. They are not per-base facts: the parser is the machine's parser, the
 * embedding model decides the one vector space every base shares, and the chunk
 * rules describe how this installation reads documents. Filling them per base
 * invited two bases to disagree about the same machine, and the disagreement is
 * not cosmetic — two embedding models mean two vector dimensions, and a
 * cross-base search can then compare numbers that do not belong together.
 *
 * What stays per base is what genuinely varies between collections: how many
 * hits to take and how much surrounding context to attach. Those live in
 * `rag-config.tsx`.
 *
 * The panel is mounted by the plugin's own configuration page
 * (`plugins.bundle.config`), which is keyed by this bundle's package name.
 *
 * @module @local/dsh-project-knowledge/client/global-config
 */

import { useEffect, useMemo, useState } from 'react'
import { KnowledgeApi } from './api.js'
import type { KnowledgeConfig } from './api.js'
import { C, style } from './theme.js'
import { FieldRow, Switch } from './form-controls.js'
import { IconRefresh } from './icons.js'
import type { Translate } from './locales.js'
import { DocumentToolsSection } from './DocumentToolsSection.js'
import type { DirectoryActions } from './directory-actions.js'

/** Props handed in by the plugin page. */
export interface GlobalConfigPanelProps {
  api: KnowledgeApi
  t: Translate
  /**
   * Directory capabilities for the local-model cache folder and the MinerU
   * deployment folder.
   *
   * Without it, both surfaces degrade to "folder selection is unavailable in
   * this environment" — a message that is true only because nothing was passed,
   * and reads to the user as a machine limitation rather than a missing prop.
   */
  directoryActions?: DirectoryActions
  /** Called after a successful save so the host can refresh anything derived. */
  onSaved?: () => void
}

export function GlobalConfigPanel(props: GlobalConfigPanelProps): JSX.Element {
  const { api, t, onSaved, directoryActions } = props
  const [values, setValues] = useState<KnowledgeConfig | null>(null)
  const [initial, setInitial] = useState<KnowledgeConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedFlash, setSavedFlash] = useState(false)
  const [ollamaCaptionModels, setOllamaCaptionModels] = useState<string[]>([])
  const [ollamaCaptionUnreachable, setOllamaCaptionUnreachable] = useState(false)
  // Document-processor connectivity check.
  //
  // `checkProcessor` answers "can the configured parser actually be reached, and
  // which tiers does it offer". It reads the SAVED configuration on the host, not
  // the form, which is why the button is disabled while the form is dirty — a
  // test against unsaved values would report on a configuration that does not
  // exist yet.
  const [processorChecking, setProcessorChecking] = useState(false)
  const [processorCheckResult, setProcessorCheckResult] = useState<string | null>(null)
  const [processorCheckError, setProcessorCheckError] = useState(false)
  // Collapsed by default: this block is long, and a user who only wants to pull a
  const [open, setOpen] = useState(false)
  // 文档处理高级设置默认折叠。OCR 和 MinerU 只在需要时展开。
  // 平时用不到，展开会把这台机器的配置挤到看不见的地方。
  const [advancedOpen, setAdvancedOpen] = useState(false)

  // Load the stored machine-wide config once. `initial` keeps the untouched copy
  // so 重置 restores exactly what the host returned rather than re-reading it.
  useEffect(() => {
    let cancelled = false
    void api.getConfig().then(config => {
      if (cancelled) return
      setValues(config)
      setInitial(config)
    }).catch(error => {
      if (cancelled) return
      setSaveError(error instanceof Error ? error.message : String(error))
    })
    return () => { cancelled = true }
  }, [api])

  const ollamaBaseFor = (url: string): string => (url.trim() === '' ? 'http://127.0.0.1:11434' : url.trim())

  useEffect(() => {
    if (values === null) return
    let cancelled = false
    void api.listOllamaModels(ollamaBaseFor(values.imageCaptionBaseUrl)).then(({ models }) => {
      if (cancelled) return
      setOllamaCaptionModels(models.map(m => m.name))
      setOllamaCaptionUnreachable(false)
    }).catch(() => {
      if (cancelled) return
      setOllamaCaptionModels([])
      setOllamaCaptionUnreachable(true)
    })
    return () => { cancelled = true }
  }, [api, values?.imageCaptionBaseUrl])

  const dirty = useMemo(() => {
    if (values === null || initial === null) return false
    return JSON.stringify(values) !== JSON.stringify(initial)
  }, [values, initial])

  if (values === null || initial === null) {
    return (
      <div style={{ padding: 18, fontSize: 13, color: C.muted }}>
        {saveError ?? t('loading')}
      </div>
    )
  }

  const patch = (p: Partial<KnowledgeConfig>): void => setValues(prev => (prev === null ? prev : { ...prev, ...p }))

  /**
   * Number inputs, clamped to their documented range.
   *
   * Two traps this avoids: an emptied field is `Number('') === 0` — finite, so a
   * bare guard would store 0 where the schema demands a positive integer — and a
   * hand-typed out-of-range value would be stored verbatim. Blank means "no
   * change", and the field snaps back.
   */
  const NUMBER_RANGES: Partial<Record<keyof KnowledgeConfig, { min: number; max?: number; int?: boolean }>> = {
    documentProcessingTimeoutMs: { min: 10_000, max: 7_200_000, int: true },
  }

  const patchNumber = (key: keyof KnowledgeConfig, raw: string): void => {
    if (raw.trim() === '') return
    let n = Number(raw)
    if (!Number.isFinite(n)) return
    const range = NUMBER_RANGES[key]
    if (range !== undefined) {
      if (range.int === true) n = Math.trunc(n)
      if (n < range.min) n = range.min
      if (range.max !== undefined && n > range.max) n = range.max
    }
    patch({ [key]: n } as Partial<KnowledgeConfig>)
  }

  const save = async (): Promise<void> => {
    setSaveError(null)
    setSavedFlash(false)
    const overrides = Object.fromEntries(Object.entries(values).filter(([key, value]) =>
      value !== initial[key as keyof KnowledgeConfig])) as Partial<KnowledgeConfig>
    setSaving(true)
    try {
      const stored = await api.setConfig(overrides)
      setValues(stored)
      setInitial(stored)
      setSavedFlash(true)
      onSaved?.()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  /**
   * Ask the host whether the configured document processor is reachable.
   *
   * The host reads the SAVED configuration, so the button stays disabled while
   * the form is dirty: testing unsaved values would describe a configuration
   * that does not exist yet. That is also why the button sits next to the
   * "save first" hint rather than animating optimistically.
   *
   * A capability reply is the only proof that a parser works — the settings
   * themselves are just strings. Without this, a wrong API key or a MinerU
   * instance that is not running is only discovered when an import fails.
   */
  const checkProcessor = async (): Promise<void> => {
    setProcessorChecking(true)
    setProcessorCheckResult(null)
    try {
      const result = await api.checkProcessor()
      setProcessorCheckError(false)
      setProcessorCheckResult(
        `${t('processorCheckSuccess')} · ${result.version} · ${result.tiers.join(', ')}`,
      )
    } catch (error) {
      setProcessorCheckError(true)
      setProcessorCheckResult(error instanceof Error ? error.message : String(error))
    } finally {
      setProcessorChecking(false)
    }
  }

  return (
    <section style={{ border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          padding: '14px 16px',
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          font: 'inherit',
          textAlign: 'left',
          color: C.text,
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 600 }}>{t('knowledgeSettings')}</span>
        <span style={{ color: C.muted, fontSize: 12 }}>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '0 16px 16px' }}>
          <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6 }}>
            {t('globalConfigHint')}
          </div>

      {/* 文档处理 */}
      <Section title={t('docProcessing')} hint={t('docProcessingHint')}>
        <select
          style={style.input}
          value={values.documentProcessorProvider}
          aria-label={t('docProcessing')}
          onChange={(e) => patch({ documentProcessorProvider: e.target.value as KnowledgeConfig['documentProcessorProvider'] })}
        >
          <option value="builtin">{t('processorBuiltin')}</option>
          <option value="mineru-local">{t('mineruLocalOption')}</option>
          <option value="mineru">{t('mineruOption')}</option>
        </select>
        {values.documentProcessorProvider === 'mineru' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            <input
              style={style.input}
              type="password"
              placeholder="MinerU API Key"
              value={values.mineruApiKey}
              onChange={(e) => patch({ mineruApiKey: e.target.value })}
            />
            <input
              style={style.input}
              placeholder={t('mineruHostPlaceholder')}
              value={values.mineruApiHost}
              onChange={(e) => patch({ mineruApiHost: e.target.value })}
            />
            <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6 }}>{t('processorMineruDesc')}</div>
          </div>
        )}
        {values.documentProcessorProvider === 'mineru-local' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            <label style={{ display: 'block', fontSize: 13, lineHeight: 1.5 }}>{t('mineruLocalUrl')}
              <input style={{ ...style.input, marginTop: 6 }} value={values.mineruLocalUrl ?? 'http://127.0.0.1:8000'} onChange={e => patch({ mineruLocalUrl: e.target.value })} spellCheck={false} />
            </label>
            <label style={{ display: 'block', fontSize: 13, lineHeight: 1.5 }}>{t('mineruLocalKey')}
              <input style={{ ...style.input, marginTop: 6 }} type="password" autoComplete="new-password" value={values.mineruLocalApiKey ?? ''} onChange={e => patch({ mineruLocalApiKey: e.target.value })} />
            </label>
            <label style={{ display: 'block', fontSize: 13, lineHeight: 1.5 }}>{t('mineruTier')}
              <select style={{ ...style.input, marginTop: 6 }} value={values.mineruTier ?? 'basic'} onChange={e => patch({ mineruTier: e.target.value as KnowledgeConfig['mineruTier'] })}>
                <option value="flash">{t('mineruFlash')}</option><option value="basic">{t('mineruBasic')}</option>
                <option value="standard">{t('mineruStandard')}</option><option value="advanced">{t('mineruAdvanced')}</option>
              </select>
            </label>
            <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6 }}>{t('mineruLocalDesc')}</div>
          </div>
        )}
        <FieldRow label={t('processingTimeout')}>
          <input type="number" style={{ ...style.input, width: 140 }} min={10000} max={7200000} step={1000} value={values.documentProcessingTimeoutMs ?? 1_800_000} onChange={e => patchNumber('documentProcessingTimeoutMs', e.target.value)} />
        </FieldRow>
        <FieldRow label={t('structuredChunking')} hint={t('structuredChunkingHint')}>
          <Switch checked={values.structuredChunking ?? true} onChange={v => patch({ structuredChunking: v })} />
        </FieldRow>
        {/* Processor connectivity check. Reads the saved config, so it cannot run
            while the form is dirty — hence the disabled state plus the hint. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
          <button
            type="button"
            style={{ ...style.button, opacity: (dirty || processorChecking) ? 0.6 : 1 }}
            disabled={dirty || processorChecking}
            onClick={() => void checkProcessor()}
          >
            {t(processorChecking ? 'processorChecking' : 'processorCheck')}
          </button>
          <div style={{ fontSize: 12, color: C.muted }}>{t('processorCheckSaved')}</div>
        </div>
        {!dirty && processorCheckResult !== null && (
          <div
            role="status"
            style={{ fontSize: 12, marginTop: 6, color: processorCheckError ? C.danger : C.success }}
          >
            {processorCheckResult}
          </div>
        )}
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginTop: 14 }}>{t('imageCaptionHint')}</div>
        <select
          style={{ ...style.input, marginTop: 8 }}
          value={values.imageCaptionProvider}
          onChange={(e) => {
            const provider = e.target.value as 'off' | 'openai' | 'ollama'
            if (provider === 'ollama') {
              const next = ollamaCaptionModels.includes(values.imageCaptionModel)
                ? values.imageCaptionModel
                : (ollamaCaptionModels[0] ?? '')
              patch({ imageCaptionProvider: provider, imageCaptionModel: next })
            } else {
              patch({ imageCaptionProvider: provider })
            }
          }}
        >
          <option value="off">{t('imageCaptionOff')}</option>
          <option value="openai">{t('imageCaptionOpenAI')}</option>
          <option value="ollama">{t('imageCaptionOllama')}</option>
        </select>
        {values.imageCaptionProvider !== 'off' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
            {values.imageCaptionProvider === 'ollama' ? (
              <select
                style={style.input}
                value={ollamaCaptionModels.includes(values.imageCaptionModel) ? values.imageCaptionModel : ''}
                onChange={(e) => { if (e.target.value !== '') patch({ imageCaptionModel: e.target.value }) }}
              >
                {ollamaCaptionModels.length === 0 && (
                  <option value="">{ollamaCaptionUnreachable ? t('ollamaUnreachable') : t('noOllamaModels')}</option>
                )}
                {!ollamaCaptionModels.includes(values.imageCaptionModel) && (
                  <option value="">
                    {values.imageCaptionModel.trim() !== ''
                      ? `${values.imageCaptionModel}${t('staleModelSuffix')}`
                      : t('selectModelPlaceholder')}
                  </option>
                )}
                {ollamaCaptionModels.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            ) : (
              <input
                style={style.input}
                placeholder={t('visionModelPlaceholder')}
                value={values.imageCaptionModel}
                onChange={(e) => patch({ imageCaptionModel: e.target.value })}
              />
            )}
            <input
              style={style.input}
              placeholder={values.imageCaptionProvider === 'ollama' ? t('captionBaseUrlOllamaPlaceholder') : t('captionBaseUrlPlaceholder')}
              value={values.imageCaptionBaseUrl}
              onChange={(e) => patch({ imageCaptionBaseUrl: e.target.value })}
            />
            {values.imageCaptionProvider === 'openai' && (
              <input
                style={style.input}
                type="password"
                placeholder="API Key"
                value={values.imageCaptionApiKey}
                onChange={(e) => patch({ imageCaptionApiKey: e.target.value })}
              />
            )}
          </div>
        )}
      </Section>

      {/* embeddingBatchSize 保留后台配置。等上游开放对应设置后再评估显示入口。 */}

      {/* footer: 重置 + 保存 */}
      {saveError !== null && <div style={style.error}>{saveError}</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
        <button
          style={{ ...style.ghostButton, opacity: dirty ? 1 : 0.45 }}
          disabled={!dirty || saving}
          onClick={() => setValues(initial)}
        >
          <IconRefresh size={13} />{t('reset')}
        </button>
        <span style={{ fontSize: 12, color: C.success }}>{savedFlash && !dirty ? t('saved') : ''}</span>
        <button className="kb-primary" style={style.primary} disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>

      {/* 文档处理工具由知识库组件提供。 */}
      <section style={{ borderTop: `1px solid ${C.border}`, paddingTop: 4 }}>
        <button
          type="button"
          onClick={() => setAdvancedOpen(v => !v)}
          aria-expanded={advancedOpen}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            padding: '7px 0',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            font: 'inherit',
            textAlign: 'left',
            color: C.text,
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600 }}>{t('documentTools')}</span>
          <span style={{ color: C.muted, fontSize: 12 }}>{advancedOpen ? '▾' : '▸'}</span>
        </button>
        {advancedOpen && (
          <div style={{ marginTop: 8 }}>
            <DocumentToolsSection api={api} t={t} directoryActions={directoryActions} />
          </div>
        )}
      </section>
        </div>
      )}
    </section>
  )
}

function Section(props: { title: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <section style={{ border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2, padding: '16px 16px 12px' }}>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 4px', color: C.text }}>{props.title}</h3>
      {props.hint !== undefined && <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6, marginBottom: 12 }}>{props.hint}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{props.children}</div>
    </section>
  )
}

