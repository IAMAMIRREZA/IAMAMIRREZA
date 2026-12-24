(function () {
  'use strict'

  const $ = (id) => document.getElementById(id)
  const esc = (s) => String(s == null ? '' : s)
  const faNum = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d])

  /*
   * ============================================================
   * ============================================================
   */

  const SHORT = {
    smile: '🙂', grin: '😀', joy: '😂', laugh: '😆', wink: '😉', heart: '❤️',
    kiss: '😘', cool: '😎', cry: '😢', sad: '😔', angry: '😠', ok: '👌',
    up: '👍', down: '👎', clap: '👏', pray: '🙏', fire: '🔥', star: '⭐',
    party: '🎉', gift: '🎁', check: '✅', cross: '❌', warn: '⚠️', idea: '💡',
    clock: '⏰', phone: '📱', mail: '✉️', pin: '📌', link: '🔗', lock: '🔒',
    key: '🔑', rocket: '🚀', coffee: '☕', pizza: '🍕', cake: '🎂', sun: '☀️',
    moon: '🌙', rain: '🌧️', snow: '❄️', car: '🚗', plane: '✈️', home: '🏠',
    work: '💼', book: '📖', music: '🎵', game: '🎮', ball: '⚽', money: '💰',
    chart: '📈', bug: '🐞', eyes: '👀', hi: '👋', muscle: '💪', brain: '🧠',
    sleep: '😴', think: '🤔', shrug: '🤷', hundred: '💯'
  }

  function makeCodeBlock (code) {
    const wrap = document.createElement('div')
    wrap.className = 'md-pre'
    const pre = document.createElement('pre')
    pre.textContent = code.replace(/\n+$/, '')
    pre.setAttribute('dir', 'ltr')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'md-copy'
    btn.textContent = 'کپی'
    btn.onclick = (ev) => {
      ev.stopPropagation()
      try {
        navigator.clipboard.writeText(pre.textContent)
        btn.textContent = 'کپی شد'
        setTimeout(() => { btn.textContent = 'کپی' }, 1400)
      } catch (e) {}
    }
    wrap.appendChild(btn)
    wrap.appendChild(pre)
    return wrap
  }

  const INLINE = /(\[[^\]\n]+\]\((?:https?:\/\/|\/)[^\)\s]+\))|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(~~[^~\n]+~~)|(`[^`\n]+`)|(\|\|[^|\n]+\|\|)|(https?:\/\/[^\s]+)|(@[A-Za-z0-9_]{2,32})|(#[\wآ-ی_]{2,40})/g

  function inlineInto (parent, text, depth) {
    depth = depth || 0
    if (depth > 6) { parent.appendChild(document.createTextNode(text)); return }
    let last = 0
    let m
    const rx = new RegExp(INLINE.source, 'g')
    while ((m = rx.exec(text)) !== null) {
      if (m[0] === '') { rx.lastIndex++; continue }
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)))
      const tok = m[0]
      let node
      if (m[1]) {
        const linkMatch = /^\[([^\]\n]+)\]\(([^\)\s]+)\)$/.exec(tok)
        if (linkMatch) {
          node = document.createElement('a')
          node.className = 'md-link'
          node.href = linkMatch[2]
          node.textContent = linkMatch[1]
          node.target = '_blank'
          node.rel = 'noopener noreferrer'
        }
      }
      else if (m[2]) { node = document.createElement('b'); node.className = 'md-b'; inlineInto(node, tok.slice(2, -2), depth + 1) }
      else if (m[3]) { node = document.createElement('i'); node.className = 'md-i'; inlineInto(node, tok.slice(2, -2), depth + 1) }
      else if (m[4]) { node = document.createElement('s'); node.className = 'md-s'; inlineInto(node, tok.slice(2, -2), depth + 1) }
      else if (m[5]) { node = document.createElement('code'); node.className = 'md-code'; node.textContent = tok.slice(1, -1); node.setAttribute('dir', 'ltr') }
      else if (m[6]) {
        node = document.createElement('span'); node.className = 'md-spoiler'
        node.title = (window.I18N && I18N.lang() === 'en') ? 'Click to reveal' : 'برای نمایش کلیک کنید'
        const inner = document.createElement('span'); inner.className = 'spoiler-inner'
        inlineInto(inner, tok.slice(2, -2), depth + 1)
        node.appendChild(inner)
        const reveal = (ev) => {
          ev.stopPropagation()
          node.classList.add('shown')
        }
        node.addEventListener('pointerup', reveal)
        node.addEventListener('click', reveal)
      } else if (m[7]) {
        node = document.createElement('a'); node.className = 'md-link'
        node.href = tok; node.textContent = tok; node.target = '_blank'; node.rel = 'noopener'
        node.setAttribute('dir', 'ltr')
      } else if (m[8]) {
        node = document.createElement('span'); node.className = 'md-mention'
        node.textContent = tok
        node.onclick = async (ev) => {
          ev.stopPropagation()
          try {
            const r = await window.api('username?u=' + encodeURIComponent(tok.slice(1)))
            if (r && r.user && typeof window.openUserChat === 'function') window.openUserChat(r.user)
            else if (typeof window.toast === 'function') window.toast('کاربری با این شناسه پیدا نشد')
          } catch (e) {}
        }
      } else {
        node = document.createElement('span'); node.className = 'md-tag'
        node.textContent = tok
        node.onclick = (ev) => {
          ev.stopPropagation()
          const s = $('search')
          if (s) { s.value = tok.slice(1); s.dispatchEvent(new Event('input', { bubbles: true })); s.focus() }
        }
      }
      if (node) parent.appendChild(node)
      last = m.index + tok.length
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)))
  }

  function richText (text) {
    const frag = document.createDocumentFragment()
    let src = esc(text)
    src = src.replace(/:([a-z0-9_]{2,16}):/gi, (all, k) => (SHORT[k.toLowerCase()] || all))
    const chunks = src.split(/```/g)
    for (let i = 0; i < chunks.length; i++) {
      if (i % 2 === 1) { frag.appendChild(makeCodeBlock(chunks[i])); continue }
      const lines = chunks[i].split('\n')
      for (let j = 0; j < lines.length; j++) {
        const ln = lines[j]
        if (/^###\s+/.test(ln)) {
          const h = document.createElement('div')
          h.className = 'md-h3'
          h.setAttribute('dir', 'auto')
          inlineInto(h, ln.replace(/^###\s+/, ''), 1)
          frag.appendChild(h)
        } else if (/^##\s+/.test(ln)) {
          const h = document.createElement('div')
          h.className = 'md-h2'
          h.setAttribute('dir', 'auto')
          inlineInto(h, ln.replace(/^##\s+/, ''), 1)
          frag.appendChild(h)
        } else if (/^#\s+/.test(ln)) {
          const h = document.createElement('div')
          h.className = 'md-h1'
          h.setAttribute('dir', 'auto')
          inlineInto(h, ln.replace(/^#\s+/, ''), 1)
          frag.appendChild(h)
        } else if (/^>\s?/.test(ln)) {
          const q = document.createElement('div')
          q.className = 'md-quote'
          q.setAttribute('dir', 'auto')
          inlineInto(q, ln.replace(/^>\s?/, ''), 1)
          frag.appendChild(q)
        } else if (/^[•\-*]\s+/.test(ln)) {
          const li = document.createElement('div')
          li.className = 'md-li'
          li.setAttribute('dir', 'auto')
          inlineInto(li, ln.replace(/^[•\-*]\s+/, ''), 1)
          frag.appendChild(li)
        } else if (/^\|(.+)\|$/.test(ln) && !/^\|\|.*\|\|$/.test(ln.trim())) {
          const tblLines = [ln]
          while (j + 1 < lines.length && /^\|(.+)\|$/.test(lines[j + 1]) && !/^\|\|.*\|\|$/.test(lines[j + 1].trim())) {
            j++
            tblLines.push(lines[j])
          }
          const hasSep = tblLines.some(tl => /^\|[-:\s|]+\|$/.test(tl))
          if (hasSep || (tblLines.length > 1 && tblLines.some(tl => tl.split('|').length > 3))) {
            const wrap = document.createElement('div')
            wrap.className = 'md-table-wrap'
            const tbl = document.createElement('table')
            tbl.className = 'md-table'
            let isHeader = true
            for (const tl of tblLines) {
              if (/^\|[-:\s|]+\|$/.test(tl)) { isHeader = false; continue }
              const tr = document.createElement('tr')
              const cells = tl.split('|').slice(1, -1)
              for (const c of cells) {
                const td = document.createElement(isHeader ? 'th' : 'td')
                inlineInto(td, c.trim(), 1)
                tr.appendChild(td)
              }
              tbl.appendChild(tr)
              isHeader = false
            }
            wrap.appendChild(tbl)
            frag.appendChild(wrap)
          } else {
            for (let k = 0; k < tblLines.length; k++) {
              inlineInto(frag, tblLines[k])
              if (k < tblLines.length - 1) frag.appendChild(document.createElement('br'))
            }
          }
        } else {
          inlineInto(frag, ln)
        }
        if (j < lines.length - 1) frag.appendChild(document.createElement('br'))
      }
    }
    return frag
  }

  try { window.linkify = richText } catch (e) {}

  /*
   * ============================================================
   * ============================================================
   */

  const EMOJI_ONLY = /^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}\u{200D}\u{20E3}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]|\s)+$/u

  function countEmoji (s) {
    try { return Array.from(new Intl.Segmenter('fa', { granularity: 'grapheme' }).segment(s.trim())).filter(x => x.segment.trim()).length }
    catch (e) { return s.trim().length }
  }

  function linkCard (url, box) {
    try {
      const u = new URL(url)
      const card = document.createElement('a')
      card.className = 'lnk-card'
      card.href = url; card.target = '_blank'; card.rel = 'noopener'
      const bar = document.createElement('span'); bar.className = 'lnk-bar'
      const bx = document.createElement('span'); bx.className = 'lnk-box'
      const h = document.createElement('span'); h.className = 'lnk-host'; h.textContent = u.hostname.replace(/^www\./, '')
      const p = document.createElement('span'); p.className = 'lnk-path'
      let path = u.pathname + u.search
      try { path = decodeURIComponent(path) } catch (e) {}
      p.textContent = path.slice(0, 90)
      bx.appendChild(h)
      if (path && path !== '/') bx.appendChild(p)
      card.appendChild(bar); card.appendChild(bx)
      box.appendChild(card)
    } catch (e) {}
  }

  let TITLE_FMT = null
  function titleFmt () {
    if (!TITLE_FMT) {
      TITLE_FMT = new Intl.DateTimeFormat('fa-IR', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      })
    }
    return TITLE_FMT
  }

  function decorate (el, m) {
    if (!el || !el.querySelector) return el
    const bubble = el.classList && el.classList.contains('bubble') ? el : el.querySelector('.bubble')
    const txt = el.querySelector('.text')

    // Emoji-only sizing is owned by renderMsg, including replies and channel rules.

    if (txt && m && m.text && m.text.length > 620) {
      txt.classList.add('clamped')
      const b = document.createElement('button')
      b.type = 'button'; b.className = 'more-btn'; b.textContent = 'نمایش بیشتر'
      b.onclick = (ev) => {
        ev.stopPropagation()
        const on = txt.classList.toggle('clamped')
        b.textContent = on ? 'نمایش بیشتر' : 'نمایش کمتر'
      }
      txt.parentNode.insertBefore(b, txt.nextSibling)
    }

    if (txt && m && m.text && !m.media) {
      const mm = m.text.match(/https?:\/\/[^\s]+/)
      if (mm) linkCard(mm[0], txt.parentNode)
    }

    const meta = el.querySelector('.meta')
    if (meta && m && m.sentAt) {
      /* v14.0.89: one shared formatter — toLocaleString() with options built
         a new Intl.DateTimeFormat for every bubble (the costliest part of
         opening a chat) */
      try { meta.title = titleFmt().format(new Date(m.sentAt)) } catch (e) {}
    }

    if (bubble && m) {
      bubble.addEventListener('dblclick', async (ev) => {
        ev.preventDefault(); ev.stopPropagation()
        try {
          const pop = document.createElement('span')
          pop.className = 'react-pop'; pop.textContent = '❤'
          bubble.appendChild(pop)
          setTimeout(() => pop.remove(), 900)
          const cid = window.S && window.S.current
          if (cid) await window.api('react', { chatId: cid, seq: m.seq, emoji: 'like' })
        } catch (e) {}
      })
    }

    if (bubble && m && typeof window.startReply === 'function') {
      let x0 = 0, y0 = 0, act = false, triggered = false
      el.addEventListener('touchstart', (e) => {
        if (!e.touches[0]) return
        x0 = e.touches[0].clientX
        y0 = e.touches[0].clientY
        act = true
        triggered = false
      }, { passive: true })
      el.addEventListener('touchmove', (e) => {
        if (!act || !e.touches[0]) return
        const dx = e.touches[0].clientX - x0
        const dy = Math.abs(e.touches[0].clientY - y0)
        if (dy > Math.abs(dx) && dy > 20) {
          act = false
          bubble.style.transform = ''
          return
        }
        if (dx > 0) {
          const shift = Math.min(dx * 0.75, 48)
          bubble.style.transform = 'translateX(' + shift + 'px)'
          if (dx > 30 && !triggered) {
            triggered = true
          }
        } else {
          bubble.style.transform = ''
        }
      }, { passive: true })
      el.addEventListener('touchend', (e) => {
        const dx = (e.changedTouches[0] ? e.changedTouches[0].clientX : x0) - x0
        bubble.style.transition = 'transform .18s ease-out'
        bubble.style.transform = ''
        setTimeout(() => { bubble.style.transition = '' }, 200)
        if (act && (triggered || dx > 28)) {
          try { window.startReply(m) } catch (err) {}
        }
        act = false
        triggered = false
      }, { passive: true })
    }

    el.querySelectorAll && el.querySelectorAll('img.photo').forEach((img) => {
      try {
        img.loading = 'lazy'
        img.decoding = 'async'
        img.classList.add('fade-in')
        if (img.complete) img.classList.add('ready')
        else img.addEventListener('load', () => img.classList.add('ready'), { once: true })
      } catch (e) {}
    })

    return el
  }

  if (typeof window.renderMsg === 'function') {
    const orig = window.renderMsg
    window.renderMsg = function (m, c, grp) {
      const el = orig.apply(this, arguments)
      try { return decorate(el, m) } catch (e) { return el }
    }
  }

  /* ============================================================ */

  let MV = null

  function src (u) {
    if (!u) return ''
    try { if (typeof window.abs === 'function') return window.abs(u) } catch (e) {}
    return u
  }

  const svg = (n, s) => (typeof window.icon === 'function' ? window.icon(n, s || 20) : '')

  function buildViewer () {
    if (MV) return MV
    const root = document.createElement('div')
    root.className = 'mv8'
    root.innerHTML =
      '<div class="mv8-scrim"></div>' +
      '<div class="mv8-head">' +
        '<span class="mv8-count"></span>' +
        '<span class="mv8-acts">' +
          '<button type="button" class="mv8-ib" data-a="zin" title="بزرگ‌نمایی" aria-label="بزرگ‌نمایی">' + svg('plus', 19) + '</button>' +
          '<button type="button" class="mv8-ib" data-a="zout" title="کوچک‌نمایی" aria-label="کوچک‌نمایی">' + svg('minus', 19) + '</button>' +
          '<button type="button" class="mv8-ib" data-a="rot" title="چرخش" aria-label="چرخش">' + svg('rotate', 19) + '</button>' +
          '<button type="button" class="mv8-ib" data-a="dl" title="دانلود" aria-label="دانلود">' + svg('download', 19) + '</button>' +
          '<button type="button" class="mv8-ib" data-a="external" title="Open in browser or external player" aria-label="Open in browser or external player">' + svg('link',19) + '</button>' +
          '<button type="button" class="mv8-ib mv8-x" data-a="close" title="بستن" aria-label="بستن">' + svg('close', 19) + '</button>' +
        '</span>' +
      '</div>' +
      '<button type="button" class="mv8-nav prev" title="قبلی" aria-label="قبلی">' + svg('chevronEnd', 24) + '</button>' +
      '<button type="button" class="mv8-nav next" title="بعدی" aria-label="بعدی">' + svg('chevronStart', 24) + '</button>' +
      '<div class="mv8-stage"></div>' +
      '<div class="mv8-vc" hidden>' +
        '<button type="button" class="mv8-vb play" data-v="play" aria-label="پخش">' + svg('play', 22) + '</button>' +
        '<span class="mv8-t cur">۰:۰۰</span>' +
        '<div class="mv8-seek"><i class="mv8-buf"></i><i class="mv8-fill"></i><b class="mv8-knob"></b></div>' +
        '<span class="mv8-t dur">۰:۰۰</span>' +
        '<button type="button" class="mv8-vb" data-v="mute" aria-label="صدا">' + svg('volume', 20) + '</button>' +
        '<button type="button" class="mv8-vb rate" data-v="rate" aria-label="سرعت پخش">۱×</button>' +
        '<button type="button" class="mv8-vb" data-v="full" aria-label="تمام‌صفحه">' + svg('expand', 20) + '</button>' +
      '</div>' +
      '<div class="mv8-cap"></div>' +
      '<div class="mv8-strip" hidden></div>'
    document.body.appendChild(root)
    MV = root
    return root
  }

  const state = {
    list: [], i: 0, zoom: 1, rot: 0, x: 0, y: 0,
    from: null,
    video: null,
    hideTimer: 0,
    rate: 1, heldRate: null, suppressClickUntil: 0
  }

  function applyTransform () {
    const el = MV.querySelector('.mv8-media')
    if (!el) return
    el.style.transform = 'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.zoom + ') rotate(' + state.rot + 'deg)'
  }

  const fa = n => (typeof window.faNum === 'function' ? window.faNum(n) : String(n))

  function clock (s) {
    s = Math.max(0, Math.floor(s || 0))
    const m = Math.floor(s / 60)
    const r = s % 60
    return fa(m + ':' + (r < 10 ? '0' : '') + r)
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  function heroIn (el, from) {
    if (!from || !el || (window.Web14024 && !Web14024.motionOK())) return
    let r
    try { r = el.getBoundingClientRect() } catch (e) { return }
    if (!r.width || !r.height) return
    const sx = from.width / r.width
    const sy = from.height / r.height
    const s = Math.max(0.05, Math.min(sx, sy))
    const dx = (from.left + from.width / 2) - (r.left + r.width / 2)
    const dy = (from.top + from.height / 2) - (r.top + r.height / 2)
    el.style.transition = 'none'
    el.style.transformOrigin = 'center center'
    el.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')'
    el.style.opacity = '0.35'
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transition = 'transform .3s cubic-bezier(.16,1,.3,1), opacity .22s ease'
      el.style.transform = ''
      el.style.opacity = '1'
      setTimeout(() => {
        el.style.transition = ''
        el.style.transformOrigin = ''
        applyTransform()
      }, 320)
    }))
  }

  function heroOut (done) {
    const el = MV && MV.querySelector('.mv8-media')
    const from = state.from
    if (!el || !from || (window.Web14024 && !Web14024.motionOK())) { done(); return }
    let r
    try { r = el.getBoundingClientRect() } catch (e) { done(); return }
    if (!r.width || !r.height) { done(); return }
    const s = Math.max(0.05, Math.min(from.width / r.width, from.height / r.height))
    const dx = (from.left + from.width / 2) - (r.left + r.width / 2)
    const dy = (from.top + from.height / 2) - (r.top + r.height / 2)
    el.style.transition = 'transform .24s cubic-bezier(.3,0,.7,1), opacity .2s ease'
    el.style.transformOrigin = 'center center'
    el.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')'
    el.style.opacity = '0'
    setTimeout(done, 250)
  }

  /*
   * ============================================================
   * ============================================================
   */
  function buildStrip (root) {
    const strip = root.querySelector('.mv8-strip')
    if (state.list.length < 2) { strip.hidden = true; strip.innerHTML = ''; return }
    strip.hidden = false
    if (strip.__n === state.list.length && strip.__url === state.list[0].url) {
      markStrip(strip)
      return
    }
    strip.__n = state.list.length
    strip.__url = state.list[0].url
    strip.innerHTML = ''
    state.list.forEach((it, idx) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'mv8-th'
      b.setAttribute('data-i', String(idx))
      if (it.kind === 'video') {
        b.classList.add('vid')
        const v = document.createElement('video')
        v.src = src(it.url); v.muted = true; v.preload = 'metadata'
        v.playsInline = true
        b.appendChild(v)
      } else {
        const im = document.createElement('img')
        im.src = src(it.url); im.alt = ''; im.loading = 'lazy'
        b.appendChild(im)
      }
      strip.appendChild(b)
    })
    markStrip(strip)
  }

  function markStrip (strip) {
    const kids = strip.querySelectorAll('.mv8-th')
    for (let k = 0; k < kids.length; k++) {
      const on = Number(kids[k].getAttribute('data-i')) === state.i
      kids[k].classList.toggle('on', on)
      if (on) {
        try { kids[k].scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) } catch (e) {}
      }
    }
  }

  /*
   * ============================================================
   * ============================================================
   */
  function vcShow () {
    if (!MV) return
    MV.classList.add('ui-on')
    clearTimeout(state.hideTimer)
    const v = state.video
    if (v && v.paused) return
    state.hideTimer = setTimeout(() => {
      if (MV) MV.classList.remove('ui-on')
    }, 2500)
  }

  function bindVideo (v) {
    state.video = v
    const root = MV
    const vc = root.querySelector('.mv8-vc')
    vc.hidden = false
    root.classList.add('is-video')
    const cur = vc.querySelector('.mv8-t.cur')
    const dur = vc.querySelector('.mv8-t.dur')
    const fill = vc.querySelector('.mv8-fill')
    const buf = vc.querySelector('.mv8-buf')
    const knob = vc.querySelector('.mv8-knob')
    const play = vc.querySelector('[data-v="play"]')

    try { v.playbackRate = state.rate } catch(e) { state.rate = 1; v.playbackRate = 1 }
    vc.querySelector('.rate').textContent = fa(state.rate) + '×'

    const paint = () => {
      const d = v.duration || 0
      const p = d ? (v.currentTime / d) : 0
      fill.style.width = (p * 100).toFixed(2) + '%'
      knob.style.insetInlineStart = (p * 100).toFixed(2) + '%'
      cur.textContent = clock(v.currentTime)
      if (d) dur.textContent = clock(d)
      try {
        if (v.buffered.length) {
          buf.style.width = ((v.buffered.end(v.buffered.length - 1) / (d || 1)) * 100).toFixed(2) + '%'
        }
      } catch (e) {}
    }
    v.addEventListener('timeupdate', paint)
    v.addEventListener('loadedmetadata', paint)
    v.addEventListener('progress', paint)
    v.addEventListener('play', () => {
      play.innerHTML = svg('pause', 22)
      root.classList.add('playing')
      vcShow()
    })
    v.addEventListener('pause', () => {
      play.innerHTML = svg('play', 22)
      root.classList.remove('playing')
      vcShow()
    })
    v.addEventListener('ended', () => { play.innerHTML = svg('play', 22); root.classList.remove('playing') })
    paint()
  }

  function wireVideoControls (root) {
    const vc = root.querySelector('.mv8-vc')
    const seek = vc.querySelector('.mv8-seek')
    const ratePanel = document.createElement('div'); ratePanel.className = 'w14-rate-panel'; ratePanel.hidden = true
    const slider = document.createElement('input'); slider.type = 'range'; slider.min = '.25'; slider.max = '10'; slider.step = '.05'; slider.value = state.rate; slider.setAttribute('aria-label', 'Playback speed')
    const decimal = document.createElement('input'); decimal.type = 'number'; decimal.min = '.25'; decimal.max = '10'; decimal.step = '.01'; decimal.value = state.rate; decimal.setAttribute('aria-label', 'Exact playback speed')
    const close = document.createElement('button'); close.type='button'; close.textContent='×'; close.setAttribute('aria-label','Close speed controls'); close.onclick=()=>{ratePanel.hidden=true}
    ratePanel.append(slider, decimal, close); root.appendChild(ratePanel)
    const setRate = n => {
      n = Number(n); if(!Number.isFinite(n) || n < .25 || n > 10)return false
      try { if(state.video)state.video.playbackRate = n; state.rate = n; slider.value=n;decimal.value=n;vc.querySelector('.rate').textContent=fa(n)+'×';return true } catch(e) { if(window.toast)window.toast('This playback speed is not supported by this browser.');return false }
    }
    slider.oninput=()=>setRate(slider.value);decimal.onchange=()=>{if(!setRate(decimal.value))decimal.value=state.rate}
    const rateButton=vc.querySelector('.rate');let hold=0,active=false,startX=0,original=1
    rateButton.addEventListener('pointerdown',e=>{if(e.button!==0)return;startX=e.clientX;original=state.rate;hold=setTimeout(()=>{active=true;ratePanel.hidden=false;setRate(2);try{rateButton.setPointerCapture(e.pointerId)}catch(_){}},450)})
    rateButton.addEventListener('pointermove',e=>{if(!active)return;e.preventDefault();setRate(Math.round(Math.max(.25,Math.min(10,2+(e.clientX-startX)/45))*20)/20)})
    const endHold=()=>{clearTimeout(hold);if(active){active=false;setRate(original);state.suppressClickUntil=Date.now()+400;ratePanel.hidden=true}}
    rateButton.addEventListener('pointerup',endHold);rateButton.addEventListener('pointercancel',endHold);rateButton.addEventListener('pointerleave',()=>{if(!active)clearTimeout(hold)})
    rateButton.title='0.25–10× · Hold and drag for temporary speed'

    vc.addEventListener('click', (e) => {
      const b = e.target.closest('.mv8-vb')
      if (!b) return
      e.stopPropagation()
      const v = state.video
      if (!v) return
      if (Date.now() < state.suppressClickUntil) return
      const a = b.getAttribute('data-v')
      if (a === 'play') { if (v.paused) v.play().catch(() => {}); else v.pause() }
      else if (a === 'mute') {
        v.muted = !v.muted
        b.innerHTML = svg(v.muted ? 'volumeOff' : 'volume', 20)
      } else if (a === 'rate') {
        const panel = root.querySelector('.w14-rate-panel'); panel.hidden = !panel.hidden
        panel.querySelector('input[type=range]').value = state.rate; panel.querySelector('input[type=number]').value = state.rate
      } else if (a === 'full') {
        const stage = root.querySelector('.mv8-stage')
        const host = document.fullscreenElement ? document : (stage || root)
        try {
          if (document.fullscreenElement) document.exitFullscreen()
          else if (host.requestFullscreen) host.requestFullscreen()
        } catch (err) {}
      }
      vcShow()
    })

    let dragSeek = false
    const at = (e) => {
      const r = seek.getBoundingClientRect()
      let p = (e.clientX - r.left) / Math.max(1, r.width)
      if (getComputedStyle(seek).direction === 'rtl') p = 1 - p
      return Math.max(0, Math.min(1, p))
    }
    const apply = (e) => {
      const v = state.video
      if (!v || !v.duration) return
      v.currentTime = at(e) * v.duration
    }
    seek.addEventListener('pointerdown', (e) => {
      dragSeek = true
      try { seek.setPointerCapture(e.pointerId) } catch (err) {}
      apply(e); e.stopPropagation()
    })
    seek.addEventListener('pointermove', (e) => { if (dragSeek) { apply(e); e.stopPropagation() } })
    const stopSeek = () => { dragSeek = false }
    seek.addEventListener('pointerup', stopSeek)
    seek.addEventListener('pointercancel', stopSeek)

    root.addEventListener('pointermove', () => { if (state.video) vcShow() })
  }

  function showAt (i) {
    const root = buildViewer()
    const item = state.list[i]
    if (!item) return
    const first = state.i === i && !root.classList.contains('on')
    state.i = i; state.zoom = 1; state.rot = 0; state.x = 0; state.y = 0
    const stage = root.querySelector('.mv8-stage')
    stage.innerHTML = ''
    const speedPanel = root.querySelector('.w14-rate-panel'); if(speedPanel)speedPanel.hidden=true
    stage.classList.remove('loading', 'failed')
    if (state.video) { try { state.video.pause() } catch (e) {} state.video = null }
    root.querySelector('.mv8-vc').hidden = true
    root.classList.remove('is-video', 'playing')

    let el
    if (item.kind === 'video') {
      el = document.createElement('video')
      el.src = src(item.url)
      el.controls = false
      el.autoplay = true
      el.playsInline = true; el.setAttribute('playsinline', '')
      el.preload = 'metadata'
      if (item.gif) { el.loop = true; el.muted = true }
      el.addEventListener('loadedmetadata', () => stage.classList.remove('loading'), { once: true })
      el.addEventListener('error', () => {
        stage.classList.remove('loading')
        stage.classList.add('failed')
        const p = document.createElement('div')
        p.className = 'mv8-err'
        p.textContent = 'بارگیری ناموفق بود'
        stage.appendChild(p)
      }, { once: true })
      stage.classList.add('loading')
    } else {
      el = document.createElement('img')
      el.src = src(item.url); el.alt = item.caption || ''
      el.draggable = false
      stage.classList.add('loading')
      el.addEventListener('load', () => stage.classList.remove('loading'), { once: true })
      el.addEventListener('error', () => {
        stage.classList.remove('loading')
        stage.classList.add('failed')
        const p = document.createElement('div')
        p.className = 'mv8-err'
        p.textContent = 'عکس بارگیری نشد'
        stage.appendChild(p)
      }, { once: true })
    }
    if (item.width > 0 && item.height > 0) {
      el.setAttribute('width', String(item.width))
      el.setAttribute('height', String(item.height))
    } else {
      const grab = () => {
        const nw = el.naturalWidth || el.videoWidth || 0
        const nh = el.naturalHeight || el.videoHeight || 0
        if (nw > 0 && nh > 0) {
          el.setAttribute('width', String(nw))
          el.setAttribute('height', String(nh))
        }
      }
      el.addEventListener('load', grab, { once: true })
      el.addEventListener('loadedmetadata', grab, { once: true })
    }
    el.className = 'mv8-media'
    stage.appendChild(el)
    if (item.kind === 'video' && !item.gif) bindVideo(el)

    const cap = item.caption || ''
    root.querySelector('.mv8-cap').textContent = cap
    root.classList.toggle('has-cap', !!cap)
    root.querySelector('.mv8-count').textContent = state.list.length > 1
      ? fa(i + 1) + (window.I18N && I18N.lang() === 'en' ? ' of ' : ' از ') + fa(state.list.length) : ''
    if(item.sentAt)root.querySelector('.mv8-count').textContent += ' · ' + new Date(item.sentAt).toLocaleDateString(window.I18N && I18N.lang() === 'en' ? 'en-US' : 'fa-IR')
    root.querySelector('.mv8-nav.prev').style.display = i > 0 ? '' : 'none'
    root.querySelector('.mv8-nav.next').style.display = i < state.list.length - 1 ? '' : 'none'
    buildStrip(root)
    applyTransform()
    vcShow()
    return el
  }

  function closeViewer () {
    if (!MV) return
    const done = () => {
      MV.classList.remove('on', 'ui-on', 'is-video', 'playing')
      document.body.classList.remove('mv8-open')
      const stage = MV.querySelector('.mv8-stage')
      if (stage) { stage.innerHTML = ''; stage.classList.remove('loading', 'failed') }
      const strip = MV.querySelector('.mv8-strip')
      if (strip) { strip.hidden = true; strip.innerHTML = ''; strip.__n = 0; strip.__url = '' }
      MV.querySelector('.mv8-vc').hidden = true
      state.from = null
      state.video = null
      clearTimeout(state.hideTimer)
      document.removeEventListener('keydown', onKey)
    }
    if (state.video) { try { state.video.pause() } catch (e) {} }
    MV.classList.add('closing')
    heroOut(() => { MV.classList.remove('closing'); done() })
  }

  function onKey (e) {
    if (!MV || !MV.classList.contains('on')) return
    if (e.key === 'Escape') { e.preventDefault(); closeViewer() }
    else if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return
    else if (e.key === 'ArrowLeft') go(1)
    else if (e.key === 'ArrowRight') go(-1)
    else if (e.key === '+' || e.key === '=') { state.zoom = Math.min(6, state.zoom * 1.25); applyTransform() }
    else if (e.key === '-') { state.zoom = Math.max(1, state.zoom / 1.25); if (state.zoom === 1) { state.x = 0; state.y = 0 } applyTransform() }
    else if (e.key === '0') { state.zoom = 1; state.rot = 0; state.x = 0; state.y = 0; applyTransform() }
    else if (state.video && (e.key === ' ' || e.key === 'k')) {
      e.preventDefault()
      if (state.video.paused) state.video.play().catch(() => {}); else state.video.pause()
    } else if (state.video && e.key === 'm') { state.video.muted = !state.video.muted; vcShow() }
    else if (state.video && e.key === 'ArrowUp') { state.video.volume = Math.min(1, state.video.volume + 0.1) }
    else if (state.video && e.key === 'ArrowDown') { state.video.volume = Math.max(0, state.video.volume - 0.1) }
  }

  function go (step) {
    const n = state.i + step
    if (n < 0 || n >= state.list.length) return
    showAt(n)
  }

  function viewerKind (kind, url) {
    if (kind !== 'gif') return kind || 'image'
    return /\.(mp4|webm)($|\?)/i.test(String(url || '')) ? 'video' : 'image'
  }

  function collect (md) {
    const out = []
    try {
      const cid = window.S && (window.S.active || window.S.current)
      const msgs = (cid && typeof window.msgsOf === 'function') ? window.msgsOf(cid) : []
      msgs.forEach((m) => {
        if (m.deleted || m.burned || (m.media && (m.media.once || m.media.ttl))) return
        const k = m.media && m.media.kind
        if (k === 'image' || k === 'video' || k === 'gif') {
          out.push({
            url: m.media.url, kind: viewerKind(k, m.media.url), caption: m.text || '',
            seq: m.seq, sentAt: m.sentAt, name: m.media.name || '',
            gif: k === 'gif',
            width: Number(m.media.width) || 0, height: Number(m.media.height) || 0
          })
        }
      })
    } catch (e) {}
    if (!out.length && md) {
      out.push({
        url: md.url, kind: viewerKind(md.kind, md.url),
        caption: md.caption || md.name || '', name: md.name || '',
        gif: md.kind === 'gif',
        width: Number(md.width) || 0, height: Number(md.height) || 0
      })
    }
    return out
  }

  function mediaViewer8 (md, seq, fromEl) {
    const root = buildViewer()
    const sealed=!!(window.secretActive&&secretActive());root.querySelector('[data-a=external]').hidden=sealed;root.querySelector('[data-a=dl]').hidden=sealed
    state.list = collect(md)
    let idx = 0
    if (md) {
      const want = md.seq != null ? md.seq : seq
      let f = -1
      if (want != null) f = state.list.findIndex((x) => x.seq === want)
      if (f < 0 && md.url) f = state.list.findIndex((x) => x.url === md.url)
      if (f < 0 && md.url) { const a = src(md.url); f = state.list.findIndex((x) => src(x.url) === a) }
      if (f >= 0) idx = f
    }
    state.from = frameOf(fromEl, md, state.list[idx])
    root.classList.add('on')
    document.body.classList.add('mv8-open')
    const el = showAt(idx)
    heroIn(el, state.from)
    document.removeEventListener('keydown', onKey)
    document.addEventListener('keydown', onKey)
  }

  function frameOf (fromEl, md, item) {
    let node = fromEl
    if (!node) {
      try {
        const seq = (md && md.seq != null) ? md.seq : (item && item.seq)
        const box = document.getElementById('messages')
        if (box && seq != null) {
          const row = box.querySelector('[data-seq="' + seq + '"]')
          if (row) node = row.querySelector('img.photo, video.video, .mg img, .mg video')
        }
        if (!node && md && md.url) {
          const a = src(md.url)
          const all = document.querySelectorAll('img.photo, video.video, .ph-cell img, .gp-item img')
          for (let i = 0; i < all.length; i++) {
            if (all[i].currentSrc === a || all[i].src === a) { node = all[i]; break }
          }
        }
      } catch (e) {}
    }
    if (!node) return null
    try {
      const r = node.getBoundingClientRect()
      if (!r.width || !r.height) return null
      return { left: r.left, top: r.top, width: r.width, height: r.height }
    } catch (e) { return null }
  }

  function wireViewerOnce () {
    const root = buildViewer()
    wireVideoControls(root)
    root.addEventListener('click', (e) => {
      const th = e.target.closest('.mv8-th')
      if (th) {
        e.stopPropagation()
        const n = Number(th.getAttribute('data-i'))
        if (!isNaN(n) && n !== state.i) showAt(n)
        return
      }
      if (e.target.closest('.mv8-vc, .w14-rate-panel')) return
      if (Date.now() < state.suppressClickUntil) return
      const b = e.target.closest('.mv8-ib, .mv8-nav')
      if (!b) {
        if (state.video && e.target === state.video) {
          if (state.video.paused) state.video.play().catch(() => {})
          else state.video.pause()
          vcShow()
          return
        }
        if (e.target === root || e.target.classList.contains('mv8-stage') ||
            e.target.classList.contains('mv8-scrim')) closeViewer()
        return
      }
      e.stopPropagation()
      if (b.classList.contains('prev')) { go(-1); return }
      if (b.classList.contains('next')) { go(1); return }
      const a = b.getAttribute('data-a')
      if (a === 'close') closeViewer()
      else if (a === 'zin') { state.zoom = Math.min(6, state.zoom * 1.3); applyTransform() }
      else if (a === 'zout') { state.zoom = Math.max(1, state.zoom / 1.3); if (state.zoom === 1) { state.x = 0; state.y = 0 } applyTransform() }
      else if (a === 'rot') { state.rot = (state.rot + 90) % 360; applyTransform() }
      else if (a === 'external') {
        const it=state.list[state.i];if(window.secretActive&&secretActive())return;if(it)window.open(src(it.url),'_blank','noopener,noreferrer')
      } else if (a === 'dl') {
        if(window.secretActive&&secretActive())return
        const it = state.list[state.i]
        if (it) {
          const l = document.createElement('a')
          l.href = src(it.url)
          l.download = it.name || ''
          l.rel = 'noopener'
          l.target = '_blank'
          document.body.appendChild(l)
          l.click()
          setTimeout(() => { try { l.remove() } catch (err) {} }, 0)
        }
      }
    })
    const stage = root.querySelector('.mv8-stage')
    stage.addEventListener('wheel', (e) => {
      e.preventDefault()
      state.zoom = Math.max(1, Math.min(6, state.zoom * (e.deltaY < 0 ? 1.14 : 0.88)))
      if (state.zoom === 1) { state.x = 0; state.y = 0 }
      applyTransform()
    }, { passive: false })
    stage.addEventListener('dblclick', (e) => {
      if (state.video && e.target === state.video) return
      state.zoom = state.zoom > 1 ? 1 : 2.5
      if (state.zoom === 1) { state.x = 0; state.y = 0 }
      applyTransform()
    })
    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0
    let swipe = null
    const pointers = new Map(); let pinch = null
    function points(){return [...pointers.values()]}
    function pinchDistance(){const a=points();return Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y)}
    stage.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});try{stage.setPointerCapture(e.pointerId)}catch(_){}
      if(pointers.size===2){pinch={distance:pinchDistance(),zoom:state.zoom};swipe=null;drag=false;e.preventDefault();return}

      if (state.zoom <= 1) {
        swipe = { x: e.clientX, y: e.clientY, t: Date.now() }
        return
      }
      drag = true; sx = e.clientX; sy = e.clientY; ox = state.x; oy = state.y
      stage.classList.add('grabbing')
      try { stage.setPointerCapture(e.pointerId) } catch (err) {}
    })
    stage.addEventListener('pointermove', (e) => {
      if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if(pinch && pointers.size>=2){state.zoom=Math.max(1,Math.min(6,pinch.zoom*pinchDistance()/Math.max(1,pinch.distance)));applyTransform();e.preventDefault();state.suppressClickUntil=Date.now()+500;return}
      if (drag) {
        state.x = ox + (e.clientX - sx); state.y = oy + (e.clientY - sy); applyTransform()
        return
      }
      if (!swipe || state.video) return
      const dy = e.clientY - swipe.y
      const dx = e.clientX - swipe.x
      if (dy > 8 && dy > Math.abs(dx) * 1.2) {
        const el = root.querySelector('.mv8-media')
        if (!el) return
        swipe.dismiss = true
        const p = Math.min(1, dy / 320)
        el.style.transition = 'none'
        el.style.transform = 'translate(' + (dx * 0.4) + 'px,' + dy + 'px) scale(' + (1 - p * 0.25).toFixed(3) + ')'
        root.style.setProperty('--mv-dim', String(1 - p * 0.7))
      }
    })
    const stop = (e) => {
      if(e)pointers.delete(e.pointerId)
      if(pinch){pinch=null;swipe=null;drag=false;state.suppressClickUntil=Date.now()+500;stage.classList.remove('grabbing');return}
      if (swipe && e && e.type === 'pointerup') {
        const dx = e.clientX - swipe.x
        const dy = e.clientY - swipe.y
        if (swipe.dismiss) {
          root.style.removeProperty('--mv-dim')
          if (dy > 110) { closeViewer(); swipe = null; drag = false; return }
          const el = root.querySelector('.mv8-media')
          if (el) {
            el.style.transition = 'transform .26s cubic-bezier(.16,1,.3,1)'
            el.style.transform = ''
            setTimeout(() => { if (el) { el.style.transition = ''; applyTransform() } }, 280)
          }
        } else if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - swipe.t < 900) {
          go(dx < 0 ? 1 : -1)
        }
      }
      if (swipe && swipe.dismiss) root.style.removeProperty('--mv-dim')
      swipe = null
      drag = false; stage.classList.remove('grabbing')
    }
    stage.addEventListener('pointerup', stop)
    stage.addEventListener('pointercancel', stop)
  }

  try { window.mediaViewer = mediaViewer8 } catch (e) {}

  /*
   * ============================================================
   * ============================================================
   */

  if (typeof window.renderMedia === 'function') {
    const origMedia = window.renderMedia
    window.renderMedia = function (m) {
      const el = origMedia.apply(this, arguments)
      try {
        if (el && el.querySelector && m && m.media && (m.media.kind === 'voice' || m.media.kind === 'audio')) {
          const audio = el.querySelector('audio')
          if (audio) {
            const b = document.createElement('button')
            b.type = 'button'; b.className = 'vm-speed'; b.textContent = '۱×'
            const rates = [1, 1.5, 2]
            let k = 0
            b.onclick = (ev) => {
              ev.stopPropagation()
              k = (k + 1) % rates.length
              audio.playbackRate = rates[k]
              b.textContent = faNum(String(rates[k])) + '×'
            }
            el.appendChild(b)
          }
        }
      } catch (e) {}
      return el
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  /*
   * Opening a copied message link. A private group or channel stays private:
   * the link resolves only for someone whose own dialog list already contains
   * the chat, which is the same membership the server enforces on every read.
   */
  async function openMsgLink () {
    const h = String(location.hash || '')
    const mm = h.match(/[#&]c=([^&]+)/)
    const ms = h.match(/[#&]m=(\d+)/)
    if (!mm) return
    const id = decodeURIComponent(mm[1])
    const seq = ms ? Number(ms[1]) : 0
    const T = (s) => (typeof window.tr === 'function' ? window.tr(s) : s)
    try { history.replaceState(null, '', location.pathname + location.search) } catch (e) {}
    const S0 = window.S || {}
    const known = S0.chats && typeof S0.chats.get === 'function' ? S0.chats.get(id) : null
    if (!known) {
      if (window.toast) window.toast(T('این پیوند فقط برای اعضای همان گروه یا کانال باز می‌شود'))
      return
    }
    try {
      if (typeof window.openChat === 'function') await window.openChat(id)
      if (seq && typeof window.scrollToSeq === 'function') setTimeout(() => window.scrollToSeq(seq), 220)
    } catch (e) {}
  }
  window.addEventListener('hashchange', openMsgLink)
  setTimeout(openMsgLink, 2500)

  if (typeof window.msgMenu === 'function' && typeof window.showMenu === 'function') {
    const origMenu = window.msgMenu
    window.msgMenu = function (e, m) {
      const realShow = window.showMenu
      window.showMenu = function (x, y, items) {
        try {
          const extra = []
          /* A message link only means anything in a group or a channel. In a
             private chat there is nobody who could open it, and the id it used
             to paste came from a property that does not exist, so every link
             copied here read '#c=undefined'. */
          const S0 = window.S || {}
          const curId = S0.active || S0.current
          const curChat = S0.chats && typeof S0.chats.get === 'function' ? S0.chats.get(curId) : null
          const curType = curChat && curChat.type
          if (curId && (curType === 'group' || curType === 'channel')) {
            extra.push(['کپی پیوند پیام', () => {
              try {
                const link = location.origin + location.pathname + '#c=' + encodeURIComponent(curId) + '&m=' + m.seq
                navigator.clipboard.writeText(link)
                if (window.toast) window.toast('پیوند پیام کپی شد')
              } catch (err) {}
            }])
          }
          extra.push(['ذخیره به پیام‌های من', async () => {
            try {
              await window.api('messages', { chatId: 'saved', text: m.text || '', media: m.media || undefined })
              if (window.toast) window.toast('در پیام‌های من ذخیره شد')
            } catch (err) { if (window.toast) window.toast('ذخیره نشد') }
          }])
          extra.push(['زمان دقیق', () => {
            try {
              const d = new Date(m.sentAt).toLocaleString('fa-IR', {
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
              })
              if (window.toast) window.toast(d)
            } catch (err) {}
          }])
          extra.forEach((x2) => {
            if (Array.isArray(items)) {
              const sample = items.find((it) => it && typeof it === 'object' && !Array.isArray(it))
              if (sample) items.push({
                icon: ({
                  'کپی پیوند پیام': 'link',
                  'ذخیره به پیام‌های من': 'bookmark',
                  'زمان دقیق': 'clock',
                })[x2[0]] || 'info',
                label: x2[0], text: x2[0], onClick: x2[1], fn: x2[1], action: x2[1],
              })
              else items.push(x2)
            }
          })
        } catch (err) {}
        return realShow.call(this, x, y, items)
      }
      try { return origMenu.apply(this, arguments) }
      finally { window.showMenu = realShow }
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initDatePill () {
    const box = $('messages')
    if (!box) return
    const pill = document.createElement('div')
    pill.className = 'date-pill'
    box.parentNode.appendChild(pill)
    /* v14.0.89: runs once per scrolled frame — a live list instead of a
       querySelectorAll, one hide timer instead of clear/set every frame,
       and service chips ("… joined") are not dates */
    const seps = box.getElementsByClassName('day-sep')
    let t = null, hideAt = 0, shown = ''
    const hide = () => {
      const left = hideAt - Date.now()
      if (left > 20) { t = setTimeout(hide, left); return }
      t = null
      pill.classList.remove('on')
    }
    const run = () => {
      try {
        if (!seps.length) return
        const line = box.scrollTop + 46
        let cur = null, first = null
        for (let i = 0; i < seps.length; i++) {
          const s = seps[i]
          if (s.classList.contains('svc-sep')) continue
          if (!first) first = s
          if (s.offsetTop <= line) cur = s
          else break
        }
        cur = cur || first
        if (!cur) return
        const txt = cur.textContent
        if (txt && txt !== shown) { shown = txt; pill.textContent = txt }
        if (!pill.classList.contains('on')) pill.classList.add('on')
        hideAt = Date.now() + 1200
        if (!t) t = setTimeout(hide, 1200)
      } catch (e) {}
    }
    if (typeof window.onMsgScroll === 'function') window.onMsgScroll(run)
    else box.addEventListener('scroll', run, { passive: true })
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initNetBanner () {
    if (!window.__liteMode) return
    const b = document.createElement('div')
    b.className = 'net-banner'
    b.innerHTML = '<span class="nb-dot"></span><span class="nb-tx">در حال اتصال دوباره…</span>'
    document.body.appendChild(b)
    const off = () => { b.querySelector('.nb-tx').textContent = 'اتصال اینترنت/شبکه قطع است'; b.classList.add('on') }
    const on = () => {
      b.querySelector('.nb-tx').textContent = 'دوباره متصل شد'
      b.classList.add('on')
      setTimeout(() => b.classList.remove('on'), 1800)
    }
    window.addEventListener('offline', off)
    window.addEventListener('online', on)
    if (!navigator.onLine) off()
  }

  /*
   * ============================================================
   * ============================================================
   */

  async function sendFiles (files) {
    const list = Array.from(files || [])
    if (!list.length) return
    if (list.length === 1 && window.captionModal &&
        (/^image\//.test(list[0].type) || /^video\//.test(list[0].type))) {
      try {
        window.captionModal(list[0], /^video\//.test(list[0].type) ? 'video' : 'image')
        return
      } catch (e) {}
    }
    if (list.length === 1 && /^image\//.test(list[0].type) && window.EDITOR7 && window.EDITOR7.open) {
      window.EDITOR7.open(list[0], (f, cap) => {
        try { window.uploadSend(f, 'image', cap || '', null, false, 'hd') } catch (e) {}
      })
      return
    }
    for (const f of list) {
      const kind = /^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : /^audio\//.test(f.type) ? 'audio' : 'file'
      try { await window.uploadSend(f, kind, '') } catch (e) {}
    }
  }

  function initDropPaste () {
    const zone = document.createElement('div')
    zone.className = 'drop-zone'
    zone.innerHTML = '<div class="dz-box">فایل را اینجا رها کنید</div>'
    document.body.appendChild(zone)
    let depth = 0
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return
      depth++; zone.classList.add('on')
    })
    window.addEventListener('dragover', (e) => { e.preventDefault() })
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove('on') })
    window.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; zone.classList.remove('on')
      if (!window.S || !(window.S.active || window.S.current)) { if (window.toast) window.toast('ابتدا یک گفتگو باز کنید'); return }
      sendFiles(e.dataTransfer && e.dataTransfer.files)
    })
    window.addEventListener('paste', (e) => {
      if (!window.S || !(window.S.active || window.S.current)) return
      const items = e.clipboardData && e.clipboardData.items
      if (!items) return
      const files = []
      for (const it of items) if (it.kind === 'file') { const f = it.getAsFile(); if (f) files.push(f) }
      if (files.length) { e.preventDefault(); sendFiles(files) }
    })
  }

  /*
   * ============================================================
   * ============================================================
   */

  const memCache = new Map()

  async function members (chatId) {
    if (memCache.has(chatId)) return memCache.get(chatId)
    try {
      const r = await window.api('chatFull?chatId=' + encodeURIComponent(chatId))
      const list = (r && (r.members || r.users)) || []
      memCache.set(chatId, list)
      return list
    } catch (e) { return [] }
  }

  function initAutocomplete () {
    const inp = $('input')
    if (!inp) return
    const pop = document.createElement('div')
    pop.className = 'ac-pop'
    const foot = inp.closest('footer') || inp.parentNode
    foot.appendChild(pop)
    let items = []
    let sel = 0
    let mode = null
    let start = 0

    function close () { pop.classList.remove('on'); items = []; mode = null }

    function draw () {
      pop.innerHTML = ''
      items.forEach((it, i) => {
        const d = document.createElement('div')
        d.className = 'ac-item' + (i === sel ? ' on' : '')
        if (it.emoji) {
          const e1 = document.createElement('span'); e1.className = 'ac-em'; e1.textContent = it.emoji
          const l = document.createElement('span'); l.className = 'ac-lb'; l.textContent = ':' + it.key + ':'
          d.appendChild(e1); d.appendChild(l)
        } else {
          const a = document.createElement('span'); a.className = 'ac-av'; a.textContent = (it.name || '?').slice(0, 1)
          const l = document.createElement('span'); l.className = 'ac-lb'; l.textContent = it.name || ''
          const s = document.createElement('span'); s.className = 'ac-sub'; s.textContent = it.username ? '@' + it.username : ''
          d.appendChild(a); d.appendChild(l); d.appendChild(s)
        }
        d.onmousedown = (ev) => { ev.preventDefault(); pick(i) }
        pop.appendChild(d)
      })
      pop.classList.toggle('on', items.length > 0)
    }

    function pick (i) {
      const it = items[i]
      if (!it) return
      const v = inp.value
      const ins = it.emoji ? it.emoji + ' ' : '@' + (it.username || it.name) + ' '
      inp.value = v.slice(0, start) + ins + v.slice(inp.selectionStart)
      const p = start + ins.length
      inp.setSelectionRange(p, p)
      inp.dispatchEvent(new Event('input', { bubbles: true }))
      close()
      inp.focus()
    }

    inp.addEventListener('input', async () => {
      const pos = inp.selectionStart
      const before = inp.value.slice(0, pos)
      const em = before.match(/(?:^|\s):([a-z0-9_]{1,16})$/i)
      const mn = before.match(/(?:^|\s)@([A-Za-z0-9_]{0,32})$/)
      if (em) {
        mode = 'emoji'; start = pos - em[1].length - 1
        const q = em[1].toLowerCase()
        items = Object.keys(SHORT).filter((k) => k.startsWith(q)).slice(0, 8).map((k) => ({ key: k, emoji: SHORT[k] }))
        sel = 0; draw()
      } else if (mn && !window.TG25 && window.S && (window.S.active || window.S.current)) {
        mode = 'mention'; start = pos - mn[1].length - 1
        const q = mn[1].toLowerCase()
        const list = await members(window.S.active || window.S.current)
        items = list.filter((u) => !q ||
          (u.username || '').toLowerCase().startsWith(q) ||
          (u.name || '').toLowerCase().includes(q)).slice(0, 8)
        sel = 0; draw()
      } else close()
    })

    inp.addEventListener('keydown', (e) => {
      if (!items.length) return
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; draw() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; draw() }
      else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); pick(sel) }
      else if (e.key === 'Escape') { e.preventDefault(); close() }
    }, true)

    inp.addEventListener('blur', () => setTimeout(close, 150))
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initQuote () {
    const btn = document.createElement('button')
    btn.type = 'button'; btn.className = 'quote-btn'; btn.textContent = 'نقل‌قول'
    document.body.appendChild(btn)
    let sel = ''
    document.addEventListener('selectionchange', () => {
      const s = window.getSelection()
      const t = s ? String(s).trim() : ''
      const box = $('messages')
      if (!t || t.length < 3 || !box || !s.anchorNode || !box.contains(s.anchorNode)) { btn.classList.remove('on'); return }
      try {
        const r = s.getRangeAt(0).getBoundingClientRect()
        btn.style.top = Math.max(8, r.top - 42) + 'px'
        btn.style.left = Math.max(8, r.left + r.width / 2 - 34) + 'px'
        sel = t
        btn.classList.add('on')
      } catch (e) {}
    })
    btn.onclick = () => {
      const inp = $('input')
      if (!inp) return
      inp.value = sel.split('\n').map((l) => '> ' + l).join('\n') + '\n' + inp.value
      inp.dispatchEvent(new Event('input', { bubbles: true }))
      inp.focus()
      btn.classList.remove('on')
      const s = window.getSelection(); if (s) s.removeAllRanges()
    }
  }

  /*
   * ============================================================
   * ============================================================
   */

  function initKeys () {
    document.addEventListener('keydown', (e) => {
      const inp = $('input')
      if (e.key === 'ArrowUp' && inp && document.activeElement === inp && !inp.value.trim()) {
        try {
          const cid = window.S && window.S.current
          const msgs = cid ? window.msgsOf(cid) : []
          const me = window.S && window.S.me && window.S.me.id
          for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].from === me && !msgs[i].deleted) {
              e.preventDefault()
              if (typeof window.startEdit === 'function') window.startEdit(msgs[i])
              break
            }
          }
        } catch (err) {}
      }
      if (e.key === 'Escape' && window.S && window.S.editing && typeof window.cancelEdit === 'function') {
        try { window.cancelEdit() } catch (err) {}
      }
      if (e.ctrlKey && e.shiftKey && (e.key === 'E' || e.key === 'e')) {
        e.preventDefault(); const b = $('emoji-btn'); if (b) b.click()
      }
      if (e.ctrlKey && e.shiftKey && (e.key === 'S' || e.key === 's')) {
        e.preventDefault()
        if (typeof window.openStickerPanel === 'function') window.openStickerPanel()
        else { const b = $('emoji-btn'); if (b) b.click() }
      }
    })
  }

  /*
   * ============================================================
   * ============================================================
   */

  function autoNight () {
    try {
      if (localStorage.getItem('autoNight') !== '1') return
      const h = new Date().getHours()
      const night = (h >= 19 || h < 7)
      document.body.classList.toggle('light', !night)
    } catch (e) {}
  }

  const BASE_TITLE = document.title

  function refreshTitle () {
    try {
      let n = 0
      document.querySelectorAll('#chat-list .badge, #chat-list .unread').forEach((b) => {
        const v = parseInt(String(b.textContent).replace(/[^0-9۰-۹]/g, '')
          .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), 10)
        if (v > 0) n += v
      })
      document.title = n > 0 ? '(' + faNum(n) + ') ' + BASE_TITLE : BASE_TITLE
    } catch (e) {}
  }

  /*
   * ============================================================
   * ---------- Boot ----------
   * ============================================================
   */

  function boot () {
    try { wireViewerOnce() } catch (e) {}
    if (window.__liteMode) return // Viewer only: omit nonessential decorators/timers in lite mode.
    try { initDatePill() } catch (e) {}
    try { initNetBanner() } catch (e) {}
    try { initDropPaste() } catch (e) {}
    try { initAutocomplete() } catch (e) {}
    try { initQuote() } catch (e) {}
    try { initKeys() } catch (e) {}
    try { autoNight(); setInterval(autoNight, 300000) } catch (e) {}
    try { setInterval(refreshTitle, 2500) } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()

  window.TG8 = { richText, sendFiles, members, refreshTitle, SHORT }
})()
