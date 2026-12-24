/* One timed-media lifecycle for desktop, mobile web and installed PWA.
 * The viewer uses the original media URL, never a gated thumbnail. Server
 * deadlines survive closing the viewer, refreshes and suspended mobile tabs. */
(function(W,D){
  'use strict'
  var live=null, busy=false
  function T(s){return W.I18N?W.I18N.t(s):s}
  function scope(){var s=W.S;return 'timed-v2:'+(W.API_BASE||location.origin)+':'+(s&&s.me?s.me.id:'-')}
  function read(){try{return JSON.parse(localStorage.getItem(scope())||'{}')}catch(e){return {}}}
  function write(v){try{var ks=Object.keys(v);if(ks.length>1000)ks.sort(function(a,b){return (v[a].at||0)-(v[b].at||0)}).slice(0,ks.length-1000).forEach(function(k){delete v[k]});localStorage.setItem(scope(),JSON.stringify(v))}catch(e){}}
  function key(c,s){return c+':'+s}
  function get(c,s){return read()[key(c,s)]}
  function save(rec){var all=read();all[key(rec.chatId,rec.seq)]=rec;write(all)}
  function wipeCaches(url){
    if(!url)return
    try{if(navigator.serviceWorker&&navigator.serviceWorker.controller)navigator.serviceWorker.controller.postMessage({t:'purge-media',urls:[url]})}catch(e){}
    if(W.caches)caches.keys().then(function(names){return Promise.all(names.map(function(n){return caches.open(n).then(function(c){return c.keys().then(function(ks){return Promise.all(ks.filter(function(k){try{return new URL(k.url).pathname===new URL(url,location.href).pathname}catch(e){return false}}).map(function(k){return c.delete(k)}))})})}))}).catch(function(){})
  }
  function hideLocal(rec){
    try{
      if(typeof W.markBurned==='function')W.markBurned(rec.chatId,rec.seq)
    }catch(e){}
    if(live&&live.chatId===rec.chatId&&live.seq===rec.seq)live.close(false)
  }
  function consume(rec){
    if(!rec||!W.S||!W.S.token)return Promise.resolve()
    rec.burned=true;rec.pending=true;rec.at=Date.now();save(rec);hideLocal(rec);wipeCaches(rec.url)
    return W.api('messages/burn',{chatId:rec.chatId,seq:rec.seq}).then(function(r){
      if(!r||!r.burned)throw new Error('Expiry was not confirmed')
      rec.pending=false;save(rec)
    }).catch(function(){/* Kept durably for the next connection, never reset. */})
  }
  async function flush(){
    if(busy||!W.S||!W.S.me)return
    busy=true
    try{
      var all=read(),now=Date.now(),jobs=[]
      Object.keys(all).forEach(function(k){var r=all[k];if(r.burned)hideLocal(r);if(r.pending||(!r.burned&&r.expiresAt&&r.expiresAt<=now))jobs.push(r)})
      for(var i=0;i<Math.min(jobs.length,8);i++)await consume(jobs[i])
    }finally{busy=false}
  }
  async function open(box){
    if(!box||box.dataset.tvOpen==='1')return
    var wrap=box.closest('[data-seq]'),seq=Number(wrap&&wrap.dataset.seq||0),chatId=W.S&&W.S.active
    var raw=(W.msgsOf(chatId)||[]).find(function(m){return Number(m.seq)===seq})
    var mine=raw?raw.authorId===W.S.me.id:!!(wrap&&wrap.classList.contains('out'))
    var md=box.__timedMedia||(raw&&raw.media)
    if(!chatId||!seq||!md||!md.url)return
    var old=get(chatId,seq)
    if(!mine&&old&&(old.burned||(old.expiresAt&&old.expiresAt<=Date.now()))){consume(old);return}
    if(live)live.close(true)
    box.dataset.tvOpen='1'
    var back=D.createElement('div');back.className='tv-back';back.setAttribute('role','dialog');back.setAttribute('aria-modal','true');back.setAttribute('aria-label',T('عکس تایمردار'))
    var shot=D.createElement(md.kind==='video'?'video':'img');shot.className='tv-original';shot.draggable=false;shot.style.visibility='hidden'
    if(shot.tagName==='VIDEO'){shot.playsInline=true;shot.controls=false;shot.setAttribute('controlslist','nodownload');shot.disablePictureInPicture=true}
    var count=D.createElement('div');count.className='tv-count';count.textContent=T('در حال بارگذاری…')
    var bar=D.createElement('div');bar.className='tv-bar';var fill=D.createElement('div');fill.className='tv-fill';bar.appendChild(fill)
    var x=D.createElement('button');x.type='button';x.className='tv-x';x.textContent='✕';x.setAttribute('aria-label',T('بستن'))
    var note=D.createElement('div');note.className='tv-note';note.textContent=T('پنجره را رها کردید؛ تصویر پنهان شد')
    back.append(shot,bar,count,x,note);D.body.appendChild(back)
    var objectURL='',timer=0,closed=false,started=false,record=null,ctl=new AbortController()
    var ttl=Math.max(0,Number(md.ttl||box.dataset.ttl||0))
    var hide=function(){back.classList.add('hidden')},show=function(){if(!D.hidden)back.classList.remove('hidden')}
    var visibility=function(){if(D.hidden)hide();else{show();tick()}}
    var stop=function(e){e.preventDefault();e.stopPropagation()}
    var esc=function(e){if(e.key==='Escape'){stop(e);close(true)}}
    function close(userClose){
      if(closed)return;closed=true;ctl.abort();clearInterval(timer)
      W.removeEventListener('blur',hide);W.removeEventListener('focus',show);D.removeEventListener('visibilitychange',visibility);D.removeEventListener('keydown',esc,true)
      if(shot.tagName==='VIDEO')shot.pause()
      shot.removeAttribute('src');if(objectURL)URL.revokeObjectURL(objectURL)
      back.remove();box.dataset.tvOpen='0';if(live&&live.seq===seq&&live.chatId===chatId)live=null
      // Timed media keeps running while closed; view-once burns on dismissal.
      if(userClose&&started&&!mine&&ttl===0&&record)consume(record)
    }
    function tick(){
      if(!record||closed)return
      var left=Math.max(0,record.expiresAt-Date.now())
      if(left<=0){close(false);consume(record);return}
      if(ttl>0){count.textContent=(W.numLabel?W.numLabel(Math.ceil(left/1000)):String(Math.ceil(left/1000)))+' '+T('ثانیه');fill.style.width=Math.min(100,left/(ttl*10))+'%'}
    }
    live={chatId:chatId,seq:seq,close:close};x.onclick=function(){close(true)}
    back.addEventListener('contextmenu',stop);back.addEventListener('dragstart',stop);back.addEventListener('copy',stop)
    D.addEventListener('keydown',esc,true);D.addEventListener('visibilitychange',visibility);W.addEventListener('blur',hide);W.addEventListener('focus',show)
    try{
      var full=W.abs?W.abs(md.url):md.url
      var headers={};if(!/^blob:|^data:/i.test(full)&&W.S.token)headers.Authorization='Bearer '+W.S.token
      var timeout=setTimeout(function(){ctl.abort()},45000)
      var response=await fetch(full,{headers:headers,cache:'no-store',signal:ctl.signal})
      if(!response.ok){if(response.status===410&&!mine){record={chatId:chatId,seq:seq,url:md.url,burned:true,pending:false,at:Date.now()};save(record);hideLocal(record)}throw new Error(T('رسانهٔ این پیام باز نشد'))}
      var blob=await response.blob();clearTimeout(timeout)
      objectURL=URL.createObjectURL(blob)
      await new Promise(function(resolve,reject){shot.onload=resolve;shot.onloadeddata=resolve;shot.onerror=function(){reject(new Error(T('رسانهٔ این پیام باز نشد')))};shot.src=objectURL})
      if(closed)return
      // Wait for original bytes AND decoding, not a low-resolution placeholder.
      if(!mine){
        var r=await W.api('messages/open',{chatId:chatId,seq:seq})
        if(r&&r.burned){record={chatId:chatId,seq:seq,url:md.url,burned:true,pending:false,at:Date.now()};save(record);hideLocal(record);close(false);return}
        if(!r||!r.expiresAt)throw new Error(T('تأیید زمان‌سنج از سرور دریافت نشد'))
        record={chatId:chatId,seq:seq,url:md.url,expiresAt:Date.now()+Math.max(0,r.expiresAt-(r.serverTime||Date.now())),burned:false,pending:false,at:Date.now()};save(record)
      }
      started=true;shot.style.visibility='';back.classList.add('ready')
      if(mine){bar.style.display='none';count.textContent=T('عکس خودتان')}
      else if(ttl===0){bar.style.display='none';count.textContent=T('یک‌بار')}
      if(shot.tagName==='VIDEO')shot.play().catch(function(){})
      tick();if(!mine)timer=setInterval(tick,100)
    }catch(e){
      if(closed)return
      shot.style.visibility='hidden';bar.style.display='none';count.textContent=(e&&e.name==='AbortError')?T('مهلت اتصال تمام شد'):(e.message||T('رسانهٔ این پیام باز نشد'))
      var retry=D.createElement('button');retry.className='tv-retry btn';retry.textContent=T('تلاش دوباره');retry.onclick=function(){close(false);open(box)};back.appendChild(retry)
    }
  }
  W.TimedMedia={open:open,flush:flush,consume:consume,expired:function(c,s){var r=get(c,s);return !!(r&&(r.burned||(r.expiresAt&&r.expiresAt<=Date.now())))}}
  W.addEventListener('online',flush);D.addEventListener('visibilitychange',function(){if(!D.hidden)flush()});W.addEventListener('pageshow',flush)
  // Short timer is intentionally not paused by the optional UI-decorator loader.
  setInterval(function(){var all=read();Object.keys(all).forEach(function(k){var r=all[k];if(!r.burned&&r.expiresAt&&r.expiresAt<=Date.now()){r.burned=true;r.pending=true;save(r);hideLocal(r)}})},500)
  setInterval(flush,5000)
})(window,document)
