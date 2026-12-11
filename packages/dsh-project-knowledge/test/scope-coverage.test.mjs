/**
 * Every path that reads a project's knowledge must run inside that project's
 * async scope.
 *
 * The engine serves all projects from one instance and chooses a store from
 * `projectScope` (an `AsyncLocalStorage`). A path that reads outside the scope
 * gets the machine-wide store instead — which holds no project bases — so it
 * finds nothing. It does not throw, and no other test notices: the auto-retrieval
 * bug this file exists for shipped through 169 green assertions.
 *
 * So these checks are structural, not behavioural. They assert that each
 * scope-needing entry point is wrapped, and they read the source because the
 * wrap sites are private methods (`sweepUrlRefreshes`) or closures inside
 * `apply()` that a unit test cannot reach without standing up a full agent loop.
 *
 * The list below is the audit's deliverable: when a new entry point starts
 * reading the store, add it here and make it fail first.
 *
 * Run with: node test/scope-coverage.test.mjs
 */

import { readFileSync } from 'node:fs'

const ENGINE = new URL('../src/knowledge/index.ts', import.meta.url)
const TOOLS = new URL('../src/tool-knowledge/index.ts', import.meta.url)
const BRIDGE = new URL('../src/project/scope-bridge.js', import.meta.url)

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
 * Slice one function body out of a source file by brace counting.
 *
 * A regex cannot do this: the bodies contain nested braces, template literals
 * with braces, and object literals. Counting from the opening brace of the
 * declaration to its match is exact for the style this codebase uses.
 *
 * @param {string} source
 * @param {RegExp} declaration matches the declaration line
 * @returns {string} the body, or '' when the declaration is absent
 */
function bodyOf(source, declaration) {
  const match = declaration.exec(source)
  if (match === null) return ''
  const start = source.indexOf('{', match.index)
  if (start === -1) return ''
  let depth = 0
  for (let i = start; i < source.length; i += 1) {
    const char = source[i]
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, i + 1)
    }
  }
  return ''
}

const engine = readFileSync(ENGINE, 'utf8')
const tools = readFileSync(TOOLS, 'utf8')
const bridge = readFileSync(BRIDGE, 'utf8')

// ── 1. The three that must open the scope ────────────────────────────────────

