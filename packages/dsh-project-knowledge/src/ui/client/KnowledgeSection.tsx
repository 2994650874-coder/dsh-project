/**
 * Cherry Studio-style knowledge base UI: a sidebar-foot nav action plus a
 * frame-wide floating panel. Left navigator holds search + base cards; the
 * detail side has Cherry Studio's three views — 资料 (data source list),
 * 召回测试 (recall test), and 设置 (per-base rag config with 文档处理 /
 * 嵌入模型 / 重排模型 / Top K / 高级设置) — switched by the detail header.
 * Row actions ride a hover-revealed "⋯" menu; feedback rides toasts.
 * @module dsh-knowledge/client/KnowledgeSection
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { serializeContextWindow } from '../../knowledge/context.js'
import { KnowledgeApi } from './api.js'
import { EvidenceInspector, ProcessingSummary, SourceReferences, processingStageLabel } from './processing-evidence.js'
import type {
  BaseSourceInfo,
  BaseStats,
  BaseSummary,
  ChunkView,
  DeleteImpact,
  DirectorySyncResult,
  DocumentSummary,
  KnowledgeConfig,
  SearchHit,
  SearchMode,
  RerankStatus, SearchResult,
} from './api.js'
import { C, PANEL_CSS, avatarColor, formatRelativeTime, formatSize, style } from './theme.js'
import {
  chunkPreviewBodyId,
  collapseAllChunks,
  collapsedChunkExpansion,
  expandAllChunks,
  isChunkExpanded,
  toggleChunkExpansion,
} from './chunk-expansion.js'
import {
  IconBook,
  IconCheck,
  IconDoc,
  IconEye,
  IconFlask,
  IconLink,
  IconMore,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSliders,
  IconTrash,
  IconFolder,
  IconFolderOpen,
  docIconStyle,
  fileVisual,
} from './icons.js'
import {
  ConfirmDialog,
  CreateBaseDialog,
  FILE_ACCEPT,
  MAX_FILES,
  MAX_UPLOAD_BYTES,
  PromptDialog,
  RestoreBaseDialog,
  SUPPORTED_IMPORT_EXTENSIONS,
  TextDocumentDialog,
  Toasts,
  readFileAsBase64,
} from './dialogs.js'
import type { RestoreEmbeddingConfig, Toast } from './dialogs.js'
import { ContextMenu, PopoverMenu, RowMoreMenu } from './popover.js'
import type { MenuEntry } from './popover.js'
import { RagConfigPanel } from './rag-config.js'
import type { Translate } from './locales.js'

export type { Translate } from './locales.js'

// Shared styles (panel + sidebar-entry hover) must exist before the sidebar
// button first renders — the panel itself injects nothing until it opens.
if (typeof document !== 'undefined' && document.getElementById('kb-panel-styles') === null) {
  const el = document.createElement('style')
  el.id = 'kb-panel-styles'
  el.textContent = PANEL_CSS
  document.head.appendChild(el)
}

/** Cap the document-preview payload so huge files cannot wedge the panel. */
const PREVIEW_RAW_TEXT_LIMIT = 200_000
const PREVIEW_CHUNK_LIMIT = 500
/** Cherry's in-panel PDF viewer caps at 100 MB; above that we suggest the download. */
const PDF_PREVIEW_MAX_BYTES = 100 * 1024 * 1024

// ── the panel ────────────────────────────────────────────────────────────────

/** Fallback for `.kb-panel-out`'s duration in `theme.ts` PANEL_CSS (110ms).
 *  The page is unmounted the moment the layout switches back to the
 *  conversation, so the closing animation only gets to play if the switch waits
 *  for it. The real trigger is the animation's `animationend`; this timer only
 *  covers the cases where that event never arrives (element hidden mid-slide,
 *  animation disabled by the OS, a host that drops the node early). Keep it
 *  clearly longer than the animation so the normal path always wins. */
const EXIT_FALLBACK_MS = 220

/** Center-column Cherry Studio-style knowledge base page.
 *
 *  The layout mounts this component only while this panel is the active center
 *  column, so it carries no open/close state of its own; `onClose` hands the
 *  column back to the conversation through `ctx.layout.selectPanel(null)`.
 *
 *  Closing plays the reverse of the entry animation. The `main` slot is keyed:
 *  switching back unmounts this component immediately, so an exit that merely
 *  added a class on unmount would never render. Instead `onClose` is deferred
 *  until `.kb-panel-out` finishes, with a guard so a second click during the
 *  fade cannot queue a second navigation. */
export function KnowledgePanel(props: {
  api: KnowledgeApi
  t: Translate
  onClose: () => void
  projectName?: string
}): JSX.Element {
  const [closing, setClosing] = useState(false)
  // Guard: set on the first close, so re-entry cannot queue two navigations.
  const pending = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const { onClose } = props

  const finish = useCallback((): void => {
    if (timer.current !== undefined) {
      window.clearTimeout(timer.current)
      timer.current = undefined
    }
    onClose()
  }, [onClose])

  const close = useCallback((): void => {
    if (pending.current) return
    pending.current = true
    setClosing(true)
    // The animation ends on its own; the timer is the safety net only.
    timer.current = window.setTimeout(finish, EXIT_FALLBACK_MS)
  }, [finish])

  useEffect(() => () => {
    if (timer.current !== undefined) {
      window.clearTimeout(timer.current)
      timer.current = undefined
    }
  }, [])

  return (
    <div
      className={closing ? 'kb-panel-out' : 'kb-panel-in'}
      style={style.panelWrap}
      // Switching on the animation's own end removes the gap a fixed timer
      // leaves between "slid out" and "conversation mounted". Only the exit may
      // trigger it: a fast close during the entry would otherwise end on the
      // entry's event and skip the slide entirely.
      onAnimationEnd={closing ? (event) => {
        if (event.animationName === 'kb-slide-out') finish()
      } : undefined}
    >
      <PanelBody
        api={props.api}
        t={props.t}
        onClose={close}
        projectName={props.projectName}
      />
    </div>
  )
}

type DialogState =
  | { kind: 'createBase' }
  | { kind: 'renameBase'; base: BaseSummary }
  | { kind: 'restoreBase' }
  | { kind: 'confirmDeleteBase'; base: BaseSummary }
  | { kind: 'confirmDeleteDoc'; doc: DocumentSummary }
  | { kind: 'confirmCascadeDelete'; doc: DocumentSummary; impact: DeleteImpact }
  | { kind: 'confirmBulkDelete'; count: number }
  | { kind: 'confirmCascadeBulkDelete'; count: number; impacts: DeleteImpact[] }
  | { kind: 'addUrl' }
  | { kind: 'addPath' }
  | { kind: 'editSourcePath'; sourceId: string; initial: string }
  | { kind: 'addText' }
  | null

interface RecallEntry {
  id: number
  query: string
  time: number
}

