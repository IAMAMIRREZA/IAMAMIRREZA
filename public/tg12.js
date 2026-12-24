/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  const D = document
  const W = window
  const has = (n) => typeof W[n] === 'function'
  const $ = (id) => D.getElementById(id)
  const toast = (m) => { if (has('toast')) W.toast(m); else console.log(m) }
  const icon = (n, s) => (has('icon') ? W.icon(n, s || 18) : '')
  const LS = W.localStorage
  const T = (s) => { try { return (W.I18N && W.I18N.t(s)) || s } catch (e) { return s } }
  const FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
  const toFa = (n) => String(n).replace(/\d/g, (d) => FA[+d])

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  let qsBack = null

  function quickSwitcher () {
    if (W.Web14024) return W.Web14024.switcher()
    if (qsBack) return
    const back = D.createElement('div')
    back.className = 'qs-back'
    const box = D.createElement('div')
    box.className = 'qs-box'

    const inp = D.createElement('input')
    inp.className = 'qs-input'
    inp.type = 'text'
    inp.placeholder = 'نام گفتگو یا کاربر را بنویسید…'
    inp.autocomplete = 'off'
    inp.spellcheck = false

    const list = D.createElement('div')
    list.className = 'qs-list'

    box.append(inp, list)
    back.appendChild(box)
    D.body.appendChild(back)
    qsBack = back

    let items = []
    let sel = 0

    function collect () {
      const out = []
      D.querySelectorAll('#chat-list .chat-item').forEach((el) => {
        const t = el.querySelector('.ci-name') || el.querySelector('.ci-title')
        const name = (t ? t.textContent : el.textContent || '').trim()
        if (name) out.push({ name, el })
      })
      return out
    }

    function render () {
      const q = inp.value.trim().toLowerCase()
      const all = collect()
      items = q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all.slice(0, 12)
      if (sel >= items.length) sel = 0
      list.innerHTML = ''
      if (!items.length) {
        const e = D.createElement('div')
        e.className = 'qs-empty'
        e.textContent = 'گفتگویی پیدا نشد'
        list.appendChild(e)
        return
      }
      items.forEach((it, i) => {
        const r = D.createElement('div')
        r.className = 'qs-row' + (i === sel ? ' on' : '')
        r.innerHTML = '<span class="qs-ic">' + icon('chat' in (W.ICONS || {}) ? 'chat' : 'users', 18) + '</span>'
        const n = D.createElement('span')
        n.className = 'qs-name'
        n.textContent = it.name
        r.appendChild(n)
        r.onmouseenter = () => { sel = i; paint() }
        r.onclick = () => choose(i)
        list.appendChild(r)
      })
    }

    function paint () {
      Array.from(list.children).forEach((c, i) => c.classList.toggle('on', i === sel))
    }

    function choose (i) {
      const it = items[i]
      close()
      if (it && it.el) it.el.click()
    }

    function close () {
      if (!qsBack) return
      D.removeEventListener('keydown', onKey, true)
      qsBack.remove()
      qsBack = null
    }

    function onKey (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return }
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); paint(); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); return }
      if (e.key === 'Enter') { e.preventDefault(); choose(sel) }
    }

    inp.oninput = () => { sel = 0; render() }
    back.onclick = (e) => { if (e.target === back) close() }
    D.addEventListener('keydown', onKey, true)

    render()
    setTimeout(() => inp.focus(), 30)
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  const FMT = [
    { k: 'b', label: 'ضخیم', en: 'Bold', wrap: '**' },
    { k: 'i', label: 'کج', en: 'Italic', wrap: '__' },
    { k: 's', label: 'خط‌خورده', en: 'Strike', wrap: '~~' },
    { k: 'c', label: 'کد', en: 'Code', wrap: '`' },
    { k: 'p', label: 'مخفی', en: 'Spoiler', wrap: '||' },
    { k: 'link', label: 'پیوند', en: 'Link', wrap: '' },
    { k: 'h1', label: 'تیتر', en: 'Heading', wrap: '# ' },
    { k: 'q', label: 'نقل‌قول', en: 'Quote', wrap: '> ' },
    { k: 'tbl', label: 'جدول', en: 'Table', wrap: '' }
  ]

  let fmtBar = null

  function hideFmt () {
    if (fmtBar) { fmtBar.remove(); fmtBar = null }
  }

  function showFmt (inp) {
    hideFmt()
    const s = inp.selectionStart
    const e = inp.selectionEnd
    if (s === e) return

    const bar = D.createElement('div')
    bar.className = 'fmt-bar'
    const isEn = W.I18N && W.I18N.lang() === 'en'
    FMT.forEach((f) => {
      const b = D.createElement('button')
      b.type = 'button'
      b.className = 'fmt-b fmt-' + f.k
      b.textContent = isEn ? (f.en || f.label) : f.label
      const go = (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
        const sStart = inp.selectionStart
        const sEnd = inp.selectionEnd
        const selText = inp.value.slice(sStart, sEnd)
        if (f.k === 'link') {
          const url = prompt(isEn ? 'Enter URL:' : 'آدرس اینترنتی پیوند را وارد کنید:', 'https://')
          if (url && url.trim()) {
            const formatted = '[' + selText + '](' + url.trim() + ')'
            inp.setRangeText(formatted, sStart, sEnd, 'end')
            inp.dispatchEvent(new Event('input', { bubbles: true }))
          }
          hideFmt()
          return
        }
        if (f.k === 'tbl') {
          hideFmt()
          if (typeof W.tableBuilderModal === 'function') {
            W.tableBuilderModal()
          } else {
            const tableTpl = '\n| ' + (isEn ? 'Header 1' : 'ستون ۱') + ' | ' + (isEn ? 'Header 2' : 'ستون ۲') + ' |\n|---|---|\n| ' + (selText || (isEn ? 'Cell 1' : 'داده ۱')) + ' | ' + (isEn ? 'Cell 2' : 'داده ۲') + ' |\n'
            inp.setRangeText(tableTpl, sStart, sEnd, 'end')
            inp.dispatchEvent(new Event('input', { bubbles: true }))
          }
          return
        }
        if (f.k === 'h1' || f.k === 'q') {
          inp.setRangeText(f.wrap + selText, sStart, sEnd, 'end')
          inp.dispatchEvent(new Event('input', { bubbles: true }))
          hideFmt()
          return
        }
        applyFmt(inp, f.wrap)
        hideFmt()
      }
      b.addEventListener('pointerdown', go)
      b.addEventListener('mousedown', (ev) => ev.preventDefault())
      bar.appendChild(b)
    })

    D.body.appendChild(bar)
    fmtBar = bar

    let coarse = false
    try { coarse = W.matchMedia && W.matchMedia('(pointer: coarse)').matches } catch (err) {}
    const narrow = W.innerWidth <= 680
    if (!coarse && !narrow) {
      const r = inp.getBoundingClientRect()
      const bw = bar.offsetWidth || 240
      const left = Math.min(Math.max(8, r.left + 12), W.innerWidth - bw - 8)
      bar.style.top = Math.max(8, r.top - 46) + 'px'
      bar.style.left = left + 'px'
    }
  }

  function applyFmt (inp, wrap) {
    const s = inp.selectionStart
    const e = inp.selectionEnd
    const v = inp.value
    const mid = v.slice(s, e)
    if (!mid) return
    inp.value = v.slice(0, s) + wrap + mid + wrap + v.slice(e)
    inp.focus()
    inp.setSelectionRange(s + wrap.length, e + wrap.length)
    inp.dispatchEvent(new Event('input', { bubbles: true }))
  }

  function initFmtBar () {
    const inp = $('input')
    if (!inp || inp.__tg12fmt) return
    inp.__tg12fmt = true
    let t = null
    const upd = () => {
      clearTimeout(t)
      t = setTimeout(() => {
        if (inp.selectionStart !== inp.selectionEnd && D.activeElement === inp) showFmt(inp)
        else hideFmt()
      }, 90)
    }
    inp.addEventListener('select', upd)
    inp.addEventListener('keyup', upd)
    inp.addEventListener('mouseup', upd)
    D.addEventListener('selectionchange', () => {
      if (D.activeElement === inp) upd()
    })
    inp.addEventListener('touchend', upd)
    inp.addEventListener('blur', () => setTimeout(hideFmt, 180))

    inp.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      const map = { b: '**', i: '__', u: '__', x: '~~' }
      if (map[k] && inp.selectionStart !== inp.selectionEnd) {
        e.preventDefault()
        applyFmt(inp, map[k])
      }
    })
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  function decorateSpoilers (root) {
    const box = root && root.querySelectorAll ? root : $('messages')
    if (!box) return
    box.querySelectorAll('.text').forEach((el) => {
      if (el.__spo) return
      if (el.querySelector('.spoiler')) { el.__spo = true; return }
      const html = el.innerHTML
      if (html.indexOf('||') === -1) return
      const next = html.replace(/\|\|([^|]{1,400}?)\|\|/g,
        '<span class="spoiler" title="برای نمایش کلیک کنید">$1</span>')
      if (next !== html) { el.innerHTML = next; el.__spo = true }
    })
  }

  D.addEventListener('click', (e) => {
    const sp = e.target && e.target.closest ? e.target.closest('.spoiler') : null
    if (sp) sp.classList.add('open')
  })

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  const DKEY = 'drafts.v12'

  function drafts () {
    try { return JSON.parse(LS.getItem(DKEY) || '{}') } catch (e) { return {} }
  }

  function saveDraft (cid, text) {
    if (!cid) return
    const d = drafts()
    if (text && text.trim()) d[cid] = text
    else delete d[cid]
    try { LS.setItem(DKEY, JSON.stringify(d)) } catch (e) {}
  }

  function initDrafts () {
    const inp = $('input')
    if (!inp || inp.__tg12draft) return
    inp.__tg12draft = true

    let last = W.S ? W.S.current : null
    let t = null

    inp.addEventListener('input', () => {
      clearTimeout(t)
      t = setTimeout(() => {
        const cid = W.S ? W.S.current : null
        saveDraft(cid, inp.value)
      }, 350)
    })

    setInterval(() => {
      const cid = W.S ? W.S.current : null
      if (cid === last) return
      saveDraft(last, inp.value)
      last = cid
      const d = drafts()
      if (cid && d[cid]) {
        inp.value = d[cid]
        inp.dispatchEvent(new Event('input', { bubbles: true }))
      } else if (inp.value) {
        inp.value = ''
        inp.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }, 400)

    const snd = $('send')
    if (snd) snd.addEventListener('click', () => setTimeout(() => saveDraft(W.S ? W.S.current : null, ''), 60))
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  function initJumpDown () {
    const box = $('messages')
    if (!box || box.__tg12jd) return
    box.__tg12jd = true

    const b = D.createElement('button')
    b.type = 'button'
    b.className = 'jump-down'
    b.title = 'آخرین پیام'
    b.innerHTML = icon('down', 22)
    b.onclick = () => box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
    if (box.parentNode) box.parentNode.appendChild(b)

    const upd = () => {
      const far = box.scrollHeight - box.scrollTop - box.clientHeight > 420
      b.classList.toggle('on', far)
    }
    if (typeof W.onMsgScroll === 'function') W.onMsgScroll(upd)
    else box.addEventListener('scroll', upd, { passive: true })
    upd()
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  function initQuickReply () {
    const box = $('messages')
    if (!box || box.__tg12qr) return
    box.__tg12qr = true

    box.addEventListener('dblclick', (e) => {
      const row = e.target && e.target.closest ? e.target.closest('.msg') : null
      if (!row) return
      const sel = String(W.getSelection ? W.getSelection() : '').trim()
      const btn = row.querySelector('.m-reply, [data-act="reply"]')
      if (btn) { btn.click(); return }
      if (sel) quote(sel)
    })
  }

  function quote (text) {
    const inp = $('input')
    if (!inp) return
    const q = text.split('\n').map((l) => '> ' + l).join('\n')
    inp.value = q + '\n' + (inp.value || '')
    inp.focus()
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    toast('نقل‌قول اضافه شد')
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  const KEYS = [
    ['Ctrl + K', 'پرش سریع بین گفتگوها'],
    ['Ctrl + /', 'همین راهنما'],
    ['Ctrl + B', 'متن ضخیم'],
    ['Ctrl + I', 'متن کج'],
    ['Ctrl + X', 'خط‌خورده'],
    ['Ctrl + Shift + A', 'پنل مدیریت (سوپرادمین)'],
    ['دوبار کلیک روی پیام', 'پاسخ سریع'],
    ['Esc', 'بستن پنجرهٔ باز'],
  ]

  function shortcutsHelp () {
    if (W.TG11 && typeof W.TG11.modal === 'function') {
      W.TG11.modal('کلیدهای میانبر', (body) => {
        const t = D.createElement('div')
        t.className = 'keys-grid'
        KEYS.forEach(([k, v]) => {
          const a = D.createElement('div'); a.className = 'keys-k'; a.textContent = k
          const b = D.createElement('div'); b.className = 'keys-v'; b.textContent = T(v)
          t.append(a, b)
        })
        body.appendChild(t)
      }, { wide: true })
    } else {
      toast('Ctrl+K پرش سریع')
    }
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  const AKEY = 'autoNight.v12'

  function autoNightOn () { return LS.getItem(AKEY) === '1' }

  function applyAutoNight () {
    if (!autoNightOn()) return
    const h = new Date().getHours()
    const wantDark = h >= 19 || h < 7
    const isDark = has('isDarkNow') ? W.isDarkNow() : !D.body.classList.contains('light')
    if (wantDark === isDark) return
    if (has('setDarkMode')) W.setDarkMode(wantDark)
    else if (has('setTheme')) W.setTheme(wantDark ? 'dark' : 'light')
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  const MAXLEN = 4000

  function initCounter () {
    const inp = $('input')
    if (!inp || inp.__tg12cnt) return
    inp.__tg12cnt = true

    const c = D.createElement('div')
    c.className = 'char-count'
    if (inp.parentNode) inp.parentNode.appendChild(c)

    inp.addEventListener('input', () => {
      const n = inp.value.length
      const show = n > MAXLEN - 800
      c.classList.toggle('on', show)
      c.classList.toggle('over', n > MAXLEN)
      if (show) c.textContent = toFa(n) + ' / ' + toFa(MAXLEN)
    })
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  function jumpToDate () {
    if (W.Web14024) return W.Web14024.jumpDate()
    const box = $('messages')
    if (!box) { toast('ابتدا یک گفتگو باز کنید'); return }
    if (!(W.TG11 && typeof W.TG11.modal === 'function')) return

    W.TG11.modal('پرش به تاریخ', (body, close) => {
      const f = D.createElement('div')
      f.className = 'sec-field'
      const l = D.createElement('label')
      l.textContent = 'تاریخ را انتخاب کنید'
      const inp = D.createElement('input')
      inp.type = 'date'
      f.append(l, inp)
      body.appendChild(f)

      const acts = D.createElement('div')
      acts.className = 'sec-acts'
      const go = D.createElement('button')
      go.className = 'sec-btn primary'
      go.type = 'button'
      go.textContent = 'برو'
      go.onclick = () => {
        const v = inp.value
        if (!v) { toast('تاریخ را انتخاب کنید'); return }
        close()
        const target = new Date(v + 'T00:00:00').getTime()
        const rows = Array.from(box.querySelectorAll('.msg'))
        let best = null
        let bestD = Infinity
        rows.forEach((r) => {
          const ts = +(r.dataset.ts || r.dataset.sentat || 0)
          if (!ts) return
          const d = Math.abs(ts - target)
          if (d < bestD) { bestD = d; best = r }
        })
        if (best) {
          best.scrollIntoView({ block: 'center', behavior: 'smooth' })
          best.classList.add('flash')
          setTimeout(() => best.classList.remove('flash'), 1600)
        } else {
          toast('پیامی برای آن تاریخ در صفحه نیست؛ ابتدا پیام‌های قدیمی را بار کنید')
        }
      }
      acts.appendChild(go)
      body.appendChild(acts)
    })
  }

  /*
   * ------------------------------------------------------------
   * ------------------------------------------------------------
   */
  function decorateCode (root) {
    const box = root && root.querySelectorAll ? root : $('messages')
    if (!box) return
    box.querySelectorAll('pre').forEach((pre) => {
      if (pre.__cp) return
      pre.__cp = true
      pre.classList.add('has-copy')
      const b = D.createElement('button')
      b.type = 'button'
      b.className = 'code-copy'
      b.title = 'کپی'
      b.innerHTML = icon('copy', 16)
      b.onclick = (e) => {
        e.stopPropagation()
        try {
          navigator.clipboard.writeText(pre.textContent || '')
          toast('کد کپی شد')
        } catch (err) { toast('کپی نشد') }
      }
      pre.appendChild(b)
    })
  }

  /*
   * ------------------------------------------------------------
   * ---------- Boot ----------
   * ------------------------------------------------------------
   */
  function decorateAll () {
    try { decorateSpoilers() } catch (e) {}
    try { decorateCode() } catch (e) {}
  }

  function initSettingsRows () {
    const bodyEl = D.getElementById('settings-body')
    if (!bodyEl || bodyEl.querySelector('.autonight-row')) return
    const target = bodyEl.querySelector('.set-ext-look')
    if (!target) return

    const r = D.createElement('div')
    r.className = 'set-row autonight-row'
    const on = autoNightOn()
    r.innerHTML = '<span class="sr-icon">' + icon('moon', 20) + '</span>' +
      '<span class="sr-main"><span class="sr-title">' + T('حالت شب خودکار') + '</span>' +
      '<span class="sr-sub">' + T('از ساعت ۱۹ تا ۷ بامداد') + '</span></span>' +
      '<span class="sr-end"><span class="sw-mini' + (on ? ' on' : '') + '"></span></span>'
    r.onclick = () => {
      const next = !autoNightOn()
      LS.setItem(AKEY, next ? '1' : '0')
      const m = r.querySelector('.sw-mini')
      if (m) m.classList.toggle('on', next)
      if (next) applyAutoNight()
      toast(T(next ? 'حالت شب خودکار روشن شد' : 'حالت شب خودکار خاموش شد'))
    }
    target.appendChild(r)

    const k = D.createElement('div')
    k.className = 'set-row'
    k.innerHTML = '<span class="sr-icon">' + icon('info', 20) + '</span>' +
      '<span class="sr-main"><span class="sr-title">' + T('کلیدهای میانبر') + '</span>' +
      '<span class="sr-sub">Ctrl + /</span></span>'
    k.onclick = shortcutsHelp
    target.appendChild(k)
  }

  function boot () {
    initFmtBar()
    initDrafts()
    initJumpDown()
    initQuickReply()
    initCounter()
    decorateAll()
    applyAutoNight()

    const box = $('messages')
    if (box && !box.__tg12obs) {
      box.__tg12obs = true
      const mo = new MutationObserver(() => {
        clearTimeout(boot.__t)
        boot.__t = setTimeout(decorateAll, 120)
      })
      mo.observe(box, { childList: true, subtree: true })
    }

    const st = $('settings')
    if (st && !st.__tg12obs) {
      st.__tg12obs = true
      const mo2 = new MutationObserver(() => {
        clearTimeout(boot.__s)
        boot.__s = setTimeout(initSettingsRows, 140)
      })
      mo2.observe(st, { childList: true, subtree: true })
    }

    setInterval(applyAutoNight, 60000)
  }

  D.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return
    const k = e.key.toLowerCase()
    if (k === 'k') { e.preventDefault(); quickSwitcher() }
    else if (k === '/') { e.preventDefault(); shortcutsHelp() }
  })

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => setTimeout(boot, 700))
  else setTimeout(boot, 700)

  setInterval(() => {
    try { initFmtBar(); initDrafts(); initJumpDown(); initQuickReply(); initCounter() } catch (e) {}
  }, 2500)

  W.TG12 = {
    quickSwitcher,
    shortcutsHelp,
    jumpToDate,
    quote,
    decorateSpoilers,
    decorateCode,
    applyAutoNight,
  }
})()
