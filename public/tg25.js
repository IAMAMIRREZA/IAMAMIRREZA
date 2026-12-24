/*
 * =====================================================================
 *
 * =====================================================================
 */
(function (W, D) {
  'use strict'
  if (W.__tg25) return
  W.__tg25 = true

  var $ = function (id) { return D.getElementById(id) }
  var has = function (n) { return typeof W[n] !== 'undefined' && W[n] }
  var T = function (s) { try { return (W.I18N && W.I18N.t(s)) || s } catch (e) { return s } }

  var CACHE = new Map()
  var TTL = 60000

  var box = null
  var items = []
  var pick = 0
  var anchor = -1
  var openFor = ''

  function el (tag, cls, txt) {
    var e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  async function membersOf (chatId) {
    var hit = CACHE.get(chatId)
    if (hit && Date.now() - hit.at < TTL) return hit.list
    var list = []
    try {
      var r = await W.api('members?chatId=' + encodeURIComponent(chatId))
      list = (r && r.members) || []
    } catch (e) { list = [] }
    if (!list.length) {
      try {
        var r2 = await W.api('chatFull?chatId=' + encodeURIComponent(chatId))
        list = (r2 && (r2.members || r2.users)) || []
      } catch (e2) {}
    }
    if (list.length) CACHE.set(chatId, { at: Date.now(), list: list })
    return list
  }

  function build () {
    if (box && box.isConnected) return box
    box = el('div', 'mn-pop')
    var host = $('composer')
    if (host && host.parentNode) host.parentNode.insertBefore(box, host)
    else D.body.appendChild(box)
    return box
  }

  function close () {
    if (box) box.classList.remove('on')
    items = []
    pick = 0
    anchor = -1
    openFor = ''
  }

  function tokenAt (value, caret) {
    var i = caret - 1
    while (i >= 0) {
      var ch = value.charAt(i)
      if (ch === '@') break
      if (!/[A-Za-z0-9_]/.test(ch)) return null
      i--
    }
    if (i < 0) return null
    var before = i > 0 ? value.charAt(i - 1) : ' '
    if (!/[\s(،,:]/.test(before) && i !== 0) return null
    return { at: i, q: value.slice(i + 1, caret).toLowerCase() }
  }

  function paint () {
    var b = build()
    b.innerHTML = ''
    if (!items.length) { b.classList.remove('on'); return }
    items.forEach(function (u, idx) {
      var row = el('div', 'mn-item' + (idx === pick ? ' on' : ''))
      if (has('avatarEl')) row.appendChild(W.avatarEl(u, 'sm'))
      var main = el('div', 'mn-main')
      main.appendChild(el('div', 'mn-name', u.name || u.username || ''))
      main.appendChild(el('div', 'mn-user', '@' + (u.username || '')))
      row.appendChild(main)
      row.addEventListener('mousedown', function (ev) {
        ev.preventDefault()
        apply(idx)
      })
      row.addEventListener('touchstart', function (ev) {
        ev.preventDefault()
        apply(idx)
      }, { passive: false })
      b.appendChild(row)
    })
    b.classList.add('on')
  }

  function apply (idx) {
    var inp = $('input')
    var u = items[idx]
    if (!inp || !u || anchor < 0) { close(); return }
    var caret = inp.selectionStart
    var text = '@' + (u.username || '') + ' '
    if (typeof inp.setRangeText === 'function') {
      inp.setRangeText(text, anchor, caret, 'end')
    } else {
      var v = inp.value || ''
      inp.value = v.slice(0, anchor) + text + v.slice(caret)
      var p = anchor + text.length
      try { inp.setSelectionRange(p, p) } catch (e) {}
    }
    close()
    inp.focus()
    if (has('autoGrow')) W.autoGrow()
    if (has('updateSendBtn')) W.updateSendBtn()
    try { if (has('saveDraft') && W.S) W.saveDraft(W.S.active, inp.value) } catch (e) {}
  }

  async function refresh () {
    var inp = $('input')
    var S = W.S
    if (!inp || !S || !S.active) { close(); return }
    var c = S.chats ? S.chats.get(S.active) : null
    if (c && (c.type === 'private' || c.type === 'saved')) { close(); return }

    var value = inp.value || ''
    var tok = tokenAt(value, inp.selectionStart)
    if (!tok) { close(); return }
    anchor = tok.at
    openFor = S.active

    var list = await membersOf(S.active)
    if (openFor !== S.active || anchor < 0) return
    var me = S.me ? S.me.id : null
    var q = tok.q
    items = list.filter(function (u) {
      if (!u || !u.username) return false
      if (me && u.id === me) return false
      if (!q) return true
      return String(u.username).toLowerCase().indexOf(q) === 0 ||
        String(u.name || '').toLowerCase().indexOf(q) >= 0
    }).slice(0, 8)
    if (pick >= items.length) pick = 0
    paint()
  }

  function onKey (e) {
    if (!box || !box.classList.contains('on') || !items.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); pick = (pick + 1) % items.length; paint() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pick = (pick - 1 + items.length) % items.length; paint() }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); apply(pick) }
    else if (e.key === 'Escape') { e.preventDefault(); close() }
  }

  function boot () {
    var inp = $('input')
    if (!inp) { setTimeout(boot, 400); return }
    if (inp.__tg25) return
    inp.__tg25 = true
    inp.addEventListener('keydown', onKey, true)
    inp.addEventListener('input', function () { refresh() })
    inp.addEventListener('blur', function () { setTimeout(close, 120) })
    inp.addEventListener('click', function () { refresh() })
    if (!D.__tg25Doc) {
      D.__tg25Doc = true
      D.addEventListener('click', function (e) {
        var cur = $('input')
        if (box && !box.contains(e.target) && e.target !== cur) close()
      })
    }
  }

  function guard () {
    try {
      var cur = $('input')
      if (cur && !cur.__tg25) boot()
    } catch (e) {}
  }
  setInterval(guard, 1000)

  W.TG25 = { close: close, refresh: refresh }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
