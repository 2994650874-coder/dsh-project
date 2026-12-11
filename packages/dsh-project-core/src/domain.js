/**
 * The `projects` storage domain: record schemas and the spec handed to
 * `ctx.storageDomain.open()`.
 *
 * Two tables:
 * - `projects`    — one record per project, keyed by its generated id.
 * - `memberships` — session -> project, keyed by session id so a session
 *                   belongs to at most one project.
 *
 * `single` layout: the record count is small (tens), every activation reads the
 * whole table, and writes are user-driven.
 */

import { defineDomain, domainTable, schema } from './schema.js'

/** Domain unit name; doubles as the backend unit name. */
export const PROJECTS_DOMAIN = 'projects'

/** Current record format version; bump with a read path that accepts the older one. */
export const PROJECTS_DOMAIN_VERSION = 1

/** One root of a project. Position 0 is the primary root. */
export const projectRootSchema = schema.object({
  position: schema.number({ integer: true, min: 0 }),
  path: schema.string(),
  role: schema.enum(['primary', 'secondary']),
})

/**
 * Durable shape of one project.
 *
 * `instructions`, `instructionsPath` and `metadata` are declared optional on
 * purpose. `storage.zh.md` states the rule for domain schemas: a stored record
 * that fails its schema makes the whole `open()` reject with `invalid-record`,
 * and the declaring owner is expected to "declare the fields older records lack
 * as optional" so that one current schema can read mixed generations.
 *
 * Concretely: a project written before `instructionsPath` existed would fail
 * validation, `open()` would reject, this plugin would never activate, and every
 * project feature — tools, panel, memory, knowledge — would disappear at once.
 * A missing optional field is normalised on read by the registry; the write path
 * still always stores all of them.
 */
export const projectRecordSchema = schema.object({
  id: schema.string(),
  name: schema.string(),
  position: schema.number({ integer: true, min: 0 }),
  roots: schema.array(projectRootSchema),
  instructions: schema.string(),
  instructionsPath: schema.string(),
  metadata: schema.record(schema.string()),
  createdAt: schema.string(),
  updatedAt: schema.string(),
}, ['id', 'name', 'position', 'roots', 'createdAt', 'updatedAt'])

/** Durable shape of one session membership. */
export const membershipRecordSchema = schema.object({
  sessionId: schema.string(),
  projectId: schema.string(),
  attachedAt: schema.string(),
})

/** The domain spec opened at activation. */
export const projectsDomainSpec = defineDomain({
  name: PROJECTS_DOMAIN,
  version: PROJECTS_DOMAIN_VERSION,
  layout: 'single',
  tables: {
    projects: domainTable(projectRecordSchema),
    memberships: domainTable(membershipRecordSchema),
  },
})
