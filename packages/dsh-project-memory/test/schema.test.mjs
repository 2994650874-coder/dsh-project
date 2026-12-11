/**
 * Schema-shape validation for the memory tools.
 *
 * A third-party plugin cannot import `@deepseek-ai/dsh-tools`, so `tools.js`
 * reproduces the raw `ToolDefinition` shape by hand. That shape is validated at
 * `ctx.tools.register()` by `assertSupportedJsonSchema`, which enforces a strict
 * subset. This test mirrors the validator's two rules that have bitten us:
 *
 *   1. `required` must be an ARRAY of property names on `type: 'object'` nodes —
 *      the `required: true` author-DSL form (a per-property flag) is NOT raw JSON
 *      Schema and is rejected.
 *   2. `additionalProperties: false` forbids undeclared keys, so a tool's
 *      `execute()` return value must be keyed exactly like its schema.
 *
 * The check below re-implements the subset walk, not the full validator, so it
 * catches the shape mistakes without pretending to be a complete JSON Schema
 * validator. Run it against every tool definition the package ships.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/schema.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createMemoryTools } from '../src/tools.js'
import { MemoryStore } from '../src/store.js'

const container = mkdtempSync(join(tmpdir(), 'dsh-memory-schema-'))
const store = new MemoryStore(container)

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

/** Collect schema-subset violations, mirroring `assertSupportedJsonSchema`. */
function schemaViolations(root, path = 'schema') {
  const out = []
  const SUPPORTED = new Set([
    'type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items',
    'enum', 'const', 'description', 'title', 'default', 'examples',
  ])
  const walk = (node, p) => {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      out.push(`${p} must be a schema object`)
      return
    }
    for (const key of Object.keys(node)) {
      if (!SUPPORTED.has(key)) out.push(`${p}.${key} is not a supported keyword`)
    }
    if (Object.hasOwn(node, 'required')) {
      if (!Array.isArray(node.required)) out.push(`${p}.required must be an array of strings`)
      else if (node.required.some(entry => typeof entry !== 'string')) out.push(`${p}.required must be an array of strings`)
      if (node.type !== 'object') out.push(`${p}.required is not supported on type "${node.type ?? '(none)'}"`)
    }
    if (node.properties !== undefined) {
      if (node.type !== 'object') out.push(`${p}.properties is not supported on type "${node.type}"`)
      else if (node.properties === null || typeof node.properties !== 'object' || Array.isArray(node.properties)) {
        out.push(`${p}.properties must be an object of schemas`)
      } else {
        for (const [key, child] of Object.entries(node.properties)) walk(child, `${p}.properties.${key}`)
      }
    }
    if (node.oneOf) node.oneOf.forEach((branch, i) => walk(branch, `${p}.oneOf[${i}]`))
    if (node.items !== undefined) {
      if (node.type !== 'array') out.push(`${p}.items is not supported on type "${node.type}"`)
      else walk(node.items, `${p}.items`)
    }
  }
  walk(root, path)
  return out
}

const tools = createMemoryTools({
  store,
  scopeOf: (id) => (id === 'in' ? { scope: 'p', projectName: 'P' } : undefined),
  embedConfig: {},
})
const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]))

await test('every tool parameter schema is a supported raw schema', () => {
  for (const tool of tools) {
    const violations = schemaViolations(tool.parameters, `${tool.name}.parameters`)
    assert.deepEqual(violations, [], `${tool.name}.parameters has violations:\n  ${violations.join('\n  ')}`)
  }
})

await test('every tool output schema is a supported raw schema', () => {
  for (const tool of tools) {
    const violations = schemaViolations(tool.output.schema, `${tool.name}.output.schema`)
    assert.deepEqual(violations, [], `${tool.name}.output.schema has violations:\n  ${violations.join('\n  ')}`)
  }
})

await test('three memory tools are registered', () => {
  assert.equal(tools.length, 3)
  assert.deepEqual(
    tools.map(tool => tool.name).sort(),
    ['projectMemory_forget', 'projectMemory_recall', 'projectMemory_remember'],
  )
})

