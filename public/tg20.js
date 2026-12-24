(function () {
  'use strict'
  var W = window
  var D = document
  if (W.__tg20) return
  W.__tg20 = true

  /*
   * ============================================================
   * ============================================================
   */
  var TF = null, NF = null
  function faTime (ms) {
    if (!ms) return ''
    try {
      if (!TF) TF = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' })
      return TF.format(new Date(ms))
    } catch (e) {
      var d = new Date(ms)
      return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2)
    }
  }
  function faN (n) {
    try { if (!NF) NF = new Intl.NumberFormat('fa-IR'); return NF.format(Number(n || 0)) } catch (e) { return String(n || 0) }
  }
  function el (tag, cls, txt) {
    var e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }
  function toast20 (m) {
    if (typeof W.toast === 'function') { try { W.toast(m); return } catch (e) {} }
    var t = el('div', 'tg20-toast', m)
    D.body.appendChild(t)
    setTimeout(function () { t.classList.add('off') }, 2200)
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t) }, 2600)
  }

  /*
   * ============================================================
   * ============================================================
   */
  var css = [
    '.tg20-ov{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9600;display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .18s}',
    '.tg20-ov.on{opacity:1}',
    '@media(min-width:720px){.tg20-ov{align-items:center}}',
    '.tg20-card{width:min(430px,100%);max-height:76vh;overflow:auto;background:var(--panel,#1b2430);color:var(--text,#fff);border-radius:18px 18px 0 0;padding:10px 0 14px;transform:translateY(18px);transition:transform .22s cubic-bezier(.2,.9,.3,1);box-shadow:0 -8px 30px rgba(0,0,0,.35)}',
    '@media(min-width:720px){.tg20-card{border-radius:18px}}',
    '.tg20-ov.on .tg20-card{transform:none}',
    '.tg20-grab{width:40px;height:4px;border-radius:3px;background:var(--stroke,#33404f);margin:2px auto 10px}',
    '.tg20-h{font-weight:700;font-size:15px;padding:0 18px 4px}',
    '.tg20-note{font-size:12.5px;color:var(--sub,#93a3b3);padding:0 18px 8px}',
    '.tg20-row{display:flex;align-items:center;gap:10px;padding:8px 18px;cursor:pointer}',
    '.tg20-row:hover{background:rgba(127,127,127,.10)}',
    '.tg20-av{width:38px;height:38px;border-radius:50%;flex:0 0 38px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;color:#fff;background:var(--accent,#2b7fd4);background-size:cover;background-position:center}',
    '.tg20-col{flex:1;min-width:0}',
    '.tg20-nm{display:flex;align-items:center;gap:6px;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.tg20-sub{font-size:12px;color:var(--sub,#93a3b3);margin-top:2px}',
    '.tg20-chip{font-size:10px;line-height:1.6;padding:1px 7px;border-radius:8px;color:var(--accent,#2b7fd4);border:1px solid color-mix(in srgb,var(--accent,#2b7fd4) 45%,transparent);background:color-mix(in srgb,var(--accent,#2b7fd4) 14%,transparent);white-space:nowrap;flex:0 0 auto}',
    '.bubble .author{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;row-gap:2px}',
    '.bubble .author .tg20-chip{font-size:9.5px;padding:0 6px;opacity:.92;transform:translateY(-1px)}',
    '.msg .mention .tg20-chip{display:none}',
    '.tg20-rx{font-size:18px;flex:0 0 auto}',
    '.tg20-empty{text-align:center;color:var(--sub,#93a3b3);font-size:14px;padding:26px 18px 30px}',
    '.tg20-seen-mini{display:inline-flex;align-items:center;gap:-6px;margin-inline-start:8px;vertical-align:middle}',
    '.tg20-mini{width:20px;height:20px;border-radius:50%;background:var(--accent,#2b7fd4);background-size:cover;background-position:center;border:1.5px solid var(--panel,#1b2430);margin-inline-start:-7px;display:inline-block;font-size:9px;color:#fff;text-align:center;line-height:18px}',
    '.tg20-stack{margin:6px 8px;border-radius:16px;overflow:hidden;background:var(--panel,#1b2430);box-shadow:0 6px 18px rgba(0,0,0,.18);border:1px solid color-mix(in srgb,var(--accent,#2b7fd4) 22%,transparent)}',
    '.tg20-stack>*{margin:0!important;border-radius:0!important;box-shadow:none!important;border:0!important}',
    '.tg20-div{height:1px;background:var(--stroke,#2b3542);margin:0 12px}',
    '.tg20-pending{position:fixed;inset-inline-start:50%;transform:translateX(-50%);bottom:78px;z-index:9500;background:var(--accent,#2b7fd4);color:#fff;font-size:12px;padding:6px 14px;border-radius:20px;box-shadow:0 4px 14px rgba(0,0,0,.3)}',
    '.tg20-toast{position:fixed;inset-inline-start:50%;transform:translateX(-50%);bottom:96px;z-index:9700;background:#000c;color:#fff;font-size:13px;padding:8px 16px;border-radius:18px;transition:opacity .3s}',
    '.tg20-toast.off{opacity:0}'
  ].join('\n')
  var st = D.createElement('style')
  st.id = 'tg20-style'
  st.textContent = css
  D.head.appendChild(st)

  function sheet (title, build) {
    var ov = el('div', 'tg20-ov')
    var card = el('div', 'tg20-card')
    card.appendChild(el('div', 'tg20-grab'))
    if (title) card.appendChild(el('div', 'tg20-h', title))
    var body = el('div', 'tg20-body')
    card.appendChild(body)
    ov.appendChild(card)
    D.body.appendChild(ov)
    requestAnimationFrame(function () { ov.classList.add('on') })
    function close () {
      ov.classList.remove('on')
      setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov) }, 220)
    }
    ov.addEventListener('click', function (e) { if (e.target === ov) close() })
    D.addEventListener('keydown', function esc (e) {
      if (e.key === 'Escape') { close(); D.removeEventListener('keydown', esc) }
    })
    try { build(body, card, close) } catch (e) {}
    return close
  }

  /*
   * ============================================================
   * ============================================================
   */
  function avatarNode (u, cls) {
    var a = el('div', cls || 'tg20-av')
    var url = u && (u.avatar || u.photo)
    if (url && url !== 'null') a.style.backgroundImage = 'url(' + url + ')'
    else a.textContent = ((u && (u.name || u.username)) || '؟').trim().slice(0, 1)
    return a
  }

  function isGroupChat () {
    try {
      var S = W.S
      var c = S && S.chats && S.chats.get(S.active)
      return !!(c && c.type !== 'private' && c.type !== 'saved')
    } catch (e) { return false }
  }

  function myMessage (seq) {
    try {
      var S = W.S
      var list = (S.msgs && S.msgs.get(S.active)) || []
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i].seq === seq) {
          var m = list[i]
          var mine = m.out === true ||
            (S.me && m.authorId && m.authorId === S.me.id) ||
            (S.userId && m.authorId === S.userId)
          return mine ? m : null
        }
      }
    } catch (e) {}
    return null
  }

  function fetchReaders (seq) {
    var S = W.S
    return W.api('readers?chatId=' + encodeURIComponent(S.active) + '&seq=' + seq)
  }

  /* A label glued together with a number can never be matched by the sweep that
     translates the interface, so the word itself is translated here. */
  function tw (fa) {
    if (typeof W.tr === 'function') { try { return W.tr(fa) } catch (e) { return fa } }
    return fa
  }

  function showSeen (seq) {
    var grp = isGroupChat()
    sheet('دیده‌شده توسط', function (body) {
      body.appendChild(el('div', 'tg20-note', 'در حال دریافت…'))
      fetchReaders(seq).then(function (r) {
        body.innerHTML = ''
        var rd = (r && r.readers) || []
        var bits = []
        if (r && r.sentAt) bits.push('ارسال ' + faTime(r.sentAt))
        if (r && r.editedAt) bits.push('ویرایش ' + faTime(r.editedAt))
        if (bits.length) body.appendChild(el('div', 'tg20-note', bits.join('   ·   ')))
        /* In a channel the server refuses to name the readers, because that
           list is the subscriber list. Only the number of views is shown. */
        if (r && r.namesHidden) {
          body.appendChild(el('div', 'tg20-note',
            faN((r && r.views) || 0) + ' ' + tw('بازدید')))
          body.appendChild(el('div', 'tg20-empty',
            'در کانال فهرست بینندگان نمایش داده نمی‌شود'))
          return
        }
        if (!rd.length) {
          body.appendChild(el('div', 'tg20-empty',
            grp ? 'فعلاً کسی این پیام را ندیده است' : 'هنوز خوانده نشده است'))
          return
        }
        if (grp) {
          body.appendChild(el('div', 'tg20-note',
            faN(rd.length) + ' نفر از ' + faN((r && r.total) || rd.length) + ' عضو دیده‌اند'))
        }
        rd.forEach(function (u, i) {
          var row = el('div', 'tg20-row')
          row.appendChild(avatarNode(u))
          var col = el('div', 'tg20-col')
          var nm = el('div', 'tg20-nm')
          nm.appendChild(el('span', '', u.name || u.username || 'کاربر'))
          if (grp && (u.title || u.admin)) {
            nm.appendChild(el('span', 'tg20-chip', u.title || 'مدیر'))
          }
          col.appendChild(nm)
          if (u.at) col.appendChild(el('div', 'tg20-sub', 'دیده در ' + faTime(u.at)))
          row.appendChild(col)
          if (u.reaction) {
            var rxDiv = el('div', 'tg20-rx')
            var rxIm = (W.EMOJIIMG && W.EMOJIIMG.imgFor) ? W.EMOJIIMG.imgFor(u.reaction) : null
            if (rxIm) {
              rxIm.style.width = '24px'
              rxIm.style.height = '24px'
              rxDiv.appendChild(rxIm)
            } else {
              rxDiv.textContent = u.reaction
            }
            row.appendChild(rxDiv)
          }
          row.style.opacity = '0'
          row.style.transform = 'translateY(8px)'
          row.style.transition = 'opacity .22s, transform .22s'
          setTimeout(function () { row.style.opacity = '1'; row.style.transform = 'none' }, 30 * i)
          row.onclick = function () {
            if (typeof W.openProfile === 'function') { try { W.openProfile(u.id, u.name) } catch (e) {} }
          }
          body.appendChild(row)
        })
      }).catch(function () {
        body.innerHTML = ''
        body.appendChild(el('div', 'tg20-empty', 'دریافت نشد — آفلاین هستید'))
      })
    })
  }
  W.tg20ShowSeen = showSeen

  function patchMenu () {
    if (W.__tg20Menu || typeof W.showMenu !== 'function') return
    W.__tg20Menu = true
    var orig = W.showMenu
    W.showMenu = function (x, y, items, opts) {
      var seq = 0
      try { seq = Number(W.__tg15Seq || (opts && opts.seq) || 0) } catch (e) {}
      var mine = seq ? myMessage(seq) : null
      if (mine && Array.isArray(items)) {
        items = items.filter(function (i) {
          return !(i && i.label === 'خوانده‌شده توسط')
        })
        items = items.concat([{
          icon: 'readall',
          label: 'دیده‌شده توسط',
          fn: function () { showSeen(seq) }
        }])
      }
      var out = orig(x, y, items, opts)
      if (mine) decorateSeenRow(seq)
      return out
    }
  }

  function decorateSeenRow (seq) {
    setTimeout(function () {
      var menu = D.getElementById('menu')
      if (!menu) return
      var target = null
      var nodes = menu.querySelectorAll('button,div,li')
      for (var i = 0; i < nodes.length; i++) {
        var tx = (nodes[i].textContent || '').trim()
        if (tx === 'دیده‌شده توسط' || tx === 'Seen by') { target = nodes[i]; break }
      }
      if (!target) return
      fetchReaders(seq).then(function (r) {
        var rd = (r && r.readers) || []
        var grp = isGroupChat()
        /* v14.0.88: the first span is the icon — writing into it wiped the icon */
        var lbl = target.querySelector('span:not(.mi-icon)') || target
        if (r && r.namesHidden) {
          lbl.textContent = tw('بازدید') + ' · ' + faN((r && r.views) || 0)
          return
        }
        if (!rd.length) {
          lbl.textContent = grp ? 'هنوز کسی ندیده' : 'هنوز خوانده نشده'
          return
        }
        if (!grp) {
          var extra = (r && r.editedAt) ? ' · ویرایش ' + faTime(r.editedAt) : ''
          lbl.textContent = 'خوانده شد ' + faTime(rd[0].at) + extra
          return
        }
        lbl.textContent = 'دیده‌شده · ' + faN(rd.length)
        var mini = el('span', 'tg20-seen-mini')
        rd.slice(0, 3).forEach(function (u) { mini.appendChild(avatarNode(u, 'tg20-mini')) })
        target.appendChild(mini)
      }).catch(function () {})
    }, 0)
  }

  /*
   * ============================================================
   * ============================================================
   */
  var GK = 'tg20.get.'
  var EPK = 'tg20.epoch'
  var TTL = 3 * 864e5

  function wipeCache () {
    try {
      var keys = []
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i)
        if (k && (k.indexOf(GK) === 0 || k.indexOf('tg.msgs.') === 0 || k.indexOf('tg.chats') === 0)) keys.push(k)
      }
      keys.forEach(function (k) { localStorage.removeItem(k) })
    } catch (e) {}
  }

  function checkEpoch () {
    if (!W.api) return
    W.api('me').then(function (r) {
      var ep = r && r.epoch
      if (!ep) return
      var was = null
      try { was = localStorage.getItem(EPK) } catch (e) {}
      if (was && was !== ep) {
        wipeCache()
        try { localStorage.setItem(EPK, ep) } catch (e) {}
        if (W.loadChats) { try { W.loadChats() } catch (e) {} }
        return
      }
      try { localStorage.setItem(EPK, ep) } catch (e) {}
    }).catch(function () {})
  }
  setTimeout(checkEpoch, 900)

  var OK = 'tg20.outbox'
  var CACHEABLE = /^(chats|messages|members|chatFull|contacts|folders|stickers|profile|me|readers|search)/
  var QUEUEABLE = {
    pref: 'pref', read: 'read', react: 'react',
    pin: 'pinMsg', pinMsg: 'pinMsg',
    draft: 'draft', profile: 'profile',
    contacts: 'contact', contact: 'contact'
  }

  function lsGet (k) { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch (e) { return null } }
  function lsSet (k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true } catch (e) {
      try {
        var keys = []
        for (var i = 0; i < localStorage.length; i++) {
          var kk = localStorage.key(i)
          if (kk && kk.indexOf(GK) === 0) keys.push(kk)
        }
        keys.slice(0, Math.ceil(keys.length / 2)).forEach(function (kk) { localStorage.removeItem(kk) })
        localStorage.setItem(k, JSON.stringify(v))
        return true
      } catch (e2) { return false }
    }
  }

  function outbox () { return lsGet(OK) || [] }
  function setOutbox (v) { lsSet(OK, v); paintPending() }

  function pushAction (t, d) {
    var q = outbox()
    var id = 'w' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    if (t === 'pref' || t === 'read' || t === 'draft' || t === 'profile') {
      q = q.filter(function (a) {
        if (a.t !== t) return true
        if (t === 'profile') return false
        return !(a.d && d && a.d.chatId === d.chatId)
      })
    }
    if (t === 'react' || t === 'pinMsg') {
      q = q.filter(function (a) {
        return !(a.t === t && a.d && d && a.d.chatId === d.chatId && a.d.seq === d.seq)
      })
    }
    q.push({ id: id, t: t, d: d, at: Date.now() })
    if (q.length > 400) q = q.slice(q.length - 400)
    setOutbox(q)
    return id
  }

  function pathKind (path) {
    var p = String(path || '').split('?')[0]
    return p
  }

  function isNetErr (e) {
    if (!navigator.onLine) return true
    var m = (e && (e.message || e.toString())) || ''
    return /failed to fetch|networkerror|network request failed|load failed|timeout|offline/i.test(m)
  }

  var origApi = W.api
  if (typeof origApi === 'function') {
    W.api = function (path, body, method) {
      var kind = pathKind(path)
      var isGet = body === undefined && (!method || method === 'GET')
      var p
      try { p = origApi.call(this, path, body, method) } catch (e) { p = Promise.reject(e) }
      return p.then(function (res) {
        if (isGet && CACHEABLE.test(kind)) lsSet(GK + path, { t: Date.now(), v: res })
        return res
      }).catch(function (err) {
        if (!isNetErr(err)) throw err
        if (isGet) {
          var c = lsGet(GK + path)
          if (c && c.v && (!c.t || Date.now() - c.t < TTL)) return c.v
          if (c) { try { localStorage.removeItem(GK + path) } catch (e) {} }
          throw err
        }
        var t = QUEUEABLE[kind]
        if (t) {
          pushAction(t, body || {})
          toast20('آفلاین — پس از اتصال همگام می‌شود')
          return { ok: true, queued: true }
        }
        throw err
      })
    }
  }

  var STALE = 3 * 24 * 60 * 60 * 1000

  function dropStale () {
    var q = outbox()
    var now = Date.now()
    var keep = q.filter(function (a) { return !a.at || (now - a.at) < STALE })
    if (keep.length !== q.length) setOutbox(keep)
    return keep
  }

  var flushing = false
  function flush () {
    if (flushing || !navigator.onLine) return
    var q = dropStale()
    if (!q.length) return
    flushing = true
    origApi('batch', { actions: q.slice(0, 200) }).then(function (r) {
      if (!r || r.unsupported || (!r.applied && !r.failed)) {
        flushing = false
        return
      }
      var done = {}
      ;((r && r.applied) || []).forEach(function (id) { done[id] = 1 })
      ;((r && r.failed) || []).forEach(function (id) { done[id] = 1 })
      setOutbox(outbox().filter(function (a) { return !done[a.id] }))
      flushing = false
      if (!outbox().length) {
        toast20('تغییرات آفلاین همگام شد')
        if (typeof W.loadChats === 'function') { try { W.loadChats() } catch (e) {} }
      } else { setTimeout(flush, 800) }
    }).catch(function () { flushing = false })
  }

  W.tg20ClearOutbox = function () { setOutbox([]); return true }
  W.tg20Flush = flush
  W.tg20Pending = paintPending

  var pendingPill = null
  function paintPending () {
    var n = outbox().length
    if (!n) {
      if (pendingPill && pendingPill.parentNode) pendingPill.parentNode.removeChild(pendingPill)
      pendingPill = null
      return
    }
    if (!pendingPill) {
      pendingPill = el('div', 'tg20-pending')
      pendingPill.onclick = flush
      pendingPill.ondblclick = function () { setOutbox([]); toast20('صفِ همگام‌سازی پاک شد') }
      pendingPill.title = 'برای همگام‌سازی بزنید — دوبار زدن صف را پاک می‌کند'
      D.body.appendChild(pendingPill)
    }
    pendingPill.textContent = faN(n) + ' تغییر در انتظار همگام‌سازی'
  }

  W.addEventListener('online', function () { setTimeout(flush, 400) })
  setInterval(flush, 15000)
  setTimeout(function () { paintPending(); flush() }, 1500)

  /*
   * ============================================================
   * ============================================================
   */
  function pos (n) { try { return n ? getComputedStyle(n).position : '' } catch (e) { return '' } }

  function unstack () {
    var wrap = D.getElementById('tg20-stack')
    if (!wrap) return
    var host = wrap.parentNode
    if (host) {
      while (wrap.firstChild) {
        var c = wrap.firstChild
        if (c.id === 'tg20-div') { wrap.removeChild(c); continue }
        host.insertBefore(c, wrap)
      }
    }
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap)
  }

  function stackCards () {
    try {
      var np = D.getElementById('np-bar')
      var pin = D.getElementById('pinned-panel') || D.querySelector('.pinned-panel')

      var npP = pos(np)
      var pinP = pos(pin)
      var npFlow = !!np && npP !== 'fixed' && npP !== 'absolute'
      var pinFlow = !!pin && pinP !== 'fixed' && pinP !== 'absolute'

      if (!npFlow || !pinFlow) { unstack(); return }

      var host = np.parentNode
      if (!host || pin.parentNode !== host) { unstack(); return }

      var wrap = D.getElementById('tg20-stack')
      if (!wrap) {
        wrap = el('div', 'tg20-stack')
        wrap.id = 'tg20-stack'
        host.insertBefore(wrap, np)
      }
      if (np.parentNode !== wrap) wrap.appendChild(np)
      var div = D.getElementById('tg20-div')
      if (!div) { div = el('div', 'tg20-div'); div.id = 'tg20-div'; wrap.appendChild(div) }
      if (pin.parentNode !== wrap) wrap.appendChild(pin)

      var npOn = np.classList.contains('on')
      var pinOn = pin.classList.contains('on') || !pin.classList.contains('hidden')
      div.style.display = (npOn && pinOn) ? '' : 'none'
      wrap.style.display = (npOn || pinOn) ? '' : 'none'
    } catch (e) {}
  }
  setInterval(stackCards, 1200)
  setTimeout(stackCards, 900)

  /*
   * ============================================================
   * ============================================================
   */
  var titleCache = {}
  function loadTitles (chatId) {
    if (!chatId) return Promise.resolve(null)
    if (titleCache[chatId] && Date.now() - titleCache[chatId].t < 60000) {
      return Promise.resolve(titleCache[chatId].v)
    }
    return W.api('members?chatId=' + encodeURIComponent(chatId)).then(function (r) {
      var v = {
        admins: (r && r.admins) || [],
        titles: (r && r.titles) || {},
        creatorId: (r && r.creatorId) || ''
      }
      titleCache[chatId] = { t: Date.now(), v: v }
      return v
    }).catch(function () { return null })
  }
  W.tg20Titles = loadTitles

  function roleName (fa, en) {
    try { return (W.I18N && W.I18N.lang() === 'en') ? en : fa } catch (e) { return fa }
  }

  function tagFor (info, uid) {
    if (!info || !uid) return ''
    var t = info.titles && info.titles[uid]
    if (t && t !== 'null') return t
    if (info.creatorId === uid) return roleName('مالک', 'owner')
    if (info.admins && info.admins.indexOf(uid) >= 0) return roleName('مدیر', 'admin')
    return ''
  }

  function decorateNames () {
    try {
      var S = W.S
      if (!S || !S.active || !isGroupChat()) return
      loadTitles(S.active).then(function (info) {
        if (!info) return
        var nodes = D.querySelectorAll('.bubble .author[data-uid]')
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i]
          if (n.querySelector('.msg-admin-label')) {
            var dup = n.querySelector('.tg20-chip')
            if (dup) dup.remove()
            continue
          }
          var tag = tagFor(info, n.getAttribute('data-uid'))
          var old = n.querySelector('.tg20-chip')
          if (!tag) { if (old) old.remove(); continue }
          if (old) { if (old.textContent !== tag) old.textContent = tag; continue }
          n.appendChild(el('span', 'tg20-chip', tag))
        }
      })
    } catch (e) {}
  }
  setInterval(decorateNames, 2500)

  /*
   * ============================================================
   * ---------- Boot ----------
   * ============================================================
   */
  function boot () {
    patchMenu()
    stackCards()
    paintPending()
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
  setTimeout(boot, 1200)
  setTimeout(boot, 3000)
})()
