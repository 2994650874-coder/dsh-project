/**
 * Offline contract test for the project core.
 *
 * Runs the registry against an in-memory stand-in for the storage domain so the
 * durable semantics (ordering, multi-root, membership, delete discipline) are
 * exercised without a running Harness. The stand-in reproduces only the KvTable
 * surface the registry uses: `get`, `entries`, `keys`, `size`, `put`, `delete`,
 * `deleteMany`, `update`.
 *
 * Run: node 03-实现/packages/dsh-project-core/test/registry.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ProjectRegistry, ProjectNotFoundError, ProjectValidationError } from '../src/registry.js'
import { projectDirectoryKey, resolveRootPath, RootPathError } from '../src/paths.js'
import { projectsDomainSpec, projectRecordSchema, membershipRecordSchema } from '../src/domain.js'
import { schema } from '../src/schema.js'

/** Minimal in-memory KvTable. */
function memoryTable(schemaNode) {
  const map = new Map()
  return {
    get: (key) => map.get(key),
    keys: () => [...map.keys()],
    entries: () => [...map.entries()],
    get size() { return map.size },
    async put(key, value) { map.set(key, schemaNode.parse(structuredClone(value))) },
    async delete(key) { return map.delete(key) },
    async deleteMany(keys) {
      let removed = 0
      for (const key of keys) if (map.delete(key)) removed += 1
      return removed
    },
    async update(key, fn) {
      if (!map.has(key)) throw new Error(`missing-key: ${key}`)
      const next = fn(map.get(key))
      await this.put(key, next)
      return next
    },
  }
}

/** Minimal domain handle with the two tables the registry resolves. */
function memoryDomain() {
  const tables = {
    projects: memoryTable(projectRecordSchema),
    memberships: memoryTable(membershipRecordSchema),
  }
  return { table: (name) => tables[name], name: projectsDomainSpec.name, close: async () => {} }
}

let idSeed = 0
function makeRegistry() {
  idSeed = 0
  return new ProjectRegistry({
    domain: memoryDomain(),
    newId: () => `p${++idSeed}`,
    now: () => '2026-11-19T00:00:00.000Z',
  })
}

const results = []
async function test(title, fn) {
  try {
    await fn()
    results.push(`PASS  ${title}`)
  } catch (error) {
    results.push(`FAIL  ${title}\n      ${error.message}`)
    process.exitCode = 1
  }
}

const scratch = await mkdtemp(join(tmpdir(), 'dsh-project-test-'))
const rootA = join(scratch, 'alpha')
const rootB = join(scratch, 'beta')
const extra = join(scratch, 'gamma')
await mkdir(rootA, { recursive: true })
await mkdir(rootB, { recursive: true })
await mkdir(extra, { recursive: true })
const fileNotDir = join(scratch, 'file.txt')
await writeFile(fileNotDir, 'x')

await test('schema rejects a non-string field', () => {
  assert.throws(() => projectRecordSchema.parse({ id: 1 }), /expected string/)
})

await test('schema rejects an unknown root role', () => {
  assert.throws(
    () => projectRecordSchema.parse({
      id: 'x', name: 'n', position: 0, instructions: '', instructionsPath: '',
      metadata: {}, createdAt: '', updatedAt: '',
      roots: [{ position: 0, path: 'C:\\a', role: 'tertiary' }],
    }),
    /expected one of primary \| secondary/,
  )
})

await test('root path must be absolute', async () => {
  await assert.rejects(() => resolveRootPath('relative/path'), RootPathError)
})

await test('absolute paths do not rely on the current Windows drive', async () => {
  if (process.platform !== 'win32') return
  let checked = false
  const stat = async () => {
    checked = true
    return { isDirectory: () => true }
  }
  await assert.rejects(() => resolveRootPath('\\work', stat, async path => path), /fully qualified/)
  assert.equal(checked, false)
})

await test('directory keys fold Windows paths and preserve POSIX names', () => {
  assert.equal(projectDirectoryKey('F:/Work/Project/', 'win32'), 'f:\\work\\project')
  assert.notEqual(projectDirectoryKey('/Work', 'linux'), projectDirectoryKey('/work', 'linux'))
  assert.notEqual(projectDirectoryKey('/work/file\\name', 'linux'), projectDirectoryKey('/work/file/name', 'linux'))
  assert.equal(projectDirectoryKey('/', 'linux'), '/')
})

