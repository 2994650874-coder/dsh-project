import assert from 'node:assert/strict'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { MemoryStore } from '../../dsh-project-memory/src/store.js'
import { apply } from '../index.js'

const projectId = 'deletion-test'

function deletionRoute(memory) {
  const steps = []
  let retained = true
  let route
  const services = {
    projectMemory: memory,
    projectKnowledge: {
      async deleteProjectData(id, commit) {
        assert.equal(id, projectId)
        steps.push('knowledge')
        return await commit()
      },
    },
  }
  apply({
    projectRegistry: {
      get: () => retained ? { id: projectId } : undefined,
      checkDeletionWritable: async () => { steps.push('preflight'); return true },
      async delete() { steps.push('registry'); retained = false; return true },
    },
    get: name => services[name],
    effect: fn => fn(),
    webServer: { register: entry => { route = entry.handler } },
  })
  return {
    steps,
    retained: () => retained,
    async request() {
      const req = Readable.from([Buffer.from(JSON.stringify({ projectId }))])
      Object.assign(req, { url: '/project-ui/delete', method: 'POST', headers: { host: 'localhost' } })
      let status
      let body
      await route(req, {
        writeHead: value => { status = value },
        end: value => { body = JSON.parse(value) },
      })
      return { status, body }
    },
  }
}

test('failed memory cleanup retains the registration and the same request can be retried', async () => {
  let fail = true
  const route = deletionRoute({
    async deleteProjectData(id, commit) {
      assert.equal(id, projectId)
      route.steps.push('memory')
      if (fail) throw new Error('memory directory is locked')
      return await commit()
    },
  })
  assert.equal((await route.request()).status, 500)
  assert.equal(route.retained(), true)
  assert.deepEqual(route.steps, ['preflight', 'knowledge', 'memory'])
  fail = false
  assert.deepEqual(await route.request(), { status: 200, body: { removed: true } })
  assert.equal(route.retained(), false)
  assert.deepEqual(route.steps.slice(3), ['preflight', 'knowledge', 'memory', 'registry'])
})

test('unavailable memory cleanup stops deletion before touching either store', async () => {
  const route = deletionRoute(undefined)
  assert.equal((await route.request()).status, 503)
  assert.equal(route.retained(), true)
  assert.deepEqual(route.steps, [])
})

test('memory cannot reopen while removal is committing and the guard releases on failure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-memory-delete-'))
  const store = new MemoryStore(root)
  try {
    store.dbFor(projectId)
    await assert.rejects(store.removeProject(projectId, async () => {
      await assert.rejects(access(store.dirFor(projectId)), { code: 'ENOENT' })
      assert.throws(() => store.dbFor(projectId), /being removed/)
      throw new Error('registry write failed')
    }), /registry write failed/)
    assert.equal(await store.removeProject(projectId, async () => true), true)
    await assert.rejects(access(store.dirFor(projectId)), { code: 'ENOENT' })
  } finally {
    store.closeAll()
    await rm(root, { recursive: true, force: true })
  }
})
