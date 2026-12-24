(function () {
  'use strict'
  const D = document
  const CALL = {
    pc: null,
    local: null,
    remote: null,
    chatId: null,
    callId: null,
    video: false,
    incoming: null,
    state: 'idle', // idle | calling | ringing | active
    mode: 'webrtc',
    startedAt: 0,
    timer: null,
    muted: false,
    camOff: false,
    pending: [],
  }
  const RTC_CONF = { iceServers: [], iceCandidatePoolSize: 0 }

  function el (tag, cls, txt) {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }
  function ic (name, size) { return typeof icon === 'function' ? icon(name, size || 20) : '' }
  function say (m) { if (typeof toast === 'function') toast(m) }
  function rid () { return Math.random().toString(36).slice(2) + Date.now().toString(36) }

  /* ---------- User interface ---------- */
  let ui = null
  function buildUI () {
    if (ui) return ui
    const wrap = el('div', 'call-overlay hidden')
    const box = el('div', 'call-box')
    const vids = el('div', 'call-videos')
    const rv = D.createElement('video'); rv.className = 'call-remote'; rv.autoplay = true; rv.playsInline = true
    const lv = D.createElement('video'); lv.className = 'call-local'; lv.autoplay = true; lv.playsInline = true; lv.muted = true
    /* still-frame lane: the native client streams JPEG frames over the relay,
       so PCM mode needs an <img> the <video> element cannot replace */
    const ri = D.createElement('img'); ri.className = 'call-remote call-remote-img hidden'; ri.alt = ''
    vids.append(rv, lv, ri)
    const av = el('div', 'call-avatar')
    const nm = el('div', 'call-name')
    const st = el('div', 'call-state')
    const tm = el('div', 'call-timer')
    const acts = el('div', 'call-actions')
    const mk = (cls, iconName, title) => {
      const b = el('button', 'call-btn ' + cls)
      b.type = 'button'; b.title = title; b.innerHTML = ic(iconName, 22)
      return b
    }
    const bMute = mk('cb-mute', 'mic', 'بی‌صدا کردن میکروفون')
    const bCam = mk('cb-cam', 'camera', 'دوربین')
    const bAccept = mk('cb-accept', 'send', 'پذیرفتن')
    const bEnd = mk('cb-end', 'close', 'پایان تماس')
    acts.append(bMute, bCam, bAccept, bEnd)
    box.append(vids, av, nm, st, tm, acts)
    wrap.appendChild(box)
    D.body.appendChild(wrap)
    ui = { wrap, box, rv, lv, ri, av, nm, st, tm, bMute, bCam, bAccept, bEnd }

    bEnd.onclick = () => { if (CALL.state === 'ringing') decline(); else hangup(true) }
    bAccept.onclick = () => accept()
    bMute.onclick = () => {
      if (!CALL.local) return
      CALL.muted = !CALL.muted
      CALL.local.getAudioTracks().forEach(t => { t.enabled = !CALL.muted })
      bMute.classList.toggle('off', CALL.muted)
      bMute.title = CALL.muted ? 'بازکردن میکروفون' : 'بی‌صدا کردن میکروفون'
    }
    bCam.onclick = () => {
      if (!CALL.local) return
      const tracks = CALL.local.getVideoTracks()
      if (!tracks.length) { say('این تماس فقط صوتی است'); return }
      CALL.camOff = !CALL.camOff
      tracks.forEach(t => { t.enabled = !CALL.camOff })
      bCam.classList.toggle('off', CALL.camOff)
    }
    return ui
  }

  function show (mode, peer, text) {
    const u = buildUI()
    u.wrap.classList.remove('hidden')
    u.wrap.classList.toggle('video', !!CALL.video)
    u.nm.textContent = peer ? peer.name : ''
    u.st.textContent = text || ''
    u.av.innerHTML = ''
    if (peer && typeof avatarEl === 'function') u.av.appendChild(avatarEl(peer, 'lg'))
    u.bAccept.classList.toggle('hidden', mode !== 'ringing')
    u.bMute.classList.toggle('hidden', mode === 'ringing')
    u.bCam.classList.toggle('hidden', mode === 'ringing' || !CALL.video)
    u.tm.textContent = ''
  }
  function hide () {
    if (ui) ui.wrap.classList.add('hidden')
    stopTimer()
  }
  function startTimer () {
    CALL.startedAt = Date.now()
    stopTimer()
    CALL.timer = setInterval(() => {
      const s = Math.floor((Date.now() - CALL.startedAt) / 1000)
      const mm = String(Math.floor(s / 60)).padStart(2, '0')
      const ss = String(s % 60).padStart(2, '0')
      const t = mm + ':' + ss
      if (ui) ui.tm.textContent = typeof faNum === 'function' ? faNum(t) : t
    }, 500)
  }
  function stopTimer () { if (CALL.timer) { clearInterval(CALL.timer); CALL.timer = null } }

  let ring = null
  function startRing () {
    stopRing()
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      const ctx = new Ctx()
      const gain = ctx.createGain(); gain.gain.value = 0.0001; gain.connect(ctx.destination)
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 440; osc.connect(gain); osc.start()
      let on = false
      const iv = setInterval(() => {
        on = !on
        gain.gain.setTargetAtTime(on ? 0.05 : 0.0001, ctx.currentTime, 0.02)
      }, 700)
      ring = { ctx, osc, iv }
    } catch (e) {}
  }
  function stopRing () {
    if (!ring) return
    try { clearInterval(ring.iv); ring.osc.stop(); ring.ctx.close() } catch (e) {}
    ring = null
  }

  function signal (kind, payload) {
    return api('call', {
      chatId: CALL.chatId,
      kind,
      callId: CALL.callId,
      video: CALL.video,
      mode: CALL.mode,
      payload: payload || null,
    }).then(r => {
      if (r && r.unsupported) {
        say('سرور از تماس پشتیبانی نمی‌کند — نسخهٔ سرور را به‌روز کنید')
        cleanup()
        throw new Error('call unsupported')
      }
      return r
    }).catch(e => {
      if (e && e.message === 'call unsupported') return
      const errStr = String((e && (e.error || e.message)) || '')
      if (errStr.includes('CALL_NOT_ALLOWED') || errStr.includes('حریم خصوصی')) {
        const isEn = window.I18N && window.I18N.lang() === 'en' /* v14.0.87: `W` was undefined here (ReferenceError) */
        say(isEn ? 'This user has restricted calls in privacy settings' : 'این کاربر دریافت تماس را در تنظیمات حریم خصوصی محدود کرده است')
        cleanup()
        hide()
        return
      }
      say(e.message || errStr)
    })
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  const PCM = {
    ctx: null,
    src: null,
    proc: null,
    sink: null,
    out: [],
    playAt: 0,
    pulling: false,
    since: 0,
    stop: false
  }
  const PCM_RATE = 16000
  const PCM_CHUNK = 3200

  function b64FromBytes (u8) {
    let s = ''
    for (let i = 0; i < u8.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000))
    }
    return btoa(s)
  }
  function bytesFromB64 (b64) {
    const raw = atob(b64)
    const u8 = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i)
    return u8
  }

  function toPcm16 (input, inRate) {
    const ratio = inRate / PCM_RATE
    const n = Math.floor(input.length / ratio)
    const out = new Int16Array(n)
    for (let i = 0; i < n; i++) {
      const pos = i * ratio
      const i0 = Math.floor(pos)
      const i1 = Math.min(input.length - 1, i0 + 1)
      const f = pos - i0
      let v = input[i0] * (1 - f) + input[i1] * f
      if (v > 1) v = 1; else if (v < -1) v = -1
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff
    }
    return out
  }

  async function pcmStart () {
    if (PCM.ctx) return
    PCM.stop = false
    PCM.since = 0
    PCM.out = []
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) throw new Error('audio')
      const ctx = new Ctx()
      PCM.ctx = ctx
      try { await ctx.resume() } catch (e) {}
      PCM.playAt = ctx.currentTime + 0.12

      if (CALL.local) {
        const src = ctx.createMediaStreamSource(CALL.local)
        const proc = ctx.createScriptProcessor(4096, 1, 1)
        const mute = ctx.createGain()
        mute.gain.value = 0
        proc.onaudioprocess = ev => {
          if (PCM.stop || CALL.muted) return
          const pcm = toPcm16(ev.inputBuffer.getChannelData(0), ctx.sampleRate)
          const u8 = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
          for (let i = 0; i < u8.length; i++) PCM.out.push(u8[i])
          while (PCM.out.length >= PCM_CHUNK) {
            const piece = new Uint8Array(PCM.out.splice(0, PCM_CHUNK))
            pcmPush(piece)
          }
        }
        src.connect(proc)
        proc.connect(mute)
        mute.connect(ctx.destination)
        PCM.src = src; PCM.proc = proc; PCM.sink = mute
      }

      pcmPullLoop()
      if (CALL.video) vidStart()
    } catch (e) {
      say('راه‌اندازی صدای تماس ممکن نشد')
      hangup(true)
    }
  }

  let pcmBusy = false
  function pcmPush (piece) {
    if (pcmBusy || PCM.stop) return
    pcmBusy = true
    api('voice/push', { callId: CALL.callId, data: b64FromBytes(piece) })
      .catch(() => {})
      .then(() => { pcmBusy = false })
  }

  function pcmPullLoop () {
    if (PCM.stop) return
    api('voice/pull?callId=' + encodeURIComponent(CALL.callId) + '&since=' + PCM.since)
      .then(r => {
        if (PCM.stop) return
        PCM.since = Number(r && r.last) || PCM.since
        const arr = (r && r.chunks) || []
        for (const b64 of arr) {
          try { pcmPlay(bytesFromB64(b64)) } catch (e) {}
        }
        setTimeout(pcmPullLoop, arr.length ? 20 : 80)
      })
      .catch(() => { if (!PCM.stop) setTimeout(pcmPullLoop, 300) })
  }

  function pcmPlay (u8) {
    const ctx = PCM.ctx
    if (!ctx) return
    const n = u8.length >> 1
    if (!n) return
    const pcm = new Int16Array(u8.buffer, u8.byteOffset, n)
    const buf = ctx.createBuffer(1, n, PCM_RATE)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < n; i++) ch[i] = pcm[i] / 0x8000
    const node = ctx.createBufferSource()
    node.buffer = buf
    node.connect(ctx.destination)
    const now = ctx.currentTime
    if (PCM.playAt < now + 0.02) PCM.playAt = now + 0.06
    node.start(PCM.playAt)
    PCM.playAt += buf.duration
  }

  /* ---------------------------------------------------------------
     Still-frame video lane (PCM mode only).

     The native client has no WebRTC, so a video call with it carries
     JPEG frames over the very same relay the audio uses, on a separate
     room id (callId + '#v'). ~4 fps at 320x240 is enough to read a face
     and small enough for the 200 KB per-chunk ceiling.
     --------------------------------------------------------------- */
  const VID = { on: false, since: 0, cv: null, tmr: null, busy: false }
  const VID_LANE = '#v'
  const VID_MS = 240

  function vidStart () {
    if (VID.on) return
    VID.on = true
    VID.since = 0
    const cv = D.createElement('canvas')
    cv.width = 320; cv.height = 240
    VID.cv = cv
    if (ui) ui.ri.classList.remove('hidden')
    VID.tmr = setInterval(vidGrab, VID_MS)
    vidPullLoop()
  }

  function vidGrab () {
    if (!VID.on || VID.busy || CALL.camOff) return
    const v = ui && ui.lv
    if (!v || !v.videoWidth) return
    let data = ''
    try {
      const cx = VID.cv.getContext('2d')
      cx.drawImage(v, 0, 0, VID.cv.width, VID.cv.height)
      data = VID.cv.toDataURL('image/jpeg', 0.45)
    } catch (e) { return }
    const cut = data.indexOf(',')
    if (cut < 0) return
    VID.busy = true
    api('voice/push', { callId: CALL.callId + VID_LANE, data: data.slice(cut + 1) })
      .catch(() => {})
      .then(() => { VID.busy = false })
  }

  function vidPullLoop () {
    if (!VID.on) return
    api('voice/pull?callId=' + encodeURIComponent(CALL.callId + VID_LANE) + '&since=' + VID.since)
      .then(r => {
        if (!VID.on) return
        VID.since = Number(r && r.last) || VID.since
        const arr = (r && r.chunks) || []
        const last = arr.length ? arr[arr.length - 1] : null
        if (last && ui) ui.ri.src = 'data:image/jpeg;base64,' + last
        setTimeout(vidPullLoop, arr.length ? 60 : 160)
      })
      .catch(() => { if (VID.on) setTimeout(vidPullLoop, 400) })
  }

  function vidStop () {
    if (!VID.on) return
    VID.on = false
    if (VID.tmr) clearInterval(VID.tmr)
    VID.tmr = null
    VID.cv = null
    VID.busy = false
    if (ui) { ui.ri.classList.add('hidden'); ui.ri.removeAttribute('src') }
    if (CALL.callId) api('voice/end', { callId: CALL.callId + VID_LANE }).catch(() => {})
  }

  function pcmEnd () {
    PCM.stop = true
    vidStop()
    try { if (PCM.proc) PCM.proc.onaudioprocess = null } catch (e) {}
    try { if (PCM.src) PCM.src.disconnect() } catch (e) {}
    try { if (PCM.proc) PCM.proc.disconnect() } catch (e) {}
    try { if (PCM.sink) PCM.sink.disconnect() } catch (e) {}
    try { if (PCM.ctx) PCM.ctx.close() } catch (e) {}
    PCM.ctx = null; PCM.src = null; PCM.proc = null; PCM.sink = null
    PCM.out = []; PCM.playAt = 0; PCM.since = 0
    if (CALL.callId) api('voice/end', { callId: CALL.callId }).catch(() => {})
  }

  async function switchToPcm () {
    if (CALL.mode === 'pcm') return
    CALL.mode = 'pcm'
    try { if (CALL.pc) CALL.pc.close() } catch (e) {}
    CALL.pc = null
    CALL.pending = []
    if (CALL.video) {
      /* the relay carries JPEG stills instead of an RTP video track */
      if (ui) ui.bCam.classList.remove('hidden')
      say('تماس تصویری روی مسیر ساده ادامه می‌یابد')
    }
    stopRing()
    CALL.state = 'active'
    if (ui) ui.st.textContent = 'در حال گفتگو'
    startTimer()
    await pcmStart()
  }

  async function makePC () {
    const pc = new RTCPeerConnection(RTC_CONF)
    CALL.pc = pc
    pc.onicecandidate = e => { if (e.candidate) signal('ice', e.candidate.toJSON ? e.candidate.toJSON() : e.candidate) }
    pc.ontrack = e => {
      CALL.remote = e.streams[0]
      const u = buildUI()
      u.rv.srcObject = e.streams[0]
      u.rv.play().catch(() => {})
    }
    pc.onconnectionstatechange = () => {
      if (!CALL.pc) return
      const s = pc.connectionState
      if (s === 'connected') {
        CALL.state = 'active'
        stopRing()
        if (ui) ui.st.textContent = 'در حال گفتگو'
        startTimer()
      } else if (s === 'failed' || s === 'disconnected' || s === 'closed') {
        if (CALL.state !== 'idle') endLocal('تماس قطع شد')
      }
    }
    return pc
  }

  function mediaSupport () {
    var md = null
    try { md = navigator.mediaDevices } catch (e) { md = null }
    if (md && typeof md.getUserMedia === 'function') return { ok: true }
    var secure = true
    try { secure = window.isSecureContext !== false } catch (e) {}
    if (!secure) {
      return {
        ok: false,
        why: 'برای تماس، صفحه باید امن باشد (https یا localhost). این نشانی ' +
          'http است، پس مرورگر اجازهٔ میکروفون نمی‌دهد.'
      }
    }
    return { ok: false, why: 'این مرورگر از تماس پشتیبانی نمی‌کند' }
  }

  async function getMedia (video) {
    var sup = mediaSupport()
    if (!sup.ok) {
      say(sup.why)
      throw new Error(sup.why)
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { width: 640, height: 480 } : false })
    } catch (e) {
      var nm = (e && e.name) || ''
      if (nm === 'NotAllowedError' || nm === 'SecurityError') say('اجازهٔ میکروفون داده نشد')
      else if (nm === 'NotFoundError' || nm === 'OverconstrainedError') say('میکروفون یا دوربینی پیدا نشد')
      else say('دسترسی به میکروفون/دوربین ممکن نشد')
      throw e
    }
  }

  async function start (chatId, video) {
    if (CALL.state !== 'idle') { say('یک تماس در جریان است'); return }
    const c = S.chats.get(chatId)
    if (!c || c.type !== 'private') { say('تماس فقط در گفتگوی خصوصی ممکن است'); return }
    const sup = mediaSupport()
    if (!sup.ok) { say(sup.why); return }

    CALL.chatId = chatId
    CALL.callId = rid()
    CALL.video = !!video
    CALL.state = 'calling'
    CALL.mode = 'webrtc'
    CALL.pending = []
    show('calling', c.peer, 'در حال تماس...')

    signal('ring', { mode: 'webrtc' })

    try {
      CALL.local = await getMedia(video)
    } catch (e) {
      signal('end')
      cleanup()
      hide()
      return
    }
    const u = buildUI()
    u.lv.srcObject = CALL.local
    const pc = await makePC()
    CALL.local.getTracks().forEach(t => pc.addTrack(t, CALL.local))
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: !!video })
    await pc.setLocalDescription(offer)
    await signal('offer', { sdp: pc.localDescription.sdp, type: pc.localDescription.type })
    startRing()
  }

  /* ---------- Replies ---------- */
  async function accept () {
    const inc = CALL.incoming
    if (!inc) return
    stopRing()
    CALL.chatId = inc.chatId
    CALL.callId = inc.callId
    CALL.video = !!inc.video
    CALL.state = 'active'
    const u = buildUI()
    u.st.textContent = 'در حال اتصال...'
    u.bAccept.classList.add('hidden')
    u.bMute.classList.remove('hidden')
    u.bCam.classList.toggle('hidden', !CALL.video)

    if (!inc.sdp) {
      CALL.mode = 'pcm'
      CALL.video = false
      if (ui) { ui.wrap.classList.remove('video'); ui.bCam.classList.add('hidden') }
      try {
        CALL.local = await getMedia(false)
      } catch (e) { decline(); return }
      CALL.incoming = null
      await signal('answer', { mode: 'pcm' })
      CALL.state = 'active'
      if (ui) ui.st.textContent = 'در حال گفتگو'
      startTimer()
      await pcmStart()
      return
    }

    CALL.mode = 'webrtc'
    try {
      CALL.local = await getMedia(CALL.video)
    } catch (e) { decline(); return }
    u.lv.srcObject = CALL.local
    const pc = await makePC()
    CALL.local.getTracks().forEach(t => pc.addTrack(t, CALL.local))
    await pc.setRemoteDescription({ type: 'offer', sdp: inc.sdp })
    for (const cand of CALL.pending) { try { await pc.addIceCandidate(cand) } catch (e) {} }
    CALL.pending = []
    const ans = await pc.createAnswer()
    await pc.setLocalDescription(ans)
    await signal('answer', { sdp: pc.localDescription.sdp, type: pc.localDescription.type })
    CALL.incoming = null
  }

  function decline () {
    if (CALL.incoming) {
      CALL.chatId = CALL.incoming.chatId
      CALL.callId = CALL.incoming.callId
      signal('end')
    }
    endLocal('تماس رد شد')
  }
  function hangup (notify) {
    if (notify && CALL.chatId) signal('end')
    endLocal('تماس پایان یافت')
  }
  function endLocal (msg) {
    if (CALL.state === 'idle' && !CALL.incoming) { cleanup(); return }
    if (ui) ui.st.textContent = msg || ''
    cleanup()
    setTimeout(hide, 700)
  }
  function cleanup () {
    stopRing(); stopTimer()
    if (CALL.mode === 'pcm' || PCM.ctx) pcmEnd()
    try { if (CALL.pc) CALL.pc.close() } catch (e) {}
    if (CALL.local) CALL.local.getTracks().forEach(t => t.stop())
    CALL.pc = null; CALL.local = null; CALL.remote = null
    CALL.state = 'idle'; CALL.incoming = null; CALL.chatId = null; CALL.callId = null
    CALL.mode = 'webrtc'
    CALL.muted = false; CALL.camOff = false; CALL.pending = []
    if (ui) { ui.lv.srcObject = null; ui.rv.srcObject = null; ui.bMute.classList.remove('off'); ui.bCam.classList.remove('off') }
    try { syncButtons() } catch (_) {}
  }

  async function onSignal (d) {
    if (!d) return
    const kind = d.kind
    const pay = d.payload || {}

    if (kind === 'offer' || kind === 'ring') {
      if (CALL.incoming && CALL.incoming.callId === d.callId) {
        if (kind === 'offer' && !CALL.incoming.sdp && pay.sdp) {
          CALL.incoming.sdp = pay.sdp
          CALL.incoming.video = !!d.video
          CALL.video = !!d.video
          if (ui) {
            ui.wrap.classList.toggle('video', CALL.video)
            ui.st.textContent = CALL.video ? 'تماس تصویری ورودی' : 'تماس صوتی ورودی'
          }
        }
        return
      }
      if (CALL.state !== 'idle') {
        if (CALL.callId && CALL.callId === d.callId) return
        api('call', { chatId: d.chatId, kind: 'busy', callId: d.callId }).catch(() => {})
        return
      }
      CALL.incoming = {
        chatId: d.chatId, callId: d.callId, video: !!d.video,
        sdp: pay.sdp || '', from: d.from
      }
      CALL.state = 'ringing'
      CALL.video = !!d.video && !!pay.sdp
      CALL.pending = []
      show('ringing', d.from, CALL.video ? 'تماس تصویری ورودی' : 'تماس صوتی ورودی')
      startRing()
      return
    }
    if (kind === 'answer') {
      const sdp = pay.sdp
      if (!sdp || pay.mode === 'pcm' || d.mode === 'pcm') {
        if (CALL.state === 'idle') return
        await switchToPcm()
        return
      }
      if (!CALL.pc) return
      stopRing()
      try { await CALL.pc.setRemoteDescription({ type: 'answer', sdp: sdp }) } catch (e) { return }
      for (const cand of CALL.pending) { try { await CALL.pc.addIceCandidate(cand) } catch (e) {} }
      CALL.pending = []
      if (ui) ui.st.textContent = 'در حال اتصال...'
      return
    }
    if (kind === 'ice') {
      const cand = d.payload
      if (!cand || CALL.mode === 'pcm') return
      if (CALL.pc && CALL.pc.remoteDescription && CALL.pc.remoteDescription.type) {
        try { await CALL.pc.addIceCandidate(cand) } catch (e) {}
      } else {
        CALL.pending.push(cand)
      }
      return
    }
    if (kind === 'busy') { endLocal('مخاطب در تماس دیگری است'); return }
    if (kind === 'end') { endLocal('تماس پایان یافت'); return }
  }

  function syncButtons () {
    const a = D.getElementById('chat-call')
    const v = D.getElementById('chat-vcall')
    if (a) a.classList.add('hidden')
    if (v) v.classList.add('hidden')
  }
  function initButtons () {
    const a = D.getElementById('chat-call')
    const v = D.getElementById('chat-vcall')
    if (a) { a.innerHTML = ic('phone', 20); a.onclick = () => start(S.active, false) }
    if (v) { v.innerHTML = ic('video', 20); v.onclick = () => start(S.active, true) }
    syncButtons()
  }

  window.CALL7 = { start, onSignal, syncButtons, initButtons, hangup, state: () => CALL.state }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', initButtons)
  else initButtons()
})()
