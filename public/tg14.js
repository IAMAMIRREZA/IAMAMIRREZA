/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window
  var LS = W.localStorage
  function $ (id) { return D.getElementById(id) }
  function icon (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 20) : '' }
  function toast (t) { if (typeof W.toast === 'function') W.toast(t) }
  function modal (t, b, o) { return W.TG11 && W.TG11.modal ? W.TG11.modal(t, b, o) : null }

  var FONT_KEY = 'appFont.v14'
  var FS_KEY = 'appFontSize.v14'
  var DENSE_KEY = 'denseList.v14'

  var BUNDLED = "'Vazirmatn', 'Segoe UI', Tahoma, sans-serif"
  var SYSTEM = "'Segoe UI', Tahoma, 'Iranian Sans', sans-serif"

  function applyFont () {
    var v = LS.getItem(FONT_KEY) || 'bundled'
    D.documentElement.style.setProperty('--font-ui', v === 'system' ? SYSTEM : BUNDLED)
  }

  function applyFontSize () {
    var v = Number(LS.getItem(FS_KEY) || 100)
    D.body.style.fontSize = v === 100 ? '' : v + '%'
  }

  function applyDense () {
    D.body.classList.toggle('dense-list', LS.getItem(DENSE_KEY) === '1')
  }

  function chatStats () {
    var S = W.S
    if (!S || !S.current) { toast('اول یک گفتگو باز کنید'); return }
    W.api('messages?chatId=' + encodeURIComponent(S.current) + '&limit=200').then(function (r) {
      var msgs = (r && r.messages) || []
      if (!msgs.length) { toast('این گفتگو پیامی ندارد'); return }
      var byUser = {}
      var media = 0
      var chars = 0
      msgs.forEach(function (m) {
        byUser[m.from] = (byUser[m.from] || 0) + 1
        if (m.media) media++
        chars += (m.text || '').length
      })
      function nameOf (id) {
        var u = (S.users || []).filter(function (x) { return x.id === id })[0]
        return (u && (u.name || u.username)) || 'کاربر'
      }
      var rows = Object.keys(byUser).sort(function (a, b) { return byUser[b] - byUser[a] })
        .slice(0, 8).map(function (id) { return [nameOf(id), byUser[id]] })

      modal('آمار گفتگو', function (body) {
        var g = D.createElement('div')
        g.className = 'stat-grid'
        function add (k, v) {
          var a = D.createElement('div'); a.className = 'stat-k'; a.textContent = k
          var b = D.createElement('div'); b.className = 'stat-v'; b.textContent = v
          g.appendChild(a); g.appendChild(b)
        }
        add('پیام‌های بررسی‌شده', msgs.length)
        add('پیام رسانه‌ای', media)
        add('مجموع نویسه‌ها', chars)
        add('میانگین طول پیام', Math.round(chars / msgs.length))
        body.appendChild(g)

        var h = D.createElement('div')
        h.className = 'sec-shead'
        h.textContent = 'فعال‌ترین افراد'
        body.appendChild(h)

        var max = rows[0][1] || 1
        rows.forEach(function (p) {
          var w = D.createElement('div'); w.className = 'stat-row'
          var nm = D.createElement('div'); nm.className = 'stat-name'; nm.textContent = p[0]
          var barw = D.createElement('div'); barw.className = 'stat-bar'
          var fill = D.createElement('span')
          fill.style.width = Math.max(4, Math.round((p[1] / max) * 100)) + '%'
          barw.appendChild(fill)
          var cn = D.createElement('div'); cn.className = 'stat-c'; cn.textContent = p[1]
          w.appendChild(nm); w.appendChild(barw); w.appendChild(cn)
          body.appendChild(w)
        })
      })
    }).catch(function (e) { toast((e && e.message) || 'آمار گرفته نشد') })
  }

  function clearCache () {
    var done = function () {
      toast('حافظهٔ نهان پاک شد — در حال بارگذاری دوباره')
      setTimeout(function () { location.reload() }, 900)
    }
    try {
      if (W.caches && W.caches.keys) {
        W.caches.keys().then(function (ks) {
          return Promise.all(ks.map(function (k) { return W.caches.delete(k) }))
        }).then(done).catch(done)
      } else done()
    } catch (e) { done() }
  }

  function tt (s) {
    try { return (W.I18N && W.I18N.t) ? W.I18N.t(s) : s } catch (e) { return s }
  }
  function pct (n) {
    try {
      var en = W.I18N && W.I18N.lang() === 'en'
      return (en ? 'now ' : 'اکنون ') + (W.faNum ? W.faNum(n) : n) + (W.pctSign ? W.pctSign() : '%')
    } catch (e) { return String(n) + '%' }
  }

  function row (cls, ic, title, sub) {
    var r = D.createElement('div')
    r.className = 'set-row ' + cls
    r.innerHTML = '<span class="sr-icon">' + icon(ic, 20) + '</span>' +
      '<span class="sr-main"><span class="sr-title">' + tt(title) + '</span>' +
      '<span class="sr-sub">' + tt(sub) + '</span></span>' +
      '<span class="sr-end"></span>'
    return r
  }

  function injectSettings () {
    var s = $('settings')
    if (!s || s.classList.contains('hidden')) return
    var bodyEl = D.getElementById('settings-body')
    var target = bodyEl && bodyEl.querySelector('.set-ext-look')
    if (!target) return

    if (!bodyEl.querySelector('.font-row')) {
      var curF = LS.getItem(FONT_KEY) || 'bundled'
      var rf = row('font-row', 'pencil', 'فونت برنامه',
        curF === 'system' ? 'فونت سیستم' : 'فونت فارسی همراه برنامه')
      var swf = D.createElement('span')
      swf.className = 'sw-mini' + (curF === 'bundled' ? ' on' : '')
      rf.querySelector('.sr-end').appendChild(swf)
      rf.onclick = function () {
        var now = (LS.getItem(FONT_KEY) || 'bundled') === 'bundled' ? 'system' : 'bundled'
        LS.setItem(FONT_KEY, now)
        applyFont()
        swf.classList.toggle('on', now === 'bundled')
        var sub = rf.querySelector('.sr-sub')
        if (sub) sub.textContent = now === 'system' ? 'فونت سیستم' : 'فونت فارسی همراه برنامه'
      }
      target.appendChild(rf)
    }

    if (!bodyEl.querySelector('.appfs-row')) {
      var curS = Number(LS.getItem(FS_KEY) || 100)
      var rs = row('appfs-row', 'search', 'اندازهٔ متن برنامه', pct(curS))
      var sl = D.createElement('input')
      sl.type = 'range'; sl.min = '85'; sl.max = '135'; sl.step = '5'
      sl.value = String(curS)
      sl.className = 'e-size-slider'
      sl.onclick = function (e) { e.stopPropagation() }
      sl.oninput = function () {
        LS.setItem(FS_KEY, sl.value)
        applyFontSize()
        var sub = rs.querySelector('.sr-sub')
        if (sub) sub.textContent = pct(sl.value)
      }
      rs.querySelector('.sr-end').appendChild(sl)
      target.appendChild(rs)
    }

    if (!bodyEl.querySelector('.dense-row')) {
      var onD = LS.getItem(DENSE_KEY) === '1'
      var rd = row('dense-row', 'menu', 'فهرست فشرده', 'گفتگوهای بیشتر در یک صفحه')
      var swd = D.createElement('span')
      swd.className = 'sw-mini' + (onD ? ' on' : '')
      rd.querySelector('.sr-end').appendChild(swd)
      rd.onclick = function () {
        var now = LS.getItem(DENSE_KEY) !== '1'
        LS.setItem(DENSE_KEY, now ? '1' : '0')
        applyDense()
        swd.classList.toggle('on', now)
      }
      target.appendChild(rd)
    }

    if (!bodyEl.querySelector('.stats-row')) {
      var rst = row('stats-row', 'info', 'آمار گفتگوی باز', 'تعداد پیام‌ها و فعال‌ترین افراد')
      rst.onclick = chatStats
      target.appendChild(rst)
    }

    if (!bodyEl.querySelector('.cache-row')) {
      var rc = row('cache-row', 'trash', 'پاک‌سازی حافظهٔ نهان', 'رفع مشکل نمایش پس از به‌روزرسانی')
      rc.onclick = clearCache
      target.appendChild(rc)
    }
  }

  function boot () {
    applyFont()
    applyFontSize()
    applyDense()
    injectSettings()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 650) })
  else setTimeout(boot, 650)
  setInterval(injectSettings, 2500)

  W.TG14 = { applyFont: applyFont, applyFontSize: applyFontSize, applyDense: applyDense, chatStats: chatStats, clearCache: clearCache }
})()
