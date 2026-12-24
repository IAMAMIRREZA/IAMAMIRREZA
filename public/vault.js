/*
 * =====================================================================
 *
 * =====================================================================
 */
(function (W) {
  'use strict'

  var DB_NAME = 'mrx-vault'
  var DB_VER = 1
  var PREF = 'vaultOff'
  var MAX_CHATS = 60
  var MAX_MSGS = 200

  var db = null
  var owner = ''
  var ready = null
  var offFlag = null

  function disabled () {
    if (offFlag === null) {
      try { offFlag = W.localStorage.getItem(PREF) === '1' } catch (e) { offFlag = false }
    }
    return offFlag
  }

  function setDisabled (on) {
    offFlag = !!on
    try {
      if (on) W.localStorage.setItem(PREF, '1')
      else W.localStorage.removeItem(PREF)
    } catch (e) {}
    if (on) return wipe()
    return Promise.resolve()
  }

  function open () {
    if (db) return Promise.resolve(db)
    if (!W.indexedDB) return Promise.reject(new Error('no idb'))
    return new Promise(function (res, rej) {
      var rq
      try { rq = W.indexedDB.open(DB_NAME, DB_VER) } catch (e) { rej(e); return }
      rq.onupgradeneeded = function () {
        var d = rq.result
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta')
        if (!d.objectStoreNames.contains('chats')) d.createObjectStore('chats')
        if (!d.objectStoreNames.contains('msgs')) d.createObjectStore('msgs')
      }
      rq.onsuccess = function () {
        db = rq.result
        db.onversionchange = function () { try { db.close() } catch (e) {} db = null }
        res(db)
      }
      rq.onerror = function () { rej(rq.error || new Error('idb open failed')) }
    })
  }

  function tx (names, mode) {
    return open().then(function (d) { return d.transaction(names, mode) })
  }

  function get (store, key) {
    return tx([store], 'readonly').then(function (t) {
      return new Promise(function (res) {
        var rq = t.objectStore(store).get(key)
        rq.onsuccess = function () { res(rq.result) }
        rq.onerror = function () { res(undefined) }
      })
    })
  }

  function put (store, key, val) {
    return tx([store], 'readwrite').then(function (t) {
      return new Promise(function (res) {
        try { t.objectStore(store).put(val, key) } catch (e) {}
        t.oncomplete = function () { res(true) }
        t.onerror = function () { res(false) }
        t.onabort = function () { res(false) }
      })
    })
  }

  function del (store, key) {
    return tx([store], 'readwrite').then(function (t) {
      return new Promise(function (res) {
        try { t.objectStore(store).delete(key) } catch (e) {}
        t.oncomplete = function () { res(true) }
        t.onerror = function () { res(false) }
      })
    })
  }

  function clearAll () {
    return tx(['meta', 'chats', 'msgs'], 'readwrite').then(function (t) {
      return new Promise(function (res) {
        try {
          t.objectStore('meta').clear()
          t.objectStore('chats').clear()
          t.objectStore('msgs').clear()
        } catch (e) {}
        t.oncomplete = function () { res(true) }
        t.onerror = function () { res(false) }
      })
    }).catch(function () { return false })
  }

  function bind (userId, server) {
    var who = String(userId || '') + '@' + String(server || W.location.origin || '')
    if (ready && owner === who) return ready
    owner = who
    if (disabled()) { ready = Promise.resolve(false); return ready }
    ready = open().then(function () {
      return get('meta', 'owner')
    }).then(function (prev) {
      if (prev === who) return true
      return clearAll().then(function () { return wipeFiles() }).then(function () { return put('meta', 'owner', who) })
    }).then(function () { return true }).catch(function () { return false })
    return ready
  }

  function guard () {
    if (disabled()) return Promise.reject(new Error('vault off'))
    if (!ready) return Promise.reject(new Error('vault not bound'))
    return ready.then(function (ok) {
      if (!ok) throw new Error('vault unavailable')
      return true
    })
  }

  /* ---------- Chats ---------- */

  function saveChats (list) {
    if (!Array.isArray(list) || !list.length) return Promise.resolve(false)
    return guard().then(function () {
      var slim = list.slice(0, MAX_CHATS).map(stripChat)
      return put('chats', 'list', { at: Date.now(), list: slim })
    }).catch(function () { return false })
  }

  function loadChats () {
    return guard().then(function () {
      return get('chats', 'list')
    }).then(function (rec) {
      if (!rec || !Array.isArray(rec.list)) return null
      return rec.list
    }).catch(function () { return null })
  }

  function stripChat (c) {
    var o = {}
    for (var k in c) {
      if (!Object.prototype.hasOwnProperty.call(c, k)) continue
      if (k === 'onlineCount' || k === 'typing') continue
      o[k] = c[k]
    }
    if (o.peer && typeof o.peer === 'object') {
      var p = {}
      for (var j in o.peer) {
        if (!Object.prototype.hasOwnProperty.call(o.peer, j)) continue
        if (j === 'online') continue
        p[j] = o.peer[j]
      }
      o.peer = p
    }
    return o
  }


  function saveMsgs (chatId, list) {
    if (!chatId || !Array.isArray(list)) return Promise.resolve(false)
    return guard().then(function () {
      var c=chatOf(chatId),kind=(c&&c.type)||'private',keep=filteredMsgs(chatId,list,kind)
      if(!keep.length)return del('msgs',String(chatId))
      return put('msgs',String(chatId),{at:Date.now(),kind:kind,list:keep}).then(function(ok){enforcePolicy();return ok})
    }).catch(function(){return false})
  }

  function loadMsgs (chatId) {
    if (!chatId) return Promise.resolve(null)
    return guard().then(function () {
      return get('msgs', String(chatId))
    }).then(function (rec) {
      if (!rec || !Array.isArray(rec.list) || !rec.list.length) return null
      var list=filteredMsgs(chatId,rec.list,rec.kind);if(list.length!==rec.list.length)saveMsgs(chatId,list)
      return list.length?list:null
    }).catch(function () { return null })
  }

  function dropMsgs (chatId) {
    if (!chatId) return Promise.resolve(false)
    return guard().then(function () { return del('msgs', String(chatId)) })
      .catch(function () { return false })
  }

  function prune (validIds) {
    if (!validIds || !validIds.length) return Promise.resolve(false)
    var keep = {}
    for (var i = 0; i < validIds.length; i++) keep[String(validIds[i])] = 1
    return guard().then(function () {
      return tx(['msgs'], 'readwrite')
    }).then(function (t) {
      return new Promise(function (res) {
        var st = t.objectStore('msgs')
        var rq = st.getAllKeys()
        rq.onsuccess = function () {
          var ks = rq.result || []
          for (var i = 0; i < ks.length; i++) {
            if (!keep[String(ks[i])]) { try { st.delete(ks[i]) } catch (e) {} }
          }
        }
        t.oncomplete = function () { res(true) }
        t.onerror = function () { res(false) }
      })
    }).catch(function () { return false })
  }


  function wipe () {
    ready = null
    owner = ''
    return clearAll().then(function(){return wipeFiles()}).then(function () {
      try {
        var kill = []
        for (var i = 0; i < W.localStorage.length; i++) {
          var k = W.localStorage.key(i)
          if (!k) continue
          if (k === 'chatsCache' || k.indexOf('tg19.cache.') === 0) kill.push(k)
        }
        for (var j = 0; j < kill.length; j++) W.localStorage.removeItem(kill[j])
      } catch (e) {}
      return true
    })
  }

  function size () {
    return guard().then(function () {
      if (W.navigator && W.navigator.storage && W.navigator.storage.estimate) {
        return W.navigator.storage.estimate().then(function (e) {
          return { bytes: e.usage || 0, quota: e.quota || 0 }
        })
      }
      return { bytes: 0, quota: 0 }
    }).catch(function () { return { bytes: 0, quota: 0 } })
  }


  var FILES = 'messenger-media-local-14024'
  // Managed cache policy. This measures stored transcript JSON and media bytes,
  // not origin-wide quota estimates, and never caches protected media.
  function policy() {
    var s;try{s=JSON.parse(W.localStorage.getItem('settings')||'{}')}catch(e){s={}}
    return Object.assign({maxMB:128,perChatMB:32,private:30,group:7,channel:3,saved:0},s.cachePolicy||{})
  }
  function chatOf(id){try{return W.S&&W.S.chats&&W.S.chats.get(id)}catch(e){return null}}
  function byteSize(value){return new Blob([JSON.stringify(value)]).size}
  function expiry(kind){var days=Math.max(0,Number(policy()[kind]));return days?Date.now()-days*86400000:0}
  function filteredMsgs(id,list,kind){
    var chat=chatOf(id);if(chat&&chat.secret)return []
    var cutoff=expiry(kind||(chat&&chat.type)||'private')
    return list.filter(function(m){return m&&!(m.pending&&m.tempId)&&!m.deleted&&!m.burned&&!(m.media&&(m.media.once||m.media.ttl))&&(!cutoff||!m.sentAt||m.sentAt>=cutoff)}).slice(-MAX_MSGS)
  }
  function msgRows(){return tx(['msgs'],'readonly').then(function(t){return new Promise(function(resolve,reject){var st=t.objectStore('msgs'),rows=[],r=st.openCursor();r.onsuccess=function(){var c=r.result;if(c){rows.push({key:String(c.key),value:c.value});c.continue()}else resolve(rows)};r.onerror=function(){reject(r.error)}})})}
  function canonical(url){try{return new URL(W.abs?W.abs(url):url,W.location.href).href}catch(e){return ''}}
  async function fileRows(){
    if(!W.caches)return []
    var c=await W.caches.open(FILES),ks=await c.keys(),out=[]
    for(var i=0;i<ks.length;i++){var r=await c.match(ks[i]);if(!r)continue;var size=Number(r.headers.get('x-mrx-size'));if(!size)size=(await r.clone().blob()).size;out.push({key:ks[i].url,chatId:r.headers.get('x-mrx-chat')||'',kind:r.headers.get('x-mrx-kind')||'private',owner:r.headers.get('x-mrx-owner')||'',at:Number(r.headers.get('x-mrx-at'))||0,bytes:size})}
    return out
  }
  async function dropFile(url){if(!W.caches)return false;var c=await W.caches.open(FILES);return c.delete(canonical(url))}
  var policyJob=null
  function enforcePolicy(){
    if(policyJob)return policyJob
    policyJob=guard().then(async function(){
      var who=owner,p=policy(),max=Math.max(1,Number(p.maxMB)||128)*1048576,per=Math.min(max,Math.max(1,Number(p.perChatMB)||32)*1048576)
      var rows=await msgRows(),files=await fileRows(),items=[]
      if(who!==owner)return false
      for(var i=0;i<rows.length;i++){var row=rows[i],rec=row.value||{},chat=chatOf(row.key),kind=(chat&&chat.type)||rec.kind||'private',list=filteredMsgs(row.key,rec.list||[],kind)
        while(list.length&&byteSize(list)>per)list.shift()
        if(!list.length){await del('msgs',row.key);continue}
        if(list.length!==(rec.list||[]).length)await put('msgs',row.key,{at:rec.at,kind:kind,list:list})
        items.push({type:'msg',key:row.key,chatId:row.key,at:rec.at||0,bytes:byteSize(list)})
      }
      for(var j=0;j<files.length;j++){var f=files[j],ch=chatOf(f.chatId),cut=expiry((ch&&ch.type)||f.kind)
        if(f.owner!==who||(ch&&ch.secret)||(cut&&f.at<cut)||f.bytes>per){await dropFile(f.key);continue}
        items.push(Object.assign({type:'file'},f))
      }
      items.sort(function(a,b){return a.at-b.at});var total=0,by={};items.forEach(function(x){total+=x.bytes;by[x.chatId]=(by[x.chatId]||0)+x.bytes})
      for(var k=0;k<items.length;k++){var it=items[k];if(total<=max&&by[it.chatId]<=per)continue;if(who!==owner)return false;if(it.type==='msg')await del('msgs',it.key);else await dropFile(it.key);total-=it.bytes;by[it.chatId]-=it.bytes}
      return true
    }).catch(function(){return false}).finally(function(){policyJob=null})
    return policyJob
  }
  async function cacheStats(){
    await guard();var rows=await msgRows(),files=await fileRows(),bytes=0,chats={}
    rows.forEach(function(r){bytes+=byteSize((r.value&&r.value.list)||[]);chats[r.key]=1});files.filter(function(f){return f.owner===owner}).forEach(function(f){bytes+=f.bytes;if(f.chatId)chats[f.chatId]=1})
    return {bytes:bytes,chats:Object.keys(chats).length,files:files.length}
  }
  async function clearChatCache(id){
    await dropMsgs(id);var rows=await fileRows();for(var i=0;i<rows.length;i++)if(rows[i].chatId===String(id))await dropFile(rows[i].key)
    return true
  }


  function persist () {
    try {
      if (W.navigator && W.navigator.storage && W.navigator.storage.persist) {
        return W.navigator.storage.persisted().then(function (has) {
          if (has) return true
          return W.navigator.storage.persist()
        }).catch(function () { return false })
      }
    } catch (e) {}
    return Promise.resolve(false)
  }

  async function hasFile(url) {
    if(!url||!W.caches)return false
    try { await guard();var c=await W.caches.open(FILES),r=await c.match(canonical(url));return !!(r&&r.headers.get('x-mrx-owner')===owner) }catch(e){return false}
  }

  async function keepFile (url, chatId) {
    if (!url || !W.caches) return false
    try {
      await guard();var who=owner,id=chatId||(W.S&&W.S.active),chat=chatOf(id),full=canonical(url)
      if(!id||!chat||chat.secret||!/^https?:/.test(full))return false
      var msgs=W.msgsOf?W.msgsOf(id):[]
      var source=msgs.find(function(m){return m.media&&canonical(m.media.url)===full})
      if(!source||source.deleted||source.burned||source.media.once||source.media.ttl)return false
      var cache=await W.caches.open(FILES),hit=await cache.match(full)
      if(hit&&hit.headers.get('x-mrx-owner')===who)return true
      var headers={},server=new URL(W.API_BASE||W.location.origin,W.location.href)
      if(new URL(full).origin===server.origin&&W.S&&W.S.token)headers.Authorization='Bearer '+W.S.token
      var res=await fetch(full,{headers:headers,cache:'no-store'});if(!res.ok||res.status!==200)return false
      var limit=Math.min(Number(policy().maxMB)||128,Number(policy().perChatMB)||32)*1048576
      if(Number(res.headers.get('content-length'))>limit)return false
      var blob=await res.blob();if(blob.size>limit||who!==owner||disabled())return false
      var safe=new Headers({'Content-Type':blob.type||'application/octet-stream','x-mrx-size':String(blob.size),'x-mrx-chat':String(id),'x-mrx-kind':chat.type||'private','x-mrx-owner':who,'x-mrx-at':String(Date.now())})
      await cache.put(full,new Response(blob,{status:200,headers:safe}));await enforcePolicy();return hasFile(full)
    } catch(e){return false}
  }

  async function fileUrl(url) {
    if(!url||!W.caches)return null
    try { await guard();await enforcePolicy();var c=await W.caches.open(FILES),r=await c.match(canonical(url));if(!r||r.headers.get('x-mrx-owner')!==owner)return null;return URL.createObjectURL(await r.blob()) }catch(e){return null}
  }

  function wipeFiles () {
    if (!W.caches) return Promise.resolve(false)
    return Promise.all([W.caches.delete(FILES),W.caches.delete('messenger-files-v1')]).then(function(){return true}).catch(function () { return false })
  }

  W.VAULT = {
    bind: bind,
    saveChats: saveChats,
    loadChats: loadChats,
    saveMsgs: saveMsgs,
    loadMsgs: loadMsgs,
    dropMsgs: dropMsgs,
    prune: prune,
    wipe: wipe,
    size: size,
    isOff: disabled,
    setOff: setDisabled,
    persist: persist,
    hasFile: hasFile,
    keepFile: keepFile,
    fileUrl: fileUrl,
    wipeFiles: wipeFiles,
    enforcePolicy: enforcePolicy,
    cacheStats: cacheStats,
    clearChatCache: clearChatCache,
    dropFile: dropFile
  }
})(window)
