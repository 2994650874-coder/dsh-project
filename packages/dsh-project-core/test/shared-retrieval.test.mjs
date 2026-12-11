import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProjectContext } from '../src/context.js'
import { createProjectModelService } from '../src/models/service.js'

function prompt() {
  const agent = { session: { id: 'fixture-chat' } }
  const messages = [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'synthetic question' }] }]
  return { agent, messages, next: async () => ({ kind: 'enter', messages, startsRequestSeries: true }) }
}

const evidence = text => ({ message: { role: 'user', source: { kind: text }, content: [{ type: 'text', text }] } })

test('two active engines share one embedding of the same query, and other turns get their own request', async t => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-shared-models-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const requests = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const input = JSON.parse(Buffer.concat(chunks))
    requests.push(req.url)
    res.setHeader('content-type', 'application/json')
    if (req.url.endsWith('/embeddings')) return res.end(JSON.stringify({ data: input.input.map((_, index) => ({ index, embedding: [1, 0] })) }))
    res.end(JSON.stringify({ results: input.documents.map((_, index) => ({ index, relevance_score: 1 - index / 10 })) }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'
  const models = createProjectModelService({}, home)
  t.after(() => models.dispose())
  assert.equal(models.getSettings().embed.provider, 'legacy')
  models.save({ embed: { provider: 'api', model: 'embedding', baseUrl }, rerank: { mode: 'api', model: 'ranking', baseUrl } })
  const registry = { projectOfSession: () => ({ id: 'project-a' }) }
  const common = createProjectContext({ registry })
  const legacy = { embed: { provider: 'ollama', model: 'old' } }
  const enabled = new Set()
  for (const name of ['knowledge', 'memory']) {
    const unregister = common.register(name, {
      async prepare({ messages }, turn) {
        const model = name === 'knowledge' ? models.current().runtime : models.forMemory(legacy)
        const vector = await turn.embedQuery(model, messages[0].content[0].text)
        assert.deepEqual(vector, [1, 0])
        assert.deepEqual(await model.score('fixture', [{ content: name }, { content: 'second' }], turn.signal, 300), [1, 0.9])
        return evidence(name)
      },
    })
    enabled.add(unregister)
  }
  const payload = prompt()
  const first = await common.onPreStep(payload, payload.next)
  assert.equal(first.startsRequestSeries, true)
  assert.deepEqual(first.messages.slice(1).map(item => item.source.kind), ['knowledge', 'memory'])
  assert.equal(requests.filter(path => path.endsWith('/embeddings')).length, 1)
  assert.equal(requests.filter(path => path.endsWith('/rerank')).length, 2)

  const [stopKnowledge, stopMemory] = enabled
  stopKnowledge()
  const memoryOnly = await common.onPreStep(payload, payload.next)
  assert.deepEqual(memoryOnly.messages.slice(1).map(item => item.source.kind), ['memory'])
  stopMemory()
  const saved = JSON.parse(await readFile(join(home, 'dsh-project-models.json'), 'utf8'))
  assert.equal(saved.embed.model, 'embedding')
  assert.equal(requests.filter(path => path.endsWith('/embeddings')).length, 2)
})

test('a slow branch cannot block ready evidence beyond the shared allowance', async () => {
  const common = createProjectContext({ registry: { projectOfSession: () => ({ id: 'a' }) }, budgetMs: 90 })
  let committed = 0
  common.register('memory', { prepare: async () => ({ ...evidence('fast-memory'), commit() { committed++ } }) })
  common.register('knowledge', { prepare: () => new Promise(() => {}) })
  const payload = prompt()
  const start = performance.now()
  const result = await common.onPreStep(payload, payload.next)
  assert.ok(performance.now() - start < 500)
  assert.deepEqual(result.messages.slice(1).map(item => item.source.kind), ['fast-memory'])
  assert.equal(committed, 1)
})

test('a hung embedding still leaves time to use initial evidence', async () => {
  const common = createProjectContext({ registry: { projectOfSession: () => ({ id: 'a' }) }, budgetMs: 160 })
  const runtime = { profile: 'test', embedQuery: () => new Promise(() => {}) }
  common.register('knowledge', {
    async prepare(_, turn) {
      assert.equal(await turn.embedQuery(runtime, 'example'), undefined)
      return evidence('keywords')
    },
  })
  const payload = prompt()
  const result = await common.onPreStep(payload, payload.next)
  assert.deepEqual(result.messages.slice(1).map(item => item.source.kind), ['keywords'])
})

test('moving out and back while waiting withdraws both branches from the old request', async () => {
  const common = createProjectContext({ registry: { projectOfSession: () => ({ id: 'a' }) } })
  const events = []
  const payload = prompt()
  payload.agent.session.snapshotEvents = from => events.slice(from)
  Object.defineProperty(payload.agent.session, 'seq', { get: () => events.length })
  common.register('knowledge', { prepare: async () => {
    events.push({ seq: 0, type: 'working-directory/change' }, { seq: 1, type: 'working-directory/change' })
    return evidence('old-knowledge')
  } })
  common.register('memory', { prepare: async () => evidence('old-memory') })
  const result = await common.onPreStep(payload, payload.next)
  assert.equal(result.messages.length, 1)
})
