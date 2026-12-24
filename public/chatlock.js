/* =====================================================================
   chatlock.js — v14.0.88
   Per-chat lock and the hidden "Locked chats" folder, WhatsApp style.

   • Kept on this device only (per account). The server never learns which
     chats are locked; their ids are stored hashed.
   • Locked chats disappear from every list, folder, badge, search and the
     forward picker. They live in one folder that opens with its own
     passcode (and optionally fingerprint / face).
   • "Hide" removes even the folder row; typing the passcode into the chat
     search reveals it.
   • Notifications of a locked chat never show the sender or the text, in
     the page and in web push (sw.js reads the hashed list).
   • Leaving the folder or putting the app in the background locks again.
   Plain ES2017, no body-wide observers.
   ===================================================================== */
(function () {
  'use strict'
  var W = window
  var D = document
  if (W.ChatLock) return

  function en () { try { return !!(W.I18N && I18N.lang && I18N.lang() === 'en') } catch (e) { return false } }
  function T (fa, e) { return en() ? e : fa }
  function N (n) { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) }
  function ic (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 20) : '' }
  function say (t) { if (typeof W.toast === 'function') W.toast(t) }
  function el (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
  function AL () { return W.AppLock || {} }

  /* 53-bit string hash (cyrb53) – sync, so list filters stay synchronous */
  function h53 (str, seed) {
    var h1 = 0xdeadbeef ^ (seed || 0)
    var h2 = 0x41c6ce57 ^ (seed || 0)
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i)
      h1 = Math.imul(h1 ^ ch, 2654435761)
      h2 = Math.imul(h2 ^ ch, 1597334677)
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
  }

  function fresh () { return { v: 1, salt: '', hash: '', len: 0, hidden: false, bio: false, credId: '', hsalt: '', ids: [], fails: 0, until: 0 } }
  var st = fresh()
  var KEY = ''
  var owner = ''
  var ids = new Set()      /* hashed ids */
  var memo = new Map()     /* chatId -> bool */
  var session = false      /* passcode entered and still valid */
  var view = false         /* the chat list shows the locked folder */
  var prompting = null

  function me () { try { return (W.S && S.me && S.me.id) ? String(S.me.id) : '' } catch (e) { return '' } }
  function bind () {
    var id = me()
    if (!id) return false
    if (id === owner) return true
    owner = id
    KEY = 'mrxChatLock:v1:' + encodeURIComponent(id)
    st = fresh()
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (v && typeof v === 'object') st = Object.assign(fresh(), v)
    } catch (e) {}
    if (!st.hsalt) st.hsalt = (AL().randHex ? AL().randHex(8) : String(Math.random()).slice(2))
    ids = new Set(Array.isArray(st.ids) ? st.ids : [])
    memo = new Map()
    session = false
    view = false
    syncSW()
    return true
  }
  function save () {
    if (!KEY) return
    st.ids = Array.from(ids)
    try { localStorage.setItem(KEY, JSON.stringify(st)) } catch (e) {}
    memo = new Map()
    syncSW()
  }
  /* web push runs without the page: give the worker the hashed lists of
     every account on this device ({ v:2, lists: { <owner tag>: {hsalt, ids} } }),
     so a push for a locked chat of an account that is not open right now is
     masked as well. Edits are queued: read-modify-write must not interleave. */
  var swQ = Promise.resolve()
  function ownerTag (id) { return h53('owner:' + id) }
  function swEdit (fn) {
    if (!W.caches) return
    swQ = swQ.then(function () {
      return caches.open('messenger-prefs').then(function (c) {
        return c.match('./__mrx/locked.json').then(function (r) {
          return r ? r.json().catch(function () { return null }) : null
        }).then(function (old) {
          var lists = (old && old.v === 2 && old.lists && typeof old.lists === 'object') ? old.lists : {}
          fn(lists)
          var body = JSON.stringify({ v: 2, lists: lists, at: Date.now() })
          return c.put('./__mrx/locked.json', new Response(body, { headers: { 'Content-Type': 'application/json' } }))
        })
      })
    }).catch(function () {})
  }
  function syncSW () {
    if (!owner) return
    var tag = ownerTag(owner)
    var mine = { hsalt: st.hsalt, ids: Array.from(ids) }
    swEdit(function (lists) { if (mine.ids.length) lists[tag] = mine; else delete lists[tag] })
  }
  /* sign-out / account removal: nothing of this account stays behind */
  function forget (id) {
    id = String(id || '')
    if (!id) return
    try { localStorage.removeItem('mrxChatLock:v1:' + encodeURIComponent(id)) } catch (e) {}
    var tag = ownerTag(id)
    swEdit(function (lists) { delete lists[tag] })
    if (id === owner) {
      st = fresh()
      ids = new Set()
      memo = new Map()
      session = false
      view = false
      owner = ''
      KEY = ''
    }
  }

  function hasCode () { return !!(st.hash && st.salt) }
  function hid (chatId) { return h53(st.hsalt + ':' + chatId) }
  function isLocked (chatId) {
    if (!chatId || !ids.size) return false
    chatId = String(chatId)
    var v = memo.get(chatId)
    if (v === undefined) { v = ids.has(hid(chatId)); memo.set(chatId, v) }
    return v
  }
  function lockedChats () {
    var out = []
    try { S.chats.forEach(function (c) { if (isLocked(c.id)) out.push(c) }) } catch (e) {}
    return out
  }
  function resolveChat (id) {
    try {
      var c = S.chats.get(id)
      if (c) return c
      var hit = null
      S.chats.forEach(function (ch) { if (!hit && ch.type === 'private' && ch.peer && (ch.peer.id === id || ch.peer.userId === id)) hit = ch })
      return hit
    } catch (e) { return null }
  }

  /* ------------------------------------------------------------ passcode */
  function waitAppLock () {
    return new Promise(function (res) {
      if (!D.body.classList.contains('al-locked')) { res(); return }
      var mo = new MutationObserver(function () {
        if (!D.body.classList.contains('al-locked')) { mo.disconnect(); setTimeout(res, 260) }
      })
      mo.observe(D.body, { attributes: true, attributeFilter: ['class'] })
    })
  }
  async function verify (pin) {
    if (!AL().sha256) return false
    return (await AL().sha256(st.salt + pin)) === st.hash
  }
  /* wrong passcodes on the pad: after 5 in a row it waits 30 s, doubling
     with every further miss up to 15 min. Kept across reloads. */
  function waitLeft () { var u = Number(st.until) || 0; return u > Date.now() ? Math.ceil((u - Date.now()) / 1000) : 0 }
  function waitMsg (s) {
    if (s >= 60) { var m = Math.ceil(s / 60); return T('تلاش نادرست زیاد بود؛ ' + N(m) + ' دقیقهٔ دیگر دوباره امتحان کنید', 'Too many wrong attempts. Try again in ' + m + ' min') }
    return T('تلاش نادرست زیاد بود؛ ' + N(s) + ' ثانیهٔ دیگر دوباره امتحان کنید', 'Too many wrong attempts. Try again in ' + s + ' s')
  }
  function clearFails () { if (st.fails || st.until) { st.fails = 0; st.until = 0; save() } }
  async function verifyPad (pin) {
    var left = waitLeft()
    if (left) return waitMsg(left)
    if (await verify(pin)) { clearFails(); return true }
    st.fails = (Number(st.fails) || 0) + 1
    if (st.fails >= 5) st.until = Date.now() + Math.min(900, 30 * Math.pow(2, st.fails - 5)) * 1000
    save()
    return st.fails >= 5 ? waitMsg(waitLeft()) : false
  }
  function ask (sub) {
    if (session) return Promise.resolve(true)
    if (prompting) return prompting
    if (!hasCode() || !AL().pinPrompt) return Promise.resolve(true)
    prompting = waitAppLock().then(function () {
      return AL().pinPrompt({
        title: T('گفتگوهای قفل‌شده', 'Locked chats'),
        sub: sub || T('رمز گفتگوهای قفل‌شده را وارد کنید', 'Enter your locked chats passcode'),
        len: st.len,
        icon: 'lock',
        check: verifyPad,
        bio: (st.bio && st.credId && AL().bioVerifyId) ? function () { return AL().bioVerifyId(st.credId) } : null,
        autoBio: true
      })
    }).then(function (r) {
      prompting = null
      if (r === null || r === undefined) return false
      clearFails()
      session = true
      return true
    }, function () { prompting = null; return false })
    return prompting
  }
  async function createCode () {
    var P = AL().pinPrompt
    if (!P) { say(T('این بخش آماده نیست', 'Not available')); return false }
    var a = await P({
      title: T('رمز گفتگوهای قفل‌شده', 'Locked chats passcode'),
      sub: T('یک رمز ۴ تا ۸ رقمی انتخاب کنید و دکمهٔ تأیید را بزنید', 'Choose 4 to 8 digits, then tap the check mark'),
      icon: 'lock',
      check: function (p) { return Promise.resolve(p.length >= 4 ? true : T('دست‌کم ۴ رقم', 'At least 4 digits')) }
    })
    if (a == null) return false
    var b = await P({
      title: T('تکرار رمز', 'Repeat passcode'),
      sub: T('همان رمز را دوباره بزنید', 'Type the same passcode again'),
      icon: 'lock',
      len: a.length,
      check: function (p) { return Promise.resolve(p === a ? true : T('رمزها یکسان نیستند', 'The passcodes do not match')) }
    })
    if (b == null) return false
    st.salt = AL().randHex(16)
    st.hash = await AL().sha256(st.salt + a)
    st.len = a.length
    save()
    session = true
    return true
  }

  /* ------------------------------------------------------------- actions */
  async function lock (chatId) {
    if (!bind() || !chatId) return
    if (!hasCode()) { if (!(await createCode())) return }
    else if (!(await ask(T('برای قفل کردن، رمز را وارد کنید', 'Enter the passcode to lock this chat')))) return
    ids.add(hid(chatId))
    save()
    var wasOpen = false
    try { wasOpen = S.active === chatId } catch (e) {}
    if (wasOpen && !view) {
      try { (W.closeChat || function () {})() } catch (e) {}
    }
    say(T('گفتگو قفل شد و به «گفتگوهای قفل‌شده» رفت', 'Chat locked and moved to “Locked chats”'))
    if (!view) session = false
    repaint()
  }
  async function unlock (chatId) {
    if (!bind() || !chatId) return
    if (!(await ask(T('برای برداشتن قفل، رمز را وارد کنید', 'Enter the passcode to unlock this chat')))) return
    ids.delete(hid(chatId))
    save()
    say(T('قفل گفتگو برداشته شد', 'Chat unlocked'))
    repaint()
  }
  function repaint () { try { if (typeof W.renderChatList === 'function') W.renderChatList() } catch (e) {} }

  function setFolder (v) { try { FOLDER = v } catch (e) {} } // eslint-disable-line no-undef
  function getFolder () { try { return FOLDER } catch (e) { return 'all' } } // eslint-disable-line no-undef

  async function openView () {
    if (!bind()) return
    if (!(await ask())) return
    enterView()
  }
  function enterView () {
    view = true
    setFolder('cl:locked')
    try {
      var q = D.getElementById('search')
      if (q && q.value) { q.value = ''; if (q.oninput) q.oninput() }
    } catch (e) {}
    repaint()
    try { var l = D.getElementById('chat-list'); if (l) l.scrollTop = 0 } catch (e) {}
  }
  function exitView () {
    view = false
    session = false
    setFolder('all')
    var a = null
    try { a = S.active } catch (e) {}
    if (a && isLocked(a)) { try { W.closeChat() } catch (e) {} }
    repaint()
  }

  /* ------------------------------------------------------------- chat list UI */
  var row = null
  var head = null
  function lockedRow () {
    if (row) return row
    row = el('div', 'cl-row')
    row.setAttribute('role', 'button')
    row.tabIndex = 0
    var av = el('div', 'cl-av')
    av.innerHTML = ic('lock', 22)
    var body = el('div', 'cl-body')
    var t = el('div', 'cl-name')
    var s = el('div', 'cl-sub')
    body.append(t, s)
    var dot = el('i', 'cl-dot')
    var chev = el('span', 'cl-chev')
    chev.innerHTML = ic(D.documentElement.dir === 'rtl' || D.dir === 'rtl' ? 'chevronStart' : 'chevronEnd', 18)
    row.append(av, body, dot, chev)
    row.onclick = function (e) { e.stopPropagation(); openView() }
    row.onkeydown = function (e) { if (e.key === 'Enter') openView() }
    row.oncontextmenu = function (e) { e.preventDefault(); e.stopPropagation(); openSettings() }
    return row
  }
  function paintRow (list) {
    var r = lockedRow()
    var n = list.length
    var unread = list.some(function (c) { return c.unread > 0 && !c.muted })
    r.querySelector('.cl-name').textContent = T('گفتگوهای قفل‌شده', 'Locked chats')
    r.querySelector('.cl-sub').textContent = n === 1 ? T('۱ گفتگو', '1 chat') : (en() ? n + ' chats' : N(n) + ' گفتگو')
    r.classList.toggle('has-unread', unread)
  }
  function lockedHead () {
    if (head) return head
    head = el('div', 'cl-head')
    var back = el('button', 'icon-btn cl-back')
    back.type = 'button'
    back.innerHTML = ic('back', 22)
    back.onclick = function (e) { e.stopPropagation(); exitView() }
    var t = el('div', 'cl-head-t')
    var tic = el('span', 'cl-head-ic')
    tic.innerHTML = ic('lock', 16)
    var tt = el('span', 'cl-head-label')
    t.append(tic, tt)
    var gear = el('button', 'icon-btn cl-gear')
    gear.type = 'button'
    gear.innerHTML = ic('gear', 20)
    gear.onclick = function (e) { e.stopPropagation(); openSettings() }
    head.append(back, t, gear)
    return head
  }
  function paintHead () {
    var h = lockedHead()
    h.querySelector('.cl-head-label').textContent = T('گفتگوهای قفل‌شده', 'Locked chats')
    var b = h.querySelector('.cl-back')
    b.title = T('بازگشت و قفل دوباره', 'Back and lock again')
    h.querySelector('.cl-gear').title = T('تنظیمات قفل گفتگو', 'Chat lock settings')
  }
  var empty = null
  function paintEmpty (list, n) {
    if (!empty) {
      empty = el('div', 'cl-empty')
      var i = el('div', 'cl-empty-ic'); i.innerHTML = ic('lock', 34)
      empty.append(i, el('div', 'cl-empty-t'), el('div', 'cl-empty-s'))
    }
    if (n) { if (empty.parentNode) empty.remove(); return }
    empty.querySelector('.cl-empty-t').textContent = T('گفتگوی قفل‌شده‌ای ندارید', 'No locked chats yet')
    empty.querySelector('.cl-empty-s').textContent = T('روی یک گفتگو انگشت نگه دارید (یا راست‌کلیک کنید) و «قفل گفتگو» را بزنید.', 'Long-press a chat (or right-click it) and choose “Lock chat”.')
    if (empty.parentNode !== list) list.appendChild(empty)
  }

  /* ------------------------------------------------------------- wrappers */
  function wrap () {
    if (W.__chatLockWrapped) return true
    if (typeof W.chatInFolder !== 'function' || typeof W.renderChatList !== 'function' || typeof W.openChat !== 'function') return false
    W.__chatLockWrapped = true

    var pIn = W.chatInFolder
    W.chatInFolder = function (c, f) {
      if (f === 'cl:locked') return !!c && isLocked(c.id)
      if (c && isLocked(c.id)) return false
      return pIn.apply(this, arguments)
    }

    var pSorted = W.sortedChats
    if (typeof pSorted === 'function') {
      W.sortedChats = function () {
        var out = pSorted.apply(this, arguments)
        if (!ids.size || session) return out
        return out.filter(function (c) { return !isLocked(c.id) })
      }
    }

    var pFolders = W.renderFolders
    if (typeof pFolders === 'function') {
      W.renderFolders = function () {
        var bar = D.getElementById('folders')
        if (view) {
          if (bar) bar.classList.add('cl-hide')
          paintHead()
          var list = D.getElementById('chat-list')
          if (list && head.parentNode !== list.parentNode) list.parentNode.insertBefore(head, list)
          else if (list && head.nextSibling !== list) list.parentNode.insertBefore(head, list)
          return
        }
        if (bar) bar.classList.remove('cl-hide')
        if (head && head.parentNode) head.remove()
        return pFolders.apply(this, arguments)
      }
    }

    var pList = W.renderChatList
    W.renderChatList = function () {
      bind()
      var list = D.getElementById('chat-list')
      if (view && getFolder() !== 'cl:locked') { view = false; session = false }
      /* keep the row out of the keyed diff, then put it back on top */
      if (row && row.parentNode) row.remove()
      var out = pList.apply(this, arguments)
      try {
        if (!list) return out
        if (view) {
          paintEmpty(list, list.querySelector('.chat-item') ? 1 : 0)
        } else {
          if (empty && empty.parentNode) empty.remove()
          var lc = ids.size ? lockedChats() : []
          var f = getFolder()
          if (lc.length && !st.hidden && (f === 'all' || f == null)) {
            paintRow(lc)
            list.insertBefore(lockedRow(), list.firstChild)
          }
        }
      } catch (e) {}
      return out
    }

    var pOpen = W.openChat
    W.openChat = async function (id) {
      var c = resolveChat(id)
      if (c && isLocked(c.id) && !session) {
        if (!(await ask())) return
      } else if (c && !isLocked(c.id) && session && !view) {
        session = false
      }
      return pOpen.apply(this, arguments)
    }

    var pClose = W.closeChat
    if (typeof pClose === 'function') {
      W.closeChat = function () {
        var a = null
        try { a = S.active } catch (e) {}
        var r = pClose.apply(this, arguments)
        if (a && isLocked(a) && !view) session = false
        return r
      }
    }
    var back = D.getElementById('back')
    if (back) {
      back.addEventListener('click', function () {
        var a = null
        try { a = S.active } catch (e) {}
        setTimeout(function () { if (a && isLocked(a) && !view) session = false }, 0)
      }, true)
    }

    var pNotify = W.notify
    if (typeof pNotify === 'function') {
      W.notify = function (m, c) {
        if (c && isLocked(c.id)) {
          try {
            if (!m || (S.me && m.authorId === S.me.id) || c.muted || c.id === S.active) return
            if (W.SET && SET.sound && typeof W.beep === 'function') W.beep()
            if ((!W.SET || SET.notif !== false) && !D.hasFocus() && typeof W.showNotif === 'function') {
              W.showNotif(T('پیام‌رسان', 'Messenger'), {
                body: T('پیام جدید', 'New message'),
                icon: './icon-192.png',
                badge: './icon-192.png',
                tag: 'chat-locked',
                renotify: true,
                dir: en() ? 'ltr' : 'rtl',
                lang: en() ? 'en' : 'fa',
                data: {}
              })
            }
          } catch (e) {}
          return
        }
        return pNotify.apply(this, arguments)
      }
    }

    var pMenu = W.chatMenu
    if (typeof pMenu === 'function') {
      W.chatMenu = function (x, y, c) {
        var real = W.showMenu
        W.showMenu = function (x2, y2, items, o2) {
          W.showMenu = real
          try {
            if (c && c.id && c.id !== 'public' && Array.isArray(items)) {
              var locked = isLocked(c.id)
              var it = locked
                ? { icon: 'lock', label: T('برداشتن قفل گفتگو', 'Unlock chat'), fn: function () { unlock(c.id) } }
                : { icon: 'lock', label: T('قفل گفتگو', 'Lock chat'), fn: function () { lock(c.id) } }
              var at = items.findIndex(function (i) { return i && i.danger })
              if (at < 0) items.push(it)
              else items.splice(at, 0, it)
            }
          } catch (e) {}
          return real.call(this, x2, y2, items, o2)
        }
        try { return pMenu.apply(this, arguments) } finally { W.showMenu = real }
      }
    }

    if (W.TG6 && typeof TG6.globalMessageSearch === 'function' && !TG6.__clWrapped) {
      TG6.__clWrapped = true
      var pg = TG6.globalMessageSearch
      TG6.globalMessageSearch = async function (q, box, pre) {
        if (!ids.size || session) return pg.apply(this, arguments)
        var data = pre
        if (!data) { try { data = await W.api('search?q=' + encodeURIComponent(q)) } catch (e) { return } }
        var msgs = (data && (data.messages || data.msgs)) || []
        var clean = Object.assign({}, data, { messages: msgs.filter(function (m) { return !isLocked(m.chatId) }) })
        delete clean.msgs
        return pg.call(this, q, box, clean)
      }
    }

    /* hidden mode: the passcode typed into the chat search opens the folder */
    var q = D.getElementById('search')
    if (q) {
      q.addEventListener('input', function () {
        if (!hasCode() || !st.len) return
        var v = String(q.value || '').trim()
        if (v.length !== st.len || !/^[0-9]+$/.test(v) || waitLeft()) return
        verify(v).then(function (ok) {
          if (!ok || String(q.value || '').trim() !== v) return
          q.value = ''
          try { if (q.oninput) q.oninput() } catch (e) {}
          try { q.blur() } catch (e) {}
          session = true
          enterView()
        })
      })
    }
    return true
  }

  /* ------------------------------------------------------------- re-lock */
  var shieldOn = false
  function shield (on) {
    shieldOn = on
    D.body.classList.toggle('cl-shield', !!on)
  }
  D.addEventListener('visibilitychange', function () {
    if (!ids.size) return
    var a = null
    try { a = S.active } catch (e) {}
    var exposed = view || (a && isLocked(a))
    if (D.hidden) {
      if (!exposed) return
      session = false
      shield(true)
      return
    }
    if (!shieldOn) return
    ask().then(function (ok) {
      shield(false)
      if (ok) return
      if (view) exitView()
      else { try { if (S.active && isLocked(S.active)) W.closeChat() } catch (e) {} }
    })
  })

  /* ------------------------------------------------------------- settings */
  function openSettings () {
    var page = function (b, ui) { buildPage(b, ui) }
    if (W.SETTINGS6 && typeof SETTINGS6.openPage === 'function') SETTINGS6.openPage(T('قفل گفتگوها', 'Chat lock'), page)
    else if (W.SETTINGS6 && typeof SETTINGS6.open === 'function') SETTINGS6.open('privacy')
  }
  function buildPage (b, ui) {
    if (!bind()) return
    var again = function () { if (ui && ui.render) ui.render() }
    var n = lockedChats().length
    var hero = el('div', 'al-hero' + (hasCode() ? ' on' : ''))
    var hr = el('div', 'al-ring sm')
    var hb = el('div', 'al-badge')
    hb.innerHTML = ic('lock', 30)
    hr.append(el('i', 'al-pulse'), el('i', 'al-pulse p2'), hb)
    hero.append(hr,
      el('div', 'al-hero-t', T('گفتگوهای قفل‌شده', 'Locked chats')),
      el('div', 'al-hero-s', T('گفتگوهای قفل‌شده از فهرست، جست‌وجو و اعلان‌ها پنهان می‌شوند و فقط با رمز جداگانهٔ خودشان باز می‌شوند. این تنظیم فقط روی همین دستگاه است.',
        'Locked chats are hidden from the list, search and notifications, and open only with their own passcode. This setting lives on this device only.')))
    b.appendChild(hero)

    var g = ui.block()
    if (!hasCode()) {
      g.appendChild(ui.row('key', T('تنظیم رمز گفتگوهای قفل‌شده', 'Set a locked chats passcode'), T('رمزی جدا از قفل برنامه', 'Separate from the app lock'), null, function () {
        createCode().then(function (ok) { if (ok) { say(T('رمز تنظیم شد', 'Passcode set')); again() } })
      }))
      b.append(ui.header(T('رمز', 'Passcode')), g)
      b.appendChild(el('div', 'set-hint', T('برای قفل کردن، روی یک گفتگو انگشت نگه دارید یا از منوی ⋮ داخل گفتگو «قفل گفتگو» را بزنید.', 'To lock a chat, long-press it in the list or use “Lock chat” in the ⋮ menu inside the chat.')))
      return
    }
    g.appendChild(ui.row('lock', T('باز کردن گفتگوهای قفل‌شده', 'Open locked chats'),
      n ? (en() ? n + ' locked' : N(n) + ' گفتگوی قفل‌شده') : T('هنوز گفتگویی قفل نشده', 'No chats locked yet'), null, function () {
        var s = D.getElementById('settings'); if (s) s.classList.add('hidden')
        openView()
      }))
    var sHid = ui.sw(!!st.hidden, async function () {
      if (!(await ask())) { again(); return }
      st.hidden = !st.hidden
      save()
      say(st.hidden
        ? T('پوشه پنهان شد؛ برای باز کردن، رمز را در جست‌وجوی گفتگوها بزنید', 'Folder hidden — type your passcode in the chat search to open it')
        : T('پوشه دوباره در فهرست دیده می‌شود', 'The folder shows in the list again'))
      repaint()
      again()
    })
    g.appendChild(ui.row('eye', T('پنهان کردن پوشهٔ قفل‌شده‌ها', 'Hide the locked chats folder'),
      T('ردیف «گفتگوهای قفل‌شده» از فهرست برداشته می‌شود؛ با تایپ رمز در جست‌وجو باز می‌شود', 'The “Locked chats” row disappears; type the passcode in search to open it'), sHid, function () { sHid.click() }))
    b.append(ui.header(T('گفتگوهای قفل‌شده', 'Locked chats')), g)

    var g2 = ui.block()
    g2.appendChild(ui.row('key', T('تغییر رمز', 'Change passcode'), en() ? st.len + '-digit code' : 'رمز ' + N(st.len) + ' رقمی', null, async function () {
      if (!(await ask(T('رمز فعلی را وارد کنید', 'Enter the current passcode')))) return
      var keep = { salt: st.salt, hash: st.hash, len: st.len }
      st.salt = ''; st.hash = ''
      var ok = await createCode()
      if (!ok) { st.salt = keep.salt; st.hash = keep.hash; st.len = keep.len; save() } else say(T('رمز عوض شد', 'Passcode changed'))
      again()
    }))
    var canBio = !!(AL().bioAvailable && AL().bioEnroll)
    var sBio = ui.sw(!!(st.bio && st.credId), async function () {
      if (st.credId) { st.credId = ''; st.bio = false; save(); again(); return }
      if (!(await ask())) { again(); return }
      try {
        var okb = AL().bioAvailable ? await AL().bioAvailable() : false
        if (!okb) { say(T('این دستگاه حس‌گر بیومتریک ندارد', 'This device has no biometric sensor')); again(); return }
        st.credId = await AL().bioEnroll()
        st.bio = true
        save()
        say(T('بیومتریک فعال شد', 'Biometrics on'))
      } catch (e) { say(T('ثبت بیومتریک انجام نشد', 'Could not set up biometrics')) }
      again()
    })
    if (canBio) g2.appendChild(ui.row('fingerprint', T('اثر انگشت و تشخیص چهره', 'Fingerprint and face'), T('باز کردن پوشه بدون تایپ رمز', 'Open the folder without typing'), sBio, function () { sBio.click() }))
    g2.appendChild(ui.row('unlock', T('برداشتن همهٔ قفل‌ها و حذف رمز', 'Unlock all chats and remove the passcode'), null, null, async function () {
      if (!(await ask())) return
      W.confirmModal(T('همهٔ گفتگوهای قفل‌شده به فهرست برمی‌گردند. ادامه می‌دهید؟', 'All locked chats go back to the list. Continue?'), T('برداشتن قفل‌ها', 'Unlock all'), function () {
        ids = new Set()
        var keepSalt = st.hsalt
        st = fresh()
        st.hsalt = keepSalt
        save()
        view = false
        session = false
        setFolder('all')
        repaint()
        say(T('قفل همهٔ گفتگوها برداشته شد', 'All chats unlocked'))
        again()
      })
    }, true))
    b.append(ui.header(T('امنیت', 'Security')), g2)
    b.appendChild(el('div', 'set-hint', T('اگر رمز را فراموش کنید، با خروج از حساب و ورود دوباره، قفل گفتگوهای این دستگاه برداشته می‌شود.', 'If you forget the passcode, signing out and back in removes the chat locks on this device.')))
  }

  /* ------------------------------------------------------------- boot */
  function boot () {
    bind()
    if (!wrap()) { setTimeout(boot, 400); return }
    repaint()
  }
  W.addEventListener('mrx-app-ready', function () { owner = ''; bind(); repaint() })
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0) })
  else setTimeout(boot, 0)

  W.ChatLock = {
    isLocked: isLocked,
    lock: lock,
    unlock: unlock,
    openView: openView,
    exitView: exitView,
    inView: function () { return view },
    unlocked: function () { return session },
    hasCode: hasCode,
    buildPage: buildPage,
    openSettings: openSettings,
    count: function () { return lockedChats().length },
    forget: forget
  }
})()
