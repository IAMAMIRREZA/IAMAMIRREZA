/* v14.0.89 — Worker parity for the 14.0.88/14.0.89 message features:
 * message-effect sanitising, link previews and translation.
 * Same contracts as server.js / server-extras.js (search "v14.0.88" there).
 * Pure helpers only: index.js passes in storage / settings / emit.
 */

/* ------------------------------------------------------------ effects */
export function cleanEffect (e) {
  if (typeof e === 'string') {
    try { e = JSON.parse(e) } catch (_) { e = { name: e } }
  }
  if (!e || typeof e !== 'object') return undefined
  const out = {
    name: String(e.name || '').slice(0, 32),
    type: String(e.type || 'bubble').slice(0, 16),
    style: e.style ? (String(e.style).replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || undefined) : undefined
  }
  if (!out.style) delete out.style
  if (!out.name && !out.style) return undefined
  if (e.auto) out.auto = true
  return out
}

/* ------------------------------------------------------- rate limiter */
const RATE = new Map()
export function rateOk (key, max, windowMs) {
  const now = Date.now()
  let r = RATE.get(key)
  if (!r || now - r.at > windowMs) { r = { at: now, n: 0 }; RATE.set(key, r) }
  r.n++
  if (RATE.size > 5000) { for (const [k, v] of RATE) if (now - v.at > 600000) RATE.delete(k) }
  return r.n <= max
}

