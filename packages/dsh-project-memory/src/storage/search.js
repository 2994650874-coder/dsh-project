// Both lanes admit the same records before taking their top candidates.
const columns = `m.id, m.fact_key, m.category, m.status, m.version, m.content, m.scope, m.source_session,
  m.source_event_start, m.source_event_end, m.agent, m.created_at, m.updated_at, m.source_time, m.source_event_seqs, m.write_origin`
const eligible = `m.project_id = $project AND m.status IN ('active','disputed') AND m.recall_enabled = 1
  AND m.id NOT IN (SELECT value FROM json_each($blocked))
  AND ($exclude IS NULL OR m.source_session <> $exclude OR m.fact_key NOT GLOB 'turn-summary-*')
  AND ($scope IS NULL OR m.scope = '' OR memory_scope_matches($scope, m.scope))`

export function searchMemory(db, query, limit, vector, params, options) {
  const tokens = [...new Set(String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 32)
  const terms = tokens.filter(token => [...token].length >= 3)
  const shortTerms = tokens.filter(token => [...token].length < 3 && /\p{Script=Han}/u.test(token))
  const hits = new Map()
  const take = limit * 2
  if (terms.length) {
    const lexical = db.prepare(`SELECT ${columns} FROM memory_fts f JOIN memories m ON m.rowid = f.rowid
      WHERE ${eligible} AND memory_fts MATCH $terms ORDER BY rank, m.updated_at DESC, m.id LIMIT $take`)
    for (const row of lexical.all({ ...params, $terms: terms.map(token => '"' + token + '"').join(' OR '), $take: take })) {
      hits.set(row.id, { ...row, score: 1, lane: 'lexical' })
    }
  }
  if (shortTerms.length && hits.size < take) {
    // FTS5 trigram cannot match a one- or two-character word. Inspect eligible index text literally.
    const short = db.prepare(`SELECT ${columns} FROM memories m JOIN memory_fts f ON f.rowid = m.rowid
      WHERE ${eligible} AND EXISTS (SELECT 1 FROM json_each($words) WHERE instr(f.content, value) > 0)
      ORDER BY m.updated_at DESC, m.id LIMIT $take`)
    for (const row of short.all({ ...params, $words: JSON.stringify(shortTerms), $take: take })) {
      if (!hits.has(row.id)) hits.set(row.id, { ...row, score: terms.length ? 0.75 : 1, lane: 'lexical' })
    }
  }
  if (vector?.length) {
    const statement = db.prepare(`SELECT ${columns}, m.embedding FROM memories m WHERE ${eligible}
      AND m.embedding IS NOT NULL AND ($profile IS NULL OR m.embedding_profile = $profile)`)
    for (const row of statement.iterate({ ...params, $profile: options.embeddingProfile ?? null })) {
      if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) break
      const candidate = decodeEmbedding(row.embedding)
      if (!candidate || candidate.length !== vector.length) continue
      const score = cosine(vector, candidate)
      const existing = hits.get(row.id)
      if (existing) existing.score = Math.max(existing.score, score)
      else {
        delete row.embedding
        hits.set(row.id, { ...row, score, lane: 'vector' })
      }
    }
  }
  return [...hits.values()].sort((a, b) => b.score - a.score || b.updated_at - a.updated_at || a.id.localeCompare(b.id)).slice(0, limit)
}

/** Decode a stored BLOB back to a number[]. */
function decodeEmbedding(buffer) {
  if (!(buffer instanceof Uint8Array) || buffer.length === 0 || buffer.length % 4 !== 0) return undefined
  const out = new Array(buffer.length / 4)
  const view = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  for (let index = 0; index < out.length; index += 1) {
    out[index] = view.readFloatLE(index * 4)
  }
  return out
}

/** Cosine similarity between two equal-length vectors. */
function cosine(a, b) {
  let dot = 0
  let na = 0
  let nb = 0
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index]
    na += a[index] * a[index]
    nb += b[index] * b[index]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

export function containsScope(query, scope) {
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const condition = normalize(scope)
  if (condition === '') return false
  const text = normalize(query)
  return /\p{Script=Han}/u.test(condition) ? text.includes(condition) : (' ' + text + ' ').includes(' ' + condition + ' ')
}

