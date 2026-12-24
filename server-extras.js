'use strict'
/*
 * server-extras.js — v14.0.88
 *
 * Two outbound helpers for server.js, both dependency-free (Node >= 18):
 *
 *   linkPreview(url)   fetches a page and returns { url, site, title, desc,
 *                      imageBuf, imageExt, iw, ih } for the bubble card.
 *   translate(text,to) proxies a translation request (Google "gtx" endpoint
 *                      or a self-hosted LibreTranslate) and returns
 *                      { text, from }.
 *
 * The fetcher is the risky part: a message author chooses the URL, so the
 * server must never be talked into reaching its own network (SSRF). Every
 * hop of every redirect is resolved through `guardedLookup`, which refuses
 * loopback, link-local (cloud metadata), private, CGNAT and multicast
 * addresses unless the operator explicitly allows them for a LAN install.
 * Literal-IP hosts are checked before connecting, because Node skips the
 * lookup hook for them. Bodies are capped, slow servers are cut off, and only
 * http/https on any port is spoken.
 */
const http = require('http')
const https = require('https')
const dns = require('dns')
const net = require('net')
const zlib = require('zlib')

const UA = 'Mozilla/5.0 (compatible; MessengerLinkPreview/14.0.89; like Twitterbot/1.0; +https://github.com/)'

/* ------------------------------------------------------------- addresses */
function isPrivateIp (ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number)
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true
    if (p[0] === 169 && p[1] === 254) return true
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
    if (p[0] === 192 && p[1] === 168) return true
    if (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) return true
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true
    if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return true
    if (p[0] === 198 && p[1] === 51 && p[2] === 100) return true
    if (p[0] === 203 && p[1] === 0 && p[2] === 113) return true
    if (p[0] >= 224) return true
    return false
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase().replace(/^\[|\]$/g, '')
    if (s === '::' || s === '::1') return true
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateIp(mapped[1])
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s)) return true
    if (/^(fe[89ab]|fc|fd|ff)/.test(s)) return true
    if (s.startsWith('64:ff9b:') || s.startsWith('2001:db8') || s.startsWith('100::')) return true
    return false
  }
  return true
}

function guardedLookup (allowPrivate) {
  return function (hostname, options, cb) {
    if (typeof options === 'function') { cb = options; options = {} }
    dns.lookup(hostname, { all: true, verbatim: true }, (err, list) => {
      if (err) return cb(err)
      const ok = (list || []).filter(a => allowPrivate || !isPrivateIp(a.address))
      if (!ok.length) {
        const e = new Error('Address not allowed')
        e.code = 'EBLOCKED'
        return cb(e)
      }
      if (options && options.all) return cb(null, ok)
      return cb(null, ok[0].address, ok[0].family)
    })
  }
}

/* ---------------------------------------------------------------- fetch */
/**
 * GET `url` with redirects (max 4 hops), a total deadline and a byte cap.
 * Resolves { status, type, url, body, truncated } or rejects.
 * `stopAt` (optional) lets the HTML reader stop once </head> has arrived.
 */
function fetchCapped (url, opts) {
  opts = opts || {}
  const maxBytes = opts.maxBytes || 512 * 1024
  const deadline = Date.now() + (opts.timeout || 6000)
  const allowPrivate = !!opts.allowPrivate
  return new Promise((resolve, reject) => {
    let hops = 0
    const go = (href) => {
      let u
      try { u = new URL(href) } catch (e) { return reject(new Error('bad url')) }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return reject(new Error('bad scheme'))
      if (u.username || u.password) return reject(new Error('credentials in url'))
      const host = u.hostname.replace(/^\[|\]$/g, '')
      if (net.isIP(host) && !allowPrivate && isPrivateIp(host)) return reject(Object.assign(new Error('Address not allowed'), { code: 'EBLOCKED' }))
      if (!allowPrivate && /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i.test(host)) return reject(Object.assign(new Error('Address not allowed'), { code: 'EBLOCKED' }))
      const left = deadline - Date.now()
      if (left <= 0) return reject(new Error('timeout'))
      const lib = u.protocol === 'https:' ? https : http
      const req = lib.request(u, {
        method: 'GET',
        lookup: guardedLookup(allowPrivate),
        timeout: left,
        headers: Object.assign({
          'User-Agent': UA,
          'Accept': opts.accept || 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': opts.lang || 'fa,en;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br'
        }, opts.headers || {})
      }, (res) => {
        const st = res.statusCode || 0
        if (st >= 300 && st < 400 && res.headers.location) {
          res.resume()
          if (++hops > 4) return reject(new Error('too many redirects'))
          let next
          try { next = new URL(res.headers.location, u).toString() } catch (e) { return reject(new Error('bad redirect')) }
          return go(next)
        }
        const type = String(res.headers['content-type'] || '').toLowerCase()
        const len = Number(res.headers['content-length'] || 0)
        if (opts.onlyTypes && !opts.onlyTypes.test(type)) { res.resume(); return reject(new Error('type ' + type)) }
        if (opts.strictSize && len && len > maxBytes) { res.resume(); return reject(new Error('too large')) }
        let stream = res
        const enc = String(res.headers['content-encoding'] || '').toLowerCase()
        try {
          if (enc === 'gzip' || enc === 'x-gzip') stream = res.pipe(zlib.createGunzip())
          else if (enc === 'deflate') stream = res.pipe(zlib.createInflate())
          else if (enc === 'br' && zlib.createBrotliDecompress) stream = res.pipe(zlib.createBrotliDecompress())
        } catch (e) { stream = res }
        const chunks = []
        let size = 0
        let done = false
        const finish = (truncated) => {
          if (done) return
          done = true
          try { req.destroy() } catch (e) {}
          resolve({ status: st, type, url: u.toString(), body: Buffer.concat(chunks), truncated: !!truncated })
        }
        stream.on('data', (c) => {
          if (done) return
          size += c.length
          if (size > maxBytes) {
            if (opts.strictSize) { done = true; try { req.destroy() } catch (e) {}; return reject(new Error('too large')) }
            chunks.push(c.subarray(0, c.length - (size - maxBytes)))
            return finish(true)
          }
          chunks.push(c)
          if (opts.stopAt && opts.stopAt.test(c.toString('latin1'))) finish(true)
        })
        stream.on('end', () => finish(false))
        stream.on('error', (e) => { if (!done) { done = true; reject(e) } })
      })
      req.on('timeout', () => { req.destroy(new Error('timeout')) })
      req.on('error', (e) => reject(e))
      req.end()
    }
    go(url)
  })
}

