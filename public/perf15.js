/* =====================================================================
   perf15.js — v14.0.87
   • big animated emoji (.bubble.huge.anim-*) loop only while visible
   Plain ES5, no body-wide observers.
   ===================================================================== */
(function () {
  'use strict'
  var D = document
  var W = window
  var box = null
  var io = null
  var mo = null

  /* the pause rule keys on a plain class: an attribute selector such as
     [class*="anim-"] made every class change in the page restyle all text */
  var AN = /(^|\s)anim-/
  function anMark (b) { if (AN.test(b.className) && !b.classList.contains('p15-an')) b.classList.add('p15-an') }

  function watch (root) {
    if (!io || !root || !root.querySelectorAll) return
    var list = root.classList && root.classList.contains('huge') ? [root] : root.querySelectorAll('.bubble.huge')
    for (var i = 0; i < list.length; i++) {
      var b = list[i]
      if (b.__p15) continue
      b.__p15 = 1
      anMark(b)
      io.observe(b)
    }
  }

  function init () {
    var b = D.getElementById('messages')
    if (!b || !D.body) return false
    if (box === b) return true
    box = b
    if ('IntersectionObserver' in W) {
      if (io) io.disconnect()
      io = new IntersectionObserver(function (ents) {
        for (var i = 0; i < ents.length; i++) {
          var e = ents[i]
          var t = e.target
          if (!t.isConnected) { io.unobserve(t); t.__p15 = 0; continue }
          anMark(t)
          if (e.isIntersecting) t.classList.add('p15-iv')
          else t.classList.remove('p15-iv')
        }
      }, { root: box, rootMargin: '120px 0px' })
      if (mo) mo.disconnect()
      mo = new MutationObserver(function (recs) {
        for (var i = 0; i < recs.length; i++) {
          var a = recs[i].addedNodes
          for (var j = 0; j < a.length; j++) if (a[j].nodeType === 1) watch(a[j])
        }
      })
      mo.observe(box, { childList: true })
      watch(box)
      D.body.classList.add('p15-io')
    }
    return true
  }

  function boot () {
    if (init()) return
    var n = 0
    var t = setInterval(function () { if (init() || ++n > 40) clearInterval(t) }, 500)
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()

  W.PERF15 = { version: '14.0.87', rescan: function () { if (box) watch(box) } }
})()
