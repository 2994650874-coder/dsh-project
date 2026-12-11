/**
 * ProjectRegistry — the durable project container.
 *
 * Semantics follow the DSH Workspace registry rather than Codex's tables:
 *
 * - A project id is a generated uuid, never a path. Renaming or moving a root
 *   never changes identity, and there is deliberately no legacy/current double
 *   id scheme (that was Codex's migration baggage).
 * - `roots[0]` is the primary root: it is the default working directory for a
 *   new session started in the project, and the source of project-level
 *   instruction discovery. Secondary roots stay attached for file access only.
 * - A session gets project capabilities when its live cwd matches exactly one
 *   project primary root. Historical membership is retained for legacy callers.
 * - `delete` removes the record and every membership, and touches nothing on
 *   disk: no directory, no file, no session log.
 *
 * Reads are served from the domain's in-memory snapshot (synchronous) and
 * writes go through the domain write chain, so callers never await a read.
 */

import { projectAtPath, projectDirectoryKey, validateRootPath } from './paths.js'
import { projectInstructionKey, projectInstructionLabels, projectInstructionLimit, projectInstructions } from './project-instructions.js'

/** Raised when a caller asks for a project that does not exist. */
export class ProjectNotFoundError extends Error {
  constructor(projectId) {
    super(`project not found: ${projectId}`)
    this.name = 'ProjectNotFoundError'
    this.projectId = projectId
  }
}

/** Raised when a caller supplies a project shape the registry rejects. */
export class ProjectValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ProjectValidationError'
  }
}

/**
 * @param {string | undefined} value
 * @returns {string} trimmed value
 */
function requireName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name === '') throw new ProjectValidationError('project name must not be blank')
  return name
}

/**
 * Build the ordered root list from caller input, marking index 0 primary.
 * @param {readonly string[]} paths absolute directory paths, primary first.
 * @returns {{position: number, path: string, role: 'primary'|'secondary'}[]}
 */
async function buildRoots(paths) {
  if (!Array.isArray(paths) || paths.length === 0) {
    throw new ProjectValidationError('a project needs at least one root directory')
  }
  const seen = new Set()
  const roots = []
  for (let index = 0; index < paths.length; index += 1) {
    const path = await validateRootPath(paths[index])
    const key = projectDirectoryKey(path)
    if (seen.has(key)) throw new ProjectValidationError(`duplicate root: ${path}`)
    seen.add(key)
    roots.push({ position: index, path, role: index === 0 ? 'primary' : 'secondary' })
  }
  return roots
}

export class ProjectRegistry {
  #mutations = Promise.resolve()

