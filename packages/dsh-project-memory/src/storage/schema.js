import { randomUUID } from 'node:crypto'
import { captureEvidence } from '../extract.js'
import { batchTurnEvents } from '../turn-extraction.js'

/** Current schema version, checked against the DB's `meta` table on open. */
export const SCHEMA_VERSION = 14

const DDL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  status TEXT NOT NULL DEFAULT 'active',
  recall_enabled INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  content TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  source_session TEXT NOT NULL DEFAULT '',
  source_event_start INTEGER,
  source_event_end INTEGER,
  agent TEXT NOT NULL DEFAULT '',
  supersedes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  embedding BLOB,
  embedding_profile TEXT,
  expires_at INTEGER,
  source_time INTEGER,
  source_event_seqs TEXT,
  write_origin TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_project_fact
  ON memories(project_id, fact_key);

CREATE INDEX IF NOT EXISTS idx_memories_project_status
  ON memories(project_id, status);

CREATE TABLE IF NOT EXISTS memory_versions (
  memory_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  superseded_by TEXT,
  source_session TEXT NOT NULL DEFAULT '',
  source_event_start INTEGER,
  source_event_end INTEGER,
  agent TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  source_time INTEGER,
  source_event_seqs TEXT,
  PRIMARY KEY (memory_id, version)
);

CREATE TABLE IF NOT EXISTS memory_evidence (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL,
  memory_version INTEGER,
  stance TEXT NOT NULL,
  content TEXT NOT NULL,
  source_session TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  source_time INTEGER,
  source_event_seqs TEXT
);

CREATE INDEX IF NOT EXISTS idx_memory_evidence_memory
  ON memory_evidence(memory_id);

CREATE TABLE IF NOT EXISTS memory_resolution (
  memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  selected_id TEXT NOT NULL,
  candidates_json TEXT NOT NULL,
  decided_at INTEGER NOT NULL,
  PRIMARY KEY (memory_id, version)
);

CREATE TABLE IF NOT EXISTS memory_turn_boundary (
  session_id TEXT NOT NULL,
  last_seq INTEGER NOT NULL,
  PRIMARY KEY (session_id, last_seq)
);