console.log('openers:')
check(/withProjectStore\s*\(/.test(readFileSync(new URL('../src/knowledge/http.ts', import.meta.url), 'utf8')),
  'HTTP routes open the scope themselves')
check(/withProjectStore\s*\(/.test(bridge) && /tools\/execute/.test(bridge),
  'scope-bridge wraps tools/execute in the caller\'s project scope')
check(/withProjectStore\s*\(/.test(tools) && /agent\/pre-step/.test(tools),
  'tool-knowledge wraps agent/pre-step in the caller\'s project scope')

// ── 2. The timer must fan out per project ────────────────────────────────────

console.log('\nURL refresh timer:')
const sweep = bodyOf(engine, /private\s+async\s+sweepUrlRefreshes\s*\(/)
check(sweep !== '', 'sweepUrlRefreshes exists')
check(/withProjectStore\s*\(/.test(sweep),
  'the sweep runs each open project inside that project\'s scope')
check(/projectStoreDirFor\s*\(/.test(sweep),
  'the sweep asks the project for its store directory instead of computing one')

const arm = bodyOf(engine, /private\s+armUrlRefreshTimer\s*\(/)
check(arm !== '', 'armUrlRefreshTimer exists')
check(/sweepUrlRefreshes\s*\(/.test(arm),
  'the timer calls the per-project sweep, not the bare machine-wide refresh')
// The regression this file guards: a timer callback lands in a fresh async
// context, so calling refreshStaleUrls directly from it reads the wrong store.
check(!/refreshStaleUrls\s*\(/.test(arm),
  'the timer never calls refreshStaleUrls directly (its callback has no scope)')

// ── 3. The engine keeps one seam, and it is the scope ────────────────────────

console.log('\nengine seam:')
const requireStore = bodyOf(engine, /private\s+requireStore\s*\(\s*\)\s*:/)
check(requireStore !== '', 'requireStore exists and remains the single seam')
check(/projectScope\.getStore\s*\(/.test(requireStore),
  'requireStore consults the project scope before falling back')

// ── 4. Nothing reads a project store without going through the seam ──────────

console.log('\ndirect store access:')
// `this.store` is the machine-wide store. Touching it is legitimate only where
// the code has already decided "this is not a project context" — start-up
// recovery and the machine-wide fallback. Reading machine config as a default
// for a project is also intentional, but document reads must stay scoped.
const defaults = bodyOf(engine, /private\s+configOverrides\s*\(/)
check(/this\.store\?\.getConfigOverrides\(/.test(defaults), 'the machine defaults are read separately from the current scope')
const directReads = [...engine.replace(defaults, '').matchAll(/this\.store\b/g)].length
const seamReads = [...engine.matchAll(/this\.requireStore\s*\(\s*\)/g)].length
check(seamReads >= 70, `the seam covers the engine (${seamReads} call sites)`)
check(directReads <= 6,
  `direct this.store access stays confined to bootstrap paths (${directReads} of ${directReads + seamReads} total)`)

// ── 5. The row split matches the switch split ────────────────────────────────
//
// Three rows on the Plugins page, three switches: project (registry + panel),
// knowledge (engine + tools), memory. A component that shares a switch must not
// also have its own row — that is what makes the page promise a choice the user
// does not have. This section fails if the rows drift back apart without the
// mounting code changing with them.
console.log('\nrow layout:')
const patch = readFileSync(new URL('../../dsh-project/cordis.patch.yml', import.meta.url), 'utf8')
const rowIds = [...patch.matchAll(/^\s+- id: (\S+)/gm)].map(match => match[1])
check(rowIds.length === 3,
  `three rows are declared (${rowIds.join(', ')})`)
for (const expected of ['dsh-project-core', 'dsh-project-memory', 'dsh-project-knowledge']) {
  check(rowIds.includes(expected), `row ${expected} is declared`)
}
for (const merged of ['dsh-project-ui', 'project-knowledge-engine', 'project-knowledge-tools']) {
  check(!rowIds.includes(merged), `${merged} has no row of its own (it rides another switch)`)
}

// The merged halves must actually be mounted, or removing their rows silently
// disabled them. `tools` above is the tool SURFACE (src/tool-knowledge); the
// mounting lives in the package root, so it is read separately.
const rootSource = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const coreSource = readFileSync(new URL('../../dsh-project-core/index.js', import.meta.url), 'utf8')
check(/dsh-project-ui/.test(coreSource) && /ctx\.plugin\s*\(/.test(coreSource),
  'project-core mounts the panel half from its own apply')
check(/bootstrap\/knowledge\.js/.test(rootSource) && /bootstrap\/tool-knowledge\.js/.test(rootSource),
  'project-knowledge imports both halves it mounts')
check(/ctx\.plugin\s*\(\s*enginePlugin\.default\s*\)/.test(rootSource),
  'the engine is mounted through its default export (its plugin form)')
check(/ctx\.plugin\s*\(\s*toolsPlugin\s*\)/.test(rootSource),
  'the tools are mounted from the module namespace')

// The merge introduced a mount-order requirement that a source-reading test can
// still catch: `inject` must not name a service this row provides itself, and the
// engine must be mounted before the effects that look it up.
//
// The first one shipped broken. Listing `projectKnowledge` in `inject` made the
// row wait for a service only its own `apply` could create — a cycle the loader
// resolves by never loading the row. Nothing errored; the `/knowledge` route just
// 404'd and the panel said "knowledge request failed".
const injectNames = /export const inject = \[([^\]]*)\]/.exec(rootSource)?.[1] ?? ''
check(!/projectKnowledge/.test(injectNames),
  `inject does not name a service this row provides (${injectNames.trim()})`)

// Mounting a child and then reading its service in the same synchronous body is
// a race, not an ordering: `ctx.plugin()` only declares the child, whose fiber
// stays PENDING until its own `inject` is satisfied. The second bug this file
// guards shipped exactly that way — the row mounted the engine, immediately read
// `ctx.get('projectKnowledge')`, got undefined, and installed neither the
// directory predicate nor the store resolver. The panel then said "the project
// feature installed no store resolver" while every surface looked healthy.
check(/export async function apply/.test(rootSource),
  'project-knowledge apply is async (it must await the engine before reading it)')
check(/await ctx\.plugin\(enginePlugin\.default\)/.test(rootSource),
  'the engine fiber is awaited, so the service exists before it is read')
check(/await ctx\.plugin\(\{ name: uiName/.test(coreSource),
  'the panel fiber is awaited too, so core is ready only once the panel is mounted')
const coreInject = /export const inject = \[([^\]]*)\]/.exec(coreSource)?.[1] ?? ''
check(!/projectRegistry/.test(coreInject),
  `core does not inject the service it provides (${coreInject.trim()})`)
check(/id:\s*dsh-project-memory\s+name:\s*'@local\/dsh-project-memory'/.test(patch),
  'the carrier declares the enabled project memory component')

// ── 6. Every namespace this feature claims is prefixed ───────────────────────
//
// The rename that produced `projectKnowledge` / `projectKnowledge_*` /
// `project-knowledge-*` covered three namespaces. Three more were missed and
// found later by grepping for them: the storage domain, the HTTP route prefix,
// and the `main` slot key — all still spelled `knowledge`.
//
// Each is a separate namespace with its own collision mode, and none of them
// reports a conflict when it collides:
//
//   · storage domain  → two plugins silently share one storage unit
//   · HTTP prefix     → the second prefix route never runs; its panel 404s
//   · `main` slot key → the later registration paints over the earlier panel
//
// So the rule is mechanical: no namespace this package claims may be the bare
// word `knowledge`, which is what the upstream `dsh-knowledge` plugin and any
// third-party global knowledge plugin would plausibly claim.
console.log('\nnamespace prefixes:')

const domainSource = readFileSync(new URL('../src/knowledge/domain.ts', import.meta.url), 'utf8')
const domainName = /export const knowledgeDomainSpec = defineDomain\(\{[\s\S]*?name:\s*'([^']+)'/.exec(domainSource)?.[1] ?? ''
check(domainName !== '', 'the shipped domain spec declares a name')
check(domainName !== 'knowledge',
  `storage domain is not the bare word (${domainName})`)

const httpSource = readFileSync(new URL('../src/knowledge/http.ts', import.meta.url), 'utf8')
const routePrefix = /export const KNOWLEDGE_ROUTE_PREFIX = '([^']+)'/.exec(httpSource)?.[1] ?? ''
check(routePrefix !== '', 'the HTTP prefix is declared as a named constant')
check(routePrefix !== '/knowledge',
  `HTTP prefix is not the bare word (${routePrefix})`)
// The handler slices the pathname by the prefix; an inline literal there drifts
// the moment the constant changes.
check(/pathname\.slice\(KNOWLEDGE_ROUTE_PREFIX\.length\)/.test(httpSource),
  'the handler slices by the constant, not a repeated literal')

const panelSource = readFileSync(new URL('../src/ui/client/index.tsx', import.meta.url), 'utf8')
const panelKey = /const PANEL_KEY = '([^']+)'/.exec(panelSource)?.[1] ?? ''
check(panelKey !== '', 'the panel key is declared')
check(panelKey !== 'knowledge',
  `main slot key is not the bare word (${panelKey})`)

// The browser half must use the same prefix as the host route, or every panel
// request 404s with no hint about which side is wrong.
const apiSource = readFileSync(new URL('../src/ui/client/api.ts', import.meta.url), 'utf8')
const clientPrefix = /const KNOWLEDGE_ROUTE_PREFIX = '([^']+)'/.exec(apiSource)?.[1] ?? ''
check(clientPrefix === routePrefix,
  `browser prefix matches the host route (${clientPrefix} / ${routePrefix})`)

// The project panel opens this page by the literal key.
const projectUiSource = readFileSync(new URL('../../dsh-project-ui/client.js', import.meta.url), 'utf8')
check(projectUiSource.includes(`selectPanel('${panelKey}')`),
  `the project panel opens the panel by its declared key (${panelKey})`)

// ── Every api.* call must name a method that exists ─────────────────────────
//
// `global-config.tsx` called `api.checkProcessor()` while `api.ts` had no such
// method and the host route behind it had been deleted. The button did not fail
// to load and nothing warned: pressing it threw
// `api.checkProcessor is not a function`, and the catch rendered that message
// where a capability report belonged. Deleting a route is safe only once
// nothing calls it, and trimming `api.ts` is safe only once nothing calls the
// removed method.
//
// These assertions walk the real call sites against the real method list, so a
// trimmed method or a stale call site fails here instead of at a click.
{
  const stripComments = source => source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

  const apiText = stripComments(apiSource)
  const definitions = new Set(
    [...apiText.matchAll(/^  ([a-zA-Z][a-zA-Z0-9_]*)\([^)]*\)?\s*:/gm)].map(match => match[1]),
  )
  check(definitions.size > 40, `api.ts declares its method surface (${definitions.size} methods)`)

  const clientFiles = ['index.tsx', 'KnowledgeSection.tsx', 'global-config.tsx',
    'dialogs.tsx', 'rag-config.tsx', 'DocumentToolsSection.tsx', 'MineruDeploymentSection.tsx']
  const called = new Map()
  for (const file of clientFiles) {
    let source
    try {
      source = stripComments(readFileSync(new URL(`../src/ui/client/${file}`, import.meta.url), 'utf8'))
    } catch {
      continue
    }
    for (const match of source.matchAll(/api\.([a-zA-Z][a-zA-Z0-9_]*)\s*\(/g)) {
      if (!called.has(match[1])) called.set(match[1], file)
    }
  }
  check(called.size > 30, `the panel uses the api surface (${called.size} methods called)`)

  const missing = [...called].filter(([name]) => !definitions.has(name))
  check(missing.length === 0,
    missing.length === 0
      ? 'every api method a panel calls is defined'
      : `api methods called but not defined: ${missing.map(([n, f]) => `${n} (${f})`).join(', ')}`)

  // ── Directory capabilities must reach the components that use them ─────────
  //
  // `directory-actions.ts` existed and `LocalModelsSection` guarded its buttons
  // with `typeof directoryActions?.pickDirectory !== 'function'`, but nothing
  // ever passed the prop. Both the local-model cache folder and the MinerU
  // deployment folder therefore answered "folder selection is unavailable in
  // this environment" — a true statement about a missing prop that reads as a
  // machine limitation, so no user would report it and nothing failed.
  //
  // A component that guards a prop is not evidence the prop arrives: every
  // optional prop is guarded at its use site by definition.
  const panelText = stripComments(readFileSync(new URL('../src/ui/client/index.tsx', import.meta.url), 'utf8'))
  const configText = stripComments(readFileSync(new URL('../src/ui/client/global-config.tsx', import.meta.url), 'utf8'))
  const modelsText = stripComments(readFileSync(new URL('../src/ui/client/DocumentToolsSection.tsx', import.meta.url), 'utf8'))

  check(/createDirectoryActions\(/.test(panelText),
    'the settings slot builds directory capabilities instead of dropping them')

  check(/<GlobalConfigPanel[\s\S]{0,900}?directoryActions=/.test(panelText),
    'GlobalConfigPanel is rendered with directory capabilities')

  check(/directoryActions=\{directoryActions\}/.test(configText),
    'the settings panel forwards directory capabilities to the document-processing block')

  check(/directoryActions\?: DirectoryActions/.test(modelsText),
    'the document-processing block declares the capabilities it needs')
}

// ── The seventh namespace: the locale dictionary ─────────────────────────────
//
// The first rename covered service / tools / row ids; the second covered storage
// domain / HTTP prefix / panel key. The locale namespace was missed by both,
// because it is declared in the *browser* half — `const NS = 'settings.knowledge'`
// in src/ui/client/index.tsx — and every earlier sweep read host-side files.
//
// It only surfaces when the upstream `dsh-knowledge` plugin is installed, because
// that plugin registers the same namespace:
//
//   Error: locale namespace "settings.knowledge" already has locale "zh"
//
// and the error is fatal, not cosmetic: the locale service throws during
// `apply`, so the knowledge panel never mounts, the Plugins page reports
// "this page's plugins could not finish syncing", and nothing says which plugin
// clashed. A namespace probe has to read the client sources too.
const localeNs = /const NS = '([^']+)'/.exec(panelSource)?.[1] ?? ''
check(localeNs !== '', 'the locale namespace is declared')
check(localeNs !== 'settings.knowledge',
  `locale namespace is not the upstream one (${localeNs})`)
// The namespace is what the panel's own `t()` reads through; a mismatch between
// the registered namespace and the bound one shows every label as a raw key.
check(new RegExp(`locale\\.bind\\(NS\\)`).test(panelSource),
  'the dictionary is bound through the same namespace that was registered')

// ── The eighth namespace: prompt section names ───────────────────────────────
//
// `system-prompt.zh.md` states the rule for `PromptSection.name`: "Unique name —
// a duplicate registration throws". Unlike a slot key (which silently replaces
// the earlier entry) or a storage domain (which silently shares one unit), a
// duplicate section name fails the whole prompt assembly, so every step of every
// session in the profile breaks until the plugin is disabled.
//
const corePluginSource = readFileSync(new URL('../../dsh-project-core/index.js', import.meta.url), 'utf8')
const memorySource = readFileSync(new URL('../../dsh-project-memory/index.js', import.meta.url), 'utf8')
const promptSectionName = source => /systemPrompt\.section\(\{[\s\S]{0,200}?name:\s*'([^']+)'/.exec(source)?.[1] ?? ''

const coreSection = promptSectionName(corePluginSource)
check(coreSection === '' && /projectInstructionContext\(registry\)/.test(corePluginSource),
  'confirmed project instructions use step context without a project system prompt section')
check(promptSectionName(memorySource) === '', 'memory only contributes relevant step context')
check(/projectContext\.register\('memory'/.test(memorySource),
  'memory uses its own registration in the shared per-step context')

// ── Every label the panel renders must resolve to a dictionary entry ──────────
//
// `t('key')` returns the key itself when the dictionary has no entry, so a
// missing label does not throw and does not fail a type check — it just renders
// as `processorCheck` in the middle of a Chinese settings page. That is how four
// keys (`processorCheck`, `processorChecking`, `processorCheckSuccess`,
// `processorCheckSaved`) shipped missing: the code that used them was added
// without the dictionary rows, and nothing compared the two.
//
// `KnowledgeKey` is a union type, so `t` is typed against it and a *new* unknown
// key would be a build error. These four were invisible because `t` is also
// called through a widened `Translate`, where the argument is just `string`.
// A runtime sweep is the only thing that catches that.
const localeSource = readFileSync(new URL('../src/ui/client/locales.ts', import.meta.url), 'utf8')
// The union runs from `export type KnowledgeKey =` to the doc comment that sits
// above `export type Translate`, so cut on the comment rather than on the next
// `export` line.
const keyUnion = /export type KnowledgeKey =([\s\S]*?)\/\*\* Bound translate/.exec(localeSource)?.[1] ?? ''
const declaredKeys = new Set([...keyUnion.matchAll(/'([A-Za-z]\w*)'/g)].map(match => match[1]))
check(declaredKeys.size > 200, `the key union is declared (${declaredKeys.size} keys)`)

const clientUiDir = new URL('../src/ui/client/', import.meta.url)
const labelCalls = new Set()
for (const file of ['KnowledgeSection.tsx', 'global-config.tsx', 'dialogs.tsx',
  'rag-config.tsx', 'processing-evidence.tsx', 'index.tsx', 'form-controls.tsx']) {
  let source = ''
  try { source = readFileSync(new URL(file, clientUiDir), 'utf8') } catch { continue }
  for (const match of source.matchAll(/\bt\('([A-Za-z]\w*)'\)/g)) labelCalls.add(match[1])
}
check(labelCalls.size > 200, `the panel uses translated labels (${labelCalls.size} keys)`)

const undeclared = [...labelCalls].filter(key => !declaredKeys.has(key)).sort()
check(undeclared.length === 0,
  undeclared.length === 0
    ? 'every label the panel renders is declared in the dictionary'
    : `undeclared labels would render as raw keys: ${undeclared.join(', ')}`)

// ── Every named import resolves to an actual export ──────────────────────────
//
// A ported component can import a symbol that its target module never exports.
// esbuild does not stop on that in this build: the client bundle is CommonJS, so
// a missing named export becomes `undefined` at runtime instead of a build error.
// The result is a component that compiles, ships, and throws on first render —
// exactly how `IconBot` and `IconBox` blanked the advanced-settings panel while
// every existing test stayed green.
//
// This walks the ported files and checks each local named import against the
// source module's own exports. Only relative modules are resolved (platform
// packages are external and validated by esbuild at bundle time).
console.log('\nimport resolution:')

const portedFiles = ['DocumentToolsSection.tsx', 'MineruDeploymentSection.tsx']
const unresolved = []
for (const file of portedFiles) {
  let source = ''
  try { source = readFileSync(new URL(`../src/ui/client/${file}`, import.meta.url), 'utf8') } catch { continue }
  for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+'(\.[^']+)'/g)) {
    const names = match[1].split(',').map(part => part.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean)
    const specifier = match[2].replace(/\.js$/, '')
    let target = null
    for (const candidate of [`${specifier}.tsx`, `${specifier}.ts`]) {
      try {
        target = readFileSync(new URL(`../src/ui/client/${candidate.slice(2)}`, import.meta.url), 'utf8')
        break
      } catch { /* try the next extension */ }
    }
    if (target === null) { unresolved.push(`${file}: cannot resolve ${match[2]}`); continue }
    for (const name of names) {
      // Four export forms have to be recognised, because `api.ts` uses all of
      // them: a direct declaration (`export function X`, `export const X`,
      // `export type X`, `export interface X`) and a re-export list
      // (`export type { A, B, C } from './types.js'`). The list form is how the
      // MinerU types reach this module, so matching only declarations produced a
      // false failure here.
      const declared = new RegExp(`export\\s+(?:declare\\s+)?(?:async\\s+)?(?:function|const|let|class|type|interface|enum)\\s+${name}\\b`).test(target)
      const reExported = new RegExp(`export\\s+(?:type\\s+)?\\{[^}]*\\b${name}\\b[^}]*\\}`).test(target)
      if (!declared && !reExported) unresolved.push(`${file}: ${name} is not exported by ${match[2]}`)
    }
  }
}

// ── Every JSX component reference resolves in its own module ─────────────────
//
// `ModelCard is not defined` blanked the entire advanced-settings panel while
// all 219 tests passed and the build reported no error. The component was used
// in the render body but its definition had been removed — neither an import
// check nor a label check can see that, because nothing is imported and no label
// is missing. Only "is every capitalised JSX tag either imported or defined in
// this file" catches it, which is what this does.
//
// Intrinsic tags (`div`, `span`, …) are lowercase and never reach this check.
const undefinedComponents = []
for (const file of ['DocumentToolsSection.tsx', 'MineruDeploymentSection.tsx']) {
  let source = ''
  try { source = readFileSync(new URL(`../src/ui/client/${file}`, import.meta.url), 'utf8') } catch { continue }
  const localDefs = new Set([...source.matchAll(/(?:export\s+)?(?:function|const|class)\s+([A-Z]\w*)/g)].map(m => m[1]))
  const importedNames = new Set()
  for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from/g)) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) importedNames.add(name)
    }
  }
  for (const match of source.matchAll(/<([A-Z]\w*)/g)) {
    const tag = match[1]
    // A JSX tag is preceded by whitespace, `(`, `{`, `>` or `&`, and followed by
    // whitespace, `>` or `/`. A generic argument (`useRef<HTMLDialogElement>`) is
    // preceded by an identifier character, so it is excluded; a type assertion
    // (`as NonNullable<T>`) is excluded the same way. Checking the character
    // before the `<` is what separates a render from a type argument — checking
    // only what follows is not enough, because a generic ends in `>` too.
    const before = match.index === 0 ? '' : source[match.index - 1]
    const after = source[match.index + tag.length + 1] ?? ''
    const jsxLike = /[\s({>&;}]/.test(before) && (after === '' || after === '>' || after === '/' || /\s/.test(after))
    if (!jsxLike) continue
    if (!localDefs.has(tag) && !importedNames.has(tag)) undefinedComponents.push(`${file}: <${tag}>`)
  }

}
check(undefinedComponents.length === 0,
  undefinedComponents.length === 0
    ? 'every JSX component reference is defined or imported'
    : `components that would throw ReferenceError on render: ${[...new Set(undefinedComponents)].join(', ')}`)
