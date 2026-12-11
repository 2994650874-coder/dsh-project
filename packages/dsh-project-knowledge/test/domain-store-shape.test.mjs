/**
 * Prove that `DomainStore.deleteBase` collects document rows without touching
 * fields the class does not have.
 *
 * ## Why a source-shape test instead of a behavioural one
 *
 * The regression this guards against was a *shape* mistake, not a wrong idea:
 * `DomainStore.deleteBase` was written by copying `MemoryStore.deleteBase`, so
 * it called `this.staged.delete(...)` — but `DomainStore` has no `staged` field
 * (its staged generations live in SQLite through `chunkDb`). Every delete of a
 * base with documents threw:
 *
 *     Cannot read properties of undefined (reading 'delete')
 *
 * Driving `DomainStore` in a test needs a real storage facility
 * (`@deepseek-ai/dsh-storage-domain`), which would mean asserting against a
 * stand-in rather than the deployed backend — the same objection the isolation
 * test records for its own end-to-end question. The behavioural coverage for the
 * logic itself lives in `base-delete.test.mjs` against `MemoryStore`.
 *
 * What remains checkable without a facility is precisely the thing that broke:
 * **does `DomainStore.deleteBase` reference only fields `DomainStore` declares,
 * and does it use the asynchronous metadata path its writes require?** That is a
 * question about the code's shape, and it is answerable by reading it.
 *
 * ## Would this test have caught the bug?
 *
 * Yes. The bad line was `this.staged.delete(docId)` inside `DomainStore`, and the
 * assertion "`DomainStore` never mentions `this.staged`" fails on exactly that
 * line. The assertion is narrow on purpose: it does not care how the rows are
 * deleted, only that the delete does not reach for a field that is not there.
 *
 * Run with: node test/domain-store-shape.test.mjs
 */

import { readFileSync } from 'node:fs'

const sourcePath = new URL('../src/knowledge/store.ts', import.meta.url)
const source = readFileSync(sourcePath, 'utf8')

let failures = 0
let passes = 0

/**
 * Count an assertion instead of aborting, so one break does not hide the rest.
 * @param {boolean} condition
 * @param {string} message
 */
function check(condition, message) {
  if (condition) {
    passes += 1
    console.log('  ok   ' + message)
  } else {
    failures += 1
    console.log('  FAIL ' + message)
  }
}

/**
 * Slice one class body out of the source.
 *
 * The file declares several classes; a whole-file search would let a field
 * declared in one class satisfy an assertion about another. The end marker is
 * the next top-level `class` at the same indentation, or end of file.
 *
 * @param {string} name
 * @returns {string | undefined}
 */
function classBody(name) {
  const start = source.indexOf('class ' + name)
  if (start === -1) return undefined
  const rest = source.slice(start + 6)
  const next = rest.search(/\nclass /)
  return next === -1 ? rest : rest.slice(0, next)
}

const domainStore = classBody('DomainStore')
const memoryStore = classBody('MemoryStore')

check(domainStore !== undefined, 'DomainStore is findable in store.ts')
check(memoryStore !== undefined, 'MemoryStore is findable in store.ts')

if (domainStore !== undefined && memoryStore !== undefined) {
  // ── 1. The regression itself ────────────────────────────────────────────
  //
  // `staged` is a MemoryStore field. DomainStore keeps staged generations in
  // SQLite via `chunkDb`, so any `this.staged` in DomainStore dereferences
  // `undefined` at runtime.
  check(
    !/this\.staged/.test(domainStore),
    'DomainStore never touches `this.staged` (the field it does not declare)',
  )

  // The inverse, so a future edit that removes `staged` from MemoryStore is
  // also caught rather than quietly leaving a dead field.
  check(
    /private readonly staged\s*=\s*new Map/.test(memoryStore),
    'MemoryStore declares the `staged` field it uses',
  )

  // ── 2. deleteBase collects the document rows ────────────────────────────
  //
  // The upstream fix this ported (39e6fe5) is exactly "delete the document rows
  // too". Without it the rows outlive their base and startup recovery re-queues
  // them forever.
  const domainDelete = /deleteBase\s*\(\s*id\s*:\s*string\s*\)\s*:\s*Promise<void>\s*\{([\s\S]*?)\n {2}\}/.exec(domainStore)
  check(domainDelete !== null, 'DomainStore.deleteBase is findable')
  if (domainDelete !== null) {
    const body = domainDelete[1]
    check(
      /this\.documents\.delete\(/.test(body),
      'DomainStore.deleteBase deletes the base\'s document rows',
    )
    check(
      /doc\.baseId\s*!==\s*id\s*\)\s*continue|doc\.baseId\s*===\s*id/.test(body),
      'DomainStore.deleteBase filters documents by the deleted base id',
    )
    // DomainStore writes go through `metadata.run(...)`; a bare table write
    // would skip the durable-write retry path.
    check(
      /this\.metadata\.run\(\s*\(\)\s*=>\s*this\.documents\.delete/.test(body),
      'DomainStore.deleteBase routes the document delete through metadata.run',
    )
    // The loop must iterate a copy: deleting from a table while iterating it is
    // the reason the upstream fix spreads `entries()` first.
    check(
      /\[\.\.\.this\.documents\.entries\(\)\]/.test(body),
      'DomainStore.deleteBase iterates a copy of the table it mutates',
    )
  }

  // ── 3. The memory implementation still collects too ─────────────────────
  const memoryDelete = /deleteBase\s*\(\s*id\s*:\s*string\s*\)\s*:\s*Promise<void>\s*\{([\s\S]*?)\n {2}\}/.exec(memoryStore)
  check(memoryDelete !== null, 'MemoryStore.deleteBase is findable')
  if (memoryDelete !== null) {
    check(
      /this\.documents\.delete\(/.test(memoryDelete[1]),
      'MemoryStore.deleteBase deletes the base\'s document rows',
    )
  }

  // ── 4. Startup orphan collection ────────────────────────────────────────
  //
  // The other half of the same upstream commit: a document whose base is gone
  // can never be indexed, so recovery collects it instead of resuming it on
  // every boot.
  check(
    /getBase\(doc\.baseId\)\s*===\s*undefined/.test(domainStore),
    'DomainStore.recoverInterruptedImports collects documents whose base is gone',
  )
}

console.log(`\n${passes}/${passes + failures} passed`)
process.exit(failures === 0 ? 0 : 1)
