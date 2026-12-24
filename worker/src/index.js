/* Cloudflare Worker port of server.js (v12.41.0).
 * The local Node server is untouched: this file is only used by wrangler.
 * D1 = data, R2 = uploads, Durable Object "Hub" = realtime (SSE + WebSocket).
 */

import { extraRoutes, fastSync, ensureExtra, pollView, aliasMap, appLockOf, privacyAllowsWorker } from './routes2.js'
import { ensureReliable, registerTimedFiles, timedRoute, timedFileState, storeScheduled, scheduledRoute, runMaintenance, nextMaintenanceAt, armMaintenance, queueAnnouncement, deleteMediaBytes } from './reliable.js'

import * as BP from './backend14024.js'
import { cleanEffect, firstUrl, getPreview, translateRoute, translateMode, rateOk } from './extras89.js'

const APP_VERSION = '14.1.1'
const enc = new TextEncoder()

/* per-isolate caches: D1 round trips are what made the hosted app feel slow */
const tokenCache = new Map()
const seenAt = new Map()
const authorCache = new Map()
let epochCache = ''
let allIds = { at: 0, ids: [] }

function json (data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-credentials': 'true',
      'vary': 'Origin',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, x-device-id, range, x-client, accept',
      'access-control-expose-headers': 'content-length, content-range, accept-ranges, x-api-version'
    }
  })
}
function bad (msg, status) { return json({ error: msg }, status || 400) }

function b64url (buf) {
  let s = ''
  const b = new Uint8Array(buf)
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmac (secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)))
}

async function sha256 (text) {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)))
}

let secretCache = { v: '', at: 0 }
async function secretOf (env) {
  if (env.TOKEN_SECRET) return env.TOKEN_SECRET
  if (secretCache.v && Date.now() - secretCache.at < 300000) return secretCache.v
  const row = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('secret').first()
  if (row && row.v) { secretCache = { v: row.v, at: Date.now() }; return row.v }
  const existing=await env.DB.prepare('SELECT id FROM users LIMIT 1').first()
  if(existing)BP.fail('MISSING_EXISTING_KEY',503)
  const s = crypto.randomUUID() + crypto.randomUUID()
  await env.DB.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').bind('secret', s).run()
  secretCache = { v: s, at: Date.now() }
  return s
}

/*
 * ============================================================
 *
 * ============================================================
 */
const MC_MAGIC = new Uint8Array([0x4d, 0x52, 0x58, 0x31]) /* "MRX1" */
const MC_HEADER = 24
const MC_IV_AT = 8
const MC_BLOCK = 16
const MC_KCV_AT = 5

const mcKeyCache = new Map()

async function mcKeyFor (secret) {
  const hit = mcKeyCache.get(secret)
  if (hit) return hit
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('media:' + secret))
  const key = await crypto.subtle.importKey('raw', raw, 'AES-CTR', false, ['encrypt', 'decrypt'])
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  const rec = { key: key, kcv: sum.subarray(0, 3) }
  mcKeyCache.set(secret, rec)
  return rec
}

async function mcKey (env) {
  return (await mcKeyFor(await secretOf(env))).key
}

async function mcCandidates (env) {
  const secrets = []
  const seen = Object.create(null)
  const push = s => { if (s && !seen[s]) { seen[s] = 1; secrets.push(s) } }
  push(env.TOKEN_SECRET)
  try {
    const row = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('secret').first()
    if (row && row.v) push(row.v)
  } catch (e) { }
  if (!secrets.length) push(await secretOf(env))
  const out = []
  for (let i = 0; i < secrets.length; i++) out.push(await mcKeyFor(secrets[i]))
  return out
}

function mcIsEncrypted (head) {
  if (!head || head.length < MC_HEADER) return false
  for (let i = 0; i < 4; i++) if (head[i] !== MC_MAGIC[i]) return false
  return true
}

function mcHasKcv (head) {
  return !!(head && head.length >= MC_HEADER &&
    (head[MC_KCV_AT] | head[MC_KCV_AT + 1] | head[MC_KCV_AT + 2]))
}

function mcKcvMatches (head, rec) {
  for (let i = 0; i < 3; i++) if (head[MC_KCV_AT + i] !== rec.kcv[i]) return false
  return true
}

function mcSniff (b) {
  if (!b || b.length < 4) return false
  const s4 = String.fromCharCode(b[0], b[1], b[2], b[3])
  if (s4 === 'OggS' || s4 === 'RIFF' || s4 === 'fLaC' || s4 === '%PDF' || s4 === 'GIF8') return true
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true /* Matroska/WebM */
  if (b[0] === 0x89 && s4.slice(1) === 'PNG') return true
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true /* JPEG */
  if (b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5)) return true /* zip/ogg-in-zip */
  if (s4.slice(0, 3) === 'ID3') return true
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return true
  if (b.length >= 12) {
    const box = String.fromCharCode(b[4], b[5], b[6], b[7])
    if (box === 'ftyp' || box === 'moov' || box === 'mdat') return true /* mp4/m4a/mov */
  }
  return false
}

const mcPick = new Map()

async function mcResolve (env, fileKey, head, readHead) {
  const cands = await mcCandidates(env)
  if (cands.length === 1) return cands[0].key
  if (mcHasKcv(head)) {
    for (let i = 0; i < cands.length; i++) if (mcKcvMatches(head, cands[i])) return cands[i].key
  }
  const memo = mcPick.get(fileKey)
  if (memo !== undefined) return cands[memo] ? cands[memo].key : cands[0].key
  let first = null
  try { first = await readHead() } catch (e) { first = null }
  if (first && first.length >= 4) {
    const plan = mcPlan(head, 0)
    for (let i = 0; i < cands.length; i++) {
      try {
        const out = new Uint8Array(await crypto.subtle.decrypt(
          { name: 'AES-CTR', counter: plan.counter, length: 64 }, cands[i].key, first
        ))
        if (mcSniff(out)) { mcPick.set(fileKey, i); return cands[i].key }
      } catch (e) { }
    }
  }
  return cands[0].key
}

function mcCounter (iv, n) {
  const c = new Uint8Array(iv)
  let add = n
  for (let i = MC_BLOCK - 1; i >= 0 && add > 0; i--) {
    const v = c[i] + (add % 256)
    c[i] = v & 0xff
    add = Math.floor(add / 256) + (v > 0xff ? 1 : 0)
  }
  return c
}

async function mcEncrypt (env, buf) {
  const iv = crypto.getRandomValues(new Uint8Array(MC_BLOCK))
  const rec = await mcKeyFor(await secretOf(env))
  const body = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-CTR', counter: iv, length: 64 }, rec.key, buf
  ))
  const out = new Uint8Array(MC_HEADER + body.length)
  out.set(MC_MAGIC, 0)
  out[4] = 1
  out.set(rec.kcv, MC_KCV_AT)
  out.set(iv, MC_IV_AT)
  out.set(body, MC_HEADER)
  return out
}

function mcPlan (head, start) {
  const iv = head.subarray(MC_IV_AT, MC_IV_AT + MC_BLOCK)
  const block = Math.floor(start / MC_BLOCK)
  return {
    counter: mcCounter(iv, block),
    skip: start - block * MC_BLOCK,
    fileStart: MC_HEADER + block * MC_BLOCK
  }
}

async function mcDecrypt (env, plan, slice, want, key) {
  const k = key || await mcKey(env)
  const out = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-CTR', counter: plan.counter, length: 64 }, k, slice
  ))
  const from = plan.skip
  const to = want == null ? out.length : Math.min(out.length, from + want)
  return out.subarray(from, to)
}

async function makeToken (env, userId, deviceId) {
  const sid=await BP.newSession(env,userId,deviceId)
  const body=userId+'.'+Date.now()+(sid?'.'+sid:'')
  return body+'.'+await hmac(await secretOf(env),body)
}
async function userFromToken (env, token) {
  if(!token)return null
  const cached=tokenCache.get(token)
  if(cached&&cached.exp>Date.now())return {...cached.user}
  const parts=String(token).split('.')
  if(parts.length!==3 && parts.length!==4)return null
  const sig=parts.pop(),body=parts.join('.')
  if(sig!==await hmac(await secretOf(env),body))return null
  const issued=Number(parts[1])
  if(!Number.isFinite(issued) || issued>Date.now()+60000 || issued<Date.now()-30*86400000)return null
  const user=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(parts[0]).first()
  if(!user || user.deleted || (user.logoutAt && issued<user.logoutAt))return null
  if(parts.length===3) {
    const session=await BP.sessionRow(env,user.id,parts[2])
    if(!session)return null
    user._boundDevice=session.deviceId;user._sessionId=session.sid
  }
  tokenCache.set(token,{user:{...user},exp:Date.now()+60000})
  if(tokenCache.size>500){const first=tokenCache.keys().next().value;tokenCache.delete(first)}
  return user
}

function tokenOf (req, url) {
  const h = req.headers.get('authorization') || ''
  if (h.toLowerCase().startsWith('bearer ')) return h.slice(7).trim()
  return url.searchParams.get('token') || ''
}

function publicUser (u) {
  if (!u) return null
  /* A deleted account is shown the way Telegram shows one: a plain
     "Deleted Account" with the ghost picture, no handle, no biography, no
     last-seen time. Old conversations therefore still read sensibly. */
  if (u.deleted) {
    return {
      id: u.id,
      name: 'Deleted Account',
      username: '',
      avatar: '/ghost.svg',
      about: '',
      bio: '',
      photos: [],
      isAdmin: false,
      superAdmin: false,
      banned: false,
      deleted: true,
      lastSeen: 0,
      hideLastSeen: true
    }
  }
  let photos = []
  try {
    if (u.photos) {
      const arr = typeof u.photos === 'string' ? JSON.parse(u.photos) : u.photos
      if (Array.isArray(arr)) photos = arr.filter(p => p && p.url)
    }
  } catch (e) { photos = [] }
  if (!photos.length && u.avatar) {
    photos = [{ id: 'ph0', url: u.avatar, at: u.createdAt || 0 }]
  }
  return {
    id: u.id,
    name: u.name,
    username: u.username || '',
    avatar: u.avatar || '',
    about: u.about || '',
    bio: u.about || '',
    photos: photos,
    isAdmin: !!u.isAdmin,
    superAdmin: !!u.superAdmin,
    banned: !!u.banned,
    lastSeen: u.hideLastSeen ? 0 : (u.lastSeen || 0),
    hideLastSeen: !!u.hideLastSeen
  }
}

function selfUser (u) {
  const pu = publicUser(u)
  if (!pu) return pu
  pu.phone = u.phone || ''
  pu.phoneCountry = u.phoneCountry || ''
  pu.phoneDiscoverable = u.phoneDiscoverable !== 0
  /* an account opened by an administrator carries a password that the
     administrator also knows, so the client asks its owner to replace it at
     the first sign-in. the flag is cleared by /api/password. */
  pu.mustChangePassword = !!u.mustChangePassword
  return pu
}

const E164_RE = /^\+[1-9]\d{6,17}$/
async function phoneHashOf (e164) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(String(e164 || '')))
  const a = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < a.length; i++) s += a[i].toString(16).padStart(2, '0')
  return s
}

function rid (p) { return (p || 'i') + Math.random().toString(36).slice(2, 10) + Date.now().toString(36) }

/* ---------- data helpers ---------- */

async function chatsOf (env, userId) {
  const rs = await env.DB.prepare(
    "SELECT c.* FROM chats c WHERE c.id = 'public' OR c.ownerId = ? OR c.id IN (SELECT chatId FROM members WHERE userId = ?) OR c.id IN (SELECT v FROM meta WHERE k LIKE 'linked:%') ORDER BY c.lastSeq DESC"
  ).bind(userId, userId).all()
  return rs.results || []
}

async function dialogFor (env, userId, c) {
  const last = await env.DB.prepare(
    'SELECT seq, text, media, sentAt, authorId, deleted FROM live_messages WHERE chatId = ? ORDER BY seq DESC LIMIT 1'
  ).bind(c.id).first()
  const read = await env.DB.prepare('SELECT maxSeq FROM reads WHERE chatId = ? AND userId = ?').bind(c.id, userId).first()
  const pref = await env.DB.prepare('SELECT * FROM prefs WHERE chatId = ? AND userId = ?').bind(c.id, userId).first()
  const maxSeq = (read && read.maxSeq) || 0
  const unread = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM live_messages WHERE chatId = ? AND seq > ? AND deleted = 0 AND authorId != ?'
  ).bind(c.id, maxSeq, userId).first()
  let title = c.title
  let avatar = c.avatar || ''
  let peerId = null
  let canSendVoice = true
  if (c.type === 'private') {
    const other = await env.DB.prepare(
      'SELECT u.* FROM users u JOIN members m ON m.userId = u.id WHERE m.chatId = ? AND u.id != ? LIMIT 1'
    ).bind(c.id, userId).first()
    if (other) {
      title = other.name
      avatar = other.avatar || ''
      peerId = other.id
      canSendVoice = await privacyAllowsWorker(env, other.id, userId, 'voiceMessages')
    }
  }
  let linkedChatId = null
  let linkedChatTitle = null
  try {
    const linkRow = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('linked:' + c.id).first()
    if (linkRow && linkRow.v) {
      linkedChatId = linkRow.v
      const gRow = await env.DB.prepare('SELECT title FROM chats WHERE id = ?').bind(linkedChatId).first()
      if (gRow && gRow.title) linkedChatTitle = gRow.title
    }
  } catch (_) {}

  return {
    id: c.id,
    type: c.type,
    title: title,
    username: c.username || '',
    avatar: avatar,
    about: c.about || '',
    peerId: peerId,
    canSendVoice: canSendVoice,
    lastSeq: c.lastSeq || 0,
    lastText: last ? (last.deleted ? '' : (last.text || '')) : '',
    lastAt: last ? last.sentAt : c.createdAt,
    unread: (unread && unread.n) || 0,
    muted: !!(pref && pref.muted),
    pinnedChat: !!(pref && pref.pinnedChat),
    archived: !!(pref && pref.archived),
    pinned: c.pinned ? JSON.parse(c.pinned) : [],
    linkedChatId: linkedChatId,
    linkedChatTitle: linkedChatTitle
  }
}

function rowToMsg (r, authorName, viewerId, avatar, badge) {
  const out = {
    id: r.chatId + ':' + r.seq,
    seq: r.seq,
    chatId: r.chatId,
    authorId: r.authorId,
    author: authorName || '',
    authorName: authorName || '',
    authorAvatar: avatar || null,
    authorBadge: badge || (r.nx ? (function(){ try { return JSON.parse(r.nx).authorBadge || null } catch(_){return null} })() : null),
    text: r.deleted ? '' : (r.text || ''),
    media: r.media ? JSON.parse(r.media) : null,
    poll: r.poll ? pollView(JSON.parse(r.poll), viewerId || null) : null,
    reactions: r.reactions ? JSON.parse(r.reactions) : {},
    replyTo: r.replyTo || 0,
    storyReply: r.storyReply ? (typeof r.storyReply === 'string' ? JSON.parse(r.storyReply) : r.storyReply) : (r.nx ? (function(){ try { return JSON.parse(r.nx).storyReply || null } catch(_){return null} })() : null),
    wallpaperOffer: r.wallpaperOffer ? (typeof r.wallpaperOffer === 'string' ? JSON.parse(r.wallpaperOffer) : r.wallpaperOffer) : (r.nx ? (function(){ try { return JSON.parse(r.nx).wallpaperOffer || null } catch(_){return null} })() : null),
    fwdFrom: r.fwdFrom ? JSON.parse(r.fwdFrom) : null,
    sentAt: r.sentAt,
    editedAt: r.editedAt || 0,
    deleted: !!r.deleted,
    burned: !!r.burned
  }
  if (r.service) out.service = r.service
  if (r.clientId) out.tempId = r.clientId
  if (r.effect) out.effect = r.effect
  if (r.nx) {
    try {
      const parsedNx = typeof r.nx === 'string' ? JSON.parse(r.nx) : r.nx
      if (parsedNx) {
        if (parsedNx.stickers) out.stickers = parsedNx.stickers
        if (parsedNx.effect) out.effect = parsedNx.effect
        if (parsedNx.commentCount !== undefined) out.commentCount = parsedNx.commentCount
        if (parsedNx.threadPostSeq) out.threadPostSeq = parsedNx.threadPostSeq
        if (parsedNx.channelId) out.channelId = parsedNx.channelId
        if (parsedNx.storyReply && !out.storyReply) out.storyReply = parsedNx.storyReply
        if (parsedNx.wallpaperOffer && !out.wallpaperOffer) out.wallpaperOffer = parsedNx.wallpaperOffer
        /* v14.0.89: link cards (same shape as server.js) */
        if (parsedNx.preview && !r.deleted) out.preview = parsedNx.preview
        if (parsedNx.noPreview) out.noPreview = true
        out.nx = parsedNx
      }
    } catch (_) {}
  }
  return out
}

async function nameMap (env, ids) {
  const uniq = [...new Set(ids.filter(Boolean))]
  if (!uniq.length) return {}
  const marks = uniq.map(() => '?').join(',')
  const rs = await env.DB.prepare('SELECT id, name FROM users WHERE id IN (' + marks + ')').bind(...uniq).all()
  const map = {}
  for (const r of rs.results || []) map[r.id] = r.name
  return map
}

/* like nameMap but keeps the avatar too, with fast in-memory isolate caching */
async function authorMap (env, ids) {
  const uniq = [...new Set(ids.filter(Boolean))]
  if (!uniq.length) return {}
  const now = Date.now()
  const map = {}
  const missing = []
  for (const id of uniq) {
    const hit = authorCache.get(id)
    if (hit && now - hit.at < 180000) {
      map[id] = hit.data
    } else {
      missing.push(id)
    }
  }
  if (missing.length) {
    const marks = missing.map(() => '?').join(',')
    let rs
    try {
      rs = await env.DB.prepare('SELECT id, name, avatar, badge FROM users WHERE id IN (' + marks + ')').bind(...missing).all()
    } catch (_) {
      rs = await env.DB.prepare('SELECT id, name, avatar FROM users WHERE id IN (' + marks + ')').bind(...missing).all()
    }
    for (const r of rs.results || []) {
      const data = { name: r.name, avatar: r.avatar || null, badge: r.badge || null }
      map[r.id] = data
      authorCache.set(r.id, { at: now, data })
    }
  }
  return map
}

/* ---------- realtime hub (Durable Object) ---------- */

export class Hub {
  constructor (state, env) {
    this.state = state
    this.env = env
    this.sse = new Set()
    this.log = []   // [{ pts, t, d }]
    this.pts = 0
    this.waiters = []
    this.voice = null
    /* group-call roster for a 'gcall:<chatId>' hub */
    this.gc = null
    this.sessionCache = new Map()
  }

