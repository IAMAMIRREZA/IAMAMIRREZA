/* =====================================================================
   v88.js — v14.0.88
   One layer for the 14.0.88 message features (web + PWA):
   • iMessage tapbacks: tapping a message lifts it above a dimmed chat,
     quick reactions float over it, the menu sits under it; reactions
     become a small badge on the bubble's corner.
   • Full link previews (cards pushed by the server as `msg.preview`) and a
     dismissible preview bar over the composer ("noPreview").
   • In-bubble translation with an original/translation toggle.
   • Keyword effects ("تولدت مبارک", "congrats", "happy new year" …).
   • Lazy entry points for the photo→sticker maker and encrypted backup.
   Plain ES2017, no body-wide observers, nothing runs per frame.
   ===================================================================== */
(function () {
  'use strict'
  var W = window
  var D = document
  if (W.V88) return
  var V = W.V88 = {}
  var BUILD = (function () { try { var m = D.querySelector('meta[name="app-build"]'); return (m && m.content) || '14089' } catch (e) { return '14089' } })()

  function en () { try { return !!(W.I18N && I18N.lang && I18N.lang() === 'en') } catch (e) { return false } }
  function T (fa, e) { return en() ? e : fa }
  function el (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
  function ic (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 20) : '' }
  function say (t) { try { if (typeof W.toast === 'function') W.toast(t) } catch (e) {} }
  function N (n) { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) }
  function SETv (k, d) { try { var v = W.SET ? W.SET[k] : undefined; return v === undefined ? d : v } catch (e) { return d } }
  function SETput (k, v) { try { W.SET[k] = v; if (typeof W.saveSet === 'function') W.saveSet() } catch (e) {} }
  function S () { return W.S || {} }
  function chatOf (id) { try { return S().chats.get(id || S().active) || null } catch (e) { return null } }
  function meId () { try { return (S().me && S().me.id) || '' } catch (e) { return '' } }
  function msgs (id) { try { return typeof W.msgsOf === 'function' ? W.msgsOf(id) : (S().msgs.get(id) || []) } catch (e) { return [] } }
  function lowFx () {
    var b = D.body
    try {
      if (W.__liteMode) return true
      if (b && (b.classList.contains('tier-low') || b.classList.contains('no-anim'))) return true
      if (D.documentElement.getAttribute('data-glass-tier') === 'low') return true
      if (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
    } catch (e) {}
    return false
  }
  V.lowFx = lowFx
  function rerender (chatId) { try { if (!chatId || S().active === chatId) W.renderMessages() } catch (e) {} }
  function emojiNode (k, size) {
    var s = el('span', 'v88-em')
    try { if (W.EMOJIIMG && EMOJIIMG.imgFor) { var im = EMOJIIMG.imgFor(k); if (im) { s.appendChild(im); return s } } } catch (e) {}
    try { var svg = typeof W.reactIcon === 'function' ? W.reactIcon(k, size || 18) : null; if (svg) { s.classList.add('ic'); s.innerHTML = svg; return s } } catch (e) {}
    s.textContent = k
    return s
  }
  function loadScript (name) {
    return new Promise(function (resolve, reject) {
      var s = D.createElement('script')
      s.src = name + '?v=' + encodeURIComponent(BUILD)
      s.onload = function () { resolve() }
      s.onerror = function () { s.remove(); reject(new Error(T('بارگیری ماژول ناموفق بود؛ اتصال را بررسی کنید', 'Could not load the module — check your connection'))) }
      D.head.appendChild(s)
    })
  }
  var LOADING = {}
  function need (name, globalName) {
    if (W[globalName]) return Promise.resolve(W[globalName])
    if (!LOADING[name]) {
      LOADING[name] = loadScript(name).then(function () {
        if (!W[globalName]) throw new Error('module')
        return W[globalName]
      }, function (e) { LOADING[name] = null; throw e })
    }
    return LOADING[name]
  }
  V.need = need

  /* -------------------------------------------------------------- icons */
  var NEW_ICONS = {
    unlock: '<rect x="4.6" y="10.4" width="14.8" height="9.6" rx="2.4"/><path d="M8 10.4V7.6a4 4 0 0 1 7.7-1.6"/>',
    translate: '<path d="M3.5 5.5h9M8 3.5v2M5.6 5.5c.7 3.1 2.6 5.6 5.4 7M10.4 5.5c-.8 3.3-3 6.1-6.4 7.6"/><path d="M12.5 20.5l4-9.5 4 9.5M13.9 17.2h5.2"/>',
    brush: '<path d="M19.6 3.6l.8.8a1.6 1.6 0 0 1 0 2.3l-7.6 7.6-3.1-3.1 7.6-7.6a1.6 1.6 0 0 1 2.3 0z"/><path d="M9.6 11.3c-2.3-.4-4.2 1-4.6 3.4-.2 1.6-.9 2.6-2.4 3.1 3.6 1.5 7.8.5 8.6-2.9.3-1.3-.2-2.6-1.6-3.6z"/>',
    undo: '<path d="M8.5 5L4.5 9l4 4"/><path d="M5 9h9.2a5.3 5.3 0 0 1 0 10.6H11"/>',
    redo: '<path d="M15.5 5l4 4-4 4"/><path d="M19 9H9.8a5.3 5.3 0 0 0 0 10.6H13"/>',
    upload: '<path d="M12 16V4.8M7.5 9L12 4.5 16.5 9M5 19.5h14"/>',
    eyeOff: '<path d="M3.5 3.5l17 17"/><path d="M10.4 6.1A9.8 9.8 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.1 3.7M6.5 6.8A16.4 16.4 0 0 0 2 12s3.6 6 10 6a9.6 9.6 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    sparkles: '<path d="M11 3.5l1.8 4.9 4.9 1.8-4.9 1.8L11 16.9l-1.8-4.9-4.9-1.8 4.9-1.8z"/><path d="M18.4 14.6l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/>',
    cloudUp: '<path d="M7.2 18.5h-.6a4.1 4.1 0 0 1-.7-8.1 6.1 6.1 0 0 1 11.7-1.6 4.6 4.6 0 0 1-.1 9.7h-.6"/><path d="M12 20v-7.5M9 15.4l3-3 3 3"/>',
    restore: '<path d="M3.6 12a8.4 8.4 0 1 0 2.5-6"/><path d="M3.6 4.3v4.1h4.1"/><path d="M12 8v4.4l3 1.8"/>',
    scissors: '<circle cx="6.3" cy="6.5" r="2.6"/><circle cx="6.3" cy="17.5" r="2.6"/><path d="M8.5 8.1L20 18.2M8.5 15.9L20 5.8"/>',
    wand: '<path d="M4 20L15.2 8.8"/><path d="M14.5 3.8v2.4M19.8 9.2h-2.4M18.3 5.2l-1.6 1.6M10 5.2l1.2 1.2M18.6 13.4l-1.2-1.2"/>',
    outline: '<circle cx="12" cy="12" r="8.4" stroke-dasharray="2.4 2.6"/><circle cx="12" cy="12" r="4.6"/>',
    target: '<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    shieldCheck: '<path d="M12 3.2l7 2.8v5.3c0 4.3-2.9 7.7-7 9.5-4.1-1.8-7-5.2-7-9.5V6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19.5h1.5M19.5 14v1.5"/>',
    channel: '<path d="M4 10.2v3.6a1 1 0 0 0 1 1h2.2l5.3 3.6V5.6L7.2 9.2H5a1 1 0 0 0-1 1z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10"/>',
    groupCall: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M17 5.5c1.4 1.4 1.4 4.6 0 6M19.6 3.5c2.5 2.5 2.5 8.1 0 10.6"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.2-1.6-1.2-2.7 0-.9.7-1.6 1.6-1.6h2.1a4.2 4.2 0 0 0 4.2-4.2c0-3.9-3.8-6.8-8.5-6.8z"/><circle cx="7.6" cy="11.6" r="1.1"/><circle cx="10.4" cy="7.6" r="1.1"/><circle cx="15" cy="8.2" r="1.1"/>'
  }
  function addIcons () {
    try { var I = W.ICONS; if (!I) return false; for (var k in NEW_ICONS) if (!I[k]) I[k] = NEW_ICONS[k]; return true } catch (e) { return false }
  }
  addIcons()
  V.addIcons = addIcons

  try {
    if (W.I18N && I18N.dict) {
      var DICT = {
        'بازگردانی از پشتیبان رمزدار': 'Restore an encrypted backup',
        'ساخت برچسب از عکس': 'Make a sticker from a photo',
        'ساخت برچسب': 'Make sticker',
        'قفل گفتگو': 'Lock chat',
        'برداشتن قفل گفتگو': 'Unlock chat'
      }
      for (var dk in DICT) if (!I18N.dict[dk]) I18N.dict[dk] = DICT[dk]
    }
  } catch (e) {}

  /* ---------------------------------------------------- server features */
  var CFG = { linkPreviews: true, translate: true, at: 0, known: false }
  function loadCfg () {
    if (CFG.at && Date.now() - CFG.at < 10 * 60e3) return Promise.resolve(CFG)
    if (typeof W.api !== 'function') return Promise.resolve(CFG)
    CFG.at = Date.now()
    return W.api('config').then(function (r) {
      if (r && typeof r === 'object') {
        CFG.linkPreviews = r.linkPreviews === true
        CFG.translate = r.translate === true
        CFG.known = true
      }
      return CFG
    }).catch(function () { CFG.at = 0; return CFG })
  }
  V.cfg = function () { return CFG }
  V.loadCfg = loadCfg

  /* ================================================== 1. keyword effects */
  function norm (s) {
    s = String(s || '').toLowerCase()
      .replace(/[\u200b-\u200f\u2066-\u2069\ufeff]/g, ' ')
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ۀة]/g, 'ه')
      .replace(/[أإآ]/g, 'ا').replace(/ؤ/g, 'و').replace(/\u0640/g, '')
      .replace(/[\u064b-\u065f\u0670]/g, '')
    try { s = s.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ') } catch (e) { s = s.replace(/[\s.,!?؟،؛:;"'()[\]{}<>«»\-_*~`|/\\@#$%^&+=]+/g, ' ') }
    s = s.replace(/(.)\1{2,}/g, '$1$1')
    return ' ' + s.replace(/\s+/g, ' ').trim() + ' '
  }
  var KW_RAW = [
    ['balloons', ['تولدت مبارک', 'تولدتون مبارک', 'تولد مبارک', 'تولدت مبارک باشه', 'happy birthday', 'happy bday', 'hbd',
      'عيد ميلاد سعيد', 'عید میلاد سعید', 'doğum günün kutlu olsun', 'iyi ki doğdun', 'alles gute zum geburtstag',
      'joyeux anniversaire', 'feliz cumpleaños', 'с днём рождения', 'с днем рождения']],
    ['fireworks', ['سال نو مبارک', 'سال نو مبارک باشه', 'نوروز مبارک', 'نوروزتون مبارک', 'عید نوروز مبارک', 'عید مبارک', 'عیدتون مبارک',
      'happy new year', 'سنة سعيدة', 'mutlu yıllar', 'frohes neues jahr', 'bonne année', 'feliz año nuevo', 'с новым годом']],
    ['aurora', ['یلدا مبارک', 'شب یلدا مبارک', 'یلداتون مبارک']],
    ['snow', ['merry christmas', 'کریسمس مبارک', 'happy holidays', 'frohe weihnachten', 'joyeux noël', 'feliz navidad', 'с рождеством']],
    ['love', ['دوستت دارم', 'عاشقتم', 'عاشقتونم', 'i love you', 'love you', 'love u', 'بحبك', 'أحبك', 'احبك',
      'seni seviyorum', 'ich liebe dich', 'je t aime', 'te quiero', 'te amo', 'я тебя люблю']],
    ['lasers', ['pew pew', 'پیو پیو', 'piu piu']],
    ['celebration', ['هورا', 'هوراا', 'yay', 'yaay', 'woohoo', 'woo hoo', 'hooray', 'hurray', 'یوهو']],
    ['confetti', ['تبریک', 'تبریک میگم', 'تبریک می گم', 'تبریک میگویم', 'تبریک عرض میکنم', 'مبارک باشه', 'مبارکه', 'مبارکت باشه',
      'congrats', 'congratulations', 'congratz', 'مبروك', 'tebrikler', 'glückwunsch', 'félicitations', 'felicidades', 'поздравляю']]
  ]
  var KW = KW_RAW.map(function (r) { return [r[0], r[1].map(norm)] })
  function kwDetect (text) {
    if (!text || text.length > 500) return ''
    var n = norm(text)
    if (n.length < 4) return ''
    for (var i = 0; i < KW.length; i++) { var ws = KW[i][1]; for (var j = 0; j < ws.length; j++) if (n.indexOf(ws[j]) !== -1) return KW[i][0] }
    return ''
  }
  function kwEffectFor (text, c) {
    if (SETv('fxKeywords', true) === false) return null
    var FX = W.iMessageFx
    if (!FX || typeof FX.makeEffect !== 'function') return null
    if (!c || c.secret || c.type === 'channel') return null
    var id = kwDetect(text)
    if (!id) return null
    var eff = FX.makeEffect('screen', id)
    eff.auto = true
    return eff
  }
  function kwHint (eff) {
    try { if (localStorage.getItem('v88.kwHint')) return; localStorage.setItem('v88.kwHint', '1') } catch (e) { return }
    var lb = ''
    try { lb = W.iMessageFx.effectLabel('screen', eff.style || eff.name, true) } catch (e) {}
    setTimeout(function () {
      say(T('✨ افکت «' + lb + '» خودکار اضافه شد — در تنظیمات ← ظاهر و گفتگوها خاموش می‌شود', '✨ “' + lb + '” was added automatically — turn it off in Settings → Appearance'))
    }, 1200)
  }
  V.kwDetect = kwDetect
  V.kwEffectFor = function (text, chatId) { return kwEffectFor(text, chatOf(chatId)) }
  V.kwHint = kwHint

  /* ===================================================== 2. link previews */
  var URL_RX = /(?:https?:\/\/|www\.)[^\s<>"'`«»]+/i
  function firstUrl (text) {
    var mm = String(text || '').match(URL_RX)
    if (!mm) return null
    var u = mm[0]
    for (;;) {
      var last = u.slice(-1)
      if (/[.,;:!?،؛…'"\]}>]/.test(last)) { u = u.slice(0, -1); continue }
      if (last === ')' && u.split('(').length <= u.split(')').length - 1) { u = u.slice(0, -1); continue }
      break
    }
    var raw = u
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u
    try {
      var x = new URL(u)
      if (!/^https?:$/.test(x.protocol) || !x.hostname || x.hostname.indexOf('.') === -1) return null
      return { raw: raw, url: x.toString().slice(0, 2000) }
    } catch (e) { return null }
  }
  function host (u) { try { return new URL(u).hostname.replace(/^www\./, '') } catch (e) { return '' } }
  function isVideoSite (u) { return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|aparat\.com)$/i.test(host(u)) }
  function cardsOn () { return SETv('linkCards', true) !== false }
  function buildCard (pv, m) {
    var href = pv.url || pv.src
    var lay = pv.image ? (pv.layout === 'large' ? 'large' : 'small') : 'text'
    var a = el('a', 'lp-card lp-' + lay)
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener noreferrer nofollow'
    a.draggable = false
    var body = el('div', 'lp-body')
    var site = pv.site || host(href)
    if (site) body.appendChild(el('div', 'lp-site', site))
    if (pv.title) body.appendChild(el('div', 'lp-title', pv.title))
    if (pv.desc) body.appendChild(el('div', 'lp-desc', pv.desc))
    if (!pv.title && !pv.desc) body.appendChild(el('div', 'lp-desc lp-url', href))
    body.setAttribute('dir', 'auto')
    a.appendChild(body)
    if (pv.image) {
      var box = el('div', 'lp-img')
      if (lay === 'large' && pv.iw && pv.ih) box.style.aspectRatio = String(Math.max(1.25, Math.min(2.4, pv.iw / pv.ih)).toFixed(3))
      var im = new Image()
      im.alt = ''
      im.loading = 'lazy'
      im.decoding = 'async'
      im.draggable = false
      im.onerror = function () { box.remove(); a.classList.remove('lp-large', 'lp-small'); a.classList.add('lp-text') }
      im.src = typeof W.abs === 'function' ? W.abs(pv.image) : pv.image
      box.appendChild(im)
      if (isVideoSite(href)) {
        var pl = el('span', 'lp-play')
        pl.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8.5 5.8v12.4L18.6 12z" fill="#fff"/></svg>'
        box.appendChild(pl)
      }
      a.appendChild(box)
    }
    var downAt = 0
    a.addEventListener('pointerdown', function () { downAt = Date.now() })
    a.addEventListener('click', function (e) {
      e.stopPropagation()
      if (S().sel) { e.preventDefault(); try { if (m && m.seq) W.toggleSel(m.seq) } catch (x) {} return }
      if (downAt && Date.now() - downAt > 430) e.preventDefault()
    })
    return a
  }
  function cardDecor (wrap, m) {
    if (!m || !m.preview || m.deleted || m.noPreview || !cardsOn()) return
    var pv = m.preview
    if (!pv || !(pv.url || pv.src)) return
    var b = wrap.querySelector('.bubble')
    if (!b || b.querySelector('.lp-card')) return
    var card = buildCard(pv, m)
    var t = b.querySelector(':scope > .text')
    var ref = t ? t.nextSibling : (b.querySelector(':scope > .reactions') || b.querySelector(':scope > .meta'))
    if (ref) b.insertBefore(card, ref)
    else b.appendChild(card)
    b.classList.add('has-lp')
    if (pv.layout === 'large' && pv.image) b.classList.add('has-lp-large')
    /* the rich card replaces the old host/path strip (tg8.js) */
    b.querySelectorAll(':scope > .lnk-card').forEach(function (x) { x.remove() })
  }
  function onPreview (d) {
    var arr = msgs(d.chatId)
    var seq = Number(d.seq)
    var m = null
    for (var i = arr.length - 1; i >= 0; i--) if (arr[i].seq === seq) { m = arr[i]; break }
    if (!m) return
    if (d.preview) { m.preview = d.preview; delete m.noPreview } else { delete m.preview; m.noPreview = true }
    try { if (typeof W.vaultSaveMsgs === 'function') W.vaultSaveMsgs(d.chatId) } catch (e) {}
    rerender(d.chatId)
  }

  var LP = { url: '', raw: '', pv: null, dismissed: '', dismissedRaw: '', timer: 0, n: 0, bar: null }
  var LPC = new Map()
  function lpBar () {
    if (LP.bar && LP.bar.isConnected) return LP.bar
    var comp = D.getElementById('composer')
    if (!comp || !comp.parentNode) return null
    var bar = el('div', 'reply-bar lp-bar hidden')
    bar.id = 'lp-bar'
    var icn = el('span', 'lp-bar-ic')
    icn.innerHTML = ic('link', 20)
    var body = el('div', 'reply-body lp-bar-body')
    body.append(el('div', 'lp-bar-title'), el('div', 'lp-bar-sub'))
    body.setAttribute('dir', 'auto')
    var th = el('div', 'lp-bar-thumb')
    var x = el('button', 'icon-btn lp-bar-x')
    x.type = 'button'
    x.innerHTML = ic('close', 20)
    x.addEventListener('click', function (e) {
      e.stopPropagation()
      LP.dismissed = LP.url
      LP.dismissedRaw = LP.raw
      hideBar()
      try { D.getElementById('input').focus({ preventScroll: true }) } catch (e2) {}
    })
    bar.append(icn, body, th, x)
    comp.parentNode.insertBefore(bar, comp)
    LP.bar = bar
    return bar
  }
  function hideBar () { if (LP.bar) LP.bar.classList.add('hidden') }
  function fillBar (pv, loading) {
    var bar = lpBar()
    if (!bar) return
    var x = bar.querySelector('.lp-bar-x')
    x.title = T('ارسال بدون پیش‌نمایش', 'Send without preview')
    x.setAttribute('aria-label', x.title)
    var t1 = bar.querySelector('.lp-bar-title')
    var t2 = bar.querySelector('.lp-bar-sub')
    var th = bar.querySelector('.lp-bar-thumb')
    bar.classList.toggle('loading', !!loading)
    th.innerHTML = ''
    if (loading) { t1.textContent = T('در حال دریافت پیش‌نمایش…', 'Loading preview…'); t2.textContent = host(LP.url); th.style.display = 'none'; return }
    t1.textContent = pv.title || pv.site || host(pv.url || pv.src)
    t2.textContent = pv.desc || pv.site || host(pv.url || pv.src)
    t1.dir = 'auto'
    t2.dir = 'auto'
    if (pv.image) {
      var im = new Image()
      im.alt = ''
      im.decoding = 'async'
      im.onerror = function () { th.style.display = 'none' }
      im.src = typeof W.abs === 'function' ? W.abs(pv.image) : pv.image
      th.appendChild(im)
      th.style.display = ''
    } else th.style.display = 'none'
  }
  function showBar () { var b = lpBar(); if (b) b.classList.remove('hidden') }
  function lpReset () { clearTimeout(LP.timer); LP.n++; LP.url = ''; LP.raw = ''; LP.pv = null; LP.dismissed = ''; LP.dismissedRaw = ''; hideBar() }
  function lpScan () {
    clearTimeout(LP.timer)
    var inp = D.getElementById('input')
    if (!inp) return
    var c = chatOf()
    if (!c || c.secret || SETv('lpComposer', true) === false || !CFG.linkPreviews || S().editSeq) { hideBar(); return }
    var f = firstUrl(inp.value)
    if (!f) { if (LP.url || LP.dismissed) lpReset(); return }
    if (f.url === LP.dismissed) { hideBar(); return }
    if (f.url === LP.url) { if (LP.pv) { fillBar(LP.pv); showBar() } return }
    LP.timer = setTimeout(function () { lpFetch(f) }, 600)
  }
  function lpFetch (f) {
    var my = ++LP.n
    LP.url = f.url
    LP.raw = f.raw
    LP.pv = null
    var cached = LPC.has(f.url) ? LPC.get(f.url) : undefined
    if (cached === null) { hideBar(); return }
    if (!cached) { fillBar(null, true); showBar() }
    var p = cached ? Promise.resolve(cached) : W.api('link-preview?url=' + encodeURIComponent(f.url)).then(function (r) {
      var pv = (r && r.preview) || null
      LPC.set(f.url, pv)
      if (LPC.size > 60) LPC.delete(LPC.keys().next().value)
      return pv
    })
    p.then(function (pv) {
      if (my !== LP.n) return
      if (!pv) { hideBar(); return }
      LP.pv = pv
      fillBar(pv)
      showBar()
    }).catch(function () { if (my === LP.n) hideBar() })
  }
  V.lpScan = lpScan

  /* ======================================================= 3. translation */
  var TR = new Map()
  var TRV = new Map()
  var LANGS = ['fa', 'en', 'ar', 'tr', 'de', 'fr', 'es', 'ru', 'it', 'pt', 'zh-CN', 'ja', 'ko', 'hi', 'ur', 'ps', 'ku', 'az', 'uk', 'nl', 'sv', 'pl']
  var LANG_FB = { fa: 'فارسی', en: 'English', ar: 'العربية', tr: 'Türkçe', de: 'Deutsch', fr: 'Français', es: 'Español', ru: 'Русский', it: 'Italiano', pt: 'Português', 'zh-CN': '中文', ja: '日本語', ko: '한국어', hi: 'हिन्दी', ur: 'اردو', ps: 'پښتو', ku: 'Kurdî', az: 'Azərbaycan', uk: 'Українська', nl: 'Nederlands', sv: 'Svenska', pl: 'Polski' }
  var DN = null
  var DN_LANG = ''
  function langName (code) {
    var c = String(code || '')
    if (!c) return ''
    try {
      var ui = en() ? 'en' : 'fa'
      if (!DN || DN_LANG !== ui) { DN = (W.Intl && Intl.DisplayNames) ? new Intl.DisplayNames([ui], { type: 'language' }) : null; DN_LANG = ui }
      if (DN) { var r = DN.of(c); if (r && r !== c) return r }
    } catch (e) {}
    return LANG_FB[c] || LANG_FB[c.split('-')[0]] || c
  }
  function uiLang () { return en() ? 'en' : 'fa' }
  function trTo () { var v = SETv('trTo', ''); return v || uiLang() }
  function trOn () { return CFG.translate !== false }
  function trKey (chatId, m, to) { return chatId + '|' + m.seq + '|' + (m.editedAt || 0) + '|' + to }
  function trView (chatId, m) { return TRV.get(chatId + '|' + m.seq) || null }
  function canTranslate (m, c) {
    if (!trOn() || !m || !m.text || m.deleted || !m.seq || m.pending) return false
    if (c && c.secret) return false
    var t = String(m.text).replace(URL_RX, '').trim()
    try { if (!/\p{L}/u.test(t)) return false } catch (e) { if (!t) return false }
    return true
  }
  function trError (e) {
    var code = (e && (e.code || e.message)) || ''
    if (code === 'TRANSLATE_DISABLED') return T('ترجمه روی این سرور خاموش است', 'Translation is turned off on this server')
    if (code === 'RATE_LIMITED' || (e && e.status === 429)) return T('درخواست‌ها زیاد شد؛ کمی بعد دوباره امتحان کنید', 'Too many requests — try again in a moment')
    if (code === 'TRANSLATE_FAILED' || (e && e.status === 502)) return T('ترجمه انجام نشد؛ سرور به سرویس ترجمه دسترسی ندارد', 'Translation failed — the server could not reach the translation service')
    if (e && e.offline) return e.message
    return T('ترجمه انجام نشد', 'Translation failed')
  }
  function translateMsg (m, chatId) {
    chatId = chatId || S().active
    var to = trTo()
    var key = trKey(chatId, m, to)
    var vk = chatId + '|' + m.seq
    var rec = TR.get(key)
    if (rec && rec.st === 'ok') { TRV.set(vk, { key: key, to: to, orig: false }); rerender(chatId); return }
    if (rec && rec.st === 'load') return
    TR.set(key, { st: 'load' })
    TRV.set(vk, { key: key, to: to, orig: false })
    rerender(chatId)
    W.api('translate', { text: String(m.text).slice(0, 5000), to: to }).then(function (r) {
      var from = String((r && r.from) || '')
      if (!r || !r.text) throw Object.assign(new Error('TRANSLATE_FAILED'), { code: 'TRANSLATE_FAILED' })
      if (from && from.split('-')[0].toLowerCase() === to.split('-')[0].toLowerCase()) {
        TR.delete(key); TRV.delete(vk)
        say(T('این پیام از قبل به ' + langName(to) + ' است', 'This message is already in ' + langName(to)))
      } else if (String(r.text).trim() === String(m.text).trim()) {
        TR.delete(key); TRV.delete(vk)
        say(T('ترجمه‌ای لازم نبود', 'Nothing to translate'))
      } else {
        TR.set(key, { st: 'ok', text: String(r.text), from: from })
        if (TR.size > 400) TR.delete(TR.keys().next().value)
      }
      rerender(chatId)
    }).catch(function (e) { TR.delete(key); TRV.delete(vk); rerender(chatId); say(trError(e)) })
  }
  function showOriginal (m, chatId, orig) { var v = TRV.get(chatId + '|' + m.seq); if (!v) return; v.orig = orig; rerender(chatId) }
  function foreign (text, to) {
    var s = String(text || '').slice(0, 400).replace(URL_RX, '')
    var letters = s.match(/[A-Za-z\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u0900-\u097f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\ufb50-\ufdff\ufe70-\ufeff]/g)
    if (!letters || letters.length < 6) return false
    var n = letters.length
    var cnt = function (rx) { var r = s.match(rx); return r ? r.length : 0 }
    var arab = cnt(/[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/g)
    var latin = cnt(/[A-Za-z\u00c0-\u024f]/g)
    var cyr = cnt(/[\u0400-\u04ff]/g)
    var base = String(to || 'fa').split('-')[0]
    if (base === 'fa' || base === 'ar' || base === 'ur' || base === 'ps' || base === 'ku') return arab < n * 0.4
    if (base === 'ru' || base === 'uk') return cyr < n * 0.4
    if (base === 'zh' || base === 'ja' || base === 'ko' || base === 'hi') return (arab + latin + cyr) > n * 0.6
    if (latin < n * 0.6) return true
    if (base === 'en') {
      return /\b(der|die|und|ist|nicht|ich|les|est|pas|une|avec|los|las|por|una|para|bir|ve|bu|için|değil|che|sono|não|uma)\b/i.test(s) &&
        !/\b(the|and|is|are|you|to|of|it|this|that)\b/i.test(s)
    }
    return false
  }
  function trDecor (wrap, m, c) {
    var chatId = (c && c.id) || S().active
    var b = wrap.querySelector('.bubble')
    if (!b) return
    var t = b.querySelector(':scope > .text')
    var v = trView(chatId, m)
    if (v && (!t || v.key !== trKey(chatId, m, v.to) || !TR.get(v.key))) { TRV.delete(chatId + '|' + m.seq); v = null }
    if (v) {
      var rec = TR.get(v.key)
      var foot = el('div', 'tr-foot')
      var fi = el('span', 'tr-ic')
      fi.innerHTML = ic('translate', 14)
      foot.appendChild(fi)
      if (rec.st === 'load') {
        t.classList.add('tr-loading')
        foot.appendChild(el('span', 'tr-lab', T('در حال ترجمه…', 'Translating…')))
        foot.classList.add('busy')
      } else {
        if (!v.orig) {
          t.textContent = ''
          t.appendChild(typeof W.linkify === 'function' ? W.linkify(rec.text) : D.createTextNode(rec.text))
          t.setAttribute('dir', 'auto')
          t.classList.add('tr-done')
          try { if (W.EMOJIIMG && EMOJIIMG.walk) EMOJIIMG.walk(t) } catch (e) {}
        }
        var lab = rec.from ? T('ترجمه از ' + langName(rec.from), 'Translated from ' + langName(rec.from)) : T('ترجمه‌شده', 'Translated')
        foot.appendChild(el('span', 'tr-lab', v.orig ? T('متن اصلی', 'Original') : lab))
        foot.appendChild(el('span', 'tr-dot', '·'))
        var tg = el('button', 'tr-toggle', v.orig ? T('نمایش ترجمه', 'Show translation') : T('نمایش اصلی', 'Show original'))
        tg.type = 'button'
        tg.addEventListener('click', function (e) { e.stopPropagation(); showOriginal(m, chatId, !v.orig) })
        foot.appendChild(tg)
      }
      t.parentNode.insertBefore(foot, t.nextSibling)
      return
    }
    if (t && SETv('trQuick', false) === true && trOn() && m.authorId !== meId() && canTranslate(m, c) && foreign(m.text, trTo())) {
      var meta = b.querySelector(':scope > .meta')
      if (meta) {
        var q = el('button', 'tr-quick')
        q.type = 'button'
        q.title = T('ترجمه', 'Translate')
        q.setAttribute('aria-label', q.title)
        q.innerHTML = ic('translate', 14)
        q.addEventListener('click', function (e) { e.stopPropagation(); translateMsg(m, chatId) })
        meta.insertBefore(q, meta.firstChild)
      }
    }
  }
  V.translateMsg = translateMsg
  V.langName = langName

  /* ========================================================= 4. tapbacks */
  function tapOn () { return SETv('tapStyle', 'imessage') !== 'chips' }
  function quickList () {
    try { if (typeof REACTS !== 'undefined' && REACTS && REACTS.length) return REACTS.map(function (r) { return r.k }) } catch (e) {} // eslint-disable-line no-undef
    return ['👍', '❤️', '😂', '😮', '😢', '🔥']
  }
  function myReaction (m) {
    var R = (m && m.reactions) || {}
    var me = meId()
    for (var k in R) if (R[k] && R[k].indexOf(me) !== -1) return k
    return ''
  }
  function findBubble (m) {
    if (!m || !m.seq) return null
    var box = D.getElementById('messages')
    if (!box) return null
    var row = box.querySelector('.msg[data-seq="' + m.seq + '"]')
    return row ? row.querySelector('.bubble') : null
  }
  function doReact (m, em, chatId) {
    chatId = chatId || S().active
    var me = meId()
    var had = myReaction(m)
    m.reactions = m.reactions || {}
    for (var k in m.reactions) {
      m.reactions[k] = (m.reactions[k] || []).filter(function (x) { return x !== me })
      if (!m.reactions[k].length) delete m.reactions[k]
    }
    if (em && em !== had) m.reactions[em] = (m.reactions[em] || []).concat(me)
    rerender(chatId)
    if (em && em !== had && !lowFx()) {
      setTimeout(function () {
        var bub = findBubble(m)
        if (bub && typeof W.burstReactionEffect === 'function') { try { W.burstReactionEffect(bub, em, true) } catch (e) {} }
      }, 30)
    }
    W.api('react', { chatId: chatId, seq: m.seq, emoji: em || had, replace: true }).catch(function (e) { say(e.message) })
  }
  V.react = doReact

  var BSIG = new Map()
  function badgeDecor (wrap, m, c) {
    if (!tapOn()) return
    var b = wrap.querySelector('.bubble')
    if (!b) return
    var rr = b.querySelector(':scope > .reactions')
    var R = m.reactions || {}
    var keys = Object.keys(R).filter(function (k) { return R[k] && R[k].length })
    var sk = ((c && c.id) || '') + '|' + m.seq
    if (!keys.length) { BSIG.delete(sk); return }
    if (rr) rr.remove()
    keys.sort(function (a, z) { return R[z].length - R[a].length })
    var total = 0
    for (var i = 0; i < keys.length; i++) total += R[keys[i]].length
    var mine = myReaction(m)
    var bd = el('button', 'v88-badge' + (mine ? ' mine' : '') + (keys.length > 1 ? ' multi' : ''))
    bd.type = 'button'
    keys.slice(0, 3).forEach(function (k) { bd.appendChild(emojiNode(k, 15)) })
    if (total > 1) bd.appendChild(el('span', 'v88-bn', N(total)))
    bd.title = keys.map(function (k) { return k + ' ' + N(R[k].length) }).join('  ')
    bd.setAttribute('aria-label', T('واکنش‌ها: ', 'Reactions: ') + bd.title)
    bd.addEventListener('click', function (e) { e.stopPropagation(); reactorsSheet(m, c) })
    bd.addEventListener('pointerdown', function (e) { e.stopPropagation() })
    var sig = JSON.stringify(R)
    var old = BSIG.get(sk)
    if (old !== undefined && old !== sig && !lowFx()) bd.classList.add('pop')
    BSIG.set(sk, sig)
    if (BSIG.size > 3000) BSIG.delete(BSIG.keys().next().value)
    b.appendChild(bd)
    wrap.classList.add('has-tb')
  }
  var MEMBERS = new Map()
  function nameOf (id, c) {
    if (id === meId()) return T('شما', 'You')
    if (c && c.peer && c.peer.id === id) return c.peer.name || c.title || ''
    var mem = c && MEMBERS.get(c.id)
    if (mem && mem[id]) return mem[id]
    var arr = c ? msgs(c.id) : []
    for (var i = arr.length - 1; i >= 0; i--) if (arr[i].authorId === id && arr[i].authorName) return arr[i].authorName
    return ''
  }
  function reactorsSheet (m, c) {
    if (typeof W.showModal !== 'function') return
    var R = m.reactions || {}
    var keys = Object.keys(R).filter(function (k) { return R[k] && R[k].length })
    if (!keys.length) return
    var anon = c && c.type === 'channel'
    W.showModal(function (box) {
      box.classList.add('v88-rx')
      box.appendChild(el('h3', null, T('واکنش‌ها', 'Reactions')))
      var list = el('div', 'v88-rx-list')
      box.appendChild(list)
      var paint = function () {
        list.innerHTML = ''
        keys.sort(function (a, z) { return R[z].length - R[a].length })
        keys.forEach(function (k) {
          var ids = R[k] || []
          var row = el('div', 'v88-rx-row')
          var e1 = emojiNode(k, 22)
          e1.classList.add('v88-rx-em')
          row.appendChild(e1)
          var who = el('div', 'v88-rx-who')
          if (anon && ids.indexOf(meId()) === -1) who.textContent = T(N(ids.length) + ' نفر', ids.length + (ids.length === 1 ? ' person' : ' people'))
          else if (anon) who.textContent = T('شما', 'You') + (ids.length > 1 ? T(' و ' + N(ids.length - 1) + ' نفر دیگر', ' and ' + (ids.length - 1) + ' more') : '')
          else who.textContent = ids.map(function (id) { return nameOf(id, c) || T('کاربر', 'User') }).join(en() ? ', ' : '، ')
          row.appendChild(who)
          row.appendChild(el('span', 'v88-rx-n', N(ids.length)))
          if (ids.indexOf(meId()) !== -1) {
            var rm = el('button', 'v88-rx-rm', T('برداشتن', 'Remove'))
            rm.type = 'button'
            rm.onclick = function (e) { e.stopPropagation(); W.closeModal(); doReact(m, k, c && c.id) }
            row.appendChild(rm)
          }
          list.appendChild(row)
        })
      }
      paint()
      var acts = el('div', 'row-actions')
      var ok = el('button', 'btn', T('بستن', 'Close'))
      ok.type = 'button'
      ok.onclick = function () { W.closeModal() }
      acts.appendChild(ok)
      box.appendChild(acts)
      if (c && (c.type === 'group' || c.id === 'public') && !MEMBERS.has(c.id)) {
        W.api('members?chatId=' + encodeURIComponent(c.id)).then(function (r) {
          var map = {}
          ;((r && r.members) || []).forEach(function (u) { if (u && u.id) map[u.id] = u.name || u.username || '' })
          MEMBERS.set(c.id, map)
          if (list.isConnected) paint()
        }).catch(function () {})
      }
    })
  }

  /* ---------- focus mode ---------- */
  var F = null
  var PRESS = { down: false }
  D.addEventListener('pointerdown', function () { PRESS.down = true }, true)
  D.addEventListener('pointerup', function () { PRESS.down = false }, true)
  D.addEventListener('pointercancel', function () { PRESS.down = false }, true)
  function insets () {
    var cs = null
    try { cs = getComputedStyle(D.documentElement) } catch (e) {}
    var px = function (n) { var v = cs ? parseFloat(cs.getPropertyValue(n)) : 0; return isFinite(v) ? v : 0 }
    return { t: px('--sat'), b: px('--sab') }
  }
  function closeFocus (now) {
    var f = F
    if (!f) return
    F = null
    try { f.obs.disconnect() } catch (e) {}
    D.removeEventListener('keydown', f.onKey, true)
    W.removeEventListener('resize', f.onResize)
    W.removeEventListener('click', f.onClick, true)
    if (f.onVV && W.visualViewport) { try { W.visualViewport.removeEventListener('resize', f.onVV) } catch (e) {} }
    D.body.classList.remove('v88-focus-on')
    var menu = D.getElementById('menu')
    if (menu) { menu.classList.remove('v88-fmenu'); if (!menu.classList.contains('hidden')) menu.classList.add('hidden') }
    var restore = function () { if (f.orig && f.orig.isConnected) f.orig.style.visibility = ''; f.layer.remove() }
    if (now || lowFx()) { restore(); return }
    f.layer.classList.add('out')
    if (f.orig && f.orig.isConnected) {
      var r = f.orig.getBoundingClientRect()
      f.lift.style.transform = 'translate(' + (r.left - f.x0) + 'px,' + (r.top - f.y0) + 'px)'
    } else f.lift.style.opacity = '0'
    setTimeout(restore, 200)
  }
  V.closeFocus = closeFocus
  function openFocus (bub, m, c, items, chain, x, y, opts) {
    closeFocus(true)
    var rect = bub.getBoundingClientRect()
    var vw = W.innerWidth
    var vh = W.innerHeight
    if (!rect.width || rect.bottom < 0 || rect.top > vh) return false
    var row = bub.closest('.msg')
    var lite = lowFx()
    var ins = insets()
    var safeT = 10 + ins.t
    var safeB = 10 + ins.b
    var layer = el('div', 'v88-focus' + (lite ? ' lite' : ''))
    layer.id = 'v88-focus'
    var dim = el('div', 'v88-dim')
    var lift = el('div', ((row && row.className) || 'msg').replace(/\b(selected|sel-mode|flash|fx-pre|grp-tight|has-tb)\b/g, '') + ' v88-lift')
    var clone = bub.cloneNode(true)
    clone.classList.remove('fx-pre')
    clone.style.visibility = ''
    var kill = clone.querySelectorAll('[id]')
    for (var i = 0; i < kill.length; i++) kill[i].removeAttribute('id')
    var vids = clone.querySelectorAll('video,audio')
    for (var j = 0; j < vids.length; j++) { try { vids[j].removeAttribute('autoplay'); vids[j].pause() } catch (e) {} }
    var bad = clone.querySelectorAll('.v88-badge, canvas')
    for (var k = 0; k < bad.length; k++) bad[k].remove()
    clone.style.width = rect.width + 'px'
    clone.style.maxWidth = 'none'
    clone.style.margin = '0'
    lift.appendChild(clone)
    lift.style.left = rect.left + 'px'
    lift.style.top = rect.top + 'px'
    lift.style.width = rect.width + 'px'
    var bar = el('div', 'v88-tb')
    bar.setAttribute('role', 'toolbar')
    var mine = myReaction(m)
    var chatId = (c && c.id) || S().active
    var ql = quickList()
    ql.forEach(function (k2, n) {
      var bt = el('button', 'v88-tbb' + (mine === k2 ? ' on' : ''))
      bt.type = 'button'
      bt.style.setProperty('--i', n)
      bt.appendChild(emojiNode(k2, 24))
      bt.setAttribute('aria-label', k2)
      bt.addEventListener('click', function (e) { e.stopPropagation(); closeFocus(true); doReact(m, k2, chatId) })
      bar.appendChild(bt)
    })
    var plus = el('button', 'v88-tbb v88-tbp')
    plus.type = 'button'
    plus.style.setProperty('--i', ql.length)
    plus.innerHTML = ic('plus', 20)
    plus.title = T('واکنش دلخواه', 'More reactions')
    plus.setAttribute('aria-label', plus.title)
    plus.addEventListener('click', function (e) {
      e.stopPropagation()
      /* v14.0.89: the bar grows into the full picker inside this layer —
         the blur and the lifted bubble stay where they are */
      if (F && F.layer === layer) { try { openPicker(F); return } catch (err) {} }
      closeFocus(true)
      if (typeof W.reactPicker === 'function') W.reactPicker(m)
    })
    bar.appendChild(plus)
    layer.append(dim, lift, bar)
    layer.addEventListener('contextmenu', function (e) { e.preventDefault() })
    D.body.appendChild(layer)
    chain.call(W, x, y, items, opts)
    var menu = D.getElementById('menu')
    if (!menu || menu.classList.contains('hidden')) { layer.remove(); return false }
    menu.classList.add('v88-fmenu')
    menu.classList.remove('as-sheet')
    D.body.classList.add('v88-focus-on')
    var gap = 8
    var tbH = bar.offsetHeight
    var tbW = bar.offsetWidth
    menu.style.maxHeight = 'none'
    var mh = menu.scrollHeight + 2
    var mw = menu.offsetWidth
    var bh = rect.height
    var avail = vh - safeT - safeB
    var menuMin = Math.min(mh, 168)
    var scale = 1
    var clipH = 0
    var fixed = tbH + gap + gap
    if (fixed + bh + mh > avail) {
      mh = Math.max(menuMin, avail - fixed - bh)
      var room = avail - fixed - mh
      if (bh > room) {
        scale = Math.max(0.5, room / bh)
        if (bh * scale > room) clipH = room / scale
      }
    }
    var bhS = (clipH || bh) * scale
    if (clipH) { lift.classList.add('clipped'); clone.style.maxHeight = clipH + 'px' }
    var top = rect.top - tbH - gap
    var total = tbH + gap + bhS + gap + mh
    if (top < safeT) top = safeT
    if (top + total > vh - safeB) top = Math.max(safeT, vh - safeB - total)
    var bubTop = top + tbH + gap
    var menuTop = bubTop + bhS + gap
    var onRight = rect.left + rect.width / 2 > vw / 2
    var tbLeft = Math.max(8, Math.min(vw - tbW - 8, onRight ? rect.right - tbW : rect.left))
    var mLeft = Math.max(8, Math.min(vw - mw - 8, onRight ? rect.right - mw : rect.left))
    bar.style.left = tbLeft + 'px'
    bar.style.top = top + 'px'
    bar.style.transformOrigin = (onRight ? 'right' : 'left') + ' bottom'
    menu.style.left = mLeft + 'px'
    menu.style.right = 'auto'
    menu.style.top = menuTop + 'px'
    menu.style.bottom = 'auto'
    menu.style.maxHeight = Math.floor(mh) + 'px'
    menu.style.transformOrigin = (onRight ? 'right' : 'left') + ' top'
    lift.style.transformOrigin = (onRight ? 'right' : 'left') + ' top'
    bub.style.visibility = 'hidden'
    var dy = bubTop - rect.top
    var target = 'translate(0px,' + dy.toFixed(1) + 'px)' + (scale !== 1 ? ' scale(' + scale.toFixed(3) + ')' : '')
    if (lite) { lift.style.transform = target; layer.classList.add('in') } else {
      requestAnimationFrame(function () { layer.classList.add('in'); lift.style.transform = target })
    }
    try { if (navigator.vibrate && !lite) navigator.vibrate(8) } catch (e) {}
    var f = { seq: m.seq, at: Date.now(), layer: layer, lift: lift, orig: bub, x0: rect.left, y0: rect.top, swallow: PRESS.down, bar: bar, dim: dim, m: m, chatId: chatId, onRight: onRight }
    f.obs = new MutationObserver(function () { if (menu.classList.contains('hidden')) closeFocus() })
    f.obs.observe(menu, { attributes: true, attributeFilter: ['class'] })
    f.onKey = function (e) { if (e.key === 'Escape') { e.stopPropagation(); closeFocus() } }
    f.onResize = function () { closeFocus(true) }
    f.onClick = function (e) {
      if (f.swallow && Date.now() - f.at < 1500) {
        f.swallow = false
        if (!menu.contains(e.target) && !bar.contains(e.target)) { e.stopPropagation(); e.preventDefault() }
      }
    }
    D.addEventListener('keydown', f.onKey, true)
    W.addEventListener('resize', f.onResize)
    W.addEventListener('click', f.onClick, true)
    setTimeout(function () { f.swallow = false }, 1500)
    F = f
    return true
  }

  /* ---------- v14.0.89: in-layer reaction picker ("+" in the tapback bar) */
  var PK_REC = 'v88ReactRecent'
  var PK_EN = { smileys: 'Smileys & People', animals: 'Animals & Nature', food: 'Food & Drink', activity: 'Activity',
    travel: 'Travel & Places', objects: 'Objects', symbols: 'Symbols', flags: 'Flags' }
  function pkRecents () { try { var a = JSON.parse(localStorage.getItem(PK_REC) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x }) : [] } catch (e) { return [] } }
  function pkPush (k) { try { var a = pkRecents().filter(function (x) { return x !== k }); a.unshift(k); localStorage.setItem(PK_REC, JSON.stringify(a.slice(0, 24))) } catch (e) {} }
  function pkSections () {
    var out = []
    var seen = {}
    var top = []
    quickList().concat(pkRecents()).forEach(function (k) { if (k && !seen[k]) { seen[k] = 1; top.push(k) } })
    out.push({ key: 'top', icon: 'clockOut', title: T('واکنش‌ها', 'Reactions'), list: top })
    var cats = W.EMOJI_CATS || []
    for (var i = 0; i < cats.length; i++) {
      var c = cats[i]
      if (c && c.list && c.list.length) out.push({ key: c.key, icon: c.icon || 'smile', title: en() ? (PK_EN[c.key] || c.fa) : c.fa, list: c.list })
    }
    return out
  }
  function pkCell (k, mine) {
    var b = el('button', 'v88-pk-c' + (mine === k ? ' on' : ''))
    b.type = 'button'
    b.setAttribute('data-k', k)
    b.setAttribute('aria-label', k)
    var im = null
    try { im = W.EMOJIIMG && EMOJIIMG.imgFor ? EMOJIIMG.imgFor(k) : null } catch (e) { im = null }
    if (im) { im.loading = 'lazy'; b.appendChild(im) } else b.textContent = k
    return b
  }
  function openPicker (f) {
    if (!f || f.pk || F !== f) return
    var m = f.m
    var chatId = f.chatId
    var bar = f.bar
    var layer = f.layer
    var lite = lowFx()
    var mine = myReaction(m)
    try { f.obs.disconnect() } catch (e) {}
    var menu = D.getElementById('menu')
    if (menu && !menu.classList.contains('hidden')) {
      if (lite) { menu.classList.remove('v88-fmenu'); menu.classList.add('hidden') } else {
        menu.classList.add('v88-fmenu-out')
        setTimeout(function () {
          menu.classList.remove('v88-fmenu-out')
          if (F === f || !F) { menu.classList.remove('v88-fmenu'); if (!menu.classList.contains('hidden')) menu.classList.add('hidden') }
        }, 170)
      }
    }
    var br = bar.getBoundingClientRect()
    var pk = el('div', 'v88-pk')
    pk.setAttribute('role', 'dialog')
    pk.setAttribute('aria-label', T('واکنش دلخواه', 'More reactions'))
    var inner = el('div', 'v88-pk-in')
    var head = el('div', 'v88-pk-h')
    var sbox = el('label', 'v88-pk-s')
    sbox.innerHTML = ic('search', 18)
    var inp = el('input', 'v88-pk-q')
    inp.type = 'search'
    inp.setAttribute('enterkeyhint', 'search')
    inp.autocomplete = 'off'
    inp.placeholder = T('جستجوی ایموجی', 'Search Emoji')
    sbox.appendChild(inp)
    head.appendChild(sbox)
    var cats = el('div', 'v88-pk-cats')
    cats.setAttribute('role', 'tablist')
    var body = el('div', 'v88-pk-b')
    var res = el('div', 'v88-pk-g v88-pk-res')
    res.hidden = true
    var secs = pkSections()
    var nodes = []
    secs.forEach(function (sc, n) {
      var tab = el('button', 'v88-pk-t' + (n === 0 ? ' on' : ''))
      tab.type = 'button'
      tab.setAttribute('role', 'tab')
      tab.title = sc.title
      tab.setAttribute('aria-label', sc.title)
      tab.innerHTML = ic(sc.icon, 20)
      tab.addEventListener('click', function (e) { e.stopPropagation(); jump(n) })
      cats.appendChild(tab)
      var box = el('section', 'v88-pk-sec')
      if (n) box.appendChild(el('div', 'v88-pk-st', sc.title))
      var g = el('div', 'v88-pk-g')
      box.appendChild(g)
      body.appendChild(box)
      nodes.push({ sc: sc, box: box, g: g, tab: tab, done: false })
    })
    body.appendChild(res)
    inner.append(head, cats, body)
    pk.appendChild(inner)
    function fill (i) {
      var nd = nodes[i]
      if (!nd || nd.done) return
      nd.done = true
      var fr = D.createDocumentFragment()
      nd.sc.list.forEach(function (k) { fr.appendChild(pkCell(k, mine)) })
      nd.g.appendChild(fr)
    }
    fill(0); fill(1)
    var job = 0
    var next = 2
    function idle () {
      job = 0
      if (!pk.isConnected || next >= nodes.length) return
      fill(next++)
      job = (W.requestIdleCallback || function (cb) { return setTimeout(cb, 40) })(idle)
    }
    function jump (i) {
      for (var j = 0; j <= i; j++) fill(j)
      var nd = nodes[i]
      if (!nd) return
      if (inp.value) { inp.value = ''; search() }
      var y = i ? nd.box.offsetTop - 2 : 0
      try { body.scrollTo({ top: y, behavior: lite ? 'auto' : 'smooth' }) } catch (e) { body.scrollTop = y }
      mark(i)
    }
    function mark (i) {
      nodes.forEach(function (nd, j) { nd.tab.classList.toggle('on', j === i) })
      var t = nodes[i] && nodes[i].tab
      if (t && cats.scrollWidth > cats.clientWidth) {
        var tl = t.offsetLeft - (cats.clientWidth - t.offsetWidth) / 2
        try { cats.scrollTo({ left: tl, behavior: 'smooth' }) } catch (e) { cats.scrollLeft = tl }
      }
    }
    var spyQ = 0
    body.addEventListener('scroll', function () {
      if (spyQ || inp.value) return
      spyQ = requestAnimationFrame(function () {
        spyQ = 0
        var y = body.scrollTop + 24
        var at = 0
        for (var i = 0; i < nodes.length; i++) { if (nodes[i].box.offsetTop <= y) at = i; else break }
        if (!nodes[at].tab.classList.contains('on')) mark(at)
        if (body.scrollTop + body.clientHeight > body.scrollHeight - 400) { while (next < nodes.length && next <= at + 2) fill(next++) }
      })
    }, { passive: true })
    var names = W.EMOJI_NAMES || {}
    function search () {
      var q = (inp.value || '').toLowerCase().trim()
      pk.classList.toggle('q', !!q)
      res.hidden = !q
      nodes.forEach(function (nd) { nd.box.hidden = !!q })
      if (!q) return
      res.innerHTML = ''
      var seen = {}
      var hits = []
      var all = W.EMOJI_CATS || []
      for (var i = 0; i < all.length && hits.length < 320; i++) {
        var c = all[i]
        var catHit = ((c.fa || '') + ' ' + (c.key || '') + ' ' + (PK_EN[c.key] || '')).toLowerCase().indexOf(q) !== -1
        for (var j = 0; j < c.list.length && hits.length < 320; j++) {
          var k = c.list[j]
          if (seen[k]) continue
          if (catHit || (names[k] || '').toLowerCase().indexOf(q) !== -1 || k.indexOf(q) !== -1) { seen[k] = 1; hits.push(k) }
        }
      }
      if (!hits.length) { res.appendChild(el('div', 'v88-pk-none', T('ایموجی‌ای پیدا نشد', 'No emoji found'))); return }
      var fr = D.createDocumentFragment()
      hits.forEach(function (k) { fr.appendChild(pkCell(k, mine)) })
      res.appendChild(fr)
      body.scrollTop = 0
    }
    var sq = 0
    inp.addEventListener('input', function () { clearTimeout(sq); sq = setTimeout(search, 90) })
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var b = res.querySelector('.v88-pk-c'); if (b) b.click() }
    })
    pk.addEventListener('click', function (e) {
      e.stopPropagation()
      var b = e.target && e.target.closest ? e.target.closest('.v88-pk-c') : null
      if (!b) return
      var k = b.getAttribute('data-k')
      if (!k) return
      pkPush(k)
      b.classList.add('hit')
      closeFocus()
      setTimeout(function () { doReact(m, k, chatId) }, lite ? 0 : 200)
    })
    pk.addEventListener('pointerdown', function (e) { e.stopPropagation() })
    var place = function () {
      var vw = W.innerWidth
      var vh = W.innerHeight
      var vv = W.visualViewport
      var vTop = vv ? vv.offsetTop : 0
      var vH = vv ? vv.height : vh
      var ins = insets()
      var pw = Math.min(vw - 16, 372)
      var minT = vTop + 10 + ins.t
      var maxB = vTop + vH - 10 - (vv && vH < vh - 80 ? 0 : ins.b)
      var ph = Math.max(220, Math.min(404, maxB - minT))
      var left = f.onRight ? br.right - pw : br.left
      left = Math.max(8, Math.min(vw - pw - 8, left))
      var top = Math.max(minT, Math.min(br.top, maxB - ph))
      pk.style.left = left + 'px'
      pk.style.top = top + 'px'
      pk.style.width = pw + 'px'
      pk.style.height = ph + 'px'
      return { l: left, t: top, w: pw, h: ph }
    }
    var g0 = place()
    layer.appendChild(pk)
    f.pk = pk
    layer.classList.add('pk-on')
    W.removeEventListener('resize', f.onResize)
    f.onResize = function () { place() }
    W.addEventListener('resize', f.onResize)
    if (W.visualViewport) { f.onVV = function () { place() }; W.visualViewport.addEventListener('resize', f.onVV) }
    f.dim.addEventListener('click', function () { if (F === f) closeFocus() })
    if (lite) { pk.classList.add('in'); bar.classList.add('v88-tb-gone') } else {
      var cl = function (v) { return Math.max(0, v).toFixed(1) + 'px' }
      var r0 = Math.min(br.height / 2, 28)
      pk.style.clipPath = 'inset(' + cl(br.top - g0.t) + ' ' + cl(g0.l + g0.w - br.right) + ' ' + cl(g0.t + g0.h - br.bottom) + ' ' + cl(br.left - g0.l) + ' round ' + r0 + 'px)'
      pk.getBoundingClientRect()
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          pk.classList.add('in')
          pk.style.clipPath = 'inset(0px 0px 0px 0px round 22px)'
          bar.classList.add('v88-tb-gone')
        })
      })
      setTimeout(function () { if (pk.isConnected && F === f) pk.style.clipPath = '' }, 420)
    }
    job = setTimeout(idle, 300)
    var touch = false
    try { touch = W.matchMedia('(hover: none)').matches } catch (e) {}
    if (!touch) setTimeout(function () { try { inp.focus({ preventScroll: true }) } catch (e) {} }, lite ? 0 : 160)
    try { if (navigator.vibrate && !lite) navigator.vibrate(5) } catch (e) {}
  }

  function idxOf (items, label) { for (var i = 0; i < items.length; i++) if (items[i] && items[i].label === label) return i; return -1 }
  function stickerable (m, c) { return !!(m && m.media && m.media.kind === 'image' && m.media.url && !(c && c.secret) && !m.media.once && !m.media.ttl && !m.deleted) }
  function patchItems (items, m, c, focus) {
    if (!Array.isArray(items)) return items
    var out = items.slice()
    var chatId = (c && c.id) || S().active
    if (focus) out = out.filter(function (it) { return !(it && (it.reacts || it.label === 'واکنش دلخواه')) })
    var at = idxOf(out, 'کپی متن')
    if (at < 0) at = idxOf(out, 'پاسخ')
    var add = []
    if (canTranslate(m, c)) {
      var v = trView(chatId, m)
      var rec = v && TR.get(v.key)
      if (rec && rec.st === 'ok' && !v.orig) add.push({ icon: 'translate', label: T('نمایش متن اصلی', 'Show original'), fn: function () { showOriginal(m, chatId, true) } })
      else add.push({ icon: 'translate', label: T('ترجمه', 'Translate'), fn: function () { translateMsg(m, chatId) } })
    }
    if (stickerable(m, c)) add.push({ icon: 'scissors', label: T('ساخت برچسب', 'Make sticker'), fn: function () { V.stickerFromUrl(m.media.url) } })
    if (add.length) Array.prototype.splice.apply(out, [at + 1, 0].concat(add))
    if (m && m.authorId === meId() && m.preview && !(c && c.secret)) {
      var dz = -1
      for (var i = 0; i < out.length; i++) if (out[i] && out[i].danger) { dz = i; break }
      var it = {
        icon: 'eyeOff',
        label: T('حذف پیش‌نمایش لینک', 'Remove link preview'),
        fn: function () {
          var keep = m.preview
          delete m.preview; m.noPreview = true; rerender(chatId)
          W.api('preview/remove', { chatId: chatId, seq: m.seq }).catch(function (e) { m.preview = keep; delete m.noPreview; rerender(chatId); say(e.message) })
        }
      }
      if (dz < 0) out.push(it); else out.splice(dz, 0, it)
    }
    return out
  }
  function wrapMenu () {
    if (W.__v88Menu) return true
    if (typeof W.msgMenu !== 'function') return false
    W.__v88Menu = true
    var inner = W.msgMenu
    W.msgMenu = function (e, m) {
      if (F && m && F.seq === m.seq && Date.now() - F.at < 900) return
      var c = chatOf()
      var chain = W.showMenu
      var bub = null
      try { if (tapOn() && m && m.seq > 0 && !m.deleted && !m.pending && !S().sel) bub = findBubble(m) } catch (x) { bub = null }
      W.showMenu = function (x, y, items, opts) {
        W.showMenu = chain
        var orig = items
        if (bub) {
          var ok = false
          try { ok = openFocus(bub, m, c, patchItems(orig, m, c, true), chain, x, y, opts) } catch (err) { ok = false; closeFocus(true) }
          if (ok) return
        }
        try { items = patchItems(orig, m, c, false) } catch (err) { items = orig }
        return chain.call(this, x, y, items, opts)
      }
      try { return inner.apply(this, arguments) } finally { W.showMenu = chain }
    }
    return true
  }

  /* =========================================== 5. message decoration */
  function wrapRender () {
    if (W.__v88Render) return true
    if (typeof W.renderMsg !== 'function') return false
    W.__v88Render = true
    var prev = W.renderMsg
    W.renderMsg = function (m, c, grp) {
      var wrap = prev.apply(this, arguments)
      try {
        if (wrap && wrap.nodeType === 1 && m && !m.deleted) { trDecor(wrap, m, c); cardDecor(wrap, m); badgeDecor(wrap, m, c) }
      } catch (e) {}
      return wrap
    }
    var prevKey = W.msgKeyExtra
    W.msgKeyExtra = function (m) {
      var base = ''
      try { base = prevKey ? (prevKey(m) || '') : '' } catch (e) { base = '' }
      var x = ''
      try {
        if (m && m.preview) x += '|lp' + (m.preview.at || 1) + (cardsOn() ? '' : 'x')
        if (m && m.reactions) x += '|tb' + (tapOn() ? 1 : 0)
        if (m && m.seq) {
          var v = TRV.get(S().active + '|' + m.seq)
          if (v) { var r = TR.get(v.key); x += '|tr' + (r ? r.st : '') + (v.orig ? 'o' : '') } else if (SETv('trQuick', false) === true) x += '|tq'
        }
      } catch (e) {}
      return base + x
    }
    return true
  }

  /* ================================ 6. events, sending, chat switches */
  function wrapEvents () {
    if (W.__v88Ev) return true
    if (typeof W.handleEvent !== 'function') return false
    W.__v88Ev = true
    var prev = W.handleEvent
    W.handleEvent = function (t, d) {
      if (t === 'msg.preview') { try { if (d && d.chatId) onPreview(d) } catch (e) {} return }
      return prev.apply(this, arguments)
    }
    return true
  }
  function wrapSend () {
    if (W.__v88Send) return true
    if (typeof W.sendMessage !== 'function') return false
    W.__v88Send = true
    var prev = W.sendMessage
    W.sendMessage = function (payload) {
      try {
        if (payload && typeof payload === 'object' && payload.text) {
          if (!payload.effect && !payload.media && !payload.poll && !payload.fwdFrom) {
            var eff = kwEffectFor(payload.text, chatOf())
            if (eff) { payload.effect = eff; kwHint(eff) }
          }
          var hitD = LP.dismissedRaw && payload.text.indexOf(LP.dismissedRaw) !== -1
          if (hitD) payload.noPreview = true
          if (hitD || (LP.raw && payload.text.indexOf(LP.raw) !== -1)) lpReset()
        }
      } catch (e) {}
      var r = prev.apply(this, arguments)
      setTimeout(lpScan, 0)
      return r
    }
    return true
  }
  function wrapOpen () {
    if (W.__v88Open) return true
    if (typeof W.openChat !== 'function') return false
    W.__v88Open = true
    var prev = W.openChat
    W.openChat = function () {
      closeFocus(true)
      lpReset()
      var r = prev.apply(this, arguments)
      setTimeout(lpScan, 80)
      return r
    }
    return true
  }
  function bindInput () {
    var inp = D.getElementById('input')
    if (!inp || inp.__v88) return !!inp
    inp.__v88 = true
    inp.addEventListener('input', lpScan)
    inp.addEventListener('paste', function () { setTimeout(lpScan, 0) })
    return true
  }

  /* ========================================================= 7. settings */
  function langPicker (done) {
    if (typeof W.showModal !== 'function') return
    var cur = trTo()
    W.showModal(function (box) {
      box.classList.add('v88-lang')
      box.appendChild(el('h3', null, T('ترجمه به…', 'Translate to…')))
      var list = el('div', 'v88-lang-list')
      var ui = uiLang()
      var codes = LANGS.slice().sort(function (a, b) { return (a === ui ? -1 : b === ui ? 1 : 0) })
      codes.forEach(function (code) {
        var b = el('button', 'v88-lang-row' + (code === cur ? ' on' : ''))
        b.type = 'button'
        b.append(el('span', 'radio' + (code === cur ? ' on' : '')), el('span', 'v88-lang-nm', langName(code)), el('span', 'v88-lang-nat', LANG_FB[code] || code))
        b.onclick = function () { SETput('trTo', code === ui ? '' : code); W.closeModal(); if (typeof done === 'function') done() }
        list.appendChild(b)
      })
      box.appendChild(list)
      var acts = el('div', 'row-actions')
      var c = el('button', null, T('بستن', 'Close'))
      c.type = 'button'
      c.onclick = function () { W.closeModal() }
      acts.appendChild(c)
      box.appendChild(acts)
    })
  }
  V.langPicker = langPicker
  V.lookSection = function (b, ui) {
    var again = function () { if (ui && ui.render) ui.render() }
    var g = ui.block()
    var s1 = ui.sw(tapOn(), function (on) { SETput('tapStyle', on ? 'imessage' : 'chips'); rerender() })
    g.appendChild(ui.row('heart', T('واکنش به سبک iMessage', 'iMessage-style tapbacks'),
      T('با لمس پیام، حباب جلو می‌آید و شکلک‌ها بالای آن می‌نشینند', 'Tap a message to lift it with reactions above it'), s1, function () { s1.click() }))
    var s2 = ui.sw(SETv('fxKeywords', true) !== false, function (on) { SETput('fxKeywords', on) })
    g.appendChild(ui.row('sparkles', T('افکت خودکار با کلمات', 'Keyword effects'),
      T('«تولدت مبارک» با بادکنک، «تبریک» با کاغذرنگی، «سال نو مبارک» با آتش‌بازی', '“Happy birthday” sends balloons, “Congrats” confetti, “Happy new year” fireworks'), s2, function () { s2.click() }))
    var s3 = ui.sw(cardsOn(), function (on) { SETput('linkCards', on); rerender() })
    g.appendChild(ui.row('link', T('کارت پیش‌نمایش لینک', 'Link preview cards'),
      T('عنوان، توضیح و تصویرِ لینک زیر پیام', 'Title, description and image under messages with links'), s3, function () { s3.click() }))
    var s4 = ui.sw(SETv('lpComposer', true) !== false, function (on) { SETput('lpComposer', on); lpScan() })
    g.appendChild(ui.row('compose', T('پیش‌نمایش لینک هنگام نوشتن', 'Preview links while typing'),
      T('پیش از ارسال دیده می‌شود و با × حذف می‌شود', 'Shown above the composer; × sends without a preview'), s4, function () { s4.click() }))
    b.append(ui.header(T('پیام‌ها', 'Messages')), g)
    if (CFG.known && !CFG.linkPreviews) b.appendChild(el('div', 'set-hint', T('ساخت پیش‌نمایش لینک روی این سرور خاموش است.', 'Link previews are turned off on this server.')))
    var g2 = ui.block()
    g2.appendChild(ui.row('translate', T('زبان ترجمه', 'Translate to'), null, langName(trTo()), function () { langPicker(again) }))
    var s5 = ui.sw(SETv('trQuick', false) === true, function (on) { SETput('trQuick', on); rerender() })
    g2.appendChild(ui.row('globe', T('دکمهٔ ترجمهٔ سریع', 'Quick translate button'),
      T('کنار ساعتِ پیام‌های دریافتی به زبان دیگر', 'Next to the time of incoming messages in another language'), s5, function () { s5.click() }))
    b.append(ui.header(T('ترجمه', 'Translation')), g2)
    b.appendChild(el('div', 'set-hint', CFG.known && !CFG.translate
      ? T('ترجمه روی این سرور خاموش است؛ مدیر سرور می‌تواند از «مدیریت سرور» روشنش کند.', 'Translation is off on this server; the server admin can turn it on in Server admin.')
      : T('برای ترجمه، متن پیام به سرورِ خودتان و از آن‌جا به سرویس ترجمه فرستاده می‌شود. چت‌های سرّی هرگز ترجمه نمی‌شوند.', 'To translate, the text goes to your own server and from there to the translation service. Secret chats are never translated.')))
  }

  /* ===================================================== 8. lazy modules */
  V.stickerMaker = function (opts) {
    return need('stickercut.js', 'StickerCut').then(function (SC) { return SC.open(opts || {}) }).catch(function (e) { say(e.message); return null })
  }
  V.stickerFromUrl = function (url) {
    var u = typeof W.abs === 'function' ? W.abs(url) : url
    return fetch(u, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(T('عکس دریافت نشد', 'Could not load the photo'))
      return r.blob()
    }).then(function (blob) { return V.stickerMaker({ file: blob }) }).catch(function (e) { say(e.message) })
  }
  V.pickStickerPhoto = function (opts) {
    var inp = el('input')
    inp.type = 'file'
    inp.accept = 'image/*'
    inp.style.display = 'none'
    D.body.appendChild(inp)
    inp.onchange = function () { var f = inp.files && inp.files[0]; inp.remove(); if (f) V.stickerMaker(Object.assign({ file: f }, opts || {})) }
    inp.click()
    setTimeout(function () { if (inp.isConnected) inp.remove() }, 120000)
  }
  V.backup = function () { return need('backup88.js', 'Backup88') }
  V.restoreFromFile = function (fromLogin) {
    return V.backup().then(function (B) { return B.restoreFlow({ fromLogin: !!fromLogin }) }).catch(function (e) { say(e.message) })
  }

  /* ============================================== bottom anchoring
     When the message list changes size (the profile column opens, the
     window is resized, the keyboard or a taller composer takes room) the
     distance to the bottom is kept, so what was being read stays in view
     instead of the list jumping up by the amount the text re-wrapped. */
  var ANC = V._anchor = { box: null, fb: 0, w: 0, h: 0, ro: null, until: 0, raf: 0 }
  function anchorPin () {
    ANC.raf = 0
    var box = ANC.box
    if (!box || !ANC.until) return
    var t = box.scrollHeight - box.clientHeight - ANC.fb
    if (t < 0) t = 0
    if (Math.abs(box.scrollTop - t) > 1) box.scrollTop = t
    /* the bubbles re-measure a frame later (webk.js), so keep pinning briefly */
    if (Date.now() < ANC.until) ANC.raf = requestAnimationFrame(anchorPin)
    else ANC.until = 0
  }
  V._anchorBind = anchorBind
  function anchorBind () {
    var box = D.getElementById('messages')
    if (!box || box === ANC.box || !W.ResizeObserver) return
    if (ANC.ro) { try { ANC.ro.disconnect() } catch (e) {} }
    ANC.box = box
    ANC.w = 0; ANC.h = 0; ANC.until = 0
    var measure = function () { if (!ANC.until) ANC.fb = Math.max(0, box.scrollHeight - box.scrollTop - box.clientHeight) }
    var stop = function () { ANC.until = 0; measure() }
    box.addEventListener('scroll', measure, { passive: true })
    ;['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (ev) { box.addEventListener(ev, stop, { passive: true }) })
    ANC.ro = new W.ResizeObserver(function () {
      var w = box.clientWidth, h = box.clientHeight
      if (!w || !h) { ANC.w = 0; ANC.h = 0; return }
      if (w === ANC.w && h === ANC.h) return
      var first = !ANC.w
      ANC.w = w; ANC.h = h
      if (first) { measure(); return }
      ANC.until = Date.now() + 450
      if (!ANC.raf) anchorPin()
    })
    ANC.ro.observe(box)
    measure()
  }

  /* ============================================================== boot */
  var tries = 0
  function boot () {
    addIcons()
    var a = wrapRender(); var b = wrapMenu(); var c = wrapEvents(); var d = wrapSend(); var e = wrapOpen()
    bindInput()
    anchorBind()
    if (!(a && b && c && d && e) && ++tries < 40) { setTimeout(boot, 250); return }
    if (S().token) loadCfg()
  }
  W.addEventListener('mrx-app-ready', function () { CFG.at = 0; loadCfg(); bindInput(); anchorBind() })
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0) })
  else setTimeout(boot, 0)
})()
