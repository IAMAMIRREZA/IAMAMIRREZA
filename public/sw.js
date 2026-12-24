/* Generated shell list. Update BUILD and every module together. */
const BUILD='14102'
const CACHE='messenger-shell-'+BUILD
const EMOJI='messenger-emoji-v1'
// MediaPipe runtime + model (sticker maker) are versioned by ?v=<mediapipe version>,
// so they live in their own cache that survives app updates.
const VENDOR='messenger-vendor-v1'
const SHELL=[
  "./qr-offline-14024.js?v=14102",
  "./upgrades-14024.js?v=14102",
  "./upgrades-14024.css?v=14102",
  "./",
  "./index.html",
  "./version.json",
  "./manifest.webmanifest",
  "./icon.svg",
  "./ghost.svg",
  "./sysbot.svg",
  "./app.js?v=14102",
  "./vault.js?v=14102",
  "./emoji.js?v=14102",
  "./tg10.js?v=14102",
  "./tg8.js?v=14102",
  "./tg19.js?v=14102",
  "./settings6.js?v=14102",
  "./tg9.js?v=14102",
  "./tg6.js?v=14102",
  "./style.css?v=14102",
  "./mobile.css?v=14102",
  "./tg19.css?v=14102",
  "./tg21.css?v=14102",
  "./tg22.css?v=14102",
  "./liquid.css?v=14102",
  "./final-ui.css?v=14102",
  "./fx15.css?v=14102",
  "./perf15.css?v=14102",
  "./pwa-update.js?v=14102",
  "./tapfix.js?v=14102",
  "./auth3.js?v=14102",
  "./themes.js?v=14102",
  "./tg24.js?v=14102",
  "./phone7.js?v=14102",
  "./applock.js?v=14102",
  "./filekit.js?v=14102",
  "./liquid.js?v=14102",
  "./morph-tabs.js?v=14102",
  "./groups9.js?v=14102",
  "./pip9.js?v=14102",
  "./timed-media.js?v=14102",
  "./r7.js?v=14102",
  "./i18n.js?v=14102",
  "./server-admin.js?v=14102",
  "./boot.js?v=14102",
  "./accounts.js?v=14102",
  "./fixes14.js?v=14102",
  "./perf15.js?v=14102",
  "./imessage-fx.js?v=14102",
  "./call7.js?v=14102",
  "./callg.js?v=14102",
  "./stickers7.js?v=14102",
  "./editor7.js?v=14102",
  "./vedit7.js?v=14102",
  "./tg11.js?v=14102",
  "./tg12.js?v=14102",
  "./emojiimg.js?v=14102",
  "./tg13.js?v=14102",
  "./tg14.js?v=14102",
  "./tg15.js?v=14102",
  "./tg16.js?v=14102",
  "./tg17.js?v=14102",
  "./tg18.js?v=14102",
  "./tg20.js?v=14102",
  "./tg21.js?v=14102",
  "./tg22.js?v=14102",
  "./tg23.js?v=14102",
  "./tg25.js?v=14102",
  "./recbar.js?v=14102",
  "./intro7.js?v=14102",
  "./e2e-core.js?v=14102",
  "./e2e-chat.js?v=14102",
  "./dynamic-island.js?v=14102",
  "./stories.js?v=14102",
  "./emoji-apple-map.json?v=14102",
  "./emoji-map.json?v=14102",
  "./chatlock.js?v=14102",
  "./v88.js?v=14102",
  "./v88.css?v=14102",
  "./webk.css?v=14102",
  "./webk.js?v=14102",
  "./backup88.js?v=14102",
  "./stickercut.js?v=14102",
  "./webk-pattern.svg",
  "./icon-192.png"
]
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE)
  await Promise.all(SHELL.map(async u=>{
    const r=await fetch(new Request(u,{cache:'reload'}))
    if(!r.ok)throw new Error('Incomplete app shell: '+u)
    await c.put(u,r)
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k!==CACHE&&k.startsWith('messenger-shell-'))await caches.delete(k)
  await self.clients.claim()
  for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))c.postMessage({t:'app-update',build:BUILD})
})()))
self.addEventListener('message',e=>{
  if(!e.data||e.data.t!=='purge-media')return
  e.waitUntil((async()=>{
    const paths=(e.data.urls||[]).map(u=>new URL(u,self.location.origin).pathname)
    for(const n of await caches.keys()){
      const c=await caches.open(n)
      for(const k of await c.keys())if(paths.includes(new URL(k.url).pathname))await c.delete(k)
    }
  })())
})
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url)
  if(req.method!=='GET'||u.origin!==self.location.origin)return
  // Never reuse an API response for a different signed-in account.
  if(u.pathname.startsWith('/api/')){
    e.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response(JSON.stringify({error:'Offline',offline:true}),{status:503,headers:{'Content-Type':'application/json'}})));return
  }
  // A low-res preview or expired private photo must never survive in SW cache.
  if(u.pathname.startsWith('/uploads/')){e.respondWith(fetch(req,{cache:'no-store'}));return}
  if(u.pathname==='/sw.js'||u.pathname==='/version.json'||u.pathname==='/manifest.webmanifest')return
  if(req.mode==='navigate'){
    e.respondWith((async()=>{const c=await caches.open(CACHE);try{const r=await fetch(req,{cache:'no-store'});if(r.ok)await c.put('./index.html',r.clone());return r}catch(_){return await c.match('./index.html')||Response.error()}})());return
  }
  if(u.searchParams.get('v')===BUILD){
    e.respondWith((async()=>{const c=await caches.open(CACHE),hit=await c.match(req);if(hit)return hit;const r=await fetch(req);if(r.ok)await c.put(req,r.clone());return r})());return
  }
  if(u.pathname.startsWith('/vendor/')){
    e.respondWith((async()=>{const c=await caches.open(VENDOR),hit=await c.match(req);if(hit)return hit;const r=await fetch(req);if(r.ok&&r.status===200)await c.put(req,r.clone());return r})());return
  }
  if(/^\/emoji(-apple)?\//.test(u.pathname)){
    e.respondWith((async()=>{const c=await caches.open(EMOJI),hit=await c.match(req);if(hit)return hit;const r=await fetch(req);if(r.ok)await c.put(req,r.clone());return r})());return
  }
  // network first; offline falls back to whatever the shell cached (icons, wallpaper pattern)
  e.respondWith(fetch(req,{cache:'no-cache'}).catch(async()=>(await caches.match(req,{ignoreSearch:true}))||Response.error()))
})