  async fetch (req) {
    const url = new URL(req.url)

    if(url.pathname==='/forget') {
      const b=await req.json();this.log=this.log.filter(e=>{const d=e.d || {};return d.chatId!==b.chatId || (b.seqs && !b.seqs.includes(Number(d.seq || (d.message && d.message.seq))) && !(d.seqs || []).some(s=>b.seqs.includes(s)))})
      return new Response('ok')
    }
    if (url.pathname === '/push') {
      const payload = await req.text()
      await this.broadcast(payload)
      try {
        const ev = JSON.parse(payload)
        this.pts++
        this.log.push({ pts: this.pts, t: ev.t, d: ev.d, _deviceId:ev._deviceId, _secret:ev._secret })
        if (this.log.length > 300) this.log.splice(0, this.log.length - 300)
      } catch (e) {}
      const ws = this.waiters
      this.waiters = []
      for (const w of ws) { try { w() } catch (e) {} }
      return new Response('ok')
    }

    if (url.pathname === '/ws') {
      const pair = new WebSocketPair()
      pair[1].serializeAttachment({deviceId:url.searchParams.get('deviceId') || '',sid:url.searchParams.get('sid') || ''})
      this.state.acceptWebSocket(pair[1])
      return new Response(null, { status: 101, webSocket: pair[0] })
    }

    /*
     * ============================================================
     *
     * ============================================================
     */
    if (url.pathname === '/voice-push') {
      let b = {}
      try { b = await req.json() } catch (e) { b = {} }
      const from = String(b.from || '')
      const data = String(b.data || '')
      if (!from || !data) {
        return new Response(JSON.stringify({ ok: false }), {
          headers: { 'content-type': 'application/json; charset=utf-8' }
        })
      }
      if (!this.voice) this.voice = { lanes: new Map(), seq: 0 }
      this.voice.seq++
      let lane = this.voice.lanes.get(from)
      if (!lane) { lane = []; this.voice.lanes.set(from, lane) }
      lane.push({ seq: this.voice.seq, data: data })
      const vid = !!b.video
      const keep = vid ? 2 : 40
      if (lane.length > keep) lane.splice(0, lane.length - keep)
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'content-type': 'application/json; charset=utf-8' }
      })
    }

    if (url.pathname === '/voice-pull') {
      const me = url.searchParams.get('me') || ''
      const since = Math.max(0, Number(url.searchParams.get('since')) || 0)
      const out = []
      let last = since
      if (this.voice) {
        for (const [uid, lane] of this.voice.lanes) {
          if (uid === me) continue
          for (const c of lane) {
            if (c.seq > since) {
              out.push(c.data)
              if (c.seq > last) last = c.seq
            }
          }
        }
      }
      const cap = url.searchParams.get('video') === '1' ? 1 : 12
      return new Response(JSON.stringify({ chunks: out.slice(-cap), last: last }), {
        headers: { 'content-type': 'application/json; charset=utf-8' }
      })
    }

    if (url.pathname === '/voice-end') {
      this.voice = null
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'content-type': 'application/json; charset=utf-8' }
      })
    }

    /* group-call roster. One DO per chat ('gcall:<chatId>'), holding who is
       in the voice chat and their mute/cam state. Same trade-off as the
       voice lanes above: in memory, so an idle room dies with the DO. */
    if (url.pathname === '/gcall') {
      let b = {}
      try { b = await req.json() } catch (e) { b = {} }
      const op = String(b.op || '')
      const me = String(b.userId || '')
      const J = (x) => new Response(JSON.stringify(x), {
        headers: { 'content-type': 'application/json; charset=utf-8' }
      })
      const snap = () => this.gc
        ? {
            chatId: this.gc.chatId,
            callId: this.gc.callId,
            video: !!this.gc.video,
            startedBy: this.gc.startedBy,
            startedAt: this.gc.startedAt,
            parts: [...this.gc.parts.entries()].map(([id, s]) => ({
              userId: id, muted: !!s.muted, cam: !!s.cam, hand: !!s.hand, pcm: !!s.pcm
            }))
          }
        : null
      if (this.gc && Date.now() - this.gc.at > 300000) this.gc = null
      if (op === 'get') return J({ call: snap() })
      if (op === 'join') {
        if (!this.gc) {
          this.gc = {
            chatId: String(b.chatId || ''),
            callId: 'g' + Math.random().toString(36).slice(2, 10),
            video: !!b.video,
            startedBy: me,
            startedAt: Date.now(),
            at: Date.now(),
            parts: new Map()
          }
        }
        if (this.gc.parts.size >= 30 && !this.gc.parts.has(me)) return J({ full: true, call: snap() })
        if (!this.gc.parts.has(me)) this.gc.parts.set(me, { muted: false, cam: !!b.video, hand: false, pcm: !!b.pcm })
        this.gc.at = Date.now()
        return J({ call: snap() })
      }
      if (!this.gc) return J({ call: null })
      this.gc.at = Date.now()
      if (op === 'leave' || op === 'kick') {
        this.gc.parts.delete(op === 'kick' ? String(b.target || '') : me)
        if (!this.gc.parts.size) { const was = snap(); this.gc = null; return J({ call: null, was: was }) }
        return J({ call: snap() })
      }
      if (op === 'state') {
        const st = this.gc.parts.get(me)
        if (st) {
          if (b.muted != null) st.muted = !!b.muted
          if (b.cam != null) st.cam = !!b.cam
          if (b.hand != null) st.hand = !!b.hand
          if (b.pcm != null) st.pcm = !!b.pcm
        }
        return J({ call: snap() })
      }
      if (op === 'mute') {
        const st = this.gc.parts.get(String(b.target || ''))
        if (!st) return J({ absent: true, call: snap() })
        st.muted = b.muted == null ? true : !!b.muted
        return J({ call: snap() })
      }
      if (op === 'muteAll') {
        for (const [id, st] of this.gc.parts) if (id !== me) st.muted = true
        return J({ call: snap() })
      }
      if (op === 'end') { const was = snap(); this.gc = null; return J({ call: null, was: was }) }
      return J({ call: snap() })
    }

    if (url.pathname === '/sse') {
      const { readable, writable } = new TransformStream()
      const writer = writable.getWriter()
      writer._deviceId=url.searchParams.get('deviceId') || '';writer._sid=url.searchParams.get('sid') || ''
      this.sse.add(writer)
      writer.write(enc.encode('retry: 2000\n\n')).catch(() => {})
      // real data frames, not comments: the client uses them to prove the
      // stream works and otherwise switches to long-polling on its own
      writer.write(enc.encode('data: {"t":"hello","d":{}}\n\n')).catch(() => {})
      const beat = setInterval(() => {
        if (!this.sse.has(writer)) { clearInterval(beat); return }
        writer.write(enc.encode('data: {"t":"hb","d":{}}\n\n'))
          .catch(() => { this.sse.delete(writer); clearInterval(beat) })
      }, 15000)
      return new Response(readable, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive'
        }
      })
    }

    if (url.pathname === '/poll') {
      const since = Math.max(0, Number(url.searchParams.get('pts')) || 0)
      /* Number(url.searchParams.get('timeout')) || 25000 */
      const rawWait = url.searchParams.get('timeout')
      const wait = rawWait === null || rawWait === ''
        ? 25000
        : Math.min(25000, Math.max(0, Number(rawWait) || 0))
      const reply = () => {
        const dev=url.searchParams.get('deviceId') || ''
        const ups=this.log.filter(e=>e.pts>since && (!e._secret || !!dev) && (!e._deviceId || e._deviceId===dev)).map(e=>({pts:e.pts,t:e.t,d:e.d}))
        return new Response(JSON.stringify({ pts: this.pts, tooLong: false, updates: ups }), {
          headers: { 'content-type': 'application/json; charset=utf-8' }
        })
      }
      // the object may have been evicted, so the client can be ahead of us
      if (since > this.pts) {
        return new Response(JSON.stringify({ pts: this.pts, tooLong: true, updates: [] }), {
          headers: { 'content-type': 'application/json; charset=utf-8' }
        })
      }
      if (this.pts > since || wait === 0) return reply()
      await new Promise(res => {
        let done = false
        const fin = () => { if (!done) { done = true; res(null) } }
        this.waiters.push(fin)
        setTimeout(fin, wait)
      })
      return reply()
    }

    return new Response('not found', { status: 404 })
  }

  async broadcast(payload) {
    const ev = JSON.parse(payload), wire = JSON.stringify({ t: ev.t, d: ev.d })
    const now = Date.now()
    const allows = async (dev, sid) => {
      if (ev._secret && (!dev || !sid)) return false
      if (ev._deviceId && ev._deviceId !== dev) return false
      if (sid) {
        const hit = this.sessionCache.get(sid)
        if (hit && now < hit.exp) {
          if (!hit.valid) return false
        } else {
          const row = await this.env.DB.prepare('SELECT sid FROM device_sessions WHERE sid=? AND revoked=0').bind(sid).first()
          const valid = !!row
          this.sessionCache.set(sid, { valid, exp: now + 60000 })
          if (this.sessionCache.size > 200) this.sessionCache.delete(this.sessionCache.keys().next().value)
          if (!valid) return false
        }
      }
      return true
    }
    for (const ws of this.state.getWebSockets()) {
      const a = ws.deserializeAttachment() || {}
      if (await allows(a.deviceId, a.sid)) try { ws.send(wire) } catch (_) {}
    }
    for (const w of [...this.sse]) if (await allows(w._deviceId, w._sid)) w.write(enc.encode('data: ' + wire + '\n\n')).catch(() => this.sse.delete(w))
  }

  webSocketMessage (ws, msg) {
    if (msg === 'ping') { try { ws.send('pong') } catch (e) {} }
  }

  webSocketClose (ws) { try { ws.close() } catch (e) {} }
}

function hubFor (env, key) {
  return env.HUB.get(env.HUB.idFromName(key))
}

const chatMembersCache = new Map()

/* fan out one event to every member of a chat, exactly like sendToChat() in server.js */
async function emit (env, chatId, event, data) {
  let ids = null
  const now = Date.now()
  if (chatId === 'public') {
    if (now - allIds.at > 60000) {
      const all = await env.DB.prepare('SELECT id FROM users').all()
      allIds = { at: now, ids: (all.results || []).map(r => r.id) }
    }
    ids = allIds.ids
  } else {
    const cached = chatMembersCache.get(chatId)
    if (cached && now < cached.exp) {
      ids = cached.ids
    } else {
      const ms = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ?').bind(chatId).all()
      ids = (ms.results || []).map(r => r.userId)
      chatMembersCache.set(chatId, { ids, exp: now + 45000 })
      if (chatMembersCache.size > 300) chatMembersCache.delete(chatMembersCache.keys().next().value)
    }
  }
  const uniq = [...new Set(ids)]
  const isSecret = chatId !== 'public' && !!(await env.DB.prepare('SELECT secret FROM chats WHERE id=?').bind(chatId).first())?.secret
  if (!isSecret) {
    const payload = JSON.stringify({ t: event, d: Object.assign({ chatId: chatId }, data) })
    await Promise.all(uniq.map(id => hubFor(env, 'u:' + id).fetch('https://hub/push', { method: 'POST', body: payload })))
  } else {
    await Promise.all(uniq.map(id => emitUser(env, id, event, Object.assign({ chatId }, data))))
  }
}
async function emitUser(env,userId,event,data) {
  const scope=await BP.eventScope(env,userId,data && data.chatId,event)
  if(scope===null)return
  const payload=JSON.stringify({t:event,d:data,...scope})
  return hubFor(env,'u:'+userId).fetch('https:' + '//hub/push',{method:'POST',body:payload})
}

const SYS_ID = 'sysbot'

async function ensureSysUser (env) {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO users (id, name, username, pass, phrase, createdAt, lastSeen, avatar, about) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    SYS_ID, 'سرویس پیام‌رسان', 'service',
    'x-no-login-' + SYS_ID, 'x-no-phrase-' + SYS_ID,
    Date.now(), Date.now(), '/sysbot.svg', 'اعلان‌های امنیتی، کد ورود و خوش‌آمدگویی'
  ).run().catch(() => {})
}

async function sysChat (env, userId) {
  await ensureSysUser(env)
  const found = await env.DB.prepare(
    'SELECT c.id AS id FROM chats c ' +
    'JOIN members m1 ON m1.chatId = c.id AND m1.userId = ? ' +
    'JOIN members m2 ON m2.chatId = c.id AND m2.userId = ? ' +
    "WHERE c.type = 'private' LIMIT 1"
  ).bind(userId, SYS_ID).first().catch(() => null)
  if (found && found.id) return found.id
  const id = 'sys_' + userId
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO chats (id, type, lastSeq, createdAt) VALUES (?, 'private', 0, ?)").bind(id, now),
    env.DB.prepare("INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, 'member', ?)").bind(id, userId, now),
    env.DB.prepare("INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, 'member', ?)").bind(id, SYS_ID, now)
  ])
  await emitUser(env, userId, 'chat.created', { chatId: id })
  return id
}

