/*
 * ==========================================================
 * ==========================================================
 */
(function () {
  'use strict'

  const W = window
  const D = document
  const $ = (id) => D.getElementById(id)
  const has = (n) => typeof window[n] !== 'undefined' && window[n]
  const toast = (m) => { if (has('toast')) window.toast(m); else console.log(m) }
  const icon = (n, s) => has('icon') ? window.icon(n, s || 18) : ''
  const toFa = (n) => has('faNum') ? window.faNum(n) : String(n)
  const abs = (u) => has('abs') ? window.abs(u) : u
  const LS = window.localStorage

  /*
   * ============================================================
   * ============================================================
   */

  const R = 20, CIRC = 2 * Math.PI * R

  function makeRing (opts) {
    opts = opts || {}
    const wrap = D.createElement('div')
    wrap.className = 'prg-ring' + (opts.cls ? ' ' + opts.cls : '')
    wrap.innerHTML =
      '<svg viewBox="0 0 48 48">' +
      '<circle class="prg-bg" cx="24" cy="24" r="' + R + '"/>' +
      '<circle class="prg-fg" cx="24" cy="24" r="' + R + '" ' +
      'stroke-dasharray="' + CIRC.toFixed(1) + '" stroke-dashoffset="' + CIRC.toFixed(1) + '"/>' +
      '</svg>' +
      '<span class="prg-ic">' + icon(opts.icon || 'download', 20) + '</span>' +
      '<span class="prg-pct"></span>'
    const fg = wrap.querySelector('.prg-fg')
    const pct = wrap.querySelector('.prg-pct')
    const ic = wrap.querySelector('.prg-ic')
    return {
      el: wrap,
      set (v) {
        v = Math.max(0, Math.min(1, v || 0))
        wrap.classList.remove('indet')
        fg.style.strokeDashoffset = String(CIRC * (1 - v))
        pct.textContent = toFa(Math.round(v * 100)) + (W.pctSign ? W.pctSign() : '%')
      },
      indeterminate () {
        wrap.classList.add('indet')
        fg.style.strokeDashoffset = String(CIRC * 0.75)
        pct.textContent = ''
      },
      setIcon (n) { ic.innerHTML = icon(n, 20) },
      done () { wrap.classList.add('done'); setTimeout(() => wrap.remove(), 240) },
      remove () { wrap.remove() }
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  const UP = { active: new Map() }

  function uploadWithProgress (file, name, onProgress) {
    const base = (has('API_BASE') ? window.API_BASE : '') || ''
    const tok = (window.S && window.S.token) || ''
    // UPLOAD_DEVICE_14025: progress uploads obey the same session/device contract.
    const dev=typeof W.deviceId==='function'?W.deviceId():W.localStorage.getItem('deviceId')||''
    const sameAccount=()=>((W.S&&W.S.token)||'')===tok&&((has('API_BASE')?W.API_BASE:'')||'')===base&&(typeof W.deviceId==='function'?W.deviceId():W.localStorage.getItem('deviceId')||'')===dev
    const url = base + '/api/v1/upload?name=' +
      encodeURIComponent(name || file.name || 'file')
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', url, true)
      xhr.setRequestHeader('Authorization', 'Bearer ' + tok)
      xhr.setRequestHeader('X-Device-Id',dev)
      if (window.Web14024) window.Web14024.observeUpload(xhr)
      xhr.upload.onprogress = (e) => {
        if(!sameAccount()){xhr.abort();return}
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total, e.loaded, e.total)
      }
      xhr.onload = () => {
        if(!sameAccount()){reject(new Error('Upload account changed; select the file again.'));return}
        let d = {}
        try { d = JSON.parse(xhr.responseText || '{}') } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(d)
        else reject(new Error(d.error || 'آپلود ناموفق بود'))
      }
      xhr.onerror = () => reject(new Error('ارتباط با سرور قطع شد'))
      xhr.onabort = () => reject(new Error('آپلود لغو شد'))
      const key = Symbol('up')
      UP.active.set(key, xhr)
      const clean = () => UP.active.delete(key)
      xhr.addEventListener('loadend', clean)
      xhr.send(file)
      if (onProgress) onProgress(0, 0, file.size || 0)
    })
  }

  function uploadBanner (label) {
    let bar = $('up-banner')
    if (!bar) {
      bar = D.createElement('div')
      bar.id = 'up-banner'
      bar.className = 'up-banner'
      const host = $('messages') ? $('messages').parentElement : D.body
      host.appendChild(bar)
    }
    bar.innerHTML = ''
    const ring = makeRing({ icon: 'up', cls: 'small' })
    const txt = D.createElement('span')
    txt.className = 'up-txt'
    txt.textContent = label || 'در حال ارسال…'
    const x = D.createElement('button')
    x.type = 'button'; x.className = 'up-x'; x.innerHTML = icon('close', 16)
    x.onclick = () => {
      for (const [, xhr] of UP.active) { try { xhr.abort() } catch (e) {} }
      UP.active.clear()
      bar.remove()
      toast('ارسال لغو شد')
    }
    bar.append(ring.el, txt, x)
    bar.classList.add('on')
    return {
      set: (v) => ring.set(v),
      done: () => { bar.classList.remove('on'); setTimeout(() => bar.remove(), 220) }
    }
  }

  function installUpload () {
    if (window.__tg11Up) return
    const orig = window.uploadFile
    if (typeof orig !== 'function') return
    window.__tg11Up = true
    window.uploadFile = async function (file, name) {
      const big = (file && file.size || 0) > 60 * 1024
      const ui = big ? uploadBanner('در حال ارسال ' +
        (name || (file && file.name) || 'فایل')) : null
      try {
        const r = await uploadWithProgress(file, name, (v) => { if (ui) ui.set(v) })
        if (ui) ui.done()
        return r
      } catch (e) {
        if (ui) ui.done()
        if (/ارتباط با سرور/.test(e.message)) return orig(file, name)
        throw e
      }
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  const DL = { cache: new Map() }

  function downloadWithProgress (url, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('GET', abs(url), true)
      xhr.responseType = 'blob'
      xhr.onprogress = (e) => {
        if (onProgress) {
          if (e.lengthComputable) onProgress(e.loaded / e.total)
          else onProgress(-1)
        }
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response)
        else reject(new Error('دانلود ناموفق بود'))
      }
      xhr.onerror = () => reject(new Error('دانلود ناموفق بود'))
      xhr.send()
    })
  }

  function attachDownload (host, md, opt) {
    opt = opt || {}
    if (!md || !md.url || host.__dl) return
    host.__dl = true
    const ring = makeRing({ icon: 'download', cls: opt.overlay ? 'overlay' : '' })
    ring.set(0)
    ring.el.classList.add('idle')
    ring.el.title = 'دانلود'
    ring.el.setAttribute('aria-label', 'دانلود')
    ring.el.setAttribute('role', 'button')
    host.appendChild(ring.el)

    let busy = false
    ring.el.onclick = async (e) => {
      e.stopPropagation()
      e.preventDefault()
      if (busy) return
      busy = true
      ring.el.classList.remove('idle')
      ring.setIcon('close')
      try {
        const blob = DL.cache.get(md.url) || await downloadWithProgress(md.url, (v) => {
          if (v < 0) ring.indeterminate(); else ring.set(v)
        })
        const limit = Math.max(8, Number((typeof SET !== 'undefined' && SET.cachePolicy && SET.cachePolicy.perChatMB) || 32)) * 1048576
        let used = 0; DL.cache.forEach(b => { used += b.size || 0 })
        while (DL.cache.size && used + blob.size > limit) { const k = DL.cache.keys().next().value; used -= DL.cache.get(k).size || 0; DL.cache.delete(k) }
        if (blob.size <= limit) DL.cache.set(md.url, blob)
        const a = D.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = md.name || 'file'
        D.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        ring.done()
        toast('ذخیره شد')
      } catch (err) {
        toast(err.message)
        ring.set(0); ring.setIcon('download'); ring.el.classList.add('idle')
      }
      busy = false
    }
  }

  function decorateMedia (root) {
    const list = (root || D).querySelectorAll('.msg .photo, .msg video.video, .msg .file-box')
    for (const el of list) {
      if (el.__dlw) continue
      el.__dlw = true
      const msgEl = el.closest('.msg')
      if (!msgEl) continue

      let wrap
      if (el.classList.contains('file-box')) {
        wrap = el
      } else if (el.parentElement && el.parentElement.classList.contains('mg')) {
        wrap = el.parentElement
      } else {
        wrap = D.createElement('span')
        wrap.className = 'dl-host'
        const parent = el.parentNode
        if (!parent) continue
        parent.insertBefore(wrap, el)
        wrap.appendChild(el)
      }
      if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative'
      const url = el.tagName === 'IMG' || el.tagName === 'VIDEO'
        ? el.getAttribute('src') : null
      if (!url) continue
      let name = 'media'
      try {
        const clean = String(url).split('?')[0].split('#')[0]
        const base = decodeURIComponent(clean.split('/').pop() || '')
        if (base) name = base
      } catch (e) {}
      /* The bubble already carries the save control drawn by the message
         renderer, and a second one here surfaced as an empty circle beside it.
         Timed pictures deliberately carry none at all. */
      if (el.closest('.timed-media')) continue
      if (wrap.querySelector('.med-dl') || (msgEl && msgEl.querySelector('.med-dl'))) continue
      wrap.classList.add('has-dl')
      attachDownload(wrap, { url, name }, { overlay: true })
    }
  }

  function watchMedia () {
    const box = $('messages')
    if (!box || box.__tg11m) return
    box.__tg11m = true
    const run = () => { try { decorateMedia(box); mountVideoNotes(box) } catch (e) {} }
    new MutationObserver(run).observe(box, { childList: true, subtree: true })
    run()
  }

  /*
   * ============================================================
   * ============================================================
   */

  const PEND = { phrase: null, words: null }

  function installRegisterHook () {
    if (window.__tg11Reg) return
    const origApi = window.api
    if (typeof origApi !== 'function') return
    window.__tg11Reg = true
    window.api = async function (path, body, method) {
      const r = await origApi.apply(this, arguments)
      try {
        if (typeof path === 'string' && /^register\b/.test(path) && r && r.recoveryPhrase) {
          PEND.phrase = r.recoveryPhrase
          PEND.words = r.recoveryWords || String(r.recoveryPhrase).split(' ')
        }
      } catch (e) {}
      return r
    }

    const origEnter = window.enterMain
    if (typeof origEnter !== 'function') return
    window.enterMain = async function () {
      const res = await origEnter.apply(this, arguments)
      if (PEND.words && PEND.words.length) {
        const w = PEND.words.slice()
        PEND.phrase = null; PEND.words = null
        setTimeout(() => phraseGate(w), 260)
      }
      return res
    }
  }

  function modal (title, build, opt) {
    opt = opt || {}
    const back = D.createElement('div')
    back.className = 'sec-back'
    const box = D.createElement('div')
    box.className = 'sec-modal' + (opt.wide ? ' wide' : '')
    const head = D.createElement('div')
    head.className = 'sec-head'
    const h = D.createElement('div'); h.className = 'sec-title'; h.textContent = title
    head.appendChild(h)
    if (!opt.sticky) {
      const x = D.createElement('button')
      x.className = 'sec-x'; x.type = 'button'; x.innerHTML = icon('close', 18)
      x.onclick = () => close()
      head.appendChild(x)
    }
    const body = D.createElement('div')
    body.className = 'sec-body'
    box.append(head, body)
    back.appendChild(box)
    D.body.appendChild(back)
    requestAnimationFrame(() => back.classList.add('on'))
    function close () { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
    if (!opt.sticky) back.onclick = (e) => { if (e.target === back) close() }
    build(body, close)
    return { close, body }
  }

  function note (t, k) {
    const e = D.createElement('div')
    e.className = 'sec-note' + (k ? ' ' + k : '')
    e.textContent = t
    return e
  }

  function btn (t, k, fn) {
    const b = D.createElement('button'); b.type = 'button'
    b.className = 'sec-btn' + (k ? ' ' + k : ''); b.textContent = t; b.onclick = fn
    return b
  }

  function phraseGate (words) {
    modal('عبارت بازیابی حساب', (body, close) => {
      body.appendChild(note(
        'این ۱۲ کلمه تنها راه بازگرداندن حساب شماست اگر رمز را فراموش کنید. ' +
        'آن را روی کاغذ بنویسید و جای امن نگه دارید. هیچ‌کس دیگری نباید آن را ببیند.',
        'warn'))

      const grid = D.createElement('div')
      grid.className = 'phrase-grid'
      words.forEach((w, i) => {
        const c = D.createElement('div'); c.className = 'phrase-word'
        const n = D.createElement('span'); n.className = 'pw-n'; n.textContent = toFa(i + 1)
        const t = D.createElement('span'); t.className = 'pw-t'; t.textContent = w
        c.append(n, t); grid.appendChild(c)
      })
      body.appendChild(grid)

      const acts = D.createElement('div')
      acts.className = 'sec-acts'
      acts.append(
        btn('کپی کردن', 'ghost', () => {
          try {
            navigator.clipboard.writeText(words.join(' '))
            toast('عبارت کپی شد')
          } catch (e) { toast('کپی نشد') }
        }),
        btn('دانلود فایل پشتیبان', 'ghost', () => {
          const blob = new Blob([words.join(' ')], { type: 'text/plain' })
          const a = D.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = 'recovery-phrase.txt'
          D.body.appendChild(a); a.click(); a.remove()
        }),
        btn('یادداشت کردم، ادامه', '', () => { close(); verifyGate(words) })
      )
      body.appendChild(acts)

      const skip = D.createElement('button')
      skip.type = 'button'
      skip.className = 'gate-skip'
      skip.textContent = 'فعلاً رد شود — بعداً از مرکز امنیت انجام می‌دهم'
      skip.onclick = () => {
        try { LS.setItem('gateSkipped', '1') } catch (e) {}
        close()
        toast('عبارت بازیابی در مرکز امنیت منتظر شماست')
      }
      body.appendChild(skip)
    }, { sticky: true, wide: true })
  }

  function verifyGate (words) {
    const picks = []
    while (picks.length < 3) {
      const i = Math.floor(Math.random() * words.length)
      if (!picks.includes(i)) picks.push(i)
    }
    picks.sort((a, b) => a - b)

    modal('تأیید عبارت بازیابی', (body, close) => {
      body.appendChild(note('برای اطمینان از اینکه عبارت را یادداشت کرده‌اید، کلمات زیر را وارد کنید.'))
      const ins = []
      for (const i of picks) {
        const f = D.createElement('div'); f.className = 'sec-field'
        const l = D.createElement('label'); l.textContent = 'کلمهٔ شمارهٔ ' + toFa(i + 1)
        const inp = D.createElement('input')
        inp.type = 'text'; inp.autocomplete = 'off'; inp.spellcheck = false
        inp.placeholder = '…'
        f.append(l, inp); body.appendChild(f)
        ins.push({ i, inp })
      }
      const err = note('', 'err')
      err.style.display = 'none'
      body.appendChild(err)

      const acts = D.createElement('div')
      acts.className = 'sec-acts'
      acts.append(
        btn('بازگشت به کلمات', 'ghost', () => { close(); phraseGate(words) }),
        btn('فعلاً رد شود', 'ghost', () => {
          try { LS.setItem('gateSkipped', '1') } catch (e) {}
          close()
          toast('عبارت بازیابی در مرکز امنیت منتظر شماست')
        }),
        btn('تأیید و پایان', '', async () => {
          const bad = ins.filter(x => x.inp.value.trim().toLowerCase() !== words[x.i].toLowerCase())
          if (bad.length) {
            err.style.display = ''
            err.textContent = 'کلمات واردشده درست نیست؛ دوباره تلاش کنید'
            bad.forEach(x => x.inp.classList.add('bad'))
            return
          }
          try { if (has('api')) await window.api('recovery/confirm', { phrase: words.join(' ') }) } catch (e) {}
          close()
          toast('حساب شما ایمن شد')
        })
      )
      body.appendChild(acts)
      setTimeout(() => { if (ins[0]) ins[0].inp.focus() }, 60)
    }, { sticky: true })
  }

  /*
   * ============================================================
   * ============================================================
   */

  const VN = { rec: null, chunks: [], start: 0, stream: null, timer: null }

  function vnFacing () { return LS.getItem('vnFacing') === 'env' ? 'environment' : 'user' }
  function setVnFacing (f) { LS.setItem('vnFacing', f === 'environment' ? 'env' : 'user') }

  function vnModeOn () { return LS.getItem('vnMode') === '1' }

  function setVnMode (on) {
    LS.setItem('vnMode', on ? '1' : '0')
    const b = $('voice')
    if (b) {
      b.innerHTML = icon(on ? 'video' : 'mic', 22)
      b.title = on ? 'نگه دارید برای پیام ویدیویی (کلیک = تغییر به صدا)'
        : 'نگه دارید برای پیام صوتی (کلیک = تغییر به ویدیو)'
    }
  }

  function vnOverlay () {
    const back = D.createElement('div')
    back.className = 'vn-back'
    back.innerHTML =
      '<div class="vn-stage">' +
      '<div class="vn-circle"><video class="vn-prev" autoplay muted playsinline></video>' +
      '<svg class="vn-ring" viewBox="0 0 220 220">' +
      '<circle class="vn-rbg" cx="110" cy="110" r="104"/>' +
      '<circle class="vn-rfg" cx="110" cy="110" r="104"/></svg></div>' +
      '<div class="vn-time">۰:۰۰</div>' +
      '<button class="vn-flip" type="button" title="تغییر دوربین" aria-label="تغییر دوربین">' +
      icon('flip', 22) + '</button>' +
      '<div class="vn-hint">برای ارسال رها کنید · برای لغو به بیرون بکشید</div>' +
      '</div>'
    D.body.appendChild(back)
    const fb = back.querySelector('.vn-flip')
    if (fb) {
      const go = (e) => { e.preventDefault(); e.stopPropagation(); vnFlip() }
      fb.addEventListener('pointerdown', go, true)
      fb.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation() }, true)
      try {
        navigator.mediaDevices.enumerateDevices().then(list => {
          const n = list.filter(x => x.kind === 'videoinput').length
          if (n > 0 && n < 2) fb.style.display = 'none'
        }).catch(() => {})
      } catch (e) {}
    }
    requestAnimationFrame(() => back.classList.add('on'))
    return back
  }

  const VN_MAX = 60

  function vnConstraints () {
    return {
      video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: vnFacing() },
      audio: true
    }
  }

  function vnArm (back) {
    const prev = back.querySelector('.vn-prev')
    prev.srcObject = VN.stream
    prev.classList.toggle('mirror', vnFacing() === 'user')
    try { prev.play() } catch (e) {}
    const rfg = back.querySelector('.vn-rfg')
    const tEl = back.querySelector('.vn-time')
    const C = 2 * Math.PI * 104
    rfg.style.strokeDasharray = String(C)
    rfg.style.strokeDashoffset = String(C)
    tEl.textContent = '۰:۰۰'

    let mime = 'video/webm;codecs=vp8,opus'
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported(mime)) mime = 'video/webm'
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported(mime)) mime = ''
    try {
      VN.rec = new MediaRecorder(VN.stream, mime ? { mimeType: mime } : undefined)
    } catch (e) { toast('ضبط ویدیو پشتیبانی نمی‌شود'); vnCleanup(); return false }

    VN.chunks = []
    VN.start = Date.now()
    VN.rec.ondataavailable = (e) => { if (e.data && e.data.size) VN.chunks.push(e.data) }
    VN.rec.onstop = vnFinish
    VN.rec.start()

    if (VN.timer) clearInterval(VN.timer)
    VN.timer = setInterval(() => {
      const s = (Date.now() - VN.start) / 1000
      tEl.textContent = toFa(Math.floor(s / 60)) + ':' + toFa(String(Math.floor(s % 60)).padStart(2, '0'))
      rfg.style.strokeDashoffset = String(C * (1 - Math.min(1, s / VN_MAX)))
      if (s >= VN_MAX) vnStop()
    }, 100)
    return true
  }

  async function vnStart () {
    if (VN.rec) return
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia(vnConstraints())
    } catch (e) { toast('دسترسی به دوربین یا میکروفون ممکن نیست'); return }
    VN.stream = stream
    VN.cancel = false
    VN.flipping = false
    const back = vnOverlay()
    VN.ui = back
    vnArm(back)
  }

  async function vnFlip () {
    if (VN.flipping) return
    const back = VN.ui
    if (!back) { setVnFacing(vnFacing() === 'user' ? 'environment' : 'user'); return }
    VN.flipping = true
    setVnFacing(vnFacing() === 'user' ? 'environment' : 'user')
    const r = VN.rec
    VN.rec = null
    if (r) {
      r.ondataavailable = null
      r.onstop = null
      try { if (r.state !== 'inactive') r.stop() } catch (e) {}
    }
    VN.chunks = []
    if (VN.timer) { clearInterval(VN.timer); VN.timer = null }
    if (VN.stream) { VN.stream.getTracks().forEach(t => t.stop()); VN.stream = null }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia(vnConstraints())
    } catch (e) {
      setVnFacing(vnFacing() === 'user' ? 'environment' : 'user')
      try { stream = await navigator.mediaDevices.getUserMedia(vnConstraints()) } catch (e2) {
        toast('دوربین دیگری در دسترس نیست'); VN.flipping = false; vnCleanup(); return
      }
    }
    if (!VN.ui) { stream.getTracks().forEach(t => t.stop()); VN.flipping = false; return }
    VN.stream = stream
    vnArm(VN.ui)
    VN.flipping = false
  }

  function vnCleanup () {
    if (VN.timer) { clearInterval(VN.timer); VN.timer = null }
    if (VN.stream) { VN.stream.getTracks().forEach(t => t.stop()); VN.stream = null }
    if (VN.ui) { const u = VN.ui; VN.ui = null; u.classList.remove('on'); setTimeout(() => u.remove(), 200) }
    VN.rec = null
    VN.flipping = false
  }

  async function vnFinish () {
    const dur = (Date.now() - VN.start) / 1000
    const chunks = VN.chunks.slice()
    const cancelled = VN.cancel
    vnCleanup()
    if (cancelled) { toast('لغو شد'); return }
    if (dur < 1) { toast('برای ضبط، دکمه را نگه دارید'); return }
    const blob = new Blob(chunks, { type: 'video/webm' })
    try {
      const up = await window.uploadFile(blob, 'videonote.webm')
      await window.sendMessage({
        text: '',
        media: {
          url: up.url, kind: 'videonote', name: 'videonote.webm',
          size: up.size, duration: dur, width: 480, height: 480
        }
      })
    } catch (e) { toast(e.message) }
  }

  function vnStop () {
    if (VN.rec && VN.rec.state === 'recording') VN.rec.stop()
    else vnCleanup()
  }

  function vnAbort () { VN.cancel = true; vnStop() }

  function installVoiceToggle () {
    const b = $('voice')
    if (!b || b.__tg11) return
    b.__tg11 = true
    setVnMode(vnModeOn())

    const oldToggle = $('vn-toggle')
    if (oldToggle) oldToggle.remove()

    b.onclick = (e) => { e.preventDefault(); e.stopPropagation() }

    let downAt = 0, held = false, pid = null, sy = 0, locked = false
    const onDown = (e) => {
      e.preventDefault(); e.stopPropagation()
      if (window.recState && window.recState() === 'locked') return
      downAt = Date.now(); held = false; locked = false
      pid = (e.pointerId != null) ? e.pointerId : null
      sy = e.clientY
      VN.hold = setTimeout(() => {
        held = true
        if (vnModeOn()) vnStart()
        else if (window.startRec) window.startRec('hold')
      }, 180)
    }
    const onUp = (e) => {
      e.preventDefault(); e.stopPropagation()
      clearTimeout(VN.hold)
      if (held) {
        if (locked || (window.recState && window.recState() === 'locked')) { held = false; pid = null; return }
        if (vnModeOn()) vnStop()
        else if (window.stopRec) window.stopRec()
      } else if (Date.now() - downAt < 400) {
        /* tap only swaps voice <-> video-note; recording always needs a hold */
        setVnMode(!vnModeOn())
        toast(vnModeOn() ? 'ویدیو پیام — نگه دار برای ضبط' : 'پیام صوتی — نگه دار برای ضبط')
      }
      held = false
      pid = null
    }
    const onCancel = () => {
      clearTimeout(VN.hold)
      if (held && !locked) {
        if (vnModeOn()) vnAbort()
        else if (window.cancelRec) window.cancelRec()
      }
      held = false
      pid = null
    }
    b.addEventListener('pointerdown', onDown, true)
    b.addEventListener('pointerup', onUp, true)
    b.addEventListener('pointercancel', onCancel, true)

    D.addEventListener('pointermove', (e) => {
      if (!held) return
      if (pid != null && e.pointerId != null && e.pointerId !== pid) return
      if (!locked && !vnModeOn() && (sy - e.clientY) > 56) {
        locked = true
        if (window.lockRec) window.lockRec()
        return
      }
      if (locked) return
      const r = b.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height / 2)
      if (Math.abs(dx) > 130 && Math.abs(dx) > Math.abs(dy)) onCancel()
    })
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && held) onCancel() })
  }

  function mountVideoNotes (root) {
    const list = (root || D).querySelectorAll('.msg video.video')
    for (const v of list) {
      if (v.__vn) continue
      const src = v.getAttribute('src') || ''
      if (!/videonote/i.test(src)) continue
      v.__vn = true
      v.controls = false
      v.loop = true
      v.muted = true
      v.playsInline = true
      const bub = v.closest('.bubble') || v.parentElement
      if (bub) bub.classList.add('vn-bubble')
      v.classList.add('vn-play')

      const wrap = D.createElement('div')
      wrap.className = 'vn-wrap'
      v.parentElement.insertBefore(wrap, v)
      wrap.appendChild(v)

      const mute = D.createElement('button')
      mute.type = 'button'; mute.className = 'vn-mute'
      mute.innerHTML = icon('mic', 16)
      wrap.appendChild(mute)

      const ring = D.createElement('svg')
      ring.setAttribute('viewBox', '0 0 200 200')
      ring.setAttribute('class', 'vn-prog')
      ring.innerHTML = '<circle cx="100" cy="100" r="96"/>'
      wrap.appendChild(ring)
      const c = ring.querySelector('circle')
      const CC = 2 * Math.PI * 96
      c.style.strokeDasharray = String(CC)
      c.style.strokeDashoffset = String(CC)

      v.ontimeupdate = () => {
        if (!v.duration) return
        c.style.strokeDashoffset = String(CC * (1 - v.currentTime / v.duration))
      }
      const toggleSound = (e) => {
        e.stopPropagation()
        v.muted = !v.muted
        mute.classList.toggle('on', !v.muted)
        if (v.paused) v.play()
      }
      mute.onclick = toggleSound
      v.onclick = toggleSound

      try {
        new IntersectionObserver((en) => {
          for (const x of en) {
            if (x.isIntersecting) { v.play().catch(() => {}) }
            else { v.pause(); v.currentTime = 0; v.muted = true; mute.classList.remove('on') }
          }
        }, { threshold: 0.6 }).observe(v)
      } catch (e) {}
    }
  }

  /*
   * ============================================================
   * ---------- Boot ----------
   * ============================================================
   */

  function boot () {
    installUpload()
    installRegisterHook()
    let n = 0
    const t = setInterval(() => {
      n++
      try {
        installUpload()
        installRegisterHook()
        installVoiceToggle()
        watchMedia()
      } catch (e) {}
      if (n > 300) clearInterval(t)
    }, 600)
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()

  window.TG11 = {
    makeRing, uploadWithProgress, downloadWithProgress, attachDownload,
    phraseGate, verifyGate, vnStart, vnStop, setVnMode, modal,
    vnModeOn, toggleVn: function () { setVnMode(!vnModeOn()) }
  }
})()
