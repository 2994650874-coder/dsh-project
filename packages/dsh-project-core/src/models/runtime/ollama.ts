/**
 * Ollama model management — pull models through the Ollama API with live
 * progress (NDJSON stream over POST /api/pull), list installed models
 * (GET /api/tags). Pulled models are selectable as the embedding provider
 * (provider `ollama`) and as local captioning VLMs, fully offline.
 * @module dsh-project-core/models/ollama
 */

import { httpFetch } from './net.js'

export interface OllamaPullStatus {
  status: 'idle' | 'pulling' | 'ready' | 'error'
  /** 0–100 download progress while `pulling`. */
  progress: number
  message: string
}

/** Live pull state per model name (settings poller drives the UI). */
const ollamaPullStatus = new Map<string, OllamaPullStatus>()
/** One in-flight pull per model (concurrent callers share it). */
const ollamaPullInFlight = new Map<string, Promise<void>>()
/** Abort handles for in-flight pulls (cancel support). */
const ollamaPullAborts = new Map<string, AbortController>()

/**
 * Upper bound on remembered per-model status.
 *
 * Every pull writes an entry and nothing removes it, so a process that has pulled
 * many models — including ones later deleted — keeps a row for each one forever.
 * Model names are user-chosen strings, so unlike project ids they can be
 * unbounded across a long-lived process. Evicting the oldest settled entry costs
 * nothing: an absent entry already reads as `idle`, which is the state a finished
 * pull is in.
 */
const MAX_TRACKED_MODELS = 128

/** Record one model's status, keeping the map bounded. */
function rememberStatus(model: string, status: OllamaPullStatus): void {
  // Re-insert so the newest entry moves to the end: Map preserves insertion
  // order, so the front of the map is the least recently touched model.
  ollamaPullStatus.delete(model)
  ollamaPullStatus.set(model, status)
  if (ollamaPullStatus.size <= MAX_TRACKED_MODELS) return
  // Collect eviction candidates first, then delete — never loop while mutating
  // the structure being iterated. A live pull is skipped, not treated as a stop,
  // so one active download at the front cannot pin every older entry.
  const evictable: string[] = []
  for (const key of ollamaPullStatus.keys()) {
    if (evictable.length >= ollamaPullStatus.size - MAX_TRACKED_MODELS) break
    if (!ollamaPullInFlight.has(key)) evictable.push(key)
  }
  for (const key of evictable) ollamaPullStatus.delete(key)
}

/** 6h ceiling for a slow full-model pull (no per-attempt timeout in practice). */
const PULL_TIMEOUT_MS = 6 * 60 * 60_000

export function getOllamaPullStatus(model: string, baseUrl = ''): OllamaPullStatus {
  return ollamaPullStatus.get(pullKey(model, baseUrl)) ?? { status: 'idle', progress: 0, message: '' }
}

function ollamaBase(baseUrl: string): string {
  return (baseUrl.trim() === '' ? 'http://127.0.0.1:11434' : baseUrl.trim()).replace(/\/+$/, '')
}

function pullKey(model: string, baseUrl: string): string {
  return JSON.stringify([ollamaBase(baseUrl), model])
}

/** An installed Ollama model (name + on-disk size in bytes when reported). */
export interface OllamaModelInfo {
  name: string
  size?: number
}

/** List models already installed in the Ollama server (with sizes when reported). */
export async function listOllamaModels(baseUrl: string): Promise<OllamaModelInfo[]> {
  const response = await httpFetch(`${ollamaBase(baseUrl)}/api/tags`, { timeoutMs: 30000 })
  if (!response.ok) throw new Error(`ollama tags failed: HTTP ${response.status}`)
  const json = (await response.json()) as { models?: Array<{ name?: string; size?: number }> }
  return (json.models ?? [])
    .map(model => ({
      name: model.name ?? '',
      ...(typeof model.size === 'number' && model.size > 0 ? { size: model.size } : {}),
    }))
    .filter(model => model.name !== '')
}

/** Delete an installed model (Ollama refuses models that are currently running). */
export async function deleteOllamaModel(model: string, baseUrl: string): Promise<void> {
  const response = await httpFetch(`${ollamaBase(baseUrl)}/api/delete`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
    timeoutMs: 120000,
  })
  if (!response.ok) {
    throw new Error(`ollama delete failed: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`)
  }
  // Drop the tracked status with the model. A deleted model has no state to
  // report, and leaving a `ready` entry behind would both mislead the panel and
  // keep the name alive after the user removed it.
  ollamaPullStatus.delete(pullKey(model, baseUrl))
}

