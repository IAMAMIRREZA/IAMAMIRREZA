/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'
  const D = document
  const $ = (id) => D.getElementById(id)
  const api = (p, b, m) => window.api(p, b, m)
  const toast = (t) => { if (typeof window.toast === 'function') window.toast(t) }
  const ic = (n, s) => (typeof window.icon === 'function' ? window.icon(n, s || 20) : '')

  /*
   * ============================================================
   * ============================================================
   */

  const MEN = {
    cache: new Map(),   // username(lower) -> entity | null
    queue: new Map(),   // username -> [nodes]
    timer: null
  }

  function paintMention (node, ent) {
    node.classList.remove('checking')
    if (!ent) {
      node.classList.add('dead')
      node.title = 'کاربری با این شناسه وجود ندارد'
      node.onclick = null
      return
    }
    node.classList.add('ok')
    node.dataset.uid = ent.id || ''
    node.title = ent.type === 'chat'
      ? (ent.title || '') + ' — گفتگو'
      : (ent.name || '') + ' — نمایش نمایه'
    const me = window.S && window.S.me
    if (me && ent.id === me.id) node.classList.add('me')
    node.onclick = (ev) => {
      ev.stopPropagation()
      if (ent.type === 'user' && typeof window.openUserChat === 'function') window.openUserChat(ent)
      else if (ent.type === 'chat' && typeof window.openChat === 'function') window.openChat(ent.id)
    }
  }

  function flushMentions () {
    MEN.timer = null
    const names = [...MEN.queue.keys()].filter((n) => !MEN.cache.has(n))
    const pending = new Map(MEN.queue)
    MEN.queue.clear()
    const apply = () => {
      pending.forEach((nodes, n) => {
        const ent = MEN.cache.get(n) || null
        nodes.forEach((nd) => paintMention(nd, ent))
      })
    }
    if (!names.length) { apply(); return }
    api('resolveMentions', { usernames: names })
      .then((r) => {
        const got = (r && r.resolved) || {}
        names.forEach((n) => MEN.cache.set(n, got[n] || null))
        apply()
      })
      .catch(() => {
        pending.forEach((nodes) => nodes.forEach((nd) => nd.classList.remove('checking')))
      })
  }

  function checkMention (node) {
    const name = (node.textContent || '').replace(/^@/, '').toLowerCase()
    if (!name) return
    node.classList.add('checking')
    if (MEN.cache.has(name)) { paintMention(node, MEN.cache.get(name)); return }
    if (!MEN.queue.has(name)) MEN.queue.set(name, [])
    MEN.queue.get(name).push(node)
    if (!MEN.timer) MEN.timer = setTimeout(flushMentions, 40)
  }

  function scanMentions (root) {
    if (!root || !root.querySelectorAll) return
    root.querySelectorAll('.md-mention:not(.ok):not(.dead):not(.checking)').forEach(checkMention)
  }

  function wrapRichText () {
    if (!window.TG8 || typeof window.TG8.richText !== 'function' || window.TG8.__mentionsWrapped) return
    const orig = window.TG8.richText
    window.TG8.richText = function (...a) {
      const out = orig.apply(this, a)
      try { scanMentions(out) } catch (e) {}
      return out
    }
    window.TG8.__mentionsWrapped = true
  }

  function observeMessages () {
    const box = $('messages')
    if (!box || box.__menObs) return
    const obs = new MutationObserver((muts) => {
      muts.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) scanMentions(n) }))
    })
    obs.observe(box, { childList: true, subtree: true })
    box.__menObs = true
    scanMentions(box)
  }

  function initMentionHint () {
    const inp = $('input')
    if (!inp || inp.__menHint) return
    inp.__menHint = true
    const hint = D.createElement('div')
    hint.className = 'men-hint'
    D.body.appendChild(hint)
    let t = null
    let busy = false

    async function refresh () {
      if (busy) return
      busy = true
      try {
        const names = [...new Set((inp.value.match(/@([A-Za-z0-9_]{3,32})/g) || [])
          .map((s) => s.slice(1).toLowerCase()))]
        if (!names.length) { hint.classList.remove('on'); return }
        const ask = names.filter((n) => !MEN.cache.has(n))
        if (ask.length) {
          try {
            const r = await api('resolveMentions', { usernames: ask })
            ask.forEach((n) => MEN.cache.set(n, (r.resolved || {})[n] || null))
          } catch (e) {  }
        }
        const unknown = names.filter((n) => MEN.cache.has(n) && !MEN.cache.get(n)).map((n) => '@' + n)
        if (!unknown.length) { hint.classList.remove('on'); return }
        hint.textContent = unknown.length === 1
          ? unknown[0] + ' وجود ندارد و تگ نمی‌شود'
          : unknown.join('، ') + ' وجود ندارند و تگ نمی‌شوند'
        if (typeof window.autoHintsOn === 'function' && !window.autoHintsOn()) {
          hint.classList.remove('on')
          if (!hint.__tap) {
            hint.__tap = true
            hint.style.pointerEvents = 'auto'
            hint.style.cursor = 'pointer'
            hint.addEventListener('click', () => hint.classList.remove('on'))
            inp.addEventListener('click', () => {
              if (hint.textContent) {
                hint.classList.add('on')
                setTimeout(() => hint.classList.remove('on'), 2600)
              }
            })
          }
          return
        }
        hint.classList.add('on')
      } finally { busy = false }
    }

    inp.addEventListener('input', () => {
      clearTimeout(t)
      t = setTimeout(refresh, 300)
    })
    setInterval(() => {
      if (D.activeElement === inp && /@[A-Za-z0-9_]{3,}/.test(inp.value)) refresh()
    }, 1200)
    inp.addEventListener('blur', () => setTimeout(() => hint.classList.remove('on'), 200))
  }

  function initMentionEvents () {
    if (window.__menEv) return
    window.__menEv = true
    const orig = window.handleEvent
    window.handleEvent = function (t, d) {
      try {
        if (t === 'mention' && d) {
          const who = (d.from && (d.from.name || d.from.username)) || T('کسی')
          toast(who + ' ' + T('شما را در یک پیام تگ کرد'))
          if (typeof window.markMention === 'function') window.markMention(d.chatId, d.seq)
          else {
            const li = D.querySelector('.chat-item[data-chat="' + d.chatId + '"]')
            if (li) li.classList.add('has-mention')
          }
          if (typeof window.showNotif === 'function' && !document.hasFocus()) {
            const c = window.S && window.S.chats ? window.S.chats.get(d.chatId) : null
            window.showNotif((c && c.title) || who, {
              body: who + ': ' + String(d.text || '').slice(0, 120),
              icon: './icon-192.png',
              badge: './icon-192.png',
              tag: 'mention-' + d.chatId,
              renotify: true,
              dir: 'rtl',
              lang: 'fa',
              data: { chatId: d.chatId }
            })
          }
          if (typeof window.playSound === 'function') { try { window.playSound() } catch (e) {} }
        }
      } catch (e) {}
      if (typeof orig === 'function') return orig.apply(this, arguments)
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  const GIF = { list: null, loaded: false }
  const T = (s) => { try { return (window.I18N && window.I18N.t(s)) || s } catch (e) { return s } }

  const OK_URL = /^\/uploads\/[A-Za-z0-9._-]{1,200}$/

  function isVideoGif (g) {
    return /\.(mp4|webm)($|\?)/i.test(g.url || '') || /^video\//.test(g.type || '')
  }

  async function loadGifs (force) {
    if (GIF.loaded && !force) return GIF.list
    try {
      const r = await api('gifs')
      GIF.list = Array.isArray(r.gifs) ? r.gifs : []
      GIF.loaded = true
    } catch (e) { GIF.list = GIF.list || [] }
    return GIF.list
  }

  async function saveGif (media, quiet) {
    if (!media || !OK_URL.test(String(media.url || ''))) {
      if (!quiet) toast(T('افزودن گیف ناموفق بود'))
      return false
    }
    try {
      const r = await api('gifs', {
        url: media.url,
        width: Number(media.width) || 0,
        height: Number(media.height) || 0,
        title: media.name || media.title || 'gif'
      })
      if (!r || !Array.isArray(r.gifs)) throw new Error(T('افزودن گیف ناموفق بود'))
      GIF.list = r.gifs
      GIF.loaded = true
      if (!quiet) toast(T('گیف به مجموعهٔ شما اضافه شد'))
      if ($('gp-grid')) paintGifs()
      return true
    } catch (e) {
      toast((e && e.message) || T('افزودن گیف ناموفق بود'))
      return false
    }
  }

  async function removeGif (url) {
    try {
      const r = await api('gifs', { url }, 'DELETE')
      GIF.list = Array.isArray(r.gifs) ? r.gifs : (GIF.list || []).filter((g) => g.url !== url)
      toast(T('گیف حذف شد'))
    } catch (e) {
      toast((e && e.message) || T('گیف حذف شد'))
    }
  }

  async function sendGif (g) {
    const cid = (window.S && (window.S.active || window.S.current)) || ''
    if (!cid) { toast(T('ابتدا یک گفتگو باز کنید')); return }
    const media = {
      url: g.url, kind: 'gif', name: g.title || 'gif',
      width: Number(g.width) || 0, height: Number(g.height) || 0
    }
    const replyTo = (window.S && window.S.replyTo) || 0
    if (replyTo && typeof window.hideReplyBar === 'function') window.hideReplyBar()
    closePanels()
    if (typeof window.sendMessage === 'function') {
      window.sendMessage({ media: media, replyTo: replyTo || undefined })
      return
    }
    try {
      await api('messages', { chatId: cid, media: media, replyTo: replyTo || undefined })
    } catch (e) { toast((e && e.message) || T('ارسال گیف ناموفق بود')) }
  }

  function closePanels () {
    const p = $('emoji-panel')
    if (p) p.classList.add('hidden')
    const g = $('gif-panel')
    if (g) g.classList.remove('on')
  }

  function gifPanel () {
    let p = $('gif-panel')
    if (p) {
      p.classList.toggle('on')
      if (p.classList.contains('on')) renderGifs()
      if (window.LiquidGlass) window.LiquidGlass.sync()
      return
    }
    p = D.createElement('div')
    p.id = 'gif-panel'
    p.className = 'gif-panel on'
    p.innerHTML =
      '<div class="gp-head">' +
      '<span class="gp-title"></span>' +
      '<button type="button" class="gp-add" id="gp-add"></button>' +
      '<button type="button" class="gp-x" id="gp-x"></button>' +
      '</div>' +
      '<div class="gp-grid" id="gp-grid"></div>'
    p.querySelector('.gp-title').textContent = T('گیف‌های من')
    p.querySelector('#gp-add').textContent = T('افزودن گیف')
    D.body.appendChild(p)
    if (window.LiquidGlass) window.LiquidGlass.sync()
    p.querySelector('#gp-x').innerHTML = ic('close', 18)
    p.querySelector('#gp-x').onclick = () => p.classList.remove('on')
    p.querySelector('#gp-add').onclick = pickGifFile
    renderGifs()
  }

  async function renderGifs () {
    const grid = $('gp-grid')
    if (!grid) return
    const wait = D.createElement('div')
    wait.className = 'gp-empty'
    wait.textContent = T('در حال بارگذاری…')
    grid.innerHTML = ''
    grid.appendChild(wait)
    await loadGifs(true)
    paintGifs()
  }

  function paintGifs () {
    const grid = $('gp-grid')
    if (!grid) return
    const list = GIF.list || []
    grid.innerHTML = ''
    if (!list.length) {
      const empty = D.createElement('div')
      empty.className = 'gp-empty'
      empty.appendChild(D.createTextNode(T('هنوز گیفی ذخیره نکرده‌اید.')))
      empty.appendChild(D.createElement('br'))
      empty.appendChild(D.createTextNode(
        T('با دکمهٔ «افزودن گیف» یک فایل GIF انتخاب کنید یا روی گیف‌های دریافتی گزینهٔ «ذخیره در گیف‌ها» را بزنید.')
      ))
      grid.appendChild(empty)
      return
    }
    list.forEach((g) => {
      const c = D.createElement('div'); c.className = 'gp-item'
      if (g.width > 0 && g.height > 0) {
        c.style.aspectRatio = g.width + ' / ' + g.height
      }
      let media
      if (isVideoGif(g)) {
        media = D.createElement('video')
        media.muted = true; media.loop = true; media.autoplay = true
        media.playsInline = true; media.setAttribute('playsinline', '')
        media.preload = 'metadata'
      } else {
        media = D.createElement('img')
        media.loading = 'lazy'
        media.alt = g.title || 'gif'
      }
      media.src = (typeof abs === 'function' ? abs(g.url) : g.url)
      c.appendChild(media)
      const del = D.createElement('button'); del.type = 'button'; del.className = 'gp-del'
      del.innerHTML = ic('trash', 14)
      del.onclick = async (e) => { e.stopPropagation(); await removeGif(g.url); paintGifs() }
      c.appendChild(del)
      c.onclick = () => sendGif(g)
      grid.appendChild(c)
    })
  }

  function gifDims (file) {
    return new Promise((resolve) => {
      try {
        const url = URL.createObjectURL(file)
        if (/^video\//.test(file.type)) {
          const v = D.createElement('video')
          v.muted = true; v.preload = 'metadata'
          const done = (d) => { try { URL.revokeObjectURL(url) } catch (e) {} resolve(d) }
          v.onloadedmetadata = () => done({ width: v.videoWidth || 0, height: v.videoHeight || 0 })
          v.onerror = () => done(null)
          setTimeout(() => done(null), 3000)
          v.src = url
          return
        }
        const im = new Image()
        im.onload = () => {
          const d = { width: im.naturalWidth || 0, height: im.naturalHeight || 0 }
          try { URL.revokeObjectURL(url) } catch (e) {}
          resolve(d)
        }
        im.onerror = () => { try { URL.revokeObjectURL(url) } catch (e) {} resolve(null) }
        im.src = url
      } catch (e) { resolve(null) }
    })
  }

  function pickGifFile () {
    const inp = D.createElement('input')
    inp.type = 'file'; inp.accept = 'image/gif,video/mp4,image/webp'
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]
      if (!f) return
      if (f.size > 20 * 1024 * 1024) { toast(T('حجم گیف نباید از ۲۰ مگابایت بیشتر باشد')); return }
      toast(T('در حال بارگذاری گیف…'))
      try {
        const dim = await gifDims(f)
        let nm = f.name || 'gif'
        if (!/\.[a-z0-9]{1,10}$/i.test(nm)) {
          nm += /^video\//.test(f.type) ? '.mp4' : (/webp/.test(f.type) ? '.webp' : '.gif')
        }
        const up = await window.uploadFile(f, nm)
        const ok = await saveGif({
          url: up.url, name: nm,
          width: (dim && dim.width) || 0,
          height: (dim && dim.height) || 0
        }, true)
        if (ok) toast(T('گیف اضافه شد'))
      } catch (e) {
        toast((e && e.message) || 'بارگذاری ناموفق بود')
      }
    }
    inp.click()
  }

  function initGifButton () {
    const host = $('emoji-btn')
    if (!host || $('gif-btn')) return
    const b = D.createElement('button')
    b.type = 'button'; b.id = 'gif-btn'; b.className = host.className
    b.title = 'گیف'
    b.innerHTML = ic('gif', 22) || '<span class="gif-txt">GIF</span>'
    if (!b.innerHTML.trim()) b.innerHTML = '<span class="gif-txt">GIF</span>'
    b.onclick = gifPanel
    host.parentNode.insertBefore(b, host.nextSibling)
  }

  function decorateGifs (root) {
    const box = root && root.querySelectorAll ? root : $('messages')
    if (!box) return
    box.querySelectorAll('.media-gif').forEach((el) => {
      if (el.querySelector('.gif-badge')) return
      const badge = D.createElement('span'); badge.className = 'gif-badge'; badge.textContent = 'GIF'
      el.appendChild(badge)
    })
  }

  /*
   * ============================================================
   * ============================================================
   */

  function modal (title, buildBody, opts) {
    opts = opts || {}
    const back = D.createElement('div'); back.className = 'sec-back'
    const box = D.createElement('div'); box.className = 'sec-modal' + (opts.wide ? ' wide' : '')
    const h = D.createElement('div'); h.className = 'sec-head'
    const t = D.createElement('div'); t.className = 'sec-title'; t.textContent = title
    const x = D.createElement('button'); x.type = 'button'; x.className = 'sec-x'; x.innerHTML = ic('close', 18)
    x.onclick = () => close()
    h.appendChild(t); h.appendChild(x)
    const body = D.createElement('div'); body.className = 'sec-body'
    box.appendChild(h); box.appendChild(body)
    back.appendChild(box)
    D.body.appendChild(back)
    requestAnimationFrame(() => back.classList.add('on'))
    function close () { back.classList.remove('on'); setTimeout(() => back.remove(), 200) }
    back.onclick = (e) => { if (e.target === back && !opts.sticky) close() }
    buildBody(body, close)
    return { close, body }
  }

  function field (label, type, ph) {
    const w = D.createElement('label'); w.className = 'sec-field'
    const l = D.createElement('span'); l.textContent = label
    const i = D.createElement('input'); i.type = type || 'text'; if (ph) i.placeholder = ph
    w.appendChild(l); w.appendChild(i)
    return { wrap: w, input: i }
  }

  function btn (text, cls, fn) {
    const b = D.createElement('button'); b.type = 'button'
    b.className = 'sec-btn ' + (cls || '')
    b.textContent = text
    b.onclick = fn
    return b
  }

  function note (text, kind) {
    const n = D.createElement('div'); n.className = 'sec-note ' + (kind || '')
    n.textContent = text
    return n
  }

  function showPhrase (words, opts) {
    opts = opts || {}
    modal('عبارت بازیابی', (b, close) => {
      b.appendChild(note('این ۱۲ کلمه تنها راه بازگرداندن حساب شماست اگر رمز عبور را فراموش کنید. آن را روی کاغذ بنویسید و در جای امن نگه دارید. ما نسخهٔ اصلی آن را نگه نمی‌داریم و قابل بازیابی مجدد نیست.', 'warn'))
      const grid = D.createElement('div'); grid.className = 'phrase-grid'
      words.forEach((w, i) => {
        const c = D.createElement('div'); c.className = 'phrase-word'
        const n = D.createElement('span'); n.className = 'pw-n'; n.textContent = toFa(i + 1)
        const t = D.createElement('span'); t.className = 'pw-t'; t.textContent = w
        c.appendChild(n); c.appendChild(t)
        grid.appendChild(c)
      })
      b.appendChild(grid)
      const acts = D.createElement('div'); acts.className = 'sec-acts'
      acts.appendChild(btn('رونوشت', 'ghost', () => {
        try { navigator.clipboard.writeText(words.join(' ')); toast('عبارت رونوشت شد') } catch (e) {}
      }))
      acts.appendChild(btn('ذخیرهٔ فایل', 'ghost', () => {
        const blob = new Blob([words.join(' ')], { type: 'text/plain' })
        const a = D.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = 'recovery-phrase.txt'
        a.click()
      }))
      acts.appendChild(btn('نوشتم، ادامه', 'primary', () => { close(); verifyPhrase(words) }))
      b.appendChild(acts)
    }, { sticky: true, wide: true })
  }

  function verifyPhrase (words) {
    const idx = []
    while (idx.length < 3) {
      const r = Math.floor(Math.random() * words.length)
      if (!idx.includes(r)) idx.push(r)
    }
    idx.sort((a, b) => a - b)
    modal('تأیید عبارت بازیابی', (b, close) => {
      b.appendChild(note('برای اطمینان از اینکه عبارت را یادداشت کرده‌اید، کلمه‌های زیر را وارد کنید.'))
      const ins = idx.map((i) => {
        const f = field('کلمهٔ ' + toFa(i + 1), 'text')
        b.appendChild(f.wrap)
        return { i, input: f.input }
      })
      const err = note('', 'err'); b.appendChild(err)
      const acts = D.createElement('div'); acts.className = 'sec-acts'
      acts.appendChild(btn('بعداً', 'ghost', close))
      acts.appendChild(btn('تأیید', 'primary', async () => {
        const ok = ins.every((x) => x.input.value.trim().toLowerCase() === words[x.i])
        if (!ok) { err.textContent = 'کلمه‌ها درست نیستند؛ دوباره بررسی کنید.'; return }
        try {
          await api('recovery/confirm', { phrase: words.join(' ') })
          toast('عبارت بازیابی تأیید شد')
          close()
        } catch (e) { err.textContent = 'ثبت تأیید ناموفق بود.' }
      }))
      b.appendChild(acts)
    }, { sticky: true })
  }

  function toFa (n) {
    return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])
  }

  function forgotFlow () {
    modal('بازیابی حساب', (b, close) => {
      b.appendChild(note('اگر عبارت ۱۲ کلمه‌ای خود را دارید، می‌توانید رمز تازه‌ای تعیین کنید.'))
      const u = field('نام کاربری', 'text', 'مثلاً ali')
      const p = field('عبارت ۱۲ کلمه‌ای', 'text', 'کلمه‌ها را با فاصله وارد کنید')
      const np = field('رمز عبور تازه', 'password', 'حداقل ۸ کاراکتر')
      b.appendChild(u.wrap); b.appendChild(p.wrap); b.appendChild(np.wrap)
      const err = note('', 'err'); b.appendChild(err)
      const acts = D.createElement('div'); acts.className = 'sec-acts'
      acts.appendChild(btn('انصراف', 'ghost', close))
      acts.appendChild(btn('بازیابی', 'primary', async () => {
        err.textContent = ''
        if (np.input.value.length < 8) { err.textContent = 'رمز تازه حداقل ۸ کاراکتر باشد.'; return }
        try {
          const r = await api('recover', {
            username: u.input.value.trim(),
            phrase: p.input.value,
            newPassword: np.input.value
          })
          localStorage.setItem('token', r.token)
          close()
          toast('حساب بازیابی شد؛ عبارت تازه را ذخیره کنید')
          setTimeout(() => {
            showPhrase(r.recoveryWords || [])
            setTimeout(() => location.reload(), 100)
          }, 400)
        } catch (e) {
          err.textContent = (e && e.message) || 'بازیابی ناموفق بود؛ عبارت یا نام کاربری اشتباه است.'
        }
      }))
      b.appendChild(acts)
    })
  }

  function initForgotLink () {
    const form = $('auth-form')
    if (!form || $('forgot-link')) return
    const a = D.createElement('button')
    a.type = 'button'; a.id = 'forgot-link'; a.className = 'linklike'
    a.textContent = 'رمز عبور را فراموش کرده‌اید؟'
    a.onclick = forgotFlow
    const st = $('server-toggle')
    if (st && st.parentNode) st.parentNode.insertBefore(a, st)
    else form.appendChild(a)
  }

  async function securityCenter () {
    let st = {}
    try { st = await api('recovery') } catch (e) {}
    modal('امنیت و ورود', (b, close) => {
      const s1 = D.createElement('div'); s1.className = 'sec-sec'
      s1.appendChild(secHead('عبارت بازیابی'))
      s1.appendChild(note(st.saved
        ? 'عبارت بازیابی شما فعال و تأییدشده است.'
        : 'عبارت بازیابی هنوز تأیید نشده است. اگر آن را ندارید، عبارت تازه بسازید.',
      st.saved ? 'ok' : 'warn'))
      s1.appendChild(btn('ساخت عبارت تازه', 'ghost', () => {
        modal('ساخت عبارت تازه', (bb, cc) => {
          bb.appendChild(note('با ساخت عبارت تازه، عبارت قبلی از کار می‌افتد.'))
          const pw = field('رمز عبور فعلی', 'password')
          bb.appendChild(pw.wrap)
          const er = note('', 'err'); bb.appendChild(er)
          const ac = D.createElement('div'); ac.className = 'sec-acts'
          ac.appendChild(btn('انصراف', 'ghost', cc))
          ac.appendChild(btn('بساز', 'primary', async () => {
            try {
              const r = await api('recovery/new', { password: pw.input.value })
              cc(); close()
              showPhrase(r.recoveryWords || [])
            } catch (e) { er.textContent = 'رمز عبور نادرست است.' }
          }))
          bb.appendChild(ac)
        }, { sticky: true })
      }))
      b.appendChild(s1)

      const s2 = D.createElement('div'); s2.className = 'sec-sec'
      s2.appendChild(secHead('رمز دومرحله‌ای'))
      s2.appendChild(note(st.twoStep
        ? 'فعال است؛ هنگام ورود پس از رمز عبور پرسیده می‌شود.'
        : 'غیرفعال است. با فعال کردن آن، ورود به حساب دو لایه می‌شود.',
      st.twoStep ? 'ok' : ''))
      s2.appendChild(btn(st.twoStep ? 'تغییر یا غیرفعال کردن' : 'فعال کردن', 'ghost', () => {
        modal('رمز دومرحله‌ای', (bb, cc) => {
          const pw = field('رمز عبور فعلی', 'password')
          const cd = field('رمز دوم (خالی = غیرفعال)', 'password')
          const hn = field('یادآور (اختیاری)', 'text')
          bb.appendChild(pw.wrap); bb.appendChild(cd.wrap); bb.appendChild(hn.wrap)
          const er = note('', 'err'); bb.appendChild(er)
          const ac = D.createElement('div'); ac.className = 'sec-acts'
          ac.appendChild(btn('انصراف', 'ghost', cc))
          ac.appendChild(btn('ذخیره', 'primary', async () => {
            try {
              await api('twostep', { password: pw.input.value, code: cd.input.value, hint: hn.input.value })
              toast('تنظیم شد'); cc(); close(); securityCenter()
            } catch (e) { er.textContent = 'رمز عبور نادرست است یا رمز دوم کوتاه است.' }
          }))
          bb.appendChild(ac)
        }, { sticky: true })
      }))
      b.appendChild(s2)

      const s3 = D.createElement('div'); s3.className = 'sec-sec'
      s3.appendChild(secHead('دستگاه‌های فعال'))
      const list = D.createElement('div'); list.className = 'sess-list'
      list.textContent = 'در حال بارگذاری…'
      s3.appendChild(list)
      s3.appendChild(btn('خروج از همهٔ دستگاه‌های دیگر', 'danger', async () => {
        try { await api('sessions', { all: true }); toast('دستگاه‌های دیگر خارج شدند'); drawSessions(list) } catch (e) {}
      }))
      b.appendChild(s3)
      drawSessions(list)

      if ((st.loginHistory || []).length) {
        const s4 = D.createElement('div'); s4.className = 'sec-sec'
        s4.appendChild(secHead('تاریخچهٔ ورود'))
        const h = D.createElement('div'); h.className = 'hist-list'
        st.loginHistory.forEach((x) => {
          const r = D.createElement('div'); r.className = 'hist-row'
          const a = D.createElement('span'); a.textContent = (x.how || 'ورود') + ' — ' + (x.label || '')
          const t = D.createElement('span'); t.className = 'hist-t'; t.textContent = fmtTime(x.at || x.createdAt)
          r.appendChild(a); r.appendChild(t)
          h.appendChild(r)
        })
        s4.appendChild(h)
        b.appendChild(s4)
      }

      /* ---------- Sign-out ---------- */
      const s5 = D.createElement('div'); s5.className = 'sec-sec'
      s5.appendChild(secHead('خروج از حساب'))
      const ac2 = D.createElement('div'); ac2.className = 'sec-acts'
      ac2.appendChild(btn('خروج از این دستگاه', 'ghost', () => doLogout(false)))
      ac2.appendChild(btn('خروج از همه‌جا', 'danger', () => doLogout(true)))
      s5.appendChild(ac2)
      b.appendChild(s5)
    }, { wide: true })
  }

  function secHead (t) {
    const h = D.createElement('div'); h.className = 'sec-shead'; h.textContent = t; return h
  }

  function fmtTime (ts) {
    if (!ts) return ''
    try {
      return new Date(ts).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })
    } catch (e) { return '' }
  }

  async function drawSessions (host) {
    try {
      const r = await api('sessions')
      host.innerHTML = ''
      ;(r.sessions || []).forEach((s) => {
        const row = D.createElement('div'); row.className = 'sess-row' + (s.current ? ' cur' : '')
        const m = D.createElement('div'); m.className = 'sess-main'
        const n = D.createElement('div'); n.className = 'sess-name'
        n.textContent = (s.label || 'دستگاه ناشناس') + (s.current ? ' — همین دستگاه' : '')
        const sub = D.createElement('div'); sub.className = 'sess-sub'
        sub.textContent = [s.ip, s.how, fmtTime(s.lastActive || s.createdAt)].filter(Boolean).join(' · ')
        m.appendChild(n); m.appendChild(sub)
        row.appendChild(m)
        if (!s.current) {
          const x = D.createElement('button'); x.type = 'button'; x.className = 'sess-x'
          x.textContent = 'خروج'
          x.onclick = async () => { await api('sessions', { deviceId: s.deviceId }); drawSessions(host) }
          row.appendChild(x)
        }
        host.appendChild(row)
      })
      if (!host.children.length) host.textContent = 'دستگاهی ثبت نشده است.'
    } catch (e) { host.textContent = 'بارگذاری ناموفق بود.' }
  }

  async function doLogout (all) {
    try { await api('logout', all ? { all: true } : {}) } catch (e) {}
    localStorage.removeItem('token')
    location.reload()
  }

  function injectSecurityRow () {
    const body = $('settings-body')
    if (!body || body.querySelector('.set-row.sec-row') || !['main','privacyPage'].includes(body.dataset.page)) return
    const rows = body.querySelectorAll('.set-row')
    if (!rows.length) return
    const el = D.createElement('div')
    el.className = 'set-row sec-row'
    const isEn = window.I18N && window.I18N.lang() === 'en' /* v14.0.87: `W` was undefined here (ReferenceError) */
    el.innerHTML =
      '<span class="sr-icon">' + ic('lock', 22) + '</span>' +
      '<div class="sr-main"><div>' + (isEn ? 'Security and login' : 'امنیت و ورود') + '</div>' +
      '<div class="sr-sub">' + (isEn ? 'Recovery phrase, Two-step password, Devices' : 'عبارت بازیابی، رمز دومرحله‌ای، دستگاه‌ها') + '</div></div>'
    el.onclick = securityCenter
    const ref = rows[Math.min(2, rows.length - 1)]
    ref.parentNode.insertBefore(el, ref.nextSibling)
  }

  function watchSettings () {
    const s = $('settings')
    if (!s || s.__secObs) return
    s.__secObs = true
    new MutationObserver(() => {
      if (!s.classList.contains('hidden')) setTimeout(injectSecurityRow, 30)
    }).observe(s, { attributes: true, attributeFilter: ['class'], subtree: false })
    const body = $('settings-body')
    if (body) new MutationObserver(() => setTimeout(injectSecurityRow, 10)).observe(body, { childList: true })
  }

  async function recoveryNudge () {
    if (sessionStorage.getItem('recNudge')) return
    sessionStorage.setItem('recNudge', '1')
    try {
      const until = Number(localStorage.getItem('recNudgeSnooze') || 0)
      if (until && Date.now() < until) return
      const st = await api('recovery')
      if (!st || !st.hasPhrase || st.saved) return
      const snooze = () => {
        try { localStorage.setItem('recNudgeSnooze', String(Date.now() + 7 * 24 * 3600 * 1000)) } catch (e) {}
      }
      const show = () => {
        const chatOpen = !!(window.S && window.S.active) || D.body.classList.contains('chat-open') ||
          !!(D.getElementById('main') && D.getElementById('main').classList.contains('chat-open'))
        if (chatOpen) return
        modal('حساب خود را ایمن کنید', (b, close) => {
          b.appendChild(note('برای اینکه در صورت فراموشی رمز عبور دسترسی خود را از دست ندهید، یک عبارت بازیابی ۱۲ کلمه‌ای بسازید و ذخیره کنید.', 'warn'))
          const acts = D.createElement('div'); acts.className = 'sec-acts'
          acts.appendChild(btn('بعداً', 'ghost', () => { snooze(); close() }))
          acts.appendChild(btn('برو به امنیت', 'primary', () => { snooze(); close(); securityCenter() }))
          b.appendChild(acts)
        })
      }
      setTimeout(show, 2500)
    } catch (e) {}
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initKeys () {
    D.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault(); doLogout(false)
      }
      if (e.ctrlKey && e.shiftKey && (e.key === 'G' || e.key === 'g')) {
        e.preventDefault(); gifPanel()
      }
    })
  }

  function initCacheBust () {
    setInterval(() => { MEN.cache.clear() }, 5 * 60 * 1000)
  }

  /* ---------- Boot ---------- */
  function boot () {
    try { wrapRichText() } catch (e) {}
    try { initMentionEvents() } catch (e) {}
    try { initForgotLink() } catch (e) {}
    try { initKeys() } catch (e) {}
    try { initCacheBust() } catch (e) {}
    const t = setInterval(() => {
      if (!localStorage.getItem('token')) return
      try { observeMessages() } catch (e) {}
      try { initMentionHint() } catch (e) {}
      try { initGifButton() } catch (e) {}
      try { watchSettings() } catch (e) {}
      try { decorateGifs() } catch (e) {}
      if ($('input') && $('messages')) {
        clearInterval(t)
        recoveryNudge()
      }
    }, 600)
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()

  window.TG9 = {
    scanMentions, securityCenter, gifPanel, saveGif, loadGifs, sendGif,
    gifDims,
    showPhrase, forgotFlow, doLogout, MEN
  }
})()
