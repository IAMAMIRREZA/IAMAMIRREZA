/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window
  var isTouch = W.matchMedia && W.matchMedia('(pointer: coarse)').matches
  var isNative = !!(W.Capacitor && W.Capacitor.isNativePlatform && W.Capacitor.isNativePlatform())
  var isStandalone = W.matchMedia && W.matchMedia('(display-mode: standalone)').matches

  /* ---------- Keyboard ---------- */
  function initKeyboard () {
    var vv = W.visualViewport
    if (!vv) return
    var lastH = vv.height

    function onResize () {
      var gap = Math.max(0, W.innerHeight - vv.height - vv.offsetTop)
      D.documentElement.style.setProperty('--kb', gap + 'px')
      D.documentElement.style.setProperty('--visual-height', vv.height + 'px')
      D.documentElement.style.setProperty('--visual-top', vv.offsetTop + 'px')
      var open = gap > 120
      D.body.classList.toggle('kb-open', open)
      if (open && vv.height < lastH) scrollToBottom(false)
      lastH = vv.height
    }

    vv.addEventListener('resize', onResize)
    vv.addEventListener('scroll', onResize)
    onResize()
  }

  function scrollToBottom (smooth) {
    var box = D.getElementById('messages')
    if (!box) return
    try {
      box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    } catch (e) { box.scrollTop = box.scrollHeight }
  }

  function initSwipeBack () {
    if (!isTouch) return
    var startX = 0, startY = 0, tracking = false, pane = null

    D.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return
      /* v14.0.88: the WebK style has its own edge swipe (webk.js) */
      if (D.documentElement.classList.contains('webk')) return
      var t = e.touches[0]
      var main = D.querySelector('.main')
      if (!main || !main.classList.contains('chat-open')) return
      if (t.clientX < W.innerWidth - 28) return
      if (e.target.closest && e.target.closest('.folders, .e-row, .stk-row, .gif-panel, .md-pre')) return
      startX = t.clientX; startY = t.clientY; tracking = true
      pane = D.querySelector('.chat-pane')
    }, { passive: true })

    D.addEventListener('touchmove', function (e) {
      if (!tracking || !pane) return
      var t = e.touches[0]
      var dx = startX - t.clientX
      var dy = Math.abs(startY - t.clientY)
      if (dy > 44 && dy > Math.abs(dx)) { reset(); return }
      if (dx < 0) {
        var shift = Math.min(-dx, W.innerWidth)
        pane.style.transform = 'translateX(' + shift + 'px)'
        pane.style.transition = 'none'
      }
    }, { passive: true })

    D.addEventListener('touchend', function (e) {
      if (!tracking || !pane) return
      var t = e.changedTouches[0]
      var shift = startX - t.clientX
      pane.style.transition = 'transform .18s ease'
      if (shift < -70) {
        pane.style.transform = 'translateX(100%)'
        setTimeout(function () { goBack(); clearPane() }, 170)
      } else {
        pane.style.transform = ''
        setTimeout(clearPane, 190)
      }
      tracking = false
    }, { passive: true })

    function reset () { tracking = false; clearPane() }
    function clearPane () {
      if (!pane) return
      pane.style.transform = ''
      pane.style.transition = ''
      pane = null
    }
  }

  /* ---------- Back navigation ---------- */
  function goBack () {
    /* v14.0.87: the send-effect sheet closes first (Android back button) */
    if (W.iMessageFx && typeof W.iMessageFx.closeSheet === 'function' && W.iMessageFx.closeSheet()) return true
    var sfe = D.querySelector('.send-effect-overlay:not(.sfe2-out)')
    if (sfe) { sfe.remove(); return true }
    var av = D.querySelector('.av-viewer')
    if (av) {
      var avx = av.querySelector('.av-close')
      if (avx) { avx.click(); return true }
      var scrim = D.querySelector('.av-scrim')
      if (scrim) { scrim.click(); return true }
    }

    var mv = D.querySelector('.mv8.on')
    if (mv) {
      var mvx = mv.querySelector('[data-a="close"]')
      if (mvx) { mvx.click(); return true }
    }

    var ped = D.querySelector('.ped.on')
    if (ped) {
      var pedx = ped.querySelector('.ped-ib[data-a="close"], #ped-close, .ped-close')
      if (pedx) { pedx.click(); return true }
    }

    var ov = D.getElementById('overlay')
    if (ov && !ov.classList.contains('hidden')) {
      if (typeof W.closeModal === 'function') W.closeModal()
      else ov.classList.add('hidden')
      return true
    }

    var back = D.querySelector('.sec-back')
    if (back) { var x = back.querySelector('.sec-x'); if (x) { x.click(); return true } }

    var menu = D.getElementById('menu')
    if (menu && !menu.classList.contains('hidden')) {
      if (typeof W.hideMenu === 'function') W.hideMenu()
      else menu.classList.add('hidden')
      return true
    }

    var panel = D.querySelector('.emoji-panel.on, #emoji-panel.on, .sticker-panel.on, .gif-panel.on')
    if (panel) { panel.classList.remove('on'); return true }
    var ep = D.getElementById('emoji-panel')
    if (ep && !ep.classList.contains('hidden')) {
      ep.classList.add('hidden')
      if (typeof W.syncEmojiOpen === 'function') W.syncEmojiOpen()
      else D.body.classList.remove('emoji-open')
      return true
    }

    var drawer = D.getElementById('drawer-wrap')
    if (drawer && !drawer.classList.contains('hidden')) {
      if (typeof W.closeDrawer === 'function') W.closeDrawer()
      else drawer.classList.add('hidden')
      return true
    }

    var settings = D.getElementById('settings')
    if (settings && !settings.classList.contains('hidden')) {
      var sb = settings.querySelector('#settings-close, .settings-head .icon-btn, .settings-head .back')
      if (sb) { sb.click(); return true }
      settings.classList.add('hidden')
      return true
    }

    var info = D.getElementById('info-pane')
    if (info && !info.classList.contains('hidden')) {
      var ib = D.getElementById('info-close')
      if (ib) { ib.click(); return true }
      info.classList.add('hidden')
      return true
    }

    var cs = D.getElementById('chat-search')
    if (cs && !cs.classList.contains('hidden')) {
      var csx = D.getElementById('cs-close')
      if (csx) { csx.click(); return true }
    }

    if (W.S && W.S.sel && typeof W.endSel === 'function') { W.endSel(); return true }

    var main = D.querySelector('.main')
    if (main && main.classList.contains('chat-open')) {
      var b = D.getElementById('back')
      if (b) { b.click(); return true }
      main.classList.remove('chat-open')
      return true
    }
    return false
  }

  function initHardwareBack () {
    if (isNative && W.Capacitor.Plugins && W.Capacitor.Plugins.App) {
      W.Capacitor.Plugins.App.addListener('backButton', function (ev) {
        if (!goBack() && ev && ev.canGoBack === false) W.Capacitor.Plugins.App.exitApp()
      })
      return
    }
    if (!isTouch) return
    var standalone = false
    try {
      standalone = (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches) ||
        W.navigator.standalone === true
    } catch (e) { standalone = false }

    var guard = function () {
      try { history.pushState({ tg16: 1 }, '') } catch (e) {}
    }
    guard()
    guard()

    W.addEventListener('popstate', function () {
      if (goBack()) { guard(); return }
      if (standalone) guard()
    })
  }

  function initLongPress () {
    if (!isTouch) return
    var timer = null, sx = 0, sy = 0, fired = false

    D.addEventListener('touchstart', function (e) {
      var msg = e.target.closest ? e.target.closest('.msg') : null
      if (!msg || e.touches.length !== 1) return
      var t = e.touches[0]
      sx = t.clientX; sy = t.clientY; fired = false
      timer = setTimeout(function () {
        fired = true
        haptic()
        var ev = new MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, clientX: sx, clientY: sy
        })
        msg.dispatchEvent(ev)
      }, 420)
    }, { passive: true })

    D.addEventListener('touchmove', function (e) {
      if (!timer) return
      var t = e.touches[0]
      if (Math.abs(t.clientX - sx) > 12 || Math.abs(t.clientY - sy) > 12) {
        clearTimeout(timer); timer = null
      }
    }, { passive: true })

    D.addEventListener('touchend', function (e) {
      if (timer) { clearTimeout(timer); timer = null }
      if (fired) { e.preventDefault && e.preventDefault(); fired = false }
    })
  }

  function initSheetMenu () {
    if (!isTouch) return
    var menu = D.getElementById('menu')
    if (!menu) { setTimeout(initSheetMenu, 900); return }
    var opts = { attributes: true, attributeFilter: ['class', 'style'] }
    var applying = false
    var obs = new MutationObserver(function () {
      if (applying) return
      var want = ((W.__vw ? W.__vw() : W.innerWidth) <= 680 && menu.classList.contains('on'))
      if (want === menu.classList.contains('as-sheet')) return
      applying = true
      obs.disconnect()
      if (want) menu.classList.add('as-sheet')
      else menu.classList.remove('as-sheet')
      obs.observe(menu, opts)
      applying = false
    })
    obs.observe(menu, opts)
  }

  function haptic () {
    try {
      if (isNative && W.Capacitor.Plugins && W.Capacitor.Plugins.Haptics) {
        W.Capacitor.Plugins.Haptics.impact({ style: 'LIGHT' })
      } else if (navigator.vibrate) navigator.vibrate(12)
    } catch (e) {}
  }

  function initNative () {
    if (isNative || isStandalone) D.body.classList.add('native-app')
    if (!isNative) return
    var P = W.Capacitor.Plugins || {}

    function syncStatusBar () {
      if (!P.StatusBar) return
      var dark = !D.body.classList.contains('light')
      try {
        P.StatusBar.setStyle({ style: dark ? 'DARK' : 'LIGHT' })
        P.StatusBar.setBackgroundColor({ color: dark ? '#17212b' : '#ffffff' })
      } catch (e) {}
    }
    syncStatusBar()
    new MutationObserver(syncStatusBar).observe(D.body, { attributes: true, attributeFilter: ['class'] })

    if (P.Keyboard) {
      try { P.Keyboard.setResizeMode({ mode: 'native' }) } catch (e) {}
      P.Keyboard.addListener('keyboardWillShow', function (info) {
        D.documentElement.style.setProperty('--kb', (info.keyboardHeight || 0) + 'px')
        D.body.classList.add('kb-open')
        scrollToBottom(false)
      })
      P.Keyboard.addListener('keyboardWillHide', function () {
        D.documentElement.style.setProperty('--kb', '0px')
        D.body.classList.remove('kb-open')
      })
    }

    if (P.SplashScreen) { try { P.SplashScreen.hide() } catch (e) {} }

    if (P.App) {
      P.App.addListener('appStateChange', function (st) {
        if (st && st.isActive && typeof W.reconnect === 'function') {
          try { W.reconnect() } catch (e) {}
        }
      })
    }
  }

  function markEnv () {
    var c = D.body.classList
    if (isTouch) c.add('is-touch')
    if (/android/i.test(navigator.userAgent)) c.add('is-android')
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) c.add('is-ios')
    if (W.innerWidth <= 680) c.add('is-mobile')
    W.addEventListener('resize', function () {
      D.body.classList.toggle('is-mobile', W.innerWidth <= 680)
    })
  }

  function boot () {
    markEnv()
    initKeyboard()
    initSwipeBack()
    initHardwareBack()
    initLongPress()
    initSheetMenu()
    initNative()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 500) })
  else setTimeout(boot, 500)

  W.TG16 = {
    goBack: goBack,
    haptic: haptic,
    scrollToBottom: scrollToBottom,
    isNative: isNative,
    isTouch: isTouch
  }
})()
