/* =====================================================================
   boot.js  -  v12.45.0
   Loader for the decorator layer (tg6 ... intro7).

   Why: those files add ~20 timers and several body-wide MutationObservers.
   On a weak phone or on iOS Safari that is enough to make the page stop
   answering taps. The core app (emoji.js + app.js) never needed them.

     ?lite=1   load only the core + layout helpers  (remembered)
     ?lite=0   go back to the full layer

   Everything below is plain ES5 so it also runs on old WebViews.
   ===================================================================== */
(function (W, D) {
  var q = W.location.search || ''
  var ls = null
  try { ls = W.localStorage } catch (e) { ls = null }

  if (/[?&]lite=1/.test(q) && ls) { try { ls.setItem('lite', '1') } catch (e) {} }
  if (/[?&]lite=0/.test(q) && ls) { try { ls.removeItem('lite') } catch (e) {} }

  var lite = /[?&]lite=1/.test(q)
  if (!lite && ls) { try { lite = ls.getItem('lite') === '1' } catch (e) {} }

  var FULL = [
    'tg6.js', 'settings6.js', 'call7.js', 'callg.js', 'stickers7.js', 'editor7.js', 'vedit7.js',
    'tg8.js', 'tg9.js', 'tg10.js', 'tg11.js', 'tg12.js', 'emojiimg.js',
    'tg13.js', 'tg14.js', 'tg15.js', 'tg16.js', 'tg17.js', 'tg18.js',
    'tg19.js', 'tg20.js', 'tg21.js', 'tg22.js', 'tg23.js', 'tg24.js', 'tg25.js', 'recbar.js',
    'e2e-core.js', 'e2e-chat.js', 'qr-offline-14024.js', 'upgrades-14024.js', 'dynamic-island.js',
    'chatlock.js', 'v88.js', 'webk.js'
  ]

  /* the ones that carry real features, none of which sweep the whole body */
  var LITE = [
    'tg6.js', 'settings6.js', 'stickers7.js', 'editor7.js', 'vedit7.js', 'tg8.js',
    'emojiimg.js',
    'tg11.js', 'recbar.js', 'callg.js',
    'tg16.js', 'tg22.js', 'tg23.js', 'tg24.js', 'tg25.js',
    'e2e-core.js', 'e2e-chat.js', 'qr-offline-14024.js', 'upgrades-14024.js', 'dynamic-island.js',
    'chatlock.js', 'v88.js', 'webk.js'
  ]

  var list = lite ? LITE : FULL
  if (lite) D.documentElement.className += ' lite-mode'

  for (var i = 0; i < list.length; i++) {
    var s = D.createElement('script')
    var buildMeta = D.querySelector('meta[name="app-build"]')
    s.src = list[i] + '?v=' + encodeURIComponent(buildMeta ? buildMeta.content : '14102')
    s.async = false /* keeps the original execution order */
    D.head.appendChild(s)
  }

  W.__liteMode = lite
  W.setLiteMode = function (on) {
    try {
      if (on) ls.setItem('lite', '1')
      else ls.removeItem('lite')
    } catch (e) {}
    W.location.reload()
  }

  /*
   * ---------------------------------------------------------------
   *
   * ---------------------------------------------------------------
   */
  try {
    var NAT = W.setInterval
    var CLR = W.clearInterval
    var slow = []
    W.setInterval = function (fn, ms) {
      var t = Number(ms)
      if (typeof fn !== 'function' || !(t >= 800)) return NAT.apply(W, arguments)
      var rec = { fn: fn, ms: t, id: 0 }
      rec.id = NAT.call(W, fn, t)
      rec.first = rec.id
      slow.push(rec)
      return rec.id
    }
    W.clearInterval = function (id) {
      for (var i = slow.length - 1; i >= 0; i--) {
        var r = slow[i]
        if (r.id === id || r.first === id) {
          slow.splice(i, 1)
          if (r.id && r.id !== id) CLR.call(W, r.id)
        }
      }
      return CLR.call(W, id)
    }
    D.addEventListener('visibilitychange', function () {
      var hid = D.hidden
      for (var i = 0; i < slow.length; i++) {
        var r = slow[i]
        if (hid) {
          if (r.id) { CLR.call(W, r.id); r.id = 0 }
        } else if (!r.id) {
          r.id = NAT.call(W, r.fn, r.ms)
          try { r.fn() } catch (e) {}
        }
      }
    })
  } catch (e) {}

  /* last line of defence: one runaway script must not take the page down */
  W.addEventListener('error', function (ev) {
    if (!W.__bootErr) W.__bootErr = []
    W.__bootErr.push(String((ev && ev.message) || ev))
  })
})(window, document)
