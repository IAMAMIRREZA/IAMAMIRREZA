/* =====================================================================
   tg22.js  -  v12.42.0
   Mobile layout enforcer. CSS media queries kept losing to later files
   (mobile.css @900px beat style.css @680px) and to stale service worker
   copies, so the phone showed a narrow chat list with a dead area next to
   it. Inline styles set here beat every stylesheet, so the layout is now
   decided by one place only.
   It also keeps the message box from moving while messages are rendered.
   ===================================================================== */
(function (W, D) {
  if (W.__tg22) return
  W.__tg22 = true

  var NARROW = 820

  function isNarrow () { return (W.__vw ? W.__vw() : W.innerWidth) <= NARROW }

  function css (el, obj) {
    if (!el) return
    for (var k in obj) {
      if (obj[k] === null) el.style.removeProperty(k)
      else el.style.setProperty(k, obj[k], 'important')
    }
  }

  function clear (el, keys) {
    if (!el) return
    for (var i = 0; i < keys.length; i++) el.style.removeProperty(keys[i])
  }

  var SIDE_KEYS = ['width', 'min-width', 'max-width', 'flex', 'display', 'border-inline-end']
  var PANE_KEYS = ['width', 'display', 'position', 'inset', 'z-index']

  function sideKeys () {
    if (!D.body.classList.contains('pane-sized')) return SIDE_KEYS
    return ['display', 'border-inline-end']
  }

  function apply () {
    var main = D.getElementById('main')
    var side = D.getElementById('sidebar')
    var pane = D.getElementById('chat-pane')
    var info = D.getElementById('info-pane')
    if (!main || !side || !pane) return

    if (!isNarrow()) {
      D.body.classList.remove('tg22-narrow')
      clear(side, sideKeys())
      clear(pane, PANE_KEYS)
      if (info) clear(info, ['width', 'max-width'])
      return
    }

    D.body.classList.add('tg22-narrow')
    var open = main.classList.contains('chat-open')

    css(main, { display: 'flex', width: '100%' })

    if (open) {
      /* v14.0.88: while the WebK slide runs (html.wk-nav) the list stays
         visible under the incoming chat */
      if (D.documentElement.classList.contains('wk-nav')) {
        css(side, {
          display: 'flex', width: '100%', 'min-width': '0', 'max-width': 'none',
          flex: '1 1 100%', 'border-inline-end': '0'
        })
      } else css(side, { display: 'none' })
      css(pane, {
        display: 'flex', position: 'fixed', inset: '0', 'z-index': '30', width: '100%'
      })
    } else {
      css(side, {
        display: 'flex', width: '100%', 'min-width': '0', 'max-width': 'none',
        flex: '1 1 100%', 'border-inline-end': '0'
      })
      css(pane, { display: 'none' })
    }

    if (info && !info.classList.contains('hidden')) {
      css(info, { width: '100%', 'max-width': '100%' })
    }
  }

  W.__tg22apply = apply

  function boot () {
    apply()
    W.addEventListener('resize', apply)
    W.addEventListener('orientationchange', function () { setTimeout(apply, 120) })
    var main = D.getElementById('main')
    if (main) {
      try {
        new MutationObserver(apply).observe(main, { attributes: true, attributeFilter: ['class'] })
      } catch (e) {}
    }
    var info = D.getElementById('info-pane')
    if (info) {
      try {
        new MutationObserver(apply).observe(info, { attributes: true, attributeFilter: ['class'] })
      } catch (e) {}
    }
    setTimeout(apply, 400)
    setTimeout(apply, 1500)
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
