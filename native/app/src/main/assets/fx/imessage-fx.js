/*
 * imessage-fx.js — v14.0.88
 * iMessage-style message effects, rebuilt on a single canvas renderer.
 *
 *  - Screen effects (20): echo, spotlight, balloons, confetti, love, lasers,
 *    fireworks, celebration, stars, flame, aurora  +  snow, sparkles, bubbles,
 *    petals, emojirain, shockwave, warp, rainbow, disco.
 *  - Bubble effects (11): slam, loud, gentle, invisible  +  jelly, pop, float,
 *    shake, glow, flip, shimmer.
 *
 * Why a canvas: the previous engine created up to 130 DOM nodes per effect,
 * each with box-shadow / drop-shadow filters and its own CSS animation. On
 * Android that meant hundreds of style recalcs, layer explosions and every
 * body-wide MutationObserver firing per node. One canvas, pre-rendered sprites,
 * delta-time physics, a DPR cap and adaptive quality keep it at 60 fps.
 *
 * Wire format stays backward compatible: new effects travel as
 * { type, name: <closest classic effect>, style: <new id> } so the native app
 * and older web builds still play the classic fallback.
 *
 * Also contains: drag & drop emoji stickers (desktop + touch), the long-press
 * “Send with effect” sheet, and auto-play bookkeeping.
 */
