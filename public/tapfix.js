/* tapfix.js — v12.52 */
(function () {
  'use strict'
  var D = document
  var W = window
  var DEBUG = /[?&]tapdebug=1/.test(location.search)

  var CONTROL = 'button, a[href], input, textarea, select, label, [role="button"],' +
    ' [contenteditable="true"], [contenteditable="plaintext-only"]'
  var MAX_AREA = 0.5

  function note (txt) {
    if (!DEBUG) return
    var b = D.getElementById('tapdebug-box')
    if (!b) {
      b = D.createElement('div')
      b.id = 'tapdebug-box'
      b.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:2147483647;' +
        'background:rgba(0,0,0,.86);color:#7CFC9A;font:12px/1.5 monospace;padding:8px;border-radius:8px;' +
        'direction:ltr;pointer-events:none;white-space:pre-wrap;max-height:34vh;overflow:hidden'
      D.body.appendChild(b)
    }
    b.textContent = (txt + '\n' + b.textContent).slice(0, 900)
  }

  function describe (el) {
    if (!el) return 'null'
    var cls = el.className && el.className.toString ? el.className.toString().trim() : ''
    return el.tagName + (el.id ? '#' + el.id : '') + (cls ? '.' + cls.split(/\s+/).slice(0, 2).join('.') : '')
  }

  var clicks = 0
  var taps = 0
  var rescues = 0
  var lastClickAt = 0
  var handledAt = 0

  D.addEventListener('click', function () { clicks++; lastClickAt = new Date().getTime() }, true)

  D.addEventListener('touchend', function (e) {
    if (e.defaultPrevented) handledAt = new Date().getTime()
  }, false)

  var sx = 0, sy = 0, moved = false, startedAt = 0

  D.addEventListener('touchstart', function (e) {
    if (!e.touches || e.touches.length !== 1) { startedAt = 0; return }
    taps++
    sx = e.touches[0].clientX
    sy = e.touches[0].clientY
    moved = false
    startedAt = new Date().getTime()
  }, { passive: true, capture: true })

  D.addEventListener('touchmove', function (e) {
    if (!startedAt || !e.touches || !e.touches.length) return
    if (Math.abs(e.touches[0].clientX - sx) > 14 || Math.abs(e.touches[0].clientY - sy) > 14) moved = true
  }, { passive: true, capture: true })

  D.addEventListener('touchend', function (e) {
    if (!startedAt || moved) { startedAt = 0; return }
    var dur = new Date().getTime() - startedAt
    startedAt = 0
    if (dur > 700) return
    var t = (e.changedTouches && e.changedTouches[0]) || null
    if (!t) return
    var x = t.clientX, y = t.clientY
    var before = clicks
    var mark = new Date().getTime()

    setTimeout(function () {
      if (clicks > before) return
      if (handledAt >= mark) { note('handled by app'); return }
      var stack = D.elementsFromPoint ? D.elementsFromPoint(x, y) : [D.elementFromPoint(x, y)]
      if (!stack || !stack.length) return
      var area = W.innerWidth * W.innerHeight
      var target = null
      for (var i = 0; i < stack.length && i < 8; i++) {
        var el = stack[i]
        if (!el || el === D.body || el === D.documentElement) continue
        var hit = (el.matches && el.matches(CONTROL)) ? el : (el.closest ? el.closest(CONTROL) : null)
        if (!hit) continue
        var r = hit.getBoundingClientRect()
        if (area && (r.width * r.height) > area * MAX_AREA) continue
        target = hit
        break
      }
      if (!target) { note('no control under tap: ' + describe(stack[0])); return }
      rescues++
      note('relay -> ' + describe(target))
      try {
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) { target.focus(); return }
        if (target.isContentEditable) { target.focus(); return }
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }))
      } catch (err) {
        if (target.click) target.click()
      }
    }, 600)
  }, { passive: true, capture: true })

  if (DEBUG) {
    setTimeout(function () { note('tapfix v12.59 — safe mode (never disables anything)') }, 300)
    setInterval(function () {
      var b = D.getElementById('tapdebug-box')
      if (b) b.setAttribute('data-stats', 'taps=' + taps + ' clicks=' + clicks + ' relays=' + rescues)
    }, 1000)
  }

  W.__tapfix = {
    stats: function () { return { taps: taps, clicks: clicks, relays: rescues, lastClickAt: lastClickAt } }
  }
})()