async function sysNotify (env, userId, text, nx=null) {
  const chatId=await sysChat(env,userId)
  const clientId=nx && nx.id ? 'announce:'+nx.id : null
  if (clientId) {
    const old=await env.DB.prepare('SELECT seq FROM live_messages WHERE chatId=? AND authorId=? AND clientId=?').bind(chatId,SYS_ID,clientId).first()
    if (old) return chatId
  }
  const r=await env.DB.prepare('UPDATE chats SET lastSeq=lastSeq+1 WHERE id=? RETURNING lastSeq').bind(chatId).first()
  if (!r) throw new Error('Service chat missing')
  const now=Date.now(),seq=r.lastSeq
  try {
    await env.DB.prepare('INSERT INTO messages(chatId,seq,authorId,text,reactions,sentAt,service,nx,clientId) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(chatId,seq,SYS_ID,String(text),'{}',now,'notice',nx?JSON.stringify(nx):null,clientId).run()
  } catch(e) {
    if (clientId && await env.DB.prepare('SELECT seq FROM live_messages WHERE chatId=? AND authorId=? AND clientId=?').bind(chatId,SYS_ID,clientId).first()) return chatId
    throw e
  }
  const msg=rowToMsg({chatId,seq,authorId:SYS_ID,text:String(text),sentAt:now,service:'notice',nx:nx?JSON.stringify(nx):null},'Messenger Service',userId,'/sysbot.svg')
  await emitUser(env,userId,'msg.new',{chatId,message:msg})
  return chatId
}

/* ---------- auth routes ---------- */

let publicChecked = false
async function ensurePublic (env) {
  if (publicChecked) return
  const has = await env.DB.prepare("SELECT id, type FROM chats WHERE id = 'public'").first()
  if (!has) {
    await env.DB.prepare(
      "INSERT INTO chats (id, type, title, isPublic, lastSeq, createdAt) VALUES ('public', 'channel', 'کانال عمومی', 1, 0, ?)"
    ).bind(Date.now()).run()
    publicChecked = true
    return
  }
  if (has.type !== 'channel') {
    try {
      await env.DB.prepare(
        "UPDATE chats SET type = 'channel', title = CASE WHEN title IS NULL OR title IN ('Public chat', 'گفتگوی عمومی') THEN 'کانال عمومی' ELSE title END WHERE id = 'public' AND type <> 'channel'"
      ).run()
    } catch (e) {}
  }
  await ensurePublicOwner(env)
  publicChecked = true
}

async function ensurePublicOwner (env) {
  try {
    const row = await env.DB.prepare("SELECT ownerId FROM chats WHERE id = 'public'").first()
    if (row && row.ownerId) {
      await env.DB.prepare(
        "UPDATE members SET role = 'owner' WHERE chatId = 'public' AND userId = ? AND role <> 'owner'"
      ).bind(row.ownerId).run()
      return
    }
    const sa = await env.DB.prepare(
      'SELECT id FROM users WHERE superAdmin = 1 ORDER BY createdAt ASC LIMIT 1'
    ).first()
    if (!sa) return
    await env.DB.batch([
      env.DB.prepare("UPDATE chats SET ownerId = ? WHERE id = 'public'").bind(sa.id),
      env.DB.prepare(
        "INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES ('public', ?, 'owner', ?)"
      ).bind(sa.id, Date.now())
    ])
  } catch (e) {}
}

async function epochOf (env) {
  if (epochCache) return epochCache
  const row = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('epoch').first()
  if (row && row.v) { epochCache = row.v; return epochCache }
  const e = 'e' + Date.now().toString(36)
  await env.DB.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').bind('epoch', e).run()
  epochCache = e
  return e
}

/* the 12.45 build created a UNIQUE INDEX on lower(name), which now makes any
   repeated display name throw a constraint error (a raw 500 for the client).
   auth runs before extraRoutes, so the cleanup has to live here too. */
const authReady = new WeakSet()
const AUTH_FIX = [
  "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT, pass TEXT NOT NULL, avatar TEXT, about TEXT, phrase TEXT, isAdmin INTEGER DEFAULT 0, lastSeen INTEGER DEFAULT 0, hideLastSeen INTEGER DEFAULT 0, createdAt INTEGER)",
  "CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, type TEXT NOT NULL, title TEXT, avatar TEXT, about TEXT, ownerId TEXT, isPublic INTEGER DEFAULT 0, lastSeq INTEGER DEFAULT 0, createdAt INTEGER)",
  "CREATE TABLE IF NOT EXISTS members (chatId TEXT NOT NULL, userId TEXT NOT NULL, role TEXT, joinedAt INTEGER, PRIMARY KEY (chatId, userId))",
  "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)",
  'DROP INDEX IF EXISTS users_name_ci',
  'ALTER TABLE users ADD COLUMN username TEXT',
  'ALTER TABLE users ADD COLUMN avatar TEXT',
  'ALTER TABLE users ADD COLUMN about TEXT',
  'ALTER TABLE users ADD COLUMN phrase TEXT',
  'ALTER TABLE users ADD COLUMN isAdmin INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN lastSeen INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN hideLastSeen INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN createdAt INTEGER',
  'ALTER TABLE users ADD COLUMN superAdmin INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN banned INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN banReason TEXT',
  'ALTER TABLE users ADD COLUMN bannedAt INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN logoutAt INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN phone TEXT',
  'ALTER TABLE users ADD COLUMN phoneHash TEXT',
  'ALTER TABLE users ADD COLUMN phoneCountry TEXT',
  'ALTER TABLE users ADD COLUMN phoneDiscoverable INTEGER DEFAULT 1',
  'ALTER TABLE users ADD COLUMN mustChangePassword INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN deleted INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN deletedAt INTEGER DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS users_phone_hash ON users (phoneHash)',
  'CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, chatId TEXT, chatTitle TEXT, seq INTEGER, byId TEXT, byName TEXT, authorId TEXT, authorName TEXT, reason TEXT, note TEXT, text TEXT, at INTEGER, resolved INTEGER DEFAULT 0, resolvedAt INTEGER)',
  'CREATE INDEX IF NOT EXISTS reports_at ON reports (at)',
  'CREATE INDEX IF NOT EXISTS reports_dup ON reports (byId, chatId, seq)',
  'ALTER TABLE reports ADD COLUMN media TEXT',
  "CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, userId TEXT NOT NULL, media TEXT NOT NULL, caption TEXT, duration INTEGER DEFAULT 5, createdAt INTEGER, expiresAt INTEGER, views TEXT DEFAULT '[]', likes TEXT DEFAULT '[]')",
  'CREATE INDEX IF NOT EXISTS stories_user ON stories (userId)',
  'CREATE INDEX IF NOT EXISTS stories_exp ON stories (expiresAt)',
  'CREATE TABLE IF NOT EXISTS story_hides (userId TEXT NOT NULL, hiddenUserId TEXT NOT NULL, PRIMARY KEY (userId, hiddenUserId))',
  'ALTER TABLE users ADD COLUMN badge TEXT'
]
/* every statement is optional: the ones that already applied simply throw and
   are ignored. this repairs databases left half-built by older deploys. */
let schemaAuthReady = false
async function ensureAuth (env) {
  if (schemaAuthReady) return
  if (authReady.has(env.DB)) { schemaAuthReady = true; return }
  try {
    const v=await env.DB.prepare("SELECT v FROM meta WHERE k='schema-auth-14052'").first()
    if (v && v.v==='1') { authReady.add(env.DB); schemaAuthReady = true; return }
  } catch (_) {}
  authReady.add(env.DB)
  schemaAuthReady = true
  for (const sql of AUTH_FIX) {
    try { await env.DB.prepare(sql).run() } catch (e) {}
  }
  await env.DB.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES ('schema-auth-14052','1')").run()
  try {
    const names = String(env.SUPER_ADMIN || 'iamamir').split(',').map(s => s.trim().replace(/^@/, '')).filter(Boolean)
    for (const n of names) {
      await env.DB.prepare(
        'UPDATE users SET superAdmin = 1, isAdmin = 1 WHERE lower(username) = lower(?) OR lower(name) = lower(?)'
      ).bind(n, n).run()
    }
    const has = await env.DB.prepare('SELECT id FROM users WHERE superAdmin = 1 LIMIT 1').first()
    if (!has) {
      await env.DB.prepare(
        'UPDATE users SET superAdmin = 1, isAdmin = 1 WHERE id = (SELECT id FROM users ORDER BY createdAt ASC LIMIT 1)'
      ).run()
    }
  } catch (e) {}
}

async function handleAuth (env, path, body, req) {
  if (path !== '/api/register' && path !== '/api/login' && path !== '/api/recover') return null
  await ensureAuth(env)
  if (path === '/api/register') {
    /* The operator can close sign-ups to keep the load down. The very first
       account is always allowed, otherwise the server could never be set up. */
    const set = await adminSettings(env)
    if (set.allowRegister === false) {
      const any = await env.DB.prepare('SELECT id FROM users LIMIT 1').first()
      if (any) return bad('ثبت‌نام در این سرور بسته است', 403)
    }
    /* the web client posts { username, password, name }; the native app posts
       { name, pass }. accept both, and never mix the two columns up again. */
    const username = String(body.username || '').trim().replace(/^@/, '')
    const name = String(body.name || '').trim() || username
    const pass = String(body.pass || body.password || '')
    if (name.length < 2) return bad('نام باید دست‌کم ۲ نویسه باشد')
    if (pass.length < 4) return bad('رمز باید دست‌کم ۴ نویسه باشد')
    if (username) {
      if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return bad('شناسه فقط حروف انگلیسی، ����دد و _ (۳ تا ۳۲ نویسه)')
      if (['admin', 'support', 'system', 'telegram', 'me', 'saved', 'null', 'root'].includes(username.toLowerCase())) return bad('این شناسه رزرو شده است')
      const dupU = await env.DB.prepare("SELECT id FROM users WHERE username IS NOT NULL AND username <> '' AND lower(username) = lower(?)").bind(username).first()
      if (dupU) return bad('این شناسه قبلاً گرفته شده است')
    }
    /* display names are NOT unique — two people may both be called «Amir»,
       exactly like Telegram. only the @username has to be unique. */
    let phone = ''
    let phoneHash = ''
    const phoneCountry = String(body.phoneCountry || '').slice(0, 2).toUpperCase()
    if (body.phone) {
      phone = String(body.phone).trim()
      if (!E164_RE.test(phone)) return bad('شمارهٔ تلفن نامعتبر است')
      phoneHash = await phoneHashOf(phone)
      const dupP = await env.DB.prepare('SELECT id FROM users WHERE phoneHash = ?').bind(phoneHash).first()
      if (dupP) return bad('این شماره قبلاً ثبت شده است', 409)
    }
    const id = rid('u')
    const words = []
    for (let i = 0; i < 12; i++) words.push(Math.random().toString(36).slice(2, 7))
    const phrase = words.join(' ')
    const passHash = await sha256(pass)
    const phraseHash = await sha256(phrase)
    const insert = () => env.DB.prepare(
      'INSERT INTO users (id, name, username, pass, phrase, createdAt, lastSeen, phone, phoneHash, phoneCountry, phoneDiscoverable) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
    ).bind(
      id, name, username || null, passHash, phraseHash, Date.now(), Date.now(),
      phone || null, phoneHash || null, phoneCountry || null
    ).run()
    try {
      await insert()
    } catch (e) {
      /* a leftover unique index from an older build is the usual culprit:
         drop it and try once more before giving up with a readable message */
      const m = String(e && e.message ? e.message : e)
      try { await env.DB.prepare('DROP INDEX IF EXISTS users_name_ci').run() } catch (e2) {}
      try {
        await insert()
      } catch (e3) {
        const m3 = String(e3 && e3.message ? e3.message : e3)
        if (/UNIQUE/i.test(m3) && /username/i.test(m3)) return bad('این شناسه قبلاً گرفته شده است')
        if (/UNIQUE/i.test(m3)) return bad('این حساب از پیش وجود دارد — وارد شوید')
        return bad('ثبت‌نام ناموفق بود: ' + (m3 || m).slice(0, 160))
      }
    }
    await ensurePublic(env)
    await env.DB.prepare('INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, ?, ?)')
      .bind('public', id, 'member', Date.now()).run()
    allIds = { at: 0, ids: [] }
    if (phoneHash) {
      try {
        const matchingUsers = await env.DB.prepare('SELECT userId FROM contacts WHERE contactId = ?').bind(id).all()
        for (const row of (matchingUsers.results || [])) {
          await emitUser(env, row.userId, 'contact.joined', { userId: id, name: name, username: username || '', at: Date.now() })
        }
      } catch (_) {}
    }
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
    await sysNotify(env, id,
      'سلام ' + name + '! 👋\n\n' +
      'به پیام‌رسان محلی خوش آمدید. همه‌ی پیام‌ها روی همین شبکه می‌ماند و بیرون نمی‌رود.\n\n' +
      (username ? '• شناسه‌ی شما: @' + username + '\n' : '') +
      '• برای شروع گفتگو روی دکمه‌ی + بزنید\n' +
      '• عبارت بازیابی ۱۲ کلمه‌ای را یادداشت کنید\n' +
      '• هر ورود تازه را همینجا خبر می‌دهم')
    return json({
      token: await makeToken(env, id, req.headers.get('x-device-id') || ''),
      user: selfUser(u),
      phrase: phrase,
      recoveryPhrase: phrase,
      recoveryWords: words
    })
  }

  if (path === '/api/login') {
    /* the web client only sends `username`; the native app only sends `name`.
       either one may be the display name or the @id, so match both, case-free */
    const who = String(body.username || body.name || '').trim().replace(/^@/, '')
    const pass = String(body.pass || body.password || '')
    if (!who) return bad('نام کاربری را وارد کنید')
    /* several accounts may share a display name, so try every candidate and
       let the password decide which one is really logging in */
    const cand = await env.DB.prepare('SELECT * FROM users WHERE lower(name) = lower(?) OR lower(username) = lower(?) ORDER BY (lower(username) = lower(?)) DESC LIMIT 20').bind(who, who, who).all()
    const rows = cand.results || []
    if (!rows.length) return bad('کاربری با این نام پیدا نشد', 404)
    const hash = await sha256(pass)
    const u = rows.find(r => r.pass === hash) || rows[0]
    if (u.pass !== hash) return bad('رمز نادرست است', 401)
    if (u.banned) return bad('این حساب مسدود شده است' + (u.banReason ? ' — ' + u.banReason : ''), 403)
    await env.DB.prepare('UPDATE users SET lastSeen = ? WHERE id = ?').bind(Date.now(), u.id).run()
    await sysNotify(env, u.id,
      'ورود تازه به حساب شما\n\n' +
      'روش: ورود با رمز\n' +
      'زمان: ' + new Date().toISOString().slice(11, 16) + '\n\n' +
      'اگر خودتان بودید این پیام را نادیده بگیرید؛ ' +
      'در غیر این صورت از تنظیمات ، بخش دستگاه‌ها، ' +
      'نشست را ببندید و رمز را عوض کنید.')
    return json({ token: await makeToken(env, u.id, req.headers.get('x-device-id') || ''), user: selfUser(u) })
  }

  if (path === '/api/recover') {
    const phrase = String(body.phrase || '').trim().replace(/\s+/g, ' ')
    const pass = String(body.pass || body.password || body.newPassword || '')
    if (pass.length < 4) return bad('رمز تازه دست‌کم ۴ نویسه باشد')
    const h = await sha256(phrase)
    const u = await env.DB.prepare('SELECT * FROM users WHERE phrase = ?').bind(h).first()
    if (!u) return bad('عبارت بازیابی پیدا نشد', 404)
    const fresh = []
    for (let i = 0; i < 12; i++) fresh.push(Math.random().toString(36).slice(2, 7))
    const freshPhrase = fresh.join(' ')
    await BP.revokeDeviceSecrets(env,u.id,null,backendHelpers())
    await env.DB.prepare('UPDATE device_sessions SET revoked=1 WHERE userId=?').bind(u.id).run()
    await env.DB.prepare('UPDATE users SET logoutAt=? WHERE id=?').bind(Date.now(),u.id).run()
    await env.DB.prepare('UPDATE users SET pass = ?, phrase = ? WHERE id = ?')
      .bind(await sha256(pass), await sha256(freshPhrase), u.id).run()
    return json({
      token: await makeToken(env, u.id, req.headers.get('x-device-id') || ''),
      user: selfUser(u),
      phrase: freshPhrase,
      recoveryPhrase: freshPhrase,
      recoveryWords: fresh
    })
  }

  return null
}

/* ---------- messaging routes ---------- */

/*
 * ============================================================
 * ============================================================
 */

const REPORT_REASONS = ['spam', 'violence', 'porn', 'child', 'fake', 'illegal', 'other', 'explicit']

async function reportRoute (env, user, body) {
  await ensureAuth(env)
  const chatId = String(body.chatId || '')
  const seq = Number(body.seq || 0)
  if (!chatId || !seq) return bad('گفتگو یافت نشد', 404)
  if (!await isMember(env, chatId, user.id)) return bad('گفتگو یافت نشد', 404)
  const rawReason = String(body.reason || '').trim()
  if (!REPORT_REASONS.includes(rawReason)) return bad('دلیل گزارش نامعتبر است')
  const reason = rawReason === 'explicit' ? 'porn' : rawReason
  const msg = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
  if (!msg) return bad('پیام یافت نشد', 404)
  if (msg.authorId === user.id) return bad('پیام خودتان را نمی‌توانید گزارش کنید')
  const dup = await env.DB.prepare('SELECT id FROM reports WHERE byId = ? AND chatId = ? AND seq = ?')
    .bind(user.id, chatId, seq).first()
  if (dup) return json({ ok: true, duplicate: true })
  const chat = await env.DB.prepare('SELECT title, type FROM chats WHERE id = ?').bind(chatId).first()
  const names = await nameMap(env, [msg.authorId])
  const mediaVal = msg.media ? (typeof msg.media === 'string' ? msg.media : JSON.stringify(msg.media)) : null
  await env.DB.prepare(
    'INSERT INTO reports (id, chatId, chatTitle, seq, byId, byName, authorId, authorName, reason, note, text, media, at, resolved) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)'
  ).bind(
    rid('r'), chatId, (chat && chat.title) || 'گفتگوی خصوصی', seq,
    user.id, user.name, msg.authorId, names[msg.authorId] || '?',
    body.reason, String(body.note || '').slice(0, 300),
    String(msg.text || '').slice(0, 300), mediaVal, Date.now()
  ).run()
  return json({ ok: true })
}

/*
 * Server-wide switches. The Node build keeps these on db.settings; here they
 * live in the meta table so no schema change is needed.
 */
const SETTINGS_KEY = 'settings'
const DEFAULT_SETTINGS = { allowRegister: true, maxAccountsPerDevice: 3, retentionDays: 0, linkPreviews: true, linkPreviewLan: false, translate: 'google', translateUrl: '', translateKey: '' }

/* v14.0.89: the translate key never goes back to a browser, only whether it is set */
function shownSettings (s) {
  const out = Object.assign({}, s)
  out.translateKey = s && s.translateKey ? '\u2022\u2022\u2022\u2022' : ''
  out.linkPreviewLan = false
  return out
}

async function adminSettings (env) {
  try {
    const r = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind(SETTINGS_KEY).first()
    if (r && r.v) return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(r.v))
  } catch (e) {}
  return Object.assign({}, DEFAULT_SETTINGS)
}

async function saveSettings (env, next) {
  const merged = Object.assign(await adminSettings(env), next || {})
  await env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
    .bind(SETTINGS_KEY, JSON.stringify(merged)).run()
  return merged
}

async function purgePlan (env) {
  try {
    const r = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('purgePlan').first()
    if (r && r.v) return JSON.parse(r.v)
  } catch (e) {}
  return null
}

