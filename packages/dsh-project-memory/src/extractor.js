/**
 * Durable, project-bound harvesting from committed DSH events. Model output is
 * interpreted against the leased event batch before it can update memory.
 */
import { randomUUID } from 'node:crypto'
import { captureEvidence, collectText, sanitizedText } from './extract.js'
import { embedBatch, embeddingProfile } from './recall.js'
import { buildTurnPrompt, completeTurns, readBatchOutput, validateCoreUpdates } from './turn-extraction.js'

const IDLE_MS = 15000
const MAX_JOBS_PER_DRAIN = 12

export function createExtractor({
  store, scopeOf, canUseProject = () => true, resolveModel, llm, embedConfig, getRuntime,
  onMemoryChanged, getPolicy, locateTurns, transferring, now = Date.now, log = console,
}) {
  const sessionProjects = new Map()
  const stepScopes = new Map()
  const lifecycle = new AbortController()
  let draining

  function onEvent(session, event) {
    const sessionId = session?.id
    if (!sessionId || lifecycle.signal.aborted || session.isOwnSeq?.(event.seq) === false) return
    const scope = scopeOf(sessionId, session)
    if (event?.type === 'step/start') {
      stepScopes.set(sessionId, { projectId: scope?.scope, step: event.data?.step, turn: event.data?.turn })
      return
    }
    const step = stepScopes.get(sessionId)
    const sameStep = step && (event.data?.step === undefined || (step.step === event.data.step && step.turn === event.data.turn))
    const projectId = sameStep ? step.projectId : scope?.scope
    if (!projectId || !canUseProject(projectId)) return

    // An empty terminal assistant message invalidates earlier intermediate text.
    const source = captureEvidence(event) ?? (event.type === 'assistant/message' && Number.isSafeInteger(event.seq)
      ? { format: 1, seq: event.seq, kind: 'assistant', text: '' } : undefined)
    if (!source) return

    if (store.captureEvent(projectId, sessionId, source, now()) > 0) store.notifyManagement?.(projectId)
    const projects = sessionProjects.get(sessionId) ?? new Set()
    projects.add(projectId)
    sessionProjects.set(sessionId, projects)
  }

  function onSessionIdle(session, turnEndSeq, reason) {
    const sessionId = session?.id
    const projects = sessionProjects.get(sessionId)
    sessionProjects.delete(sessionId)
    stepScopes.delete(sessionId)
    const policy = getPolicy?.()
    const scoped = scopeOf(sessionId, session)?.scope
    const collected = new Set(projects)
    if (scoped) collected.add(scoped)
    for (const projectId of collected) {
      if (canUseProject(projectId) && store.canCaptureSession(projectId, sessionId)) {
        if (store.noteCompletedTurn(projectId, sessionId, turnEndSeq, reason)) store.notifyManagement?.(projectId)
      }
    }
    if (policy?.captureMode === 'interval' || policy?.turnsPerBatch > 1) return drainTasks()
    for (const projectId of collected) {
      if (!canUseProject(projectId)) continue
      while (store.sealInbox(projectId, { sessionId }) > 0) {
        // The batches are already durable before model inference begins.
      }
    }
    return drainTasks()
  }

  async function extractTask(projectId, task) {
    const sessionId = task.session_id
    const events = (Array.isArray(task.payload.events) ? task.payload.events : [])
      .map(event => captureEvidence(event, true)).filter(Boolean).sort((a, b) => a.seq - b.seq)
    const endSeq = task.payload.lastSeq ?? events.at(-1)?.seq
    const turns = completeTurns(events)
    if (turns.length === 0) return store.commitExtraction(projectId, sessionId, endSeq, [], task)
    const selection = resolveModel?.(sessionId)
    if (selection === undefined || llm === undefined) throw new Error('No extraction model available')
    const signal = AbortSignal.any([lifecycle.signal, AbortSignal.timeout(75000)])
    const positions = turns.map(({ users: [first, ...rest], assistant }) => ({
      user: first.seq, assistant: assistant.seq,
      ...(rest.length ? { additionalUsers: rest.map(user => user.seq) } : {}),
    }))
    const numbers = await locateTurns?.(sessionId, positions, signal)
    signal.throwIfAborted()
    if (!canUseProject(projectId)) return false

    const evidenceEvents = turns.flatMap(turn => [...turn.users, turn.assistant])
    const candidates = new Map()
    const coreIds = store.coreIds(projectId)
    for (const event of evidenceEvents.slice(-6)) {
      for (const hit of store.search(projectId, event.text, 6)) {
        if (!coreIds.has(hit.id)) continue
        candidates.set(hit.fact_key, { id: hit.id, fact_key: hit.fact_key, version: hit.version, content: hit.content.slice(0, 350), scope: hit.scope })
      }
    }
    if (coreIds.size && candidates.size < 6) {
      for (const hit of store.recentRecallableCore(projectId, 6)) {
        if (candidates.size >= 6) break
        if (candidates.has(hit.fact_key)) continue
        candidates.set(hit.fact_key, { id: hit.id, fact_key: hit.fact_key, version: hit.version, content: hit.content.slice(0, 350), scope: hit.scope })
      }
    }
    const related = [...candidates.values()].slice(0, 6)
    const currentOverview = store.sessionOverview(projectId, sessionId) ?? null
    const turnInput = turns.map(({ users: [first, ...rest], assistant }) => ({
      source_seq: first.seq, user: first.text,
      ...(rest.length ? { additional_users: rest.map(user => ({ source_seq: user.seq, user: user.text })) } : {}),
      assistant: assistant.text,
    }))
    const text = JSON.stringify({
      context: { related_memories: related, session_summary: currentOverview,
        previous_batch_summary: store.recentTurnSummary(projectId, sessionId, turns[0].users[0].seq) ?? null },
      body: { turns: turnInput },
    })
    async function request(prompt, input, maxTokens) {
      store.noteExtractionRequest(projectId, sessionId, task.id)
      let usage
      try {
        return await collectText(llm.stream({
          provider: selection.provider, model: selection.model,
          ...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
          ...(maxTokens === undefined ? {} : { maxTokens }),
          messages: ['system', 'user'].map((role, index) => ({ id: randomUUID(), role,
            source: { kind: 'dsh-project-memory-extract' }, content: [{ type: 'text', text: index === 0 ? prompt : input }],
          })),
          purpose: 'memory-extraction', signal,
        }), sample => { usage = sample })
      } finally {
        if (usage && canUseProject(projectId)) store.noteExtractionUsage(projectId, sessionId, usage, task.id)
      }
    }
    const answer = await request(buildTurnPrompt(store.assistantInstruction(projectId)), text, 1600)
    signal.throwIfAborted()
    if (!canUseProject(projectId)) return false
    const parsed = readBatchOutput(answer)
    let summary = parsed.batchSummary
    if (!summary || [...summary].length > 100) {
      const retry = await request('将这条批次摘要压缩到100字符以内。保留关键词和状态，只返回 JSON 对象 {"batch_summary":"…"}。',
        JSON.stringify({ batch_summary: summary, turns: turnInput }), 400)
      summary = readBatchOutput(retry).batchSummary
      if (!summary || [...summary].length > 100) throw Error("Batch summary exceeds its budget")
    }
    const source = turns[0].users[0].seq
    const summaries = [{ source, summary, end: turns.at(-1).assistant.seq }]
    const memories = []
    const rejected = []
    for (const item of parsed.updates.slice(0, 8)) {
      const accepted = memories.length < 3 ? validateCoreUpdates([item], turns, related)[0] : undefined
      if (accepted) memories.push(accepted)
      else if (typeof item.content === "string") rejected.push({
        category: item.category, content: sanitizedText(item.content).slice(0, 200), status: '提议，未写入',
      })
    }
    const batch = { source, summary, overview: parsed.overview ?? (currentOverview === null ? summary : null), rejected,
      turns: positions.map((position, index) => ({ ...position,
        ...(Number.isSafeInteger(numbers?.[index]) ? { number: numbers[index] } : {}) })) }

    const bySeq = new Map(events.map(event => [event.seq, event]))
    const entries = memories.map(memory => {
      const sourceRefs = memory.sourceSeqs.map(seq => bySeq.get(seq))
      if (sourceRefs.length === 0 || sourceRefs.some(source => !source)) {
        throw new Error('Extraction returned a missing or unknown source event')
      }
      const sourceEventStart = Math.min(...sourceRefs.map(source => source.seq))
      const sourceEventEnd = Math.max(...sourceRefs.map(source => source.seq))
      const sourceTime = Math.max(0, ...sourceRefs.map(source => source.time ?? 0)) || undefined
      return {
        ...memory, sourceSession: sessionId, sourceEventStart, sourceEventEnd, sourceTime,
        sourceRefs: sourceRefs.map(source => ({
          seq: source.seq, kind: source.kind, text: source.text.slice(0, 600),
          ...(source.time ? { time: source.time } : {}),
          ...(source.messageId ? { messageId: source.messageId } : {}),
        })),
      }
    })

    const settings = { ...embedConfig }
    const selected = getRuntime?.()
    const profile = selected ? selected.profile : embeddingProfile(settings)
    const texts = entries.map(memory => memory.content)
    const vectors = selected ? await selected.embedBatch(texts, signal) : await embedBatch(settings, texts, signal)
    signal.throwIfAborted()
    if (!canUseProject(projectId)) return false
    const compatible = selected ? getRuntime() === selected : embeddingProfile(embedConfig) === profile
    return store.commitExtraction(projectId, sessionId, endSeq, entries.map((entry, index) => ({
      ...entry, embedding: compatible ? vectors[index] : undefined, embeddingProfile: profile,
    })), task, now(), summaries, batch)
  }

  async function drain() {
    for (let count = 0; count < MAX_JOBS_PER_DRAIN && !lifecycle.signal.aborted; count++) {
      let processed = false
      for (const id of store.pendingProjects(canUseProject)) {
        if (lifecycle.signal.aborted || !canUseProject(id)) continue
        const policy = getPolicy?.()
        if (policy?.captureMode === 'interval') store.sealInbox(id, { oldestBefore: now() - policy.intervalMinutes * 60000 })
        else if (policy?.turnsPerBatch > 1) store.sealCompletedTurns(id, policy.turnsPerBatch)
        else store.sealInbox(id, { idleBefore: now() - IDLE_MS })
        const task = store.claimTask(id, now(), undefined, transferring?.(id))
        if (task === undefined) continue
        processed = true
        store.notifyManagement?.(id)
        let committed
        try {
          committed = await extractTask(id, task)
        } catch (error) {
          if (!lifecycle.signal.aborted && canUseProject(id)) {
            store.retryTask(id, task, extractionFailure(error))
            log.warn?.('[dsh-project-memory] extraction scheduled for retry', error?.message ?? error)
          }
        }
        store.notifyManagement?.(id)
        if (committed) onMemoryChanged?.(id)
      }
      if (!processed) return
    }
  }

  function drainTasks() {
    if (lifecycle.signal.aborted) return Promise.resolve()
    draining ??= drain().catch(error => log.warn?.('[dsh-project-memory] queue unavailable', error?.message ?? error))
      .finally(() => { draining = undefined })
    return draining
  }

  return {
    onEvent, onSessionIdle, onSessionDisposed(session) {
      sessionProjects.delete(session.id)
      stepScopes.delete(session.id)
      return drainTasks()
    }, drainTasks,
    stop: () => lifecycle.abort(),
  }
}

function extractionFailure(error) {
  if (error?.message === 'No extraction model available') return '未配置可用的整理模型'
  if (error?.name === 'TimeoutError') return '整理请求超时'
  if (error?.name === 'SyntaxError' || /schema|summary exceeds|finish successfully/i.test(error?.message ?? '')) {
    return '模型返回的整理结果不完整或格式不符'
  }
  return '后台整理失败，请检查模型服务和 DSH 日志'
}
