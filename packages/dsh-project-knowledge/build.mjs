/**
 * Build for dsh-knowledge: three host plugins + one browser client bundle.
 *
 * Host entries compile TypeScript to ESM and keep `@deepseek-ai/*`, `zod`,
 * and the document parsers external — the profile's healed node_modules
 * provides them at runtime (schemastery stays bundled because the Loader
 * validates Config against it).
 *
 * The client bundle is a factory-form classic script: it calls
 * `window.__ModuleLoader__.load({ id, factory })` and resolves externals
 * through the injected `require` (the frozen client module table). Platform
 * modules (react, react/jsx-runtime, cordis, and the shared client UI
 * packages) stay external; everything else is inlined.
 */
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// The client bundle self-identifies with this id, and the shell resolves the
// module by the *package name* of the row that carries it. The two must match:
// a bundle that announces itself as something other than its package loads but
// is never found, which shows up as a panel whose slot key was never registered
// (the knowledge button then reports that the window has no layout service).
const PACKAGE_ID = JSON.parse(
  await readFile(new URL('package.json', import.meta.url), 'utf8'),
).name

// The panel header shows the version, so read it from the manifest rather than
// duplicating the number in source. The value reaches the client bundle through
// esbuild `define`, so it is baked at build time — a stale `lib/` cannot claim a
// version it was not built from.
const PACKAGE_VERSION = JSON.parse(
  await readFile(new URL('package.json', import.meta.url), 'utf8'),
).version

mkdirSync('lib', { recursive: true })

// Incremental local builds must not pack retired thread entry points.
for (const file of ['lib/knowledge/ocr-worker.mjs', 'lib/knowledge/ocr-worker.mjs.map',
  'lib/types/knowledge/ocr-worker.d.ts', 'lib/types/knowledge/ocr-worker.d.ts.map',
  'lib/knowledge/embed-process.mjs', 'lib/knowledge/embed-process.mjs.map',
  'lib/knowledge/rerank-process.mjs', 'lib/knowledge/rerank-process.mjs.map']) {
  await rm(new URL(file, import.meta.url), { force: true })
}

/**
 * esbuild stamps inlined module file markers with the source file's path. For
 * files inside this package the path stays relative, but code pulled in from a
 * sibling DSH checkout (schemastery → cosmokit) carries the build machine's
 * absolute path — both in the bundle comments and the sourcemap `sources`.
 * Scrub those to a neutral `dsh/` form so no machine path ships in the tarball
 * (line counts are unchanged, so the maps stay aligned).
 */
async function scrubMachinePaths(outfile) {
  const js = await readFile(outfile, 'utf8')
  const scrubbedJs = js.replace(/^(\s*\/\/\s*)[A-Za-z]:[\\/][^\\/\r\n]*[\\/][^\\/\r\n]*[\\/]/gm, '$1dsh/')
  if (scrubbedJs !== js) await writeFile(outfile, scrubbedJs)
  try {
    const map = JSON.parse(await readFile(`${outfile}.map`, 'utf8'))
    if (Array.isArray(map.sources)) {
      const next = map.sources.map(source =>
        source.startsWith('file:///')
          ? source.replace(/^file:\/\/\/[A-Za-z]:[\\/][^\\/]+[\\/][^\\/]+[\\/]/, 'dsh/')
          : source)
      if (next.some((source, index) => source !== map.sources[index])) {
        map.sources = next
        await writeFile(`${outfile}.map`, JSON.stringify(map))
      }
    }
  } catch {
    // no sourcemap — nothing to scrub
  }
}

// Host: DSH/cordis/zod packages are peer-provided; document parsers are
// runtime dependencies resolved from node_modules. Everything else bundles.
//
// `jszip` is deliberately NOT external any more. ZIP handling is reachable from
// the always-loaded knowledge bundle, but jszip does not ship inside DSH's own
// `app.asar`, so the first-run healer (src/bootstrap/heal.ts) has no source to
// provision it from. Inlining it keeps a fresh `link:` install self-sufficient;
// the other entries below are loaded lazily and are all present in app.asar.
const hostExternal = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-*',
  'zod',
  'pdf-parse',
  'mammoth',
  'word-extractor',
  '@firecrawl/anydoc',
  'onnxruntime-node',
  'pdfjs-dist',
  'tesseract.js',
  'tesseract.js-core',
  'ppu-paddle-ocr',
  'ppu-ocv',
  '@napi-rs/canvas',
  '@techstark/opencv-js',
  'undici',
  'mupdf',
  'turndown',
]

