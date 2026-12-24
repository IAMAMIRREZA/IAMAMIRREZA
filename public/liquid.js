/* =====================================================================
   liquid.js — v14.0.89  «لیکوئید گلس» (Liquid Glass), written from zero

   What Apple's material does, and how this file does it on the web:
     • lensing, not just blur — the rim of every floating control bends the
       content behind it (an SVG displacement map built for the exact size and
       corner radius of each element: a convex "squircle" bezel + Snell's law)
     • specular light — a bright rim on the side that faces the light; the
       light follows the pointer (desktop) or the tilt of the phone (MAX/HIGH)
     • gel-like touch — a press lights the glass up under the finger and the
       control flexes with a spring; tab selections slide as a liquid droplet
     • MAX — crisp dispersive rim (red / green / blue refract by different
       amounts) over a frosted, refracted core; lensing grows in on appear

   Quality: auto · max · high · balanced · lite. Refraction needs a Chromium
   engine (Chrome, Edge, Samsung Internet, Android WebView); elsewhere the
   high tiers fall back to «balanced» (blur + rim light) automatically.

   The look is WebK layout (webk.js) + html.lq. Public API kept from the old
   engine: LiquidGlass.on/off/toggle/enabled/sync/tier/current + 'glass-changed'.
   Plain ES5, no dependencies.
   ===================================================================== */