check(unresolved.length === 0,
  unresolved.length === 0
    ? `every named import in the ported components resolves (${portedFiles.length} files)`
    : `imports that would be undefined at runtime: ${unresolved.join('; ')}`)

// ── Features we deleted on purpose must stay deleted ─────────────────────────
//
// Two upstream features were removed deliberately and then mis-reported as
// "missing UI" twice, because comparing the API surface alone cannot tell a
// gap from a decision:
//
//   · the knowledge master switch — first reworked into a workspace allow-list,
//     then made redundant by the project gate (the project-root predicate is the
//     only authority now, a second on/off switch would be a second answer);
//   · the directory-sync interval — the scheduled sync feature was dropped.
//
// `enabled` / `enabledBaseIds` still exist in the store with `enabled` defaulting
// to `true` and nothing able to write `false`, so the toggle is dead state that
// reads like a working control. These assertions keep it dead: if a future merge
// reinstates the route, the panel state, or the sync interval, the suite fails
// and points at the decision instead of letting the feature grow back silently.
const toggleRouteSource = readFileSync(new URL('../src/knowledge/http.ts', import.meta.url), 'utf8')
check(!/segments\[0\]\s*===\s*'knowledge-toggle'/.test(toggleRouteSource),
  'the knowledge master switch route stays removed (project gate replaced it)')

