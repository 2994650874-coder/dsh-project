/**
 * Per-base settings (the 设置 view inside a knowledge base).
 *
 * Everything here varies between collections. A code repository, a novel and a
 * table-heavy reference document need different chunk sizes; a small notes folder
 * wants fewer hits than a large library. One set of rules cannot suit all of
 * them, so these are stored as per-base overrides on top of the machine-wide
 * defaults.
 *
 * What is NOT here: the parser, the embedding model and the reranker. Those
 * describe the machine, not the collection — two embedding models would mean two
 * vector dimensions, and a cross-base search would then compare numbers that do
 * not belong together. They live on the plugin's own configuration page
 * (`global-config.tsx`).
 *
 * Saving writes only the keys this panel owns and drops an override once it
 * matches the machine-wide value, so a later global change still reaches this
 * base.
 *
 * @module @local/dsh-project-knowledge/client/rag-config
 */

import { useState } from 'react'
import { KnowledgeApi } from './api.js'
import type { BaseConfig, BaseSummary, KnowledgeConfig } from './api.js'
import { C, style } from './theme.js'
import { FieldRow, Switch } from './form-controls.js'
import { IconRefresh } from './icons.js'
import type { Translate } from './locales.js'

interface PanelProps {
  base: BaseSummary
  globalConfig: KnowledgeConfig
  api: KnowledgeApi
  t: Translate
  busy: boolean
  onSaved: () => Promise<void>
}

/**
 * The keys this panel owns.
 *
 * Anything outside this list belongs to the machine-wide page, and leaving it out
 * here is what keeps saving this panel from pinning this base to today's global
 * values.
 */
const OWNED_KEYS = [
  // 召回与上下文
  'topK', 'similarityThreshold', 'siblingChunks',
  // 高级设置 — parsing and chunking rules
  'smartChunk', 'semanticChunk', 'semanticChunkThreshold', 'chunkTokenLimit',
  'conflictStrategy', 'urlRefreshHours', 'resumeInterruptedOnStartup',
  'autoRetrieve', 'autoRetrieveWeight',
  'chunkSeparator', 'chunkSize', 'chunkOverlap', 'rrfVectorWeight',
] as const

type OwnedKey = typeof OWNED_KEYS[number]

