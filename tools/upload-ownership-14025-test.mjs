#!/usr/bin/env node
/* Executable backend regression tests. All state is freshly generated synthetic
 * data in os.tmpdir() or SQLite :memory:. NEVER opens the shipped/recovered DB. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import worker,{Hub} from '../worker/src/index.js'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const checks=[]
const delay=ms=>new Promise(r=>setTimeout(r,ms))
function check(label,fn){try{fn();checks.push({label,ok:true});console.log('PASS '+label)}catch(e){checks.push({label,ok:false});console.log('FAIL '+label+' ['+(e.code || e.name)+']')}}
function status(r,n,label){check(label,()=>assert.equal(r.status,n))}
const bundle={ik:'YWJjZA==',spk:'ZWZnaA==',sig:'aWprbA==',otp:['b25ldGltZQ==','dHdvdGltZQ==']}
const envelope='E2E1:ZW5jcnlwdGVkLWZpeHR1cmU='
async function makeNode(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'backend-14024-node-'))
  for(const f of ['server.js','media-crypt.js','server-extras.js'])fs.copyFileSync(path.join(root,f),path.join(dir,f))
  fs.mkdirSync(path.join(dir,'public'))
  const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
  let proc
  const start=async()=>{
    proc=spawn(process.execPath,['server.js'],{cwd:dir,env:{...process.env,PORT:String(port),SUPER_ADMIN:'qa_admin',DATA_DIR:dir,MESSENGER_DATA_DIR:dir},stdio:'ignore'})
    for(let n=0;n<60;n++){try{const r=await fetch(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(200)});if(r.ok)return}catch(_){};if(proc.exitCode!==null)throw new Error('Synthetic Node server exited');await delay(50)}
    throw new Error('Synthetic Node startup timed out')
  }
  const call=async(route,body,who,device)=>{
    const headers={'Content-Type':'application/json','X-Device-Id':device || who?.dev || 'test-device'}
    if(who?.token)headers.Authorization='Bearer '+who.token
    const r=await fetch(`http://127.0.0.1:${port}/api/${route}`,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(3000)})
    return {status:r.status,data:await r.json()}
  }
  const stop=async()=>{if(proc && proc.exitCode===null){proc.kill('SIGTERM');await new Promise(r=>{proc.once('exit',r);setTimeout(r,800)})}}
  await start()
  return {base:`http://127.0.0.1:${port}`,fetchImpl:fetch,kind:'Node',call,dir,start,stop,
    async owner(){},
    async upload(who){const r=await fetch(`http://127.0.0.1:${port}/api/upload?name=sec.bin`,{method:'POST',headers:{Authorization:'Bearer '+who.token,'X-Device-Id':who.dev},body:Buffer.from('synthetic-encrypted-file'),signal:AbortSignal.timeout(3000)});return (await r.json()).url},
    async timedFile(){fs.writeFileSync(path.join(dir,'uploads','once.bin'),Buffer.from('synthetic-timed-file'));return '/uploads/once.bin'},
    async expire(){await delay(1350)},
    mediaPresent(){return fs.existsSync(path.join(dir,'uploads','once.bin'))},
    async legacy(a,b){await delay(300);await stop();const f=path.join(dir,'data.json'),db=JSON.parse(fs.readFileSync(f,'utf8'));db.chats.push({id:'legacy14024',type:'private',members:[a.id,b.id],secret:true,lastSeq:1,createdAt:Date.now()});db.messages.legacy14024=[{seq:1,authorId:a.id,text:'quarantined-fixture',sentAt:Date.now()}];fs.writeFileSync(f,JSON.stringify(db));await start()},
    async finish(){await stop();fs.rmSync(dir,{recursive:true,force:true})}
  }
}
function makeWorker(){
  const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(path.join(root,'worker/schema.sql'),'utf8'))
  function prepare(text){let args=[];const s={bind(...a){args=a;return s},async first(){return sql.prepare(text).get(...args)||null},async all(){return {results:sql.prepare(text).all(...args)}},async run(){const r=sql.prepare(text).run(...args);return {success:true,meta:{changes:Number(r.changes)}}},execute(){return {success:true,results:sql.prepare(text).all(...args)}}};return s}
  const files=new Map(),hubs=new Map(),pending=[]
  const env={DB:{prepare,async batch(list){sql.exec('BEGIN');try{const r=list.map(s=>s.execute());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}},TOKEN_SECRET:'temporary-synthetic-test-key-not-for-deployment',SUPER_ADMIN:'qa_admin',MEDIA:{async put(k,v,meta){files.set(k,{value:v,metadata:meta?.metadata || {}})},async get(k){return files.get(k)?.value || null},async getWithMetadata(k){return files.get(k) || {value:null}},async delete(k){files.delete(k)}},HUB:{idFromName:x=>x,get(id){if(!hubs.has(id))hubs.set(id,new Hub({getWebSockets(){return []},acceptWebSocket(){}},env));return {fetch(url,opts){return hubs.get(id).fetch(new Request(url,opts))}}}}}
  const ctx={waitUntil:p=>pending.push(p)}
  const call=async(route,body,who,device)=>{
    const headers={'Content-Type':'application/json','X-Device-Id':device || who?.dev || 'test-device'}
    if(who?.token)headers.Authorization='Bearer '+who.token
    const r=await worker.fetch(new Request('https:' + '//fixture.local/api/'+route,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),env,ctx)
    return {status:r.status,data:await r.json()}
  }
  return {base:'https://fixture.local',fetchImpl:(u,o)=>worker.fetch(new Request(u,o),env,ctx),kind:'Worker',call,sql,env,ctx,hubs,
    async owner(a){sql.prepare('UPDATE users SET superAdmin=1,isAdmin=1 WHERE id=?').run(a.id)},
    async upload(who){const r=await worker.fetch(new Request('https:' + '//fixture.local/api/upload?name=sec.bin',{method:'POST',headers:{Authorization:'Bearer '+who.token,'X-Device-Id':who.dev},body:new Uint8Array([1,2,3,4,5])}),env,ctx);return (await r.json()).url},
    async timedFile(){files.set('f:once.bin',{value:new Uint8Array([1,2,3])});return '/uploads/once.bin'},
    async expire(){sql.prepare('UPDATE timed_media SET expiresAt=? WHERE burned=0 AND expiresAt IS NOT NULL').run(Date.now()-1);await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0))},
    mediaPresent(){return files.has('f:once.bin')},
    async legacy(a,b){sql.prepare("INSERT INTO chats(id,type,secret,lastSeq,createdAt) VALUES ('legacy14024','private',1,1,?)").run(Date.now());for(const u of [a,b])sql.prepare("INSERT INTO members(chatId,userId,role) VALUES ('legacy14024',?,'member')").run(u.id);sql.prepare("INSERT INTO messages(chatId,seq,authorId,text,sentAt) VALUES ('legacy14024',1,?,'quarantined-fixture',?)").run(a.id,Date.now())},
    async finish(){await Promise.all(pending.splice(0));sql.close()}
  }
}

function functionSource(file,name){
  const src=fs.readFileSync(path.join(root,file),'utf8');const a=src.indexOf('function '+name+' (');if(a<0)throw Error(name+' missing')
  let begin=a;if(src.slice(a-6,a)==='async ')begin=a-6
  const body=src.indexOf('{',a);let depth=1,i=body+1
  // These two existing uploaders have no brace characters in strings/comments.
  for(;i<src.length&&depth;i++){if(src[i]==='{')depth++;else if(src[i]==='}')depth--}
  return src.slice(begin,i)
}
const coreSource=functionSource('public/app.js','uploadFile')
const progressSource=functionSource('public/tg11.js','uploadWithProgress')
const file=new Blob([new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16])],{type:'application/octet-stream'})
async function browserUpload(t,who,kind){
  const win={S:{token:who.token},API_BASE:t.base,deviceId:()=>who.dev,localStorage:{getItem:()=>who.dev}}
  if(kind==='fetch'){
    const fn=new Function('fetch','S','API_BASE','deviceId',coreSource+';return uploadFile')(t.fetchImpl,win.S,t.base,win.deviceId)
    return fn(file,'sec.bin')
  }
  class XHR {
    headers={};upload={};callbacks={}
    open(method,url){this.method=method;this.url=url}
    setRequestHeader(k,v){this.headers[k]=v}
    addEventListener(k,v){this.callbacks[k]=v}
    abort(){this.onabort?.();this.callbacks.loadend?.()}
    send(body){Promise.resolve().then(()=>t.fetchImpl(this.url,{method:this.method,headers:this.headers,body})).then(async r=>{this.status=r.status;this.responseText=await r.text();this.onload?.();this.callbacks.loadend?.()}).catch(e=>{this.onerror?.(e);this.callbacks.loadend?.()})}
  }
  const fn=new Function('W','window','has','XMLHttpRequest','UP',progressSource+';return uploadWithProgress')(win,win,k=>k in win,XHR,{active:new Map()})
  return fn(file,'sec.bin')
}
async function probe(t){
  try{
    const register=async(name,dev)=>{const r=await t.call('register',{username:name,name,password:'synthetic-password'},null,dev);assert.equal(r.status,200);return{id:r.data.user.id,token:r.data.token,dev}}
    const a=await register('qa_admin','upload-a1'),b=await register('qa_peer','upload-b1')
    const r=await t.call('login',{username:'qa_admin',password:'synthetic-password'},null,'upload-a2');assert.equal(r.status,200)
    const a2={id:a.id,token:r.data.token,dev:'upload-a2'}
    for(const u of [a,b])assert.equal((await t.call('keys',bundle,u)).status,200)
    const created=await t.call('chats',{peerId:b.id,secret:true},a);assert.equal(created.status,200)
    const cid=(created.data.chat||created.data).id||created.data.chatId;assert.ok(cid)
    assert.equal((await t.call('chats/'+cid+'/secret/accept',{},b)).status,200)
    const send=url=>t.call('messages',{chatId:cid,text:envelope,media:{url,kind:'file',name:'sec.bin',size:file.size}},a)
    for(const kind of ['fetch','xhr']){const uploaded=await browserUpload(t,a,kind);assert.ok(uploaded.url);status(await send(uploaded.url),200,t.kind+' / actual browser '+kind+' upload can send secret attachment')}
    const old=await t.fetchImpl(t.base+'/api/upload?name=sec.bin',{method:'POST',headers:{Authorization:'Bearer '+a.token},body:file})
    const oldFile=await old.json();const oldSend=await send(oldFile.url)
    check(t.kind+' / reproduces old missing-device ownership error',()=>{assert.equal(oldSend.status,403);assert.equal(oldSend.data.code||oldSend.data.error,'UPLOAD_OWNERSHIP_REQUIRED')})
    const otherDevice=await browserUpload(t,a2,'fetch');status(await send(otherDevice.url),403,t.kind+' / same-account other-device file still refused')
    const otherUser=await browserUpload(t,b,'xhr');status(await send(otherUser.url),403,t.kind+' / other-user file still refused')
    const forged=await browserUpload(t,{...a2,dev:a.dev},'fetch');status(await send(forged.url),403,t.kind+' / forged device header cannot claim file')
  }finally{await t.finish()}
}
for(const factory of [makeNode,makeWorker])await probe(await factory())
fs.mkdirSync(path.join(root,'qa'),{recursive:true})
fs.writeFileSync(path.join(root,'qa/upload-ownership-14025.json'),JSON.stringify({scope:'Synthetic Node/Worker, real current browser uploader functions; no recovered data',checks,passed:checks.filter(x=>x.ok).length,total:checks.length},null,2))
console.log('RESULT '+checks.filter(x=>x.ok).length+'/'+checks.length)
process.exit(checks.every(x=>x.ok)?0:1)
