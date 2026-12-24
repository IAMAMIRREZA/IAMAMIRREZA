/* ===========================================================================
   Group voice/video chats (Telegram-style), mesh WebRTC over the app's own
   /api/gcall signalling.

   Roster and moderation live on the server; this file only owns the media
   and the sheet. Every joiner offers to the members already inside, so no
   two peers ever offer to each other and glare cannot happen.

   Moderation: the chat creator and its admins get mute / mute-all / remove
   / end-for-everyone. The server re-checks all of it.
   =========================================================================== */
(function () {
  'use strict'
  const D = document
  const W = window

  const G = {
    chatId: null,
    callId: null,
    video: false,
    joined: false,
    boss: false,
    parts: [],
    pcs: new Map(),
    streams: new Map(),
    who: new Map(),
    local: null,
    muted: false,
    cam: false,
    hand: false,
    live: new Map()
  }
  const CONF = { iceServers: [], iceCandidatePoolSize: 0 }

  const me = () => (W.S && W.S.me && W.S.me.id) || ''
  const chatOf = (id) => (W.S && W.S.chats && W.S.chats.get(id)) || null
  const say = (m) => { try { W.toast(m) } catch (e) {} }
  const ic = (n, s) => (typeof W.icon === 'function' ? W.icon(n, s || 20) : '')
  const el = (tag, cls, txt) => {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }
  const nameOf = (uid) => {
    if (uid === me()) return 'شما'
    const u = G.who.get(uid)
    return (u && u.name) || 'کاربر'
  }

  function post (body) {
    return W.api('gcall', body)
  }

  /* ---------- the sheet ---------- */
  let ui = null
  function buildUI () {
    if (ui) return ui
    const wrap = el('div', 'call-overlay gc-overlay hidden')
    const box = el('div', 'call-box gc-box')
    const head = el('div', 'gc-head')
    const title = el('div', 'gc-title', 'تماس گروهی')
    const sub = el('div', 'gc-sub', '')
    head.append(title, sub)
    const vids = el('div', 'gc-vids')
    const list = el('div', 'gc-list')
    const acts = el('div', 'call-actions gc-acts')
    const mk = (cls, name, tip) => {
      const b = el('button', 'call-btn ' + cls)
      b.type = 'button'
      b.title = tip
      b.innerHTML = ic(name, 22)
      return b
    }
    const bMute = mk('cb-mute', 'mic', 'بی‌صدا کردن میکروفون')
    const bCam = mk('cb-cam', 'camera', 'دوربین')
    const bHand = mk('gc-hand', 'up', 'درخواست صحبت')
    const bBoss = mk('gc-boss', 'gear', 'مدیریت تماس')
    const bEnd = mk('cb-end', 'close', 'خروج از تماس')
    acts.append(bMute, bCam, bHand, bBoss, bEnd)
    box.append(head, vids, list, acts)
    wrap.appendChild(box)
    D.body.appendChild(wrap)

    bMute.onclick = () => setMute(!G.muted)
    bCam.onclick = () => setCam(!G.cam)
    bHand.onclick = () => setHand(!G.hand)
    bBoss.onclick = bossMenu
    bEnd.onclick = () => leave()

    ui = { wrap, box, title, sub, vids, list, bMute, bCam, bHand, bBoss, bEnd }
    return ui
  }

  function show (on) {
    const u = buildUI()
    u.wrap.classList.toggle('hidden', !on)
    D.body.classList.toggle('gc-on', !!on)
  }

  /* ---------- media ---------- */
  async function getMedia (video) {
    if (G.local) {
      if (video && !G.local.getVideoTracks().length) {
        try {
          const extra = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 360 } })
          extra.getVideoTracks().forEach(t => {
            G.local.addTrack(t)
            G.pcs.forEach(pc => { try { pc.addTrack(t, G.local) } catch (e) {} })
          })
        } catch (e) { say('دسترسی به دوربین ممکن نشد') }
      }
      return G.local
    }
    G.local = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: video ? { width: 480, height: 360 } : false
    })
    return G.local
  }

  function stopMedia () {
    if (G.local) { G.local.getTracks().forEach(t => t.stop()); G.local = null }
  }

  /* ---------- one peer connection per participant ---------- */
  function peer (uid) {
    let pc = G.pcs.get(uid)
    if (pc) return pc
    pc = new RTCPeerConnection(CONF)
    G.pcs.set(uid, pc)
    if (G.local) G.local.getTracks().forEach(t => { try { pc.addTrack(t, G.local) } catch (e) {} })
    pc.onicecandidate = (e) => {
      if (e.candidate) sig(uid, 'ice', e.candidate.toJSON ? e.candidate.toJSON() : e.candidate)
    }
    pc.ontrack = (e) => {
      const st = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track])
      G.streams.set(uid, st)
      paint()
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        G.streams.delete(uid)
        paint()
      }
    }
    return pc
  }

  function drop (uid) {
    const pc = G.pcs.get(uid)
    if (pc) { try { pc.close() } catch (e) {} }
    G.pcs.delete(uid)
    G.streams.delete(uid)
  }

  function sig (toId, sub, payload) {
    return post({ chatId: G.chatId, kind: 'signal', toId: toId, sub: sub, payload: payload })
      .catch(() => {})
  }

  async function offerTo (uid) {
    const pc = peer(uid)
    const off = await pc.createOffer()
    await pc.setLocalDescription(off)
    sig(uid, 'offer', { type: off.type, sdp: off.sdp })
  }

  async function onSig (from, sub, payload) {
    if (!G.joined || !from || from === me()) return
    const pc = peer(from)
    try {
      if (sub === 'offer') {
        await pc.setRemoteDescription(payload)
        const ans = await pc.createAnswer()
        await pc.setLocalDescription(ans)
        sig(from, 'answer', { type: ans.type, sdp: ans.sdp })
      } else if (sub === 'answer') {
        if (pc.signalingState !== 'stable') await pc.setRemoteDescription(payload)
      } else if (sub === 'ice') {
        await pc.addIceCandidate(payload).catch(() => {})
      }
    } catch (e) {}
  }

  /* ---------- roster ---------- */
  function loadWho (chatId) {
    return W.api('members?chatId=' + encodeURIComponent(chatId)).then(function (r) {
      (r.members || []).forEach(u => G.who.set(u.id, u))
    }, function () {})
  }

  function paint () {
    if (!G.joined) return
    const u = buildUI()
    const c = chatOf(G.chatId)
    u.title.textContent = (c && c.title) || 'تماس گروهی'
    u.sub.textContent = G.parts.length + ' نفر در تماس'
    u.bMute.classList.toggle('on', !G.muted)
    u.bMute.innerHTML = ic(G.muted ? 'ban' : 'mic', 22)
    u.bCam.classList.toggle('on', G.cam)
    u.bHand.classList.toggle('on', G.hand)
    u.bBoss.classList.toggle('hidden', !G.boss)

    /* video tiles: only the participants that actually publish a camera */
    u.vids.textContent = ''
    const withCam = G.parts.filter(p => p.cam)
    u.vids.classList.toggle('hidden', !withCam.length)
    withCam.forEach(p => {
      const tile = el('div', 'gc-tile')
      const v = D.createElement('video')
      v.autoplay = true; v.playsInline = true
      if (p.userId === me()) { v.muted = true; v.srcObject = G.local }
      else v.srcObject = G.streams.get(p.userId) || null
      tile.appendChild(v)
      tile.appendChild(el('span', 'gc-tag', nameOf(p.userId)))
      u.vids.appendChild(tile)
    })

    u.list.textContent = ''
    G.parts.forEach(p => {
      const row = el('div', 'gc-row')
      const who = G.who.get(p.userId) || { id: p.userId, name: nameOf(p.userId) }
      if (typeof W.avatarEl === 'function') row.appendChild(W.avatarEl(who, 'gc-ava'))
      const mid = el('div', 'gc-mid')
      mid.appendChild(el('div', 'gc-nm', nameOf(p.userId)))
      const tags = []
      if (p.userId === G.startedBy) tags.push('آغازکننده')
      if (p.hand) tags.push('درخواست صحبت')
      mid.appendChild(el('div', 'gc-st', tags.join(' · ')))
      row.appendChild(mid)
      const flag = el('span', 'gc-flag')
      flag.innerHTML = ic(p.muted ? 'ban' : 'mic', 18)
      flag.classList.toggle('off', !!p.muted)
      row.appendChild(flag)
      if (G.boss && p.userId !== me()) {
        row.classList.add('tap')
        row.onclick = () => partMenu(p)
      }
      u.list.appendChild(row)
    })
    /* the media element only picks up a late stream after a repaint */
    u.vids.querySelectorAll('video').forEach(v => { if (v.srcObject) v.play().catch(() => {}) })
  }

  /* ---------- join / leave ---------- */
  /* ---------------------------------------------------------------
     PCM bridge for native participants.

     The Android client has no WebRTC, so it streams raw 16 kHz mono
     PCM through /api/voice/push|pull on the room id the server handed
     out (G.callId). Whenever the roster contains such a participant the
     web client runs this bridge next to its mesh: it pushes its own
     microphone into the relay and plays back everything the relay has
     that is not its own lane. Mesh peers stay on WebRTC, so nobody is
     heard twice.
     --------------------------------------------------------------- */
  const P_RATE = 16000
  const P_CHUNK = 3200
  const P = { on: false, ctx: null, src: null, proc: null, sink: null, out: [], since: 0, playAt: 0, busy: false }

  const b64From = (u8) => {
    let s = ''
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000))
    return btoa(s)
  }
  const bytesFrom = (b64) => {
    const raw = atob(b64)
    const u8 = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i)
    return u8
  }
  function toPcm16 (input, inRate) {
    const ratio = inRate / P_RATE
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

  const pcmNeeded = () => G.joined && !!G.callId && G.parts.some(p => p.pcm && p.userId !== me())

  function pcmSync () {
    if (pcmNeeded()) pcmOn()
    else pcmOff()
  }

  function pcmOn () {
    if (P.on) return
    try {
      const Ctx = W.AudioContext || W.webkitAudioContext
      if (!Ctx) return
      P.on = true
      P.since = 0
      P.out = []
      const ctx = new Ctx()
      P.ctx = ctx
      try { ctx.resume() } catch (e) {}
      P.playAt = ctx.currentTime + 0.12
      if (G.local) {
        const src = ctx.createMediaStreamSource(G.local)
        const proc = ctx.createScriptProcessor(4096, 1, 1)
        const mute = ctx.createGain()
        mute.gain.value = 0
        proc.onaudioprocess = (ev) => {
          if (!P.on || G.muted) return
          const pcm = toPcm16(ev.inputBuffer.getChannelData(0), ctx.sampleRate)
          const u8 = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
          for (let i = 0; i < u8.length; i++) P.out.push(u8[i])
          while (P.out.length >= P_CHUNK) pcmPush(new Uint8Array(P.out.splice(0, P_CHUNK)))
        }
        src.connect(proc); proc.connect(mute); mute.connect(ctx.destination)
        P.src = src; P.proc = proc; P.sink = mute
      }
      pcmPull()
    } catch (e) {
      P.on = false
    }
  }

  function pcmPush (piece) {
    if (P.busy || !P.on) return
    P.busy = true
    W.api('voice/push', { callId: G.callId, data: b64From(piece) })
      .catch(() => {})
      .then(() => { P.busy = false })
  }

  function pcmPull () {
    if (!P.on) return
    W.api('voice/pull?callId=' + encodeURIComponent(G.callId) + '&since=' + P.since)
      .then(r => {
        if (!P.on) return
        P.since = Number(r && r.last) || P.since
        const arr = (r && r.chunks) || []
        for (const b of arr) { try { pcmPlay(bytesFrom(b)) } catch (e) {} }
        setTimeout(pcmPull, arr.length ? 20 : 80)
      })
      .catch(() => { if (P.on) setTimeout(pcmPull, 300) })
  }

  function pcmPlay (u8) {
    const ctx = P.ctx
    if (!ctx) return
    const n = u8.length >> 1
    if (!n) return
    const pcm = new Int16Array(u8.buffer, u8.byteOffset, n)
    const buf = ctx.createBuffer(1, n, P_RATE)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < n; i++) ch[i] = pcm[i] / 0x8000
    const node = ctx.createBufferSource()
    node.buffer = buf
    node.connect(ctx.destination)
    const now = ctx.currentTime
    if (P.playAt < now + 0.02) P.playAt = now + 0.06
    node.start(P.playAt)
    P.playAt += buf.duration
  }

  function pcmOff () {
    if (!P.on) return
    P.on = false
    try { if (P.proc) P.proc.onaudioprocess = null } catch (e) {}
    try { if (P.src) P.src.disconnect() } catch (e) {}
    try { if (P.proc) P.proc.disconnect() } catch (e) {}
    try { if (P.sink) P.sink.disconnect() } catch (e) {}
    try { if (P.ctx) P.ctx.close() } catch (e) {}
    P.ctx = null; P.src = null; P.proc = null; P.sink = null
    P.out = []; P.since = 0; P.playAt = 0; P.busy = false
  }

  async function join (chatId, video) {
    if (G.joined && G.chatId === chatId) { show(true); return }
    if (G.joined) await leave(true)
    const c = chatOf(chatId)
    if (c && c.type !== 'group' && c.type !== 'channel') {
      say('تماس گروهی فقط در گروه و کانال است')
      return
    }
    try { await getMedia(!!video) } catch (e) { say('دسترسی به میکروفون ممکن نشد'); return }
    G.chatId = chatId
    G.video = !!video
    G.cam = !!video
    G.muted = false
    G.hand = false
    let r
    try { r = await post({ chatId: chatId, kind: 'join', video: !!video }) } catch (e) {
      stopMedia()
      say(e && e.message ? e.message : 'تماس برقرار نشد')
      return
    }
    G.joined = true
    G.boss = !!r.isAdmin
    G.callId = (r.call && r.call.callId) || ''
    G.startedBy = (r.call && r.call.startedBy) || ''
    G.parts = (r.call && r.call.parts) || []
    await loadWho(chatId)
    show(true)
    paint()
    /* the newcomer always offers, the residents only answer */
    G.parts.forEach(p => { if (p.userId !== me()) offerTo(p.userId).catch(() => {}) })
    pcmSync()
    bar()
  }

  async function leave (quiet) {
    const cid = G.chatId
    G.pcs.forEach((pc, uid) => drop(uid))
    G.pcs.clear(); G.streams.clear()
    pcmOff()
    stopMedia()
    G.joined = false
    G.parts = []
    show(false)
    if (cid) { try { await post({ chatId: cid, kind: 'leave' }) } catch (e) {} }
    if (!quiet) bar()
  }

  /* ---------- my own state ---------- */
  function setMute (on) {
    G.muted = !!on
    if (G.local) G.local.getAudioTracks().forEach(t => { t.enabled = !G.muted })
    paint()
    post({ chatId: G.chatId, kind: 'state', muted: G.muted }).catch(() => {})
  }
  async function setCam (on) {
    if (on && (!G.local || !G.local.getVideoTracks().length)) {
      try { await getMedia(true) } catch (e) { say('دسترسی به دوربین ممکن نشد'); return }
    }
    G.cam = !!on
    if (G.local) G.local.getVideoTracks().forEach(t => { t.enabled = G.cam })
    paint()
    post({ chatId: G.chatId, kind: 'state', cam: G.cam }).catch(() => {})
  }
  function setHand (on) {
    G.hand = !!on
    paint()
    post({ chatId: G.chatId, kind: 'state', hand: G.hand }).catch(() => {})
  }

  /* ---------- moderation (creator + admins) ---------- */
  function partMenu (p) {
    const items = [{
      icon: p.muted ? 'mic' : 'bellOff',
      label: p.muted ? 'باز کردن میکروفون' : 'بی‌صدا کردن',
      fn: () => post({ chatId: G.chatId, kind: 'mute', userId: p.userId, muted: !p.muted }).catch(e => say(e.message))
    }, {
      icon: 'ban',
      label: 'حذف از تماس',
      danger: true,
      fn: () => post({ chatId: G.chatId, kind: 'kick', userId: p.userId }).catch(e => say(e.message))
    }]
    if (typeof W.showMenu === 'function') {
      const r = ui.list.getBoundingClientRect()
      W.showMenu(r.left + 40, r.top + 40, items)
    } else items[0].fn()
  }

  function bossMenu () {
    const items = [{
      icon: 'bellOff',
      label: 'بی‌صدا کردن همه',
      fn: () => post({ chatId: G.chatId, kind: 'muteAll' }).catch(e => say(e.message))
    }, {
      icon: 'close',
      label: 'پایان تماس برای همه',
      danger: true,
      fn: () => post({ chatId: G.chatId, kind: 'end' }).catch(e => say(e.message))
    }]
    if (typeof W.showMenu === 'function') {
      const r = ui.bBoss.getBoundingClientRect()
      W.showMenu(r.left, r.top - 8, items)
    } else items[0].fn()
  }

  /* ---------- the "a call is running" bar above the composer ---------- */
  function say2 (s) { return (typeof W.tr === 'function') ? W.tr(s) : s }

  function bar () {
    const s = W.S
    if (!s || !s.active) return
    let b = D.getElementById('gc-bar')
    const cid = s.active
    const liveId = G.live.get(cid)
    const want = !!liveId && !(G.joined && G.chatId === cid)
    if (!want) { if (b) b.remove(); return }
    let fresh = false
    if (!b) {
      b = el('div', 'gc-bar')
      b.id = 'gc-bar'
      const host = D.getElementById('messages') || D.getElementById('chat')
      if (!host || !host.parentNode) return
      host.parentNode.insertBefore(b, host)
      fresh = true
    }
    if (!G.info) G.info = new Map()
    const info = G.info.get(cid)
    const n = (info && info.parts) ? info.parts.length : 0
    const label = n > 0
      ? say2('تماس گروهی در جریان است') + ' · ' + n + ' ' + say2('نفر')
      : say2('تماس گروهی در جریان است')
    /* Rebuilt only when the wording actually changes, so the polling loop
       cannot restart the entry animation every few seconds. */
    if (b.dataset.label === label) return
    b.dataset.label = label
    b.textContent = ''
    const eq = el('span', 'gc-eq')
    eq.innerHTML = '<i></i><i></i><i></i><i></i>'
    const t = el('span', 'gc-bar-t', label)
    const j = el('button', 'gc-bar-b', say2('پیوستن'))
    j.type = 'button'
    j.onclick = () => join(cid, false)
    b.append(eq, t, j)
    if (fresh && W.LiquidGlass && W.LiquidGlass.sync) W.LiquidGlass.sync()
  }

  /* ---------- server events ---------- */
  function onEvent (d) {
    if (!d) return
    const cid = d.chatId
    const kind = d.kind

    if (kind === 'signal') { onSig(d.from, d.sub, d.payload); return }

    if (kind === 'ended') {
      G.live.delete(cid)
      if (G.joined && G.chatId === cid) {
        say('تماس گروهی پایان یافت')
        leave(true)
      }
      bar()
      return
    }

    if (kind === 'kicked') {
      if (G.joined && G.chatId === cid) {
        say('شما از تماس حذف شدید')
        leave(true)
      }
      return
    }

    if (d.callId) G.live.set(cid, d.callId)
    if (Array.isArray(d.parts)) {
      if (G.joined && G.chatId === cid) {
        const before = new Set(G.parts.map(p => p.userId))
        G.parts = d.parts
        G.startedBy = d.startedBy || G.startedBy
        const now = new Set(d.parts.map(p => p.userId))
        before.forEach(id => { if (!now.has(id)) drop(id) })
        const mine = d.parts.find(p => p.userId === me())
        if (mine && mine.muted !== G.muted) {
          G.muted = !!mine.muted
          if (G.local) G.local.getAudioTracks().forEach(t => { t.enabled = !G.muted })
          if (kind === 'force') say('میکروفون شما توسط مدیر بسته شد')
        }
        if (!mine) { leave(true); return }
        if (!G.who.has(d.userId) && d.from) G.who.set(d.from.id, d.from)
        pcmSync()
        paint()
      } else if (!d.parts.length) G.live.delete(cid)
    }
    bar()
  }

  function refresh (chatId) {
    if (!chatId) return
    const c = chatOf(chatId)
    if (!c || (c.type !== 'group' && c.type !== 'channel')) { bar(); return }
    W.api('gcall?chatId=' + encodeURIComponent(chatId)).then(function (r) {
      if (!G.info) G.info = new Map()
      if (r && r.call && r.call.callId) {
        G.live.set(chatId, r.call.callId)
        /* The full room state is kept so the strip can name how many people
           are already inside instead of only saying that a call exists. */
        G.info.set(chatId, r.call)
      } else {
        G.live.delete(chatId)
        G.info.delete(chatId)
      }
      bar()
    }, function () {})
  }

  W.CALLG = {
    join: join,
    leave: leave,
    onEvent: onEvent,
    refresh: refresh,
    isLive: (cid) => !!G.live.get(cid),
    inCall: () => G.joined,
    open: () => { if (G.joined) show(true) }
  }
})()
