(function () {
  'use strict'

  var D = document
  var W = window
  var TICK = 30000

  function refresh () {
    try {
      var S = W.S
      if (!S || !S.me) return
      if (D.hidden) return
      if (S.active && typeof W.updateChatHead === 'function') W.updateChatHead()
      if (typeof W.renderChatList === 'function') W.renderChatList()
      if (S.infoOpen && typeof W.buildInfo === 'function') W.buildInfo()
    } catch (e) {  }
  }

  var timer = setInterval(refresh, TICK)

  D.addEventListener('visibilitychange', function () { if (!D.hidden) refresh() })
  W.addEventListener('focus', refresh)
  W.addEventListener('online', refresh)

  W.TG17 = { refresh: refresh, stop: function () { clearInterval(timer) } }
})()
