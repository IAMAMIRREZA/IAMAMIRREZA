/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window
  var $ = function (id) { return D.getElementById(id) }
  var qs = function (s, r) { return (r || D).querySelector(s) }
  var qsa = function (s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)) }
  var ic = function (n, s) { try { return W.icon ? W.icon(n, s || 20) : '' } catch (e) { return '' } }
  var fa = function (v) { try { return W.faNum ? W.faNum(v) : String(v) } catch (e) { return String(v) } }
  var dur = function (v) { try { return W.fmtDur ? W.fmtDur(v) : '' } catch (e) { return '' } }
  var sizeOf = function (v) { try { return W.fmtSize ? W.fmtSize(v) : '' } catch (e) { return '' } }
  var toast = function (t) { try { if (W.toast) W.toast(t) } catch (e) {} }
  var abs = function (u) { try { return W.abs ? W.abs(u) : u } catch (e) { return u } }
  var tx = function (s) { try { return (W.I18N && W.I18N.t(s)) || s } catch (e) { return s } }

  function el (tag, cls, html) {
    var n = D.createElement(tag)
    if (cls) n.className = cls
    if (html != null) n.innerHTML = html
    return n
  }

  /*
   * ============================================================
   * ============================================================
   */
  var NP = {
    bar: null,
    audio: null,
    meta: null,
    known: []
  }

  function npMount () {
    var pane = $('chat-pane')
    var pin = $('pin-bar')
    if (pin && pin.parentNode) return { parent: pin.parentNode, after: pin, fallback: false }
    if (pane) return { parent: pane, after: pane.querySelector('.chat-head'), fallback: false }
    return { parent: D.body, after: null, fallback: true }
  }

  function npRelocate () {
    if (!NP.bar) return
    var disconnected = !NP.bar.isConnected || !D.body.contains(NP.bar)
    var stillFallback = NP.bar.classList.contains('np-fallback')
    if (!disconnected && !stillFallback) return
    var loc = npMount()
    NP.bar.classList.toggle('np-fallback', !!loc.fallback)
    if (!disconnected && loc.fallback === stillFallback) return
    if (loc.after && loc.after.nextSibling) loc.parent.insertBefore(NP.bar, loc.after.nextSibling)
    else loc.parent.appendChild(NP.bar)
  }

  function npBuild () {
    if (NP.bar) { npRelocate(); return NP.bar }
    var b = el('div', '')
    b.id = 'np-bar'
    b.innerHTML =
      '<span class="np-play"></span>' +
      '<span class="np-eq"><i></i><i></i><i></i></span>' +
      '<span class="np-mid"><span class="np-title"></span><span class="np-sub"></span></span>' +
      '<span class="np-act np-open"></span>' +
      '<span class="np-act np-close"></span>' +
      '<span class="np-line"><i></i></span>'
    var loc = npMount()
    if (loc.fallback) b.classList.add('np-fallback')
    if (loc.after && loc.after.nextSibling) loc.parent.insertBefore(b, loc.after.nextSibling)
    else loc.parent.appendChild(b)
    NP.bar = b
    qs('.np-open', b).innerHTML = ic('chevronUp', 18) || ic('up', 18) || ic('more', 18)
    qs('.np-close', b).innerHTML = ic('close', 18)
    qs('.np-play', b).innerHTML = ic('pause', 18)
    qs('.np-play', b).onclick = function (e) {
      e.stopPropagation()
      var a = NP.audio
      if (!a) return
      if (a.paused) { NP.stopOthers(a); a.play().catch(function () {}) } else a.pause()
      npPaint()
    }
    qs('.np-close', b).onclick = function (e) {
      e.stopPropagation()
      if (NP.audio) { try { NP.audio.pause() } catch (er) {} }
      npHide()
    }
    b.onclick = function () { npOpenFull() }
    return b
  }

  function npTracks () {
    try { if (W.TRACKS && W.TRACKS.length) return W.TRACKS } catch (e) {}
    try { if (typeof TRACKS !== 'undefined' && TRACKS) return TRACKS } catch (e) {}
    return []
  }

  function npState () {
    try { if (W.PL_STATE) return W.PL_STATE } catch (e) {}
    try { if (typeof PL_STATE !== 'undefined') return PL_STATE } catch (e) {}
    return null
  }

  function npTrack () {
    var m = NP.meta || {}
    if (m.md && m.md.url) return m.md
    var list = npTracks()
    var a = NP.audio
    var src = (a && a.src) ? String(a.src) : ''
    for (var i = 0; i < list.length; i++) {
      var u = String(list[i].url || '')
      if (!u) continue
      var tail = u.replace(/^https?:\/\/[^/]+/, '')
      if (src && tail && src.indexOf(tail) >= 0) return list[i]
    }
    var st = npState()
    if (st && st.i >= 0 && list[st.i]) return list[st.i]
    return list.length ? list[list.length - 1] : null
  }

  function npOpenFull () {
    var m = NP.meta || {}
    if (m.kind === 'voice') {
      if (m.chatId && W.openChat && W.S && W.S.active !== m.chatId) W.openChat(m.chatId)
      setTimeout(function () { if (m.seq && W.scrollToSeq) W.scrollToSeq(m.seq) }, 260)
      return
    }
    var open = D.querySelector('.pl-wrap')
    if (open) {
      open.classList.add('np-focus')
      setTimeout(function () { open.classList.remove('np-focus') }, 420)
      return
    }
    var t = npTrack()
    var done = false
    if (W.openPlayer && t) {
      try { W.openPlayer(t); done = !!D.querySelector('.pl-wrap') } catch (e) { done = false }
    }
    if (!done && m.chatId && W.openChat) {
      try {
        if (!W.S || W.S.active !== m.chatId) W.openChat(m.chatId)
        setTimeout(function () { if (m.seq && W.scrollToSeq) W.scrollToSeq(m.seq) }, 260)
        done = true
      } catch (e) {}
    }
    if (!done) toast('پخش‌کننده در دسترس نیست')
  }

  function npHide () {
    if (NP.bar) NP.bar.classList.remove('on')
    D.body.classList.remove('np-on')
    NP.audio = null
    NP.meta = null
  }

  function npPaint () {
    var b = npBuild()
    var a = NP.audio
    var m = NP.meta || {}
    if (!a) { npHide(); return }
    b.classList.add('on')
    D.body.classList.add('np-on')
    qs('.np-title', b).textContent = m.title || 'در حال پخش'
    var sub = m.sub || ''
    if (a.duration && isFinite(a.duration)) {
      sub = (sub ? sub + ' · ' : '') + fa(dur(Math.floor(a.currentTime || 0))) + ' / ' + fa(dur(Math.floor(a.duration)))
    }
    qs('.np-sub', b).textContent = sub
    qs('.np-play', b).innerHTML = a.paused ? ic('play', 18) : ic('pause', 18)
    b.classList.toggle('playing', !a.paused)
    var pct = (a.duration && isFinite(a.duration)) ? Math.min(100, (a.currentTime / a.duration) * 100) : 0
    qs('.np-line i', b).style.width = pct + '%'
  }

  NP.claim = function (audio, meta) {
    if (!audio) return
    NP.audio = audio
    NP.meta = meta || {}
    if (NP.known.indexOf(audio) < 0) {
      NP.known.push(audio)
      audio.addEventListener('timeupdate', function () { if (NP.audio === audio) npPaint() })
      audio.addEventListener('play', function () { if (NP.audio === audio) npPaint() })
      audio.addEventListener('pause', function () { if (NP.audio === audio) npPaint() })
      audio.addEventListener('ended', function () { if (NP.audio === audio) npHide() })
    }
    npPaint()
    try {
      if (navigator.mediaSession) {
        navigator.mediaSession.metadata = new W.MediaMetadata({
          title: NP.meta.title || 'پیام‌رسان',
          artist: NP.meta.sub || ''
        })
        navigator.mediaSession.setActionHandler('play', function () { audio.play().catch(function () {}) })
        navigator.mediaSession.setActionHandler('pause', function () { audio.pause() })
      }
    } catch (e) {}
  }

  NP.stopOthers = function (except) {
    NP.known.forEach(function (a) { if (a !== except && !a.paused) { try { a.pause() } catch (e) {} } })
    qsa('audio').forEach(function (a) { if (a !== except && !a.paused) { try { a.pause() } catch (e) {} } })
    try {
      var pa = W.playerAudio ? W.playerAudio() : null
      if (pa && pa !== except && !pa.paused) pa.pause()
    } catch (e) {}
  }

  W.NP = NP

  function hookMusic () {
    if (!W.playerAudio || W.playerAudio.__tg19) return
    var origPlayer = W.openPlayer
    var a = null
    try { a = W.playerAudio() } catch (e) {}
    if (!a) return
    W.playerAudio.__tg19 = true
    a.addEventListener('play', function () {
      NP.stopOthers(a)
      var t = null
      try { t = W.trackTitle ? W.trackTitle() : null } catch (e) {}
      var cur = null
      try {
        var lst = npTracks()
        var st = npState()
        cur = (st && st.i >= 0 && lst[st.i]) ? lst[st.i] : null
      } catch (e) {}
      NP.claim(a, {
        kind: 'music',
        md: cur,
        title: (t && t.title) || (typeof t === 'string' ? t : '') || 'موسیقی',
        sub: (t && t.artist) || 'در حال پخش'
      })
    })
    a.addEventListener('error', function () { toast('پخش فایل صوتی ممکن نشد') })
    if (origPlayer && !origPlayer.__tg19) {
      W.openPlayer = function () {
        var r = origPlayer.apply(this, arguments)
        setTimeout(function () {
          try {
            var au = W.playerAudio()
            if (au && au.paused && au.src) au.play().catch(function () {})
          } catch (e) {}
        }, 60)
        return r
      }
      W.openPlayer.__tg19 = true
    }
  }

  /*
   * ============================================================
   * ============================================================
   */
  var CONN = { state: 'ok', pill: null, t: null, hard: null, heal: null, shown: false, since: 0 }
  var GRACE = 2000
  var HEAL = 3000

  function connPill () {
    if (CONN.pill) return CONN.pill
    var p = el('div', '')
    p.id = 'conn-pill'
    p.innerHTML = '<span class="cp-spin"></span><span class="cp-tx">در حال اتصال</span><span class="cp-dots"><i></i><i></i><i></i></span>'
    D.body.appendChild(p)
    CONN.pill = p
    return p
  }

  function pillHide () {
    var p = connPill()
    p.classList.remove('on')
    CONN.shown = false
    clearTimeout(CONN.t); CONN.t = null
    clearTimeout(CONN.hard); CONN.hard = null
  }

  function pillShow (text, ok) {
    var p = connPill()
    p.classList.toggle('ok', !!ok)
    qs('.cp-spin', p).style.display = ok ? 'none' : ''
    qs('.cp-dots', p).style.display = ok ? 'none' : ''
    qs('.cp-tx', p).textContent = text
    p.classList.add('on')
    CONN.shown = true
  }

  function healStart () {
    if (CONN.heal) return
    CONN.heal = setInterval(function () {
      if (CONN.state === 'ok') { healStop(); return }
      if (!navigator.onLine) return
      var base = (typeof W.API_BASE === 'string' ? W.API_BASE : '') || ''
      var raw = (W.fetch && W.fetch.__orig) ? W.fetch.__orig : W.fetch
      try {
        raw.call(W, base + '/api/v1/health', { cache: 'no-store' }).then(function (r) {
          if (r && r.ok) connSet('ok')
        }).catch(function () {})
      } catch (e) {}
    }, HEAL)
  }

  function healStop () {
    if (CONN.heal) { clearInterval(CONN.heal); CONN.heal = null }
  }

  function connSet (state, text) {
    if (CONN.state === state && state !== 'ok') return
    var was = CONN.state
    CONN.state = state

    if (state === 'ok') {
      healStop()
      clearTimeout(CONN.t); CONN.t = null
      if (!CONN.shown || was === 'ok') { pillHide(); return }
      pillShow(text || 'متصل شد', true)
      CONN.t = setTimeout(pillHide, 1200)
      clearTimeout(CONN.hard)
      CONN.hard = setTimeout(pillHide, 3000)
      return
    }

    if (state === 'offline') {
      clearTimeout(CONN.t); CONN.t = null
      pillShow(text || 'اینترنت قطع است', false)
      healStart()
      return
    }

    CONN.since = new Date().getTime()
    healStart()
    clearTimeout(CONN.t)
    CONN.t = setTimeout(function () {
      if (CONN.state !== 'ok') pillShow(text || 'در حال اتصال', false)
    }, GRACE)
  }

  function initConn () {
    if (W.__tg19conn) return
    W.__tg19conn = true
    connPill()
    W.addEventListener('offline', function () { connSet('offline') })
    W.addEventListener('online', function () { connSet('connecting', 'در حال اتصال دوباره') })

    var ES = W.EventSource
    if (ES && !ES.__tg19) {
      var Wrapped = function (url, cfg) {
        var s = new ES(url, cfg)
        connSet('connecting')
        s.addEventListener('open', function () { connSet('ok') })
        s.addEventListener('error', function () {
          if (s.readyState === 2 || s.readyState === 0) connSet('connecting')
        })
        return s
      }
      Wrapped.prototype = ES.prototype
      Wrapped.CONNECTING = 0; Wrapped.OPEN = 1; Wrapped.CLOSED = 2
      Wrapped.__tg19 = true
      W.EventSource = Wrapped
    }

    var of = W.fetch
    if (of && !of.__tg19) {
      var isControl = function (a) {
        var u = ''
        try { u = typeof a === 'string' ? a : (a && a.url) || '' } catch (e) { u = '' }
        if (!u) return false
        if (u.indexOf('/uploads/') >= 0) return false
        return u.indexOf('/api/') >= 0
      }
      var nf = function (input) {
        var ctl = isControl(input)
        return of.apply(this, arguments).then(function (r) {
          if (ctl && navigator.onLine) connSet('ok')
          return r
        }).catch(function (e) {
          var isAbort = e && (e.name === 'AbortError' || String(e).indexOf('AbortError') >= 0)
          if (ctl && !isAbort) connSet(navigator.onLine ? 'connecting' : 'offline')
          throw e
        })
      }
      nf.__tg19 = true
      nf.__orig = of
      W.fetch = nf
    }

    W.__conn = {
      state: function () { return CONN.state },
      set: connSet,
      hide: pillHide
    }
  }

  /*
   * ============================================================
   * ============================================================
   */
  function pinPanel () {
    var pane = qs('.chat-pane') || $('chat-pane') || $('main')
    if (!pane) return null
    var p = $('pinned-panel')
    if (p) return p
    p = el('div', '')
    p.id = 'pinned-panel'
    p.innerHTML =
      '<div class="pp-head"><button class="icon-btn pp-close" type="button"></button>' +
      '<span class="pp-title">پیام‌های سنجاق‌شده</span></div>' +
      '<div class="pp-list"></div>'
    pane.appendChild(p)
    qs('.pp-close', p).innerHTML = ic('close', 22)
    qs('.pp-close', p).onclick = function () { p.classList.remove('on') }
    p.onclick = function (e) { if (e.target === p) p.classList.remove('on') }
    return p
  }

  function openPinPanel () {
    var p = pinPanel()
    if (!p || !W.S) return
    var c = W.S.chats.get(W.S.active)
    if (!c) return
    var seqs = []
    try { seqs = (W.pinnedList ? W.pinnedList(c) : (c.pinned || [])) || [] } catch (e) { seqs = c.pinned || [] }
    var msgs = []
    try { msgs = (W.msgsOf ? W.msgsOf(W.S.active) : []) || [] } catch (e) { msgs = [] }
    var list = qs('.pp-list', p)
    list.innerHTML = ''
    if (!seqs.length) list.appendChild(el('div', 'pp-item', '<div class="pp-tx">پیام سنجاق‌شده‌ای نیست</div>'))
    seqs.slice().reverse().forEach(function (sq) {
      var m = null
      for (var i = 0; i < msgs.length; i++) { if (msgs[i].seq === sq) { m = msgs[i]; break } }
      var it = el('div', 'pp-item')
      var nm = el('div', 'pp-name')
      nm.textContent = m ? (m.authorName || 'پیام') : 'پیام #' + fa(sq)
      it.appendChild(nm)
      var tx = el('div', 'pp-tx')
      var body = ''
      if (m) body = (m.text || '') || (m.media ? 'رسانه' : '')
      tx.textContent = body || 'برای رفتن به پیام بزنید'
      it.appendChild(tx)
      it.onclick = function () {
        p.classList.remove('on')
        if (W.scrollToSeq) W.scrollToSeq(sq)
      }
      list.appendChild(it)
    })
    p.classList.add('on')
  }

  function initPin () {
    var bar = $('pin-bar') || qs('.pin-bar')
    if (!bar || bar.__tg19) return
    bar.__tg19 = true
    bar.addEventListener('click', function (e) {
      var t = e.target
      if (t && t.closest && (t.closest('#pin-close') || t.closest('.pin-close'))) return
      e.preventDefault(); e.stopPropagation()
      openPinPanel()
    }, true)
  }

  /*
   * ============================================================
   * ============================================================
   */
  var CSEL = { on: false, ids: {} }
  var selCount = function () { return Object.keys(CSEL.ids).length }

  function selBar () {
    var sb = $('chat-sel-bar')
    if (sb) return sb
    var side = $('sidebar')
    if (!side) return null
    sb = el('div', '')
    sb.id = 'chat-sel-bar'
    sb.innerHTML =
      '<button class="icon-btn cs-x" type="button"></button>' +
      '<span class="csb-count"></span>' +
      '<button class="icon-btn cs-read" type="button" title="خوانده شد"></button>' +
      '<button class="icon-btn cs-mute" type="button" title="بی‌صدا"></button>' +
      '<button class="icon-btn cs-pin" type="button" title="سنجاق"></button>' +
      '<button class="icon-btn cs-arch" type="button" title="بایگانی"></button>' +
      '<button class="icon-btn cs-del" type="button" title="حذف"></button>' +
      '<button class="icon-btn cs-more" type="button" title="بیشتر"></button>'
    side.insertBefore(sb, side.firstChild)
    qs('.cs-x', sb).innerHTML = ic('close', 22)
    qs('.cs-read', sb).innerHTML = ic('check', 21) || ic('read', 21)
    qs('.cs-mute', sb).innerHTML = ic('mute', 20) || ic('bell', 20)
    qs('.cs-pin', sb).innerHTML = ic('pin', 20)
    qs('.cs-arch', sb).innerHTML = ic('archive', 20)
    qs('.cs-del', sb).innerHTML = ic('trash', 20) || ic('delete', 20)
    qs('.cs-more', sb).innerHTML = ic('more', 20) || '⋮'
    qs('.cs-x', sb).onclick = selEnd
    qs('.cs-read', sb).onclick = function () { selEach(function (c) { return W.api('read', { chatId: c.id, maxSeq: c.lastSeq }) }) }
    qs('.cs-mute', sb).onclick = function () { selEach(function (c) { return W.api('pref', { chatId: c.id, muted: !c.muted }) }) }
    qs('.cs-pin', sb).onclick = function () { selEach(function (c) { return W.api('pref', { chatId: c.id, pinned: !c.pinnedChat }) }) }
    qs('.cs-arch', sb).onclick = function () { selEach(function (c) { return W.api('pref', { chatId: c.id, archived: !c.archived }) }) }
    qs('.cs-del', sb).onclick = function () {
      var n = selCount()
      var run = function () { selEach(function (c) { return W.api('leave', { chatId: c.id }) }) }
      if (W.confirmModal) W.confirmModal(fa(n) + ' گفتگو حذف شود؟', run)
      else run()
    }
    qs('.cs-more', sb).onclick = function (e) {
      e.stopPropagation()
      var btn = qs('.cs-more', sb)
      var rect = btn.getBoundingClientRect()
      var ids = Object.keys(CSEL.ids)
      if (ids.length === 1) {
        var c = W.S && W.S.chats.get(ids[0])
        if (c && typeof W.chatMenu === 'function') {
          W.chatMenu(rect.right, rect.bottom + 6, c, { alignEnd: true })
        }
      } else if (ids.length > 1) {
        var items = [
          { icon: 'bell', label: 'علامت خوانده‌نشده', fn: function () {
            selEach(function (c) { return W.api('markUnread', { chatId: c.id }) })
          }},
          { icon: 'trash', label: 'پاک‌کردن تاریخچه برای همه', danger: true, fn: function () {
            if (W.confirmModal) {
              var n = ids.length
              W.confirmModal((W.fa ? W.fa(n) : n) + ' گفتگو پاک شود؟', function () {
                selEach(function (c) { return W.api('clear', { chatId: c.id }) })
              })
            }
          }}
        ]
        if (typeof W.showMenu === 'function') W.showMenu(rect.right, rect.bottom + 6, items, { alignEnd: true })
      }
    }
    return sb
  }

  function selEach (fn) {
    var jobs = []
    Object.keys(CSEL.ids).forEach(function (id) {
      var c = W.S && W.S.chats.get(id)
      if (!c) return
      var pr = null
      try { pr = fn(c) } catch (e) {}
      if (pr && pr.then) jobs.push(pr.catch(function (er) { toast((er && er.message) || 'خطا') }))
    })
    Promise.all(jobs).then(function () {
      selEnd()
      try { if (W.loadChats) W.loadChats(); else if (W.renderChatList) W.renderChatList() } catch (e) {}
    })
  }

  function selStart (id) {
    CSEL.on = true
    CSEL.ids = {}
    if (id) CSEL.ids[id] = 1
    D.body.classList.add('chat-sel')
    var sb = selBar()
    if (sb) sb.classList.add('on')
    selPaint()
    try { if (navigator.vibrate) navigator.vibrate(12) } catch (e) {}
  }

  function selEnd () {
    CSEL.on = false
    CSEL.ids = {}
    D.body.classList.remove('chat-sel')
    var sb = $('chat-sel-bar')
    if (sb) sb.classList.remove('on')
    qsa('.chat-item.picked').forEach(function (n) { n.classList.remove('picked') })
  }

  function selToggle (id) {
    if (CSEL.ids[id]) delete CSEL.ids[id]
    else CSEL.ids[id] = 1
    if (!selCount()) { selEnd(); return }
    selPaint()
  }

  function selPaint () {
    var sb = selBar()
    if (!sb) return
    qs('.csb-count', sb).textContent = fa(selCount()) + ' انتخاب شده'
    qsa('#chat-list .chat-item').forEach(function (n) {
      var id = chatIdOf(n)
      if (!id) return
      n.classList.toggle('picked', !!CSEL.ids[id])
      if (!qs('.ci-check', n)) n.appendChild(el('span', 'ci-check', ic('check', 13)))
    })
  }

  function chatIdOf (node) {
    if (!node) return null
    return node.getAttribute('data-chat') || node.getAttribute('data-id') ||
      (node.dataset ? (node.dataset.chat || node.dataset.id || node.dataset.chatId) : null) || null
  }

  function initChatSelect () {
    var list = $('chat-list')
    if (!list || list.__tg19sel) return
    list.__tg19sel = true
    var timer = null, startY = 0, startX = 0, longed = false

    function openMenuAt (it, x, y) {
      try {
        it.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, clientX: x, clientY: y
        }))
      } catch (e) {}
    }

    list.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.avatar')) {
        // Holding avatar is exclusively for unread peek! Never select chat or set selection timers.
        return
      }
      var it = e.target.closest ? e.target.closest('.chat-item') : null
      if (!it) return
      var id = chatIdOf(it)
      longed = false
      startY = e.clientY
      startX = e.clientX
      var px = e.clientX
      var py = e.clientY
      clearTimeout(timer)
      timer = setTimeout(function () {
        if (it.classList.contains('ci-swiping')) return
        longed = true
        try { if (navigator.vibrate) navigator.vibrate(12) } catch (e2) {}
        if (CSEL.on) {
          if (id) selToggle(id)
        } else {
          if (id) selStart(id)
        }
      }, 380)
    }, true)

    list.addEventListener('pointermove', function (e) {
      var dy = Math.abs(e.clientY - startY)
      var dx = Math.abs(e.clientX - startX)
      if (dy > 12 || dx > 8) clearTimeout(timer)
    }, true)

    list.addEventListener('pointerup', function (e) {
      clearTimeout(timer)
      if (e.target.closest && e.target.closest('.avatar')) return
      var it = e.target.closest ? e.target.closest('.chat-item') : null
      if (longed) { e.preventDefault(); e.stopPropagation(); longed = false; return }
      if (CSEL.on && it) {
        e.preventDefault(); e.stopPropagation()
        var id = chatIdOf(it)
        if (id) selToggle(id)
      }
    }, true)

    list.addEventListener('pointercancel', function (e) {
      clearTimeout(timer)
      if (e.target.closest && e.target.closest('.avatar')) return
    }, true)
    list.addEventListener('click', function (e) {
      if (!CSEL.on) return
      var it = e.target.closest ? e.target.closest('.chat-item') : null
      if (it) { e.preventDefault(); e.stopPropagation() }
    }, true)

    list.addEventListener('contextmenu', function (e) {
      if (!CSEL.on) return
      e.preventDefault(); e.stopPropagation()
      var it = e.target.closest ? e.target.closest('.chat-item') : null
      var id = chatIdOf(it)
      if (id) selToggle(id)
    }, true)

    try { new MutationObserver(function () { if (CSEL.on) selPaint() }).observe(list, { childList: true }) } catch (e) {}
  }

  /*
   * ============================================================
   * ============================================================
   */
  function initHeadEdit () {
    var head = qs('.side-head')
    if (!head || head.__tg19) return
    head.__tg19 = true
    qsa('button', head).forEach(function (b) {
      if (b.id === 'menu-btn' || b.id === 'chat-select-btn') return
      var t = (b.getAttribute('title') || '') + ' ' + (b.getAttribute('aria-label') || '')
      if (/تنظیمات|settings|edit-btn/i.test(t) || b.id === 'edit-btn') b.remove()
    })
    var oldEdit = $('edit-btn')
    if (oldEdit) oldEdit.remove()
    if ($('chat-select-btn')) return
    var b = el('button', 'icon-btn')
    b.id = 'chat-select-btn'
    b.type = 'button'
    b.title = tr ? tr('انتخاب گفتگوها', 'Select Chats') : 'انتخاب گفتگوها'
    b.innerHTML = '<span class="csb-ic-sel"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg></span><span class="csb-ic-close"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>'
    b.onclick = function () {
      if (W.ChatSelect) W.ChatSelect.toggle()
    }
    head.appendChild(b)
  }

  /*
   * ============================================================
   * ============================================================
   */
  function autoOn () {
    try { if (W.SET && typeof W.SET.autoDownload !== 'undefined') return W.SET.autoDownload !== false } catch (e) {}
    return !D.body.classList.contains('no-autoload')
  }

  function kindLabel (kind, md) {
    if (kind === 'image') return tx('عکس')
    if (kind === 'videonote') return tx('پیام ویدیویی')
    if (kind === 'video') return tx('ویدیو')
    if (kind === 'gif') return tx('گیف')
    return (md && md.name) || tx('فایل')
  }

  function loadNode (node, url, kind) {
    try { if (node.tagName === 'IMG') node.loading = 'eager' } catch (e) {}
    node.style.display = ''
    node.src = url
    if (node.tagName === 'VIDEO') {
      try { node.load() } catch (e) {}
      if (kind === 'videonote') { try { node.play().catch(function () {}) } catch (e) {} }
    }
  }

  var DL_SET = new Set()
  function markDownloaded (u) {
    try {
      DL_SET.add(u)
      sessionStorage.setItem('dl:' + u, '1')
    } catch (_) {}
  }
  function isDownloaded (u) {
    try {
      if (DL_SET.has(u)) return true
      if (sessionStorage.getItem('dl:' + u) === '1') return true
    } catch (_) {}
    return false
  }

  function gate (node, md, kind) {
    if (!node || !md) return node
    var url = abs(md.url)

    if (autoOn() || isDownloaded(url)) { loadNode(node, url, kind); return node }

    if (W.VAULT && W.VAULT.hasFile) {
      W.VAULT.hasFile(url).then(function (has) {
        if (has && !node.src) {
          markDownloaded(url)
          loadNode(node, url, kind)
          var w = node.parentNode
          if (w && w.classList && w.classList.contains('mg')) {
            w.classList.remove('loading')
            w.classList.add('loaded')
            node.style.display = ''
            node.style.visibility = ''
          }
        }
      })
    }

    var wrap = el('div', 'mg')
    var canvas = el('div', 'mg-canvas')
    wrap.appendChild(canvas)
    if (md.width > 0 && md.height > 0) {
      wrap.style.aspectRatio = md.width + ' / ' + md.height
      wrap.classList.add('mg-ar')
      var fw = md.width < 320 ? md.width : 320
      if (fw * md.height / md.width > 340) fw = Math.round(340 * md.width / md.height)
      wrap.style.width = 'min(' + fw + 'px, 78vw)'
    }
    var thumb = md.blur || md.thumb || md.preview || md.poster
    if (thumb) {
      var im = el('img', 'mg-thumb')
      im.src = String(thumb).slice(0, 5) === 'data:' ? thumb : abs(thumb)
      im.alt = ''
      wrap.appendChild(im)
      wrap.classList.add('has-thumb')
    }
    var ov = el('div', 'mg-ov')
    ov.appendChild(el('div', 'mg-btn', ic('download', 24) || ''))
    var mgLb = el('div', 'mg-lb')
    mgLb.textContent = tx('دانلود') + ' ' + kindLabel(kind, md)
    ov.appendChild(mgLb)
    var tag = el('div', 'mg-tag')
    tag.textContent = kindLabel(kind, md) + (md.size ? ' · ' + fa(sizeOf(md.size)) : '') +
      (md.duration && kind !== 'image' ? ' · ' + fa(dur(md.duration)) : '')
    ov.appendChild(tag)
    wrap.appendChild(ov)
    wrap.appendChild(el('div', 'mg-ring', '<i></i>'))

    var parent = node.parentNode
    var next = node.nextSibling
    node.style.visibility = 'hidden'
    wrap.appendChild(node)
    if (parent) parent.insertBefore(wrap, next)

    var done = function () {
      wrap.classList.remove('loading')
      wrap.classList.add('loaded')
      node.style.display = ''
      node.style.visibility = ''
    }
    node.addEventListener('load', done)
    node.addEventListener('loadeddata', done)
    node.addEventListener('error', function () {
      wrap.classList.remove('loading')
      toast('بارگیری ناموفق بود')
    })

    wrap.addEventListener('click', function (e) {
      if (wrap.classList.contains('loaded')) return
      e.preventDefault(); e.stopPropagation()
      wrap.classList.add('loading')
      markDownloaded(url)
      if (W.VAULT && W.VAULT.keepFile) W.VAULT.keepFile(url)
      loadNode(node, url, kind)
    }, true)

    return node
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  var CK = 'tg19.cache.'
  function cGet (k) { try { return JSON.parse(localStorage.getItem(CK + k) || 'null') } catch (e) { return null } }
  function cSet (k, v) { try { localStorage.setItem(CK + k, JSON.stringify(v)) } catch (e) {} }

  function dropLegacyCache () {
    try {
      var kill = []
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i)
        if (k && k.indexOf(CK) === 0) kill.push(k)
      }
      for (var j = 0; j < kill.length; j++) localStorage.removeItem(kill[j])
    } catch (e) {}
  }

  function initCache () {
    if (W.__tg19cache) return
    if (!W.S || !W.S.chats) return
    W.__tg19cache = true

    if (W.VAULT && !W.VAULT.isOff()) { dropLegacyCache(); return }

    /* ---------- Chats ---------- */
    var oLoad = W.loadChats
    if (oLoad && !oLoad.__tg19) {
      var nLoad = function () {
        try {
          if (W.S.chats.size === 0) {
            var cached = cGet('chats')
            if (cached && cached.length) {
              cached.forEach(function (c) { if (!W.S.chats.has(c.id)) W.S.chats.set(c.id, c) })
              if (W.renderChatList) W.renderChatList()
            }
          }
        } catch (e) {}
        var r = oLoad.apply(this, arguments)
        var save = function () {
          try {
            var arr = []
            W.S.chats.forEach(function (c) { arr.push(c) })
            cSet('chats', arr.slice(0, 60))
          } catch (e) {}
        }
        if (r && r.then) r.then(save, function () {})
        else setTimeout(save, 800)
        return r
      }
      nLoad.__tg19 = true
      W.loadChats = nLoad
    }

    var oOpen = W.openChat
    if (oOpen && !oOpen.__tg19) {
      var nOpen = function (id) {
        try {
          if (id && W.S.msgs && !W.S.msgs.has(id)) {
            var cm = cGet('m.' + id)
            if (cm && cm.length) W.S.msgs.set(id, cm)
          }
        } catch (e) {}
        return oOpen.apply(this, arguments)
      }
      nOpen.__tg19 = true
      W.openChat = nOpen
    }

    var lastLen = -1
    setInterval(function () {
      try {
        if (document.hidden) return
        var id = W.S.active
        if (!id || !W.S.msgs) return
        var list = W.S.msgs.get(id)
        if (!list || !list.length) return
        if (list.length === lastLen) return
        lastLen = list.length
        cSet('m.' + id, list.slice(-60))
      } catch (e) {}
    }, 4000)
  }

  /*
   * ============================================================
   * ============================================================
   */
  /*
   * Two headings for the same day appear when the messages arrive in more
   * than one chunk: each chunk only compares its rows against its own first
   * one, so the seam between chunks gets a second heading. Sweeping the DOM
   * cures it for every backend instead of only for the one that happens to
   * paginate that way, which is why the worker showed it and the plain server
   * did not. In a chronological list a day can only start once, so a heading
   * repeating the previous heading's text is always the spurious one.
   */
  function dropDupSeps () {
    var box = $('messages') || qs('.messages')
    if (!box) return
    var seps = qsa('.day-sep, .day-chip, .date-sep', box)
    var lastTx = ''
    for (var i = 0; i < seps.length; i++) {
      var el = seps[i]
      var tx = (el.textContent || '').trim()
      if (!tx) continue
      if (tx === lastTx && el.parentNode) { el.parentNode.removeChild(el); continue }
      lastTx = tx
    }
  }

  /* v14.0.87: split in two. The scroll path (every frame while scrolling)
     only decides whether the floating date pill duplicates an inline
     heading, with a binary search over the (sorted) headings instead of
     reading every one. Removing duplicate headings and the jump-button
     check run when the list changes, not on every scroll frame. */
  var pillCache = { box: null, pill: null, seps: null, at: 0 }
  function dedupePill () {
    var t = Date.now()
    var box = pillCache.box
    if (!box || !box.isConnected || t - pillCache.at > 1500) {
      box = pillCache.box = $('messages') || qs('.messages')
      pillCache.pill = qs('.date-pill')
      pillCache.seps = box ? qsa('.day-sep, .day-chip, .date-sep', box) : []
      pillCache.at = t
    }
    var pill = pillCache.pill
    if (!pill || !box) return
    var seps = pillCache.seps
    if (!seps.length) { pill.classList.remove('dup'); return }
    var top = box.scrollTop
    /* first heading whose top is below `top - 10` */
    var lo = 0, hi = seps.length - 1, idx = seps.length
    while (lo <= hi) {
      var mid = (lo + hi) >> 1
      if (seps[mid].offsetTop - top > -10) { idx = mid; hi = mid - 1 } else lo = mid + 1
    }
    var dup = idx < seps.length && seps[idx].isConnected && (seps[idx].offsetTop - top) < 78
    pill.classList.toggle('dup', dup)
  }
  function dedupe () {
    try { dropDupSeps() } catch (e) {}
    var jd = qs('.jump-down')
    if (jd) jd.classList.toggle('dup', !!($('jump-bottom') || qs('.jump-bottom')))
    pillCache.at = 0
    dedupePill()
  }

  function initDedupe () {
    var box = $('messages') || qs('.messages')
    if (!box || box.__tg19dd) return
    box.__tg19dd = true
    if (typeof W.onMsgScroll === 'function') W.onMsgScroll(dedupePill)
    else box.addEventListener('scroll', function () { dedupePill() }, { passive: true })
    var ddPend = 0
    try {
      new MutationObserver(function () {
        pillCache.at = 0
        if (ddPend) return
        ddPend = requestAnimationFrame(function () { ddPend = 0; dedupe() })
      }).observe(box, { childList: true })
    } catch (e) {}
    setInterval(dedupe, 3000)
  }

  /*
   * ============================================================
   * ============================================================
   */
  var CUK = 'tg19.custom'
  var CU = { accent: 'blue', wall: 'mesh', bubble: 'round', density: 'normal', text: 'normal', blur: true, sq: false }

  function cuLoad () {
    try {
      var s = JSON.parse(localStorage.getItem(CUK) || 'null')
      if (s) Object.keys(s).forEach(function (k) { CU[k] = s[k] })
    } catch (e) {}
    cuApply()
  }

  function cuApply () {
    var b = D.body
    b.setAttribute('data-accent', CU.accent || 'blue')
    b.setAttribute('data-wall', CU.wall || 'mesh')
    b.setAttribute('data-bubble', CU.bubble || 'round')
    b.setAttribute('data-density', CU.density || 'normal')
    b.setAttribute('data-text', CU.text || 'normal')
    b.classList.toggle('no-blur', CU.blur === false)
    b.classList.toggle('sq-avatars', CU.sq === true)
    try { localStorage.setItem(CUK, JSON.stringify(CU)) } catch (e) {}
  }

  function cuBuild (host) {
    var box = el('div', 'cu-box')
    var mk = function (title, key, opts, dots) {
      var sec = el('div', 'cu-sec')
      sec.appendChild(el('div', 'cu-h', title))
      var row = el('div', 'cu-row')
      opts.forEach(function (o) {
        var c = el('button', 'cu-chip' + (dots ? ' cu-dot' : ''))
        c.type = 'button'
        if (dots) c.style.background = o[2]
        else c.textContent = o[1]
        if (CU[key] === o[0]) c.classList.add('on')
        c.onclick = function () {
          CU[key] = o[0]
          cuApply()
          qsa('.cu-chip', row).forEach(function (x) { x.classList.remove('on') })
          c.classList.add('on')
        }
        row.appendChild(c)
      })
      sec.appendChild(row)
      box.appendChild(sec)
    }
    mk('رنگ اصلی', 'accent', [
      ['blue', '', '#3390ec'], ['teal', '', '#00a884'], ['violet', '', '#7d5bf0'],
      ['rose', '', '#f0518b'], ['amber', '', '#e0912b'], ['slate', '', '#6b7f96']
    ], true)
    mk('پس‌زمینهٔ گفتگو', 'wall', [['mesh', 'ملایم'], ['dots', 'نقطه‌چین'], ['none', 'ساده']])
    mk('شکل حباب پیام', 'bubble', [['round', 'گرد'], ['normal', 'عادی'], ['sharp', 'تیز']])
    mk('تراکم فهرست', 'density', [['dense', 'فشرده'], ['normal', 'عادی'], ['roomy', 'باز']])
    mk('اندازهٔ متن', 'text', [['small', 'کوچک'], ['normal', 'عادی'], ['big', 'بزرگ']])

    var sec2 = el('div', 'cu-sec')
    sec2.appendChild(el('div', 'cu-h', 'بیشتر'))
    var row2 = el('div', 'cu-row')
    var t1 = el('button', 'cu-chip' + (CU.blur === false ? '' : ' on'))
    t1.type = 'button'; t1.textContent = 'افکت شیشه‌ای'
    t1.onclick = function () { CU.blur = CU.blur === false; cuApply(); t1.classList.toggle('on', CU.blur !== false) }
    var t2 = el('button', 'cu-chip' + (CU.sq ? ' on' : ''))
    t2.type = 'button'; t2.textContent = 'آواتار گوشه‌دار'
    t2.onclick = function () { CU.sq = !CU.sq; cuApply(); t2.classList.toggle('on', CU.sq) }
    row2.appendChild(t1); row2.appendChild(t2)
    sec2.appendChild(row2)
    box.appendChild(sec2)

    if (host && host.appendChild) host.appendChild(box)
    return box
  }


  /*
   * ============================================================
   * ============================================================
   */
  function layout () {
    var coarse = W.matchMedia && W.matchMedia('(pointer: coarse)').matches
    var narrow = W.innerWidth <= 900
    var rz = $('pane-resizer')
    if (rz) rz.style.display = (coarse || narrow) ? 'none' : ''
    D.body.classList.toggle('landscape', W.innerWidth > W.innerHeight && W.innerHeight <= 560)
    D.body.classList.toggle('narrow', W.innerWidth <= 680)
  }

  /*
   * ============================================================
   * ============================================================
   */
  function boot () {
    try { cuLoad() } catch (e) {}
    try { layout() } catch (e) {}
    try { initConn() } catch (e) {}
    try { npBuild() } catch (e) {}
    W.cuBuild = cuBuild
    tick()
    setInterval(tick, 900)
    W.addEventListener('resize', layout)
    W.addEventListener('orientationchange', function () { setTimeout(layout, 120) })
  }

  function tick () {
    try { hookMusic() } catch (e) {}
    try { initPin() } catch (e) {}
    try { initChatSelect() } catch (e) {}
    try { initHeadEdit() } catch (e) {}
    try { initCache() } catch (e) {}
    try { initDedupe() } catch (e) {}
    try { dedupe() } catch (e) {}
  }

  W.TG19 = {
    dedupe: dedupe,
    dedupePill: dedupePill,
    gate: gate,
    np: NP,
    conn: connSet,
    custom: cuBuild,
    selectMode: function (id) { selStart(id) },
    openPins: openPinPanel
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