async function adminRoutes (env, user, p, req, url, body) {
  await ensureAuth(env)
  if (!user.superAdmin) return bad('فقط سوپرادمین دسترسی دارد', 403)

  /* the administrator hands out a ready account with a temporary password.
     the row is marked so the owner is forced to pick their own password at
     the first sign-in, exactly like the Node build. */
  if (p === '/api/admin/users/create' && req.method === 'POST') {
    const username = String(body.username || '').trim().replace(/^@/, '').toLowerCase()
    const name = String(body.name || '').trim().slice(0, 64) || username
    const pass = String(body.password || body.pass || '')
    if (!/^[a-z0-9_]{3,32}$/.test(username)) return bad('شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)')
    if (name.length < 2) return bad('نام باید دست‌کم ۲ نویسه باشد')
    if (pass.length < 4) return bad('رمز باید دست‌کم ۴ نویسه باشد')
    const dup = await env.DB.prepare(
      "SELECT id FROM users WHERE username IS NOT NULL AND username <> '' AND lower(username) = lower(?)"
    ).bind(username).first()
    if (dup) return bad('این شناسه قبلاً گرفته شده است', 409)
    const id = rid('u')
    const words = []
    for (let i = 0; i < 12; i++) words.push(Math.random().toString(36).slice(2, 7))
    const phrase = words.join(' ')
    const now = Date.now()
    await env.DB.prepare(
      'INSERT INTO users (id, name, username, pass, phrase, createdAt, lastSeen, phoneDiscoverable, mustChangePassword) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)'
    ).bind(id, name, username, await sha256(pass), await sha256(phrase), now, now).run()
    try {
      await sysNotify(
        env, id,
        'این حساب را مدیر ساخته است. برای امنیت حسابتان در بخش «تنظیمات ← گذرواژه» یک گذرواژهٔ تازه بگذارید.'
      )
    } catch (e) {}
    const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
    return json({
      ok: true,
      user: publicUser(row),
      recoveryPhrase: phrase,
      mustChangePassword: true
    })
  }

  if (p === '/api/admin/settings') {
    if (req.method === 'POST') {
      const next = {}
      if (body.allowRegister !== undefined) next.allowRegister = !!body.allowRegister
      if (body.retentionDays !== undefined) next.retentionDays = Math.max(0, parseInt(body.retentionDays, 10) || 0)
      if (body.maxAccountsPerDevice !== undefined) {
        next.maxAccountsPerDevice = Math.min(3, Math.max(1, parseInt(body.maxAccountsPerDevice, 10) || 3))
      }
      if (body.minVersionCode !== undefined) next.minVersionCode = Math.max(0, parseInt(body.minVersionCode, 10) || 0)
      if (body.forceUpdate !== undefined) next.forceUpdate = !!body.forceUpdate
      if (body.allowStories !== undefined) next.allowStories = !!body.allowStories
      /* v14.0.89: link previews + translation (same keys as server.js) */
      if (body.linkPreviews !== undefined) next.linkPreviews = !!body.linkPreviews
      if (body.translate !== undefined) next.translate = ['google', 'libre', 'off'].includes(String(body.translate)) ? String(body.translate) : 'google'
      if (body.translateUrl !== undefined) next.translateUrl = /^https?:\/\/[^\s]{3,300}$/i.test(String(body.translateUrl).trim()) ? String(body.translateUrl).trim() : ''
      if (body.translateKey !== undefined) next.translateKey = String(body.translateKey || '').slice(0, 200)
      return json({ ok: true, settings: shownSettings(await saveSettings(env, next)) })
    }
    return json({ settings: shownSettings(await adminSettings(env)), purgePlan: await purgePlan(env) })
  }

  /*
   * Dated purge. It counts first by default: dryRun is the safe path and an
   * explicit confirm token is required before anything is actually removed.
   */
  if (p === '/api/admin/purge' && req.method === 'POST') {
    const after = parseInt(body.after, 10) || 0
    const before = parseInt(body.before, 10) || 0
    if (!before || before < after) return bad('بازهٔ زمانی نامعتبر است')
    const mediaOnly = !!body.mediaOnly

    const where = mediaOnly
      ? 'sentAt >= ? AND sentAt <= ? AND media IS NOT NULL'
      : 'sentAt >= ? AND sentAt <= ?'

    const cnt = await env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT chatId) AS c FROM live_messages WHERE ' + where)
      .bind(after, before).first()
    const messages = (cnt && cnt.n) || 0
    const chats = (cnt && cnt.c) || 0

    if (body.dryRun !== false) return json({ dryRun: true, messages, chats })
    if (body.confirm !== 'PURGE') return bad('برای حذف قطعی confirm باید PURGE باشد')

    const doomed=await env.DB.prepare('SELECT chatId,seq,media FROM live_messages WHERE '+where).bind(after,before).all()
    for (const m of doomed.results||[]) { if (m.media) await deleteMediaBytes(env,JSON.parse(m.media)) }
    await env.DB.prepare((mediaOnly ? 'UPDATE messages SET media=NULL WHERE ' : 'UPDATE messages SET deleted=1,text=NULL,media=NULL,poll=NULL WHERE ')+where).bind(after,before).run()
    for (const cid of new Set((doomed.results||[]).map(m=>m.chatId))) await emit(env,cid,'purged',{after,before,mediaOnly,messages})
    await env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
      .bind('purgePlan', JSON.stringify(null)).run()
    return json({ ok: true, messages, chats })
  }

  /* Warn first: the plan is stored so clients can show the ultimatum and
     people get a chance to export before anything is deleted. */
  if (p === '/api/admin/purge/warn' && req.method === 'POST') {
    const plan = {
      after: parseInt(body.after, 10) || 0,
      before: parseInt(body.before, 10) || 0,
      mediaOnly: !!body.mediaOnly,
      at: parseInt(body.at, 10) || 0,
      by: user.id,
      createdAt: Date.now()
    }
    if (!plan.before || plan.before<=plan.after) return bad('Invalid date range',400)
    if (!plan.at) plan.at=Date.now()+3*86400000
    await env.DB.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
      .bind('purgePlan', JSON.stringify(plan)).run()
    const date=v=>new Date(v).toISOString().slice(0,10)
    const text=String(body.text||'').trim() || 'Message cleanup notice: '+date(plan.after)+' - '+date(plan.before)+'. Export anything you need before '+date(plan.at)+'.'
    const nx={kind:'announce',id:rid('purge'),title:'Message cleanup notice',body:text,at:Date.now(),from:user.id,pin:true,purge:plan}
    const delivery=await queueAnnouncement(env,user,nx,reliableHelpers())
    return json({...delivery,plan})
  }

  if (p === '/api/admin/purge/cancel' && req.method === 'POST') {
    await env.DB.prepare('DELETE FROM meta WHERE k = ?').bind('purgePlan').run()
    return json({ ok: true })
  }

  /* Whole-server snapshot. Bounded so one request cannot exhaust memory. */
  const backupTables = ['users','chats','members','messages','reads','prefs','contacts','blocks','userdata','e2e_keys','e2e_otp','reports','stickerpacks','stickerinstalls','scheduled_messages','timed_media','timed_files','announcements','announcement_delivery','device_sessions','device_keys','secret_chats','chat_policy','send_clock','upload_owners','call_events','call_reads','meta']
  if (p === '/api/admin/db-export' && req.method === 'GET') {
    const db = {}
    const present = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
    const exists = new Set(present.results.map(x=>x.name))
    for(const table of backupTables){
      if(!exists.has(table))continue
      const rows=await env.DB.prepare('SELECT * FROM "'+table+'" LIMIT 100001').all()
      if(rows.results.length>100000)return bad('Use the D1 database export for backups larger than 100000 rows per table',413)
      db[table]=rows.results
    }
    return json({kind:'messenger-worker-snapshot',version:APP_VERSION,at:new Date().toISOString(),complete:true,mediaIncluded:false,db})
  }
  if (p === '/api/admin/db-import' && req.method === 'POST') {
    if(body.confirm!=='REPLACE')return bad('Restore requires confirmation',400)
    const db=body.db||(body.snapshot&&body.snapshot.db)
    if(!db||!Array.isArray(db.users)||!Array.isArray(db.chats)||!Array.isArray(db.messages))return bad('A Worker database backup is required; a Node backup has a different format',400)
    const stmts=[]
    for(const table of backupTables){
      if(db[table]!==undefined&&!Array.isArray(db[table]))return bad('Invalid backup table: '+table,400)
      if(!Array.isArray(db[table]))continue
      const info=(await env.DB.prepare('PRAGMA table_info("'+table+'")').all()).results
      if(!info.length)continue
      let rows=db[table]
      if(table==='users')rows=rows.filter(x=>x&&x.id!==user.id).concat([user])
      if(rows.some(x=>!x||typeof x!=='object'||Array.isArray(x)))return bad('Invalid backup row: '+table,400)
      // Only known schema columns are accepted. Missing optional columns use defaults.
      const cs=info.filter(c=>rows.some(row=>row[c.name]!==undefined)).map(c=>c.name)
      for(const c of info.filter(c=>c.notnull&&!c.dflt_value))if(rows.some(row=>row[c.name]===undefined||row[c.name]===null))return bad('Missing required backup field: '+table+'.'+c.name,400)
      stmts.push(env.DB.prepare('DELETE FROM "'+table+'"'))
      if(!rows.length)continue
      if(!cs.length)return bad('Backup has no recognized columns: '+table,400)
      const insert='INSERT INTO "'+table+'" ('+cs.map(c=>'"'+c+'"').join(',')+') SELECT '+cs.map(c=>"json_extract(value, '$."+c+"')").join(',')+' FROM json_each(?)'
      let chunk=[],length=2
      for(const row of rows){
        const text=JSON.stringify(row)
        if(text.length>500000)return bad('Backup row is too large for safe restore',413)
        if(length+text.length>500000&&chunk.length){stmts.push(env.DB.prepare(insert).bind(JSON.stringify(chunk)));chunk=[];length=2}
        chunk.push(row);length+=text.length+1
      }
      if(chunk.length)stmts.push(env.DB.prepare(insert).bind(JSON.stringify(chunk)))
    }
    // One D1 transaction: a failed constraint can never leave a half-erased DB.
    if(stmts.length>80)return bad('Backup exceeds the atomic web restore limit; use D1 native import',413)
    try{await env.DB.batch(stmts)}catch(e){return bad('Restore rolled back: '+String(e.message).slice(0,180),400)}
    tokenCache.clear();allIds.at=0
    await armMaintenance(env)
    return json({ok:true,users:db.users.length,chats:db.chats.length,statements:stmts.length})
  }

  if (p === '/api/admin/stats') {
    const one = async (sql, ...args) => {
      try {
        const r = await env.DB.prepare(sql).bind(...args).first()
        return (r && (r.n != null ? r.n : 0)) || 0
      } catch (e) { return 0 }
    }
    const now = Date.now()
    return json({
      users: await one('SELECT COUNT(*) AS n FROM users'),
      banned: await one('SELECT COUNT(*) AS n FROM users WHERE banned = 1'),
      admins: await one('SELECT COUNT(*) AS n FROM users WHERE superAdmin = 1'),
      chats: await one('SELECT COUNT(*) AS n FROM chats'),
      groups: await one("SELECT COUNT(*) AS n FROM chats WHERE type = 'group'"),
      channels: await one("SELECT COUNT(*) AS n FROM chats WHERE type = 'channel'"),
      privates: await one("SELECT COUNT(*) AS n FROM chats WHERE type = 'private'"),
      messages: await one('SELECT COUNT(*) AS n FROM messages'),
      media: await one('SELECT COUNT(*) AS n FROM live_messages WHERE media IS NOT NULL'),
      reports: await one('SELECT COUNT(*) AS n FROM reports WHERE resolved = 0'),
      reportsAll: await one('SELECT COUNT(*) AS n FROM reports'),
      online: await one('SELECT COUNT(*) AS n FROM users WHERE lastSeen > ?', now - 70000),
      today: await one('SELECT COUNT(*) AS n FROM users WHERE createdAt > ?', now - 86400000),
      msgToday: await one('SELECT COUNT(*) AS n FROM live_messages WHERE sentAt > ?', now - 86400000),
      runtime: 'cloudflare',
      version: APP_VERSION,
      uptime: 0,
      memoryMb: 0
    })
  }

  if (p === '/api/admin/users') {
    const q = String(url.searchParams.get('q') || '').trim().replace(/^@/, '')
    const limit = Math.min(Number(url.searchParams.get('limit') || 200), 500)
    const rs = q
      ? await env.DB.prepare(
        'SELECT * FROM users WHERE name LIKE ? OR username LIKE ? OR id = ? ORDER BY lastSeen DESC LIMIT ?'
      ).bind('%' + q + '%', '%' + q + '%', q, limit).all()
      : await env.DB.prepare('SELECT * FROM users ORDER BY lastSeen DESC LIMIT ?').bind(limit).all()
    const rows = rs.results || []
    const counts = {}
    try {
      const cr = await env.DB.prepare('SELECT userId, COUNT(*) AS n FROM members GROUP BY userId').all()
      for (const r of (cr.results || [])) counts[r.userId] = r.n
    } catch (e) {}
    const users = rows.map(u => Object.assign({}, publicUser(u), {
      superAdmin: !!u.superAdmin,
      banned: !!u.banned,
      banReason: u.banReason || null,
      createdAt: u.createdAt || 0,
      lastSeen: u.lastSeen || 0,
      online: (u.lastSeen || 0) > Date.now() - 70000,
      sessions: u.logoutAt ? 0 : 1,
      chats: counts[u.id] || 0,
      isMe: u.id === user.id
    }))
    return json({ users: users })
  }

  if (p === '/api/admin/ban' && req.method === 'POST') {
    const t = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(body.userId || '')).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    if (t.superAdmin) return bad('سوپرادمین را نمی‌توان مسدود کرد')
    const banned = !!body.banned
    const reason = banned ? String(body.reason || '').slice(0, 200) : null
    await env.DB.prepare('UPDATE users SET banned = ?, banReason = ?, bannedAt = ?, logoutAt = ? WHERE id = ?')
      .bind(banned ? 1 : 0, reason, banned ? Date.now() : 0, banned ? Date.now() : (t.logoutAt || 0), t.id).run()
    tokenCache.clear()
    if (banned) await emitUser(env, t.id, 'account.banned', { reason: reason })
    return json({ ok: true, banned: banned })
  }

  if (p === '/api/admin/promote' && req.method === 'POST') {
    const t = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(body.userId || '')).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    const sup = !!body.superAdmin
    if (!sup && t.id === user.id) return bad('نمی‌توانید دسترسی خودتان را بردارید')
    await env.DB.prepare('UPDATE users SET superAdmin = ?, isAdmin = ? WHERE id = ?')
      .bind(sup ? 1 : 0, sup ? 1 : (t.isAdmin ? 1 : 0), t.id).run()
    tokenCache.clear()
    await emitUser(env, t.id, 'account.role', { superAdmin: sup })
    return json({ ok: true, superAdmin: sup })
  }

  if (p === '/api/admin/logout' && req.method === 'POST') {
    const t = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(String(body.userId || '')).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    await env.DB.prepare('UPDATE users SET logoutAt = ? WHERE id = ?').bind(Date.now(), t.id).run()
    tokenCache.clear()
    await emitUser(env, t.id, 'account.logout', {})
    return json({ ok: true })
  }

  if (p === '/api/admin/badge' && req.method === 'POST') {
    const t = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(String(body.userId || '')).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    const badge = body.badge ? String(body.badge).slice(0, 32) : null
    try {
      await env.DB.prepare('UPDATE users SET badge = ? WHERE id = ?').bind(badge, t.id).run()
    } catch (_) {}
    authorCache.delete(t.id)
    tokenCache.clear()
    await emit(env, 'public', 'user.updated', { id: t.id, badge: badge })
    return json({ ok: true, badge: badge })
  }

  if (p === '/api/admin/delete' && req.method === 'POST') {
    const id = String(body.userId || '')
    const t = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    if (t.superAdmin) return bad('سوپرادمین را نمی‌توان حذف کرد')
    const steps = [
      'DELETE FROM members WHERE userId = ?',
      'DELETE FROM reads WHERE userId = ?',
      'DELETE FROM prefs WHERE userId = ?',
      'DELETE FROM contacts WHERE userId = ? OR contactId = ?',
      'DELETE FROM reports WHERE byId = ?',
      'DELETE FROM users WHERE id = ?'
    ]
    for (const sql of steps) {
      try {
        const st = env.DB.prepare(sql)
        await (sql.indexOf('contactId') > -1 ? st.bind(id, id) : st.bind(id)).run()
      } catch (e) {}
    }
    tokenCache.clear()
    allIds = { at: 0, ids: [] }
    await emitUser(env, id, 'account.logout', {})
    return json({ ok: true })
  }

  if (p === '/api/admin/edit' && req.method === 'POST') {
    const t = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(String(body.userId || '')).first()
    if (!t) return bad('کاربر یافت نشد', 404)
    const sets = []
    const vals = []
    if (body.name != null) {
      const nm = String(body.name).trim()
      if (nm.length < 2) return bad('نام باید دست‌کم ۲ نویسه باشد')
      sets.push('name = ?'); vals.push(nm)
    }
    if (body.username != null) {
      const un = String(body.username).trim().replace(/^@/, '')
      if (un) {
        if (!/^[a-zA-Z0-9_]{3,32}$/.test(un)) return bad('شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)')
        const dup = await env.DB.prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id <> ?').bind(un, t.id).first()
        if (dup) return bad('این شناسه قبلاً گرفته شده است')
      }
      sets.push('username = ?'); vals.push(un || null)
    }
    if (body.about != null) { sets.push('about = ?'); vals.push(String(body.about).slice(0, 300)) }
    if (body.pass) {
      const pw = String(body.pass)
      if (pw.length < 4) return bad('رمز باید دست‌کم ۴ نویسه باشد')
      sets.push('pass = ?'); vals.push(await sha256(pw))
      sets.push('logoutAt = ?'); vals.push(Date.now())
    }
    if (!sets.length) return json({ ok: true, noop: true })
    vals.push(t.id)
    await env.DB.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run()
    tokenCache.clear()
    if (body.pass) await emitUser(env, t.id, 'account.logout', {})
    return json({ ok: true })
  }

  if (p === '/api/admin/reports') {
    const rs = await env.DB.prepare('SELECT * FROM reports ORDER BY at DESC LIMIT 200').all()
    return json({
      reports: (rs.results || []).map(r => {
        let med = null
        if (r.media) {
          try { med = JSON.parse(r.media) } catch (_) {}
        }
        return Object.assign({}, r, { resolved: !!r.resolved, media: med })
      })
    })
  }

  if (p === '/api/admin/reports/resolve' && req.method === 'POST') {
    const rep = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(String(body.id || '')).first()
    await env.DB.prepare('UPDATE reports SET resolved = 1, resolvedAt = ? WHERE id = ?')
      .bind(Date.now(), String(body.id || '')).run()
    if (rep && rep.byId) {
      try {
        await sysNotify(env, rep.byId, 'گزارش شما دربارهٔ پیام در گفتگوی مربوطه توسط تیم مدیریت بررسی و رسیدگی شد. از همکاری شما سپاسگزاریم.')
      } catch (_) {}
    }
    if (rep && rep.authorId && rep.authorId !== 'sysbot') {
      try {
        await sysNotify(env, rep.authorId, '⚠️ اخطار مدیریت: یکی از پیام‌های شما به دلیل نقض قوانین گزارش و توسط تیم نظارت تأیید شد. لطفاً در ارسال محتوا دقت فرمایید.\n\n⚠️ Warning: One of your messages was reported and confirmed for violating community rules. Please adhere to the guidelines.')
      } catch (_) {}
    }
    return json({ ok: true })
  }

  if (p === '/api/admin/chats') {
    const q = String(url.searchParams.get('q') || '').trim()
    const rs = q
      ? await env.DB.prepare('SELECT * FROM chats WHERE title LIKE ? OR id = ? ORDER BY lastSeq DESC LIMIT 200').bind('%' + q + '%', q).all()
      : await env.DB.prepare('SELECT * FROM chats ORDER BY lastSeq DESC LIMIT 200').all()
    const counts = {}
    try {
      const cr = await env.DB.prepare('SELECT chatId, COUNT(*) AS n FROM members GROUP BY chatId').all()
      for (const r of (cr.results || [])) counts[r.chatId] = r.n
    } catch (e) {}
    return json({
      chats: (rs.results || []).map(c => ({
        id: c.id, type: c.type, title: c.title || '', avatar: c.avatar || '',
        ownerId: c.ownerId || '', isPublic: !!c.isPublic, lastSeq: c.lastSeq || 0,
        createdAt: c.createdAt || 0, members: counts[c.id] || 0
      }))
    })
  }

  if (p === '/api/admin/chat/delete' && req.method === 'POST') {
    const id = String(body.chatId || '')
    if (!id) return bad('گفتگو یافت نشد', 404)
    if (id === 'public') return bad('گفتگوی عمومی حذف نمی‌شود')
    for (const sql of ['DELETE FROM live_messages WHERE chatId = ?', 'DELETE FROM members WHERE chatId = ?',
      'DELETE FROM reads WHERE chatId = ?', 'DELETE FROM prefs WHERE chatId = ?',
      'DELETE FROM reports WHERE chatId = ?', 'DELETE FROM chats WHERE id = ?']) {
      try { await env.DB.prepare(sql).bind(id).run() } catch (e) {}
    }
    return json({ ok: true })
  }

  if (p === '/api/admin/message/delete' && req.method === 'POST') {
    const chatId = String(body.chatId || '')
    const seq = Number(body.seq || 0)
    if (!chatId || !seq) return bad('پیام یافت نشد', 404)
    const has = await env.DB.prepare('SELECT seq FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
    if (!has) return bad('پیام یافت نشد', 404)
    await env.DB.prepare('UPDATE messages SET deleted = 1, text = NULL, media = NULL WHERE chatId = ? AND seq = ?')
      .bind(chatId, seq).run()
    await emit(env, chatId, 'msg.deleted', { seqs: [seq] })
    return json({ ok: true })
  }

  /*
   * Parity with server.js. An announcement belongs in every account's own
   * service chat: posting it into the public room only reached whoever
   * happened to have that room open, and left nothing behind for anyone who
   * was offline at the time.
   */
  if (p === '/api/admin/broadcast' && req.method === 'POST') {
    const text = String(body.text || '').trim().slice(0, 4000)
    if (!text) return bad('Message text is required', 400)
    const targetUserId = String(body.userId || '').trim()
    const target = String(body.target || 'all')
    const announceId = rid('a')
    const nx = { kind: 'announce', id: announceId, title: String(body.title || '').slice(0, 200), body: text, at: Date.now(), from: user.id, pin: body.pin !== false }

    if (targetUserId) {
      const targetUser = await env.DB.prepare('SELECT id, name FROM users WHERE id = ? OR lower(username) = lower(?)').bind(targetUserId, targetUserId.replace(/^@/, '')).first()
      if (!targetUser) return bad('User not found', 404)
      await sysNotify(env, targetUser.id, text, nx)
      await emitUser(env, targetUser.id, 'announce', nx)
      return json({ ok: true, delivered: 1, id: announceId, target: targetUser.name })
    }

    if (target === 'week' || target === 'month') {
      const cutoff = Date.now() - (target === 'week' ? 7 : 30) * 86400000
      const query = target === 'week'
        ? "SELECT id FROM users WHERE id <> 'sysbot' AND COALESCE(deleted, 0) = 0 AND createdAt >= ?"
        : "SELECT id FROM users WHERE id <> 'sysbot' AND COALESCE(deleted, 0) = 0 AND (lastSeen >= ? OR createdAt >= ?)"
      const rows = target === 'week'
        ? (await env.DB.prepare(query).bind(cutoff).all()).results || []
        : (await env.DB.prepare(query).bind(cutoff, cutoff).all()).results || []

      let count = 0
      for (const r of rows) {
        try {
          await sysNotify(env, r.id, text, nx)
          await emitUser(env, r.id, 'announce', nx)
          count++
        } catch (_) {}
      }
      return json({ ok: true, delivered: count, id: announceId })
    }

    return json(await queueAnnouncement(env, user, nx, reliableHelpers()))
  }
  if (p === '/api/admin/broadcast/status' && req.method === 'GET') {
    const r=await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS delivered FROM announcement_delivery WHERE id=?").bind(url.searchParams.get('id')||'').first()
    return json({ok:true,delivered:Number(r.delivered||0),queued:Number(r.total||0)-Number(r.delivered||0)})
  }

  return bad('مسیر مدیریتی یافت نشد', 404)
}

const memberCache = new Map()
async function isMember (env, chatId, userId) {
  if (chatId === 'public') return true
  const key = chatId + ':' + userId
  const hit = memberCache.get(key)
  if (hit && Date.now() < hit.exp) return hit.val
  const r = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ? AND userId = ?').bind(chatId, userId).first()
  let ok = !!r
  if (!ok) {
    const c = await env.DB.prepare('SELECT ownerId, type FROM chats WHERE id = ?').bind(chatId).first()
    if (c && (c.ownerId === userId || c.type === 'public')) ok = true
  }
  memberCache.set(key, { val: ok, exp: Date.now() + 60000 })
  if (memberCache.size > 500) memberCache.delete(memberCache.keys().next().value)
  return ok
}

async function canPost (env,chatId,user) { return BP.canSend(await BP.chatContext(env,user,chatId)) }