/* ------------------------------------------------------------------ html */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', zwnj: '\u200c', zwj: '\u200d', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•' }
function decodeEntities (s) {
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
function charsetOf (type, headHtml) {
  let cs = (String(type).match(/charset=([\w-]+)/i) || [])[1]
  if (!cs) cs = (headHtml.match(/<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i) || [])[1]
  return (cs || 'utf-8').toLowerCase()
}
function decodeHtml (buf, type) {
  const probe = buf.toString('latin1', 0, Math.min(buf.length, 4096))
  const cs = charsetOf(type, probe)
  try { return new TextDecoder(cs, { fatal: false }).decode(buf) } catch (e) {
    try { return new TextDecoder('utf-8').decode(buf) } catch (e2) { return buf.toString('utf8') }
  }
}
function parseMeta (html) {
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
  const icon = head.match(/<link\b[^>]*rel\s*=\s*["'][^"']*icon[^"']*["'][^>]*>/i)
  if (icon) { const a = attrs(icon[0]); if (a.href) meta['<icon>'] = a.href }
  return meta
}

/* ---------------------------------------------------------------- images */
function imageSize (b) {
  try {
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ext: '.png' }
    if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8), ext: '.gif' }
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const f = b.toString('ascii', 12, 16)
      if (f === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, ext: '.webp' }
      if (f === 'VP8L') { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1, ext: '.webp' } }
      if (f === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), ext: '.webp' }
    }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue }
        const mk = b[i + 1]
        if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue }
        const len = b.readUInt16BE(i + 2)
        if ((mk >= 0xc0 && mk <= 0xc3) || (mk >= 0xc5 && mk <= 0xc7) || (mk >= 0xc9 && mk <= 0xcb) || (mk >= 0xcd && mk <= 0xcf)) {
          return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), ext: '.jpg' }
        }
        i += 2 + len
      }
      return { w: 0, h: 0, ext: '.jpg' }
    }
  } catch (e) {}
  return null
}

/* --------------------------------------------------------------- preview */
const YT = /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be|music\.youtube\.com)$/i

