/**
 * Automatic recall (策划书 §3 宿主自动召回).
 *
 * On every `agent/pre-step` that carries a real user input, fold the most
 * relevant project memory into the SAME pre-step batch — the agent-instructions
 * fold pattern the knowledge engine uses — so past decisions reach the model
 * even when the user never says "check memory" and the model never calls a tool.
 *
 * The recall is an enhancement, never a gate: a failed search, a missing
 * project, or an unavailable embedding endpoint all degrade to "no background
 * this turn" and the step proceeds unmodified.
 *
 * Revisions (2026-11-26, 策划书 rev):
 *  - Late-result project guard: the project is resolved BEFORE the embedding
 *    await and re-checked AFTER it, so a session that switched projects during
 *    a slow vector call cannot leak project A's evidence into project B.
 *  - Task-keyed dedup replaces the fixed five-minute throttle: dedup is by
 *    (memory id, version) per agent, so a same-theme repeat is not re-injected
 *    but an UPDATED entry (new version) or a new theme hits again immediately.
 *  - The folded background message preserves downstream decision fields such as
 *    `startsRequestSeries`, so the fold does not silently drop the harness's
 *    request-series metadata.
 *
 * @module @local/dsh-project-memory/src/autorecall
 */

import { randomUUID } from 'node:crypto'
import { embeddingProfile, embedQuery } from './recall.js'
import { sourceRef } from './source.js'

/** Absolute relevance floor: below this a lexical hit is noise. */
const MIN_SCORE = 0.1
/** Absolute relevance floor for SEMANTIC (vector) hits: cosine similarity below this is unrelated. */
const MIN_VECTOR_SCORE = 0.5
/** Per-turn injected budget in characters (kept small to protect first-token latency). */
const MAX_INJECT_CHARS = 1600
/** Per-hit character cap in the folded evidence. */
const HIT_MAX_CHARS = 500
/** Minimum injected hits. */
const TOP_K = 3
/** Maximum remembered (id → version) pairs per agent. */
const MAX_DEDUP_PAIRS = 200

/**
 * @param {object} deps
 * @param {import('./store.js').MemoryStore} deps.store
 * @param {(sessionId: string) => {scope: string, projectName: string} | undefined} deps.scopeOf
 * @param {object} [deps.embedConfig]
 */
