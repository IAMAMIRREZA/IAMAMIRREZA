/* =====================================================================
   stickercut.js — v14.0.88
   «ساخت برچسب از عکس»: سوژهٔ عکس روی همین دستگاه جدا می‌شود (بدون
   فرستادن عکس به هیچ سرویسی) و یک برچسب ۵۱۲×۵۱۲ با پس‌زمینهٔ شفاف و
   حاشیهٔ سفید ساخته می‌شود؛ بعد ارسال یا به یکی از بسته‌ها اضافه می‌شود.

   برش هوشمند: MediaPipe Tasks Vision (Apache-2.0) + مدل
   «magic_touch» (InteractiveSegmenter) از public/vendor/mediapipe/.
   این ماژول فقط وقتی بارگیری می‌شود که کاربر واقعاً برچسب بسازد
   (V88.stickerMaker → need('stickercut.js')). اگر موتور بارگیری نشود
   (مرورگر خیلی قدیمی، قطع اتصال) حالت «کل عکس» همچنان کار می‌کند.

   API:  StickerCut.open({ file, packId?, packTitle?, onAdded?, onSent? })
   ===================================================================== */
(function () {
  'use strict'
  var W = window
  var D = document
  if (W.StickerCut) return

  var SCRIPT_URL = (D.currentScript && D.currentScript.src) || location.href
  var MP = new URL('vendor/mediapipe/', SCRIPT_URL).href
  var MPV = '?v=0.10.14'
  var SIZE = 512
  var EXP = { wasm: 9.4e6, model: 6.23e6 }
  var QUICK = ['😀', '😂', '😍', '😎', '🥳', '😘', '🤔', '😢', '😡', '😴', '👍', '👏', '🙏', '❤️', '🔥', '🎉', '💯', '⭐']

  function en () { try { return !!(W.I18N && I18N.lang && I18N.lang() === 'en') } catch (e) { return false } }
  function T (fa, e) { return en() ? e : fa }
  function el (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
  function ic (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 20) : '' }
  function say (t) { try { if (typeof W.toast === 'function') W.toast(t) } catch (e) {} }
  function N (n) { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) }
  function lowFx () { try { return !!(W.V88 && V88.lowFx && V88.lowFx()) } catch (e) { return false } }
  function canvas (w, h) { var c = D.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c }
  function ctx2d (c) { return c.getContext('2d', { willReadFrequently: false }) }

  /* ------------------------------------------------------ engine loading */
  var SEG = null
  var PROG = { w: 0, m: 0, cb: null }
  function report () {
    if (!PROG.cb) return
    var p = (PROG.w + PROG.m) / (EXP.wasm + EXP.model)
    try { PROG.cb(Math.max(0, Math.min(0.99, p))) } catch (e) {}
  }
  function dynImport (u) {
    /* kept out of the parser so very old engines can still load this file */
    return (new Function('u', 'return import(u)'))(u) // eslint-disable-line no-new-func
  }
  function fetchBytes (url, onBytes) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status)
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (b) { onBytes(b.byteLength); return new Uint8Array(b) })
      var rd = r.body.getReader()
      var chunks = []
      var got = 0
      var pump = function () {
        return rd.read().then(function (x) {
          if (x.done) return
          chunks.push(x.value)
          got += x.value.length
          onBytes(got)
          return pump()
        })
      }
      return pump().then(function () {
        var out = new Uint8Array(got)
        var o = 0
        for (var i = 0; i < chunks.length; i++) { out.set(chunks[i], o); o += chunks[i].length }
        return out
      })
    })
  }
  function engine () {
    if (SEG) return SEG
    if (typeof WebAssembly !== 'object') return Promise.reject(new Error('wasm'))
    SEG = dynImport(MP + 'vision_bundle.mjs' + MPV).then(function (mod) {
      var FR = mod.FilesetResolver
      return Promise.resolve(FR.isSimdSupported ? FR.isSimdSupported() : true).then(function (simd) {
        var name = simd ? 'vision_wasm_internal' : 'vision_wasm_nosimd_internal'
        return Promise.all([
          fetchBytes(MP + 'wasm/' + name + '.wasm' + MPV, function (n) { PROG.w = n; report() }),
          fetchBytes(MP + 'magic_touch.tflite' + MPV, function (n) { PROG.m = n; report() })
        ]).then(function (res) {
          var wasmUrl = URL.createObjectURL(new Blob([res[0]], { type: 'application/wasm' }))
          var fileset = { wasmLoaderPath: MP + 'wasm/' + name + '.js' + MPV, wasmBinaryPath: wasmUrl }
          return mod.InteractiveSegmenter.createFromOptions(fileset, {
            baseOptions: { modelAssetBuffer: res[1], delegate: 'CPU' },
            outputCategoryMask: false,
            outputConfidenceMasks: true
          }).then(function (seg) {
            setTimeout(function () { URL.revokeObjectURL(wasmUrl) }, 1000)
            return seg
          }, function (e) { URL.revokeObjectURL(wasmUrl); throw e })
        })
      })
    })
    SEG.catch(function () { SEG = null })
    return SEG
  }

  /* --------------------------------------------------------- image work */
  function loadImage (file) {
    return new Promise(function (resolve, reject) {
      var u = URL.createObjectURL(file)
      var im = new Image()
      im.decoding = 'async'
      im.onload = function () { URL.revokeObjectURL(u); resolve(im) }
      im.onerror = function () { URL.revokeObjectURL(u); reject(new Error(T('این عکس باز نشد؛ قالب آن پشتیبانی نمی‌شود', 'This photo could not be opened (unsupported format)'))) }
      im.src = u
    })
  }
  function baseCanvas (im, max) {
    var w = im.naturalWidth || im.width
    var h = im.naturalHeight || im.height
    var r = Math.min(1, max / Math.max(w, h))
    var c = canvas(w * r, h * r)
    var x = ctx2d(c)
    x.imageSmoothingQuality = 'high'
    x.drawImage(im, 0, 0, c.width, c.height)
    return c
  }
  function segment (seg, base, px, py) {
    return new Promise(function (resolve, reject) {
      try {
        seg.segment(base, { keypoint: { x: px, y: py } }, function (out) {
          try {
            var m = out && out.confidenceMasks && out.confidenceMasks[0]
            if (!m) { resolve(null); return }
            resolve({ w: m.width, h: m.height, f: new Float32Array(m.getAsFloat32Array()) })
          } catch (e) { reject(e) }
        })
      } catch (e) { reject(e) }
    })
  }
  /* confidence → a soft alpha matte + the bounding box of the subject */
  function matte (mask) {
    var c = canvas(mask.w, mask.h)
    var x = ctx2d(c)
    var id = x.createImageData(mask.w, mask.h)
    var d = id.data
    var f = mask.f
    var minX = mask.w, minY = mask.h, maxX = -1, maxY = -1
    var area = 0
    for (var y = 0; y < mask.h; y++) {
      for (var xx = 0; xx < mask.w; xx++) {
        var i = y * mask.w + xx
        var v = f[i]
        var a = v <= 0.3 ? 0 : v >= 0.7 ? 1 : (function (t) { return t * t * (3 - 2 * t) })((v - 0.3) / 0.4)
        var o = i * 4
        d[o] = d[o + 1] = d[o + 2] = 255
        d[o + 3] = Math.round(a * 255)
        if (a > 0.5) {
          area++
          if (xx < minX) minX = xx
          if (xx > maxX) maxX = xx
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    x.putImageData(id, 0, 0)
    if (maxX < 0 || area < mask.w * mask.h * 0.002) return null
    return { c: c, box: { x: minX / mask.w, y: minY / mask.h, w: (maxX - minX + 1) / mask.w, h: (maxY - minY + 1) / mask.h } }
  }
  /* the photo with the matte applied, at the photo's own size */
  function cutout (base, mt) {
    var c = canvas(base.width, base.height)
    var x = ctx2d(c)
    x.drawImage(base, 0, 0)
    x.globalCompositeOperation = 'destination-in'
    x.imageSmoothingQuality = 'high'
    try { x.filter = 'blur(' + Math.max(0.6, base.width / 900).toFixed(2) + 'px)' } catch (e) {}
    x.drawImage(mt.c, 0, 0, c.width, c.height)
    try { x.filter = 'none' } catch (e) {}
    x.globalCompositeOperation = 'source-over'
    return c
  }
  function tinted (src, color) {
    var c = canvas(src.width, src.height)
    var x = ctx2d(c)
    x.drawImage(src, 0, 0)
    x.globalCompositeOperation = 'source-in'
    x.fillStyle = color
    x.fillRect(0, 0, c.width, c.height)
    return c
  }
  /* a white rim around any alpha shape: stamp the silhouette in a ring */
  function rim (src, r) {
    var pad = Math.ceil(r) + 2
    var c = canvas(src.width + pad * 2, src.height + pad * 2)
    var x = ctx2d(c)
    var sil = tinted(src, '#fff')
    var steps = r > 10 ? 32 : 20
    for (var k = 0; k < steps; k++) {
      var t = (k / steps) * Math.PI * 2
      x.drawImage(sil, pad + Math.cos(t) * r, pad + Math.sin(t) * r)
      x.drawImage(sil, pad + Math.cos(t) * r * 0.55, pad + Math.sin(t) * r * 0.55)
    }
    x.drawImage(sil, pad, pad)
    return { c: c, pad: pad }
  }
  function roundRect (x, l, t, w, h, r) {
    x.beginPath()
    if (x.roundRect) { x.roundRect(l, t, w, h, r); return }
    x.moveTo(l + r, t)
    x.arcTo(l + w, t, l + w, t + h, r)
    x.arcTo(l + w, t + h, l, t + h, r)
    x.arcTo(l, t + h, l, t, r)
    x.arcTo(l, t, l + w, t, r)
    x.closePath()
  }

  /* the final 512×512 sticker (also used for the live preview) */
  function region (st) {
    var b = st.cut.box
    var bw = st.base.width
    var bh = st.base.height
    var m = 0.015
    var x0 = Math.max(0, (b.x - m) * bw)
    var y0 = Math.max(0, (b.y - m) * bh)
    var x1 = Math.min(bw, (b.x + b.w + m) * bw)
    var y1 = Math.min(bh, (b.y + b.h + m) * bh)
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
  }
  function rimRatio () { return 0.03 }
  function compose (st, size) {
    var out = canvas(size, size)
    var x = ctx2d(out)
    x.imageSmoothingQuality = 'high'
    var ol = !!st.outline
    var r = size * rimRatio()
    var pad, s, w, h, ox, oy
    if (st.mode === 'cut' && st.cut && st.cutC) {
      var g = region(st)
      pad = size * (ol ? 0.075 : 0.03)
      s = (size - pad * 2) / Math.max(g.w, g.h)
      w = g.w * s
      h = g.h * s
      ox = (size - w) / 2
      oy = (size - h) / 2
      var sub = canvas(w, h)
      var sx = ctx2d(sub)
      sx.imageSmoothingQuality = 'high'
      sx.drawImage(st.cutC, g.x, g.y, g.w, g.h, 0, 0, sub.width, sub.height)
      x.save()
      x.shadowColor = 'rgba(0,0,0,.26)'
      x.shadowBlur = size * 0.024
      x.shadowOffsetY = size * 0.006
      if (ol) { var R = rim(sub, r); x.drawImage(R.c, ox - R.pad, oy - R.pad) } else x.drawImage(sub, ox, oy)
      x.restore()
      x.drawImage(sub, ox, oy)
      return out
    }
    var iw = st.base.width
    var ih = st.base.height
    pad = size * (ol ? 0.07 : 0.025)
    s = (size - pad * 2) / Math.max(iw, ih)
    w = iw * s
    h = ih * s
    ox = (size - w) / 2
    oy = (size - h) / 2
    var rad = Math.min(w, h) * 0.12
    x.save()
    x.shadowColor = 'rgba(0,0,0,.26)'
    x.shadowBlur = size * 0.024
    x.shadowOffsetY = size * 0.006
    x.fillStyle = ol ? '#fff' : 'rgba(0,0,0,0.001)'
    if (ol) roundRect(x, ox - r, oy - r, w + r * 2, h + r * 2, rad + r)
    else roundRect(x, ox, oy, w, h, rad)
    x.fill()
    x.restore()
    x.save()
    roundRect(x, ox, oy, w, h, rad)
    x.clip()
    x.drawImage(st.base, ox, oy, w, h)
    x.restore()
    return out
  }
  /* what the stage shows on top of the photo, in photo coordinates */
  function overlay (st) {
    var c = canvas(st.base.width, st.base.height)
    var x = ctx2d(c)
    if (st.outline) {
      var g = region(st)
      var s = (SIZE - SIZE * 0.075 * 2) / Math.max(g.w, g.h)
      var R = rim(st.cutC, (SIZE * rimRatio()) / s)
      x.drawImage(R.c, -R.pad, -R.pad)
    }
    x.drawImage(st.cutC, 0, 0)
    return c
  }
  function maskUrl (src) {
    var r = Math.min(1, 420 / Math.max(src.width, src.height))
    var c = canvas(src.width * r, src.height * r)
    ctx2d(c).drawImage(src, 0, 0, c.width, c.height)
    try { return c.toDataURL('image/png') } catch (e) { return '' }
  }
  function toBlob (c) {
    return new Promise(function (resolve, reject) {
      try {
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error(T('ساخت تصویر ناموفق بود', 'Could not create the image'))) }, 'image/png')
      } catch (e) { reject(e) }
    })
  }

  /* ------------------------------------------------------------ the UI */
  var CUR = null
  function editable (pk) { return pk && (pk.canEdit !== undefined ? !!pk.canEdit : !!pk.mine) }
  function appS () { try { return typeof S !== 'undefined' ? S : W.S } catch (e) { return W.S } } // eslint-disable-line no-undef
  function activeChat () {
    try {
      var s = appS()
      if (!s || !s.active) return null
      var c = s.chats && s.chats.get ? s.chats.get(s.active) : null
      if (c && c.type === 'channel' && c.role !== 'owner' && c.role !== 'admin' && !c.canPost) return null
      return c || { id: s.active }
    } catch (e) { return null }
  }

  function open (opts) {
    opts = opts || {}
    if (!opts.file) return Promise.resolve(null)
    if (CUR) CUR.close(true)
    var st = {
      opts: opts, mode: 'cut', outline: true, emoji: QUICK[0], base: null, cut: null, cutC: null,
      eng: 'loading', seg: null, busy: false, pending: null, lastPt: { x: 0.5, y: 0.5 }, n: 0, done: false
    }
    var ov = el('div', 'sc-ov')
    var box = el('div', 'sc-box')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    ov.appendChild(box)

    var head = el('div', 'sc-head')
    var x = el('button', 'sc-x')
    x.type = 'button'
    x.innerHTML = ic('close', 22)
    x.setAttribute('aria-label', T('بستن', 'Close'))
    var ttl = el('div', 'sc-title', T('برچسب از عکس', 'Sticker from photo'))
    var sub = el('div', 'sc-subt', opts.packTitle ? T('برای بستهٔ «' + opts.packTitle + '»', 'For “' + opts.packTitle + '”') : T('برش روی همین دستگاه انجام می‌شود', 'The cut-out happens on this device'))
    var tw = el('div', 'sc-tw')
    tw.append(ttl, sub)
    head.append(x, tw)

    var stage = el('div', 'sc-stage')
    var frame = el('div', 'sc-frame')
    var photo = el('canvas', 'sc-photo')
    var cutv = el('canvas', 'sc-cutv')
    var sweep = el('div', 'sc-sweep')
    var tap = el('div', 'sc-tap')
    frame.append(photo, cutv, sweep, tap)
    var hint = el('div', 'sc-hint')
    var hIc = el('span', 'sc-hic')
    var hTx = el('span', 'sc-htx')
    hint.append(hIc, hTx)
    stage.append(frame, hint)

    var tools = el('div', 'sc-tools')
    var seg = el('div', 'sc-seg')
    var pill = el('span', 'sc-seg-pill')
    var bCut = el('button', 'sc-mode on')
    bCut.type = 'button'
    bCut.innerHTML = ic('sparkles', 18) + '<span>' + T('برش هوشمند', 'Smart cut') + '</span>'
    var bWhole = el('button', 'sc-mode')
    bWhole.type = 'button'
    bWhole.innerHTML = ic('image', 18) + '<span>' + T('کل عکس', 'Whole photo') + '</span>'
    seg.append(pill, bCut, bWhole)
    var bOl = el('button', 'sc-chip on')
    bOl.type = 'button'
    bOl.innerHTML = ic('outline', 18) + '<span>' + T('حاشیهٔ سفید', 'White outline') + '</span>'
    tools.append(seg, bOl)

    var emo = el('div', 'sc-emo')
    emo.setAttribute('role', 'listbox')
    emo.setAttribute('aria-label', T('ایموجیِ برچسب', 'Sticker emoji'))
    var emoLab = el('div', 'sc-lab', T('ایموجیِ این برچسب', 'Emoji for this sticker'))
    QUICK.forEach(function (e, i) {
      var b = el('button', 'sc-e' + (i === 0 ? ' on' : ''), e)
      b.type = 'button'
      b.style.setProperty('--i', i)
      b.onclick = function () {
        st.emoji = e
        var all = emo.querySelectorAll('.sc-e')
        for (var k = 0; k < all.length; k++) all[k].classList.toggle('on', all[k] === b)
      }
      emo.appendChild(b)
    })

    var acts = el('div', 'sc-acts')
    var chat = activeChat()
    var bAdd = el('button', 'sc-btn' + (chat && !opts.packId ? '' : ' primary'))
    bAdd.type = 'button'
    bAdd.innerHTML = ic('bookmark', 18) + '<span>' + (opts.packId ? T('افزودن به بسته', 'Add to pack') : T('افزودن به برچسب‌ها', 'Add to stickers')) + '</span>'
    acts.appendChild(bAdd)
    var bSend = null
    if (chat && !opts.packId) {
      bSend = el('button', 'sc-btn primary')
      bSend.type = 'button'
      bSend.innerHTML = ic('send', 18) + '<span>' + T('ارسال', 'Send') + '</span>'
      acts.appendChild(bSend)
    }
    var packs = el('div', 'sc-packs')
    box.append(head, stage, tools, emoLab, emo, acts, packs)
    D.body.appendChild(ov)
    requestAnimationFrame(function () { ov.classList.add('in') })

    /* ---------- layout ---------- */
    function fit () {
      if (!st.base) return
      var r = stage.getBoundingClientRect()
      var aw = Math.max(40, r.width - 24)
      var ah = Math.max(40, r.height - 24)
      var s = Math.min(aw / st.base.width, ah / st.base.height)
      frame.style.width = Math.round(st.base.width * s) + 'px'
      frame.style.height = Math.round(st.base.height * s) + 'px'
    }
    function setHint (txt, kind, prog) {
      hint.className = 'sc-hint' + (kind ? ' ' + kind : '') + (txt ? ' show' : '')
      hTx.textContent = txt || ''
      if (kind === 'load') {
        hIc.innerHTML = ''
        hIc.style.setProperty('--p', String(prog || 0))
      } else hIc.innerHTML = kind === 'tap' ? ic('target', 16) : kind === 'warn' ? ic('info', 16) : ic('sparkles', 16)
    }
    function paintMode () {
      bCut.classList.toggle('on', st.mode === 'cut')
      bWhole.classList.toggle('on', st.mode === 'whole')
      seg.classList.toggle('alt', st.mode === 'whole')
      bOl.classList.toggle('on', !!st.outline)
      frame.classList.toggle('whole', st.mode === 'whole')
      frame.classList.toggle('ol', !!st.outline)
      frame.classList.toggle('cut', st.mode === 'cut' && !!st.cut)
      bCut.disabled = st.eng === 'failed'
    }
    function drawOverlay (reveal) {
      if (!st.cut) return
      var o = overlay(st)
      cutv.width = o.width
      cutv.height = o.height
      ctx2d(cutv).drawImage(o, 0, 0)
      if (reveal && !lowFx()) {
        var u = maskUrl(st.cutC)
        if (u) {
          sweep.style.webkitMaskImage = 'url(' + u + ')'
          sweep.style.maskImage = 'url(' + u + ')'
        }
        cutv.classList.remove('reveal')
        sweep.classList.remove('run')
        void cutv.offsetWidth
        cutv.classList.add('reveal')
        sweep.classList.add('run')
      }
    }
    function pct (p) { return N(Math.round(p * 100)) + (typeof W.pctSign === 'function' ? W.pctSign() : '%') }
    function loadingHint (p) { setHint(T('آماده‌سازی برش هوشمند… ', 'Preparing smart cut… ') + pct(p || 0), 'load', p || 0) }
    function ring (px, py) {
      tap.style.left = (px * 100).toFixed(2) + '%'
      tap.style.top = (py * 100).toFixed(2) + '%'
      tap.classList.remove('go')
      void tap.offsetWidth
      tap.classList.add('go')
    }
    function flash (msg) {
      setHint(msg || T('کار انجام نشد', 'Something went wrong'), 'warn')
      box.classList.remove('shake')
      void box.offsetWidth
      box.classList.add('shake')
    }

    /* ---------- cut-out ---------- */
    function runCut (px, py, auto) {
      if (!st.seg || !st.base || st.done) return
      st.lastPt = { x: px, y: py }
      var my = ++st.n
      frame.classList.add('busy')
      setHint(T('در حال جدا کردن سوژه…', 'Finding the subject…'), 'work')
      new Promise(function (r) { requestAnimationFrame(function () { setTimeout(r, 30) }) }).then(function () {
        if (my !== st.n || st.done) return null
        return segment(st.seg, st.base, px, py)
      }).then(function (mask) {
        if (my !== st.n || st.done) return
        frame.classList.remove('busy')
        var mt = mask && matte(mask)
        if (!mt) {
          if (auto && !st.cut) setHint(T('روی سوژه بزنید تا جدا شود', 'Tap the subject to cut it out'), 'tap')
          else setHint(T('این‌جا سوژه‌ای پیدا نشد؛ جای دیگری را لمس کنید', 'Nothing found there — tap somewhere else'), 'warn')
          return
        }
        st.cut = mt
        st.cutC = cutout(st.base, mt)
        st.up = null
        st.mode = 'cut'
        paintMode()
        drawOverlay(true)
        setHint(T('سوژهٔ دیگری می‌خواهید؟ روی آن بزنید', 'Want another subject? Tap it'), 'tap')
      }).catch(function () {
        if (st.done) return
        frame.classList.remove('busy')
        flash(T('برش انجام نشد؛ دوباره لمس کنید یا «کل عکس» را بزنید', 'The cut-out failed — tap again or pick “Whole photo”'))
      })
    }
    function startEngine () {
      PROG.cb = function (p) { if (st.eng === 'loading' && !st.done) loadingHint(p) }
      engine().then(function (seg) {
        if (st.done) return
        st.seg = seg
        st.eng = 'ready'
        PROG.cb = null
        paintMode()
        var pt = st.pending || st.lastPt
        var user = !!st.pending
        st.pending = null
        if (st.mode === 'cut') runCut(pt.x, pt.y, !user)
        else setHint('', '')
      }, function () {
        if (st.done) return
        st.eng = 'failed'
        PROG.cb = null
        st.mode = 'whole'
        paintMode()
        setHint(T('برش هوشمند روی این دستگاه در دسترس نیست؛ کل عکس برچسب می‌شود', 'Smart cut is not available here — the whole photo will be used'), 'warn')
      })
    }

    /* ---------- input ---------- */
    var down = null
    frame.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY } })
    frame.addEventListener('pointercancel', function () { down = null })
    frame.addEventListener('pointerup', function (e) {
      if (!down || !st.base || st.busy) return
      var moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 12
      down = null
      if (moved) return
      var r = frame.getBoundingClientRect()
      var px = (e.clientX - r.left) / r.width
      var py = (e.clientY - r.top) / r.height
      if (!(px >= 0 && py >= 0 && px <= 1 && py <= 1)) return
      if (st.eng === 'failed') { flash(T('برش هوشمند در دسترس نیست', 'Smart cut is not available')); return }
      ring(px, py)
      st.mode = 'cut'
      paintMode()
      if (st.eng !== 'ready') { st.pending = { x: px, y: py }; return }
      runCut(px, py, false)
    })
    bCut.onclick = function () {
      if (st.eng === 'failed' || st.busy) return
      st.mode = 'cut'
      paintMode()
      if (st.cut) { drawOverlay(false); setHint(T('سوژهٔ دیگری می‌خواهید؟ روی آن بزنید', 'Want another subject? Tap it'), 'tap') } else if (st.eng === 'ready') runCut(st.lastPt.x, st.lastPt.y, true)
      else loadingHint(0)
    }
    bWhole.onclick = function () {
      if (st.busy) return
      st.mode = 'whole'
      st.n++
      frame.classList.remove('busy')
      paintMode()
      setHint(T('کل عکس با گوشه‌های گرد برچسب می‌شود', 'The whole photo becomes a rounded sticker'), 'tap')
    }
    bOl.onclick = function () {
      if (st.busy) return
      st.outline = !st.outline
      paintMode()
      if (st.mode === 'cut' && st.cut) drawOverlay(false)
    }

    /* ---------- result ---------- */
    function busy (on, b, label) {
      st.busy = !!on
      box.classList.toggle('busy', !!on)
      bAdd.disabled = !!on
      if (bSend) bSend.disabled = !!on
      if (!b) return
      if (on) { b.__h = b.innerHTML; b.innerHTML = '<i class="sc-spin"></i><span>' + label + '</span>' } else if (b.__h) { b.innerHTML = b.__h; b.__h = '' }
    }
    function product () {
      if (st.mode === 'cut' && !st.cut) {
        if (st.eng === 'loading') return Promise.reject(new Error(T('برش هوشمند هنوز آماده نیست؛ کمی صبر کنید یا «کل عکس» را بزنید', 'Smart cut is still loading — wait or pick “Whole photo”')))
        return Promise.reject(new Error(T('اول روی سوژه بزنید', 'Tap the subject first')))
      }
      var sig = st.mode + '|' + (st.outline ? 1 : 0) + '|' + st.n
      if (st.up && st.upSig === sig) return Promise.resolve(st.up)
      if (typeof W.uploadFile !== 'function') return Promise.reject(new Error(T('بارگذاری در دسترس نیست', 'Upload is not available')))
      return toBlob(compose(st, SIZE)).then(function (blob) { return W.uploadFile(blob, 'sticker.png') }).then(function (up) {
        if (!up || !up.url) throw new Error(T('بارگذاری ناموفق بود', 'Upload failed'))
        st.up = up
        st.upSig = sig
        return up
      })
    }
    if (bSend) {
      bSend.onclick = function () {
        if (st.busy) return
        busy(true, bSend, T('در حال ارسال…', 'Sending…'))
        product().then(function (up) {
          var item = { url: up.url, emoji: st.emoji }
          if (W.STICKERS7 && typeof STICKERS7.send === 'function') return STICKERS7.send(item, '')
          return W.sendMessage({ text: '', media: { url: up.url, kind: 'sticker', name: st.emoji, size: 0, emoji: st.emoji, packId: '' } })
        }).then(function () {
          busy(false, bSend)
          close()
          if (typeof opts.onSent === 'function') { try { opts.onSent() } catch (e) {} }
        }, function (e) { busy(false, bSend); flash(e && e.message) })
      }
    }
    function addTo (pk) {
      if (st.busy) return
      busy(true, bAdd, T('در حال افزودن…', 'Adding…'))
      var pp = pk.id ? Promise.resolve(pk) : W.api('stickers/pack', { title: pk.title, slug: '', public: false }).then(function (d) { return d.pack })
      Promise.all([product(), pp]).then(function (r) {
        var up = r[0]
        var pack = r[1]
        return W.api('stickers/add', { packId: pack.id, url: up.url, emoji: st.emoji }).then(function (d) { return (d && d.pack) || pack })
      }).then(function (pack) {
        try { if (W.STICKERS7 && STICKERS7.load) STICKERS7.load(true) } catch (e) {}
        busy(false, bAdd)
        close()
        say(T('به بستهٔ «' + (pack.title || '') + '» اضافه شد', 'Added to “' + (pack.title || '') + '”'))
        if (typeof opts.onAdded === 'function') { try { opts.onAdded(pack) } catch (e) {} }
      }, function (e) { busy(false, bAdd); hidePacks(); flash(e && e.message) })
    }
    function hidePacks () { box.classList.remove('packs-on') }
    function showPacks () {
      packs.innerHTML = ''
      var hd = el('div', 'sc-pk-head')
      var back = el('button', 'sc-x sc-pk-back')
      back.type = 'button'
      back.innerHTML = ic('back', 20)
      back.setAttribute('aria-label', T('بازگشت', 'Back'))
      back.onclick = hidePacks
      hd.append(back, el('div', 'sc-pk-t', T('افزودن به کدام بسته؟', 'Add to which pack?')))
      var list = el('div', 'sc-pk-list')
      list.appendChild(el('div', 'sc-pk-load', T('در حال بارگذاری…', 'Loading…')))
      packs.append(hd, list)
      box.classList.add('packs-on')
      var mine = T('برچسب‌های من', 'My stickers')
      var src = (W.STICKERS7 && STICKERS7.load) ? STICKERS7.load(true) : W.api('stickers')
      Promise.resolve(src).then(function (r) {
        var arr = ((r && r.packs) || []).filter(editable)
        list.innerHTML = ''
        var i = 0
        var row = function (th, name, sub, fn) {
          var b = el('button', 'sc-pk')
          b.type = 'button'
          b.style.setProperty('--i', i++)
          var tx = el('span', 'sc-pk-tx')
          tx.append(el('span', 'sc-pk-n', name), el('span', 'sc-pk-c', sub))
          b.append(th, tx)
          b.onclick = fn
          list.appendChild(b)
          return b
        }
        arr.forEach(function (pk) {
          var th = el('span', 'sc-pk-th')
          if (pk.icon) { var im = new Image(); im.alt = ''; im.src = typeof W.abs === 'function' ? W.abs(pk.icon) : pk.icon; th.appendChild(im) } else th.innerHTML = ic('sticker', 20)
          var n = pk.count != null ? pk.count : (pk.items || []).length
          row(th, pk.title, en() ? n + ' stickers' : N(n) + ' برچسب', function () { addTo(pk) })
        })
        if (!arr.some(function (pk) { return pk.title === mine })) {
          var th2 = el('span', 'sc-pk-th sc-pk-plus')
          th2.innerHTML = ic('plus', 22)
          row(th2, T('بستهٔ تازه: «' + mine + '»', 'New pack: “' + mine + '”'), T('فقط برای خودتان؛ بعداً می‌توانید عمومی‌اش کنید', 'Private to you; you can share it later'), function () { addTo({ id: '', title: mine }) }).classList.add('sc-pk-new')
        }
      }).catch(function (e) { list.innerHTML = ''; list.appendChild(el('div', 'sc-pk-load', (e && e.message) || T('بارگذاری نشد', 'Could not load'))) })
    }
    bAdd.onclick = function () {
      if (st.busy) return
      if (st.mode === 'cut' && !st.cut) { product().catch(function (e) { flash(e.message) }); return }
      if (opts.packId) addTo({ id: opts.packId, title: opts.packTitle || '' })
      else showPacks()
    }

    /* ---------- open / close ---------- */
    function onKey (e) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (box.classList.contains('packs-on')) hidePacks()
      else if (!st.busy) close()
    }
    function close (now) {
      if (st.done) return
      st.done = true
      PROG.cb = null
      if (CUR && CUR.st === st) CUR = null
      W.removeEventListener('resize', fit)
      D.removeEventListener('keydown', onKey, true)
      if (now || lowFx()) { ov.remove(); return }
      ov.classList.add('out')
      setTimeout(function () { ov.remove() }, 260)
    }
    x.onclick = function () { if (!st.busy) close() }
    ov.addEventListener('mousedown', function (e) { if (e.target === ov && !st.busy) close() })
    box.addEventListener('click', function (e) { if (e.target === box && box.classList.contains('packs-on') && !st.busy) hidePacks() })
    W.addEventListener('resize', fit)
    D.addEventListener('keydown', onKey, true)
    CUR = { st: st, close: close }

    setHint(T('در حال باز کردن عکس…', 'Opening the photo…'), 'work')
    return loadImage(opts.file).then(function (im) {
      if (st.done) return null
      st.base = baseCanvas(im, 1024)
      photo.width = st.base.width
      photo.height = st.base.height
      ctx2d(photo).drawImage(st.base, 0, 0)
      fit()
      requestAnimationFrame(function () { fit(); frame.classList.add('ready') })
      paintMode()
      loadingHint(0)
      startEngine()
      return CUR
    }, function (e) { say(e.message); close(true); return null })
  }

  W.StickerCut = { open: open, engine: engine, compose: compose }
})()