CREATE TABLE IF NOT EXISTS memory_session_policy (session_id TEXT PRIMARY KEY, mode TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memory_favorites (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, message_id TEXT NOT NULL,
  title TEXT NOT NULL, preview TEXT NOT NULL, turn_json TEXT NOT NULL, created_at INTEGER NOT NULL,
  UNIQUE (session_id, message_id)
);
CREATE TABLE IF NOT EXISTS memory_session_removed (session_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS memory_session_transfers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  move_seq INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE (session_id, move_seq)
);
CREATE INDEX IF NOT EXISTS idx_memory_session_transfers ON memory_session_transfers(session_id, completed_at);
CREATE TABLE IF NOT EXISTS memory_session_transfer_receipts (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS memory_branch_edges (
  session_id TEXT PRIMARY KEY,
  parent_project_id TEXT NOT NULL,
  parent_session_id TEXT NOT NULL,
  cut_seq INTEGER NOT NULL,
  activated INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_memory_branch_parent ON memory_branch_edges(parent_session_id);
CREATE TABLE IF NOT EXISTS memory_branch_prefix (
  session_id TEXT NOT NULL,
  origin_project_id TEXT NOT NULL,
  origin_session_id TEXT NOT NULL,
  origin_batch_id TEXT NOT NULL,
  origin_version INTEGER NOT NULL,
  memory_id TEXT,
  detail_json TEXT NOT NULL,
  PRIMARY KEY (session_id, origin_project_id, origin_session_id, origin_batch_id, origin_version)
);
CREATE TABLE IF NOT EXISTS memory_quarantine (memory_id TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS memory_session_summary (
  session_id TEXT NOT NULL, source_seq INTEGER NOT NULL, batch_id TEXT NOT NULL, summary TEXT NOT NULL,
  PRIMARY KEY (session_id, source_seq)
);
CREATE TABLE IF NOT EXISTS memory_batch_detail (
  session_id TEXT NOT NULL, batch_id TEXT NOT NULL, source_seq INTEGER NOT NULL,
  turn_count INTEGER NOT NULL, detail_json TEXT NOT NULL,
  PRIMARY KEY (session_id, batch_id)
);
CREATE TABLE IF NOT EXISTS memory_session_overview (
  session_id TEXT PRIMARY KEY, summary TEXT NOT NULL, source_seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memory_core (memory_id TEXT PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE, conflict_reason TEXT);

CREATE TABLE IF NOT EXISTS memory_session_usage (
  session_id TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  usage_samples INTEGER NOT NULL DEFAULT 0,
  cache_samples INTEGER NOT NULL DEFAULT 0,
  uncached_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS memory_batch_usage (
  session_id TEXT NOT NULL, batch_id TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0, usage_samples INTEGER NOT NULL DEFAULT 0,
  cache_samples INTEGER NOT NULL DEFAULT 0, uncached_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0, cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, batch_id)
);

CREATE TABLE IF NOT EXISTS memory_cursor (
  project_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  last_seq INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, session_id)
);

CREATE TABLE IF NOT EXISTS memory_task (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT 0,
  lease_id TEXT,
  lease_until INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS memory_inbox (
  session_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  captured_at INTEGER NOT NULL,
  task_id TEXT,
  event_json TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_memory_task_project
  ON memory_task(project_id, created_at);

CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
  content, tokenize = 'trigram'
);
`

export function initializeMemorySchema(db, transaction) {
  const metaExists = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'meta'").get()
  const row = metaExists ? db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() : undefined
  const current = row === undefined ? null : Number(row.value)
  if (current !== null && (!Number.isInteger(current) || current < 1 || current > SCHEMA_VERSION)) {
    throw new Error('memory schema version ' + current + ' is not supported (expected <= ' + SCHEMA_VERSION + ')')
  }
  if (current === SCHEMA_VERSION) return

  transaction(() => {
    db.exec(DDL)
    if (current !== null && current < 13) {
      migrateColumns(db)
      db.exec(`UPDATE memories SET write_origin = 'extraction'
        WHERE fact_key GLOB 'turn-summary-*' OR id IN (SELECT memory_id FROM memory_core)`)
      if (current < 10) migrateExtractionQueue(db)
    }
    db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(String(SCHEMA_VERSION))
  })
}

function migrateColumns(db) {
  const addMissing = (table, definitions) => {
    const columns = new Set(db.prepare('PRAGMA table_info(' + table + ')').all().map(column => column.name))
    for (const [name, definition] of definitions) {
      if (!columns.has(name)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' ' + definition)
    }
  }
  addMissing('memories', [
    ['recall_enabled', 'INTEGER NOT NULL DEFAULT 1'], ['write_origin', 'TEXT'],
    ['embedding_profile', 'TEXT'], ['expires_at', 'INTEGER'], ['source_time', 'INTEGER'], ['source_event_seqs', 'TEXT'],
  ])
  addMissing('memory_evidence', [['memory_version', 'INTEGER'], ['source_time', 'INTEGER'], ['source_event_seqs', 'TEXT']])
  addMissing('memory_versions', [
    ['source_event_start', 'INTEGER'], ['source_event_end', 'INTEGER'],
    ['source_time', 'INTEGER'], ['source_event_seqs', 'TEXT'],
  ])
  addMissing('memory_inbox', [['task_id', 'TEXT']])
  addMissing('memory_task', [
    ['attempts', 'INTEGER NOT NULL DEFAULT 0'], ['available_at', 'INTEGER NOT NULL DEFAULT 0'],
    ['lease_id', 'TEXT'], ['lease_until', 'INTEGER'], ['last_error', 'TEXT'],
  ])
}

// v9 jobs could cut a turn in half or contain tool-only material. Preserve ordering,
// backoff and acknowledgement ranges. Unverifiable fragments never go to a model.
function migrateExtractionQueue(db) {
  const jobs = db.prepare("SELECT * FROM memory_task WHERE kind = 'extract' ORDER BY rowid").all()
  const insert = db.prepare(`INSERT INTO memory_task
    (id,project_id,session_id,kind,payload,created_at,attempts,available_at,last_error)
    VALUES (?,?,?,'extract',?,?,?,?,?)`)
  for (const job of jobs) {
    const payload = JSON.parse(job.payload)
    const events = (payload.events ?? []).map(e => captureEvidence(e, true)).filter(Boolean)
    // Jobs predating durable turn boundaries cannot prove that adjacent user inputs
    // belonged to the same reply. Keep the previously supported last-input pairing.
    const legacyEvents = events.filter((event, index) => event.kind !== 'user' || events[index + 1]?.kind !== 'user')
    const batches = [...batchTurnEvents(legacyEvents)]
    if (!batches.length) batches.push([])
    db.prepare('DELETE FROM memory_task WHERE id = ?').run(job.id)
    for (const [index, batch] of batches.entries()) {
      const final = index === batches.length - 1
      const end = final ? payload.lastSeq ?? payload.events?.at(-1)?.seq : batch.at(-1).seq
      const id = final ? job.id : randomUUID()
      insert.run(id, job.project_id, job.session_id, JSON.stringify({ events: batch, lastSeq: end }),
        job.created_at, job.attempts, job.available_at, job.last_error)
      if (!final) db.prepare('UPDATE memory_inbox SET task_id = ? WHERE task_id = ? AND seq <= ?').run(id, job.id, end)
    }
  }

  // Old turn markers counted even unanswered inputs. Normalize the closed prefix
  // one boundary at a time; the still-open suffix waits for its host turn/end.
  const closed = db.prepare('SELECT * FROM memory_turn_boundary ORDER BY session_id, last_seq').all()
  let previousId, after
  for (const { session_id: id, last_seq: end } of closed) {
    if (id !== previousId) after = -1
    const events = db.prepare('SELECT event_json FROM memory_inbox WHERE session_id = ? AND task_id IS NULL AND seq > ? AND seq <= ? ORDER BY seq')
      .all(id, after, end).map(row => captureEvidence(JSON.parse(row.event_json), true)).filter(Boolean)
    const user = events.findLast(event => event.kind === 'user')
    const answer = events.at(-1)
    const paired = user && answer.kind === 'assistant' && answer.seq > user.seq
    db.prepare('DELETE FROM memory_inbox WHERE session_id = ? AND task_id IS NULL AND seq > ? AND seq <= ? AND seq NOT IN (?, ?)')
      .run(id, after, end, paired ? user.seq : -1, paired ? answer.seq : -1)
    db.prepare('DELETE FROM memory_turn_boundary WHERE session_id = ? AND last_seq = ?').run(id, end)
    if (paired) db.prepare('INSERT OR IGNORE INTO memory_turn_boundary VALUES (?, ?)').run(id, answer.seq)
    previousId = id
    after = end
  }
}
