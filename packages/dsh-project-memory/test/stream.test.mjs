/**
 * The LLM chunk contract, taken from `@deepseek-ai/dsh-llm`'s `StreamChunk`.
 *
 * The original collector matched `{ type: 'text' }`, a shape DSH never emits;
 * every extraction therefore collected an empty string and reported "nothing
 * worth saving". The stub here mirrors the real union so that class of bug
 * cannot pass again.
 *
 * Run: node 03-实现/packages/dsh-project-memory/test/stream.test.mjs
 */

import assert from 'node:assert/strict'

import { collectText } from '../src/extract.js'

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

/**
 * @param {object[]} chunks
 * @returns {AsyncIterable<object>}
 */
async function* emit(chunks) {
  for (const chunk of chunks) yield chunk
}

const TEXT_DELTAS = [
  { type: 'block-start', index: 0, blockType: 'text' },
  { type: 'text-delta', index: 0, text: '{"raw_memory":"- a",' },
  { type: 'text-delta', index: 0, text: '"rollout_summary":"s","slug":"k"}' },
  { type: 'block-end', index: 0, block: { type: 'text', text: '{"raw_memory":"- a","rollout_summary":"s","slug":"k"}' } },
  { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } },
  { type: 'finish', reason: { kind: 'stop' } },
]

await test('text-delta chunks are concatenated', async () => {
  const text = await collectText(emit(TEXT_DELTAS))
  assert.equal(text, '{"raw_memory":"- a","rollout_summary":"s","slug":"k"}')
})

await test('a block-end alone is used when no delta arrived', async () => {
  const text = await collectText(emit([
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'whole answer' } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]))
  assert.equal(text, 'whole answer')
})

await test('block-end never doubles text already received as deltas', async () => {
  const text = await collectText(emit(TEXT_DELTAS))
  assert.equal(text.match(/"raw_memory"/g).length, 1)
})

await test('reasoning deltas are excluded from the answer', async () => {
  const text = await collectText(emit([
    { type: 'reasoning-delta', index: 0, text: 'thinking hard...' },
    { type: 'text-delta', index: 0, text: 'the answer' },
    { type: 'finish', reason: { kind: 'stop' } },
  ]))
  assert.equal(text, 'the answer')
})

await test('tool-call and usage chunks contribute no text', async () => {
  const text = await collectText(emit([
    { type: 'tool-call-delta', index: 0, id: 'c1', argumentsDelta: '{}' },
    { type: 'usage', usage: { inputTokens: 5, outputTokens: 0 } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]))
  assert.equal(text, '')
})

await test('an empty stream yields an empty string', async () => {
  assert.equal(await collectText(emit([])), '')
})

await test('a non-text block-end does not become the answer', async () => {
  const text = await collectText(emit([
    { type: 'block-end', index: 0, block: { type: 'tool-call', text: 'ignored' } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]))
  assert.equal(text, '')
})

await test('the DSH max-tokens finish rejects even complete-looking JSON', async () => {
  const usage = []
  await assert.rejects(collectText(emit([
    { type: 'text-delta', index: 0, text: '{"memories":[]}' },
    { type: 'usage', usage: { inputTokens: 20, outputTokens: 10, cacheReadTokens: 80 } },
    { type: 'finish', reason: { kind: 'max-tokens' } },
  ]), sample => usage.push(sample)), /did not finish successfully/)
  assert.deepEqual(usage, [{ inputTokens: 20, outputTokens: 10, cacheReadTokens: 80 }])
})

console.log(results.join('\n'))
const failed = results.filter(line => line.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exit(1)
