import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createProjectContext } from '../../dsh-project-core/src/context.js'
import { buildAutoRetrieveMessage } from '../lib/tool-knowledge/index.js'

test('knowledge deduplicates evidence admitted by shared project recall', async () => {
  const base = { id: 'base-a', name: 'Reference library' }
  const hit = {
    chunkId: 'chunk-a', baseId: base.id, documentId: 'document-a',
    documentTitle: 'Checklist reference', text: 'Zircon deployment checklist requires a staging review.', score: 0.9,
  }
  const knowledge = {
    isEnabled: () => true,
    getConfig: () => ({ autoRetrieve: true }),
    getConfigFor: () => ({ autoRetrieve: true, autoRetrieveWeight: 3 }),
    listBases: () => [base],
    enabledBases: () => [base],
    sharedEmbeddingRuntime: () => undefined,
    rerankSettings: () => undefined,
    search: async () => ({ hits: [hit] }),
    warn: message => assert.fail(message),
  }
  const context = createProjectContext({ registry: { projectOfSession: () => ({ id: 'project-a' }) } })
  const agent = { id: 'recall-dedup-fixture', session: { id: 'fixture-chat' } }
  context.register('knowledge', {
    prepare(_, turn) {
      return buildAutoRetrieveMessage(knowledge, agent, 'zircon deployment checklist', turn.signal, undefined, turn.isCurrent, turn)
    },
  })
  const messages = [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'zircon deployment checklist' }] }]
  const preStep = () => context.onPreStep({ agent, messages }, async () => ({ kind: 'enter', messages }))
  assert.equal((await preStep()).messages.at(-1).source.kind, 'dsh-project-knowledge')
  assert.deepEqual((await preStep()).messages, messages)
})