/* ---------------------------------------------------------- first url */
const PREVIEW_URL_RX = /(?:https?:\/\/|www\.)[^\s<>"'`«»]+/i
export function firstUrl (text) {
  const m = String(text || '').match(PREVIEW_URL_RX)
  if (!m) return ''
  let u = m[0]
  for (;;) {
    const last = u.slice(-1)
    if (/[.,;:!?،؛…'"\]}>]/.test(last)) { u = u.slice(0, -1); continue }
    if (last === ')' && (u.split('(').length <= u.split(')').length - 1)) { u = u.slice(0, -1); continue }
    break
  }
  if (!/^https?:\/\//i.test(u)) u = 'http://' + u
  try {
    const x = new URL(u)
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return ''
    if (!x.hostname || x.hostname.length > 253) return ''
    return x.toString().slice(0, 2000)
  } catch (e) { return '' }
}

/* ------------------------------------------------------ host guard */
/* A Worker cannot reach the operator's LAN anyway, but names that point at
   private, loopback, link-local or CGNAT space are refused up front so a
   preview can never be used to probe anything. */
export function blockedHost (host) {
  let h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!h) return true
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true /* integer / hex IPv4 forms */
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) {
    const a = v4.slice(1).map(Number)
    if (a.some(n => n > 255)) return true
    const [x, y] = a
    if (x === 0 || x === 10 || x === 127) return true
    if (x === 169 && y === 254) return true
    if (x === 172 && y >= 16 && y <= 31) return true
    if (x === 192 && y === 168) return true
    if (x === 100 && y >= 64 && y <= 127) return true
    if (x === 192 && y === 0) return true
    if (x === 198 && (y === 18 || y === 19)) return true
    if (x >= 224) return true
    return false
  }
  if (h.includes(':')) {
    if (h === '::' || h === '::1') return true
    if (/^(fc|fd)/.test(h)) return true
    if (/^fe[89ab]/.test(h)) return true
    if (h.startsWith('::ffff:')) return blockedHost(h.slice(7))
    return false
  }
  return false
}

/* --------------------------------------------------------- fetching */
const UA = 'Mozilla/5.0 (compatible; MessengerLinkPreview/14.0.89; like Twitterbot/1.0; +https://github.com/)'

async function readCapped (res, maxBytes, stopRx) {
  if (!res.body) return new Uint8Array(0)
  const reader = res.body.getReader()
  const parts = []
  let size = 0
  let tail = ''
  const dec = stopRx ? new TextDecoder('utf-8', { fatal: false }) : null
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      let v = value
      if (size + v.length > maxBytes) v = v.subarray(0, maxBytes - size)
      parts.push(v)
      size += v.length
      if (size >= maxBytes) break
      if (dec) {
        tail = (tail + dec.decode(v, { stream: true })).slice(-4096)
        if (stopRx.test(tail)) break
      }
    }
  } finally {
    try { reader.cancel() } catch (_) {}
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

/* follows at most four redirects by hand, checking every hop */
async function fetchCapped (url, opts) {
  opts = opts || {}
  let u = url
  for (let hop = 0; hop <= 4; hop++) {
    let x
    try { x = new URL(u) } catch (_) { return null }
    if ((x.protocol !== 'http:' && x.protocol !== 'https:') || blockedHost(x.hostname)) return null
    if (x.port && !['80', '443', '8080', '8443'].includes(x.port)) return null
    const ctl = new AbortController()
    const timer = setTimeout(() => { try { ctl.abort() } catch (_) {} }, opts.timeout || 6000)
    let r
    try {
      r = await fetch(x.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: ctl.signal,
        headers: {
          'User-Agent': UA,
          'Accept': opts.accept || 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': opts.lang || 'fa,en;q=0.8'
        }
      })
    } catch (e) {
      clearTimeout(timer)
      return null
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location')
      try { if (r.body) r.body.cancel() } catch (_) {}
      clearTimeout(timer)
      if (!loc) return null
      try { u = new URL(loc, x).toString() } catch (_) { return null }
      continue
    }
    const type = String(r.headers.get('content-type') || '').toLowerCase()
    if (opts.onlyTypes && !opts.onlyTypes.test(type)) {
      try { if (r.body) r.body.cancel() } catch (_) {}
      clearTimeout(timer)
      return { status: 415, url: x.toString(), type, body: new Uint8Array(0) }
    }
    const len = Number(r.headers.get('content-length') || 0)
    if (opts.strictSize && len && len > (opts.maxBytes || 512 * 1024)) {
      try { if (r.body) r.body.cancel() } catch (_) {}
      clearTimeout(timer)
      return { status: 413, url: x.toString(), type, body: new Uint8Array(0) }
    }
    let body
    try {
      body = await readCapped(r, opts.maxBytes || 512 * 1024, opts.stopAt || null)
    } catch (e) {
      body = new Uint8Array(0)
    } finally {
      clearTimeout(timer)
    }
    if (opts.strictSize && body.length >= (opts.maxBytes || 512 * 1024)) return { status: 413, url: x.toString(), type, body: new Uint8Array(0) }
    return { status: r.status, url: x.toString(), type, body }
  }
  return null
}

/* -------------------------------------------------------------- html */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', zwnj: '\u200c', zwj: '\u200d', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•' }
export function decodeEntities (s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => {
    if (k[0] === '#') {
      const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
      if (!Number.isFinite(n) || n < 1 || n > 0x10ffff) return ''
      try { return String.fromCodePoint(n) } catch (e) { return '' }
    }
    const v = ENT[k.toLowerCase()]
    return v === undefined ? m : v
  })
}
function clean (s, max) {
  s = decodeEntities(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
  return s
}
function attrs (tag) {
  const out = {}
  const rx = /([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let m
  while ((m = rx.exec(tag)) !== null) out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : m[5])
  return out
}
function latin1 (b, from, to) {
  let s = ''
  const end = Math.min(b.length, to)
  for (let i = from; i < end; i++) s += String.fromCharCode(b[i])
  return s
}
function decodeHtml (buf, type) {
  const probe = latin1(buf, 0, 4096)
  let cs = (String(type).match(/charset=([\w-]+)/i) || [])[1]
  if (!cs) cs = (probe.match(/<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i) || [])[1]
  cs = (cs || 'utf-8').toLowerCase()
  try { return new TextDecoder(cs, { fatal: false }).decode(buf) } catch (e) {
    return new TextDecoder('utf-8', { fatal: false }).decode(buf)
  }
}
export function parseMeta (html) {
  const head = (html.split(/<\/head\s*>/i)[0] || html).slice(0, 600000)
  const meta = {}
  const rx = /<meta\b[^>]*>/gi
  let m
  while ((m = rx.exec(head)) !== null) {
    const a = attrs(m[0])
    const key = String(a.property || a.name || a.itemprop || '').toLowerCase()
    if (!key || a.content === undefined) continue
    if (meta[key] === undefined) meta[key] = a.content
  }
  const t = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)
  if (t) meta['<title>'] = t[1]
  return meta
}

/* ------------------------------------------------------------ images */
export function imageSize (b) {
  try {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
    if (b.length > 24 && dv.getUint32(0) === 0x89504e47) return { w: dv.getUint32(16), h: dv.getUint32(20), ext: '.png', type: 'image/png' }
    if (b.length > 10 && latin1(b, 0, 3) === 'GIF') return { w: dv.getUint16(6, true), h: dv.getUint16(8, true), ext: '.gif', type: 'image/gif' }
    if (b.length > 30 && latin1(b, 0, 4) === 'RIFF' && latin1(b, 8, 12) === 'WEBP') {
      const f = latin1(b, 12, 16)
      if (f === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff, ext: '.webp', type: 'image/webp' }
      if (f === 'VP8L') { const n = dv.getUint32(21, true); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1, ext: '.webp', type: 'image/webp' } }
      if (f === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)), ext: '.webp', type: 'image/webp' }
    }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue }
        const mk = b[i + 1]
        if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue }
        const len = dv.getUint16(i + 2)
        if ((mk >= 0xc0 && mk <= 0xc3) || (mk >= 0xc5 && mk <= 0xc7) || (mk >= 0xc9 && mk <= 0xcb) || (mk >= 0xcd && mk <= 0xcf)) {
          return { w: dv.getUint16(i + 7), h: dv.getUint16(i + 5), ext: '.jpg', type: 'image/jpeg' }
        }
        i += 2 + len
      }
      return { w: 0, h: 0, ext: '.jpg', type: 'image/jpeg' }
    }
  } catch (e) {}
  return null
}