await test('root path must exist and be a directory', async () => {
  await assert.rejects(() => resolveRootPath(join(scratch, 'nope')), RootPathError)
  await assert.rejects(() => resolveRootPath(fileNotDir), /not a directory/)
})

await test('root path canonicalises to realpath', async () => {
  const resolved = await resolveRootPath(rootA)
  assert.equal(typeof resolved, 'string')
  assert.ok(resolved.includes('alpha'))
})

await test('create stores the primary root as role primary', async () => {
  const registry = makeRegistry()
  const project = await registry.create({ name: 'Alpha', roots: [rootA, rootB] })
  assert.equal(project.roots.length, 2)
  assert.equal(project.roots[0].role, 'primary')
  assert.equal(project.roots[1].role, 'secondary')
  assert.equal(registry.primaryRoot(project.id), project.roots[0].path)
})

await test('create rejects a blank name and an empty root list', async () => {
  const registry = makeRegistry()
  await assert.rejects(() => registry.create({ name: '   ', roots: [rootA] }), ProjectValidationError)
  await assert.rejects(() => registry.create({ name: 'x', roots: [] }), ProjectValidationError)
})

await test('create rejects duplicate roots', async () => {
  const registry = makeRegistry()
  await assert.rejects(() => registry.create({ name: 'x', roots: [rootA, rootA] }), /duplicate root/)
})

await test('new projects are prepended to the display order', async () => {
  const registry = makeRegistry()
  await registry.create({ name: 'first', roots: [rootA] })
  await registry.create({ name: 'second', roots: [rootB] })
  const names = registry.list().map(p => p.name)
  assert.equal(names[0], 'second')
})

await test('concurrent creates keep unique positions after a rejected mutation', async () => {
  const registry = makeRegistry()
  await registry.create({ name: 'Original', roots: [rootA] })
  const [first, rejected, last] = await Promise.allSettled([
    registry.create({ name: 'First', roots: [rootB] }),
    registry.create({ name: '', roots: [rootA] }),
    registry.create({ name: 'Last', roots: [extra] }),
  ])
  assert.equal(first.status, 'fulfilled')
  assert.equal(rejected.status, 'rejected')
  assert.equal(last.status, 'fulfilled')
  assert.deepEqual(registry.list().map(project => project.position), [0, 1, 2])
  assert.deepEqual(registry.list().map(project => project.name), ['Last', 'First', 'Original'])
})

await test('membership is idempotent and moves between projects', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA] })
  const b = await registry.create({ name: 'B', roots: [rootB] })
  assert.equal(await registry.attachSession(a.id, 's1'), true)
  assert.equal(await registry.attachSession(a.id, 's1'), false)
  assert.equal(registry.attachedProjectOfSession('s1')?.id, a.id)
  assert.equal(await registry.attachSession(b.id, 's1'), true)
  assert.equal(registry.attachedProjectOfSession('s1')?.id, b.id)
  assert.deepEqual(registry.sessionsOf(a.id), [])
  assert.deepEqual(registry.sessionsOf(b.id), ['s1'])
})

await test('attach to an unknown project is rejected', async () => {
  const registry = makeRegistry()
  await assert.rejects(() => registry.attachSession('nope', 's1'), ProjectNotFoundError)
})

await test('detach is idempotent', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA] })
  await registry.attachSession(a.id, 's1')
  assert.equal(await registry.detachSession('s1'), true)
  assert.equal(await registry.detachSession('s1'), false)
  assert.equal(registry.projectOfSession('s1'), undefined)
})

await test('delete removes memberships and leaves other projects alone', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA] })
  const b = await registry.create({ name: 'B', roots: [rootB] })
  await registry.attachSession(a.id, 's1')
  await registry.attachSession(a.id, 's2')
  await registry.attachSession(b.id, 's3')
  assert.equal(await registry.delete(a.id), true)
  assert.equal(registry.get(a.id), undefined)
  assert.deepEqual(registry.sessionsOf(b.id), ['s3'])
  assert.equal(registry.projectOfSession('s1'), undefined)
  assert.equal(await registry.delete(a.id), false)
})