const panelConfigSource = readFileSync(new URL('../src/ui/client/global-config.tsx', import.meta.url), 'utf8')
check(!/getKnowledgeToggle|setKnowledgeToggle/.test(panelConfigSource),
  'the panel does not read or write the removed master switch')

check(!/setDirectorySyncInterval|DirectorySyncControls/.test(panelConfigSource),
  'the panel does not expose the removed directory-sync interval')

// ── The two client bundles meet through a service, not a global ──────────────
//
// The project card and the knowledge panel are compiled separately, so they used
// to agree on "which project is open" through `window.__DSH_KNOWLEDGE_PROJECT__`.
// The defensive-patterns guide rejects that shape: a global has no owner, so
// nothing scopes it to a plugin, nothing clears it on unload, and two project
// cards opened in turn overwrite each other with no record of which write is
// current.
//
// It now travels through the `projectView` service that `dsh-project-ui`
// provides. That only stays true if the global does not creep back — and a
// single `window.__X__` reintroduced in either bundle would restore the old
// failure mode silently, because it works whenever exactly one panel is open.
//
// Comments are stripped before the scan: the migration notes deliberately name
// the old global to record where the value used to live, and those notes are the
// reason a future reader can tell this was a decision rather than a gap.
const stripComments = (source) => source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1')