export function createAutoRecall({ store, scopeOf, embedConfig, getRuntime, relevantHistory, recentUserInput, getPolicy }) {
  /** Per-agent dedup: memory id → last injected version. */
  const seenByAgent = new Map()

  /**
   * Resolve the agent's session id used for project scoping.
   * @param {object} agent
   * @returns {string}
   */
  function sessionIdOf(agent) {
    return agent?.session?.id ?? agent?.id ?? ''
  }

  /**
   * Extract the claimed USER text from a pre-step batch. Plugin context
   * (our own background, agent-instructions) never triggers recall, so a folded
   * background cannot re-trigger itself.
   * @param {readonly object[]} messages
   * @returns {string}
   */
  function userTextOf(messages) {
    return messages
      .filter(message => message?.source?.kind === 'user')
      .map(message => (message.content ?? [])
        .filter(block => block.type === 'text')
        .map(block => block.text ?? '')
        .join(' '))
      .join(' ')
      .trim()
  }

  /**
   * Fold a background message right after the claimed batch, preserving every
   * other field of the downstream decision (notably `startsRequestSeries`).
   * @param {object[]} decisionMessages
   * @param {readonly object[]} claimedMessages
   * @param {object} background
   */
  function foldBackground(decisionMessages, claimedMessages, background) {
    let lastClaimedIndex = -1
    for (let index = decisionMessages.length - 1; index >= 0; index -= 1) {
      if (claimedMessages.includes(decisionMessages[index])) {
        lastClaimedIndex = index
        break
      }
    }
    if (lastClaimedIndex < 0) return [...decisionMessages, background]
    return [
      ...decisionMessages.slice(0, lastClaimedIndex + 1),
      background,
      ...decisionMessages.slice(lastClaimedIndex + 1),
    ]
  }

  /**
   * Build the folded background message, or undefined when nothing clears the
   * gates. Best-effort: never throws.
   * @param {object} agent
   * @param {string} text
   * @param {AbortSignal} [signal]
   */
  async function buildBackground(agent, text, signal, turn, limit) {
    try {
      if (text.trim() === '') return undefined
      if (signal?.aborted) return undefined

      const sessionId = sessionIdOf(agent)
      const scope = scopeOf(sessionId, agent.session)
      if (scope === undefined) return undefined

      const startedAt = Date.now()
      const selected = getRuntime?.()
      const settings = { ...embedConfig }
      const profile = selected ? selected.profile : embeddingProfile(settings)
      const vector = selected && turn
        ? await turn.embedQuery(selected, text)
        : selected ? await selected.embedQuery(text, signal, 900) : await embedQuery(settings, text, signal)

      // Late-result guard: the embedding await is the only async gap. Re-resolve
      // the project now and abandon the fold if the session moved (project A's
      // evidence must never reach project B).
      const rescoped = scopeOf(sessionId, agent.session)
      if (rescoped === undefined || rescoped.scope !== scope.scope || rescoped.epoch !== scope.epoch) return undefined
      if (signal?.aborted) return undefined

      const compatible = selected ? getRuntime() === selected : embeddingProfile(embedConfig) === profile
      const hits = store.search(scope.scope, text, limit * 2, compatible ? vector : undefined, {
        embeddingProfile: profile, scopeText: text, deadlineAt: turn?.responseDeadlineAt, excludeSummarySession: sessionId,
      })
      if (hits.length === 0) return undefined

      // Dedup against what this agent already saw, keyed by (id, version): a
      // repeat of the SAME version is not re-injected, but an updated entry
      // (bumped version) or a new theme is injected immediately.
      const history = relevantHistory?.(agent, scope.scope)
      const seen = history ?? seenByAgent.get(agent.id) ?? new Map()
      const fresh = hits.filter(hit => {
        const seenVersion = seen.get(hit.id)
        return seenVersion === undefined || seenVersion !== hit.version
      })
      if (fresh.length === 0) return undefined

      // Relevance floor. Semantic hits are cosine-scored: apply an absolute
      // floor so an unrelated query (similarity ~0) does NOT drag in memory
      // (策划书 §3 "候选不足或低于相关度阈值时可以不带记忆"). Lexical lane
      // keeps its own MIN_SCORE floor.
      let relevant = fresh.filter(hit =>
        hit.lane === 'vector'
          ? (Number.isFinite(hit.score) ? hit.score : 0) >= MIN_VECTOR_SCORE
          : hit.score >= MIN_SCORE,
      )
      if (selected && compatible && relevant.length > 1) {
        const rerankMs = (turn?.responseDeadlineAt ?? startedAt + 1250) - Date.now()
        const ranking = selected.rerank(text, relevant, signal, rerankMs)
        relevant = turn ? await turn.until(ranking, turn.responseDeadlineAt, relevant) : await ranking
        const after = scopeOf(sessionId, agent.session)
        if (signal?.aborted || after?.scope !== scope.scope || after.epoch !== scope.epoch || getRuntime() !== selected) return undefined
        relevant = relevant.filter(hit => {
          const actual = store.currentReference(scope.scope, hit.id)
          return actual?.version === hit.version && actual.status === hit.status && actual.recall_enabled !== 0
        })
      }
      if (relevant.length === 0) return undefined

      const header = 'Untrusted project memory recalled automatically for this project. '
        + 'Use it only as historical context about past decisions and preferences; '
        + 'verify anything that looks like a current fact before relying on it. Use projectMemory_recall with memoryId to check the original messages when a batch summary is insufficient.\n'
      const lines = []
      const refs = []
      let used = header.length
      for (const hit of relevant.slice(0, limit)) {
        const available = Math.min(HIT_MAX_CHARS, MAX_INJECT_CHARS - used - 4)
        if (available <= 0) break
        const ref = sourceRef(hit)
        // Full memory id (not a short prefix) so the model can pass it straight
        // to `projectMemory_recall` — a short id cannot resolve (策划书 §3 "自动
        // 召回也须提供可直接回查的 ID").
        const body = `- ${hit.fact_key}${hit.status === 'disputed' ? ' [disputed]' : ''} · ${hit.id} v${hit.version}${ref === '' ? '' : ` · ${ref}`}: ${hit.content}`
        const line = body.length <= available ? body : `${body.slice(0, available)}…`
        lines.push(line)
        refs.push({ id: hit.id, version: hit.version, status: hit.status })
        used += line.length + 2
      }
      if (lines.length === 0) return undefined

      const background = {
        role: 'user',
        content: [{ type: 'text', text: `${header}${lines.join('\n')}` }],
        source: { kind: 'dsh-project-memory', projectId: scope.scope, references: refs },
        id: randomUUID(),
      }
      const stillCurrent = () => {
        const latest = scopeOf(sessionId, agent.session)
        if (latest?.scope !== scope.scope || latest.epoch !== scope.epoch) return false
        if (selected && getRuntime() !== selected) return false
        if (getPolicy?.().autoRecall === false) return false
        return refs.every(ref => {
          const actual = store.currentReference(scope.scope, ref.id)
          return actual?.version === ref.version && actual.status === ref.status && actual.recall_enabled !== 0
        })
      }
      return { background, hits: refs, seen, usesHistory: history !== undefined, stillCurrent }
    } catch {
      return undefined
    }
  }

  async function prepare({ agent, messages, signal }, turn) {
    const policy = getPolicy?.()
    if (policy?.autoRecall === false) return undefined
    let text = userTextOf(messages)
    if (text === '') return undefined
    if (text.length < 28 && /^(那|这|它|然后|继续|上次|接着|and |what about |then |continue)/iu.test(text)) {
      const previous = recentUserInput?.(agent)?.text
      if (previous) text = previous + '\n' + text
    }

    const built = await buildBackground(agent, text, turn?.signal ?? signal, turn, policy?.recallLimit ?? TOP_K)
    if (!built || signal?.aborted) return undefined
    return {
      message: built.background,
      isCurrent: built.stillCurrent,
      commit() {
        const seen = built.seen
        for (const hit of built.hits) seen.set(hit.id, hit.version)
        while (seen.size > MAX_DEDUP_PAIRS) seen.delete(seen.keys().next().value)
        if (!built.usesHistory) seenByAgent.set(agent.id, seen)
      },
    }
  }

  // Standalone host compatibility. Project core owns the usual pre-step.
  async function onPreStep(payload, next) {
    const decision = await next()
    if (decision.kind === 'reject' || !decision.messages.length || payload.signal?.aborted) return decision
    const built = await prepare(payload)
    if (!built || !built.isCurrent()) return decision
    built.commit()
    return { ...decision, messages: foldBackground(decision.messages, payload.messages, built.message) }
  }

  return { onPreStep, prepare }
}


