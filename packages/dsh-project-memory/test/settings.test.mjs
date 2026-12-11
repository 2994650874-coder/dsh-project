/**
 * Offline tests for the memory settings module (src/settings.js).
 *
 * Exercises the settings file round-trip: normalize, save, load, and the
 * resolved embed config that lets a saved value override the patch default
 * per field. No Harness required.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/settings.test.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  normalizeSettings, loadMemorySettings, saveMemorySettings, resolveEmbedConfig,
} from '../src/settings.js'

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

const embedConfig = (baseUrl, model) => ({ baseUrl, model, dshProvider: '', provider: 'ollama', modelRoot: '', revision: '' })
const noRerank = { baseUrl: '', model: '', dshProvider: '' }
const defaultPolicy = { autoRecall: true, recallLimit: 3, captureMode: 'turn', turnsPerBatch: 3, intervalMinutes: 5 }

const home = await mkdtemp(join(tmpdir(), 'dsh-memory-settings-'))

await test('normalizeSettings drops unknown fields and non-string values', () => {
  const out = normalizeSettings({ embed: { baseUrl: 42, model: 'bge-m3', junk: true }, other: 'x' })
  assert.deepEqual(out, { embed: embedConfig('', 'bge-m3'), rerank: noRerank, policy: defaultPolicy })
})

await test('normalizeSettings tolerates a missing embed object', () => {
  const out = normalizeSettings({ foo: 'bar' })
  assert.deepEqual(out, { embed: embedConfig('', ''), rerank: noRerank, policy: defaultPolicy })
})

await test('save then load round-trips the embed settings', () => {
  saveMemorySettings(home, { embed: { baseUrl: 'http://127.0.0.1:11434', model: 'bge-m3:latest' } })
  const loaded = loadMemorySettings(home)
  assert.deepEqual(loaded, { embed: embedConfig('http://127.0.0.1:11434', 'bge-m3:latest'), rerank: noRerank, policy: defaultPolicy })
})

await test('load returns undefined when the file does not exist', () => {
  const other = join(home, 'nonexistent-subdir')
  assert.equal(loadMemorySettings(other), undefined)
})

await test('load tolerates a malformed JSON file as absent', () => {
  const dir = join(home, 'malformed')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'dsh-project-memory.json'), '{ not json', 'utf8')
  assert.equal(loadMemorySettings(dir), undefined)
})

await test('resolveEmbedConfig prefers saved values per field over the patch default', () => {
  saveMemorySettings(home, { embed: { baseUrl: '', model: 'saved-model' } })
  const out = resolveEmbedConfig(home, { baseUrl: 'http://patch-default', model: 'patch-model' })
  // Saved empty baseUrl wins (cleared back to unset), saved model wins.
  assert.deepEqual(out, embedConfig('', 'saved-model'))
})

await test('resolveEmbedConfig falls back to the patch default when nothing saved', () => {
  const other = join(home, 'fresh')
  const out = resolveEmbedConfig(other, { baseUrl: 'http://p', model: 'p-model' })
  assert.deepEqual(out, embedConfig('http://p', 'p-model'))
})

await rm(home, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