/* Locked chats (chatlock.js) publish only salted hashes of their ids to
   messenger-prefs/__mrx/locked.json: { v:2, lists:{ <owner>:{hsalt, ids[]} } }.
   A push for such a chat is shown as a generic notification without title,
   sender or text, and opens the app without jumping into the chat. */
function h53(str,seed){
  let h1=0xdeadbeef^(seed||0),h2=0x41c6ce57^(seed||0)
  for(let i=0,ch;i<str.length;i++){ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909)
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909)
  return (4294967296*(2097151&h2)+(h1>>>0)).toString(36)
}
async function lockedChat(chatId){
  if(!chatId)return false
  try{
    const c=await caches.open('messenger-prefs'),r=await c.match('./__mrx/locked.json')
    if(!r)return false
    const j=await r.json()
    const lists=j&&j.v===2&&j.lists&&typeof j.lists==='object'?Object.values(j.lists):(j&&j.hsalt?[j]:[])
    for(const l of lists){
      if(!l||!l.hsalt||!Array.isArray(l.ids)||!l.ids.length)continue
      if(l.ids.includes(h53(l.hsalt+':'+chatId)))return true
    }
  }catch(_){}
  return false
}
self.addEventListener('push', e => {
  let data = {}
  try { data = e.data ? e.data.json() : {} } catch {}
  const en = /^en/i.test(data.lang || '')
  e.waitUntil((async () => {
    const chatId = data.chatId ? String(data.chatId) : ''
    if (await lockedChat(chatId)) {
      return self.registration.showNotification(en ? 'Messenger' : 'پیام‌رسان', {
        body: en ? 'New message' : 'پیام جدید',
        icon: './icon.svg',
        badge: './icon.svg',
        tag: 'chat-locked',
        renotify: true,
        dir: en ? 'ltr' : 'rtl',
        lang: en ? 'en' : 'fa',
        data: { chatId: null, locked: true },
      })
    }
    const title = data.title || (en ? 'New message' : 'پیام جدید')
    return self.registration.showNotification(title, {
      body: data.body || '',
      icon: './icon.svg',
      badge: './icon.svg',
      dir: en ? 'ltr' : 'rtl',
      lang: en ? 'en' : 'fa',
      data: { chatId: chatId || null },
    })
  })())
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const chatId = (e.notification.data && e.notification.data.chatId) || ''
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if ('focus' in c) {
        if (chatId) { try { c.postMessage({ t: 'open-chat', chatId: chatId }) } catch (err) {} }
        return c.focus()
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(chatId ? './#chat=' + encodeURIComponent(chatId) : './')
    }
  }))
})