  #mutate(operation) {
    // The host serializes individual record writes. Keep each registry
    // operation's read and all its writes together as well.
    const result = this.#mutations.then(operation)
    this.#mutations = result.then(() => undefined, () => undefined)
    return result
  }

  /**
   * @param {object} options
   * @param {object} options.domain opened projects domain
   * @param {() => string} options.now ISO-8601 clock, injectable for tests
   * @param {(id: string) => string} options.newId uuid source, injectable for tests
   * @param {(sessionId: string) => string | undefined} [options.sessionCwd]
   *   current working directory of a session, or undefined when unknown.
   *   Injected so the registry stays a pure store: the agent-facing entry point
   *   supplies the live projection, and tests supply a plain function.
   */
  constructor({ domain, now = () => new Date().toISOString(), newId, sessionCwd }) {
    this.domain = domain
    this.now = now
    this.newId = newId
    this.sessionCwd = sessionCwd
    this.projects = domain.table('projects')
    this.memberships = domain.table('memberships')
  }

  /**
   * All projects in display order.
   * @returns {import('../contracts.js').ProjectRecord[]} snapshots, primary root first inside each
   */
  list() {
    return [...this.projects.entries()]
      .map(([, record]) => withDefaults(record))
      .sort((a, b) => (a.position - b.position) || a.createdAt.localeCompare(b.createdAt))
  }

  /**
   * One project by id.
   * @param {string} projectId
   * @returns {import('../contracts.js').ProjectRecord | undefined}
   */
  get(projectId) {
    const record = this.projects.get(projectId)
    return record === undefined ? undefined : withDefaults(record)
  }

  /**
   * Create a project. The new record is prepended to the display order, the
   * same rule the Workspace registry uses.
   * @param {object} input
   * @param {string} input.name display name
   * @param {readonly string[]} input.roots absolute directory paths, primary first
   * @param {string} [input.instructions] project-level instruction body
   * @param {string} [input.instructionsPath] optional file the body is read from
   * @param {Record<string,string>} [input.metadata]
   * @returns {Promise<object>} the stored record
   */
  create(input = {}) {
    return this.#mutate(async () => {
      const name = requireName(input.name)
      const roots = await buildRoots(input.roots)
      // Positions are non-negative: a new project is prepended by shifting every
      // existing position up by one, the same display rule the Workspace registry
      // uses, without ever writing a negative position.
      const existing = this.list()
      if (existing.length > 0) {
        const stampShift = this.now()
        for (let index = existing.length - 1; index >= 0; index -= 1) {
          const record = existing[index]
          await this.projects.put(record.id, { ...record, position: index + 1, updatedAt: stampShift })
        }
      }
      const position = 0
      const stamp = this.now()
      const record = {
        id: this.newId(),
        name,
        position,
        roots,
        instructions: typeof input.instructions === 'string' ? input.instructions : '',
        instructionsPath: typeof input.instructionsPath === 'string' ? input.instructionsPath : '',
        metadata: normaliseMetadata(input.metadata),
        createdAt: stamp,
        updatedAt: stamp,
      }
      await this.projects.put(record.id, record)
      return record
    })
  }

  /**
   * Patch one project. Only the fields present in `patch` change.
   * @param {string} projectId
   * @param {object} patch
   * @returns {Promise<object>} the stored record
   */
  update(projectId, patch = {}) {
    return this.#mutate(async () => {
      const current = this.projects.get(projectId)
      if (current === undefined) throw new ProjectNotFoundError(projectId)
      const next = {}
      if (patch.name !== undefined) next.name = requireName(patch.name)
      if (patch.roots !== undefined) next.roots = await buildRoots(patch.roots)
      if (patch.instructions !== undefined) {
        if (typeof patch.instructions !== 'string') {
          throw new ProjectValidationError('instructions must be a string')
        }
        next.instructions = patch.instructions
      }
      if (patch.instructionsPath !== undefined) {
        if (typeof patch.instructionsPath !== 'string') {
          throw new ProjectValidationError('instructionsPath must be a string')
        }
        next.instructionsPath = patch.instructionsPath
      }
      if (patch.metadata !== undefined) next.metadata = normaliseMetadata(patch.metadata)
      if (patch.position !== undefined) {
        if (!Number.isInteger(patch.position) || patch.position < 0) {
          throw new ProjectValidationError('position must be a non-negative integer')
        }
        next.position = patch.position
      }
      next.updatedAt = this.now()
      return await this.projects.update(projectId, latest => ({ ...latest, ...next }))
    })
  }

  getProjectInstructions(projectId) {
    const project = this.get(projectId)
    if (!project) throw new ProjectNotFoundError(projectId)
    return { sections: projectInstructions(project), legacyText: project.instructions, legacyFile: project.instructionsPath }
  }

  editProjectInstructions(projectId, { section, operation, instructions, expected } = {}) {
    return this.#mutate(async () => {
      const current = this.projects.get(projectId)
      if (!current) throw new ProjectNotFoundError(projectId)
      if (!Object.hasOwn(projectInstructionLabels, section)) throw new ProjectValidationError('无效的项目指令栏目')
      if (!['append', 'replace'].includes(operation) || typeof instructions !== 'string') {
        throw new ProjectValidationError('请选择追加或替换，并提供栏目正文')
      }
      const sections = projectInstructions(current)
      if (expected !== undefined && expected !== sections[section]) {
        throw new ProjectValidationError('此栏已更新，请重新打开并核对内容后再保存')
      }
      const text = instructions.trim()
      if (operation === 'append' && !text) throw new ProjectValidationError('追加内容不能为空')
      if (operation === 'replace') sections[section] = text
      else if (!sections[section].split('\n\n').includes(text)) {
        sections[section] = [sections[section], text].filter(Boolean).join('\n\n')
      }
      if (Buffer.byteLength(sections[section], 'utf8') > projectInstructionLimit) {
        throw new ProjectValidationError('该栏正文超过 12,000 字节')
      }
      const metadata = { ...current.metadata, [projectInstructionKey]: JSON.stringify(sections) }
      await this.projects.put(projectId, { ...current, metadata })
      return sections
    })
  }

  /** Check that the registry is writable before any owned data is deleted. */
  checkDeletionWritable(projectId) {
    return this.#mutate(async () => {
      const project = this.projects.get(projectId)
      if (project === undefined) return false
      await this.projects.put(projectId, project)
      return true
    })
  }

  /**
   * Remove one project and every membership pointing at it. Nothing on disk is
   * touched: directories, files and session logs all stay.
   * @param {string} projectId
   * @returns {Promise<boolean>} whether a record was removed
   */
  delete(projectId) {
    return this.#mutate(async () => {
      if (this.projects.get(projectId) === undefined) return false
      const orphans = [...this.memberships.entries()]
        .filter(([, record]) => record.projectId === projectId)
        .map(([sessionId]) => sessionId)
      if (orphans.length > 0) await this.memberships.deleteMany(orphans)
      return await this.projects.delete(projectId)
    })
  }

  /**
   * Move one project within the display order.
   * @param {string} projectId
   * @param {string} [beforeId] anchor; omitted appends to the end
   * @returns {Promise<string[]>} the resulting order
   */
  insertBefore(projectId, beforeId) {
    return this.#mutate(async () => {
      if (this.projects.get(projectId) === undefined) throw new ProjectNotFoundError(projectId)
      const ids = this.list().map(project => project.id).filter(id => id !== projectId)
      const index = beforeId === undefined ? ids.length : ids.indexOf(beforeId)
      if (beforeId !== undefined && index < 0) throw new ProjectNotFoundError(beforeId)
      ids.splice(index, 0, projectId)
      const stamp = this.now()
      for (let position = 0; position < ids.length; position += 1) {
        const record = this.projects.get(ids[position])
        if (record.position === position) continue
        await this.projects.put(record.id, { ...record, position, updatedAt: stamp })
      }
      return ids
    })
  }

  /**
   * Attach a session to a project. Idempotent; re-attaching to the same project
   * writes nothing. Attaching while already attached elsewhere moves it.
   * @param {string} projectId
   * @param {string} sessionId
   * @returns {Promise<boolean>} whether anything was written
   */
  attachSession(projectId, sessionId) {
    return this.#mutate(async () => {
      if (this.projects.get(projectId) === undefined) throw new ProjectNotFoundError(projectId)
      if (typeof sessionId !== 'string' || sessionId === '') {
        throw new ProjectValidationError('sessionId must not be blank')
      }
      const current = this.memberships.get(sessionId)
      if (current !== undefined && current.projectId === projectId) return false
      await this.memberships.put(sessionId, {
        sessionId,
        projectId,
        attachedAt: this.now(),
      })
      return true
    })
  }

  /**
   * Detach a session from whatever project holds it.
   * @param {string} sessionId
   * @returns {Promise<boolean>} whether a membership was removed
   */
  detachSession(sessionId) {
    return this.#mutate(async () => {
      if (this.memberships.get(sessionId) === undefined) return false
      return await this.memberships.delete(sessionId)
    })
  }

  /** Resolve the current project from the live directory and in-memory roots. */
  projectOfSession(sessionId) {
    return this.projectOfPath(this.sessionCwd?.(sessionId))
  }

  /** Resolve an explicit saved directory using the same scope rules as a live session. */
  projectOfPath(cwd) {
    if (typeof cwd !== 'string' || cwd === '') return undefined
    const project = projectAtPath(Array.from(this.projects.entries(), ([, record]) => record), cwd)
    return project === undefined ? undefined : withDefaults(project)
  }

  /**
   * The project a session was attached to, regardless of where it runs now.
   *
   * Compatibility lookup for persisted membership records.
   *
   * @param {string} sessionId
   * @returns {object | undefined}
   */
  attachedProjectOfSession(sessionId) {
    const membership = this.memberships.get(sessionId)
    if (membership === undefined) return undefined
    return this.projects.get(membership.projectId)
  }

  /**
   * Sessions attached to one project, newest attach first.
   * @param {string} projectId
   * @returns {string[]} session ids
   */
  sessionsOf(projectId) {
    return [...this.memberships.entries()]
      .filter(([, record]) => record.projectId === projectId)
      .sort((a, b) => b[1].attachedAt.localeCompare(a[1].attachedAt))
      .map(([sessionId]) => sessionId)
  }

  /**
   * The primary root of a project, which is the default working directory for a
   * new session and the anchor for project-level instruction discovery.
   * @param {string} projectId
   * @returns {string | undefined}
   */
  primaryRoot(projectId) {
    const project = this.projects.get(projectId)
    if (project === undefined) return undefined
    return project.roots.find(root => root.role === 'primary')?.path ?? project.roots[0]?.path
  }

  /**
   * Every session id known to the registry, for diagnostics.
   * @returns {string[]}
   */
  allSessionIds() {
    return [...this.memberships.keys()]
  }
}

/**
 * Fill in fields an older record may predate.
 *
 * The domain schema declares these optional so one schema can read mixed
 * generations (see `domain.js`). That makes them absent from the parsed value,
 * not empty — every reader downstream expects strings and a map, so the gap is
 * closed once, here, rather than at each call site.
 *
 * @param {object} record a record as stored
 * @returns {object} the same record with defaults applied
 */
/** @returns {import('../contracts.js').ProjectRecord} */
function withDefaults(record) {
  return {
    ...record,
    instructions: typeof record.instructions === 'string' ? record.instructions : '',
    instructionsPath: typeof record.instructionsPath === 'string' ? record.instructionsPath : '',
    metadata: record.metadata ?? {},
  }
}

/**
 * Normalise caller metadata into a plain string map; anything else is dropped
 * rather than failing the whole write.
 * @param {unknown} value
 * @returns {Record<string,string>}
 */
function normaliseMetadata(value) {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object') throw new ProjectValidationError('metadata must be an object')
  /** @type {Record<string,string>} */
  const out = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') out[key] = entry
    else out[key] = JSON.stringify(entry)
  }
  return out
}
