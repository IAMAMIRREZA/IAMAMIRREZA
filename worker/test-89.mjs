/* v14.0.89 harness: runs the real Worker against an in-memory SQLite that
   mimics D1, with stubbed Durable Objects / R2 / outbound fetch, and checks
   the new message features (effects, tapback replace, link cards, translate,
   config flags). Run:  node test-89.mjs   (Node 22+, uses node:sqlite) */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'

const db = new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
function prepare (sql) {
  let params = []
  const api = {
    bind (...a) { params = a.map(v => v === undefined ? null : (typeof v === 'boolean' ? (v ? 1 : 0) : v)); return api },
    async first (col) { const r = db.prepare(sql).get(...params); if (r === undefined) return null; return col ? r[col] : r },
    async run () { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: r.changes, last_row_id: r.lastInsertRowid } } },
    async all () { return { results: db.prepare(sql).all(...params), success: true } },
    async raw () { return db.prepare(sql).all(...params).map(o => Object.values(o)) }
  }
  return api
}
const events = []
const files = new Map()
const env = {
  DB: { prepare, async batch (list) { const out = []; for (const s of list) out.push(await (s.all && /^\s*select/i.test(s.sql || '') ? s.all() : s.run())); return out }, async exec (q) { db.exec(q); return {} } },
  HUB: {
    idFromName: n => n,
    get: id => ({ fetch: async (u, init) => { if (init && init.body) { try { events.push([id, JSON.parse(init.body)]) } catch (_) {} } return new Response('{}') } })
  },
  MAINT: { idFromName: n => n, get: () => ({ fetch: async () => new Response('{}') }) },
  FILES: {
    async put (k, v, o) { files.set(k, { v: new Uint8Array(v), o }) },
    async get (k, opt) {
      const f = files.get(k); if (!f) return null
      let v = f.v
      if (opt && opt.range) { const o = opt.range.offset || 0; v = v.subarray(o, opt.range.length !== undefined ? o + opt.range.length : v.length) }
      return { body: new Blob([v]).stream(), size: f.v.length, httpMetadata: f.o && f.o.httpMetadata, async arrayBuffer () { return v.slice().buffer } }
    },
    async head (k) { const f = files.get(k); return f ? { size: f.v.length, httpMetadata: f.o && f.o.httpMetadata } : null },
    async delete (k) { files.delete(k) }
  },
  TOKEN_SECRET: 'test-secret'
}
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } }

