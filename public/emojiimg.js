/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'

  const D = document
  const W = window
  const LS = W.localStorage
  const KEY = 'emojiStyle'
  const DIR = 'emoji/'

  const BUILTIN_PRIMARY = {
    '🇮🇷': 'a:1f1ee-1f1f7',
    '❤️': 'a:2764-fe0f',
    '❤': 'a:2764-fe0f',
    '👍': 'a:1f44d',
    '😂': 'a:1f602',
    '🔥': 'a:1f525',
    '😍': 'a:1f60d',
    '🥰': 'a:1f970',
    '😘': 'a:1f618',
    '✨': 'a:2728',
    '🎉': 'a:1f389',
    '😈': 'a:1f608'
  }

  let MAP = Object.assign({}, BUILTIN_PRIMARY)
  let RE = buildRe(Object.keys(MAP))
  let ready = true

  const SET_KEY = 'emojiSet'
  const DIR_APPLE = 'emoji-apple/'
  try {
    if (!LS.getItem('appleEmojiMigration14096')) {
      LS.setItem(KEY, 'apple'); LS.setItem(SET_KEY, 'apple'); LS.setItem('appleEmojiMigration14096', '1')
    }
  } catch (_) {}

  function setName () {
    try { return LS.getItem(SET_KEY) || 'apple' } catch (e) { return 'apple' }
  }

  function srcFor (v) {
    if (!v) return ''
    if (v.charAt(0) === '/') return v
    if (v.charAt(1) === ':') {
      const code = v.slice(2)
      return v.charAt(0) === 'a' ? (DIR_APPLE + code + '.png') : (DIR + code + '.webp')
    }
    return DIR + v + '.webp'
  }

  const enabled = () => (LS.getItem(KEY) || 'apple') === 'apple'

  function buildRe (keys) {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const sorted = keys.slice().sort((a, b) => b.length - a.length)
    return new RegExp(sorted.map(esc).join('|'), 'g')
  }

  function imgFor (e, lazy) {
    const k = MAP[e]
    if (!k) return null
    const im = D.createElement('img')
    im.className = 'e-img'
    if (lazy) im.loading = 'lazy'
    im.src = srcFor(k)
    im.alt = e
    im.draggable = false
    im.decoding = 'async'
    return im
  }

  const SKIP = { INPUT: 1, TEXTAREA: 1, SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, IMG: 1 }

  function textOk (n) {
    if (!n.nodeValue || n.nodeValue.length > 5000) return false
    const p = n.parentNode
    if (!p || SKIP[p.nodeName]) return false
    if (p.classList && p.classList.contains('no-emoji')) return false
    if (p.isContentEditable) return false
    if (p.closest && p.closest('#input')) return false
    RE.lastIndex = 0
    return RE.test(n.nodeValue)
  }

  function walk (root) {
    if (!ready || !enabled() || !root) return
    if (root.nodeType === 1 && root.isContentEditable) return
    if (root.nodeType === 1 && root.id === 'input') return

    const todo = []
    if (root.nodeType === 3) {
      /* a single text node (added by a render) */
      if (textOk(root)) todo.push(root)
    } else {
      if (root.nodeType === 1 && (SKIP[root.nodeName] || root.nodeName === 'CANVAS')) return
      let list
      try {
        list = D.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
          acceptNode (n) { return textOk(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT },
        })
      } catch (e) { return }
      let n
      while ((n = list.nextNode())) todo.push(n)
    }

    todo.forEach((node) => {
      const txt = node.nodeValue
      const frag = D.createDocumentFragment()
      let last = 0
      RE.lastIndex = 0
      let m
      while ((m = RE.exec(txt))) {
        if (m.index > last) frag.appendChild(D.createTextNode(txt.slice(last, m.index)))
        const im = imgFor(m[0])
        frag.appendChild(im || D.createTextNode(m[0]))
        last = m.index + m[0].length
      }
      if (last < txt.length) frag.appendChild(D.createTextNode(txt.slice(last)))
      if (node.parentNode) node.parentNode.replaceChild(frag, node)
    })
  }

  function unwrap (root) {
    const box = root || D.body
    box.querySelectorAll('img.e-img').forEach((im) => {
      if (im.parentNode) im.parentNode.replaceChild(D.createTextNode(im.alt || ''), im)
    })
  }

  const TARGETS = ['messages', 'chat-list', 'emoji-panel', 'info-pane', 'modal', 'overlay', 'menu']

  function roots () {
    return TARGETS.map((id) => D.getElementById(id)).filter(Boolean)
  }

  function sweep () {
    if (!ready || !enabled()) return
    roots().forEach((el) => walk(el))
  }

  function observe () {
    roots().forEach((el) => {
      if (!el || el.__eimg) return
      el.__eimg = true
      /* v14.0.87: only what was added gets scanned. Re-walking the whole
         list (every message, a huge emoji regex per text node) on every
         mutation – including the img nodes this very walk inserts – was a
         steady main-thread cost while chatting. */
      let pendingQ = false
      let queue = []
      let full = false
      const mo = new MutationObserver((recs) => {
        if (!enabled()) return
        if (!full) {
          for (let i = 0; i < recs.length; i++) {
            const add = recs[i].addedNodes
            for (let j = 0; j < add.length; j++) {
              const n = add[j]
              if (n.nodeType === 3 || (n.nodeType === 1 && n.nodeName !== 'IMG' && n.nodeName !== 'CANVAS')) queue.push(n)
            }
          }
          if (queue.length > 1500) { full = true; queue = [] }
        }
        if (pendingQ || (!queue.length && !full)) return
        pendingQ = true
        requestAnimationFrame(() => {
          pendingQ = false
          if (full) { full = false; queue = []; walk(el); return }
          const q = queue
          queue = []
          const seen = new Set()
          for (let i = 0; i < q.length; i++) {
            const n = q[i]
            if (seen.has(n) || !n.isConnected) continue
            seen.add(n)
            walk(n)
          }
        })
      })
      mo.observe(el, { childList: true, subtree: true })
    })
  }

  function setStyle (v) {
    LS.setItem(KEY, v)
    if (v === 'apple') sweep()
    else unwrap()
  }

  function setEmojiSet (v) {
    const want = v === 'apple' ? 'apple' : 'noto'
    try { LS.setItem(SET_KEY, want) } catch (e) {}
    BASE = mergeMaps(NOTO_MAP, APPLE_MAP)
    rebuild(BASE, null)
    unwrap()
    sweep()
    try { W.dispatchEvent(new Event('emoji-set-changed')) } catch (e) {}
    return want
  }

  function rebuild (base, packMap) {
    MAP = Object.assign({}, BUILTIN_PRIMARY, base || {}, packMap || {}, { '🇮🇷': 'a:1f1ee-1f1f7' })
    const keys = Object.keys(MAP)
    if (!keys.length) { ready = false; return }
    RE = buildRe(keys)
    ready = true
  }

  let BASE = {}

  function applyPack (pack) {
    const m = pack && pack.map ? pack.map : null
    unwrap()
    rebuild(BASE, m)
    sweep()
  }

  function loadPack () {
    try {
      const t = LS.getItem('token')
      if (!t) return Promise.resolve(null)
      const base = (W.API_BASE || '')
      return fetch(base + '/api/emojipack', { headers: { Authorization: 'Bearer ' + t } })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j && j.pack ? j.pack : null))
        .catch(() => null)
    } catch (e) { return Promise.resolve(null) }
  }

  function mergeMaps (noto, apple) {
    const out = {}
    const wantApple = setName() === 'apple'
    for (const e in noto) {
      if (Object.prototype.hasOwnProperty.call(noto, e)) out[e] = 'n:' + noto[e]
    }
    if (wantApple) {
      for (const e in apple) {
        if (Object.prototype.hasOwnProperty.call(apple, e)) out[e] = 'a:' + apple[e]
      }
    }
    return out
  }

  let NOTO_MAP = {}
  let APPLE_MAP = {}

  function load () {
    const vMeta = D.querySelector('meta[name="app-build"]')
    const vParam = vMeta && vMeta.content ? '?v=' + encodeURIComponent(vMeta.content) : ''
    const one = (url) => fetch(url + vParam, { cache: 'force-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
    return Promise.all([
      one(DIR.replace(/\/$/, '') + '-map.json'),
      one('emoji-apple-map.json')
    ]).then((res) => {
      NOTO_MAP = res[0] || {}
      APPLE_MAP = res[1] || {}
      BASE = mergeMaps(NOTO_MAP, APPLE_MAP)
      rebuild(BASE, null)
      if (!ready) return
      sweep()
      observe()
      setTimeout(() => { loadPack().then((pk) => { if (pk) applyPack(pk) }) }, 1200)
    }).catch(() => { ready = false })
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', load)
  else load()

  W.EMOJIIMG = {
    walk: (node) => { if (node) walk(node) },
    sweep,
    sweepNode: (node) => { if (node) walk(node) },
    unwrap,
    setStyle,
    enabled,
    applyPack,
    loadPack,
    refreshPack: () => loadPack().then((pk) => applyPack(pk)),
    isReady: () => ready,
    count: () => (MAP ? Object.keys(MAP).length : 0),
    setEmojiSet,
    emojiSet: setName,
    imgFor: (e, lazy) => (ready ? imgFor(e, lazy) : null),
    urlFor: (e) => {
      if (!ready) return null
      const k = MAP[e]
      return k ? srcFor(k) : null
    }
  }
})()