check(!/__DSH_KNOWLEDGE_PROJECT/.test(stripComments(projectUiSource)),
  'the project card hands the project over through a service, not a window global')

const panelSources = ['index.tsx', 'api.ts', 'KnowledgeSection.tsx']
  .map(file => readFileSync(new URL(`../src/ui/client/${file}`, import.meta.url), 'utf8'))
const globalHits = panelSources
  .map((source, index) => [['index.tsx', 'api.ts', 'KnowledgeSection.tsx'][index], stripComments(source)])
  .filter(([, source]) => /__DSH_KNOWLEDGE_PROJECT/.test(source))
  .map(([file]) => file)
check(globalHits.length === 0,
  globalHits.length === 0
    ? 'the knowledge panel reads its project from the service, not a window global'
    : `these files still read the removed window global: ${globalHits.join(', ')}`)

// Three facts keep this channel working, and each one has already been broken
// once:
//
//   1. the provider lives in a *client* plugin. `projectView` carried by the
//      host half (`dsh-project-core`) is invisible to the Web Client, which is a
//      separate Cordis application. Neither client plugin then activates, and
//      the only symptom is a missing sidebar row with no error on the page.
//
//   2. the consumer does NOT list `projectView` in `export const inject`. That
//      list is a hard gate: the plugin stays PENDING until every name exists.
//      Because the project bundle is optional and may activate later, a hard
//      gate turns "still booting" into "the knowledge panel never appears".
//
//   3. the mounted panel reads and subscribes to the current client service.
check(/ctx\.provide\('projectView'/.test(stripComments(projectUiSource)),
  'the project card bundle provides projectView on the client side')

const knowledgeEntry = readFileSync(new URL('../src/ui/client/index.tsx', import.meta.url), 'utf8')
check(!/export const inject = \[[^\]]*'projectView'[^\]]*\]/.test(knowledgeEntry),
  'the knowledge bundle does not hard-gate on projectView being ready')
