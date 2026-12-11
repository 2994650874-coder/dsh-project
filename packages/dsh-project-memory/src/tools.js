/**
 * Model-facing memory tools.
 *
 *  - `projectMemory_recall` — find ranked notes by topic or open known evidence by ID;
 *  - `projectMemory_remember` — the explicit write/correct channel (user
 *    corrections go through this, the priority path);
 *  - `projectMemory_forget` — the user's explicit forget, which stops recall and
 *    plants a re-import guard.
 *
 * Tool names carry the `projectMemory_` prefix so they cannot collide with a
 * future machine-wide memory plugin, the same rule the knowledge engine learned.
 *
 * Plain tool definitions for `ctx.tools.register` — a third-party plugin cannot
 * import `@deepseek-ai/dsh-tools`, so the validated shape is reproduced here.
 *
 * @module @local/dsh-project-memory/src/tools
 */

import { embeddingProfile, embedQuery } from './recall.js'
import { projectSource } from './source.js'
import { recallOutput } from './recall-output.js'
import { sanitizedText } from './extract.js'

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {string}
 */
function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`'${field}' must be a non-empty string`)
  }
  return value.trim()
}

/** @param {number | undefined} value */
function clampLimit(value) {
  if (value === undefined || !Number.isFinite(value)) return 6
  return Math.min(20, Math.max(1, Math.trunc(value)))
}

/**
 * Build every memory tool.
 *
 * @param {object} deps
 * @param {import('./store.js').MemoryStore} deps.store
 * @param {(sessionId: string) => {scope: string, projectName: string} | undefined} deps.scopeOf
 * @param {object} [deps.embedConfig] embedding config for the semantic lane
 * @param {(scope: string) => void} [deps.onMemoryChanged] cache refresh hook
 * @returns {object[]} tool definitions for `ctx.tools.register`
 */
