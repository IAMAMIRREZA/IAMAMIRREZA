/* =====================================================================
   backup88.js — v14.0.88
   پشتیبان رمزدار: گفتگوها (همان خروجی /api/export) و تنظیمات این دستگاه
   در یک فایل ‎.mbak‎ که با گذرواژهٔ خود کاربر قفل می‌شود.

     • کلید: PBKDF2-SHA-256 (۲۵۰٬۰۰۰ دور، نمک تصادفی ۱۶ بایتی)
     • رمزنگاری: AES-GCM-256 (IV تصادفی ۱۲ بایتی) — هر تغییری در فایل
       باعث شکست باز کردن می‌شود.
     • پیش از رمزنگاری با gzip فشرده می‌شود (هرجا مرورگر پشتیبانی کند).
     • گذرواژه هیچ‌وقت از دستگاه بیرون نمی‌رود؛ سرور فقط خروجی معمولی را
       می‌دهد و هنگام بازگردانی همان ورودی معمولی /api/import را می‌گیرد.
     • از صفحهٔ ورود هم می‌شود فایل را انتخاب کرد؛ بعد از ورود، بازگردانی
       ادامه پیدا می‌کند (دادهٔ بازشده فقط در حافظهٔ همین صفحه می‌ماند).

   فقط وقتی بارگیری می‌شود که کاربر اولین بار از آن استفاده کند (v88.js).
   ===================================================================== */