check(/ctx\.get\('projectView'\)/.test(knowledgeEntry),
  'the knowledge bundle reads projectView from the client context when needed')
check(/subscribe:\s*\(listener\)/.test(stripComments(projectUiSource)),
  'the project view service supports change subscriptions')

// ── Every prop a component uses arrives from somewhere ───────────────────────
//
// `announceProject` was added to the slot's `inject` factory and used in the
// click handler, but never threaded through the two components between them.
// The button then threw `ReferenceError: announceProject is not defined` and did
// nothing at all — the failure surfaced only after a click, in a console the
// user has no reason to open.
//
// The project bundle is a `__ModuleLoader__` factory returning plain objects, so
// nothing type-checks the prop chain. This walks the specific chain that exists
// today: the `inject` face, the panel that receives it, and the card that
// consumes it. Adding a component in between is exactly what broke it.
const cardBundle = stripComments(projectUiSource)

/** Names destructured in a function signature following `needle`. */
const destructuredAfter = (source, needle) => {
  const at = source.indexOf(needle)
  if (at < 0) return null
  const open = source.indexOf('{', at)
  const close = source.indexOf('}', open)
  if (open < 0 || close < 0) return null
  return new Set(source.slice(open + 1, close).split(',').map(part => part.trim().split(':')[0].trim()))
}