async function sendMessage (env, user, body, ctx) {
  const chatId = String(body.chatId || '')
  if (!chatId) return bad('chatId required')
  const text = String(body.text || '').slice(0, 8000)
  const media = body.media || null
  const poll = body.poll || null
  if (!text && !media && !poll) return bad('empty message')
  /* v14.0.89: one sanitiser for every effect that enters the database
     (normal send and the scheduled path, which stores this same body) */
  if (body.effect !== undefined) {
    const fx = cleanEffect(body.effect)
    if (fx) body.effect = fx
    else delete body.effect
  }
  if (body.noPreview) body.noPreview = true
  else delete body.noPreview

  const clientId = body.tempId ? String(body.tempId).slice(0, 160) : null
  if (clientId) {
    const old = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId=? AND authorId=? AND clientId=?').bind(chatId, user.id, clientId).first()
    if (old) return json({ message: rowToMsg(old, user.name, user.id, user.avatar), id: old.chatId + ':' + old.seq, seq: old.seq, tempId: clientId, sentAt: old.sentAt })
  }

  const c = await BP.validateSend(env, user, body, true)
  if (c && c.type === 'private') {
    try {
      const other = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ? AND userId <> ? LIMIT 1').bind(chatId, user.id).first()
      if (other && other.userId) {
        const b = await env.DB.prepare('SELECT userId FROM blocks WHERE (userId = ? AND peerId = ?) OR (userId = ? AND peerId = ?) LIMIT 1').bind(other.userId, user.id, user.id, other.userId).first()
        if (b) {
          if (b.userId === other.userId) return bad('این کاربر شما را مسدود کرده است', 403)
          return bad('این کاربر را مسدود کرده‌اید', 403)
        }
        if (media && ['voice', 'audio_note', 'videonote', 'video_note'].includes(media.kind)) {
          const ok = await privacyAllowsWorker(env, other.userId, user.id, 'voiceMessages')
          if (!ok) return bad('این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است', 403)
        }
      }
    } catch (_) {}
  }
  if (body.scheduleAt !== undefined && body.scheduleAt !== null) {
    if (c && c.secret) return bad('Scheduling is unavailable in secret chats', 400)
    return storeScheduled(env, user, body, reliableHelpers())
  }
  const row = await env.DB.prepare('UPDATE chats SET lastSeq=lastSeq+1 WHERE id=? RETURNING lastSeq').bind(chatId).first()
  if (!row) return bad('Chat not found',404)
  const seq = row.lastSeq
  const now = Date.now()
  /* v14.0.89 fix: these lived inside the try block below, so the message was
     stored but building the reply threw "nxStr is not defined" (503) and
     msg.new never went out */
  const extraNx = {}
  if (body.storyReply) extraNx.storyReply = typeof body.storyReply === 'object' ? body.storyReply : JSON.parse(body.storyReply)
  if (body.wallpaperOffer) extraNx.wallpaperOffer = typeof body.wallpaperOffer === 'object' ? body.wallpaperOffer : JSON.parse(body.wallpaperOffer)
  if (body.effect) extraNx.effect = body.effect
  if (body.noPreview) extraNx.noPreview = true
  if (body.threadPostSeq) extraNx.threadPostSeq = Number(body.threadPostSeq)
  if (body.channelId) extraNx.channelId = String(body.channelId)
  const nxStr = Object.keys(extraNx).length ? JSON.stringify(extraNx) : null

  try {
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO messages (chatId, seq, authorId, text, media, poll, reactions, replyTo, fwdFrom, sentAt, clientId, nx) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
    ).bind(
      chatId, seq, user.id, text,
      media ? JSON.stringify(media) : null,
      poll ? JSON.stringify(poll) : null,
      '{}', Number(body.replyTo || 0),
      body.fwdFrom ? JSON.stringify(body.fwdFrom) : null, now, clientId, nxStr
    ),
    env.DB.prepare('INSERT OR REPLACE INTO reads (chatId, userId, maxSeq, at) VALUES (?,?,?,?)').bind(chatId, user.id, seq, now)
  ])
  } catch(e) {
    if (clientId) {
      const old=await env.DB.prepare('SELECT * FROM live_messages WHERE chatId=? AND authorId=? AND clientId=?').bind(chatId,user.id,clientId).first()
      if (old) return json({message:rowToMsg(old,user.name,user.id,user.avatar),seq:old.seq,tempId:clientId,sentAt:old.sentAt})
    }
    throw e
  }
  const msg = rowToMsg({
    chatId: chatId, seq: seq, authorId: user.id, text: text,
    media: media ? JSON.stringify(media) : null,
    poll: poll ? JSON.stringify(poll) : null,
    reactions: '{}', replyTo: Number(body.replyTo || 0),
    storyReply: body.storyReply ? (typeof body.storyReply === 'object' ? body.storyReply : JSON.parse(body.storyReply)) : null,
    wallpaperOffer: body.wallpaperOffer ? (typeof body.wallpaperOffer === 'object' ? body.wallpaperOffer : JSON.parse(body.wallpaperOffer)) : null,
    effect: body.effect || null,
    fwdFrom: body.fwdFrom ? JSON.stringify(body.fwdFrom) : null,
    sentAt: now, editedAt: 0, deleted: 0,
    nx: nxStr
  }, user.name, user.id, user.avatar || null)
  msg.tempId = body.tempId || null

  const backgroundTasks = async () => {
    try { await registerTimedFiles(env, chatId, seq, media) } catch (_) {}
    try { await emit(env, chatId, 'msg.new', { message: msg, tempId: body.tempId || null }) } catch (_) {}

    // Channel discussion post mirroring & pinning
    try {
      const chRow = await env.DB.prepare("SELECT type, title, avatar FROM chats WHERE id = ?").bind(chatId).first()
      if (chRow && chRow.type === 'channel') {
        const linkRow = await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind('linked:' + chatId).first()
        if (linkRow && linkRow.v) {
          const gid = linkRow.v
          const gRow = await env.DB.prepare("SELECT * FROM chats WHERE id = ?").bind(gid).first()
          if (gRow) {
            const incRes = await env.DB.prepare("UPDATE chats SET lastSeq = lastSeq + 1 WHERE id = ? RETURNING lastSeq").bind(gid).first()
            const mSeq = incRes ? incRes.lastSeq : 1
            const nxData = {
              channelPostSeq: seq,
              threadPostSeq: seq,
              channelId: chatId,
              fwdFrom: { chatId: chatId, title: chRow.title, seq: seq }
            }
            await env.DB.prepare(
              "INSERT INTO messages (chatId, seq, authorId, text, media, poll, reactions, replyTo, fwdFrom, sentAt, nx) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
            ).bind(
              gid, mSeq, user.id, text,
              media ? JSON.stringify(media) : null,
              poll ? JSON.stringify(poll) : null,
              '{}', 0,
              JSON.stringify({ chatId: chatId, title: chRow.title, seq: seq }),
              now, JSON.stringify(nxData)
            ).run()

            let curPins = []
            try { curPins = gRow.pinned ? JSON.parse(gRow.pinned) : [] } catch (_) { curPins = [] }
            if (!curPins.includes(mSeq)) curPins.unshift(mSeq)
            await env.DB.prepare("UPDATE chats SET pinned = ? WHERE id = ?").bind(JSON.stringify(curPins), gid).run()

            const mirrorMsg = rowToMsg({
              chatId: gid, seq: mSeq, authorId: user.id, text: text,
              media: media ? JSON.stringify(media) : null,
              poll: poll ? JSON.stringify(poll) : null,
              reactions: '{}', replyTo: 0,
              fwdFrom: JSON.stringify({ chatId: chatId, title: chRow.title, seq: seq }),
              sentAt: now, editedAt: 0, deleted: 0,
              nx: JSON.stringify(nxData)
            }, user.name, user.id, user.avatar || null)

            await emit(env, gid, 'msg.new', { message: mirrorMsg })
            await emit(env, gid, 'chat.pin', { pinned: curPins, seq: mSeq })
            await emit(env, chatId, 'msg.new', { message: mirrorMsg, linkedChatId: gid })
            await emit(env, chatId, 'chat.pin', { pinned: curPins, seq: mSeq, linkedChatId: gid })
          }
        }
      }
    } catch (_) {}
    if (text && !/^E2[EGK]1:/.test(text)) {
      const seen = new Set()
      const rx = /@([A-Za-z0-9_]{3,32})/g
      let mm
      const names = []
      while ((mm = rx.exec(text)) !== null) {
        const n = mm[1].toLowerCase()
        if (seen.has(n)) continue
        seen.add(n)
        names.push(n)
        if (names.length >= 12) break
      }
      if (names.length) {
        const marks = names.map(() => '?').join(',')
        let rows = []
        try {
          const rs = await env.DB.prepare(
            'SELECT id, username FROM users WHERE lower(username) IN (' + marks + ')'
          ).bind(...names).all()
          rows = rs.results || []
        } catch (e) { rows = [] }
        for (const r of rows) {
          if (!r.id || r.id === user.id) continue
          if (!await isMember(env, chatId, r.id)) continue
          try {
            await emitUser(env, r.id, 'mention', {
              chatId: chatId,
              seq: seq,
              from: publicUser(user),
              text: text.slice(0, 200)
            })
          } catch (_) {}
        }
      }
    }
  }

  if (ctx && ctx.waitUntil) {
    ctx.waitUntil(backgroundTasks())
  } else {
    await backgroundTasks()
  }

  /* v14.0.89: the link card is fetched after the reply and arrives as
     `msg.preview`. Secret chats never get here: the Worker cannot read them
     and fetching their links would leak what was said. */
  if (text && !media && !poll && !body.noPreview && !(c && c.secret)) {
    const pv = queuePreview(env, chatId, seq, text).catch(() => {})
    if (ctx && ctx.waitUntil) ctx.waitUntil(pv)
    else await Promise.race([pv, new Promise(r => setTimeout(r, 9000))])
  }

  return json({
    message: msg,
    id: msg.id,
    seq: seq,
    sentAt: now,
    tempId: body.tempId || null
  })
}

async function forwardMessages (env, user, body, ctx) {
  const fromChatId = String(body.fromChatId || '')
  if (!fromChatId) return bad('fromChatId required')
  if (!await isMember(env, fromChatId, user.id)) return bad('not a member', 403)
  const fromChat = await env.DB.prepare('SELECT id, type, title, secret FROM chats WHERE id = ?').bind(fromChatId).first()
  if (!fromChat) return bad('Source chat not found', 404)
  if (fromChat.secret) return bad('در چتِ سرّی هدایت ممکن نیست', 400)

  const seqs = (Array.isArray(body.seqs) ? body.seqs : [body.seq]).map(Number).filter(n => Number.isInteger(n) && n > 0)
  const targets = (Array.isArray(body.toChatIds) ? body.toChatIds : [body.toChatId]).map(String).filter(Boolean)
  if (!seqs.length || !targets.length) return bad('پیام یا مقصد انتخاب نشد', 400)

  const dropAuth = !!body.dropAuthor
  const dropCap = !!body.dropCaption
  const isSilent = !!body.silent
  const comment = typeof body.comment === 'string' ? body.comment.trim() : ''

  const marks = seqs.map(() => '?').join(',')
  const srcRows = await env.DB.prepare(
    'SELECT * FROM live_messages WHERE chatId = ? AND seq IN (' + marks + ') AND deleted = 0 ORDER BY seq ASC'
  ).bind(fromChatId, ...seqs).all()
  const sources = srcRows.results || []
  if (!sources.length) return bad('پیام‌های مبدأ یافت نشد', 404)

  const results = []
  const errors = []

  for (const tid of targets) {
    const toChat = await env.DB.prepare('SELECT id, type, title, secret FROM chats WHERE id = ?').bind(tid).first()
    if (!toChat) { errors.push({ chatId: tid, error: 'گفتگو یافت نشد' }); continue }
    if (toChat.secret) { errors.push({ chatId: tid, error: 'هدایت به چت سرّی پشتیبانی نمی‌شود' }); continue }
    if (!await canPost(env, tid, user)) { errors.push({ chatId: tid, error: 'اجازه ارسال در این گفتگو را ندارید' }); continue }

    let sentInChat = 0
    for (const src of sources) {
      const row = await env.DB.prepare('UPDATE chats SET lastSeq = lastSeq + 1 WHERE id = ? RETURNING lastSeq').bind(tid).first()
      if (!row) continue
      const seq = row.lastSeq
      const now = Date.now()
      const hasMedia = !!src.media
      const text = (dropCap && hasMedia) ? '' : (src.text || '')
      const fwdObj = dropAuth ? null : (src.fwdFrom ? JSON.parse(src.fwdFrom) : {
        userId: src.authorId,
        name: user.name,
        avatar: user.avatar || null,
        chatId: fromChatId,
        title: fromChat.type === 'private' ? '' : (fromChat.title || '')
      })
      const extraNx = {}
      if (isSilent) extraNx.silent = true
      const nxStr = Object.keys(extraNx).length ? JSON.stringify(extraNx) : null

      await env.DB.batch([
        env.DB.prepare(
          'INSERT INTO messages (chatId, seq, authorId, text, media, poll, reactions, replyTo, fwdFrom, sentAt, nx) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
        ).bind(
          tid, seq, user.id, text,
          src.media, src.poll, '{}', 0,
          fwdObj ? JSON.stringify(fwdObj) : null,
          now, nxStr
        ),
        env.DB.prepare('INSERT OR REPLACE INTO reads (chatId, userId, maxSeq, at) VALUES (?,?,?,?)').bind(tid, user.id, seq, now)
      ])

      const msgObj = rowToMsg({
        chatId: tid, seq: seq, authorId: user.id, text: text,
        media: src.media ? (typeof src.media === 'string' ? JSON.parse(src.media) : src.media) : null,
        poll: src.poll ? (typeof src.poll === 'string' ? JSON.parse(src.poll) : src.poll) : null,
        reactions: '{}', replyTo: 0,
        fwdFrom: fwdObj ? JSON.stringify(fwdObj) : null,
        sentAt: now, editedAt: 0, deleted: 0, nx: nxStr
      }, user.name, user.id, user.avatar || null)

      await emit(env, tid, 'msg.new', { message: msgObj })
      results.push({ chatId: tid, seq: seq })
      sentInChat++
    }

    if (sentInChat > 0 && comment) {
      const cRow = await env.DB.prepare('UPDATE chats SET lastSeq = lastSeq + 1 WHERE id = ? RETURNING lastSeq').bind(tid).first()
      if (cRow) {
        const cSeq = cRow.lastSeq
        const now = Date.now()
        const cNx = isSilent ? JSON.stringify({ silent: true }) : null
        await env.DB.batch([
          env.DB.prepare(
            'INSERT INTO messages (chatId, seq, authorId, text, reactions, replyTo, sentAt, nx) VALUES (?,?,?,?,?,?,?,?)'
          ).bind(tid, cSeq, user.id, comment, '{}', 0, now, cNx),
          env.DB.prepare('INSERT OR REPLACE INTO reads (chatId, userId, maxSeq, at) VALUES (?,?,?,?)').bind(tid, user.id, cSeq, now)
        ])
        const cMsg = rowToMsg({
          chatId: tid, seq: cSeq, authorId: user.id, text: comment,
          reactions: '{}', replyTo: 0, sentAt: now, editedAt: 0, deleted: 0, nx: cNx
        }, user.name, user.id, user.avatar || null)
        await emit(env, tid, 'msg.new', { message: cMsg })
        results.push({ chatId: tid, seq: cSeq })
      }
    }
  }

  if (!results.length && errors.length) {
    return bad(errors[0].error || 'Forwarding failed', 400)
  }
  return json({ ok: true, sent: results, errors })
}

async function listMessages (env, user, url) {
  const chatId = url.searchParams.get('chatId') || ''
  if (!chatId) return bad('chatId required')
  if (!await isMember(env, chatId, user.id)) return bad('not a member', 403)
  const limit = Math.min(Number(url.searchParams.get('limit') || 60), 200)
  const before = Number(url.searchParams.get('beforeSeq') || 0)
  const q = before > 0
    ? env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq < ? ORDER BY seq DESC LIMIT ?').bind(chatId, before, limit + 1)
    : env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? ORDER BY seq DESC LIMIT ?').bind(chatId, limit + 1)
  const rs = await q.all()
  const visible = (rs.results || []).filter(r => {
    if (!r.hiddenFor) return true
    try {
      const l = JSON.parse(r.hiddenFor)
      return !(Array.isArray(l) && l.includes(user.id))
    } catch (e) { return true }
  })
  const rows = visible.slice(0, limit).reverse()
  const names = await authorMap(env, rows.map(r => r.authorId))
  return json({
    messages: rows.map(r => rowToMsg(r, (names[r.authorId] || {}).name, user.id, (names[r.authorId] || {}).avatar)),
    hasMore: visible.length > limit
  })
}

/* ---------- read / react / pin / typing / pref ---------- */

async function markRead (env, user, body) {
  const chatId = String(body.chatId || '')
  const maxSeq = Number(body.maxSeq || body.seq || 0)
  if (!chatId) return bad('chatId required')
  await env.DB.prepare('INSERT OR REPLACE INTO reads (chatId, userId, maxSeq, at) VALUES (?,?,?,?)')
    .bind(chatId, user.id, maxSeq, Date.now()).run()
  await emit(env, chatId, 'msg.read', { userId: user.id, maxSeq: maxSeq })
  return json({ ok: true })
}

async function react (env, user, body) {
  const chatId = String(body.chatId || '')
  const seq = Number(body.seq || 0)
  const emoji = String(body.emoji || '').slice(0, 24)
  if (!chatId || !seq) return bad('chatId and seq required')
  const row = await env.DB.prepare('SELECT reactions FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
  if (!row) return bad('message not found', 404)
  const map = row.reactions ? JSON.parse(row.reactions) : {}
  /* v14.0.88 tapbacks: one reaction per person - picking another one
     replaces the old instead of stacking up to three */
  if (emoji && body.replace && !(Array.isArray(map[emoji]) ? map[emoji] : []).includes(user.id)) {
    for (const k of Object.keys(map)) {
      map[k] = (map[k] || []).filter(id => id !== user.id)
      if (!map[k].length) delete map[k]
    }
  }
  const list = Array.isArray(map[emoji]) ? map[emoji] : []
  if (!emoji) {
    for (const k of Object.keys(map)) {
      map[k] = (map[k] || []).filter(id => id !== user.id)
      if (!map[k].length) delete map[k]
    }
  } else if (list.includes(user.id)) {
    map[emoji] = list.filter(id => id !== user.id)
    if (!map[emoji].length) delete map[emoji]
  } else {
    let mine = 0
    for (const k of Object.keys(map)) {
      if ((map[k] || []).includes(user.id)) mine++
    }
    if (mine >= 3) return bad('حداکثر ۳ واکنش برای هر پیام')
    map[emoji] = list.concat(user.id)
  }
  await env.DB.prepare('UPDATE messages SET reactions = ? WHERE chatId = ? AND seq = ?')
    .bind(JSON.stringify(map), chatId, seq).run()
  await emit(env, chatId, 'msg.react', { seq: seq, reactions: map })
  return json({ ok: true, reactions: map })
}

async function editOrDelete (env, user, path, body, ctx) {
  const chatId = String(body.chatId || '')
  const seqs = Array.isArray(body.seqs) && body.seqs.length
    ? body.seqs.map(Number).filter(n => n > 0)
    : (body.seq != null ? [Number(body.seq)] : [])
  if (!chatId || !seqs.length) return bad('message not found', 404)
  if (path === '/api/delete') {
    const forAll = body.forAll !== false
    const chatRow = await env.DB.prepare('SELECT type FROM chats WHERE id = ?').bind(chatId).first()
    const isPrivate = !chatRow || chatRow.type === 'private'
    let any = false
    let hidden = 0
    for (const seq of seqs) {
      const row = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
      if (!row) continue
      const mayAll = row.authorId===user.id || isPrivate || user.superAdmin || BP.may(await BP.chatContext(env,user,chatId),'deleteMessages')
      if (forAll && mayAll) {
        await env.DB.prepare('UPDATE messages SET deleted = 1, text = NULL, media = NULL WHERE chatId = ? AND seq = ?')
          .bind(chatId, seq).run()
        any = true
      } else {
        let list = []
        try { list = row.hiddenFor ? JSON.parse(row.hiddenFor) : [] } catch (e) { list = [] }
        if (!Array.isArray(list)) list = []
        if (!list.includes(user.id)) list.push(user.id)
        try {
          await env.DB.prepare('UPDATE messages SET hiddenFor = ? WHERE chatId = ? AND seq = ?')
            .bind(JSON.stringify(list), chatId, seq).run()
          hidden++
        } catch (e) {  }
      }
    }
    if (any) {
      await emit(env, chatId, 'msg.deleted', { seqs: seqs })
      return json({ ok: true, deleted: seqs })
    }
    if (hidden) {
      await emitUser(env, user.id, 'msg.deleted', {
        chatId: chatId, seq: seqs[0], seqs: seqs, forMe: true
      })
      return json({ ok: true, deleted: [], hidden: seqs })
    }
    return bad('message not found', 404)
  }
  const seq = seqs[0]
  const row = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
  if (!row) return bad('message not found', 404)
  const policy=await BP.chatContext(env,user,chatId)
  if(row.authorId!==user.id && !BP.may(policy,'editMessages'))return bad('not allowed',403)
  await BP.validateSend(env,user,{chatId,text:body.text},false)
  const text = String(body.text || '').slice(0, 8000)
  const now = Date.now()
  await env.DB.prepare('UPDATE messages SET text = ?, editedAt = ? WHERE chatId = ? AND seq = ?')
    .bind(text, now, chatId, seq).run()
  await emit(env, chatId, 'msg.edited', { seq: seq, text: text, editedAt: now })
  const pe = previewAfterEdit(env, chatId, seq, row, text).catch(() => {})
  if (ctx && ctx.waitUntil) ctx.waitUntil(pe)
  else await Promise.race([pe, new Promise(r => setTimeout(r, 9000))])
  return json({ ok: true })
}

/* ---------------- v14.0.89: link previews (parity with server.js) ---------------- */
async function linkPreviewsOn (env) {
  try { return (await adminSettings(env)).linkPreviews !== false } catch (_) { return true }
}

/* Card images live next to uploads. Only R2 is used: on a KV-only setup the
   free plan allows ~1000 writes a day and real photos matter more, so the
   card is shown without its picture there. */
async function storePreviewImage (env, bytes, ext, type) {
  if (!(env.FILES && env.FILES.put)) return ''
  const key = rid('f') + '-preview' + ext
  const stored = await mcEncrypt(env, bytes)
  await env.FILES.put(key, stored, { httpMetadata: { contentType: type } })
  return '/uploads/' + key
}

async function queuePreview (env, chatId, seq, text) {
  if (!await linkPreviewsOn(env)) return
  const url = firstUrl(text)
  if (!url) return
  const pv = await getPreview(url, (b, ext, type) => storePreviewImage(env, b, ext, type))
  if (!pv) return
  const row = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
  if (!row || row.deleted || row.media || row.poll || row.text !== text) return
  let nx = {}
  try { nx = row.nx ? (typeof row.nx === 'string' ? JSON.parse(row.nx) : row.nx) : {} } catch (_) { nx = {} }
  if (!nx || typeof nx !== 'object') nx = {}
  if (nx.noPreview) return
  nx.preview = Object.assign({}, pv)
  await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(nx), chatId, seq).run()
  await emit(env, chatId, 'msg.preview', { seq: seq, preview: nx.preview })
}

async function previewAfterEdit (env, chatId, seq, row, text) {
  const ch = await env.DB.prepare('SELECT secret FROM chats WHERE id = ?').bind(chatId).first()
  if (ch && ch.secret) return
  let nx = {}
  try { nx = row.nx ? (typeof row.nx === 'string' ? JSON.parse(row.nx) : row.nx) : {} } catch (_) { nx = {} }
  if (!nx || typeof nx !== 'object') nx = {}
  const url = firstUrl(text)
  if (!url || row.media) {
    if (nx.preview) {
      delete nx.preview
      await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(nx), chatId, seq).run()
      await emit(env, chatId, 'msg.preview', { seq: seq, preview: null })
    }
    return
  }
  if (nx.noPreview || row.poll) return
  if (nx.preview && nx.preview.src === url) return
  await queuePreview(env, chatId, seq, text)
}