/* ----------------------------------------------------------- preview */
const YT = /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be|music\.youtube\.com)$/i

/* returns { url, site, title, desc, imageBuf?, imageExt?, imageType?, iw?, ih? } or null */
export async function linkPreview (url, opts) {
  opts = opts || {}
  let u
  try { u = new URL(/^https?:\/\//i.test(url) ? url : 'http://' + url) } catch (e) { return null }
  if (blockedHost(u.hostname)) return null
  let title = ''
  let desc = ''
  let site = ''
  let image = ''
  let finalUrl = u.toString()

  if (YT.test(u.hostname)) {
    try {
      const r = await fetchCapped('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u.toString()), { maxBytes: 64 * 1024, timeout: 5000, accept: 'application/json' })
      if (r && r.status === 200) {
        const j = JSON.parse(new TextDecoder().decode(r.body))
        title = j.title || ''
        desc = j.author_name || ''
        site = 'YouTube'
        image = j.thumbnail_url || ''
      }
    } catch (e) {}
  }

  if (!title) {
    const r = await fetchCapped(u.toString(), { maxBytes: 512 * 1024, timeout: 6000, stopAt: /<\/head\s*>/i, lang: opts.lang })
    if (!r || r.status < 200 || r.status >= 400) return null
    finalUrl = r.url
    if (/^image\/(jpeg|png|gif|webp)/.test(r.type)) {
      image = r.url
      try { title = decodeURIComponent((new URL(r.url).pathname.split('/').pop() || '')).slice(0, 120) } catch (_) { title = '' }
    } else if (/html|xml/.test(r.type) || !r.type) {
      const meta = parseMeta(decodeHtml(r.body, r.type))
      title = meta['og:title'] || meta['twitter:title'] || meta['<title>'] || ''
      desc = meta['og:description'] || meta['twitter:description'] || meta['description'] || ''
      site = meta['og:site_name'] || meta['application-name'] || ''
      image = meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src'] || ''
    } else return null
  }

  title = clean(title, 200)
  desc = clean(desc, 300)
  site = clean(site, 80) || new URL(finalUrl).hostname.replace(/^www\./i, '')
  if (desc && desc === title) desc = ''
  if (!title && !desc && !image) return null

  const out = { url: finalUrl.slice(0, 800), site, title, desc }
  if (image) {
    try {
      const iu = new URL(decodeEntities(image), finalUrl).toString()
      const r = await fetchCapped(iu, { maxBytes: 3 * 1024 * 1024, strictSize: true, timeout: 6000, accept: 'image/webp,image/png,image/jpeg,image/gif;q=0.8', onlyTypes: /^image\/(jpeg|jpg|pjpeg|png|gif|webp)/ })
      if (r && r.status === 200 && r.body.length > 200) {
        const sz = imageSize(r.body)
        if (sz && (!sz.w || (sz.w >= 32 && sz.h >= 32))) {
          out.imageBuf = r.body
          out.imageExt = sz.ext
          out.imageType = sz.type
          out.iw = sz.w || 0
          out.ih = sz.h || 0
        }
      }
    } catch (e) {}
  }
  return out
}

/* In-isolate memo in front of the Cache API (6 h for a card, 10 min for
   "nothing there"), so a link pasted in five chats is fetched once. */
const MEMO = new Map()
const PENDING = new Map()
function cacheKeyOf (url) {
  return new Request('https://link-preview.cache.invalid/v1/' + encodeURIComponent(url))
}

/* store(bytes, ext, type) -> '/uploads/<key>' (or '' when there is no storage) */
export async function getPreview (url, store, lang) {
  const now = Date.now()
  const hit = MEMO.get(url)
  if (hit && now - hit.at < (hit.preview ? 6 * 3600e3 : 10 * 60e3)) return hit.preview
  if (PENDING.has(url)) return PENDING.get(url)
  const job = (async () => {
    let cache = null
    try { cache = caches.default } catch (_) { cache = null }
    if (cache) {
      try {
        const c = await cache.match(cacheKeyOf(url))
        if (c) {
          const j = await c.json()
          return j && j.preview ? j.preview : null
        }
      } catch (_) {}
    }
    let pv = null
    try {
      const r = await linkPreview(url, { lang })
      if (r) {
        pv = { src: url, url: r.url, site: r.site, title: r.title, desc: r.desc }
        if (r.imageBuf && store) {
          try {
            const at = await store(r.imageBuf, r.imageExt || '.jpg', r.imageType || 'image/jpeg')
            if (at) {
              pv.image = at
              pv.iw = r.iw || 0
              pv.ih = r.ih || 0
            }
          } catch (_) {}
        }
        pv.layout = pv.image ? ((pv.iw >= 300 && pv.iw / Math.max(1, pv.ih) >= 1.25) ? 'large' : 'small') : 'text'
        pv.at = Date.now()
      }
    } catch (e) { pv = null }
    if (cache) {
      try {
        await cache.put(cacheKeyOf(url), new Response(JSON.stringify({ preview: pv }), {
          headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=' + (pv ? 21600 : 600) }
        }))
      } catch (_) {}
    }
    return pv
  })()
  PENDING.set(url, job)
  try {
    const pv = await job
    MEMO.set(url, { at: Date.now(), preview: pv })
    if (MEMO.size > 400) MEMO.delete(MEMO.keys().next().value)
    return pv
  } finally {
    PENDING.delete(url)
  }
}

/* --------------------------------------------------------- translate */
const LANG_OK = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/
export function translateMode (settings) {
  const v = String((settings && settings.translate) || 'google')
  return ['google', 'libre', 'off'].includes(v) ? v : 'google'
}

async function postWithTimeout (href, init, ms) {
  const ctl = new AbortController()
  const timer = setTimeout(() => { try { ctl.abort() } catch (_) {} }, ms || 9000)
  try {
    const r = await fetch(href, Object.assign({ signal: ctl.signal }, init))
    const body = await r.text()
    return { status: r.status, body: body.slice(0, 2 * 1024 * 1024) }
  } finally {
    clearTimeout(timer)
  }
}

export async function translate (text, to, cfg) {
  cfg = cfg || {}
  to = String(to || 'fa')
  if (!LANG_OK.test(to)) throw new Error('bad language')
  const provider = cfg.provider || 'google'
  if (provider === 'libre') {
    const base = String(cfg.url || '').replace(/\/+$/, '')
    if (!/^https?:\/\//i.test(base)) throw new Error('LibreTranslate URL is not set')
    const r = await postWithTimeout(base + '/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; MessengerTranslate/14.0.89)' },
      body: JSON.stringify({ q: text, source: 'auto', target: to.split('-')[0], format: 'text', api_key: cfg.key || undefined })
    }, 12000)
    if (r.status !== 200) throw new Error('translate failed (' + r.status + ')')
    const j = JSON.parse(r.body)
    return { text: String(j.translatedText || ''), from: (j.detectedLanguage && j.detectedLanguage.language) || '' }
  }
  const r = await postWithTimeout('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=' + encodeURIComponent(to), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; MessengerTranslate/14.0.89)' },
    body: 'q=' + encodeURIComponent(text)
  }, 9000)
  if (r.status !== 200) throw new Error('translate failed (' + r.status + ')')
  const j = JSON.parse(r.body)
  const parts = Array.isArray(j && j[0]) ? j[0] : []
  return { text: parts.map(p => (p && p[0]) || '').join(''), from: (j && j[2]) || '' }
}

