/**
 * Prove the project-knowledge storage seam is coherent.
 *
 * What is checked here are the pure decisions the fork adds that are actually
 * reachable from outside: the service methods that make per-project storage
 * possible, and the shipped domain spec that those stores are derived from. The
 * per-project domain name itself is derived inside `store.ts` — it is private by
 * design, and a test that reached for it would be testing an implementation
 * detail rather than the seam.
 *
 * The end-to-end question ("can project B read project A's documents?") is
 * answered by live verification instead: it needs a real storage facility, and
 * asserting it against a stand-in would prove nothing about the deployed system.
 *
 * Run with: node test/isolation.test.mjs
 */

// Resolved relative to this file, not to an absolute install path: the engine now
// lives in this package, and a test that names a second copy of it stops being a
// test of the thing that ships.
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

const lib = await import(knowledgeLib)
const { KnowledgeService, knowledgeDomainSpec } = lib

console.log('project storage seam:')
check(typeof KnowledgeService === 'function', 'KnowledgeService is exported')
for (const method of ['openProjectStore', 'withProjectStore', 'closeProjectStores']) {
  check(typeof KnowledgeService.prototype[method] === 'function', `KnowledgeService.prototype.${method}()`)
}

console.log('\nshipped domain spec:')
check(typeof knowledgeDomainSpec === 'object' && knowledgeDomainSpec !== null,
  'knowledgeDomainSpec is exported')
check(typeof knowledgeDomainSpec.name === 'string' && knowledgeDomainSpec.name !== '',
  'the shipped domain has a name')
check(Number.isInteger(knowledgeDomainSpec.version) && knowledgeDomainSpec.version >= 0,
  'the shipped domain declares a non-negative integer version')
check(knowledgeDomainSpec.name !== 'knowledge_project_probe',
  'a project domain is never the shipped domain name')

async function observeDomain(projectId) {
  const observed = new Error('domain captured')
  let chosen
  try {
    await lib.openStore({ open(spec) { chosen = spec.name; throw observed } }, { projectId })
  } catch (error) {
    if (error !== observed) throw error
  }
  return chosen
}
const northDomain = await observeDomain('project-north')
const southDomain = await observeDomain('project-south')
check(northDomain === 'knowledge_project_project_north', 'opening a project resolves its own domain')
check(southDomain !== northDomain && southDomain !== knowledgeDomainSpec.name,
  'another project does not reuse the first project or fallback domain')
try {
  await observeDomain('')
  check(false, 'an empty project id is refused before opening a domain')
} catch (error) {
  check(/usable character/.test(error.message), 'an empty project id is refused before opening a domain')
}

{
  const { apply } = await import(new URL('../lib/tool-knowledge/index.js', import.meta.url).href)
  const registered = []
  const checkedSessions = []
  let membership
  apply({
    projectKnowledge: {},
    get: name => name === 'projectRegistry' ? {
      projectOfSession(id) { checkedSessions.push(id); return membership },
    } : undefined,
    tools: {
      register: (definition, options) => { registered.push({ definition, options }) },
      guard: () => () => {},
    },
    on: () => {},
  })

  const agent = { session: { id: 'synthetic-session' } }
  const gates = registered.map(entry => entry.options?.when)
  check(gates.length === 8 && gates.every(gate => typeof gate === 'function'),
    'all eight knowledge tools carry a step-time gate')
  check(gates.every(gate => gate?.({ agent }) === false), 'a session outside a project receives no knowledge tools')
  membership = { id: 'project-north' }
  check(gates.every(gate => gate?.({ agent }) === true), 'the same session receives tools after entering a project')
  membership = undefined
  check(gates.every(gate => gate?.({ agent }) === false), 'leaving the project removes the tools on the next step')
  check(checkedSessions.length === 24 && checkedSessions.every(id => id === agent.session.id),
    'every decision asks for the current membership of the actual session')
}

