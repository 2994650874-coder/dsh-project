import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const root = fileURLToPath(new URL('.', import.meta.url))
const check = process.argv.includes('--check')
for (const [entry, output] of [
  ['src/models/runtime/index.ts', 'lib/models/runtime.js'],
  ['src/models/runtime/embed-process.ts', 'lib/models/embed-process.mjs'],
  ['src/models/runtime/rerank-process.ts', 'lib/models/rerank-process.mjs'],
]) {
  const outfile = new URL(output, import.meta.url)
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: [entry], outfile: fileURLToPath(outfile),
    bundle: true, platform: 'node', format: 'esm', target: ['node20'],
    packages: 'external', write: false,
  })
  const code = outputFiles[0].text
  if (check) {
    if (await readFile(outfile, 'utf8') !== code) throw new Error(output + ' is out of date')
  } else {
    await mkdir(dirname(fileURLToPath(outfile)), { recursive: true })
    await writeFile(outfile, code)
  }
}