async function previewRoutes (env, user, p, req, url, body) {
  if (p === '/api/link-preview' && req.method === 'GET') {
    if (!await linkPreviewsOn(env)) return json({ preview: null, off: true })
    const target = firstUrl(String(url.searchParams.get('url') || '').slice(0, 2000))
    if (!target) return bad('BAD_URL', 400)
    if (!rateOk('lp:' + user.id, 30, 60000)) return bad('RATE_LIMITED', 429)
    const pv = await getPreview(target, (b, ext, type) => storePreviewImage(env, b, ext, type))
    return json({ preview: pv || null })
  }
  if (p === '/api/preview/remove' && req.method === 'POST') {
    const chatId = String(body.chatId || '')
    const seq = Number(body.seq || 0)
    if (!chatId || !seq || !await isMember(env, chatId, user.id)) return bad('گفتگو یافت نشد', 404)
    const row = await env.DB.prepare('SELECT * FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
    if (!row || row.deleted) return bad('پیام یافت نشد', 404)
    if (row.authorId !== user.id) return bad('PREVIEW_DENIED', 403)
    let nx = {}
    try { nx = row.nx ? (typeof row.nx === 'string' ? JSON.parse(row.nx) : row.nx) : {} } catch (_) { nx = {} }
    if (!nx || typeof nx !== 'object') nx = {}
    delete nx.preview
    nx.noPreview = true
    await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(nx), chatId, seq).run()
    await emit(env, chatId, 'msg.preview', { seq: seq, preview: null })
    return json({ ok: true })
  }
  if (p === '/api/translate' && req.method === 'POST') {
    const [status, out] = await translateRoute(await adminSettings(env), user.id, body)
    return json(out, status)
  }
  return null
}

async function pinMsg (env, user, body) {
  const chatId = String(body.chatId || '')
  const seq = Number(body.seq || 0)
  const row = await env.DB.prepare('SELECT pinned FROM chats WHERE id = ?').bind(chatId).first()
  if (!row) return bad('chat not found', 404)
  let pins = row.pinned ? JSON.parse(row.pinned) : []
  if (pins.includes(seq)) pins = pins.filter(s => s !== seq)
  else pins = [seq].concat(pins).slice(0, 20)
  await env.DB.prepare('UPDATE chats SET pinned = ? WHERE id = ?').bind(JSON.stringify(pins), chatId).run()
  await emit(env, chatId, 'chat.pin', { pinned: pins })
  return json({ ok: true, pinned: pins })
}

async function setPref (env, user, body) {
  const chatId = String(body.chatId || '')
  if (!chatId) return bad('chatId required')
  const cur = await env.DB.prepare('SELECT * FROM prefs WHERE chatId = ? AND userId = ?').bind(chatId, user.id).first()
  const muted = body.muted === undefined ? (cur ? cur.muted : 0) : (body.muted ? 1 : 0)
  const pinnedChat = body.pinned === undefined ? (cur ? cur.pinnedChat : 0) : (body.pinned ? 1 : 0)
  const archived = body.archived === undefined ? (cur ? cur.archived : 0) : (body.archived ? 1 : 0)
  await env.DB.prepare('INSERT OR REPLACE INTO prefs (chatId, userId, muted, pinnedChat, archived) VALUES (?,?,?,?,?)')
    .bind(chatId, user.id, muted, pinnedChat, archived).run()
  return json({ ok: true, muted: !!muted, pinned: !!pinnedChat, archived: !!archived })
}

async function addSticker (env, user, body) {
  const chatId = String(body.chatId || '')
  const seq = Number(body.seq || 0)
  if (!chatId || !seq) return bad('chatId and seq required')
  const ch = await env.DB.prepare('SELECT * FROM chats WHERE id = ?').bind(chatId).first()
  if (!ch) return bad('گفتگو یافت نشد', 404)
  if (ch.type !== 'channel' && !ch.isPublic && !await isMember(env, chatId, user.id)) return bad('گفتگو یافت نشد', 404)

  const row = await env.DB.prepare('SELECT * FROM messages WHERE chatId = ? AND seq = ? AND deleted = 0').bind(chatId, seq).first()
  if (!row) return bad('پیام یافت نشد', 404)

  let nx = {}
  if (row.nx) {
    try { nx = JSON.parse(row.nx) || {} } catch (_) { nx = {} }
  }
  if (!Array.isArray(nx.stickers)) nx.stickers = []

  const existingIdx = body.id ? nx.stickers.findIndex(s => s.id === body.id) : -1
  if (existingIdx >= 0) {
    nx.stickers[existingIdx].x = Math.max(-0.95, Math.min(1.95, Number(body.x) ?? 0.5))
    nx.stickers[existingIdx].y = Math.max(-0.95, Math.min(1.95, Number(body.y) ?? 0.5))
    if (body.rot !== undefined) nx.stickers[existingIdx].rot = Math.max(-180, Math.min(180, Number(body.rot) || 0))
    if (body.scale !== undefined) nx.stickers[existingIdx].scale = Math.max(0.6, Math.min(2.0, Number(body.scale) || 1.0))
    await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(nx), chatId, seq).run()
    await emit(env, chatId, 'msg.sticker', {
      chatId: chatId,
      seq: seq,
      stickers: nx.stickers,
      updated: nx.stickers[existingIdx]
    })
    return json({ ok: true, stickers: nx.stickers, updated: nx.stickers[existingIdx] })
  }

  const maxSt = (() => {
    const t = String(row.text || '').trim()
    const lines = (t.match(/\n/g) || []).length + 1
    const len = t.length
    if (lines >= 5 || len >= 180) return 20
    if (lines >= 3 || len >= 80) return 15
    if (lines >= 2 || len >= 35) return 10
    return 5
  })()
  if (nx.stickers.length >= maxSt) nx.stickers.shift()

  const newSticker = {
    id: body.id ? String(body.id).slice(0, 32) : crypto.randomUUID().slice(0, 8),
    emoji: String(body.emoji || '❤️').slice(0, 48),
    x: Math.max(-0.95, Math.min(1.95, Number(body.x) ?? 0.5)),
    y: Math.max(-0.95, Math.min(1.95, Number(body.y) ?? 0.5)),
    scale: Math.max(0.6, Math.min(2.0, Number(body.scale) || 1.0)),
    rot: Math.max(-180, Math.min(180, Number(body.rot) || 0)),
    authorId: user.id,
    authorName: user.name,
    at: Date.now()
  }
  nx.stickers.push(newSticker)

  await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(nx), chatId, seq).run()

  await emit(env, chatId, 'msg.sticker', {
    chatId: chatId,
    seq: seq,
    stickers: nx.stickers,
    added: newSticker
  })

  return json({ ok: true, stickers: nx.stickers, added: newSticker })
}

async function handleComments (env, user, req, url, body) {
  if (req.method === 'GET') {
    const chatId = url.searchParams.get('chatId') || ''
    const postSeq = Number(url.searchParams.get('postSeq')) || 0
    if (!chatId || !postSeq) return bad('chatId and postSeq required')
    const ch = await env.DB.prepare('SELECT * FROM chats WHERE id = ?').bind(chatId).first()
    if (!ch) return bad('گفتگو یافت نشد', 404)
    if (ch.type !== 'channel' && !ch.isPublic && !await isMember(env, chatId, user.id)) {
      return bad('گفتگو یافت نشد', 404)
    }

    const postRow = await env.DB.prepare('SELECT * FROM messages WHERE chatId = ? AND seq = ?').bind(chatId, postSeq).first()
    if (!postRow) return bad('پست یافت نشد', 404)

    const postAuthor = await authorMap(env, [postRow.authorId])
    const post = rowToMsg(postRow, postAuthor[postRow.authorId]?.name || '', user.id, postAuthor[postRow.authorId]?.avatar || null)

    let comments = []
    let discussionChatId = null
    const linkRow = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('linked:' + chatId).first()
    if (linkRow && linkRow.v) {
      discussionChatId = linkRow.v
      const grpMsgs = await env.DB.prepare('SELECT * FROM messages WHERE chatId = ? AND deleted = 0 ORDER BY seq ASC LIMIT 200').bind(discussionChatId).all()
      const matching = (grpMsgs.results || []).filter(r => {
        if (r.replyTo === postSeq) return true
        if (r.nx) {
          try {
            const nx = JSON.parse(r.nx)
            if (nx.threadPostSeq === postSeq) return true
          } catch (_) {}
        }
        return false
      })
      const cAuthors = await authorMap(env, matching.map(r => r.authorId))
      comments = matching.map(r => rowToMsg(r, cAuthors[r.authorId]?.name || '', user.id, cAuthors[r.authorId]?.avatar || null))
    }

    return json({
      ok: true,
      post: post,
      comments: comments,
      discussionChatId: discussionChatId,
      channelId: chatId,
      postSeq: postSeq
    })
  }

  if (req.method === 'POST') {
    const chatId = String(body.chatId || '')
    const postSeq = Number(body.postSeq) || 0
    const text = String(body.text || '').trim().slice(0, 4000)
    if (!chatId || !postSeq) return bad('chatId and postSeq required')
    if (!text) return bad('متن دیدگاه را بنویسید')
    if (!await isMember(env, chatId, user.id)) return bad('گفتگو یافت نشد', 404)

    const postRow = await env.DB.prepare('SELECT * FROM messages WHERE chatId = ? AND seq = ?').bind(chatId, postSeq).first()
    if (!postRow) return bad('پست یافت نشد', 404)

    let linkRow = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('linked:' + chatId).first()
    let groupChatId = linkRow ? linkRow.v : null

    if (!groupChatId) {
      const ch = await env.DB.prepare('SELECT title, avatar FROM chats WHERE id = ?').bind(chatId).first()
      groupChatId = 'g_' + crypto.randomUUID().slice(0, 12)
      const gTitle = (ch?.title || 'کانال') + ' بحث و گفتگو'
      const now = Date.now()
      await env.DB.batch([
        env.DB.prepare("INSERT INTO chats (id, type, title, avatar, ownerId, createdAt, lastSeq) VALUES (?, 'group', ?, ?, ?, ?, 0)")
          .bind(groupChatId, gTitle, ch?.avatar || null, user.id, now),
        env.DB.prepare("INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, 'owner', ?)").bind(groupChatId, user.id, now),
        env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('linked:' + chatId, groupChatId),
        env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('channel:' + groupChatId, chatId)
      ])
      await emit(env, chatId, 'chat.updated', { chatId: chatId, linkedChatId: groupChatId, linkedChatTitle: gTitle })
    }

    await env.DB.prepare("INSERT OR IGNORE INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, 'member', ?)")
      .bind(groupChatId, user.id, Date.now()).run()

    const row = await env.DB.prepare('UPDATE chats SET lastSeq = lastSeq + 1 WHERE id = ? RETURNING lastSeq').bind(groupChatId).first()
    const seq = row.lastSeq
    const now = Date.now()
    const nxData = { threadPostSeq: postSeq, channelId: chatId }

    await env.DB.prepare(
      'INSERT INTO messages (chatId, seq, authorId, text, reactions, replyTo, sentAt, nx) VALUES (?,?,?,?,?,?,?,?)'
    ).bind(groupChatId, seq, user.id, text, '{}', Number(body.replyTo || postSeq), now, JSON.stringify(nxData)).run()

    let postNx = {}
    if (postRow.nx) {
      try { postNx = JSON.parse(postRow.nx) || {} } catch (_) { postNx = {} }
    }
    const commentCount = (Number(postNx.commentCount) || 0) + 1
    postNx.commentCount = commentCount
    await env.DB.prepare('UPDATE messages SET nx = ? WHERE chatId = ? AND seq = ?').bind(JSON.stringify(postNx), chatId, postSeq).run()

    const fullComment = {
      id: groupChatId + ':' + seq,
      seq: seq,
      chatId: groupChatId,
      authorId: user.id,
      authorName: user.name,
      authorAvatar: user.avatar || null,
      text: text,
      sentAt: now,
      channelId: chatId,
      threadPostSeq: postSeq
    }

    await emit(env, groupChatId, 'msg.new', { message: fullComment })
    await emit(env, chatId, 'post.comment', { chatId: chatId, postSeq: postSeq, commentCount: commentCount, lastComment: fullComment })

    return json({
      ok: true,
      comment: fullComment,
      postSeq: postSeq,
      commentCount: commentCount
    })
  }

  return bad('Method not allowed', 405)
}

async function linkChannel (env, user, body) {
  const chatId = String(body.chatId || '')
  if (!chatId) return bad('chatId required')
  const ch = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND type = 'channel'").bind(chatId).first()
  if (!ch) return bad('کانال یافت نشد', 404)
  if (ch.ownerId !== user.id && !user.superAdmin && !user.isAdmin) return bad('فقط سازنده کانال می‌تواند گروه بحث را تغییر دهد', 403)

  if (body.createGroup) {
    const gid = 'g_' + crypto.randomUUID().slice(0, 12)
    const title = String(body.groupTitle || (ch.title + ' بحث و گفتگو')).trim()
    const now = Date.now()
    await env.DB.batch([
      env.DB.prepare("INSERT INTO chats (id, type, title, avatar, ownerId, createdAt, lastSeq) VALUES (?, 'group', ?, ?, ?, ?, 0)")
        .bind(gid, title, ch.avatar || null, user.id, now),
      env.DB.prepare("INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, 'owner', ?)").bind(gid, user.id, now),
      env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('linked:' + chatId, gid),
      env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('channel:' + gid, chatId)
    ])
    await emitUser(env, user.id, 'chat.created', { chatId: gid })
    await emit(env, chatId, 'chat.updated', { chatId: chatId, linkedChatId: gid, linkedChatTitle: title })
    const grpObj = await dialogFor(env, user.id, { id: gid, type: 'group', title, avatar: ch.avatar, createdAt: now, lastSeq: 0 })
    return json({ ok: true, linkedChatId: gid, group: grpObj })
  } else if (body.linkedChatId) {
    const gid = String(body.linkedChatId)
    const grp = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND type = 'group'").bind(gid).first()
    if (!grp) return bad('گروه یافت نشد', 404)
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('linked:' + chatId, gid),
      env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind('channel:' + gid, chatId)
    ])
    await emit(env, chatId, 'chat.updated', { chatId: chatId, linkedChatId: gid, linkedChatTitle: grp.title })
    const grpObj = await dialogFor(env, user.id, grp)
    return json({ ok: true, linkedChatId: gid, group: grpObj })
  } else {
    // Unlink
    const linkRow = await env.DB.prepare('SELECT v FROM meta WHERE k = ?').bind('linked:' + chatId).first()
    if (linkRow && linkRow.v) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM meta WHERE k = ?').bind('linked:' + chatId),
        env.DB.prepare('DELETE FROM meta WHERE k = ?').bind('channel:' + linkRow.v)
      ])
      await emit(env, chatId, 'chat.updated', { chatId: chatId, linkedChatId: null, linkedChatTitle: null })
    }
    return json({ ok: true, linkedChatId: null })
  }
}

/* ---------- chats / contacts / uploads ---------- */

async function createChat (env, user, body) {
  const type = String(body.type || 'group')
  const title = String(body.title || '').trim()
  const now = Date.now()
  if (type === 'private') {
    const peer = String(body.peerId || '')
    const other = await env.DB.prepare('SELECT * FROM users WHERE id = ? OR username = ? OR name = ?').bind(peer, peer, peer).first()
    if (!other) return bad('user not found', 404)
    const wantSecret = !!body.secret
    const found = await env.DB.prepare(
      "SELECT c.id FROM chats c JOIN members a ON a.chatId = c.id AND a.userId = ? JOIN members b ON b.chatId = c.id AND b.userId = ? WHERE c.type = 'private' AND COALESCE(c.secret, 0) = ? LIMIT 1"
    ).bind(user.id, other.id, wantSecret ? 1 : 0).first()
    if (found) return json({ chatId: found.id })
    const id = rid('c')
    await env.DB.batch([
      env.DB.prepare("INSERT INTO chats (id, type, title, secret, lastSeq, createdAt) VALUES (?, 'private', ?, ?, 0, ?)").bind(id, '', wantSecret ? 1 : 0, now),
      env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, user.id, 'owner', now),
      env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, other.id, 'member', now)
    ])
    await emitUser(env, other.id, 'chat.created', { chatId: id })
    return json({ chatId: id })
  }
  if (title.length < 2) return bad('title too short')
  const id = rid('c')
  const secret = !!body.secret
  const username = secret ? '' : String(body.username || '').replace(/[^a-zA-Z0-9_]/g, '')
  await env.DB.batch([
    env.DB.prepare('INSERT INTO chats (id, type, title, username, isPublic, secret, ownerId, lastSeq, createdAt) VALUES (?,?,?,?,?,?,?,0,?)')
      .bind(id, type === 'channel' ? 'channel' : 'group', title, username, username ? 1 : 0, secret ? 1 : 0, user.id, now),
    env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, user.id, 'owner', now)
  ])
  const ids = Array.isArray(body.members) ? body.members : []
  for (const m of ids) {
    if (m === user.id) continue
    await env.DB.prepare('INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, m, 'member', now).run()
    await emitUser(env, m, 'chat.created', { chatId: id })
  }
  return json({ chatId: id })
}

/* Storage is dual: R2 when the bucket binding exists, KV otherwise.
 * R2 is better (10 GB free, cheap writes) but has to be enabled once in the
 * dashboard. KV needs no activation, but a single value must stay under 25 MB
 * and the free plan allows about 1000 writes per day. */
async function upload (env, req, url, user) {
  const name = url.searchParams.get('name') || 'file.bin'
  const key = rid('f') + '-' + name.replace(/[^a-zA-Z0-9._-]/g, '_')
  const type = typeOfName(name, req.headers.get('content-type'))
  const body = await req.arrayBuffer()
  const stored = await mcEncrypt(env, body)
  if(user)await env.DB.prepare('INSERT INTO upload_owners(key,userId,deviceId) VALUES (?,?,?)').bind(key,user.id,user._deviceId || null).run()

  if (env.FILES && env.FILES.put) {
    await env.FILES.put(key, stored, { httpMetadata: { contentType: type } })
  } else if (env.MEDIA && env.MEDIA.put) {
    if (body.byteLength > 24 * 1024 * 1024) return bad('file larger than 24 MB needs R2', 413)
    await env.MEDIA.put('f:' + key, stored, { metadata: { type: type, name: name } })
  } else {
    return bad('no storage binding (add R2 bucket FILES or KV namespace MEDIA)', 500)
  }

  return json({ url: '/uploads/' + key, name: name, size: body.byteLength })
}

const MIME_BY_EXT = {
  webm: 'audio/webm', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
  m4a: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac',
  mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf',
  wasm: 'application/wasm', mjs: 'text/javascript', tflite: 'application/octet-stream'
}

function typeOfName (name, fallback) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(String(name || ''))
  const hit = m && MIME_BY_EXT[m[1].toLowerCase()]
  if (hit) return hit
  const f = String(fallback || '')
  return (f && f !== 'application/octet-stream') ? f : 'application/octet-stream'
}

function rangeOf (header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim())
  if (!m) return null
  let start = m[1] === '' ? null : parseInt(m[1], 10)
  let end = m[2] === '' ? null : parseInt(m[2], 10)
  if (start === null && end === null) return null
  if (start === null) { start = Math.max(0, size - end); end = size - 1 }
  if (end === null || end >= size) end = size - 1
  if (start > end || start >= size) return { bad: true }
  return { start: start, end: end }
}

