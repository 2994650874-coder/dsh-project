import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'

// A test-only controller adapter. Calls the same SessionController.fork as the GUI.
const driver = `
import { randomUUID } from 'node:crypto'
export const inject=['sessionController','webServer','agents','sessions','workingDirectory']
export function apply(ctx) {
  const controller=ctx.get('sessionController')
  ctx.effect(()=>ctx.get('webServer').register({kind:'prefix',path:'/acceptance-session',handler:async(req,res)=>{
    try {
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const {op,id,cwd,cut,text}=JSON.parse(Buffer.concat(chunks))
      let result
      if(op==='create') result=await controller.create({cwd})
      else if(op==='fork') result=await controller.fork({sessionId:id,atSeq:cut})
      else if(op==='prompt') result=await controller.prompt({sessionId:id,requestId:randomUUID(),mode:'queue',content:[{type:'text',text}]},new AbortController().signal)
      else if(op==='move') {
        const agent=ctx.get('agents').get(id)
        await ctx.get('workingDirectory').set(agent,cwd)
        result={cwd:ctx.get('workingDirectory').get(agent.session)}
      } else {
        const session=ctx.get('sessions').get(id)
        result=(session?.snapshotEvents(0)??[]).filter(event=>event.type==='turn/end')
          .map(event=>({turn:event.data.turn,seq:event.seq,reason:event.data.reason.kind}))
      }
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(result))
    } catch(error) {
      res.writeHead(500,{'content-type':'application/json'}).end(JSON.stringify({error:error.message}))
    }
  }}))
}
`

export async function createConversationProbe(home, profile) {
  const requests=[]
  const model=createServer(async(req,res)=>{
    if(req.method!=='POST'||!req.url.endsWith('/chat/completions'))return res.writeHead(404).end()
    const parts=[]
    for await(const chunk of req) parts.push(chunk)
    const body=JSON.parse(Buffer.concat(parts))
    const dialog=body.tools?.some(tool=>tool.function.name==='project_list')
    if(dialog)requests.push(body)
    const user=body.messages.findLast(message=>message.role==='user'&&/^QA_/.test(message.content??''))
    const answer=!dialog && JSON.stringify(body.messages).includes('batch_summary')
      ? JSON.stringify({batch_summary:'Acceptance batch',session_summary:'Acceptance overview',collaboration:[],direction:[],prohibitions:[],conflicts:[]})
      : 'ANSWER_'+(user?.content??'fixture')
    const event=(delta,finish_reason)=>({id:'fixture',object:'chat.completion.chunk',created:1,model:'probe',
      choices:[{index:0,delta,finish_reason}],
      ...(finish_reason?{usage:{prompt_tokens:240,completion_tokens:12,total_tokens:252,prompt_tokens_details:{cached_tokens:96}}}:{})})
    res.writeHead(200,{'content-type':'text/event-stream'})
    for(const part of [event({role:'assistant',content:answer},null),event({},'stop')])res.write('data: '+JSON.stringify(part)+'\n\n')
    res.end('data: [DONE]\n\n')
  })
  await new Promise((resolve,reject)=>{
    model.once('error',reject)
    model.listen(0,'127.0.0.1',resolve)
  })
  try {
    const pkg=join(profile,'node_modules','@local','acceptance-session')
    await mkdir(pkg,{recursive:true})
    await writeFile(join(pkg,'package.json'),JSON.stringify({name:'@local/acceptance-session',version:'0.0.0',type:'module',main:'index.js'}))
    await writeFile(join(pkg,'index.js'),driver)
    await writeFile(join(profile,'cordis.patch.yml'),JSON.stringify([
      {id:'agent-default-model',config:{provider:'acceptance',model:'probe'}},
      {id:'llm-pi-ai',config:{providers:{acceptance:{api:'openai-completions',
        baseURL:'http://127.0.0.1:'+model.address().port+'/v1',apiKeyEnv:'QA_MODEL_KEY',
        models:[{id:'probe',name:'Probe',contextWindow:65536,maxTokens:512}]}}}},
      {insert:[{id:'acceptance-session',name:'@local/acceptance-session'}]},
    ]))
    return { requests, close:()=>model.close(),
      verify:(request,a,b)=>verifyConversation({home,requests,request,a,b}) }
  } catch(error) {
    model.close()
    throw error
  }
}

async function until(check,label){
  for(let attempt=0;attempt<100;attempt++){
    const result=await check()
    if(result) return result
    await delay(150)
  }
  throw Error('Timeout: '+label)
}

function stored(home,project,id){
  const db=new DatabaseSync(join(home,'project-container',project.id,'memory','memory.sqlite'),{readOnly:true})
  try{
    assert.equal(db.prepare('pragma quick_check').get().quick_check,'ok')
    const count=sql=>db.prepare(sql).get(id).n
    return {
      edge:db.prepare('select * from memory_branch_edges where session_id=?').get(id),
      indexedAncestors:count('select count(*) n from memory_branch_prefix where session_id=? and memory_id is not null'),
      batches:db.prepare('select detail_json from memory_batch_detail where session_id=? order by source_seq').all(id)
        .map(row=>JSON.parse(row.detail_json).turns.map(turn=>turn.number)),
      usage:count('select count(*) n from memory_batch_usage where session_id=?'),
      pending:count('select count(*) n from memory_inbox where session_id=?'),
      unfinished:count('select count(*) n from memory_session_transfers where session_id=? and completed_at is null'),
    }
  } finally{db.close()}
}

