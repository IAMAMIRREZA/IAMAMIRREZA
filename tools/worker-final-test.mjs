import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import worker from '../worker/src/index.js'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
export function testEnv() {
  const sql=new DatabaseSync(':memory:'); sql.exec(fs.readFileSync(root+'/worker/schema.sql','utf8'))
  let queryCount=0
  function prepare(text) {
    let args=[]
    const s={bind(...a){args=a;return s}, async first(){queryCount++;return sql.prepare(text).get(...args)||null}, async all(){queryCount++;return {success:true,results:sql.prepare(text).all(...args)}}, async run(){queryCount++;const r=sql.prepare(text).run(...args);return {success:true,meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}}, execute(){queryCount++;const st=sql.prepare(text);try{return {success:true,results:st.all(...args)}}catch(e){throw new Error(text+': '+e.message)}}};return s
  }
  const events=[],files=new Map(),alarms=[]
  const env={DB:{prepare,async batch(list){sql.exec('BEGIN');try{const r=list.map(x=>x.execute());sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}},TOKEN_SECRET:'test-only-do-not-deploy',APP_VERSION:'TEST',HUB:{idFromName:x=>x,get:id=>({async fetch(url,opts){if(String(url).includes('/push')){events.push({id,...JSON.parse(opts.body)});return Response.json({ok:true})}return Response.json({pts:1,events:[]})}})},MEDIA:{async get(k,opt){return files.get(k)||null},async put(k,v){files.set(k,v)},async delete(k){files.delete(k)}},MAINTENANCE:{idFromName:x=>x,get:id=>({async fetch(){alarms.push(Date.now());return Response.json({ok:true})}})}}
  const pending=[];const ctx={waitUntil:p=>pending.push(p),passThroughOnException(){}}
  async function call(route,body,token,method) {
    const req=new Request('https:' + '//test.local/api/v1/'+route,{method:method||(body===undefined?'GET':'POST'),headers:{'Content-Type':'application/json','X-Device-Id':'test-device',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)})
    const res=await worker.fetch(req,env,ctx)
    let data;try{data=await res.json()}catch{data={}}
    return {status:res.status,data}
  }
  return {env,ctx,sql,events,files,alarms,call,pending,get queries(){return queryCount}}
}
export async function suite() {
 const t=testEnv(),{call,sql,env,events,files}=t
 const checks=[]
 function check(label,fn){try{fn();checks.push({label,ok:true});console.log('PASS',label)}catch(e){checks.push({label,ok:false,error:e.message});console.log('FAIL',label,e.message)}}
 const a=await call('register',{username:'rootqa',name:'QA Admin',password:'password123'})
 const b=await call('register',{username:'viewerqa',name:'QA Viewer',password:'password123'})
 const c=await call('register',{username:'thirdqa',name:'QA Third',password:'password123'})
 assert(a.data.token && b.data.token && c.data.token,JSON.stringify([a,b,c]))
 sql.prepare('UPDATE users SET superAdmin=1,isAdmin=1 WHERE id=?').run(a.data.user.id)
 const at=a.data.token,bt=b.data.token,ct=c.data.token
 const ch=await call('chats',{peerId:b.data.user.id},at);assert(ch.data.id,JSON.stringify(ch));const chatId=ch.data.id
 const future=Date.now()+120000
 const sched=await call('messages',{chatId,text:'FUTURE-NOT-NOW',scheduleAt:future,tempId:'schedule-test'},at)
 check('Future send is acknowledged as scheduled',()=>assert.equal(sched.data.scheduled,true))
 check('Future message is absent from ordinary history',()=>assert.equal(sql.prepare("SELECT COUNT(*) n FROM messages WHERE text='FUTURE-NOT-NOW'").get().n,0))
 let listing=await call('scheduled?chatId='+chatId,undefined,at)
 check('Only author can list queued messages',()=>assert.equal(listing.data.items?.length,1))
 const other=await call('scheduled?chatId='+chatId,undefined,bt)
 check('Recipient cannot read future message body',()=>assert.equal(other.data.items?.length,0))
 if(sched.data.scheduled){
  const sid=sched.data.id
  const edit=await call('scheduled',{chatId,id:sid,at:future+60000},at)
  check('Reschedule updates the same queued ID',()=>assert.equal(edit.data.id,sid))
  const stolen=await call('scheduled',{chatId,id:sid,sendNow:true},bt)
  check('Recipient cannot send or cancel another queue',()=>assert(stolen.status>=400))
  const now=await call('scheduled',{chatId,id:sid,sendNow:true},at)
  check('Send now delivers once',()=>assert.equal(now.data.sent,true))
  listing=await call('scheduled?chatId='+chatId,undefined,at)
  check('Delivered queue item removed',()=>assert.equal(listing.data.items.length,0))
 }
 const invalid=await call('messages',{chatId,text:'INVALID-TIME',scheduleAt:Date.now()-100},at)
 check('Past scheduled time is rejected, not sent now',()=>assert.equal(invalid.status,400))
 const idempotent=await Promise.all([call('messages',{chatId,text:'RETRY-MESSAGE',tempId:'same-client-id'},at),call('messages',{chatId,text:'RETRY-MESSAGE',tempId:'same-client-id'},at)])
 check('Concurrent send retry creates only one message',()=>assert.equal(sql.prepare("SELECT COUNT(*) n FROM messages WHERE text='RETRY-MESSAGE'").get().n,1))
 const announce=await call('admin/broadcast',{text:'ANNOUNCEMENT-TEST',title:'Notice'},at)
 check('Broadcast accepted with real delivery count',()=>assert(announce.status===200 && announce.data.delivered>0,JSON.stringify(announce)))
 check('Broadcast is stored in recipient service history',()=>assert(sql.prepare("SELECT COUNT(*) n FROM messages m JOIN members mm ON mm.chatId=m.chatId WHERE mm.userId=? AND text='ANNOUNCEMENT-TEST'").get(b.data.user.id).n>0))
 const warn=await call('admin/purge/warn',{after:1,before:Date.now(),at:Date.now()+86400000},at)
 check('Cleanup warning actually delivered',()=>assert(warn.data.delivered>0,JSON.stringify(warn)))
 check('Warning emits an announcement to recipients',()=>assert(events.some(e=>e.t==='announce'&&e.d?.purge)))
 files.set('f:timed-test.png',new Uint8Array([1,2,3]).buffer)
 const m=await call('messages',{chatId,media:{url:'/uploads/timed-test.png',kind:'image',once:true,ttl:3,width:900,height:600}},at)
 const seq=m.data.seq
 const mine=await call('messages/open',{chatId,seq},at)
 check('Sender preview never starts expiry',()=>assert.equal(mine.data.mine,true))
 const open=await call('messages/open',{chatId,seq},bt)
 check('Receiver gets persistent deadline',()=>assert(open.data.expiresAt>Date.now(),JSON.stringify(open)))
 const reopen=await call('messages/open',{chatId,seq},bt)
 check('Reopen cannot reset countdown',()=>assert.equal(reopen.data.expiresAt,open.data.expiresAt))
 const outsider=await call('messages/burn',{chatId,seq},ct)
 check('Nonmember cannot burn media',()=>assert.equal(outsider.status,403))
 const burn=await call('messages/burn',{chatId,seq},bt)
 check('Recipient burns on server',()=>assert.equal(burn.data.burned,true))
 check('Burn removes actual KV bytes by URL key',()=>assert.equal(files.has('f:timed-test.png'),false))
 const hist=await call('messages?chatId='+chatId,undefined,bt)
 check('Reloaded history retains expired tombstone',()=>assert(hist.data.messages.find(x=>x.seq===seq)?.burned))
 const dup=await call('messages/burn',{chatId,seq},bt)
 check('Repeated burn is idempotent',()=>assert.equal(dup.data.burned,true))
 try {
  const {runMaintenance}=await import('../worker/src/reliable.js')
  const auto=await call('messages',{chatId,text:'ALARM-DELIVERY',scheduleAt:future},at)
  sql.prepare('UPDATE scheduled_messages SET at=? WHERE id=?').run(Date.now()-1,auto.data.id)
  await worker.scheduled({},env,t.ctx);await Promise.allSettled(t.pending)
  check('Background trigger delivers with no open browser',()=>assert.equal(sql.prepare("SELECT COUNT(*) n FROM messages WHERE text='ALARM-DELIVERY'").get().n,1))
 } catch(e){check('Background trigger available',()=>{throw e})}
 const unsupported=await call('not-a-route',{},bt)
 check('Unsupported route cannot masquerade as success',()=>assert.equal(unsupported.status,404))
 const fails=checks.filter(x=>!x.ok)
 fs.writeFileSync(process.env.QA_REPORT||'/data/worker-final-result.json',JSON.stringify({checks,queries:t.queries},null,2))
 console.log(`RESULT ${checks.length-fails.length}/${checks.length}`)
 if(fails.length) process.exitCode=1
}
if(process.argv[1]===fileURLToPath(import.meta.url))await suite()