/**
 * Pull a model from Ollama's registry with streamed progress. Idempotent per
 * model while a pull is in flight; progress is observed through
 * {@link getOllamaPullStatus}. Failures land in the status map (never
 * swallowed) and rethrow. {@link cancelOllamaPull} aborts the stream; the
 * partial download stays in Ollama's store (it resumes on the next pull).
 */
export async function pullOllamaModel(model: string, baseUrl: string): Promise<void> {
  const key = pullKey(model, baseUrl)
  const existing = ollamaPullInFlight.get(key)
  if (existing !== undefined) return existing
  const run = (async (): Promise<void> => {
    rememberStatus(key, { status: 'pulling', progress: 0, message: '' })
    const controller = new AbortController()
    ollamaPullAborts.set(key, controller)
    // Distinguish the watchdog abort from a user cancel: a timeout is a
    // failure, a cancel is a deliberate stop.
    let timedOut = false
    const watchdog = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, PULL_TIMEOUT_MS)
    try {
      const response = await fetch(`${ollamaBase(baseUrl)}/api/pull`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: true }),
        signal: controller.signal,
      })
      if (!response.ok) {
        throw new Error(`ollama pull failed: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`)
      }
      // NDJSON stream: { status: 'pulling'|'success'|..., total, completed }.
      // TextDecoder streaming avoids re-encoding each chunk; cancellation
      // surfaces as an AbortError from the stream iterator.
      if (response.body === null) throw new Error('ollama pull returned an empty response')
      const decoder = new TextDecoder()
      let buffer = ''
      let completed = false
      const onLine = (line: string): void => {
        if (line.trim() === '') return
        const event = JSON.parse(line) as { status?: string; total?: number; completed?: number; error?: string }
        if (typeof event.error === 'string' && event.error !== '') throw new Error(event.error)
        if (event.status === 'success' || event.status === 'ready') {
          completed = true
        } else if (typeof event.total === 'number' && event.total > 0) {
          const progress = Math.min(100, Math.round(((event.completed ?? 0) / event.total) * 100))
          rememberStatus(key, { status: 'pulling', progress, message: event.status ?? '' })
        } else if (event.status !== undefined) {
          rememberStatus(key, { status: 'pulling', progress: 0, message: event.status })
        }
      }
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        if (buffer.length > 1_000_000) throw new Error('ollama pull progress line is too large')
        for (const line of lines) onLine(line)
      }
      onLine(buffer + decoder.decode())
      if (!completed) throw new Error('ollama pull ended without reporting success')
      rememberStatus(key, { status: 'ready', progress: 100, message: '' })
    } catch (error) {
      const aborted = controller.signal.aborted
      rememberStatus(key, {
        status: timedOut ? 'error' : aborted ? 'idle' : 'error',
        progress: 0,
        message: timedOut ? 'pull timed out' : aborted ? '' : error instanceof Error ? error.message : String(error),
      })
      if (aborted || timedOut) return
      throw error
    } finally {
      clearTimeout(watchdog)
      ollamaPullAborts.delete(key)
    }
  })()
  ollamaPullInFlight.set(key, run)
  // The finally chain must not leak a rejection: `run.finally(...)` yields a
  // NEW promise that rejects when `run` rejects (e.g. the Ollama server went
  // away mid-pull) — leaving it `void` would trigger Node's
  // unhandledRejection and kill the whole DSH process.
  void run.finally(() => { ollamaPullInFlight.delete(key) }).catch(() => {})
  return run
}

/** Abort an in-flight pull: the stream closes, the status resets to idle. */
export function cancelOllamaPull(model: string, baseUrl = ''): void {
  ollamaPullAborts.get(pullKey(model, baseUrl))?.abort()
}

/**
 * Every pull currently in flight, for the settings panel to restore its
 * progress cards after a close/reopen (the UI state is per-component; the
 * pull itself lives here in the service and survives panel close).
 */
export function activeOllamaPulls(baseUrl = ''): Array<{ model: string; status: OllamaPullStatus['status']; progress: number; message: string }> {
  const pulls: Array<{ model: string; status: OllamaPullStatus['status']; progress: number; message: string }> = []
  const base = ollamaBase(baseUrl)
  for (const [key, status] of ollamaPullStatus) {
    if (status.status !== 'pulling') continue
    const [endpoint, model] = JSON.parse(key) as [string, string]
    if (endpoint === base) pulls.push({ model, ...status })
  }
  return pulls
}