async function linkPreview (url, opts) {
  opts = opts || {}
  const allowPrivate = !!opts.allowPrivate
  let u
  try { u = new URL(/^https?:\/\//i.test(url) ? url : 'http://' + url) } catch (e) { return null }
  let title = ''
  let desc = ''
  let site = ''
  let image = ''
  let finalUrl = u.toString()

  if (YT.test(u.hostname)) {
    try {
      const r = await fetchCapped('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u.toString()), { maxBytes: 64 * 1024, timeout: 5000, accept: 'application/json', allowPrivate })
      if (r.status === 200) {
        const j = JSON.parse(r.body.toString('utf8'))
        title = j.title || ''
        desc = j.author_name || ''
        site = 'YouTube'
        image = j.thumbnail_url || ''
      }
    } catch (e) {}
  }

  if (!title) {
    const r = await fetchCapped(u.toString(), { maxBytes: 512 * 1024, timeout: 6000, stopAt: /<\/head\s*>/i, allowPrivate, lang: opts.lang })
    if (r.status < 200 || r.status >= 400) return null
    finalUrl = r.url
    if (/^image\/(jpeg|png|gif|webp)/.test(r.type)) {
      image = r.url
      title = decodeURIComponent((new URL(r.url).pathname.split('/').pop() || '')).slice(0, 120)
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
      const r = await fetchCapped(iu, { maxBytes: 3 * 1024 * 1024, strictSize: true, timeout: 6000, accept: 'image/webp,image/png,image/jpeg,image/gif;q=0.8', onlyTypes: /^image\/(jpeg|jpg|pjpeg|png|gif|webp)/, allowPrivate })
      if (r.status === 200 && r.body.length > 200) {
        const sz = imageSize(r.body)
        if (sz && (!sz.w || (sz.w >= 32 && sz.h >= 32))) {
          out.imageBuf = r.body
          out.imageExt = sz.ext
          out.iw = sz.w || 0
          out.ih = sz.h || 0
        }
      }
    } catch (e) {}
  }
  return out
}

/* ------------------------------------------------------------- translate */
function postForm (href, form, opts) {
  opts = opts || {}
  return new Promise((resolve, reject) => {
    const u = new URL(href)
    const lib = u.protocol === 'https:' ? https : http
    const body = Buffer.from(form, 'utf8')
    const req = lib.request(u, {
      method: 'POST',
      timeout: opts.timeout || 8000,
      lookup: opts.guard ? guardedLookup(false) : undefined,
      headers: Object.assign({
        'User-Agent': 'Mozilla/5.0 (compatible; MessengerTranslate/14.0.89)',
        'Content-Type': opts.json ? 'application/json' : 'application/x-www-form-urlencoded;charset=UTF-8',
        'Content-Length': body.length,
        'Accept': 'application/json'
      }, opts.headers || {})
    }, (res) => {
      const chunks = []
      let size = 0
      res.on('data', c => { size += c.length; if (size > 2 * 1024 * 1024) { req.destroy(); return } chunks.push(c) })
      res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end(body)
  })
}

function postH2 (origin, path, form, timeout) {
  const http2 = require('http2')
  return new Promise((resolve, reject) => {
    let settled = false
    const done = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); try { client.close() } catch (e) {} fn(v) }
    const client = http2.connect(origin)
    const timer = setTimeout(() => { try { client.destroy() } catch (e) {} done(reject, new Error('timeout')) }, timeout || 9000)
    client.on('error', e => done(reject, e))
    const body = Buffer.from(form, 'utf8')
    const req = client.request({
      ':method': 'POST',
      ':path': path,
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'content-length': body.length,
      'user-agent': 'Mozilla/5.0 (compatible; MessengerTranslate/14.0.89)',
      'accept': 'application/json'
    })
    let status = 0
    const chunks = []
    let size = 0
    req.on('response', h => { status = Number(h[':status']) || 0 })
    req.on('data', c => { size += c.length; if (size > 2 * 1024 * 1024) { req.close(); return } chunks.push(c) })
    req.on('end', () => done(resolve, { status, body: Buffer.concat(chunks).toString('utf8') }))
    req.on('error', e => done(reject, e))
    req.end(body)
  })
}

const LANG_OK = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/

async function translate (text, to, cfg) {
  cfg = cfg || {}
  to = String(to || 'fa')
  if (!LANG_OK.test(to)) throw new Error('bad language')
  const provider = cfg.provider || 'google'
  if (provider === 'libre') {
    const base = String(cfg.url || '').replace(/\/+$/, '')
    if (!/^https?:\/\//i.test(base)) throw new Error('LibreTranslate URL is not set')
    const r = await postForm(base + '/translate', JSON.stringify({ q: text, source: 'auto', target: to.split('-')[0], format: 'text', api_key: cfg.key || undefined }), { json: true, timeout: 12000 })
    if (r.status !== 200) throw new Error('translate failed (' + r.status + ')')
    const j = JSON.parse(r.body)
    return { text: String(j.translatedText || ''), from: (j.detectedLanguage && j.detectedLanguage.language) || '' }
  }
  const path = '/translate_a/single?client=gtx&sl=auto&dt=t&tl=' + encodeURIComponent(to)
  const form = 'q=' + encodeURIComponent(text)
  /* Google answers HTTP/1.1 clients from many server ranges with 429, while
     the same request over HTTP/2 goes through, so h2 is tried first. */
  let r = null
  try { r = await postH2('https://translate.googleapis.com', path, form, 9000) } catch (e) { r = null }
  if (!r || r.status !== 200) r = await postForm('https://translate.googleapis.com' + path, form, { timeout: 9000 })
  if (r.status !== 200) throw new Error('translate failed (' + r.status + ')')
  const j = JSON.parse(r.body)
  const parts = Array.isArray(j && j[0]) ? j[0] : []
  return { text: parts.map(p => (p && p[0]) || '').join(''), from: (j && j[2]) || '' }
}

module.exports = { linkPreview, translate, isPrivateIp, fetchCapped, imageSize, parseMeta, decodeEntities }
