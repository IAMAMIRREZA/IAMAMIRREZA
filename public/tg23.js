/* ===================================================================== */
(function (W, D) {
  'use strict'

  var $ = function (id) { return D.getElementById(id) }
  var has = function (n) { return typeof W[n] !== 'undefined' && W[n] }
  var toast = function (m) { if (has('toast')) W.toast(m); else console.log(m) }
  var ic = function (n, s) { return has('icon') ? W.icon(n, s || 18) : '' }

  /* ---------- Actions ---------- */

  function setPref (id, key, field, value, okMsg, ico) {
    var S = W.S
    if (!S || !S.chats) return
    var c = S.chats.get(id)
    if (!c) return
    var prev = !!c[key]
    if (prev === !!value) return

    var paint = function (v) {
      var cur = S.chats.get(id)
      if (!cur) return
      cur[key] = !!v
      if (W.renderChatList) W.renderChatList()
    }
    var send = function () {
      var body = { chatId: id }
      body[field] = !!value
      return W.api('pref', body).catch(function () {
        paint(prev)
        toast('انجام نشد — اتصال برقرار نیست')
      })
    }

    if (typeof W.undoable === 'function') {
      W.undoable(okMsg || '', function () { paint(value) }, send, function () { paint(prev) }, ico)
      return
    }
    paint(value)
    if (okMsg) toast(okMsg)
    send()
  }

  function togglePin (id) {
    var c = W.S && W.S.chats ? W.S.chats.get(id) : null
    if (!c) return
    setPref(id, 'pinnedChat', 'pinned', !c.pinnedChat,
      c.pinnedChat ? 'سنجاق برداشته شد' : 'گفتگو سنجاق شد',
      c.pinnedChat ? 'unpin' : 'pin')
  }

  function toggleArchive (id) {
    var c = W.S && W.S.chats ? W.S.chats.get(id) : null
    if (!c) return
    setPref(id, 'archived', 'archived', !c.archived,
      c.archived ? 'از بایگانی درآمد' : 'به بایگانی رفت',
      c.archived ? 'unarchive' : 'archive')
  }


  function decorate (row) {
    if (!row || row.__tg23) return
    var id = row.getAttribute('data-chat') || (row.dataset ? row.dataset.chatId : '')
    if (!id) return
    row.__tg23 = true

    var bg = D.createElement('div')
    bg.className = 'ci-swipe-bg'
    bg.innerHTML = '<span class="csb-in"><span class="csb-ic"></span><span class="csb-tx"></span></span>'
    if (row.firstChild) row.insertBefore(bg, row.firstChild)
    else row.appendChild(bg)

    var box = D.createElement('div')
    box.className = 'ci-acts'

    var pin = D.createElement('button')
    pin.type = 'button'
    pin.className = 'ci-act pin'
    pin.onclick = function (e) { e.preventDefault(); e.stopPropagation(); togglePin(id) }

    var arch = D.createElement('button')
    arch.type = 'button'
    arch.className = 'ci-act arch'
    arch.onclick = function (e) { e.preventDefault(); e.stopPropagation(); toggleArchive(id) }

    box.appendChild(pin)
    box.appendChild(arch)
    row.appendChild(box)
    paintActs(row, id)
  }

  function paintActs (row, id) {
    var c = W.S && W.S.chats ? W.S.chats.get(id) : null
    if (!c) return
    var pin = row.querySelector('.ci-act.pin')
    var arch = row.querySelector('.ci-act.arch')
    if (pin) {
      pin.innerHTML = ic(c.pinnedChat ? 'unpin' : 'pin', 16)
      pin.title = c.pinnedChat ? 'برداشتن از سنجاق' : 'سنجاق در فهرست'
    }
    if (arch) {
      arch.innerHTML = ic(c.archived ? 'unarchive' : 'archive', 16)
      arch.title = c.archived ? 'خروج از بایگانی' : 'بایگانی'
    }
  }


  function bgOf (row) {
    if (!row) return null
    var bg = row.querySelector('.ci-swipe-bg')
    if (bg) return bg
    decorate(row)
    return row.querySelector('.ci-swipe-bg')
  }

  function bgPaint (bg, id, toPin, ratio, armed) {
    if (!bg) return
    var c = W.S && W.S.chats ? W.S.chats.get(id) : null
    var icn, txt
    if (toPin) {
      icn = (c && c.pinnedChat) ? 'unpin' : 'pin'
      txt = (c && c.pinnedChat) ? 'برداشتن از سنجاق' : 'سنجاق در فهرست'
    } else {
      icn = (c && c.archived) ? 'unarchive' : 'archive'
      txt = (c && c.archived) ? 'خروج از بایگانی' : 'بایگانی'
    }
    var icEl = bg.querySelector('.csb-ic')
    if (bg.__ic !== icn) {
      bg.__ic = icn
      icEl.innerHTML = ic(icn, 22)
    }
    var tx = bg.querySelector('.csb-tx')
    if (tx.textContent !== txt) tx.textContent = txt
    bg.classList.add('on')
    bg.classList.toggle('pin', !!toPin)
    bg.classList.toggle('arch', !toPin)
    bg.classList.toggle('armed', !!armed)
    var s = 0.6 + Math.min(1, ratio) * 0.4
    icEl.style.transform = 'scale(' + (armed ? 1.15 : s).toFixed(3) + ')'
  }

  function bgHide (row) {
    var bg = row && row.querySelector ? row.querySelector('.ci-swipe-bg') : null
    if (!bg) return
    bg.classList.remove('on', 'armed', 'pin', 'arch')
  }

  function initSwipe () {
    var list = $('chat-list')
    if (!list || list.__tg23sw) return
    list.__tg23sw = true

    var row = null, id = '', sx = 0, sy = 0, dx = 0, active = false, decided = false
    var lastMx = 0

    var OPEN_MIN = 66

    function thresholdOf (w) { return Math.max(w * 0.22, OPEN_MIN + 16) }

    var openFor = function (mx, w) {
      var abs = Math.abs(mx)
      var soft = w * 0.30
      var damped = abs <= soft ? abs : soft + (abs - soft) * 0.32
      var limit = Math.max(OPEN_MIN + 24, w * 0.55)
      return Math.max(OPEN_MIN, Math.min(damped, limit))
    }
    var shift = function (r, px) {
      if (!r) return
      r.style.setProperty('--ci-dx', px + 'px')
      r.style.setProperty('--ci-abs', Math.abs(px) + 'px')
    }

    var reset = function (animate) {
      if (!row) return
      var r = row
      if (animate) {
        r.classList.add('ci-spring')
        shift(r, 0)
        setTimeout(function () {
          r.classList.remove('ci-spring')
          r.style.removeProperty('--ci-dx')
          r.style.removeProperty('--ci-abs')
        }, 300)
      } else {
        r.style.removeProperty('--ci-dx')
        r.style.removeProperty('--ci-abs')
      }
      r.classList.remove('ci-swiping', 'to-pin', 'to-arch')
      setTimeout(function () { bgHide(r) }, animate ? 220 : 0)
      row = null; id = ''; dx = 0; lastMx = 0; active = false; decided = false
    }

    list.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.ci-acts')) return
      var it = e.target.closest ? e.target.closest('.chat-item') : null
      if (!it) return
      row = it
      id = it.getAttribute('data-chat') || (it.dataset ? it.dataset.chatId : '')
      sx = e.clientX; sy = e.clientY
      dx = 0; lastMx = 0; active = false; decided = false
    }, true)

    list.addEventListener('pointermove', function (e) {
      if (!row || !id) return
      var mx = e.clientX - sx
      var my = e.clientY - sy
      lastMx = mx
      if (!decided) {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { reset(false); return }
        if (Math.abs(mx) < 12) return
        decided = true
        active = true
        row.classList.add('ci-swiping')
      }
      if (!active) return
      var w = Math.max(1, row.offsetWidth)
      var open = openFor(mx, w)
      dx = (mx < 0 ? -1 : 1) * open
      shift(row, dx.toFixed(1))
      var toPin = dx > 0
      row.classList.toggle('to-pin', toPin)
      row.classList.toggle('to-arch', !toPin)
      var thresh = thresholdOf(w)
      bgPaint(bgOf(row), id, toPin, Math.abs(mx) / thresh, Math.abs(mx) > thresh)
      if (e.cancelable) e.preventDefault()
    }, true)

    var finish = function () {
      if (!row || !id) { reset(false); return }
      var w = Math.max(1, row.offsetWidth)
      var go = Math.abs(lastMx) > thresholdOf(w)
      var right = dx > 0
      var theId = id
      var didSwipe = active
      reset(true)
      if (didSwipe) suppressClick()
      if (!go) return
      if (right) togglePin(theId); else toggleArchive(theId)
    }

    function suppressClick () {
      var eat = function (ev) {
        ev.preventDefault()
        ev.stopPropagation()
        D.removeEventListener('click', eat, true)
      }
      D.addEventListener('click', eat, true)
      setTimeout(function () { D.removeEventListener('click', eat, true) }, 350)
    }

    list.addEventListener('pointerup', finish, true)
    list.addEventListener('pointercancel', function () { reset(true) }, true)
  }


  function sweep () {
    var list = $('chat-list')
    if (!list) return
    var rows = list.querySelectorAll('.chat-item')
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i]
      decorate(r)
      var id = r.getAttribute('data-chat') || (r.dataset ? r.dataset.chatId : '')
      if (id) paintActs(r, id)
    }
  }

  function boot () {
    initSwipe()
    sweep()
    var list = $('chat-list')
    if (list && !list.__tg23mo) {
      list.__tg23mo = true
      try {
        new MutationObserver(function () { sweep() })
          .observe(list, { childList: true })
      } catch (e) {}
    }
    setTimeout(sweep, 800)
    setTimeout(sweep, 2500)
  }

  W.TG23 = { pin: togglePin, archive: toggleArchive, sweep: sweep }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
