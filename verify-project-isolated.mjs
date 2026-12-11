import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MemoryStore } from './packages/dsh-project-memory/src/store.js'
import { createConversationProbe } from './verify-project-conversation.mjs'

const executable = resolve(process.argv[2] ?? '')
const cli = join(dirname(executable), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
const here = dirname(fileURLToPath(import.meta.url))
assert.ok(process.argv[2], 'Pass the path to DeepSeek Harness.exe.')
await access(executable)
await access(join(dirname(executable), 'resources', 'app.asar'))

const home = await mkdtemp(join(tmpdir(), 'dsh-project-acceptance-'))
console.log('Isolated data directory: ' + home)
const profile = join(home, 'profiles', 'web')
const packages = join(profile, 'node_modules', '@local')
const componentNames = ['dsh-project-core', 'dsh-project-ui', 'dsh-project-knowledge', 'dsh-project-memory']
await mkdir(packages, { recursive: true })
await writeFile(join(profile, 'package.json'), JSON.stringify({
  name: 'dsh-profile-web', private: true, dependencies: { '@local/dsh-project': 'link:' + join(home, 'linked-bundle'),
    '@local/acceptance-session': 'link:' + join(packages, 'acceptance-session') },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@local/dsh-project'] } },
}))
await writeFile(join(profile, 'cordis.yml'), '[]\n')
await writeFile(join(profile, 'cordis.patch.yml'), '[]\n')
const bundle = join(home, 'linked-bundle')
await mkdir(join(bundle, 'node_modules', '@local'), { recursive: true })
for (const name of ['package.json', 'index.js', 'cordis.patch.yml', 'icon.svg']) {
  await writeFile(join(bundle, name), await readFile(join(here, 'packages', 'dsh-project', name)))
}
await symlink(join(here, 'packages', 'dsh-project', 'locale'), join(bundle, 'locale'), 'junction')
await symlink(bundle, join(packages, 'dsh-project'), 'junction')
for (const name of componentNames) {
  await symlink(join(here, 'packages', name), join(bundle, 'node_modules', '@local', name), 'junction')
}
console.log('Profile installs one direct project package; three component packages resolve through the bundle.')

let child
let origin
let hostDiagnostics = ''
async function start() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^DSH_/i.test(key)))
  child = spawn(executable, ['--expose-internals', cli, 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    env: { ...env, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, QA_MODEL_KEY: 'local-acceptance-fixture' },
    cwd: home, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const active = child
  hostDiagnostics = ''
  let output = ''
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('The isolated DSH host did not announce a port.')), 30000)
    function finish(error, address) {
      clearTimeout(timer)
      active.off('error', onError)
      active.off('exit', onExit)
      error ? reject(error) : resolve(address)
    }
    function onError(error) { finish(error) }
    function onExit(code) { finish(new Error('Isolated DSH exited (' + code + '). ' + output.replace(/token=\S+/gi, 'token=[hidden]').slice(-1800))) }
    active.once('error', onError)
    active.once('exit', onExit)
    active.stderr.on('data', chunk => {
      output = (output + chunk).slice(-4000)
      hostDiagnostics = output.replace(/token=\S+/gi, 'token=[hidden]')
    })
    active.stdout.on('data', chunk => {
      output = (output + chunk).slice(-4000)
      const match = /dsh web:\s+(http:\/\/127\.0\.0\.1:\d+)\//.exec(output)
      if (match) finish(undefined, match[1])
    })
  })
}
async function stop() {
  const active = child
  child = undefined
  if (!active?.pid || active.exitCode !== null || active.signalCode !== null) return
  const exited = new Promise(resolve => active.once('exit', resolve))
  active.kill()
  await Promise.race([exited, delay(5000, undefined, { ref: false }).then(() => { throw new Error('Isolated host did not stop.') })])
}
async function request(path, body, expected = 200) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const raw = await response.text()
  assert.equal(response.status, expected, path + ': ' + raw.slice(0, 500))
  const payload = raw ? JSON.parse(raw) : {}
  return payload.value ?? payload
}
async function waitForProjects() {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const response = await fetch(origin + '/project-ui/projects', { signal: AbortSignal.timeout(1500) })
      if (response.ok) {
        const projects = await response.json()
        const modules = await Promise.all(['/project-memory/config', '/project-knowledge/config']
          .map(path => fetch(origin + path, { signal: AbortSignal.timeout(1500) })))
        await Promise.all(modules.map(module => module.body?.cancel()))
        if (modules.every(module => module.ok)) return projects
      } else await response.body?.cancel()
    } catch (error) {
      if (error?.name !== 'TimeoutError' && error?.cause?.code !== 'ECONNREFUSED') throw error
    }
    await delay(200)
  }
  throw new Error('The isolated project components did not become ready. ' + hostDiagnostics.slice(-1800))
}
const knowledge = id => '/project-knowledge/projects/' + id + '/bases'
const memory = id => '/project-memory/projects/' + id
const list = id => request(memory(id) + '/list')
const container = join(home, 'project-container')
const fileContents = label => label + ' · 知识库验收用样本文档。'

