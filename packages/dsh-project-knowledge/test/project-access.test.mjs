import assert from 'node:assert/strict'
import test from 'node:test'
import { KnowledgeService } from '../lib/knowledge/index.js'
import { installProjectScopeBridge, resolveKnowledgeProjectId } from '../src/project/scope-bridge.js'

test('knowledge dispatch checks current membership and opens the configured store', async () => {
  const projects = new Map([['agent-chat', { id: 'a' }], ['tool-chat', { id: 'b' }]])
  const agent = { session: { id: 'agent-chat' } }
  const calls = []
  let dispatch
  const ctx = {
    get: () => ({ projectOfSession: id => projects.get(id) }),
    on(name, handler) {
      assert.equal(name, 'tools/execute')
      dispatch = handler
    },
  }
  installProjectScopeBridge(ctx, {
    engine: () => ({
      projectStoreDirFor: id => id === 'b' ? '/configured/b' : undefined,
      withProjectStore(id, layout, run) {
        calls.push([id, layout.storeDir])
        return run()
      },
    }),
  })
  assert.equal(resolveKnowledgeProjectId(ctx, agent), 'a')
  const exec = { name: 'projectKnowledge_search', agent, sessionId: 'tool-chat' }
  assert.equal(await dispatch(exec, () => 'result'), 'result')
  assert.deepEqual(calls, [['b', '/configured/b']])
  await assert.rejects(dispatch({ ...exec, sessionId: '' }, () => assert.fail()), /kb-scope/)
  projects.set('tool-chat', { id: 'a' })
  await assert.rejects(dispatch(exec, () => assert.fail()), /storage is unavailable/)
  projects.delete('tool-chat')
  await assert.rejects(dispatch(exec, () => assert.fail()), /kb-scope/)
  assert.deepEqual(calls, [['b', '/configured/b']])
})

test('knowledge only builds summaries for enabled bases and a stale selection fails closed', () => {
  const service = Object.create(KnowledgeService.prototype)
  const baseReads = []
  let ids = ['missing', 'b']
  service.requireStore = () => ({
    getEnabledBaseIds: () => ids,
    listBases: () => [{ id: 'a' }, { id: 'b' }],
    listDocuments: id => { baseReads.push(id); return [] },
  })
  assert.deepEqual(service.enabledScope(), ['b'])
  assert.deepEqual(service.enabledBases().map(base => base.id), ['b'])
  assert.deepEqual(baseReads, ['b'])
  ids = ['missing']
  assert.deepEqual(service.enabledScope(), [])
  assert.deepEqual(service.enabledBases(), [])
  assert.deepEqual(baseReads, ['b'])
  ids = []
  assert.equal(service.enabledScope(), undefined)
  assert.deepEqual(service.enabledBases().map(base => base.id), ['a', 'b'])
})