const TR_CACHE = new Map()
async function sha1hex (s) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/* POST /api/translate — returns [status, json] */
export async function translateRoute (settings, userId, body) {
  const mode = translateMode(settings)
  if (mode === 'off') return [403, { error: 'TRANSLATE_DISABLED' }]
  const text = String((body && body.text) || '').slice(0, 5000).trim()
  const to = String((body && body.to) || 'fa').slice(0, 10)
  if (!text) return [400, { error: 'EMPTY_TEXT' }]
  if (!LANG_OK.test(to)) return [400, { error: 'BAD_LANGUAGE' }]
  const key = mode + '|' + to + '|' + await sha1hex(text)
  const hit = TR_CACHE.get(key)
  if (hit) return [200, Object.assign({ cached: true }, hit)]
  if (!rateOk('tr:' + userId, 40, 60000)) return [429, { error: 'RATE_LIMITED' }]
  try {
    const r = await translate(text, to, { provider: mode, url: settings.translateUrl, key: settings.translateKey })
    if (!r || !r.text) return [502, { error: 'TRANSLATE_FAILED' }]
    const out = { text: String(r.text).slice(0, 20000), from: String(r.from || '').slice(0, 12), to }
    TR_CACHE.set(key, out)
    if (TR_CACHE.size > 1500) TR_CACHE.delete(TR_CACHE.keys().next().value)
    return [200, out]
  } catch (e) {
    return [502, { error: 'TRANSLATE_FAILED' }]
  }
}
