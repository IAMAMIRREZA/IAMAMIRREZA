/* Feature tour: one shared morphing stage, with explicit localised copy. */
(function () {
  'use strict'
  const D = document, KEY = 'introSeen'
  const SLIDES = [
    { art:'planet', fa:['گفتگو، ساده و سریع','پیام‌ها، فایل‌ها و گفتگوهایت را در یک فضای آشنا کنار هم داشته باش.'], en:['Your chats, together','Keep messages, files and conversations together in one familiar place.'] },
    { art:'people', fa:['گروه‌ها و کانال‌ها','گفتگوها را با پوشه‌ها مرتب کن و از گروه‌ها و کانال‌ها باخبر بمان.'], en:['Groups and channels','Organize conversations with folders and keep up with groups and channels.'] },
    { art:'sticker', fa:['خودت را بیان کن','با ایموجی، واکنش، استیکر و افکت‌های پیام، گفتگو را شخصی‌تر کن.'], en:['Express yourself','Make conversations your own with emoji, reactions, stickers and message effects.'] },
    { art:'call', fa:['نزدیک‌تر صحبت کن','از تماس صوتی و تصویری و پیام صوتی در گفتگوها استفاده کن.'], en:['Stay connected','Use voice messages and audio or video calls in your conversations.'] },
    { art:'lock', fa:['کنترل در دستان تو','تنظیمات حریم خصوصی و قفل برنامه را متناسب با نیازت انتخاب کن.'], en:['You are in control','Choose the privacy and app-lock settings that work for you.'] },
    { art:'glass', fa:['نور در حرکت','با جلوه‌ای الهام‌گرفته از شیشه آشنا شو؛ نور و رنگ، در کنار محتوای گفتگو.'], en:['Light in motion','Meet a glass-inspired look, where light and color move alongside your conversations.'] }
  ]
  function art (kind) {
    const a = 'var(--accent)'
    const b = 'var(--accent-2)'
    if (kind === 'glass') {
      return '<svg viewBox="0 0 240 240" class="iv iv-glass" role="presentation">' +
        '<defs><linearGradient id="tour-beam" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#71e7ff"/><stop offset=".48" stop-color="#719bff"/><stop offset="1" stop-color="#d483fa"/></linearGradient>' +
        '<linearGradient id="tour-pane" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".44"/><stop offset=".48" stop-color="#9bdcff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".22"/></linearGradient>' +
        '<clipPath id="tour-lens"><rect x="48" y="38" width="144" height="164" rx="42"/></clipPath>' +
        '<filter id="tour-refract" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".025 .035" numOctaves="2" seed="5" result="wave"/><feDisplacementMap in="SourceGraphic" in2="wave" scale="13" xChannelSelector="R" yChannelSelector="G"/></filter></defs>' +
        '<g class="tour-glass-beams" fill="none" stroke="url(#tour-beam)" stroke-linecap="round"><path d="M-12 175C58 155 78 49 160 48S240 75 256 16" stroke-width="26" opacity=".75"/><path d="M-20 206C78 191 82 101 166 104S220 126 262 83" stroke-width="12" opacity=".5"/></g>' +
        '<g clip-path="url(#tour-lens)"><g filter="url(#tour-refract)" fill="none" stroke="url(#tour-beam)" stroke-linecap="round"><path d="M-6 170C64 150 84 44 166 43S246 70 262 11" stroke-width="28"/><path d="M-14 201C84 186 88 96 172 99S226 121 268 78" stroke-width="14" opacity=".8"/></g><rect x="48" y="38" width="144" height="164" rx="42" fill="url(#tour-pane)"/></g>' +
        '<rect x="48.5" y="38.5" width="143" height="163" rx="41.5" fill="none" stroke="#fff" stroke-opacity=".7"/><path d="M65 90Q65 55 104 55" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></svg>'
    }
    if (kind === 'planet') {
      return '<svg viewBox="0 0 200 200" class="iv iv-planet">' +
        '<circle class="p-glow" cx="100" cy="100" r="62" fill="' + a + '" opacity=".12"/>' +
        '<circle class="p-core" cx="100" cy="100" r="46" fill="' + a + '"/>' +
        '<path class="p-plane" d="M78 104l44-18-16 42-6-18z" fill="#fff"/>' +
        '<ellipse class="p-ring" cx="100" cy="100" rx="84" ry="28" fill="none" stroke="' + b + '" stroke-width="3" opacity=".6"/>' +
        '<circle class="p-dot" cx="184" cy="100" r="6" fill="' + b + '"/>' +
        '</svg>'
    }
    if (kind === 'rocket') {
      return '<svg viewBox="0 0 200 200" class="iv iv-rocket">' +
        '<g class="r-body">' +
        '<path d="M100 26c22 20 32 46 32 74l-14 22H82l-14-22c0-28 10-54 32-74z" fill="' + a + '"/>' +
        '<circle cx="100" cy="84" r="13" fill="#fff" opacity=".92"/>' +
        '<path d="M68 108l-18 20 18 2z" fill="' + b + '"/><path d="M132 108l18 20-18 2z" fill="' + b + '"/>' +
        '<path class="r-fire" d="M88 124h24l-12 40z" fill="#f0a63c"/>' +
        '</g>' +
        '<g class="r-stars" fill="' + b + '">' +
        '<circle cx="40" cy="52" r="3"/><circle cx="162" cy="64" r="4"/><circle cx="54" cy="148" r="3"/><circle cx="152" cy="140" r="3"/>' +
        '</g></svg>'
    }
    if (kind === 'lock') {
      return '<svg viewBox="0 0 200 200" class="iv iv-lock">' +
        '<path class="l-shield" d="M100 26l58 22v50c0 38-24 62-58 76-34-14-58-38-58-76V48z" fill="' + a + '" opacity=".18" stroke="' + a + '" stroke-width="4"/>' +
        '<path class="l-shackle" d="M82 96V80a18 18 0 0136 0v16" fill="none" stroke="' + b + '" stroke-width="8" stroke-linecap="round"/>' +
        '<rect class="l-box" x="72" y="96" width="56" height="44" rx="10" fill="' + a + '"/>' +
        '<circle class="l-key" cx="100" cy="116" r="6" fill="#fff"/>' +
        '</svg>'
    }
    if (kind === 'people') {
      return '<svg viewBox="0 0 200 200" class="iv iv-people">' +
        '<g class="pp p1"><circle cx="64" cy="84" r="20" fill="' + a + '"/><path d="M32 138c0-18 14-28 32-28s32 10 32 28z" fill="' + a + '" opacity=".7"/></g>' +
        '<g class="pp p2"><circle cx="136" cy="84" r="20" fill="' + b + '"/><path d="M104 138c0-18 14-28 32-28s32 10 32 28z" fill="' + b + '" opacity=".7"/></g>' +
        '<g class="pp p3"><circle cx="100" cy="56" r="16" fill="' + a + '" opacity=".85"/></g>' +
        '</svg>'
    }
    if (kind === 'sticker') {
      return '<svg viewBox="0 0 200 200" class="iv iv-sticker">' +
        '<g class="s-card s-c1"><rect x="36" y="52" width="62" height="62" rx="14" fill="' + a + '"/></g>' +
        '<g class="s-card s-c2"><rect x="104" y="52" width="62" height="62" rx="14" fill="' + b + '"/></g>' +
        '<g class="s-card s-c3"><rect x="70" y="118" width="62" height="46" rx="14" fill="' + a + '" opacity=".65"/></g>' +
        '</svg>'
    }
    return '<svg viewBox="0 0 200 200" class="iv iv-call">' +
      '<circle class="c-w c-w1" cx="100" cy="100" r="44" fill="none" stroke="' + b + '" stroke-width="3"/>' +
      '<circle class="c-w c-w2" cx="100" cy="100" r="64" fill="none" stroke="' + b + '" stroke-width="3"/>' +
      '<circle cx="100" cy="100" r="34" fill="' + a + '"/>' +
      '<path class="c-h" d="M88 88c0 16 8 24 24 24l6-8-10-6-4 4c-6-2-10-6-12-12l4-4-6-10z" fill="#fff"/>' +
      '</svg>'
  }

  let root = null, idx = 0, closing = false
  function lang () { try { return window.I18N && I18N.lang() === 'en' ? 'en' : 'fa' } catch (_) { return 'fa' } }
  function label (fa, en) { return lang() === 'en' ? en : fa }
  function update (animate) {
    if (!root) return
    const slide = SLIDES[idx], copy = slide[lang()]
    root.dir = lang() === 'en' ? 'ltr' : 'rtl'
    root.dataset.scene = slide.art
    root.setAttribute('aria-label', label('معرفی ویژگی‌ها','Feature tour'))
    root.querySelector('.intro-kicker').textContent = label('با مسنجر بیشتر آشنا شو','DISCOVER MESSENGER')
    const visual = root.querySelector('.intro-art')
    if (animate && visual.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('lite-mode') && !D.body.classList.contains('no-anim') && !D.body.classList.contains('power-saving')) {
      visual.animate([{opacity:.45,transform:'scale(.76) rotate(-8deg)'},{opacity:1,transform:'scale(1) rotate(0)'}], {duration:440,easing:'cubic-bezier(.2,.8,.2,1)'})
      root.querySelector('.intro-copy').animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}], {duration:300,easing:'ease-out'})
    }
    visual.innerHTML = art(slide.art)
    root.querySelector('.intro-title').textContent = copy[0]
    root.querySelector('.intro-text').textContent = copy[1]
    root.querySelector('.intro-skip2').textContent = label('رد کردن','Skip')
    root.querySelector('.intro-next').textContent = idx === SLIDES.length - 1 ? label('شروع کنید','Start messaging') : label('بعدی','Next')
    root.querySelector('.intro-prev').textContent = label('قبلی','Back')
    root.querySelector('.intro-prev').disabled = idx === 0
    root.querySelector('.intro-step').textContent = (idx + 1) + ' / ' + SLIDES.length
    root.querySelectorAll('.intro-dot').forEach((d,i)=>{d.classList.toggle('on',i===idx);d.setAttribute('aria-label',SLIDES[i][lang()][0]);d.setAttribute('aria-current',i===idx?'step':'false')})
    root.querySelectorAll('.il').forEach(b=>{const on=b.dataset.lang===lang();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))})
  }
  function go (i) { if (!root) return; if (i >= SLIDES.length) return finish(); if (i < 0 || i === idx) return; idx=i; update(true) }
  function key (e) { if (!root) return; if (e.key === 'Escape') finish(); else if (e.key === 'ArrowRight') go(idx+(lang()==='en'?1:-1)); else if(e.key==='ArrowLeft') go(idx+(lang()==='en'?-1:1)) }
  function build () {
    root=D.createElement('section'); root.id='intro'; root.className='intro intro-modern'; root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true'); root.setAttribute('aria-label',label('معرفی ویژگی‌ها','Feature tour'))
    root.innerHTML='<div class="intro-sky" aria-hidden="true"><i class="isk isk-a"></i><i class="isk isk-b"></i></div><div class="intro-top"><button type="button" class="intro-skip2"></button><div class="intro-lang"><button type="button" class="il" data-lang="fa">FA</button><button type="button" class="il" data-lang="en">EN</button></div></div><div class="intro-stage"><div class="intro-halo"><span class="intro-orbit intro-orbit-a" aria-hidden="true"></span><span class="intro-orbit intro-orbit-b" aria-hidden="true"></span><div class="intro-art" aria-hidden="true"></div><span class="intro-spark intro-spark-a" aria-hidden="true"></span><span class="intro-spark intro-spark-b" aria-hidden="true"></span></div><div class="intro-copy" aria-live="polite"><div class="intro-kicker"></div><h2 class="intro-title"></h2><p class="intro-text"></p></div></div><div class="intro-step"></div><div class="intro-dots"></div><div class="intro-acts"><button type="button" class="btn intro-next"></button><button type="button" class="intro-prev"></button></div>'
    D.body.appendChild(root)
    const dots=root.querySelector('.intro-dots'); SLIDES.forEach((_,i)=>{const b=D.createElement('button');b.type='button';b.className='intro-dot';b.onclick=()=>go(i);dots.appendChild(b)})
    root.querySelector('.intro-next').onclick=()=>go(idx+1)
    root.querySelector('.intro-prev').onclick=()=>go(idx-1)
    root.querySelector('.intro-skip2').onclick=finish
    root.querySelectorAll('.il').forEach(b=>b.onclick=()=>{if(window.I18N && I18N.setLang) I18N.setLang(b.dataset.lang); update(false)})
    let start=null; const stage=root.querySelector('.intro-stage')
    stage.addEventListener('touchstart',e=>{start={x:e.touches[0].clientX,y:e.touches[0].clientY}}, {passive:true})
    stage.addEventListener('touchend',e=>{if(!start)return;let dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;start=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))go(idx+(lang()==='en'?(dx<0?1:-1):(dx>0?1:-1)))},{passive:true})
    D.addEventListener('keydown',key); update(false)
  }
  function finish () {
    if (!root || closing) return
    try { localStorage.setItem(KEY,'1') } catch (_) {}
    closing=true; const el=root; root=null; D.removeEventListener('keydown',key); el.classList.add('out')
    setTimeout(()=>{el.remove();closing=false;const a=D.getElementById('auth');if(a)a.classList.add('reveal')},320)
  }
  function show (force) {
    if (root || closing) return
    let seen=false;try{seen=localStorage.getItem(KEY)==='1'}catch(_){}
    if(seen&&!force)return
    idx=0;build()
    if(force) ['settings','drawer-wrap','overlay'].forEach(id=>{const el=D.getElementById(id);if(el)el.classList.add('hidden')})
  }
  window.INTRO7={show,finish,slides:SLIDES}
  // app.js executes earlier. Start only after the tour module exists.
  let hasToken=false; try { hasToken=!!localStorage.getItem('token') } catch (_) {}
  if (!hasToken) show(false)
})()