// ── A project's artifacts belong to that project's directory ─────────────────
//
// `ArtifactRepository` was built once in `[Service.init]` from the machine-wide
// `chunkStorePath`, and `withProjectStore` swapped the *store* without swapping
// the repository. So every project's parse products (`document.json`, `*.blob`,
// `job.json`, MinerU evidence) landed in one shared
// `storages/knowledge-artifacts/<baseId>/<docId>/` tree.
//
// This was not theoretical. Two real bases from two different projects —
// `30b63fe6` (markdown库存) and `33342f8f` (gpt项目功能复刻) — sat side by side in
// that one directory, and deleting a project removed none of it, because the
// path carries no project id.
//
// These assertions fail if the repository goes back to being one shared field
// instead of being resolved per project scope.
{
  const source = await import('node:fs').then(fs => fs.readFileSync(
    new URL('../src/knowledge/index.ts', import.meta.url), 'utf8'))
  // The store seams live in `store.ts`; the service only calls them.
  const storeSource = await import('node:fs').then(fs => fs.readFileSync(
    new URL('../src/knowledge/store.ts', import.meta.url), 'utf8'))

  check(/const artifactScope = new AsyncLocalStorage/.test(source),
    'the artifact repository is resolved per async scope, not held in one field')

  check(/private get artifacts\(\): ArtifactRepository/.test(source),
    'artifact reads go through a getter that consults the scope')

  check(/artifactScope\.run\(scopedArtifacts/.test(source),
    'withProjectStore binds the project artifact repository for the call')

  check(/join\(storeDir, 'knowledge-artifacts'\)/.test(source),
    "a project's artifacts are rooted inside that project's own directory")

  // `closeProjectStores` existed but was never called, so every opened project
  // kept a SQLite handle for the life of the process: on Windows the file stays
  // locked after unload and the project directory cannot be removed.
  check(/closeProjectStores\(\)\s*\}\s*,\s*'knowledge: close project stores'/.test(source),
    'project stores are closed on teardown, not leaked for the process lifetime')

  // A cached store is only valid while it points at the directory the caller
  // asked for; the projects root is configurable.
  check(/this\.projectStoreDirs\.get\(id\) === dir/.test(source),
    'a cached project store is reused only while its directory is unchanged')

  // `options?.legacyJsonPath ?? legacyChunkFilePath()` reads like "no path
  // disables the migration" but does the opposite: omitting the option falls
  // back to the machine-wide `knowledge.json`. A project passing nothing would
  // import the shared library's chunks into its own store.
  check(/legacyPath !== ''/.test(storeSource),
    'a project store never migrates the machine-wide legacy chunk file')

  // The opening recovery pass returns both `removed` and `resume`. A project
  // store consumed only `removed`, so its interrupted imports were never
  // continued while the machine-wide library healed itself.
  check(/resumeInterrupted\(\): readonly string\[\]/.test(storeSource),
    'a store exposes the imports its opening pass wants resumed')

  check(/store\.setResumeInterrupted\(resumeInterrupted\)/.test(storeSource),
    'openStore hands the resume list to whoever opened it')

  // Zero-chunk documents: `completedChunkState` writes `incomplete: false` so a
  // finished empty index is distinguishable from a crashed import, and
  // `hasCompletedEmptyIndex` keeps both the status projection and the startup
  // recovery from treating it as work outstanding.
  check(/export function completedChunkState/.test(storeSource),
    'a finished index records that zero chunks is a final state')
  check(/incomplete: false/.test(storeSource),
    'the final empty state sets incomplete false explicitly')
  check(/export function hasCompletedEmptyIndex/.test(storeSource),
    'an empty index has its own completion predicate')

  // Every path that COMPLETES a document must record the final chunk state, not
  // just a count. Three write sites complete a document (import, reindex, and
  // resume-after-crash); wiring only some of them leaves the others reporting
  // `pending` forever for a zero-chunk document — which is exactly what shipped:
  // the import path was still writing a bare `chunkCount: chunks.length`.
  const commitSites = [...source.matchAll(/commitDocumentGeneration\(/g)].length
  const completedUses = [...source.matchAll(/completedChunkState\(/g)].length

  check(commitSites > 0, `document completion has write sites (${commitSites})`)
  check(completedUses === commitSites,
    `every completion site records the final chunk state (${completedUses} of ${commitSites})`)

  // The import completion was the one left behind; pin its exact shape.
  check(/\.\.\.completedChunkState\(chunks\.length\)/.test(source),
    'the import completion records incomplete:false for an empty index')
}

console.log(`\n${passes}/${passes + failures} passed`)
process.exit(failures === 0 ? 0 : 1)