async function serveFile (env, key, req) {
  const rangeHeader = req && req.headers && req.headers.get('range')

  if (env.FILES && env.FILES.get) {
    const meta = await env.FILES.head(key)
    if (meta) {
      const hObj = await env.FILES.get(key, { range: { offset: 0, length: MC_HEADER } })
      const head = hObj ? new Uint8Array(await hObj.arrayBuffer()) : new Uint8Array(0)
      const encrypted = mcIsEncrypted(head)
      const size = encrypted ? Math.max(0, meta.size - MC_HEADER) : meta.size

      const r = rangeOf(rangeHeader, size)
      if (r && r.bad) {
        return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } })
      }
      const h = new Headers()
      h.set('cache-control', 'public, max-age=31536000, immutable')
      h.set('accept-ranges', 'bytes')
      h.set('content-type', typeOfName(key, meta.httpMetadata && meta.httpMetadata.contentType))
      if (meta.httpEtag) h.set('etag', meta.httpEtag)

      if (!encrypted) {
        const obj = r
          ? await env.FILES.get(key, { range: { offset: r.start, length: r.end - r.start + 1 } })
          : await env.FILES.get(key)
        if (!obj) return new Response('not found', { status: 404 })
        if (r) {
          h.set('content-range', 'bytes ' + r.start + '-' + r.end + '/' + size)
          h.set('content-length', String(r.end - r.start + 1))
          return new Response(obj.body, { status: 206, headers: h })
        }
        h.set('content-length', String(size))
        return new Response(obj.body, { headers: h })
      }

      const start = r ? r.start : 0
      const end = r ? r.end : size - 1
      const want = end - start + 1
      const plan = mcPlan(head, start)
      const mk = await mcResolve(env, key, head, async () => {
        const o = await env.FILES.get(key, { range: { offset: MC_HEADER, length: 32 } })
        return o ? new Uint8Array(await o.arrayBuffer()) : null
      })
      const raw = await env.FILES.get(key, {
        range: { offset: plan.fileStart, length: (MC_HEADER + end + 1) - plan.fileStart }
      })
      if (!raw) return new Response('not found', { status: 404 })
      const out = await mcDecrypt(env, plan, await raw.arrayBuffer(), want, mk)
      if (r) {
        h.set('content-range', 'bytes ' + start + '-' + end + '/' + size)
        h.set('content-length', String(out.length))
        return new Response(out, { status: 206, headers: h })
      }
      h.set('content-length', String(out.length))
      return new Response(out, { headers: h })
    }
  }

  if (env.MEDIA && env.MEDIA.getWithMetadata) {
    const kv = await env.MEDIA.getWithMetadata('f:' + key, { type: 'arrayBuffer' })
    if (kv && kv.value) {
      const all = new Uint8Array(kv.value)
      const encrypted = mcIsEncrypted(all.subarray(0, MC_HEADER))
      const size = encrypted ? Math.max(0, all.length - MC_HEADER) : all.length
      const type = typeOfName(key, kv.metadata && kv.metadata.type)
      const r = rangeOf(rangeHeader, size)
      if (r && r.bad) {
        return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } })
      }
      const head = {
        'content-type': type,
        'cache-control': 'public, max-age=31536000, immutable',
        'accept-ranges': 'bytes'
      }
      const start = r ? r.start : 0
      const end = r ? r.end : size - 1
      let out
      if (!encrypted) {
        out = all.subarray(start, end + 1)
      } else {
        const plan = mcPlan(all.subarray(0, MC_HEADER), start)
        const mk = await mcResolve(env, key, all.subarray(0, MC_HEADER),
          async () => all.subarray(MC_HEADER, Math.min(all.length, MC_HEADER + 32)))
        out = await mcDecrypt(env, plan, all.subarray(plan.fileStart, MC_HEADER + end + 1), end - start + 1, mk)
      }
      if (r) {
        head['content-range'] = 'bytes ' + start + '-' + end + '/' + size
        head['content-length'] = String(out.length)
        return new Response(out, { status: 206, headers: head })
      }
      head['content-length'] = String(out.length)
      return new Response(out, { headers: head })
    }
  }

  return new Response('not found', { status: 404 })
}

async function backendDialog(env,user,id) {
  const c=await env.DB.prepare('SELECT * FROM chats WHERE id=?').bind(id).first()
  if(!c)return null
  return (await BP.decorateDialogs(env,user,await fastSync(env,user.id,[c],user.superAdmin)))[0] || null
}
async function forgetEvents(env,chatId,seqs,ids) {
  if(!ids)ids=(await env.DB.prepare('SELECT userId FROM members WHERE chatId=?').bind(chatId).all()).results.map(m=>m.userId)
  if(chatId==='public')ids=(await env.DB.prepare('SELECT id FROM users').all()).results.map(u=>u.id)
  await Promise.all(ids.map(id=>hubFor(env,'u:'+id).fetch('https:' + '//hub/forget',{method:'POST',body:JSON.stringify({chatId,seqs})})))
}
function backendHelpers() {return {json,bad,rid,emit,emitUser,dialog:backendDialog,forgetEvents,deleteMediaBytes}}
async function backendSessions(env,user,p,req,body,H) {
  const list=(await env.DB.prepare('SELECT * FROM device_sessions WHERE userId=? AND revoked=0 ORDER BY createdAt').bind(user.id).all()).results
  if(req.method==='POST' && (p==='/api/logout' || p==='/api/sessions' || body.revoke || body.remove || body.all)) {
    const kill=String(body.revoke || body.remove || body.deviceId || '')
    const killed=p==='/api/logout' ? (body.all?list:list.filter(d=>d.sid===user._sessionId)) : body.all?list.filter(d=>d.sid!==user._sessionId):list.filter(d=>d.deviceId===kill)
    for(const d of killed)await env.DB.prepare('UPDATE device_sessions SET revoked=1 WHERE sid=?').bind(d.sid).run()
    await BP.revokeDeviceSecrets(env,user.id,p==='/api/logout' && body.all?null:killed.map(d=>d.deviceId),H)
    if(p==='/api/logout' && body.all)await env.DB.prepare('UPDATE users SET logoutAt=? WHERE id=?').bind(Date.now(),user.id).run()
    const left=list.filter(d=>!killed.some(k=>k.sid===d.sid)).map(d=>({deviceId:d.deviceId,createdAt:d.createdAt,current:d.sid===user._sessionId}))
    return json({ok:true,sessions:left,devices:left,revoked:killed.length})
  }
  const views=list.map(d=>({deviceId:d.deviceId,createdAt:d.createdAt,lastActive:d.lastSeen,current:d.sid===user._sessionId}))
  return json({ok:true,sessions:views,devices:views})
}

function reliableHelpers() {
  return { json, bad, rid, emit, emitUser, isMember, canPost, sendMessage, sysNotify,forgetEvents }
}

export class Maintenance {
  constructor(state, env) { this.state=state; this.env=env }
  async fetch() {
    await ensureReliable(this.env)
    const at=await nextMaintenanceAt(this.env)
    if (at) {
      const old=await this.state.storage.getAlarm()
      if (!old || at<old) await this.state.storage.setAlarm(at)
    }
    return json({ok:true})
  }
  async alarm() {
    await ensureAuth(this.env)
    await ensureExtra(this.env)
    await BP.ensureBackend(this.env)
    try { await runMaintenance(this.env,reliableHelpers()) }
    finally {
      const at=await nextMaintenanceAt(this.env)
      if (at) await this.state.storage.setAlarm(at)
    }
  }
}

