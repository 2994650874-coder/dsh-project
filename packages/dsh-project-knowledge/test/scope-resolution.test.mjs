import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const apiEntry = fileURLToPath(new URL('../src/ui/client/api.ts', import.meta.url))
const { outputFiles } = await build({ entryPoints: [apiEntry], bundle: true, write: false, platform: 'node', format: 'esm' })
const { KnowledgeApi } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('知识库面板与全局设置各自保留请求目标', async context => {
  const global = new KnowledgeApi()
  const projectA = new KnowledgeApi('project-a')
  const requests = []
  context.mock.method(globalThis, 'fetch', async url => {
    requests.push(url)
    return new Response(JSON.stringify({ ok: true, value: [] }))
  })

  await projectA.listBases()
  const projectB = new KnowledgeApi('project-b')
  await projectB.listBases()
  await global.listBases()
  await projectA.listDocuments('pending-document')
  assert.deepEqual(requests, [
    '/project-knowledge/projects/project-a/bases',
    '/project-knowledge/projects/project-b/bases',
    '/project-knowledge/bases',
    '/project-knowledge/projects/project-a/bases/pending-document/documents',
  ])
})

test('原文件与证据资源地址沿用所属面板的项目', () => {
  const project = new KnowledgeApi('project/a')
  assert.equal(project.rawDocumentUrl('doc/a'), '/project-knowledge/projects/project%2Fa/documents/doc%2Fa/raw')
  assert.equal(project.artifactUrl('doc/a', 'rev/1', 'page/1'),
    '/project-knowledge/projects/project%2Fa/documents/doc%2Fa/artifacts/page%2F1?revision=rev%2F1')
})