export function createMemoryTools({ store, scopeOf, embedConfig, getRuntime, onMemoryChanged, userEvidence, canRecord,
  readSummarySources, readSessionCatalog, readSessionTurn }) {
  /** Resolve the invoking session's project before allowing any memory access. */
  function resolveScope(args, exec) {
    const sessionId = exec?.sessionId ?? exec?.agent?.session?.id ?? ''
    const resolved = scopeOf(sessionId, exec?.agent?.session)
    if (resolved === undefined) {
      throw new Error('project memory belongs to a project, and this session is in none')
    }
    const named = args?.projectId
    if (typeof named === 'string' && named !== '' && named !== resolved.scope) {
      throw new Error('project memory access is limited to the current project')
    }
    return resolved
  }

  /** Embed the query for the semantic lane; undefined degrades to lexical. */
  async function recallQueryVector(settings, query, exec) {
    return await embedQuery(settings, query, exec?.signal)
  }

  async function search(args, exec) {
    const query = requireString(args?.query, 'query')
    const limit = clampLimit(args?.limit)
    const initial = resolveScope(args, exec)
    const selected = getRuntime?.()
    const settings = { ...embedConfig }
    const profile = selected ? selected.profile : embeddingProfile(settings)
    const vector = selected ? await selected.embedQuery(query, exec?.signal) : await recallQueryVector(settings, query, exec)
    const current = resolveScope(args, exec)
    exec?.signal?.throwIfAborted()
    if (current.scope !== initial.scope || current.epoch !== initial.epoch) {
      throw new Error('The workspace changed during memory search; retry in the current project')
    }
    const { scope } = current
    const compatible = selected ? getRuntime() === selected : embeddingProfile(embedConfig) === profile
    let hits = store.search(scope, query, limit, compatible ? vector : undefined, {
      embeddingProfile: profile, scopeText: query,
    }).filter(hit => hit.lane !== 'vector' || hit.score >= 0.5)
    if (selected && compatible) {
      hits = await selected.rerank(query, hits, exec?.signal, 1500)
      const after = resolveScope(args, exec)
      exec?.signal?.throwIfAborted()
      if (after.scope !== scope || after.epoch !== initial.epoch) {
        throw new Error('The workspace changed during memory search; retry in the current project')
      }
      if (getRuntime() !== selected) {
        hits = store.search(scope, query, limit, undefined, { scopeText: query })
      } else {
        hits = hits.filter(hit => {
          const actual = store.currentReference(scope, hit.id)
          return actual?.version === hit.version && actual.status === hit.status && actual.recall_enabled !== 0
        })
      }
    }
    return {
      scope,
      query,
      hits: hits.map(hit => ({
        id: hit.id, factKey: hit.fact_key, category: hit.category,
        status: hit.status, version: hit.version, content: hit.content.length > 360 ? hit.content.slice(0, 360) + '…' : hit.content,
        scope: hit.scope, score: Number.isFinite(hit.score) ? hit.score : 0,
        ...projectSource(hit, { excerpts: false }),
      })),
    }
  }

  async function read(args, exec) {
    const memoryId = requireString(args?.memoryId, 'memoryId')
    const initial = resolveScope(args, exec)
    const { scope } = initial
    const version = args?.version
    if (version !== undefined && (!Number.isSafeInteger(version) || version < 1)) {
      throw new Error('version must be a positive integer')
    }
    const raw = store.read(scope, memoryId)
    if (raw === undefined) return { found: false, projectId: scope }
    const selected = version === undefined || version === raw.version
      ? raw : raw.versions.find(item => item.version === version)
    if (selected === undefined) return { found: false, projectId: scope }
    const original = await readSummarySources?.(scope, { ...selected, id: raw.id, fact_key: raw.fact_key })
    const after = resolveScope(args, exec)
    if (after.scope !== scope || after.epoch !== initial.epoch) return { found: false, projectId: scope }
    const current = store.currentReference(scope, memoryId)
    if (current?.version !== raw.version || current.status !== raw.status || current.recall_enabled === 0) {
      return { found: false, projectId: scope }
    }
    return {
      found: true,
      projectId: scope,
      current: { id: raw.id, version: raw.version, status: raw.status },
      memory: {
        id: raw.id, factKey: raw.fact_key, category: raw.category,
        status: selected.status, version: selected.version, content: selected.content,
        scope: selected.scope,
        ...projectSource(selected),
        ...(original ? { sourceRefs: original } : {}),
        versions: raw.versions.map(item => ({
          version: item.version, status: item.status, ...projectSource(item, { excerpts: false }),
        })),
        evidence: raw.evidence.filter(item => item.memory_version === selected.version && item.stance !== 'historical').map(item => ({
          stance: item.stance, content: item.content, ...projectSource(item),
        })),
      },
    }
  }

  async function readSession(args, exec) {
    const id = requireString(args.sessionId, 'sessionId')
    const initial = resolveScope(args, exec)
    const turn = args.turn
    if (turn !== undefined && (!Number.isSafeInteger(turn) || turn < 1)) throw new Error('turn must be a positive integer.')
    const data = turn === undefined
      ? await readSessionCatalog?.(initial.scope, id, exec)
      : await readSessionTurn?.(initial.scope, id, turn, exec)
    const after = resolveScope(args, exec)
    exec?.signal?.throwIfAborted()
    return {
      mode: turn === undefined ? 'catalog' : 'turn', sessionId: id,
      ...(turn === undefined ? {} : { turn }),
      ...(after.scope === initial.scope && after.epoch === initial.epoch && data ? data : { unavailable: true }),
    }
  }

  return [
    {
      name: 'projectMemory_recall',
      description: 'Use query to find ranked project notes with IDs and dispute status. Stop if the summary suffices. '
        + 'Use memoryId to open its sources and versions. Use sessionId for a conversation’s batch summaries, or add turn to read that exact DSH turn. '
        + 'Supply one of query, memoryId, or sessionId.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: { type: 'string' },
          limit: { type: 'integer', description: 'Search only, 1-20 (default 6).' },
          memoryId: { type: 'string' },
          version: { type: 'integer' },
          sessionId: { type: 'string' },
          turn: { type: 'integer' },
        },
      },
      output: recallOutput,
      async execute(args, exec) {
        const byTopic = args?.query !== undefined
        const byId = args?.memoryId !== undefined
        const bySession = args?.sessionId !== undefined
        if (Number(byTopic) + Number(byId) + Number(bySession) !== 1) {
          throw new Error('Supply exactly one of query, memoryId, or sessionId.')
        }
        if (!byId && args.version !== undefined) throw new Error('version requires memoryId.')
        if (!byTopic && args.limit !== undefined) throw new Error('limit requires query.')
        if (!bySession && args.turn !== undefined) throw new Error('turn requires sessionId.')
        return bySession ? readSession(args, exec) : byTopic ? search(args, exec) : read(args, exec)
      },
    },
    {
      name: 'projectMemory_remember',
      description:
        'Store or correct one durable fact in this project’s memory. Use it only for things that should '
        + 'change how a future session behaves: a standing preference, a proven command or path, a failure '
        + 'shield, or an adopted decision. Pass action "correct" to supersede an older fact, and a non-empty '
        + 'scope when the fact applies only to a specific environment. Do not store secrets or large tool output.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['factKey', 'content'],
        properties: {
          factKey: { type: 'string', description: 'Stable fact name, up to 80 characters; Chinese names are supported.' },
          content: { type: 'string', description: 'The durable takeaway, as 1-3 markdown bullets.' },
          action: { type: 'string', enum: ['upsert', 'correct'], description: 'upsert (default) adds or merges; correct supersedes an older version of the same fact.' },
          category: { type: 'string', enum: ['preference', 'procedure', 'decision', 'environment', 'constraint', 'checkpoint'], description: 'Optional classification.' },
          scope: { type: 'string', description: 'Optional condition when the fact applies only to a specific environment.' },
          projectId: { type: 'string', description: 'Optional project id; must match the calling session’s project.' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['scope', 'id', 'version', 'status'],
          properties: {
            scope: { type: 'string' }, id: { type: 'string' },
            version: { type: 'number' }, status: { type: 'string' },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: `Stored memory ${value.id} (v${value.version}, ${value.status}) in scope ${value.scope}.`,
        }],
      },
      async execute(args, exec) {
        const factKey = requireString(args?.factKey, 'factKey')
        const content = sanitizedText(requireString(args?.content, 'content'))
        const { scope } = resolveScope(args, exec)
        const sessionId = exec?.sessionId ?? exec?.agent?.session?.id ?? ''
        if (canRecord?.(scope, sessionId) === false) throw new Error('这条对话已暂停记录')
        const result = store.writeMemory(scope, {
          writeOrigin: 'agent',
          factKey,
          content,
          action: args?.action === 'correct' ? 'correct' : 'upsert',
          category: args?.category,
          scope: typeof args?.scope === 'string' ? args.scope : '',
          sourceSession: sessionId,
          ...userEvidence?.(exec),
          agent: exec?.agent?.id ?? '',
        })
        if (typeof onMemoryChanged === 'function') onMemoryChanged(scope)
        return { scope, ...result }
      },
    },
    {
      name: 'projectMemory_forget',
      description:
        'Forget one durable memory: it stops participating in recall and is guarded against being re-imported '
        + 'from old logs. Use only when the user explicitly asks to forget something.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['memoryId'],
        properties: {
          memoryId: { type: 'string', description: 'Memory id to forget.' },
          projectId: { type: 'string', description: 'Optional project id; must match the calling session’s project.' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['scope', 'forgotten'],
          properties: { scope: { type: 'string' }, forgotten: { type: 'boolean' } },
        },
        render: (_args, value) => [{ type: 'text', text: `Forgot memory in scope ${value.scope}.` }],
      },
      async execute(args, exec) {
        const memoryId = requireString(args?.memoryId, 'memoryId')
        const { scope } = resolveScope(args, exec)
        const forgotten = store.forget(scope, memoryId)
        if (forgotten) onMemoryChanged?.(scope)
        return { scope, forgotten }
      },
    },
  ]
}
