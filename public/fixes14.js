/*
 * fixes14.js -- interface corrections that sit on top of the existing files.
 *
 * Each fix is deliberately defensive: it re-applies itself after re-renders
 * instead of assuming it runs once, because the chat list and the message
 * list are both rebuilt frequently.
 */
(function (W, D) {
  'use strict'

  var $ = function (id) { return D.getElementById(id) }
  var qs = function (sel, root) { return (root || D).querySelector(sel) }
  var qsa = function (sel, root) {
    return Array.prototype.slice.call((root || D).querySelectorAll(sel))
  }

  /* ================================================================
   * 1. One accent, everywhere.
   *
   * themes.js writes --accent on :root, but tg19.css carries
   * `body[data-accent='blue'] { --accent: #3390ec }` rules that win for
   * everything inside <body>. The result was a two-tone interface: the
   * theme's accent on some surfaces, tg19's blue on the rest.
   *
   * An inline custom property on <body> outranks that stylesheet rule, so
   * the theme accent is mirrored down and the whole app agrees again.
   * ================================================================ */
  var FOLLOW = 'mrx.accentFollowsTheme'

  function follows () {
    try { return localStorage.getItem(FOLLOW) !== '0' } catch (e) { return true }
  }

  function hexToRgb (v) {
    v = String(v || '').trim()
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(v)
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    m = /rgba?\(([^)]+)\)/.exec(v)
    if (m) {
      var p = m[1].split(',').map(function (x) { return parseFloat(x) })
      if (p.length >= 3) return [p[0], p[1], p[2]]
    }
    return null
  }

  function rgba (v, a) {
    var c = hexToRgb(v)
    if (!c) return v
    return 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', ' + a + ')'
  }

  function luminance (v) {
    var c = hexToRgb(v)
    if (!c) return 0
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
  }

  function syncAccent () {
    var root = D.documentElement
    var body = D.body
    if (!body) return

    /* Read the theme's own value, not the computed one: the computed value
       would already be tg19's override. */
    var accent = (root.style.getPropertyValue('--accent') || '').trim()
    if (!accent) accent = (getComputedStyle(root).getPropertyValue('--accent') || '').trim()

    /* v14.0.89: this runs every 1.5 s — only touch <body> when a value
       really changes (a custom property on <body> restyles the page) */
    var setv = function (k, v) { if (body.style.getPropertyValue(k) !== v) body.style.setProperty(k, v) }
    var delv = function (k) { if (body.style.getPropertyValue(k)) body.style.removeProperty(k) }
    if (follows() && accent) {
      setv('--accent', accent)
      var onPanel = (root.style.getPropertyValue('--accent-2') || '').trim()
      setv('--accent-2', onPanel || accent)
      setv('--accent-soft', rgba(accent, 0.16))
      setv('--accent-dim', rgba(accent, 0.38))
    } else {
      delv('--accent')
      delv('--accent-2')
      delv('--accent-soft')
      delv('--accent-dim')
    }

    /* Light themes need different treatment under the glass layer, and the
       app has no single reliable "is light" flag, so derive it. */
    var bg = (getComputedStyle(root).getPropertyValue('--bg') || '').trim()
    var light = luminance(bg) > 0.5
    body.classList.toggle('lum-light', light)
    body.classList.toggle('lum-dark', !light)
  }

  /* When a tg19 accent chip is tapped the user clearly wants that colour,
     so stop mirroring from then on. */
  D.addEventListener('click', function (e) {
    var chip = e.target && e.target.closest ? e.target.closest('.cu-chip.cu-dot') : null
    if (!chip) return
    try { localStorage.setItem(FOLLOW, '0') } catch (err) {}
    setTimeout(syncAccent, 30)
  }, true)

  W.addEventListener('theme-changed', function () { setTimeout(syncAccent, 10) })

  W.accentFollowTheme = function (on) {
    try { localStorage.setItem(FOLLOW, on === false ? '0' : '1') } catch (e) {}
    syncAccent()
  }

  /* ================================================================
   * 2. The date appeared twice.
   *
   * tg8.js floats a `.date-pill` while scrolling and the message list also
   * prints inline `.day-sep` rows. tg19.js meant to hide the pill when the
   * inline row is on screen, but it only ran on scroll, so the very first
   * paint showed both -- the pill sitting directly on top of its own
   * inline copy.
   * ================================================================ */
  /* v14.0.87: this used to run its own raw scroll listener with different
     thresholds (-24..96, and "no headings → hide") than tg19.js (-10..78,
     "no headings → show"). Both fired on every scroll frame and flipped the
     pill's class back and forth. There is now one rule, tg19's, driven by
     the shared rAF scroll hub; this only covers the first paint. */
  function dedupeDate () {
    if (W.TG19 && typeof W.TG19.dedupePill === 'function') { W.TG19.dedupePill(); return }
    var pill = qs('.date-pill')
    var box = $('messages') || qs('.messages')
    if (!pill || !box) return
    var seps = qsa('.day-sep, .day-chip, .date-sep', box)
    if (!seps.length) { pill.classList.remove('dup'); return }
    var top = box.scrollTop
    var clash = false
    for (var i = 0; i < seps.length; i++) {
      var d = seps[i].offsetTop - top
      if (d > -10 && d < 78) { clash = true; break }
      if (d >= 78) break
    }
    pill.classList.toggle('dup', clash)
  }

  function watchDates () {
    var box = $('messages') || qs('.messages')
    if (!box || box.__f14date) return
    box.__f14date = true
    if (!(W.TG19 && W.TG19.dedupePill)) {
      if (typeof W.onMsgScroll === 'function') W.onMsgScroll(dedupeDate)
      else box.addEventListener('scroll', dedupeDate, { passive: true })
    }
    var pend = 0
    try {
      new MutationObserver(function () {
        if (pend) return
        pend = requestAnimationFrame(function () { pend = 0; dedupeDate() })
      }).observe(box, { childList: true, subtree: false })
    } catch (e) {}
    dedupeDate()
  }

  /* ================================================================
   * 3. The folder tabs could not be reached again.
   *
   * With only a few chats the list barely scrolls, and once the tab strip
   * had scrolled out of view there was no way to pull it back -- so a
   * filter like PRIVATE became a trap. Pinning the strip keeps every
   * folder one tap away no matter how short the list is.
   * ================================================================ */
  function keepFoldersReachable () {
    var bar = $('folders')
    if (!bar) return
    /* Allow smooth dynamic scroll hiding without fighting user gestures */
    if (bar.classList.contains('folders-hidden')) return
    bar.classList.remove('hidden', 'off')
    if (bar.style.display === 'none') bar.style.display = ''
  }

  /* ================================================================
   * 4. A block should close the conversation, including presence.
   *
   * The composer is handled in app.js; what remains is the header, which
   * kept showing "last seen ..." for somebody who blocked this account.
   * ================================================================ */
  function sealHeader () {
    try {
      var S = W.S
      if (!S || !S.active || !S.chats) return
      var c = S.chats.get(S.active)
      if (!c || c.type !== 'private') return
      if (!c.blocked && !c.blockedByPeer) return
      var st = $('chat-status') || qs('.chat-status')
      if (st) {
        st.textContent = ''
        st.classList.add('hidden')
      }
    } catch (e) {}
  }

  /* ================================================================
   * Re-apply after the app repaints.
   * ================================================================ */
  /* ================================================================
   * An account handed out by an administrator arrives with a password the
   * administrator knows. The server marks it, and the very first screen the
   * owner sees here asks for a password of their own. The prompt cannot be
   * dismissed until the change goes through, and the server drops the mark
   * as soon as it does.
   * ================================================================ */
  var forcedShown = false

  function forcePasswordChange () {
    var S = W.S
    if (forcedShown) return
    if (!S || !S.me || !S.me.mustChangePassword) return
    if (!W.showModal) return
    forcedShown = true
    var tr = W.tr || function (s) { return s }
    W.showModal(function (m) {
      var h = D.createElement('h3')
      h.textContent = tr('گذرواژه را عوض کنید')
      var note = D.createElement('div')
      note.className = 'modal-hint'
      note.textContent = tr('این حساب را مدیر ساخته و رمز کنونی را هم می‌داند؛ برای امنیت حسابتان یک گذرواژهٔ تازه بگذارید.')
      var cur = D.createElement('input')
      cur.type = 'password'; cur.autocomplete = 'off'
      cur.placeholder = tr('گذرواژهٔ کنونی')
      var n1 = D.createElement('input')
      n1.type = 'password'; n1.autocomplete = 'off'
      n1.placeholder = tr('گذرواژهٔ تازه')
      var n2 = D.createElement('input')
      n2.type = 'password'; n2.autocomplete = 'off'
      n2.placeholder = tr('تکرار گذرواژهٔ تازه')
      var acts = D.createElement('div')
      acts.className = 'row-actions'
      var ok = D.createElement('button')
      ok.type = 'button'
      ok.className = 'primary'
      ok.textContent = tr('تغییر گذرواژه')
      ok.onclick = function () {
        var toast = W.toast || function () {}
        if (n1.value.length < 8) { toast(tr('گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد')); return }
        if (n1.value !== n2.value) { toast(tr('تکرار گذرواژه یکسان نیست')); return }
        ok.disabled = true
        W.api('password', { current: cur.value, next: n1.value }).then(function (d) {
          if (d && d.token) {
            S.token = d.token
            try { localStorage.setItem('token', d.token) } catch (e) {}
          }
          if (S.me) delete S.me.mustChangePassword
          toast(tr('گذرواژه عوض شد'))
          W.closeModal()
        }).catch(function (e) {
          ok.disabled = false
          toast((e && e.message) || '')
        })
      }
      acts.appendChild(ok)
      m.appendChild(h)
      m.appendChild(note)
      m.appendChild(cur)
      m.appendChild(n1)
      m.appendChild(n2)
      m.appendChild(acts)
    })
  }

  function tick () {
    syncAccent()
    watchDates()
    keepFoldersReachable()
    sealHeader()
    forcePasswordChange()
  }

  W.addEventListener('mrx-app-ready', function () {
    tick()
    setTimeout(tick, 400)
  })

  if (D.readyState === 'loading') {
    D.addEventListener('DOMContentLoaded', tick)
  } else {
    tick()
  }

  setInterval(tick, 1500)

  W.FIXES14 = { sync: tick, accent: syncAccent, dates: dedupeDate }
})(window, document)