(function () {
  'use strict'
  var W = window, D = document
  if (W.Backup88) return

  var FORMAT = 'messenger-backup'
  var ITER = 250000
  var PREF_KEYS = ['settings', 'uiStyle', 'uiLang', 'uiTheme', 'theme', 'glassMode', 'glassTier', 'lqQuality', 'lqLight', 'emojiStyle',
    'emojiSize.v13', 'asciiEmoji.v13', 'appFont.v14', 'appFontSize.v14', 'denseList.v14', 'autoNight.v12',
    'emojiRecent', 'fx_autoplay', 'paneW', 'vnMode']

  function en () { try { return !!(W.I18N && I18N.lang && I18N.lang() === 'en') } catch (e) { return false } }
  function T (fa, e) { return en() ? e : fa }
  function N (n) { return en() ? String(n) : (typeof W.faNum === 'function' ? W.faNum(n) : String(n)) }
  function el (tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
  function ic (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 22) : '' }
  function say (t) { try { if (typeof W.toast === 'function') W.toast(t) } catch (e) {} }
  function S () { return W.S || {} }
  /* API_BASE is a top-level `let` in app.js: reachable by name, not on window */
  function base () { try { return (typeof API_BASE === 'string' ? API_BASE : '') || '' } catch (e) { return '' } }
  function token () { try { return S().token || localStorage.getItem('token') || '' } catch (e) { return '' } }
  function hasCrypto () { return !!(W.crypto && W.crypto.subtle && W.TextEncoder) }

  /* ------------------------------------------------------------ bytes */
  function b64 (u8) {
    var s = '', CH = 0x8000
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH))
    return btoa(s)
  }
  function unb64 (s) {
    var bin = atob(String(s || '')), u8 = new Uint8Array(bin.length)
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
    return u8
  }
  function rnd (n) { var u = new Uint8Array(n); W.crypto.getRandomValues(u); return u }
  function pipe (u8, Stream, mode) {
    var cs = new Stream(mode)
    var out = new Response(new Blob([u8]).stream().pipeThrough(cs))
    return out.arrayBuffer().then(function (ab) { return new Uint8Array(ab) })
  }
  function gz (u8) { return (W.CompressionStream ? pipe(u8, W.CompressionStream, 'gzip') : Promise.reject(new Error('nogz'))) }
  function gunz (u8) { return pipe(u8, W.DecompressionStream, 'gzip') }

  function deriveKey (pass, salt, iter) {
    var enc = new TextEncoder().encode(String(pass).normalize('NFKC'))
    return W.crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveKey']).then(function (k) {
      return W.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iter },
        k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    })
  }

  function seal (obj, pass) {
    var plain = new TextEncoder().encode(JSON.stringify(obj))
    var salt = rnd(16), iv = rnd(12), zipped = false
    return gz(plain).then(function (z) { zipped = true; return z }, function () { return plain }).then(function (data) {
      return deriveKey(pass, salt, ITER).then(function (key) {
        var head = { format: FORMAT, v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, cipher: 'AES-GCM-256', gz: zipped }
        var aad = new TextEncoder().encode(FORMAT + ':1')
        return W.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, key, data).then(function (ct) {
          head.salt = b64(salt)
          head.iv = b64(iv)
          head.createdAt = new Date().toISOString().slice(0, 10)
          head.data = b64(new Uint8Array(ct))
          return JSON.stringify(head)
        })
      })
    })
  }

  function open (head, pass) {
    if (!head || head.format !== FORMAT || head.v !== 1) return Promise.reject(new Error(T('این فایل پشتیبان رمزدار نیست', 'This is not an encrypted backup')))
    if (head.gz && !W.DecompressionStream) return Promise.reject(new Error(T('این مرورگر فایل‌های فشرده را باز نمی‌کند؛ با مرورگر تازه‌تری امتحان کنید', 'This browser cannot open compressed backups — try a newer browser')))
    var iter = Math.max(10000, Math.min(5000000, Number(head.iter) || ITER))
    var salt, iv, ct
    try { salt = unb64(head.salt); iv = unb64(head.iv); ct = unb64(head.data) } catch (e) { return Promise.reject(new Error(T('فایل آسیب دیده است', 'The file is damaged'))) }
    return deriveKey(pass, salt, iter).then(function (key) {
      var aad = new TextEncoder().encode(FORMAT + ':1')
      return W.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, key, ct)
    }).then(function (pt) {
      var u8 = new Uint8Array(pt)
      return head.gz ? gunz(u8) : u8
    }, function () {
      throw Object.assign(new Error(T('گذرواژه نادرست است یا فایل تغییر کرده', 'Wrong password, or the file was changed')), { badPass: true })
    }).then(function (u8) {
      var obj = JSON.parse(new TextDecoder().decode(u8))
      if (!obj || obj.app !== 'messenger') throw new Error(T('محتوای فایل شناخته نشد', 'Unknown backup contents'))
      return obj
    })
  }

  /* --------------------------------------------------------- the layer */
  /* its own top layer: it must also work over the sign-in screen (#a3) */
  var LAYER = null
  function closeLayer () {
    var l = LAYER
    LAYER = null
    if (!l) return
    l.classList.add('out')
    setTimeout(function () { if (l.parentNode) l.parentNode.removeChild(l) }, 200)
  }
  function layer (title, sub) {
    closeLayer()
    var ov = el('div', 'bk-ov')
    var box = el('div', 'bk-box')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    var hero = el('div', 'bk-hero')
    hero.innerHTML = ic('shield', 30)
    box.appendChild(hero)
    box.appendChild(el('h3', 'bk-title', title))
    if (sub) box.appendChild(el('p', 'bk-sub', sub))
    var body = el('div', 'bk-body')
    box.appendChild(body)
    var acts = el('div', 'bk-acts')
    box.appendChild(acts)
    ov.appendChild(box)
    ov.addEventListener('mousedown', function (e) { if (e.target === ov && !ov.classList.contains('busy')) closeLayer() })
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ov.classList.contains('busy')) closeLayer() })
    D.body.appendChild(ov)
    LAYER = ov
    return { ov: ov, box: box, body: body, acts: acts }
  }
  function btn (acts, label, primary, fn) {
    var b = el('button', 'bk-btn' + (primary ? ' primary' : ''), label)
    b.type = 'button'
    b.onclick = fn
    acts.appendChild(b)
    return b
  }
  function field (body, ph, type) {
    var w = el('label', 'bk-field')
    var i = el('input')
    i.type = type || 'password'
    i.placeholder = ph
    i.autocomplete = 'new-password'
    i.spellcheck = false
    w.appendChild(i)
    body.appendChild(w)
    return i
  }
  function check (body, label, on) {
    var w = el('label', 'bk-check')
    var c = el('input')
    c.type = 'checkbox'
    c.checked = !!on
    w.appendChild(c)
    w.appendChild(el('span', '', label))
    body.appendChild(w)
    return c
  }
  function errLine (body) { var e = el('div', 'bk-err'); body.appendChild(e); return e }
  function busy (L, on, b, label) {
    L.ov.classList.toggle('busy', !!on)
    if (b) {
      if (on) { b.__t = b.textContent; b.textContent = label || '…'; b.disabled = true } else { b.textContent = b.__t || b.textContent; b.disabled = false }
    }
  }
  function strength (p) {
    var s = 0
    if (p.length >= 8) s++
    if (p.length >= 12) s++
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
    if (/\d/.test(p)) s++
    if (/[^A-Za-z0-9]/.test(p)) s++
    return Math.min(4, s)
  }

  /* ------------------------------------------------------------ create */
  function prefsNow () {
    var out = {}
    for (var i = 0; i < PREF_KEYS.length; i++) {
      try { var v = localStorage.getItem(PREF_KEYS[i]); if (v != null) out[PREF_KEYS[i]] = v } catch (e) {}
    }
    return out
  }
  function fetchExport () {
    return fetch(base() + '/api/export', { headers: { authorization: 'Bearer ' + token() }, cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(T('دریافت گفتگوها از سرور ناموفق بود', 'Could not fetch your chats from the server'))
      return r.json()
    })
  }
  function download (text, name) {
    var blob = new Blob([text], { type: 'application/octet-stream' })
    var u = URL.createObjectURL(blob)
    var a = el('a')
    a.href = u
    a.download = name
    D.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(function () { URL.revokeObjectURL(u) }, 8000)
  }

  function createFlow () {
    if (!hasCrypto()) { say(T('این مرورگر رمزنگاری امن ندارد (فقط روی HTTPS یا localhost کار می‌کند)', 'This browser has no secure crypto (HTTPS or localhost only)')); return }
    if (!token()) { say(T('اول وارد حساب شوید', 'Sign in first')); return }
    var L = layer(T('پشتیبان رمزدار', 'Encrypted backup'),
      T('گفتگوها و تنظیمات در یک فایل قفل می‌شوند. بدون این گذرواژه هیچ‌کس — حتی مدیر سرور — نمی‌تواند فایل را باز کند؛ پس فراموشش نکنید.',
        'Your chats and settings are locked in one file. Without this password nobody — not even the server admin — can open it, so keep it safe.'))
    var p1 = field(L.body, T('گذرواژهٔ پشتیبان (دست‌کم ۸ نویسه)', 'Backup password (at least 8 characters)'))
    var meter = el('div', 'bk-meter')
    meter.appendChild(el('i'))
    L.body.appendChild(meter)
    var p2 = field(L.body, T('تکرار گذرواژه', 'Repeat the password'))
    var cPrefs = check(L.body, T('تنظیمات این دستگاه هم ذخیره شود (طرح، زبان، فونت، …)', 'Also keep this device’s settings (style, language, font, …)'), true)
    var err = errLine(L.body)
    L.body.appendChild(el('div', 'bk-note', T('گفتگوهای سرّی (سرتاسر رمزنگاری‌شده) هرگز در پشتیبان نیستند.', 'Secret (end-to-end) chats are never included.')))
    p1.oninput = function () { meter.setAttribute('data-s', String(strength(p1.value))); err.textContent = '' }
    p2.oninput = function () { err.textContent = '' }
    btn(L.acts, T('انصراف', 'Cancel'), false, closeLayer)
    var go = btn(L.acts, T('ساخت و دانلود', 'Create & download'), true, function () {
      var a = p1.value, b = p2.value
      if (a.length < 8) { err.textContent = T('گذرواژه باید دست‌کم ۸ نویسه باشد', 'Use at least 8 characters'); p1.focus(); return }
      if (a !== b) { err.textContent = T('دو گذرواژه یکی نیستند', 'The passwords do not match'); p2.focus(); return }
      busy(L, true, go, T('در حال ساخت…', 'Creating…'))
      fetchExport().then(function (exp) {
        var me = S().me || {}
        var payload = {
          app: 'messenger', v: 1, createdAt: new Date().toISOString(),
          appVersion: (D.querySelector('meta[name="app-version"]') || {}).content || '',
          user: { id: me.id || (exp.user && exp.user.id) || '', username: me.username || (exp.user && exp.user.username) || '' },
          server: exp,
          prefs: cPrefs.checked ? prefsNow() : null
        }
        return seal(payload, a).then(function (text) {
          var who = (payload.user.username || 'me').replace(/[^A-Za-z0-9_.-]/g, '')
          download(text, 'messenger-' + who + '-' + new Date().toISOString().slice(0, 10) + '.mbak')
          var nMsg = 0
          ;(exp.chats || []).forEach(function (c) { nMsg += (c.messages || []).length })
          closeLayer()
          say(T('پشتیبان ساخته شد — ' + N((exp.chats || []).length) + ' گفتگو، ' + N(nMsg) + ' پیام',
            'Backup created — ' + (exp.chats || []).length + ' chats, ' + nMsg + ' messages'))
        })
      }).catch(function (e) {
        busy(L, false, go)
        err.textContent = (e && e.message) || T('ساخت پشتیبان ناموفق بود', 'Could not create the backup')
      })
    })
    p2.onkeydown = function (e) { if (e.key === 'Enter') go.click() }
    p1.onkeydown = function (e) { if (e.key === 'Enter') p2.focus() }
    setTimeout(function () { try { p1.focus() } catch (e) {} }, 60)
  }

  /* ----------------------------------------------------------- restore */
  var PENDING = null
  function pickFile () {
    return new Promise(function (resolve) {
      var inp = el('input')
      inp.type = 'file'
      inp.accept = '.mbak,.json,application/json,application/octet-stream'
      inp.style.display = 'none'
      D.body.appendChild(inp)
      inp.onchange = function () { var f = inp.files && inp.files[0]; inp.remove(); resolve(f || null) }
      inp.click()
      setTimeout(function () { if (inp.isConnected) inp.remove() }, 300000)
    })
  }
  function countOf (exp) {
    var nMsg = 0, chats = (exp && exp.chats) || []
    chats.forEach(function (c) { nMsg += (c.messages || []).length })
    return { chats: chats.length, msgs: nMsg }
  }
  function applyPrefs (prefs) {
    var n = 0
    if (!prefs) return 0
    for (var k in prefs) {
      if (PREF_KEYS.indexOf(k) < 0) continue
      try { localStorage.setItem(k, String(prefs[k])); n++ } catch (e) {}
    }
    return n
  }
  function doImport (payload, withPrefs) {
    var exp = payload.server
    var work = (exp && Array.isArray(exp.chats))
      ? (typeof W.api === 'function'
          ? W.api('import', { backup: exp }, 'POST')
          : fetch(base() + '/api/import', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token() }, body: JSON.stringify({ backup: exp }) })
            .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'import'); return d }) }))
      : Promise.resolve({ messages: 0 })
    return work.then(function (d) {
      var n = withPrefs ? applyPrefs(payload.prefs) : 0
      say(T('بازگردانی شد — ' + N(d.messages || 0) + ' پیام در گفتگوی «بازگردانی‌شده»', 'Restored — ' + (d.messages || 0) + ' messages in the “Restored” chat'))
      if (n) setTimeout(function () { W.location.reload() }, 1400)
      return d
    })
  }
  function confirmRestore (payload) {
    var c = countOf(payload.server)
    var when = payload.createdAt ? String(payload.createdAt).slice(0, 10) : ''
    var L = layer(T('بازگردانی پشتیبان', 'Restore backup'),
      T('این پشتیبان ' + N(c.chats) + ' گفتگو و ' + N(c.msgs) + ' پیام دارد' + (when ? ' (ساخته‌شده در ' + N(when) + ')' : '') + '.',
        'This backup has ' + c.chats + ' chats and ' + c.msgs + ' messages' + (when ? ' (made on ' + when + ')' : '') + '.'))
    L.body.appendChild(el('div', 'bk-note', T('پیام‌ها در یک گفتگوی جداگانه به نام «بازگردانی‌شده» قرار می‌گیرند؛ هیچ گفتگوی فعلی پاک یا جایگزین نمی‌شود. پوشه‌ها و مخاطبان هم برمی‌گردند.',
      'Messages go into a separate “Restored” chat — nothing you have now is deleted or replaced. Folders and contacts come back too.')))
    var cPrefs = null
    if (payload.prefs && Object.keys(payload.prefs).length) cPrefs = check(L.body, T('تنظیمات ذخیره‌شده هم روی این دستگاه اعمال شود (صفحه دوباره بارگیری می‌شود)', 'Also apply the saved settings on this device (the page reloads)'), true)
    var err = errLine(L.body)
    btn(L.acts, T('انصراف', 'Cancel'), false, function () { PENDING = null; closeLayer() })
    var go = btn(L.acts, T('بازگردانی', 'Restore'), true, function () {
      if (!token()) {
        PENDING = { payload: payload, prefs: !!(cPrefs && cPrefs.checked) }
        closeLayer()
        say(T('حالا وارد حساب شوید؛ بازگردانی بعد از ورود انجام می‌شود', 'Now sign in — the restore continues right after'))
        return
      }
      busy(L, true, go, T('در حال بازگردانی…', 'Restoring…'))
      doImport(payload, !!(cPrefs && cPrefs.checked)).then(function () { closeLayer() }).catch(function (e) {
        busy(L, false, go)
        err.textContent = (e && e.message) || T('بازگردانی ناموفق بود', 'Restore failed')
      })
    })
  }
  function askPassword (head) {
    var L = layer(T('باز کردن پشتیبان', 'Open backup'), T('گذرواژه‌ای را که هنگام ساخت این پشتیبان گذاشتید وارد کنید.', 'Enter the password you chose when making this backup.'))
    var p = field(L.body, T('گذرواژهٔ پشتیبان', 'Backup password'))
    p.autocomplete = 'current-password'
    var err = errLine(L.body)
    btn(L.acts, T('انصراف', 'Cancel'), false, closeLayer)
    var go = btn(L.acts, T('باز کردن', 'Open'), true, function () {
      if (!p.value) { p.focus(); return }
      busy(L, true, go, T('در حال باز کردن…', 'Opening…'))
      open(head, p.value).then(function (payload) { confirmRestore(payload) }).catch(function (e) {
        busy(L, false, go)
        err.textContent = (e && e.message) || T('باز نشد', 'Could not open it')
        L.box.classList.remove('shake')
        void L.box.offsetWidth
        L.box.classList.add('shake')
        try { p.select() } catch (e2) {}
      })
    })
    p.onkeydown = function (e) { if (e.key === 'Enter') go.click() }
    setTimeout(function () { try { p.focus() } catch (e) {} }, 60)
  }
  function restoreFlow (opts) {
    opts = opts || {}
    return pickFile().then(function (f) {
      if (!f) return
      if (f.size > 60 * 1024 * 1024) { say(T('فایل خیلی بزرگ است', 'The file is too large')); return }
      return f.text().then(function (txt) {
        var obj = null
        try { obj = JSON.parse(txt) } catch (e) {}
        if (!obj) { say(T('این فایل پشتیبان نیست', 'This is not a backup file')); return }
        if (obj.format === FORMAT) {
          if (!hasCrypto()) { say(T('این مرورگر رمزنگاری امن ندارد (فقط روی HTTPS یا localhost کار می‌کند)', 'This browser has no secure crypto (HTTPS or localhost only)')); return }
          askPassword(obj)
          return
        }
        if (Array.isArray(obj.chats)) { confirmRestore({ app: 'messenger', v: 1, createdAt: obj.exportedAt || '', server: obj, prefs: null }); return }
        say(T('این فایل پشتیبان نیست', 'This is not a backup file'))
      })
    })
  }

  /* a restore chosen on the sign-in screen continues after signing in */
  W.addEventListener('mrx-app-ready', function () {
    if (!PENDING || !token()) return
    var p = PENDING
    PENDING = null
    setTimeout(function () {
      doImport(p.payload, p.prefs).catch(function (e) { say((e && e.message) || T('بازگردانی ناموفق بود', 'Restore failed')) })
    }, 600)
  })

  W.Backup88 = { createFlow: createFlow, restoreFlow: restoreFlow, seal: seal, open: open }
})()