async function create(label) {
  const root = join(home, label)
  await mkdir(root)
  await writeFile(join(root, 'keep.txt'), label)
  const { project } = await request('/project-ui/projects', { name: 'Acceptance ' + label, roots: [root] })
  const { id } = project
  const base = await request(knowledge(id), { name: label + ' knowledge' })
  await request(knowledge(id) + '/' + base.id + '/files-batch', {
    files: [{ fileName: label + '.txt', mimeType: 'text/plain', contentBase64: Buffer.from(fileContents(label)).toString('base64') }],
  })
  const path = join(container, id)
  await access(join(path, 'knowledge', 'knowledge-chunks.sqlite'))
  await access(join(path, 'knowledge', 'knowledge-raw', base.id))
  // Prepare a deterministic fact without using an account or configured model.
  const store = new MemoryStore(container)
  try { store.writeMemory(id, { factKey: label, content: label + ' synthetic memory' }) }
  finally { store.closeAll() }
  return { id, root, path, label, baseId: base.id }
}

let probe
let completed = false
try {
  probe = await createConversationProbe(home, profile)
  origin = await start()
  assert.deepEqual((await waitForProjects()).projects, [])
  await request('/project-ui/models', { embed: { provider: 'off' }, rerank: { mode: 'off' } })
  const a = await create('zircon')
  const b = await create('cobalt')
  const instructionPath = project => '/project-ui/instructions?projectId=' + project.id
  const empty = { preference: '', direction: '', prohibition: '' }
  assert.deepEqual((await request(instructionPath(a))).sections, empty)
  assert.deepEqual((await request('/project-ui/instructions', {
    projectId: a.id, section: 'preference', operation: 'replace', instructions: 'Synthetic project rule', expected: '',
  })).sections, { ...empty, preference: 'Synthetic project rule' })
  await request('/project-ui/instructions', { projectId: a.id, instructions: 'Old whole-body format' }, 400)
  await stop()
  origin = await start()
  await waitForProjects()
  assert.deepEqual((await request(instructionPath(a))).sections, { ...empty, preference: 'Synthetic project rule' })
  assert.deepEqual((await request(instructionPath(b))).sections, empty)
  assert.equal((await request('/project-ui/models')).settings.embed.provider, 'off')
  assert.equal((await request('/project-ui/models')).settings.rerank.mode, 'off')
  execFileSync('pwsh', ['-NoProfile', '-File', join(here, 'verify-after-restart.ps1'),
    '-Port', new URL(origin).port, '-DshHome', home], { stdio: 'inherit', windowsHide: true })
  for (const project of [a, b]) {
    assert.deepEqual((await request(knowledge(project.id))).map(base => base.id), [project.baseId])
    const [doc] = await request(knowledge(project.id) + '/' + project.baseId + '/documents')
    assert.equal(doc.fileBytes, Buffer.byteLength(fileContents(project.label)))
    assert.ok(doc.fileBytes > doc.charCount)
    const detail = await request('/project-knowledge/projects/' + project.id + '/documents/' + doc.id + '?includeChunks=false')
    assert.equal(detail.fileBytes, doc.fileBytes)
    assert.deepEqual((await list(project.id)).memories.map(row => row.factKey), [project.label])
  }
  const recalled = await request(memory(a.id) + '/search', { query: 'zircon' })
  assert.deepEqual(recalled.hits.map(row => row.factKey), ['zircon'])
  assert.equal((await request(memory(b.id) + '/search', { query: 'zircon' })).hits.length, 0)
  const search = project => '/project-knowledge/projects/' + project.id + '/search'
  assert.ok((await request(search(a), { query: 'zircon', mode: 'lexical' })).hits.some(hit => hit.baseId === a.baseId))
  assert.equal((await request(search(b), { query: 'zircon', mode: 'lexical' })).hits.length, 0)
  await probe.verify(request, a, b)
  assert.ok((await request('/project-ui/delete', { projectId: a.id })).removed)
  await assert.rejects(access(join(a.path, 'memory')), { code: 'ENOENT' })
  await assert.rejects(access(join(a.path, 'knowledge')), { code: 'ENOENT' })
  await request(memory(a.id) + '/list', undefined, 404)
  await request(knowledge(a.id), undefined, 404)
  assert.deepEqual((await request('/project-ui/projects')).projects.map(project => project.id), [b.id])
  assert.equal(await readFile(join(a.root, 'keep.txt'), 'utf8'), a.label)
  assert.equal((await list(b.id)).memories.length, 1)
  assert.equal((await request(knowledge(b.id))).length, 1)
  console.log('PASS isolated restart, shared settings, scoped memory and knowledge, coordinated deletion and preserved workspace.')
  completed = true
} catch (error) {
  if (hostDiagnostics) console.error(hostDiagnostics)
  throw error
} finally {
  await stop()
  probe?.close()
  const links = [join(packages, 'dsh-project'), join(bundle, 'locale'),
    ...componentNames.map(name => join(bundle, 'node_modules', '@local', name))]
  for (const link of links) {
    if (process.platform === 'win32') await rmdir(link)
    else await rm(link)
  }
  if (completed) await rm(home, { recursive: true, force: true, maxRetries: 3 })
  else console.error('Kept failed fixture for diagnostics: ' + home)
}