/* outbound fetch: a fake web */
const png = new Uint8Array(600); png.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13,0x49,0x48,0x44,0x52, 0,0,4,176, 0,0,2,118])
const realFetch = globalThis.fetch
const outbound = []
globalThis.fetch = async (u, init) => {
  u = typeof u === 'string' ? u : u.url
  if (!/^https?:\/\/(site|short|tr)\.example|translate\.googleapis\.com/.test(u)) {
    if (/^https:\/\/(hub|test\.local)/.test(u)) return realFetch(u, init)
  }
  outbound.push(u)
  if (u.startsWith('https://short.example/')) return new Response(null, { status: 301, headers: { location: 'https://site.example/post' } })
  if (u === 'https://site.example/post') return new Response('<html><head><title>x</title><meta property="og:title" content="A post"><meta property="og:description" content="About it"><meta property="og:image" content="/i.png"></head></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })
  if (u === 'https://site.example/i.png') return new Response(png, { headers: { 'content-type': 'image/png' } })
  if (u.startsWith('https://translate.googleapis.com/')) return new Response(JSON.stringify([[['سلام دنیا', 'hello world']], null, 'en']), { headers: { 'content-type': 'application/json' } })
  return new Response('not found', { status: 404 })
}

globalThis.__T89 = true
const { default: worker } = await import('./src/index.js')
const waits = []
const ctx = { waitUntil (p) { waits.push(p) }, passThroughOnException () {} }
async function settle () { while (waits.length) await waits.shift() }

let fails = 0
function check (name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++ }

async function call (path, body, token, method) {
  const req = new Request('https://test.local' + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const res = await worker.fetch(req, env, ctx)
  const text = await res.text()
  let j = null
  try { j = JSON.parse(text) } catch (_) {}
  return { status: res.status, j, text }
}

const a = await call('/api/register', { username: 'ali89', password: 'pass1234', name: 'Ali' })
const b = await call('/api/register', { username: 'sara89', password: 'pass1234', name: 'Sara' })
const ta = a.j && a.j.token, tb = b.j && b.j.token
check('register', !!ta && !!tb, a.status + ' ' + a.text.slice(0, 120))
const ub = b.j && b.j.user
db.prepare("UPDATE users SET superAdmin = 1, isAdmin = 1 WHERE username = 'ali89'").run()
const chat = await call('/api/chat', { type: 'private', peerId: ub && ub.id }, ta)
const chatId = chat.j && chat.j.chatId
check('private chat', !!chatId, chat.text.slice(0, 120))

/* config */
const cfg = await call('/api/config')
check('config version', cfg.j && cfg.j.version === '14.1.1', cfg.j && cfg.j.version)
check('config flags', cfg.j && cfg.j.linkPreviews === true && cfg.j.translate === true && cfg.j.features.includes('tapback-replace') && cfg.j.features.includes('translate'))

/* send with effect + link */
events.length = 0
const s1 = await call('/api/messages', { chatId, text: 'look https://short.example/abc.', tempId: 't1', effect: { name: 'confetti', style: 'lq<script>', junk: 1 } }, ta)
check('send', s1.status === 200 && s1.j && s1.j.message, s1.text.slice(0, 160))
check('effect cleaned', s1.j && s1.j.message && s1.j.message.effect && s1.j.message.effect.style === 'lqscript' && s1.j.message.effect.junk === undefined, JSON.stringify(s1.j && s1.j.message && s1.j.message.effect))
await settle()
const seq = s1.j.message.seq
/* Native drag uses a stable client ID for both creation and reposition. */
const stickerId = 'stk_test14096'
const dropped = await call('/api/messages/sticker', { chatId, seq, id: stickerId, emoji: '😂', x: 0.25, y: 0.4, scale: 1, rot: 0 }, ta)
check('sticker create keeps client id', dropped.status === 200 && dropped.j.added?.id === stickerId, dropped.text)
const moved = await call('/api/messages/sticker', { chatId, seq, id: stickerId, emoji: '😂', x: 0.8, y: 0.65, scale: 1, rot: 0 }, ta)
check('sticker move updates same id', moved.status === 200 && moved.j.stickers?.length === 1 && moved.j.updated?.id === stickerId && moved.j.updated?.x === 0.8, moved.text)
const textSticker = await call('/api/messages/sticker', { chatId, seq, id: 'stk_text14096', emoji: 'hello', x: 0.5, y: 0.5, scale: 1, rot: 0 }, ta)
check('text sticker accepted', textSticker.status === 200 && textSticker.j.added?.emoji === 'hello', textSticker.text)
const pvEv = events.find(e => e[1].t === 'msg.preview')
check('msg.preview event', !!pvEv && pvEv[1].d.seq === seq && pvEv[1].d.preview && pvEv[1].d.preview.title === 'A post', pvEv && JSON.stringify(pvEv[1].d).slice(0, 200))
check('card layout + image', pvEv && pvEv[1].d.preview.layout === 'large' && /^\/uploads\/f.*-preview\.png$/.test(pvEv[1].d.preview.image), pvEv && pvEv[1].d.preview.image)
const hist = await call('/api/messages?chatId=' + encodeURIComponent(chatId), undefined, tb)
const hm = hist.j && (hist.j.messages || hist.j.items || [])
const hmsg = Array.isArray(hm) ? hm.find(m => m.seq === seq) : null
check('history has preview', !!(hmsg && hmsg.preview && hmsg.preview.src === 'https://short.example/abc'), hist.text.slice(0, 160))

/* image served back */
if (pvEv) {
  const img = await worker.fetch(new Request('https://test.local' + pvEv[1].d.preview.image), env, ctx)
  const buf = new Uint8Array(await img.arrayBuffer())
  check('card image served', img.status === 200 && buf.length === png.length && buf[1] === 0x50, img.status + ' ' + buf.length + ' ' + img.headers.get('content-type'))
}

/* noPreview send */
events.length = 0
const s2 = await call('/api/messages', { chatId, text: 'no card https://site.example/post', tempId: 't2', noPreview: true }, ta)
await settle()
check('noPreview respected', s2.status === 200 && !events.some(e => e[1].t === 'msg.preview'))

/* edit removes link -> preview null */
events.length = 0
const ed = await call('/api/edit', { chatId, seq, text: 'no link now' }, ta)
await settle()
const nullEv = events.find(e => e[1].t === 'msg.preview')
check('edit drops card', ed.status === 200 && nullEv && nullEv[1].d.preview === null, ed.text.slice(0, 100))

/* preview remove: only the author */
const s3 = await call('/api/messages', { chatId, text: 'again https://site.example/post', tempId: 't3' }, ta)
await settle()
const seq3 = s3.j.message.seq
const rmB = await call('/api/preview/remove', { chatId, seq: seq3 }, tb)
check('remove denied for others', rmB.status === 403, rmB.status + ' ' + rmB.text)
events.length = 0
const rmA = await call('/api/preview/remove', { chatId, seq: seq3 }, ta)
check('remove by author', rmA.status === 200 && events.some(e => e[1].t === 'msg.preview' && e[1].d.preview === null))
const h2 = await call('/api/messages?chatId=' + encodeURIComponent(chatId), undefined, ta)
const m3 = (h2.j.messages || h2.j.items || []).find(m => m.seq === seq3)
check('removed card stays off', m3 && !m3.preview && m3.noPreview === true)

/* link-preview endpoint */
const lp = await call('/api/link-preview?url=' + encodeURIComponent('https://site.example/post'), undefined, ta)
check('GET link-preview', lp.status === 200 && lp.j.preview && lp.j.preview.title === 'A post', lp.text.slice(0, 120))
const lpBad = await call('/api/link-preview?url=' + encodeURIComponent('http://192.168.1.1/'), undefined, ta)
check('private address refused', lpBad.status === 200 && lpBad.j.preview === null, lpBad.text.slice(0, 80))

/* tapbacks */
await call('/api/react', { chatId, seq: seq3, emoji: '👍' }, tb)
const r2 = await call('/api/react', { chatId, seq: seq3, emoji: '❤️', replace: true }, tb)
check('replace keeps one', r2.j && r2.j.reactions && !r2.j.reactions['👍'] && (r2.j.reactions['❤️'] || []).length === 1, JSON.stringify(r2.j))
const r3 = await call('/api/react', { chatId, seq: seq3, emoji: '😂' }, tb)
check('without replace stacks', r3.j && r3.j.reactions && r3.j.reactions['❤️'] && r3.j.reactions['😂'], JSON.stringify(r3.j))

/* scheduled effect is cleaned and stored */
const sc = await call('/api/messages', { chatId, text: 'later', tempId: 't4', scheduleAt: Date.now() + 3600e3, effect: '{"name":"hearts","style":"lq-heart"}' }, ta)
const row = db.prepare('SELECT payload FROM scheduled_messages WHERE clientId = ?').get('t4')
const pl = row ? JSON.parse(row.payload) : null
check('scheduled effect stored', sc.status === 200 && pl && pl.effect && pl.effect.name === 'hearts' && pl.effect.style === 'lq-heart', sc.text.slice(0, 100))

/* translate */
const tr = await call('/api/translate', { text: 'hello world', to: 'fa' }, ta)
check('translate', tr.status === 200 && tr.j.text === 'سلام دنیا' && tr.j.from === 'en', tr.text)
const trBad = await call('/api/translate', { text: 'x', to: 'not a lang' }, ta)
check('translate bad lang', trBad.status === 400)

/* admin settings: off switches */
const st = await call('/api/admin/settings', { linkPreviews: false, translate: 'off', translateKey: 'secret-key' }, ta)
check('admin settings saved', st.status === 200 && st.j.settings && st.j.settings.linkPreviews === false && st.j.settings.translate === 'off', st.text.slice(0, 200))
check('key masked', st.j && st.j.settings && st.j.settings.translateKey !== 'secret-key')
const cfg2 = await call('/api/config')
check('config follows settings', cfg2.j.linkPreviews === false && cfg2.j.translate === false && !cfg2.j.features.includes('translate'))
const tr2 = await call('/api/translate', { text: 'hello', to: 'fa' }, ta)
check('translate off -> 403', tr2.status === 403 && tr2.j.error === 'TRANSLATE_DISABLED', tr2.text)
const up = await call('/api/app/update')
check('update 14091', up.j && up.j.versionCode === 14091)

// Manual deletion: personal app-lock data must not remain in live userdata.
const lockB = await call('/api/applock', { on:true, salt:'0123456789abcdef', hash:'0123456789abcdef0123456789abcdef' }, tb)
check('account lock saved before deletion', lockB.status === 200 && !!db.prepare("SELECT v FROM userdata WHERE userId = ? AND k = 'applock'").get(ub.id))
const badDelete = await call('/api/account/delete', {password:'wrong',wipeMessages:true}, tb)
check('account deletion rejects bad password', badDelete.status === 403)
const deleteB = await call('/api/account/delete', {password:'pass1234',wipeMessages:true}, tb)
check('account deletion clears userdata', deleteB.status === 200 && !db.prepare('SELECT v FROM userdata WHERE userId = ?').get(ub.id), deleteB.text)
check('deleted account is tombstoned', db.prepare('SELECT deleted FROM users WHERE id = ?').get(ub.id)?.deleted === 1)

console.log(fails ? fails + ' FAILED' : 'ALL PASSED')
process.exit(fails ? 1 : 0)