const hostEntries = [
  ['src/index.ts', 'lib/index.js'],
  ['src/knowledge/index.ts', 'lib/knowledge/index.js'],
  // Managed MinerU deployment controller used by the local release smoke.
  // Kept as a bundled public runtime entry so smoke tests exercise production code.
  ['src/knowledge/mineru-deployment.ts', 'lib/knowledge/mineru-deployment.mjs'],
  ['src/tool-knowledge/index.ts', 'lib/tool-knowledge/index.js'],
  // Loader shims: guarantee the host-provided packages exist next to this
  // plugin, then import the real entry above. A `link:` install resolves bare
  // specifiers from plugin-src, where DSH's own packages (living inside
  // app.asar) are not reachable, so without these two rows a fresh install dies
  // on the first `import … from 'zod'`. The bundle itself has no external
  // imports — everything it needs is a `node:` builtin.
  ['src/bootstrap/knowledge.ts', 'lib/bootstrap/knowledge.js'],
  ['src/bootstrap/tool-knowledge.ts', 'lib/bootstrap/tool-knowledge.js'],
  // OCR inference process: native ONNX/V8 fatals require process isolation.
  ['src/knowledge/ocr-process.ts', 'lib/knowledge/ocr-process.mjs'],
  // pdf-parse worker: pdf-parse v1 leaks an unhandled rejection when a document
  // fails to load (its unawaited doc.destroy() never runs), which Node 22
  // escalates to a host-level unhandled rejection on every scanned/corrupt PDF.
  // Plain .mjs on purpose: a worker thread is started by Node's own loader, so
  // the same relative URL has to resolve in src/ (tests) and lib/ (runtime).
  ['src/knowledge/pdf-parse-worker.mjs', 'lib/knowledge/pdf-parse-worker.mjs'],
]

for (const [entry, outfile] of hostEntries) {
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node20'],
    sourcemap: true,
    external: hostExternal,
    // Bundled CommonJS packages such as JSZip need Node builtins at runtime.
    banner: { js: "import { createRequire as dshCreateRequire } from 'node:module'; const require = dshCreateRequire(import.meta.url);" },
    logLevel: 'info',
  })
  await scrubMachinePaths(outfile)
}

/**
 * Collect the bare specifiers the always-loaded bundles actually import, and
 * write them as `lib/bootstrap/manifest.json`.
 *
 * The first-run healer reads this list to decide what to provision, so deriving
 * it from the emitted code (rather than a hand-kept array) means a new import in
 * `knowledge/index.ts` can never silently become an unprovisioned dependency.
 *
 * Only the two entries the loader shims gate are scanned: the `*-process.mjs`
 * workers are spawned lazily and their packages arrive with the same set.
 */
const HEAL_BUNDLES = ['lib/knowledge/index.js', 'lib/tool-knowledge/index.js']

/** `@scope/name` or `name` for a bare specifier; undefined for paths/builtins. */
function packageNameOf(specifier) {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/')) return undefined
  if (specifier.startsWith('node:') || specifier.startsWith('file:') || specifier.startsWith('data:')) return undefined
  if (/^[A-Za-z]:/.test(specifier) || specifier.includes('\\')) return undefined
  const parts = specifier.split('/')
  if (specifier.startsWith('@')) return parts.length >= 2 ? parts.slice(0, 2).join('/') : undefined
  return parts[0]
}

const discovered = new Set()
for (const bundle of HEAL_BUNDLES) {
  const source = await readFile(new URL(bundle, import.meta.url), 'utf8')
  // Static imports only: `import x from 'y'` / `import { a } from 'y'` /
  // `import 'y'`. Dynamic `import()` targets are lazy and not needed up front.
  for (const match of source.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    const name = packageNameOf(match[1])
    if (name) discovered.add(name)
  }
}

await writeFile(
  new URL('lib/bootstrap/manifest.json', import.meta.url),
  JSON.stringify({
    // Written by build.mjs — do not edit by hand.
    generatedFrom: HEAL_BUNDLES,
    specifiers: [...discovered].sort(),
  }, undefined, 2) + '\n',
)
console.info('bootstrap manifest: ' + discovered.size + ' specifier(s) -> ' + [...discovered].sort().join(', '))

// Client: the platform modules the shell shares into the frozen module table.
const clientExternal = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-web-react',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-attachment',
  '@deepseek-ai/dsh-client-schema-form',
]

await build({
  entryPoints: ['src/ui/client/index.tsx'],
  outfile: 'lib/client.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2020'],
  sourcemap: true,
  jsx: 'automatic',
  external: clientExternal,
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
    'import.meta.env': JSON.stringify({ MODE: process.env.NODE_ENV ?? 'production' }),
    __KB_LOCAL_VERSION__: JSON.stringify(PACKAGE_VERSION),
  },
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_ID)}, factory: (require) => {\nvar module = { exports: {} };\n`,
  },
  footer: {
    js: 'return module.exports; } });',
  },
  logLevel: 'info',
})

// Type declarations for the `exports.types` entries. esbuild strips types, so
// `tsc` emits them separately from the same sources into `lib/types`.
// Runtime-only builds exercise the desktop entries without a declaration toolchain.
if (!process.argv.includes('--runtime-only')) {
  execFileSync(
    process.execPath,
    [fileURLToPath(import.meta.resolve('typescript/bin/tsc')), '-p', 'tsconfig.build.json'],
    { stdio: 'inherit' },
  )
}
