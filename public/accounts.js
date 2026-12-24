/*
 * accounts.js -- up to three signed-in accounts on one client.
 *
 * Every account keeps its own token. Switching swaps the active token and
 * reloads, which is the only safe way to do it here: the app caches chats,
 * drafts and vault keys per session, so a soft swap would leak one account's
 * data into another's window.
 *
 * The device id is deliberately NOT rotated on switch. Secret chats are bound
 * to (chat, account, device); keeping the device stable means a secret chat
 * started on this phone stays visible on this phone and stays invisible
 * everywhere else, which is what the device binding is for.
 */
(function (W, D) {
  'use strict'

  var KEY = 'mrxAccounts'
  var ADDING = 'mrxAddAccount'
  var MAX = 3

  var FA = {
    title: '\u062d\u0633\u0627\u0628\u200c\u0647\u0627',
    add: '\u0627\u0641\u0632\u0648\u062f\u0646 \u062d\u0633\u0627\u0628',
    full: '\u062d\u062f\u0627\u06a9\u062b\u0631 \u0633\u0647 \u062d\u0633\u0627\u0628 \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u06cc\u062f \u062f\u0627\u0634\u062a\u0647 \u0628\u0627\u0634\u06cc\u062f',
    remove: '\u062d\u0630\u0641 \u0627\u0632 \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647',
    current: '\u0641\u0639\u0627\u0644',
    switching: '\u062f\u0631 \u062d\u0627\u0644 \u062a\u0639\u0648\u06cc\u0636...',
    close: '\u0628\u0633\u062a\u0646',
    confirmRemove: '\u0627\u06cc\u0646 \u062d\u0633\u0627\u0628 \u0627\u0632 \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647 \u062d\u0630\u0641 \u0634\u0648\u062f\u061f'
  }

  /* Every label goes through the shared translation table. Writing the Persian
     sentence straight into the markup is what left this whole screen Persian
     while the rest of the app was English. */
  function T (s) {
    if (typeof W.tr === 'function') { try { return W.tr(s) } catch (e) { return s } }
    return s
  }

  function read () {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]')
      return Array.isArray(v) ? v.filter(function (a) { return a && a.token && a.id }) : []
    } catch (e) { return [] }
  }

  function write (list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))) } catch (e) {}
  }

  function token () {
    try { return localStorage.getItem('token') || null } catch (e) { return null }
  }

  function current () {
    var t = token()
    if (!t) return null
    var list = read()
    for (var i = 0; i < list.length; i++) if (list[i].token === t) return list[i]
    return null
  }

  /* Record whoever is signed in right now. Called once the app has a user. */
  function remember (user, tok) {
    if (!user || !user.id) return
    tok = tok || token()
    if (!tok) return
    var list = read()
    var found = -1
    for (var i = 0; i < list.length; i++) if (list[i].id === user.id) { found = i; break }
    var row = {
      id: user.id,
      username: user.username || '',
      name: user.name || user.username || '',
      avatar: user.avatar || null,
      token: tok,
      at: Date.now()
    }
    if (found >= 0) list[found] = row
    else list.push(row)
    write(list)
    try { localStorage.removeItem(ADDING) } catch (e) {}
  }

  /* Clear only the per-session caches. The account list and the device id
     must survive, otherwise switching would lose the other accounts. */
  function saveAccountDrafts() {
    var cur=current();if(!cur)return
    try{localStorage.setItem('account-drafts:'+cur.id,localStorage.getItem('drafts')||'{}')}catch(e){}
  }
  function restoreAccountDrafts(id) {
    try{localStorage.setItem('drafts',localStorage.getItem('account-drafts:'+id)||'{}')}catch(e){}
  }

  function clearSession () {
    var keep = ['mrxAccounts', 'deviceId', 'mrxAppLock', 'mrxAppLockScope', 'theme', 'tg19.custom', 'glassMode', 'uiStyle', 'lqQuality', 'lqLight']
    var drop = ['chatsCache', 'lastUser']
    for (var i = 0; i < drop.length; i++) {
      try { localStorage.removeItem(drop[i]) } catch (e) {}
    }
    return keep
  }

  function wipeVault (done) {
    if (W.VAULT && typeof W.VAULT.wipe === 'function') {
      var fired = false
      var once = function () { if (!fired) { fired = true; done() } }
      setTimeout(once, 900)
      try { W.VAULT.wipe().then(once, once) } catch (e) { once() }
    } else done()
  }

  function switchTo (id) {
    var list = read()
    var row = null
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { row = list[i]; break }
    if (!row) return
    if (row.token === token()) { closeSheet(); return }
    saveAccountDrafts()
    if(W.AppLock&&W.AppLock.prepareSwitch)W.AppLock.prepareSwitch(row.id)
    clearSession()
    try { localStorage.setItem('token', row.token);restoreAccountDrafts(row.id) } catch (e) {}
    /* The vault holds the previous account's keys; it must not survive. */
    wipeVault(function () { location.reload() })
  }

  function addAccount () {
    if (read().length >= MAX) {
      if (W.toast) W.toast(T(FA.full))
      return
    }
    saveAccountDrafts()
    if(W.AppLock&&W.AppLock.prepareSwitch)W.AppLock.prepareSwitch('')
    clearSession()
    try {
      localStorage.removeItem('drafts')
      localStorage.setItem(ADDING, '1')
      localStorage.removeItem('token')
    } catch (e) {}
    wipeVault(function () { location.reload() })
  }

  function remove (id) {
    var list = read()
    var out = []
    var gone = null
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) gone = list[i]
      else out.push(list[i])
    }
    write(out)
    try{localStorage.removeItem('mrxAppLock:v2:'+encodeURIComponent(id));localStorage.removeItem('mrxAppLock:v2:'+encodeURIComponent(id)+':scope');sessionStorage.removeItem('mrxLockUnlocked:'+id)}catch(e){}
    try{if(W.ChatLock&&W.ChatLock.forget)W.ChatLock.forget(id);else localStorage.removeItem('mrxChatLock:v1:'+encodeURIComponent(id))}catch(e){}
    if (gone && gone.token === token()) {
      /* Removed the active account: fall back to another one, or sign out. */
      if (out.length) switchTo(out[0].id)
      else {
        clearSession()
        try { localStorage.removeItem('token') } catch (e) {}
        wipeVault(function () { location.reload() })
      }
    } else paint()
  }

  /* ---------------- interface ---------------- */

  var sheet = null

  function closeSheet () {
    if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet)
    sheet = null
  }

  function avatarFor (row) {
    var a = D.createElement('div')
    a.className = 'acc-ava'
    if (row.avatar) {
      var img = D.createElement('img')
      img.src = (W.abs ? W.abs(row.avatar) : row.avatar)
      img.alt = ''
      a.appendChild(img)
    } else {
      a.textContent = (row.name || '?').trim().charAt(0) || '?'
      a.style.background = 'var(--accent,#2783de)'
    }
    return a
  }

  function paint () {
    if (!sheet) return
    var body = sheet.querySelector('.acc-body')
    if (!body) return
    body.innerHTML = ''
    var list = read()
    var cur = token()

    for (var i = 0; i < list.length; i++) {
      (function (row) {
        var r = D.createElement('div')
        r.className = 'acc-row' + (row.token === cur ? ' on' : '')
        r.appendChild(avatarFor(row))

        var mid = D.createElement('div')
        mid.className = 'acc-mid'
        var nm = D.createElement('div')
        nm.className = 'acc-name'
        nm.textContent = row.name || row.username
        var sb = D.createElement('div')
        sb.className = 'acc-sub'
        sb.textContent = row.username ? '@' + row.username : ''
        mid.appendChild(nm)
        mid.appendChild(sb)
        r.appendChild(mid)

        if (row.token === cur) {
          var tick = D.createElement('span')
          tick.className = 'acc-tick'
          tick.textContent = '\u2713'
          r.appendChild(tick)
        }

        var x = D.createElement('button')
        x.className = 'acc-x'
        x.type = 'button'
        x.title = T(FA.remove)
        x.textContent = '\u00d7'
        x.onclick = function (e) {
          e.stopPropagation()
          if (W.confirm ? W.confirm(T(FA.confirmRemove)) : true) remove(row.id)
        }
        r.appendChild(x)

        r.onclick = function () { switchTo(row.id) }
        body.appendChild(r)
      })(list[i])
    }

    var add = D.createElement('button')
    add.className = 'acc-add'
    add.type = 'button'
    add.textContent = '+  ' + T(FA.add)
    add.disabled = list.length >= MAX
    add.onclick = addAccount
    body.appendChild(add)

    if (list.length >= MAX) {
      var note = D.createElement('div')
      note.className = 'acc-note'
      note.textContent = T(FA.full)
      body.appendChild(note)
    }
  }

  function open () {
    closeSheet()
    sheet = D.createElement('div')
    sheet.className = 'acc-wrap'
    sheet.innerHTML =
      '<div class="acc-card lg-surface">' +
      '<div class="acc-head">' + T(FA.title) + '</div>' +
      '<div class="acc-body"></div>' +
      '</div>'
    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) closeSheet()
    })
    D.body.appendChild(sheet)
    paint()
  }

  D.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheet) closeSheet()
  })

  /* ---------------- wiring ---------------- */

  function pickUser () {
    try {
      if (W.S && W.S.me && W.S.me.id) return W.S.me
    } catch (e) {}
    return null
  }

  function onReady () {
    var u = pickUser()
    if (u) remember(u, token())
    else {
      /* The app may publish the user a moment after the ready event. */
      var tries = 0
      var iv = setInterval(function () {
        var v = pickUser()
        if (v) { remember(v, token()); clearInterval(iv) }
        else if (++tries > 40) clearInterval(iv)
      }, 250)
    }
  }

  W.addEventListener('mrx-app-ready', onReady)
  if (D.readyState !== 'loading') setTimeout(onReady, 600)
  else D.addEventListener('DOMContentLoaded', function () { setTimeout(onReady, 600) })

  W.ACCOUNTS = {
    max: MAX,
    list: read,
    current: current,
    remember: remember,
    open: open,
    close: closeSheet,
    add: addAccount,
    switchTo: switchTo,
    remove: remove,
    isAdding: function () {
      try { return localStorage.getItem(ADDING) === '1' } catch (e) { return false }
    }
  }
})(window, document)