async function verifyConversation({ home,requests,request,a,b }){
  const control=(op,args)=>request('/acceptance-session',{op,...args})
  const outside=join(home,'outside')
  await mkdir(outside)
  for(const [directory,rule] of [[a.root,'BASE_A'],[b.root,'BASE_B'],[outside,'BASE_OUTSIDE']]){
    await writeFile(join(directory,'AGENTS.md'),rule)
  }
  for(const [project,marker] of [[a,'RULE_PROJECT_A'],[b,'RULE_PROJECT_B']]){
    await request('/project-ui/instructions',{projectId:project.id,section:'preference',operation:'replace',instructions:marker})
  }
  const {sessionId:parent}=await control('create',{cwd:a.root})
  const messageText=message=>typeof message.content==='string'?message.content:JSON.stringify(message.content)
  async function round(id,text,inside=true){
    const before=(await control('state',{id})).length
    const start=requests.length
    await control('prompt',{id,text})
    const completed=await until(async()=>{
      const events=await control('state',{id})
      return events.length>before&&events
    },text)
    assert.match(completed.at(-1).reason,/^stop$|^completed$/)
    const wire=requests.slice(start).find(body=>body.messages.some(message=>messageText(message)===text))
    assert.ok(wire,'Missing model request for '+text)
    const names=wire.tools.map(tool=>tool.function.name)
    assert.equal(names.filter(name=>name.startsWith('projectMemory_')).length,inside?3:0)
    assert.equal(names.filter(name=>name.startsWith('projectKnowledge_')).length,inside?8:0)
    return {completed,messages:wire.messages}
  }
  const first=await round(parent,'QA_PARENT_ONE')
  assert.ok(first.messages.some(message=>/BASE_A[\s\S]+RULE_PROJECT_A/.test(messageText(message))))
  await round(parent,'QA_PARENT_TWO')
  const third=await round(parent,'QA_PARENT_THREE')
  await until(()=>stored(home,a,parent).batches.length===1,'parent batch')
  await round(parent,'QA_PARENT_AFTER_CUT')
  const cut=third.completed.at(-1).seq
  const {sessionId:child}=await control('fork',{id:parent,cut})
  const unused=stored(home,a,child)
  assert.equal(unused.edge?.parent_session_id,parent)
  assert.equal(unused.edge?.activated,0)
  assert.equal(unused.edge?.cut_seq,cut)
  assert.deepEqual(unused.batches,[])
  let previous=third
  async function continued(text,inside=true){
    const result=await round(child,text,inside)
    assert.deepEqual(result.messages.slice(0,previous.messages.length),previous.messages,'Changed history before '+text)
    previous=result
    return result.messages.map(messageText).join('\n')
  }
  const fork=await continued('QA_CHILD_FIRST')
  assert.match(fork,/ANSWER_QA_PARENT_THREE/)
  assert.doesNotMatch(fork,/QA_PARENT_AFTER_CUT/)
  assert.equal(fork.match(/RULE_PROJECT_A/g)?.length,1)
  assert.equal(stored(home,a,child).edge?.activated,1)
  const memory=await request('/project-memory/projects/'+a.id+'/list')
  assert.equal(memory.sessions.find(session=>session.id===parent)?.locked,true)
  await continued('QA_CHILD_SECOND')
  await continued('QA_CHILD_THIRD')
  await until(()=>stored(home,a,child).batches.length===1,'child batch')
  assert.deepEqual(stored(home,a,child).batches,[[4,5,6]])

  async function move(cwd,text,marker,inside=true){
    const oldLength=previous.messages.length
    await control('move',{id:child,cwd})
    await continued(text,inside)
    assert.ok(previous.messages.slice(oldLength).some(message=>messageText(message).includes(marker)))
  }
  await move(b.root,'QA_CHILD_IN_B','RULE_PROJECT_B')
  const inB=stored(home,b,child)
  assert.equal(inB.indexedAncestors,1)
  assert.deepEqual(inB.batches,[[4,5,6]])
  assert.equal(inB.usage,1)
  await move(outside,'QA_CHILD_OUT','Instructions removed: DSH 项目核心记忆',false)
  assert.deepEqual(stored(home,b,child),inB)
  await move(b.root,'QA_CHILD_RETURN_B','RULE_PROJECT_B')
  await move(a.root,'QA_CHILD_RETURN_A','RULE_PROJECT_A')
  await until(()=>stored(home,a,child).batches.length===2,'returned child batch')
  const restored=stored(home,a,child)
  assert.deepEqual(restored.batches,[[4,5,6],[7,9,10]])
  assert.equal(restored.indexedAncestors,0)
  assert.equal(restored.edge?.parent_session_id,parent)
  assert.equal(restored.usage,2)
  assert.equal(restored.unfinished,0)
  assert.deepEqual(stored(home,b,child).batches,[])
  assert.equal(stored(home,b,child).unfinished,0)
  assert.deepEqual(stored(home,a,parent).batches,[[1,2,3]])
  console.log('PASS native fork, inherited context, scoped tools, branch batches and A -> B -> outside -> B -> A')
}
