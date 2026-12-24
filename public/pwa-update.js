/* Installed-PWA updates without signing out, clearing drafts or secret keys. */
(function(W,D){
  if(!('serviceWorker' in navigator)||location.protocol==='file:')return
  var reg=null,checking=false,reloading=false
  var meta=D.querySelector('meta[name="app-build"]')
  var build=meta?meta.content:''
  function text(fa,en){return W.I18N&&W.I18N.lang()==='en'?en:fa}
  function offer(){
    if(D.getElementById('app-update-notice'))return
    var box=D.createElement('div');box.id='app-update-notice';box.setAttribute('role','status')
    var label=D.createElement('span');label.textContent=text('نسخهٔ تازه آماده است','An update is ready')
    var b=D.createElement('button');b.type='button';b.textContent=text('به‌روزرسانی','Update')
    b.onclick=function(){
      if(reloading)return;reloading=true
      // Preserve whatever is still in the composer before reloading.
      try{var s=W.S,i=D.getElementById('input');if(s&&s.active&&i&&i.value&&typeof W.saveDraft==='function')W.saveDraft()}catch(e){}
      location.reload()
    }
    box.append(label,b);D.body.appendChild(box)
  }
  async function check(){
    if(checking||D.hidden||navigator.onLine===false)return
    checking=true
    try{
      if(reg)await reg.update()
      var r=await fetch('version.json?check='+Date.now(),{cache:'no-store'})
      if(!r.ok)return
      var v=await r.json()
      if(v.build&&String(v.build)!==build)offer()
    }catch(e){}finally{checking=false}
  }
  navigator.serviceWorker.addEventListener('message',function(e){if(e.data&&e.data.t==='app-update'&&String(e.data.build)!==build)offer()})
  W.addEventListener('load',async function(){
    try{reg=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});await check()}catch(e){}
  })
  D.addEventListener('visibilitychange',function(){if(!D.hidden)check()});W.addEventListener('online',check);W.addEventListener('pageshow',check)
  setInterval(check,120000)
  W.PWAUpdate={check:check,build:build}
})(window,document)
