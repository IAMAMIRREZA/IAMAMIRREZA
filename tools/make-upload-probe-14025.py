from pathlib import Path
r=Path(__file__).resolve().parents[1]
s=(r/'tools/backend-14024-regression.mjs').read_text().split('async function suite(t){')[0]
s=s.replace("return {kind:'Node',call,dir,start,stop,","return {base:`http://127.0.0.1:${port}`,fetchImpl:fetch,kind:'Node',call,dir,start,stop,",1)
s=s.replace("return {kind:'Worker',call,sql,env,ctx,hubs,","return {base:'https://fixture.local',fetchImpl:(u,o)=>worker.fetch(new Request(u,o),env,ctx),kind:'Worker',call,sql,env,ctx,hubs,",1)
s+='''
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
'''
(r/'tools/upload-ownership-14025-test.mjs').write_text(s)
print('Prepared narrow ownership regression: two real browser uploaders and ownership denials only')
