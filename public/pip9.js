/*
 * Picture in picture for video.
 *
 * Two paths are offered. When the browser exposes the native document
 * picture-in-picture API the video is handed to the operating system, which
 * keeps it visible above every other window. Otherwise a small draggable
 * player is pinned inside the page and snapped to the nearest corner, which
 * keeps the behaviour available on browsers without native support.
 *
 * Media that belongs to a secret chat, or that was sent as a one-time photo
 * or video, is refused: a floating window outlives the guards that hide such
 * media, and the system draws its own thumbnail of it.
 */
(function () {
  'use strict'

  var W = window
  var D = document
  var KEY = 'pip-spot'
  var SIZES = [220, 300, 400]

  var box = null
  var vid = null
  var host = null
  var size = 1
  var back = null

  function T (s) { return typeof W.tr === 'function' ? W.tr(s) : s }
  function ico (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 18) : '' }

  function clock (t) {
    t = Math.max(0, Math.floor(Number(t) || 0))
    var m = Math.floor(t / 60)
    var s = t % 60
    var out = m + ':' + (s < 10 ? '0' + s : String(s))
    return typeof W.faNum === 'function' ? W.faNum(out) : out
  }

  /* True when the media must never leave its own chat. */
  function sealed (node) {
    try {
      if (typeof W.secretActive === 'function' && W.secretActive()) return true
      if (node && node.closest && node.closest('.secret-nodl, .secret-guard, .once-wrap, [data-secret="1"], [data-once="1"]')) return true
    } catch (e) {}
    return false
  }

  function nativeReady (v) {
    return !!(D.pictureInPictureEnabled && v && !v.disablePictureInPicture && typeof v.requestPictureInPicture === 'function')
  }

  function spot () {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || 'null')
      if (raw && typeof raw.x === 'number' && typeof raw.y === 'number') return raw
    } catch (e) {}
    return null
  }

  function remember (s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch (e) {}
  }

  function place () {
    if (!box) return
    var w = SIZES[size]
    box.style.width = w + 'px'
    var s = spot()
    var pad = 14
    var bw = w
    var bh = Math.round(w * 0.62) + 34
    var x = s ? s.x : Math.max(pad, W.innerWidth - bw - pad)
    var y = s ? s.y : Math.max(pad, W.innerHeight - bh - pad)
    x = Math.min(Math.max(pad, x), Math.max(pad, W.innerWidth - bw - pad))
    y = Math.min(Math.max(pad, y), Math.max(pad, W.innerHeight - bh - pad))
    box.style.left = x + 'px'
    box.style.top = y + 'px'
  }

  function snap () {
    if (!box) return
    var pad = 14
    var r = box.getBoundingClientRect()
    var left = r.left + r.width / 2 < W.innerWidth / 2
    var top = r.top + r.height / 2 < W.innerHeight / 2
    var x = left ? pad : Math.max(pad, W.innerWidth - r.width - pad)
    var y = top ? pad : Math.max(pad, W.innerHeight - r.height - pad)
    box.classList.add('snapping')
    box.style.left = x + 'px'
    box.style.top = y + 'px'
    remember({ x: x, y: y })
    setTimeout(function () { if (box) box.classList.remove('snapping') }, 300)
  }

  function close () {
    D.removeEventListener('keydown', esc)
    if (vid) { try { vid.pause() } catch (e) {} }
    if (box) { try { box.remove() } catch (e) {} }
    box = null
    vid = null
    host = null
    back = null
  }

  function esc (e) {
    if (e.key === 'Escape') close()
  }

  function build (opts) {
    close()
    box = D.createElement('div')
    box.className = 'pip-box lg-surface'

    var head = D.createElement('div')
    head.className = 'pip-head'
    var name = D.createElement('div')
    name.className = 'pip-name'
    name.textContent = opts.title || T('\u067e\u062e\u0634 \u062f\u0631 \u067e\u0646\u062c\u0631\u0647\u0654 \u06a9\u0648\u0686\u06a9')
    var grow = D.createElement('button')
    grow.type = 'button'
    grow.className = 'pip-ib'
    grow.title = T('\u0627\u0646\u062f\u0627\u0632\u0647')
    grow.innerHTML = ico('expand', 15)
    grow.onclick = function (e) {
      e.stopPropagation()
      size = (size + 1) % SIZES.length
      place()
    }
    var full = D.createElement('button')
    full.type = 'button'
    full.className = 'pip-ib'
    full.title = T('\u062a\u0645\u0627\u0645\u200c\u0635\u0641\u062d\u0647')
    full.innerHTML = ico('maximize', 15)
    full.onclick = function (e) {
      e.stopPropagation()
      var at = vid ? vid.currentTime : 0
      var fn = back
      close()
      if (typeof fn === 'function') fn(at)
    }
    var x = D.createElement('button')
    x.type = 'button'
    x.className = 'pip-ib'
    x.title = T('\u0628\u0633\u062a\u0646')
    x.innerHTML = ico('close', 15)
    x.onclick = function (e) { e.stopPropagation(); close() }
    head.append(name, grow, full, x)

    vid = D.createElement('video')
    vid.className = 'pip-v'
    vid.playsInline = true
    vid.setAttribute('playsinline', '')
    vid.controls = false
    vid.src = opts.src
    if (opts.poster) vid.poster = opts.poster
    vid.muted = !!opts.muted
    vid.onclick = function () {
      if (vid.paused) vid.play().catch(function () {}) 
      else vid.pause()
    }

    var bar = D.createElement('div')
    bar.className = 'pip-bar'
    var play = D.createElement('button')
    play.type = 'button'
    play.className = 'pip-ib big'
    play.innerHTML = ico('pause', 16)
    play.onclick = function (e) {
      e.stopPropagation()
      if (vid.paused) vid.play().catch(function () {})
      else vid.pause()
    }
    var mute = D.createElement('button')
    mute.type = 'button'
    mute.className = 'pip-ib'
    mute.title = T('\u0635\u062f\u0627')
    mute.innerHTML = ico(vid.muted ? 'volumeOff' : 'volume', 15)
    mute.onclick = function (e) {
      e.stopPropagation()
      vid.muted = !vid.muted
      mute.innerHTML = ico(vid.muted ? 'volumeOff' : 'volume', 15)
    }
    var time = D.createElement('div')
    time.className = 'pip-t'
    time.textContent = clock(0)
    var seek = D.createElement('div')
    seek.className = 'pip-seek'
    var fill = D.createElement('i')
    fill.className = 'pip-fill'
    seek.appendChild(fill)
    seek.onclick = function (e) {
      e.stopPropagation()
      var r = seek.getBoundingClientRect()
      var p = (e.clientX - r.left) / (r.width || 1)
      if (D.dir === 'rtl' || D.documentElement.dir === 'rtl') p = 1 - p
      if (vid.duration) vid.currentTime = Math.min(Math.max(0, p), 1) * vid.duration
    }
    bar.append(play, mute, seek, time)

    vid.addEventListener('timeupdate', function () {
      time.textContent = clock(vid.currentTime)
      if (vid.duration) fill.style.width = (vid.currentTime / vid.duration * 100) + '%'
    })
    vid.addEventListener('play', function () { play.innerHTML = ico('pause', 16) })
    vid.addEventListener('pause', function () { play.innerHTML = ico('play', 16) })
    vid.addEventListener('ended', function () { close() })

    box.append(head, vid, bar)
    D.body.appendChild(box)

    /* Dragging moves the window; releasing snaps it to the nearest corner. */
    var dx = 0
    var dy = 0
    var dragging = false
    var onMove = function (e) {
      if (!dragging || !box) return
      var p = e.touches ? e.touches[0] : e
      box.style.left = (p.clientX - dx) + 'px'
      box.style.top = (p.clientY - dy) + 'px'
    }
    var onUp = function () {
      if (!dragging) return
      dragging = false
      if (box) box.classList.remove('dragging')
      D.removeEventListener('mousemove', onMove)
      D.removeEventListener('mouseup', onUp)
      D.removeEventListener('touchmove', onMove)
      D.removeEventListener('touchend', onUp)
      snap()
    }
    var onDown = function (e) {
      if (!box) return
      if (e.target && e.target.closest && e.target.closest('.pip-ib, .pip-seek')) return
      var p = e.touches ? e.touches[0] : e
      var r = box.getBoundingClientRect()
      dx = p.clientX - r.left
      dy = p.clientY - r.top
      dragging = true
      box.classList.add('dragging')
      D.addEventListener('mousemove', onMove)
      D.addEventListener('mouseup', onUp)
      D.addEventListener('touchmove', onMove, { passive: false })
      D.addEventListener('touchend', onUp)
    }
    head.addEventListener('mousedown', onDown)
    head.addEventListener('touchstart', onDown, { passive: true })

    place()
    requestAnimationFrame(function () { if (box) box.classList.add('on') })
    D.addEventListener('keydown', esc)
    W.addEventListener('resize', place)
    return box
  }

  /* Opens the mini player. */
  function open (opts) {
    opts = opts || {}
    if (!opts.src) return null
    if (sealed(opts.node)) {
      if (typeof W.toast === 'function') W.toast(T('\u0627\u06cc\u0646 \u0631\u0633\u0627\u0646\u0647 \u0641\u0642\u0637 \u062f\u0631 \u0647\u0645\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0648\u062f'))
      return null
    }
    host = opts.node || null
    back = typeof opts.back === 'function' ? opts.back : null
    build(opts)
    if (typeof opts.time === 'number' && vid) {
      var seekOnce = function () {
        try { vid.currentTime = opts.time } catch (e) {}
        vid.removeEventListener('loadedmetadata', seekOnce)
      }
      vid.addEventListener('loadedmetadata', seekOnce)
    }
    if (vid) vid.play().catch(function () {})
    if (typeof W.LiquidGlass === 'object' && W.LiquidGlass && typeof W.LiquidGlass.sync === 'function') {
      try { W.LiquidGlass.sync() } catch (e) {}
    }
    return box
  }

  /*
   * Hands a playing video over to picture in picture. The native window is
   * preferred; when the browser refuses, the in-page player takes over at the
   * same position.
   */
  function handOver (v, opts) {
    opts = opts || {}
    if (!v) return
    if (sealed(v)) {
      if (typeof W.toast === 'function') W.toast(T('\u0627\u06cc\u0646 \u0631\u0633\u0627\u0646\u0647 \u0641\u0642\u0637 \u062f\u0631 \u0647\u0645\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0648\u062f'))
      return
    }
    var at = v.currentTime || 0
    if (nativeReady(v)) {
      v.requestPictureInPicture().then(function () {
        if (typeof opts.after === 'function') opts.after('native')
      }).catch(function () {
        open({ src: v.currentSrc || v.src, poster: v.poster, title: opts.title, time: at, muted: v.muted, node: v, back: opts.back })
        if (typeof opts.after === 'function') opts.after('page')
      })
      return
    }
    open({ src: v.currentSrc || v.src, poster: v.poster, title: opts.title, time: at, muted: v.muted, node: v, back: opts.back })
    if (typeof opts.after === 'function') opts.after('page')
  }

  /* Puts a small badge on an inline video so the feature is discoverable. */
  function badge (v) {
    if (!v || v.dataset.pipReady === '1') return
    v.dataset.pipReady = '1'
    if (sealed(v)) return
    var wrap = v.parentNode
    if (!wrap || !wrap.classList) return
    if (wrap.querySelector('.pip-badge')) return
    var b = D.createElement('button')
    b.type = 'button'
    b.className = 'pip-badge'
    b.title = T('\u067e\u062e\u0634 \u062f\u0631 \u067e\u0646\u062c\u0631\u0647\u0654 \u06a9\u0648\u0686\u06a9')
    b.innerHTML = ico('minimize', 15)
    b.onclick = function (e) {
      e.preventDefault()
      e.stopPropagation()
      handOver(v, {})
    }
    try { wrap.appendChild(b) } catch (e) {}
  }

  D.addEventListener('play', function (e) {
    var v = e.target
    if (v && v.tagName === 'VIDEO') badge(v)
  }, true)

  /* Adds a button to the full screen viewer built by the media module. */
  function wireViewer () {
    var vc = D.querySelector('.mv8-vc')
    if (!vc || vc.querySelector('[data-v="pip"]')) return
    var v = vc.querySelector('video') || D.querySelector('.mv8-stage video')
    if (!v) return
    var b = D.createElement('button')
    b.type = 'button'
    b.className = 'mv8-vb'
    b.setAttribute('data-v', 'pip')
    b.title = T('\u067e\u062e\u0634 \u062f\u0631 \u067e\u0646\u062c\u0631\u0647\u0654 \u06a9\u0648\u0686\u06a9')
    b.innerHTML = ico('minimize', 17)
    b.onclick = function (e) {
      e.preventDefault()
      e.stopPropagation()
      var src = v.currentSrc || v.src
      handOver(v, {
        back: function (at) {
          if (W.TG8 && typeof W.TG8.open === 'function') {
            W.TG8.open(src)
            setTimeout(function () {
              var nv = D.querySelector('.mv8-stage video')
              if (nv) { try { nv.currentTime = at } catch (err) {} }
            }, 260)
          }
        },
        after: function () {
          var cl = D.querySelector('.mv8 [data-a="close"]')
          if (cl) cl.click()
        }
      })
    }
    var fullBtn = vc.querySelector('[data-v="full"]')
    if (fullBtn) vc.insertBefore(b, fullBtn)
    else vc.appendChild(b)
  }

  /* v14.0.87: batched to one pass per frame, and skipped entirely when the
     mutations didn't add any element (text/emoji updates, effect canvases). */
  var moPend = 0
  function moRun () {
    moPend = 0
    wireViewer()
    var list = D.querySelectorAll('.messages video, .mv8-stage video')
    for (var i = 0; i < list.length; i++) badge(list[i])
  }
  var mo = new MutationObserver(function (recs) {
    if (moPend) return
    var any = false
    for (var r = 0; r < recs.length && !any; r++) {
      var add = recs[r].addedNodes
      for (var j = 0; j < add.length; j++) {
        var n = add[j]
        if (n.nodeType !== 1 || n.nodeName === 'IMG' || n.nodeName === 'CANVAS') continue
        /* v14.0.89: only additions that bring a video (or the viewer's video
           bar) matter — an emoji grid used to trigger a page-wide query */
        if (n.nodeName === 'VIDEO' || (n.classList && n.classList.contains('mv8-vc')) ||
            (n.getElementsByTagName && n.getElementsByTagName('video').length)) { any = true; break }
      }
    }
    if (!any) return
    moPend = W.requestAnimationFrame ? W.requestAnimationFrame(moRun) : setTimeout(moRun, 16)
  })

  function start () {
    try { mo.observe(D.body, { childList: true, subtree: true }) } catch (e) {}
    wireViewer()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start)
  else start()

  W.PIP = {
    open: open,
    close: close,
    handOver: handOver,
    active: function () { return !!box || !!D.pictureInPictureElement }
  }
})()