const announcedInInject = /announceProject:\s*\(?[^,)]*\)?\s*=>/.test(cardBundle)
check(announcedInInject,
  'the inject factory hands the card an announceProject callback')

const panelProps = destructuredAfter(cardBundle, 'function ProjectPanel(')
check(panelProps !== null && panelProps.has('announceProject'),
  'ProjectPanel receives announceProject')

// The card is rendered from the panel; the prop has to be forwarded explicitly
// because the panel spreads nothing.
const cardRender = cardBundle.slice(cardBundle.indexOf('h(ProjectCard, {'))
const forwardsAnnounce = /^\s*announceProject,\s*$/m.test(cardRender.slice(0, cardRender.indexOf('}))')))
check(forwardsAnnounce,
  'the panel forwards announceProject to each project card')

const cardProps = destructuredAfter(cardBundle, 'function ProjectCard(')
check(cardProps !== null && cardProps.has('announceProject'),
  'ProjectCard destructures announceProject before calling it')

// Each view gets a fixed API and a fresh component when the project ID changes.
// API requests are exercised separately in scope-resolution.test.mjs.
check(/useSyncExternalStore\(subscribeProjectView, snapshotProjectView\)/.test(knowledgeEntry),
  'the mounted slot observes the current project view')
check(/new KnowledgeApi\(project\?\.id\)/.test(knowledgeEntry),
  'the panel creates an API for the current project')
