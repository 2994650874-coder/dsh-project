import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

assert.ok(process.argv[2], 'Pass the path to DeepSeek Harness.exe')
const stage = dirname(fileURLToPath(import.meta.url))
const root = await mkdtemp(join(tmpdir(), 'dsh-project-instructions-'))
const home = join(root, 'home')
const executable = resolve(process.argv[2])
const cli = join(dirname(executable), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
const primary = join(root, 'A')
const other = join(root, 'B')
const exterior = join(primary, 'outside')
const native = 'FIXTURE_WORKSPACE_RULE\n'
const local = 'FIXTURE_LOCAL_RULE\n'
for (const directory of [primary, other, exterior]) {
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'AGENTS.md'), native)
  await writeFile(join(directory, 'AGENTS.local.md'), local)
}
const profile = join(home, 'profiles', 'headless')
const packages = join(profile, 'node_modules', '@local')
const fixture = join(packages, 'instruction-fixture')
await mkdir(fixture, { recursive: true })
const core = join(stage, 'packages', 'dsh-project-core')
const coreLink = join(packages, 'dsh-project-core')
await symlink(core, coreLink, 'junction')
await writeFile(join(fixture, 'package.json'), JSON.stringify({ name:'@local/instruction-fixture', type:'module', main:'index.js', version:'1.0.0' }))
await writeFile(join(fixture, 'index.js'), `
export const inject = ['projectRegistry','workingDirectory','agents']
export function apply(ctx) {
  ctx.on('agent/created', async ({agent}) => {
    const r=ctx.projectRegistry
    let a=r.projectOfPath(process.env.FIXTURE_A)
    if (!a) {
      a=await r.create({name:'A',roots:[process.env.FIXTURE_A]})
      const b=await r.create({name:'B',roots:[process.env.FIXTURE_B]})
      await r.editProjectInstructions(a.id,{section:'preference',operation:'replace',instructions:'FIXTURE_RULE_A'})
      await r.editProjectInstructions(b.id,{section:'direction',operation:'replace',instructions:'FIXTURE_RULE_B'})
    }
    if (process.env.FIXTURE_UPDATE) await r.editProjectInstructions(a.id,{section:'preference',operation:'replace',instructions:'FIXTURE_RULE_A_UPDATED'})
    if (process.env.FIXTURE_MOVE) await ctx.workingDirectory.set(agent,process.env.FIXTURE_MOVE)
  })
}
`)
const requests = []
const server = createServer(async (req,res) => {
  const parts=[]
  for await(const chunk of req) parts.push(chunk)
  if (!req.url.endsWith('/chat/completions')) return res.writeHead(404).end()
  const body=JSON.parse(Buffer.concat(parts))
  requests.push(body)
  const frame = (delta, finish_reason) => ({id:'fixture',object:'chat.completion.chunk',created:1,model:'probe',choices:[{index:0,delta,finish_reason}]})
  res.writeHead(200,{'content-type':'text/event-stream'})
  for (const part of [frame({role:'assistant',content:'Fixture answer.'},null),frame({},'stop')]) res.write('data: '+JSON.stringify(part)+'\n\n')
  res.end('data: [DONE]\n\n')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
try {
  const baseURL='http://127.0.0.1:'+server.address().port+'/v1'
  await writeFile(join(profile,'package.json'),JSON.stringify({name:'dsh-profile-headless',private:true,
    dependencies:{'@local/dsh-project-core':'link:'+core,'@local/instruction-fixture':'link:'+fixture},
    dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-headless']}}}))
  await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
    {id:'agent-default-model',config:{provider:'probe',model:'probe'}},
    {id:'llm-pi-ai',config:{providers:{probe:{api:'openai-completions',baseURL,apiKeyEnv:'DSH_PROBE_KEY',models:[{id:'probe',name:'Probe',contextWindow:65536,maxTokens:512}]}}}},
    {insert:[{id:'project-core',name:'@local/dsh-project-core'},{id:'instruction-fixture',name:'@local/instruction-fixture'}]},
  ]))
  const exec=promisify(execFile)
  let session
  let previous=[]
  const text=m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)
  for(const [name,move,update,marker] of [
    ['first','','','FIXTURE_RULE_A'],['steady','','',''],['edit','','1','FIXTURE_RULE_A_UPDATED'],
    ['move',other,'','FIXTURE_RULE_B'],['out',exterior,'','Instructions removed: DSH 项目核心记忆'],
    ['outside-new',exterior,'',''],
  ]){
    if(name==='outside-new'){session=undefined;previous=[]}
    const from=requests.length
    const env={...Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^DSH_|^ELECTRON_RUN_AS_NODE$/i.test(key))),
      ELECTRON_RUN_AS_NODE:'1',DSH_HOME:home,DSH_PROBE_KEY:'dummy',FIXTURE_A:primary,FIXTURE_B:other,FIXTURE_MOVE:move,FIXTURE_UPDATE:update}
    const input='FIXTURE_TURN_'+name
    const {stdout,stderr}=await exec(executable,['--expose-internals',cli,'headless','--json',...(session?['--session-id',session]:[]),input],
      {cwd:primary,env,windowsHide:true,timeout:28000})
    session??=stdout.match(/session-[0-9a-f-]{36}/i)?.[0]
    const body=requests.slice(from).find(body=>body.messages.some(message=>text(message).includes(input)))
    assert.ok(session&&body,stdout.slice(-1200)+stderr.slice(-2200))
    const tool=body.tools.find(item=>item.function.name==='project_set_instructions')
    assert.deepEqual(tool.function.parameters.properties.section.enum,['preference','direction','prohibition'])
    const messages=body.messages
    const added=messages.slice(previous.length).map(text)
    if(marker) {
      const entry=added.find(value=>value.includes(marker))
      assert.ok(entry,JSON.stringify(added.map(s=>s.slice(0,650))) + stderr.slice(-1800))
      if(name==='first'){
        assert.match(entry,/FIXTURE_WORKSPACE_RULE[\s\S]*FIXTURE_LOCAL_RULE[\s\S]*【项目协作偏好】\nFIXTURE_RULE_A[\s\S]*<\/system-reminder>/)
        assert.doesNotMatch(entry,/【项目方向】|【项目禁止行为】/)
        assert.ok(messages.some(m=>text(m).includes('Current project: "A"')))
      }
    } else assert.ok(!added.some(value=>/FIXTURE_RULE_|Instructions removed: DSH 项目核心记忆/.test(value)))
    assert.deepEqual(messages.slice(0,previous.length),previous,'All prior messages remain an identical prefix in '+name)
    console.log('PASS',name,'messages',messages.length,'preserved prefix',previous.length)
    previous=messages
  }
  for(const directory of [primary,other,exterior]){
    assert.equal(await readFile(join(directory,'AGENTS.md'),'utf8'),native)
    assert.equal(await readFile(join(directory,'AGENTS.local.md'),'utf8'),local)
  }
} finally {
  server.close()
  if (process.platform === 'win32') await rmdir(coreLink)
  else await rm(coreLink)
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
}
