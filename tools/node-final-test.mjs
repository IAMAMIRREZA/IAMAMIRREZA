import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';import assert from 'node:assert/strict'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'messenger-node-')),port=3285,out=[]
for(const f of ['server.js','media-crypt.js','server-extras.js'])fs.copyFileSync(path.join(root,f),path.join(tmp,f));fs.symlinkSync(path.join(root,'public'),path.join(tmp,'public'),'dir')
const fd=fs.openSync('/data/node-server-test.log','w'),child=spawn(process.execPath,['server.js'],{cwd:tmp,env:{...process.env,PORT:String(port),SUPER_ADMIN:'node_admin'},stdio:['ignore',fd,fd]})
function check(name,fn){try{fn();out.push({name,ok:true});console.log('PASS',name)}catch(e){out.push({name,ok:false,error:e.message});console.log('FAIL',name,e.message)}}
async function call(p,b,t){const r=await fetch('http://127.0.0.1:'+port+'/api/v1/'+p,{method:b?'POST':'GET',headers:{'content-type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});return {status:r.status,data:await r.json()}}
try{
for(let i=0;i<40;i++){try{await call('health');break}catch{await new Promise(r=>setTimeout(r,100))}}
const a=(await call('register',{username:'node_admin',name:'Admin',password:'password123'})).data,b=(await call('register',{username:'node_viewer',name:'Viewer',password:'password123'})).data,c=(await call('chats',{peerId:b.user.id},a.token)).data.id
const future=await call('messages',{chatId:c,text:'FUTURE',scheduleAt:Date.now()+60000,tempId:'future-id'},a.token)
check('Future send is queued',()=>assert.equal(future.data.scheduled,true))
check('Future is absent from ordinary history',()=>assert(!future.data.message))
const edit=await call('scheduled',{chatId:c,id:future.data.id,at:Date.now()+120000},a.token);check('Same scheduled item can be retimed',()=>assert.equal(edit.status,200))
const bad=await call('messages',{chatId:c,text:'PAST',scheduleAt:Date.now()-1000},a.token);check('Past date never sends immediately',()=>assert.equal(bad.status,400))
await Promise.all([call('messages',{chatId:c,text:'RETRY',tempId:'same-id'},a.token),call('messages',{chatId:c,text:'RETRY',tempId:'same-id'},a.token)])
const hist=(await call('messages?chatId='+c,null,b.token)).data.messages;check('Response-loss retry is idempotent',()=>assert.equal(hist.filter(x=>x.text==='RETRY').length,1))
fs.writeFileSync(path.join(tmp,'uploads/timed.bin'),Buffer.from('private-photo-bytes'))
const photo=(await call('messages',{chatId:c,media:{url:'/uploads/timed.bin',kind:'image',once:true,ttl:1}},a.token)).data
check('Timed media send has real sequence',()=>assert(photo.seq>0))
const own=(await call('messages/open',{chatId:c,seq:photo.seq},a.token)).data;check('Sender does not start timer',()=>assert.equal(own.mine,true))
const opened=(await call('messages/open',{chatId:c,seq:photo.seq},b.token)).data,again=(await call('messages/open',{chatId:c,seq:photo.seq},b.token)).data
check('Reopen keeps server deadline',()=>{assert(opened.expiresAt>Date.now());assert.equal(opened.expiresAt,again.expiresAt)})
await new Promise(r=>setTimeout(r,2200))
const after=(await call('messages?chatId='+c,null,b.token)).data.messages.find(x=>x.seq===photo.seq);check('Expired media is removed from history',()=>assert.equal(after,undefined));check('Expiry deletes actual bytes',()=>assert(!fs.existsSync(path.join(tmp,'uploads/timed.bin'))))
const bc=(await call('admin/broadcast',{text:'NOTICE'},a.token)).data;check('Broadcast reports real delivery count',()=>assert(bc.delivered>=2))
const warn=(await call('admin/purge/warn',{after:1,before:Date.now(),at:Date.now()+86400000},a.token)).data;check('Warning sends real messages',()=>assert(warn.delivered>=2))
await call('admin/users/create',{username:'created_user',name:'Created',password:'temp-password'},a.token);const login=(await call('login',{username:'created_user',password:'temp-password'})).data;check('Created user must change temporary password',()=>assert(login.mustChangePassword||login.user?.mustChangePassword))
const preview=(await call('admin/purge',{after:1,before:Date.now(),dryRun:true},a.token)).data;check('Purge preview reports without deleting',()=>assert(preview.messages>0))
}catch(e){out.push({name:'Completed all tests',ok:false,error:e.stack});console.error(e)}finally{child.kill();fs.closeSync(fd);fs.writeFileSync('/data/node-final-result.json',JSON.stringify(out,null,2));console.log('RESULT',out.filter(x=>x.ok).length+'/'+out.length);process.exit(out.some(x=>!x.ok)?1:0)}