/* ---------- router ---------- */

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await ensureAuth(env); await ensureExtra(env);await BP.ensureBackend(env)
      await runMaintenance(env,reliableHelpers())
      await armMaintenance(env)
    })())
  },
  async fetch (req, env, ctx) {
    try {
    const url = new URL(req.url)
    let p = url.pathname
    // the clients call /api/v1/<x>; server.js accepts both forms, so do we
    if (p.startsWith('/api/v1/')) p = '/api/' + p.slice(8)

    function corsRes(res) {
      const origin = req.headers.get('Origin') || '*'
      const h = new Headers(res.headers)
      h.set('Access-Control-Allow-Origin', origin)
      h.set('Access-Control-Allow-Credentials', 'true')
      h.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
      h.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Device-Id, X-Client, Range')
      h.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, X-Api-Version')
      h.set('Vary', 'Origin')
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h })
    }

    if (req.method === 'OPTIONS') {
      return corsRes(new Response(null, { status: 204 }))
    }

    if (p.startsWith('/uploads/')) {
      const cache = caches.default
      const isGet = req.method === 'GET'
      const range = req.headers.get('range')
      if (isGet && !range) {
        try {
          const hit = await cache.match(req)
          if (hit) return corsRes(hit)
        } catch (_) {}
      }
      const key = decodeURIComponent(p.slice('/uploads/'.length))
      let timed = null
      try { timed = await timedFileState(env, key, reliableHelpers()) } catch (_) {}
      if (timed && timed.burned) return corsRes(new Response('Expired media', {status:410, headers:{'cache-control':'no-store'}}))
      const r = await serveFile(env,key,req)
      if (!timed) {
        const finalRes = corsRes(r)
        if (isGet && !range && finalRes.status === 200) {
          try { ctx.waitUntil(cache.put(req, finalRes.clone())) } catch (_) {}
        }
        return finalRes
      }
      const out = new Response(r.body, r)
      out.headers.set('Cache-Control','no-store, max-age=0')
      return corsRes(out)
    }

    if (p === '/api/health' || p === '/api/config') {
      let users = -1
      try {
        const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first()
        if (c) users = c.n
      } catch (e) { users = -1 }
      /* v14.0.89: the web shows the translate button and link cards from these */
      let set = {}
      try { set = await adminSettings(env) } catch (_) { set = {} }
      const lpOn = set.linkPreviews !== false
      const trOn = translateMode(set) !== 'off'
      return json({
        ok: true, version: APP_VERSION, users: users, epoch: await epochOf(env), runtime: 'cloudflare',
        serverTime: Date.now(),
        features: ['sse', 'upload', 'groups', 'channels', 'reactions', 'voice', 'polls', 'forward', 'scheduled',
          'scheduled-effects', 'tapback-replace'].concat(lpOn ? ['link-previews'] : [], trOn ? ['translate'] : []),
        linkPreviews: lpOn,
        translate: trOn,
        maxTextLength: 8000
      })
    }

    if (p === '/api/app/update') {
      const set = await adminSettings(env)
      return json({
        ok: true,
        version: '14.0.91',
        versionCode: 14091,
        minSupportedVersionCode: Number(set.minVersionCode || 14020),
        forceUpdate: !!set.forceUpdate,
        apkUrl: '/dlist/messenger-native.apk',
        whatsNew: '• رفع کرش اندروید در هنگام باز کردن چت‌ها\n• قابلیت فوروارد پیشرفته چندگانه با جستجو، تب‌ها، تنظیمات فرستنده و کپشن و یادداشت\n• موزیک‌پلیر بازطراحی‌شده با کنترل سرعت پخش، صف هوشمند و پشتیبانی از MediaSession\n• اسلایدر کنترل شدت افکت Liquid Glass در وب و اندروید و بهینه‌سازی عملکرد حالت MAX\n• دکمه انتخاب چندگانه چت‌ها در هدر به‌جای آیکون مداد قبلی\n• استانداردسازی اندازه فونت، ایموجی‌ها و ریکشن‌ها در پیام‌های کانال مطابق تلگرام وب\n• اصلاح اسکلتون لودینگ اولیه و بهینه‌سازی نمایش PWA در آیفون و iOS',
        whatsNewEn: '• Fixed Android crash when opening chats\n• Advanced multi-target forward dialog with search, tabs, comment and sender options\n• Modern redesigned music player with playback speed, smart playlist and MediaSession\n• Liquid Glass intensity slider for Web and Android with optimized MAX mode\n• Chat selection mode in header replacing the extra compose pencil\n• Normalized channel message fonts, emojis and reactions matching Telegram Web\n• Modernized skeleton loader and iOS PWA safe area layout optimizations'
      })
    }

    if (p === '/api/dbcheck') {
      const out = { ok: true, version: APP_VERSION, steps: [] }
      const step = async (label, fn) => {
        try { out.steps.push({ step: label, result: await fn() }) } catch (e) { out.steps.push({ step: label, error: String(e && e.message ? e.message : e) }) }
      }
      await step('ensureAuth', async () => { authReady.delete(env.DB); await ensureAuth(env); return 'done' })
      await step('columns', async () => (await env.DB.prepare('PRAGMA table_info(users)').all()).results.map(r => r.name))
      await step('indexes', async () => (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='users'").all()).results.map(r => r.name))
      await step('userCount', async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first()).n)
      const probe = 'probe' + Date.now().toString(36)
      await step('testInsert', async () => {
        await env.DB.prepare('INSERT INTO users (id, name, username, pass, phrase, createdAt, lastSeen) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(probe, probe, probe, 'x', 'x', Date.now(), Date.now()).run()
        return 'insert ok'
      })
      await step('ensurePublic', async () => { await ensurePublic(env); return 'ok' })
      await step('testMember', async () => {
        await env.DB.prepare('INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?, ?, ?, ?)').bind('public', probe, 'member', Date.now()).run()
        return 'member ok'
      })
      await step('cleanup', async () => {
        await env.DB.prepare('DELETE FROM members WHERE userId = ?').bind(probe).run()
        await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(probe).run()
        return 'cleaned'
      })
      return json(out)
    }

let allSchemasReady = false
async function ensureAllSchemas(env) {
  if (allSchemasReady) return
  await Promise.all([
    ensureAuth(env),
    ensureExtra(env),
    ensureReliable(env),
    BP.ensureBackend(env)
  ])
  allSchemasReady = true
}

    if (p.startsWith('/api/')) {
      await ensureAllSchemas(env)
      try { await secretOf(env) } catch(e) { return json({error:e.apiCode || 'KEY_UNAVAILABLE',code:e.apiCode || 'KEY_UNAVAILABLE'},503) }
      let body = {}
      const hasBody = req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE'
      if (hasBody && (req.headers.get('content-type') || '').includes('json')) {
        try { body = await req.json() } catch (e) { body = {} }
      }

      let authRes = null
      if (req.method === 'POST') {
        try {
          authRes = await handleAuth(env, p, body, req)
        } catch (e) {
          /* never let the client see a bare 500 — it tells them nothing */
          return bad('خطای ثبت‌نام/ورود: ' + String(e && e.message ? e.message : e).slice(0, 220), 400)
        }
      }
      if (authRes) return authRes

      const tok = tokenOf(req, url)
      let user = await userFromToken(env,tok)
      if (!user) return bad('unauthorized', 401)
      user={...user,_deviceId:BP.requestDevice(req,url,user)}
      if (user.banned && p !== '/api/logout') {
        return json({ error: 'حساب شما مسدود شده است' + (user.banReason ? ' — ' + user.banReason : ''), banned: true, banReason: user.banReason || '' }, 403)
      }
      const ping = seenAt.get(user.id) || 0
      if (Date.now() - ping > 60000) {
        seenAt.set(user.id, Date.now())
        ctx.waitUntil(env.DB.prepare('UPDATE users SET lastSeen = ? WHERE id = ?').bind(Date.now(), user.id).run())
      }

      const bph=backendHelpers()
      if (p === '/api/messages/sticker' && req.method === 'POST') return await addSticker(env, user, body)
      if (p === '/api/comments') return await handleComments(env, user, req, url, body)
      if (p === '/api/channels/link' && req.method === 'POST') return await linkChannel(env, user, body)
      const special=await BP.secretRoutes(env,user,p,req,url,body,bph) || await BP.groupRoutes(env,user,p,req,url,body,bph) || await BP.callsRoute(env,user,p,req,body,bph)
      if(special)return special
      await BP.guardRoute(env,user,p,req,url,body)
      if(p==='/api/devices' || p==='/api/sessions' || p==='/api/logout')return await backendSessions(env,user,p,req,body,bph)

      if (p === '/api/me') return json({ user: selfUser(user), epoch: await epochOf(env), version: APP_VERSION })

      if (p === '/api/sync' || (p === '/api/chats' && req.method !== 'POST')) {
        const ptsReq = Promise.race([
          hubFor(env, 'u:' + user.id)
            .fetch('https://hub/poll?pts=0&timeout=0')
            .then(r => r.json())
            .then(sj => sj.pts || 0)
            .catch(() => 0),
          new Promise(res => setTimeout(() => res(0), 450))
        ])

        const parallelCalls = Promise.all([
          BP.callsSummary(env, user),
          aliasMap(env, user.id),
          appLockOf(env, user.id),
          epochOf(env),
          ptsReq
        ])

        const list = await BP.filterChatList(env, user, await chatsOf(env, user.id))
        const chats = await BP.decorateDialogs(env, user, await fastSync(env, user.id, list, user.superAdmin))
        const [calls, contacts, appLock, epoch, pts] = await parallelCalls
        const openReports = user.superAdmin
          ? ((await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE resolved = 0').first())?.n || 0)
          : 0

        return json({
          user: selfUser(user),
          chats: chats,
          unreadMissedCalls: calls.unreadMissed,
          callsReadAt: calls.readAt,
          openReports: openReports,
          pts: pts,
          serverTime: Date.now(),
          epoch: epoch,
          contactNames: contacts,
          appLock: appLock,
          version: APP_VERSION,
          apiVersion: 1
        })
      }

      if (p === '/api/scheduled') return await scheduledRoute(env,user,req,url,body,reliableHelpers())
      if ((p === '/api/messages/open' || p === '/api/messages/burn') && req.method === 'POST') return await timedRoute(env,user,p,body,reliableHelpers())

      if (p === '/api/messages') {
        if (req.method === 'POST') return await sendMessage(env, user, body, ctx)
        return await listMessages(env, user, url)
      }
      if (p === '/api/forward' && req.method === 'POST') return await forwardMessages(env, user, body, ctx)

      if (p === '/api/updates') {
        const hub = hubFor(env, 'u:' + user.id)
        const q = '?pts=' + encodeURIComponent(url.searchParams.get('pts') || '0') +
          '&timeout=' + encodeURIComponent(url.searchParams.get('timeout') || '25000')
        return hub.fetch('https://hub/poll' + q + '&deviceId='+encodeURIComponent(user._deviceId)+'&sid='+encodeURIComponent(user._sessionId || ''))
      }

      if (p === '/api/v1/events' || p === '/api/events') {
        const hub = hubFor(env, 'u:' + user.id)
        if ((req.headers.get('upgrade') || '').toLowerCase() === 'websocket') {
          return hub.fetch('https://hub/ws?deviceId='+encodeURIComponent(user._deviceId)+'&sid='+encodeURIComponent(user._sessionId || ''), req)
        }
        return hub.fetch('https://hub/sse?deviceId='+encodeURIComponent(user._deviceId)+'&sid='+encodeURIComponent(user._sessionId || ''))
      }

      if (p === '/api/read' && req.method === 'POST') return await markRead(env, user, body)
      if (p === '/api/react' && req.method === 'POST') return await react(env, user, body)
      if (p === '/api/link-preview' || p === '/api/preview/remove' || p === '/api/translate') {
        const lp = await previewRoutes(env, user, p, req, url, body)
        if (lp) return lp
      }

      if (p === '/api/batch' && req.method === 'POST') {
        const acts = Array.isArray(body.actions) ? body.actions.slice(0, 200) : []
        const applied = []
        const failed = []
        const H2 = {
          json: json, bad: bad, rid: rid, publicUser: publicUser,
          emit: emit, emitUser: emitUser, isMember: isMember, nameMap: nameMap,
          sha256: sha256
        }
        for (const a of acts) {
          const aid = String((a && a.id) || '')
          const t = String((a && a.t) || '')
          const d = (a && a.d) || {}
          try {
            const cid = String(d.chatId || '')
            let res = null
            if (t === 'pref' || t === 'read' || t === 'react' || t === 'pinMsg') {
              if (!cid || !(await isMember(env, cid, user.id))) throw new Error('not a member')
              await BP.guardRoute(env,user,t==='pinMsg'?'/api/pin':'/api/'+t,req,url,d)
            }
            if (t === 'pref') res = await setPref(env, user, d)
            else if (t === 'read') res = await markRead(env, user, d)
            else if (t === 'react') res = await react(env, user, d)
            else if (t === 'pinMsg') res = await pinMsg(env, user, { chatId: cid, seq: d.seq })
            else if (t === 'draft') { await BP.guardRoute(env,user,'/api/draft',req,url,d);res = await extraRoutes(env, user, '/api/draft', req, url, d, H2) }
            else if (t === 'profile') res = await extraRoutes(env, user, '/api/profile', req, url, d, H2)
            else if (t === 'contact') res = await extraRoutes(env, user, '/api/contacts', req, url, d, H2)
            if (res && res.status >= 400) throw new Error('rejected ' + res.status)
            applied.push(aid)
          } catch (e) {
            failed.push(aid)
          }
        }
        if (acts.some(a => a && a.t === 'profile')) tokenCache.delete(tok)
        return json({ ok: true, applied: applied, failed: failed, serverTime: Date.now() })
      }

      /* Deleting an account, matching the Node build: the password is proven
         first, the last remaining super administrator is refused, the account
         steps out of every group and channel handing over anything it owned,
         and what is left behind is a tombstone -- "Deleted Account" with the
         ghost picture -- rather than a hole in other people's conversations. */
      if ((p === '/api/account' && req.method === 'DELETE') ||
          (p === '/api/account/delete' && req.method === 'POST')) {
        const aPass = String(body.password || body.pass || '')
        if (!aPass) return bad('برای حذف حساب گذرواژه را وارد کنید')
        if (String(user.pass || '') !== await sha256(aPass)) {
          return bad('گذرواژه درست نیست', 403)
        }
        if (user.superAdmin) {
          const others = await env.DB.prepare(
            'SELECT COUNT(*) AS n FROM users WHERE superAdmin = 1 AND id <> ? AND (deleted IS NULL OR deleted = 0)'
          ).bind(user.id).first()
          if (!others || !others.n) {
            return bad('شما تنها مدیر کل هستید؛ اول کس دیگری را مدیر کل کنید')
          }
        }
        const gone = user.id
        const nowDel = Date.now()
        /* Ownership first, so a group is never left without anybody in charge. */
        try {
          const owned = await env.DB.prepare(
            'SELECT id FROM chats WHERE ownerId = ?'
          ).bind(gone).all()
          for (const c of (owned.results || [])) {
            const heir = await env.DB.prepare(
              'SELECT userId FROM members WHERE chatId = ? AND userId <> ? ORDER BY joinedAt LIMIT 1'
            ).bind(c.id, gone).first()
            await env.DB.prepare('UPDATE chats SET ownerId = ? WHERE id = ?')
              .bind(heir ? heir.userId : null, c.id).run()
            if (heir && heir.userId) {
              try {
                await env.DB.prepare(
                  "UPDATE members SET role = 'admin' WHERE chatId = ? AND userId = ?"
                ).bind(c.id, heir.userId).run()
              } catch (e) {  }
            }
          }
        } catch (e) {  }
        try {
          await env.DB.prepare(
            "DELETE FROM members WHERE userId = ? AND chatId IN (SELECT id FROM chats WHERE type <> 'private')"
          ).bind(gone).run()
        } catch (e) {  }
        /* Personal leftovers: blocks, contacts, per-chat settings, read marks. */
        try { await env.DB.prepare('DELETE FROM blocks WHERE userId = ? OR peerId = ?').bind(gone, gone).run() } catch (e) {  }
        try { await env.DB.prepare('DELETE FROM contacts WHERE userId = ? OR contactId = ?').bind(gone, gone).run() } catch (e) {  }
        try { await env.DB.prepare('DELETE FROM prefs WHERE userId = ?').bind(gone).run() } catch (e) {  }
        try { await env.DB.prepare('DELETE FROM userdata WHERE userId = ?').bind(gone).run() } catch (e) {  }
        try { await env.DB.prepare('DELETE FROM e2e_keys WHERE userId = ?').bind(gone).run() } catch (e) {  }
        try { await env.DB.prepare('DELETE FROM e2e_otp WHERE userId = ?').bind(gone).run() } catch (e) {  }
        if (body.wipeMessages) {
          try {
            await env.DB.prepare(
              'UPDATE messages SET deleted = 1, text = NULL, media = NULL, poll = NULL WHERE authorId = ?'
            ).bind(gone).run()
          } catch (e) {  }
        }
        await env.DB.prepare(
          'UPDATE users SET deleted = 1, deletedAt = ?, name = ?, username = NULL, avatar = NULL,' +
          ' about = NULL, phone = NULL, phoneHash = NULL, phoneCountry = NULL, photos = NULL, phrase = NULL, pass = ?, isAdmin = 0, superAdmin = 0, logoutAt = ? WHERE id = ?'
        ).bind(nowDel, 'Deleted Account', 'deleted-' + crypto.randomUUID(), nowDel, gone).run()
        try { tokenCache.clear() } catch (e) {  }
        try { await emitUser(env, gone, 'account.deleted', { at: nowDel }) } catch (e) {  }
        return json({ ok: true, deleted: true })
      }

      if ((p === '/api/delete' || p === '/api/edit') && req.method === 'POST') return await editOrDelete(env, user, p, body, ctx)
      if (p === '/api/pin' && req.method === 'POST') return await pinMsg(env, user, body)
      if ((p === '/api/pref' || p === '/api/prefs') && req.method === 'POST') return await setPref(env, user, body)

      /* password change, matching the Node build: the current password has to
         be proven, the new one must actually be new, and the
         "administrator made this account" flag is dropped on success. */
      if (p === '/api/password' && req.method === 'POST') {
        const cur = String(body.current || body.pass || '')
        const nextPass = String(body.next || body.password || '')
        if (nextPass.length < 4) return bad('رمز تازه باید دست‌کم ۴ نویسه باشد')
        if (nextPass === cur) return bad('رمز تازه باید با رمز کنونی متفاوت باشد')
        const curHash = await sha256(cur)
        if (String(user.pass || '') !== curHash) return bad('رمز کنونی درست نیست', 403)
        await env.DB.prepare(
          'UPDATE users SET pass = ?, mustChangePassword = 0 WHERE id = ?'
        ).bind(await sha256(nextPass), user.id).run()
        try { tokenCache.delete(tok) } catch (e) {}
        try {
          await emitUser(env, user.id, 'user.updated', { mustChangePassword: false })
        } catch (e) {}
        return json({ ok: true, mustChangePassword: false })
      }
      if (p === '/api/typing' && req.method === 'POST') {
        const kinds = ['typing', 'voice', 'video', 'photo', 'file', 'effect']
        const kind = kinds.includes(String(body.kind || '')) ? String(body.kind) : 'typing'
        const cid = String(body.chatId || '')
        if (cid) {
          if (cid === 'public') {
            await emit(env, cid, 'typing', {
              chatId: cid, userId: user.id, name: user.name, kind: kind, emoji: String(body.emoji || '').slice(0, 16)
            })
          } else {
            const ms = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ?').bind(cid).all()
            const memberIds = (ms.results || []).map(r => r.userId)
            for (const mid of memberIds) {
              if (mid !== user.id) {
                await emitUser(env, mid, 'typing', {
                  chatId: cid, userId: user.id, name: user.name, kind: kind, emoji: String(body.emoji || '').slice(0, 16)
                })
              }
            }
          }
        }
        return json({ ok: true })
      }

      /*
       * ============================================================
       *
       * ============================================================
       */
      if (p === '/api/call' && req.method === 'POST') {
        const chatId = String(body.chatId || '')
        if (!chatId) return bad('chatId required')
        const kind = String(body.kind || '')
        if (!['offer', 'answer', 'ice', 'end', 'ring', 'busy'].includes(kind)) {
          return bad('نوع سیگنال نامعتبر')
        }
        if (!await isMember(env, chatId, user.id)) return bad('not a member', 403)
        const row = await env.DB.prepare('SELECT type FROM chats WHERE id = ?').bind(chatId).first()
        if (!row || row.type !== 'private') return bad('تماس فقط در گفتگوی خصوصی ممکن است')
        const other = await env.DB.prepare(
          'SELECT userId FROM members WHERE chatId = ? AND userId <> ? LIMIT 1'
        ).bind(chatId, user.id).first()
        if (!other) return bad('مخاطب پیدا نشد')
        const blocked=await env.DB.prepare('SELECT 1 FROM blocks WHERE (userId=? AND peerId=?) OR (userId=? AND peerId=?)').bind(other.userId,user.id,user.id,other.userId).first()
        if (blocked) return bad('امکان تماس نیست', 403)
        if (['offer', 'ring'].includes(kind)) {
          const allowed = await privacyAllowsWorker(env, other.userId, user.id, 'callsFrom')
          if (!allowed) {
            return json({ ok: false, error: 'CALL_NOT_ALLOWED', message: 'این کاربر دریافت تماس را در تنظیمات حریم خصوصی محدود کرده است' }, 403)
          }
        }
        await BP.callSignal(env,user,body)
        if(['end','busy'].includes(kind))for(const id of [user.id,other.userId])await emitUser(env,id,'call.logged',{chatId})
        await emitUser(env, other.userId, 'call', {
          chatId: chatId,
          kind: kind,
          video: !!body.video,
          callId: String(body.callId || ''),
          mode: String(body.mode || ''),
          from: publicUser(user),
          payload: body.payload || null
        })
        return json({ ok: true })
      }

      if(p.startsWith('/api/voice/')) {
        const id=String(body.callId || url.searchParams.get('callId') || '').replace(/#v$/,'')
        const row=await env.DB.prepare('SELECT chatId FROM call_events WHERE callId=? ORDER BY startedAt DESC LIMIT 1').bind(id).first()
        if(row){const x=await BP.chatContext(env,user,row.chatId);if(x.c.secret)BP.fail('SECRET_VOICE_RELAY_UNSUPPORTED',400)}
      }
      if (p === '/api/voice/push' && req.method === 'POST') {
        const callId = String(body.callId || '').slice(0, 64)
        const data = String(body.data || '')
        if (!callId || !data) return bad('دادهٔ صدا نامعتبر است')
        if (data.length > 200000) return bad('قطعهٔ صدا بزرگ است', 413)
        const hub = hubFor(env, 'voice:' + callId)
        return hub.fetch('https://hub/voice-push', {
          method: 'POST',
          body: JSON.stringify({ from: user.id, data: data, video: callId.endsWith('#v') })
        })
      }

      if (p === '/api/voice/pull' && req.method === 'GET') {
        const callId = String(url.searchParams.get('callId') || '').slice(0, 64)
        const since = Math.max(0, Number(url.searchParams.get('since')) || 0)
        if (!callId) return json({ chunks: [], last: since })
        const hub = hubFor(env, 'voice:' + callId)
        return hub.fetch(
          'https://hub/voice-pull?me=' + encodeURIComponent(user.id) + '&since=' + since +
            (callId.endsWith('#v') ? '&video=1' : '')
        )
      }

      if (p === '/api/voice/end' && req.method === 'POST') {
        const callId = String(body.callId || '').slice(0, 64)
        if (callId) {
          const hub = hubFor(env, 'voice:' + callId)
          await hub.fetch('https://hub/voice-end', { method: 'POST' }).catch(() => {})
        }
        return json({ ok: true })
      }

      /* ---------- group calls: roster + signalling relay ---------- */
      if (p === '/api/gcall' && (req.method === 'GET' || req.method === 'POST')) {
        const chatId = String((req.method === 'GET' ? url.searchParams.get('chatId') : body.chatId) || '')
        if (!chatId) return json({ call: null })
        if (!await isMember(env, chatId, user.id)) return bad('not a member', 403)
        const hub = hubFor(env, 'gcall:' + chatId)
        const ask = (o) => hub.fetch('https://hub/gcall', {
          method: 'POST',
          body: JSON.stringify(Object.assign({ userId: user.id, chatId: chatId }, o))
        }).then(r => r.json()).catch(() => ({ call: null }))

        if (req.method === 'GET') return json(await ask({ op: 'get' }))

        const row = await env.DB.prepare('SELECT type, ownerId FROM chats WHERE id = ?').bind(chatId).first()
        if (!row || (row.type !== 'group' && row.type !== 'channel')) {
          return bad('تماس گروهی فقط در گروه و کانال است')
        }
        const mem = await env.DB.prepare('SELECT role FROM members WHERE chatId = ? AND userId = ?')
          .bind(chatId, user.id).first().catch(() => null)
        const boss=BP.may(await BP.chatContext(env,user,chatId),'manageCall')
        const kind = String(body.kind || '')

        if (kind === 'start' || kind === 'join') {
          if (row.type === 'channel' && !boss) {
            const cur = await ask({ op: 'get' })
            if (!cur.call) return bad('دسترسی ندارید', 403)
          }
          const r = await ask({ op: 'join', video: !!body.video, pcm: !!body.pcm })
          if (r.full) return bad('ظرفیت تماس پر است', 429)
          await emit(env, chatId, 'gcall', Object.assign({ kind: 'join', userId: user.id, from: publicUser(user) }, r.call || {}))
          return json({ ok: true, call: r.call || null, isAdmin: boss })
        }

        if (kind === 'signal') {
          const to = String(body.toId || '')
          if (!to) return json({ ok: true })
          await emitUser(env, to, 'gcall', {
            kind: 'signal',
            chatId: chatId,
            sub: String(body.sub || ''),
            from: user.id,
            payload: body.payload || null
          })
          return json({ ok: true })
        }

        if (kind === 'leave') {
          const r = await ask({ op: 'leave' })
          if (!r.call) {
            await emit(env, chatId, 'gcall', { kind: 'ended', callId: (r.was && r.was.callId) || '' })
            return json({ ok: true, call: null })
          }
          await emit(env, chatId, 'gcall', Object.assign({ kind: 'leave', userId: user.id }, r.call))
          return json({ ok: true, call: r.call })
        }

        if (kind === 'state') {
          const r = await ask({ op: 'state', muted: body.muted, cam: body.cam, hand: body.hand, pcm: body.pcm })
          if (r.call) await emit(env, chatId, 'gcall', Object.assign({ kind: 'state', userId: user.id }, r.call))
          return json({ ok: true, call: r.call || null })
        }

        if (kind === 'mute' || kind === 'kick' || kind === 'end' || kind === 'muteAll') {
          if (!boss) return bad('دسترسی ندارید', 403)

          if (kind === 'end') {
            const r = await ask({ op: 'end' })
            await emit(env, chatId, 'gcall', { kind: 'ended', by: user.id, callId: (r.was && r.was.callId) || '' })
            return json({ ok: true, call: null })
          }
          if (kind === 'muteAll') {
            const r = await ask({ op: 'muteAll' })
            if (r.call) await emit(env, chatId, 'gcall', Object.assign({ kind: 'force', by: user.id, all: true, muted: true }, r.call))
            return json({ ok: true, call: r.call || null })
          }

          const target = String(body.userId || '')
          if (!target) return bad('این کاربر در تماس نیست', 404)
          if (target === row.ownerId && user.id !== row.ownerId) return bad('دسترسی ندارید', 403)

          if (kind === 'mute') {
            const r = await ask({ op: 'mute', target: target, muted: body.muted })
            if (r.absent) return bad('این کاربر در تماس نیست', 404)
            await emit(env, chatId, 'gcall', Object.assign({ kind: 'force', by: user.id, userId: target, muted: body.muted == null ? true : !!body.muted }, r.call || {}))
            return json({ ok: true, call: r.call || null })
          }

          const r = await ask({ op: 'kick', target: target })
          await emitUser(env, target, 'gcall', { kind: 'kicked', chatId: chatId, by: user.id })
          if (!r.call) {
            await emit(env, chatId, 'gcall', { kind: 'ended', callId: (r.was && r.was.callId) || '' })
            return json({ ok: true, call: null })
          }
          await emit(env, chatId, 'gcall', Object.assign({ kind: 'leave', userId: target, by: user.id }, r.call))
          return json({ ok: true, call: r.call })
        }

        return bad('نوع نامعتبر')
      }
      if (p === '/api/chat' && req.method === 'POST') return await createChat(env, user, body)
      if (p === '/api/upload' && req.method === 'POST') return await upload(env, req, url, user)
      if (p === '/api/report' && req.method === 'POST') return await reportRoute(env, user, body)
      if (p.startsWith('/api/admin/')) return await adminRoutes(env, user, p, req, url, body)
      if (p === '/api/users') {
        const qRaw = String(url.searchParams.get('q') || '').trim()
        const wantAll = url.searchParams.get('all')
        if (!qRaw) {
          if (wantAll) {
            if (user.superAdmin) {
              const rs = await env.DB.prepare('SELECT * FROM users WHERE id <> ? ORDER BY lastSeen DESC LIMIT 200').bind(user.id).all()
              return json({ users: (rs.results || []).map(publicUser) })
            }
            const rs = await env.DB.prepare(
              'SELECT DISTINCT u.* FROM users u WHERE u.id IN (' +
                'SELECT contactId FROM contacts WHERE userId = ?' +
                ' UNION SELECT m2.userId FROM members m1' +
                ' JOIN members m2 ON m2.chatId = m1.chatId' +
                ' JOIN chats c ON c.id = m1.chatId' +
                " WHERE m1.userId = ? AND m2.userId <> ? AND c.id <> 'public' AND COALESCE(c.isPublic, 0) = 0" +
              ') LIMIT 200'
            ).bind(user.id, user.id, user.id).all()
            return json({ users: (rs.results || []).map(publicUser), limited: true })
          }
          return json({ users: [] })
        }
        const qq = qRaw.toLowerCase().replace(/^@/, '')
        const rs = await env.DB.prepare(
          'SELECT u.* FROM users u WHERE u.id <> ? AND COALESCE(u.banned, 0) = 0 AND (' +
            'lower(u.username) = ?' +
            ' OR (lower(u.name) LIKE ? AND u.id IN (SELECT contactId FROM contacts WHERE userId = ?))' +
          ') LIMIT 40'
        ).bind(user.id, qq, '%' + qq + '%', user.id).all()
        return json({ users: (rs.results || []).map(publicUser), exactOnly: true })
      }

      const extra = await extraRoutes(env, user, p, req, url, body, {
        json: json, bad: bad, rid: rid, publicUser: publicUser,
        emit: emit, emitUser: emitUser, isMember: isMember, nameMap: nameMap,
        canPost: canPost,
        sha256: sha256,
        makeToken: makeToken,
        phoneHash: phoneHashOf,
        e164: E164_RE,
        selfUser: selfUser,
        sendMessage:sendMessage,backendUser:user,
        adminSettings: adminSettings
      })
      if (extra) {
        if(extra.ok && ['/api/members','/api/chatFull'].includes(p)) {
          const d=await extra.json(),cid=String(body.chatId || url.searchParams.get('chatId') || ''),x=await BP.chatContext(env,user,cid),chat=await backendDialog(env,user,cid)
          return json({...d,chat,titles:chat.titles,rights:chat.rights,perms:chat.perms,admins:chat.admins,restricted:x.p.restricted || {},members:(d.members || []).map(m=>({...m,title:chat.titles[m.id] || null}))})
        }
        if(extra.ok && ['/api/chats','/api/groups','/api/updateChat'].includes(p)) {const d=await extra.json();const rows=await BP.decorateDialogs(env,user,[d]);return json(rows[0] || {})}
        if (p.indexOf('/api/profile') === 0 || p === '/api/sessions' || p === '/api/devices') tokenCache.delete(tok)
        return extra
      }

      return json({ ok: false, unsupported: true, error:'Endpoint not supported', route:p },404)
    }

    if (env.ASSETS) {
      if (p==='/sw.js' || p==='/version.json' || p==='/manifest.webmanifest') {
        const res=await env.ASSETS.fetch(req)
        const out=new Response(res.body,res)
        out.headers.set('Cache-Control','no-store, must-revalidate')
        if (p==='/sw.js') out.headers.set('Service-Worker-Allowed','/')
        return out
      }
      const isVersioned = url.search.indexOf('v=') > -1
      const isStatic = /\.(js|css|woff2?|ttf|svg|png|jpg|jpeg|webp)$/i.test(url.pathname)

      if (isStatic && isVersioned && req.method === 'GET') {
        const cache = caches.default
        const hit = await cache.match(req)
        if (hit) return hit
        const fresh = await env.ASSETS.fetch(req)
        const out = new Response(fresh.body, fresh)
        out.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
        if (out.status === 200) ctx.waitUntil(cache.put(req, out.clone()))
        return out
      }

      const res = await env.ASSETS.fetch(req)
      if (!isStatic) {
        const html = new Response(res.body, res)
        if (/text\/html/i.test(html.headers.get('content-type') || '')) {
          html.headers.set('Cache-Control', 'no-store, must-revalidate')
        }
        return html
      }
      const out = new Response(res.body, res)
      out.headers.set('Cache-Control', isVersioned
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=86400, stale-while-revalidate=604800')
      return out
    }
    return new Response('not found', { status: 404 })
    } catch(e) { if (globalThis.__T89) console.log("ERR", e && e.stack) /* test-89.mjs hook */; return json({error:e.apiCode || 'BACKEND_FAILURE',code:e.apiCode || 'BACKEND_FAILURE',...(e.slowModeLeft?{slowModeLeft:e.slowModeLeft}:{})},e.status || 503) }
  }
}
