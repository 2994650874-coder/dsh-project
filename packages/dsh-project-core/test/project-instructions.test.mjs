import assert from 'node:assert/strict'
import test from 'node:test'
import { ProjectRegistry } from '../src/registry.js'
import { createProjectTools } from '../src/tools.js'
import { projectInstructionContext } from '../src/project-instructions.js'

function fixture() {
  const root = process.cwd()
  const projects = new Map([
    ['a', { id: 'a', name: 'A', roots: [{ path: root, role: 'primary' }], instructions: 'legacy' }],
    ['b', { id: 'b', name: 'B', roots: [{ path: root + '-b', role: 'primary' }] }],
  ])
  projects.put = async (id, row) => projects.set(id, row)
  let directory = root
  const registry = new ProjectRegistry({
    domain: { table: name => name === 'projects' ? projects : new Map() },
    sessionCwd: () => directory,
  })
  return { registry, move: name => { directory = root + '-' + name } }
}

test('tool edits one section, preserves earlier calls and refuses stale or unstructured writes', async () => {
  const { registry } = fixture()
  const tool = createProjectTools(registry).find(item => item.name === 'project_set_instructions')
  const add = (section, instructions) => tool.execute({ projectId: 'a', section, instructions })
  await Promise.all([add('preference', 'One'), add('preference', 'Two'), add('direction', 'D')])
  await add('preference', 'Two')
  assert.deepEqual(registry.getProjectInstructions('a'), {
    sections: { preference: 'One\n\nTwo', direction: 'D', prohibition: '' },
    legacyText: 'legacy', legacyFile: '',
  })
  await assert.rejects(tool.execute({ projectId: 'a', instructions: 'old replacement' }), /栏目/)
  await assert.rejects(registry.editProjectInstructions('a', {
    section: 'preference', operation: 'replace', instructions: 'Overwrite', expected: 'One',
  }), /已更新/)
})

test('project content attaches to the new native baseline and subsequent updates only append', async () => {
  const { registry, move } = fixture()
  const hook = projectInstructionContext(registry)
  const events = []
  const session = { id: 'test', seq: 0, surface: { nodes: [] }, snapshotEvents: start => events.slice(start) }
  const user = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello' }] }
  const native = { role: 'user', source: { kind: 'agent-instructions', baseline: true, changes: [] },
    content: [{ type: 'text', text: '<system-reminder>\nInstructions from: AGENTS.md\nWorkspace\n</system-reminder>' }] }
  async function step(messages) {
    const result = await hook({ agent: { session }, step: 1, messages: [user] }, async () => ({ kind: 'enter', messages }))
    for (const data of result.messages) {
      session.surface.nodes.push(session.seq)
      events.push({ seq: session.seq++, type: 'user/message', data })
    }
    return result.messages
  }
  assert.deepEqual(await step([user, native]), [user, native])
  await registry.editProjectInstructions('a', { section: 'preference', operation: 'append', instructions: 'A only' })
  const [, merged] = await step([user, native])
  assert.equal(merged.source, native.source)
  assert.match(merged.content[0].text, /Workspace[\s\S]+【项目协作偏好】\nA only[\s\S]+<\/system-reminder>$/)
  assert.doesNotMatch(merged.content[0].text, /项目方向|legacy/)
  assert.doesNotMatch(native.content[0].text, /A only/)
  assert.deepEqual(await step([user]), [user])
  move('b')
  await registry.editProjectInstructions('b', { section: 'direction', operation: 'append', instructions: 'B only' })
  const [, updated] = await step([user])
  assert.match(updated.content[0].text, /【项目方向】\nB only/)
  assert.doesNotMatch(updated.content[0].text, /A only/)
  move('outside')
  const [, removal] = await step([user])
  assert.match(removal.content[0].text, /Instructions removed/)
  assert.deepEqual(await step([user]), [user])
})