export function RagConfigPanel(props: PanelProps): JSX.Element {
  const { base, globalConfig, api, t, busy, onSaved } = props

  const initial: KnowledgeConfig = { ...globalConfig, ...base.config }
  const [draft, setDraft] = useState<Partial<KnowledgeConfig>>({})
  const values = { ...initial, ...draft }
  // 高级设置 starts open. The settings inside are the ones people actually
  // change, and a collapsed accordion hid them behind a click that read as
  // decoration.
  const [advancedOpen, setAdvancedOpen] = useState(true)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  /** Keep unsaved edits while refreshing inherited values and the base snapshot. */
  const dirty = OWNED_KEYS.some(key => values[key] !== initial[key])
  const usesThreshold = (values.rerankModel ?? '').trim() !== ''

  const patch = (p: Partial<KnowledgeConfig>): void => setDraft(prev => ({ ...prev, ...p }))

  /**
   * Number inputs, clamped to their documented range.
   *
   * An emptied field is `Number('') === 0` — finite, so a bare guard would store 0
   * where the schema demands a positive integer. Blank now means "no change" and
   * the field snaps back.
   */
  const NUMBER_RANGES: Partial<Record<OwnedKey, { min: number; max?: number; int?: boolean }>> = {
    topK: { min: 1, int: true },
    siblingChunks: { min: 0, max: 3, int: true },
    similarityThreshold: { min: 0, max: 1 },
    chunkSize: { min: 1, int: true },
    chunkOverlap: { min: 0, int: true },
    chunkTokenLimit: { min: 0, int: true },
    urlRefreshHours: { min: 0, int: true },
    autoRetrieveWeight: { min: 0, max: 5, int: true },
    rrfVectorWeight: { min: 0.1, max: 5 },
    semanticChunkThreshold: { min: 0, max: 1 },
  }

  const patchNumber = (key: OwnedKey, raw: string): void => {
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
    // Keep overrides this base already owns outside this panel: the panel edits a
    // fixed key set, and rewriting `config` with only those would erase anything
    // set earlier.
    const overrides: BaseConfig = { ...(base.config ?? {}) }
    for (const key of OWNED_KEYS) {
      if (values[key] === initial[key]) continue
      if (values[key] === globalConfig[key]) {
        // Back to the machine-wide value: drop the override so future global
        // changes reach this base again.
        delete (overrides as Record<string, unknown>)[key]
      } else {
        ;(overrides as Record<string, unknown>)[key] = values[key]
      }
    }
    setSaving(true)
    try {
      await api.updateBase(base.id, { config: overrides, replaceConfig: true })
      await onSaved()
      setDraft(current => {
        const next = { ...current }
        for (const key of OWNED_KEYS) {
          if (current[key] === draft[key]) delete next[key]
        }
        return next
      })
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0 }}>
      <div style={{ ...style.card, flex: 1, overflowY: 'auto' }} className="kb-scroll kb-rag-config">
        <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.6, marginBottom: 14 }}>
          {t('perBaseRetrievalHint')}
        </div>

        <section aria-label={t('retrievalTuning')} style={{ marginBottom: 20, padding: '18px 18px 4px', border: `1px solid ${C.border}`, borderRadius: 14, background: C.surface2 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 18px', color: C.text }}>{t('retrievalTuning')}</h3>
          <Section title={t('topK')} hint={t('topKHint')}>
            <Slider
              value={values.topK}
              min={1}
              max={50}
              step={1}
              onChange={(v) => patch({ topK: v })}
              minLabel="1"
              maxLabel="50"
              format={(v) => String(v)}
            />
          </Section>
          {usesThreshold && (
            <Section title={t('threshold')} hint={t('thresholdHint')}>
              <Slider
                value={values.similarityThreshold}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => patch({ similarityThreshold: v })}
                minLabel="0.00"
                maxLabel="1.00"
                format={(v) => v.toFixed(2)}
              />
            </Section>
          )}
          <Section title={t('siblingChunks')} hint={t('siblingChunksHint')}>
            <Slider
              value={values.siblingChunks}
              min={0}
              max={3}
              step={1}
              onChange={(v) => patch({ siblingChunks: v })}
              minLabel="0"
              maxLabel="3"
              format={(v) => String(v)}
            />
          </Section>
        </section>

        {/* 高级设置 — per base, open by default */}
        <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
          <button style={style.accordionHeader} onClick={() => setAdvancedOpen(v => !v)}>
            <span>{t('advancedSettings')}</span>
            <span style={{ color: C.muted, fontSize: 12 }}>{advancedOpen ? '▾' : '▸'}</span>
          </button>
          {advancedOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 10 }}>
              <FieldRow label={t('smartChunk')} hint={t('smartChunkHint')}>
                <Switch checked={values.smartChunk} onChange={(v) => patch({ smartChunk: v })} />
              </FieldRow>
              <FieldRow label={t('semanticChunk')} hint={t('semanticChunkHint')}>
                <Switch checked={values.semanticChunk} onChange={(v) => patch({ semanticChunk: v })} />
              </FieldRow>
              {values.semanticChunk && (
                <FieldRow label={t('semanticChunkThreshold')} hint={t('semanticChunkThresholdHint')}>
                  <input
                    style={{ ...style.input, width: 100 }}
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={values.semanticChunkThreshold}
                    onChange={(e) => patchNumber('semanticChunkThreshold', e.target.value)}
                  />
                </FieldRow>
              )}
              <FieldRow label={t('chunkTokenLimit')} hint={t('chunkTokenLimitHint')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  min={0}
                  value={values.chunkTokenLimit}
                  onChange={(e) => patchNumber('chunkTokenLimit', e.target.value)}
                />
              </FieldRow>
              <FieldRow label={t('conflictStrategy')} hint={t('conflictStrategyHint')}>
                <select
                  style={{ ...style.input, width: 140 }}
                  value={values.conflictStrategy}
                  onChange={(e) => patch({ conflictStrategy: e.target.value as 'keep' | 'replace' | 'rename' })}
                >
                  <option value="rename">{t('conflictRename')}</option>
                  <option value="replace">{t('conflictReplace')}</option>
                  <option value="keep">{t('conflictKeep')}</option>
                </select>
              </FieldRow>
              <FieldRow label={t('urlRefreshHours')} hint={t('urlRefreshHoursHint')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  min={0}
                  value={values.urlRefreshHours}
                  onChange={(e) => patchNumber('urlRefreshHours', e.target.value)}
                />
              </FieldRow>
              <FieldRow label={t('resumeInterrupted')} hint={t('resumeInterruptedHint')}>
                <input
                  type="checkbox"
                  checked={values.resumeInterruptedOnStartup}
                  onChange={(e) => patch({ resumeInterruptedOnStartup: e.target.checked })}
                />
              </FieldRow>
              <FieldRow label={t('autoRetrieve')} hint={t('autoRetrieveHint')}>
                <input
                  type="checkbox"
                  checked={values.autoRetrieve}
                  onChange={(e) => patch({ autoRetrieve: e.target.checked })}
                />
              </FieldRow>
              <FieldRow label={t('autoRetrieveWeight')} hint={t('autoRetrieveWeightHint')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  min={0}
                  max={5}
                  value={values.autoRetrieveWeight}
                  onChange={(e) => patchNumber('autoRetrieveWeight', e.target.value)}
                />
              </FieldRow>
              <FieldRow label={t('chunkSeparator')} hint={t('chunkSeparatorHint')}>
                <input
                  style={{ ...style.input, width: 140 }}
                  value={values.chunkSeparator}
                  onChange={(e) => patch({ chunkSeparator: e.target.value })}
                />
              </FieldRow>
              <FieldRow label={t('chunkSize')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  value={values.chunkSize}
                  onChange={(e) => patchNumber('chunkSize', e.target.value)}
                />
              </FieldRow>
              <FieldRow label={t('chunkOverlap')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  value={values.chunkOverlap}
                  onChange={(e) => patchNumber('chunkOverlap', e.target.value)}
                />
              </FieldRow>
              <FieldRow label={t('rrfVectorWeight')} hint={t('rrfVectorWeightHint')}>
                <input
                  style={{ ...style.input, width: 100 }}
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="5"
                  value={values.rrfVectorWeight}
                  onChange={(e) => patchNumber('rrfVectorWeight', e.target.value)}
                />
              </FieldRow>
              <div style={style.warningHint}>{t('chunkChangeWarning')}</div>
            </div>
          )}
        </div>
      </div>

      {/* footer: 重置 + 保存 */}
      {saveError !== null && <div style={{ ...style.error, marginBottom: 8 }}>{saveError}</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
        <button
          style={{ ...style.ghostButton, opacity: dirty ? 1 : 0.45 }}
          disabled={!dirty || busy || saving}
          onClick={() => setDraft({})}
        >
          <IconRefresh size={13} />{t('reset')}
        </button>
        <button className="kb-primary" style={style.primary} disabled={!dirty || busy || saving} onClick={() => void save()}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>
    </div>
  )
}

function Section(props: { title: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{props.title}</div>
      {props.hint !== undefined && <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.5, marginTop: 2, marginBottom: 8 }}>{props.hint}</div>}
      {props.children}
    </div>
  )
}

function Slider(props: {
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  minLabel: string
  maxLabel: string
  format: (value: number) => string
}): JSX.Element {
  return (
    <div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        style={{ width: '100%' }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: C.muted }}>
        <span>{props.minLabel}</span>
        <span style={{ color: C.text, fontWeight: 600 }}>{props.format(props.value)}</span>
        <span>{props.maxLabel}</span>
      </div>
    </div>
  )
}