function PanelBody(props: {
  api: KnowledgeApi
  t: Translate
  onClose: () => void
  projectName?: string
}): JSX.Element {
  const { api, t, onClose } = props
  const projectName = props.projectName ?? ''
  const [bases, setBases] = useState<BaseSummary[]>([])
  const [filter, setFilter] = useState('')
  const [selectedBaseId, setSelectedBaseId] = useState<string | null>(null)
  const [ragOpen, setRagOpen] = useState(false)
  const [recallOpen, setRecallOpen] = useState(false)
  const [documents, setDocuments] = useState<DocumentSummary[]>([])
  const [chunks, setChunks] = useState<ChunkView[]>([])
  const [rawText, setRawText] = useState<string | null>(null)
  const [rawTextTruncated, setRawTextTruncated] = useState(false)
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null)
  const [currentDirectoryId, setCurrentDirectoryId] = useState<string | null>(null)
  const [detailMode, setDetailMode] = useState<'preview' | 'chunks'>('preview')
  const [checkedDocIds, setCheckedDocIds] = useState<Set<string>>(new Set())
  const [globalConfig, setGlobalConfig] = useState<KnowledgeConfig | null>(null)
  const [stats, setStats] = useState<BaseStats | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searchMeta, setSearchMeta] = useState<{ reranked: boolean; elapsedMs: number; rerank?: RerankStatus; retrieval?: SearchResult['retrieval'] } | null>(null)
  const [pendingActions, setPendingActions] = useState(0)
  const busy = pendingActions > 0
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dialog, setDialog] = useState<DialogState>(null)
  const [recallHistory, setRecallHistory] = useState<RecallEntry[]>([])
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; doc: DocumentSummary } | null>(null)
  // Optimistic processing marks: rows flip to 解析中 the moment a reindex is
  // requested, WITHOUT waiting for the poll — a fast reindex (small folder,
  // hash-reused embeddings) can finish before the first poll observes it,
  // while Cherry's asynchronous job keeps its preparing state visible. The
  // marks clear when the request settles.
  const [optimisticProcessing, setOptimisticProcessing] = useState<Set<string>>(new Set())
  const [docLimit, setDocLimit] = useState(100)
  const [navWidth, setNavWidth] = useState(272)
  // Sliding side panels (settings / recall test) are resizable too; the width
  // is shared between them so the user's preference sticks while the panel is
  // open.
  const [sidePanelWidth, setSidePanelWidth] = useState(460)
  const [dragOver, setDragOver] = useState(false)
  const dragDepth = useRef(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dirInputRef = useRef<HTMLInputElement>(null)

  // Relative timestamps (formatRelativeTime) recompute on render; with the
  // poll stopped while idle there is nothing forcing a re-render, so "3 分钟前"
  // would freeze. A minute tick keeps every relative time fresh.
  const [, setNowTick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(t => t + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const notify = useCallback((kind: Toast['kind'], text: string): void => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, kind, text }])
    // Errors/warnings carry codes the user may need to copy, so they stay
    // until dismissed manually; success/info auto-clear after a short delay.
    if (kind === 'error' || kind === 'warning') return
    window.setTimeout(() => {
      setToasts(prev => prev.filter(toast => toast.id !== id))
    }, 3200)
  }, [])

  const dismissToast = useCallback((id: number): void => {
    setToasts(prev => prev.filter(toast => toast.id !== id))
  }, [])

  const run = useCallback(async (fn: () => Promise<void>): Promise<void> => {
    setPendingActions(count => count + 1)
    try {
      await fn()
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err))
    } finally {
      setPendingActions(count => count - 1)
    }
  }, [notify])

  const refreshBases = useCallback(async (): Promise<void> => {
    const [nextBases, nextConfig] = await Promise.all([
      api.listBases(),
      api.getConfig(),
    ])
    setBases(nextBases)
    setGlobalConfig(nextConfig)
  }, [api])

  useEffect(() => { void run(refreshBases) }, [run, refreshBases])




  const onNavResizeStart = useCallback((event: React.MouseEvent): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = navWidth
    const onMove = (ev: MouseEvent): void => {
      setNavWidth(Math.min(360, Math.max(220, startWidth + (ev.clientX - startX))))
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [navWidth])

  const onSideResizeStart = useCallback((event: React.MouseEvent): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = sidePanelWidth
    const onMove = (ev: MouseEvent): void => {
      // Panel sits on the right edge; dragging left grows it, right shrinks.
      setSidePanelWidth(Math.min(680, Math.max(360, startWidth - (ev.clientX - startX))))
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [sidePanelWidth])

  const activeBaseId = useRef<string | null>(null)
  const baseRowsSeq = useRef(0)
  const navSeq = useRef(0)
  const searchSeq = useRef(0)

  const fetchBaseRows = useCallback(async (id: string): Promise<DocumentSummary[] | undefined> => {
    if (activeBaseId.current !== id) return undefined
    const seq = ++baseRowsSeq.current
    const [docs, stats] = await Promise.all([api.listDocuments(id), api.stats(id)])
    if (seq !== baseRowsSeq.current || activeBaseId.current !== id) return undefined
    setDocuments(docs)
    setStats(stats)
    return docs
  }, [api])

  const selectBase = useCallback(async (id: string): Promise<void> => {
    navSeq.current += 1
    searchSeq.current += 1
    activeBaseId.current = id
    setSelectedBaseId(id)
    setDocuments([])
    setStats(null)
    setSelectedDocId(null)
    setCurrentDirectoryId(null)
    setCheckedDocIds(new Set())
    setChunks([])
    setRawText(null)
    setRawTextTruncated(false)
    setHits([])
    setSearchMeta(null)
    setRagOpen(false)
    setRecallOpen(false)
    setDocLimit(100)
    await run(async () => { await fetchBaseRows(id) })
  }, [fetchBaseRows, run])

  // Open the first base once the list arrives.
  //
  // The right pane used to show the fork's change log while nothing was selected,
  // so an empty column was fine. That page lives on the plugin card now, and a
  // blank pane reads as a broken load — a project with one base should show that
  // base immediately.
  //
  // It goes through `selectBase` rather than setting the id directly, because
  // selecting a base also loads its documents and stats; setting the id alone
  // highlights the row while the pane renders the empty-base screen.
  //
  // Only an empty selection is filled, so a base the user chose — or cleared on
  // purpose — stays their choice.
  useEffect(() => {
    if (selectedBaseId !== null) return
    const first = bases[0]
    if (first === undefined) return
    void selectBase(first.id)
  }, [bases, selectedBaseId, selectBase])
  const openDocument = useCallback(async (id: string, mode: 'preview' | 'chunks'): Promise<void> => {
    const seq = ++navSeq.current
    setSelectedDocId(id)
    setDetailMode(mode)
    setChunks([])
    setRawText(null)
    setRawTextTruncated(false)
    // PDFs preview through an embedded viewer (raw?inline=1), so their parsed
    // text does not need to be shipped to the panel (rawTextLimit 0 = skip).
    const known = documents.find(doc => doc.id === id)
    const pdfPreview = known?.sourceType === 'file' && (known.fileName ?? '').toLowerCase().endsWith('.pdf')
    await run(async () => {
      const [doc, chunkList] = await Promise.all([
        api.getDocument(id, { rawTextLimit: pdfPreview ? 0 : PREVIEW_RAW_TEXT_LIMIT }),
        api.listChunks(id, PREVIEW_CHUNK_LIMIT),
      ])
      if (seq !== navSeq.current) return
      setChunks(chunkList)
      setRawText(doc.rawText ?? null)
      setRawTextTruncated(doc.rawTextTruncated === true)
      if (doc.processing !== undefined) setDocuments(current => current.map(row => row.id === id ? { ...row, processing: doc.processing } : row))
    })
  }, [api, run, documents])

  const loadMoreChunks = useCallback(async (): Promise<void> => {
    if (selectedDocId === null) return
    const seq = navSeq.current
    await run(async () => {
      const more = await api.listChunks(selectedDocId, chunks.length + PREVIEW_CHUNK_LIMIT)
      if (seq !== navSeq.current) return
      setChunks(more)
    })
  }, [api, run, selectedDocId, chunks.length])

  const drillIntoDirectory = useCallback((directoryId: string): void => {
    setSelectedDocId(null)
    setCurrentDirectoryId(directoryId)
    setCheckedDocIds(new Set())
    setDocLimit(100)
  }, [])

  const navigateUp = useCallback((): void => {
    const current = currentDirectoryId !== null ? documents.find(doc => doc.id === currentDirectoryId) : undefined
    setCurrentDirectoryId(current?.parentDirectoryId ?? null)
    setCheckedDocIds(new Set())
    setDocLimit(100)
  }, [currentDirectoryId, documents])

  const reloadDocuments = useCallback(async (): Promise<void> => {
    if (selectedBaseId === null) return
    const next = await fetchBaseRows(selectedBaseId)
    await refreshBases()
    if (activeBaseId.current === selectedBaseId && next?.some(doc => doc.status === 'processing' || doc.status === 'pending')) {
      setPollKick(kick => kick + 1)
    }
  }, [fetchBaseRows, refreshBases, selectedBaseId])

  // Cherry's conditional polling: 800ms while anything is importing/embedding
  // (detects state flips and refreshes the list), STOPS when idle — a new
  // import re-kicks it via reloadDocuments (every user action refreshes).
  const [pollKick, setPollKick] = useState(0)
  useEffect(() => {
    if (selectedBaseId === null) return
    let disposed = false
    let timer: number | undefined
    let previousActiveIds = new Set<string>()
    let keepPolling = false
    const handledTerminalIds = new Set<string>()
    const poll = async (): Promise<void> => {
      try {
        const entries = await api.getIndexingStatus()
        if (disposed || activeBaseId.current !== selectedBaseId) return
        const scoped = entries.filter(entry => entry.baseId === selectedBaseId)
        const byId = new Map(scoped.filter(entry => entry.status === undefined || entry.status === 'running')
          .map(entry => [entry.docId, entry]))
        const activeIds = new Set(byId.keys())
        for (const id of activeIds) handledTerminalIds.delete(id)
        const terminal = scoped.filter(entry => !activeIds.has(entry.docId) && !handledTerminalIds.has(entry.docId))
        const finished = terminal.length > 0 || [...previousActiveIds].some(id => !activeIds.has(id))
        keepPolling = activeIds.size > 0 || finished
        if (finished || !sameSet(previousActiveIds, activeIds)) {
          const [, nextBases] = await Promise.all([
            fetchBaseRows(selectedBaseId),
            finished ? api.listBases() : undefined,
          ])
          if (disposed || activeBaseId.current !== selectedBaseId) return
          if (nextBases !== undefined) setBases(nextBases)
          for (const entry of terminal) handledTerminalIds.add(entry.docId)
        }
        previousActiveIds = activeIds
        keepPolling = activeIds.size > 0

        // `dirty` matters as much as the values: `map` always returns a NEW
        // array, so an unconditional setState re-rendered the whole table —
        // and restarted every `.kb-spinner` CSS animation — on each 800ms tick
        // even when nothing had changed (that read as constant flicker).
        // Unchanged rows are handed back by reference and, when no row changed,
        // the previous array itself is returned so React skips the update.
        setDocuments(current => {
          let dirty = false
          const next = current.map(doc => {
            const entry = byId.get(doc.id)
            // Same "still working" set the row menu uses (pending counts too).
            const live = entry !== undefined && (doc.status === 'processing' || doc.status === 'pending')
            if (!live) {
              if (doc.indexingPhase === undefined) return doc
              dirty = true
              return { ...doc, indexingPhase: undefined, indexingProgress: undefined, processingProgress: undefined }
            }
            if (doc.indexingPhase === entry.phase
              && doc.indexingProgress === entry.progress
              && doc.processingProgress === entry.processingProgress) return doc
            dirty = true
            return { ...doc, indexingPhase: entry.phase, indexingProgress: entry.progress, processingProgress: entry.processingProgress }
          })
          return dirty ? next : current
        })
      } catch {
        // Retry while work is active or the final refresh has not succeeded.
      }
      if (!disposed && keepPolling) {
        timer = window.setTimeout(() => { void poll() }, 800)
      }
    }
    void poll()
    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [api, selectedBaseId, fetchBaseRows, pollKick])

  // ── base actions ────────────────────────────────────────────────────────

  const createBase = useCallback(async (name: string, description: string): Promise<void> => {
    await run(async () => {
      const created = await api.createBase(name, description)
      notify('success', `${t('newBase')}: ${name}`)
      setDialog(null)
      await refreshBases()
      await selectBase(created.id)
    })
  }, [api, run, refreshBases, selectBase, notify, t])

  const renameBase = useCallback(async (base: BaseSummary, name: string): Promise<void> => {
    await run(async () => {
      await api.updateBase(base.id, { name, description: base.description })
      notify('success', t('save'))
      setDialog(null)
      await refreshBases()
    })
  }, [api, run, refreshBases, notify, t])

  const removeBase = useCallback(async (base: BaseSummary): Promise<void> => {
    await run(async () => {
      await api.deleteBase(base.id)
      notify('success', `${t('delete')}: ${base.name}`)
      if (activeBaseId.current === base.id) {
        activeBaseId.current = null
        navSeq.current += 1
        searchSeq.current += 1
        setSelectedBaseId(null)
        setDocuments([])
        setChunks([])
        setRawText(null)
        setHits([])
        setStats(null)
      }
      setDialog(null)
      await refreshBases()
    })
  }, [api, run, refreshBases, notify, t])

  const saveBaseConfig = useCallback(async (): Promise<void> => {
    await reloadDocuments()
    notify('success', t('save'))
  }, [notify, reloadDocuments, t])

  // ── document actions ─────────────────────────────────────────────────────

  const onImported = useCallback((label: string): void => {
    notify('success', `${label} ${t('uploaded')}`)
    setDialog(null)
    void run(reloadDocuments)
  }, [notify, run, reloadDocuments, t])

  const promptForUrl = useCallback((): void => {
    if (selectedBaseId === null) return
    setDialog({ kind: 'addUrl' })
  }, [selectedBaseId])

  const addUrl = useCallback((url: string): void => {
    if (selectedBaseId === null) return
    const trimmed = url.trim()
    if (trimmed === '') return
    void run(async () => {
      try {
        await api.addUrlDocument(selectedBaseId, trimmed, currentDirectoryId ?? undefined)
        onImported(trimmed)
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err))
      }
    })
  }, [api, run, onImported, notify, selectedBaseId, currentDirectoryId])

  const promptForPath = useCallback((): void => {
    if (selectedBaseId === null) return
    setDialog({ kind: 'addPath' })
  }, [selectedBaseId])

  /** Report a directory sync truthfully. A re-import of an unchanged directory
   *  has nothing to create, so presenting only the created count told the user
   *  "0 documents" for a sync that confirmed every file — and a sync with per-file
   *  failures presented the successes as an overall success. */
  const notifySync = useCallback((label: string, sync: DirectorySyncResult): void => {
    const parts: string[] = []
    if (sync.created > 0) parts.push(`${t('syncCreated')} ${sync.created}`)
    if (sync.updated > 0) parts.push(`${t('syncUpdated')} ${sync.updated}`)
    if (sync.deleted > 0) parts.push(`${t('syncDeleted')} ${sync.deleted}`)
    if (sync.unchanged > 0) parts.push(`${t('syncUnchanged')} ${sync.unchanged}`)
    if (sync.failed > 0) parts.push(`${t('syncFailed')} ${sync.failed}`)
    const summary = parts.join(' · ')
    if (sync.failed > 0) {
      const first = sync.items.find(item => item.action === 'failed' && item.error !== undefined)
      notify('warning', `${label} · ${summary}${first?.error !== undefined ? ` — ${first.relativePath}: ${first.error.message}` : ''}`)
      return
    }
    if (sync.created + sync.updated + sync.deleted === 0) {
      notify('info', `${label} · ${t('syncNoChanges')}${sync.unchanged > 0 ? ` (${t('syncUnchanged')} ${sync.unchanged})` : ''}`)
      return
    }
    notify('success', `${label} · ${summary}`)
  }, [notify, t])

  const addPath = useCallback((path: string): void => {
    if (selectedBaseId === null) return
    const trimmed = path.trim()
    if (trimmed === '') return
    void run(async () => {
      try {
        const result = await api.importFromPath(selectedBaseId, trimmed)
        setDialog(null)
        if (result.sync !== undefined) {
          notifySync(t('tabPath'), result.sync)
        } else if (result.errors.length > 0) {
          notify('warning', t('pathImportPartial')
            .replace('{count}', String(result.imported))
            .replace('{errors}', String(result.errors.length)))
        } else {
          notify('success', `${t('tabPath')}: ${result.imported}`)
        }
        await refreshBases()
        await reloadDocuments()
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err))
      }
    })
  }, [api, run, refreshBases, reloadDocuments, notify, notifySync, selectedBaseId, t])

  const promptForSourcePath = useCallback((source: BaseSourceInfo): void => {
    if (selectedBaseId === null) return
    if (source.sourcePath === undefined) return
    setDialog({ kind: 'editSourcePath', sourceId: source.sourceId, initial: source.sourcePath })
  }, [selectedBaseId])

  const editSourcePath = useCallback((sourceId: string, path: string): void => {
    if (selectedBaseId === null) return
    const trimmed = path.trim()
    if (trimmed === '') return
    void run(async () => {
      try {
        const result = await api.setBaseSourcePath(selectedBaseId, sourceId, trimmed)
        setDialog(null)
        notify('success', `${t('sourcePathEdit')}: ${result.set}`)
        await refreshBases()
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err))
      }
    })
  }, [api, run, refreshBases, notify, selectedBaseId, t])

  const addText = useCallback((title: string, content: string): void => {
    if (selectedBaseId === null) return
    void run(async () => {
      try {
        await api.addTextDocument(selectedBaseId, title, content, currentDirectoryId ?? undefined)
        setDialog(null)
        notify('success', `${t('tabText')}: ${title}`)
        // Every sibling import path reloads; without this the note was created
        // but invisible in the table (nothing else refreshes while idle), so the
        // user's natural reaction was to add it a second time.
        await reloadDocuments()
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err))
      }
    })
  }, [api, run, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t])

  // Cherry Studio parity: every picked file becomes a row immediately (parsing
  // status) and the per-base worker pool processes them in the background; the
  // 800ms status poll keeps the list live. Failures stay visible in the list
  // as red failed rows (hover shows the reason), like Cherry's failed items.
  // A batch with same-name files opens the conflict dialog (Cherry's
  // KnowledgeAddConflictDialog) before anything is submitted; the chosen
  // resolution then applies to the whole batch.
  type UploadTarget = { baseId: string | null; parentDirectoryId?: string }
  const [pendingConflict, setPendingConflict] = useState<{ files: File[]; conflicts: string[]; target: UploadTarget } | null>(null)
  /** Conflict resolution in flight — buttons show loading and the dialog cannot be closed mid-resolution. */
  const [pendingResolution, setPendingResolution] = useState<'rename' | 'replace' | null>(null)

  /** Somewhere to land a rejected file import. Both entry points invoke the
   *  runner with a bare `void`, and its detect/submit rounds sit outside the
   *  per-file try, so a rejected batch (host down, unsupported type, offline)
   *  used to produce NO feedback at all plus an unhandled rejection. */
  const reportImportFailure = useCallback((err: unknown): void => {
    notify('error', err instanceof Error ? err.message : String(err))
  }, [notify])

  const runFileImport = useCallback(async (
    files: File[],
    conflict?: 'rename' | 'replace',
    target: UploadTarget = { baseId: selectedBaseId, parentDirectoryId: currentDirectoryId ?? undefined },
  ): Promise<void> => {
    const { baseId, parentDirectoryId } = target
    if (baseId === null || files.length === 0) return
    // The upload API caps the JSON body at 32MB (base64 → ~24MB of file).
    // Reject oversized files up front with a clear message instead of a
    // server-side 500.
    const oversized = files.filter(file => file.size > MAX_UPLOAD_BYTES)
    const accepted = files.filter(file => file.size <= MAX_UPLOAD_BYTES)
    for (const file of oversized) notify('warning', t('fileTooLarge').replace('{name}', file.name))
    if (accepted.length === 0) return
    const nameOf = (file: File): string => file.webkitRelativePath || file.name
    // Detect conflicts for the whole selection before sending any contents.
    if (conflict === undefined) {
      const detect = await api.addFiles(baseId, accepted.map(file => ({ fileName: nameOf(file) })), 'detect', parentDirectoryId)
      if (detect.status === 'conflicts') {
        setPendingConflict({ files: accepted, conflicts: detect.conflicts, target })
        return
      }
    }
    const effective = conflict ?? 'rename'
    notify('info', `${accepted.length} ${t('uploaded')}…`)
    // One file per request keeps the encoded body within the host limit.

    let failed = 0
    let skipped = 0
    let firstError = ''
    for (const file of accepted) {
      try {
        const contentBase64 = await readFileAsBase64(file)
        // Files added while inside a directory land IN that directory
        // (Cherry disables adding inside directories; carrying the parent id
        // keeps the drill-down consistent instead of silently dropping the
        // file at the base root).
        const result = await api.addFileDocument(baseId, nameOf(file), file.type || 'application/octet-stream', contentBase64, effective, parentDirectoryId)
        if (result.skipped === true) skipped += 1
      } catch (err) {
        failed += 1
        if (firstError === '') firstError = err instanceof Error ? err.message : String(err)
      }
    }
    await reloadDocuments()
    const imported = accepted.length - failed - skipped
    if (failed === 0 && skipped === 0) {
      notify('success', `${accepted.length} ${t('uploaded')}`)
    } else {
      if (imported > 0) notify('success', `${imported}/${accepted.length} ${t('uploaded')}`)
      if (skipped > 0) notify('warning', `${skipped} ${t('conflictSkipped')}`)
      if (failed > 0) notify('error', `${failed} ${t('importFailed')}: ${firstError}`)
    }
  }, [api, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t])

  const resolveConflict = useCallback((resolution: 'rename' | 'replace' | 'cancel'): void => {
    if (pendingConflict === null || pendingResolution !== null) return
    const { files, target } = pendingConflict
    setPendingConflict(null)
    if (resolution !== 'cancel') {
      setPendingResolution(resolution)
      void runFileImport(files, resolution, target).finally(() => setPendingResolution(null)).catch(reportImportFailure)
    }
  }, [pendingConflict, pendingResolution, runFileImport])

  // ── drag & drop upload (Cherry Studio drops files onto the knowledge list) ──

  const dragCarriesFiles = (event: DragEvent): boolean => Array.from(event.dataTransfer?.types ?? []).includes('Files')

  const handleDragEnter = useCallback((event: DragEvent): void => {
    if (!dragCarriesFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragOver(true)
  }, [])

  const handleDragOver = useCallback((event: DragEvent): void => {
    if (dragCarriesFiles(event)) event.preventDefault()
  }, [])

  const handleDragLeave = useCallback((): void => {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragOver(false)
  }, [])

  const handleDrop = useCallback((event: DragEvent): void => {
    if (!dragCarriesFiles(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setDragOver(false)
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length === 0) return
    // The drop path bypasses the file picker's accept filter — filter to
    // supported extensions (Cherry's unsupported-files skip) and cap the
    // batch like a picked selection instead of shipping binaries to the API.
    if (files.length > MAX_FILES) {
      notify('warning', t('tooManyFiles').replace('{count}', String(MAX_FILES)))
      return
    }
    const supported = files.filter(file => {
      const dot = file.name.lastIndexOf('.')
      const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : ''
      return SUPPORTED_IMPORT_EXTENSIONS.has(ext)
    })
    if (supported.length === 0) {
      notify('warning', t('noSupportedFiles'))
      return
    }
    if (supported.length < files.length) {
      notify('warning', t('unsupportedFilesSkipped').replace('{count}', String(files.length - supported.length)))
    }
    void runFileImport(supported).catch(reportImportFailure)
  }, [runFileImport, notify, t])

  const runDirectoryImport = useCallback(async (files: File[]): Promise<void> => {
    if (selectedBaseId === null || files.length === 0) return
    // Cherry's directory scan only picks up supported files and skips hidden
    // entries — mirror that here so a folder of mixed content imports
    // cleanly instead of shipping unsupported binaries to the parser.
    const supported = files.filter(file => {
      const rel = file.webkitRelativePath || file.name
      if (rel.split('/').some(segment => segment.startsWith('.'))) return false
      const dot = file.name.lastIndexOf('.')
      const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : ''
      return SUPPORTED_IMPORT_EXTENSIONS.has(ext)
    })
    const skippedCount = files.length - supported.length
    if (supported.length === 0) {
      notify('warning', t('noSupportedFiles'))
      return
    }
    const rel = (file: File): string => file.webkitRelativePath || file.name
    const segments = (file: File): string[] => rel(file).split('/')
    const rootName = segments(supported[0])[0] ?? 'folder'
    notify('info', `${t('tabDir')}: ${supported.length} ${t('uploaded')}…`)
    // Counters live OUTSIDE the try so the success toast below can read them
    // even when the per-file loop never ran (whole-batch failure).
    let oversizedCount = 0
    let submitted = 0
    let failed = 0
    let firstError = ''
    try {
      // 1. collect unique directory paths (excluding the root) sorted by depth
      const dirPaths = new Set<string>()
      for (const file of supported) {
        const parts = segments(file)
        for (let i = 1; i < parts.length - 1; i += 1) dirPaths.add(parts.slice(0, i + 1).join('/'))
      }
      const sortedDirs = [...dirPaths].sort((a, b) => a.split('/').length - b.split('/').length)
      // 2. create the root directory container, then nested directories
      const dirId = new Map<string, string>()
      const root = await api.createDirectory(selectedBaseId, rootName, currentDirectoryId ?? undefined)
      dirId.set(rootName, root.id)
      for (const dirPath of sortedDirs) {
        const parts = dirPath.split('/')
        const parentPath = parts.slice(0, -1).join('/')
        const created = await api.createDirectory(selectedBaseId, parts[parts.length - 1], dirId.get(parentPath))
        dirId.set(dirPath, created.id)
      }
      // 3. submit every file under its directory — rows land immediately and
      //    the background pool processes them (Cherry: whole directory, no cap)
      for (const file of supported) {
        if (file.size > MAX_UPLOAD_BYTES) {
          oversizedCount += 1
          notify('warning', t('fileTooLarge').replace('{name}', file.name))
          continue
        }
        const parts = segments(file)
        const dirPath = parts.slice(0, -1).join('/')
        const parentId = dirPath === rootName || dirPath === '' ? root.id : dirId.get(dirPath)
        try {
          const contentBase64 = await readFileAsBase64(file)
          await api.addFileDocument(selectedBaseId, file.name, file.type || 'application/octet-stream', contentBase64, undefined, parentId)
          submitted += 1
        } catch (err) {
          // One bad file must not abort the whole directory import.
          failed += 1
          if (firstError === '') firstError = err instanceof Error ? err.message : String(err)
        }
      }
      if (oversizedCount > 0) {
        notify('warning', t('fileTooLarge').replace('{name}', `${oversizedCount} files`))
      }
      if (failed > 0) {
        notify('warning', `${submitted}/${supported.length - oversizedCount} ${t('uploaded')}`)
        notify('error', `${failed} ${t('importFailed')}: ${firstError}`)
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err))
    }
    await reloadDocuments()
    // Only claim success for work that happened: the toast used to fire outside
    // the try, so a failed directory import showed the error AND "0 uploaded".
    if (submitted > 0) notify('success', `${submitted} ${t('uploaded')}`)
    if (skippedCount > 0) notify('info', t('skippedFiles').replace('{count}', String(skippedCount)))
  }, [api, notify, reloadDocuments, selectedBaseId, currentDirectoryId, t])

  const removeDocument = useCallback(async (doc: DocumentSummary, recursive = false): Promise<void> => {
    await run(async () => {
      // A non-empty directory takes its whole subtree with it, so the exact
      // scope is fetched and confirmed before any destructive call is issued.
      if (!recursive) {
        const impact = await api.getDeleteImpact(doc.id)
        if (impact.requiresRecursive) {
          setDialog({ kind: 'confirmCascadeDelete', doc, impact })
          return
        }
      }
      await api.deleteDocument(doc.id, recursive)
      notify('success', `${t('delete')}: ${doc.title}`)
      if (selectedDocId === doc.id) { setChunks([]); setRawText(null); setRawTextTruncated(false); setSelectedDocId(null) }
      setDialog(null)
      await reloadDocuments()
    })
  }, [api, run, reloadDocuments, notify, selectedDocId, t])

  // All descendants of a directory row (every nesting level), for the
  // optimistic processing marks — a reindex touches the whole subtree.
  const collectSubtreeIds = useCallback((rootId: string): string[] => {
    const ids: string[] = []
    const walk = (parentId: string): void => {
      for (const doc of documents) {
        if (doc.parentDirectoryId === parentId) {
          ids.push(doc.id)
          walk(doc.id)
        }
      }
    }
    walk(rootId)
    return [rootId, ...ids]
  }, [documents])

  // The host folds a delete selection to its outermost roots before writing, so
  // the impact preview has to fold it the same way or a directory would be
  // counted twice — once as itself and once as its parent's descendant.
  const outermostSelectedIds = useCallback((ids: readonly string[]): string[] => {
    const selected = new Set(ids)
    const byId = new Map(documents.map(doc => [doc.id, doc]))
    return ids.filter(id => {
      let parentId = byId.get(id)?.parentDirectoryId
      while (parentId !== undefined) {
        if (selected.has(parentId)) return false
        parentId = byId.get(parentId)?.parentDirectoryId
      }
      return true
    })
  }, [documents])

  // Impact lines for the cascading-delete confirmation, summed over the roots
  // the host reported so the dialog names the exact scope being destroyed.
  const cascadeImpactDetails = useCallback((impacts: readonly DeleteImpact[]): string[] => {
    const sum = (pick: (impact: DeleteImpact) => number): number => impacts.reduce((total, impact) => total + pick(impact), 0)
    return [
      `${t('cascadeImpactDirectories')}: ${sum(impact => impact.directories)}`,
      `${t('cascadeImpactFiles')}: ${sum(impact => impact.files)}`,
      `${t('cascadeImpactChunks')}: ${sum(impact => impact.chunks)}`,
      `${t('cascadeImpactSnapshots')}: ${sum(impact => impact.rawSnapshots)}`,
    ]
  }, [t])

  const reindexDoc = useCallback(async (doc: DocumentSummary, mode?: 'reparse' | 'rechunk'): Promise<void> => {
    // Optimistic: mark the folder and its WHOLE subtree (all nesting levels)
    // as processing immediately — a fast reindex would otherwise finish
    // before any poll observes it, leaving deep folders/files on 'ready'.
    const optimisticIds = collectSubtreeIds(doc.id)
    setOptimisticProcessing(prev => new Set([...prev, ...optimisticIds]))
    // Kick the poll BEFORE the request: the host reindexes synchronously and
    // rows flip parsing → embedding NN% server-side while the request is in
    // flight — the poll must be running to surface that live state (Cherry's
    // reindex job reports progress continuously).
    setPollKick(kick => kick + 1)
    await run(async () => {
      const result = await api.reindexDocument(doc.id, mode)
      // A directory rescan reports per-file outcomes: without them a rescan whose
      // files all failed still showed the green "reindexed" toast (issue #20).
      if (result.sync !== undefined) notifySync(`${t('reindexDone')}: ${doc.title}`, result.sync)
      else notify('success', `${t('reindexDone')}: ${doc.title}`)
      await reloadDocuments()
    })
    setOptimisticProcessing(prev => {
      const next = new Set(prev)
      for (const id of optimisticIds) next.delete(id)
      return next
    })
  }, [api, run, reloadDocuments, notify, notifySync, t, collectSubtreeIds])

  const refreshUrlDoc = useCallback(async (doc: DocumentSummary): Promise<void> => {
    await run(async () => {
      const result = await api.refreshUrlDocument(doc.id)
      notify('success', result.changed
        ? `${t('urlRefreshed')}: ${doc.title}`
        : `${t('urlUnchanged')}: ${doc.title}`)
      if (selectedDocId === doc.id) { setChunks([]); setRawText(null); setRawTextTruncated(false); setSelectedDocId(null) }
      await reloadDocuments()
    })
  }, [api, run, reloadDocuments, notify, selectedDocId, t])

  const cancelProcessing = useCallback(async (doc: DocumentSummary): Promise<void> => {
    try {
      const result = await api.cancelProcessing(doc.id)
      if (result.cancelled) notify('info', `${t('cancel')}: ${doc.title}`)
      await reloadDocuments()
    } catch (error) {
      notify('error', error instanceof Error ? error.message : String(error))
    }
  }, [api, notify, reloadDocuments, t])

  // ── bulk selection ────────────────────────────────────────────────────────

  const visibleDocuments = documents.filter(doc => (doc.parentDirectoryId ?? null) === currentDirectoryId)
  const renderedDocuments = visibleDocuments.slice(0, docLimit)
  const checkedDocs = renderedDocuments.filter(doc => checkedDocIds.has(doc.id))
  const allChecked = renderedDocuments.length > 0 && checkedDocs.length === renderedDocuments.length
  const someChecked = checkedDocs.length > 0 && !allChecked

  const toggleDoc = useCallback((id: string, next: boolean): void => {
    setCheckedDocIds(prev => {
      const nextSet = new Set(prev)
      if (next) nextSet.add(id)
      else nextSet.delete(id)
      return nextSet
    })
  }, [])

  const toggleAll = useCallback((): void => {
    setCheckedDocIds(allChecked ? new Set() : new Set(renderedDocuments.map(doc => doc.id)))
  }, [allChecked, renderedDocuments])

  const bulkReindex = useCallback(async (): Promise<void> => {
    // Skip rows still processing up front (Cherry's bulk gate: only
    // completed/failed items are reindexable) so the batch is never rejected.
    const reindexable = checkedDocs.filter(doc => doc.status !== 'processing')
    const skipped = checkedDocs.length - reindexable.length
    if (reindexable.length === 0) {
      notify('warning', t('bulkReindexNone'))
      return
    }
    const optimisticIds = reindexable.flatMap(doc => collectSubtreeIds(doc.id))
    setOptimisticProcessing(prev => new Set([...prev, ...optimisticIds]))
    setPollKick(kick => kick + 1)
    await run(async () => {
      const result = await api.reindexDocuments(reindexable.map(doc => doc.id))
      const totalSkipped = skipped + (result.skipped ?? 0)
      const failed = result.failed ?? 0
      const summary = `${t('reindexDone')} ${result.reindexed}${totalSkipped > 0 ? ` · ${t('bulkReindexSkipped')} ${totalSkipped}` : ''}${failed > 0 ? ` · ${t('syncFailed')} ${failed}` : ''}`
      // A batch with failures must not report plain success (issue #20).
      if (failed > 0) {
        const first = result.items.find(item => item.action === 'failed' && item.error !== undefined)
        notify('warning', `${summary}${first?.error !== undefined ? ` — ${first.relativePath}: ${first.error.message}` : ''}`)
      } else {
        notify('success', summary)
      }
      setCheckedDocIds(new Set())
      await reloadDocuments()
    })
    setOptimisticProcessing(prev => {
      const next = new Set(prev)
      for (const id of optimisticIds) next.delete(id)
      return next
    })
  }, [api, run, reloadDocuments, notify, checkedDocs, t, collectSubtreeIds])

  const bulkDelete = useCallback(async (recursive = false): Promise<void> => {
    await run(async () => {
      const ids = checkedDocs.map(doc => doc.id)
      if (!recursive) {
        // Fold to the outermost roots first: the host deletes exactly that set,
        // so the preview must report the same scope instead of double-counting
        // a directory together with its own descendants.
        const impacts = (await Promise.all(outermostSelectedIds(ids).map(async id => api.getDeleteImpact(id))))
          .filter(impact => impact.requiresRecursive)
        if (impacts.length > 0) {
          setDialog({ kind: 'confirmCascadeBulkDelete', count: ids.length, impacts })
          return
        }
      }
      const result = await api.deleteDocuments(ids, recursive)
      notify('success', `${t('delete')}: ${result.deleted}`)
      setCheckedDocIds(new Set())
      setDialog(null)
      await reloadDocuments()
    })
  }, [api, run, reloadDocuments, notify, checkedDocs, t, outermostSelectedIds])

  const restoreBase = useCallback(async (name: string, config?: RestoreEmbeddingConfig): Promise<void> => {
    if (selectedBaseId === null) return
    await run(async () => {
      // Cherry's restore flow probes the new embedding model's dimension
      // before committing — a wrong-dimension/unavailable model fails the
      // restore up front instead of mid-rebuild.
      if (config !== undefined) {
        try {
          await api.probeEmbeddingDimensions({
            provider: config.provider,
            baseUrl: config.baseUrl,
            model: config.model,
            apiKey: config.apiKey,
          })
        } catch (error) {
          notify('error', `${t('dimensionProbeFailed')}: ${error instanceof Error ? error.message : String(error)}`)
          return
        }
      }
      const created = await api.restoreBase(selectedBaseId, name, config !== undefined
        ? {
            embeddingProvider: config.provider,
            embeddingBaseUrl: config.baseUrl,
            embeddingModel: config.model,
            embeddingApiKey: config.apiKey,
          }
        : undefined)
      notify('success', `${t('rebuildBase')}: ${created.name}`)
      setDialog(null)
      await refreshBases()
      await selectBase(created.id)
    })
  }, [api, run, refreshBases, selectBase, notify, selectedBaseId, t])

  const docTypeLabel = useCallback((doc: DocumentSummary): string => {
    if (doc.sourceType === 'url') return t('tabUrl')
    if (doc.sourceType === 'text') return t('tabText')
    if (doc.sourceType === 'directory') return t('tabDir')
    const name = doc.fileName ?? ''
    const dot = name.lastIndexOf('.')
    if (dot < 0) return 'FILE'
    return name.slice(dot + 1).toUpperCase()
  }, [t])

  // ── recall test ───────────────────────────────────────────────────────────

  // Search results are guarded against out-of-order responses: typing a new
  // query (or switching base) while the previous search is still in flight
  // must not let the stale response overwrite the newer one.
  const doSearch = useCallback(async (query: string): Promise<void> => {
    const trimmed = query.trim()
    if (trimmed === '') return
    const seq = ++searchSeq.current
    setSearchQuery(trimmed)
    await run(async () => {
      const result = await api.search({ query: trimmed, baseId: selectedBaseId ?? undefined })
      if (seq !== searchSeq.current) return
      setHits(result.hits)
      setSearchMeta({ reranked: result.reranked, elapsedMs: result.elapsedMs, retrieval: result.retrieval, ...(result.rerank !== undefined ? { rerank: result.rerank } : {}) })
      setRecallHistory(prev => [{ id: Date.now(), query: trimmed, time: Date.now() }, ...prev].slice(0, 20))
    })
  }, [api, run, selectedBaseId])

  const removeRecallHistory = useCallback((id: number): void => {
    setRecallHistory(prev => prev.filter(entry => entry.id !== id))
  }, [])

  const clearRecallHistory = useCallback((): void => {
    setRecallHistory([])
  }, [])

  const selectedBase = bases.find(b => b.id === selectedBaseId) ?? null

  const selectedDoc = documents.find(doc => doc.id === selectedDocId) ?? null
  const hasMoreDocuments = visibleDocuments.length > docLimit
  // Folders show "importing" while any descendant file is still parsing/embedding.
  const parentOf = new Map<string, string | null>()
  for (const doc of documents) parentOf.set(doc.id, doc.parentDirectoryId ?? null)
  const processingDocIds = new Set<string>()
  for (const doc of documents) if (doc.status === 'processing') processingDocIds.add(doc.id)
  const importingFolderIds = new Set<string>()
  for (const id of processingDocIds) {
    let parent = parentOf.get(id) ?? null
    while (parent !== null) {
      importingFolderIds.add(parent)
      parent = parentOf.get(parent) ?? null
    }
  }
  const currentDirectoryTitle = currentDirectoryId !== null
    ? documents.find(doc => doc.id === currentDirectoryId)?.title ?? ''
    : ''
  const filterText = filter.trim().toLowerCase()
  const filteredBases = filterText === ''
    ? bases
    : bases.filter(base => base.name.toLowerCase().includes(filterText))

  const baseRowMenu = (base: BaseSummary): MenuEntry[] => [
    { key: 'rename', label: t('rename'), onSelect: () => setDialog({ kind: 'renameBase', base }) },
    { key: 'sep' },
    { key: 'delete', label: t('delete'), danger: true, onSelect: () => setDialog({ kind: 'confirmDeleteBase', base }) },
  ]

  const baseSourceGlyph = (kind: 'text' | 'file' | 'url' | 'directory'): JSX.Element => {
    switch (kind) {
      case 'directory': return <IconFolderOpen size={12} />
      case 'url': return <IconLink size={12} />
      case 'file': return <IconDoc size={12} />
      default: return <IconPencil size={12} />
    }
  }

  const renderBaseRow = (base: BaseSummary): JSX.Element => (
    <div
      key={base.id}
      className="kb-row kb-card"
      style={{ ...style.baseCard, ...(base.id === selectedBaseId ? style.baseCardActive : {}) }}
      onClick={() => void selectBase(base.id)}
    >
      <span style={{ ...style.baseAvatar, background: avatarColor(base.name) }}>
        {base.name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ ...style.baseName, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {base.name}
        </span>
        <span style={style.baseMeta}>
          {base.documentCount}{t('docCount')} · {base.charCount.toLocaleString()} {t('statsChars')}
        </span>
      </span>
      <RowMoreMenu label={t('more')} entries={baseRowMenu(base)} />
    </div>
  )

  const addSourceMenu: MenuEntry[] = [
    { key: 'file', label: t('tabFile'), onSelect: () => fileInputRef.current?.click() },
    { key: 'dir', label: t('tabDir'), onSelect: () => dirInputRef.current?.click() },
    { key: 'path', label: t('tabPath'), onSelect: () => promptForPath() },
    { key: 'url', label: t('tabUrl'), onSelect: () => promptForUrl() },
    { key: 'text', label: t('tabText'), onSelect: () => setDialog({ kind: 'addText' }) },
  ]

  const docRowMenu = (doc: DocumentSummary): MenuEntry[] => {
    if (doc.sourceType === 'directory') {
      // Cherry's directory row menu: drill into it, reindex its subtree,
      // delete it (Cherry also shows view-chunks on a completed directory;
      // dsh directories carry no chunks of their own, so that entry is N/A).
      return [
        { key: 'open', label: t('openFolder'), icon: <IconFolderOpen size={14} />, onSelect: () => drillIntoDirectory(doc.id) },
        { key: 'reindex', label: t('reindexButton'), icon: <IconRefresh size={14} />, onSelect: () => void reindexDoc(doc) },
        { key: 'sep' },
        { key: 'delete', label: t('delete'), danger: true, onSelect: () => setDialog({ kind: 'confirmDeleteDoc', doc }) },
      ]
    }
    return [
      { key: 'preview', label: t('viewSource'), icon: <IconEye size={14} />, onSelect: () => void openDocument(doc.id, 'preview') },
      { key: 'chunks', label: t('viewChunks'), icon: <IconEye size={14} />, onSelect: () => void openDocument(doc.id, 'chunks') },
      ...(doc.status === 'processing' || doc.status === 'pending' || optimisticProcessing.has(doc.id)
        ? [{ key: 'cancel-processing', label: t('cancel'), onSelect: () => void cancelProcessing(doc) }] : []),
      { key: 'reindex', label: t('reindexButton'), icon: <IconRefresh size={14} />, onSelect: () => void reindexDoc(doc) },
      { key: 'reparse', label: t('reparseDocument'), icon: <IconRefresh size={14} />, onSelect: () => void reindexDoc(doc, 'reparse') },
      ...(doc.processing ? [{ key: 'rechunk', label: t('rechunkDocument'), icon: <IconRefresh size={14} />, onSelect: () => void reindexDoc(doc, 'rechunk') }] : []),
      ...(doc.sourceType === 'url'
        ? [{ key: 'refresh-url', label: t('refreshUrl'), icon: <IconRefresh size={14} />, onSelect: () => void refreshUrlDoc(doc) }]
        : []),
      { key: 'sep' },
      { key: 'delete', label: t('delete'), danger: true, onSelect: () => setDialog({ kind: 'confirmDeleteDoc', doc }) },
    ]
  }

  return (
    <div style={style.panel}>
      <div style={style.header}>
        <div style={style.headerLeft}>
          <IconBook size={20} color={C.accent} />
          <span style={style.headerTitle}>{t('nav')}</span>
          {projectName !== '' && (
            <span
              title={projectName}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 10px',
                borderRadius: 10,
                background: C.surface2,
                border: `1px solid ${C.border}`,
                fontSize: 12,
                color: C.muted,
                maxWidth: 260,
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis',
                marginLeft: 4,
              }}
            >
              {t('belongsToProject')}
              <span style={{ color: C.text, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{projectName}</span>
            </span>
          )}
          {busy && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.muted }}>
              <span className="kb-spinner" style={style.spinner} />{t('processing')}
            </span>
          )}
        </div>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button style={style.closeButton} onClick={onClose} title={t('close')} aria-label={t('close')}>✕</button>
        </span>
      </div>

      <Toasts toasts={toasts} onDismiss={dismissToast} />

      <div style={style.body}>
        <aside style={{ ...style.sidebar, width: navWidth }} className="kb-scroll">
          <input
            style={style.input}
            placeholder={t('searchBases')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button style={style.newBaseButton} onClick={() => setDialog({ kind: 'createBase' })} disabled={busy}>
            <IconPlus />{t('newBase')}
          </button>
          {filteredBases.length === 0
            ? <div style={style.empty}>{t('noBases')}</div>
            : filteredBases.map(renderBaseRow)}
        </aside>

        <div
          className="kb-sash"
          onMouseDown={onNavResizeStart}
          style={{ width: 8, cursor: 'col-resize', flexShrink: 0, background: 'transparent', borderRight: `1px solid ${C.border}` }}
          title={t('dragResize')}
          aria-label={t('dragResize')}
        />

        <main style={style.main} className="kb-scroll">
          {selectedBaseId === null || selectedBase === null ? (
            // No base selected. This used to show the fork's change log, which now
            // lives on the plugin's own page; an empty pane is the honest answer, and
            // the auto-select effect above makes it a rare one.
            null          ) : (
            <>
              {/* Detail header: name + 召回测试 / 设置 (Cherry Studio DetailHeader) */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ ...style.baseAvatar, background: avatarColor(selectedBase.name), width: 26, height: 26, fontSize: 12 }}>
                    {selectedBase.name.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedBase.name}
                  </span>
                </span>
                <span style={style.actionsRow}>
                  {stats?.staleEmbeddings === true ? (
                    <button
                      className="kb-row"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600,
                        color: C.danger, border: `1px solid ${C.danger}`, borderRadius: 999, padding: '2px 10px',
                        background: 'transparent', cursor: 'pointer',
                      }}
                      onClick={() => setDialog({ kind: 'restoreBase' })}
                      title={t('rebuildHint')}
                    >
                      ✕ {t('rebuildBase')}
                    </button>
                  ) : (
                    <>
                      <button
                        className="kb-row"
                        style={{ ...style.ghostButton, ...(recallOpen ? { color: C.accent, background: accentSoftText() } : {}) }}
                        onClick={() => setRecallOpen(v => !v)}
                      >
                        <IconFlask size={14} />{t('recallTest')}
                      </button>
                      <button
                        className="kb-iconbtn"
                        style={{ ...style.iconOnlyButton, ...(ragOpen ? { color: C.accent, background: accentSoftText() } : {}) }}
                        title={t('settings')}
                        aria-label={t('settings')}
                        onClick={() => setRagOpen(v => !v)}
                      >
                        <IconSliders size={14} />
                      </button>
                    </>
                  )}
                </span>
              </div>

              {/* Base origin(s), between the name and the stats: directory
                  path / file / URL / node for manually added text. The pencil
                  repoints the base's source path (validated server-side). */}
              {(selectedBase.sourceInfo ?? []).length > 0 && (
                <div style={style.baseSourceRow}>
                  {selectedBase.sourceInfo!.map(source => (
                    <span key={source.sourceId} style={style.baseSourceItem}>
                      <span style={style.baseSourceGlyph}>{baseSourceGlyph(source.kind)}</span>
                      <span style={style.baseSourceText} title={source.text}>{source.text}</span>
                      {source.sourcePath !== undefined && (
                        <button
                          className="kb-iconbtn"
                          style={{ ...style.baseSourceEdit, ...style.iconOnlyButton }}
                          title={t('sourcePathEdit')}
                          aria-label={`${t('sourcePathEdit')}: ${source.text}`}
                          onClick={() => promptForSourcePath(source)}
                        >
                          <IconPencil size={11} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {selectedDocId !== null && selectedDoc !== null ? (
                <DocumentDetailPanel
                  key={selectedDoc.id}
                  doc={selectedDoc}
                  api={api}
                  rawText={rawText}
                  rawTextTruncated={rawTextTruncated}
                  chunks={chunks}
                  t={t}
                  initialMode={detailMode}
                  onBack={() => { setSelectedDocId(null); setChunks([]); setRawText(null); setRawTextTruncated(false) }}
                  onLoadMoreChunks={() => void loadMoreChunks()}
                />
              ) : (
                <>
                  {stats !== null && (
                    <div style={style.statsRow}>
                      <StatChip value={stats.documentCount} label={t('statsSourceDocs')} title={t('statsSourceDocsTitle')} />
                      <StatChip value={stats.storedDocCount} label={t('statsStoredDocs')} title={t('statsStoredDocsTitle')} />
                      <StatChip value={stats.chunkCount} label={t('statsChunks')} />
                      <StatChip value={stats.tokenCount} label={t('statsTokens')} />
                      <StatChip value={stats.charCount.toLocaleString()} label={t('statsChars')} />
                      <StatChip value={stats.embedded ? '✓' : '—'} label={stats.embedded ? t('embedded') : t('notEmbedded')} />
                      {stats.embeddingDimensions !== undefined && (
                        <StatChip value={`${stats.embeddingDimensions}d`} label={t('statsDims')} />
                      )}
                    </div>
                  )}

                  {stats !== null && stats.documentCount > 0 && !stats.embedded
                    && globalConfig !== null
                    && (selectedBase.config?.embeddingProvider ?? globalConfig.embeddingProvider) === 'none' && (
                      <div style={style.warningHint}>{t('embeddingNotConfigured')}</div>
                    )}

                  <div
                    style={{ ...style.card, ...(dragOver ? { outline: `2px dashed ${C.accent}`, outlineOffset: -4 } : {}) }}
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                  >
                    {dragOver && (
                      <div style={{
                        position: 'absolute', inset: 0, zIndex: 30, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 8%, transparent)',
                        borderRadius: 10, pointerEvents: 'none',
                      }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: C.accent, background: C.bg, padding: '8px 16px', borderRadius: 999, boxShadow: '0 2px 10px rgba(0,0,0,0.12)' }}>
                          {t('dragToUpload')}
                        </span>
                      </div>
                    )}
                    {currentDirectoryId !== null && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <button className="kb-row" style={style.button} onClick={navigateUp}>← {t('backToParent')}</button>
                        <span style={{ fontSize: 12, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentDirectoryTitle}</span>
                      </div>
                    )}
                    {someChecked || allChecked ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{t('selected')} {checkedDocs.length}</span>
                        <span style={style.actionsRow}>
                          <button style={style.button} disabled={busy} onClick={() => void bulkReindex()}>
                            <IconRefresh size={13} />{t('bulkReindex')}
                          </button>
                          <button
                            className="kb-danger-primary" style={style.primaryDanger}
                            disabled={busy}
                            onClick={() => setDialog({ kind: 'confirmBulkDelete', count: checkedDocs.length })}
                          >
                            <IconTrash size={13} />{t('bulkDelete')}
                          </button>
                        </span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span style={{ fontSize: 11, color: C.muted }}>
                            {t('updatedAtText')} {formatRelativeTime(selectedBase.updatedAt, t)}
                          </span>
                        </span>
                        <PopoverMenu
                          align="end"
                          trigger={<button className="kb-primary" style={style.primary} disabled={busy}><IconPlus />{t('addSource')}</button>}
                          entries={addSourceMenu}
                        />
                      </div>
                    )}
                    {visibleDocuments.length === 0
                      ? (
                          currentDirectoryId !== null ? (
                            <div style={style.empty}>
                              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                                <IconFolder size={26} color={C.muted} />
                              </div>
                              <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{t('emptyFolder')}</div>
                            </div>
                          ) : documents.length === 0 ? (
                            <div style={{ ...style.empty, padding: '28px 12px' }}>
                              <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 14 }}>{t('firstUploadTitle')}</div>
                              {/* Same add-source dropdown as the table header, so
                                  the entry point is identical everywhere. */}
                              <div style={{ display: 'flex', justifyContent: 'center' }}>
                                <PopoverMenu
                                  align="start"
                                  trigger={<button className="kb-primary" style={style.primary} disabled={busy}><IconPlus />{t('addSource')}</button>}
                                  entries={addSourceMenu}
                                />
                              </div>
                            </div>
                          ) : (
                            <div style={style.empty}>
                              <div style={{ fontSize: 26, marginBottom: 6 }}>📄</div>
                              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>{t('noDocuments')}</div>
                              <div style={{ fontSize: 12 }}>{t('noDocsHint')}</div>
                            </div>
                          )
                        )
                      : (
                          <div className="kb-document-table" style={{ marginTop: 8 }}>
                            <div className="kb-document-table-row" style={style.tableHeadRow}>
                              <Checkbox checked={allChecked} indeterminate={someChecked} onChange={() => toggleAll()} ariaLabel={t('selectAll')} />
                              <span>{t('baseName')}</span>
                              <span>{t('type')}</span>
                              <span>{t('status')}</span>
                              <span>{t('updatedAtColumn')}</span>
                              <span />
                            </div>
                            {renderedDocuments.map(doc => (
                              <div
                                key={doc.id}
                                className="kb-row kb-document-table-row"
                                style={style.tableRow}
                                onClick={() => doc.sourceType === 'directory' ? drillIntoDirectory(doc.id) : void openDocument(doc.id, 'preview')}
                                onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, doc }) }}
                              >
                                <Checkbox
                                  checked={checkedDocIds.has(doc.id)}
                                  onChange={(next) => toggleDoc(doc.id, next)}
                                  ariaLabel={doc.title}
                                />
                                <span style={{ minWidth: 0 }}>
                                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                    {doc.sourceType === 'directory'
                                      ? <span style={docIconStyle('#f5a623')}><IconFolder size={16} /></span>
                                      : (() => {
                                          const visual = doc.sourceType === 'url'
                                            ? { color: '#10b981', icon: fileVisual('page').icon }
                                            : fileVisual(doc.fileName ?? 'text.txt')
                                          const DocIcon = visual.icon
                                          return <span style={docIconStyle(visual.color)}><DocIcon size={15} color={visual.color} /></span>
                                        })()}
                                    <span style={{ minWidth: 0 }}>
                                      <span style={{ ...style.docTitle, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {doc.title}
                                      </span>
                                      <span style={style.docMeta}>
                                        {doc.sourceType === 'directory'
                                          ? `${doc.childCount ?? 0} ${t('docCount')}`
                                          : [`${doc.chunkCount}${t('chunkCount')}`, documentMeasure(doc, t('statsChars'))].filter(Boolean).join(' · ')}
                                      </span>
                                    </span>
                                  </span>
                                </span>
                                <span style={{ fontSize: 12, color: C.muted }}>{docTypeLabel(doc)}</span>
                                {doc.sourceType === 'directory' ? (
                                  importingFolderIds.has(doc.id) ? (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.accent }}>
                                      <span className="kb-spinner" style={{ ...style.spinner, width: 10, height: 10, borderWidth: 2 }} />
                                      {t('statusImporting')}
                                    </span>
                                  ) : doc.indexingPhase !== undefined || optimisticProcessing.has(doc.id) ? (
                                    // The container itself is being rescanned (reindex of a
                                    // source-backed folder) — Cherry's directory preparing.
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.accent }}>
                                      <span className="kb-spinner" style={{ ...style.spinner, width: 10, height: 10, borderWidth: 2 }} />
                                      {doc.indexingPhase === 'parsing' || optimisticProcessing.has(doc.id) ? t('statusParsing') : t('statusProcessing')}
                                    </span>
                                  ) : (
                                    // Cherry's directory completed → ready badge (dsh used a
                                    // bare '—' here, which read as 'no model running').
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: C.success }}>
                                      <IconCheck size={12} />{t('ready')}
                                    </span>
                                  )
                                ) : (() => {
                                  const phase = doc.indexingPhase
                                  const progress = doc.indexingProgress ?? 0
                                  if (phase !== undefined) {
                                    return (
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.accent }}>
                                        <span className="kb-spinner" style={{ ...style.spinner, width: 10, height: 10, borderWidth: 2 }} />
                                        {doc.processingProgress ? processingStageLabel(doc.processingProgress, t) : phase === 'parsing' ? t('statusParsing') : `${t('statusProcessing')} ${progress}%`}
                                      </span>
                                    )
                                  }
                                  if (optimisticProcessing.has(doc.id)) {
                                    // Reindex requested, request in flight — show live feedback
                                    // even before the poll observes the server-side state.
                                    return (
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: C.accent }}>
                                        <span className="kb-spinner" style={{ ...style.spinner, width: 10, height: 10, borderWidth: 2 }} />
                                        {t('statusParsing')}
                                      </span>
                                    )
                                  }
                                  if (doc.status === 'completed') {
                                    return (
                                      <span title={doc.processing?.warnings.map(warning => warning.message).join('\n')} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: doc.processing?.completeness === 'partial' ? C.warn : C.success }}>
                                        <IconCheck size={12} />{doc.processing?.completeness === 'partial' ? t('processingPartial') : t('ready')}
                                      </span>
                                    )
                                  }
                                  if (doc.status === 'pending') {
                                    // Cherry's idle/pending badge: the row exists but indexing has not started.
                                    return (
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: C.muted }}>
                                        {t('statusPending')}
                                      </span>
                                    )
                                  }
                                  if (doc.status === 'failed') {
                                    const reason = failureReasonLabel(doc, t)
                                    return (
                                      <span
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: C.danger }}
                                        tabIndex={0}
                                        role="img"
                                        aria-label={`${t('embeddingFailed')}: ${reason}`}
                                        title={reason}
                                      >
                                        ✕ {t('embeddingFailed')}
                                      </span>
                                    )
                                  }
                                  return (
                                    <span
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: C.muted }}
                                      title={t('lexicalOnlyHint')}
                                    >
                                      {t('lexicalOnly')}
                                    </span>
                                  )
                                })()}
                                <span style={{ fontSize: 11, color: C.muted }}>
                                  {doc.updatedAt !== undefined ? formatRelativeTime(doc.updatedAt, t) : ''}
                                </span>
                                <PopoverMenu
                                  align="end"
                                  trigger={<span className="kb-iconbtn" style={style.iconOnlyButton}><IconMore /></span>}
                                  entries={docRowMenu(doc)}
                                />
                              </div>
                            ))}
                            {hasMoreDocuments && (
                              <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 4px' }}>
                                <button className="kb-row" style={style.button} onClick={() => setDocLimit(v => v + 100)}>
                                  {t('loadMore')} ({renderedDocuments.length}/{visibleDocuments.length})
                                </button>
                              </div>
                            )}
                            {!hasMoreDocuments && visibleDocuments.length > 100 && (
                              <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0', fontSize: 12, color: C.muted }}>
                                {t('listEndReached')}
                              </div>
                            )}
                          </div>
                        )}
                  </div>
                </>
              )}
            </>
          )}
        </main>

        {ragOpen && globalConfig !== null && selectedBase !== null && (
          <SidePanel title={t('baseSettings')} onClose={() => setRagOpen(false)} width={sidePanelWidth} onResizeWidth={onSideResizeStart}>
            <RagConfigPanel
              key={selectedBase.id}
              base={selectedBase}
              globalConfig={globalConfig}
              api={api}
              t={t}
              busy={busy}
              onSaved={saveBaseConfig}
            />
          </SidePanel>
        )}

        {recallOpen && selectedBase !== null && (
          <SidePanel title={t('recallTest')} onClose={() => setRecallOpen(false)} width={sidePanelWidth} onResizeWidth={onSideResizeStart}>
            <RecallPanel
              api={api}
              t={t}
              busy={busy}
              searchQuery={searchQuery}
              hits={hits}
              searchMeta={searchMeta}
              history={recallHistory}
              onQueryChange={setSearchQuery}
              onSearch={(query) => void doSearch(query)}
              onReplay={(query) => void doSearch(query)}
              onRemoveHistory={removeRecallHistory}
              onClearHistory={clearRecallHistory}
            />
          </SidePanel>
        )}
      </div>

      {/* dialogs */}
      {dialog?.kind === 'createBase' && (
        <CreateBaseDialog
          t={t}
          busy={busy}
          onCreate={(name, description) => void createBase(name, description)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'renameBase' && (
        <PromptDialog
          title={t('rename')}
          label={t('baseName')}
          initial={dialog.base.name}
          onOk={(value) => void renameBase(dialog.base, value)}
          busy={busy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'restoreBase' && selectedBase !== null && (
        <RestoreBaseDialog
          defaultName={`${selectedBase.name} (${t('rebuildBase')})`}
          t={t}
          busy={busy}
          onRestore={(name, config) => void restoreBase(name, config)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirmDeleteBase' && (
        <ConfirmDialog
          title={t('delete')}
          message={t('confirmDeleteBase')}
          confirmLabel={t('delete')}
          busy={busy}
          onConfirm={() => void removeBase(dialog.base)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirmDeleteDoc' && (
        <ConfirmDialog
          title={t('delete')}
          message={t('confirmDeleteDoc')}
          confirmLabel={t('delete')}
          busy={busy}
          onConfirm={() => void removeDocument(dialog.doc)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirmCascadeDelete' && (
        <ConfirmDialog
          title={t('confirmCascadeDeleteTitle')}
          message={t('confirmCascadeDelete')}
          details={cascadeImpactDetails([dialog.impact])}
          confirmLabel={t('cascadeDeleteConfirm')}
          busy={busy}
          onConfirm={() => void removeDocument(dialog.doc, true)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirmCascadeBulkDelete' && (
        <ConfirmDialog
          title={t('confirmCascadeBulkDeleteTitle')}
          message={t('confirmCascadeBulkDelete')}
          details={cascadeImpactDetails(dialog.impacts)}
          confirmLabel={`${t('cascadeDeleteConfirm')} (${dialog.count})`}
          busy={busy}
          onConfirm={() => void bulkDelete(true)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirmBulkDelete' && (
        <ConfirmDialog
          title={t('delete')}
          message={t('confirmBulkDelete').replace('{count}', String(dialog.count))}
          confirmLabel={t('bulkDelete')}
          busy={busy}
          onConfirm={() => { setDialog(null); void bulkDelete() }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'addUrl' && (
        <PromptDialog
          title={t('tabUrl')}
          label={t('urlDesc')}
          initial=""
          onOk={(value) => { setDialog(null); addUrl(value) }}
          busy={busy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'addPath' && (
        <PromptDialog
          title={t('tabPath')}
          label={t('pathDesc')}
          initial=""
          onOk={(value) => { setDialog(null); addPath(value) }}
          busy={busy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'editSourcePath' && (
        <PromptDialog
          title={t('sourcePathEdit')}
          label={t('sourcePathPrompt')}
          initial={dialog.initial}
          onOk={(value) => { setDialog(null); editSourcePath(dialog.sourceId, value) }}
          busy={busy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'addText' && (
        <TextDocumentDialog
          t={t}
          busy={busy}
          onCreate={(title, content) => addText(title, content)}
          onClose={() => setDialog(null)}
        />
      )}
      {pendingConflict !== null && (
        <div style={style.modalBackdrop} onClick={() => pendingResolution === null && resolveConflict('cancel')}>
          <div style={style.modal} onClick={(e) => e.stopPropagation()}>
            <div style={style.modalHeader}>
              <strong style={{ fontSize: 14 }}>{t('conflictDialogTitle')}</strong>
            </div>
            <p style={{ fontSize: 13, margin: '0 0 12px', lineHeight: 1.6 }}>
              {t('conflictDialogMessage').replace('{count}', String(pendingConflict.files.length))}
            </p>
            {pendingConflict.conflicts !== undefined && pendingConflict.conflicts.length > 0 && (
              <ul style={{ maxHeight: 200, overflowY: 'auto', margin: '0 0 12px', padding: 0, listStyle: 'none' }}>
                {pendingConflict.conflicts.map((name, index) => (
                  <li
                    key={`${name}-${index}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      fontSize: 12, color: C.text, background: C.surface2,
                      borderRadius: 6, padding: '4px 8px', marginBottom: 4,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ width: 14, height: 14, borderRadius: 3, background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f5a623) 25%, transparent)', flexShrink: 0 }} />
                    {name}
                  </li>
                ))}
              </ul>
            )}
            <div style={{ ...style.actionsRow, justifyContent: 'flex-end' }}>
              <button className="kb-primary" style={style.primary} disabled={pendingResolution !== null} onClick={() => resolveConflict('rename')}>
                {pendingResolution === 'rename' ? t('resolvingConflict') : t('conflictKeepAll')}
              </button>
              <button className="kb-danger-primary" style={style.primaryDanger} disabled={pendingResolution !== null} onClick={() => resolveConflict('replace')}>
                {pendingResolution === 'replace' ? t('resolvingConflict') : t('conflictReplaceAll')}
              </button>
              <button style={style.button} disabled={pendingResolution !== null} onClick={() => resolveConflict('cancel')}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={FILE_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          // Cherry parity: an interactive FILE pick is capped at 20 items — an
          // oversized selection is REJECTED whole with a friendly hint (not
          // silently truncated; directory imports are uncapped).
          const picked = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (picked.length > MAX_FILES) {
            notify('warning', t('tooManyFiles').replace('{count}', String(MAX_FILES)))
            return
          }
          void runFileImport(picked).catch(reportImportFailure)
        }}
      />
      <input
        ref={dirInputRef}
        type="file"
        multiple
        // @ts-expect-error webkitdirectory is a Chromium-only attribute for a native folder picker
        webkitdirectory=""
        style={{ display: 'none' }}
        onChange={(e) => {
          // No item cap on directory imports (Cherry: a folder is one source and
          // the whole tree is processed; truncating here silently dropped files).
          const picked = Array.from(e.target.files ?? [])
          e.target.value = ''
          void runDirectoryImport(picked)
        }}
      />

      {contextMenu !== null && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entries={docRowMenu(contextMenu.doc)}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  )
}

function accentSoftText(): string {
  return 'color-mix(in srgb, var(--dsw-alias-brand-primary, #3b6ef6) 10%, transparent)'
}

/** Localized failure reason for a failed row (Cherry's code → i18n, fallback free text). */
function failureReasonLabel(doc: DocumentSummary, t: Translate): string {
  switch (doc.errorCode) {
    case 'interrupted':
      return t('errorInterrupted')
    case 'dimension_mismatch':
      return `${t('errorDimensionMismatch')}: ${doc.embeddingError ?? ''}`
    case 'parse_failed':
      return `${t('errorParseFailed')}: ${doc.embeddingError ?? ''}`
    case 'embedding_provider':
      return `${t('errorEmbeddingProvider')}: ${doc.embeddingError ?? ''}`
    default:
      return doc.embeddingError ?? t('embeddingFailed')
  }
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false
  for (const value of a) if (!b.has(value)) return false
  return true
}

function RecallPanel(props: {
  api: KnowledgeApi
  t: Translate
  busy: boolean
  searchQuery: string
  hits: SearchHit[]
  searchMeta: { reranked: boolean; elapsedMs: number; rerank?: RerankStatus; retrieval?: SearchResult['retrieval'] } | null
  history: readonly RecallEntry[]
  onQueryChange: (value: string) => void
  onSearch: (query: string) => void
  onReplay: (query: string) => void
  onRemoveHistory: (id: number) => void
  onClearHistory: () => void
}): JSX.Element {
  const { t } = props
  const [historyOpen, setHistoryOpen] = useState(false)
  const hasHistory = props.history.length > 0
  const canSearch = props.searchQuery.trim().length > 0 && !props.busy
  const topScore = props.hits.length > 0 ? Math.max(...props.hits.map(hit => hit.score)) : 0

  const retrieval = props.searchMeta?.retrieval
  const failedLanes = (['lexical', 'vector'] as const).filter(lane => retrieval && !retrieval[lane].succeeded && (retrieval[lane].attempted || retrieval[lane].errorCode !== undefined))
  const retrievalFailed = failedLanes.length > 0 && !retrieval?.lexical.succeeded && !retrieval?.vector.succeeded
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, flex: 1 }}>
      {/* search bar */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${C.border}`, borderRadius: 8, padding: '6px 10px', background: C.surface }}>
          <IconSearch size={14} color={C.muted} />
          <input
            style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: 13, color: C.text, minWidth: 0 }}
            placeholder={t('searchPlaceholder')}
            value={props.searchQuery}
            onChange={(e) => props.onQueryChange(e.target.value)}
            onFocus={() => setHistoryOpen(hasHistory)}
            onKeyDown={(e) => { if (e.key === 'Enter' && canSearch) props.onSearch(props.searchQuery) }}
          />
          {hasHistory && (
            <button
              style={{ ...style.iconOnlyButton, width: 22, height: 22 }}
              onClick={() => setHistoryOpen(v => !v)}
              aria-label={t('recallHistory')}
            >🕘</button>
          )}
        </div>
        <button className="kb-primary" style={style.primary} disabled={!canSearch} onClick={() => props.onSearch(props.searchQuery)}>⚡{t('searchButton')}</button>

        {hasHistory && historyOpen && (
          <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 40, maxHeight: 220, overflowY: 'auto', background: C.overlay, border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: '0 10px 32px rgba(0,0,0,0.18)', padding: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 8px' }}>
              <span style={{ fontSize: 11, color: C.muted }}>{t('recallHistory')}</span>
              <button style={{ border: 'none', background: 'transparent', color: C.danger, cursor: 'pointer', fontSize: 11 }} onClick={props.onClearHistory}>{t('recallHistoryClear')}</button>
            </div>
            {props.history.map(entry => (
              <div key={entry.id} className="kb-row" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 7, cursor: 'pointer' }} onClick={() => { props.onReplay(entry.query); setHistoryOpen(false) }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>🕘 {entry.query}</span>
                <button
                  style={{ border: 'none', background: 'transparent', color: C.muted, cursor: 'pointer', fontSize: 12 }}
                  aria-label={t('recallHistoryRemove')}
                  onClick={(e) => { e.stopPropagation(); props.onRemoveHistory(entry.id) }}
                >✕</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* body */}
      {props.busy ? (
        <div style={{ ...style.empty, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <span className="kb-spinner" style={style.spinner} />
          <span>{t('recallSearching')}</span>
        </div>
      ) : props.searchMeta === null ? (
        <div style={{ ...style.empty, flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{t('recallEmptyTitle')}</div>
          <div style={{ fontSize: 12 }}>{t('recallEmptyDesc')}</div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }} className="kb-scroll">
          {failedLanes.length > 0 && (
            <div role={retrievalFailed ? 'alert' : 'status'} style={{ marginBottom: 10, color: C.danger, fontSize: 12 }}>
              {t(retrievalFailed ? 'recallRetrievalFailed' : 'recallRetrievalPartial')} · {failedLanes.map(lane => t(lane === 'lexical' ? 'recallLexical' : 'recallVector')).join(' / ')}
            </div>
          )}
          {props.searchMeta.rerank?.status === 'degraded' && (
            <div style={{ marginBottom: 10, padding: '8px 10px', borderRadius: 8, border: '1px solid #d9a441', background: 'color-mix(in srgb, #d9a441 12%, transparent)', color: C.text, fontSize: 12, lineHeight: 1.5 }}>
              ⚠ {props.searchMeta.rerank.error?.message ?? 'Rerank unavailable; using the original retrieval order.'}
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, fontSize: 12, color: C.muted, paddingBottom: 8, borderBottom: `1px solid ${C.border}`, marginBottom: 8 }}>
            {!retrievalFailed && <span>✨ {props.hits.length} {t('recallResultsSuffix')}</span>}
            <span>⏱ {props.searchMeta.elapsedMs}ms</span>
            {props.searchMeta.rerank?.status === 'applied' && <span>{t('reranked')} · {props.searchMeta.rerank.elapsedMs ?? 0}ms</span>}
            {!retrievalFailed && <span>{t('recallTopScore')}: {Math.round(topScore * 100)}%</span>}
          </div>
          {props.hits.map((hit, index) => (
            <RecallResultCard key={hit.chunkId} api={props.api} hit={hit} index={index} t={t} />
          ))}
        </div>
      )}
    </div>
  )
}

function RecallResultCard(props: { api: KnowledgeApi; hit: SearchHit; index: number; t: Translate }): JSX.Element {
  const { hit, index, t } = props
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  // Keep the collapsed scan view and copied citation anchored to the
  // canonical hit. Only the explicit detail view expands into the exact
  // before → anchor → after evidence sequence used by the service.
  const displayText = expanded && hit.contextWindow !== undefined
    ? serializeContextWindow(hit.contextWindow)
    : hit.text
  const copy = async (): Promise<void> => {
    try {
      // Copy a full Markdown citation (quote + source) so the excerpt can be
      // pasted into the conversation with its traceable source line.
      await navigator.clipboard.writeText(citationMarkdown(hit, t))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard unavailable — ignore
    }
  }
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, background: C.surface, marginBottom: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: 6, background: C.surface2, color: C.muted, fontSize: 12, flexShrink: 0 }}>{index + 1}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 }}>
          <IconBook size={13} color={C.muted} />
          <span style={{ fontSize: 12, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hit.documentTitle}</span>
          <span style={{ fontSize: 12, color: C.muted, flexShrink: 0 }}>#{hit.index + 1}</span>
        </span>
        <span style={{ fontSize: 12, color: C.muted, width: 96, textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{t('recallRelevance')} {Math.round(hit.score * 100)}%</span>
        <button style={{ ...style.iconOnlyButton, width: 20, height: 20 }} aria-label={t('recallCopy')} onClick={() => void copy()}>
          {copied ? <IconCheck size={12} color={C.success} /> : '⧉'}
        </button>
        <button style={{ ...style.iconOnlyButton, width: 20, height: 20 }} aria-label={t(expanded ? 'recallCollapse' : 'recallExpand')} onClick={() => setExpanded(v => !v)}>
          {expanded ? '▴' : '▾'}
        </button>
      </div>
      <div style={{ padding: '0 10px 10px' }}>
        <p style={{
          margin: 0, fontSize: 13, color: C.muted, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          ...(expanded ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
        }}>{displayText}</p>
        <SourceReferences api={props.api} documentId={hit.docId} spans={hit.sourceSpans} t={t} />
      </div>
    </div>
  )
}

// ── empty-detail change log ──────────────────────────────────────────────────



function SidePanel(props: {
  title: string
  onClose: () => void
  children: React.ReactNode
  width?: number
  onResizeWidth?: (event: React.MouseEvent) => void
}): JSX.Element {
  const resizable = props.onResizeWidth !== undefined
  return (
    <div style={style.sidePanelScrim} onClick={props.onClose}>
      <div
        style={{ ...style.sidePanel, width: props.width ?? 460, flexDirection: 'row' }}
        onClick={(e) => e.stopPropagation()}
      >
        {resizable && (
          <div
            className="kb-sash"
            onMouseDown={props.onResizeWidth}
            style={{
              width: 8, cursor: 'col-resize', flexShrink: 0, alignSelf: 'stretch',
              position: 'relative', zIndex: 6, borderRight: `1px solid ${C.border}`,
            }}
            title="Drag to resize"
            aria-label="Drag to resize"
          />
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={style.sidePanelHeader}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{props.title}</span>
            <button className="kb-row" style={style.closeButton} onClick={props.onClose} aria-label="close">✕</button>
          </div>
          <div style={style.sidePanelBody} className="kb-scroll">{props.children}</div>
        </div>
      </div>
    </div>
  )
}

function StatChip(props: { value: string | number; label: string; title?: string }): JSX.Element {
  return (
    <span style={style.statChip} title={props.title}>
      <span style={style.statValue}>{props.value}</span>
      <span style={style.statLabel}>{props.label}</span>
    </span>
  )
}

function Checkbox(props: {
  checked: boolean
  indeterminate?: boolean
  onChange: (next: boolean) => void
  ariaLabel?: string
}): JSX.Element {
  const active = props.checked || props.indeterminate === true
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={props.indeterminate === true ? 'mixed' : props.checked}
      aria-label={props.ariaLabel}
      style={{ ...style.checkbox, ...(active ? style.checkboxOn : {}) }}
      onClick={(e) => { e.stopPropagation(); props.onChange(!props.checked) }}
    >
      {props.indeterminate === true ? '–' : props.checked ? <IconCheck size={10} /> : null}
    </button>
  )
}

function DocumentDetailPanel(props: {
  doc: DocumentSummary
  api: KnowledgeApi
  rawText: string | null
  rawTextTruncated: boolean
  chunks: ChunkView[]
  t: Translate
  initialMode: 'preview' | 'chunks'
  onBack: () => void
  onLoadMoreChunks: () => void
}): JSX.Element {
  const { doc, t } = props
  const [mode, setMode] = useState<'preview' | 'chunks' | 'evidence'>(props.initialMode)
  const [pageIndex, setPageIndex] = useState(0)
  const showPage = (index: number): void => { setPageIndex(index); setMode('preview') }
  const [chunkExpansion, setChunkExpansion] = useState(collapsedChunkExpansion)
  const chunkIds = useMemo(() => props.chunks.map(chunk => chunk.id), [props.chunks])
  const anyChunkExpanded = chunkExpansion.allExpanded || chunkExpansion.expandedChunkIds.size > 0
  const visual = doc.sourceType === 'url'
    ? { color: '#10b981', icon: fileVisual('page').icon }
    : fileVisual(doc.fileName ?? 'text.txt')
  const DocIcon = visual.icon
  const chunksTruncated = props.chunks.length < doc.chunkCount
  // PDF rows preview through an embedded viewer (Cherry's in-panel file
  // preview): the raw bytes are fetched and served to the browser's native
  // PDF viewer via a blob URL. Fetching the bytes (instead of pointing the
  // iframe at the raw route) sidesteps Content-Disposition entirely — a
  // stale host would otherwise make the iframe download instead of display.
  const isPdfPreview = doc.sourceType === 'file' && (doc.fileName ?? '').toLowerCase().endsWith('.pdf')
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [pdfPreviewError, setPdfPreviewError] = useState<string | null>(null)
  useEffect(() => {
    if (!isPdfPreview || mode !== 'preview') return
    let disposed = false
    let objectUrl: string | null = null
    setPdfUrl(null)
    setPdfPreviewError(null)
    void fetch(props.api.rawDocumentUrl(doc.id), { signal: AbortSignal.timeout(30_000) })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const blob = await response.blob()
        // Cherry caps the in-panel viewer at 100 MB and falls back to the
        // system app; here the fallback is a download of the same bytes.
        if (blob.size > PDF_PREVIEW_MAX_BYTES) {
          setPdfPreviewError(t('pdfTooLarge'))
          return
        }
        if (disposed) return
        objectUrl = URL.createObjectURL(blob)
        setPdfUrl(objectUrl)
      })
      .catch((error: unknown) => {
        if (!disposed) setPdfPreviewError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      disposed = true
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
    }
  }, [doc.id, isPdfPreview, mode, props.api, t])
  const tabStyle = (active: boolean): CSSProperties => ({
    border: 'none',
    background: active ? accentSoftText() : 'transparent',
    color: active ? C.accent : C.muted,
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 6,
  })
  return (
    <div style={style.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <button className="kb-row" style={style.button} onClick={props.onBack}>← {t('back')}</button>
        <span style={docIconStyle(visual.color)}><DocIcon size={16} color={visual.color} /></span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ ...style.docTitle, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {doc.title}
          </span>
          <span style={style.docMeta}>{[`${doc.chunkCount}${t('chunkCount')}`, documentMeasure(doc, t('statsChars'))].filter(Boolean).join(' · ')}</span>
        </span>
        <span style={{ display: 'flex', gap: 2, background: C.surface2, borderRadius: 8, padding: 2, flexShrink: 0 }}>
          <button className="kb-row" style={tabStyle(mode === 'preview')} onClick={() => setMode('preview')}>{t('preview')}</button>
          <button className="kb-row" style={tabStyle(mode === 'chunks')} onClick={() => setMode('chunks')}>{t('chunks')} ({doc.chunkCount})</button>
          {doc.processing ? <button className="kb-row" style={tabStyle(mode === 'evidence')} onClick={() => setMode('evidence')}>{t('evidence')}</button> : null}
        </span>
      </div>

      <ProcessingSummary processing={doc.processing} t={t} />
      <div className="kb-scroll" style={{ maxHeight: 'calc(100vh - 250px)', overflowY: 'auto' }}>
        {mode === 'evidence' ? <EvidenceInspector key={`${doc.id}-${doc.processing?.revision}`} api={props.api} documentId={doc.id} revision={doc.processing?.revision} t={t} onPage={showPage} /> : mode === 'preview' ? (
          isPdfPreview ? (
            pdfPreviewError !== null ? (
              <div style={style.empty}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.danger, marginBottom: 6 }}>{t('pdfPreviewFailed')}</div>
                <div style={{ fontSize: 12, color: C.muted, wordBreak: 'break-all' }}>{pdfPreviewError}</div>
              </div>
            ) : pdfUrl === null ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 320 }}>
                <span className="kb-spinner" style={{ ...style.spinner, width: 22, height: 22, borderWidth: 3 }} />
              </div>
            ) : (
              <iframe
                src={`${pdfUrl}#page=${pageIndex + 1}`}
                title={doc.title}
                style={{
                  width: '100%',
                  height: 'calc(100vh - 320px)',
                  minHeight: 420,
                  border: `1px solid ${C.border}`,
                  borderRadius: 8,
                  background: '#fff',
                }}
              />
            )
          ) : (
          <>
            {props.rawTextTruncated && (
              <div style={{ ...style.warningHint, marginBottom: 8 }}>
                {t('previewTruncated').replace('{count}', String(PREVIEW_RAW_TEXT_LIMIT))}
              </div>
            )}
            {props.rawText === null || props.rawText === '' ? (
              <div style={style.empty}>{t('noDocsHint')}</div>
            ) : (
              <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0, color: C.text, lineHeight: 1.6, wordBreak: 'break-word', fontFamily: 'inherit' }}>{props.rawText}</pre>
            )}
          </>
          )
        ) : (
          <>
            {chunksTruncated && (
              <div style={{ ...style.warningHint, marginBottom: 8 }}>
                {t('chunksTruncated').replace('{loaded}', String(props.chunks.length)).replace('{total}', String(doc.chunkCount))}
              </div>
            )}
            {props.chunks.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginBottom: 8 }}>
                <button
                  type="button"
                  className="kb-row"
                  style={{ ...style.button, padding: '4px 8px', fontSize: 11, ...(chunkExpansion.allExpanded ? { opacity: 0.5, cursor: 'default' } : {}) }}
                  disabled={chunkExpansion.allExpanded}
                  onClick={() => setChunkExpansion(expandAllChunks())}
                >
                  {t('chunksExpandAll')}
                </button>
                <button
                  type="button"
                  className="kb-row"
                  style={{ ...style.button, padding: '4px 8px', fontSize: 11, ...(!anyChunkExpanded ? { opacity: 0.5, cursor: 'default' } : {}) }}
                  disabled={!anyChunkExpanded}
                  onClick={() => setChunkExpansion(collapseAllChunks())}
                >
                  {t('chunksCollapseAll')}
                </button>
              </div>
            )}
            {props.chunks.length === 0 ? (
              <div style={style.empty}>{t('lexicalOnly')}</div>
            ) : (
              props.chunks.map(chunk => {
                const expanded = isChunkExpanded(chunkExpansion, chunk.id)
                const bodyId = chunkPreviewBodyId(doc.id, chunk.id)
                const toggleLabel = t(expanded ? 'chunkCollapse' : 'chunkExpand')
                return (
                  <div key={chunk.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, marginBottom: 8, background: C.surface }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: `1px solid ${C.border}` }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 20, height: 20, padding: '0 6px', borderRadius: 5, background: C.accent, color: 'var(--dsw-alias-label-primary-foreground, #fff)', fontSize: 11, fontWeight: 600 }}>{chunk.index + 1}</span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {chunk.heading !== undefined ? chunk.heading : ''}
                      </span>
                      <span style={{ fontSize: 11, color: C.muted, flexShrink: 0 }}>{estimateTokens(chunk.text)} tokens</span>
                      <button
                        type="button"
                        className="kb-iconbtn"
                        style={{ ...style.iconOnlyButton, width: 22, height: 22, flexShrink: 0 }}
                        aria-label={toggleLabel}
                        title={toggleLabel}
                        aria-expanded={expanded}
                        aria-controls={bodyId}
                        onClick={() => setChunkExpansion(current => toggleChunkExpansion(current, chunkIds, chunk.id))}
                      >
                        {expanded ? '▴' : '▾'}
                      </button>
                    </div>
                    <p id={bodyId} style={{
                      margin: 0, padding: '8px 10px', fontSize: 13, color: C.muted, lineHeight: 1.6,
                      whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                      ...(expanded ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }),
                    }}>{chunk.text}</p>
                    <div style={{ padding: '0 10px 8px' }}><SourceReferences api={props.api} documentId={doc.id} spans={chunk.sourceSpans} t={t} revision={doc.processing?.revision} onPage={isPdfPreview ? showPage : undefined} /></div>
                  </div>
                )
              })
            )}
            {chunksTruncated && props.chunks.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 10px' }}>
                <button className="kb-row" style={style.button} onClick={props.onLoadMoreChunks}>
                  {t('loadMoreChunks')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Markdown citation block for one search hit: quote + source line. */
function citationMarkdown(hit: SearchHit, t: Translate): string {
  const quote = hit.text.split('\n').map(line => `> ${line}`).join('\n')
  const source = hit.heading !== undefined && hit.heading.length > 0
    ? `${hit.documentTitle} / ${hit.heading}`
    : hit.documentTitle
  return `${quote}\n>\n> — ${source}${t('citationSource').replace('{id}', hit.baseId)}`
}

function documentMeasure(doc: Pick<DocumentSummary, 'sourceType' | 'charCount' | 'fileBytes'>, charLabel: string): string | undefined {
  if (doc.sourceType === 'file') return doc.fileBytes === undefined ? undefined : formatSize(doc.fileBytes)
  return `${doc.charCount.toLocaleString()} ${charLabel}`
}

/** Rough token estimate matching the host's heuristic (CJK ≈ 1.5 chars, latin ≈ 4). */
function estimateTokens(text: string): number {
  const cjk = (text.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g) ?? []).length
  const latin = text.length - cjk
  return Math.max(1, Math.ceil(cjk / 1.5 + latin / 4))
}