await test('update patches only supplied fields', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA], instructions: 'old' })
  const updated = await registry.update(a.id, { name: 'A2' })
  assert.equal(updated.name, 'A2')
  assert.equal(updated.instructions, 'old')
  assert.deepEqual(updated.roots.map(r => r.path), a.roots.map(r => r.path))
})

await test('update rejects a bad root replacement', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA] })
  await assert.rejects(() => registry.update(a.id, { roots: [fileNotDir] }), /not a directory/)
})

await test('insertBefore reorders and persists positions', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA] })
  await registry.create({ name: 'B', roots: [rootB] })
  await registry.create({ name: 'C', roots: [extra] })
  const order = await registry.insertBefore(a.id)
  assert.equal(order[order.length - 1], a.id)
  const positions = registry.list().map(p => p.position)
  assert.deepEqual(positions, [...positions].sort((x, y) => x - y))
})

await test('metadata coerces non-string values instead of failing', async () => {
  const registry = makeRegistry()
  const a = await registry.create({ name: 'A', roots: [rootA], metadata: { n: 3, deep: { x: 1 } } })
  assert.equal(a.metadata.n, '3')
  assert.equal(a.metadata.deep, '{"x":1}')
})

await test('schema builder rejects boolean where string is declared', () => {
  const s = schema.object({ a: schema.string() })
  assert.throws(() => s.parse({ a: true }), /expected string/)
})

// --- capability gating by working directory -------------------------------
//
// The live directory decides capability scope independently of legacy membership.

/**
 * Build a registry whose session cwd comes from a mutable map, so a test can
 * "move" a session the way switching workspace does.
 * @param {Record<string, string>} [cwds]
 */
async function makeMovingRegistry(cwds = {}) {
  const root = await mkdtemp(join(tmpdir(), 'proj-cwd-'))
  const primary = join(root, 'work')
  await mkdir(primary, { recursive: true })
  const registry = new ProjectRegistry({
    domain: memoryDomain(),
    newId: () => `p${++idSeed}`,
    now: () => '2026-11-19T00:00:00.000Z',
    sessionCwd: (sessionId) => cwds[sessionId],
  })
  const project = await registry.create({ name: 'Moving', roots: [primary] })
  return { registry, project, primary, cwds, root }
}

await test('a session running in the project root gets the project', async () => {
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = primary
  assert.equal(registry.projectOfSession('sess-1')?.id, project.id)
})

await test('moving the session out withdraws the project', async () => {
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = primary
  assert.equal(registry.projectOfSession('sess-1')?.id, project.id)
  // Moving to another workspace is just a different cwd.
  cwds['sess-1'] = 'F:\\somewhere\\else'
  assert.equal(registry.projectOfSession('sess-1'), undefined, 'project still applied after moving out')
})

await test('moving the session back restores the project', async () => {
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = 'F:\\somewhere\\else'
  assert.equal(registry.projectOfSession('sess-1'), undefined)
  cwds['sess-1'] = primary
  assert.equal(registry.projectOfSession('sess-1')?.id, project.id, 'project did not come back')
})

await test('the membership survives a move, so nothing is lost', async () => {
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = 'F:\\somewhere\\else'
  assert.equal(registry.projectOfSession('sess-1'), undefined)
  // The record is still there and still points at the project.
  assert.equal(registry.attachedProjectOfSession('sess-1')?.id, project.id)
  assert.deepEqual(registry.sessionsOf(project.id), ['sess-1'])
})

await test('a subdirectory is a different directory, not "inside" the project', async () => {
  // Mirrors the Workspace registry, which compares canonical paths for equality
  // and has no notion of containment.
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = join(primary, 'nested')
  assert.equal(registry.projectOfSession('sess-1'), undefined, 'a subdirectory was treated as the project')
})

