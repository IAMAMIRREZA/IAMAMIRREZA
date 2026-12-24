/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'
  var W = window
  var D = document

  var MAX_EDGE = 1280
  var Q_WEBP = 0.86
  var Q_JPEG = 0.82
  var SKIP_UNDER = 96 * 1024

  var maxUp = 512 * 1024 * 1024

  function setMax (n) {
    n = Number(n) || 0
    if (n > 0) maxUp = n
  }

  function probe () {
    try {
      var base = (W.API_BASE || '')
      fetch(base + '/api/health', { cache: 'no-store' })
        .then(function (r) { return r.json() })
        .then(function (j) { if (j && j.maxUploadBytes) setMax(j.maxUploadBytes) })
        .catch(function () {})
    } catch (e) {}
  }

  function maxUpload () { return maxUp }

  function fits (file) {
    return !file || !file.size || file.size <= maxUp
  }

  function mb (n) { return Math.round((n / (1024 * 1024)) * 10) / 10 }

  var webpOk = null
  function canWebp () {
    if (webpOk !== null) return webpOk
    try {
      var c = D.createElement('canvas')
      c.width = 1; c.height = 1
      webpOk = c.toDataURL('image/webp').indexOf('data:image/webp') === 0
    } catch (e) { webpOk = false }
    return webpOk
  }

  function decode (file) {
    if (W.createImageBitmap) {
      try {
        return createImageBitmap(file, { imageOrientation: 'from-image' })
          .catch(function () { return viaImg(file) })
      } catch (e) {  }
      try {
        return createImageBitmap(file).catch(function () { return viaImg(file) })
      } catch (e) {}
    }
    return viaImg(file)
  }

  function viaImg (file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file)
      var im = new Image()
      im.onload = function () { URL.revokeObjectURL(u); res(im) }
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('decode')) }
      im.src = u
    })
  }

  function dimsOf (bmp) {
    return {
      w: bmp.width || bmp.naturalWidth || 0,
      h: bmp.height || bmp.naturalHeight || 0
    }
  }

  function toBlob (canvas, type, q) {
    return new Promise(function (res) {
      if (canvas.toBlob) canvas.toBlob(function (b) { res(b) }, type, q)
      else res(null)
    })
  }

  function compressImage (file, opt) {
    opt = opt || {}
    var edge = opt.maxEdge || MAX_EDGE
    var out = { file: file, width: 0, height: 0, shrunk: false }
    if (!file || !file.type) return Promise.resolve(out)
    if (/^image\/(gif|svg\+xml)$/i.test(file.type)) return Promise.resolve(out)
    if (!/^image\//i.test(file.type)) return Promise.resolve(out)

    return decode(file).then(function (bmp) {
      var d = dimsOf(bmp)
      if (!d.w || !d.h) return out
      out.width = d.w; out.height = d.h
      var big = Math.max(d.w, d.h)
      var scale = big > edge ? edge / big : 1
      if (scale === 1 && file.size < SKIP_UNDER) return out
      var w = Math.max(1, Math.round(d.w * scale))
      var h = Math.max(1, Math.round(d.h * scale))
      var c = D.createElement('canvas')
      c.width = w; c.height = h
      var g = c.getContext('2d')
      if (!g) return out
      g.imageSmoothingEnabled = true
      try { g.imageSmoothingQuality = 'high' } catch (e) {}
      g.drawImage(bmp, 0, 0, w, h)
      try { if (bmp.close) bmp.close() } catch (e) {}
      var useWebp = canWebp()
      var type = useWebp ? 'image/webp' : 'image/jpeg'
      if (!useWebp && /^image\/png$/i.test(file.type)) type = 'image/png'
      var q = type === 'image/webp' ? Q_WEBP : Q_JPEG
      return toBlob(c, type, q).then(function (b) {
        if (!b || b.size >= file.size) { out.width = d.w; out.height = d.h; return out }
        var ext = type === 'image/webp' ? '.webp' : (type === 'image/png' ? '.png' : '.jpg')
        var base = String(file.name || 'photo').replace(/\.[^.]{1,16}$/, '')
        var nf
        try {
          nf = new File([b], base + ext, { type: type, lastModified: Date.now() })
        } catch (e) {
          nf = b
          try { nf.name = base + ext } catch (e2) {}
        }
        out.file = nf; out.width = w; out.height = h; out.shrunk = true
        return out
      })
    }).catch(function () { return out })
  }

  W.FILEKIT = {
    compressImage: compressImage,
    maxUpload: maxUpload,
    setMax: setMax,
    fits: fits,
    mb: mb,
    probe: probe,
    MAX_EDGE: MAX_EDGE
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', probe)
  else probe()
})()
