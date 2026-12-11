/**
 * Per-project storage paths.
 *
 * Everything a project owns lives under one directory named after the project:
 *
 *   ~/.dsh/project-container/<projectId>/
 *   ├── knowledge/
 *   │   ├── knowledge-chunks.sqlite  chunks and vectors
 *   │   └── knowledge-raw/<baseId>/  original text
 *   └── memory/
 *       ├── MEMORY.md
 *       └── rollout_summaries/
 *
 * The root is `project-container` rather than three siblings of `~/.dsh` for one
 * reason: names. `~/.dsh/memory` is a name a memory plugin would reasonably claim
 * for itself, and `~/.dsh/knowledge` is already claimed by the standalone engine.
 * Sharing those names means two features fight over one directory, and the loss is
 * silent — whichever loads second reads the other's files. Keeping every project
 * artifact under one deliberately named root makes ownership obvious and makes
 * "delete this project" a single directory removal.
 *
 * Domain files (`storages/*.json`) do NOT move here: the storage backend's root is
 * a deployment-wide setting and `routes` selects a backend per domain name, not a
 * path per domain. Their file names carry a `project`-ish prefix instead, which is
 * enough to keep them apart.
 *
 * The memory half reaches its directory through the memory plugin's own
 * `root` + `subdir` options rather than through a path helper here, so the two
 * packages never have to import each other.
 *
 * @module @local/dsh-project-knowledge/src/paths
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

/** Directory name under a project root holding knowledge state. */
const KNOWLEDGE_DIR = 'knowledge'

/**
 * Resolve the DSH home directory.
 * @returns {string}
 */
export function dshHome() {
  const fromEnv = process.env.DSH_HOME
  return typeof fromEnv === 'string' && fromEnv.trim() !== ''
    ? fromEnv.trim()
    : join(homedir(), '.dsh')
}

/**
 * Root that holds every project's state.
 *
 * One directory for the whole container, not one per concern: a project's
 * knowledge and memory sit beside each other under its own id, so the container
 * has a single owner and a single removal point.
 *
 * @param {string | undefined} [configured] explicit override
 * @returns {string}
 */
export function projectsRoot(configured) {
  if (typeof configured === 'string' && configured.trim() !== '') return configured.trim()
  return join(dshHome(), 'project-container')
}

/**
 * Sanitise a project id into a safe single path segment.
 *
 * Project ids are uuids today, but the store must not depend on that: a hostile
 * or malformed id must never escape the projects root.
 *
 * The name matches what `dsh-project-ui` uses when it removes a deleted project's
 * directory, so the same id yields the same segment in both places. The storage
 * domain's own sanitiser is stricter — it goes through `UNIT_NAME_RE` and strips
 * dashes — which is why the two must not be derived from one shared value.
 *
 * @param {string} projectId
 * @returns {string}
 */
export function safeSegment(projectId) {
  if (typeof projectId !== 'string' || projectId === '') return '_unknown'
  // Keep letters, digits, dash, underscore; replace everything else.
  const cleaned = projectId.replace(/[^A-Za-z0-9_-]/g, '_')
  // A segment of only dots would still be a traversal; the replace above already
  // removes dots, but keep the guard explicit.
  if (cleaned === '' || /^[._]+$/.test(cleaned)) return '_unknown'
  return cleaned
}

/**
 * Every path a project's knowledge store needs.
 * @param {string} root projects root
 * @param {string} projectId
 * @returns {{ dir: string, chunkStore: string, rawDir: string }}
 */
export function knowledgePathsFor(root, projectId) {
  const dir = join(root, safeSegment(projectId), KNOWLEDGE_DIR)
  return {
    dir,
    chunkStore: join(dir, 'knowledge-chunks.sqlite'),
    rawDir: join(dir, 'knowledge-raw'),
  }
}
