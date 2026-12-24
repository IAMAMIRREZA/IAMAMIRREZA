import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'
const base=process.env.TEST_URL||'http://127.0.0.1:3221'
const out='/data/ui-qa';fs.mkdirSync(out,{recursive:true})
const results=[];function check(name,condition,details=''){results.push({name,ok:!!condition,details});fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2));console.log(condition?'PASS':'FAIL',name,details)}
async function api(path,body,token){const r=await fetch(base+'/api/v1/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw new Error(path+': '+r.status+' '+JSON.stringify(d));return d}
async function account(username){try{return await api('register',{username,name:username,password:'qa-password123'})}catch{return api('login',{username,password:'qa-password123'})}}
let server=null
if(!process.env.TEST_URL){
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'messenger-ui-'))
 for(const f of ['server.js','media-crypt.js','server-extras.js'])fs.copyFileSync(path.join(root,f),path.join(tmp,f))
 fs.symlinkSync(path.join(root,'public'),path.join(tmp,'public'),'dir')
 const fd=fs.openSync(out+'/server.log','w')
 server=spawn(process.execPath,['server.js'],{cwd:tmp,env:{...process.env,PORT:'3221',SUPER_ADMIN:'qa_admin'},stdio:['ignore',fd,fd]})
 for(let i=0;i<50;i++){try{await api('health');break}catch{await new Promise(r=>setTimeout(r,100))}}
}
await sharp({create:{width:1200,height:800,channels:3,background:'#126879'}}).png().toFile('/data/qa-original.png')
await sharp('/data/qa-original.png').resize(24,16).png().toFile('/data/qa-preview.png')
const admin=await account('qa_admin'),viewer=await account('qa_viewer')
fs.writeFileSync(out+'/sessions.json',JSON.stringify({admin,viewer}))
const browser=await chromium.launch({headless:true,executablePath:'/usr/local/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']})
try{
for(const size of [{width:390,height:844},{width:1280,height:900},{width:320,height:740}]){
 const context=await browser.newContext({viewport:size,locale:'en-US',isMobile:size.width<600,hasTouch:size.width<600})
 await context.addInitScript(({token,id})=>{localStorage.setItem('token',token);localStorage.setItem('lastUser',id);localStorage.setItem('uiLang','en');sessionStorage.setItem('recNudge','1');localStorage.setItem('phoneNudgeSnooze',String(Date.now()+86400000));}, {token:admin.token,id:admin.user.id})
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:20000}).catch(()=>{})
 await page.waitForFunction(()=>window.SETTINGS6&&window.ServerAdmin&&window.S&&S.me,{timeout:15000})
 await page.evaluate(()=>{if(window.openSettings)openSettings();else document.getElementById('settings').classList.remove('hidden')})
 await page.waitForTimeout(1200)
 await page.screenshot({path:out+'/settings-'+size.width+'.png',fullPage:true})
 const accounts=page.locator('#settings-body .set-row').filter({hasText:'Accounts'}).first()
 check('Accounts visible in settings '+size.width,await accounts.count()>0)
 if(await accounts.count()){await accounts.click();check('Account switcher opens '+size.width,await page.locator('.acc-card').isVisible());await page.evaluate(()=>ACCOUNTS.close())}
 let manage=page.locator('#settings-body .set-row').filter({hasText:/Server management|مدیریت سرور/}).first()
 check('Server management entry '+size.width,await manage.count()>0)
 if(await manage.count())await manage.click();else await page.evaluate(()=>{const b=document.getElementById('settings-body');b.innerHTML='';ServerAdmin.render(b)})
 await page.waitForTimeout(3000)
 await page.screenshot({path:out+'/admin-'+size.width+'.png',fullPage:true})
 const metrics=await page.evaluate(()=>{const h=document.getElementById('settings-body'),r=h.getBoundingClientRect();return {scroll:h.scrollWidth,width:h.clientWidth,rtl:document.documentElement.dir,foreign:[...h.querySelectorAll('.font-row,.emoji-pack-row,.sec-row')].length,inputs:[...h.querySelectorAll('.admin-field input')].map(i=>({w:i.getBoundingClientRect().width,x:i.getBoundingClientRect().x,r:i.getBoundingClientRect().right,bg:getComputedStyle(i).backgroundColor})),fa:/[\u0600-\u06ff]/.test(h.innerText)}})
 check('Admin does not overflow '+size.width,metrics.scroll<=metrics.width+2,JSON.stringify(metrics))
 check('No unrelated settings inserted '+size.width,metrics.foreign===0)
 check('Admin UI fully English '+size.width,!metrics.fa)
 check('Form input width remains usable '+size.width,metrics.inputs.every(i=>i.w>=160&&i.r<=size.width+2))
 check('No client runtime errors '+size.width,errors.length===0,JSON.stringify(errors))
 await context.close()
}
// Timed media: explicitly disable auto download and use a large original + tiny preview.
const chat=await api('chats',{peerId:viewer.user.id},admin.token)
const img=fs.readFileSync('/data/qa-original.png')
const upload=await fetch(base+'/api/v1/upload?name=qa-original.png',{method:'POST',headers:{Authorization:'Bearer '+admin.token,'Content-Type':'application/octet-stream'},body:img}).then(r=>r.json())
const preview='data:image/png;base64,'+fs.readFileSync('/data/qa-preview.png').toString('base64')
const sent=await api('messages',{chatId:chat.id,media:{kind:'image',url:upload.url,width:1200,height:800,once:true,ttl:3,blur:preview,name:'QA timed image'}},admin.token)
const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',isMobile:true,hasTouch:true})
await context.addInitScript(({token,id})=>{localStorage.setItem('token',token);localStorage.setItem('lastUser',id);localStorage.setItem('uiLang','en');sessionStorage.setItem('recNudge','1');}, {token:viewer.token,id:viewer.user.id})
const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded',timeout:20000}).catch(()=>{})
await page.waitForFunction(()=>window.TG19&&window.TimedMedia&&window.S&&S.me,{timeout:15000})
await page.evaluate(async cid=>{SET.autoDownload=false;saveSet();await openChat(cid)},chat.id)
await page.waitForSelector('.timed-media',{timeout:20000})
const blur=await page.locator('.timed-media img').first().evaluate(i=>getComputedStyle(i).filter)
check('Timed preview remains blurred',blur.includes('blur'))
await page.locator('.timed-media').first().click()
await page.waitForSelector('.tv-back.ready',{timeout:15000})
const dims=await page.locator('.tv-original').evaluate(i=>({w:i.naturalWidth,h:i.naturalHeight,rendered:i.getBoundingClientRect().width}))
check('Auto-download off still opens full-resolution image',dims.w===1200&&dims.h===800,JSON.stringify(dims))
await page.screenshot({path:out+'/timed-full-resolution.png'})
await page.waitForTimeout(800);await page.locator('.tv-x').click();await page.waitForTimeout(2700)
const history=await api('messages?chatId='+chat.id,undefined,viewer.token)
const stored=history.messages.find(m=>m.seq===(sent.seq||sent.message?.seq))
check('Timed media expires on server after viewer closed',!!stored?.burned,JSON.stringify(stored))
check('Expired viewer is removed without switching chats',await page.locator('.tv-back').count()===0)
check('Expired photo DOM is removed immediately',await page.locator('.timed-media').count()===0)
await page.screenshot({path:out+'/timed-expired.png'})
const sw=await page.evaluate(async()=>{await navigator.serviceWorker.ready;return {controlled:!!navigator.serviceWorker.controller,keys:await caches.keys(),build:document.querySelector('meta[name="app-build"]').content}})
check('PWA shell uses current build',sw.keys.includes('messenger-shell-'+sw.build),JSON.stringify(sw))
await context.close()
}catch(e){check('Test run completed',false,e.stack)}finally{await browser.close();if(server)server.kill();fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2));process.exit(results.some(r=>!r.ok)?1:0)}
