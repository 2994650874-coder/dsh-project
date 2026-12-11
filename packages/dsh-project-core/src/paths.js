/**
 * Root-path validation.
 *
 * A project root must be an absolute path to an existing directory. The path is
 * canonicalised through `fs.realpath` so two spellings of the same directory
 * (`F:\a\b`, `F:/a/b/`, a symlink) collapse to one root, and the stored value is
 * the canonical form. This mirrors the Workspace registry's rule, which keeps
 * one uniqueness notion for "the same directory".
 */

import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, parse } from 'node:path'

/** Raised for a root path that cannot be adopted. */
export class RootPathError extends Error {
  constructor(path, reason) {
    super(`invalid project root ${path}: ${reason}`)
    this.name = 'RootPathError'
    this.path = path
    this.reason = reason
  }
}

/**
 * Validate one root path synchronously-cheaply and return its canonical form.
 *
 * The caller supplies the raw value; this rejects relative and blank values
 * before touching the filesystem, then requires an existing directory.
 *
 * @param {unknown} raw - caller-supplied path
 * @param {(path: string) => Promise<{isDirectory: () => boolean}>} [statFn] injection for tests
 * @param {(path: string) => Promise<string>} [realpathFn] injection for tests
 * @returns {Promise<string>} canonical absolute path
 */
export async function resolveRootPath(raw, statFn = stat, realpathFn = realpath) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new RootPathError(String(raw), 'path must be a non-empty string')
  }
  const trimmed = raw.trim()
  const root = parse(trimmed).root
  if (!isAbsolute(trimmed) || (process.platform === 'win32' && (root === '\\' || root === '/'))) {
    throw new RootPathError(trimmed, 'path must be absolute and fully qualified')
  }
  let info
  try {
    info = await statFn(trimmed)
  } catch (error) {
    throw new RootPathError(trimmed, `directory is not accessible (${error.code ?? error.message})`)
  }
  if (!info.isDirectory()) {
    throw new RootPathError(trimmed, 'path is not a directory')
  }
  return await realpathFn(trimmed)
}

/**
 * Async alias kept for the registry, which validates asynchronously during a
 * create/update write.
 * @param {unknown} raw
 * @returns {Promise<string>}
 */
export async function validateRootPath(raw) {
  return await resolveRootPath(raw)
}

/** Compare canonical paths without changing POSIX filename semantics. */
export function projectDirectoryKey(value, platform = process.platform) {
  if (typeof value !== 'string' || value === '') return ''
  if (platform === 'win32') return value.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
  return value.replace(/\/+$/, '') || '/'
}

/** Find the only project whose primary root matches the current directory. */
export function projectAtPath(projects, cwd, platform = process.platform) {
  const target = projectDirectoryKey(cwd, platform)
  if (target === '') return undefined
  let matched
  for (const project of projects) {
    const primary = project.roots.find(root => root.role === 'primary') ?? project.roots[0]
    if (primary === undefined || projectDirectoryKey(primary.path, platform) !== target) continue
    if (matched !== undefined) return undefined
    matched = project
  }
  return matched
}