check(/<KnowledgePanel key=\{project\?\.id \?\? ''\}/.test(knowledgeEntry),
  'changing project starts a new knowledge panel')
check(/projectName=\{project\?\.name\}/.test(knowledgeEntry),
  'the knowledge panel shows the name from the same project snapshot')

// ── A re-export is not a local binding ──────────────────────────────────────
//
// `export { probeMineruLocal } from './mineru-local.js'` re-exports the name
// WITHOUT creating one in this module. `checkProcessor` then called it, which
// threw `probeMineruLocal is not defined` at request time — the route existed
// and answered 500 instead of a capability report. Nothing type-checks here at
// build time (build.mjs has no tsc step), so this is the only place it can be
// caught.
//
// The check is generic: any name re-exported from a module and also used in the
// body must ALSO be imported. A name used only for re-export is fine.
{
  const text = readFileSync(new URL('../src/knowledge/index.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

  const names = source => [...source.matchAll(/^export \{([^}]+)\} from/gm)]
    .flatMap(m => m[1].split(','))
    .map(n => n.trim().replace(/^type\s+/, ''))
    .filter(n => n !== '')

  const reexported = [...new Set(names(text))]
  const imported = new Set([...text.matchAll(/^import \{([^}]+)\} from/gm)]
    .flatMap(m => m[1].split(','))
    .map(n => n.trim().replace(/^type\s+/, ''))
    .filter(n => n !== ''))

  // Strip the re-export lines, then ask: is this name still mentioned anywhere?
  const body = text.replace(/^export \{[^}]+\} from[^\n]*\n/gm, '')
  const dangling = reexported.filter(name =>
    !imported.has(name) && new RegExp(`\\b${name}\\b`).test(body))

  check(dangling.length === 0,
    dangling.length === 0
      ? 'no name is used in the body while only being re-exported'
      : `re-exported but not imported, yet used: ${dangling.join(', ')}`)

  check(imported.has('probeMineruLocal'),
    'the capability probe has a real import binding')
}

console.log('')
check(/source: \{ kind: 'dsh-project-knowledge' \}/.test(tools)
  && !/source: \{ kind: 'dsh-knowledge' \}/.test(tools),
  'automatic project evidence uses the project namespace')
check(readFileSync(ENGINE, 'utf8').includes('run projectKnowledge_search again')
  && !readFileSync(ENGINE, 'utf8').includes('run knowledge_search again'),
  'the stale-anchor error names the project search tool')

// `验证全部.cjs` reads `N/M passed` out of this line; keep the shape.
const total = passes + failures
if (failures === 0) {
  console.log(`${passes}/${total} passed`)
} else {
  console.log(`${failures} of ${total} checks failed`)
  console.log(`${passes}/${total} passed`)
  process.exitCode = 1
}
