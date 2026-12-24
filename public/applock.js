/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window
  var KEY = '', SKEY = '', owner = '', legacyOwner = '', switching = false
  try { legacyOwner = localStorage.getItem('mrxAppLockOwner') || localStorage.getItem('lastUser') || '' } catch(e) {}
  function identity() {
    try {
      if (W.S && W.S.me && W.S.me.id) return String(W.S.me.id)
      var t=localStorage.getItem('token'), a=JSON.parse(localStorage.getItem('mrxAccounts')||'[]')
      var r=a.find(function(r){return r && r.token===t});return t&&r?String(r.id):''
    } catch(e){return ''}
  }
  function scopeGet(){try{return SKEY&&localStorage.getItem(SKEY)==='account'?'account':'device'}catch(e){return 'device'}}
  function scopeSet(v){try{if(SKEY)localStorage.setItem(SKEY,v==='account'?'account':'device')}catch(e){}}
  function fresh(){return {on:false,salt:'',hash:'',after:0,bio:true,credId:'',len:0,duress:null}}
  function bindAccount(){
    var id=identity();if(!id||id===owner)return !!id
    if(overlay){overlay.remove();overlay=null;onKeyBind(false);D.body.classList.remove('al-locked')}
    owner=id;KEY='mrxAppLock:v2:'+encodeURIComponent(id);SKEY=KEY+':scope'
    st=fresh();unlocked=false;busy=false;pin='';hiddenAt=0
    try{
      var raw=localStorage.getItem('mrxAppLock')
      // Never transfer an unowned legacy PIN to a new account.
      if(!localStorage.getItem(KEY)&&raw&&legacyOwner===id){
        localStorage.setItem(KEY,raw);localStorage.setItem(SKEY,localStorage.getItem('mrxAppLockScope')||'account')
        localStorage.setItem('mrxAppLockLegacyBackup',raw);localStorage.setItem('mrxAppLockOwner',id)
        localStorage.removeItem('mrxAppLock');localStorage.removeItem('mrxAppLockScope')
      }
    }catch(e){}
    load();restoreHandoff();return true
  }
  function restoreHandoff(){try{
    if(sessionStorage.getItem('mrxLockNavigation')!==owner)return
    sessionStorage.removeItem('mrxLockNavigation')
    var r=JSON.parse(sessionStorage.getItem('mrxLockUnlocked:'+owner)||'null'),left=Number(sessionStorage.getItem('mrxLockBackground'))||0
    if(r&&r.hash===st.hash&&(!left||(Date.now()-left)/1000<st.after))unlocked=true
  }catch(e){}}
  function prepareSwitch(id){bindAccount();try{
    if(owner&&unlocked)sessionStorage.setItem('mrxLockUnlocked:'+owner,JSON.stringify({hash:st.hash,at:Date.now()}))
    sessionStorage.setItem('mrxLockNavigation',String(id||''))
  }catch(e){}switching=true}

  function toast (t) { if (typeof W.toast === 'function') W.toast(t) }
  function icon (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 22) : '' }

  var st = fresh()
  var unlocked = false
  var hiddenAt = 0
  var overlay = null
  var busy = false

  function load () {
    try {
      if (!KEY) return
      var raw = localStorage.getItem(KEY)
      if (!raw) return
      var v = JSON.parse(raw)
      if (v && typeof v === 'object') {
        st.on = !!v.on
        st.salt = String(v.salt || '')
        st.hash = String(v.hash || '')
        st.after = Number(v.after) || 0
        st.bio = v.bio !== false
        st.credId = String(v.credId || '')
        st.len = Number(v.len) || 0
        st.duress = (v.duress && v.duress.salt && v.duress.hash)
          ? { salt: String(v.duress.salt), hash: String(v.duress.hash), all: !!v.duress.all, at: Number(v.duress.at) || 0 }
          : null
      }
    } catch (e) {}
  }

  function save () {
    try { if (KEY) localStorage.setItem(KEY, JSON.stringify(st)) } catch (e) {}
  }
  function hex (buf) {
    var b = new Uint8Array(buf)
    var s = ''
    for (var i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2)
    return s
  }

  function randHex (n) {
    var b = new Uint8Array(n)
    try { crypto.getRandomValues(b) } catch (e) {
      for (var i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256)
    }
    return hex(b)
  }

  async function sha256 (s) {
    var bytes = new TextEncoder().encode(s)
    if (W.crypto && W.crypto.subtle && W.crypto.subtle.digest) {
      try { return hex(await W.crypto.subtle.digest('SHA-256', bytes)) } catch (e) {}
    }
    return fallbackHash(bytes)
  }

  function fallbackHash (bytes) {
    var K = fallbackHash.K || (fallbackHash.K = (function () {
      var k = []
      var p = 2
      while (k.length < 64) {
        var ok = true
        for (var d = 2; d * d <= p; d++) if (p % d === 0) { ok = false; break }
        if (ok) k.push(Math.floor((Math.pow(p, 1 / 3) % 1) * 4294967296))
        p++
      }
      return k
    })())
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
    var l = bytes.length
    var wl = ((l + 9 + 63) >> 6) << 6
    var m = new Uint8Array(wl)
    m.set(bytes)
    m[l] = 0x80
    var bits = l * 8
    for (var i = 0; i < 4; i++) m[wl - 1 - i] = (bits >>> (8 * i)) & 255
    var w = new Uint32Array(64)
    var rr = function (x, n) { return (x >>> n) | (x << (32 - n)) }
    for (var off = 0; off < wl; off += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (m[off + t * 4] << 24) | (m[off + t * 4 + 1] << 16) | (m[off + t * 4 + 2] << 8) | m[off + t * 4 + 3]
      }
      for (t = 16; t < 64; t++) {
        var s0 = rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >>> 3)
        var s1 = rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >>> 10)
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0
      }
      var a = H[0], b = H[1], c = H[2], d2 = H[3], e = H[4], f = H[5], g = H[6], h = H[7]
      for (t = 0; t < 64; t++) {
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)
        var ch = (e & f) ^ (~e & g)
        var t1 = (h + S1 + ch + K[t] + w[t]) >>> 0
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)
        var mj = (a & b) ^ (a & c) ^ (b & c)
        var t2 = (S0 + mj) >>> 0
        h = g; g = f; f = e; e = (d2 + t1) >>> 0
        d2 = c; c = b; b = a; a = (t1 + t2) >>> 0
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d2) >>> 0
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0
    }
    var out = ''
    for (i = 0; i < 8; i++) out += ('00000000' + (H[i] >>> 0).toString(16)).slice(-8)
    return out
  }
  function b64u (buf) {
    var b = new Uint8Array(buf)
    var s = ''
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }

  function unb64u (s) {
    var t = String(s).replace(/-/g, '+').replace(/_/g, '/')
    while (t.length % 4) t += '='
    var raw = atob(t)
    var out = new Uint8Array(raw.length)
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out
  }

  async function bioAvailable () {
    try {
      if (!W.PublicKeyCredential || !navigator.credentials) return false
      if (!W.isSecureContext) return false
      if (!PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return false
      return !!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    } catch (e) { return false }
  }

  async function bioEnroll () {
    var me = (W.S && W.S.me) || {}
    var idBytes = new TextEncoder().encode(String(me.id || 'user'))
    var opts = {
      challenge: unb64u(randHex(16)),
      rp: { name: 'Messenger', id: location.hostname },
      user: {
        id: idBytes,
        name: me.username || me.name || 'user',
        displayName: me.name || me.username || 'user'
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      timeout: 60000,
      attestation: 'none'
    }
    var cred = await navigator.credentials.create({ publicKey: opts })
    if (!cred || !cred.rawId) throw new Error('ثبت نشد')
    return b64u(cred.rawId)
  }
  async function bioVerify () {
    if (!st.credId) throw new Error('بیومتریک ثبت نشده است')
    var opts = {
      challenge: unb64u(randHex(16)),
      allowCredentials: [{ type: 'public-key', id: unb64u(st.credId), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
      rpId: location.hostname
    }
    var a = await navigator.credentials.get({ publicKey: opts })
    if (!a) throw new Error('تأیید نشد')
    return true
  }

  function serverState (lock) {
    if (!bindAccount()) return
    try { if (!localStorage.getItem(SKEY) && lock && lock.on) scopeSet('account') } catch(e) {}
    /* A device scoped lock is owned by this browser, so nothing the
       account reports may switch it on or off. */
    if (scopeGet() === 'device') { if (st.on && !unlocked) show(); return }
    if (!lock || !lock.on) {
      var wasOn = st.on
      st.on = false
      st.salt = ''
      st.hash = ''
      st.credId = ''
      st.duress = null
      save()
      if (wasOn) hide()
      return
    }
    if (st.hash && lock.hash && st.hash !== lock.hash) { st.credId='';st.len=0;st.duress=null;unlocked=false }
    st.on = true
    st.salt = String(lock.salt || '')
    st.hash = String(lock.hash || '')
    st.after = Number(lock.after) || 0
    st.bio = lock.bio !== false
    save()
    if (!unlocked) show()
  }

  async function push (clearAccount) {
    if (!owner || (scopeGet() === 'device' && !clearAccount)) return
    var body = (st.on && scopeGet() !== 'device')
      ? { on: true, salt: st.salt, hash: st.hash, after: st.after, bio: st.bio }
      : { on: false }
    try { await W.api('applock', body) } catch (e) { toast((e && e.message) || '') }
  }
  /*
   * ══════════════════════════════════════════════════════════════════
   * ══════════════════════════════════════════════════════════════════
   */
  var dotsEl = null
  var cardEl = null
  var pin = ''

  function el (tag, cls, txt) {
    var e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  function paintDots (len) {
    if (!dotsEl) return
    var kids = dotsEl.children
    for (var i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('on', i < len)
    }
  }

  function buildDots (n) {
    var w = el('div', 'al-dots')
    for (var i = 0; i < n; i++) w.appendChild(el('span', 'al-dot'))
    return w
  }

  function shake () {
    if (!cardEl) return
    cardEl.classList.remove('al-shake')
    void cardEl.offsetWidth
    cardEl.classList.add('al-shake')
  }
  var MAXPIN = 8

  function keypad (onDigit, onBack, onOk) {
    var pad = el('div', 'al-pad')
    var faDigit = function (n) {
      return typeof W.faNum === 'function' ? W.faNum(n) : String(n)
    }
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok']
    keys.forEach(function (k, i) {
      var b = el('button', 'al-key')
      b.type = 'button'
      if (k === 'back') {
        b.classList.add('al-aux')
        b.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"' +
          ' stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M9 5.5h9.5A2 2 0 0 1 20.5 7.5v9a2 2 0 0 1-2 2H9L3.5 12z"/>' +
          '<path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/></svg>'
        b.setAttribute('aria-label', 'پاک‌کردن')
        b.onclick = onBack
      } else if (k === 'ok') {
        b.classList.add('al-aux', 'al-ok')
        b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"' +
          ' stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M4.5 12.5l5 5L19.5 7"/></svg>'
        b.setAttribute('aria-label', 'تأیید')
        b.onclick = onOk
      } else {
        b.appendChild(el('span', 'al-num', faDigit(k)))
        b.onclick = function () { onDigit(k) }
      }
      b.style.animationDelay = (60 + i * 26) + 'ms'
      pad.appendChild(b)
    })
    return pad
  }
  function show () {
    if (!bindAccount() || !st.on || !st.hash || !st.salt || overlay) return
    unlocked = false
    pin = ''
    var ov = el('div', 'al-ov')
    ov.setAttribute('role', 'dialog')
    ov.setAttribute('aria-modal', 'true')
    var bg = el('div', 'al-bg')
    bg.append(el('i', 'al-blob b1'), el('i', 'al-blob b2'), el('i', 'al-blob b3'))
    var card = el('div', 'al-card')
    cardEl = card

    var ring = el('div', 'al-ring')
    var badge = el('div', 'al-badge')
    badge.innerHTML = icon('lock', 34)
    ring.append(el('i', 'al-pulse'), el('i', 'al-pulse p2'), badge)
    var ttl = el('div', 'al-title', 'قفل برنامه')
    var sub = el('div', 'al-sub', 'برای ادامه رمز قفل را وارد کنید')
    dotsEl = buildDots(MAXPIN)

    var tap = function (dg) {
      if (busy || pin.length >= MAXPIN) return
      pin += dg
      paintDots(pin.length)
      buzz(8)
      if (st.len && pin.length === st.len) submit()
    }
    var back = function () {
      if (busy || !pin) return
      pin = pin.slice(0, -1)
      paintDots(pin.length)
    }
    var pad = keypad(tap, back, function () { submit() })

    var bioBtn = el('button', 'al-bio')
    bioBtn.type = 'button'
    bioBtn.innerHTML = icon('fingerprint', 26) + '<span>باز کردن با اثر انگشت یا چهره</span>'
    bioBtn.style.display = 'none'
    bioBtn.onclick = function () { tryBio(true) }

    card.append(ring, ttl, sub, dotsEl, pad, bioBtn)
    ov.append(bg, card)
    D.body.appendChild(ov)
    D.body.classList.add('al-locked')
    overlay = ov
    overlay.__sub = sub
    overlay.__bio = bioBtn
    onKeyBind(true)
    if (st.bio && st.credId) {
      bioBtn.style.display = ''
      setTimeout(function () { tryBio(false) }, 420)
    }
  }
  function buzz (ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms) } catch (e) {}
  }

  function hide () {
    unlocked = true
    hiddenAt = 0
    if (!overlay) return
    var ov = overlay
    overlay = null
    dotsEl = null
    cardEl = null
    pin = ''
    onKeyBind(false)
    ov.classList.add('al-out')
    D.body.classList.remove('al-locked')
    setTimeout(function () { try { ov.remove() } catch (e) {} }, 320)
  }

  async function submit () {
    if (busy) return
    if (pin.length < 4) { shake(); buzz(60); return }
    busy = true
    var checkedOwner=owner,checkedHash=st.hash
    var h = await sha256(st.salt + pin)
    /* the duress code is hashed on every attempt, so a wrong PIN, the real
       PIN and the duress code all cost the same and look the same */
    var dz = st.duress
    var dh = await sha256((dz ? dz.salt : st.salt) + pin + (dz ? '' : '#'))
    if(checkedOwner!==owner || checkedHash!==st.hash){busy=false;return}
    busy = false
    if (dz && dz.hash && dh === dz.hash && h !== st.hash) {
      buzz(14)
      duressWipe(dz)
      return
    }
    if (h === st.hash) {
      st.len = pin.length
      save()
      buzz(14)
      hide()
      return
    }
    pin = ''
    paintDots(0)
    shake()
    buzz(90)
    if (overlay && overlay.__sub) {
      overlay.__sub.textContent = 'رمز قفل نادرست است'
      overlay.__sub.classList.add('bad')
    }
  }
  async function tryBio (manual) {
    if (!overlay || busy) return
    if (!st.bio || !st.credId) { if (manual) toast('بیومتریک روی این دستگاه ثبت نشده است'); return }
    busy = true
    if (overlay.__bio) overlay.__bio.classList.add('al-scan')
    try {
      await bioVerify()
      busy = false
      buzz(14)
      hide()
    } catch (e) {
      busy = false
      if (overlay && overlay.__bio) overlay.__bio.classList.remove('al-scan')
      if (manual && overlay && overlay.__sub) {
        overlay.__sub.textContent = 'با رمز قفل وارد شوید'
      }
    }
  }

  /*
   * Duress code (v14.0.88). Entered on the lock screen instead of the PIN it
   * looks like an ordinary unlock, then this device signs out and forgets
   * everything the app kept on it. Nothing on the server is deleted: the
   * account and its chats stay, so signing in again later brings them back.
   * Logging this device out ends its secret chats exactly the way a normal
   * logout does.
   */
  var wiping = false
  function apiBase () { try { return String(W.API_BASE || localStorage.getItem('serverBase') || '').replace(/\/+$/, '') } catch (e) { return '' } }
  function post (path, token, body, ms) {
    return new Promise(function (resolve) {
      var done = false
      var t = setTimeout(function () { if (!done) { done = true; resolve(false) } }, ms || 2500)
      try {
        fetch(apiBase() + '/api/v1/' + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Device-Id': localStorage.getItem('deviceId') || '' },
          body: JSON.stringify(body || {}),
          keepalive: true
        }).then(function (r) { if (!done) { done = true; clearTimeout(t); resolve(r.ok) } })
          .catch(function () { if (!done) { done = true; clearTimeout(t); resolve(false) } })
      } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(false) } }
    })
  }
  function tokensOnDevice () {
    var out = []
    try { var t = (W.S && W.S.token) || localStorage.getItem('token'); if (t) out.push(t) } catch (e) {}
    try {
      var a = JSON.parse(localStorage.getItem('mrxAccounts') || '[]')
      for (var i = 0; i < a.length; i++) if (a[i] && a[i].token && out.indexOf(a[i].token) < 0) out.push(a[i].token)
    } catch (e) {}
    return out
  }
  async function wipeLocal () {
    var keep = {}
    ;['uiLang', 'theme', 'serverBase', 'lite'].forEach(function (k) { try { var v = localStorage.getItem(k); if (v != null) keep[k] = v } catch (e) {} })
    try { localStorage.clear() } catch (e) {}
    try { for (var k in keep) localStorage.setItem(k, keep[k]) } catch (e) {}
    try { sessionStorage.clear() } catch (e) {}
    try { if (W.VAULT && W.VAULT.wipe) await Promise.race([W.VAULT.wipe(), new Promise(function (r) { setTimeout(r, 800) })]) } catch (e) {}
    var names = ['mrx-e2e', 'mrx-vault']
    try {
      if (W.indexedDB && W.indexedDB.databases) {
        var list = await Promise.race([W.indexedDB.databases(), new Promise(function (r) { setTimeout(function () { r([]) }, 600) })])
        ;(list || []).forEach(function (d) { if (d && d.name && names.indexOf(d.name) < 0) names.push(d.name) })
      }
    } catch (e) {}
    await Promise.all(names.map(function (n) {
      return new Promise(function (r) {
        try {
          var q = W.indexedDB.deleteDatabase(n)
          q.onsuccess = q.onerror = q.onblocked = function () { r() }
          setTimeout(r, 900)
        } catch (e) { r() }
      })
    }))
    try {
      if (W.caches) {
        var ks = await caches.keys()
        await Promise.all(ks.filter(function (k) { return k.indexOf('messenger-shell-') !== 0 }).map(function (k) { return caches.delete(k) }))
      }
    } catch (e) {}
  }
  async function duressWipe (dz) {
    if (wiping) return
    wiping = true
    var toks = tokensOnDevice()
    /* looks like an accepted PIN followed by an ordinary app start; the chats
       are never uncovered while the wipe runs */
    try {
      onKeyBind(false)
      if (overlay) {
        overlay.classList.add('al-splash')
        var sp = el('div', 'al-boot')
        sp.appendChild(el('i', 'al-boot-spin'))
        overlay.appendChild(sp)
      }
    } catch (e) {}
    var dev = ''
    try { dev = localStorage.getItem('deviceId') || '' } catch (e) {}
    try {
      await Promise.all(toks.map(function (t) {
        return dz && dz.all
          ? post('logout', t, { all: true }, 3000)
          : post('sessions', t, { revoke: dev }, 3000).then(function (ok) { return ok || post('logout', t, {}, 2000) })
      }))
    } catch (e) {}
    await wipeLocal()
    try { if (W.S) W.S.token = null } catch (e) {}
    setTimeout(function () { try { location.replace(location.pathname) } catch (e) { location.reload() } }, 120)
  }

  /*
   * Reusable PIN pad (v14.0.88): the chat lock and the duress setup use the
   * same keypad as the app lock instead of a plain text field.
   *   opts.title, opts.sub, opts.len   – auto-submit length (optional)
   *   opts.check(pin) -> Promise<bool|string>  true = accept, string = error
   *   opts.bio() -> Promise<bool>       optional biometric shortcut
   * Resolves with the PIN, or null when the user closes it.
   */
  function pinPrompt (opts) {
    opts = opts || {}
    return new Promise(function (resolve) {
      var en = isEn()
      var code = ''
      var working = false
      var ov = el('div', 'al-ov al-prompt')
      ov.setAttribute('role', 'dialog')
      ov.setAttribute('aria-modal', 'true')
      var bg = el('div', 'al-bg')
      bg.append(el('i', 'al-blob b1'), el('i', 'al-blob b2'), el('i', 'al-blob b3'))
      var card = el('div', 'al-card')
      var x = el('button', 'al-x')
      x.type = 'button'
      x.innerHTML = icon('close', 22)
      x.setAttribute('aria-label', en ? 'Close' : 'بستن')
      var ring = el('div', 'al-ring')
      var badge = el('div', 'al-badge')
      badge.innerHTML = icon(opts.icon || 'lock', 34)
      ring.append(el('i', 'al-pulse'), el('i', 'al-pulse p2'), badge)
      var ttl = el('div', 'al-title', opts.title || (en ? 'Enter passcode' : 'رمز را وارد کنید'))
      var sub = el('div', 'al-sub', opts.sub || '')
      var dots = buildDots(MAXPIN)
      var paint = function () { var k = dots.children; for (var i = 0; i < k.length; i++) k[i].classList.toggle('on', i < code.length) }
      var shakeIt = function () { card.classList.remove('al-shake'); void card.offsetWidth; card.classList.add('al-shake') }
      var finish = function (val) {
        D.removeEventListener('keydown', onKey, true)
        ov.classList.add('al-out')
        setTimeout(function () { try { ov.remove() } catch (e) {} }, 300)
        resolve(val)
      }
      var go = async function () {
        if (working) return
        var min = opts.minLen || 4
        if (code.length < min) { shakeIt(); buzz(60); return }
        working = true
        var r = true
        try { r = opts.check ? await opts.check(code) : true } catch (e) { r = (e && e.message) || false }
        working = false
        if (r === true) { buzz(14); finish(code); return }
        code = ''
        paint()
        shakeIt()
        buzz(90)
        sub.textContent = typeof r === 'string' ? r : (en ? 'Wrong passcode' : 'رمز نادرست است')
        sub.classList.add('bad')
      }
      var tap = function (dg) {
        if (working || code.length >= MAXPIN) return
        code += dg
        paint()
        buzz(8)
        if (opts.len && code.length === opts.len) go()
      }
      var back = function () { if (working || !code) return; code = code.slice(0, -1); paint() }
      var pad = keypad(tap, back, go)
      var onKey = function (e) {
        if (e.key >= '0' && e.key <= '9') tap(e.key)
        else if (e.key === 'Backspace') back()
        else if (e.key === 'Enter') go()
        else if (e.key === 'Escape') finish(null)
        else return
        e.preventDefault()
        e.stopPropagation()
      }
      D.addEventListener('keydown', onKey, true)
      x.onclick = function () { finish(null) }
      card.append(x, ring, ttl, sub, dots, pad)
      if (typeof opts.bio === 'function') {
        var bb = el('button', 'al-bio')
        bb.type = 'button'
        bb.innerHTML = icon('fingerprint', 26) + '<span>' + (en ? 'Use fingerprint or face' : 'باز کردن با اثر انگشت یا چهره') + '</span>'
        var runBio = async function () {
          if (working) return
          working = true
          bb.classList.add('al-scan')
          var ok = false
          try { ok = await opts.bio() } catch (e) { ok = false }
          working = false
          bb.classList.remove('al-scan')
          if (ok) finish('')
        }
        bb.onclick = runBio
        card.appendChild(bb)
        if (opts.autoBio) setTimeout(runBio, 380)
      }
      ov.append(bg, card)
      ov.addEventListener('click', function (e) { e.stopPropagation() })
      D.body.appendChild(ov)
    })
  }
  function isEn () { try { return !!(W.I18N && W.I18N.lang && W.I18N.lang() === 'en') } catch (e) { return false } }
  function T (fa, en) { return isEn() ? en : fa }

  var keyHandler = null
  function onKeyBind (on) {
    if (on && !keyHandler) {
      keyHandler = function (e) {
        if (!overlay) return
        if (e.key >= '0' && e.key <= '9') {
          if (pin.length < MAXPIN) { pin += e.key; paintDots(pin.length); if (st.len && pin.length === st.len) submit() }
        } else if (e.key === 'Backspace') {
          pin = pin.slice(0, -1); paintDots(pin.length)
        } else if (e.key === 'Enter') {
          submit()
        } else return
        e.preventDefault()
        e.stopPropagation()
      }
      D.addEventListener('keydown', keyHandler, true)
    } else if (!on && keyHandler) {
      D.removeEventListener('keydown', keyHandler, true)
      keyHandler = null
    }
  }
  var AFTERS = [
    { v: 0, t: 'بی‌درنگ' },
    { v: 60, t: 'پس از ۱ دقیقه' },
    { v: 300, t: 'پس از ۵ دقیقه' },
    { v: 1800, t: 'پس از ۳۰ دقیقه' },
    { v: 3600, t: 'پس از ۱ ساعت' }
  ]

  function afterLabel (v) {
    for (var i = 0; i < AFTERS.length; i++) if (AFTERS[i].v === v) return AFTERS[i].t
    return AFTERS[0].t
  }

  function watchVisibility () {
    D.addEventListener('visibilitychange', function () {
      if(switching)return
      if(D.hidden){hiddenAt=Date.now();try{sessionStorage.setItem('mrxLockBackground',String(hiddenAt))}catch(e){};return}
      if (!st.on) return
      if (!hiddenAt) return
      var gone = (Date.now() - hiddenAt) / 1000
      hiddenAt = 0
      if (gone >= st.after) show()
    })
    W.addEventListener('pagehide', function () { if (st.on && !switching) hiddenAt = Date.now() })
  }

  function lockNow () {
    if (st.on) show()
  }
  function askPin (title, onDone) {
    W.showModal(function (m) {
      var h = el('h3', null, title)
      var i1 = D.createElement('input')
      i1.type = 'password'; i1.inputMode = 'numeric'; i1.maxLength = MAXPIN
      i1.placeholder = 'رمز ۴ تا ۸ رقمی'
      i1.autocomplete = 'off'
      var i2 = D.createElement('input')
      i2.type = 'password'; i2.inputMode = 'numeric'; i2.maxLength = MAXPIN
      i2.placeholder = 'تکرار رمز'
      i2.autocomplete = 'off'
      var hint = el('div', 'modal-hint',
        'این رمز روی سرور ذخیره نمی‌شود؛ فقط هشِ آن همگام می‌شود تا قفل روی' +
        ' دستگاه‌های دیگرِ همین حساب هم روشن باشد. فراموشش کنید، تنها راه' +
        ' خروج از حساب و ورودِ دوباره است.')
      var acts = el('div', 'row-actions')
      var cancel = el('button', null, 'انصراف')
      cancel.type = 'button'
      cancel.onclick = W.closeModal
      var ok = el('button', 'primary', 'ذخیره')
      ok.type = 'button'
      ok.onclick = async function () {
        var a = i1.value.replace(/[^0-9]/g, '')
        var b2 = i2.value.replace(/[^0-9]/g, '')
        if (a.length < 4) { toast('رمز باید دست‌کم ۴ رقم باشد'); return }
        if (a !== b2) { toast('تکرار رمز یکسان نیست'); return }
        ok.disabled = true
        var salt = randHex(16)
        var hash = await sha256(salt + a)
        W.closeModal()
        onDone({ salt: salt, hash: hash, len: a.length }, a)
      }
      acts.append(cancel, ok)
      m.append(h, i1, i2, hint, acts)
      setTimeout(function () { try { i1.focus() } catch (e) {} }, 60)
    })
  }
  var bioOk = false
  bioAvailable().then(function (v) { bioOk = v })

  function buildPage (b, ui) {
    if (!bindAccount()) return
    var again = function () { if (ui.render) ui.render() }

    var hero = el('div', 'al-hero' + (st.on ? ' on' : ''))
    var hr = el('div', 'al-ring sm')
    var hb = el('div', 'al-badge')
    hb.innerHTML = icon(st.on ? 'lock' : 'shield', 30)
    hr.append(el('i', 'al-pulse'), el('i', 'al-pulse p2'), hb)
    hero.append(hr,
      el('div', 'al-hero-t', st.on ? 'قفل برنامه روشن است' : 'قفل برنامه خاموش است'),
      el('div', 'al-hero-s', st.on
        ? 'باز کردن با ' + (st.bio && st.credId ? 'اثر انگشت، چهره یا رمز قفل' : 'رمز قفل')
        : 'با یک رمز، اثر انگشت یا تشخیص چهره جلوی چشمِ کنجکاو را بگیرید'))
    b.appendChild(hero)

    var g = ui.block()
    var s1 = ui.sw(st.on, function () {
      if (st.on) {
        st.on = false; st.salt = ''; st.hash = ''; st.credId = ''; st.len = 0; st.duress = null
        save(); push(); toast('قفل برنامه خاموش شد'); again()
      } else {
        askPin('رمز قفل برنامه', function (r) {
          st.on = true; st.salt = r.salt; st.hash = r.hash; st.len = r.len
          st.after = st.after || 0
          unlocked=true;scopeSet(scopeGet());save();push();toast('قفل برنامه روشن شد');again()
        })
      }
    })
    g.appendChild(ui.row('lock', 'قفل برنامه', 'پوشاندنِ رابط با رمز یا بیومتریک', s1, function () { s1.click() }))
    b.append(ui.header('قفل برنامه'), g)
    if (!st.on) {
      b.appendChild(hint('تا وقتی قفل خاموش است، هیچ‌کدام از گزینه‌های زیر اثری ندارند.'))
      return
    }
    lockedOptions(b, ui, again)
  }

  function hint (t) { return el('div', 'set-hint', t) }
  function lockedOptions (b, ui, again) {
    var gs = ui.block()
    var dev = scopeGet() === 'device'
    var sd = ui.sw(dev, function () {
      var now = scopeGet() === 'device' ? 'account' : 'device'
      scopeSet(now)
      push(now === 'device')
      toast(now === 'device'
        ? T('قفل فقط روی این دستگاه', 'Lock is on this device only')
        : T('قفل روی همهٔ دستگاه‌ها', 'Lock is on all devices'))
      again()
    })
    gs.appendChild(ui.row('shield',
      T('فقط روی این دستگاه', 'This device only'),
      T('رمز فقط همین مرورگر را قفل می‌کند؛ ورود از گوشی رمز نمی‌خواهد', 'The passcode locks only this browser; signing in on your phone will not require it.'),
      sd, function () { sd.click() }))
    b.append(ui.header(T('دامنهٔ قفل', 'Lock scope')), gs)
    b.appendChild(hint(dev
      ? T('قفل روی همین دستگاه ذخیره شده و به حساب شما فرستاده نمی‌شود.', 'The lock is stored on this device and is not sent to your account.')
      : T('قفل روی حساب شما ذخیره می‌شود، پس هر دستگاهی که با آن وارد شوید رمز می‌خواهد.', 'The lock is stored with your account, so devices signed in to it require the passcode.')))
    var g2 = ui.block()
    g2.appendChild(ui.row('key', 'تغییر رمز قفل', pinSub(st.len), null, function () {
      askPin('رمز تازهٔ قفل', async function (r, plain) {
        var dropDuress = false
        if (st.duress) {
          var hit = plain ? await sha256(st.duress.salt + plain) : ''
          dropDuress = !plain || hit === st.duress.hash || r.len !== st.len
        }
        st.salt = r.salt; st.hash = r.hash; st.len = r.len
        if (dropDuress) st.duress = null
        save(); push(); toast(dropDuress ? T('رمز قفل عوض شد؛ کد اضطراری را دوباره تنظیم کنید', 'Passcode changed — set the duress code again') : 'رمز قفل عوض شد'); again()
      })
    }))

    var bs = ui.sw(st.bio && !!st.credId, async function () {
      if (st.credId) {
        st.credId = ''; st.bio = false; save(); push(); toast('بیومتریک برداشته شد'); again(); return
      }
      if (!bioOk) { toast('این دستگاه حس‌گرِ بیومتریک ندارد'); again(); return }
      try {
        st.credId = await bioEnroll()
        st.bio = true
        save(); push()
        toast('بیومتریک فعال شد')
      } catch (e) {
        toast('ثبت بیومتریک انجام نشد')
      }
      again()
    })
    var bioSub = bioOk
      ? 'باز کردن با اثر انگشت، Touch ID یا Face ID'
      : 'این دستگاه یا این نشانی حس‌گرِ بیومتریک ندارد'
    var br = ui.row('fingerprint', 'اثر انگشت و تشخیص چهره', bioSub, bs, function () { bs.click() })
    if (!bioOk) br.classList.add('al-off')
    g2.appendChild(br)
    b.append(ui.header('راه‌های باز کردن'), g2)

    var gd = ui.block()
    var dOn = !!(st.duress && st.duress.hash)
    var dSub = dOn
      ? (st.duress.all ? T('روشن · این دستگاه پاک و از همهٔ دستگاه‌ها خارج می‌شود', 'On · wipes this device and signs out everywhere')
        : T('روشن · این دستگاه پاک و از حساب خارج می‌شود', 'On · wipes this device and signs it out'))
      : T('خاموش', 'Off')
    var dr = ui.row('shield', T('کد اضطراری', 'Duress code'), dSub, null, function () { duressSetup(again) })
    gd.appendChild(dr)
    b.append(ui.header(T('کد اضطراری', 'Duress code')), gd)
    b.appendChild(hint(T('اگر مجبور شدید قفل را جلوی کسی باز کنید، به‌جای رمز این کد را بزنید. برنامه عادی باز می‌شود، بعد این دستگاه از حساب خارج و همهٔ داده‌هایش پاک می‌شود. حساب و پیام‌های روی سرور سر جایشان می‌مانند.',
      'If you are ever forced to unlock in front of someone, type this code instead of your passcode. The app seems to open normally, then this device signs out and erases everything it stored. Your account and the messages on the server stay.')))

    var g3 = ui.block()
    g3.appendChild(ui.row('clock', 'قفل خودکار', afterLabel(st.after), null, function () {
      pickAfter(again)
    }))
    g3.appendChild(ui.row('lock', 'همین حالا قفل کن', null, null, function () {
      if (W.SETTINGS6 && D.getElementById('settings')) D.getElementById('settings').classList.add('hidden')
      lockNow()
    }))
    b.append(ui.header('زمانِ قفل شدن'), g3)
    b.appendChild(hint('قفل روی همین دستگاه سنجیده می‌شود و توکنِ ورودِ حساب را عوض نمی‌کند.' +
      ' اگر رمز را فراموش کردید، با خروج از حساب و ورودِ دوباره قفل برداشته می‌شود.'))
  }

  function faLen (n) { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) }
  /*
   * This sub-label used to be stitched together from Persian words at call
   * time, so no translation table could ever match it and the row stayed
   * Persian on an English interface. Each language now gets its whole
   * sentence, and the digits follow the interface language as well.
   */
  function pinSub (n) {
    var en = typeof W.tr === 'function' && W.tr('رمز ۴ رقمی') !== 'رمز ۴ رقمی'
    if (en) return n ? (String(n) + '-digit code') : '4 to 8 digits'
    return 'رمز ' + (n ? faLen(n) : '۴ تا ۸') + ' رقمی'
  }
  function duressSetup (again) {
    var on = !!(st.duress && st.duress.hash)
    W.showModal(function (m) {
      m.classList.add('al-duress-modal')
      m.appendChild(el('h3', null, T('کد اضطراری', 'Duress code')))
      var info = el('div', 'al-duress-info')
      var li = function (ic, t) { var r = el('div', 'al-di'); var s = el('span', 'al-di-ic'); s.innerHTML = icon(ic, 18); r.append(s, el('span', null, t)); return r }
      info.append(
        li('logout', T('این دستگاه از حساب خارج می‌شود (چت‌های سرّیِ همین دستگاه هم مثل خروج عادی بسته می‌شوند)', 'This device is signed out (its secret chats end, as with a normal logout)')),
        li('trash', T('همهٔ داده‌های برنامه روی این دستگاه پاک می‌شود: گفتگوهای ذخیره‌شده، کلیدها، پیش‌نویس‌ها و تنظیمات', 'Everything the app stored here is erased: saved chats, keys, drafts and settings')),
        li('shield', T('حساب، مخاطبین و پیام‌های روی سرور حذف نمی‌شوند', 'Your account, contacts and messages on the server are not deleted'))
      )
      m.appendChild(info)
      var cur = D.createElement('input')
      cur.type = 'password'; cur.inputMode = 'numeric'; cur.maxLength = MAXPIN; cur.autocomplete = 'off'
      cur.placeholder = T('رمز فعلی قفل برنامه', 'Current app passcode')
      var i1 = D.createElement('input')
      i1.type = 'password'; i1.inputMode = 'numeric'; i1.maxLength = MAXPIN; i1.autocomplete = 'off'
      i1.placeholder = T('کد اضطراری (هم‌طول رمز قفل)', 'Duress code (same length as passcode)')
      var i2 = D.createElement('input')
      i2.type = 'password'; i2.inputMode = 'numeric'; i2.maxLength = MAXPIN; i2.autocomplete = 'off'
      i2.placeholder = T('تکرار کد اضطراری', 'Repeat duress code')
      var allWrap = el('label', 'al-check')
      var all = D.createElement('input'); all.type = 'checkbox'; all.checked = on ? !!st.duress.all : false
      allWrap.append(all, el('span', null, T('خروج از همهٔ دستگاه‌ها هم انجام شود', 'Also sign out on all other devices')))
      m.append(cur, i1, i2, allWrap)
      var acts = el('div', 'row-actions')
      var cancel = el('button', null, T('انصراف', 'Cancel')); cancel.type = 'button'; cancel.onclick = W.closeModal
      acts.appendChild(cancel)
      if (on) {
        var off = el('button', 'danger', T('خاموش کردن', 'Turn off')); off.type = 'button'
        off.onclick = async function () {
          var c0 = cur.value.replace(/[^0-9]/g, '')
          if ((await sha256(st.salt + c0)) !== st.hash) { toast(T('رمز فعلی قفل نادرست است', 'Current passcode is wrong')); return }
          st.duress = null; save(); W.closeModal(); toast(T('کد اضطراری خاموش شد', 'Duress code turned off')); again()
        }
        acts.appendChild(off)
      }
      var ok = el('button', 'primary', T('ذخیره', 'Save')); ok.type = 'button'
      ok.onclick = async function () {
        var c0 = cur.value.replace(/[^0-9]/g, '')
        var a = i1.value.replace(/[^0-9]/g, '')
        var b2 = i2.value.replace(/[^0-9]/g, '')
        if ((await sha256(st.salt + c0)) !== st.hash) { toast(T('رمز فعلی قفل نادرست است', 'Current passcode is wrong')); return }
        if (a.length !== c0.length) { toast(T('کد اضطراری باید ' + faLen(c0.length) + ' رقمی باشد، هم‌طول رمز قفل', 'The duress code must have ' + c0.length + ' digits, like your passcode')); return }
        if (a === c0) { toast(T('کد اضطراری باید با رمز قفل فرق داشته باشد', 'The duress code must differ from your passcode')); return }
        if (a !== b2) { toast(T('تکرار کد یکسان نیست', 'The codes do not match')); return }
        ok.disabled = true
        var salt = randHex(16)
        st.len = c0.length
        st.duress = { salt: salt, hash: await sha256(salt + a), all: !!all.checked, at: Date.now() }
        save()
        W.closeModal()
        toast(T('کد اضطراری فعال شد', 'Duress code is on'))
        again()
      }
      acts.appendChild(ok)
      m.appendChild(acts)
      m.appendChild(el('div', 'modal-hint', T('کد فقط روی همین دستگاه نگه داشته می‌شود و به سرور فرستاده نمی‌شود.', 'The code is kept on this device only and never sent to the server.')))
      setTimeout(function () { try { cur.focus() } catch (e) {} }, 60)
    })
  }

  function pickAfter (again) {
    W.showModal(function (m) {
      m.appendChild(el('h3', null, 'قفل خودکار'))
      var list = el('div', 'al-pick')
      AFTERS.forEach(function (o) {
        var r = el('button', 'al-pick-row' + (o.v === st.after ? ' on' : ''))
        r.type = 'button'
        r.append(el('span', 'al-pick-t', o.t), el('i', 'al-pick-c'))
        r.onclick = function () {
          st.after = o.v
          save(); push()
          W.closeModal()
          again()
        }
        list.appendChild(r)
      })
      m.appendChild(list)
      m.appendChild(el('div', 'modal-hint',
        'وقتی برنامه پشتِ صحنه می‌رود، پس از این مدت قفل می‌شود.'))
    })
  }

  /* ---------- Boot ---------- */
  bindAccount()
  watchVisibility()
  W.addEventListener('mrx-app-ready',function(){if(bindAccount()&&st.on&&!unlocked)show()})
  if (st.on && !unlocked) {
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', show)
    else show()
  }

  W.AppLock = {
    enabled: function () { return !!st.on },
    state: function () { return { on: st.on, after: st.after, bio: !!(st.bio && st.credId) } },
    serverState: serverState,
    buildPage: buildPage,
    lock: lockNow,
    bioAvailable: bioAvailable,
    prepareSwitch: prepareSwitch,
    bindAccount: bindAccount,
    /* v14.0.88 */
    pinPrompt: pinPrompt,
    sha256: sha256,
    randHex: randHex,
    bioEnroll: bioEnroll,
    bioVerifyId: function (credId) { var keep = st.credId; st.credId = credId; return bioVerify().then(function (v) { st.credId = keep; return v }, function (e) { st.credId = keep; throw e }) },
    duressOn: function () { return !!(st.duress && st.duress.hash) },
    wipeDevice: wipeLocal
  }
})()
