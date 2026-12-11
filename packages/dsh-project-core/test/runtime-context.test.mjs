import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { apply } from '../index.js'

test('project context reports declared knowledge tools without engine service lookup', async () => {
  const root = resolve('project')
  const project = { id: 'project-a', name: 'Project A', roots: [{ path: root, role: 'primary' }] }
  const session = { id: 'session-a' }
  const agent = { session }
  const toolSet = {}
  let schemas = [{ name: 'projectKnowledge_search' }]
  let cwd = root
  let currentContext
  const services = {
    sessions: new Map([[session.id, session]]),
    workingDirectory: { get: () => cwd },
  }
  await apply({
    logger: { info() {}, warn() {} },
    storageDomain: {
      open: async () => ({
        close() {},
        table: name => new Map(name === 'projects' ? [[project.id, project]] : []),
      }),
    },
    systemPrompt: {
      context: definition => { currentContext = definition },
      section() {},
    },
    tools: {
      register() {},
      schemas: (owner, selected) => {
        assert.equal(owner, agent)
        assert.ok(selected === undefined || selected === toolSet)
        return schemas
      },
    },
    effect: callback => callback(),
    provide() {},
    plugin: async () => {},
    get: key => services[key],
  })

  const assembly = { agent, toolSet }
  assert.match(currentContext.text(assembly), /Available project tools: project knowledge \(projectKnowledge_\*\)\./)
  assert.match(currentContext.text(assembly), /Current project: "Project A"\. Continue the existing conversation\./)
  assert.match(currentContext.text(assembly), /prefer the corresponding project tools/)
  assert.doesNotMatch(currentContext.text(assembly), /project memory/)
  assert.equal(currentContext.text({ agent, scope: agent }), currentContext.text(assembly))

  schemas = [{ name: 'knowledge_search' }]
  assert.match(currentContext.text(assembly), /Current project: "Project A"/)
  assert.doesNotMatch(currentContext.text(assembly), /Available project tools/)
  cwd = resolve('outside')
  assert.match(currentContext.text(assembly), /outside any project/)
})

