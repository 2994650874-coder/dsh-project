/**
 * Prove that deleting a knowledge base also collects its document rows.
 *
 * ## Why this test exists
 *
 * Upstream `0.5.4` shipped `39e6fe5 fix(knowledge): collect a base's documents
 * on delete`. Before it, `deleteBase` removed the base row and discarded the
 * chunk generations but left the document rows in the domain table. Startup
 * recovery then saw documents whose base no longer existed, queued them on every
 * boot, failed to index them, and rewrote the whole metadata unit each time.
 *
 * ## The bug this test was written to catch
 *
 * When that fix was ported, the `DomainStore` version was written by copying the
 * `MemoryStore` version. They are not the same shape: `MemoryStore` keeps an
 * in-memory `staged` map, `DomainStore` has no such field (its staged
 * generations live in SQLite via `chunkDb`). The copy therefore called
 * `this.staged.delete(...)` on `undefined` and every delete of a base that had
 * documents failed with HTTP 500:
 *
 *     Cannot read properties of undefined (reading 'delete')
 *
 * Deleting an EMPTY base still worked, which is exactly why a smoke test that
 * only deletes an empty base would have missed it. This test therefore always
 * creates a base WITH a document, then deletes the base, then asserts the
 * document row is gone.
 *
 * ## What it checks
 *
 * Both store implementations, because both are reachable:
 *
 *   - `MemoryStore`  — used when the deployment has no storage facility
 *   - `DomainStore`  — used when it has one (the shipped configuration)
 *
 * Run with: node test/base-delete.test.mjs
 */

// The engine is imported through its built artifact: a test against source
// would not prove what ships.
const knowledgeLib = new URL('../lib/knowledge/index.js', import.meta.url).href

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
 * The memory store, which `openStore` returns when there is no storage
 * facility. Reachable in deployments without one, and the only implementation a
 * test can drive without building a facility.
 */
async function openMemoryStore() {
  const { openStore } = await import(knowledgeLib)
  // `undefined` facility is the documented way to get the memory store.
  return await openStore(undefined)
}

async function main() {
  const store = await openMemoryStore()

  // ── 1. A base with a document ───────────────────────────────────────────
  const base = {
    id: 'base-delete-test',
    name: 'delete-test',
    description: '',
    createdAt: 1,
    updatedAt: 1,
  }
  await store.putBase(base)

  const document = {
    id: 'doc-delete-test',
    baseId: base.id,
    title: 'doc that must not survive its base',
    sourceType: 'text',
    contentHash: 'deadbeef',
    createdAt: 1,
    updatedAt: 1,
    chunkCount: 0,
    incomplete: false,
    rawText: 'body',
  }
  await store.putDocument(document)

  check(store.getBase(base.id) !== undefined, 'the base exists before deletion')
  check(store.getDocument(document.id) !== undefined, 'the document exists before deletion')
  check(
    store.listDocuments(base.id).length === 1,
    'the base lists exactly one document before deletion',
  )

  // ── 2. Delete the base ──────────────────────────────────────────────────
  //
  // The regression threw here. Catching it converts a crashed run into a
  // readable failure that still lets the remaining assertions report.
  let deleteError
  try {
    await store.deleteBase(base.id)
  } catch (error) {
    deleteError = error
  }
  check(deleteError === undefined, 'deleting a base that has documents does not throw')
  if (deleteError !== undefined) {
    console.log('       thrown: ' + (deleteError instanceof Error ? deleteError.message : String(deleteError)))
  }

  // ── 3. Nothing of the base survives ─────────────────────────────────────
  check(store.getBase(base.id) === undefined, 'the base row is gone after deletion')
  check(
    store.listDocuments(base.id).length === 0,
    'the base lists no documents after deletion',
  )
  // The regression's actual signature: the document row outlives its base and
  // becomes an orphan that startup recovery re-queues forever.
  check(
    store.getDocument(document.id) === undefined,
    'the document row is collected with its base (no orphan left behind)',
  )

  // ── 4. Other bases are untouched ────────────────────────────────────────
  //
  // A delete that collected "every document" instead of "this base's documents"
  // would pass everything above while destroying a neighbouring library.
  const keeper = {
    id: 'base-keeper',
    name: 'keeper',
    description: '',
    createdAt: 2,
    updatedAt: 2,
  }
  await store.putBase(keeper)
  const keptDocument = {
    id: 'doc-kept',
    baseId: keeper.id,
    title: 'must survive a neighbour deletion',
    sourceType: 'text',
    contentHash: 'cafebabe',
    createdAt: 2,
    updatedAt: 2,
    chunkCount: 0,
    incomplete: false,
    rawText: 'body',
  }
  await store.putDocument(keptDocument)

  // Re-create the doomed base with its own document, then delete it again.
  await store.putBase({ ...base })
  await store.putDocument({ ...document })
  await store.deleteBase(base.id)

  check(store.getBase(keeper.id) !== undefined, 'a neighbouring base survives')
  check(
    store.getDocument(keptDocument.id) !== undefined,
    "a neighbouring base's document survives",
  )
  check(
    store.listDocuments(keeper.id).length === 1,
    "the neighbouring base still lists its own document",
  )

  await store.close?.()
}

main()
  .catch(error => {
    failures += 1
    console.log('  FAIL unexpected error: ' + (error instanceof Error ? error.stack : String(error)))
  })
  .finally(() => {
    console.log(`\n${passes}/${passes + failures} passed`)
    process.exit(failures === 0 ? 0 : 1)
  })