await test('a trailing separator and Windows case normalization preserve identity', async () => {
  const { registry, project, primary, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = process.platform === 'win32' ? primary.toUpperCase() + '\\' : primary + '/'
  assert.equal(registry.projectOfSession('sess-1')?.id, project.id)
})

await test('an unavailable live cwd withdraws capabilities but preserves the attachment', async () => {
  const { registry, project } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  assert.equal(registry.projectOfSession('sess-1'), undefined)
  assert.equal(registry.attachedProjectOfSession('sess-1')?.id, project.id)
})

await test('one existing session follows outside → A → B → outside → A without changing legacy records', async () => {
  const { registry, primary, cwds, project: a } = await makeMovingRegistry()
  const b = await registry.create({ name: 'B', roots: [rootB] })
  const id = 'sess-1'
  for (const [cwd, expected] of [[undefined, undefined], [primary, a.id], [rootB, b.id], [rootA, undefined], [primary, a.id]]) {
    cwds[id] = cwd
    assert.equal(registry.projectOfSession(id)?.id, expected)
  }
  assert.equal(registry.attachedProjectOfSession(id), undefined)
  await registry.attachSession(a.id, id)
  cwds[id] = rootB
  assert.equal(registry.projectOfSession(id)?.id, b.id)
  assert.equal(registry.attachedProjectOfSession(id)?.id, a.id)
  await registry.create({ name: 'Duplicate B', roots: [rootB] })
  assert.equal(registry.projectOfSession(id), undefined)
})

await test('an attached project is reported even while it is inactive', async () => {
  const { registry, project, cwds } = await makeMovingRegistry()
  await registry.attachSession(project.id, 'sess-1')
  cwds['sess-1'] = 'F:\\elsewhere'
  // The panel shows "attached but inactive"; capability gating asks the other
  // question. Both must be answerable.
  assert.equal(registry.attachedProjectOfSession('sess-1')?.id, project.id)
  assert.equal(registry.projectOfSession('sess-1'), undefined)
})

// A domain schema that rejects one stored record makes the whole `open()`
// reject (`invalid-record`), which would take this plugin — and every project
// feature with it — down until the record is fixed by hand. `storage.zh.md`
// therefore expects a current schema to accept mixed generations, typically by
// declaring fields older records lack as optional. These two tests pin that.
await test('the project schema accepts a record that predates the optional fields', () => {
  const minimal = {
    id: 'p1',
    name: 'older project',
    position: 0,
    roots: [{ position: 0, path: 'F:\\x', role: 'primary' }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
  assert.doesNotThrow(() => projectRecordSchema.parse(minimal))

  // The genuinely required fields still have to be there.
  const noName = { ...minimal }
  delete noName.name
  assert.throws(() => projectRecordSchema.parse(noName), /missing required field 'name'/)
})

await test('a record missing optional fields reads back with defaults', async () => {
  // Build the domain and seed the projects table before wrapping it: the
  // in-memory table validates on put, and a record that predates a field would
  // be rejected by a schema that still listed it as required — which is exactly
  // the failure this test guards against. Seeding directly models "a record an
  // older version already wrote".
  const projects = new Map()
  const memberships = new Map()
  const tables = {
    projects: {
      get: (key) => projects.get(key),
      keys: () => [...projects.keys()],
      entries: () => [...projects.entries()],
      get size() { return projects.size },
      async put(key, value) { projects.set(key, value) },
      async delete(key) { return projects.delete(key) },
      async deleteMany(keys) { let n = 0; for (const k of keys) if (projects.delete(k)) n += 1; return n },
    },
    memberships: memoryTable(membershipRecordSchema),
  }
  projects.set('p-old', {
    id: 'p-old',
    name: 'older project',
    position: 0,
    roots: [{ position: 0, path: 'F:\\x', role: 'primary' }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })

  const registry = new ProjectRegistry({
    domain: { table: (name) => tables[name], name: projectsDomainSpec.name, close: async () => {} },
    newId: () => 'generated',
    sessionCwd: () => undefined,
  })
  const read = registry.get('p-old')
  assert.equal(read.instructions, '')
  assert.equal(read.instructionsPath, '')
  assert.deepEqual(read.metadata, {})
  // And the list path must not choke on it either.
  assert.equal(registry.list().length, 1)
})

await rm(scratch, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
