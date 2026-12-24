/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window

  function tier () {
    var mem = navigator.deviceMemory || 0
    var cpu = navigator.hardwareConcurrency || 0
    var saveData = navigator.connection && navigator.connection.saveData

    var forced = null
    try { forced = localStorage.getItem('perfTier.v18') } catch (e) {}
    if (forced === 'low' || forced === 'mid' || forced === 'high') return forced

    if (saveData) return 'low'
    if (mem && mem <= 2) return 'low'
    if (cpu && cpu <= 4 && mem && mem <= 3) return 'low'
    if (mem && mem >= 6 && cpu && cpu >= 8) return 'high'
    if (!mem && !cpu) return 'mid'
    return 'mid'
  }

  var TIER = tier()

  function applyTier () {
    var c = D.body.classList
    c.remove('tier-low', 'tier-mid', 'tier-high')
    c.add('tier-' + TIER)
  }

  var CAP = { low: 120, mid: 250, high: 500 }

  function trim () {
    var box = D.getElementById('messages')
    if (!box) return
    var cap = CAP[TIER] || 250
    var nodes = box.querySelectorAll('.msg')
    var extra = nodes.length - cap
    if (extra <= 0) return

    if (box.scrollTop < 600) return

    var before = box.scrollHeight
    for (var i = 0; i < extra; i++) {
      var n = nodes[i]
      if (n && n.parentNode) n.parentNode.removeChild(n)
    }
    box.scrollTop -= (before - box.scrollHeight)
  }

  function lazyImages (root) {
    var imgs = (root || D).querySelectorAll('img:not([data-lz])')
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i]
      im.setAttribute('data-lz', '1')
      if (!im.hasAttribute('loading')) im.setAttribute('loading', 'lazy')
      if (!im.hasAttribute('decoding')) im.setAttribute('decoding', 'async')
    }
  }

  var pending = false
  function schedule () {
    if (pending) return
    pending = true
    var run = function () { pending = false; trim(); lazyImages(D.getElementById('messages')) }
    if (W.requestIdleCallback) W.requestIdleCallback(run, { timeout: 800 })
    else setTimeout(run, 250)
  }

  function observe () {
    var box = D.getElementById('messages')
    if (!box || box.__tg18) return
    box.__tg18 = true
    new MutationObserver(schedule).observe(box, { childList: true })
  }

  /* ---------- Boot ---------- */
  function boot () {
    applyTier()
    observe()
    schedule()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
  setTimeout(boot, 1500)
  setTimeout(boot, 4000)

  W.TG18 = {
    tier: function () { return TIER },
    setTier: function (t) {
      if (['low', 'mid', 'high'].indexOf(t) < 0) return
      TIER = t
      try { localStorage.setItem('perfTier.v18', t) } catch (e) {}
      applyTier()
    },
    trim: trim,
    cap: function () { return CAP[TIER] }
  }
})()
