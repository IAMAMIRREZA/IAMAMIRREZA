/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'
  const D = document
  const ic = (n, s) => (typeof icon === 'function' ? icon(n, s || 20) : '')
  const say = m => { if (typeof toast === 'function') toast(m) }

  function el (tag, cls, txt) {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  const PRESETS = [
    { k: 'none', fa: 'اصلی', f: {} },
    { k: 'clear', fa: 'شفاف', f: { contrast: 12, saturation: 10, sharpen: 20 } },
    { k: 'warm', fa: 'گرم', f: { warmth: 35, saturation: 12, brightness: 4 } },
    { k: 'cool', fa: 'سرد', f: { warmth: -35, contrast: 8 } },
    { k: 'mono', fa: 'سیاه‌وسفید', f: { saturation: -100, contrast: 14 } },
    { k: 'film', fa: 'فیلم', f: { contrast: -10, saturation: -18, fade: 32, warmth: 12 } },
    { k: 'vivid', fa: 'زنده', f: { saturation: 42, contrast: 16, brightness: 3 } },
    { k: 'soft', fa: 'ملایم', f: { fade: 26, brightness: 8, contrast: -8 } },
    { k: 'night', fa: 'شب', f: { brightness: -12, contrast: 22, warmth: -18, vignette: 40 } },
    { k: 'dram', fa: 'دراماتیک', f: { contrast: 34, saturation: -12, vignette: 55, sharpen: 25 } },
  ]

  const ADJ = [
    { k: 'brightness', fa: 'روشنایی', min: -100, max: 100 },
    { k: 'contrast', fa: 'کنتراست', min: -100, max: 100 },
    { k: 'saturation', fa: 'اشباع رنگ', min: -100, max: 100 },
    { k: 'warmth', fa: 'دمای رنگ', min: -100, max: 100 },
    { k: 'fade', fa: 'محوشدگی', min: 0, max: 100 },
    { k: 'vignette', fa: 'سایهٔ گوشه', min: 0, max: 100 },
    { k: 'sharpen', fa: 'وضوح', min: 0, max: 100 },
    { k: 'blur', fa: 'تاری', min: 0, max: 100 },
  ]

  const RATIOS = [
    { k: 'free', fa: 'آزاد', r: 0 },
    { k: 'sq', fa: '۱:۱', r: 1 },
    { k: 'p34', fa: '۳:۴', r: 3 / 4 },
    { k: 'l43', fa: '۴:۳', r: 4 / 3 },
    { k: 'p916', fa: '۹:۱۶', r: 9 / 16 },
    { k: 'l169', fa: '۱۶:۹', r: 16 / 9 },
  ]

  const PENS = ['#ffffff', '#000000', '#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#2a9ef1', '#5856d6', '#ff2d92']

  /* ---------- State ---------- */
  function newState (img) {
    return {
      img,
      rotate: 0,
      flipH: false,
      flipV: false,
      crop: null,
      preset: 'none',
      adj: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, sharpen: 0, blur: 0 },
      layers: [], // {type:'draw', pts, color, size} | {type:'text', ...} | {type:'sticker', ...}
      tool: 'filter',
      pen: { color: '#ff3b30', size: 8, mode: 'brush' },
    }
  }

  function effective (st) {
    const p = PRESETS.find(x => x.k === st.preset)
    const base = (p && p.f) || {}
    const out = {}
    for (const a of ADJ) out[a.k] = clamp((base[a.k] || 0) + (st.adj[a.k] || 0), a.min, a.max)
    return out
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

  function cssFilter (f) {
    const parts = []
    parts.push('brightness(' + (1 + f.brightness / 160) + ')')
    parts.push('contrast(' + (1 + f.contrast / 130) + ')')
    parts.push('saturate(' + (1 + f.saturation / 100) + ')')
    if (f.warmth) parts.push('sepia(' + Math.min(0.7, Math.abs(f.warmth) / 145) + ')' + (f.warmth < 0 ? ' hue-rotate(170deg)' : ''))
    if (f.fade) parts.push('opacity(' + (1 - f.fade / 340) + ')')
    if (f.blur) parts.push('blur(' + (f.blur / 26) + 'px)')
    if (f.sharpen) parts.push('contrast(' + (1 + f.sharpen / 420) + ')')
    return parts.join(' ')
  }

  function baseCanvas (st) {
    const im = st.img
    const rot = ((st.rotate % 360) + 360) % 360
    const swap = rot === 90 || rot === 270
    const w = swap ? im.naturalHeight : im.naturalWidth
    const h = swap ? im.naturalWidth : im.naturalHeight
    const cv = D.createElement('canvas'); cv.width = w; cv.height = h
    const cx = cv.getContext('2d')
    cx.save()
    cx.translate(w / 2, h / 2)
    cx.rotate(rot * Math.PI / 180)
    cx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1)
    cx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2)
    cx.restore()
    return cv
  }

  function render (st, maxSide) {
    const src = baseCanvas(st)
    const cr = st.crop || { x: 0, y: 0, w: src.width, h: src.height }
    let ow = Math.max(1, Math.round(cr.w))
    let oh = Math.max(1, Math.round(cr.h))
    if (maxSide && Math.max(ow, oh) > maxSide) {
      const k = maxSide / Math.max(ow, oh)
      ow = Math.max(1, Math.round(ow * k)); oh = Math.max(1, Math.round(oh * k))
    }
    const cv = D.createElement('canvas'); cv.width = ow; cv.height = oh
    const cx = cv.getContext('2d')
    const f = effective(st)
    cx.filter = cssFilter(f)
    cx.drawImage(src, cr.x, cr.y, cr.w, cr.h, 0, 0, ow, oh)
    cx.filter = 'none'
    if (f.vignette) {
      const g = cx.createRadialGradient(ow / 2, oh / 2, Math.min(ow, oh) * 0.28, ow / 2, oh / 2, Math.max(ow, oh) * 0.75)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, 'rgba(0,0,0,' + (f.vignette / 125) + ')')
      cx.fillStyle = g
      cx.fillRect(0, 0, ow, oh)
    }
    drawLayers(cx, st, ow, oh)
    return cv
  }

  function drawLayers (cx, st, w, h) {
    for (const L of st.layers) {
      if (L.type === 'draw') {
        cx.save()
        cx.lineCap = 'round'; cx.lineJoin = 'round'
        cx.strokeStyle = L.color
        cx.lineWidth = Math.max(1, L.size * (w / 1000))
        if (L.mode === 'neon') { cx.shadowColor = L.color; cx.shadowBlur = cx.lineWidth * 1.6 }
        if (L.mode === 'marker') { cx.globalAlpha = 0.45; cx.lineWidth *= 2.2 }
        cx.beginPath()
        L.pts.forEach((p, i) => { const x = p[0] * w, y = p[1] * h; i ? cx.lineTo(x, y) : cx.moveTo(x, y) })
        if (L.pts.length === 1) { cx.lineTo(L.pts[0][0] * w + 0.1, L.pts[0][1] * h) }
        cx.stroke()
        cx.restore()
      } else if (L.type === 'text') {
        cx.save()
        const fs = Math.max(10, L.size * (w / 1000))
        cx.font = '700 ' + fs + 'px Vazirmatn, system-ui, sans-serif'
        cx.textBaseline = 'middle'
        cx.textAlign = 'center'
        cx.direction = 'rtl'
        const x = L.x * w, y = L.y * h
        if (L.style === 'bg') {
          const m = cx.measureText(L.text)
          const pw = m.width + fs * 0.7, ph = fs * 1.5
          cx.fillStyle = L.color
          roundRect(cx, x - pw / 2, y - ph / 2, pw, ph, fs * 0.35)
          cx.fill()
          cx.fillStyle = pickInk(L.color)
        } else if (L.style === 'outline') {
          cx.lineWidth = fs * 0.16; cx.strokeStyle = 'rgba(0,0,0,.55)'
          cx.strokeText(L.text, x, y)
          cx.fillStyle = L.color
        } else {
          cx.shadowColor = 'rgba(0,0,0,.45)'; cx.shadowBlur = fs * 0.35
          cx.fillStyle = L.color
        }
        cx.fillText(L.text, x, y)
        cx.restore()
      } else if (L.type === 'sticker' && L.img && L.img.complete) {
        const sw = L.w * w
        const sh = sw * (L.img.naturalHeight / L.img.naturalWidth || 1)
        cx.drawImage(L.img, L.x * w - sw / 2, L.y * h - sh / 2, sw, sh)
      }
    }
  }

  function roundRect (cx, x, y, w, h, r) {
    cx.beginPath()
    cx.moveTo(x + r, y)
    cx.arcTo(x + w, y, x + w, y + h, r)
    cx.arcTo(x + w, y + h, x, y + h, r)
    cx.arcTo(x, y + h, x, y, r)
    cx.arcTo(x, y, x + w, y, r)
    cx.closePath()
  }
  function pickInk (hex) {
    const c = hex.replace('#', '')
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16)
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111' : '#fff'
  }

  /* ---------- User interface ---------- */
  function open (file, onDone) {
    if (file.type === 'image/gif' || /\.gif$/i.test(file.name || '')) { if (window.Web14024) return Web14024.gifEditor(file, onDone); say('Use the GIF editor to preserve animation'); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => build(img, url, file, onDone)
    img.onerror = () => { URL.revokeObjectURL(url); say('خواندن تصویر ناموفق بود') }
    img.src = url
  }

  function build (img, url, file, onDone) {
    const st = newState(img)
    const root = el('div', 'ped')
    const stage = el('div', 'ped-stage')
    const holder = el('div', 'ped-holder')
    const cv = D.createElement('canvas'); cv.className = 'ped-canvas'
    const overlay = el('div', 'ped-over')
    holder.append(cv, overlay)
    stage.appendChild(holder)

    const head = el('div', 'ped-head')
    const btnClose = el('button', 'ped-ib'); btnClose.type = 'button'; btnClose.title = 'بستن'; btnClose.innerHTML = ic('close', 20)
    const title = el('div', 'ped-title', 'ویرایش تصویر')
    const btnUndo = el('button', 'ped-ib'); btnUndo.type = 'button'; btnUndo.title = 'برگشت'; btnUndo.innerHTML = ic('reply', 19)
    const btnReset = el('button', 'ped-ib'); btnReset.type = 'button'; btnReset.title = 'بازنشانی'; btnReset.innerHTML = ic('eraser', 19)
    head.append(btnClose, title, btnUndo, btnReset)

    const tools = el('div', 'ped-tools')
    const TOOLBOX = [
      ['filter', 'فیلترها', 'star2'],
      ['adjust', 'تنظیم دقیق', 'gear'],
      ['crop', 'برش و چرخش', 'image'],
      ['draw', 'قلم', 'pencil'],
      ['text', 'متن', 'textsize'],
      ['sticker', 'برچسب', 'bookmark'],
    ]
    const panel = el('div', 'ped-panel')

    const foot = el('div', 'ped-foot')
    const capWrap = el('div', 'ped-cap')
    const capIc = el('span', 'ped-capic'); capIc.innerHTML = ic('pencil', 16)
    const cap = D.createElement('textarea')
    cap.className = 'ped-capin'; cap.rows = 1; cap.placeholder = 'زیرنویس بنویسید…'
    cap.oninput = () => { cap.style.height = 'auto'; cap.style.height = Math.min(96, cap.scrollHeight) + 'px' }
    capWrap.append(capIc, cap)
    let spo = false
    const btnSpo = el('button', 'ped-ib ped-spo'); btnSpo.type = 'button'
    btnSpo.title = 'ارسال به‌صورت مخفی'; btnSpo.innerHTML = ic('eye', 19)
    btnSpo.onclick = () => { spo = !spo; btnSpo.classList.toggle('on', spo) }
    const send = el('button', 'ped-send'); send.type = 'button'; send.title = 'ارسال'; send.innerHTML = ic('send', 20)
    foot.append(capWrap, btnSpo, send)

    root.append(head, stage, panel, tools, foot)
    D.body.appendChild(root)
    requestAnimationFrame(() => root.classList.add('on'))

    let view = { w: 0, h: 0 }
    const gestureAbort = new AbortController()
    let handleAbort = new AbortController()
    function paint () {
      const src = baseCanvas(st)
      const cr = st.crop || { x: 0, y: 0, w: src.width, h: src.height }
      const box = stage.getBoundingClientRect()
      const maxW = box.width - 24, maxH = box.height - 24
      const k = Math.min(maxW / cr.w, maxH / cr.h, 1.6)
      const w = Math.max(40, Math.round(cr.w * k)), h = Math.max(40, Math.round(cr.h * k))
      view = { w, h }
      cv.width = w; cv.height = h
      cv.style.width = w + 'px'; cv.style.height = h + 'px'
      holder.style.width = w + 'px'; holder.style.height = h + 'px'
      const cx = cv.getContext('2d')
      const f = effective(st)
      cx.clearRect(0, 0, w, h)
      cx.filter = cssFilter(f)
      if (st.tool === 'crop') {
        cx.drawImage(src, 0, 0, src.width, src.height, 0, 0, w, h)
      } else {
        cx.drawImage(src, cr.x, cr.y, cr.w, cr.h, 0, 0, w, h)
      }
      cx.filter = 'none'
      if (f.vignette && st.tool !== 'crop') {
        const g = cx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.75)
        g.addColorStop(0, 'rgba(0,0,0,0)')
        g.addColorStop(1, 'rgba(0,0,0,' + (f.vignette / 125) + ')')
        cx.fillStyle = g; cx.fillRect(0, 0, w, h)
      }
      if (st.tool !== 'crop') drawLayers(cx, st, w, h)
    }

    function chipRow (items, active, onPick, cls) {
      const row = el('div', 'ped-chips' + (cls ? ' ' + cls : ''))
      items.forEach(it => {
        const b = el('button', 'ped-chip' + (it.k === active ? ' on' : ''))
        b.type = 'button'
        if (it.thumb) { b.appendChild(it.thumb); b.appendChild(el('span', 'ped-chl', it.fa)) } else b.textContent = it.fa
        b.onclick = () => { onPick(it); row.querySelectorAll('.ped-chip').forEach(x => x.classList.remove('on')); b.classList.add('on') }
        row.appendChild(b)
      })
      return row
    }

    function slider (a) {
      const wrap = el('div', 'ped-slide')
      const top = el('div', 'ped-sltop')
      top.append(el('span', 'ped-sllab', a.fa), el('span', 'ped-slval', String(st.adj[a.k])))
      const r = D.createElement('input')
      r.type = 'range'; r.min = a.min; r.max = a.max; r.value = st.adj[a.k]; r.className = 'ped-range'
      r.oninput = () => {
        st.adj[a.k] = Number(r.value)
        top.lastChild.textContent = (typeof faNum === 'function' ? faNum(r.value) : r.value)
        wrap.classList.toggle('act', Number(r.value) !== 0)
        paint()
      }
      r.ondblclick = () => { r.value = 0; r.oninput() }
      top.lastChild.textContent = (typeof faNum === 'function' ? faNum(st.adj[a.k]) : st.adj[a.k])
      wrap.classList.toggle('act', st.adj[a.k] !== 0)
      wrap.append(top, r)
      return wrap
    }

    function thumbFor (p) {
      const c = D.createElement('canvas'); c.width = 56; c.height = 56
      const x = c.getContext('2d')
      const src = st.img
      const s = Math.min(src.naturalWidth, src.naturalHeight)
      const tmp = Object.assign({}, st, { preset: p.k, adj: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, sharpen: 0, blur: 0 } })
      x.filter = cssFilter(effective(tmp))
      x.drawImage(src, (src.naturalWidth - s) / 2, (src.naturalHeight - s) / 2, s, s, 0, 0, 56, 56)
      c.className = 'ped-th'
      return c
    }

    let cropUI = null
    function showPanel () {
      panel.innerHTML = ''
      overlay.innerHTML = ''
      overlay.className = 'ped-over t-' + st.tool
      cropUI = null
      if (st.tool === 'filter') {
        panel.appendChild(chipRow(PRESETS.map(p => ({ k: p.k, fa: p.fa, thumb: thumbFor(p) })), st.preset, it => { st.preset = it.k; paint() }, 'thumbs'))
      } else if (st.tool === 'adjust') {
        const box = el('div', 'ped-adj')
        ADJ.forEach(a => box.appendChild(slider(a)))
        panel.appendChild(box)
      } else if (st.tool === 'crop') {
        const acts = el('div', 'ped-rot')
        const mk = (t, lab, fn) => { const b = el('button', 'ped-rb'); b.type = 'button'; b.innerHTML = ic(t, 18) + '<span>' + lab + '</span>'; b.onclick = fn; return b }
        acts.append(
          mk('reply', 'چرخش چپ', () => { st.rotate = (st.rotate + 270) % 360; st.crop = null; showPanel(); paint() }),
          mk('forward', 'چرخش راست', () => { st.rotate = (st.rotate + 90) % 360; st.crop = null; showPanel(); paint() }),
          mk('up', 'آینهٔ افقی', () => { st.flipH = !st.flipH; paint() }),
          mk('down', 'آینهٔ عمودی', () => { st.flipV = !st.flipV; paint() }),
        )
        panel.append(chipRow(RATIOS, 'free', it => setRatio(it.r)), acts)
        buildCrop()
      } else if (st.tool === 'draw') {
        const box = el('div', 'ped-draw')
        const modes = [{ k: 'brush', fa: 'قلم' }, { k: 'marker', fa: 'ماژیک' }, { k: 'neon', fa: 'نئون' }]
        box.appendChild(chipRow(modes, st.pen.mode, it => { st.pen.mode = it.k }))
        const cols = el('div', 'ped-cols')
        PENS.forEach(c => {
          const b = el('button', 'ped-col' + (c === st.pen.color ? ' on' : ''))
          b.type = 'button'; b.style.background = c
          b.onclick = () => { st.pen.color = c; cols.querySelectorAll('.ped-col').forEach(x => x.classList.remove('on')); b.classList.add('on') }
          cols.appendChild(b)
        })
        const sz = D.createElement('input')
        sz.type = 'range'; sz.min = 2; sz.max = 40; sz.value = st.pen.size; sz.className = 'ped-range thin'
        sz.oninput = () => { st.pen.size = Number(sz.value) }
        box.append(cols, sz)
        panel.appendChild(box)
      } else if (st.tool === 'text') {
        const box = el('div', 'ped-draw')
        const inp = D.createElement('input')
        inp.type = 'text'; inp.className = 'ped-tinp'; inp.placeholder = 'متن را بنویسید و بیفزایید…'
        const styles = [{ k: 'plain', fa: 'ساده' }, { k: 'outline', fa: 'حاشیه‌دار' }, { k: 'bg', fa: 'زمینه‌دار' }]
        let stl = 'plain'; let col = '#ffffff'; let size = 46
        box.appendChild(inp)
        box.appendChild(chipRow(styles, stl, it => { stl = it.k }))
        const cols = el('div', 'ped-cols')
        PENS.forEach(c => {
          const b = el('button', 'ped-col' + (c === col ? ' on' : ''))
          b.type = 'button'; b.style.background = c
          b.onclick = () => { col = c; cols.querySelectorAll('.ped-col').forEach(x => x.classList.remove('on')); b.classList.add('on') }
          cols.appendChild(b)
        })
        const sz = D.createElement('input')
        sz.type = 'range'; sz.min = 18; sz.max = 120; sz.value = size; sz.className = 'ped-range thin'
        sz.oninput = () => { size = Number(sz.value) }
        const add = el('button', 'btn small', 'افزودن متن')
        add.type = 'button'
        add.onclick = () => {
          const t = inp.value.trim()
          if (!t) { say('متن خالی است'); return }
          st.layers.push({ type: 'text', text: t, x: 0.5, y: 0.5, size, color: col, style: stl })
          inp.value = ''
          paint(); buildHandles()
        }
        box.append(cols, sz, add)
        panel.appendChild(box)
        buildHandles()
      } else if (st.tool === 'sticker') {
        const box = el('div', 'ped-stk')
        const info = el('div', 'ped-hint', 'یک برچسب را برای افزودن روی تصویر انتخاب کنید. با کشیدن جابه‌جا و با لغزنده بزرگ/کوچک می‌شود.')
        box.appendChild(info)
        const grid = el('div', 'ped-stkgrid')
        box.appendChild(grid)
        panel.appendChild(box)
        const fill = list => {
          grid.innerHTML = ''
          if (!list.length) { grid.appendChild(el('div', 'ped-hint', 'برچسبی موجود نیست. از بخش «برچسب‌ها» یک بسته بسازید یا نصب کنید.')); return }
          list.slice(0, 60).forEach(s => {
            const b = el('button', 'ped-stkb'); b.type = 'button'
            const im = D.createElement('img'); im.src = (typeof abs === 'function' ? abs(s.url) : s.url); im.alt = ''
            b.appendChild(im)
            b.onclick = () => {
              const li = new Image(); li.crossOrigin = 'anonymous'
              li.onload = () => { st.layers.push({ type: 'sticker', img: li, x: 0.5, y: 0.5, w: 0.3 }); paint(); buildHandles() }
              li.src = im.src
            }
            grid.appendChild(b)
          })
        }
        if (window.STICKERS7) {
          STICKERS7.load().then(s => {
            const all = (s.recent || []).concat(...(s.packs || []).map(p => p.items || []))
            const seen = new Set(); const uniq = []
            for (const x of all) { if (x && x.url && !seen.has(x.url)) { seen.add(x.url); uniq.push(x) } }
            fill(uniq)
          })
        } else fill([])
        buildHandles()
      }
      paint()
    }

    function buildHandles () {
      handleAbort.abort(); handleAbort = new AbortController()
      overlay.innerHTML = ''
      if (st.tool !== 'text' && st.tool !== 'sticker') return
      st.layers.forEach((L, i) => {
        if (L.type !== 'text' && L.type !== 'sticker') return
        const h = el('div', 'ped-handle')
        const place = () => { h.style.left = (L.x * 100) + '%'; h.style.top = (L.y * 100) + '%' }
        place()
        const del = el('button', 'ped-hdel'); del.type = 'button'; del.innerHTML = ic('close', 12)
        del.onclick = e => { e.stopPropagation(); st.layers.splice(i, 1); paint(); buildHandles() }
        h.appendChild(del)
        if (L.type === 'sticker') {
          const bg = el('button', 'ped-hzoom'); bg.type = 'button'; bg.innerHTML = ic('plus', 12)
          bg.onclick = e => { e.stopPropagation(); L.w = Math.min(1, L.w + 0.06); paint() }
          const sm = el('button', 'ped-hzoom minus'); sm.type = 'button'; sm.textContent = '–'
          sm.onclick = e => { e.stopPropagation(); L.w = Math.max(0.06, L.w - 0.06); paint() }
          h.append(bg, sm)
        }
        let drag = false
        h.addEventListener('pointerdown', e => { if(e.target.closest('button'))return; drag=true;e.preventDefault();h.setPointerCapture(e.pointerId) }, {signal:handleAbort.signal})
        h.addEventListener('pointermove', e => { if(!drag)return;const r=holder.getBoundingClientRect();L.x=clamp((e.clientX-r.left)/r.width,0,1);L.y=clamp((e.clientY-r.top)/r.height,0,1);place();paint() }, {signal:handleAbort.signal})
        h.addEventListener('pointerup',()=>{drag=false},{signal:handleAbort.signal})
        h.addEventListener('pointercancel',()=>{drag=false},{signal:handleAbort.signal})
        overlay.appendChild(h)
      })
    }

    let cur = null
    const pos = e => {
      const r = cv.getBoundingClientRect()
      const p = e.touches ? e.touches[0] : e
      return [clamp((p.clientX - r.left) / r.width, 0, 1), clamp((p.clientY - r.top) / r.height, 0, 1)]
    }
    cv.addEventListener('pointerdown', e => {
      if(st.tool!=='draw')return;e.preventDefault();cv.setPointerCapture(e.pointerId)
      cur={type:'draw',pts:[pos(e)],color:st.pen.color,size:st.pen.size,mode:st.pen.mode};st.layers.push(cur);paint()
    },{signal:gestureAbort.signal})
    cv.addEventListener('pointermove', e=>{if(!cur)return;e.preventDefault();const points=e.getCoalescedEvents?e.getCoalescedEvents():[e];for(const pt of (points.length?points:[e]))cur.pts.push(pos(pt));paint()},{signal:gestureAbort.signal})
    cv.addEventListener('pointerup',()=>{cur=null},{signal:gestureAbort.signal})
    cv.addEventListener('pointercancel',()=>{cur=null},{signal:gestureAbort.signal})

    let sel = null
    function buildCrop () {
      const src = baseCanvas(st)
      const cr = st.crop || { x: 0, y: 0, w: src.width, h: src.height }
      sel = { x: cr.x / src.width, y: cr.y / src.height, w: cr.w / src.width, h: cr.h / src.height, sw: src.width, sh: src.height }
      const frame = el('div', 'ped-crop')
      for (const c of ['tl', 'tr', 'bl', 'br']) {
        const k = el('span', 'ped-ch ' + c)
        k.addEventListener('mousedown', e => grab(e, c))
        k.addEventListener('touchstart', e => grab(e, c), { passive: false })
        frame.appendChild(k)
      }
      const g = el('div', 'ped-grid')
      frame.appendChild(g)
      overlay.appendChild(frame)
      const place = () => {
        frame.style.left = (sel.x * 100) + '%'
        frame.style.top = (sel.y * 100) + '%'
        frame.style.width = (sel.w * 100) + '%'
        frame.style.height = (sel.h * 100) + '%'
      }
      place()
      let mode = null, from = null, orig = null
      function grab (e, c) { e.preventDefault(); e.stopPropagation(); mode = c; from = point(e); orig = Object.assign({}, sel) }
      frame.addEventListener('mousedown', e => { if (e.target === frame || e.target === g) { mode = 'move'; from = point(e); orig = Object.assign({}, sel) } })
      frame.addEventListener('touchstart', e => { if (e.target === frame || e.target === g) { e.preventDefault(); mode = 'move'; from = point(e); orig = Object.assign({}, sel) } }, { passive: false })
      function point (e) {
        const r = holder.getBoundingClientRect()
        const p = e.touches ? e.touches[0] : e
        return [(p.clientX - r.left) / r.width, (p.clientY - r.top) / r.height]
      }
      const mv = e => {
        if (!mode) return
        const p = point(e)
        const dx = p[0] - from[0], dy = p[1] - from[1]
        if (mode === 'move') {
          sel.x = clamp(orig.x + dx, 0, 1 - sel.w)
          sel.y = clamp(orig.y + dy, 0, 1 - sel.h)
        } else {
          let x = orig.x, y = orig.y, w = orig.w, h = orig.h
          if (mode.includes('l')) { x = clamp(orig.x + dx, 0, orig.x + orig.w - 0.06); w = orig.w - (x - orig.x) }
          if (mode.includes('r')) { w = clamp(orig.w + dx, 0.06, 1 - orig.x) }
          if (mode.includes('t')) { y = clamp(orig.y + dy, 0, orig.y + orig.h - 0.06); h = orig.h - (y - orig.y) }
          if (mode.includes('b')) { h = clamp(orig.h + dy, 0.06, 1 - orig.y) }
          sel.x = x; sel.y = y; sel.w = w; sel.h = h
          if (ratio) applyRatio(mode)
        }
        place()
      }
      const up = () => {
        if (!mode) return
        mode = null
        st.crop = { x: sel.x * sel.sw, y: sel.y * sel.sh, w: sel.w * sel.sw, h: sel.h * sel.sh }
      }
      D.addEventListener('mousemove', mv, {signal:gestureAbort.signal})
      D.addEventListener('touchmove', e => { if (mode) { e.preventDefault(); mv(e) } }, { passive: false, signal:gestureAbort.signal })
      D.addEventListener('mouseup', up, {signal:gestureAbort.signal})
      D.addEventListener('touchend', up, {signal:gestureAbort.signal})
      cropUI = { place, frame }
    }
    let ratio = 0
    function applyRatio () {
      if (!ratio || !sel) return
      const pxW = sel.w * sel.sw
      const pxH = pxW / ratio
      sel.h = clamp(pxH / sel.sh, 0.06, 1 - sel.y)
    }
    function setRatio (r) {
      ratio = r
      if (!sel) return
      if (!r) return
      const cx0 = sel.x + sel.w / 2, cy0 = sel.y + sel.h / 2
      let pxW = Math.min(sel.sw, sel.sh * r)
      let pxH = pxW / r
      sel.w = pxW / sel.sw; sel.h = pxH / sel.sh
      sel.x = clamp(cx0 - sel.w / 2, 0, 1 - sel.w)
      sel.y = clamp(cy0 - sel.h / 2, 0, 1 - sel.h)
      st.crop = { x: sel.x * sel.sw, y: sel.y * sel.sh, w: sel.w * sel.sw, h: sel.h * sel.sh }
      if (cropUI) cropUI.place()
    }

    TOOLBOX.forEach(([k, fa, i2]) => {
      const b = el('button', 'ped-tool' + (st.tool === k ? ' on' : ''))
      b.type = 'button'; b.title = fa
      b.innerHTML = ic(i2, 20) + '<span>' + fa + '</span>'
      b.onclick = () => {
        st.tool = k
        tools.querySelectorAll('.ped-tool').forEach(x => x.classList.remove('on'))
        b.classList.add('on')
        showPanel()
      }
      tools.appendChild(b)
    })

    btnUndo.onclick = () => { if (st.layers.length) { st.layers.pop(); paint(); buildHandles() } else say('چیزی برای برگشت نیست') }
    btnReset.onclick = () => {
      st.rotate = 0; st.flipH = false; st.flipV = false; st.crop = null; st.preset = 'none'
      for (const a of ADJ) st.adj[a.k] = 0
      st.layers = []
      showPanel()
    }

    function close () {
      gestureAbort.abort(); handleAbort.abort(); window.removeEventListener('resize', paint)
      root.classList.remove('on')
      setTimeout(() => { root.remove(); URL.revokeObjectURL(url) }, 180)
      D.removeEventListener('keydown', onKey)
    }
    btnClose.onclick = () => close()
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); btnUndo.onclick() }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send.click() }
    }
    D.addEventListener('keydown', onKey)

    send.onclick = () => {
      send.disabled = true
      const out = render(st, 2560)
      out.toBlob(b => {
        if (!b) { send.disabled = false; say('ساخت تصویر ناموفق بود'); return }
        const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg'
        const f2 = new File([b], name, { type: 'image/jpeg' })
        const caption = cap.value.trim()
        close()
        onDone(f2, caption, spo)
      }, 'image/jpeg', 0.92)
    }

    showPanel()
    window.addEventListener('resize', paint)
  }

  window.EDITOR7 = { open, render }
})()
