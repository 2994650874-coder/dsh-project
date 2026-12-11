import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { transform } from 'esbuild'

const source = await readFile(new URL('../src/knowledge/artifacts.ts', import.meta.url), 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'esm' })
const { ArtifactRepository } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

test('document and evidence tools receive lossless processing metadata with or without page information', async () => {
  const repository = new ArtifactRepository()
  const document = {
    schemaVersion: 1, text: 'sample', sourceHash: 'sample', provider: 'builtin',
    optionsFingerprint: 'default', completeness: 'unknown', blocks: [], assets: [], warnings: [],
  }
  const fields = { processorVersion: '1', pageCount: 0, processedPages: [] }
  for (const metadata of [{}, fields]) {
    const info = await repository.save('base', 'doc', { document: { ...document, ...metadata }, assets: [] })
    assert.deepEqual(JSON.parse(JSON.stringify(info)), info)
    for (const key of Object.keys(fields)) {
      assert.equal(Object.hasOwn(info, key), Object.hasOwn(metadata, key))
      assert.deepEqual(info[key], metadata[key])
    }
  }
})
