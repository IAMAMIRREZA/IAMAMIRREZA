/*
 * ==========================================================
 * ==========================================================
 */
(function () {
  'use strict'

  const D = document
  const $ = (id) => D.getElementById(id)
  const has = (n) => typeof window[n] !== 'undefined' && window[n]
  const api = (...a) => has('api') ? window.api(...a) : Promise.reject(new Error('api آماده نیست'))
  const toast = (m) => { if (has('toast')) window.toast(m); else console.log(m) }
  const icon = (n, s) => has('icon') ? window.icon(n, s || 18) : ''
  const me = () => (window.S && window.S.me) || null
  const toFa = (n) => has('faNum') ? window.faNum(n) : String(n)
  const T = (s) => { try { return (window.I18N && window.I18N.t(s)) || s } catch (e) { return s } }
  const LS = window.localStorage

  /*
   * ============================================================
   * ============================================================
   */

  function findFolderBar () {
    return D.querySelector('.folder-bar') || D.querySelector('#folder-bar') ||
      D.querySelector('.folders') ||
      (D.querySelector('.folder-tab') ? D.querySelector('.folder-tab').parentElement : null)
  }

  function paintEdges (bar) {
    const wrap = bar.parentElement
    if (!wrap || !wrap.classList.contains('fold-scroll')) return
    const max = bar.scrollWidth - bar.clientWidth
    const x = Math.abs(bar.scrollLeft)
    wrap.classList.toggle('can-start', x > 4)
    wrap.classList.toggle('can-end', x < max - 4)
  }

  function initFolderScroll () {
    const bar = findFolderBar()
    if (!bar || bar.__tg10) return
    bar.__tg10 = true
    bar.classList.add('folder-bar')

    if (!bar.parentElement.classList.contains('fold-scroll')) {
      const wrap = D.createElement('div')
      wrap.className = 'fold-scroll'
      bar.parentElement.insertBefore(wrap, bar)
      wrap.appendChild(bar)
    }

    bar.addEventListener('wheel', (e) => {
      const max = bar.scrollWidth - bar.clientWidth
      if (max <= 2) return
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (!d) return
      e.preventDefault()
      bar.scrollLeft += d
      paintEdges(bar)
    }, { passive: false })

    let down = false, sx = 0, sl = 0, moved = false
    bar.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      down = true; moved = false; sx = e.clientX; sl = bar.scrollLeft
    })
    bar.addEventListener('pointermove', (e) => {
      if (!down) return
      const dx = e.clientX - sx
      if (Math.abs(dx) > 3) { moved = true; bar.scrollLeft = sl - dx; paintEdges(bar) }
    })
    const up = () => { down = false; setTimeout(() => { moved = false }, 0) }
    bar.addEventListener('pointerup', up)
    bar.addEventListener('pointerleave', up)
    bar.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation() } }, true)

    let edgeFrame = 0
    bar.addEventListener('scroll', () => {
      if (edgeFrame) return
      edgeFrame = requestAnimationFrame(() => { edgeFrame = 0; paintEdges(bar) })
    }, { passive: true })
    const act = bar.querySelector('.folder-tab.active')
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'center' })
    paintEdges(bar)
  }

  /*
   * ============================================================
   * ============================================================
   */

  const MINW = 240, MAXW = 620, DEFW = 390

  function sidebarEl () {
    return D.querySelector('.sidebar') || D.querySelector('#sidebar') ||
      (D.getElementById('chat-list') ? D.getElementById('chat-list').closest('aside,section,div') : null)
  }

  function applyWidth (w) {
    const el = sidebarEl()
    if (!el) return
    D.documentElement.style.setProperty('--pane-w', w + 'px')
    D.body.classList.add('pane-sized')
    el.style.setProperty('width', w + 'px', 'important')
    el.style.setProperty('flex', '0 0 ' + w + 'px', 'important')
    el.style.setProperty('max-width', 'none', 'important')
    el.style.setProperty('min-width', '0', 'important')
  }

  function initResizer () {
    if ($('pane-resizer')) return
    const el = sidebarEl()
    if (!el) return
    const host = el.parentElement
    if (!host) return
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative'

    const rz = D.createElement('div')
    rz.id = 'pane-resizer'
    rz.title = 'برای تغییر اندازه بکشید (دوبار کلیک = بازنشانی)'
    host.appendChild(rz)

    let w = parseInt(LS.getItem('paneW') || '', 10)
    if (!w || w < MINW || w > MAXW) w = el.getBoundingClientRect().width || DEFW
    applyWidth(w)

    let drag = false
    let curW = w
    const isRtl = () => {
      try {
        return getComputedStyle(D.documentElement).direction === 'rtl'
      } catch (e) { return true }
    }
    rz.addEventListener('pointerdown', (e) => {
      drag = true
      rz.setPointerCapture(e.pointerId)
      rz.classList.add('dragging')
      D.body.classList.add('resizing')
      e.preventDefault()
    })
    rz.addEventListener('pointermove', (e) => {
      if (!drag) return
      /* v14.0.88: measured from the list column itself, so the floating
         WebK layout (with its outer gap) resizes under the pointer too */
      const hostRect = (sidebarEl() || host).getBoundingClientRect()
      let nw = isRtl() ? (hostRect.right - e.clientX) : (e.clientX - hostRect.left)
      nw = Math.max(MINW, Math.min(MAXW, Math.round(nw)))
      curW = nw
      applyWidth(nw)
    })
    const end = (e) => {
      if (!drag) return
      drag = false
      rz.classList.remove('dragging')
      D.body.classList.remove('resizing')
      try { rz.releasePointerCapture(e.pointerId) } catch (_) {}
      LS.setItem('paneW', String(curW))
    }
    rz.addEventListener('pointerup', end)
    rz.addEventListener('pointercancel', end)
    rz.addEventListener('dblclick', () => {
      curW = DEFW
      applyWidth(DEFW)
      LS.setItem('paneW', String(DEFW))
    })

    function clearWidth () {
      const s = sidebarEl()
      if (s) { s.style.width = ''; s.style.flex = ''; s.style.maxWidth = '' }
      D.body.classList.remove('pane-sized')
      D.documentElement.style.removeProperty('--pane-w')
    }
    function syncWidth () {
      if (innerWidth < 900) { clearWidth(); return }
      let saved = parseInt(LS.getItem('paneW') || '', 10)
      if (!saved || saved < MINW || saved > MAXW) saved = DEFW
      curW = Math.min(saved, Math.max(MINW, innerWidth - 380))
      applyWidth(curW)
    }
    let rafId = 0
    window.addEventListener('resize', () => {
      if (rafId) return
      rafId = requestAnimationFrame(() => { rafId = 0; syncWidth() })
    })

    try {
      const main = $('main')
      if (main) {
        new MutationObserver(() => {
          if (innerWidth < 900) return
          const s = sidebarEl()
          if (s && s.style.width !== curW + 'px') applyWidth(curW)
        }).observe(main, { attributes: true, attributeFilter: ['class'] })
      }
    } catch (e) {}

    syncWidth()
  }

  /*
   * ============================================================
   * ============================================================
   */

  function thmSvg () {
    return '<svg class="thm-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round">' +
      '<defs><mask id="thmM"><rect width="24" height="24" fill="#fff"/>' +
      '<circle class="thm-mask" cx="18" cy="6" r="6.4" fill="#000"/></mask></defs>' +
      '<circle class="thm-core" cx="12" cy="12" r="5.2" mask="url(#thmM)" ' +
      'fill="currentColor" stroke="none"/>' +
      '<g class="thm-ray">' +
      '<path d="M12 1.6v2.2M12 20.2v2.2M22.4 12h-2.2M3.8 12H1.6"/>' +
      '<path d="M19.4 4.6l-1.6 1.6M6.2 17.8l-1.6 1.6M19.4 19.4l-1.6-1.6M6.2 6.2L4.6 4.6"/>' +
      '</g></svg>'
  }

  function flash (x, y) {
    if (D.body.classList.contains('no-anim')) return
    const f = D.createElement('div')
    f.className = 'thm-flash'
    f.style.setProperty('--fx', x + 'px')
    f.style.setProperty('--fy', y + 'px')
    D.body.appendChild(f)
    requestAnimationFrame(() => f.classList.add('go'))
    setTimeout(() => f.remove(), 700)
  }

  function initThemeToggle () {
    const cands = Array.from(D.querySelectorAll('[data-theme-toggle], #theme-btn, .theme-toggle'))
    for (const b of cands) {
      if (b.__tg10) continue
      b.__tg10 = true
      b.classList.add('thm-toggle')
      b.innerHTML = thmSvg()
      b.addEventListener('click', (e) => flash(e.clientX, e.clientY))
    }
  }

  function watchTheme () {
    let last = D.body.classList.contains('light')
    new MutationObserver(() => {
      const now = D.body.classList.contains('light')
      if (now !== last) {
        last = now
        flash(innerWidth - 60, 80)
      }
    }).observe(D.body, { attributes: true, attributeFilter: ['class'] })
  }

  function themeRow () {
    const rows = D.querySelectorAll('.set-row')
    for (const r of rows) {
      const t = (r.textContent || '')
      if (/حالت شب|پوسته|تیره|روشن/.test(t) && !r.__thm) {
        r.__thm = true
        const ic = r.querySelector('.sr-icon')
        if (ic) { ic.classList.add('thm-toggle'); ic.innerHTML = thmSvg() }
        r.addEventListener('click', (e) => flash(e.clientX, e.clientY))
      }
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initMsgAnim () {
    const box = $('messages')
    if (!box || box.__tg10anim) return
    box.__tg10anim = true
    // entrance animation is owned by app.js (.msg-enter) - this observer
    // used to tag EVERY re-inserted node with .fresh, so the whole thread
    // popped and faded on each send. Disabled on purpose.
    if (true) return
    new MutationObserver((muts) => {
      if (D.body.classList.contains('no-anim')) return
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1 || !n.classList || !n.classList.contains('msg')) continue
          n.classList.add('fresh')
          setTimeout(() => n.classList.remove('fresh'), 420)
        }
      }
    }).observe(box, { childList: true })
  }

  /*
   * ============================================================
   * ============================================================
   */

  const EMOJI_KEY = 'emojiStyle'

  function applyEmojiStyle () {
    const v = LS.getItem(EMOJI_KEY) || 'apple'
    D.body.classList.toggle('emoji-apple', v === 'apple')
  }

  function setEmojiStyle (v) {
    LS.setItem(EMOJI_KEY, v)
    applyEmojiStyle()
    try { if (window.EMOJIIMG) window.EMOJIIMG.setStyle(v) } catch (e) {}
    toast(v === 'apple' ? 'ایموجی‌ها به سبک اپل نمایش داده می‌شوند' : 'ایموجی‌ها به سبک سیستم نمایش داده می‌شوند')
  }

  /*
   * ============================================================
   * ============================================================
   */

  function modal (title, build, opt) {
    opt = opt || {}
    const back = D.createElement('div')
    back.className = 'sec-back'
    const box = D.createElement('div')
    box.className = 'sec-modal' + (opt.wide ? ' wide' : '')
    const head = D.createElement('div')
    head.className = 'sec-head'
    const h = D.createElement('div'); h.className = 'sec-title'; h.textContent = T(title)
    const x = D.createElement('button'); x.className = 'sec-x'; x.type = 'button'
    x.innerHTML = icon('close', 18)
    head.append(h, x)
    const body = D.createElement('div')
    body.className = 'sec-body'
    box.append(head, body)
    back.appendChild(box)
    D.body.appendChild(back)
    requestAnimationFrame(() => back.classList.add('on'))
    const close = () => { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
    x.onclick = close
    back.onclick = (e) => { if (e.target === back) close() }
    build(body, close)
    return { close, body }
  }

  function head (t) { const e = D.createElement('div'); e.className = 'sec-shead'; e.textContent = t; return e }
  function note (t, k) { const e = D.createElement('div'); e.className = 'sec-note' + (k ? ' ' + k : ''); e.textContent = T(t); return e }
  function btn (t, k, fn) {
    const b = D.createElement('button'); b.type = 'button'
    b.className = 'sec-btn' + (k ? ' ' + k : ''); b.textContent = T(t); b.onclick = fn
    return b
  }

  /*
   * ============================================================
   * ============================================================
   */

  function askModal (title, fields, opt) {
    opt = opt || {}
    return new Promise((resolve) => {
      let done = false
      const m = modal(title, (body, close) => {
        if (opt.note) body.appendChild(note(opt.note, opt.noteKind || ''))
        const inputs = []
        for (const f of fields) {
          const lab = D.createElement('label')
          lab.className = 'adm-field'
          const sp = D.createElement('span'); sp.className = 'adm-flabel'; sp.textContent = f.label
          let inp
          if (f.type === 'textarea') { inp = D.createElement('textarea'); inp.rows = f.rows || 3 }
          else { inp = D.createElement('input'); inp.type = f.type || 'text' }
          inp.className = 'adm-search'
          if (f.placeholder) inp.placeholder = f.placeholder
          if (f.value != null) inp.value = f.value
          lab.append(sp, inp)
          body.appendChild(lab)
          inputs.push([f.key, inp])
        }
        const acts = D.createElement('div')
        acts.className = 'sec-acts'
        const finish = (val) => { if (done) return; done = true; resolve(val); close() }
        acts.append(
          btn(opt.cancel || 'انصراف', 'ghost', () => finish(null)),
          btn(opt.ok || 'تأیید', opt.danger ? 'danger' : '', () => {
            const out = {}
            for (const [k, inp] of inputs) out[k] = inp.value.trim()
            finish(out)
          })
        )
        body.appendChild(acts)
        const first = inputs[0] && inputs[0][1]
        if (first) setTimeout(() => { try { first.focus() } catch (e) {} }, 80)
      }, opt.modalOpt)
      const watch = setInterval(() => {
        if (!D.body.contains(m.body)) { clearInterval(watch); if (!done) { done = true; resolve(null) } }
      }, 300)
    })
  }

  function confirmModal (title, text, opt) {
    opt = opt || {}
    return new Promise((resolve) => {
      let done = false
      const m = modal(title, (body, close) => {
        body.appendChild(note(text, opt.kind || 'err'))
        const acts = D.createElement('div')
        acts.className = 'sec-acts'
        const finish = (v) => { if (done) return; done = true; resolve(v); close() }
        acts.append(
          btn(opt.cancel || 'انصراف', 'ghost', () => finish(false)),
          btn(opt.ok || 'بله', opt.danger === false ? '' : 'danger', () => finish(true))
        )
        body.appendChild(acts)
      })
      const watch = setInterval(() => {
        if (!D.body.contains(m.body)) { clearInterval(watch); if (!done) { done = true; resolve(false) } }
      }, 300)
    })
  }

  /*
   * ============================================================
   * ============================================================
   */

  const REASONS = [
    ['spam', 'هرزنامه و تبلیغات'],
    ['violence', 'خشونت'],
    ['porn', 'محتوای غیراخلاقی'],
    ['child', 'آزار کودکان'],
    ['fake', 'حساب جعلی'],
    ['illegal', 'محتوای غیرقانونی'],
    ['other', 'مورد دیگر']
  ]

  function reportModal (m) {
    const chatId = (window.S && (window.S.active || window.S.current)) || null
    if (!chatId) { toast('ابتدا یک گفتگو باز کنید'); return }
    modal('گزارش پیام', (body, close) => {
      body.appendChild(note('دلیل گزارش را انتخاب کنید. گزارش شما برای مدیر ارسال می‌شود.'))
      let pick = 'spam'
      const wrap = D.createElement('div')
      wrap.className = 'adm-tabs'
      for (const [k, fa] of REASONS) {
        const b = D.createElement('button')
        b.type = 'button'
        b.className = 'adm-tab' + (k === pick ? ' on' : '')
        b.textContent = fa
        b.onclick = () => {
          pick = k
          wrap.querySelectorAll('.adm-tab').forEach(z => z.classList.remove('on'))
          b.classList.add('on')
        }
        wrap.appendChild(b)
      }
      body.appendChild(wrap)
      const ta = D.createElement('textarea')
      ta.className = 'adm-search'
      ta.rows = 3
      ta.placeholder = 'توضیح بیشتر (اختیاری)'
      body.appendChild(ta)
      const acts = D.createElement('div')
      acts.className = 'sec-acts'
      acts.append(
        btn('انصراف', 'ghost', close),
        btn('ارسال گزارش', 'danger', async () => {
          try {
            const r = await api('report', { chatId, seq: m.seq, reason: pick, note: ta.value.trim() })
            toast(r && r.duplicate ? 'این پیام را قبلاً گزارش کرده‌اید' : 'گزارش ثبت شد؛ سپاسگزاریم')
            close()
          } catch (e) { toast(e.message) }
        })
      )
      body.appendChild(acts)
    })
  }

  /*
   * ============================================================
   * ============================================================
   */

  function isSuper () {
    const u = me()
    return !!(u && (u.superAdmin || u.isSuperAdmin))
  }

  function initial (n) { return (n || '?').trim().charAt(0) }

  function fmtDate (ts) {
    if (!ts) return '—'
    try {
      return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ts))
    } catch (e) { return toFa(new Date(ts).toLocaleString()) }
  }

  function relTime (ts) {
    if (!ts) return 'هرگز'
    const d = Date.now() - ts
    if (d < 70000) return 'آنلاین'
    if (d < 3600000) return toFa(Math.round(d / 60000)) + ' دقیقه پیش'
    if (d < 86400000) return toFa(Math.round(d / 3600000)) + ' ساعت پیش'
    if (d < 2592000000) return toFa(Math.round(d / 86400000)) + ' روز پیش'
    return fmtDate(ts)
  }

  function agoTime (ts) {
    if (!ts) return '—'
    const d = Date.now() - ts
    if (d < 60000) return 'همین حالا'
    return relTime(ts)
  }

  async function adminPanel () {
    if (!isSuper()) { toast('فقط سوپرادمین به این بخش دسترسی دارد'); return }
    modal('پنل مدیریت', (body) => {
      let tab = 'stats'
      const tabs = D.createElement('div')
      tabs.className = 'adm-tabs'
      const pane = D.createElement('div')
      const defs = [['stats', 'آمار'], ['users', 'کاربران'], ['chats', 'گفتگوها'], ['reports', 'گزارش‌ها'], ['tools', 'ابزارها']]
      for (const [k, fa] of defs) {
        const b = D.createElement('button')
        b.type = 'button'
        b.className = 'adm-tab' + (k === tab ? ' on' : '')
        b.textContent = T(fa)
        b.onclick = () => {
          const previous = tabs.querySelector('.adm-tab.on')
          const from = previous && previous.getBoundingClientRect()
          tab = k
          tabs.querySelectorAll('.adm-tab').forEach(z => z.classList.remove('on'))
          b.classList.add('on')
          if (from && window.morphTabSelection) window.morphTabSelection(tabs, from, b)
          draw()
        }
        tabs.appendChild(b)
      }
      const rf = D.createElement('button')
      rf.type = 'button'
      rf.className = 'adm-tab adm-refresh'
      rf.title = 'بازخوانی'
      rf.innerHTML = icon('resize', 15) || '⟳'
      rf.onclick = () => draw()
      tabs.appendChild(rf)
      body.append(tabs, pane)

      async function draw () {
        pane.innerHTML = '<div class="load-spin"><i></i></div>'
        try {
          if (tab === 'stats') await drawStats(pane)
          else if (tab === 'users') await drawUsers(pane)
          else if (tab === 'chats') await drawChats(pane)
          else if (tab === 'tools') await drawTools(pane)
          else await drawReports(pane)
        } catch (e) {
          pane.innerHTML = ''
          pane.appendChild(note(e.message || 'خطا در بارگذاری', 'err'))
        }
      }
      draw()
    }, { wide: true })
  }

  async function drawStats (pane) {
    const s = await api('admin/stats')
    pane.innerHTML = ''
    const grid = D.createElement('div')
    grid.className = 'adm-stats'
    const items = [
      [s.users, 'کاربر'], [s.online, 'آنلاین'], [s.banned, 'مسدود'], [s.admins, 'مدیر'],
      [s.chats, 'گفتگو'], [s.groups, 'گروه'], [s.channels, 'کانال'], [s.privates, 'خصوصی'],
      [s.messages, 'پیام'], [s.msgToday, 'پیام امروز'], [s.media, 'رسانه'],
      [s.today, 'کاربر جدید امروز'], [s.reports, 'گزارش باز'], [s.reportsAll, 'کل گزارش‌ها']
    ]
    if (s.uptime) items.push([Math.round(s.uptime / 60), 'دقیقه فعال'])
    if (s.memoryMb) items.push([s.memoryMb, 'مگابایت حافظه'])
    for (const [v, l] of items) {
      if (v == null) continue
      const c = D.createElement('div'); c.className = 'adm-stat'
      const a = D.createElement('div'); a.className = 'adm-sv'; a.textContent = toFa(v)
      const b = D.createElement('div'); b.className = 'adm-sl'; b.textContent = l
      c.append(a, b); grid.appendChild(c)
    }
    pane.appendChild(grid)
    pane.appendChild(note('آمار زنده از سرور' + (s.runtime ? ' (' + s.runtime + (s.version ? ' · ' + s.version : '') + ')' : '') + ' خوانده می‌شود و روی همهٔ دستگاه‌ها یکسان است.'))
  }

  async function drawUsers (pane) {
    pane.innerHTML = ''
    const s = D.createElement('input')
    s.className = 'adm-search'
    s.placeholder = 'جستجوی کاربر با نام، شناسه یا آی‌دی'
    const bar = D.createElement('div')
    bar.className = 'adm-filters'
    const list = D.createElement('div')
    list.className = 'adm-list'
    pane.append(s, bar, list)

    let filter = 'all'
    let cache = []
    const filters = [['all', 'همه'], ['online', 'آنلاین'], ['admins', 'مدیران'], ['banned', 'مسدود'], ['new', 'تازه‌واردها']]
    for (const [k, fa] of filters) {
      const b = D.createElement('button')
      b.type = 'button'
      b.className = 'adm-chip' + (k === filter ? ' on' : '')
      b.textContent = fa
      b.onclick = () => {
        const previous = bar.querySelector('.adm-chip.on')
        const from = previous && previous.getBoundingClientRect()
        filter = k
        bar.querySelectorAll('.adm-chip').forEach(z => z.classList.remove('on'))
        b.classList.add('on')
        if (from && window.morphTabSelection) window.morphTabSelection(bar, from, b)
        paint()
      }
      bar.appendChild(b)
    }

    let t = null
    s.oninput = () => { clearTimeout(t); t = setTimeout(() => load(s.value.trim()), 260) }

    function paint () {
      const now = Date.now()
      const isOn = (u) => u.online != null ? !!u.online : !!(u.lastSeen && now - u.lastSeen < 70000)
      let rows = cache
      if (filter === 'online') rows = rows.filter(isOn)
      else if (filter === 'admins') rows = rows.filter(u => u.superAdmin || u.isAdmin)
      else if (filter === 'banned') rows = rows.filter(u => u.banned)
      else if (filter === 'new') rows = rows.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 40)
      list.innerHTML = ''
      const cnt = note('نمایش ' + toFa(rows.length) + ' کاربر از ' + toFa(cache.length) +
        ' · ' + toFa(cache.filter(isOn).length) + ' آنلاین')
      list.appendChild(cnt)
      if (!rows.length) { list.appendChild(note('کاربری یافت نشد')); return }
      const reload = () => load(s.value.trim())
      for (const u of rows) list.appendChild(userRow(u, reload))
    }

    async function load (q) {
      list.innerHTML = '<div class="load-spin"><i></i></div>'
      const r = await api('admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''))
      cache = r.users || []
      paint()
    }
    await load('')
  }

  async function drawChats (pane) {
    pane.innerHTML = ''
    const s = D.createElement('input')
    s.className = 'adm-search'
    s.placeholder = 'جستجوی گفتگو با عنوان یا آی‌دی'
    const list = D.createElement('div')
    list.className = 'adm-list'
    pane.append(s, list)
    let t = null
    s.oninput = () => { clearTimeout(t); t = setTimeout(() => load(s.value.trim()), 260) }

    const KIND = { group: 'گروه', channel: 'کانال', private: 'خصوصی', saved: 'ذخیره‌شده' }

    async function load (q) {
      list.innerHTML = '<div class="load-spin"><i></i></div>'
      let r
      try { r = await api('admin/chats' + (q ? '?q=' + encodeURIComponent(q) : '')) } catch (e) {
        list.innerHTML = ''
        list.appendChild(note(e.message || 'این سرور فهرست گفتگوها را پشتیبانی نمی‌کند', 'err'))
        return
      }
      list.innerHTML = ''
      const rows = r.chats || []
      if (!rows.length) { list.appendChild(note('گفتگویی یافت نشد')); return }
      for (const c of rows) {
        const row = D.createElement('div'); row.className = 'adm-row'
        const av = D.createElement('div'); av.className = 'adm-av'; av.textContent = initial(c.title || KIND[c.type] || '?')
        const main = D.createElement('div'); main.className = 'adm-main'
        const nm = D.createElement('div'); nm.className = 'adm-name'
        nm.appendChild(D.createTextNode(c.title || (KIND[c.type] || c.type) + ' ' + c.id))
        const tg = D.createElement('span'); tg.className = 'adm-badge'; tg.textContent = KIND[c.type] || c.type
        nm.appendChild(tg)
        if (c.isPublic) { const pb = D.createElement('span'); pb.className = 'adm-badge'; pb.textContent = 'عمومی'; nm.appendChild(pb) }
        const sub = D.createElement('div'); sub.className = 'adm-sub'
        sub.textContent = toFa(c.members || 0) + ' عضو · ' + toFa(c.lastSeq || 0) + ' پیام · ' + fmtDate(c.createdAt)
        main.append(nm, sub)
        const acts = D.createElement('div'); acts.className = 'adm-acts'
        if (typeof window.openChat === 'function') {
          const go = D.createElement('button')
          go.className = 'adm-btn'; go.type = 'button'; go.title = 'باز کردن گفتگو'
          go.innerHTML = icon('send', 17) || '↗'
          go.onclick = () => {
            try {
              window.openChat(c.id)
              const back = D.querySelector('.sec-back.on')
              if (back) { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
            } catch (e) { toast('باز کردن گفتگو ناموفق بود') }
          }
          acts.appendChild(go)
        }
        const dm = D.createElement('button')
        dm.className = 'adm-btn'; dm.type = 'button'; dm.title = 'حذف یک پیام با شمارهٔ آن'
        dm.innerHTML = icon('eraser', 17)
        dm.onclick = async () => {
          const r = await askModal('حذف پیام از ' + (c.title || c.id), [
            { key: 'seq', label: 'شمارهٔ پیام (۱ تا ' + toFa(c.lastSeq || 0) + ')', type: 'number', placeholder: String(c.lastSeq || 1) }
          ], { ok: 'حذف کن', danger: true, note: 'پیام برای همهٔ اعضا حذف می‌شود.' })
          if (!r) return
          const seq = Number(r.seq)
          if (!seq || seq < 1) { toast('شمارهٔ پیام درست نیست'); return }
          try { await api('admin/message/delete', { chatId: c.id, seq: seq }); toast('پیام حذف شد') } catch (e) { toast(e.message) }
        }
        acts.appendChild(dm)
        if (c.id !== 'public') {
          const del = D.createElement('button')
          del.className = 'adm-btn danger'; del.type = 'button'
          del.title = 'حذف کامل گفتگو'
          del.innerHTML = icon('trash', 17) || '×'
          del.onclick = async () => {
            const ok = await confirmModal('حذف گفتگو',
              'گفتگوی «' + (c.title || c.id) + '» با همهٔ پیام‌ها و اعضایش برای همیشه حذف می‌شود. این کار بازگشت‌پذیر نیست.',
              { ok: 'حذف کن' })
            if (!ok) return
            try { await api('admin/chat/delete', { chatId: c.id }); toast('گفتگو حذف شد'); load(s.value.trim()) } catch (e) { toast(e.message) }
          }
          acts.appendChild(del)
        }
        row.append(av, main, acts)
        list.appendChild(row)
      }
    }
    await load('')
  }

  async function drawTools (pane) {
    pane.innerHTML = ''
    pane.appendChild(head('پیام همگانی'))
    pane.appendChild(note('متن زیر به‌نام شما در کانال عمومی منتشر می‌شود و همهٔ کاربران آن را می‌بینند.'))
    const ta = D.createElement('textarea')
    ta.className = 'adm-search'; ta.rows = 4
    ta.placeholder = 'متن اعلان همگانی…'
    pane.appendChild(ta)
    const acts = D.createElement('div'); acts.className = 'sec-acts'
    acts.appendChild(btn('ارسال به همه', 'danger', async () => {
      const text = ta.value.trim()
      if (!text) { toast('متن خالی است'); return }
      const ok = await confirmModal('ارسال همگانی', 'این پیام برای همهٔ کاربران فرستاده می‌شود. مطمئن هستید؟', { ok: 'بفرست', danger: false, kind: '' })
      if (!ok) return
      try { await api('admin/broadcast', { text }); toast('پیام همگانی ارسال شد'); ta.value = '' } catch (e) { toast(e.message) }
    }))
    pane.appendChild(acts)

    pane.appendChild(head('نگهداری'))
    const acts2 = D.createElement('div'); acts2.className = 'sec-acts'
    acts2.appendChild(btn('برون‌بری فهرست کاربران (CSV)', 'ghost', async () => {
      try {
        const r = await api('admin/users')
        const rows = r.users || []
        if (!rows.length) { toast('کاربری برای برون‌بری نیست'); return }
        const cols = ['id', 'username', 'name', 'superAdmin', 'banned', 'banReason', 'chats', 'sessions', 'createdAt', 'lastSeen']
        const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'
        const csv = '﻿' + cols.join(',') + '\n' +
          rows.map(u => cols.map(k => esc(u[k])).join(',')).join('\n')
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
        const a = D.createElement('a')
        a.href = url
        a.download = 'users-' + new Date().toISOString().slice(0, 10) + '.csv'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        toast(toFa(rows.length) + ' کاربر برون‌بری شد')
      } catch (e) { toast(e.message) }
    }))
    acts2.appendChild(btn('بازسازی جداول دیتابیس', 'ghost', async () => {
      try {
        const r = await api('dbcheck')
        toast('بررسی انجام شد' + (r && r.steps ? ' — ' + toFa(r.steps.length) + ' مرحله' : ''))
      } catch (e) {
        toast(e.status === 404 ? 'این سرور به بازسازی جدول نیازی ندارد' : (e.message || 'خطا'))
      }
    }))
    acts2.appendChild(btn('پاک‌کردن کش برنامه', 'ghost', async () => {
      try {
        if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))) }
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
          const rs = await navigator.serviceWorker.getRegistrations()
          await Promise.all(rs.map(x => x.unregister().catch(() => {})))
        }
        toast('کش پاک شد؛ برنامه بازخوانی می‌شود')
        setTimeout(() => location.reload(), 600)
      } catch (e) { toast('پاک‌کردن کش ناموفق بود') }
    }))
    pane.appendChild(acts2)
  }

  function userRow (u, reload) {
    const row = D.createElement('div')
    row.className = 'adm-row' + (u.banned ? ' banned' : '')
    const av = D.createElement('div'); av.className = 'adm-av'
    if (u.avatar && window.abs) {
      const im = D.createElement('img')
      im.src = window.abs(u.avatar); im.alt = ''; im.loading = 'lazy'
      av.appendChild(im)
    } else av.textContent = initial(u.name)
    const main = D.createElement('div'); main.className = 'adm-main'
    const nm = D.createElement('div'); nm.className = 'adm-name'
    nm.appendChild(D.createTextNode(u.name))
    if (u.badge) { const bg = D.createElement('span'); bg.className = 'adm-user-badge'; bg.style.marginInlineStart = '6px'; bg.textContent = u.badge; nm.appendChild(bg) }
    if (u.superAdmin) { const t = D.createElement('span'); t.className = 'adm-badge'; t.textContent = 'سوپرادمین'; nm.appendChild(t) }
    if (u.banned) { const t = D.createElement('span'); t.className = 'adm-badge ban'; t.textContent = 'مسدود'; nm.appendChild(t) }
    if (u.isMe) { const t = D.createElement('span'); t.className = 'adm-badge'; t.textContent = 'شما'; nm.appendChild(t) }
    const sub = D.createElement('div'); sub.className = 'adm-sub'
    const seen = u.online ? 'آنلاین' : agoTime(u.lastSeen)
    const bits = [
      u.username ? '@' + u.username : 'بدون شناسه',
      seen,
      toFa(u.chats || 0) + ' گفتگو'
    ]
    if (u.sessions != null) bits.push(toFa(u.sessions) + ' دستگاه')
    bits.push('عضویت ' + fmtDate(u.createdAt))
    sub.textContent = bits.join(' · ')
    main.append(nm, sub)
    if (u.banned && u.banReason) {
      const br = D.createElement('div'); br.className = 'adm-sub ban-why'
      br.textContent = 'دلیل مسدودی: ' + u.banReason
      main.appendChild(br)
    }

    const acts = D.createElement('div'); acts.className = 'adm-acts'

    if (!u.isMe && typeof window.openUserChat === 'function') {
      const chat = D.createElement('button')
      chat.className = 'adm-btn'; chat.type = 'button'; chat.title = 'گفتگوی خصوصی'
      chat.innerHTML = icon('send', 17) || '↗'
      chat.onclick = () => {
        try {
          window.openUserChat({ id: u.id, username: u.username })
          const back = D.querySelector('.sec-back.on')
          if (back) { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
        } catch (e) { toast('باز کردن گفتگو ناموفق بود') }
      }
      acts.appendChild(chat)
    }

    const ed = D.createElement('button')
    ed.className = 'adm-btn'; ed.type = 'button'; ed.title = 'ویرایش کاربر'
    ed.innerHTML = icon('pencil', 17) || '✎'
    ed.onclick = async () => {
      const r = await askModal('ویرایش ' + u.name, [
        { key: 'name', label: 'نام نمایشی', value: u.name },
        { key: 'username', label: 'شناسه (بدون @)', value: u.username || '' },
        { key: 'about', label: 'دربارهٔ من', value: u.about || u.bio || '', type: 'textarea', rows: 2 },
        { key: 'pass', label: 'رمز تازه (خالی = بدون تغییر)', placeholder: 'دست‌کم ۴ نویسه' }
      ], { ok: 'ذخیره', note: 'تغییر رمز، کاربر را از همهٔ دستگاه‌ها خارج می‌کند.' })
      if (!r) return
      const payload = { userId: u.id, name: r.name, username: r.username, about: r.about }
      if (r.pass) payload.pass = r.pass
      try { await api('admin/edit', payload); toast('کاربر به‌روزرسانی شد'); reload() } catch (e) { toast(e.message) }
    }
    acts.appendChild(ed)

    const badgeBtn = D.createElement('button')
    badgeBtn.className = 'adm-btn'
    badgeBtn.type = 'button'
    badgeBtn.title = 'نشان طنز / ویژه کاربری'
    badgeBtn.textContent = u.badge || '🤡'
    badgeBtn.onclick = () => {
      const BADGES = ['🤡', '💩', '🗿', '👑', '🦄', '🚀', '🤖', '🍌', '🐸', '🍕', '🎩', '👻', '🏆', '💎', '🍿', '🍄', '🦥', '🦁', '⚡', '🕶️', '🔥', '❤️', '🎪', '🥒']
      modal('انتخاب نشان برای ' + u.name, (box, close) => {
        const wrap = D.createElement('div')
        wrap.style.display = 'grid'
        wrap.style.gridTemplateColumns = 'repeat(6, 1fr)'
        wrap.style.gap = '8px'
        wrap.style.padding = '12px 0'
        BADGES.forEach(em => {
          const btn = D.createElement('button')
          btn.type = 'button'
          btn.style.fontSize = '24px'
          btn.style.padding = '8px'
          btn.style.borderRadius = '10px'
          btn.style.background = 'var(--panel-2)'
          btn.textContent = em
          btn.onclick = async () => {
            close()
            try { await api('admin/badge', { userId: u.id, badge: em }); toast('نشان تنظیم شد'); reload() } catch (e) { toast(e.message) }
          }
          wrap.appendChild(btn)
        })
        const clr = D.createElement('button')
        clr.type = 'button'
        clr.className = 'btn danger'
        clr.style.marginTop = '12px'
        clr.textContent = 'حذف نشان کاربر'
        clr.onclick = async () => {
          close()
          try { await api('admin/badge', { userId: u.id, badge: '' }); toast('نشان حذف شد'); reload() } catch (e) { toast(e.message) }
        }
        box.append(wrap, clr)
      })
    }
    acts.appendChild(badgeBtn)

    if (!u.isMe) {
      const ban = D.createElement('button')
      ban.className = 'adm-btn' + (u.banned ? '' : ' danger')
      ban.type = 'button'
      ban.title = u.banned ? 'رفع مسدودی' : 'مسدود کردن'
      ban.innerHTML = icon(u.banned ? 'check' : 'ban', 17)
      ban.onclick = async () => {
        let reason = ''
        if (!u.banned) {
          const r = await askModal('مسدودسازی ' + u.name, [
            { key: 'reason', label: 'دلیل (اختیاری)', placeholder: 'مثلاً هرزنامه' }
          ], { ok: 'مسدود کن', danger: true, note: 'کاربر بی‌درنگ از همهٔ دستگاه‌ها خارج می‌شود و نمی‌تواند وارد شود.' })
          if (!r) return
          reason = r.reason || ''
        }
        try {
          await api('admin/ban', { userId: u.id, banned: !u.banned, reason })
          toast(u.banned ? 'رفع مسدودی شد' : 'کاربر مسدود شد و از همهٔ دستگاه‌ها خارج شد')
          reload()
        } catch (e) { toast(e.message) }
      }
      acts.appendChild(ban)

      const out = D.createElement('button')
      out.className = 'adm-btn'; out.type = 'button'
      out.title = 'خروج اجباری از همهٔ دستگاه‌ها'
      out.innerHTML = icon('logout', 17)
      out.onclick = async () => {
        const ok = await confirmModal('خروج اجباری', 'همهٔ نشست‌های «' + u.name + '» باطل می‌شود و باید دوباره وارد شود.', { ok: 'خارج کن', danger: false, kind: '' })
        if (!ok) return
        try { await api('admin/logout', { userId: u.id }); toast('از همهٔ دستگاه‌ها خارج شد'); reload() } catch (e) { toast(e.message) }
      }
      acts.appendChild(out)

      const pro = D.createElement('button')
      pro.className = 'adm-btn' + (u.superAdmin ? ' on' : ''); pro.type = 'button'
      pro.title = u.superAdmin ? 'سلب دسترسی مدیریت' : 'ارتقا به سوپرادمین'
      pro.innerHTML = icon('admin', 17)
      pro.onclick = async () => {
        if (!u.superAdmin) {
          const ok = await confirmModal('ارتقا به سوپرادمین',
            '«' + u.name + '» به همهٔ کاربران، گزارش‌ها و ابزارهای مدیریتی دسترسی کامل خواهد داشت.',
            { ok: 'ارتقا بده', danger: false, kind: '' })
          if (!ok) return
        }
        try {
          await api('admin/promote', { userId: u.id, superAdmin: !u.superAdmin })
          toast('دسترسی به‌روزرسانی شد'); reload()
        } catch (e) { toast(e.message) }
      }
      acts.appendChild(pro)

      if (!u.superAdmin) {
        const del = D.createElement('button')
        del.className = 'adm-btn danger'; del.type = 'button'
        del.title = 'حذف کامل حساب'
        del.innerHTML = icon('trash', 17) || '×'
        del.onclick = async () => {
          const r = await askModal('حذف حساب ' + u.name, [
            { key: 'sure', label: 'برای تأیید، شناسهٔ کاربر را بنویسید', placeholder: u.username || u.id }
          ], { ok: 'حذف کن', danger: true, note: 'حساب، عضویت‌ها، مخاطبین و گزارش‌های این کاربر برای همیشه حذف می‌شود. بازگشتی ندارد.', noteKind: 'err' })
          if (!r) return
          const want = (u.username || u.id).toLowerCase()
          if (r.sure.replace(/^@/, '').toLowerCase() !== want) { toast('تأیید مطابقت نداشت؛ حذف انجام نشد'); return }
          try { await api('admin/delete', { userId: u.id }); toast('حساب حذف شد'); reload() } catch (e) { toast(e.message) }
        }
        acts.appendChild(del)
      }
    }

    row.append(av, main, acts)
    return row
  }

  const REASON_FA = Object.fromEntries(REASONS)

  async function drawReports (pane) {
    pane.innerHTML = '<div class="load-spin"><i></i></div>'
    const r = await api('admin/reports')
    pane.innerHTML = ''
    const all = r.reports || []
    const open = all.filter(x => !x.resolved)

    let filter = 'open'
    const bar = D.createElement('div'); bar.className = 'adm-filters'
    const list = D.createElement('div'); list.className = 'adm-list'
    const en = window.I18N && window.I18N.lang() === 'en'
    const defs = [['open', (en ? 'Open' : 'باز') + ' (' + toFa(open.length) + ')'],
      ['all', (en ? 'All' : 'همه') + ' (' + toFa(all.length) + ')'],
      ['done', (en ? 'Resolved' : 'رسیدگی‌شده') + ' (' + toFa(all.length - open.length) + ')']]
    for (const [k, fa] of defs) {
      const b = D.createElement('button')
      b.type = 'button'
      b.className = 'adm-chip' + (k === filter ? ' on' : '')
      b.textContent = fa
      b.onclick = () => {
        const previous = bar.querySelector('.adm-chip.on')
        const from = previous && previous.getBoundingClientRect()
        filter = k
        bar.querySelectorAll('.adm-chip').forEach(z => z.classList.remove('on'))
        b.classList.add('on')
        if (from && window.morphTabSelection) window.morphTabSelection(bar, from, b)
        paint()
      }
      bar.appendChild(b)
    }
    pane.append(bar, list)
    const refresh = () => drawReports(pane)

    function paint () {
      list.innerHTML = ''
      const rows = filter === 'open' ? open : (filter === 'done' ? all.filter(x => x.resolved) : all)
      if (!rows.length) {
        list.appendChild(note(en ? (filter === 'open' ? 'No open reports' : 'No reports in this category') : (filter === 'open' ? 'گزارش بازی وجود ندارد' : 'گزارشی در این دسته نیست'),
          filter === 'open' ? 'ok' : ''))
        return
      }
      for (const rep of rows) list.appendChild(reportRow(rep, refresh))
    }
    paint()
  }

  function reportRow (rep, refresh) {
    const row = D.createElement('div')
    row.className = 'rep-row' + (rep.resolved ? ' done' : '')
    const top = D.createElement('div'); top.className = 'rep-top'
    const a = D.createElement('span'); a.className = 'rep-reason'
    const en = window.I18N && window.I18N.lang() === 'en'
    const reasonEn = {spam:'Spam and advertising', violence:'Violence', porn:'Sexual content', child:'Child abuse', fake:'Fake account', illegal:'Illegal content', other:'Other'}
    a.textContent = (en ? (reasonEn[rep.reason] || rep.reason || 'No reason') : (REASON_FA[rep.reason] || rep.reason || 'بدون دلیل')) + (rep.resolved ? (en ? ' (Resolved)' : ' (رسیدگی‌شده)') : '')
    const b = D.createElement('span'); b.style.color = 'var(--sub)'
    b.textContent = en && rep.at ? new Intl.DateTimeFormat('en-GB', {dateStyle:'medium', timeStyle:'short'}).format(new Date(rep.at)) : agoTime(rep.at)
    b.title = en && rep.at ? new Date(rep.at).toLocaleString('en-GB') : fmtDate(rep.at)
    top.append(a, b)
    const who = D.createElement('div'); who.className = 'adm-sub'
    who.textContent = (en ? 'Reporter: ' : 'گزارش‌دهنده: ') + (rep.byName || '?') + (en ? ' · Author: ' : ' · نویسنده: ') + (rep.authorName || '?') +
      ' · ' + (rep.chatTitle || rep.chatId || '?') + (en ? ' · Message ' : ' · پیام ') + toFa(rep.seq || 0)
    const tx = D.createElement('div'); tx.className = 'rep-text'
    tx.textContent = rep.text || (en ? '(No text)' : '(بدون متن)')
    row.append(top, who, tx)
    if (rep.note) {
      const n = D.createElement('div'); n.className = 'adm-sub'
      n.textContent = (en ? 'Reporter note: ' : 'توضیح گزارش‌دهنده: ') + rep.note
      row.appendChild(n)
    }
    const acts = D.createElement('div'); acts.className = 'sec-acts'
    if (!rep.resolved) {
      acts.appendChild(btn('رسیدگی شد', 'ghost', async () => {
        try { await api('admin/reports/resolve', { id: rep.id }); refresh() } catch (e) { toast(e.message) }
      }))
    }
    if (typeof window.openChat === 'function' && rep.chatId) {
      acts.appendChild(btn('دیدن در گفتگو', 'ghost', () => {
        try {
          window.openChat(rep.chatId)
          const back = D.querySelector('.sec-back.on')
          if (back) { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
        } catch (e) { toast('باز کردن گفتگو ناموفق بود') }
      }))
    }
    acts.appendChild(btn('حذف پیام', 'ghost', async () => {
      const ok = await confirmModal('حذف پیام', 'این پیام برای همهٔ اعضای گفتگو حذف می‌شود.', { ok: 'حذف کن' })
      if (!ok) return
      try {
        await api('admin/message/delete', { chatId: rep.chatId, seq: rep.seq })
        if (!rep.resolved) await api('admin/reports/resolve', { id: rep.id })
        toast('پیام حذف شد'); refresh()
      } catch (e) { toast(e.message) }
    }))
    acts.appendChild(btn('مسدودسازی نویسنده', 'danger', async () => {
      const r2 = await askModal('مسدودسازی ' + (rep.authorName || 'نویسنده'), [
        { key: 'reason', label: 'دلیل', value: REASON_FA[rep.reason] || rep.reason || '' }
      ], { ok: 'مسدود کن', danger: true, note: 'کاربر بی‌درنگ از همهٔ دستگاه‌ها خارج می‌شود.' })
      if (!r2) return
      try {
        await api('admin/ban', { userId: rep.authorId, banned: true, reason: r2.reason })
        if (!rep.resolved) await api('admin/reports/resolve', { id: rep.id })
        toast('کاربر مسدود شد'); refresh()
      } catch (e) { toast(e.message) }
    }))
    row.appendChild(acts)
    return row
  }

  /*
   * ============================================================
   * ============================================================
   */

  function injectSettingsRows () {
    const bodyEl = $('settings-body')
    if (!bodyEl) return
    const host = bodyEl.querySelector('.set-ext-look')
    if (!host) return

    if (isSuper() && !bodyEl.querySelector('.adm-row-entry')) {
      const r = D.createElement('div')
      r.className = 'set-row adm-row-entry'
      r.innerHTML = '<span class="sr-icon">' + icon('admin', 20) + '</span>' +
        '<span class="sr-main">' + T('پنل مدیریت') + '<span class="sa-tag">' + T('سوپرادمین') + '</span>' +
        '<span class="sr-sub">' + T('کاربران، مسدودسازی و گزارش‌ها') + '</span></span>'
      r.onclick = adminPanel
      host.insertBefore(r, host.firstChild)
    }

    if (!bodyEl.querySelector('.emoji-style-row')) {
      const target = host
      const r = D.createElement('div')
      r.className = 'set-row emoji-style-row'
      const cur = LS.getItem(EMOJI_KEY) || 'apple'
      r.innerHTML = '<span class="sr-icon">' + icon('smile', 20) + '</span>' +
        '<span class="sr-main"><span class="sr-title">' + T('سبک ایموجی') + '</span>' +
        '<span class="sr-sub">' + T(cur === 'apple' ? 'رنگی یکسان (فونت همراه برنامه)' : 'پیش‌فرض سیستم') + '</span></span>' +
        '<span class="sr-end"><span class="sw-mini' + (cur === 'apple' ? ' on' : '') + '"></span></span>'
      r.onclick = () => {
        const now = (LS.getItem(EMOJI_KEY) || 'apple') === 'apple' ? 'system' : 'apple'
        setEmojiStyle(now)
        const s = r.querySelector('.sr-sub')
        if (s) s.textContent = T(now === 'apple' ? 'رنگی یکسان (فونت همراه برنامه)' : 'پیش‌فرض سیستم')
        const mini = r.querySelector('.sw-mini')
        if (mini) mini.classList.toggle('on', now === 'apple')
      }
      target.appendChild(r)
    }

    if (!bodyEl.querySelector('.emoji-set-row')) {
      const target2 = host
      const r2 = D.createElement('div')
      r2.className = 'set-row emoji-set-row'
      const curSet = () => {
        try { return (window.EMOJIIMG && EMOJIIMG.emojiSet ? EMOJIIMG.emojiSet() : (LS.getItem('emojiSet') || 'noto')) } catch (e) { return 'noto' }
      }
      const label = (v) => T(v === 'apple' ? 'اپل (مثل تلگرام)' : 'Noto — همراه برنامه، آفلاین')
      const now0 = curSet()
      r2.innerHTML = '<span class="sr-icon">' + icon('heart', 20) + '</span>' +
        '<span class="sr-main"><span class="sr-title">' + T('ست ایموجی') + '</span>' +
        '<span class="sr-sub">' + label(now0) + '</span></span>' +
        '<span class="sr-end"><span class="sw-mini' + (now0 === 'apple' ? ' on' : '') + '"></span></span>'
      r2.onclick = () => {
        const next = curSet() === 'apple' ? 'noto' : 'apple'
        try { if (window.EMOJIIMG && EMOJIIMG.setEmojiSet) EMOJIIMG.setEmojiSet(next) } catch (e) {}
        const s2 = r2.querySelector('.sr-sub')
        if (s2) s2.textContent = label(next)
        const mini2 = r2.querySelector('.sw-mini')
        if (mini2) mini2.classList.toggle('on', next === 'apple')
        toast(T(next === 'apple' ? 'ست اپل فعال شد' : 'ست همراه برنامه فعال شد'))
      }
      target2.appendChild(r2)
    }
  }

  function watchSettings () {
    const s = $('settings')
    if (!s || s.__tg10) return
    s.__tg10 = true
    new MutationObserver(() => { injectSettingsRows(); themeRow() })
      .observe(s, { childList: true, subtree: true })
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initBanEvent () {
    if (window.__tg10Ban) return
    window.__tg10Ban = true
    const prev = window.handleEvent
    const kick = (msg) => {
      try { LS.removeItem('token') } catch (e) {}
      try { toast(msg) } catch (e) {}
      setTimeout(() => location.reload(), 1200)
    }
    window.handleEvent = function (t, d) {
      if (t === 'account.banned') {
        kick('حساب شما توسط مدیر مسدود شد' + (d && d.reason ? ' — دلیل: ' + d.reason : ''))
        return
      }
      if (t === 'account.logout') { kick('نشست شما توسط مدیر پایان یافت'); return }
      if (t === 'account.role') {
        try {
          if (window.S && window.S.me) window.S.me.superAdmin = !!(d && d.superAdmin)
          const row = D.querySelector('.adm-row-entry')
          if (row && !(d && d.superAdmin)) row.remove()
          else injectSettingsRows()
          toast(d && d.superAdmin ? 'به سوپرادمین ارتقا یافتید' : 'دسترسی مدیریت شما برداشته شد')
        } catch (e) {}
        return
      }
      if (typeof prev === 'function') return prev.apply(this, arguments)
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initKeys () {
    if (window.__tg10Keys) return
    window.__tg10Keys = true
    D.addEventListener('keydown', (e) => {
      if (!e.ctrlKey || !e.shiftKey) return
      const k = (e.key || '').toLowerCase()
      if (k === 'a' && isSuper()) { e.preventDefault(); adminPanel() }
    })
  }

  /*
   * ============================================================
   * ---------- Boot ----------
   * ============================================================
   */

  function boot () {
    applyEmojiStyle()
    initBanEvent()
    initKeys()

    let delay = 120
    let tries = 0
    const tick = () => {
      tries++
      let ready = true
      try {
        initFolderScroll()
        initResizer()
        initThemeToggle()
        initMsgAnim()
        watchSettings()
        themeRow()
        injectSettingsRows()
        const s = $('settings')
        ready = !!(s && s.__tg10 && $('pane-resizer'))
      } catch (e) { ready = false }
      if (ready || tries > 26) return
      delay = Math.min(Math.round(delay * 1.45), 2500)
      setTimeout(tick, delay)
    }
    tick()
    try { watchTheme() } catch (e) {}
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()

  window.TG10 = {
    reportModal, adminPanel, setEmojiStyle, applyWidth,
    initFolderScroll, initResizer, isSuper, modal, askModal, confirmModal
  }
})()
