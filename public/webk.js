/* =====================================================================
   webk.js — v14.0.89
   «طراحی تلگرام وب»: لایهٔ رفتاری طراحی جدید (ستون‌ها و جابه‌جایی صفحه‌ها، منوهای
   کشویی، موج لمسی، جابه‌جایی‌های نرم، پروفایل و …).

   زبان طراحی از Telegram WebK (tweb) الهام گرفته شده — اندازه‌ها، زمان‌بندی
   انیمیشن‌ها و چیدمان — اما همهٔ کدها از نو و مستقل نوشته شده‌اند؛ هیچ
   بخشی از کد tweb (GPL-3.0) کپی نشده است.

   اصل کار: هیچ تابعی از app.js بازنویسی نمی‌شود؛ فقط پیچیده (wrap) یا با
   MutationObserver دنبال می‌شود، و هر خطا بی‌صدا گرفته می‌شود تا صفحه هرگز
   از کار نیفتد. با حالت «کلاسیک» یا «شیشه‌ای» همهٔ این رفتارها خاموش‌اند.
   ===================================================================== */
(function (W, D) {
  'use strict'
  if (W.WebK) return
  var root = D.documentElement
  var KEY = 'uiStyle'
  var NARROW = 820
  var $ = function (id) { return D.getElementById(id) }
  var EASE = 'cubic-bezier(.4,0,.2,1)'
  var DECEL = 'cubic-bezier(.2,.8,.2,1)'
  var SPRING = 'cubic-bezier(.34,1.56,.64,1)'

  function lsGet (k) { try { return W.localStorage.getItem(k) } catch (e) { return null } }
  function lsSet (k, v) { try { W.localStorage.setItem(k, v) } catch (e) {} }
  function style () { var v = lsGet(KEY); return v === 'classic' || v === 'glass' ? v : 'webk' }
  function isOn () { return root.classList.contains('webk') }
  function rtl () { return (root.getAttribute('dir') || 'rtl') === 'rtl' }
  /* cached viewport width (index.html); reading innerWidth can force a layout */
  function vw () { return W.__vw ? W.__vw() : W.innerWidth }
  function narrow () { return vw() <= NARROW }
  function en () { return !!(W.I18N && typeof W.I18N.lang === 'function' && W.I18N.lang() === 'en') }
  function tr (fa, enS) { return en() ? (enS || fa) : fa }
  function reduced () {
    try {
      if (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
    } catch (e) {}
    var b = D.body
    return root.classList.contains('lite-mode') || !!(b && (b.classList.contains('no-anim') || b.classList.contains('power-saving')))
  }
  function canAnim (el) { return !!(el && el.animate) && !reduced() && isOn() }
  function ic (name, size) { try { return typeof W.icon === 'function' ? W.icon(name, size || 24) : '' } catch (e) { return '' } }
  function el (tag, cls, txt) {
    var e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }
  function safe (fn) { return function () { try { return fn.apply(this, arguments) } catch (e) { if (W.console) console.warn('[webk]', e) } } }
  /* wrap a global function once; the wrapper receives the original */
  function wrap (name, maker) {
    var cur = W[name]
    if (typeof cur !== 'function' || cur.__wk) return false
    var next = maker(cur)
    next.__wk = true
    W[name] = next
    return true
  }
  function anim (node, kf, o) {
    if (!node || !node.animate) return null
    try { return node.animate(kf, o) } catch (e) { return null }
  }

  /* ---------------------------------------------------------------
   * Style switch  (webk | classic | glass)
   * ------------------------------------------------------------- */
  function applyStyle (s, fromUser) {
    /* v14.0.89: «لیکوئید گلس» is the WebK layout plus the Liquid Glass
       materials (html.lq, liquid.js) — so it keeps every WebK fix */
    var want = s === 'webk' || s === 'glass'
    var doIt = function () {
      root.classList.toggle('webk', want)
      root.classList.toggle('lq', s === 'glass')
      syncNarrow()
      if (want) { measureSoon(); syncWall(); sideVar() }
      try { if (W.LiquidGlass && W.LiquidGlass.refresh) W.LiquidGlass.refresh() } catch (e) {}
      try { W.dispatchEvent(new CustomEvent('webk-changed', { detail: { on: want, style: s } })) } catch (e) {}
    }
    lsSet(KEY, s)
    if (fromUser && D.startViewTransition && !reduced()) {
      try { D.startViewTransition(doIt); return } catch (e) {}
    }
    doIt()
  }
  function syncNarrow () { root.classList.toggle('wk-narrow', narrow()) }

  /* ---------------------------------------------------------------
   * Pointer bookkeeping (menu origins) + ripple
   * ------------------------------------------------------------- */
  var LP = { x: W.innerWidth / 2, y: W.innerHeight / 2, t: 0 }
  var RIPPLE = '.chat-item, .drawer-item, .wk-dd-item, .menu .mi, .set-row, .info-row.info-action, .member-row, .pick-row,' +
    ' .folder-tab, .mt-tab, .wk-tile, .btn, .icon-btn, .fab, .cbar-add, .wk-fab-mi, .v88-lang-row, .row-actions button, .wk-rail-item'
  function ripple (e) {
    if (!isOn() || reduced()) return
    if (e.button && e.button !== 0) return
    var t = e.target && e.target.closest ? e.target.closest(RIPPLE) : null
    if (!t || t.disabled || t.classList.contains('no-ripple')) return
    var cs = W.getComputedStyle(t)
    if (cs.position === 'static') return
    var r = t.getBoundingClientRect()
    if (!r.width || !r.height || r.width > 900) return
    var box = null
    for (var i = 0; i < t.children.length; i++) if (t.children[i].classList.contains('wk-rip')) { box = t.children[i]; break }
    if (!box) { box = el('span', 'wk-rip'); box.setAttribute('aria-hidden', 'true'); t.appendChild(box) }
    var x = e.clientX - r.left, y = e.clientY - r.top
    var round = t.classList.contains('icon-btn') || t.classList.contains('fab')
    if (round) { x = r.width / 2; y = r.height / 2 }
    var dx = Math.max(x, r.width - x), dy = Math.max(y, r.height - y)
    var rad = Math.sqrt(dx * dx + dy * dy)
    var w = el('span', 'wk-rip-w')
    w.style.width = w.style.height = (rad * 2) + 'px'
    w.style.left = (x - rad) + 'px'
    w.style.top = (y - rad) + 'px'
    box.appendChild(w)
    var fast = narrow() || (W.matchMedia && W.matchMedia('(pointer: coarse)').matches)
    anim(w, [{ transform: 'scale(' + (fast ? 0.27 : 0) + ')' }, { transform: 'scale(1)' }], { duration: fast ? 400 : 600, easing: EASE, fill: 'forwards' })
    var done = false
    var end = function () {
      if (done) return
      done = true
      D.removeEventListener('pointerup', end, true)
      D.removeEventListener('pointercancel', end, true)
      setTimeout(function () {
        var a = anim(w, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'linear', fill: 'forwards' })
        var rm = function () { if (w.parentNode) w.parentNode.removeChild(w); if (box.parentNode && !box.children.length) box.parentNode.removeChild(box) }
        if (a) a.onfinish = rm; else rm()
      }, 120)
    }
    D.addEventListener('pointerup', end, true)
    D.addEventListener('pointercancel', end, true)
    setTimeout(end, 1600)
  }
  D.addEventListener('pointerdown', function (e) {
    LP.x = e.clientX; LP.y = e.clientY; LP.t = Date.now()
    try { ripple(e) } catch (er) {}
  }, true)
  D.addEventListener('contextmenu', function (e) { LP.x = e.clientX; LP.y = e.clientY; LP.t = Date.now() }, true)

  /* ---------------------------------------------------------------
   * Wallpaper: the whole window on desktop, the chat pane on phones.
   * Custom wallpapers (#chat-pane-bg inline style) are mirrored.
   * ------------------------------------------------------------- */
  var WALL_PROPS = ['background', 'backgroundImage', 'backgroundColor', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'filter']
  function syncWall () {
    var bg = $('chat-pane-bg'), wall = $('wk-wall')
    if (!bg || !wall) return
    var custom = !!(bg.style.backgroundImage || bg.style.backgroundColor || (bg.style.background && bg.style.background !== 'none'))
    wall.classList.toggle('custom', custom)
    for (var i = 0; i < WALL_PROPS.length; i++) {
      var p = WALL_PROPS[i]
      if (p === 'background') continue
      wall.style[p] = custom || p === 'filter' ? bg.style[p] : ''
    }
    if (!custom) wall.style.filter = ''
  }
  var wallRot = 0
  function wallSpin () {
    if (!isOn() || reduced()) return
    wallRot = (wallRot + 45) % 360
    root.style.setProperty('--wk-wall-rot', wallRot + 'deg')
  }

  /* ---------------------------------------------------------------
   * Floating chat chrome: header/bars on top, composer at the bottom.
   * The message list runs underneath them (like WebK), so their heights
   * are measured and given to #messages as padding.
   * ------------------------------------------------------------- */
  var mq = 0, lastTop = -1, lastBot = -1, atBottom = true
  function inFlow (e) {
    if (!e || e.nodeType !== 1) return false
    var cs = W.getComputedStyle(e)
    return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed'
  }
  /* layout boxes, not getBoundingClientRect(): the bars ride up with the
     emoji panel on a transform, and reading them mid-transition fed
     half-way values back into the padding (a jump plus a full restyle) */
  function boxIn (e, ui) {
    if (e.offsetParent === ui) return { t: e.offsetTop + ui.clientTop, h: e.offsetHeight }
    var r = e.getBoundingClientRect(), u = ui.getBoundingClientRect()
    return { t: r.top - u.top, h: r.height }
  }
  function measure () {
    mq = 0
    if (!isOn()) return
    var ui = $('chat-ui'), m = $('messages')
    if (!ui || !m || ui.classList.contains('hidden')) return
    var H = ui.offsetHeight
    if (!H) return
    var top = 0, bot = 0, e, b, cs
    for (e = m.previousElementSibling; e; e = e.previousElementSibling) {
      if (!inFlow(e)) continue
      b = boxIn(e, ui)
      if (!b.h) continue
      cs = W.getComputedStyle(e)
      top = Math.max(top, b.t + b.h + (parseFloat(cs.marginBottom) || 0))
    }
    for (e = m.nextElementSibling; e; e = e.nextElementSibling) {
      if (!inFlow(e)) continue
      b = boxIn(e, ui)
      if (!b.h) continue
      cs = W.getComputedStyle(e)
      bot = Math.max(bot, H - b.t + (parseFloat(cs.marginTop) || 0))
    }
    top = Math.round(top); bot = Math.round(bot)
    if (top === lastTop && bot === lastBot) return
    var stick = atBottom
    lastTop = top; lastBot = bot
    /* v14.0.89: written on #chat-ui (registered as non-inherited in
       webk.css), not on <html>: a custom property on the root restyled
       every element of the page whenever the composer grew a line */
    ui.style.setProperty('--wk-top', top + 'px')
    ui.style.setProperty('--wk-bot', bot + 'px')
    if (stick) toBottom(m)
  }
  function toBottom (m) {
    try {
      var prev = m.style.scrollBehavior
      m.style.scrollBehavior = 'auto'
      m.scrollTop = m.scrollHeight
      m.style.scrollBehavior = prev
    } catch (e) {}
  }
  function measureSoon () { if (!mq) mq = (W.requestAnimationFrame || setTimeout)(measure) }
  var ro = null
  function observeChat () {
    var ui = $('chat-ui'), m = $('messages')
    if (!ui || !m) return
    if (W.ResizeObserver) {
      if (!ro) ro = new W.ResizeObserver(function () { measureSoon() })
      ro.disconnect()
      ro.observe(ui)
      for (var i = 0; i < ui.children.length; i++) if (ui.children[i] !== m) ro.observe(ui.children[i])
    }
    /* read the scroll position once per frame (app.js's scroll hub runs in
       requestAnimationFrame), not inside every scroll event */
    var bottomCheck = function () { atBottom = m.scrollHeight - m.scrollTop - m.clientHeight < 32 }
    if (typeof W.onMsgScroll === 'function') W.onMsgScroll(bottomCheck)
    else m.addEventListener('scroll', bottomCheck, { passive: true })
    /* v14.0.89: what rides up with the emoji panel gets a class, so opening
       the panel restyles those few bars instead of the whole page (a
       ':not(...)' at the end of a selector invalidates every element) */
    var tagKids = function () {
      var after = false
      for (var k = 0; k < ui.children.length; k++) {
        var c = ui.children[k]
        if (c === m) { after = true; continue }
        var ride = after && !/(^|\s)(emoji-panel|gif-panel|sticker-panel)(\s|$)/.test(c.className || '')
        if (ride !== c.classList.contains('wk-epr')) c.classList.toggle('wk-epr', ride)
      }
    }
    tagKids()
    try {
      new MutationObserver(function (recs) {
        var kids = false
        for (var i = 0; i < recs.length; i++) if (recs[i].type === 'childList') kids = true
        if (kids) tagKids()
        if (kids && ro) { ro.disconnect(); ro.observe(ui); for (var j = 0; j < ui.children.length; j++) if (ui.children[j] !== m) ro.observe(ui.children[j]) }
        measureSoon()
      }).observe(ui, { childList: true })
    } catch (e) {}
    measureSoon()
  }

  /* the settings / sidebar overlay sits exactly over the chat list column */
  function sideVar () {
    var s = $('sidebar')
    if (!s) return
    var w = s.offsetWidth
    if (w) root.style.setProperty('--wk-side-w', w + 'px')
    /* v14.0.89: how far the floating list column sits from the window's
       inline-start edge (page padding + folders rail) */
    try {
      var r = s.getBoundingClientRect()
      var x = rtl() ? vw() - r.right : r.left
      if (r.width) root.style.setProperty('--wk-side-x', Math.max(0, Math.round(x)) + 'px')
    } catch (e) {}
  }

  /* ---------------------------------------------------------------
   * Open / close choreography for the app's own containers.
   * Closing is animated on a short-lived snapshot ("ghost") so the
   * app's synchronous hide stays exactly as it was.
   * ------------------------------------------------------------- */
  function ghost (node, host) {
    if (!node || !node.parentNode) return null
    var g = node.cloneNode(true)
    g.classList.remove('hidden')
    g.classList.add('wk-ghost')
    g.setAttribute('aria-hidden', 'true')
    g.style.pointerEvents = 'none'
    var media = g.querySelectorAll('video, audio, iframe, canvas')
    for (var i = 0; i < media.length; i++) {
      var ph = el('div', media[i].className)
      ph.style.cssText = media[i].style.cssText
      media[i].parentNode.replaceChild(ph, media[i])
    }
    ;(host || node.parentNode).insertBefore(g, host ? null : node.nextSibling)
    return g
  }
  function drop (a, g, ms) {
    var rm = function () { if (g && g.parentNode) g.parentNode.removeChild(g) }
    if (a) { a.onfinish = rm; a.oncancel = rm }
    setTimeout(rm, (ms || 400) + 80)
  }
  function watchShown (node, onShow, onHide) {
    if (!node) return
    var was = !node.classList.contains('hidden')
    try {
      new MutationObserver(function () {
        var now = !node.classList.contains('hidden')
        if (now === was) return
        was = now
        try { if (now) onShow(node); else if (onHide) onHide(node) } catch (e) {}
      }).observe(node, { attributes: true, attributeFilter: ['class'] })
    } catch (e) {}
  }
  function originFor (r) {
    var fresh = Date.now() - LP.t < 1500
    var ox = fresh ? Math.min(Math.max(LP.x - r.left, 0), r.width) : r.width / 2
    var oy = fresh ? Math.min(Math.max(LP.y - r.top, 0), r.height) : 0
    return ox + 'px ' + oy + 'px'
  }

  /* context / attach / header menus (#menu) */
  function menuIn (m) {
    if (!canAnim(m) || m.classList.contains('v88-fmenu')) return
    var r = m.getBoundingClientRect()
    if (!r.width) return
    m.style.transformOrigin = originFor(r)
    anim(m, [{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 200, easing: EASE })
    var rx = m.querySelector('.quick-reacts')
    if (rx) {
      var kids = rx.children
      for (var i = 0; i < kids.length && i < 10; i++) {
        anim(kids[i], [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, delay: 40 + i * 22, easing: SPRING, fill: 'backwards' })
      }
    }
  }
  function menuOut (m) {
    if (!canAnim(m) || m.classList.contains('v88-fmenu')) { fabReset(); return }
    var g = ghost(m)
    fabReset()
    if (!g) return
    drop(anim(g, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 150, easing: EASE, fill: 'forwards' }), g, 150)
  }

  /* dialogs (#overlay > #modal) */
  function modalIn (ov) {
    if (!canAnim(ov)) return
    var m = ov.querySelector('.modal')
    anim(ov, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'linear' })
    if (m) {
      var sheet = narrow() && W.getComputedStyle(m).alignSelf === 'flex-end'
      if (!sheet) m.style.transformOrigin = originFor(m.getBoundingClientRect())
      anim(m, sheet
        ? [{ transform: 'translate3d(0,32%,0) scale(.98)', opacity: 0 }, { transform: 'none', opacity: 1 }]
        : [{ transform: 'scale(.84)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
      { duration: 290, easing: 'cubic-bezier(.16,1,.3,1)' })
    }
  }
  function modalOut (ov) {
    if (!canAnim(ov)) return
    var g = ghost(ov)
    if (!g) return
    var m = g.querySelector('.modal')
    if (m) anim(m, [{ transform: 'scale(1)' }, { transform: 'scale(.94)' }], { duration: 160, easing: EASE, fill: 'forwards' })
    drop(anim(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: EASE, fill: 'forwards' }), g, 160)
  }

  /* main menu (hamburger) — shown as a WebK dropdown */
  function drawerIn (wrapEl) {
    if (isOn()) { try { ddBuild($('drawer')); ddPlace() } catch (e) {} }
    if (!canAnim(wrapEl)) return
    var d = wrapEl.querySelector('.drawer')
    if (!d) return
    d.style.transformOrigin = (rtl() ? 'right' : 'left') + ' top'
    anim(d, [{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: EASE })
  }
  function drawerOut (wrapEl) {
    if (!canAnim(wrapEl)) return
    var g = ghost(wrapEl)
    if (!g) return
    var d = g.querySelector('.drawer')
    drop(anim(d || g, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 160, easing: EASE, fill: 'forwards' }), g, 160)
  }

  /* settings: a sliding page over the chat list (desktop) or full screen */
  function pageShift () { return (rtl() ? -1 : 1) }
  function settingsIn (s) {
    if (!canAnim(s)) return
    sideVar()
    var d = pageShift()
    if (narrow()) anim(s, [{ transform: 'translate3d(' + (d * 100) + '%,0,0)' }, { transform: 'none' }], { duration: 300, easing: DECEL })
    else anim(s, [{ transform: 'translate3d(' + (d * 48) + 'px,0,0)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: DECEL })
  }
  function settingsOut (s) {
    if (!canAnim(s)) return
    var g = ghost(s)
    if (!g) return
    var d = pageShift()
    if (narrow()) drop(anim(g, [{ transform: 'none' }, { transform: 'translate3d(' + (d * 100) + '%,0,0)' }], { duration: 260, easing: EASE, fill: 'forwards' }), g, 260)
    else drop(anim(g, [{ transform: 'none', opacity: 1 }, { transform: 'translate3d(' + (d * 40) + 'px,0,0)', opacity: 0 }], { duration: 200, easing: EASE, fill: 'forwards' }), g, 200)
  }
  /* settings sub-pages (settings6 dispatches settings6-nav before / after render) */
  var pageGhost = null
  W.addEventListener('settings6-nav', function (ev) {
    try {
      var det = ev.detail || {}
      var body = $('settings-body'), s = $('settings')
      if (!body || !s || s.classList.contains('hidden') || !canAnim(body)) { pageGhost = null; return }
      if (det.phase === 'before') {
        if (pageGhost && pageGhost.parentNode) pageGhost.parentNode.removeChild(pageGhost)
        var g = body.cloneNode(true)
        g.removeAttribute('id')
        g.classList.add('wk-ghost', 'wk-page-ghost')
        g.setAttribute('aria-hidden', 'true')
        g.style.pointerEvents = 'none'
        var st = body.scrollTop
        g.style.top = body.offsetTop + 'px'
        body.parentNode.insertBefore(g, body.nextSibling)
        g.scrollTop = st
        pageGhost = g
        return
      }
      var dir = det.dir || 1
      var d = pageShift() * dir
      anim(body, [{ transform: 'translate3d(' + (d * 100) + '%,0,0)' }, { transform: 'none' }], { duration: 320, easing: DECEL })
      if (pageGhost) {
        var pg = pageGhost
        pageGhost = null
        drop(anim(pg, [{ transform: 'none', opacity: 1 }, { transform: 'translate3d(' + (-d * 28) + '%,0,0)', opacity: 0 }], { duration: 320, easing: DECEL, fill: 'forwards' }), pg, 320)
      }
    } catch (e) {}
  })

  /* Profile: the same anchored, reversible surface motion as menus.
     The app still owns visibility and focus; only a non-interactive snapshot
     is used for closing so a quick reopen never delays navigation. */
  function rememberInfoBox (p) {
    var r = p.getBoundingClientRect()
    if (r.width && r.height) p.__wkInfoBox = { left:r.left, top:r.top, width:r.width, height:r.height }
  }
  function infoIn (p) {
    if (!canAnim(p)) return
    if (p.__wkInfoGhost && p.__wkInfoGhost.parentNode) p.__wkInfoGhost.remove()
    p.__wkInfoGhost = null
    rememberInfoBox(p)
    var r = p.getBoundingClientRect()
    p.__wkInfoOrigin = originFor(r)
    p.style.transformOrigin = p.__wkInfoOrigin
    var d = pageShift()
    anim(p, [
      { transform:'translate3d(' + (d * 18) + 'px,0,0) scale(.96)', opacity:0 },
      { transform:'translate3d(0,0,0) scale(1)', opacity:1 }
    ], { duration:280, easing:'cubic-bezier(.16,1,.3,1)' })
  }
  function infoOut (p) {
    if (!canAnim(p) || !p.__wkInfoBox) return
    var r = p.__wkInfoBox, g = ghost(p)
    if (!g) return
    p.__wkInfoGhost = g
    /* A fixed, measured ghost never takes up a second flex column. */
    g.removeAttribute('id')
    g.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id') })
    g.style.cssText += ';position:fixed!important;inset:auto!important;margin:0!important;left:' + r.left + 'px!important;top:' + r.top + 'px!important;width:' + r.width + 'px!important;max-width:none!important;height:' + r.height + 'px!important;z-index:95!important;transform-origin:' + (p.__wkInfoOrigin || 'center center') + ';pointer-events:none!important'
    var d = pageShift()
    drop(anim(g, [
      { transform:'translate3d(0,0,0) scale(1)', opacity:1 },
      { transform:'translate3d(' + (d * 12) + 'px,0,0) scale(.96)', opacity:0 }
    ], { duration:180, easing:EASE, fill:'forwards' }), g, 180)
  }

  /* Secondary profile / group dialogs are made dynamically by other modules.
     Mark only those known surfaces, leaving their close handlers untouched. */
  function wireSecondaryDialogs () {
    if (!D.body || !W.MutationObserver) return
    function prepare (back) {
      if (!isOn() || reduced() || !back.classList || !back.matches('.sec-back, .gm-back')) return
      var card = back.querySelector('.sec-modal, .gm-card')
      if (!card) return
      var r = card.getBoundingClientRect()
      card.style.transformOrigin = r.width && r.height ? originFor(r) : 'center center'
      back.classList.add('wk-motion-dialog')
    }
    new MutationObserver(function (changes) {
      changes.forEach(function (change) {
        for (var i = 0; i < change.addedNodes.length; i++) {
          var n = change.addedNodes[i]
          if (n.nodeType === 1) prepare(n)
        }
      })
    }).observe(D.body, { childList:true })
  }

  /* emoji / sticker panel */
  function emojiIn (p) {
    if (!canAnim(p)) return
    /* phones: it comes up like the keyboard, in step with the composer (CSS, 260ms) */
    if (narrow()) { anim(p, [{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], { duration: 260, easing: DECEL }); return }
    p.style.transformOrigin = (rtl() ? 'right' : 'left') + ' bottom'
    anim(p, [{ transform: 'scale(.86)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 200, easing: EASE })
  }
  function toastIn (t) {
    if (!canAnim(t)) return
    anim(t, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: DECEL })
  }

  /* Search choreography: animate the live bar on entry; a non-interactive,
     short-lived snapshot handles exit without changing the app's logic. */
  var searchExit = null, searchRect = null
  function searchIn (p) {
    if (searchExit) { searchExit.remove(); searchExit = null }
    if (!canAnim(p)) return
    var r = p.getBoundingClientRect()
    if (!r.width || !r.height) return
    searchRect = { left:r.left, top:r.top, width:r.width, height:r.height }
    anim(p, [{opacity:0,transform:'translateY(-8px) scaleY(.94)'},{opacity:1,transform:'none'}], {duration:220,easing:DECEL})
  }
  function searchOut (p) {
    if (!canAnim(p) || !searchRect || !p.parentElement || !p.parentElement.getBoundingClientRect().width) return
    if (searchExit) searchExit.remove()
    var g = p.cloneNode(true), r = searchRect
    g.removeAttribute('id'); g.classList.remove('hidden'); g.classList.add('wk-ghost')
    g.setAttribute('aria-hidden','true'); g.setAttribute('inert','')
    g.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id') })
    g.style.cssText = 'position:fixed;pointer-events:none;z-index:999;box-sizing:border-box;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;margin:0;'
    D.body.appendChild(g); searchExit = g
    var a = anim(g, [{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-8px) scaleY(.94)'}], {duration:180,easing:EASE})
    drop(a,g,180); setTimeout(function () { if (searchExit === g) searchExit = null },260)
  }
  function wireSearchMotion () {
    var bar = $('chat-search'), field = $('search')
    watchShown(bar, searchIn, searchOut)
    if (field && field.parentElement) {
      var wrap = field.parentElement
      ;['focus','blur'].forEach(function (event) {
        field.addEventListener(event, function () {
          if (!canAnim(wrap)) return
          anim(wrap, event === 'focus' ? [{transform:'scale(.985)'},{transform:'scale(1)'}] : [{transform:'scale(1.01)'},{transform:'scale(1)'}], {duration:200,easing:DECEL})
        })
      })
    }
  }

  function wirePanels () {
    wireSearchMotion()
    watchShown($('menu'), menuIn, menuOut)
    watchShown($('overlay'), modalIn, modalOut)
    watchShown($('drawer-wrap'), drawerIn, drawerOut)
    watchShown($('settings'), settingsIn, settingsOut)
    watchShown($('info-pane'), function (p) { infoIn(p); measureSoon() }, function (p) { infoOut(p); measureSoon() })
    watchShown($('emoji-panel'), emojiIn, null)
    watchShown($('toast'), toastIn, null)
  }

  /* ---------------------------------------------------------------
   * Main menu → WebK dropdown with a "More ▸" second page.
   * buildDrawer() and every wrapper around it still run untouched; the
   * finished list is only regrouped. Items other modules add later are
   * picked up by an observer, so nothing ever goes missing.
   * ------------------------------------------------------------- */
  var DD_P1 = /ذخیره|saved|^(مخاطبین|contacts)$|^(تنظیمات|settings)$/i
  function ddPage (it) {
    if (it.classList.contains('call-log-item') || it.classList.contains('e2e-drawer')) return 1
    if (it.querySelector('.di-end')) return 2
    return DD_P1.test((it.textContent || '').trim()) ? 1 : 2
  }
  function ddItem (icn, label, fn, cls) {
    var e = el('div', 'drawer-item wk-dd-x' + (cls ? ' ' + cls : ''))
    var i = el('span', 'di-icon'); i.innerHTML = ic(icn, 22)
    e.appendChild(i)
    e.appendChild(el('span', '', label))
    if (fn) e.onclick = fn
    return e
  }
  function ddClose () { try { if (typeof W.closeDrawer === 'function') W.closeDrawer(); else $('drawer-wrap').classList.add('hidden') } catch (e) {} }
  function ddShow (d, n) {
    var pages = d.querySelector('.wk-dd-pages')
    if (!pages) return
    var p1 = pages.querySelector('.wk-dd-page.p1'), p2 = pages.querySelector('.wk-dd-page.p2')
    var from = n === 2 ? p1 : p2, to = n === 2 ? p2 : p1
    if (!from || !to || to.classList.contains('on')) return
    var h0 = pages.offsetHeight
    from.classList.remove('on'); to.classList.add('on')
    var h1 = pages.offsetHeight
    if (!canAnim(pages)) return
    var s = pageShift() * (n === 2 ? 1 : -1)
    from.classList.add('wk-dd-leaving')
    var a = anim(to, [{ transform: 'translate3d(' + (s * 100) + '%,0,0)' }, { transform: 'none' }], { duration: 260, easing: DECEL })
    anim(from, [{ transform: 'none', opacity: 1 }, { transform: 'translate3d(' + (-s * 35) + '%,0,0)', opacity: 0 }], { duration: 260, easing: DECEL, fill: 'forwards' })
    anim(pages, [{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 260, easing: DECEL })
    var done = function () { from.classList.remove('wk-dd-leaving'); try { from.getAnimations().forEach(function (x) { x.cancel() }) } catch (e) {} }
    if (a) { a.onfinish = done; a.oncancel = done } else done()
  }
  function ddBuild (d) {
    if (!d || !isOn()) return
    var kids = [].slice.call(d.children)
    var loose = kids.filter(function (k) { return k.classList.contains('drawer-item') || k.classList.contains('drawer-me') })
    var pages = d.querySelector(':scope > .wk-dd-pages')
    if (!loose.length) return
    if (!pages) {
      d.classList.add('wk-dd')
      pages = el('div', 'wk-dd-pages')
      var p1 = el('div', 'wk-dd-page p1 on'), p2 = el('div', 'wk-dd-page p2')
      var more = ddItem('chevronEnd', tr('بیشتر', 'More'), function (e) { if (e) e.stopPropagation(); ddShow(d, 2) }, 'wk-dd-more')
      more.querySelector('.di-icon').innerHTML = ic('more', 22)
      var arrow = el('span', 'wk-dd-arrow'); arrow.innerHTML = ic('chevronEnd', 18)
      more.appendChild(arrow)
      var backRow = ddItem('back', tr('بیشتر', 'More'), function (e) { if (e) e.stopPropagation(); ddShow(d, 1) }, 'wk-dd-back')
      p1.appendChild(more)
      p2.appendChild(backRow)
      p2.appendChild(el('div', 'wk-dd-sep'))
      pages.appendChild(p1); pages.appendChild(p2)
      var foot = d.querySelector(':scope > .drawer-footer')
      d.insertBefore(pages, foot || null)
      /* extras WebK keeps in its menu */
      try {
        if (W.ACCOUNTS && typeof W.ACCOUNTS.open === 'function') {
          var acc = ddItem('userPlus', tr('افزودن حساب', 'Add Account'), function () { ddClose(); W.ACCOUNTS.open() }, 'wk-dd-acc')
          p1.insertBefore(acc, more)
        }
      } catch (e) {}
      try {
        if (typeof SET !== 'undefined' && SET) {
          var sw = typeof W.switchEl === 'function' ? W.switchEl(SET.animations !== false, function (on) {
            SET.animations = on
            try { if (typeof W.saveSet === 'function') W.saveSet(); else if (typeof saveSet === 'function') saveSet() } catch (e) {}
            try { if (typeof W.applyLook === 'function') W.applyLook() } catch (e) {}
          }) : null
          if (sw) {
            var an = ddItem('magic', tr('انیمیشن‌ها', 'Animations'), function () { sw.click() }, 'wk-dd-anim')
            sw.classList.add('di-end')
            an.appendChild(sw)
            p2.appendChild(an)
          }
        }
      } catch (e) {}
    }
    var pg1 = pages.querySelector('.p1'), pg2 = pages.querySelector('.p2')
    var moreRow = pg1.querySelector('.wk-dd-more'), animRow = pg2.querySelector('.wk-dd-anim')
    for (var i = 0; i < loose.length; i++) {
      var it = loose[i]
      if (it.classList.contains('drawer-me')) { pg1.insertBefore(it, pg1.firstChild); continue }
      var t = (it.textContent || '').trim()
      if (/خروج از حساب|log out/i.test(t)) it.classList.add('wk-danger')
      if (ddPage(it) === 1) pg1.insertBefore(it, moreRow)
      else if (it.querySelector('.di-end') && animRow) pg2.insertBefore(it, animRow)
      else pg2.appendChild(it)
    }
    /* the order WebK uses: account, add account, saved, contacts, calls … settings, more */
    var acc2 = pg1.querySelector('.wk-dd-acc'), me = pg1.querySelector('.drawer-me')
    if (acc2 && me && me.nextSibling !== acc2) pg1.insertBefore(acc2, me.nextSibling)
    var setRow = null
    for (var j = 0; j < pg1.children.length; j++) {
      var c = pg1.children[j]
      if (/^(تنظیمات|settings)$/i.test((c.textContent || '').trim())) { setRow = c; break }
    }
    if (setRow && setRow.nextSibling !== moreRow) pg1.insertBefore(setRow, moreRow)
    if (animRow) {
      /* log out stays last */
      var out = pg2.querySelector('.wk-danger')
      if (out && out.nextSibling) pg2.appendChild(out)
    }
  }
  function ddWire () {
    var d = $('drawer')
    if (!d || d.__wk) return
    d.__wk = true
    try {
      new MutationObserver(function () { if (isOn()) ddBuild(d) }).observe(d, { childList: true })
    } catch (e) {}
  }
  function ddPlace () {
    var b = $('menu-btn'), d = $('drawer')
    /* v14.0.89: with the folders rail the burger lives at the top of the rail */
    var rb = D.body.classList.contains('wk-has-rail') ? D.querySelector('#wk-rail .wk-rail-burger') : null
    if (rb && rb.getBoundingClientRect().width) b = rb
    if (!b || !d) return
    var r = b.getBoundingClientRect()
    var x = rtl() ? vw() - r.right : r.left
    root.style.setProperty('--wk-dd-x', Math.max(8, Math.round(x)) + 'px')
    root.style.setProperty('--wk-dd-y', Math.round(r.bottom + 6) + 'px')
    var p = d.querySelector('.wk-dd-pages')
    if (p) {
      var p1 = p.querySelector('.p1'), p2 = p.querySelector('.p2')
      if (p1 && p2 && !p1.classList.contains('on')) { p2.classList.remove('on'); p1.classList.add('on') }
    }
  }

  /* ---------------------------------------------------------------
   * Pencil button → WebK "new" menu (channel / group / private chat)
   * ------------------------------------------------------------- */
  function fabOpen (f) {
    if (typeof W.showMenu !== 'function') return false
    var r = f.getBoundingClientRect()
    var items = []
    if (typeof W.groupModal === 'function') {
      items.push({ icon: 'megaphone', label: tr('کانال جدید', 'New Channel'), fn: function () { W.groupModal('channel') } })
      items.push({ icon: 'users', label: tr('گروه جدید', 'New Group'), fn: function () { W.groupModal('group') } })
    }
    items.push({ icon: 'user', label: tr('گفتگوی خصوصی جدید', 'New Private Chat'), fn: function () { if (typeof W.contactsModal === 'function') W.contactsModal() } })
    LP.x = r.left + r.width / 2; LP.y = r.top + r.height / 2; LP.t = Date.now()
    W.showMenu(rtl() ? r.left : r.right, r.top, items, { above: true, alignEnd: !rtl() })
    var m = $('menu')
    if (m) {
      m.classList.add('wk-fab-menu')
      m.classList.remove('as-sheet')
      var mr = m.getBoundingClientRect()
      m.style.transformOrigin = (rtl() ? '0' : mr.width + 'px') + ' ' + mr.height + 'px'
    }
    f.classList.add('wk-open')
    return true
  }
  D.addEventListener('click', function (e) {
    if (!isOn()) return
    var f = e.target && e.target.closest ? e.target.closest('#new-chat') : null
    if (!f) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (f.classList.contains('wk-open')) { try { W.hideMenu() } catch (er) {} return }
    if (!fabOpen(f)) { try { W.contactsModal() } catch (er) {} }
  }, true)
  function fabReset () {
    var f = $('new-chat'), m = $('menu')
    if (f) f.classList.remove('wk-open')
    if (m) m.classList.remove('wk-fab-menu')
  }
  /* WebK hides the pencil while the list scrolls down and brings it back on the way up */
  function fabScroll () {
    var list = $('chat-list'), f = $('new-chat')
    if (!list || !f) return
    var last = 0
    list.addEventListener('scroll', function () {
      if (!isOn()) return
      var y = list.scrollTop
      if (Math.abs(y - last) < 6) return
      f.classList.toggle('wk-hide', y > last && y > 80)
      last = y
    }, { passive: true })
  }

  /* ---------------------------------------------------------------
   * Phones: the chat slides in from the inline-end edge over the list
   * (which drifts 25% the other way under a shade), and slides back out
   * on "back" or with an edge swipe.  tg22.js keeps deciding the layout;
   * while html.wk-nav is set it simply leaves the list visible.
   * ------------------------------------------------------------- */
  var NAV = { closing: false, bypass: false, anims: [], quietUntil: 0 }
  function navDir () { return rtl() ? -1 : 1 }
  function navShade () {
    var s = $('wk-shade')
    if (!s) {
      s = el('div', 'wk-shade'); s.id = 'wk-shade'; s.setAttribute('aria-hidden', 'true')
      var m = $('main'); (m || D.body).appendChild(s)
    }
    return s
  }
  function tg22 () { try { if (typeof W.__tg22apply === 'function') W.__tg22apply() } catch (e) {} }
  function navStart () { root.classList.add('wk-nav'); tg22() }
  function navStop () {
    for (var i = 0; i < NAV.anims.length; i++) { try { NAV.anims[i].cancel() } catch (e) {} }
    NAV.anims = []
    var side = $('sidebar'), pane = $('chat-pane'), sh = $('wk-shade')
    if (side) { side.style.removeProperty('transform'); side.style.removeProperty('transition') }
    if (pane) { pane.style.removeProperty('transform'); pane.style.removeProperty('transition') }
    if (sh) sh.style.opacity = ''
    root.classList.remove('wk-nav')
    tg22()
  }
  function navTrack (a) { if (a) NAV.anims.push(a); return a }
  function navOpen () {
    var side = $('sidebar'), pane = $('chat-pane')
    if (!side || !pane || !canAnim(pane)) return
    navStop()
    navStart()
    var d = navDir(), sh = navShade()
    var o = { duration: 340, easing: DECEL }
    var a = navTrack(anim(pane, [{ transform: 'translate3d(' + (d * 100) + '%,0,0)' }, { transform: 'translate3d(0,0,0)' }], o))
    navTrack(anim(side, [{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(' + (-d * 25) + '%,0,0)' }], o))
    navTrack(anim(sh, [{ opacity: 0 }, { opacity: 1 }], o))
    if (a) a.onfinish = function () { navStop() }
    else navStop()
  }
  function navReallyClose () {
    NAV.bypass = true
    try { var b = $('back'); if (b) b.click() } catch (e) {}
    NAV.bypass = false
  }
  /* animate the chat away, then let the app close it.  `from` = current offset in px (swipe) */
  function navClose (from, v) {
    var side = $('sidebar'), pane = $('chat-pane')
    if (!side || !pane) { navReallyClose(); return }
    NAV.closing = true
    var S0 = W.S, id = S0 ? S0.active : null
    var d = navDir(), w = vw() || 1, sh = navShade()
    var p = Math.max(0, Math.min(1, (from || 0) / w))
    if (!from) { navStop(); navStart() }
    var ms = Math.max(140, Math.round(300 * (1 - p) / Math.max(1, (v || 0) * 1.6)))
    var o = { duration: ms, easing: from ? 'cubic-bezier(.25,.6,.35,1)' : EASE, fill: 'forwards' }
    var a = navTrack(anim(pane, [{ transform: 'translate3d(' + (d * (from || 0)) + 'px,0,0)' }, { transform: 'translate3d(' + (d * 100) + '%,0,0)' }], o))
    navTrack(anim(side, [{ transform: 'translate3d(' + (-d * 25 * (1 - p)) + '%,0,0)' }, { transform: 'translate3d(0,0,0)' }], o))
    navTrack(anim(sh, [{ opacity: 1 - p }, { opacity: 0 }], o))
    pane.style.removeProperty('transform'); side.style.removeProperty('transform'); sh.style.opacity = ''
    var fin = function () {
      /* v14.0.89: the list has already slid back in. Closing the chat flips
         #main's class, and the watcher below must not mistake that for an
         unanimated close and play the list's slide a second time. */
      NAV.quietUntil = Date.now() + 700
      var S1 = W.S, main = $('main')
      if (main && main.classList.contains('chat-open') && (!S1 || S1.active === id)) navReallyClose()
      NAV.closing = false
      navStop()
    }
    if (a) a.onfinish = fin
    else fin()
  }
  function navCancel (from) {
    var side = $('sidebar'), pane = $('chat-pane'), sh = navShade()
    if (!side || !pane) { navStop(); return }
    var d = navDir(), w = vw() || 1, p = Math.max(0, Math.min(1, from / w))
    var o = { duration: 220, easing: DECEL, fill: 'forwards' }
    var a = navTrack(anim(pane, [{ transform: 'translate3d(' + (d * from) + 'px,0,0)' }, { transform: 'translate3d(0,0,0)' }], o))
    navTrack(anim(side, [{ transform: 'translate3d(' + (-d * 25 * (1 - p)) + '%,0,0)' }, { transform: 'translate3d(' + (-d * 25) + '%,0,0)' }], o))
    navTrack(anim(sh, [{ opacity: 1 - p }, { opacity: 1 }], o))
    pane.style.removeProperty('transform'); side.style.removeProperty('transform'); sh.style.opacity = ''
    if (a) a.onfinish = navStop
    else navStop()
  }
  function navBusyOverlay () {
    var ov = $('overlay'), ip = $('info-pane'), st = $('settings'), m = $('menu')
    if (ov && !ov.classList.contains('hidden')) return true
    if (st && !st.classList.contains('hidden')) return true
    if (m && !m.classList.contains('hidden')) return true
    if (ip && !ip.classList.contains('hidden')) return true
    return !!D.querySelector('.mv8.on, .av-viewer, .ped.on, .send-effect-overlay')
  }
  /* "back" (button, Android back, goBack()) → animated */
  D.addEventListener('click', function (e) {
    if (NAV.bypass || !isOn() || !narrow()) return
    var b = e.target && e.target.closest ? e.target.closest('#back') : null
    if (!b) return
    var main = $('main')
    if (!main || !main.classList.contains('chat-open') || !canAnim($('chat-pane'))) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (!NAV.closing) navClose(0, 0)
  }, true)
  function navWatch () {
    var main = $('main')
    if (!main) return
    var was = main.classList.contains('chat-open')
    try {
      new MutationObserver(function () {
        var now = main.classList.contains('chat-open')
        if (now === was) return
        was = now
        if (!isOn() || !narrow()) return
        if (now) navOpen()
        else if (!NAV.closing && !root.classList.contains('wk-nav') && Date.now() > (NAV.quietUntil || 0)) {
          var side = $('sidebar')
          if (side && canAnim(side)) anim(side, [{ transform: 'translate3d(' + (-navDir() * 20) + '%,0,0)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: DECEL })
        }
      }).observe(main, { attributes: true, attributeFilter: ['class'] })
    } catch (e) {}
  }
  /* edge swipe from the inline-start edge back to the list */
  function navSwipe () {
    var st = null
    D.addEventListener('touchstart', function (e) {
      st = null
      if (!isOn() || !narrow() || reduced() || NAV.closing || e.touches.length !== 1) return
      var main = $('main')
      if (!main || !main.classList.contains('chat-open') || navBusyOverlay()) return
      var t = e.touches[0]
      var edge = rtl() ? vw() - t.clientX : t.clientX
      if (edge > 30) return
      st = { x: t.clientX, y: t.clientY, on: false, lx: t.clientX, lt: Date.now(), v: 0, dx: 0 }
    }, { passive: true, capture: true })
    D.addEventListener('touchmove', function (e) {
      if (!st) return
      var t = e.touches[0]
      var dx = (t.clientX - st.x) * navDir(), dy = Math.abs(t.clientY - st.y)
      if (!st.on) {
        if (Math.abs(dx) < 8 && dy < 8) return
        if (dy > Math.abs(dx) || dx <= 0) { st = null; return }
        st.on = true
        navStop(); navStart()
        var sh0 = navShade(); sh0.style.opacity = '1'
      }
      var now = Date.now(), dt = Math.max(1, now - st.lt)
      st.v = 0.7 * st.v + 0.3 * (((t.clientX - st.lx) * navDir()) / dt)
      st.lx = t.clientX; st.lt = now
      var w = vw() || 1, x = Math.max(0, Math.min(dx, w)), p = x / w, d = navDir()
      st.dx = x
      var pane = $('chat-pane'), side = $('sidebar'), sh = navShade()
      if (pane) pane.style.setProperty('transform', 'translate3d(' + (d * x) + 'px,0,0)')
      if (side) side.style.setProperty('transform', 'translate3d(' + (-d * 25 * (1 - p)) + '%,0,0)')
      sh.style.opacity = String(1 - p)
    }, { passive: true, capture: true })
    var end = function () {
      if (!st) return
      var s = st
      st = null
      if (!s.on) return
      var w = vw() || 1
      if (s.dx > w * 0.38 || (s.v > 0.35 && s.dx > 24)) navClose(s.dx, s.v)
      else navCancel(s.dx)
    }
    D.addEventListener('touchend', end, { passive: true, capture: true })
    D.addEventListener('touchcancel', end, { passive: true, capture: true })
  }

  /* ---------------------------------------------------------------
   * Desktop: switching chats fades the new conversation in
   * ------------------------------------------------------------- */
  function wrapOpenChat () {
    return wrap('openChat', function (orig) {
      return function (id) {
        var S0 = W.S, prev = S0 ? S0.active : null
        var ui = $('chat-ui'), hidden = ui ? ui.classList.contains('hidden') : false
        var r = orig.apply(this, arguments)
        try {
          if (isOn() && !narrow()) {
            var m = $('messages')
            if (hidden && ui && !ui.classList.contains('hidden') && canAnim(ui)) anim(ui, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'linear' })
            else if (prev && prev !== id && m && canAnim(m)) anim(m, [{ opacity: 0, transform: 'translate3d(0,12px,0)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: DECEL })
          }
        } catch (e) {}
        return r
      }
    })
  }

  /* ---------------------------------------------------------------
   * Chat list: rows glide to their new place (FLIP), unread badges pop
   * ------------------------------------------------------------- */
  function listSnap (list) {
    if (!list || list.classList.contains('hidden') || !canAnim(list)) return null
    var lr = list.getBoundingClientRect()
    if (!lr.height || !lr.width) return null
    var pos = {}, bad = {}, kids = list.children, n = Math.min(kids.length, 160), any = false
    for (var i = 0; i < n; i++) {
      var k = kids[i], id = k.getAttribute('data-chat-id')
      if (!id) continue
      var r = k.getBoundingClientRect()
      if (r.bottom < lr.top - 200 || r.top > lr.bottom + 200) continue
      pos[id] = r.top
      var bd = k.querySelector('.ci-last .badge:not(.reaction-badge)')
      bad[id] = bd ? bd.textContent : ''
      any = true
    }
    return any ? { pos: pos, bad: bad, top: lr.top, bottom: lr.bottom } : { pos: pos, bad: bad, top: lr.top, bottom: lr.bottom, empty: true }
  }
  function listPlay (list, P) {
    var kids = list.children, n = Math.min(kids.length, 160), jobs = [], pops = []
    for (var i = 0; i < n; i++) {
      var k = kids[i], id = k.getAttribute('data-chat-id')
      if (!id) continue
      var r = k.getBoundingClientRect()
      if (r.bottom < P.top || r.top > P.bottom) continue
      if (Object.prototype.hasOwnProperty.call(P.pos, id)) {
        var dy = P.pos[id] - r.top
        if (Math.abs(dy) > 1) jobs.push([k, dy])
        var bd = k.querySelector('.ci-last .badge:not(.reaction-badge)')
        var tx = bd ? bd.textContent : ''
        if (bd && tx !== P.bad[id]) pops.push(bd)
      } else if (!P.empty) jobs.push([k, null])
    }
    if (jobs.length > 40) return
    for (var j = 0; j < jobs.length; j++) {
      var job = jobs[j]
      if (job[1] === null) anim(job[0], [{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: DECEL })
      else anim(job[0], [{ transform: 'translate3d(0,' + job[1] + 'px,0)' }, { transform: 'none' }], { duration: 320, easing: EASE })
    }
    for (var q = 0; q < pops.length && q < 20; q++) anim(pops[q], [{ transform: 'scale(.3)' }, { transform: 'scale(1.18)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 320, easing: EASE })
  }
  function wrapChatList () {
    return wrap('renderChatList', function (orig) {
      return function () {
        var list = $('chat-list'), P = null
        try { if (isOn() && !(TAB && TAB.folder)) P = listSnap(list) } catch (e) { P = null }
        var r = orig.apply(this, arguments)
        try { if (P && list) listPlay(list, P) } catch (e) {}
        return r
      }
    })
  }

  /* ---------------------------------------------------------------
   * Tabs (chat folders, profile media): the pill slides to the new tab;
   * changing folder slides the list in from the side of the new tab.
   * ------------------------------------------------------------- */
  var TAB = null
  function tabPill (to, fromRect) {
    if (!to || !fromRect || !canAnim(to)) return
    var r = to.getBoundingClientRect()
    if (!r.width) return
    to.style.setProperty('--wk-pill-x', (fromRect.left - r.left) + 'px')
    to.style.setProperty('--wk-pill-s', String(fromRect.width / r.width))
    to.classList.remove('wk-pill-go')
    void to.offsetWidth
    to.classList.add('wk-pill-go')
    clearTimeout(to.__wkPill)
    to.__wkPill = setTimeout(function () { to.classList.remove('wk-pill-go') }, 420)
  }
  D.addEventListener('click', function (e) {
    if (!isOn() || !e.target || !e.target.closest) return
    var t = e.target.closest('.folder-tab, .mt-tab')
    if (!t || t.disabled) return
    var bar = t.parentNode
    if (!bar) return
    var folder = t.classList.contains('folder-tab')
    var cur = bar.querySelector(folder ? '.folder-tab.active' : '.mt-tab.on')
    if (!cur || cur === t) return
    var tabs = [].slice.call(bar.children)
    TAB = { bar: bar, folder: folder, rect: cur.getBoundingClientRect(), from: tabs.indexOf(cur), to: tabs.indexOf(t) }
    var job = TAB
    ;(W.requestAnimationFrame || setTimeout)(function () {
      if (TAB !== job) return
      TAB = null
      try {
        var now = job.bar.querySelector(job.folder ? '.folder-tab.active' : '.mt-tab.on')
        if (!now) return
        tabPill(now, job.rect)
        try { now.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }) } catch (er) {}
        var host = job.folder ? $('chat-list') : (job.bar.nextElementSibling && job.bar.nextElementSibling.classList.contains('mt-body') ? job.bar.nextElementSibling : null)
        if (host && canAnim(host) && job.from !== job.to) {
          var d = (job.to > job.from ? 1 : -1) * navDir()
          anim(host, [{ opacity: 0, transform: 'translate3d(' + (d * 14) + '%,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: DECEL })
        }
      } catch (er) {}
    })
  }, true)

  /* ---------------------------------------------------------------
   * v14.0.89 — Folders rail (desktop), as in the new Telegram Web:
   * the folders move out of the chat list into a narrow translucent
   * column at the window's inline-start edge, the menu button on top.
   * The rail only mirrors the folder chips (#folders) — a click on a
   * rail item clicks the chip, so app.js keeps owning the logic.
   * ------------------------------------------------------------- */
  var RAIL_MIN = 1000
  var RAIL_IC = {
    all: '<path d="M9.5 3C5.36 3 2 5.91 2 9.5c0 1.6.67 3.07 1.78 4.2-.15 1.1-.68 2.08-1.48 2.86a.4.4 0 0 0 .3.69c1.66-.07 3.03-.62 4.04-1.35.9.28 1.85.43 2.86.43 4.14 0 7.5-2.91 7.5-6.5S13.64 3 9.5 3z"/><path d="M19.2 9.4c.2.68.3 1.38.3 2.1 0 4.42-4.03 8-9 8-.36 0-.72-.02-1.07-.06 1.36 1.58 3.58 2.6 6.07 2.6.86 0 1.68-.12 2.45-.35.86.62 2.03 1.09 3.45 1.15a.35.35 0 0 0 .26-.6 4.2 4.2 0 0 1-1.27-2.45A5.6 5.6 0 0 0 22 15.6c0-2.42-1.06-4.7-2.8-6.2z" opacity=".55"/>',
    unread: '<path d="M12 3.5c1.02 0 2 .14 2.93.4A4.5 4.5 0 0 0 20.6 10c.27.82.4 1.66.4 2.5 0 4.7-4.03 8.5-9 8.5-1.2 0-2.34-.22-3.39-.62-1.2.86-2.82 1.5-4.78 1.58a.45.45 0 0 1-.34-.77 5.6 5.6 0 0 0 1.62-3.24A8.2 8.2 0 0 1 3 12C3 7.3 7.03 3.5 12 3.5z"/><circle cx="19" cy="5" r="3"/>',
    private: '<path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4.42 0-8 2.24-8 5v.5c0 .83.67 1.5 1.5 1.5h13c.83 0 1.5-.67 1.5-1.5V19c0-2.76-3.58-5-8-5z"/>',
    groups: '<path d="M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7.5 0a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 13.5c-3.9 0-7 1.97-7 4.4v.6c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-.6c0-2.43-3.1-4.4-7-4.4zm7.5 0c-.56 0-1.1.05-1.6.13 1.3.98 2.1 2.29 2.1 3.77v.6c0 .53-.1 1.03-.29 1.5h4.79c.83 0 1.5-.67 1.5-1.5v-.4c0-2.2-2.7-4.1-6.5-4.1z"/>',
    channels: '<path d="M18 4.6v14.8a1 1 0 0 1-1.52.85L12.3 17.6H10.6l.83 3.1A1.05 1.05 0 0 1 10.42 22H8.9a1.3 1.3 0 0 1-1.25-.95l-1.1-3.45H5.6A3.6 3.6 0 0 1 2 14v-4a3.6 3.6 0 0 1 3.6-3.6h6.7l4.18-2.65A1 1 0 0 1 18 4.6z"/><path d="M20.6 9.2c.5 0 .9.4.9.9v3.8a.9.9 0 1 1-1.8 0v-3.8c0-.5.4-.9.9-.9z"/>',
    archived: '<path d="M4 3.5h16A2 2 0 0 1 22 5.5v1.6a1.6 1.6 0 0 1-1 1.48V18a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18V8.58A1.6 1.6 0 0 1 2 7.1V5.5a2 2 0 0 1 2-2zm5 7.5a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2H9z"/>',
    folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.88c.66 0 1.3.26 1.77.73L12.4 6h6.1A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11z"/>'
  }
  function railSvg (k) {
    return '<svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">' + (RAIL_IC[k] || RAIL_IC.folder) + '</svg>'
  }
  function railWanted () {
    if (!isOn() || vw() < RAIL_MIN || lsGet('wkRail') === '0') return false
    var bar = $('folders')
    return !!(bar && !bar.classList.contains('hidden') && bar.querySelectorAll('.folder-tab').length > 1)
  }
  var railQ = 0
  function railSoon () {
    if (railQ) return
    railQ = (W.requestAnimationFrame || setTimeout)(function () { railQ = 0; try { railSync() } catch (e) { if (W.console) console.warn('[webk rail]', e) } })
  }
  function railEsc (s) { try { return W.CSS && W.CSS.escape ? W.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&') } catch (e) { return s } }
  function railTab (it) {
    var bar = $('folders'), fid = it && it.getAttribute('data-fid')
    return bar && fid ? bar.querySelector('.folder-tab[data-fid="' + railEsc(fid) + '"]') : null
  }
  function railClick (e) {
    e.stopPropagation()
    var t = railTab(this)
    if (t && !t.classList.contains('active')) t.click()
    railSoon()
  }
  function railCtx (e) {
    var t = railTab(this)
    if (t && typeof t.oncontextmenu === 'function') { e.preventDefault(); t.oncontextmenu(e) }
  }
  function railIcon (it, fid) {
    var box = it.querySelector('.wk-rail-ic')
    var key = RAIL_IC[fid] ? fid : 'folder', emo = ''
    if (fid.indexOf('f:') === 0) {
      try {
        var S0 = W.S, id = fid.slice(2), list = (S0 && S0.folders) || []
        for (var i = 0; i < list.length; i++) if (String(list[i].id) === id) { emo = list[i].emoji || ''; break }
      } catch (e) {}
      if (emo && /^[a-z0-9_-]+$/i.test(emo)) emo = ''
    }
    var sig = emo ? 'e:' + emo : key
    if (box.getAttribute('data-k') === sig) return
    box.setAttribute('data-k', sig)
    if (emo) { box.innerHTML = ''; box.appendChild(el('span', 'wk-rail-emo', emo)) }
    else box.innerHTML = railSvg(key)
  }
  function railSync () {
    var want = railWanted()
    var had = D.body.classList.contains('wk-has-rail')
    if (!want) {
      if (had) { D.body.classList.remove('wk-has-rail'); sideVar(); measureSoon() }
      return
    }
    var main = $('main'), side = $('sidebar'), bar = $('folders')
    if (!main || !side || !bar) return
    var rail = $('wk-rail')
    if (!rail) {
      rail = el('nav', 'wk-rail'); rail.id = 'wk-rail'
      rail.setAttribute('aria-label', tr('پوشه‌ها', 'Folders'))
      var bg = el('div', 'wk-rail-bg'); bg.setAttribute('aria-hidden', 'true')
      var burger = el('button', 'wk-rail-item wk-rail-burger'); burger.type = 'button'
      burger.title = tr('منو', 'Menu'); burger.setAttribute('aria-label', burger.title)
      burger.innerHTML = '<span class="wk-rail-ic">' + ic('menu', 24) + '</span>'
      burger.addEventListener('click', function (e) { e.stopPropagation(); var mb = $('menu-btn'); if (mb) mb.click() })
      var list = el('div', 'wk-rail-list'); list.setAttribute('role', 'tablist')
      rail.appendChild(bg); rail.appendChild(burger); rail.appendChild(list)
      main.insertBefore(rail, side)
    }
    var listEl = rail.querySelector('.wk-rail-list')
    var tabs = bar.querySelectorAll('.folder-tab')
    var have = {}
    for (var i = 0; i < listEl.children.length; i++) {
      var kfid = listEl.children[i].getAttribute('data-fid')
      if (kfid) have[kfid] = listEl.children[i]
    }
    var at = 0
    for (var j = 0; j < tabs.length; j++) {
      var t = tabs[j], fid = t.getAttribute('data-fid')
      if (!fid) continue
      var it = have[fid]
      if (it) delete have[fid]
      else {
        it = el('button', 'wk-rail-item'); it.type = 'button'
        it.setAttribute('data-fid', fid); it.setAttribute('role', 'tab')
        it.appendChild(el('span', 'wk-rail-ic'))
        it.appendChild(el('span', 'wk-rail-tx'))
        it.addEventListener('click', railClick)
        it.addEventListener('contextmenu', railCtx)
      }
      railIcon(it, fid)
      var lb = t.querySelector('.ft-label'), txt = lb ? lb.textContent : ''
      var tx = it.querySelector('.wk-rail-tx')
      if (tx.textContent !== txt) tx.textContent = txt
      if (it.title !== txt) it.title = txt
      var on = t.classList.contains('active')
      it.classList.toggle('on', on)
      it.setAttribute('aria-selected', on ? 'true' : 'false')
      var bd = t.querySelector('.f-badge'), btx = bd ? bd.textContent : ''
      var rb = it.querySelector('.wk-rail-badge')
      if (btx) {
        if (!rb) { rb = el('span', 'wk-rail-badge'); it.appendChild(rb) }
        if (rb.textContent !== btx) rb.textContent = btx
      } else if (rb) rb.remove()
      if (listEl.children[at] !== it) listEl.insertBefore(it, listEl.children[at] || null)
      at++
    }
    for (var k in have) if (Object.prototype.hasOwnProperty.call(have, k)) have[k].remove()
    if (!had) {
      D.body.classList.add('wk-has-rail')
      sideVar(); measureSoon()
      if (canAnim(rail)) anim(rail, [{ opacity: 0, transform: 'translate3d(' + (-navDir() * 12) + 'px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: DECEL })
    }
  }
  function railInit () {
    var bar = $('folders')
    if (bar) {
      try { new MutationObserver(railSoon).observe(bar, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] }) } catch (e) {}
    }
    W.addEventListener('resize', railSoon)
    W.addEventListener('webk-changed', railSoon)
    W.addEventListener('storage', function (e) { if (e && e.key === 'wkRail') railSoon() })
    railSoon()
  }
  W.addEventListener('wk-rail-pref', railSoon)

  /* ---------------------------------------------------------------
   * v14.0.89 — Emoji / sticker panel laid out like WebK: categories on
   * top, the grid, and a section bar (emoji · stickers · GIF · ⌫) at the
   * bottom. On phones it opens where the keyboard would, the composer
   * riding up on top of it, and picking an emoji never pops the keyboard.
   * ------------------------------------------------------------- */
  var BKSP = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.6 5h10.4A2 2 0 0 1 21 7v10a2 2 0 0 1-2 2H8.6a2 2 0 0 1-1.5-.68L2.6 13.2a1.8 1.8 0 0 1 0-2.4l4.5-5.12A2 2 0 0 1 8.6 5z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/></svg>'
  var EPS = { lastEmo: 'recent', anim: null, h: 0 }
  function coarse () { try { return !!(W.matchMedia && W.matchMedia('(pointer: coarse)').matches) } catch (e) { return false } }
  function epTab () { try { return (typeof EP !== 'undefined' && EP && EP.tab) || 'recent' } catch (e) { return 'recent' } }
  function epSection () { return epTab().indexOf('stk:') === 0 ? 'stk' : 'emo' }
  function epPanel () { return $('emoji-panel') }
  function epOpen () { var p = epPanel(); return !!(p && !p.classList.contains('hidden')) }
  function epClose () {
    var p = epPanel()
    if (!p || p.classList.contains('hidden')) return
    p.classList.add('hidden')
    try { if (typeof W.syncEmojiOpen === 'function') W.syncEmojiOpen() } catch (e) {}
  }
  function epSync () {
    var p = epPanel()
    if (!p || !p.classList.contains('wk-ep')) return
    var sec = epSection()
    p.classList.toggle('wk-ep-stk', sec === 'stk')
    var secs = p.querySelectorAll('.wk-ep-sec')
    for (var i = 0; i < secs.length; i++) secs[i].classList.toggle('on', secs[i].getAttribute('data-s') === sec)
    var tab = epTab()
    if (sec === 'emo') EPS.lastEmo = tab
    var on = p.querySelector('.wk-ep-cats .ep-tab.on')
    if (on) { try { on.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (e) {} }
  }
  function epGo (sec) {
    var p = epPanel()
    if (!p) return
    if (epSection() !== sec) {
      var want = sec === 'stk' ? 'stk:recent' : (EPS.lastEmo || 'recent')
      var b = p.querySelector('.ep-tab[data-k="' + railEsc(want) + '"]') ||
        p.querySelector(sec === 'stk' ? '.ep-tab.wk-ep-s' : '.ep-tab:not(.wk-ep-s)')
      if (b) b.click()
    }
    p.classList.remove('wk-ep-q')
    epSync()
    var g = p.querySelector('.ep-grid')
    if (g && canAnim(g)) anim(g, [{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: DECEL })
  }
  function epAfterEdit (inp) {
    try { if (typeof W.autoGrow === 'function') W.autoGrow() } catch (e) {}
    try { if (typeof W.updateSendBtn === 'function') W.updateSendBtn() } catch (e) {}
    try { if (typeof W.saveDraft === 'function' && W.S) W.saveDraft(W.S.active, inp.value) } catch (e) {}
  }
  function epBackspace () {
    var inp = $('input')
    if (!inp) return
    var v = inp.value || ''
    var s = inp.selectionStart, e = inp.selectionEnd
    if (s == null || e == null) { s = e = v.length }
    if (s !== e) inp.setRangeText('', s, e, 'end')
    else if (s > 0) {
      var before = v.slice(0, s), cut = 1
      try {
        if (W.Intl && Intl.Segmenter) {
          var segs = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(before))
          if (segs.length) cut = segs[segs.length - 1].segment.length
        } else if (/[\uDC00-\uDFFF]$/.test(before)) cut = 2
      } catch (er) {}
      inp.setRangeText('', s - cut, s, 'end')
    }
    epAfterEdit(inp)
  }
  function epDecorate () {
    var p = epPanel()
    if (!p || !isOn()) return
    var sw = p.querySelector(':scope > .ep-search'), grid = p.querySelector(':scope > .ep-grid'), tabs = p.querySelector(':scope > .ep-tabs')
    if (!grid || !tabs) return
    p.classList.add('wk-ep')
    var keys = []
    try { keys = (typeof W.emojiTabs === 'function' ? W.emojiTabs() : []).map(function (t) { return t[0] }) } catch (e) {}
    var btns = tabs.querySelectorAll('.ep-tab')
    for (var i = 0; i < btns.length; i++) {
      var k = keys[i] || ''
      btns[i].setAttribute('data-k', k)
      btns[i].classList.toggle('wk-ep-s', k.indexOf('stk:') === 0)
      btns[i].addEventListener('click', function () { setTimeout(epSync, 0) })
    }
    var top = el('div', 'wk-ep-top')
    if (sw) {
      var sb = el('button', 'wk-ep-sbtn'); sb.type = 'button'; sb.innerHTML = ic('search', 20)
      sb.title = tr('جست‌وجو', 'Search'); sb.setAttribute('aria-label', sb.title)
      sb.addEventListener('click', function (e) {
        e.stopPropagation()
        p.classList.add('wk-ep-q')
        var q = sw.querySelector('input')
        if (q) { try { q.focus() } catch (er) {} }
      })
      top.appendChild(sb)
    }
    tabs.classList.add('wk-ep-cats')
    top.appendChild(tabs)
    p.insertBefore(top, p.firstChild)
    if (sw) {
      var qx = el('button', 'wk-ep-qx'); qx.type = 'button'; qx.innerHTML = ic('back', 20)
      qx.title = tr('بستن جست‌وجو', 'Close search'); qx.setAttribute('aria-label', qx.title)
      qx.addEventListener('click', function (e) {
        e.stopPropagation()
        var q = sw.querySelector('input')
        if (q && q.value) { q.value = ''; try { q.dispatchEvent(new Event('input')) } catch (er) {} }
        p.classList.remove('wk-ep-q')
      })
      sw.insertBefore(qx, sw.firstChild)
      p.insertBefore(sw, top.nextSibling)
      var qv = sw.querySelector('input')
      if (qv) {
        qv.placeholder = tr('جست‌وجوی ایموجی', 'Search Emoji')
        if (qv.value) p.classList.add('wk-ep-q')
      }
    }
    var bot = el('div', 'wk-ep-bot')
    var mk = function (k, html, label, fn) {
      var b = el('button', 'wk-ep-sec'); b.type = 'button'; b.setAttribute('data-s', k)
      b.innerHTML = html; b.title = label; b.setAttribute('aria-label', label)
      b.addEventListener('click', function (e) { e.stopPropagation(); fn() })
      return b
    }
    var mid = el('div', 'wk-ep-secs')
    mid.appendChild(mk('emo', ic('smile', 24), tr('ایموجی', 'Emoji'), function () { epGo('emo') }))
    if (W.STICKERS7) mid.appendChild(mk('stk', ic('sticker', 24), tr('برچسب‌ها', 'Stickers'), function () { epGo('stk') }))
    if (W.TG9 && typeof W.TG9.gifPanel === 'function') {
      mid.appendChild(mk('gif', ic('gif', 24), tr('گیف‌ها', 'GIFs'), function () {
        epClose()
        try { var gp = $('gif-panel'); if (!gp || !gp.classList.contains('on')) W.TG9.gifPanel() } catch (er) {}
      }))
    }
    bot.appendChild(mid)
    var del = el('button', 'wk-ep-del'); del.type = 'button'; del.innerHTML = BKSP
    del.title = tr('پاک کردن', 'Delete'); del.setAttribute('aria-label', del.title)
    var rep = 0, repT = 0
    var stopRep = function () { clearTimeout(repT); clearInterval(rep); repT = 0; rep = 0 }
    del.addEventListener('pointerdown', function (e) {
      e.preventDefault()
      epBackspace()
      stopRep()
      repT = setTimeout(function () { rep = setInterval(epBackspace, 70) }, 420)
    })
    del.addEventListener('pointerup', stopRep)
    del.addEventListener('pointercancel', stopRep)
    del.addEventListener('pointerleave', stopRep)
    del.addEventListener('click', function (e) { e.stopPropagation() })
    bot.appendChild(del)
    p.appendChild(bot)
    var rr = p.querySelector(':scope > .ep-reacts')
    if (rr) rr.classList.add('wk-ep-hide')
    epSync()
  }
  /* v14.0.89: the panel is built once and kept. app.js rebuilt all ~1800
     emoji every time it opened; now reopening only refreshes «recent» */
  function epStamp () {
    var n = 0, on = false
    try { n = W.EMOJIIMG && W.EMOJIIMG.count ? W.EMOJIIMG.count() : 0; on = !!(W.EMOJIIMG && W.EMOJIIMG.enabled && W.EMOJIIMG.enabled()) } catch (e) {}
    return (en() ? 'en' : 'fa') + '|' + ((W.EMOJI_CATS && W.EMOJI_CATS.length) || 0) + '|' + n + '|' + on
  }
  function epReuse (p) {
    if (!p || !isOn() || !p.classList.contains('hidden') || !p.classList.contains('wk-ep')) return false
    var q = ''
    try { q = (typeof EP !== 'undefined' && EP && EP.q) || '' } catch (e) {}
    var tab = epTab()
    if (q || tab === 'texts' || tab.indexOf('stk:') === 0) return false
    var grid = p.querySelector('.ep-grid')
    if (!grid || !grid.classList.contains('wk-ep-all') || !grid.firstChild || EPS.built !== epStamp()) return false
    return epAllRecent()
  }
  function epInsert (orig, args, ch) {
    var inp = $('input')
    if (!inp || !isOn() || !coarse() || D.activeElement === inp) return orig.apply(this, args)
    var v = inp.value || ''
    var s = inp.selectionStart, e = inp.selectionEnd
    if (s == null || e == null) { s = e = v.length }
    inp.setRangeText(ch, s, e, 'end')
    epAfterEdit(inp)
    try { if (typeof W.pushRecent === 'function') W.pushRecent(ch) } catch (er) {}
  }
  function wrapEmojiPanel () {
    wrap('buildEmojiPanel', function (orig) {
      return function () {
        try { if (epReuse(epPanel())) return } catch (e) {}
        var r = orig.apply(this, arguments)
        try { epDecorate() } catch (e) { if (W.console) console.warn('[webk ep]', e) }
        EPS.built = epStamp()
        return r
      }
    })
    /* phones: picking an emoji types it without summoning the keyboard.
       Picking also used to re-render the grid (and jump to the top) to
       refresh «recent»; like Telegram, that now happens on the next open */
    wrap('insertEmoji', function (orig) {
      return function (ch) {
        EPS.quiet = true
        try { return epInsert.call(this, orig, arguments, ch) } finally { EPS.quiet = false }
      }
    })
  }
  /* phones: the chat rides up on top of the panel (composer and every bar
     under the list move with it) while the list scrolls along, so nothing
     jumps and nothing is hidden behind the panel. */
  function epScrollBy (m, dy, ms) {
    if (!m || !dy) return
    if (EPS.anim) { EPS.anim.stop = true; EPS.anim = null }
    var from = m.scrollTop, max = m.scrollHeight - m.clientHeight
    var to = Math.max(0, Math.min(max, from + dy))
    if (to === from) return
    if (!canAnim(m) || !W.requestAnimationFrame) { m.scrollTop = to; return }
    var job = { stop: false }, t0 = 0
    EPS.anim = job
    var prev = m.style.scrollBehavior
    m.style.scrollBehavior = 'auto'
    var step = function (t) {
      if (job.stop) { m.style.scrollBehavior = prev; return }
      if (!t0) t0 = t
      var k = Math.min(1, (t - t0) / ms)
      var e = 1 - Math.pow(1 - k, 3)
      m.scrollTop = from + (to - from) * e
      if (k < 1) W.requestAnimationFrame(step)
      else { m.style.scrollBehavior = prev; if (EPS.anim === job) EPS.anim = null }
    }
    W.requestAnimationFrame(step)
  }
  function epWatch () {
    var p = epPanel()
    if (!p) return
    var was = epOpen()
    var closeT = 0
    try {
      new MutationObserver(function () {
        var open = !p.classList.contains('hidden')
        if (open === was) return
        was = open
        if (!isOn() || !narrow()) return
        var m = $('messages')
        var h = open ? (p.offsetHeight || 300) : (EPS.h || 300)
        if (open) EPS.h = h
        clearTimeout(closeT)
        if (open) {
          root.classList.remove('wk-ep-closing')
          root.classList.add('wk-ep-open')
          epScrollBy(m, h, 260)
        } else {
          root.classList.add('wk-ep-closing')
          root.classList.remove('wk-ep-open')
          epScrollBy(m, -h, 240)
          closeT = setTimeout(function () {
            root.classList.remove('wk-ep-closing')
            /* the padding shrinks without a scroll, so tell the scroll
               watchers (the ↓ button, the date pill) where we ended up */
            var mm = $('messages')
            if (mm) { try { mm.dispatchEvent(new Event('scroll')) } catch (e) {} }
          }, 270)
        }
      }).observe(p, { attributes: true, attributeFilter: ['class'] })
    } catch (e) {}
    /* typing again brings the keyboard back and puts the panel away */
    var inp = $('input')
    if (inp) {
      inp.addEventListener('focus', function () {
        if (isOn() && narrow() && coarse() && epOpen()) epClose()
      })
    }
    var eb = $('emoji-btn')
    if (eb) {
      eb.addEventListener('click', function () {
        if (!isOn() || !narrow() || !coarse()) return
        var i2 = $('input')
        if (i2 && D.activeElement === i2) { try { i2.blur() } catch (e) {} }
      }, true)
    }
  }

  /* emoji: every category in one scroll (as in Telegram); the strip on
     top jumps to a category and follows the scroll. Search, the quick
     texts and the sticker sets keep app.js's own rendering. */
  var CAT_EN = { smileys: 'Smileys & People', animals: 'Animals & Nature', food: 'Food & Drink', activity: 'Activity',
    travel: 'Travel & Places', objects: 'Objects', symbols: 'Symbols', flags: 'Flags' }
  var EPA = { secs: [], job: null, spyQ: 0 }
  function epAllCats () {
    var cats = W.EMOJI_CATS || [], out = [], rec = []
    try { rec = typeof W.emojiRecents === 'function' ? W.emojiRecents() : [] } catch (e) {}
    if (rec && rec.length) out.push({ key: 'recent', title: tr('اخیراً استفاده‌شده', 'Recently Used'), list: rec })
    for (var i = 0; i < cats.length; i++) {
      if (cats[i] && cats[i].list && cats[i].list.length) out.push({ key: cats[i].key, title: en() ? (CAT_EN[cats[i].key] || cats[i].fa) : cats[i].fa, list: cats[i].list })
    }
    return out
  }
  function epAllBtn (ch, names) {
    var b = D.createElement('button')
    b.type = 'button'; b.className = 'ep-item'; b.setAttribute('data-emoji', ch); b.draggable = true
    /* lazy is set before the source, otherwise every one of the ~1800
       pictures starts loading the moment it is created */
    var im = (W.EMOJIIMG && W.EMOJIIMG.imgFor) ? W.EMOJIIMG.imgFor(ch, true) : null
    if (im) b.appendChild(im); else b.textContent = ch
    if (names[ch]) b.title = names[ch]
    return b
  }
  /* a section fills in slices (max items per call) so no single task is long */
  function epAllFill (x, max) {
    if (x.done) return
    var names = W.EMOJI_NAMES || {}, f = D.createDocumentFragment()
    var list = x.c.list, i = x.i || 0, end = max ? Math.min(list.length, i + max) : list.length
    for (; i < end; i++) f.appendChild(epAllBtn(list[i], names))
    x.i = i
    x.g.appendChild(f)
    if (i >= list.length) { x.done = true; x.s.style.minHeight = '' }
  }
  /* bring «recent» up to date in place; false = needs a full build */
  function epAllRecent () {
    var rec = []
    try { rec = typeof W.emojiRecents === 'function' ? W.emojiRecents() : [] } catch (e) {}
    rec = rec || []
    var x = null
    for (var i = 0; i < EPA.secs.length; i++) if (EPA.secs[i].c.key === 'recent') { x = EPA.secs[i]; break }
    if (!x) return !rec.length
    if (!rec.length) return false
    if (x.c.list.join('|') === rec.join('|')) return true
    x.c = { key: x.c.key, title: x.c.title, list: rec.slice() }
    x.g.innerHTML = ''
    x.i = 0; x.done = false
    epAllFill(x)
    return true
  }
  function epAllWire (grid) {
    if (grid.__wkAll) return
    grid.__wkAll = true
    grid.addEventListener('click', function (e) {
      if (!grid.classList.contains('wk-ep-all')) return
      var b = e.target && e.target.closest ? e.target.closest('.ep-item') : null
      if (!b) return
      e.stopPropagation()
      try { W.insertEmoji(b.getAttribute('data-emoji')) } catch (er) {}
    })
    grid.addEventListener('dragstart', function (e) {
      if (!grid.classList.contains('wk-ep-all')) return
      var b = e.target && e.target.closest ? e.target.closest('.ep-item') : null
      if (!b || !e.dataTransfer) return
      var ch = b.getAttribute('data-emoji')
      e.dataTransfer.setData('text/plain', ch); e.dataTransfer.setData('text', ch)
      setTimeout(function () { var p = epPanel(); if (p) p.classList.add('ep-drag-hide') }, 0)
    })
    grid.addEventListener('dragend', function () { var p = epPanel(); if (p) p.classList.remove('ep-drag-hide') })
    grid.addEventListener('scroll', function () {
      if (!EPA.spyQ) EPA.spyQ = (W.requestAnimationFrame || setTimeout)(epAllSpy)
    }, { passive: true })
  }
  function epAllSpy () {
    EPA.spyQ = 0
    var p = epPanel(), grid = p && p.querySelector('.ep-grid')
    if (!grid || !grid.classList.contains('wk-ep-all') || EPA.lock > Date.now()) return
    var y = grid.scrollTop + 24, cur = null
    for (var i = 0; i < EPA.secs.length; i++) { if (EPA.secs[i].s.offsetTop <= y) cur = EPA.secs[i]; else break }
    if (!cur) cur = EPA.secs[0]
    if (cur) epAllMark(p, cur.c.key)
  }
  function epAllMark (p, key) {
    var cur = p.querySelector('.wk-ep-cats .ep-tab.on')
    if (cur && cur.getAttribute('data-k') === key) return
    var tabs = p.querySelectorAll('.wk-ep-cats .ep-tab'), hit = null
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-k') === key
      if (on) hit = tabs[i]
      if (tabs[i].classList.contains('on') !== on) tabs[i].classList.toggle('on', on)
    }
    /* keep the strip showing the marked tab without scrollIntoView, which
       also scrolls every ancestor and forces a layout of the whole page */
    var strip = hit && hit.parentNode
    if (strip && strip.scrollWidth > strip.clientWidth + 2) {
      var a = hit.offsetLeft, b = a + hit.offsetWidth, l = strip.scrollLeft, w = strip.clientWidth
      if (a < l + 4 || b > l + w - 4) {
        var to = Math.max(0, Math.round(a - (w - hit.offsetWidth) / 2))
        try { strip.scrollTo({ left: to, behavior: canAnim(strip) ? 'smooth' : 'auto' }) } catch (e) { strip.scrollLeft = to }
      }
    }
  }
  function epAllGo (grid, key, smooth) {
    var x = null
    /* every section already reserves its height, so only the target (and
       the start of the next one) needs to be filled before jumping */
    for (var i = 0; i < EPA.secs.length; i++) {
      if (EPA.secs[i].c.key === key) { x = EPA.secs[i]; epAllFill(x); if (EPA.secs[i + 1]) epAllFill(EPA.secs[i + 1], 64); break }
    }
    var top = x ? Math.max(0, x.s.offsetTop - 2) : 0
    EPA.lock = Date.now() + (smooth ? 500 : 60)
    try { grid.scrollTo({ top: top, behavior: smooth && canAnim(grid) ? 'smooth' : 'auto' }) } catch (e) { grid.scrollTop = top }
  }
  function epAllRender (grid, tab) {
    if (EPA.job) EPA.job.stop = true
    var job = { stop: false }
    EPA.job = job
    var cats = epAllCats()
    grid.innerHTML = ''
    grid.classList.remove('texts', 'stickers')
    grid.classList.add('wk-ep-all')
    epAllWire(grid)
    var cw = grid.clientWidth || 360
    var cols = Math.max(1, Math.floor((cw - 12 + 2) / 44))
    var cell = (cw - 12) / cols
    EPA.secs = []
    for (var i = 0; i < cats.length; i++) {
      var s = el('div', 'wk-ep-cat'); s.setAttribute('data-k', cats[i].key)
      s.appendChild(el('div', 'wk-ep-cat-t', cats[i].title))
      var g = el('div', 'wk-ep-cat-g')
      /* emoji cells never need translating; i18n skips the whole holder */
      g.setAttribute('data-no-i18n', '')
      s.appendChild(g)
      var sh = Math.round(30 + Math.ceil(cats[i].list.length / cols) * cell)
      s.style.minHeight = sh + 'px'
      s.style.setProperty('contain-intrinsic-size', 'auto ' + Math.round(cw) + 'px auto ' + sh + 'px')
      grid.appendChild(s)
      EPA.secs.push({ c: cats[i], s: s, g: g, done: false })
    }
    var want = tab
    var idx = 0
    for (var j = 0; j < EPA.secs.length; j++) if (EPA.secs[j].c.key === want) { idx = j; break }
    /* the first screen now, the rest in small idle slices (one section at a
       time used to be a 100+ ms task on phones) */
    var rows = Math.ceil(((grid.clientHeight || 320) + 120) / cell)
    epAllFill(EPA.secs[idx], cols * rows)
    if (idx > 0) epAllFill(EPA.secs[0], cols * 2)
    var next = function (dl) {
      if (job.stop) return
      var t0 = Date.now()
      for (var q = 0; q < EPA.secs.length; q++) {
        var x = EPA.secs[q]
        while (!x.done) {
          epAllFill(x, cols * 4)
          var left = dl && dl.timeRemaining ? dl.timeRemaining() : 8 - (Date.now() - t0)
          if (left < 3) { more(); return }
        }
      }
    }
    var more = function () { if (W.requestIdleCallback) W.requestIdleCallback(next, { timeout: 700 }); else setTimeout(next, 32) }
    setTimeout(more, 320)
    return idx
  }
  function wrapEmojiGrid () {
    wrap('renderEmojiGrid', function (orig) {
      return function () {
        var p = epPanel(), grid = p && p.querySelector('.ep-grid')
        var tab = epTab(), q = ''
        try { q = (typeof EP !== 'undefined' && EP && EP.q) || '' } catch (e) {}
        if (!isOn() || !grid || q || tab === 'texts' || tab.indexOf('stk:') === 0 || !(W.EMOJI_CATS && W.EMOJI_CATS.length)) {
          if (grid) grid.classList.remove('wk-ep-all')
          if (EPA.job) EPA.job.stop = true
          return orig.apply(this, arguments)
        }
        if (EPS.quiet && grid.classList.contains('wk-ep-all') && grid.firstChild) return
        if (grid.classList.contains('wk-ep-all') && grid.firstChild) {
          /* a category was picked: keep the content, travel to it (the caller
             resets scrollTop right after us, so run once it is done) */
          var keep = grid.scrollTop
          Promise.resolve().then(function () { grid.scrollTop = keep; epAllGo(grid, tab, true); epAllMark(p, tab) })
          return
        }
        var idx = epAllRender(grid, tab)
        Promise.resolve().then(function () {
          if (idx > 0) epAllGo(grid, tab, false)
          else grid.scrollTop = 0
          epAllSpy()
        })
      }
    })
  }

  /* ---------------------------------------------------------------
   * Profile (right column): action tiles, ⋮ in the header, the avatar
   * that opens into a full-width photo, media badges and list rows.
   * ------------------------------------------------------------- */
  function infoChat () { var S0 = W.S; return S0 && S0.chats ? S0.chats.get(S0.active) : null }
  /* v14.0.89: "More" (profile tile or ⋮) opens the chat menu right under the
     button that was pressed. A bare .click() on #chat-more carried no pointer
     position (0,0), so the menu used to pop up in the top-left corner. */
  function moreAt (src) {
    var cm = $('chat-more')
    if (!cm) return
    var r = src && src.getBoundingClientRect ? src.getBoundingClientRect() : null
    if (!r || !r.width) { cm.click(); return }
    var x = rtl() ? r.left : r.right - 8, y = r.bottom + 6
    LP.x = r.left + r.width / 2; LP.y = r.top + r.height / 2; LP.t = Date.now()
    var ev = null
    try { ev = new MouseEvent('click', { bubbles: true, cancelable: true, view: W, clientX: x, clientY: y }) } catch (e) { ev = null }
    W.__wkMoreAnchor = { x: x, y: y, r: r, t: Date.now() }
    if (ev) cm.dispatchEvent(ev); else cm.click()
  }
  function infoDecorate () {
    var b = $('info-body'), p = $('info-pane')
    if (!b || !p || !isOn()) return
    var head = p.querySelector('.info-head')
    if (head) {
      var oldMore = head.querySelector('.wk-info-more')
      if (oldMore) oldMore.remove()
      var oldCall = head.querySelector('.wk-info-call')
      if (oldCall) oldCall.remove()
      var c = infoChat()
      if (c && c.type === 'private' && c.peer) {
        var cb = el('button', 'icon-btn wk-info-call'); cb.type = 'button'; cb.innerHTML = ic('phone', 20); cb.title = tr('تماس صوتی', 'Voice Call')
        cb.onclick = function (e) {
          e.stopPropagation()
          var cc = $('chat-call')
          if (cc) cc.click()
        }
        head.appendChild(cb)
      }
    }
    var prof = b.querySelector(':scope > .info-profile')
    if (!prof || b.querySelector(':scope > .wk-tiles')) return
    var c = infoChat()
    if (!c) return
    var cand = []
    var closeIfNarrow = function () { if (narrow()) { var x = $('info-close'); if (x) x.click() } }
    if (c.type === 'private' && c.peer) {
      cand.push(['chat', tr('پیام', 'Message'), function () {
        closeIfNarrow()
        setTimeout(function () { var i = $('input'); if (i) { try { i.focus() } catch (e) {} } }, narrow() ? 330 : 0)
      }])
    }
    var swEl = b.querySelector(':scope > .info-row > .switch')
    if (swEl) cand.push(['bellOff', '', function (t) { swEl.click(); paintMute(t) }, 'wk-mute'])
    var cc = $('chat-call')
    if (cc && !cc.classList.contains('hidden') && c.type === 'private') cand.push(['phone', tr('تماس', 'Call'), function () { cc.click() }])
    cand.push(['search', tr('جست‌وجو', 'Search'), function () { closeIfNarrow(); var sb = $('chat-search-btn'); if (sb) setTimeout(function () { sb.click() }, narrow() ? 330 : 0) }])
    var rows = b.querySelectorAll(':scope > .info-row.info-action')
    for (var i = 0; i < rows.length; i++) {
      if (/مدیریت (گروه|کانال)|manage (group|channel)/i.test(rows[i].textContent || '')) {
        var mr = rows[i]
        cand.push(['gear', tr('مدیریت', 'Manage'), function () { mr.click() }])
        break
      }
    }
    cand.push(['more', tr('بیشتر', 'More'), function (t) { moreAt(t) }])
    if (cand.length > 4) cand.splice(3, cand.length - 4)
    var tiles = el('div', 'wk-tiles')
    function paintMute (t) {
      var on = swEl && swEl.classList.contains('on')
      t.querySelector('.wk-tile-ic').innerHTML = ic(on ? 'bellOff' : 'bell', 24)
      t.querySelector('.wk-tile-tx').textContent = on ? tr('بی‌صدا', 'Mute') : tr('صدادار', 'Unmute')
    }
    cand.forEach(function (x) {
      var t = el('button', 'wk-tile' + (x[3] ? ' ' + x[3] : '')); t.type = 'button'
      var ii = el('span', 'wk-tile-ic'); ii.innerHTML = ic(x[0], 24)
      t.appendChild(ii); t.appendChild(el('span', 'wk-tile-tx', x[1]))
      t.onclick = function (e) { e.stopPropagation(); x[2](t) }
      if (x[3] === 'wk-mute') paintMute(t)
      tiles.appendChild(t)
    })
    prof.parentNode.insertBefore(tiles, prof.nextSibling)
    if (canAnim(tiles)) {
      for (var k = 0; k < tiles.children.length; k++) anim(tiles.children[k], [{ opacity: 0, transform: 'translate3d(0,8px,0) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: 30 + k * 35, easing: DECEL, fill: 'backwards' })
    }
  }
  function profFlip (prof, on) {
    var av = prof.querySelector(':scope > .avatar')
    var nm = prof.querySelector(':scope > .name'), sb = prof.querySelector(':scope > .sub')
    var list = [av, nm, sb].filter(Boolean)
    var first = list.map(function (x) { return x.getBoundingClientRect() })
    prof.classList.toggle('wk-exp', on)
    if (!canAnim(prof)) return
    list.forEach(function (x, i) {
      var f = first[i], l = x.getBoundingClientRect()
      if (!l.width || !l.height || !f.width) return
      var kf0, kf1
      if (x === av) {
        x.style.transformOrigin = '0 0'
        kf0 = { transform: 'translate(' + (f.left - l.left) + 'px,' + (f.top - l.top) + 'px) scale(' + (f.width / l.width) + ',' + (f.height / l.height) + ')', borderRadius: on ? '50%' : '0px' }
        kf1 = { transform: 'none', borderRadius: on ? '0px' : '50%' }
      } else {
        kf0 = { transform: 'translate(' + ((f.left + f.width / 2) - (l.left + l.width / 2)) + 'px,' + (f.top - l.top) + 'px)' }
        kf1 = { transform: 'none' }
      }
      anim(x, [kf0, kf1], { duration: 380, easing: DECEL })
    })
    var ov = prof.querySelector(':scope > .wk-exp-shade')
    if (!ov) { ov = el('div', 'wk-exp-shade'); prof.appendChild(ov) }
    anim(ov, [{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration: 380, easing: 'linear' })
  }
  D.addEventListener('click', function (e) {
    if (!isOn() || !e.target || !e.target.closest) return
    var av = e.target.closest('#info-body .info-profile > .avatar.tap')
    if (!av) return
    var prof = av.parentNode
    if (prof.classList.contains('wk-exp')) return
    if (!av.querySelector('img') || av.classList.contains('is-deleted') || av.classList.contains('av-saved')) return
    e.stopImmediatePropagation()
    e.preventDefault()
    profFlip(prof, true)
  }, true)
  function infoScrollWire () {
    var b = $('info-body')
    if (!b || b.__wkScroll) return
    b.__wkScroll = true
    b.addEventListener('scroll', function () {
      if (b.scrollTop < 24) return
      var prof = b.querySelector(':scope > .info-profile.wk-exp')
      if (prof) profFlip(prof, false)
    }, { passive: true })
  }
  function fmtDur (s) {
    s = Math.round(s || 0)
    if (!isFinite(s) || s <= 0) return ''
    var m = Math.floor(s / 60), r = s % 60
    return m + ':' + (r < 10 ? '0' : '') + r
  }
  function infoScan () {
    var b = $('info-body')
    if (!b || !isOn()) return
    infoDecorate()
    var vids = b.querySelectorAll('.media-grid > video')
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i]
      var cell = el('div', 'wk-mg-cell')
      v.parentNode.insertBefore(cell, v)
      cell.appendChild(v)
      var du = el('span', 'wk-dur')
      du.appendChild(D.createTextNode(''))
      cell.appendChild(du)
      var setD = (function (v2, d2) { return function () { var t = fmtDur(v2.duration); if (t) { d2.textContent = t; d2.classList.add('on') } } })(v, du)
      if (v.readyState >= 1) setD(); else v.addEventListener('loadedmetadata', setD, { once: true })
    }
    var mbody = b.querySelector('.mt-body'), tabs = b.querySelector('.mt-tabs')
    if (!mbody || !tabs) return
    var on = tabs.querySelector('.mt-tab.on')
    var idx = on ? [].indexOf.call(tabs.children, on) : -1
    var kind = ['photos', 'files', 'voice', 'links'][idx] || ''
    if (mbody.getAttribute('data-wk') !== kind) mbody.setAttribute('data-wk', kind)
    var rows = mbody.querySelectorAll(':scope > .info-row:not([data-wk])')
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j], icn = r.querySelector('.ir-icon'), val = r.querySelector('.ir-value'), lab = r.querySelector('.ir-label')
      r.setAttribute('data-wk', kind || '1')
      if (!icn || !val) continue
      var txt = (val.textContent || '').trim()
      if (kind === 'links') {
        var host = txt
        try { host = new URL(txt).hostname.replace(/^www\./, '') } catch (e) {}
        icn.setAttribute('data-l', (host[0] || '#').toUpperCase())
        icn.classList.add('wk-letter')
        r.title = txt
        val.textContent = host
        if (lab) { var u = el('div', 'wk-url', txt); u.dir = 'ltr'; lab.parentNode.insertBefore(u, lab) }
      } else if (kind === 'files') {
        var ext = (/\.([A-Za-z0-9]{1,5})$/.exec(txt) || [])[1] || ''
        icn.setAttribute('data-ext', ext.toUpperCase().slice(0, 4))
        icn.classList.add('wk-ext')
      } else if (kind === 'voice') {
        icn.innerHTML = ic('play', 20)
        icn.classList.add('wk-play')
      }
    }
  }
  var infoQ = 0
  function infoWatch () {
    var b = $('info-body')
    if (!b) return
    infoScrollWire()
    try {
      new MutationObserver(function () {
        if (infoQ || !isOn()) return
        infoQ = (W.requestAnimationFrame || setTimeout)(function () { infoQ = 0; try { infoScan() } catch (e) {} })
      }).observe(b, { childList: true, subtree: true })
    } catch (e) {}
  }

  /* ---------------------------------------------------------------
   * Bubbles: the time sits at the end of the last line (an invisible
   * copy of it holds the room), media-only bubbles get a time pill.
   * ------------------------------------------------------------- */
  /* strong characters only: digits (also Persian ones), punctuation and emoji are
     weak/neutral, and a .text line without any strong character is laid out
     left-to-right by unicode-bidi: plaintext (UAX#9 P3) */
  var RTL_CH = /[\u05D0-\u05EA\u05EF-\u05F4\u0608\u060B\u060D\u061B-\u064A\u066D-\u066F\u0671-\u06D5\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FF\u0700-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/
  var LTR_CH = /\p{L}/u
  function lastDir (s) {
    s = String(s || '')
    var lines = s.split('\n'), last = ''
    for (var i = lines.length - 1; i >= 0; i--) if (lines[i].trim()) { last = lines[i]; break }
    for (var k = 0; k < last.length; k++) {
      var ch = last[k]
      if (RTL_CH.test(ch)) return 'rtl'
      if (LTR_CH.test(ch)) return 'ltr'
    }
    return 'ltr'
  }
  function decorateMsg (w, m) {
    if (!w || w.nodeType !== 1 || !isOn()) return
    var b = w.querySelector(':scope > .bubble')
    if (!b || b.classList.contains('huge')) return
    var t = b.querySelector(':scope > .text'), meta = b.querySelector(':scope > .meta')
    if (!meta) return
    if (t && t.nextElementSibling === meta && !t.querySelector('.wk-mspace')) {
      var sp = meta.cloneNode(true)
      sp.className = 'wk-mspace'
      sp.removeAttribute('id')
      sp.setAttribute('aria-hidden', 'true')
      var inner = sp.querySelectorAll('*')
      for (var i = 0; i < inner.length; i++) { inner[i].removeAttribute('class'); inner[i].removeAttribute('id') }
      t.appendChild(sp)
      b.classList.add('wk-inl', lastDir(m && (m.text || m.caption)) === 'rtl' ? 'wk-mrtl' : 'wk-mltr')
    } else if (!t && meta.previousElementSibling && b.querySelector(':scope > .media-album, :scope > .photo, :scope > .media, :scope > .spoiler-host, :scope > img, :scope > video')) {
      b.classList.add('wk-mo')
    }
  }
  function wrapRenderMsg () {
    return wrap('renderMsg', function (orig) {
      return function (m) {
        var w = orig.apply(this, arguments)
        try { decorateMsg(w, m) } catch (e) {}
        return w
      }
    })
  }
  function wrapBuildInfo () {
    return wrap('buildInfo', function (orig) {
      return function () {
        var r = orig.apply(this, arguments)
        try { infoDecorate() } catch (e) {}
        return r
      }
    })
  }
  var seenTs = []
  function msgsWatch () {
    var m = $('messages')
    if (!m) return
    try {
      new MutationObserver(function (recs) {
        if (!isOn()) return
        var now = Date.now(), spin = false
        for (var i = 0; i < recs.length; i++) {
          var add = recs[i].addedNodes
          for (var j = 0; j < add.length; j++) {
            var n = add[j]
            if (n.nodeType !== 1 || !n.classList.contains('msg') || !n.classList.contains('out')) continue
            var ts = Number(n.getAttribute('data-ts')) || 0
            if (!ts || now - ts > 8000 || seenTs.indexOf(ts) >= 0) continue
            seenTs.push(ts); if (seenTs.length > 30) seenTs.shift()
            spin = true
          }
        }
        if (spin) wallSpin()
      }).observe(m, { childList: true })
    } catch (e) {}
  }

  /* ---------------------------------------------------------------
   * Settings → Appearance: the style chooser
   * ------------------------------------------------------------- */
  function section (b, ui) {
    if (!b) return
    var H = ui && ui.header, B = ui && ui.block, R = ui && ui.row
    var head = H ? H(tr('طرح رابط کاربری', 'Interface style')) : el('div', 'set-head', tr('طرح رابط کاربری', 'Interface style'))
    var blk = B ? B() : el('div', 'set-block')
    var OPTS = [
      ['webk', 'send', 'تلگرام وب', 'چیدمان تلگرام وب، منوهای نرم و حرکت‌های روان', 'Telegram Web', 'Telegram Web layout, soft menus, fluid motion'],
      ['glass', 'magic', 'لیکوئید گلس', 'شیشهٔ مایع: شکست نور در لبه‌ها، بازتاب زنده و لمس ژله‌ای', 'Liquid Glass', 'Light-bending edges, live highlights, gel-like touch'],
      ['classic', 'chat', 'کلاسیک', 'طرح پیشین برنامه', 'Classic', 'The previous look']
    ]
    var rows = []
    OPTS.forEach(function (o) {
      var radio = el('span', 'wk-radio')
      var label = tr(o[2], o[4]), sub = tr(o[3], o[5])
      var row
      if (R) row = R(o[1], label, sub, radio, null)
      else {
        row = el('div', 'set-row')
        var i = el('span', 'sr-icon'); i.innerHTML = ic(o[1], 22); row.appendChild(i)
        var mn = el('div', 'sr-main'); mn.appendChild(el('div', '', label)); mn.appendChild(el('div', 'sr-sub', sub)); row.appendChild(mn)
        var en2 = el('div', 'sr-end'); en2.appendChild(radio); row.appendChild(en2)
      }
      row.classList.add('wk-style-row')
      row.setAttribute('data-style', o[0])
      row.onclick = function () {
        if (style() === o[0] && (o[0] !== 'webk' || isOn())) return
        applyStyle(o[0], true)
        paint()
      }
      rows.push(row)
      blk.appendChild(row)
    })
    /* v14.0.89: the Liquid Glass quality chooser sits right under it */
    var qb = null
    if (W.LiquidGlass && typeof W.LiquidGlass.section === 'function') {
      qb = el('div', 'lq-set')
      try { W.LiquidGlass.section(qb, ui) } catch (e) { qb = null }
    }
    function paint () {
      var s = style()
      rows.forEach(function (r) { r.classList.toggle('on', r.getAttribute('data-style') === s) })
      if (qb) qb.hidden = s !== 'glass'
    }
    paint()
    b.appendChild(head)
    b.appendChild(blk)
    if (qb) b.appendChild(qb)
    return blk
  }

  /* ---------------------------------------------------------------
   * Boot
   * ------------------------------------------------------------- */
  var applying = false
  /* v14.0.89: liquid.js owns the Liquid Glass switch and calls WebK.apply();
     nothing to mirror here any more */
  var rerenderT = 0
  function onStyleChanged () {
    clearTimeout(rerenderT)
    rerenderT = setTimeout(function () {
      try { if (W.S && W.S.active && typeof W.renderMessages === 'function') W.renderMessages() } catch (e) {}
      try { if (W.S && W.S.infoOpen && typeof W.buildInfo === 'function') W.buildInfo() } catch (e) {}
      measureSoon()
    }, 30)
  }
  function init () {
    syncNarrow()
    var want = style()
    root.classList.toggle('webk', want === 'webk' || want === 'glass')
    root.classList.toggle('lq', want === 'glass')
    ddWire()
    railInit()
    wrapEmojiPanel()
    wrapEmojiGrid()
    epWatch()
    fabScroll()
    navWatch()
    navSwipe()
    wrapOpenChat()
    wrapChatList()
    wrapRenderMsg()
    wrapBuildInfo()
    wirePanels()
    wireSecondaryDialogs()
    observeChat()
    msgsWatch()
    infoWatch()
    sideVar()
    syncWall()
    measureSoon()
    var bg = $('chat-pane-bg')
    if (bg) { try { new MutationObserver(syncWall).observe(bg, { attributes: true, attributeFilter: ['style', 'class'] }) } catch (e) {} }
    var rq = 0
    W.addEventListener('resize', function () {
      if (rq) return
      rq = (W.requestAnimationFrame || setTimeout)(function () { rq = 0; syncNarrow(); sideVar(); measureSoon(); var p = $('info-pane'); if (p && !p.classList.contains('hidden')) rememberInfoBox(p) })
    })
    W.addEventListener('webk-changed', onStyleChanged)
    if (W.ResizeObserver) {
      var sd = $('sidebar')
      if (sd) { try { new W.ResizeObserver(function () { sideVar() }).observe(sd) } catch (e) {} }
    }
  }
  var _apply = applyStyle
  applyStyle = function (s, fromUser) { applying = true; try { _apply(s, fromUser) } finally { applying = false } }

  W.WebK = { apply: function (s) { applyStyle(s, true) }, style: style, isOn: isOn, section: section, measure: measureSoon, narrow: narrow }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', safe(init))
  else safe(init)()
})(window, document)
