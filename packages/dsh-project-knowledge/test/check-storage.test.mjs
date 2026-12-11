import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { checkProjectStorage, findUnregisteredProjectStorage } from '../src/project/check-storage.ts'

test('checks a cold WAL database without creating SQLite sidecars', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'project-storage-check-'))
  const paths = { metadata: join(dir, 'records.json'), chunkStore: join(dir, 'chunks.sqlite'), rawDir: join(dir, 'raw') }
  try {
    const db = new DatabaseSync(paths.chunkStore)
    try {
      db.exec(`
        PRAGMA journal_mode=WAL;
        CREATE TABLE chunk(base_id TEXT, doc_id TEXT);
        INSERT INTO chunk VALUES ('base', 'doc');
      `)
    } finally {
      db.close()
    }
    await writeFile(paths.metadata, JSON.stringify({ tables: {
      bases: { base: { id: 'base' } },
      documents: { doc: { id: 'doc', baseId: 'base', title: 'File', chunkCount: 1 } },
    } }))
    const before = (await readdir(dir)).sort()
    assert.deepEqual(before, ['chunks.sqlite', 'records.json'])
    assert.deepEqual(await checkProjectStorage(paths, () => false), {status: 'ok', issues: [], issueCount: 0})
    assert.deepEqual((await readdir(dir)).sort(), before)
  } finally {
    await rm(dir, {recursive: true, force: true})
  }
})

test('finds hidden project storage and skips known projects and cleared metadata', async () => {
  const root = await mkdtemp(join(tmpdir(), 'project-residue-check-'))
  try {
    const metadata = await mkdir(join(root, 'storages'), {recursive: true})
    const project = '00000000-0000-4000-8000-000000000001'
    const orphan = '00000000-0000-4000-8000-000000000002'
    const cleared = '00000000-0000-4000-8000-000000000003'
    const indexOnly = '00000000-0000-4000-8000-000000000004'
    for (const id of [project, orphan, cleared]) {
      const filename = 'knowledge_project_' + id.replaceAll('-', '_') + '.json'
      const bases = id === cleared ? {} : {base: {id: 'base'}}
      await writeFile(join(metadata, filename), JSON.stringify({tables: {bases}}))
    }
    const knowledge = join(root, indexOnly, 'knowledge')
    await mkdir(knowledge, {recursive: true})
    await writeFile(join(knowledge, 'knowledge-chunks.sqlite'), '')
    const found = await findUnregisteredProjectStorage(root, metadata, () => [project])
    assert.deepEqual(found.map(entry => entry.id).sort(), [orphan, indexOnly])
    assert.ok(found.every(entry => entry.status === 'issues' && entry.issueCount === 1))
    assert.deepEqual(await findUnregisteredProjectStorage(root, metadata, () => [project, orphan, indexOnly]), [])
  } finally {
    await rm(root, {recursive: true, force: true})
  }
})