(function (W, D) {
  'use strict'
  if (W.LiquidGlass && W.LiquidGlass.v89) return
  var root = D.documentElement
  var K_STYLE = 'uiStyle'
  var K_Q = 'lqQuality'
  var K_CAP = 'lqCap'
  var K_AUTO = 'lqAuto'
  var K_LIGHT = 'lqLight'
  var K_INTENSITY = 'lqIntensity'
  var K_BLUR = 'lqBlur'
  var K_SAT = 'lqSaturation'
  var K_BRIGHT = 'lqBrightness'
  var TIERS = ['lite', 'balanced', 'high', 'max']
  var SVGNS = 'http://www.w3.org/2000/svg'
  var XLINK = 'http://www.w3.org/1999/xlink'

  function getIntensity () {
    var v = parseFloat(lsGet(K_INTENSITY))
    return (!isNaN(v) && v >= 0.2 && v <= 2.0) ? v : 1.0
  }
  function setIntensity (v) {
    var num = clamp(parseFloat(v) || 1.0, 0.2, 2.0)
    lsSet(K_INTENSITY, String(num))
    applyIntensity()
    apply()
  }
  function applyIntensity () {
    var val = getIntensity()
    root.style.setProperty('--lq-intensity', String(val))
  }
  function getBlur () {
    var raw = lsGet(K_BLUR)
    var v = raw == null ? 1 : parseFloat(raw)
    return isFinite(v) ? clamp(v, 0, 1.6) : 1
  }
  function setBlur (v) {
    var n = Number(v)
    if (!isFinite(n)) return
    n = clamp(n, 0, 1.6)
    lsSet(K_BLUR, String(n))
    root.style.setProperty('--lq-blur-scale', String(n))
    // MAX embeds its core blur inside the SVG filter; rebuild without touching lens strength.
    if (ON && TIER === 'max') REG.forEach(function (g, e) { queueFit(e) })
  }
  function getTone (key) {
    var raw = lsGet(key), n = raw == null ? 1 : Number(raw)
    return isFinite(n) ? clamp(n, 0.5, 1.5) : 1
  }
  function setTone (key, v) {
    var n = Number(v); if (!isFinite(n)) return
    n = clamp(n, 0.5, 1.5); lsSet(key, String(n))
    root.style.setProperty(key === K_SAT ? '--lq-sat-scale' : '--lq-br-scale', String(n))
  }

  function lsGet (k) { try { return W.localStorage.getItem(k) } catch (e) { return null } }
  function lsSet (k, v) { try { W.localStorage.setItem(k, v) } catch (e) {} }
  function lsDel (k) { try { W.localStorage.removeItem(k) } catch (e) {} }
  function en () { try { return !!(W.I18N && typeof W.I18N.lang === 'function' && W.I18N.lang() === 'en') } catch (e) { return false } }
  function tr (fa, e) { return en() ? e : fa }
  function mq (q) { try { return !!(W.matchMedia && W.matchMedia(q).matches) } catch (e) { return false } }
  function sup (p, v) { try { return !!(W.CSS && CSS.supports && CSS.supports(p, v)) } catch (e) { return false } }
  function clamp (v, a, b) { return v < a ? a : (v > b ? b : v) }
  function el (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
  function ic (n, s) { try { return typeof W.icon === 'function' ? W.icon(n, s || 22) : '' } catch (e) { return '' } }
  var raf = W.requestAnimationFrame ? function (f) { return W.requestAnimationFrame(f) } : function (f) { return setTimeout(f, 16) }

  /* ------------------------------------------------------------ capability */
  var UA = String(navigator.userAgent || '')
  var IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && (navigator.maxTouchPoints || 0) > 1)
  var CHROMIUM = !IOS && /(Chrome|Chromium|CriOS|Edg|OPR|SamsungBrowser|YaBrowser)\//.test(UA) && !/Firefox\//.test(UA)
  var BLUR = sup('backdrop-filter', 'blur(2px)') || sup('-webkit-backdrop-filter', 'blur(2px)')
  var REFRACT = CHROMIUM && sup('backdrop-filter', 'blur(2px)') && sup('backdrop-filter', 'url(#lq) blur(1px)')
  var COARSE = mq('(pointer: coarse)')
  var MOBILE = /Android|Mobi|iP(hone|od)/.test(UA) || COARSE
  var PROP = !!(W.CSS && CSS.registerProperty)

  function gpuName () {
    try {
      var cv = D.createElement('canvas')
      var gl = cv.getContext('webgl') || cv.getContext('experimental-webgl')
      if (!gl) return 'none'
      var ex = gl.getExtension('WEBGL_debug_renderer_info')
      var n = String((ex ? gl.getParameter(ex.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '')
      try { var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext() } catch (e) {}
      return n
    } catch (e) { return '' }
  }
  /* «خودکار»: what this device can carry. Cached per browser build because
     creating a WebGL context to read the GPU name costs a few ms. */
  function autoTier () {
    var sig = UA.length + ':' + (navigator.hardwareConcurrency || 0) + ':' + (navigator.deviceMemory || 0)
    var c = lsGet(K_AUTO)
    if (c && c.indexOf(sig + '|') === 0) { var v = c.slice(sig.length + 1); if (TIERS.indexOf(v) >= 0) return v }
    var t = (function () {
      if (!BLUR) return 'lite'
      var nc = navigator.connection
      if (nc && nc.saveData) return 'lite'
      var mem = +navigator.deviceMemory || 0
      var cpu = +navigator.hardwareConcurrency || 0
      var g = gpuName().toLowerCase()
      if (/swiftshader|llvmpipe|softpipe|basic render|software|^none$/.test(g)) return 'lite'
      if (/mali-(4|t6|t7)|adreno \(tm\) (2|3|4|50)\d|powervr sgx|vivante|videocore|sgx5/.test(g)) return 'lite'
      if (mem && mem <= 2) return 'lite'
      if ((cpu && cpu <= 4) || (mem && mem < 4)) return 'balanced'
      if (!REFRACT) return 'balanced'
      if (MOBILE) {
        var strong = /adreno \(tm\) (6[4-9]\d|7\d\d|8\d\d)|mali-g(7[1-9]|[89]\d|[6-9]\d\d)|immortalis|xclipse|apple/.test(g)
        return strong && cpu >= 8 && (!mem || mem >= 6) ? 'high' : 'balanced'
      }
      return (cpu >= 8 || mem >= 8) ? 'high' : 'balanced'
    })()
    lsSet(K_AUTO, sig + '|' + t)
    return t
  }

  function style () { var v = lsGet(K_STYLE); return v === 'classic' || v === 'glass' ? v : 'webk' }
  function enabled () { return style() === 'glass' }
  function chosen () { var q = lsGet(K_Q); return TIERS.indexOf(q) >= 0 ? q : 'auto' }
  function effTier () {
    var c = chosen()
    var t = c === 'auto' ? autoTier() : c
    if (c === 'auto') {
      var cap = lsGet(K_CAP)
      if (TIERS.indexOf(cap) >= 0 && TIERS.indexOf(cap) < TIERS.indexOf(t)) t = cap
    }
    if ((t === 'high' || t === 'max') && !REFRACT) t = 'balanced'
    if (t !== 'lite' && !BLUR) t = 'lite'
    return t
  }
  function reducedMotion () { return mq('(prefers-reduced-motion: reduce)') || !!(D.body && D.body.classList.contains('no-anim')) }
  function lightOn () { return lsGet(K_LIGHT) !== '0' }

  /* typed custom properties: animatable, and NOT inherited, so writing them
     on one control never restyles anything else */
  function registerProps () {
    if (!PROP || registerProps.done) return
    registerProps.done = true
    var list = [
      ['--lq-lx', '<number>', '0.7'], ['--lq-ly', '<number>', '1'],
      ['--lq-px', '<percentage>', '50%'], ['--lq-py', '<percentage>', '50%'],
      ['--lq-glow', '<number>', '0'], ['--lq-s', '<number>', '1'],
      ['--lq-tx', '<length>', '0px'], ['--lq-ty', '<length>', '0px']
    ]
    for (var i = 0; i < list.length; i++) {
      try { CSS.registerProperty({ name: list[i][0], syntax: list[i][1], inherits: false, initialValue: list[i][2] }) } catch (e) {}
    }
  }

  /* ------------------------------------------------- refraction (maps) */
  /* displacement per distance into the bezel: a convex squircle surface
     y = (1-(1-u)^4)^(1/4), one refraction (n = 1.5) of a straight-down ray;
     normalised so the strongest bend (at the very rim) is 1 */
  var LUT = null
  function lut () {
    if (LUT) return LUT
    var N = 256, out = new Float32Array(N), max = 0, n = 1.5
    for (var i = 0; i < N; i++) {
      var u = Math.min(0.999, (i + 0.5) / N), a = 1 - u
      var df = Math.pow(a, 3) * Math.pow(1 - Math.pow(a, 4), -0.75)
      var th = Math.atan(df * 0.85)
      var dev = Math.tan(th - Math.asin(Math.sin(th) / n))
      out[i] = dev
      if (dev > max) max = dev
    }
    for (var j = 0; j < N; j++) out[j] /= max
    LUT = out
    return out
  }
  var LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1
  function px32 (r, g, b) { return LE ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0 }
  /* R/G = x/y displacement (128 = none), B = how much of the crisp rim shows
     (MAX composites a sharp dispersive rim over a frosted core with it).
     A ray entering the sloped bezel bends toward the centre, so every pixel
     samples the backdrop a little further inside — which also means the
     filter never reads outside the element (no dark or coloured seams) */
  function makeMap (w, h, r, bz, mag) {
    var cv = D.createElement('canvas')
    cv.width = w; cv.height = h
    var cx = cv.getContext('2d')
    if (!cx) return ''
    var img = cx.createImageData(w, h)
    var u32 = new Uint32Array(img.data.buffer)
    var NEU = px32(128, 128, 0)
    if (u32.fill) u32.fill(NEU); else for (var q = 0; q < u32.length; q++) u32[q] = NEU
    var L = lut(), hw = w / 2, hh = h / 2, ir = hw - r, jr = hh - r
    var band = Math.ceil(r + bz + 1)
    var rimW = bz * 0.42, rimE = bz * 0.86
    for (var py = 0; py < h; py++) {
      var Y = py + 0.5
      var qy = Math.abs(Y - hh) - jr
      var sy = Y < hh ? -1 : 1
      var whole = mag > 0 || py < band || py >= h - band
      var x0 = 0, x1 = w
      for (var pass = 0; pass < (whole ? 1 : 2); pass++) {
        if (!whole) { if (pass === 0) { x0 = 0; x1 = Math.min(w, Math.ceil(bz + 1)) } else { x0 = Math.max(0, Math.floor(w - bz - 1)); x1 = w } }
        for (var pxx = x0; pxx < x1; pxx++) {
          var X = pxx + 0.5
          var qx = Math.abs(X - hw) - ir
          var ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0
          var outside = (ox || oy) ? Math.sqrt(ox * ox + oy * oy) : 0
          var inside = Math.min(Math.max(qx, qy), 0)
          var t = -(outside + inside - r)
          var dx = 0, dy = 0, rim = 0
          if (t > 0 && t < bz) {
            var m = L[(t / bz * 255) | 0]
            var sx = X < hw ? -1 : 1
            var nx, ny
            if (ox > 0 || oy > 0) { var l = outside || 1; nx = ox / l * sx; ny = oy / l * sy } else if (qx > qy) { nx = sx; ny = 0 } else { nx = 0; ny = sy }
            dx = -nx * m; dy = -ny * m
            rim = t < rimW ? 1 : Math.max(0, 1 - (t - rimW) / (rimE - rimW))
          }
          if (mag > 0 && t > 0) { dx -= (X - hw) / hw * mag; dy -= (Y - hh) / hh * mag }
          if (dx || dy || rim) {
            u32[py * w + pxx] = px32(clamp(Math.round(128 + 127 * dx), 0, 255), clamp(Math.round(128 + 127 * dy), 0, 255), Math.round(255 * rim))
          }
        }
      }
    }
    cx.putImageData(img, 0, 0)
    try { return cv.toDataURL('image/png') } catch (e) { return '' }
  }

  var defs = null
  function ensureDefs () {
    if (defs && defs.isConnected) return defs
    var s = D.createElementNS(SVGNS, 'svg')
    s.setAttribute('aria-hidden', 'true')
    s.setAttribute('focusable', 'false')
    s.setAttribute('width', '0')
    s.setAttribute('height', '0')
    s.setAttribute('id', 'lq-defs')
    s.style.cssText = 'position:fixed;left:-10px;top:-10px;width:0;height:0;overflow:hidden;pointer-events:none'
    defs = D.createElementNS(SVGNS, 'defs')
    s.appendChild(defs)
    ;(D.body || root).appendChild(s)
    return defs
  }
  function sv (tag, at) {
    var e = D.createElementNS(SVGNS, tag)
    for (var k in at) if (Object.prototype.hasOwnProperty.call(at, k)) e.setAttribute(k, at[k])
    return e
  }
  var FILTERS = new Map()
  var fseq = 0
  var MAXF = 36
  /* one <filter> per (size, radius, strength, tier); identical controls share */
  function getFilter (w, h, r, bz, S, mag, max, blur) {
    var key = w + 'x' + h + 'r' + r + 'b' + bz + 's' + S + 'm' + mag + (max ? 'M' + blur : '')
    var f = FILTERS.get(key)
    if (f) { f.t = Date.now(); return f }
    var url = makeMap(w, h, r, bz, mag)
    if (!url) return null
    var id = 'lqf' + (++fseq)
    var node = sv('filter', { id: id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })
    var im = sv('feImage', { x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'm' })
    im.setAttribute('href', url)
    try { im.setAttributeNS(XLINK, 'xlink:href', url) } catch (e) {}
    node.appendChild(im)
    var maps = []
    if (!max) {
      maps.push(sv('feDisplacementMap', { in: 'SourceGraphic', in2: 'm', scale: S, xChannelSelector: 'R', yChannelSelector: 'G' }))
      node.appendChild(maps[0])
    } else {
      // At zero use the original sharp backdrop, not an empty or blurred layer.
      if (blur > 0) node.appendChild(sv('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: blur, result: 'bl' }))
      var core = sv('feDisplacementMap', { in: blur > 0 ? 'bl' : 'SourceGraphic', in2: 'm', scale: S, xChannelSelector: 'R', yChannelSelector: 'G', result: 'core' })
      node.appendChild(core); maps.push(core)
      /* the rim stays almost sharp so the bending reads, each colour bent
         by a slightly different amount (dispersion) */
      node.appendChild(sv('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 0.8, result: 'sl' }))
      var CH = [['r', 1.1, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'], ['g', 1, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'], ['b', 0.9, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0']]
      for (var i = 0; i < CH.length; i++) {
        var dm = sv('feDisplacementMap', { in: 'sl', in2: 'm', scale: S * CH[i][1], xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' + CH[i][0] })
        dm.setAttribute('data-k', CH[i][1])
        node.appendChild(dm); maps.push(dm)
        node.appendChild(sv('feColorMatrix', { in: 'd' + CH[i][0], type: 'matrix', values: CH[i][2], result: 'c' + CH[i][0] }))
      }
      node.appendChild(sv('feBlend', { in: 'cr', in2: 'cg', mode: 'screen', result: 'rg' }))
      node.appendChild(sv('feBlend', { in: 'rg', in2: 'cb', mode: 'screen', result: 'rim' }))
      node.appendChild(sv('feColorMatrix', { in: 'm', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', result: 'mask' }))
      node.appendChild(sv('feComposite', { in: 'rim', in2: 'mask', operator: 'in', result: 'rimm' }))
      node.appendChild(sv('feComposite', { in: 'rimm', in2: 'core', operator: 'over' }))
    }
    ensureDefs().appendChild(node)
    f = { id: id, node: node, maps: maps, S: S, t: Date.now(), uses: 0 }
    FILTERS.set(key, f)
    if (FILTERS.size > MAXF) gcFilters()
    return f
  }
  function gcFilters () {
    var list = []
    FILTERS.forEach(function (v, k) { if (!v.uses) list.push([v.t, k]) })
    list.sort(function (a, b) { return a[0] - b[0] })
    for (var i = 0; i < list.length && FILTERS.size > MAXF * 0.75; i++) {
      var f = FILTERS.get(list[i][1])
      if (f && f.node && f.node.parentNode) f.node.parentNode.removeChild(f.node)
      FILTERS.delete(list[i][1])
    }
  }
  function dropFilters () {
    FILTERS.forEach(function (f) { if (f.node && f.node.parentNode) f.node.parentNode.removeChild(f.node) })
    FILTERS.clear()
  }
  /* appear by lensing: the bend grows in instead of a plain fade */
  function lensIn (f, ms) {
    if (!f || !f.maps.length || reducedMotion()) return
    var t0 = 0
    var step = function (ts) {
      if (!t0) t0 = ts
      var k = clamp((ts - t0) / ms, 0, 1)
      var e = 1 - Math.pow(1 - k, 3)
      for (var i = 0; i < f.maps.length; i++) {
        var mul = +(f.maps[i].getAttribute('data-k') || 1)
        f.maps[i].setAttribute('scale', (f.S * mul * e).toFixed(2))
      }
      if (k < 1) raf(step)
    }
    raf(step)
  }

  /* --------------------------------------------------- glass hosts */
  /* kind 'c' = controls & bars (lensing from «high»), 'p' = panels (lensing
     only on «max»: they are big and sit over text) */
  var HOSTS = [
    ['.chat-ui > .chat-head', 'c'],
    ['.chat-ui > .pin-bar:not(.hidden)', 'c'],
    ['.chat-ui > .chat-search:not(.hidden)', 'c'],
    ['.chat-ui > .composer > .lq-pill', 'c'],
    ['.chat-ui > .composer > .send:not(.hidden)', 'c', 0.06],
    ['#jump-bottom', 'c', 0.06],
    ['#new-chat', 'c', 0.06],
    ['#wk-rail > .wk-rail-bg', 'c'],
    ['.v88-tb', 'c'],
    ['.lq-drop', 'c', 0.05],
    ['.date-pill.on', 'c'],
    ['#toast:not(.hidden)', 'c'],
    ['html.wk-narrow #sidebar > .side-head', 'c'],
    ['html.wk-narrow #sidebar > .fold-scroll', 'c'],
    ['#menu:not(.hidden)', 'p'],
    ['.v88-pk', 'p'],
    ['#drawer-wrap:not(.hidden) .drawer', 'p'],
    ['#emoji-panel:not(.hidden)', 'p'],
    ['#gif-panel.on', 'p'],
    ['.gm-back .gm-card', 'p'],
    ['.sec-back.on .sec-modal', 'p'],
    ['#overlay:not(.hidden) > .modal', 'p'],
    ['html:not(.wk-narrow) #sidebar', 'p'],
    ['html:not(.wk-narrow) .settings:not(.hidden)', 'p'],
    ['html:not(.wk-narrow) .info-pane:not(.hidden)', 'p']
  ]
  var REG = new Map()
  var RO = null
  var ON = false
  var TIER = 'balanced'
  function refracting () { return ON && (TIER === 'high' || TIER === 'max') }
  function radiusOf (e, w, h) {
    var cs = null
    try { cs = W.getComputedStyle(e) } catch (er) {}
    var v = cs ? cs.borderTopLeftRadius || cs.borderRadius || '0' : '0'
    var n = parseFloat(v) || 0
    if (/%/.test(v)) n = Math.min(w, h) * n / 100
    return clamp(Math.round(n), 0, Math.floor(Math.min(w, h) / 2))
  }
  function fit (e) {
    var g = REG.get(e)
    if (!g) return
    if (!refracting()) { unfit(e, g); return }
    /* panels only bend light on «max»: decide before reading any size so
       opening a sheet on «high» does not force a layout */
    if (g.kind === 'p' && TIER !== 'max') { unfit(e, g); return }
    var w = Math.round(e.offsetWidth || 0)
    var h = Math.round(e.offsetHeight || 0)
    if (w < 8 || h < 8 || w > 2400 || h > 2400) { unfit(e, g); return }
    var r = radiusOf(e, w, h)
    var key = w + 'x' + h + 'r' + r + ':' + TIER + ':' + getIntensity() + ':' + (TIER === 'max' ? getBlur() : '')
    if (g.key === key && g.f) return
    var small = Math.min(w, h)
    var bz, S
    /* the bezel is a band along the edge; the middle stays flat so the
       content under a bar is only bent near its rim, as on real glass */
    if (g.kind === 'c') { bz = clamp(Math.round(Math.max(Math.min(r, small / 2), small * 0.3) * 0.6), 6, 16); S = clamp(Math.round(small * 0.5 * getIntensity()), 10, 36) } else { bz = clamp(Math.round(Math.max(r, 16) * 0.9), 12, 26); S = clamp(Math.round(small * 0.1 * getIntensity()), 14, 48) }
    var max = TIER === 'max'
    var mag = g.mag && small <= 72 ? g.mag : 0
    var f = getFilter(w, h, r, bz, S, mag, max, Math.round((g.kind === 'p' ? 18 : 5) * getBlur() * 20) / 20)
    if (!f) { unfit(e, g); return }
    if (g.f && g.f !== f) g.f.uses = Math.max(0, g.f.uses - 1)
    if (g.f !== f) f.uses++
    var fresh = !g.f
    g.f = f; g.key = key
    e.style.setProperty('--lq-bf', 'url(#' + f.id + ')')
    e.setAttribute('data-lqf', max ? 'max' : '1')
    if (fresh && g.kind === 'p') lensIn(f, 320)
  }
  function unfit (e, g) {
    if (g && g.f) { g.f.uses = Math.max(0, g.f.uses - 1); g.f = null; g.key = '' }
    if (e.style && e.style.getPropertyValue('--lq-bf')) e.style.removeProperty('--lq-bf')
    if (e.hasAttribute && e.hasAttribute('data-lqf')) e.removeAttribute('data-lqf')
  }
  var fitQ = new Set()
  var fitT = 0
  function queueFit (e) {
    fitQ.add(e)
    if (fitT) return
    fitT = raf(function () {
      fitT = 0
      var list = Array.from ? Array.from(fitQ) : []
      fitQ.clear()
      for (var i = 0; i < list.length; i++) { try { fit(list[i]) } catch (er) {} }
    })
  }
  function scan () {
    if (!ON) return
    var seen = new Set()
    for (var i = 0; i < HOSTS.length; i++) {
      var nodes
      try { nodes = D.querySelectorAll(HOSTS[i][0]) } catch (e) { continue }
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j]
        seen.add(n)
        if (!REG.has(n)) {
          REG.set(n, { kind: HOSTS[i][1], mag: HOSTS[i][2] || 0, key: '', f: null })
          if (RO) { try { RO.observe(n) } catch (e) {} }
          if (refracting()) fit(n)
        }
      }
    }
    REG.forEach(function (g, n) {
      if (!seen.has(n) || !n.isConnected) {
        unfit(n, g)
        if (RO) { try { RO.unobserve(n) } catch (e) {} }
        REG.delete(n)
      }
    })
  }
  var scanT = 0
  function scanSoon (ms) {
    if (!ON) return
    clearTimeout(scanT)
    scanT = setTimeout(scan, ms == null ? 90 : ms)
  }
  function refitAll () { REG.forEach(function (g, n) { g.key = ''; fit(n) }) }
  function unfitAll () { REG.forEach(function (g, n) { unfit(n, g) }) }

  /* ------------------------------------------------ specular light */
  /* --lq-lx/--lq-ly: where the light comes from, in rim-offset units
     (+x lights the left edge, +y the top edge). Static by default; MAX and
     HIGH let it follow the pointer (desktop) or the phone's tilt. */
  var LIGHT = { x: 0.7, y: 1, tx: 0.7, ty: 1, run: 0, px: -1, py: -1, rest: null, last: 0, on: false }
  function lightTargets () {
    var out = []
    REG.forEach(function (g, n) { if (g.kind === 'c' || TIER === 'max') out.push(n) })
    return out
  }
  function lightPaint () {
    LIGHT.run = 0
    var k = TIER === 'max' ? 0.22 : 0.14
    LIGHT.x += (LIGHT.tx - LIGHT.x) * k
    LIGHT.y += (LIGHT.ty - LIGHT.y) * k
    var list = lightTargets()
    var vw = (W.__vw ? W.__vw() : W.innerWidth) || 1, vh = W.innerHeight || 1
    /* read every rectangle first, then write: interleaving the two would
       force a style pass per control */
    var desk = LIGHT.px >= 0 && !COARSE
    var rects = null
    if (desk) { rects = []; for (var j = 0; j < list.length; j++) rects.push(list[j].getBoundingClientRect()) }
    for (var i = 0; i < list.length; i++) {
      var n = list[i]
      var lx = LIGHT.x, ly = LIGHT.y
      if (desk) {
        /* desktop: each control is lit from the pointer's side */
        var r = rects[i]
        if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue
        var dx = (r.left + r.width / 2) - LIGHT.px
        var dy = (r.top + r.height / 2) - LIGHT.py
        var d = Math.sqrt(dx * dx + dy * dy) || 1
        var s = clamp(260 / d, 0.55, 1.25)
        lx = clamp(dx / d * s * 1.2, -1.3, 1.3)
        ly = clamp(dy / d * s * 1.2, -1.3, 1.3)
      }
      var sx = lx.toFixed(2), sy = ly.toFixed(2)
      if (n.__lqx !== sx) { n.__lqx = sx; n.style.setProperty('--lq-lx', sx) }
      if (n.__lqy !== sy) { n.__lqy = sy; n.style.setProperty('--lq-ly', sy) }
    }
    if (Math.abs(LIGHT.tx - LIGHT.x) > 0.01 || Math.abs(LIGHT.ty - LIGHT.y) > 0.01) lightKick()
  }
  function lightKick () {
    if (LIGHT.run) return
    var gap = TIER === 'max' ? 0 : 33
    var now = Date.now()
    if (gap && now - LIGHT.last < gap) { LIGHT.run = setTimeout(function () { LIGHT.run = 0; lightKick() }, gap - (now - LIGHT.last)); return }
    LIGHT.last = now
    LIGHT.run = raf(lightPaint)
  }
  function onPointerLight (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return
    LIGHT.px = e.clientX; LIGHT.py = e.clientY
    lightKick()
  }
  function onTilt (e) {
    if (e.beta == null || e.gamma == null) return
    var b = e.beta, g = e.gamma
    if (!LIGHT.rest) LIGHT.rest = { b: b, g: g, n: 0 }
    var R = LIGHT.rest
    /* follow the posture slowly so the light does not drift away */
    R.b += (b - R.b) * 0.008; R.g += (g - R.g) * 0.008
    var ang = 0
    try { ang = (W.screen && W.screen.orientation && W.screen.orientation.angle) || W.orientation || 0 } catch (er) {}
    var db = clamp((b - R.b) / 35, -1, 1), dg = clamp((g - R.g) / 35, -1, 1)
    var ax = dg, ay = db
    if (ang === 90) { ax = db; ay = -dg } else if (ang === -90 || ang === 270) { ax = -db; ay = dg } else if (ang === 180) { ax = -dg; ay = -db }
    LIGHT.tx = clamp(0.7 - ax * 1.1, -1.3, 1.3)
    LIGHT.ty = clamp(1 - ay * 1.1, -1.3, 1.3)
    lightKick()
  }
  function lightStart () {
    var want = ON && lightOn() && (TIER === 'max' || TIER === 'high') && !reducedMotion()
    if (want === LIGHT.on) return
    LIGHT.on = want
    if (want) {
      W.addEventListener('pointermove', onPointerLight, { passive: true })
      if (COARSE && W.DeviceOrientationEvent) W.addEventListener('deviceorientation', onTilt, { passive: true })
    } else {
      W.removeEventListener('pointermove', onPointerLight)
      W.removeEventListener('deviceorientation', onTilt)
      LIGHT.px = LIGHT.py = -1; LIGHT.rest = null
      LIGHT.tx = 0.7; LIGHT.ty = 1
      REG.forEach(function (g, n) { n.__lqx = n.__lqy = null; n.style.removeProperty('--lq-lx'); n.style.removeProperty('--lq-ly') })
    }
  }
  /* iOS asks before it hands out the motion sensors */
  function askMotion () {
    try {
      var DO = W.DeviceOrientationEvent
      if (DO && typeof DO.requestPermission === 'function') DO.requestPermission().then(function () { LIGHT.on = false; lightStart() }).catch(function () {})
    } catch (e) {}
  }

  /* --------------------------------------------- touch: light + gel */
  /* the glass lights up under the finger and the glow spreads; round
     controls flex toward the finger and spring back */
  var PRESS = null
  var SOLO = '.chat-ui > .composer > .send, #jump-bottom, #new-chat'
  function hostOf (t) {
    var n = t
    for (var i = 0; n && n !== D.body && i < 14; i++, n = n.parentElement) {
      if (n.classList && n.classList.contains('composer') && n.querySelector) { var p = n.querySelector(':scope > .lq-pill'); if (p) return p }
      if (REG.has(n)) return n
    }
    return null
  }
  function glow (h, to) {
    if (!h.animate || !PROP) return
    try {
      var cur = parseFloat(W.getComputedStyle(h).getPropertyValue('--lq-glow')) || 0
      if (h.__lqA) { try { h.__lqA.cancel() } catch (er) {} }
      var kf = {}
      var a = {}
      kf['--lq-glow'] = cur
      a['--lq-glow'] = to
      h.__lqA = h.animate([kf, a], { duration: to ? 140 : 640, easing: to ? 'cubic-bezier(.2,.8,.2,1)' : 'cubic-bezier(.3,0,.2,1)', fill: 'forwards' })
    } catch (e) {}
  }
  function onDown (e) {
    if (!ON || TIER === 'lite' || (e.button && e.button !== 0)) return
    var h = hostOf(e.target)
    if (!h) return
    var g = REG.get(h)
    if (!g || g.kind !== 'c') return
    var r = h.getBoundingClientRect()
    if (!r.width || !r.height) return
    var solo = h.matches && h.matches(SOLO)
    PRESS = { h: h, x: e.clientX, y: e.clientY, r: r, solo: solo, id: e.pointerId }
    h.style.setProperty('--lq-px', clamp((e.clientX - r.left) / r.width * 100, 0, 100).toFixed(1) + '%')
    h.style.setProperty('--lq-py', clamp((e.clientY - r.top) / r.height * 100, 0, 100).toFixed(1) + '%')
    h.classList.add('lq-on')
    glow(h, 1)
    if (solo && !reducedMotion()) h.classList.add('lq-gel')
  }
  function onMove (e) {
    var p = PRESS
    if (!p || e.pointerId !== p.id) return
    var r = p.r
    p.h.style.setProperty('--lq-px', clamp((e.clientX - r.left) / r.width * 100, -20, 120).toFixed(1) + '%')
    p.h.style.setProperty('--lq-py', clamp((e.clientY - r.top) / r.height * 100, -20, 120).toFixed(1) + '%')
    if (p.solo && !reducedMotion()) {
      var dx = e.clientX - p.x, dy = e.clientY - p.y
      var d = Math.sqrt(dx * dx + dy * dy) || 1
      var pull = 7 * (1 - Math.exp(-d / 40))
      p.h.style.setProperty('--lq-tx', (dx / d * pull).toFixed(2) + 'px')
      p.h.style.setProperty('--lq-ty', (dy / d * pull).toFixed(2) + 'px')
    }
  }
  function onUp () {
    var p = PRESS
    if (!p) return
    PRESS = null
    p.h.classList.remove('lq-on', 'lq-gel')
    glow(p.h, 0)
    p.h.style.removeProperty('--lq-tx')
    p.h.style.removeProperty('--lq-ty')
  }
  var pressWired = false
  function pressStart () {
    if (pressWired) return
    pressWired = true
    D.addEventListener('pointerdown', onDown, { capture: true, passive: true })
    D.addEventListener('pointermove', onMove, { capture: true, passive: true })
    D.addEventListener('pointerup', onUp, { capture: true, passive: true })
    D.addEventListener('pointercancel', onUp, { capture: true, passive: true })
  }
  function pressStop () {
    if (!pressWired) return
    pressWired = false
    onUp()
    D.removeEventListener('pointerdown', onDown, true)
    D.removeEventListener('pointermove', onMove, true)
    D.removeEventListener('pointerup', onUp, true)
    D.removeEventListener('pointercancel', onUp, true)
  }

  /* --------------------------------------------- liquid droplet tabs */
  /* the selected folder (tabs or rail) is a drop of glass that slides and
     stretches to the next one instead of jumping */
  var DROPS = []
  function dropMake (box, itemSel, onSel, axis) {
    var d = { box: box, sel: itemSel, on: onSel, axis: axis, node: null, mo: null, ro: null, at: null, t: 0 }
    var node = el('span', 'lq-drop lq-drop-' + axis)
    node.setAttribute('aria-hidden', 'true')
    box.appendChild(node)
    d.node = node
    var cs = W.getComputedStyle(box)
    if (cs.position === 'static') box.style.position = 'relative'
    d.mo = new MutationObserver(function () { dropPlace(d, true) })
    d.mo.observe(box, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true })
    /* size changes (fonts, rail width, window) move the tabs without any
       mutation; a ResizeObserver catches them so no timer has to poll */
    if (W.ResizeObserver) { d.ro = new ResizeObserver(function () { dropPlace(d, false) }); try { d.ro.observe(box) } catch (e) {} }
    DROPS.push(d)
    dropPlace(d, false)
    return d
  }
  function dropPlace (d, anim) {
    if (!d.node.isConnected) return
    var a = d.box.querySelector(d.sel + d.on)
    if (!a || !a.offsetWidth) { d.node.style.opacity = '0'; d.at = null; return }
    var x = a.offsetLeft, y = a.offsetTop, w = a.offsetWidth, h = a.offsetHeight
    if (d.axis === 'y') {
      var insetX = Math.max(4, Math.round(w * 0.08))
      var insetY = Math.max(3, Math.round(h * 0.06))
      x = a.offsetLeft + insetX
      y = a.offsetTop + insetY
      w = a.offsetWidth - (insetX * 2)
      h = a.offsetHeight - (insetY * 2)
    }
    var prev = d.at
    var same = prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h
    if (same) return
    d.at = { x: x, y: y, w: w, h: h }
    var s = d.node.style
    s.opacity = '1'
    var moving = anim && prev && !reducedMotion() && TIER !== 'lite' && (prev.x !== x || prev.y !== y)
    if (!moving) d.node.classList.add('lq-still'); else d.node.classList.remove('lq-still')
    s.width = w + 'px'; s.height = h + 'px'
    s.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
    if (moving) {
      d.node.classList.add('lq-move')
      clearTimeout(d.t)
      d.t = setTimeout(function () { d.node.classList.remove('lq-move') }, 380)
    }
    if (!moving) { void d.node.offsetWidth; d.node.classList.remove('lq-still') }
    if (REG.has(d.node)) queueFit(d.node)
  }
  function dropKill (d) {
    try { d.mo.disconnect() } catch (e) {}
    if (d.ro) { try { d.ro.disconnect() } catch (e) {} }
    if (d.node.parentNode) d.node.parentNode.removeChild(d.node)
  }
  /* place = also re-measure the drops that already exist (after a layout
     switch); the periodic tick passes false: observers keep them right and
     reading offsets there forced a layout in the middle of scrolling */
  function dropsScan (place) {
    if (!ON) return
    for (var i = DROPS.length - 1; i >= 0; i--) {
      var d = DROPS[i]
      if (!d.box.isConnected || !d.node.isConnected) { dropKill(d); DROPS.splice(i, 1) }
    }
    var want = [
      [D.querySelector('#sidebar .folders'), '.folder-tab', '.active', 'x'],
      [D.querySelector('#wk-rail .wk-rail-list'), '.wk-rail-item', '.on', 'y']
    ]
    for (var j = 0; j < want.length; j++) {
      var box = want[j][0]
      if (!box) continue
      var has = false
      for (var k = 0; k < DROPS.length; k++) if (DROPS[k].box === box) { has = true; if (place !== false) dropPlace(DROPS[k], false) }
      if (!has) dropMake(box, want[j][1], want[j][2], want[j][3])
    }
  }
  function dropsStop () {
    for (var i = 0; i < DROPS.length; i++) dropKill(DROPS[i])
    DROPS = []
  }

  /* ------------------------------------------- composer glass pill */
  function pillScan () {
    var cs = D.querySelectorAll('.chat-ui > .composer')
    for (var i = 0; i < cs.length; i++) {
      if (!cs[i].querySelector(':scope > .lq-pill')) {
        var p = el('span', 'lq-pill')
        p.setAttribute('aria-hidden', 'true')
        cs[i].appendChild(p)
      }
    }
  }
  function pillStop () {
    var ps = D.querySelectorAll('.lq-pill')
    for (var i = 0; i < ps.length; i++) ps[i].parentNode.removeChild(ps[i])
  }

  /* ------------------- phones: the list scrolls under the glass header */
  var sideRO = null
  function sideTop () {
    var sb = D.getElementById('sidebar')
    if (!sb) return
    /* the list starts where the last piece of the header ends, margin included */
    var parts = sb.querySelectorAll(':scope > .side-head, :scope > .stories-tray, :scope > .fold-scroll')
    var top = 0
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i]
      if (!p.offsetHeight) continue
      var cs = getComputedStyle(p)
      if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') continue
      top = Math.max(top, p.offsetTop + p.offsetHeight + (parseFloat(cs.marginBottom) || 0))
    }
    var v = Math.round(top) + 'px'
    if (sb.style.getPropertyValue('--lq-side-top') !== v) sb.style.setProperty('--lq-side-top', v)
  }
  /* folder tabs hide on scroll: mirror it as a class on #sidebar so the CSS
     needs no :has() on a big ancestor (that made every new bubble restyle) */
  var foldMO = null
  function foldSync () {
    var sb = D.getElementById('sidebar'), f = D.getElementById('folders')
    if (!sb) return
    var on = !!(f && f.classList.contains('folders-hidden'))
    if (sb.classList.contains('lq-fold-hid') !== on) sb.classList.toggle('lq-fold-hid', on)
  }
  function foldStart () {
    var f = D.getElementById('folders')
    if (foldMO || !f || !W.MutationObserver) { foldSync(); return }
    foldMO = new MutationObserver(foldSync)
    foldMO.observe(f, { attributes: true, attributeFilter: ['class'] })
    foldSync()
  }
  function foldStop () {
    if (foldMO) { try { foldMO.disconnect() } catch (e) {} foldMO = null }
    var sb = D.getElementById('sidebar')
    if (sb) sb.classList.remove('lq-fold-hid')
  }
  function sideStart () {
    foldStart()
    var sb = D.getElementById('sidebar')
    if (!sb || sideRO || !W.ResizeObserver) { sideTop(); return }
    sideRO = new ResizeObserver(function () { raf(sideTop) })
    var ps = sb.querySelectorAll(':scope > .side-head, :scope > .stories-tray, :scope > .fold-scroll')
    for (var i = 0; i < ps.length; i++) sideRO.observe(ps[i])
    sideRO.observe(sb)
    sideTop()
  }
  function sideStop () { foldStop(); if (sideRO) { try { sideRO.disconnect() } catch (e) {} sideRO = null } }

  /* ----------------------------------- frame guard (only in «خودکار») */
  /* if the glass makes scrolling drop frames on this device, step down one
     tier and remember it — the user never has to know */
  var FG = { on: false, n: 0, slow: 0, last: 0, t0: 0, run: 0, bad: 0 }
  function fgTick (ts) {
    FG.run = 0
    if (!FG.on) return
    if (FG.last) {
      var dt = ts - FG.last
      if (dt < 250) { FG.n++; if (dt > 34) FG.slow++ }
    }
    FG.last = ts
    if (ts - FG.t0 < 1600) { FG.run = raf(fgTick); return }
    var ratio = FG.n ? FG.slow / FG.n : 0
    FG.on = false
    if (FG.n > 30 && ratio > 0.28) {
      FG.bad++
      if (FG.bad >= 2) {
        var i = TIERS.indexOf(TIER)
        if (i > 0) { lsSet(K_CAP, TIERS[i - 1]); FG.bad = 0; apply() }
      }
    } else if (FG.n > 30) FG.bad = Math.max(0, FG.bad - 1)
  }
  function fgKick () {
    if (FG.on || chosen() !== 'auto' || TIER === 'lite' || D.hidden) return
    if (performance.now() - FG.t0 < 4000) return
    FG.on = true; FG.n = 0; FG.slow = 0; FG.last = 0; FG.t0 = performance.now()
    FG.run = raf(fgTick)
  }
  var lastScrollT = 0
  function onScrollAny () { lastScrollT = performance.now(); fgKick() }

  /* --------------------------------------------------------- switch */
  var tick = 0
  var wired = false
  function onResize () { scanSoon(120); DROPS.forEach(function (d) { dropPlace(d, false) }) }
  function onClickAny () { scanSoon(60); setTimeout(scan, 420) }
  var menuMO = null
  function watchSingletons () {
    if (menuMO) return
    menuMO = new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var t = recs[i].target
        if (t && t.classList && !t.classList.contains('hidden')) { scan(); break }
      }
      scanSoon(200)
    })
    ;['menu', 'overlay', 'drawer-wrap', 'toast', 'emoji-panel', 'jump-bottom', 'info-pane', 'settings'].forEach(function (id) {
      var n = D.getElementById(id)
      if (n) { try { menuMO.observe(n, { attributes: true, attributeFilter: ['class'] }) } catch (e) {} }
    })
    try { menuMO.observe(D.body, { childList: true }) } catch (e) {}
  }
  function start () {
    registerProps()
    if (!RO && W.ResizeObserver) RO = new ResizeObserver(function (ents) { for (var i = 0; i < ents.length; i++) queueFit(ents[i].target) })
    pillScan()
    scan()
    if (refracting()) refitAll(); else unfitAll()
    dropsScan()
    sideStart()
    watchSingletons()
    pressStart()
    lightStart()
    if (!wired) {
      wired = true
      W.addEventListener('resize', onResize, { passive: true })
      D.addEventListener('click', onClickAny, true)
      D.addEventListener('scroll', onScrollAny, { capture: true, passive: true })
      W.addEventListener('webk-changed', function () { setTimeout(function () { if (ON) { pillScan(); scan(); dropsScan(); sideStart() } }, 60) })
    }
    clearInterval(tick)
    tick = setInterval(tickRun, 2000)
  }
  /* the safety-net rescan: never while the user is scrolling (it queried
     ~30 selectors and could force a layout between two frames) and only
     when the main thread is idle */
  var tickIdle = 0
  function tickRun () {
    if (D.hidden || !ON || tickIdle) return
    if (performance.now() - lastScrollT < 700) return
    var go = function () { tickIdle = 0; if (!ON || D.hidden) return; if (performance.now() - lastScrollT < 700) return; pillScan(); scan(); dropsScan(false) }
    if (W.requestIdleCallback) tickIdle = W.requestIdleCallback(go, { timeout: 1500 })
    else tickIdle = setTimeout(go, 30)
  }
  function stop () {
    clearInterval(tick)
    unfitAll()
    REG.forEach(function (g, n) { if (RO) { try { RO.unobserve(n) } catch (e) {} } })
    REG.clear()
    dropFilters()
    dropsStop()
    pillStop()
    sideStop()
    pressStop()
    LIGHT.on = true; ON = false; lightStart()
    if (menuMO) { try { menuMO.disconnect() } catch (e) {} menuMO = null }
  }
  function emit () {
    try { W.dispatchEvent(new CustomEvent('glass-changed', { detail: { on: ON, tier: TIER } })) } catch (e) {}
  }
  function apply () {
    var on = enabled()
    var t = effTier()
    var changed = on !== ON || t !== TIER
    root.classList.toggle('lq', on)
    if (on) root.setAttribute('data-lq', t); else root.removeAttribute('data-lq')
    root.setAttribute('data-glass-tier', on ? (t === 'lite' ? 'low' : t === 'balanced' ? 'med' : 'high') : 'off')
    lsSet('lqLast', on ? t : '')
    var was = TIER
    ON = on; TIER = t
    if (on) {
      if (was !== t) { dropFilters(); REG.forEach(function (g) { g.f = null; g.key = '' }) }
      start()
    } else stop()
    if (changed) emit()
  }
  /* turning it on/off goes through WebK so the layout and the materials
     always switch together */
  function setStyle (s) {
    if (W.WebK && typeof W.WebK.apply === 'function') { try { W.WebK.apply(s); return } catch (e) {} }
    lsSet(K_STYLE, s)
    root.classList.toggle('webk', s !== 'classic')
    apply()
  }
  function on () { if (!enabled()) setStyle('glass'); else apply(); return true }
  function off () { if (enabled()) setStyle('webk'); return false }
  function toggle (v) { var want = typeof v === 'boolean' ? v : !enabled(); return want ? on() : off() }
  function setQuality (q) {
    if (q === 'auto' || TIERS.indexOf(q) >= 0) {
      if (q === 'auto') lsDel(K_Q); else lsSet(K_Q, q)
      lsDel(K_CAP)
      if ((q === 'max' || q === 'high') && IOS) askMotion()
      apply()
    }
  }
  /* old names: 'med' / 'low' */
  function tierCompat (q) { setQuality(q === 'med' ? 'balanced' : q === 'low' ? 'lite' : q) }

  /* ------------------------------------------------ settings section */
  var QOPTS = [
    ['auto', 'خودکار', 'Automatic', 'بر پایهٔ توان دستگاه انتخاب می‌شود', 'Picked for this device'],
    ['max', 'حداکثر (MAX)', 'Maximum (MAX)', 'شکست نور کامل با پراکندگی رنگ در لبه‌ها، هستهٔ مات و نور پویا — برای دستگاه‌های قوی', 'Full refraction with colour dispersion at the rim, frosted core, live light — for strong hardware'],
    ['high', 'بالا', 'High', 'شکست نور در لبه‌ها، نور پویا با نشانگر یا حرکت گوشی', 'Edge refraction, light that follows the pointer or the phone'],
    ['balanced', 'متعادل', 'Balanced', 'مات‌شدگی، لبهٔ نورانی و لمس ژله‌ای؛ بدون شکست نور', 'Blur, lit rim and gel-like touch; no refraction'],
    ['lite', 'سبک', 'Lite', 'بدون مات‌شدگی پس‌زمینه؛ برای گوشی‌های ضعیف', 'No background blur; for weak phones']
  ]
  function tierName (t) {
    for (var i = 0; i < QOPTS.length; i++) if (QOPTS[i][0] === t) return tr(QOPTS[i][1], QOPTS[i][2])
    return t
  }
  function section (box, ui) {
    if (!box) return
    var H = ui && ui.header, B = ui && ui.block, R = ui && ui.row, SW = ui && ui.sw
    box.appendChild(H ? H(tr('کیفیت لیکوئید گلس', 'Liquid Glass quality')) : el('div', 'set-head', tr('کیفیت لیکوئید گلس', 'Liquid Glass quality')))
    var blk = B ? B() : el('div', 'set-block')
    var rows = []
    QOPTS.forEach(function (o) {
      var radio = el('span', 'wk-radio')
      var row
      if (R) row = R(o[0] === 'max' ? 'fire' : o[0] === 'auto' ? 'magic' : o[0] === 'high' ? 'star' : o[0] === 'lite' ? 'leaf' : 'eye', tr(o[1], o[2]), tr(o[3], o[4]), radio, null)
      else { row = el('div', 'set-row'); row.appendChild(el('div', 'sr-main', tr(o[1], o[2]))); row.appendChild(radio) }
      row.classList.add('wk-style-row', 'lq-q-row')
      row.setAttribute('data-q', o[0])
      row.onclick = function () { setQuality(o[0]); paint() }
      rows.push(row)
      blk.appendChild(row)
    })
    var note = el('div', 'lq-note')
    blk.appendChild(note)
    box.appendChild(blk)
    var blk2 = B ? B() : el('div', 'set-block')
    var lsw = null
    if (SW) {
      lsw = SW(lightOn(), function (v) { if (v) lsDel(K_LIGHT); else lsSet(K_LIGHT, '0'); if (v && IOS) askMotion(); LIGHT.on = !v; lightStart() })
      var lr = R ? R('sun', tr('نور پویا', 'Live light'), tr('بازتاب لبه‌ها با نشانگر یا کج‌کردن گوشی جابه‌جا می‌شود (حالت بالا و حداکثر)', 'Rim highlights follow the pointer or the tilt of your phone (High and MAX)'), lsw, function () { lsw.click() }) : null
      if (lr) blk2.appendChild(lr)
    }

    var sldRow = el('div', 'set-row lq-slider-row')
    var sldHead = el('div', 'sr-main')
    var sldTitle = el('div', 'sr-title', tr('شدت شکست نور', 'Refraction strength'))
    var sldVal = el('div', 'sr-sub', Math.round(getIntensity() * 100) + '%')
    sldHead.appendChild(sldTitle)
    sldHead.appendChild(sldVal)
    var sldInp = el('input', 'lq-slider')
    sldInp.setAttribute('aria-label', tr('شدت شکست نور', 'Refraction strength'))
    sldInp.type = 'range'
    sldInp.min = '20'
    sldInp.max = '160'
    sldInp.step = '5'
    sldInp.value = String(Math.round(getIntensity() * 100))
    sldInp.style.cssText = 'width: 100%; margin-top: 8px; accent-color: var(--wk-primary, var(--accent));'
    sldInp.oninput = function () {
      var num = (parseInt(this.value, 10) || 100) / 100
      sldVal.textContent = Math.round(num * 100) + '%'
      setIntensity(num)
    }
    var sldBox = el('div', 'lq-sld-box')
    sldBox.style.cssText = 'width: 100%; display: flex; flex-direction: column; gap: 4px; padding: 6px 0;'
    sldBox.appendChild(sldHead)
    sldBox.appendChild(sldInp)
    sldRow.appendChild(sldBox)
    blk2.appendChild(sldRow)

    var blurRow = el('div', 'set-row lq-slider-row')
    var blurBox = el('div', 'lq-sld-box')
    blurBox.style.cssText = 'width:100%;display:flex;flex-direction:column;gap:4px;padding:6px 0;'
    var blurTitle = el('div', 'sr-title', tr('مات‌شدگی شیشه', 'Glass blur'))
    var blurValue = el('div', 'sr-sub', Math.round(getBlur() * 100) + '%')
    var blurInput = el('input', 'lq-slider')
    blurInput.type = 'range'; blurInput.min = '0'; blurInput.max = '160'; blurInput.step = '5'
    blurInput.value = String(Math.round(getBlur() * 100))
    blurInput.setAttribute('aria-label', tr('مات‌شدگی شیشه', 'Glass blur'))
    blurInput.style.cssText = 'width:100%;margin-top:8px;accent-color:var(--wk-primary, var(--accent));'
    blurInput.oninput = function () { var n = Number(this.value); blurValue.textContent = n + '%'; setBlur(n / 100) }
    blurBox.appendChild(blurTitle); blurBox.appendChild(blurValue); blurBox.appendChild(blurInput)
    blurRow.appendChild(blurBox); blk2.appendChild(blurRow)

    function toneSlider (fa, eng, key) {
      var row = el('div', 'set-row lq-slider-row'), wrap = el('div', 'lq-sld-box')
      wrap.style.cssText = 'width:100%;display:flex;flex-direction:column;gap:4px;padding:6px 0;'
      var title = el('div', 'sr-title', tr(fa, eng)), value = el('div', 'sr-sub', Math.round(getTone(key) * 100) + '%')
      var input = el('input', 'lq-slider'); input.type = 'range'; input.min = '50'; input.max = '150'; input.step = '5'
      input.value = String(Math.round(getTone(key) * 100)); input.setAttribute('aria-label', tr(fa, eng))
      input.style.cssText = 'width:100%;margin-top:8px;accent-color:var(--wk-primary, var(--accent));'
      input.oninput = function () { value.textContent = this.value + '%'; setTone(key, Number(this.value) / 100) }
      wrap.appendChild(title); wrap.appendChild(value); wrap.appendChild(input); row.appendChild(wrap); blk2.appendChild(row)
      return { input: input, value: value }
    }
    var satSlider = toneSlider('اشباع رنگ پس‌زمینه', 'Backdrop saturation', K_SAT)
    var brightSlider = toneSlider('روشنایی پس‌زمینه', 'Backdrop brightness', K_BRIGHT)
    var reset = el('button', 'lq-reset', tr('بازگرداندن تنظیمات شیشه', 'Reset glass adjustments'))
    reset.type = 'button'; reset.style.cssText = 'margin:12px 16px;padding:10px 14px;border:0;border-radius:12px;background:var(--accent);color:white;cursor:pointer;'
    reset.onclick = function () {
      setIntensity(1); setBlur(1); setTone(K_SAT, 1); setTone(K_BRIGHT, 1)
      sldInp.value = blurInput.value = satSlider.input.value = brightSlider.input.value = '100'
      sldVal.textContent = blurValue.textContent = satSlider.value.textContent = brightSlider.value.textContent = '100%'
    }
    blk2.appendChild(reset)
    if (blk2.children.length) box.appendChild(blk2)
    function paint () {
      var c = chosen()
      rows.forEach(function (r) { r.classList.toggle('on', r.getAttribute('data-q') === c) })
      var t = effTier()
      var msg = tr('اکنون: ', 'Now: ') + tierName(t)
      if (c === 'auto') msg += tr(' (خودکار)', ' (automatic)')
      if ((c === 'max' || c === 'high') && !REFRACT) {
        msg += tr(' — شکست نور فقط در موتور Chromium (Chrome، Edge، Samsung Internet، مرورگر اندروید) کار می‌کند؛ اینجا «متعادل» اجرا می‌شود.',
          ' — refraction needs a Chromium engine (Chrome, Edge, Samsung Internet, Android); this browser runs «Balanced».')
      } else if (c === 'auto' && !REFRACT) {
        msg += tr(' — این مرورگر شکست نور را پشتیبانی نمی‌کند.', ' — this browser cannot refract.')
      }
      note.textContent = msg
    }
    paint()
    W.addEventListener('glass-changed', function () { if (note.isConnected) paint() })
  }

  /* ---------------------------------------------------------- API */
  W.LiquidGlass = {
    v89: true,
    on: on,
    off: off,
    toggle: toggle,
    enabled: enabled,
    refresh: apply,
    sync: function () { if (ON) { pillScan(); scanSoon(30); dropsScan() } },
    tier: tierCompat,
    quality: function (q) { if (q) setQuality(q); return chosen() },
    intensity: getIntensity,
    setIntensity: setIntensity,
    blur: getBlur,
    setBlur: setBlur,
    saturation: function () { return getTone(K_SAT) },
    setSaturation: function (v) { setTone(K_SAT, v) },
    brightness: function () { return getTone(K_BRIGHT) },
    setBrightness: function (v) { setTone(K_BRIGHT, v) },
    current: function () { return ON ? TIER : 'off' },
    supports: function () { return { blur: BLUR, refraction: REFRACT, chromium: CHROMIUM, ios: IOS } },
    section: section,
    debug: function () { return { on: ON, tier: TIER, chosen: chosen(), hosts: REG.size, filters: FILTERS.size, drops: DROPS.length } }
  }

  function boot () {
    applyIntensity()
    root.style.setProperty('--lq-sat-scale', String(getTone(K_SAT)))
    root.style.setProperty('--lq-br-scale', String(getTone(K_BRIGHT)))
    root.style.setProperty('--lq-blur-scale', String(getBlur()))
    apply()
    try {
      var mqs = ['(prefers-reduced-transparency: reduce)', '(prefers-reduced-motion: reduce)']
      mqs.forEach(function (q) { var m = W.matchMedia(q); if (m && m.addEventListener) m.addEventListener('change', function () { lsDel(K_AUTO); apply() }) })
    } catch (e) {}
    D.addEventListener('visibilitychange', function () { if (!D.hidden && ON) { scanSoon(60); DROPS.forEach(function (d) { dropPlace(d, false) }) } })
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
