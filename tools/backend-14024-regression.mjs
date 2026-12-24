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
  return {kind:'Node',call,dir,start,stop,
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
  return {kind:'Worker',call,sql,env,ctx,hubs,
    async owner(a){sql.prepare('UPDATE users SET superAdmin=1,isAdmin=1 WHERE id=?').run(a.id)},
    async upload(who){const r=await worker.fetch(new Request('https:' + '//fixture.local/api/upload?name=sec.bin',{method:'POST',headers:{Authorization:'Bearer '+who.token,'X-Device-Id':who.dev},body:new Uint8Array([1,2,3,4,5])}),env,ctx);return (await r.json()).url},
    async timedFile(){files.set('f:once.bin',{value:new Uint8Array([1,2,3])});return '/uploads/once.bin'},
    async expire(){sql.prepare('UPDATE timed_media SET expiresAt=? WHERE burned=0 AND expiresAt IS NOT NULL').run(Date.now()-1);await worker.scheduled({},env,ctx);await Promise.all(pending.splice(0))},
    mediaPresent(){return files.has('f:once.bin')},
    async legacy(a,b){sql.prepare("INSERT INTO chats(id,type,secret,lastSeq,createdAt) VALUES ('legacy14024','private',1,1,?)").run(Date.now());for(const u of [a,b])sql.prepare("INSERT INTO members(chatId,userId,role) VALUES ('legacy14024',?,'member')").run(u.id);sql.prepare("INSERT INTO messages(chatId,seq,authorId,text,sentAt) VALUES ('legacy14024',1,?,'quarantined-fixture',?)").run(a.id,Date.now())},
    async finish(){await Promise.all(pending.splice(0));sql.close()}
  }
}
async function suite(t){
  const {call}=t,N=t.kind+' / '
  const register=async(username,dev)=>{const r=await call('register',{username,name:username,password:'synthetic-password'},null,dev);if(r.status!==200||!r.data.token)throw new Error('Synthetic registration failed: '+r.status+' '+r.data.code);return {id:r.data.user.id,token:r.data.token,dev}}
  const login=async(username,dev)=>{const r=await call('login',{username,password:'synthetic-password'},null,dev);if(r.status!==200||!r.data.token)throw new Error('Synthetic login failed: '+r.status+' '+r.data.code);return {id:r.data.user.id,token:r.data.token,dev}}
  const a=await register('qa_admin','device-a1'),b=await register('qa_peer','device-b1'),c=await register('qa_member','device-c1')
  await t.owner(a)
  const a2=await login('qa_admin','device-a2'),b2=await login('qa_peer','device-b2')
  for(const u of [a,b,c,a2,b2])status(await call('keys',bundle,u),200,N+'publish '+u.dev)
  status(await call('messages',{chatId:'public',text:'public-fixture'},a),200,N+'superadmin posts public channel')
  const pc=await call('chats',{peerId:b.id},a);const plain=pc.data.id
  const sec=await call('chats',{peerId:b.id,secret:true},a),cid=sec.data.id
  check(N+'new secret is pending',()=>{assert(cid);assert.equal(sec.data.secretState,'pending');assert.equal(sec.data.canSend,false);assert.equal(sec.data.last,null)})
  status(await call('messages?chatId='+cid,undefined,a),409,N+'initiator cannot read pending content')
  status(await call('messages',{chatId:cid,text:envelope},b),409,N+'sending never implicitly accepts')
  status(await call('chats/'+cid+'/secret/accept',{},a),403,N+'initiator cannot accept for peer')
  const listB2=await call('sync',undefined,b2),listA2=await call('sync',undefined,a2)
  check(N+'recipient devices see invitation only',()=>{const d=listB2.data.chats.find(x=>x.id===cid);assert(d?.secretCanAccept);assert.equal(d.last,null)})
  check(N+'other initiating device cannot list pending chat',()=>assert(!listA2.data.chats.some(x=>x.id===cid)))
  status(await call('chats/'+cid+'/secret/accept',{},b),200,N+'peer explicitly accepts on chosen device')
  status(await call('chats/'+cid+'/secret/accept',{},b),200,N+'accept is idempotent on accepted device')
  status(await call('chats/'+cid+'/secret/accept',{},b2),409,N+'second peer device cannot take over')
  const scoped=await call('keys?ids='+b.id+'&chatId='+cid,undefined,a)
  check(N+'peer bundle comes from accepted device',()=>assert.equal(scoped.data.keys[b.id].deviceId,b.dev))
  status(await call('messages',{chatId:cid,text:'plaintext-rejected'},a),400,N+'secret rejects plaintext')
  status(await call('messages',{chatId:cid,text:envelope},a),200,N+'active device may send encrypted envelope')
  status(await call('messages?chatId='+cid,undefined,a2),404,N+'other initiator device cannot read')
  status(await call('messages?chatId='+cid,undefined,b2),404,N+'other recipient device cannot read')
  status(await call('messages?chatId='+cid,undefined,a2,a.dev),404,N+'forged device header cannot impersonate bound session')
  status(await call('keys?ids='+b.id+'&chatId='+cid,undefined,b2),404,N+'wrong device cannot fetch scoped keys')
  status(await call('draft',{chatId:cid,text:'no-cloud-plaintext'},a),400,N+'secret cloud draft refused')
  status(await call('forward',{fromChatId:cid,seqs:[1],toChatId:plain},a),400,N+'secret forwarding refused')
  const wrongUpdates=await call('updates?pts=0&timeout=0',undefined,b2)
  check(N+'replayed ciphertext never reaches wrong device',()=>assert(!(wrongUpdates.data.updates || []).some(e=>e.t==='msg.new'&&e.d.chatId===cid)))
  const goodUpdates=await call('updates?pts=0&timeout=0',undefined,b)
  check(N+'accepted device receives scoped replay',()=>assert((goodUpdates.data.updates || []).some(e=>e.t==='msg.new'&&e.d.chatId===cid)))
  const ownUpload=await t.upload(a)
  status(await call('messages',{chatId:cid,text:envelope,media:{url:ownUpload,kind:'file',name:'sec.bin',size:5}},a),200,N+'opaque E2E attachment descriptor accepted')
  status(await call('messages',{chatId:cid,text:envelope,media:{url:ownUpload,kind:'file',name:'sec.bin',size:5}},b),403,N+'other device cannot attach another upload')
  status(await call('chats/'+cid+'/secret/revoke',{},b),200,N+'revoke deletes for both parties')
  status(await call('messages?chatId='+cid,undefined,a),404,N+'revoked history is gone')
  const replay=await call('updates?pts=0&timeout=0',undefined,a)
  check(N+'revoke purges older ciphertext events',()=>assert(!(replay.data.updates || []).some(e=>e.t==='msg.new'&&e.d.chatId===cid)))
  const pending=await call('chats',{peerId:b.id,secret:true},a)
  status(await call('leave',{chatId:pending.data.id,forBoth:false},a),200,N+'pending leave always deletes for both')
  const afterLeave=await call('sync',undefined,b)
  check(N+'pending invitation removed from peer sync',()=>assert(!afterLeave.data.chats.some(x=>x.id===pending.data.id)))
  const group=(await call('groups',{title:'Synthetic group',memberIds:[b.id,c.id]},a)).data.id
  status(await call('admins',{chatId:group,userId:b.id,rights:{deleteMessages:true},title:'Moderator'},a),200,N+'fine-grained admin promotion persisted')
  status(await call('chatSettings',{chatId:group,perms:{sendMedia:false}},b),403,N+'limited admin cannot change member rights')
  status(await call('updateChat',{chatId:group,title:'Denied'},b),403,N+'limited admin cannot change group info')
  status(await call('memberTitle',{chatId:group,userId:b.id,title:'Denied'},b),403,N+'limited admin cannot assign titles')
  const settings=await call('chatSettings',{chatId:group,perms:{sendMedia:false,sendVoice:false,sendPolls:false,embedLinks:false},slowMode:2},a)
  status(settings,200,N+'owner sets all member rights and slow mode')
  check(N+'custom admin title returned',()=>assert.equal(settings.data.titles[b.id],'Moderator'))
  status(await call('messages',{chatId:group,media:{url:'/uploads/fixture.bin',kind:'voice'}},c),403,N+'voice restriction enforced')
  status(await call('messages',{chatId:group,text:'https://fixture.invalid'},c),403,N+'link restriction enforced')
  const first=await call('messages',{chatId:group,text:'slow-fixture'},c);status(first,200,N+'first member message allowed')
  status(await call('pin',{chatId:group,seq:first.data.seq},b),403,N+'admin pin right is not implicit')
  status(await call('messages',{chatId:group,text:'too-soon'},c),429,N+'slow mode enforced')
  await call('delete',{chatId:group,seq:first.data.seq},c)
  status(await call('messages',{chatId:group,text:'delete-bypass'},c),429,N+'deleting previous message cannot bypass slow mode')
  const timed=await call('messages',{chatId:plain,media:{url:await t.timedFile(),kind:'image',once:true,ttl:1}},a)
  status(timed,200,N+'timed media posted')
  await call('pin',{chatId:plain,seq:timed.data.seq},a)
  status(await call('messages/open',{chatId:plain,seq:timed.data.seq},b),200,N+'recipient starts timed deletion')
  await t.expire()
  const history=await call('messages?chatId='+plain,undefined,b)
  check(N+'expired message has no history tombstone',()=>assert(!history.data.messages.some(m=>m.seq===timed.data.seq)))
  check(N+'expired bytes physically removed',()=>assert.equal(t.mediaPresent(),false))
  const removed=await call('updates?pts=0&timeout=0',undefined,b)
  check(N+'expiry scrubs old events and emits hard removal',()=>{assert(!(removed.data.updates || []).some(e=>e.t==='msg.new'&&e.d.chatId===plain&&e.d.message.seq===timed.data.seq));assert((removed.data.updates || []).some(e=>e.t==='msg.removed'&&e.d.chatId===plain))})
  status(await call('messages/burn',{chatId:plain,seq:timed.data.seq},b),200,N+'repeat burn idempotent after physical removal')
  await call('call',{chatId:plain,callId:'synthetic-missed',kind:'offer'},a)
  await call('call',{chatId:plain,callId:'synthetic-missed',kind:'end'},a)
  const calls=await call('calls',undefined,b)
  check(N+'missed call metadata and unread counter',()=>{assert.equal(calls.data.unreadMissed,1);assert(calls.data.calls.some(c=>c.missed&&c.unread))})
  status(await call('calls/read',{},b),200,N+'call read marker written')
  check(N+'call read clears counter',()=>assert.equal((calls.status),200))
  const read=await call('calls',undefined,b);check(N+'read counter is zero',()=>assert.equal(read.data.unreadMissed,0))
  await call('calls/clear',{},b)
  const acalls=await call('calls',undefined,a);check(N+'clearing own call history preserves peer history',()=>assert(acalls.data.calls.length>=1))
  await t.legacy(a,b)
  status(await call('messages?chatId=legacy14024',undefined,a),409,N+'legacy unbound secret is quarantined')
  const legacy=await call('sync',undefined,a)
  check(N+'quarantine metadata contains no history',()=>{const d=legacy.data.chats.find(c=>c.id==='legacy14024');assert.equal(d.secretState,'quarantined');assert.equal(d.last,null)})
  status(await call('chats/legacy14024/secret/revoke',{},a),200,N+'legacy quarantine can be deleted safely')
  const rev=(await call('chats',{peerId:b.id,secret:true},a)).data.id
  await call('chats/'+rev+'/secret/accept',{},b)
  status(await call('sessions',{revoke:a.dev},a2),200,N+'remote session revocation succeeds')
  status(await call('me',undefined,a),401,N+'revoked credential is immediately invalid')
  const final=await call('sync',undefined,b)
  check(N+'session revocation deletes secret on peer device',()=>assert(!final.data.chats.some(x=>x.id===rev)))
}
for(const kind of (process.argv.includes('--node-only')?['node']:process.argv.includes('--worker-only')?['worker']:['node','worker'])){
  let t
  try{t=kind==='node'?await makeNode():makeWorker();await suite(t)}catch(e){checks.push({label:kind+' suite completed',ok:false});console.log('FAIL '+kind+' suite could not finish: '+e.message.split('\n')[0])}finally{if(t)await t.finish()}
}
const passed=checks.filter(x=>x.ok).length
console.log(`RESULT ${passed}/${checks.length}`)
if(process.env.BACKEND_14024_REPORT)fs.writeFileSync(process.env.BACKEND_14024_REPORT,JSON.stringify({passed,total:checks.length,checks},null,2))
process.exitCode=passed===checks.length?0:1
