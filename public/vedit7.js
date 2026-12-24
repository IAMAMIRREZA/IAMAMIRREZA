/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'
  const D = document
  const ic = (n, s) => (typeof icon === 'function' ? icon(n, s || 20) : '')
  const say = m => { if (typeof toast === 'function') toast(m) }
  const fa = v => { try { return window.faNum ? faNum(v) : String(v) } catch (e) { return String(v) } }
  const T = s => { try { return (window.I18N && I18N.t(s)) || s } catch (e) { return s } }

  function el (tag, cls, txt) {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  const QUALITY = [
    { k: 0, label: 'کیفیت اصلی' },
    { k: 720, label: null, num: 720 },
    { k: 480, label: null, num: 480 },
    { k: 360, label: null, num: 360 }
  ]

  function bitrateFor (w, h) {
    const v = Math.round(w * h * 30 * 0.07)
    return Math.max(400000, Math.min(6000000, v))
  }

  function pickMime () {
    const list = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ]
    for (const m of list) {
      try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m } catch (e) {}
    }
    return ''
  }

  function extOf (mime) {
    return /mp4/.test(mime) ? 'mp4' : 'webm'
  }

  function clock (s) {
    const t = Math.max(0, Math.floor(s))
    const m = Math.floor(t / 60)
    const r = t % 60
    return fa(m + ':' + (r < 10 ? '0' : '') + r)
  }

  function supported () {
    return !!(window.MediaRecorder && pickMime() && D.createElement('canvas').captureStream)
  }


  function render (src, opts, onProgress) {
    return new Promise((resolve, reject) => {
      const mime = pickMime()
      if (!mime) { reject(new Error(T('مرورگر شما ضبط ویدیو را پشتیبانی نمی‌کند'))); return }

      const v = D.createElement('video')
      v.src = src.url
      v.muted = true
      v.playsInline = true
      v.setAttribute('playsinline', '')
      v.preload = 'auto'

      const finish = (fn) => {
        try { v.pause() } catch (e) {}
        try { v.removeAttribute('src'); v.load() } catch (e) {}
        fn()
      }

      v.onerror = () => finish(() => reject(new Error(T('ویدیو خوانده نشد'))))

      v.onloadedmetadata = () => {
        const sw = v.videoWidth || 0
        const sh = v.videoHeight || 0
        if (!sw || !sh) { finish(() => reject(new Error(T('ابعاد ویدیو خوانده نشد')))); return }

        let w = sw
        let h = sh
        if (opts.height > 0 && sh > opts.height) {
          h = opts.height
          w = Math.round(sw * (h / sh))
        }
        w -= w % 2
        h -= h % 2

        const canvas = D.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const cx = canvas.getContext('2d')

        const stream = canvas.captureStream(30)

        let audioCtx = null
        if (!opts.mute) {
          try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)()
            const srcNode = audioCtx.createMediaElementSource(v)
            const dest = audioCtx.createMediaStreamDestination()
            srcNode.connect(dest)
            for (const t of dest.stream.getAudioTracks()) stream.addTrack(t)
            v.muted = false
            v.volume = 0
          } catch (e) {
            audioCtx = null
          }
        }

        let rec
        try {
          rec = new MediaRecorder(stream, {
            mimeType: mime,
            videoBitsPerSecond: bitrateFor(w, h)
          })
        } catch (e) {
          finish(() => reject(new Error(T('ضبط شروع نشد'))))
          return
        }

        const chunks = []
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data) }
        rec.onerror = () => finish(() => reject(new Error(T('ضبط با خطا متوقف شد'))))
        rec.onstop = () => {
          try { if (audioCtx) audioCtx.close() } catch (e) {}
          const blob = new Blob(chunks, { type: mime })
          finish(() => {
            if (!blob.size) { reject(new Error(T('خروجی خالی شد'))); return }
            resolve({ blob: blob, mime: mime, ext: extOf(mime), width: w, height: h })
          })
        }

        const from = Math.max(0, opts.start || 0)
        const to = Math.min(v.duration || 0, opts.end || v.duration || 0)
        const span = Math.max(0.1, to - from)
        let stopped = false

        const stop = () => {
          if (stopped) return
          stopped = true
          try { v.pause() } catch (e) {}
          try { rec.stop() } catch (e) {}
        }

        const draw = () => {
          if (stopped) return
          if (v.currentTime >= to - 0.02 || v.ended) { stop(); return }
          cx.drawImage(v, 0, 0, w, h)
          if (onProgress) onProgress(Math.min(1, (v.currentTime - from) / span))
          requestAnimationFrame(draw)
        }

        v.onseeked = () => {
          v.onseeked = null
          cx.drawImage(v, 0, 0, w, h)
          rec.start(250)
          v.play().then(() => requestAnimationFrame(draw)).catch(err => {
            stopped = true
            try { rec.stop() } catch (e) {}
            finish(() => reject(new Error((err && err.message) || T('پخش برای پردازش ممکن نشد'))))
          })
        }
        v.currentTime = from
      }
    })
  }


  function open (file, onDone) {
    if (!supported()) {
      say(T('ویرایشگر ویدیو در این مرورگر پشتیبانی نمی‌شود'))
      if (onDone) onDone(file, '', 'video')
      return
    }

    const url = URL.createObjectURL(file)
    const state = { start: 0, end: 0, dur: 0, height: 0, mute: false, gif: false, spo: false, busy: false }

    const back = el('div', 've-back')
    const box = el('div', 've-box')

    const head = el('div', 've-head')
    const title = el('div', 've-title', T('ویرایش ویدیو'))
    const x = el('button', 've-x')
    x.type = 'button'
    x.innerHTML = ic('close', 18)
    head.append(title, x)

    const stage = el('div', 've-stage')
    const vid = D.createElement('video')
    vid.className = 've-video'
    vid.src = url
    vid.controls = false
    vid.playsInline = true
    vid.setAttribute('playsinline', '')
    vid.preload = 'metadata'
    const playBtn = el('button', 've-play')
    playBtn.type = 'button'
    playBtn.innerHTML = ic('play', 26)
    stage.append(vid, playBtn)

    const trim = el('div', 've-trim')
    const track = el('div', 've-track')
    const sel = el('div', 've-sel')
    const hA = el('span', 've-h a')
    const hB = el('span', 've-h b')
    const play = el('span', 've-cursor')
    track.append(sel, play, hA, hB)
    const times = el('div', 've-times')
    const tFrom = el('span', 've-t', clock(0))
    const tLen = el('span', 've-len', '')
    const tTo = el('span', 've-t', clock(0))
    times.append(tFrom, tLen, tTo)
    trim.append(track, times)

    /* ---------- Quality ---------- */
    const qLab = el('div', 've-lab', T('کیفیت'))
    const qRow = el('div', 've-chips')
    const qBtns = []
    for (const q of QUALITY) {
      const b = el('button', 've-chip', q.label ? T(q.label) : fa(q.num) + 'p')
      b.type = 'button'
      b.onclick = () => {
        state.height = q.k
        for (const o of qBtns) o.el.classList.toggle('on', o.k === q.k)
        paintSize()
      }
      qRow.appendChild(b)
      qBtns.push({ k: q.k, el: b })
    }
    qBtns[0].el.classList.add('on')

    /* ---------- Options ---------- */
    const oRow = el('div', 've-chips')
    const muteBtn = el('button', 've-chip', T('بی‌صدا'))
    muteBtn.type = 'button'
    const gifBtn = el('button', 've-chip', T('تبدیل به گیف'))
    gifBtn.type = 'button'
    muteBtn.onclick = () => {
      state.mute = !state.mute
      muteBtn.classList.toggle('on', state.mute)
    }
    gifBtn.onclick = () => {
      state.gif = !state.gif
      gifBtn.classList.toggle('on', state.gif)
      muteBtn.classList.toggle('on', state.gif || state.mute)
      muteBtn.disabled = state.gif
      if (state.gif && state.end - state.start > GIF_MAX) {
        state.end = Math.min(state.dur, state.start + GIF_MAX)
        paintTrim()
      }
      hint.textContent = state.gif ? GIF_NOTE : ''
    }
    oRow.append(muteBtn, gifBtn)

    const spoBtn = el('button', 've-chip', T('مخفی'))
    spoBtn.type = 'button'
    spoBtn.onclick = () => {
      state.spo = !state.spo
      spoBtn.classList.toggle('on', state.spo)
    }
    oRow.appendChild(spoBtn)

    const hint = el('div', 've-hint', '')
    const size = el('div', 've-hint', '')

    const cap = D.createElement('input')
    cap.type = 'text'
    cap.className = 've-cap'
    cap.placeholder = T('زیرنویس (اختیاری)')

    const foot = el('div', 've-foot')
    const bar = el('div', 've-prog')
    const barIn = el('i')
    bar.appendChild(barIn)
    const cancel = el('button', 've-btn', T('انصراف'))
    cancel.type = 'button'
    const ok = el('button', 've-btn primary', T('ارسال'))
    ok.type = 'button'
    foot.append(bar, cancel, ok)

    box.append(head, stage, trim, qLab, qRow, oRow, hint, size, cap, foot)
    back.appendChild(box)
    D.body.appendChild(back)
    requestAnimationFrame(() => back.classList.add('on'))

    const GIF_MAX = 15
    const GIF_NOTE = T('گیف بی‌صدا و حلقه‌ای فرستاده می‌شود، حداکثر ۱۵ ثانیه')

    function paintTrim () {
      const d = state.dur || 1
      const a = (state.start / d) * 100
      const b = (state.end / d) * 100
      sel.style.insetInlineStart = a + '%'
      sel.style.width = Math.max(1, b - a) + '%'
      hA.style.insetInlineStart = a + '%'
      hB.style.insetInlineStart = b + '%'
      tFrom.textContent = clock(state.start)
      tTo.textContent = clock(state.end)
      tLen.textContent = clock(state.end - state.start)
      paintSize()
    }

    function paintSize () {
      const sw = vid.videoWidth || 0
      const sh = vid.videoHeight || 0
      if (!sw || !sh) { size.textContent = ''; return }
      let w = sw
      let h = sh
      if (state.height > 0 && sh > state.height) {
        h = state.height
        w = Math.round(sw * (h / sh))
      }
      w -= w % 2
      h -= h % 2
      const secs = Math.max(0.1, state.end - state.start)
      const guess = (bitrateFor(w, h) * secs) / 8
      size.textContent = fa(w) + '×' + fa(h) + ' · ' +
        (typeof window.fmtSize === 'function' ? fmtSize(guess) : fa(Math.round(guess / 1024)) + ' KB') +
        ' ' + T('(تقریبی)')
    }

    function paintCursor () {
      const d = state.dur || 1
      play.style.insetInlineStart = ((vid.currentTime / d) * 100) + '%'
    }

    vid.onloadedmetadata = () => {
      state.dur = vid.duration || 0
      state.start = 0
      state.end = state.dur
      paintTrim()
    }

    vid.ontimeupdate = () => {
      paintCursor()
      if (vid.currentTime >= state.end - 0.02) {
        vid.pause()
        vid.currentTime = state.start
      }
    }
    vid.onplay = () => { playBtn.innerHTML = ic('pause', 26); stage.classList.add('playing') }
    vid.onpause = () => { playBtn.innerHTML = ic('play', 26); stage.classList.remove('playing') }

    const toggle = () => {
      if (vid.paused) {
        if (vid.currentTime < state.start || vid.currentTime >= state.end) vid.currentTime = state.start
        vid.play().catch(() => {})
      } else vid.pause()
    }
    playBtn.onclick = e => { e.stopPropagation(); toggle() }
    vid.onclick = toggle

    function dragger (node, isStart) {
      const move = ev => {
        const r = track.getBoundingClientRect()
        const cx2 = (ev.touches ? ev.touches[0].clientX : ev.clientX)
        let p = (cx2 - r.left) / (r.width || 1)
        if (getComputedStyle(track).direction === 'rtl') p = 1 - p
        p = Math.max(0, Math.min(1, p))
        const t = p * state.dur
        if (isStart) state.start = Math.min(t, state.end - 0.3)
        else state.end = Math.max(t, state.start + 0.3)
        if (state.gif && state.end - state.start > GIF_MAX) {
          if (isStart) state.end = Math.min(state.dur, state.start + GIF_MAX)
          else state.start = Math.max(0, state.end - GIF_MAX)
        }
        if (state.start < 0) state.start = 0
        if (state.end > state.dur) state.end = state.dur
        vid.currentTime = isStart ? state.start : state.end
        paintTrim()
      }
      const up = () => {
        D.removeEventListener('pointermove', move)
        D.removeEventListener('pointerup', up)
      }
      node.addEventListener('pointerdown', ev => {
        ev.preventDefault()
        vid.pause()
        D.addEventListener('pointermove', move)
        D.addEventListener('pointerup', up)
      })
    }
    dragger(hA, true)
    dragger(hB, false)

    function close () {
      try { vid.pause() } catch (e) {}
      URL.revokeObjectURL(url)
      back.classList.remove('on')
      setTimeout(() => { try { back.remove() } catch (e) {} }, 180)
    }
    x.onclick = close
    cancel.onclick = close
    back.onclick = e => { if (e.target === back && !state.busy) close() }

    /* ---------- Sending ---------- */
    ok.onclick = async () => {
      if (state.busy) return
      state.busy = true
      box.classList.add('busy')
      ok.textContent = T('در حال پردازش…')
      barIn.style.width = '0%'
      try {
        const out = await render(
          { url: url },
          {
            start: state.start,
            end: state.gif ? Math.min(state.end, state.start + GIF_MAX) : state.end,
            height: state.height,
            mute: state.gif || state.mute
          },
          p => { barIn.style.width = Math.round(p * 100) + '%' }
        )
        const kind = state.gif ? 'gif' : 'video'
        const base = (file.name || 'video').replace(/\.[^.]+$/, '')
        const name = base + (state.gif ? '-gif.' : '-edit.') + out.ext
        const done = new File([out.blob], name, { type: out.mime })
        const caption = cap.value.trim()
        close()
        if (onDone) onDone(done, caption, kind, { width: out.width, height: out.height }, !!state.spo)
      } catch (e) {
        say((e && e.message) || T('پردازش ناموفق بود'))
        state.busy = false
        box.classList.remove('busy')
        ok.textContent = T('ارسال')
      }
    }
  }

  window.VEDIT7 = { open: open, render: render, supported: supported }
})()
