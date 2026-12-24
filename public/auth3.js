(function () {
  'use strict'

  var D = document
  var W = window
  /* v14.0.88: read the real build version instead of a stale constant */
  var VERSION = (function () { try { var m = D.querySelector('meta[name="app-version"]'); return (m && m.content) || '14.0.89' } catch (e) { return '14.0.89' } })()
  var touchCount = 0

  try { if (localStorage.getItem('token')) return } catch (e) { return }

  /* ---------- Helpers ---------- */

  function base () {
    var s = ''
    try { s = (localStorage.getItem('serverBase') || '').trim() } catch (e) {}
    if (s) return s.replace(/\/+$/, '')
    if (location.protocol === 'file:') return ''
    return location.origin
  }

  function setBase (v) {
    v = String(v || '').trim().replace(/\/+$/, '')
    try {
      if (v) localStorage.setItem('serverBase', v)
      else localStorage.removeItem('serverBase')
    } catch (e) {}
  }

  function el (tag, cls, txt) {
    var n = D.createElement(tag)
    if (cls) n.className = cls
    if (txt !== undefined && txt !== null) n.textContent = txt
    return n
  }

  function tap (node, fn) {
    if (!node) return node
    var last = 0
    function run (e) {
      var now = new Date().getTime()
      if (now - last < 500) return
      last = now
      try { fn(e) } catch (err) { fail(err && err.message ? err.message : String(err)) }
    }
    node.style.touchAction = 'manipulation'
    node.style.webkitTapHighlightColor = 'transparent'
    if (node.addEventListener) {
      node.addEventListener('touchend', function (e) {
        if (e.cancelable) e.preventDefault()
        run(e)
      }, false)
      node.addEventListener('click', run, false)
    } else {
      node.onclick = run
    }
    node.onmousedown = null
    return node
  }

  function post (path, data, cb) {
    var x = new XMLHttpRequest()
    var url = base() + '/api/v1/' + path
    try { x.open('POST', url, true) } catch (e) { cb(new Error('آدرس سرور نادرست است')); return }
    x.setRequestHeader('Content-Type', 'application/json')
    var device=localStorage.getItem('deviceId')
    if(!device){device=(W.crypto&&W.crypto.randomUUID)?W.crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);localStorage.setItem('deviceId',device)}
    x.setRequestHeader('X-Device-Id',device)
    x.timeout = 25000
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return
      var d = {}
      try { d = JSON.parse(x.responseText || '{}') } catch (e2) {}
      if (x.status >= 200 && x.status < 300) cb(null, d)
      else cb(new Error(d.error || ('پاسخ سرور: ' + (x.status || 'بدون پاسخ'))), d)
    }
    x.ontimeout = function () { cb(new Error('سرور پاسخ نداد — اینترنت یا آدرس سرور را بررسی کنید')) }
    x.onerror = function () { cb(new Error('اتصال به سرور برقرار نشد')) }
    try { x.send(JSON.stringify(data)) } catch (e3) { cb(new Error('ارسال ناموفق بود')) }
  }


  var CSS = [
    '#auth{display:none!important}',
    '#a3{position:fixed;inset:0;top:0;right:0;bottom:0;left:0;z-index:9000;display:flex;flex-direction:column;',
    'align-items:center;justify-content:center;overflow-y:auto;padding:24px 18px;box-sizing:border-box;',
    'background:radial-gradient(120% 90% at 50% 0%,#22303f 0%,#17212b 55%,#101821 100%);',
    'font-family:Vazirmatn,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#e9eef3;direction:rtl}',
    '#a3 *{box-sizing:border-box}',
    '.a3-wrap{width:100%;max-width:380px;margin:auto;text-align:center}',
    '.a3-logo{width:104px;height:104px;margin:0 auto 20px;border-radius:50%;display:flex;align-items:center;justify-content:center;',
    'background:linear-gradient(160deg,#54a9eb 0%,#2b7fd4 100%);box-shadow:0 14px 34px rgba(43,127,212,.38);',
    'animation:a3pop .55s cubic-bezier(.2,.9,.25,1.2) both}',
    '@keyframes a3pop{from{transform:scale(.72);opacity:0}to{transform:scale(1);opacity:1}}',
    '.a3-logo svg{width:52px;height:52px;display:block}',
    '.a3-title{font-size:27px;font-weight:800;margin:0 0 8px;letter-spacing:-.3px}',
    '.a3-sub{font-size:14px;line-height:1.85;color:#8b9bab;margin:0 0 26px}',
    '.a3-seg{display:flex;background:#0f1720;border-radius:14px;padding:4px;margin-bottom:16px}',
    '.a3-seg button{flex:1;border:0;background:transparent;color:#8b9bab;font-family:inherit;font-size:15px;font-weight:700;',
    'padding:12px 0;border-radius:11px;cursor:pointer;transition:background .18s,color .18s}',
    '.a3-seg button.on{background:#2b7fd4;color:#fff;box-shadow:0 4px 14px rgba(43,127,212,.35)}',
    '.a3-field{position:relative;margin-bottom:12px;text-align:right}',
    '.a3-field input{width:100%;height:54px;border-radius:14px;border:1.5px solid #26323f;background:#0f1720;',
    'color:#e9eef3;font-family:inherit;font-size:16px;padding:0 16px;outline:none;transition:border-color .18s,background .18s}',
    '.a3-field input:focus{border-color:#2b7fd4;background:#121c26}',
    '.a3-field input::placeholder{color:#63737f}',
    '.a3-field.ltr input{direction:ltr;text-align:left}',
    '.a3-hint{font-size:12px;color:#63737f;margin:-4px 4px 12px;text-align:right;line-height:1.7}',
    '.a3-btn{width:100%;height:54px;border:0;border-radius:14px;background:linear-gradient(160deg,#54a9eb,#2b7fd4);',
    'color:#fff;font-family:inherit;font-size:17px;font-weight:800;cursor:pointer;margin-top:6px;',
    'box-shadow:0 10px 26px rgba(43,127,212,.32);transition:transform .12s,opacity .18s}',
    '.a3-btn:active{transform:scale(.975)}',
    '.a3-btn[disabled]{opacity:.6}',
    '.a3-link{display:block;width:100%;background:none;border:0;color:#54a9eb;font-family:inherit;font-size:14px;',
    'padding:13px 0;cursor:pointer}',
    '.a3-link.mut{color:#7b8b99}',
    '.a3-err{display:none;background:rgba(226,90,90,.13);border:1px solid rgba(226,90,90,.4);color:#ff9d9d;',
    'border-radius:12px;padding:11px 13px;font-size:13.5px;line-height:1.8;margin-bottom:12px;text-align:right}',
    '.a3-ok{background:rgba(90,200,120,.13);border-color:rgba(90,200,120,.4);color:#8fe0a5}',
    '.a3-foot{margin-top:18px;font-size:11px;color:#4d5b68;direction:ltr}',
    '.a3-words{width:100%;min-height:104px;border-radius:14px;border:1.5px solid #26323f;background:#0f1720;color:#e9eef3;',
    'font-family:inherit;font-size:15px;padding:14px 16px;outline:none;resize:none;line-height:2;margin-bottom:12px}',
    '.a3-spin{display:inline-block;width:17px;height:17px;border:2.5px solid rgba(255,255,255,.35);border-top-color:#fff;',
    'border-radius:50%;animation:a3spin .7s linear infinite;vertical-align:-3px}',
    '@keyframes a3spin{to{transform:rotate(360deg)}}'
  ].join('')

  var LOGO = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M21.5 3.2 2.9 10.4c-1 .4-1 1.8.1 2.1l4.6 1.4 1.8 5.4c.3.9 1.5 1.1 2.1.4l2.5-2.7 4.6 3.4c.7.5 1.7.1 1.9-.8l3-14.8c.2-1-.8-1.9-1.8-1.6Z" fill="#fff"/>' +
    '<path d="M9.7 14.6 18.4 7 9.2 13.3l.5 1.3Z" fill="#cfe6fb"/></svg>'

  var root, errBox, uName, uPass, uDisplay, submitBtn, seg = {}, mode = 'login', busy = false

  function fail (msg, good) {
    if (!errBox) { alert(msg); return }
    errBox.textContent = msg
    errBox.className = 'a3-err' + (good ? ' a3-ok' : '')
    errBox.style.display = 'block'
  }

  function clearErr () { if (errBox) errBox.style.display = 'none' }

  function setBusy (on, label) {
    busy = on
    if (!submitBtn) return
    submitBtn.disabled = on
    if (on) {
      submitBtn.innerHTML = '<span class="a3-spin"></span>'
    } else {
      submitBtn.textContent = label || (mode === 'login' ? 'ورود' : 'ساخت حساب')
    }
  }

  function setMode (m) {
    mode = m
    seg.login.className = m === 'login' ? 'on' : ''
    seg.register.className = m === 'register' ? 'on' : ''
    uDisplay.parentNode.style.display = m === 'register' ? 'block' : 'none'
    submitBtn.textContent = m === 'login' ? 'ورود' : 'ساخت حساب'
    uPass.setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password')
    clearErr()
  }

  function submit () {
    if (busy) return
    clearErr()
    var username = String(uName.value || '').trim().replace(/^@/, '')
    var password = String(uPass.value || '')
    if (!username) { fail('نام کاربری را وارد کنید'); uName.focus(); return }
    if (!password) { fail('رمز عبور را وارد کنید'); uPass.focus(); return }
    if (mode === 'register' && !/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
      fail('نام کاربری فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)')
      return
    }
    if (mode === 'register' && password.length < 4) { fail('رمز عبور دست‌کم ۴ نویسه باشد'); return }
    var payload = { username: username, password: password }
    if (mode === 'register') payload.name = String(uDisplay.value || '').trim() || username
    setBusy(true)
    post(mode, payload, function (err, d) {
      if (err) { setBusy(false); fail(err.message); return }
      if (!d || !d.token) { setBusy(false); fail('پاسخ سرور ناقص بود'); return }
      try { localStorage.setItem('token', d.token) } catch (e) {}
      submitBtn.textContent = 'خوش آمدید…'
      setTimeout(function () { location.reload() }, 260)
    })
  }


  function recoverView () {
    var w = el('div', 'a3-wrap')

    var logo = el('div', 'a3-logo')
    logo.innerHTML = LOGO
    w.appendChild(logo)
    w.appendChild(el('h1', 'a3-title', 'بازیابی حساب'))
    w.appendChild(el('p', 'a3-sub', 'نام کاربری و ۱۲ کلمهٔ پشتیبان را وارد کنید تا رمز تازه بسازیم'))

    var rErr = el('div', 'a3-err')
    w.appendChild(rErr)

    var f1 = el('div', 'a3-field ltr')
    var iUser = el('input')
    iUser.placeholder = 'نام کاربری'
    f1.appendChild(iUser)
    w.appendChild(f1)

    var ta = el('textarea', 'a3-words')
    ta.placeholder = '۱۲ کلمه، با فاصله از هم'
    w.appendChild(ta)

    var f2 = el('div', 'a3-field')
    var iPass = el('input')
    iPass.type = 'password'
    iPass.placeholder = 'رمز عبور تازه'
    f2.appendChild(iPass)
    w.appendChild(f2)

    var go = el('button', 'a3-btn', 'بازیابی و ورود')
    go.type = 'button'
    w.appendChild(go)

    var back = el('button', 'a3-link mut', 'بازگشت به ورود')
    back.type = 'button'
    w.appendChild(back)

    tap(go, function () {
      rErr.style.display = 'none'
      var words = String(ta.value || '').trim().split(/\s+/)
      var clean = []
      for (var i = 0; i < words.length; i++) if (words[i]) clean.push(words[i])
      if (!iUser.value.trim()) { rErr.textContent = 'نام کاربری را وارد کنید'; rErr.style.display = 'block'; return }
      if (clean.length < 12) { rErr.textContent = 'باید دقیقاً ۱۲ کلمه باشد'; rErr.style.display = 'block'; return }
      if (!iPass.value) { rErr.textContent = 'رمز تازه را وارد کنید'; rErr.style.display = 'block'; return }
      go.disabled = true
      go.innerHTML = '<span class="a3-spin"></span>'
      post('recover', {
        username: iUser.value.trim().replace(/^@/, ''),
        phrase: clean.join(' '),
        newPassword: iPass.value,
        password: iPass.value
      }, function (err, d) {
        if (err || !d || !d.token) {
          go.disabled = false
          go.textContent = 'بازیابی و ورود'
          rErr.textContent = err ? err.message : 'بازیابی ناموفق بود'
          rErr.style.display = 'block'
          return
        }
        try { localStorage.setItem('token', d.token) } catch (e) {}
        setTimeout(function () { location.reload() }, 200)
      })
    })

    tap(back, function () { render(mainView()) })
    return w
  }


  function serverView () {
    var w = el('div', 'a3-wrap')
    var logo = el('div', 'a3-logo')
    logo.innerHTML = LOGO
    w.appendChild(logo)
    w.appendChild(el('h1', 'a3-title', 'آدرس سرور'))
    w.appendChild(el('p', 'a3-sub', 'اگر روی شبکهٔ محلی هستید آدرس سرور خانگی را وارد کنید؛ برای نسخهٔ اینترنتی خالی بگذارید'))

    var f = el('div', 'a3-field ltr')
    var i = el('input')
    i.placeholder = 'http://192.168.1.10:3000'
    i.value = base()
    f.appendChild(i)
    w.appendChild(f)

    var save = el('button', 'a3-btn', 'ذخیره')
    save.type = 'button'
    w.appendChild(save)

    var back = el('button', 'a3-link mut', 'بازگشت')
    back.type = 'button'
    w.appendChild(back)

    tap(save, function () { setBase(i.value); location.reload() })
    tap(back, function () { render(mainView()) })
    return w
  }


  function mainView () {
    var w = el('div', 'a3-wrap')

    var logo = el('div', 'a3-logo')
    logo.innerHTML = LOGO
    w.appendChild(logo)

    w.appendChild(el('h1', 'a3-title', 'پیام‌رسان'))
    w.appendChild(el('p', 'a3-sub', 'بدون شماره، بدون ایمیل — فقط یک نام کاربری'))

    var seg1 = el('div', 'a3-seg')
    seg.login = el('button', 'on', 'ورود')
    seg.register = el('button', '', 'ثبت‌نام')
    seg.login.type = 'button'
    seg.register.type = 'button'
    seg1.appendChild(seg.login)
    seg1.appendChild(seg.register)
    w.appendChild(seg1)

    errBox = el('div', 'a3-err')
    w.appendChild(errBox)

    var fd = el('div', 'a3-field')
    uDisplay = el('input')
    uDisplay.placeholder = 'نام نمایشی (مثلاً امیررضا)'
    uDisplay.setAttribute('autocomplete', 'name')
    fd.appendChild(uDisplay)
    fd.style.display = 'none'
    w.appendChild(fd)

    var fu = el('div', 'a3-field ltr')
    uName = el('input')
    uName.placeholder = 'username'
    uName.setAttribute('autocomplete', 'username')
    uName.setAttribute('autocapitalize', 'none')
    uName.setAttribute('spellcheck', 'false')
    fu.appendChild(uName)
    w.appendChild(fu)

    var fp = el('div', 'a3-field')
    uPass = el('input')
    uPass.type = 'password'
    uPass.placeholder = 'رمز عبور'
    uPass.setAttribute('autocomplete', 'current-password')
    fp.appendChild(uPass)
    w.appendChild(fp)

    submitBtn = el('button', 'a3-btn', 'ورود')
    submitBtn.type = 'button'
    w.appendChild(submitBtn)

    var rec = el('button', 'a3-link', 'بازیابی حساب با ۱۲ کلمه')
    rec.type = 'button'
    w.appendChild(rec)

    /* v14.0.88: an encrypted backup can be chosen before signing in */
    var bkp = el('button', 'a3-link', 'بازگردانی از پشتیبان رمزدار')
    bkp.type = 'button'
    w.appendChild(bkp)

    var srv = el('button', 'a3-link mut', 'تغییر آدرس سرور')
    srv.type = 'button'
    w.appendChild(srv)

    var foot = el('div', 'a3-foot', 'v' + VERSION + ' · touch 0')
    foot.id = 'a3-foot'
    w.appendChild(foot)

    tap(seg.login, function () { setMode('login') })
    tap(seg.register, function () { setMode('register') })
    tap(submitBtn, submit)
    tap(rec, function () { render(recoverView()) })
    tap(bkp, function () { if (W.V88 && typeof W.V88.restoreFromFile === 'function') W.V88.restoreFromFile(true) })
    tap(srv, function () { render(serverView()) })

    uPass.onkeydown = function (e) { if (e.keyCode === 13) submit() }
    uName.onkeydown = function (e) { if (e.keyCode === 13) uPass.focus() }

    return w
  }

  function render (view) {
    while (root.firstChild) root.removeChild(root.firstChild)
    root.appendChild(view)
  }

  /* ---------- Boot ---------- */

  function boot () {
    if (D.getElementById('a3')) return
    var st = el('style')
    st.id = 'a3-css'
    st.appendChild(D.createTextNode(CSS))
    ;(D.head || D.documentElement).appendChild(st)

    root = el('div')
    root.id = 'a3'
    D.body.appendChild(root)
    render(mainView())

    if (D.addEventListener) {
      D.addEventListener('touchstart', function () {
        touchCount++
        var f = D.getElementById('a3-foot')
        if (f) f.textContent = 'v' + VERSION + ' · touch ' + touchCount
      }, true)
    }

    W.onerror = function (msg, src, line) {
      var b = D.getElementById('a3-jserr')
      if (!b) {
        b = el('div')
        b.id = 'a3-jserr'
        b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483646;background:rgba(120,20,20,.94);' +
          'color:#ffd9d9;font:11px/1.6 monospace;padding:9px;border-radius:9px;direction:ltr;max-height:32vh;overflow:auto'
        D.body.appendChild(b)
      }
      b.textContent = (String(msg) + ' @ ' + String(src).split('/').pop() + ':' + line + '\n' + b.textContent).slice(0, 700)
      return false
    }
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()

  W.__auth3 = { reset: function () { try { localStorage.removeItem('token') } catch (e) {} location.reload() } }
})()