(function () {
  'use strict'
  const W = window
  const D = document

  /* ------------------------------------------------------------------ utils */
  const isEn = () => !!(W.I18N && typeof I18N.lang === 'function' && I18N.lang() === 'en')
  const reducedMotion = () => { try { return W.matchMedia('(prefers-reduced-motion: reduce)').matches } catch (e) { return false } }
  const coarse = () => { try { return W.matchMedia('(pointer: coarse)').matches } catch (e) { return false } }
  const now = () => (W.performance && performance.now ? performance.now() : Date.now())
  const rnd = (a, b) => a + Math.random() * (b - a)
  const rndi = (a, b) => Math.floor(rnd(a, b + 1))
  const pick = arr => arr[(Math.random() * arr.length) | 0]
  const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v))
  const lerp = (a, b, t) => a + (b - a) * t
  const TAU = Math.PI * 2
  const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3)
  const easeIn = t => Math.pow(clamp(t, 0, 1), 3)
  const easeInOut = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 }
  const easeOutBack = t => { t = clamp(t, 0, 1); const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2) }
  /* 0 → 1 → 0 envelope with soft edges: fade in over `a`, out over `b` (fractions of life) */
  const env3 = (t, a, b) => (t < a ? t / a : (t > 1 - b ? (1 - t) / b : 1))
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'
  const rgb = c => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'
  const hsl = (h, s, l, a) => 'hsla(' + h + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')'

  function roundRectPath (ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2))
    ctx.beginPath()
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return }
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }

  /* Emoji contained in a message, in order, unique (for “emoji rain”). */
  function emojisIn (text) {
    const out = []
    const s = String(text || '')
    if (!s) return out
    let parts = null
    try {
      if (W.Intl && Intl.Segmenter) parts = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), x => x.segment)
    } catch (e) { parts = null }
    if (!parts) parts = s.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu) || []
    for (let i = 0; i < parts.length && out.length < 6; i++) {
      const g = parts[i]
      if (/\p{Extended_Pictographic}/u.test(g) && out.indexOf(g) < 0) out.push(g)
    }
    return out
  }

  /* -------------------------------------------------------------- registry */
  /* `fb` = classic effect the native app / older builds understand. */
  const BUBBLE_EFFECTS = [
    { id: 'slam', name: 'SLAM', nameFa: 'کوبش', short: 'Slam', shortFa: 'کوبش', icon: '💥' },
    { id: 'loud', name: 'LOUD', nameFa: 'بلند', short: 'Loud', shortFa: 'بلند', icon: '📢' },
    { id: 'gentle', name: 'GENTLE', nameFa: 'آرام', short: 'Gentle', shortFa: 'آرام', icon: '🍃' },
    { id: 'invisible', name: 'INVISIBLE INK', nameFa: 'جوهر نامرئی', short: 'Invisible ink', shortFa: 'جوهر نامرئی', icon: '🤫' },
    { id: 'jelly', name: 'JELLY', nameFa: 'ژله‌ای', short: 'Jelly', shortFa: 'ژله‌ای', icon: '🍮', fb: 'loud' },
    { id: 'pop', name: 'POP', nameFa: 'ترکیدن', short: 'Pop', shortFa: 'ترکیدن', icon: '🎈', fb: 'slam' },
    { id: 'float', name: 'FLOAT', nameFa: 'شناور', short: 'Float', shortFa: 'شناور', icon: '🪶', fb: 'gentle' },
    { id: 'shake', name: 'SHAKE', nameFa: 'لرزش', short: 'Shake', shortFa: 'لرزش', icon: '😤', fb: 'slam' },
    { id: 'glow', name: 'NEON GLOW', nameFa: 'درخشش نئونی', short: 'Neon glow', shortFa: 'درخشش نئونی', icon: '💡', fb: 'gentle' },
    { id: 'flip', name: '3D FLIP', nameFa: 'چرخش سه‌بعدی', short: '3D flip', shortFa: 'چرخش سه‌بعدی', icon: '🔄', fb: 'loud' },
    { id: 'shimmer', name: 'SHIMMER', nameFa: 'برق', short: 'Shimmer', shortFa: 'برق', icon: '✨', fb: 'gentle' }
  ]

  const SCREEN_EFFECTS = [
    { id: 'echo', name: 'SEND WITH ECHO', nameFa: 'ارسال با پژواک', short: 'Echo', shortFa: 'پژواک', icon: '🔊' },
    { id: 'spotlight', name: 'SEND WITH SPOTLIGHT', nameFa: 'ارسال با نورافکن', short: 'Spotlight', shortFa: 'نورافکن', icon: '🔦' },
    { id: 'balloons', name: 'SEND WITH BALLOONS', nameFa: 'ارسال با بادکنک', short: 'Balloons', shortFa: 'بادکنک', icon: '🎈' },
    { id: 'confetti', name: 'SEND WITH CONFETTI', nameFa: 'ارسال با کاغذ رنگی', short: 'Confetti', shortFa: 'کاغذ رنگی', icon: '🎊' },
    { id: 'love', name: 'SEND WITH LOVE', nameFa: 'ارسال با عشق', short: 'Love', shortFa: 'عشق', icon: '❤️' },
    { id: 'lasers', name: 'SEND WITH LASERS', nameFa: 'ارسال با لیزر', short: 'Lasers', shortFa: 'لیزر', icon: '⚡' },
    { id: 'fireworks', name: 'SEND WITH FIREWORKS', nameFa: 'ارسال با آتش‌بازی', short: 'Fireworks', shortFa: 'آتش‌بازی', icon: '🎆' },
    { id: 'celebration', name: 'SEND WITH CELEBRATION', nameFa: 'ارسال با جشن', short: 'Celebration', shortFa: 'جشن', icon: '🎇' },
    { id: 'stars', name: 'SEND WITH STARS', nameFa: 'ارسال با شهاب‌باران', short: 'Shooting stars', shortFa: 'شهاب‌باران', icon: '🌠' },
    { id: 'flame', name: 'SEND WITH FLAME', nameFa: 'ارسال با آتش', short: 'Flame', shortFa: 'آتش', icon: '🔥' },
    { id: 'aurora', name: 'SEND WITH AURORA', nameFa: 'ارسال با شفق قطبی', short: 'Aurora', shortFa: 'شفق قطبی', icon: '🌌' },
    { id: 'snow', name: 'SEND WITH SNOW', nameFa: 'ارسال با برف', short: 'Snow', shortFa: 'برف', icon: '❄️', fb: 'celebration' },
    { id: 'sparkles', name: 'SEND WITH SPARKLES', nameFa: 'ارسال با درخشش', short: 'Sparkles', shortFa: 'درخشش', icon: '💫', fb: 'celebration' },
    { id: 'bubbles', name: 'SEND WITH BUBBLES', nameFa: 'ارسال با حباب', short: 'Bubbles', shortFa: 'حباب', icon: '🫧', fb: 'balloons' },
    { id: 'petals', name: 'SEND WITH PETALS', nameFa: 'ارسال با شکوفه', short: 'Petals', shortFa: 'شکوفه', icon: '🌸', fb: 'love' },
    { id: 'emojirain', name: 'SEND WITH EMOJI RAIN', nameFa: 'ارسال با باران ایموجی', short: 'Emoji rain', shortFa: 'باران ایموجی', icon: '😂', fb: 'confetti' },
    { id: 'shockwave', name: 'SEND WITH SHOCKWAVE', nameFa: 'ارسال با موج انفجار', short: 'Shockwave', shortFa: 'موج انفجار', icon: '💥', fb: 'fireworks' },
    { id: 'warp', name: 'SEND WITH WARP SPEED', nameFa: 'ارسال با سرعت نور', short: 'Warp speed', shortFa: 'سرعت نور', icon: '🚀', fb: 'stars' },
    { id: 'rainbow', name: 'SEND WITH RAINBOW', nameFa: 'ارسال با رنگین‌کمان', short: 'Rainbow', shortFa: 'رنگین‌کمان', icon: '🌈', fb: 'aurora' },
    { id: 'disco', name: 'SEND WITH DISCO', nameFa: 'ارسال با دیسکو', short: 'Disco', shortFa: 'دیسکو', icon: '🪩', fb: 'lasers' }
  ]

  function listFor (type) { return type === 'screen' ? SCREEN_EFFECTS : BUBBLE_EFFECTS }
  function findEff (type, id) { const l = listFor(type); for (let i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null }

  /* The id this client should actually play for a message's effect. */
  function effectId (eff) {
    if (!eff || typeof eff !== 'object') return ''
    const type = eff.type === 'screen' ? 'screen' : 'bubble'
    const st = eff.style ? String(eff.style) : ''
    if (st && findEff(type, st)) return st
    const nm = String(eff.name || '')
    if (findEff(type, nm)) return nm
    /* unknown here (e.g. sent by a newer client) – callers check for a player */
    return nm
  }
  /* Wire object for a picked effect (keeps native/older clients working). */
  function makeEffect (type, id) {
    type = type === 'screen' ? 'screen' : 'bubble'
    const e = findEff(type, id)
    if (e && e.fb) return { type, name: e.fb, style: id }
    return { type, name: id }
  }
  function effectLabel (type, id, short) {
    const e = findEff(type, id)
    if (!e) return id
    if (short) return isEn() ? e.short : e.shortFa
    return isEn() ? e.name : e.nameFa
  }

  /* --------------------------------------------------------------- quality */
  function glassTier () { try { return D.documentElement.getAttribute('data-glass-tier') || '' } catch (e) { return '' } }
  function deviceQuality () {
    let q = 1
    const cores = navigator.hardwareConcurrency || 4
    const mem = navigator.deviceMemory || 0
    const px = (W.innerWidth || 400) * (W.innerHeight || 800) * Math.pow(Math.min(W.devicePixelRatio || 1, 2), 2)
    if (cores <= 2) q *= 0.5
    else if (cores <= 4) q *= 0.72
    if (mem && mem <= 2) q *= 0.6
    else if (mem && mem <= 4) q *= 0.85
    if (px > 3600000) q *= 0.85
    if (glassTier() === 'low') q *= 0.8
    if (W.__liteMode) q *= 0.7
    try { if (navigator.connection && navigator.connection.saveData) q *= 0.7 } catch (e) {}
    if (reducedMotion()) q *= 0.35
    return clamp(q, 0.25, 1)
  }
  let QUALITY = deviceQuality()
  /* Remember how the device actually coped last time. */
  try {
    const learned = parseFloat(localStorage.getItem('fx_q') || '')
    if (learned > 0 && learned <= 1) QUALITY = Math.min(QUALITY, Math.max(0.3, learned))
  } catch (e) {}
  function learnQuality (ok) {
    try {
      const cur = parseFloat(localStorage.getItem('fx_q') || '1') || 1
      const next = ok ? Math.min(1, cur + 0.05) : Math.max(0.3, cur * 0.75)
      localStorage.setItem('fx_q', next.toFixed(2))
      if (!ok) QUALITY = Math.min(QUALITY, next)
    } catch (e) {}
  }

  /* --------------------------------------------------------------- sprites */
  const SPR = new Map()
  function mkCanvas (w, h) {
    const c = D.createElement('canvas')
    c.width = Math.max(1, Math.ceil(w))
    c.height = Math.max(1, Math.ceil(h))
    return c
  }
  /* soft round glow: white-hot core → colour → transparent */
  function glowSprite (c, size, core) {
    size = size || 64
    core = core == null ? 0.18 : core
    const k = 'g' + c.join(',') + '|' + size + '|' + core
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(size, size)
    const x = s.getContext('2d')
    const r = size / 2
    const g = x.createRadialGradient(r, r, 0, r, r, r)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(core, rgba(c, 1))
    g.addColorStop(0.45, rgba(c, 0.35))
    g.addColorStop(1, rgba(c, 0))
    x.fillStyle = g
    x.fillRect(0, 0, size, size)
    SPR.set(k, s)
    return s
  }
  /* blurry blob without a hot core (fire tongues, clouds, aurora haze) */
  function blobSprite (c, size, a) {
    size = size || 96
    a = a == null ? 1 : a
    const k = 'b' + c.join(',') + '|' + size + '|' + a
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(size, size)
    const x = s.getContext('2d')
    const r = size / 2
    const g = x.createRadialGradient(r, r, 0, r, r, r)
    g.addColorStop(0, rgba(c, a))
    g.addColorStop(0.5, rgba(c, a * 0.45))
    g.addColorStop(1, rgba(c, 0))
    x.fillStyle = g
    x.fillRect(0, 0, size, size)
    SPR.set(k, s)
    return s
  }
  /* four-point star glint */
  function starSprite (c, size) {
    size = size || 64
    const k = 's' + c.join(',') + '|' + size
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(size, size)
    const x = s.getContext('2d')
    const r = size / 2
    const g = x.createRadialGradient(r, r, 0, r, r, r * 0.55)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.3, rgba(c, 0.55))
    g.addColorStop(1, rgba(c, 0))
    x.fillStyle = g
    x.fillRect(0, 0, size, size)
    x.fillStyle = 'rgba(255,255,255,0.95)'
    x.beginPath()
    const t = size * 0.045
    x.moveTo(r, 0); x.quadraticCurveTo(r + t, r - t, size, r); x.quadraticCurveTo(r + t, r + t, r, size)
    x.quadraticCurveTo(r - t, r + t, 0, r); x.quadraticCurveTo(r - t, r - t, r, 0)
    x.fill()
    SPR.set(k, s)
    return s
  }
  /* vertical light beam: bright core line, soft falloff, fades toward the tip */
  function beamSprite (c) {
    const k = 'beam' + c.join(',')
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(48, 512)
    const x = s.getContext('2d')
    const gx = x.createLinearGradient(0, 0, 48, 0)
    gx.addColorStop(0, rgba(c, 0))
    gx.addColorStop(0.38, rgba(c, 0.28))
    gx.addColorStop(0.47, rgba(c, 0.9))
    gx.addColorStop(0.5, 'rgba(255,255,255,1)')
    gx.addColorStop(0.53, rgba(c, 0.9))
    gx.addColorStop(0.62, rgba(c, 0.28))
    gx.addColorStop(1, rgba(c, 0))
    x.fillStyle = gx
    x.fillRect(0, 0, 48, 512)
    x.globalCompositeOperation = 'destination-in'
    const gy = x.createLinearGradient(0, 0, 0, 512)
    gy.addColorStop(0, 'rgba(0,0,0,1)')
    gy.addColorStop(0.7, 'rgba(0,0,0,0.55)')
    gy.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = gy
    x.fillRect(0, 0, 48, 512)
    SPR.set(k, s)
    return s
  }
  /* horizontal comet tail: hot head on the right */
  function tailSprite (c) {
    const k = 'tail' + c.join(',')
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(256, 16)
    const x = s.getContext('2d')
    const g = x.createLinearGradient(0, 0, 256, 0)
    g.addColorStop(0, rgba(c, 0))
    g.addColorStop(0.7, rgba(c, 0.45))
    g.addColorStop(0.97, 'rgba(255,255,255,1)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 6, 256, 4)
    x.globalAlpha = 0.35
    x.fillRect(0, 3, 256, 10)
    SPR.set(k, s)
    return s
  }
  function balloonSprite (c, dpr) {
    const k = 'bal' + c.join(',') + '|' + dpr
    let s = SPR.get(k)
    if (s) return s
    const bw = 90, bh = 112
    s = mkCanvas((bw + 8) * dpr, (bh + 18) * dpr)
    const x = s.getContext('2d')
    x.scale(dpr, dpr)
    const cx = (bw + 8) / 2
    x.beginPath()
    x.moveTo(cx, bh + 2)
    x.bezierCurveTo(cx - bw * 0.62, bh * 0.72, cx - bw * 0.56, 2, cx, 2)
    x.bezierCurveTo(cx + bw * 0.56, 2, cx + bw * 0.62, bh * 0.72, cx, bh + 2)
    x.closePath()
    const g = x.createRadialGradient(cx - bw * 0.2, bh * 0.28, 4, cx, bh * 0.5, bh * 0.72)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.18, rgb(c.map(v => Math.min(255, v + 60))))
    g.addColorStop(0.62, rgb(c))
    g.addColorStop(1, rgb(c.map(v => (v * 0.45) | 0)))
    x.fillStyle = g
    x.fill()
    /* rim light */
    x.strokeStyle = 'rgba(255,255,255,0.18)'
    x.lineWidth = 1.2
    x.stroke()
    /* specular streak */
    x.beginPath()
    x.ellipse(cx - bw * 0.2, bh * 0.25, bw * 0.08, bh * 0.15, -0.5, 0, TAU)
    x.fillStyle = 'rgba(255,255,255,0.55)'
    x.fill()
    /* knot */
    x.beginPath()
    x.moveTo(cx, bh + 1)
    x.lineTo(cx - 6, bh + 11)
    x.lineTo(cx + 6, bh + 11)
    x.closePath()
    x.fillStyle = rgb(c.map(v => (v * 0.6) | 0))
    x.fill()
    s.__bw = bw + 8
    s.__bh = bh + 18
    SPR.set(k, s)
    return s
  }
  function soapSprite (size, dpr, hue) {
    const k = 'soap' + size + '|' + dpr + '|' + hue
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(size * dpr, size * dpr)
    const x = s.getContext('2d')
    x.scale(dpr, dpr)
    const r = size / 2
    const g = x.createRadialGradient(r, r, r * 0.55, r, r, r)
    g.addColorStop(0, 'rgba(255,255,255,0.02)')
    g.addColorStop(0.75, hsl(hue, 90, 75, 0.16))
    g.addColorStop(0.9, hsl(hue + 60, 95, 78, 0.42))
    g.addColorStop(0.97, hsl(hue + 140, 95, 85, 0.6))
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.beginPath(); x.arc(r, r, r, 0, TAU); x.fill()
    x.beginPath()
    x.ellipse(r * 0.62, r * 0.55, r * 0.22, r * 0.12, -0.7, 0, TAU)
    x.fillStyle = 'rgba(255,255,255,0.75)'
    x.fill()
    x.beginPath()
    x.arc(r * 1.36, r * 1.38, r * 0.06, 0, TAU)
    x.fillStyle = 'rgba(255,255,255,0.45)'
    x.fill()
    SPR.set(k, s)
    return s
  }
  function petalSprite (c, dpr) {
    const k = 'pet' + c.join(',') + '|' + dpr
    let s = SPR.get(k)
    if (s) return s
    const w = 22, h = 26
    s = mkCanvas(w * dpr, h * dpr)
    const x = s.getContext('2d')
    x.scale(dpr, dpr)
    x.beginPath()
    x.moveTo(w / 2, h)
    x.bezierCurveTo(-2, h * 0.62, 2, 2, w * 0.38, 1)
    x.lineTo(w / 2, 5)
    x.lineTo(w * 0.62, 1)
    x.bezierCurveTo(w - 2, 2, w + 2, h * 0.62, w / 2, h)
    x.closePath()
    const g = x.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.4, rgb(c))
    g.addColorStop(1, rgb(c.map(v => (v * 0.82) | 0)))
    x.fillStyle = g
    x.fill()
    s.__w = w
    s.__h = h
    SPR.set(k, s)
    return s
  }
  function flakeSprite (size, dpr) {
    const k = 'flk' + size + '|' + dpr
    let s = SPR.get(k)
    if (s) return s
    s = mkCanvas(size * dpr, size * dpr)
    const x = s.getContext('2d')
    x.scale(dpr, dpr)
    const r = size / 2
    x.translate(r, r)
    x.strokeStyle = 'rgba(255,255,255,0.95)'
    x.lineCap = 'round'
    x.lineWidth = Math.max(1, size / 14)
    for (let i = 0; i < 6; i++) {
      x.rotate(TAU / 6)
      x.beginPath()
      x.moveTo(0, 0); x.lineTo(0, -r * 0.92)
      x.moveTo(0, -r * 0.5); x.lineTo(-r * 0.22, -r * 0.68)
      x.moveTo(0, -r * 0.5); x.lineTo(r * 0.22, -r * 0.68)
      x.stroke()
    }
    SPR.set(k, s)
    return s
  }
  /* Apple emoji sprite (falls back to the system glyph if the image is missing). */
  function emojiSprite (e, size) {
    size = size || 72
    const k = 'e' + e + '|' + size
    let s = SPR.get(k)
    if (s) return s
    const c = mkCanvas(size, size)
    s = { c, ready: false }
    SPR.set(k, s)
    const x = c.getContext('2d')
    const glyph = () => {
      x.clearRect(0, 0, size, size)
      x.font = Math.round(size * 0.8) + 'px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      x.fillText(e, size / 2, size / 2 + size * 0.05)
      s.ready = true
    }
    let url = null
    try { url = W.EMOJIIMG && EMOJIIMG.urlFor ? EMOJIIMG.urlFor(e) || EMOJIIMG.urlFor(e.replace(/\uFE0F/g, '')) : null } catch (err) { url = null }
    if (url) {
      const im = new Image()
      im.decoding = 'async'
      im.onload = () => { x.clearRect(0, 0, size, size); x.drawImage(im, 0, 0, size, size); s.ready = true }
      im.onerror = glyph
      im.src = url
    } else glyph()
    return s
  }
  /* LRU-ish guard so a long session doesn't hoard sprite canvases */
  function trimSprites () {
    if (SPR.size < 220) return
    let n = SPR.size - 160
    for (const k of SPR.keys()) { if (n-- <= 0) break; SPR.delete(k) }
  }

  /* ---------------------------------------------------------------- engine */
  const SCENES = {}
  const ENG = {
    box: null, cvs: null, ctx: null, scene: null, id: '', raf: 0, timer: 0,
    t0: 0, started: 0, last: 0, w: 0, h: 0, dpr: 1, q: 1, lod: 1, preview: false, loop: false,
    trgEl: null, trgRect: null, trgAt: 0, fading: false, ema: 16.7, slow: 0, frames: 0,
    host: null, text: '', key: '', onEnd: null
  }

  function measureTarget (force) {
    const t = now()
    if (!force && ENG.trgRect && t - ENG.trgAt < 140) return ENG.trgRect
    ENG.trgAt = t
    const el = ENG.trgEl
    if (el && el.isConnected && el.getBoundingClientRect) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        ENG.trgRect = { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2, real: true }
        return ENG.trgRect
      }
    }
    if (!ENG.trgRect) {
      const w = ENG.w || W.innerWidth
      const h = ENG.h || W.innerHeight
      ENG.trgRect = { x: w / 2 - 90, y: h / 2 - 24, w: 180, h: 48, cx: w / 2, cy: h / 2, real: false }
    }
    return ENG.trgRect
  }

  /* Darken the screen but keep the message itself visible: the bubble's box
     is punched out of the tint, so it never depends on z-index tricks that
     break inside stacking contexts. */
  function dim (ctx, E, fill, alpha, cut) {
    if (!(alpha > 0.004)) return
    ctx.save()
    ctx.globalAlpha = Math.min(1, alpha)
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, E.w, E.h)
    if (cut !== false && !E.preview) {
      const r = measureTarget()
      if (r && r.real) {
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'destination-out'
        roundRectPath(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 18)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  function hostSize () {
    const host = ENG.host
    if (host && host !== D.body && host.clientWidth) return [host.clientWidth, host.clientHeight]
    return [W.innerWidth || 360, W.innerHeight || 640]
  }
  function sizeCanvas () {
    if (!ENG.cvs) return
    const s = hostSize()
    const cap = ENG.q < 0.6 ? 1.25 : (ENG.q < 0.85 ? 1.6 : 2)
    const dpr = Math.min(W.devicePixelRatio || 1, cap)
    if (s[0] === ENG.w && s[1] === ENG.h && dpr === ENG.dpr) return
    ENG.w = s[0]
    ENG.h = s[1]
    ENG.dpr = dpr
    ENG.cvs.width = Math.round(s[0] * dpr)
    ENG.cvs.height = Math.round(s[1] * dpr)
  }
  function onEngResize () { if (ENG.scene) sizeCanvas() }

  function frame (ts) {
    ENG.raf = 0
    const sc = ENG.scene
    if (!sc || !ENG.ctx) return
    /* wait (briefly) for emoji sprites so nothing pops in half-drawn */
    if (sc.ready && !sc.ready() && ts - ENG.started < 380) {
      ENG.t0 = ts
      ENG.raf = requestAnimationFrame(frame)
      return
    }
    let dt = ENG.last ? (ts - ENG.last) / 1000 : 1 / 60
    ENG.last = ts
    ENG.frames++
    ENG.ema = ENG.ema * 0.9 + Math.min(100, dt * 1000) * 0.1
    if (ENG.frames > 24 && ENG.ema > 25) {
      if (++ENG.slow > 18 && ENG.lod === 1) ENG.lod = 2
    } else if (ENG.slow > 0) ENG.slow--
    dt = Math.min(dt, 0.05)
    const t = (ts - ENG.t0) / 1000
    const ctx = ENG.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, ENG.cvs.width, ENG.cvs.height)
    ctx.setTransform(ENG.dpr, 0, 0, ENG.dpr, 0, 0)
    try {
      sc.draw(ctx, t, dt, ENG)
    } catch (err) {
      try { console.warn('[fx]', ENG.id, err) } catch (e) {}
      fxStop(true)
      return
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    if (t >= sc.dur) {
      if (ENG.loop) {
        if (t >= sc.dur + 0.45) restartScene(ts)
      } else if (!ENG.fading) fxStop(false)
    }
    if (ENG.scene) ENG.raf = requestAnimationFrame(frame)
  }

  function restartScene (ts) {
    if (ENG.scene && ENG.scene.end) { try { ENG.scene.end() } catch (e) {} }
    const make = SCENES[ENG.id]
    if (!make) { fxStop(true); return }
    measureTarget(true)
    ENG.scene = make(ENG)
    ENG.t0 = ts
    ENG.started = ts
    ENG.last = 0
  }

  function fxStart (id, opts) {
    opts = opts || {}
    const make = SCENES[id]
    if (!make) return false
    ENG.onEnd = null
    fxStop(true)
    if (D.hidden) return false
    const host = opts.host || D.body
    if (!host) return false
    const box = D.createElement('div')
    box.className = 'imessage-screen-fx' + (host !== D.body ? ' fx-hosted' : '')
    box.setAttribute('aria-hidden', 'true')
    box.setAttribute('data-no-i18n', '1')
    const cvs = D.createElement('canvas')
    cvs.className = 'fx-cvs'
    box.appendChild(cvs)
    if (host !== D.body && host.firstChild) host.insertBefore(box, host.firstChild)
    else host.appendChild(box)
    let ctx = null
    try { ctx = cvs.getContext('2d') } catch (e) { ctx = null }
    if (!ctx) { box.remove(); return false }
    ENG.box = box
    ENG.cvs = cvs
    ENG.ctx = ctx
    ENG.host = host
    ENG.id = id
    ENG.preview = !!opts.preview
    ENG.loop = !!opts.preview
    ENG.trgEl = opts.target && opts.target.nodeType === 1 ? opts.target : null
    ENG.trgRect = null
    ENG.trgAt = 0
    ENG.text = String(opts.text || '')
    ENG.key = opts.key || ''
    ENG.onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null
    ENG.q = QUALITY
    ENG.lod = ENG.q < 0.45 ? 2 : 1
    ENG.ema = 16.7
    ENG.slow = 0
    ENG.frames = 0
    ENG.fading = false
    ENG.w = 0
    ENG.h = 0
    sizeCanvas()
    measureTarget(true)
    ENG.scene = make(ENG)
    const t = now()
    ENG.t0 = t
    ENG.started = t
    ENG.last = 0
    ENG.raf = requestAnimationFrame(frame)
    W.addEventListener('resize', onEngResize)
    if (!ENG.preview) {
      /* safety net if rAF gets throttled (background tab, battery saver) */
      ENG.timer = setTimeout(() => fxStop(false), (ENG.scene.dur + 2.5) * 1000)
    }
    return true
  }

  function teardown () {
    if (ENG.raf) cancelAnimationFrame(ENG.raf)
    ENG.raf = 0
    if (ENG.timer) { clearTimeout(ENG.timer); ENG.timer = 0 }
    if (ENG.scene && ENG.scene.end) { try { ENG.scene.end() } catch (e) {} }
    ENG.scene = null
    if (ENG.box && ENG.box.parentNode) ENG.box.parentNode.removeChild(ENG.box)
    if (!ENG.preview && ENG.frames > 40) learnQuality(ENG.lod === 1 && ENG.ema < 24)
    ENG.box = ENG.cvs = ENG.ctx = null
    ENG.trgEl = null
    ENG.trgRect = null
    ENG.fading = false
    ENG.key = ''
    W.removeEventListener('resize', onEngResize)
    trimSprites()
    const cb = ENG.onEnd
    ENG.onEnd = null
    if (cb) setTimeout(cb, 0)
  }

  function fxStop (immediate) {
    if (!ENG.box) { if (ENG.timer) { clearTimeout(ENG.timer); ENG.timer = 0 } return }
    if (immediate) { teardown(); return }
    if (ENG.fading) return
    ENG.fading = true
    if (ENG.timer) { clearTimeout(ENG.timer); ENG.timer = 0 }
    const box = ENG.box
    box.classList.add('fx-fade-out')
    setTimeout(() => {
      if (ENG.box === box) teardown()
      else if (box.parentNode) box.parentNode.removeChild(box)
    }, 720)
  }

  D.addEventListener('visibilitychange', () => { if (D.hidden && ENG.box) fxStop(true) })

  /* ------------------------------------------------- tiny particle bursts */
  /* Used by bubble effects (slam dust, pop confetti, glow sparks). Each burst
     lives on its own small canvas around the bubble and removes itself. */
  const BURSTS = new Set()
  function burst (kind, rect) {
    if (!rect || reducedMotion() || BURSTS.size >= 3 || D.hidden) return
    const pad = 130
    const bx = Math.round(rect.x - pad)
    const by = Math.round(rect.y - pad)
    const bw = Math.round(rect.w + pad * 2)
    const bh = Math.round(rect.h + pad * 2)
    const dpr = Math.min(W.devicePixelRatio || 1, QUALITY < 0.7 ? 1.5 : 2)
    const cv = D.createElement('canvas')
    cv.className = 'fx-burst'
    cv.setAttribute('aria-hidden', 'true')
    cv.style.left = bx + 'px'
    cv.style.top = by + 'px'
    cv.style.width = bw + 'px'
    cv.style.height = bh + 'px'
    cv.width = Math.round(bw * dpr)
    cv.height = Math.round(bh * dpr)
    const ctx = cv.getContext('2d')
    if (!ctx) return
    D.body.appendChild(cv)
    const P = []
    const cx = rect.x + rect.w / 2
    const cy = rect.y + rect.h / 2
    const n = Math.round((kind === 'pop' ? 46 : kind === 'dust' ? 26 : 30) * Math.max(0.5, QUALITY))
    const conf = [[255, 59, 48], [255, 204, 0], [52, 199, 89], [0, 122, 255], [175, 82, 222], [255, 45, 85]]
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU)
      if (kind === 'dust') {
        const side = i % 2 ? 1 : -1
        P.push({ x: cx + side * rnd(0, rect.w * 0.5), y: rect.y + rect.h, vx: side * rnd(60, 220), vy: -rnd(10, 90), s: rnd(5, 14), life: rnd(0.45, 0.8), c: [220, 225, 235], kind: 0 })
      } else if (kind === 'pop') {
        const px = cx + Math.cos(a) * rect.w * 0.5
        const py = cy + Math.sin(a) * rect.h * 0.5
        const sp = rnd(140, 340)
        P.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, s: rnd(4, 7), life: rnd(0.55, 0.95), c: pick(conf), kind: 1, rot: rnd(0, TAU), vr: rnd(-12, 12) })
      } else {
        const px = cx + Math.cos(a) * rect.w * 0.52
        const py = cy + Math.sin(a) * rect.h * 0.52
        const sp = rnd(30, 120)
        P.push({ x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: rnd(10, 22), life: rnd(0.5, 1.0), c: pick([[255, 255, 255], [140, 200, 255], [255, 220, 120]]), kind: 2 })
      }
    }
    const g = glowSprite([235, 240, 250], 32, 0.3)
    const b = { cv, raf: 0 }
    BURSTS.add(b)
    const t0 = now()
    let last = 0
    const step = ts => {
      const t = (ts - t0) / 1000
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 1 / 60
      last = ts
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr)
      let alive = 0
      for (let i = 0; i < P.length; i++) {
        const p = P[i]
        const lt = t / p.life
        if (lt >= 1) continue
        alive++
        const k = Math.exp(-3.2 * dt)
        p.vx *= k
        p.vy = p.vy * k + (p.kind === 1 ? 520 : p.kind === 0 ? -20 : 0) * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        ctx.globalAlpha = (1 - lt) * (p.kind === 0 ? 0.55 : 1)
        if (p.kind === 1) {
          p.rot += p.vr * dt
          const cs = Math.cos(p.rot)
          const sn = Math.sin(p.rot)
          ctx.setTransform(cs * dpr, sn * dpr, -sn * dpr, cs * dpr, (p.x - bx) * dpr, (p.y - by) * dpr)
          ctx.fillStyle = rgb(p.c)
          ctx.fillRect(-p.s / 2, -p.s * 0.8, p.s, p.s * 1.6)
          ctx.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr)
        } else if (p.kind === 0) {
          const s = p.s * (1 + lt * 1.6)
          ctx.drawImage(g, p.x - s / 2, p.y - s / 2, s, s)
        } else {
          ctx.globalCompositeOperation = 'lighter'
          const s = p.s * (1 - lt * 0.5)
          ctx.drawImage(glowSprite(p.c, 32, 0.25), p.x - s / 2, p.y - s / 2, s, s)
          ctx.globalCompositeOperation = 'source-over'
        }
      }
      if (alive && t < 1.6) b.raf = requestAnimationFrame(step)
      else { cv.remove(); BURSTS.delete(b) }
    }
    b.raf = requestAnimationFrame(step)
  }

  /* ================================================================ scenes */
  /* Each scene factory gets the engine state E and returns
     { dur, draw(ctx, t, dt), ready?(), end?() }. Coordinates are CSS px. */

  /* lub-dub heartbeat offset for a period p */
  function heartbeat (t, p) {
    const u = t % p
    return 0.16 * Math.exp(-Math.pow((u - 0.08) / 0.05, 2)) + 0.1 * Math.exp(-Math.pow((u - 0.3) / 0.055, 2))
  }

  /* ----- CONFETTI: two cannons + a drizzle of 3D fluttering paper ----- */
  SCENES.confetti = E => {
    const cols = [[255, 59, 48], [255, 149, 0], [255, 204, 0], [52, 199, 89], [0, 122, 255], [175, 82, 222], [255, 45, 85], [0, 214, 230], [255, 255, 255]]
    const N = Math.round(240 * E.q) + 30
    const P = []
    const g = E.h * 0.9
    for (let i = 0; i < N; i++) {
      const c = pick(cols)
      const p = {
        col: rgb(c), back: rgb(c.map(v => (v * 0.6) | 0)),
        w: rnd(6, 10), h: rnd(10, 16), rot: rnd(0, TAU), vr: rnd(-7, 7), fl: rnd(0, TAU), vf: rnd(6, 13),
        sw: rnd(0, TAU), t0: 0, x: 0, y: 0, vx: 0, vy: 0, drag: rnd(1.7, 2.6)
      }
      if (Math.random() < 0.2) { p.w = rnd(3, 4.5); p.h = rnd(14, 22) }
      if (i < N * 0.62) {
        const left = i % 2 === 0
        const a = rnd(1.02, 1.38)
        const sp = rnd(0.95, 1.5) * E.h
        p.x = left ? -8 : E.w + 8
        p.y = E.h * rnd(0.78, 0.95)
        p.vx = Math.cos(a) * sp * (left ? 1 : -1)
        p.vy = -Math.sin(a) * sp
        p.t0 = rnd(0, 0.3) + (i % 4 === 0 ? 0.85 : 0)
      } else {
        p.x = rnd(0, E.w)
        p.y = rnd(-60, -10)
        p.vx = rnd(-30, 30)
        p.vy = rnd(40, 120)
        p.t0 = rnd(0.2, 2.4)
      }
      P.push(p)
    }
    return {
      dur: 5.4,
      draw (ctx, t, dt) {
        const dpr = E.dpr
        const half = E.lod > 1
        for (let i = 0; i < P.length; i++) {
          const p = P[i]
          if (t < p.t0 || p.y > E.h + 40) continue
          const k = Math.exp(-p.drag * dt)
          p.vx = p.vx * k + Math.sin(t * 3 + p.sw) * 40 * dt
          p.vy = p.vy * k + g * dt * (p.vy > 0 ? 0.5 : 1)
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vr * dt
          p.fl += p.vf * dt
          if (half && (i & 1)) continue
          const sy = Math.cos(p.fl)
          const cs = Math.cos(p.rot)
          const sn = Math.sin(p.rot)
          ctx.setTransform(cs * dpr, sn * dpr, -sn * sy * dpr, cs * sy * dpr, p.x * dpr, p.y * dpr)
          ctx.fillStyle = sy > 0 ? p.col : p.back
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
    }
  }

  /* ----- BALLOONS: glossy balloons with swinging strings ----- */
  SCENES.balloons = E => {
    const cols = [[255, 59, 48], [255, 149, 0], [255, 204, 0], [52, 199, 89], [0, 122, 255], [175, 82, 222], [255, 45, 85], [90, 200, 250]]
    const N = Math.max(10, Math.round(24 * E.q))
    const B = []
    for (let i = 0; i < N; i++) {
      const s = rnd(0.6, 1.1)
      B.push({
        spr: balloonSprite(cols[i % cols.length], E.dpr), s,
        x: rnd(0.05, 0.95) * E.w, y0: E.h + 60 + rnd(0, 140), t0: i * rnd(0.09, 0.19),
        dur: rnd(4.2, 5.6) / (0.75 + s * 0.25), amp: rnd(10, 26), f: rnd(0.5, 1.0), ph: rnd(0, TAU)
      })
    }
    B.sort((a, b) => a.s - b.s)
    return {
      dur: 7.4,
      draw (ctx, t) {
        ctx.lineWidth = 1.1
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        for (let i = 0; i < B.length; i++) {
          const b = B[i]
          const lt = (t - b.t0) / b.dur
          if (lt <= 0 || lt >= 1.04) continue
          const y = lerp(b.y0, -240 * b.s, lt * 0.7 + easeInOut(lt) * 0.3)
          const ph = t * b.f * Math.PI + b.ph
          const sway = Math.sin(ph) * b.amp
          const x = b.x + sway
          const bw = b.spr.__bw * b.s
          const bh = b.spr.__bh * b.s
          const sy = y + bh * 0.5
          ctx.beginPath()
          ctx.moveTo(x, sy)
          ctx.quadraticCurveTo(x - sway * 0.7, sy + 40 * b.s, x - sway * 0.25, sy + 82 * b.s)
          ctx.stroke()
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(Math.cos(ph) * 0.09)
          ctx.drawImage(b.spr, -bw / 2, -bh / 2, bw, bh)
          ctx.restore()
        }
      }
    }
  }

  /* ----- LOVE: a beating Apple heart that rises, with fluttering minis ----- */
  SCENES.love = E => {
    const big = emojiSprite('❤️', 256)
    const minis = ['❤️', '💖', '💕', '💗', '🥰', '💘', '✨'].map(e => emojiSprite(e, 72))
    const halo = glowSprite([255, 45, 85], 128, 0.06)
    const N = Math.max(12, Math.round(36 * E.q))
    const M = []
    for (let i = 0; i < N; i++) {
      M.push({ spr: minis[i % minis.length], t0: rnd(0.35, 2.7), life: rnd(1.6, 2.6), x0: rnd(-60, 60), vx: rnd(-100, 100), rise: rnd(0.35, 0.8) * E.h, s: rnd(22, 46), ph: rnd(0, TAU), rot: rnd(0.15, 0.45) })
    }
    return {
      dur: 4.7,
      ready: () => big.ready,
      draw (ctx, t) {
        const r = measureTarget()
        const fade = env3(clamp(t / 4.7, 0, 1), 0.07, 0.18)
        const vg = ctx.createRadialGradient(E.w / 2, E.h * 0.8, 0, E.w / 2, E.h * 0.8, Math.max(E.w, E.h))
        vg.addColorStop(0, 'rgba(255,45,85,0.38)')
        vg.addColorStop(1, 'rgba(18,4,14,0.9)')
        dim(ctx, E, vg, 0.78 * fade)
        const cx = r.cx
        const base = Math.max(60, r.cy - 30)
        let sc = 1
        let a = 1
        let cy = base
        if (t < 0.6) sc = easeOutBack(t / 0.6)
        else if (t < 2.5) sc = 1 + heartbeat(t - 0.6, 0.95)
        else {
          const k = clamp((t - 2.5) / 1.5, 0, 1)
          sc = 1 - easeIn(k) * 0.35
          cy = base - easeIn(k) * E.h * 0.5
          a = 1 - easeIn(k)
        }
        if (a > 0.01) {
          const S = Math.min(E.w, E.h) * 0.42 * sc
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = a * 0.55 * fade
          ctx.drawImage(halo, cx - S, cy - S, S * 2, S * 2)
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = a
          ctx.drawImage(big.c, cx - S / 2, cy - S / 2, S, S)
        }
        for (let i = 0; i < M.length; i++) {
          const m = M[i]
          const lt = (t - m.t0) / m.life
          if (lt <= 0 || lt >= 1) continue
          if (E.lod > 1 && (i & 1)) continue
          const x = cx + m.x0 + m.vx * lt + Math.sin(lt * 6 + m.ph) * 16
          const y = base - 10 - m.rise * easeOut(lt)
          const s = m.s * (0.55 + 0.45 * easeOutBack(Math.min(1, lt * 3)))
          ctx.globalAlpha = env3(lt, 0.12, 0.35)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(m.rot * Math.sin(lt * 5 + m.ph))
          ctx.drawImage(m.spr.c, -s / 2, -s / 2, s, s)
          ctx.restore()
        }
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- LASERS: sweeping concert beams, haze and a scanning line ----- */
  SCENES.lasers = E => {
    const cols = [[0, 243, 255], [255, 0, 127], [168, 85, 247], [0, 255, 102], [255, 234, 0]]
    const sprites = cols.map(beamSprite)
    const N = Math.max(8, Math.round(18 * E.q))
    const origins = [[0.12, 1.02], [0.5, 1.03], [0.88, 1.02], [0.5, -0.03]]
    const L = []
    for (let i = 0; i < N; i++) {
      const o = origins[i % origins.length]
      const top = o[1] < 0
      L.push({ ox: o[0], oy: o[1], spr: sprites[i % sprites.length], base: (top ? Math.PI : 0) + rnd(-0.75, 0.75), amp: rnd(0.3, 0.75), sp: rnd(0.8, 1.7), ph: rnd(0, TAU), wid: rnd(16, 30), t0: i * 0.06 })
    }
    const len = Math.hypot(E.w, E.h) * 1.2
    const haze = glowSprite([150, 60, 255], 256, 0.04)
    return {
      dur: 6.2,
      draw (ctx, t) {
        const fade = env3(clamp(t / 6.2, 0, 1), 0.06, 0.12)
        dim(ctx, E, 'rgb(5,2,15)', 0.88 * fade)
        ctx.globalCompositeOperation = 'lighter'
        const pulse = 0.22 + 0.22 * Math.max(0, Math.sin(t * TAU / 0.8))
        /* the haze is one huge additive fill; slow devices skip it and every
           other beam (adaptive LOD), which roughly halves the fill-rate */
        if (E.lod === 1) {
          ctx.globalAlpha = pulse * fade
          ctx.drawImage(haze, E.w * 0.5 - E.w, E.h * 0.62 - E.w, E.w * 2, E.w * 2)
        }
        for (let i = 0; i < L.length; i++) {
          const b = L[i]
          if (t < b.t0 || (E.lod > 1 && (i & 1))) continue
          const a = b.base + Math.sin(t * b.sp + b.ph) * b.amp
          ctx.globalAlpha = fade * (0.72 + 0.28 * Math.sin(t * 9 + b.ph))
          ctx.save()
          ctx.translate(b.ox * E.w, b.oy * E.h)
          ctx.rotate(a)
          ctx.scale(1, -1)
          ctx.drawImage(b.spr, -b.wid / 2, 0, b.wid, len)
          ctx.restore()
        }
        const sy = E.h * (0.5 + 0.42 * Math.sin(t * 1.4))
        const sg = ctx.createLinearGradient(0, 0, E.w, 0)
        sg.addColorStop(0, 'rgba(0,243,255,0)')
        sg.addColorStop(0.3, 'rgba(0,243,255,0.9)')
        sg.addColorStop(0.5, 'rgba(255,0,127,0.95)')
        sg.addColorStop(0.7, 'rgba(0,243,255,0.9)')
        sg.addColorStop(1, 'rgba(0,243,255,0)')
        ctx.fillStyle = sg
        ctx.globalAlpha = 0.85 * fade
        ctx.fillRect(0, sy - 1.5, E.w, 3)
        ctx.globalAlpha = 0.25 * fade
        ctx.fillRect(0, sy - 9, E.w, 18)
        /* strobe on the beat */
        const beat = (t % 0.9) / 0.9
        if (beat < 0.08) {
          ctx.globalAlpha = (1 - beat / 0.08) * 0.12 * fade
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, E.w, E.h)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- FIREWORKS: rockets with trails, several burst patterns ----- */
  SCENES.fireworks = E => {
    const pals = [
      [[255, 59, 48], [255, 149, 0], [255, 214, 10]],
      [[0, 122, 255], [0, 243, 255], [255, 255, 255]],
      [[52, 199, 89], [48, 209, 88], [255, 214, 10]],
      [[175, 82, 222], [255, 45, 85], [255, 255, 255]],
      [[255, 204, 0], [255, 149, 0], [255, 255, 255]],
      [[255, 105, 180], [255, 182, 193], [255, 255, 255]]
    ]
    const kinds = ['sphere', 'ring', 'willow', 'heart', 'crossette', 'sphere', 'palm']
    const K = Math.max(4, Math.round(8 * Math.sqrt(E.q)))
    const shells = []
    let tt = 0.1
    for (let i = 0; i < K; i++) {
      const x0 = rnd(0.15, 0.85) * E.w
      shells.push({ t0: tt, x0, y0: E.h + 10, x1: clamp(x0 + rnd(-0.08, 0.08) * E.w, 30, E.w - 30), y1: rnd(0.14, 0.42) * E.h, fly: rnd(0.7, 0.95), pal: pals[i % pals.length], kind: kinds[i % kinds.length], done: false })
      tt += rnd(0.38, 0.6)
    }
    const sparks = []
    const flashes = []
    const trail = []
    const head = glowSprite([255, 220, 160], 32, 0.3)
    const buckets = new Map()
    function add (x, y, vx, vy, c, life, gr, drag, tw, split) {
      sparks.push({ x, y, px: x, py: y, vx, vy, age: 0, life, c: rgb(c), cc: c, g: gr, drag, tw, split })
    }
    function explode (s) {
      const n = Math.round(rnd(70, 110) * E.q) + 24
      const V = Math.min(E.w, E.h) * rnd(0.5, 0.66)
      for (let i = 0; i < n; i++) {
        let ang = (i / n) * TAU + rnd(-0.04, 0.04)
        let sp
        if (s.kind === 'ring') sp = V * rnd(0.92, 1)
        else if (s.kind === 'heart') {
          const th = (i / n) * TAU
          const hx = 16 * Math.pow(Math.sin(th), 3)
          const hy = -(13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th))
          ang = Math.atan2(hy, hx)
          sp = V * Math.hypot(hx, hy) / 17
        } else if (s.kind === 'palm') sp = V * (i % 7 === 0 ? 1 : rnd(0.2, 0.45))
        else sp = V * Math.cbrt(Math.random())
        const c = pick(s.pal)
        const willow = s.kind === 'willow'
        add(s.x1, s.y1, Math.cos(ang) * sp, Math.sin(ang) * sp, willow ? [255, 200, 90] : c, willow ? rnd(2.0, 2.8) : rnd(1.1, 1.8), willow ? 130 : 75, willow ? 2.3 : 1.6, Math.random() < 0.3, s.kind === 'crossette' && i % 6 === 0)
      }
      flashes.push({ x: s.x1, y: s.y1, t: 0, c: s.pal[0] })
    }
    return {
      dur: Math.max(5.4, tt + 2.4),
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / this.dur, 0, 1), 0.05, 0.12)
        dim(ctx, E, 'rgb(4,5,12)', 0.86 * fade)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < shells.length; i++) {
          const s = shells[i]
          if (t < s.t0 || s.done) continue
          const k = (t - s.t0) / s.fly
          if (k >= 1) { s.done = true; explode(s); continue }
          const e = easeOut(k)
          const x = lerp(s.x0, s.x1, e) + Math.sin(k * 14) * 1.5
          const y = lerp(s.y0, s.y1, e)
          ctx.globalAlpha = 0.95
          ctx.drawImage(head, x - 7, y - 7, 14, 14)
          if (trail.length < 400) trail.push({ x, y, a: 0.7 })
        }
        ctx.fillStyle = 'rgb(255,200,120)'
        for (let i = trail.length - 1; i >= 0; i--) {
          const p = trail[i]
          p.a -= dt * 1.7
          p.y += 24 * dt
          if (p.a <= 0) { trail[i] = trail[trail.length - 1]; trail.pop(); continue }
          ctx.globalAlpha = p.a
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2)
        }
        for (let i = flashes.length - 1; i >= 0; i--) {
          const f = flashes[i]
          f.t += dt
          const k = f.t / 0.45
          if (k >= 1) { flashes.splice(i, 1); continue }
          const S = 70 + 230 * easeOut(k)
          ctx.globalAlpha = (1 - k) * 0.85
          ctx.drawImage(glowSprite(f.c, 128, 0.1), f.x - S / 2, f.y - S / 2, S, S)
        }
        buckets.forEach(arr => { arr.length = 0 })
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i]
          p.age += dt
          if (p.age >= p.life) {
            if (p.split && sparks.length < 1400) {
              for (let j = 0; j < 4; j++) {
                const a = j * Math.PI / 2 + rnd(-0.2, 0.2)
                add(p.x, p.y, Math.cos(a) * 90, Math.sin(a) * 90, p.cc, 0.6, 60, 2, true, false)
              }
            }
            sparks[i] = sparks[sparks.length - 1]
            sparks.pop()
            continue
          }
          const k = Math.exp(-p.drag * dt)
          p.px = p.x
          p.py = p.y
          p.vx *= k
          p.vy = p.vy * k + p.g * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          const lt = p.age / p.life
          let a = 1 - lt * lt
          if (p.tw && lt > 0.35) a *= 0.35 + 0.65 * Math.abs(Math.sin(p.age * 28))
          const lvl = a > 0.66 ? 3 : (a > 0.33 ? 2 : 1)
          const key = p.c + '|' + lvl
          let arr = buckets.get(key)
          if (!arr) { arr = []; buckets.set(key, arr) }
          arr.push(p)
        }
        ctx.lineCap = 'round'
        ctx.lineWidth = E.lod > 1 ? 1.6 : 2.1
        buckets.forEach((arr, key) => {
          if (!arr.length) return
          const bar = key.lastIndexOf('|')
          ctx.strokeStyle = key.slice(0, bar)
          ctx.globalAlpha = +key.slice(bar + 1) / 3
          ctx.beginPath()
          for (let j = 0; j < arr.length; j++) {
            const p = arr[j]
            ctx.moveTo(p.x - (p.x - p.px) * 2.5, p.y - (p.y - p.py) * 2.5)
            ctx.lineTo(p.x, p.y)
          }
          ctx.stroke()
        })
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- CELEBRATION: golden sparkle fountains from the top corners ----- */
  SCENES.celebration = E => {
    const gold = [[255, 214, 10], [255, 190, 60], [255, 236, 150], [255, 255, 255]]
    const N = Math.round(260 * E.q) + 40
    const P = []
    for (let i = 0; i < N; i++) {
      const right = i % 2 === 0
      const ang = right ? rnd(Math.PI * 0.55, Math.PI * 0.92) : rnd(Math.PI * 0.08, Math.PI * 0.45)
      const sp = rnd(0.25, 0.85) * E.h
      P.push({ t0: rnd(0, 2.6), x: right ? E.w + 6 : -6, y: -6, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: rnd(1.8, 3.2), s: rnd(2, 5), c: pick(gold), star: Math.random() < 0.14, ph: rnd(0, TAU), age: 0, rot: rnd(0, TAU) })
    }
    const dots = gold.map(c => glowSprite(c, 32, 0.3))
    const stars = gold.map(c => starSprite(c, 64))
    return {
      dur: 5.8,
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / 5.8, 0, 1), 0.06, 0.15)
        const vg = ctx.createRadialGradient(E.w / 2, 0, 0, E.w / 2, 0, Math.max(E.w, E.h) * 1.1)
        vg.addColorStop(0, 'rgba(241,196,15,0.22)')
        vg.addColorStop(1, 'rgba(10,8,5,0.82)')
        dim(ctx, E, vg, 0.85 * fade)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < P.length; i++) {
          const p = P[i]
          if (t < p.t0) continue
          p.age += dt
          const lt = p.age / p.life
          if (lt >= 1) continue
          const k = Math.exp(-1.1 * dt)
          p.vx *= k
          p.vy = p.vy * k + 90 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          if (E.lod > 1 && (i & 1)) continue
          const tw = 0.55 + 0.45 * Math.abs(Math.sin(p.age * 9 + p.ph))
          ctx.globalAlpha = env3(lt, 0.05, 0.4) * tw * fade
          const ci = gold.indexOf(p.c)
          if (p.star) {
            const S = p.s * 7
            p.rot += dt * 2
            ctx.save()
            ctx.translate(p.x, p.y)
            ctx.rotate(p.rot)
            ctx.drawImage(stars[ci], -S / 2, -S / 2, S, S)
            ctx.restore()
          } else {
            const S = p.s * 4
            ctx.drawImage(dots[ci], p.x - S / 2, p.y - S / 2, S, S)
          }
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- STARS: night sky, twinkles and a meteor shower ----- */
  SCENES.stars = E => {
    const N1 = Math.round(80 * E.q) + 20
    const S = []
    for (let i = 0; i < N1; i++) S.push({ x: rnd(0, E.w), y: rnd(0, E.h), r: rnd(0.6, 1.9), ph: rnd(0, TAU), sp: rnd(1.5, 4) })
    const N2 = Math.round(26 * E.q) + 6
    const M = []
    const dir = rnd(0.62, 0.86)
    for (let i = 0; i < N2; i++) {
      M.push({ t0: 0.15 + i * rnd(0.12, 0.22), life: rnd(0.8, 1.3), x0: rnd(-0.25, 1.0) * E.w, y0: rnd(-0.1, 0.45) * E.h, len: rnd(110, 230), dist: rnd(0.45, 0.8) * Math.max(E.w, E.h), a: dir + rnd(-0.06, 0.06), big: Math.random() < 0.18 })
    }
    const tail = tailSprite([130, 210, 255])
    const headS = glowSprite([200, 235, 255], 32, 0.3)
    const star = glowSprite([255, 255, 255], 16, 0.45)
    return {
      dur: Math.max(5.6, 0.15 + N2 * 0.17 + 1.4),
      draw (ctx, t) {
        const fade = env3(clamp(t / this.dur, 0, 1), 0.06, 0.12)
        const bg = ctx.createLinearGradient(0, 0, 0, E.h)
        bg.addColorStop(0, '#151a3a')
        bg.addColorStop(1, '#060914')
        dim(ctx, E, bg, 0.92 * fade)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < S.length; i++) {
          const s = S[i]
          ctx.globalAlpha = fade * (0.35 + 0.65 * Math.abs(Math.sin(t * s.sp + s.ph)))
          const d = s.r * 4
          ctx.drawImage(star, s.x - d / 2, s.y - d / 2, d, d)
        }
        for (let i = 0; i < M.length; i++) {
          const m = M[i]
          const lt = (t - m.t0) / m.life
          if (lt <= 0 || lt >= 1) continue
          const e = easeOut(lt)
          const cs = Math.cos(m.a)
          const sn = Math.sin(m.a)
          const hx = m.x0 + cs * m.dist * e
          const hy = m.y0 + sn * m.dist * e
          const L = m.len * (m.big ? 1.5 : 1) * Math.min(1, lt * 4)
          ctx.globalAlpha = fade * env3(lt, 0.1, 0.35)
          ctx.save()
          ctx.translate(hx, hy)
          ctx.rotate(m.a)
          ctx.drawImage(tail, -L, -(m.big ? 6 : 4), L, m.big ? 12 : 8)
          ctx.restore()
          const hs = m.big ? 22 : 13
          ctx.drawImage(headS, hx - hs / 2, hy - hs / 2, hs, hs)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- FLAME: additive fire tongues, rising embers, heat glow ----- */
  SCENES.flame = E => {
    const cols = [[255, 236, 150], [255, 180, 30], [255, 110, 0], [240, 60, 0], [170, 30, 0]]
    const tongues = cols.map(c => blobSprite(c, 128, 0.85))
    const ember = glowSprite([255, 190, 80], 32, 0.35)
    const N = Math.round(90 * E.q) + 18
    const T = []
    const mk = age => ({ x: E.w * (0.5 + (Math.random() + Math.random() - 1) * 0.65), y0: E.h + rnd(10, 60), vy: -rnd(0.2, 0.4) * E.h, s: rnd(70, 150) * (E.w < 500 ? 0.85 : 1), life: rnd(1.1, 1.8), age: age, ph: rnd(0, TAU) })
    for (let i = 0; i < N; i++) T.push(mk(rnd(-1.4, 0)))
    const NE = Math.round(70 * E.q) + 10
    const R = []
    const mkE = () => ({ x: rnd(0, E.w), y: E.h + rnd(0, 40), vy: -rnd(0.3, 0.65) * E.h, vx: rnd(-20, 20), life: rnd(1.2, 2.4), age: rnd(-2, 0), s: rnd(3, 7), ph: rnd(0, TAU) })
    for (let i = 0; i < NE; i++) R.push(mkE())
    return {
      dur: 5.6,
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / 5.6, 0, 1), 0.07, 0.2)
        const glow = 0.85 + 0.15 * Math.sin(t * 6)
        const vg = ctx.createLinearGradient(0, E.h, 0, 0)
        vg.addColorStop(0, 'rgba(240,80,20,' + (0.5 * glow) + ')')
        vg.addColorStop(0.45, 'rgba(120,22,5,0.3)')
        vg.addColorStop(1, 'rgba(20,5,2,0.5)')
        dim(ctx, E, vg, fade)
        ctx.globalCompositeOperation = 'lighter'
        const ending = t > 5.6 - 1.3
        for (let i = 0; i < T.length; i++) {
          const f = T[i]
          f.age += dt
          if (f.age >= f.life) { if (ending) continue; T[i] = mk(0); continue }
          if (f.age < 0) continue
          if (E.lod > 1 && (i & 1)) continue
          const lt = f.age / f.life
          const y = f.y0 + f.vy * f.age
          const x = f.x + Math.sin(f.age * 5 + f.ph) * 12
          const S = f.s * (1 - lt * 0.72)
          ctx.globalAlpha = env3(lt, 0.12, 0.45) * 0.5 * fade
          ctx.drawImage(tongues[Math.min(4, (lt * 5) | 0)], x - S / 2, y - S * 0.62, S, S * 1.25)
        }
        for (let i = 0; i < R.length; i++) {
          const p = R[i]
          p.age += dt
          if (p.age >= p.life) { if (ending) continue; R[i] = mkE(); R[i].age = 0; continue }
          if (p.age < 0) continue
          p.y += p.vy * dt
          p.x += (p.vx + Math.sin(p.age * 7 + p.ph) * 30) * dt
          const lt = p.age / p.life
          ctx.globalAlpha = (1 - lt) * fade * (0.6 + 0.4 * Math.sin(p.age * 25 + p.ph))
          const S = p.s * 2.2
          ctx.drawImage(ember, p.x - S / 2, p.y - S / 2, S, S)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- AURORA: curtains rendered at 1/6 resolution, upscaled = free blur ----- */
  SCENES.aurora = E => {
    const lw = Math.max(60, Math.round(E.w / 6))
    const lh = Math.max(90, Math.round(E.h / 6))
    const buf = mkCanvas(lw, lh)
    const bx = buf.getContext('2d')
    const defs = [
      { c1: [0, 255, 160], c2: [0, 210, 255], y: 0.14, amp: 0.07, f: 2.2, sp: 0.55, H: 0.4, a: 0.55 },
      { c1: [0, 230, 255], c2: [160, 32, 240], y: 0.24, amp: 0.06, f: 1.6, sp: -0.38, H: 0.44, a: 0.45 },
      { c1: [80, 255, 120], c2: [0, 180, 255], y: 0.33, amp: 0.05, f: 2.8, sp: 0.72, H: 0.32, a: 0.4 }
    ]
    defs.forEach(d => {
      const g = bx.createLinearGradient(0, 0, 0, d.H * lh)
      g.addColorStop(0, rgba(d.c1, 0))
      g.addColorStop(0.3, rgba(d.c1, 0.95))
      g.addColorStop(0.7, rgba(d.c2, 0.6))
      g.addColorStop(1, rgba(d.c2, 0))
      d.g = g
    })
    const N = Math.round(60 * E.q) + 16
    const S = []
    for (let i = 0; i < N; i++) S.push({ x: rnd(0, E.w), y: rnd(0, E.h * 0.85), r: rnd(0.6, 1.7), ph: rnd(0, TAU), sp: rnd(1.2, 3) })
    const star = glowSprite([255, 255, 255], 16, 0.45)
    return {
      dur: 6.6,
      draw (ctx, t) {
        const fade = env3(clamp(t / 6.6, 0, 1), 0.08, 0.16)
        const bg = ctx.createLinearGradient(0, 0, 0, E.h)
        bg.addColorStop(0, '#0d1e2e')
        bg.addColorStop(1, '#050b14')
        dim(ctx, E, bg, 0.93 * fade)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < S.length; i++) {
          const s = S[i]
          ctx.globalAlpha = fade * (0.3 + 0.6 * Math.abs(Math.sin(t * s.sp + s.ph)))
          const d = s.r * 4
          ctx.drawImage(star, s.x - d / 2, s.y - d / 2, d, d)
        }
        bx.setTransform(1, 0, 0, 1, 0, 0)
        bx.globalCompositeOperation = 'source-over'
        bx.clearRect(0, 0, lw, lh)
        bx.globalCompositeOperation = 'lighter'
        const step = E.lod > 1 ? 3 : 2
        for (let k = 0; k < defs.length; k++) {
          const d = defs[k]
          bx.fillStyle = d.g
          for (let x = 0; x < lw; x += step) {
            const u = x / lw
            const yo = (d.y + Math.sin(u * d.f * TAU + t * d.sp) * d.amp + Math.sin(u * d.f * 1.7 * TAU - t * d.sp * 1.3) * d.amp * 0.5) * lh
            bx.globalAlpha = d.a * (0.55 + 0.45 * Math.sin(u * 9 + t * 1.3 + k))
            bx.setTransform(1, 0, 0, 1, x, yo)
            bx.fillRect(0, 0, step + 0.5, d.H * lh)
          }
        }
        ctx.globalAlpha = fade
        ctx.imageSmoothingEnabled = true
        ctx.drawImage(buf, 0, 0, E.w, E.h)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- SPOTLIGHT: beam sweeps onto the message, dust in the light ----- */
  SCENES.spotlight = E => {
    const start = { x: rnd(0.1, 0.9) * E.w, y: -0.08 * E.h }
    const N = Math.round(46 * E.q) + 8
    const motes = []
    for (let i = 0; i < N; i++) motes.push({ u: rnd(0, 1), v: rnd(-0.5, 0.5), sp: rnd(0.03, 0.09), s: rnd(1, 2.4), ph: rnd(0, TAU) })
    const halo = glowSprite([255, 255, 235], 128, 0.05)
    const dot = glowSprite([255, 255, 240], 16, 0.5)
    return {
      dur: 6,
      draw (ctx, t) {
        const r = measureTarget()
        const fade = env3(clamp(t / 6, 0, 1), 0.06, 0.14)
        const k = easeInOut(clamp(t / 1.1, 0, 1))
        const cx = lerp(start.x, r.cx, k) + Math.sin(t * 1.3) * 3 * k
        const cy = lerp(start.y, r.cy, k) + Math.cos(t * 1.1) * 2 * k
        const R = Math.max(r.w, r.h) * 0.62 + 34
        ctx.save()
        ctx.globalAlpha = 0.86 * fade
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, E.w, E.h)
        ctx.globalCompositeOperation = 'destination-out'
        ctx.globalAlpha = 1
        const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.6)
        g.addColorStop(0, 'rgba(0,0,0,1)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.fillRect(cx - R * 1.7, cy - R * 1.7, R * 3.4, R * 3.4)
        ctx.restore()
        ctx.globalCompositeOperation = 'lighter'
        const sx = cx + Math.sin(t * 0.7) * 30
        const sy = -40
        const cg = ctx.createLinearGradient(sx, sy, cx, cy)
        cg.addColorStop(0, 'rgba(255,255,240,0.55)')
        cg.addColorStop(1, 'rgba(255,255,220,0.12)')
        ctx.globalAlpha = 0.5 * fade
        ctx.fillStyle = cg
        ctx.beginPath()
        ctx.moveTo(sx - 12, sy)
        ctx.lineTo(sx + 12, sy)
        ctx.lineTo(cx + R, cy)
        ctx.lineTo(cx - R, cy)
        ctx.closePath()
        ctx.fill()
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i]
          const u = (m.u + t * m.sp) % 1
          const px = lerp(sx, cx, u) + m.v * lerp(24, R * 2, u) + Math.sin(t + m.ph) * 4
          const py = lerp(sy, cy, u)
          ctx.globalAlpha = fade * 0.7 * Math.sin(u * Math.PI)
          const d = m.s * 3
          ctx.drawImage(dot, px - d / 2, py - d / 2, d, d)
        }
        ctx.globalAlpha = 0.32 * fade * k
        ctx.drawImage(halo, cx - R * 1.5, cy - R * 1.5, R * 3, R * 3)
        ctx.globalCompositeOperation = 'source-over'
        if (r.real || E.preview) {
          ctx.globalAlpha = (0.5 + 0.3 * Math.sin(t * 3.4)) * fade * k
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'
          ctx.lineWidth = 2
          roundRectPath(ctx, r.x - 7, r.y - 7, r.w + 14, r.h + 14, 20)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- ECHO: copies of the message burst out and drift (DOM + WAAPI) ----- */
  SCENES.echo = E => {
    const r = measureTarget()
    const layer = D.createElement('div')
    layer.className = 'fx-echo-layer'
    E.box.appendChild(layer)
    let tpl = null
    const src = E.trgEl && E.trgEl.querySelector ? E.trgEl.querySelector('.text') : null
    if (src && src.textContent && src.textContent.trim()) {
      tpl = src.cloneNode(true)
      tpl.removeAttribute('id')
      tpl.className = 'fx-echo-text'
    } else {
      tpl = D.createElement('span')
      tpl.className = 'fx-echo-text'
      tpl.textContent = (E.text || '').trim() || (isEn() ? 'Hello' : 'سلام')
      try { if (W.EMOJIIMG && EMOJIIMG.walk) EMOJIIMG.walk(tpl) } catch (e) {}
    }
    tpl.querySelectorAll('.bubble-sticker, .msg-reacts, .reactions, .meta').forEach(n => n.remove())
    const N = Math.max(8, Math.round(24 * E.q))
    const anims = []
    const frag = D.createDocumentFragment()
    for (let i = 0; i < N; i++) {
      const b = D.createElement('div')
      b.className = 'echo-bubble'
      b.setAttribute('data-no-i18n', '1')
      b.appendChild(tpl.cloneNode(true))
      b.style.left = r.cx + 'px'
      b.style.top = r.cy + 'px'
      frag.appendChild(b)
      const sc = rnd(0.45, 1.15)
      const dx = rnd(0.06, 0.94) * E.w - r.cx
      const dy = rnd(0.07, 0.92) * E.h - r.cy
      const op = rnd(0.35, 0.95)
      const ex = dx + rnd(-24, 24)
      anims.push([b, [
        { transform: 'translate(-50%,-50%) translate(0px,0px) scale(0.3)', opacity: 0 },
        { transform: 'translate(-50%,-50%) translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + sc.toFixed(2) + ')', opacity: op, offset: 0.26 },
        { transform: 'translate(-50%,-50%) translate(' + ex.toFixed(1) + 'px,' + (dy - rnd(30, 70)).toFixed(1) + 'px) scale(' + sc.toFixed(2) + ')', opacity: op * 0.9, offset: 0.84 },
        { transform: 'translate(-50%,-50%) translate(' + ex.toFixed(1) + 'px,' + (dy - rnd(70, 110)).toFixed(1) + 'px) scale(' + (sc * 0.9).toFixed(2) + ')', opacity: 0 }
      ], { duration: 4300 + rnd(0, 500), delay: i * 42, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'both' }])
    }
    layer.appendChild(frag)
    const live = []
    anims.forEach(a => { try { live.push(a[0].animate(a[1], a[2])) } catch (e) {} })
    const ring = glowSprite([0, 122, 255], 128, 0.02)
    return {
      dur: 5.4,
      draw (ctx, t) {
        if (t > 1.2) return
        const k = t / 1.2
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = (1 - k) * 0.6
        const S = 80 + k * Math.max(E.w, E.h)
        ctx.drawImage(ring, r.cx - S / 2, r.cy - S / 2, S, S)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      },
      end () {
        live.forEach(a => { try { a.cancel() } catch (e) {} })
        if (layer.parentNode) layer.parentNode.removeChild(layer)
      }
    }
  }

  /* ----- SNOW: three depth layers, gusts of wind, a drift that builds up ----- */
  SCENES.snow = E => {
    const N = Math.round(200 * E.q) + 30
    const F = []
    for (let i = 0; i < N; i++) {
      const layer = i % 3
      const pre = i < N * 0.3
      F.push({
        x: rnd(0, E.w), y: pre ? rnd(-E.h * 0.1, E.h * 0.55) : rnd(-E.h * 0.5, -10), layer,
        s: layer === 0 ? rnd(1.2, 2.2) : layer === 1 ? rnd(2.4, 3.6) : rnd(11, 20),
        vy: (layer === 0 ? 32 : layer === 1 ? 58 : 88) * rnd(0.8, 1.25),
        ph: rnd(0, TAU), rot: rnd(0, TAU), vr: rnd(-1, 1), t0: pre ? 0 : rnd(0, 3)
      })
    }
    const flake = flakeSprite(28, E.dpr)
    const dot = glowSprite([235, 245, 255], 32, 0.4)
    const bumps = []
    for (let i = 0; i < 7; i++) bumps.push({ f: rnd(0.004, 0.02), ph: rnd(0, TAU), a: rnd(0.2, 0.5) })
    return {
      dur: 6.4,
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / 6.4, 0, 1), 0.06, 0.16)
        const bg = ctx.createLinearGradient(0, 0, 0, E.h)
        bg.addColorStop(0, 'rgba(10,22,44,0.62)')
        bg.addColorStop(1, 'rgba(30,50,80,0.3)')
        dim(ctx, E, bg, fade)
        const wind = Math.sin(t * 0.6) * 30 + Math.sin(t * 1.7) * 12
        for (let i = 0; i < F.length; i++) {
          const f = F[i]
          if (t < f.t0) continue
          f.y += f.vy * dt
          f.x += (wind * (0.4 + f.layer * 0.35) + Math.sin(t * 1.2 + f.ph) * 14) * dt
          f.rot += f.vr * dt
          if (f.y > E.h + 24) { if (t < 4.4) { f.y = rnd(-40, -10); f.x = rnd(0, E.w) } else continue }
          if (f.x < -24) f.x += E.w + 48
          else if (f.x > E.w + 24) f.x -= E.w + 48
          if (E.lod > 1 && (i & 1)) continue
          ctx.globalAlpha = fade * (f.layer === 0 ? 0.55 : f.layer === 1 ? 0.8 : 0.95)
          if (f.layer === 2) {
            ctx.save()
            ctx.translate(f.x, f.y)
            ctx.rotate(f.rot)
            ctx.drawImage(flake, -f.s / 2, -f.s / 2, f.s, f.s)
            ctx.restore()
          } else {
            const S = f.s * 3
            ctx.drawImage(dot, f.x - S / 2, f.y - S / 2, S, S)
          }
        }
        const grow = easeOut(clamp(t / 5, 0, 1))
        const base = (6 + 22 * grow)
        ctx.globalAlpha = 0.9 * fade
        const sg = ctx.createLinearGradient(0, E.h - base * 2, 0, E.h)
        sg.addColorStop(0, 'rgba(255,255,255,0.95)')
        sg.addColorStop(1, 'rgba(215,230,250,0.95)')
        ctx.fillStyle = sg
        ctx.beginPath()
        ctx.moveTo(0, E.h)
        for (let x = 0; x <= E.w + 8; x += 8) {
          let hgt = 1
          for (let j = 0; j < bumps.length; j++) hgt += Math.sin(x * bumps[j].f + bumps[j].ph) * bumps[j].a * 0.4
          ctx.lineTo(x, E.h - base * hgt)
        }
        ctx.lineTo(E.w, E.h)
        ctx.closePath()
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- SPARKLES: star glints bloom around the message, magic dust orbits ----- */
  SCENES.sparkles = E => {
    const pal = [[255, 255, 255], [255, 230, 140], [180, 220, 255], [255, 180, 240], [200, 255, 220]]
    const sprites = pal.map(c => starSprite(c, 64))
    const dust = pal.map(c => glowSprite(c, 32, 0.3))
    const N = Math.round(110 * E.q) + 20
    const G = []
    for (let i = 0; i < N; i++) {
      const near = i < N * 0.45
      G.push({ near, ang: rnd(0, TAU), rad: rnd(16, 150), x: rnd(0.03, 0.97), y: rnd(0.03, 0.97), t0: near ? rnd(0, 1.8) : rnd(0.3, 3.3), life: rnd(0.6, 1.3), s: rnd(10, 30), ci: rndi(0, 4), rot: rnd(0, TAU), vr: rnd(-2.5, 2.5) })
    }
    const ND = Math.round(46 * E.q) + 10
    const O = []
    for (let i = 0; i < ND; i++) O.push({ a0: rnd(0, TAU), r0: rnd(8, 40), sp: rnd(1.6, 3.2) * (i % 2 ? 1 : -1), t0: rnd(0, 1.2), life: rnd(1.6, 2.8), ci: rndi(0, 4), s: rnd(4, 9) })
    return {
      dur: 4.8,
      draw (ctx, t) {
        const r = measureTarget()
        const fade = env3(clamp(t / 4.8, 0, 1), 0.06, 0.18)
        dim(ctx, E, 'rgb(12,8,30)', 0.34 * fade)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < G.length; i++) {
          const g = G[i]
          const lt = (t - g.t0) / g.life
          if (lt <= 0 || lt >= 1) continue
          if (E.lod > 1 && (i & 1)) continue
          const x = g.near ? r.cx + Math.cos(g.ang) * (r.w * 0.5 + g.rad * 0.6 + lt * 26) : g.x * E.w
          const y = g.near ? r.cy + Math.sin(g.ang) * (r.h * 0.5 + g.rad * 0.45 + lt * 18) : g.y * E.h
          const s = g.s * Math.sin(lt * Math.PI)
          ctx.globalAlpha = fade * Math.sin(lt * Math.PI)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(g.rot + g.vr * lt)
          ctx.drawImage(sprites[g.ci], -s / 2, -s / 2, s, s)
          ctx.restore()
        }
        for (let i = 0; i < O.length; i++) {
          const o = O[i]
          const lt = (t - o.t0) / o.life
          if (lt <= 0 || lt >= 1) continue
          const a = o.a0 + (t - o.t0) * o.sp
          const rad = o.r0 + lt * Math.max(r.w, 120) * 0.9
          const x = r.cx + Math.cos(a) * rad
          const y = r.cy + Math.sin(a) * rad * 0.55
          ctx.globalAlpha = fade * env3(lt, 0.1, 0.5)
          ctx.drawImage(dust[o.ci], x - o.s, y - o.s, o.s * 2, o.s * 2)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- BUBBLES: iridescent soap bubbles that wobble, rise and pop ----- */
  SCENES.bubbles = E => {
    const hues = [190, 250, 310, 40]
    const sprites = hues.map(h => soapSprite(96, E.dpr, h))
    const N = Math.round(40 * E.q) + 8
    const B = []
    for (let i = 0; i < N; i++) {
      const size = rnd(26, 92)
      B.push({ spr: sprites[i % sprites.length], size, x: rnd(0.04, 0.96) * E.w, y: E.h + size + rnd(0, 0.45) * E.h, vy: -rnd(0.12, 0.24) * E.h * Math.pow(60 / size, 0.25), ph: rnd(0, TAU), wob: rnd(2, 4), popY: rnd(0.05, 0.55) * E.h, t0: rnd(0, 2.4), popped: false })
    }
    const pops = []
    return {
      dur: 6.2,
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / 6.2, 0, 1), 0.06, 0.15)
        dim(ctx, E, 'rgb(0,18,38)', 0.28 * fade)
        for (let i = 0; i < B.length; i++) {
          const b = B[i]
          if (t < b.t0 || b.popped) continue
          b.y += b.vy * dt
          b.x += Math.sin(t * 1.3 + b.ph) * 18 * dt
          if (b.y < b.popY && t > b.t0 + 0.6) {
            b.popped = true
            const drops = []
            for (let j = 0; j < 8; j++) { const a = j / 8 * TAU + rnd(-0.2, 0.2); drops.push({ vx: Math.cos(a) * rnd(60, 140), vy: Math.sin(a) * rnd(60, 140), x: b.x, y: b.y }) }
            pops.push({ x: b.x, y: b.y, r: b.size / 2, t: 0, drops })
            continue
          }
          const sx = 1 + Math.sin(t * b.wob + b.ph) * 0.05
          const sy = 1 - Math.sin(t * b.wob + b.ph) * 0.05
          ctx.globalAlpha = 0.92 * fade
          ctx.drawImage(b.spr, b.x - b.size * sx / 2, b.y - b.size * sy / 2, b.size * sx, b.size * sy)
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'
        ctx.fillStyle = 'rgba(220,240,255,0.9)'
        for (let i = pops.length - 1; i >= 0; i--) {
          const p = pops[i]
          p.t += dt
          const k = p.t / 0.32
          if (k >= 1) { pops.splice(i, 1); continue }
          ctx.globalAlpha = (1 - k) * fade
          ctx.lineWidth = 2 * (1 - k) + 0.5
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.r * (1 + k * 0.6), 0, TAU)
          ctx.stroke()
          for (let j = 0; j < p.drops.length; j++) {
            const d = p.drops[j]
            d.x += d.vx * dt
            d.y += d.vy * dt + 160 * dt * k
            ctx.fillRect(d.x - 1.2, d.y - 1.2, 2.4, 2.4)
          }
        }
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- PETALS: cherry blossom petals drifting with a 3D flip ----- */
  SCENES.petals = E => {
    const cols = [[255, 183, 197], [255, 160, 190], [255, 205, 215], [250, 140, 170]]
    const sprites = cols.map(c => petalSprite(c, E.dpr))
    const N = Math.round(72 * E.q) + 12
    const P = []
    for (let i = 0; i < N; i++) {
      const pre = i < N * 0.25
      P.push({ spr: sprites[i % sprites.length], x: rnd(-0.25, 1) * E.w, y: pre ? rnd(-0.1, 0.5) * E.h : rnd(-0.5 * E.h, -20), vx: rnd(28, 70), vy: rnd(50, 95), fl: rnd(0, TAU), vf: rnd(2, 5), rot: rnd(0, TAU), vr: rnd(-1.6, 1.6), s: rnd(0.7, 1.35), ph: rnd(0, TAU), t0: pre ? 0 : rnd(0, 3) })
    }
    return {
      dur: 6.4,
      draw (ctx, t, dt) {
        const fade = env3(clamp(t / 6.4, 0, 1), 0.06, 0.16)
        const vg = ctx.createRadialGradient(E.w / 2, E.h * 0.3, 0, E.w / 2, E.h * 0.3, Math.max(E.w, E.h))
        vg.addColorStop(0, 'rgba(255,170,200,0.18)')
        vg.addColorStop(1, 'rgba(40,8,24,0.42)')
        dim(ctx, E, vg, fade)
        const dpr = E.dpr
        const gust = Math.sin(t * 0.8) * 26
        for (let i = 0; i < P.length; i++) {
          const p = P[i]
          if (t < p.t0) continue
          p.x += (p.vx + gust + Math.sin(t * 1.4 + p.ph) * 22) * dt
          p.y += p.vy * dt
          p.fl += p.vf * dt
          p.rot += p.vr * dt
          if (p.y > E.h + 30) { if (t < 4.6) { p.y = rnd(-60, -20); p.x = rnd(-0.25, 0.9) * E.w } else continue }
          if (E.lod > 1 && (i & 1)) continue
          const sx = Math.cos(p.fl) * p.s
          const cs = Math.cos(p.rot)
          const sn = Math.sin(p.rot)
          ctx.globalAlpha = fade * 0.95
          ctx.setTransform(cs * sx * dpr, sn * sx * dpr, -sn * p.s * dpr, cs * p.s * dpr, p.x * dpr, p.y * dpr)
          ctx.drawImage(p.spr, -p.spr.__w / 2, -p.spr.__h / 2, p.spr.__w, p.spr.__h)
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- EMOJI RAIN: the message's own emoji (Apple set) rain and bounce ----- */
  SCENES.emojirain = E => {
    let list = emojisIn(E.text)
    if (!list.length && E.trgEl && E.trgEl.querySelectorAll) {
      E.trgEl.querySelectorAll('img.e-img').forEach(im => { if (im.alt && list.indexOf(im.alt) < 0 && list.length < 6) list.push(im.alt) })
    }
    if (!list.length) list = ['😂', '🎉', '😍', '🔥', '👏', '🥳']
    const sprites = list.map(e => emojiSprite(e, 96))
    const N = Math.round(52 * E.q) + 12
    const P = []
    for (let i = 0; i < N; i++) {
      const hero = Math.random() < 0.08
      const s = hero ? rnd(78, 108) : rnd(32, 60)
      P.push({ spr: sprites[i % sprites.length], x: rnd(0.04, 0.96) * E.w, y: -rnd(40, E.h * 0.9), vy: rnd(0, 90), s, rot: rnd(-0.5, 0.5), vr: rnd(-2.2, 2.2), t0: rnd(0, 2.2), rest: false })
    }
    const g = E.h * 1.25
    return {
      dur: 5.8,
      ready: () => sprites.every(s => s.ready),
      draw (ctx, t, dt) {
        const out = t > 4.9 ? 1 - (t - 4.9) / 0.9 : 1
        for (let i = 0; i < P.length; i++) {
          const p = P[i]
          if (t < p.t0) continue
          if (!p.rest) {
            p.vy += g * dt
            p.y += p.vy * dt
            p.rot += p.vr * dt
            const floor = E.h - p.s / 2 - 6
            if (p.y > floor) {
              p.y = floor
              p.vy = -p.vy * 0.38
              p.vr *= 0.55
              if (Math.abs(p.vy) < 60) { p.vy = 0; p.rest = true }
            }
          }
          if (p.y < -p.s) continue
          ctx.globalAlpha = Math.max(0, out)
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.drawImage(p.spr.c, -p.s / 2, -p.s / 2, p.s, p.s)
          ctx.restore()
        }
        ctx.globalAlpha = 1
      }
    }
  }

  /* shake an element briefly (compositor-only transform animation) */
  function shakeEl (el, px, ms) {
    if (!el || !el.animate || reducedMotion()) return
    const k = []
    const n = 9
    for (let i = 0; i <= n; i++) {
      const f = 1 - i / n
      const x = i === n ? 0 : (i % 2 ? -1 : 1) * px * f
      const y = i === n ? 0 : (i % 3 === 0 ? 1 : -1) * px * 0.5 * f
      k.push({ transform: 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)' })
    }
    try { el.animate(k, { duration: ms || 460, easing: 'linear' }) } catch (e) {}
  }

  /* ----- SHOCKWAVE: impact flash, expanding rings, debris, screen shake ----- */
  SCENES.shockwave = E => {
    const r0 = measureTarget()
    const waves = [0, 0.15, 0.32, 1.5, 1.66]
    const N = Math.round(80 * E.q) + 16
    const P = []
    const cols = [[255, 255, 255], [140, 220, 255], [255, 200, 120]]
    const sprites = cols.map(c => glowSprite(c, 32, 0.3))
    for (let i = 0; i < N; i++) {
      const a = rnd(0, TAU)
      const sp = rnd(0.35, 1.1) * Math.max(E.w, E.h)
      P.push({ x: r0.cx, y: r0.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.6, 1.2), s: rnd(5, 12), ci: i % 3, t0: i < N * 0.7 ? 0 : 1.5, age: 0 })
    }
    const flash = glowSprite([255, 255, 255], 256, 0.15)
    const target = E.preview ? E.trgEl : (D.getElementById('messages') || null)
    shakeEl(target, E.preview ? 5 : 7, 480)
    let shook2 = false
    const maxR = Math.hypot(E.w, E.h)
    return {
      dur: 3.4,
      draw (ctx, t, dt) {
        const r = measureTarget()
        if (!shook2 && t > 1.5) { shook2 = true; shakeEl(target, 4, 360) }
        const darkness = 0.6 * Math.exp(-t * 1.6) + 0.3 * Math.exp(-Math.pow((t - 1.55) * 3, 2))
        dim(ctx, E, 'rgb(4,8,20)', darkness)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < waves.length; i++) {
          const k = (t - waves[i]) / 1.05
          if (k <= 0 || k >= 1) continue
          const R = 20 + easeOut(k) * maxR * (i >= 3 ? 0.55 : 0.9)
          ctx.globalAlpha = (1 - k) * (i >= 3 ? 0.55 : 0.85)
          ctx.lineWidth = 16 * (1 - k) + 1
          ctx.strokeStyle = 'rgba(170,230,255,0.9)'
          ctx.beginPath()
          ctx.arc(r.cx, r.cy, R, 0, TAU)
          ctx.stroke()
          ctx.lineWidth = 3 * (1 - k) + 0.5
          ctx.strokeStyle = 'rgba(255,255,255,0.95)'
          ctx.beginPath()
          ctx.arc(r.cx, r.cy, R * 0.97, 0, TAU)
          ctx.stroke()
        }
        const fk = t < 0.3 ? 1 - t / 0.3 : (t > 1.5 && t < 1.75 ? 1 - (t - 1.5) / 0.25 : 0)
        if (fk > 0) {
          const S = 160 + (1 - fk) * 260
          ctx.globalAlpha = fk * 0.9
          ctx.drawImage(flash, r.cx - S / 2, r.cy - S / 2, S, S)
        }
        for (let i = 0; i < P.length; i++) {
          const p = P[i]
          if (t < p.t0) continue
          p.age += dt
          const lt = p.age / p.life
          if (lt >= 1) continue
          const k = Math.exp(-3.4 * dt)
          p.vx *= k
          p.vy *= k
          p.x += p.vx * dt
          p.y += p.vy * dt
          ctx.globalAlpha = 1 - lt
          const S = p.s * (1 - lt * 0.5)
          ctx.drawImage(sprites[p.ci], p.x - S / 2, p.y - S / 2, S, S)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- WARP: hyperspace star streaks out of the message ----- */
  SCENES.warp = E => {
    const N = Math.round(190 * E.q) + 40
    const S = []
    const spawn = (s, z) => { s.x = rnd(-1, 1); s.y = rnd(-1, 1); s.z = z; s.pz = z; return s }
    for (let i = 0; i < N; i++) S.push(spawn({}, rnd(0.15, 1)))
    const speed = t => (t < 0.3 ? t / 0.3 * 0.2 : t < 2.2 ? 0.2 + easeIn((t - 0.3) / 1.9) * 1.7 : t < 3.0 ? 1.9 : Math.max(0, 1.9 * (1 - (t - 3.0) / 0.9)))
    const tunnel = glowSprite([80, 140, 255], 256, 0.05)
    const flash = glowSprite([220, 235, 255], 256, 0.2)
    const bucket = [[], [], []]
    return {
      dur: 4.2,
      draw (ctx, t, dt) {
        const r = measureTarget()
        const fade = env3(clamp(t / 4.2, 0, 1), 0.05, 0.12)
        dim(ctx, E, 'rgb(2,4,14)', 0.9 * fade)
        ctx.globalCompositeOperation = 'lighter'
        const v = speed(t)
        ctx.globalAlpha = (0.25 + v * 0.25) * fade
        const TS = Math.max(E.w, E.h) * (0.6 + v * 0.3)
        ctx.drawImage(tunnel, r.cx - TS / 2, r.cy - TS / 2, TS, TS)
        const f = Math.max(E.w, E.h) * 0.42
        bucket[0].length = bucket[1].length = bucket[2].length = 0
        for (let i = 0; i < S.length; i++) {
          const s = S[i]
          s.pz = s.z
          s.z -= v * dt * 0.9
          if (s.z <= 0.03) { if (t < 3.1) spawn(s, 1); else { s.z = -1; continue } }
          if (s.z < 0) continue
          const lvl = s.z < 0.33 ? 2 : (s.z < 0.66 ? 1 : 0)
          bucket[lvl].push(s)
        }
        ctx.lineCap = 'round'
        for (let b = 0; b < 3; b++) {
          const arr = bucket[b]
          if (!arr.length) continue
          ctx.globalAlpha = fade * (0.35 + b * 0.3)
          ctx.lineWidth = 0.8 + b * 0.9
          ctx.strokeStyle = b === 2 ? 'rgb(235,242,255)' : 'rgb(150,190,255)'
          ctx.beginPath()
          for (let i = 0; i < arr.length; i++) {
            const s = arr[i]
            const x = r.cx + s.x / s.z * f
            const y = r.cy + s.y / s.z * f
            const px = r.cx + s.x / Math.max(s.pz, s.z + 0.004) * f
            const py = r.cy + s.y / Math.max(s.pz, s.z + 0.004) * f
            ctx.moveTo(px, py)
            ctx.lineTo(x, y)
          }
          ctx.stroke()
        }
        if (t > 2.9 && t < 3.5) {
          const k = (t - 2.9) / 0.6
          ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8 * fade
          const FS = Math.max(E.w, E.h) * 1.4
          ctx.drawImage(flash, r.cx - FS / 2, r.cy - FS / 2, FS, FS)
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }

  /* ----- RAINBOW: an arc paints itself across the sky, with glints and clouds ----- */
  SCENES.rainbow = E => {
    const bands = [[255, 59, 48], [255, 149, 0], [255, 214, 10], [52, 199, 89], [0, 199, 190], [0, 122, 255], [175, 82, 222]]
    const cx = E.w / 2
    const cy = E.h * 0.8
    const R = Math.max(E.w * 0.6, E.h * 0.42)
    const bw = Math.max(8, R * 0.045)
    const N = Math.round(44 * E.q) + 10
    const G = []
    for (let i = 0; i < N; i++) G.push({ u: rnd(0.02, 0.98), off: rnd(-3.5, 3.5) * bw, t0: 0, life: rnd(0.6, 1.2), s: rnd(10, 24), ph: rnd(0, 1) })
    const star = starSprite([255, 255, 255], 64)
    const cloud = blobSprite([255, 255, 255], 128, 0.9)
    const puffs = []
    ;[-1, 1].forEach(side => { for (let i = 0; i < 5; i++) puffs.push({ side, dx: rnd(-0.6, 0.6) * R * 0.22, dy: rnd(-0.25, 0.1) * R * 0.18, s: rnd(0.5, 1) * R * 0.32, t0: 1.2 + rnd(0, 0.4) }) })
    return {
      dur: 5.6,
      draw (ctx, t) {
        const fade = env3(clamp(t / 5.6, 0, 1), 0.05, 0.16)
        dim(ctx, E, 'rgb(8,16,34)', 0.35 * fade)
        const rev = easeOut(clamp((t - 0.15) / 1.5, 0, 1))
        const end = Math.PI + Math.PI * rev
        ctx.lineCap = 'butt'
        ctx.globalAlpha = 0.12 * fade
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = bw * 9
        ctx.beginPath()
        ctx.arc(cx, cy, R - bw * 3, Math.PI, end)
        ctx.stroke()
        const shimmer = 0.85 + 0.15 * Math.sin(t * 2.4)
        ctx.lineWidth = bw + 0.6
        for (let i = 0; i < bands.length; i++) {
          ctx.globalAlpha = 0.7 * fade * shimmer
          ctx.strokeStyle = rgb(bands[i])
          ctx.beginPath()
          ctx.arc(cx, cy, R - i * bw, Math.PI, end)
          ctx.stroke()
        }
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < G.length; i++) {
          const g = G[i]
          if (g.u > rev) continue
          const lt = ((t * 0.9 + g.ph) % g.life) / g.life
          const a = Math.PI + Math.PI * g.u
          const rr = R - bw * 3 + g.off
          const x = cx + Math.cos(a) * rr
          const y = cy + Math.sin(a) * rr
          const s = g.s * Math.sin(lt * Math.PI)
          ctx.globalAlpha = fade * Math.sin(lt * Math.PI) * 0.9
          ctx.drawImage(star, x - s / 2, y - s / 2, s, s)
        }
        ctx.globalCompositeOperation = 'source-over'
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i]
          const k = easeOutBack(clamp((t - p.t0) / 0.6, 0, 1))
          if (k <= 0) continue
          const x = cx + p.side * (R - bw * 3) + p.dx
          const y = cy - 4 + p.dy
          const S = p.s * k
          ctx.globalAlpha = 0.85 * fade
          ctx.drawImage(cloud, x - S / 2, y - S / 2, S, S * 0.8)
        }
        ctx.globalAlpha = 1
      }
    }
  }

  /* ----- DISCO: mirror ball, spinning light spots, beat pulses ----- */
  function discoBall (dpr) {
    const k = 'disco' + dpr
    let s = SPR.get(k)
    if (s) return s
    const R = 34
    s = mkCanvas(R * 2 * dpr, R * 2 * dpr)
    const x = s.getContext('2d')
    x.scale(dpr, dpr)
    x.save()
    x.beginPath()
    x.arc(R, R, R, 0, TAU)
    x.clip()
    x.fillStyle = '#9aa3b5'
    x.fillRect(0, 0, R * 2, R * 2)
    const step = 6
    for (let yy = 0; yy < R * 2; yy += step) {
      for (let xx = 0; xx < R * 2; xx += step) {
        const l = 45 + Math.random() * 50
        x.fillStyle = 'hsl(220,12%,' + l + '%)'
        x.fillRect(xx + 0.5, yy + 0.5, step - 1, step - 1)
      }
    }
    const g = x.createRadialGradient(R * 0.65, R * 0.55, 2, R, R, R)
    g.addColorStop(0, 'rgba(255,255,255,0.75)')
    g.addColorStop(0.5, 'rgba(255,255,255,0)')
    g.addColorStop(1, 'rgba(0,0,20,0.55)')
    x.fillStyle = g
    x.fillRect(0, 0, R * 2, R * 2)
    x.restore()
    s.__r = R
    SPR.set(k, s)
    return s
  }
  SCENES.disco = E => {
    const ball = discoBall(E.dpr)
    const bxp = E.w / 2
    const byp = Math.min(96, E.h * 0.13)
    const N = Math.round(64 * E.q) + 12
    const spots = []
    for (let i = 0; i < N; i++) spots.push({ a: rnd(0, TAU), r: rnd(0.18, 1.05) * Math.max(E.w, E.h) * 0.7, sp: rnd(0.25, 0.6), e: rnd(0.45, 0.9), hue: rndi(0, 11) * 30, s: rnd(10, 26) })
    const spr = {}
    const get = h => spr[h] || (spr[h] = glowSprite(hslToRgb(h / 360, 1, 0.6), 64, 0.15))
    return {
      dur: 6.2,
      draw (ctx, t) {
        const fade = env3(clamp(t / 6.2, 0, 1), 0.06, 0.14)
        dim(ctx, E, 'rgb(10,4,24)', 0.82 * fade)
        const beat = 0.6 + 0.4 * Math.exp(-((t % 0.5) * 9))
        ctx.globalCompositeOperation = 'lighter'
        ctx.lineWidth = 1
        for (let i = 0; i < spots.length; i++) {
          const s = spots[i]
          const a = s.a + t * s.sp
          const x = bxp + Math.cos(a) * s.r
          const y = byp + Math.abs(Math.sin(a)) * s.r * s.e + s.r * 0.2
          if (E.lod === 1 && i % 5 === 0) {
            ctx.globalAlpha = 0.1 * fade * beat
            ctx.strokeStyle = 'rgba(255,255,255,0.8)'
            ctx.beginPath()
            ctx.moveTo(bxp, byp)
            ctx.lineTo(x, y)
            ctx.stroke()
          }
          const S = s.s * (0.8 + beat * 0.5)
          ctx.globalAlpha = fade * (0.55 + 0.45 * beat)
          ctx.drawImage(get((s.hue + Math.floor(t * 2) * 30) % 360), x - S / 2, y - S / 2, S, S)
        }
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = fade
        ctx.strokeStyle = 'rgba(200,200,220,0.6)'
        ctx.beginPath()
        ctx.moveTo(bxp, 0)
        ctx.lineTo(bxp, byp - ball.__r)
        ctx.stroke()
        const sway = Math.sin(t * 1.6) * 0.05
        ctx.save()
        ctx.translate(bxp, byp)
        ctx.rotate(sway)
        ctx.drawImage(ball, -ball.__r, -ball.__r, ball.__r * 2, ball.__r * 2)
        ctx.restore()
        ctx.globalCompositeOperation = 'lighter'
        const hx = bxp + Math.cos(t * 2.2) * ball.__r * 0.5
        ctx.globalAlpha = 0.7 * fade * beat
        ctx.drawImage(get(0 + 0), hx - 10, byp - 18, 20, 20)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  }
  function hslToRgb (h, s, l) {
    let r, g, b
    if (s === 0) { r = g = b = l } else {
      const hue2rgb = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p }
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s
      const p = 2 * l - q
      r = hue2rgb(p, q, h + 1 / 3)
      g = hue2rgb(p, q, h)
      b = hue2rgb(p, q, h - 1 / 3)
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
  }

  function playScreenFx (id, opts) {
    if (!SCENES[id]) return false
    return fxStart(id, opts)
  }

  /* ========================================================= bubble effects */
  /* Pure WAAPI transform/opacity keyframes: they run on the compositor, so a
     busy main thread (new messages rendering, images decoding) can't make
     them stutter. Keyframe easings shape each segment; the timeline is
     linear. `at` fires one-shot extras (dust, confetti) at a fraction. */
  const P800 = 'perspective(800px) '
  const BFX = {
    slam: {
      dur: 880,
      kf: [
        { transform: 'translateY(-34px) scale(2.5) rotate(-5deg)', opacity: 0, offset: 0, easing: 'cubic-bezier(.55,0,.85,.35)' },
        { transform: 'translateY(0) scale(0.92) rotate(1.2deg)', opacity: 1, offset: 0.42, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'translateY(0) scale(1.035) rotate(-0.4deg)', opacity: 1, offset: 0.64, easing: 'ease-in-out' },
        { transform: 'translateY(0) scale(0.995) rotate(0deg)', opacity: 1, offset: 0.82, easing: 'ease-out' },
        { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1, offset: 1 }
      ],
      at: [[0.42, 'impact']]
    },
    loud: {
      dur: 1250,
      kf: [
        { transform: 'scale(0.35) rotate(0deg)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
        { transform: 'scale(1.42) rotate(0deg)', opacity: 1, offset: 0.2 },
        { transform: 'scale(1.42) rotate(-3.4deg)', opacity: 1, offset: 0.28 },
        { transform: 'scale(1.42) rotate(3.2deg)', opacity: 1, offset: 0.36 },
        { transform: 'scale(1.41) rotate(-2.6deg)', opacity: 1, offset: 0.44 },
        { transform: 'scale(1.4) rotate(1.8deg)', opacity: 1, offset: 0.52 },
        { transform: 'scale(1.38) rotate(-0.8deg)', opacity: 1, offset: 0.6, easing: 'cubic-bezier(.3,1.35,.5,1)' },
        { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 0.86 },
        { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 1 }
      ]
    },
    gentle: {
      dur: 1750,
      kf: [
        { transform: 'scale(0.38)', opacity: 0, offset: 0, easing: 'cubic-bezier(.3,.1,.3,1)' },
        { transform: 'scale(0.55)', opacity: 1, offset: 0.3, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: 'scale(1)', opacity: 1, offset: 1 }
      ]
    },
    invisible: {
      dur: 520,
      kf: [
        { transform: 'scale(0.94)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'scale(1)', opacity: 1, offset: 1 }
      ]
    },
    jelly: {
      dur: 1050,
      kf: [
        { transform: 'scale(0.4, 0.4)', opacity: 0, offset: 0, easing: 'cubic-bezier(.3,1.5,.6,1)' },
        { transform: 'scale(1.17, 0.85)', opacity: 1, offset: 0.24, easing: 'ease-in-out' },
        { transform: 'scale(0.89, 1.11)', opacity: 1, offset: 0.4, easing: 'ease-in-out' },
        { transform: 'scale(1.06, 0.95)', opacity: 1, offset: 0.56, easing: 'ease-in-out' },
        { transform: 'scale(0.97, 1.03)', opacity: 1, offset: 0.72, easing: 'ease-in-out' },
        { transform: 'scale(1.01, 0.99)', opacity: 1, offset: 0.86, easing: 'ease-out' },
        { transform: 'scale(1, 1)', opacity: 1, offset: 1 }
      ]
    },
    pop: {
      dur: 720,
      kf: [
        { transform: 'scale(0.15)', opacity: 0, offset: 0, easing: 'cubic-bezier(.3,1.6,.5,1)' },
        { transform: 'scale(1.24)', opacity: 1, offset: 0.4, easing: 'ease-in-out' },
        { transform: 'scale(0.93)', opacity: 1, offset: 0.62, easing: 'ease-in-out' },
        { transform: 'scale(1.03)', opacity: 1, offset: 0.8, easing: 'ease-out' },
        { transform: 'scale(1)', opacity: 1, offset: 1 }
      ],
      at: [[0.34, 'pop']]
    },
    float: {
      dur: 2100,
      kf: [
        { transform: 'translateY(48px) scale(0.92) rotate(0deg)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'translateY(-12px) scale(1.02) rotate(-0.5deg)', opacity: 1, offset: 0.34, easing: 'ease-in-out' },
        { transform: 'translateY(5px) scale(1) rotate(0.6deg)', opacity: 1, offset: 0.55, easing: 'ease-in-out' },
        { transform: 'translateY(-3px) scale(1) rotate(-0.3deg)', opacity: 1, offset: 0.76, easing: 'ease-in-out' },
        { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1, offset: 1 }
      ]
    },
    shake: {
      dur: 980,
      kf: [
        { transform: 'translateX(0) scale(0.7) rotate(0deg)', opacity: 0, offset: 0, easing: 'ease-out' },
        { transform: 'translateX(0) scale(1.06) rotate(0deg)', opacity: 1, offset: 0.14 },
        { transform: 'translateX(-10px) scale(1.04) rotate(-2.2deg)', opacity: 1, offset: 0.23 },
        { transform: 'translateX(10px) scale(1.04) rotate(2.2deg)', opacity: 1, offset: 0.32 },
        { transform: 'translateX(-8px) scale(1.03) rotate(-1.6deg)', opacity: 1, offset: 0.41 },
        { transform: 'translateX(8px) scale(1.02) rotate(1.6deg)', opacity: 1, offset: 0.5 },
        { transform: 'translateX(-5px) scale(1.01) rotate(-0.8deg)', opacity: 1, offset: 0.61 },
        { transform: 'translateX(4px) scale(1) rotate(0.5deg)', opacity: 1, offset: 0.73 },
        { transform: 'translateX(-1.5px) scale(1) rotate(0deg)', opacity: 1, offset: 0.86 },
        { transform: 'translateX(0) scale(1) rotate(0deg)', opacity: 1, offset: 1 }
      ],
      at: [[0.2, 'buzz']]
    },
    glow: {
      dur: 700,
      kf: [
        { transform: 'scale(0.86)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        { transform: 'scale(1.04)', opacity: 1, offset: 0.4, easing: 'ease-out' },
        { transform: 'scale(1)', opacity: 1, offset: 1 }
      ],
      at: [[0.08, 'spark']],
      extra: glowExtra
    },
    flip: {
      dur: 1150,
      kf: [
        { transform: P800 + 'rotateY(-100deg) scale(0.8)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.75,.3,1.1)' },
        { transform: P800 + 'rotateY(18deg) scale(1.03)', opacity: 1, offset: 0.48, easing: 'ease-in-out' },
        { transform: P800 + 'rotateY(-7deg) scale(1)', opacity: 1, offset: 0.7, easing: 'ease-in-out' },
        { transform: P800 + 'rotateY(2deg) scale(1)', opacity: 1, offset: 0.86, easing: 'ease-out' },
        { transform: P800 + 'rotateY(0deg) scale(1)', opacity: 1, offset: 1 }
      ]
    },
    shimmer: {
      dur: 520,
      kf: [
        { transform: 'scale(0.92)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'scale(1)', opacity: 1, offset: 1 }
      ],
      extra: shimmerExtra
    }
  }

  function rectOf (el) {
    try {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return { x: r.left, y: r.top, w: r.width, h: r.height }
    } catch (e) {}
    return null
  }
  /* Grow out of the side the bubble is anchored to (works for LTR and RTL). */
  function sideOrigin (el) {
    try {
      const r = el.getBoundingClientRect()
      const box = (el.closest && el.closest('#messages, .sfe2-preview')) || D.body
      const br = box.getBoundingClientRect()
      if (!r.width || !br.width) return 'center bottom'
      const right = (r.left + r.width / 2) > (br.left + br.width / 2)
      return (right ? '100%' : '0%') + ' 100%'
    } catch (e) { return 'center bottom' }
  }

  /* The conversation jolts a little when a SLAM lands. */
  function nudgeNeighbours (el) {
    const msg = el.closest && el.closest('.msg')
    if (!msg || reducedMotion()) return
    const list = []
    let p = msg.previousElementSibling
    for (let i = 0; p && list.length < 9 && i < 16; i++, p = p.previousElementSibling) if (p.classList && p.classList.contains('msg')) list.push(p)
    let n = msg.nextElementSibling
    for (let i = 0; n && i < 4; i++, n = n.nextElementSibling) if (n.classList && n.classList.contains('msg')) list.push(n)
    for (let i = 0; i < list.length; i++) {
      const amp = Math.max(1.5, 6 - i * 0.55)
      try {
        list[i].animate([
          { transform: 'translateY(0)' },
          { transform: 'translateY(' + amp.toFixed(1) + 'px)', offset: 0.28 },
          { transform: 'translateY(' + (-amp * 0.35).toFixed(1) + 'px)', offset: 0.62 },
          { transform: 'translateY(0)' }
        ], { duration: 420, easing: 'ease-out', delay: Math.min(i, 6) * 12 })
      } catch (e) {}
    }
  }

  function glowExtra (el, off) {
    const ring = D.createElement('span')
    ring.className = 'fx-glow-ring'
    ring.setAttribute('aria-hidden', 'true')
    el.appendChild(ring)
    let a = null
    try {
      a = ring.animate([
        { opacity: 0, transform: 'scale(0.96)' },
        { opacity: 1, transform: 'scale(1.05)', offset: 0.14 },
        { opacity: 0.35, transform: 'scale(1)', offset: 0.32 },
        { opacity: 0.95, transform: 'scale(1.03)', offset: 0.5 },
        { opacity: 0.3, transform: 'scale(1)', offset: 0.68 },
        { opacity: 0.75, transform: 'scale(1.02)', offset: 0.84 },
        { opacity: 0, transform: 'scale(1)' }
      ], { duration: 2600, easing: 'ease-in-out' })
      if (off) a.currentTime = off
    } catch (e) {}
    const done = () => { if (ring.parentNode) ring.parentNode.removeChild(ring) }
    if (a) { a.onfinish = done; a.oncancel = done } else setTimeout(done, 2600)
    return a
  }
  function shimmerExtra (el, off) {
    const clip = D.createElement('span')
    clip.className = 'fx-shine-clip'
    clip.setAttribute('aria-hidden', 'true')
    const band = D.createElement('span')
    band.className = 'fx-shine'
    clip.appendChild(band)
    el.appendChild(clip)
    let a = null
    try {
      a = band.animate([
        { transform: 'translateX(-130%) skewX(-18deg)' },
        { transform: 'translateX(330%) skewX(-18deg)' }
      ], { duration: 1050, delay: 260, iterations: 2, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'backwards' })
      if (off) a.currentTime = off
    } catch (e) {}
    const done = () => { if (clip.parentNode) clip.parentNode.removeChild(clip) }
    if (a) { a.onfinish = () => { done(); burst('spark', rectOf(el)) }; a.oncancel = done } else setTimeout(done, 2400)
    return a
  }

  const RUNNING = new WeakMap()
  function fireAt (ev, el, opts) {
    if (!el.isConnected) return
    if (ev === 'impact') {
      burst('dust', rectOf(el))
      nudgeNeighbours(el)
      if (opts.haptic) { try { navigator.vibrate && navigator.vibrate(14) } catch (e) {} }
    } else if (ev === 'pop') {
      burst('pop', rectOf(el))
      if (opts.haptic) { try { navigator.vibrate && navigator.vibrate(8) } catch (e) {} }
    } else if (ev === 'spark') {
      burst('spark', rectOf(el))
    } else if (ev === 'buzz') {
      if (opts.haptic) { try { navigator.vibrate && navigator.vibrate([18, 40, 18]) } catch (e) {} }
    }
  }
  function stopBubble (el) {
    const r = RUNNING.get(el)
    if (!r) return
    RUNNING.delete(el)
    r.timers.forEach(clearTimeout)
    r.list.forEach(a => { try { a.cancel() } catch (e) {} })
  }
  /* Plays a bubble effect on `el`. `offset` (ms) continues an animation that
     already started on a node that has since been re-rendered. */
  function playBubble (el, id, opts) {
    opts = opts || {}
    const def = BFX[id]
    if (!el || !def || typeof el.animate !== 'function') return null
    stopBubble(el)
    const rm = reducedMotion()
    const dur = rm ? 320 : def.dur
    const off = Math.max(0, +opts.offset || 0)
    if (off >= dur) return null
    const prevOrigin = el.style.transformOrigin
    el.style.transformOrigin = sideOrigin(el)
    el.classList.add('fx-anim')
    let anim
    try {
      anim = el.animate(rm ? [{ opacity: 0 }, { opacity: 1 }] : def.kf, { duration: dur, easing: 'linear' })
    } catch (e) {
      el.classList.remove('fx-anim')
      el.style.transformOrigin = prevOrigin
      return null
    }
    if (off) { try { anim.currentTime = off } catch (e) {} }
    const rec = { anim, list: [anim], timers: [] }
    RUNNING.set(el, rec)
    if (!rm) {
      if (def.at) {
        def.at.forEach(a => {
          const ms = a[0] * dur - off
          if (ms >= 0) rec.timers.push(setTimeout(() => fireAt(a[1], el, opts), ms))
        })
      }
      if (def.extra) { const x = def.extra(el, off); if (x) rec.list.push(x) }
    }
    const done = () => {
      if (RUNNING.get(el) === rec) RUNNING.delete(el)
      el.classList.remove('fx-anim')
      el.style.transformOrigin = prevOrigin
    }
    anim.onfinish = done
    anim.oncancel = done
    return anim
  }

  /* =========================================================== invisible ink */
  /* Shimmering particles hide the message until it is touched. One shared
     30 fps loop draws only the ink bubbles that are actually on screen. */
  const INK = { items: new Set(), vis: new Set(), io: null, ro: null, raf: 0, last: 0 }
  const REVEALED = new Map()
  const INK_HOLD = 12000

  function inkIO () {
    if (INK.io || !('IntersectionObserver' in W)) return INK.io
    INK.io = new IntersectionObserver(entries => {
      for (let i = 0; i < entries.length; i++) {
        const en = entries[i]
        const it = en.target.__ink
        if (!it) { INK.io.unobserve(en.target); continue }
        if (!en.target.isConnected) { inkDrop(it); continue }
        if (en.isIntersecting) {
          /* sizing comes from the ResizeObserver (untransformed box); the
             IO rect would include a running bubble animation's scale */
          if (!it.n && !INK.ro) inkSize(it, en.target.offsetWidth, en.target.offsetHeight)
          INK.vis.add(it)
        } else INK.vis.delete(it)
      }
      inkKick()
    }, { rootMargin: '80px 0px' })
    return INK.io
  }
  function inkRO () {
    if (INK.ro || !('ResizeObserver' in W)) return INK.ro
    INK.ro = new ResizeObserver(entries => {
      for (let i = 0; i < entries.length; i++) {
        const it = entries[i].target.__ink
        if (!it) continue
        const cr = entries[i].contentRect
        const el = entries[i].target
        inkSize(it, el.offsetWidth || cr.width, el.offsetHeight || cr.height)
      }
    })
    return INK.ro
  }
  function inkSize (it, w, h) {
    w = Math.round(w)
    h = Math.round(h)
    if (!(w > 4 && h > 4)) return
    if (Math.abs(w - it.w) < 2 && Math.abs(h - it.h) < 2 && it.n) return
    it.w = w
    it.h = h
    const dpr = Math.min(W.devicePixelRatio || 1, QUALITY < 0.6 ? 1.5 : 2)
    it.dpr = dpr
    it.cv.width = Math.max(1, Math.round(w * dpr))
    it.cv.height = Math.max(1, Math.round(h * dpr))
    const dens = QUALITY < 0.5 ? 46 : (QUALITY < 0.8 ? 32 : 24)
    const n = clamp(Math.round((w * h) / dens), 40, 900)
    const P = new Float32Array(n * 6)
    for (let i = 0; i < n; i++) {
      const o = i * 6
      P[o] = rnd(4, w - 4)
      P[o + 1] = rnd(4, h - 4)
      P[o + 2] = rnd(-8, 8)
      P[o + 3] = rnd(-8, 8)
      P[o + 4] = rnd(0, TAU)
      P[o + 5] = rnd(0.9, 1.9)
    }
    it.P = P
    it.n = n
    it.color = null
    inkDraw(it, now(), 0)
  }
  function inkKick () {
    if (!INK.raf && INK.vis.size && !D.hidden) INK.raf = requestAnimationFrame(inkLoop)
  }
  function inkLoop (ts) {
    INK.raf = 0
    if (!INK.vis.size || D.hidden) return
    const step = QUALITY < 0.5 ? 62 : 31
    if (ts - INK.last >= step) {
      const dt = INK.last ? Math.min(0.12, (ts - INK.last) / 1000) : 0.033
      INK.last = ts
      INK.vis.forEach(it => {
        if (!it.el.isConnected) { inkDrop(it); return }
        inkDraw(it, ts, dt)
      })
    }
    if (INK.vis.size) INK.raf = requestAnimationFrame(inkLoop)
  }
  function inkColor (it) {
    if (it.color) return it.color
    let c = '#fff'
    try {
      /* the dust takes the bubble's own text colour: that colour is already
         chosen for contrast with the bubble, so ink stays visible on pale
         light-theme bubbles (white dust vanished there) and on dark ones.
         The text is hidden with opacity, so its colour is still real. */
      const txt = it.el.querySelector('.text') || it.el
      const k = getComputedStyle(txt).color || ''
      if (k && !/^rgba\([^)]*,\s*0\)$/.test(k) && k !== 'transparent') c = k
    } catch (e) {}
    it.color = c
    return c
  }
  function inkDraw (it, ts, dt) {
    const ctx = it.ctx
    if (!ctx || !it.n) return
    const P = it.P
    const w = it.w
    const h = it.h
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, it.cv.width, it.cv.height)
    ctx.setTransform(it.dpr, 0, 0, it.dpr, 0, 0)
    ctx.fillStyle = inkColor(it)
    const t = ts / 1000
    if (it.state === 'reveal') {
      const k = (ts - it.t0) / 620
      if (k >= 1) { inkRevealDone(it); return }
      const fade = 1 - easeOut(k)
      for (let i = 0; i < it.n; i++) {
        const o = i * 6
        P[o] += P[o + 2] * dt
        P[o + 1] += P[o + 3] * dt
        P[o + 2] *= 0.94
        P[o + 3] *= 0.94
        ctx.globalAlpha = fade * (0.5 + 0.5 * Math.sin(t * 9 + P[o + 4]))
        const s = P[o + 5] * (1 + k)
        ctx.fillRect(P[o], P[o + 1], s, s)
      }
      ctx.globalAlpha = 1
      return
    }
    const fin = it.state === 'in' ? clamp((ts - it.t0) / 420, 0, 1) : 1
    if (fin >= 1 && it.state === 'in') it.state = 'ink'
    const jit = 26 * dt
    for (let i = 0; i < it.n; i++) {
      const o = i * 6
      let vx = P[o + 2] + (Math.random() - 0.5) * jit
      let vy = P[o + 3] + (Math.random() - 0.5) * jit
      vx = clamp(vx, -11, 11)
      vy = clamp(vy, -11, 11)
      let x = P[o] + vx * dt
      let y = P[o + 1] + vy * dt
      if (x < 2) { x = 2; vx = Math.abs(vx) } else if (x > w - 2) { x = w - 2; vx = -Math.abs(vx) }
      if (y < 2) { y = 2; vy = Math.abs(vy) } else if (y > h - 2) { y = h - 2; vy = -Math.abs(vy) }
      P[o] = x
      P[o + 1] = y
      P[o + 2] = vx
      P[o + 3] = vy
      ctx.globalAlpha = fin * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 3.1 + P[o + 4])))
      ctx.fillRect(x, y, P[o + 5], P[o + 5])
    }
    ctx.globalAlpha = 1
  }
  function inkAttach (el, key) {
    if (!el || el.__ink) return el && el.__ink
    el.classList.add('fx-ink')
    const until = key ? REVEALED.get(key) : 0
    const it = { el, key: key || '', cv: null, ctx: null, w: 0, h: 0, dpr: 1, P: null, n: 0, color: null, state: 'ink', t0: 0, timer: 0, hover: false }
    el.__ink = it
    INK.items.add(it)
    if (until && until > Date.now()) {
      el.classList.add('revealed')
      it.state = 'shown'
      it.timer = setTimeout(() => inkHide(it), until - Date.now())
    } else {
      inkMount(it)
    }
    if (!coarse()) {
      el.addEventListener('mouseenter', () => { it.hover = true; if (it.state !== 'shown' && it.state !== 'reveal') inkReveal(it, null, true) })
      el.addEventListener('mouseleave', () => {
        it.hover = false
        clearTimeout(it.timer)
        it.timer = setTimeout(() => inkHide(it), 900)
      })
    }
    return it
  }
  function inkMount (it) {
    if (it.cv) return
    const cv = D.createElement('canvas')
    cv.className = 'fx-ink-cv'
    cv.setAttribute('aria-hidden', 'true')
    it.cv = cv
    it.ctx = cv.getContext('2d')
    it.n = 0
    it.w = it.h = 0
    it.el.appendChild(cv)
    const io = inkIO()
    if (io) io.observe(it.el)
    const ro = inkRO()
    if (ro) ro.observe(it.el)
    if (!io) {
      inkSize(it, it.el.offsetWidth, it.el.offsetHeight)
      INK.vis.add(it)
      inkKick()
    }
  }
  function inkUnmount (it) {
    if (INK.io) INK.io.unobserve(it.el)
    if (INK.ro) INK.ro.unobserve(it.el)
    INK.vis.delete(it)
    if (it.cv && it.cv.parentNode) it.cv.parentNode.removeChild(it.cv)
    it.cv = it.ctx = null
    it.n = 0
  }
  function inkReveal (it, ev, hover) {
    if (!it || it.state === 'reveal' || it.state === 'shown') return
    clearTimeout(it.timer)
    it.el.classList.add('revealed')
    if (it.key) REVEALED.set(it.key, Date.now() + INK_HOLD)
    if (!it.cv || !it.n || reducedMotion()) { inkUnmount(it); it.state = 'shown'; inkArm(it, hover); return }
    /* particles scatter away from the finger */
    let ox = it.w / 2
    let oy = it.h / 2
    if (ev && ev.clientX != null) {
      try { const r = it.el.getBoundingClientRect(); ox = ev.clientX - r.left; oy = ev.clientY - r.top } catch (e) {}
    }
    const P = it.P
    for (let i = 0; i < it.n; i++) {
      const o = i * 6
      const dx = P[o] - ox
      const dy = P[o + 1] - oy
      const d = Math.hypot(dx, dy) || 1
      const sp = rnd(90, 260) * (0.6 + 40 / (d + 40))
      P[o + 2] = dx / d * sp
      P[o + 3] = dy / d * sp - 20
    }
    it.state = 'reveal'
    it.t0 = now()
    INK.vis.add(it)
    inkKick()
    inkArm(it, hover)
  }
  function inkArm (it, hover) {
    clearTimeout(it.timer)
    if (hover) return
    it.timer = setTimeout(() => { if (!it.hover) inkHide(it) }, INK_HOLD)
  }
  function inkRevealDone (it) {
    it.state = 'shown'
    inkUnmount(it)
  }
  function inkHide (it) {
    if (!it || !it.el.isConnected) { if (it) inkDrop(it); return }
    clearTimeout(it.timer)
    if (it.key) REVEALED.delete(it.key)
    it.el.classList.remove('revealed')
    it.state = 'in'
    it.t0 = now()
    inkMount(it)
  }
  function inkToggle (el, ev) {
    const it = el.__ink || inkAttach(el, '')
    if (!it) return
    if (it.state === 'shown' || it.state === 'reveal') inkHide(it)
    else inkReveal(it, ev, false)
  }
  function inkDrop (it) {
    clearTimeout(it.timer)
    inkUnmount(it)
    INK.items.delete(it)
    if (it.el.__ink === it) it.el.__ink = null
  }
  function inkDetach (el) {
    const it = el && el.__ink
    if (!it) return
    inkDrop(it)
    el.classList.remove('fx-ink', 'revealed')
  }
  /* Ink bubbles that left the DOM (chat switched / re-rendered). */
  setInterval(() => {
    if (!INK.items.size) return
    INK.items.forEach(it => { if (!it.el.isConnected) inkDrop(it) })
    const t = Date.now()
    REVEALED.forEach((v, k) => { if (v < t) REVEALED.delete(k) })
  }, 15000)
  D.addEventListener('visibilitychange', () => { if (!D.hidden) inkKick() })

  /* ============================================================== auto-play */
  /* An effect plays once, when the message is first actually seen:
     - your own message right after you send it (pending → confirmed keeps
       the same animation running even though the node is re-rendered),
     - an incoming one when ≥40% of it scrolls into view.
     Seen messages are remembered in one capped list (fx_seen_v2) instead of
     one localStorage key per message. */
  const played = new Set()
  const LIVE = new Map()
  const JOBS = new Map()
  const SQ = []
  let jobIO = null
  let pumpT = 0
  let SHEET = null

  const autoplayOn = () => { try { return localStorage.getItem('fx_autoplay') !== '0' } catch (e) { return true } }
  function setAutoplay (on) { try { localStorage.setItem('fx_autoplay', on ? '1' : '0') } catch (e) {} }

  function chatOf (m) { return String((W.S && S.active) || m.chatId || '') }
  function seenKey (m) { return m && m.seq ? chatOf(m) + ':' + m.seq : '' }
  function keysOf (m) {
    const k = []
    if (m.tempId) k.push('t:' + m.tempId)
    if (m.clientId && m.clientId !== m.tempId) k.push('t:' + m.clientId)
    const sk = seenKey(m)
    if (sk) k.push(sk)
    return k
  }

  const SEEN_KEY = 'fx_seen_v2'
  let SEEN = null
  let seenTimer = 0
  function seenLoad () {
    if (SEEN) return SEEN
    SEEN = new Set()
    try {
      const a = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')
      if (Array.isArray(a)) a.forEach(x => SEEN.add(String(x)))
    } catch (e) {}
    /* one-time migration of the old per-message keys */
    try {
      const old = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.indexOf('fx_seen_') === 0 && k !== SEEN_KEY) old.push(k)
      }
      if (old.length) {
        old.forEach(k => {
          const rest = k.slice(8)
          const j = rest.lastIndexOf('_')
          if (j > 0) SEEN.add(rest.slice(0, j) + ':' + rest.slice(j + 1))
          try { localStorage.removeItem(k) } catch (e) {}
        })
        seenSave(true)
      }
    } catch (e) {}
    return SEEN
  }
  function seenSave (immediate) {
    if (seenTimer) { clearTimeout(seenTimer); seenTimer = 0 }
    const run = () => {
      seenTimer = 0
      try {
        let a = Array.from(SEEN)
        localStorage.setItem(SEEN_KEY, JSON.stringify(a))
      } catch (e) {}
    }
    if (immediate) run()
    else seenTimer = setTimeout(run, 700)
  }
  const seenHas = k => !!k && seenLoad().has(k)
  function seenAdd (k) {
    if (!k) return
    const s = seenLoad()
    if (s.has(k)) return
    s.add(k)
    seenSave(true)
  }

  function wasPlayed (keys) { for (let i = 0; i < keys.length; i++) if (played.has(keys[i])) return true; return false }
  function markPlayed (keys) {
    keys.forEach(k => played.add(k))
    if (played.size > 4000) {
      const it = played.values()
      for (let i = 0; i < 1500; i++) played.delete(it.next().value)
    }
  }
  function liveFor (keys) {
    const t = now()
    for (let i = 0; i < keys.length; i++) {
      const l = LIVE.get(keys[i])
      if (!l) continue
      if (t - l.t0 < l.dur) return l
      LIVE.delete(keys[i])
    }
    return null
  }
  function setLive (keys, rec) {
    keys.forEach(k => LIVE.set(k, rec))
    if (LIVE.size > 60) {
      const t = now()
      LIVE.forEach((v, k) => { if (t - v.t0 > v.dur) LIVE.delete(k) })
    }
  }
  function playableId (eff) {
    if (!eff || typeof eff !== 'object') return null
    const type = eff.type === 'screen' ? 'screen' : 'bubble'
    const id = effectId(eff)
    if (type === 'screen' ? !SCENES[id] : !BFX[id]) return null
    return { type, id }
  }

  function checkAndAutoPlay (m, b) {
    if (!m || !m.effect || !b || m.deleted) return
    const pe = playableId(m.effect)
    if (!pe) return
    const keys = keysOf(m)
    if (!keys.length) return
    const sk = seenKey(m)
    if (wasPlayed(keys) || (sk && seenHas(sk))) { markPlayed(keys); if (sk) seenAdd(sk); return }
    const live = liveFor(keys)
    if (live) {
      /* same message, new DOM node: keep the running effect going */
      markPlayed(keys)
      setLive(keys, live)
      if (sk) seenAdd(sk)
      if (pe.type === 'bubble') {
        requestAnimationFrame(() => { if (b.isConnected) playBubble(b, pe.id, { offset: now() - live.t0 }) })
      } else {
        if (ENG.key && ENG.key === live.fxKey && !ENG.preview) { ENG.trgEl = b; ENG.trgRect = null }
        SQ.forEach(j => { if (j.fxKey === live.fxKey) j.el = b })
      }
      return
    }
    if (wasPlayed(keys)) { if (sk) seenAdd(sk); return }
    if (sk && seenHas(sk)) { markPlayed(keys); return }
    const isOut = !!(m.out || (W.S && S.me && m.authorId === S.me.id))
    const age = m.sentAt ? Date.now() - m.sentAt : 0
    if (!autoplayOn() || (!m.pending && ((isOut && age > 30000) || (!isOut && age > 36 * 3600e3)))) {
      markPlayed(keys)
      if (sk) seenAdd(sk)
      return
    }
    if (m.pending) {
      const rec = { id: pe.id, type: pe.type, t0: now() + 16, dur: pe.type === 'bubble' ? BFX[pe.id].dur : 8000, fxKey: keys[0] }
      setLive(keys, rec)
      markPlayed(keys)
      if (pe.type === 'bubble') {
        requestAnimationFrame(() => { if (b.isConnected) playBubble(b, pe.id, { haptic: true, offset: Math.max(0, now() - rec.t0) }) })
      } else queueScreen({ id: pe.id, el: b, text: m.text, fxKey: rec.fxKey })
      return
    }
    scheduleJob(m, b, pe, keys, sk)
  }

  function scheduleJob (m, b, pe, keys, sk) {
    const jk = keys[keys.length - 1]
    const old = JOBS.get(jk)
    if (old && old.el !== b && jobIO) { try { jobIO.unobserve(old.el) } catch (e) {} }
    const job = { el: b, id: pe.id, type: pe.type, keys, sk, text: m.text || '' }
    JOBS.set(jk, job)
    b.__fxJob = jk
    /* hide it until it plays so it doesn't flash in, then animate in */
    if (pe.type === 'bubble' && !reducedMotion()) b.classList.add('fx-pre')
    if (!('IntersectionObserver' in W)) { requestAnimationFrame(() => runJob(jk, job)); return }
    if (!jobIO) jobIO = new IntersectionObserver(onJobs, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1] })
    jobIO.observe(b)
  }
  function onJobs (entries) {
    const vh = W.innerHeight || 640
    for (let i = 0; i < entries.length; i++) {
      const en = entries[i]
      const el = en.target
      const jk = el.__fxJob
      const job = jk && JOBS.get(jk)
      if (!job || job.el !== el) { jobIO.unobserve(el); el.classList.remove('fx-pre'); continue }
      if (!el.isConnected) { jobIO.unobserve(el); JOBS.delete(jk); continue }
      job.vis = en.isIntersecting
      if (!en.isIntersecting || D.hidden) continue
      if (en.intersectionRatio < 0.38 && en.intersectionRect.height < vh * 0.35 && en.boundingClientRect.height < vh) {
        /* only peeking in: play anyway if it stays on screen for a moment */
        if (!job.fb) job.fb = setTimeout(() => { job.fb = 0; if (JOBS.get(jk) === job && job.vis && el.isConnected && !D.hidden) { try { jobIO.unobserve(el) } catch (e) {} runJob(jk, job) } }, 1200)
        continue
      }
      jobIO.unobserve(el)
      runJob(jk, job)
    }
  }
  function runJob (jk, job) {
    if (JOBS.get(jk) !== job) return
    JOBS.delete(jk)
    if (job.fb) { clearTimeout(job.fb); job.fb = 0 }
    const el = job.el
    if (!el.isConnected) { el.classList.remove('fx-pre'); return }
    if (wasPlayed(job.keys)) { el.classList.remove('fx-pre'); return }
    markPlayed(job.keys)
    if (job.sk) seenAdd(job.sk)
    const rec = { id: job.id, type: job.type, t0: now(), dur: job.type === 'bubble' ? BFX[job.id].dur : 8000, fxKey: job.keys[0] }
    setLive(job.keys, rec)
    if (job.type === 'bubble') {
      playBubble(el, job.id, {})
      el.classList.remove('fx-pre')
    } else queueScreen({ id: job.id, el, text: job.text, fxKey: rec.fxKey })
  }
  function sweepJobs () {
    JOBS.forEach((j, k) => {
      if (!j.el.isConnected) {
        if (jobIO) { try { jobIO.unobserve(j.el) } catch (e) {} }
        JOBS.delete(k)
      }
    })
  }
  setInterval(sweepJobs, 15000)

  /* Screen effects never overlap: at most three wait their turn. */
  function queueScreen (job) {
    if (SQ.length >= 3) SQ.shift()
    SQ.push(job)
    pumpSoon(60)
  }
  function pumpSoon (ms) {
    if (pumpT) return
    pumpT = setTimeout(pump, ms == null ? 280 : ms)
  }
  function pump () {
    pumpT = 0
    if (!SQ.length || D.hidden || SHEET) return
    if (ENG.box) return
    const job = SQ.shift()
    const el = job.el && job.el.isConnected ? job.el : null
    const ok = fxStart(job.id, { target: el, text: job.text, key: job.fxKey, onEnd: () => pumpSoon(280) })
    if (!ok && SQ.length) pumpSoon(0)
  }

  D.addEventListener('visibilitychange', () => {
    if (D.hidden) return
    if (jobIO) JOBS.forEach(j => { try { jobIO.unobserve(j.el); jobIO.observe(j.el) } catch (e) {} })
    pumpSoon(200)
  })

  /* Classes only – no animation. Called on every render of a message. */
  function decorate (b, m) {
    if (!b || !m || !m.effect || m.deleted) return
    const type = m.effect.type === 'screen' ? 'screen' : 'bubble'
    const id = effectId(m.effect)
    b.classList.add('has-fx')
    if (type === 'bubble' && id === 'invisible') inkAttach(b, seenKey(m) || (m.tempId ? 't:' + m.tempId : ''))
  }

  /* Tap on a message that carries an effect: replay it (or toggle the ink).
     Returns false when this client can't play it, so the normal tap runs. */
  function tapEffect (m, b, ev) {
    if (!m || !m.effect || !b) return false
    const type = m.effect.type === 'screen' ? 'screen' : 'bubble'
    const id = effectId(m.effect)
    if (type === 'bubble' && id === 'invisible') {
      if (!b.__ink) inkAttach(b, seenKey(m))
      inkToggle(b, ev)
      return true
    }
    if (type === 'screen') {
      if (!SCENES[id]) return false
      fxStart(id, { target: b, text: m.text || '', key: 'tap:' + (seenKey(m) || id), onEnd: () => pumpSoon(280) })
      return true
    }
    if (!BFX[id]) return false
    playBubble(b, id, {})
    return true
  }

  /* Public, backward-compatible entry points */
  function playScreenEffect (name, isPreview, targetEl, text, opts) {
    opts = opts || {}
    const id = name && typeof name === 'object' ? effectId(name) : String(name || '')
    if (!SCENES[id]) return false
    if (isPreview) return fxStart(id, { preview: true, host: opts.host || null, target: targetEl || null, text: text || '' })
    return fxStart(id, { target: targetEl || null, text: text || '', key: 'ext:' + id, onEnd: () => pumpSoon(280) })
  }
  function stopScreenEffect (immediate) {
    SQ.length = 0
    if (pumpT) { clearTimeout(pumpT); pumpT = 0 }
    ENG.onEnd = null
    if (ENG.box && ENG.preview && SHEET) return
    fxStop(!!immediate)
  }

  /* ======================================================= “send with effect” */
  const ICON_X = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  const ICON_CLOCK = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>'
  const ICON_UP = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>'

  function mk (tag, cls, txt) {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  function openSendEffectModal (text, onSend, opt) {
    opt = opt || {}
    if (SHEET) SHEET.close(true)
    const en = isEn()
    const T = (a, b) => (en ? a : b)
    const rtl = (D.documentElement.getAttribute('dir') || '') === 'rtl'
    let last = {}
    try { last = JSON.parse(localStorage.getItem('fx_last') || '{}') || {} } catch (e) { last = {} }
    const st = {
      tab: last.tab === 'screen' ? 'screen' : 'bubble',
      bubble: findEff('bubble', last.bubble) ? last.bubble : 'slam',
      screen: findEff('screen', last.screen) ? last.screen : 'echo'
    }
    const openedAt = Date.now()
    let loopT = 0
    let closed = false

    const ov = mk('div', 'send-effect-overlay sfe2')
    ov.setAttribute('role', 'dialog')
    ov.setAttribute('aria-modal', 'true')
    ov.setAttribute('aria-label', T('Send with effect', 'ارسال با افکت'))
    ov.setAttribute('data-no-i18n', '1')

    const head = mk('div', 'sfe2-head')
    const title = mk('div', 'sfe2-title', T('Send with effect', 'ارسال با افکت'))
    const tabs = mk('div', 'sfe2-tabs')
    tabs.setAttribute('role', 'tablist')
    const tB = mk('button', 'sfe2-tab', T('Bubble', 'حباب'))
    const tS = mk('button', 'sfe2-tab', T('Screen', 'صفحه'))
    ;[tB, tS].forEach((b, i) => { b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = i ? 'screen' : 'bubble' })
    tabs.append(tB, tS, mk('span', 'sfe2-tab-ind'))
    head.append(title, tabs)

    const stage = mk('div', 'sfe2-stage')
    const name = mk('div', 'sfe2-name')
    name.setAttribute('aria-live', 'polite')
    const pv = mk('div', 'sfe2-preview')
    const bub = mk('div', 'bubble sfe-bubble')
    bub.setAttribute('data-no-i18n', '1')
    const tx = mk('div', 'text', String(text || '').trim() || T('Hello!', 'سلام!'))
    tx.setAttribute('dir', 'auto')
    bub.appendChild(tx)
    try { if (W.EMOJIIMG && EMOJIIMG.walk) EMOJIIMG.walk(tx) } catch (e) {}
    pv.appendChild(bub)
    const hint = mk('div', 'sfe2-hint')
    stage.append(name, pv, hint)

    const strip = mk('div', 'sfe2-strip')
    strip.setAttribute('role', 'listbox')

    const acts = mk('div', 'sfe2-actions')
    const closeBtn = mk('button', 'sfe-btn-close')
    closeBtn.type = 'button'
    closeBtn.innerHTML = ICON_X
    closeBtn.setAttribute('aria-label', T('Cancel', 'انصراف'))
    const schedBtn = mk('button', 'sfe-btn-sched')
    schedBtn.type = 'button'
    schedBtn.innerHTML = ICON_CLOCK
    schedBtn.title = T('Schedule message', 'ارسال زمان‌بندی‌شده')
    schedBtn.setAttribute('aria-label', schedBtn.title)
    const sendBtn = mk('button', 'sfe-btn-send')
    sendBtn.type = 'button'
    sendBtn.innerHTML = opt.pick ? ICON_UP + '<span>' + T('Choose', 'انتخاب') + '</span>' : ICON_UP + '<span>' + T('Send', 'ارسال') + '</span>'
    sendBtn.setAttribute('aria-label', opt.pick ? T('Use this effect', 'استفاده از این افکت') : T('Send with effect', 'ارسال با افکت'))
    if (opt.pick) acts.append(closeBtn, sendBtn)
    else acts.append(closeBtn, schedBtn, sendBtn)
    ov.append(head, stage, strip, acts)

    function buildStrip () {
      strip.textContent = ''
      const frag = D.createDocumentFragment()
      listFor(st.tab).forEach(e => {
        const c = mk('button', 'sfe2-card' + (e.fb ? ' is-new' : ''))
        c.type = 'button'
        c.dataset.id = e.id
        c.setAttribute('role', 'option')
        const ic = mk('span', 'sfe2-ic')
        const im = W.EMOJIIMG && EMOJIIMG.imgFor ? EMOJIIMG.imgFor(e.icon) : null
        if (im) { im.setAttribute('draggable', 'false'); ic.appendChild(im) } else ic.textContent = e.icon
        c.append(ic, mk('span', 'sfe2-lb', en ? e.short : e.shortFa))
        if (e.fb) c.appendChild(mk('span', 'sfe2-new', T('NEW', 'جدید')))
        frag.appendChild(c)
      })
      strip.appendChild(frag)
    }
    function mark (smooth) {
      const cur = st[st.tab]
      const cards = strip.children
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i]
        const on = c.dataset.id === cur
        c.classList.toggle('on', on)
        c.setAttribute('aria-selected', on ? 'true' : 'false')
        if (on) {
          try { c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' }) } catch (e) {}
        }
      }
    }
    function updName (animate) {
      const e = findEff(st.tab, st[st.tab])
      name.textContent = e ? (en ? e.name : e.nameFa) : ''
      if (animate && !reducedMotion() && name.animate) {
        try { name.animate([{ opacity: 0, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' }) } catch (er) {}
      }
      let h = ''
      if (st.tab === 'bubble' && st.bubble === 'invisible') h = T('Tap the message to reveal it', 'برای دیدن متن، روی پیام بزنید')
      else if (st.tab === 'screen') h = T('Swipe for more effects', 'برای افکت‌های دیگر بکشید')
      hint.textContent = h
    }
    function loopBubble (id) {
      playBubble(bub, id, {})
      const d = BFX[id] ? BFX[id].dur : 1000
      loopT = setTimeout(() => { if (!closed && st.tab === 'bubble' && st.bubble === id) loopBubble(id) }, d + 1150)
    }
    function preview () {
      clearTimeout(loopT)
      loopT = 0
      stopBubble(bub)
      inkDetach(bub)
      if (st.tab === 'bubble') {
        if (ENG.box) fxStop(true)
        if (st.bubble === 'invisible') {
          playBubble(bub, 'invisible', {})
          inkAttach(bub, '')
        } else loopBubble(st.bubble)
      } else {
        fxStart(st.screen, { host: ov, preview: true, target: bub, text: tx.textContent })
      }
    }
    function select (id, smooth) {
      if (!findEff(st.tab, id)) return
      st[st.tab] = id
      mark(smooth)
      updName(true)
      preview()
    }
    function step (d) {
      const list = listFor(st.tab)
      let i = list.findIndex(e => e.id === st[st.tab])
      if (i < 0) i = 0
      select(list[(i + d + list.length) % list.length].id, true)
    }
    function setTab (t, first) {
      if (!first && st.tab === t) return
      st.tab = t
      tB.classList.toggle('on', t === 'bubble')
      tS.classList.toggle('on', t === 'screen')
      tB.setAttribute('aria-selected', t === 'bubble' ? 'true' : 'false')
      tS.setAttribute('aria-selected', t === 'screen' ? 'true' : 'false')
      ov.classList.toggle('is-screen', t === 'screen')
      buildStrip()
      mark(false)
      updName(!first)
      preview()
    }
    function doSend () {
      if (closed) return
      try { localStorage.setItem('fx_last', JSON.stringify({ tab: st.tab, bubble: st.bubble, screen: st.screen })) } catch (e) {}
      const eff = makeEffect(st.tab, st[st.tab])
      close(false, true)
      if (typeof onSend === 'function') onSend(eff)
    }
    function close (immediate, sending) {
      if (closed) return
      closed = true
      if (SHEET === sheet) SHEET = null
      clearTimeout(loopT)
      D.removeEventListener('keydown', onKey, true)
      stopBubble(bub)
      inkDetach(bub)
      if (ENG.box && ENG.preview) fxStop(true)
      if (immediate || reducedMotion()) ov.remove()
      else {
        ov.classList.add('sfe2-out')
        setTimeout(() => ov.remove(), 230)
      }
      if (!sending && !immediate) {
        if (typeof opt.onCancel === 'function') setTimeout(() => { try { opt.onCancel() } catch (e) {} }, 240)
        else { try { const inp = D.getElementById('input'); if (inp) inp.focus({ preventScroll: true }) } catch (e) {} }
      }
      pumpSoon(420)
    }
    const sheet = { close, el: ov }

    tB.onclick = () => setTab('bubble')
    tS.onclick = () => setTab('screen')
    strip.addEventListener('click', e => {
      const c = e.target.closest && e.target.closest('.sfe2-card')
      if (c) select(c.dataset.id, true)
    })
    bub.addEventListener('click', e => {
      e.stopPropagation()
      if (st.tab === 'bubble' && st.bubble === 'invisible') inkToggle(bub, e)
      else preview()
    })
    sendBtn.onclick = doSend
    closeBtn.onclick = () => close(false, false)
    schedBtn.onclick = () => {
      /* v14.0.88: the chosen effect travels with the scheduled message */
      try { localStorage.setItem('fx_last', JSON.stringify({ tab: st.tab, bubble: st.bubble, screen: st.screen })) } catch (e) {}
      const eff = makeEffect(st.tab, st[st.tab])
      close(false, true)
      if (W.TG6 && typeof TG6.scheduleModal === 'function') TG6.scheduleModal({ effect: eff })
    }
    /* swallow the click that a long-press release (or tapfix's relay) would
       deliver to whatever ends up under the finger */
    ov.addEventListener('click', e => {
      const dt = Date.now() - openedAt
      if (dt < 320 || (!e.isTrusted && dt < 1600)) { e.preventDefault(); e.stopPropagation() }
    }, true)
    ov.addEventListener('contextmenu', e => e.preventDefault())

    let sx = null
    let sy = 0
    stage.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) { sx = null; return }
      sx = e.touches[0].clientX
      sy = e.touches[0].clientY
    }, { passive: true })
    stage.addEventListener('touchend', e => {
      if (sx == null) return
      const t = e.changedTouches[0]
      const dx = t.clientX - sx
      const dy = t.clientY - sy
      sx = null
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) step((rtl ? dx > 0 : dx < 0) ? 1 : -1)
    }, { passive: true })

    function onKey (e) {
      if (closed) return
      const k = e.key
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false, false) } else if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); doSend() } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
        e.preventDefault()
        step(((k === 'ArrowRight') !== rtl) ? 1 : -1)
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault()
        setTab(st.tab === 'bubble' ? 'screen' : 'bubble')
      }
    }
    D.addEventListener('keydown', onKey, true)

    /* the keyboard would cover the picker */
    try { const ae = D.activeElement; if (ae && ae !== D.body && ae.blur) ae.blur() } catch (e) {}
    D.body.appendChild(ov)
    SHEET = sheet
    setTab(st.tab, true)
    try { sendBtn.focus({ preventScroll: true }) } catch (e) {}
    return sheet
  }

  /* ================================================ drag & drop emoji stickers */
  let pendingEffectToSend = null
  let onDragMove = null

  function maxStickersFor (text) {
    const t = String(text || '').trim()
    const lines = (t.match(/\n/g) || []).length + 1
    const len = t.length
    if (lines >= 5 || len >= 180) return 20
    if (lines >= 3 || len >= 80) return 15
    if (lines >= 2 || len >= 35) return 10
    return 5
  }

  function parseDropped (raw) {
    let emoji = raw
    let existingStickerId = null
    if (raw && raw.charAt(0) === '{' && raw.indexOf('isStickerMove') >= 0) {
      try {
        const parsed = JSON.parse(raw)
        existingStickerId = parsed.id
        emoji = parsed.emoji
      } catch (_) {}
    }
    return { emoji, existingStickerId }
  }

  /* Attach or move a sticker on a message, optimistic, then tell the server. */
  function placeSticker (bubbleEl, msg, emoji, existingStickerId, x, y) {
    const rot = Math.round(Math.random() * 26 - 13)
    const scale = 1.05
    if (!Array.isArray(msg.stickers)) msg.stickers = []
    let matched = null
    if (existingStickerId) matched = msg.stickers.find(s => s.id === existingStickerId) || msg.stickers.find(s => s.emoji === emoji) || null
    const X = Number(x.toFixed(3))
    const Y = Number(y.toFixed(3))
    if (matched) {
      matched.x = X
      matched.y = Y
      matched.rot = rot
      matched.scale = scale
    } else {
      const maxSt = maxStickersFor(msg.text)
      if (msg.stickers.length >= maxSt) msg.stickers.shift()
      msg.stickers.push({ id: existingStickerId || ('stk_' + Date.now().toString(36)), emoji, x: X, y: Y, rot, scale, authorId: W.S && S.me ? S.me.id : '' })
    }
    renderStickersOnBubble(bubbleEl, msg)
    const fresh = bubbleEl.querySelector('.bubble-sticker:last-of-type')
    if (fresh && fresh.animate && !reducedMotion()) {
      try {
        fresh.animate([
          { transform: 'translate(-50%,-50%) scale(1.7) rotate(' + rot + 'deg)', opacity: 0.4 },
          { transform: 'translate(-50%,-50%) scale(0.92) rotate(' + rot + 'deg)', opacity: 1, offset: 0.6 },
          { transform: 'translate(-50%,-50%) scale(' + scale + ') rotate(' + rot + 'deg)', opacity: 1 }
        ], { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1.2)' })
      } catch (e) {}
    }
    if (typeof W.api === 'function' && W.S && S.active && msg.seq) {
      return Promise.resolve(api('messages/sticker', {
        chatId: S.active,
        seq: msg.seq,
        id: (matched && matched.id) || existingStickerId || undefined,
        emoji,
        x: X,
        y: Y,
        rot,
        scale
      })).catch(err => { if (typeof W.toast === 'function' && err && err.message) W.toast(err.message) })
    }
    return Promise.resolve()
  }

  function setupBubbleStickerDrop (wrapEl, bubbleEl, msg) {
    if (!bubbleEl || !msg || !msg.seq) return
    bubbleEl.classList.add('bubble-drag-target')
    bubbleEl.style.overflow = 'visible'
    const targetNodes = [bubbleEl]
    if (wrapEl && wrapEl.nodeType === 1 && wrapEl !== bubbleEl) targetNodes.push(wrapEl)
    const onDragOver = e => {
      e.preventDefault()
      e.stopPropagation()
      bubbleEl.classList.add('drag-over')
    }
    const onDragLeave = e => {
      e.stopPropagation()
      bubbleEl.classList.remove('drag-over')
    }
    const onDrop = e => {
      e.preventDefault()
      e.stopPropagation()
      bubbleEl.classList.remove('drag-over')
      const raw = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text')
      if (!raw) return
      const p = parseDropped(raw)
      const rect = bubbleEl.getBoundingClientRect()
      const x = clamp((e.clientX - rect.left) / (rect.width || 1), -1.8, 2.8)
      const y = clamp((e.clientY - rect.top) / (rect.height || 1), -0.65, 1.65)
      placeSticker(bubbleEl, msg, p.emoji, p.existingStickerId, x, y)
    }
    targetNodes.forEach(node => {
      node.addEventListener('dragover', onDragOver)
      node.addEventListener('dragleave', onDragLeave)
      node.addEventListener('drop', onDrop)
    })
  }

  function renderStickersOnBubble (bubbleEl, msg) {
    if (!bubbleEl) return
    const old = bubbleEl.querySelectorAll('.bubble-sticker')
    for (let i = 0; i < old.length; i++) old[i].remove()
    const has = !!(msg && Array.isArray(msg.stickers) && msg.stickers.length)
    bubbleEl.classList.toggle('has-stk', has)
    if (!has) return
    bubbleEl.style.overflow = 'visible'
    const maxSt = maxStickersFor(msg.text)
    msg.stickers.slice(-maxSt).forEach((st, idx) => {
      if (!st.id) st.id = 'stk_' + (msg.seq || '0') + '_' + idx + '_' + Math.random().toString(36).slice(2, 6)
      const sEl = D.createElement('div')
      sEl.className = 'bubble-sticker'
      sEl.style.position = 'absolute'
      sEl.style.left = (st.x * 100) + '%'
      sEl.style.top = (st.y * 100) + '%'
      sEl.style.transform = 'translate(-50%, -50%) rotate(' + (st.rot || 0) + 'deg) scale(' + (st.scale || 1) + ')'
      sEl.style.pointerEvents = 'auto'
      sEl.style.cursor = 'grab'
      sEl.style.zIndex = '12'
      sEl.draggable = true
      sEl.dataset.stickerId = st.id || ''
      sEl.dataset.emoji = st.emoji || ''
      sEl.dataset.seq = String(msg.seq || '')
      const em = String(st.emoji || '')
      const im = (W.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(em) : null
      if (im) {
        im.setAttribute('draggable', 'false')
        sEl.appendChild(im)
      } else {
        const isText = (em.length > 2 || !/^[\p{Emoji}\u200d\ufe0f]+$/u.test(em))
        if (isText) {
          sEl.classList.add('text-sticker')
          sEl.textContent = em.slice(0, 32)
        } else {
          sEl.textContent = em
          sEl.style.fontSize = '26px'
        }
      }
      sEl.ondragstart = e => {
        e.stopPropagation()
        e.dataTransfer.setData('text/plain', JSON.stringify({ isStickerMove: true, id: st.id, emoji: st.emoji, seq: msg.seq }))
        sEl.style.opacity = '0.35'
      }
      sEl.ondragend = () => { sEl.style.opacity = '1' }
      sEl.onclick = e => {
        e.stopPropagation()
        if (!sEl.animate || reducedMotion()) return
        const base = 'translate(-50%, -50%) rotate(' + (st.rot || 0) + 'deg) scale(' + (st.scale || 1) + ')'
        try {
          sEl.animate([
            { transform: base },
            { transform: 'translate(-50%, -50%) rotate(' + (st.rot || 0) + 'deg) scale(1.45)', offset: 0.4 },
            { transform: base }
          ], { duration: 380, easing: 'cubic-bezier(.3,1.5,.5,1)' })
        } catch (er) {}
      }
      /* only touches that start on a sticker may block scrolling */
      sEl.addEventListener('touchmove', e => { if (onDragMove) onDragMove(e) }, { passive: false })
      bubbleEl.appendChild(sEl)
    })
  }

  /* Emoji panel turns see-through while dragging so the chat stays visible */
  D.addEventListener('dragstart', () => {
    setTimeout(() => {
      const p = D.getElementById('emoji-panel')
      if (p && !p.classList.contains('hidden')) p.classList.add('ep-drag-hide')
    }, 0)
  }, true)
  const clearDragHide = () => {
    const p = D.getElementById('emoji-panel')
    if (p) p.classList.remove('ep-drag-hide')
  }
  D.addEventListener('dragend', clearDragHide, true)
  D.addEventListener('drop', clearDragHide, true)
  D.addEventListener('dragleave', e => { if (!e.relatedTarget) clearDragHide() }, true)
  W.addEventListener('mouseup', clearDragHide, true)
  W.addEventListener('blur', clearDragHide, true)

  /* Message row under a point: the bubble itself, else whatever message sits
     on that line (a few hit-tests instead of measuring every message). */
  function msgAtPoint (x, y) {
    const hit = D.elementFromPoint(x, y)
    let bub = hit && hit.closest ? hit.closest('.bubble') : null
    let wrap = bub ? bub.closest('.msg[data-seq]') : (hit && hit.closest ? hit.closest('.msg[data-seq]') : null)
    if (!wrap) {
      const box = D.getElementById('messages')
      if (box) {
        const r = box.getBoundingClientRect()
        if (y >= r.top && y <= r.bottom) {
          const xs = [0.5, 0.2, 0.8, 0.35, 0.65]
          for (let i = 0; i < xs.length && !wrap; i++) {
            for (let dy = 0; dy <= 22 && !wrap; dy += 22) {
              const h = D.elementFromPoint(r.left + r.width * xs[i], y + dy) || D.elementFromPoint(r.left + r.width * xs[i], y - dy)
              wrap = h && h.closest ? h.closest('.msg[data-seq]') : null
            }
          }
        }
      }
    }
    if (wrap && !bub) bub = wrap.querySelector('.bubble')
    return wrap && bub ? { wrap, bub } : null
  }
  function msgObjFor (seq) {
    const list = (typeof W.msgsOf === 'function' && W.S) ? W.msgsOf(W.S.active) : []
    return list.find(m => m.seq === seq) || null
  }

  function setupMessagesContainerDrop () {
    const box = D.getElementById('messages')
    if (!box || box.__msgDropBound) return
    box.__msgDropBound = true
    box.addEventListener('dragover', e => { e.preventDefault() })
    box.addEventListener('drop', e => {
      if (e.target.closest && e.target.closest('.bubble')) return
      const raw = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text')
      if (!raw) return
      const p = parseDropped(raw)
      const hit = msgAtPoint(e.clientX, e.clientY)
      if (!hit) return
      const seq = Number(hit.wrap.dataset.seq)
      const msgObj = seq ? msgObjFor(seq) : null
      if (!msgObj) return
      e.preventDefault()
      e.stopPropagation()
      const rect = hit.bub.getBoundingClientRect()
      const x = clamp((e.clientX - rect.left) / (rect.width || 1), -1.8, 2.8)
      const y = clamp((e.clientY - rect.top) / (rect.height || 1), -0.65, 1.65)
      placeSticker(hit.bub, msgObj, p.emoji, p.existingStickerId, x, y)
    })
  }
  D.addEventListener('DOMContentLoaded', setupMessagesContainerDrop)
  setTimeout(setupMessagesContainerDrop, 500)

  /* Touch drag for phones. Fixes vs. 14.0.86: no document-wide non-passive
     touchmove (that made every scroll wait for the main thread), panel
     emoji/stickers/typed text need a short hold so plain swipes still
     scroll, and the ghost moves with transforms, hit-testing once a frame. */
  function enableMobileEmojiDrag () {
    const G = { ghost: null, emoji: null, stickerId: null, stEl: null, src: '', over: null, sx: 0, sy: 0, x: 0, y: 0, active: false, hold: 0, raf: 0 }

    function ghostAt (x, y) {
      if (G.ghost) G.ghost.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(1.35)'
    }
    function createGhost (x, y, what) {
      if (G.ghost) G.ghost.remove()
      const g = D.createElement('div')
      g.className = 'mobile-drag-ghost'
      g.style.cssText = 'pointer-events:none;left:0;top:0;transition:none;will-change:transform'
      const im = (W.EMOJIIMG && EMOJIIMG.imgFor) ? EMOJIIMG.imgFor(what) : null
      if (im) g.appendChild(im)
      else {
        const isText = (what.length > 2 || !/^[\p{Emoji}\u200d\ufe0f]+$/u.test(what))
        if (isText) {
          g.classList.add('text-ghost')
          g.textContent = what.slice(0, 32)
        } else {
          g.textContent = what
          g.style.fontSize = '34px'
        }
      }
      G.ghost = g
      D.body.appendChild(g)
      ghostAt(x, y)
    }
    function arm (ms, onArm) {
      clearTimeout(G.hold)
      G.hold = setTimeout(() => {
        G.hold = 0
        if (!G.emoji) return
        G.active = true
        createGhost(G.x, G.y, G.emoji)
        if (onArm) onArm()
        try { if (navigator.vibrate) navigator.vibrate(22) } catch (e) {}
      }, ms)
    }
    function hover () {
      G.raf = 0
      if (!G.active) return
      const hit = msgAtPoint(G.x, G.y)
      const bub = hit ? hit.bub : null
      if (bub !== G.over) {
        if (G.over) G.over.classList.remove('drag-over')
        G.over = bub
        if (bub) bub.classList.add('drag-over')
      }
    }

    D.addEventListener('touchstart', e => {
      clearTimeout(G.hold)
      G.hold = 0
      G.emoji = null
      G.stickerId = null
      G.stEl = null
      G.src = ''
      G.active = false
      if (!e.touches || e.touches.length !== 1) return
      const t = e.touches[0]
      const tg = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentElement)
      if (!tg || !tg.closest) return
      G.sx = G.x = t.clientX
      G.sy = G.y = t.clientY

      const stEl = tg.closest('.bubble-sticker')
      if (stEl) {
        G.src = 'sticker'
        G.stEl = stEl
        G.stickerId = stEl.dataset.stickerId || null
        G.emoji = stEl.dataset.emoji || stEl.textContent.trim()
        arm(280, () => { stEl.style.opacity = '0.25' })
        return
      }
      const item = tg.closest('.ep-item')
      if (item) {
        let em = item.getAttribute('data-emoji') || ''
        if (!em) { const img = item.querySelector('img'); if (img && img.alt) em = img.alt }
        if (!em) em = item.textContent.trim()
        if (!em) return
        G.src = 'panel'
        G.emoji = em
        arm(300, () => { const p = D.getElementById('emoji-panel'); if (p) p.classList.add('ep-drag-hide') })
        return
      }
      const inp = tg.closest('#input, .composer-input, [contenteditable="true"]')
      if (inp) {
        let txt = ''
        try {
          if (inp.selectionStart !== undefined && inp.selectionEnd !== undefined && inp.selectionStart !== inp.selectionEnd) txt = inp.value.substring(inp.selectionStart, inp.selectionEnd).trim()
          else if (W.getSelection && W.getSelection().toString().trim()) txt = W.getSelection().toString().trim()
          else if (inp.value && inp.value.trim().length <= 40) txt = inp.value.trim()
        } catch (er) {}
        if (txt) {
          G.src = 'input'
          G.emoji = txt
          arm(320)
        }
      }
    }, { passive: true })

    onDragMove = e => {
      if (!G.emoji) return
      const t = e.touches && e.touches[0]
      if (!t) return
      G.x = t.clientX
      G.y = t.clientY
      if (!G.active) {
        /* moved before the hold finished: it's a scroll / caret drag */
        if (Math.hypot(G.x - G.sx, G.y - G.sy) > 9) { clearTimeout(G.hold); G.hold = 0; G.emoji = null }
        return
      }
      if (e.cancelable) e.preventDefault()
      ghostAt(G.x, G.y)
      if (!G.raf) G.raf = requestAnimationFrame(hover)
    }
    const bindMove = el => {
      if (!el || el.__fxTm) return
      el.__fxTm = true
      el.addEventListener('touchmove', e => onDragMove(e), { passive: false })
    }
    const bindAll = () => {
      bindMove(D.getElementById('emoji-panel'))
      bindMove(D.getElementById('input'))
      D.querySelectorAll('.composer-input').forEach(bindMove)
    }
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', bindAll)
    else bindAll()
    setTimeout(bindAll, 1500)

    const endTouch = e => {
      clearTimeout(G.hold)
      G.hold = 0
      if (G.raf) { cancelAnimationFrame(G.raf); G.raf = 0 }
      const p = D.getElementById('emoji-panel')
      if (p) p.classList.remove('ep-drag-hide')
      if (G.over) G.over.classList.remove('drag-over')
      const wasActive = G.active && G.ghost && G.emoji
      if (wasActive) {
        if (e.cancelable && e.type === 'touchend') e.preventDefault()
        const t = e.changedTouches ? e.changedTouches[0] : null
        const cx = t ? t.clientX : G.x
        const cy = t ? t.clientY : G.y
        if (G.ghost) G.ghost.style.display = 'none'
        const hit = e.type === 'touchend' ? msgAtPoint(cx, cy) : null
        if (hit && hit.wrap.dataset.seq) {
          const seq = Number(hit.wrap.dataset.seq)
          const msgObj = msgObjFor(seq)
          if (msgObj) {
            const rect = hit.bub.getBoundingClientRect()
            const x = clamp((cx - rect.left) / (rect.width || 1), -0.85, 1.85)
            const y = clamp((cy - rect.top) / (rect.height || 1), -0.65, 1.65)
            placeSticker(hit.bub, msgObj, G.emoji, G.stickerId, x, y)
          }
        }
      }
      if (G.stEl) G.stEl.style.opacity = ''
      if (G.ghost) { G.ghost.remove(); G.ghost = null }
      G.emoji = null
      G.stickerId = null
      G.stEl = null
      G.over = null
      G.active = false
    }
    D.addEventListener('touchend', endTouch, { passive: false })
    D.addEventListener('touchcancel', endTouch, { passive: true })
  }
  enableMobileEmojiDrag()

  /* ============================================================ send button */
  /* Tap → send at once (the old path waited for tapfix's 600 ms relay because
     touchstart is prevented to keep the keyboard open). Hold 420 ms with
     text typed → effect sheet, and nothing gets sent behind its back. */
  function hookSendButton () {
    const btn = D.getElementById('send')
    if (!btn || btn.__sfeHooked) return
    btn.__sfeHooked = true
    const LONG = 420
    let timer = 0
    let sx = 0
    let sy = 0
    let moved = false
    let longAt = 0
    let touchAt = 0
    let tapSentAt = 0

    const canFx = () => {
      const inp = D.getElementById('input')
      const v = inp ? String(inp.value || '').trim() : ''
      if (!v || btn.disabled) return false
      if (W.S && S.editSeq) return false
      if (typeof W.recState === 'function' && W.recState() === 'locked') return false
      return true
    }
    const openSheet = () => {
      longAt = Date.now()
      btn.__fxLong = longAt
      btn.classList.remove('pressing')
      const inp = D.getElementById('input')
      const text = (inp && inp.value.trim()) || ''
      try { if (navigator.vibrate) navigator.vibrate(12) } catch (e) {}
      openSendEffectModal(text, eff => {
        pendingEffectToSend = eff
        btn.__fxSending = true
        try { btn.click() } finally { btn.__fxSending = false }
        /* send() takes it synchronously; never let it leak into a later message */
        setTimeout(() => { pendingEffectToSend = null }, 0)
      })
    }
    const cancel = () => {
      if (timer) { clearTimeout(timer); timer = 0 }
      btn.classList.remove('pressing')
    }

    btn.addEventListener('click', e => {
      if (btn.__fxSending) return
      const t = Date.now()
      if (longAt && t - longAt < 1500) { e.preventDefault(); e.stopImmediatePropagation(); return }
      if (e.isTrusted && tapSentAt && t - tapSentAt < 700) { e.preventDefault(); e.stopImmediatePropagation() }
    }, true)
    btn.addEventListener('contextmenu', e => {
      if (Date.now() - touchAt < 1500 || (longAt && Date.now() - longAt < 1500)) { e.preventDefault(); e.stopImmediatePropagation() }
    }, true)

    btn.addEventListener('touchstart', e => {
      touchAt = Date.now()
      longAt = 0
      moved = false
      cancel()
      if (!e.touches || e.touches.length !== 1) return
      sx = e.touches[0].clientX
      sy = e.touches[0].clientY
      btn.classList.add('pressing')
      if (canFx()) timer = setTimeout(() => { timer = 0; if (!moved) openSheet() }, LONG)
    }, { passive: true })
    btn.addEventListener('touchmove', e => {
      const t = e.touches && e.touches[0]
      if (t && Math.hypot(t.clientX - sx, t.clientY - sy) > 14) { moved = true; cancel() }
    }, { passive: true })
    btn.addEventListener('touchend', e => {
      const wasLong = !!longAt && Date.now() - longAt < 4000
      cancel()
      /* no compat mouse events / native click, and tapfix won't relay */
      if (e.cancelable) e.preventDefault()
      if (wasLong || moved) return
      tapSentAt = Date.now()
      btn.click()
    }, { passive: false })
    btn.addEventListener('touchcancel', cancel, { passive: true })

    /* mouse: long-press too (right-click keeps the schedule menu) */
    btn.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      longAt = 0
      cancel()
      if (canFx()) timer = setTimeout(() => { timer = 0; openSheet() }, LONG)
    })
    btn.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') cancel() })
    btn.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') cancel() })
    btn.addEventListener('pointercancel', cancel)
  }

  /* ===================================================================== API */
  W.iMessageFx = {
    openSendEffectModal,
    playScreenEffect,
    stopScreenEffect,
    checkAndAutoPlay,
    setupBubbleStickerDrop,
    renderStickersOnBubble,
    hookSendButton,
    consumePendingEffect: () => {
      const e = pendingEffectToSend
      pendingEffectToSend = null
      return e
    },
    effectId,
    makeEffect,
    effectLabel,
    decorate,
    tapEffect,
    playBubble,
    stopBubble,
    /* Android back button / external close of the effect picker */
    closeSheet: () => {
      if (!SHEET) return false
      SHEET.close(false, false)
      return true
    },
    sheetOpen: () => !!SHEET,
    autoplay: autoplayOn,
    setAutoplay,
    quality: () => QUALITY,
    BUBBLE_EFFECTS,
    SCREEN_EFFECTS,
    version: '14.0.89'
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', hookSendButton)
  else hookSendButton()
  setTimeout(hookSendButton, 1500)
})()