await test('the read tool returns keys matching its declared schema', async () => {
  const exec = { sessionId: 'in', agent: { id: 'in', session: { id: 'in' } } }
  const written = await byName.projectMemory_remember.execute({ factKey: 'read-shape', content: '- x' }, exec)
  const read = await byName.projectMemory_recall.execute({ memoryId: written.id }, exec)
  assert.equal(read.found, true)
  const declaredKeys = Object.keys(byName.projectMemory_recall.output.schema.oneOf.find(schema => schema.properties.memory).properties.memory.properties)
  for (const key of Object.keys(read.memory)) {
    assert.ok(declaredKeys.includes(key), `read returned undeclared key "${key}" (additionalProperties: false)`)
  }
})

await test('the search tool returns hits matching its declared item schema', async () => {
  const exec = { sessionId: 'in', agent: { id: 'in', session: { id: 'in' } } }
  await byName.projectMemory_remember.execute({ factKey: 'search-shape', content: '- searchable shape fact' }, exec)
  const out = await byName.projectMemory_recall.execute({ query: 'shape fact' }, exec)
  assert.ok(Array.isArray(out.hits))
  if (out.hits.length > 0) {
    const declaredKeys = Object.keys(byName.projectMemory_recall.output.schema.oneOf.find(schema => schema.properties.hits).properties.hits.items.properties)
    for (const key of Object.keys(out.hits[0])) {
      assert.ok(declaredKeys.includes(key), `search returned undeclared hit key "${key}"`)
    }
  }
})

await test('recall rejects ambiguous calls and options for the wrong mode', async () => {
  const recall = byName.projectMemory_recall
  const exec = { sessionId: 'in' }
  for (const args of [{}, { query: 'x', memoryId: 'y' }]) {
    await assert.rejects(recall.execute(args, exec), /exactly one/)
  }
  await assert.rejects(recall.execute({ query: 'x', version: 1 }, exec), /requires memoryId/)
  await assert.rejects(recall.execute({ memoryId: 'x', limit: 1 }, exec), /requires query/)
})

await test('both recall modes render evidence metadata, including a missing ID', async () => {
  const recall = byName.projectMemory_recall
  const exec = { sessionId: 'in' }
  const args = { query: 'shape' }
  const hits = await recall.execute(args, exec)
  assert.ok(hits.hits.length)
  assert.ok(recall.output.render(args, hits)[0].text.includes(hits.hits[0].id))
  const readArgs = { memoryId: hits.hits[0].id }
  const detail = await recall.execute(readArgs, exec)
  assert.ok(recall.output.render(readArgs, detail)[0].text.includes('history:'))
  const meta = (args, value) => recall.output.presentationMeta(args, value).projectMemory.references
  assert.deepEqual(meta(readArgs, detail), meta(args, hits).slice(0, 1))
  const missing = await recall.execute({ memoryId: 'missing' }, exec)
  assert.equal(missing.found, false)
  assert.deepEqual(meta({}, missing), [])
})

await test('recall distinguishes missing batch originals from available excerpts', async () => {
  const recall = byName.projectMemory_recall
  const saved = store.writeMemory('p', {
    factKey: 'turn-summary-' + 'b'.repeat(30), content: 'Stored history cue',
    sourceSession: 'session-original', sourceRefs: [{ seq: 7, kind: 'user' }],
  })
  const result = await recall.execute({ memoryId: saved.id }, { sessionId: 'in' })
  assert.equal(result.found, true)
  const rendered = recall.output.render({ memoryId: saved.id }, result)[0].text
  assert.match(rendered, /Stored history cue/)
  assert.match(rendered, /Original messages are unavailable/)
  assert.match(rendered, /current session without a target session ID/)
  assert.doesNotMatch(rendered, /^  #7 \[user\] /m)
  result.memory.sourceRefs[0].text = 'Traceable original text'
  const withOriginal = recall.output.render({ memoryId: saved.id }, result)[0].text
  assert.match(withOriginal, /Traceable original text/)
  assert.doesNotMatch(withOriginal, /Original messages are unavailable/)
})

console.log(results.join('\n'))
store.closeAll()
rmSync(container, { recursive: true, force: true })
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
