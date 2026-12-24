'use strict'
// ─────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────
const http = require('http')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const MC = require('./media-crypt.js')
/* v14.0.88: link previews + translation. Optional at boot so an install that
   copied only the old file list still starts (both features then just fail). */
const EXTRAS = (() => {
  try { return require('./server-extras.js') } catch (e) {
    if (!(e && e.code === 'MODULE_NOT_FOUND' && /server-extras/.test(String(e.message)))) throw e
    console.warn('[extras] server-extras.js not found: link previews and translation are disabled')
    return { linkPreview: async () => null, translate: async () => null }
  }
})()
const REQUEST_CONTEXT = new (require('node:async_hooks').AsyncLocalStorage)()

const PORT = process.env.PORT || 3000
const ROOT = __dirname
// DATA_SAFETY_14024 — runtime is separate from distributable code.
const DATA_DIR = path.resolve(process.env.MESSENGER_DATA_DIR || ROOT)
const DATA_FILE = path.join(DATA_DIR, 'data.json')
const SECRET_FILE = path.join(DATA_DIR, '.secret')
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const HAD_DATA = fs.existsSync(DATA_FILE)
const hasUploadedFiles = fs.existsSync(UPLOAD_DIR) && fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.')).length > 0
if (!HAD_DATA && (process.env.MESSENGER_REQUIRE_DATA === '1' || (fs.existsSync(SECRET_FILE) && hasUploadedFiles))) {
  throw new Error('Data safety: data.json is missing from existing runtime state. No empty database was created.')
}
fs.mkdirSync(DATA_DIR, { recursive: true })

const MAX_UPLOAD_MB = Math.max(1, Math.min(4096, Number(process.env.MAX_UPLOAD_MB) || 512))
const MAX_UPLOAD = MAX_UPLOAD_MB * 1024 * 1024

function safeExt (name) {
  const raw = (path.extname(String(name || '')) || '').toLowerCase().replace(/[^.a-z0-9]/g, '')
  if (raw.length < 2 || raw.length > 17 || raw[0] !== '.') return ''
  return raw
}

let db = { users: [], chats: [], messages: {}, reads: {} }
if (HAD_DATA) {
  try {
    const loaded = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    if (!loaded || !Array.isArray(loaded.users) || !Array.isArray(loaded.chats) || !loaded.messages || typeof loaded.messages !== 'object' || Array.isArray(loaded.messages) || Object.values(loaded.messages).some(v => !Array.isArray(v))) throw new Error('invalid database structure')
    db = loaded
  } catch (e) { throw new Error('Data safety: cannot read data.json. Original data was NOT replaced. '+e.message) }
}
if (HAD_DATA && (db.users.length || db.chats.length || Object.keys(db.messages).length) && !fs.existsSync(SECRET_FILE)) throw new Error('Data safety: original .secret is missing. No replacement key was generated.')
if (fs.existsSync(SECRET_FILE) && fs.readFileSync(SECRET_FILE,'utf8').trim().length < 16) throw new Error('Data safety: invalid .secret; refusing regeneration.')
if (HAD_DATA && fs.existsSync(SECRET_FILE)) {
  const backup=path.join(DATA_DIR,'backups','startup-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid)
  fs.mkdirSync(backup,{recursive:true,mode:0o700})
  for(const name of ['data.json','.secret']) {fs.copyFileSync(path.join(DATA_DIR,name),path.join(backup,name),fs.constants.COPYFILE_EXCL);fs.chmodSync(path.join(backup,name),0o600)}
}
fs.mkdirSync(UPLOAD_DIR,{recursive:true})
db.prefs = db.prefs || {}
db.readAt = db.readAt || {}
db.hidden = db.hidden || {}
db.devices = db.devices || {}
db.contacts = db.contacts || {}   // userId -> [userId]
db.contactNames = db.contactNames || {}   // userId -> { targetId: name }
db.reports = db.reports || []
db.blocked = db.blocked || {}     // userId -> [userId]
/* Instance-wide switches, editable from the admin panel. */
db.settings = db.settings || {}
if (db.settings.allowRegister === undefined) db.settings.allowRegister = true
if (db.settings.allowStories === undefined) db.settings.allowStories = true
if (db.settings.maxAccountsPerDevice === undefined) db.settings.maxAccountsPerDevice = 3
if (db.settings.retentionDays === undefined) db.settings.retentionDays = 0
/* v14.0.88 — link previews are fetched by the server (never by the reader's
   device); LAN addresses stay blocked unless the operator opts in. */
if (db.settings.linkPreviews === undefined) db.settings.linkPreviews = true
if (db.settings.linkPreviewLan === undefined) db.settings.linkPreviewLan = false
/* translation: 'google' (public gtx endpoint), 'libre' (self-hosted LibreTranslate) or 'off' */
if (db.settings.translate === undefined) db.settings.translate = 'google'
if (db.settings.translateUrl === undefined) db.settings.translateUrl = ''
if (db.settings.translateKey === undefined) db.settings.translateKey = ''
db.purgePlan = db.purgePlan || null   // { at, after, before, mediaOnly, by }
db.drafts = db.drafts || {}       // userId -> { chatId: {text, replyTo, at} }
db.folders = db.folders || {}     // userId -> [{id,title,emoji,chatIds}]
db.scheduled = db.scheduled || {}
db.timedFiles = db.timedFiles || {}
db.stickerPacks = db.stickerPacks || [] // [{id,title,slug,authorId,icon,items,public,createdAt}]
db.stickerInstalls = db.stickerInstalls || {} // userId -> [packId]
db.stickerRecent = db.stickerRecent || {}     // userId -> [{url,emoji,packId}]
db.gifs = db.gifs || {}                       // userId -> [{url,width,height,title,addedAt}]
db.mentions = db.mentions || {}               // userId -> [{chatId,seq,from,at}]
/* userId -> { ik, spk, sig, at, otp: [ ... ] } */
db.keys = db.keys || {}
db.emojiPack = db.emojiPack || null // {name, map:{emoji:url}, count, byUserId, updatedAt}
db.appLock = db.appLock || {} // userId -> {on, salt, hash, after, bio, updatedAt}
db.stories = db.stories || [] // [{id, userId, media, caption, duration, createdAt, expiresAt, views:[], likes:[]}]
db.storyHides = db.storyHides || {} // userId -> [hiddenUserId]

const STICKER_SEED = [
  ['smile', 'لبخند'], ['grin', 'خنده'], ['heart', 'قلب'], ['thumb', 'تأیید'],
  ['cry', 'گریه'], ['wow', 'تعجب'], ['sleep', 'خواب'], ['fire', 'آتش'],
  ['star', 'ستاره'], ['cool', 'عینکی'], ['broken', 'قلب شکسته'], ['party', 'جشن'],
]

function seedStickerFiles () {
  const from = path.join(__dirname, 'public', 'stickers')
  const items = []
  for (const [key, title] of STICKER_SEED) {
    try {
      const src = path.join(from, key + '.png')
      if (!fs.existsSync(src)) continue
      const name = 'stkseed' + key + '.png'
      const dest = path.join(UPLOAD_DIR, name)
      if (!fs.existsSync(dest)) fs.copyFileSync(src, dest)
      items.push({ id: 'stkseed' + key, url: '/uploads/' + name, emoji: title })
    } catch (e) {  }
  }
  return items
}

function seedStickers () {
  const items = seedStickerFiles()
  if (!items.length) return
  const pack = db.stickerPacks.find(pk => pk.slug === 'classic')
  if (!pack) {
    db.stickerPacks.push({
      id: 'pack' + crypto.randomBytes(8).toString('hex'), title: 'برچسب‌های کلاسیک', slug: 'classic',
      authorId: 'system', icon: items[0].url, items,
      public: true, isDefault: true, createdAt: Date.now(),
    })
    console.log('بستهٔ برچسب پیش‌فرض ساخته شد (' + items.length + ' برچسب)')
    return
  }
  const olds = Array.isArray(pack.items) ? pack.items : []
  if (!olds.some(it => /\.svg$/i.test(String(it && it.url)))) return
  const map = {}
  for (const it of olds) {
    if (!it || !it.url) continue
    const twin = items.find(n => n.emoji === it.emoji)
    if (twin) map[it.url] = twin.url
  }
  pack.items = items
  pack.icon = items[0].url
  try {
    for (const cid of Object.keys(db.messages || {})) {
      for (const m of db.messages[cid] || []) {
        if (m && m.media && m.media.kind === 'sticker' && map[m.media.url]) m.media.url = map[m.media.url]
      }
    }
    for (const key of Object.keys(db.stickerRecent || {})) {
      const list = db.stickerRecent[key]
      if (!Array.isArray(list)) continue
      db.stickerRecent[key] = list.map(r => (r && map[r.url] ? Object.assign({}, r, { url: map[r.url] }) : r))
    }
  } catch (e) {  }
  save()
  console.log('برچسب‌های پیش‌فرض از SVG به PNG منتقل شدند (' + Object.keys(map).length + ')')
}

for (const u of db.users) {
  if (!Array.isArray(u.photos)) u.photos = []
  if (u.avatar && !u.photos.some(ph => ph.url === u.avatar)) {
    u.photos.unshift({ id: 'ph' + crypto.randomBytes(8).toString('hex'), url: u.avatar, at: u.createdAt || Date.now() })
  }
  if (!u.avatar && u.photos.length) u.avatar = u.photos[0].url
}
for (const c of db.chats) {
  if (!Array.isArray(c.admins)) c.admins = c.creatorId ? [c.creatorId] : []
  if (!Array.isArray(c.pinned)) c.pinned = c.pinnedSeq ? [c.pinnedSeq] : []
  if (!c.perms) c.perms = { sendMessages: true, sendMedia: true, addMembers: true, changeInfo: false, pinMessages: false }
  if (c.slowMode === undefined) c.slowMode = 0
  if (c.about === undefined) c.about = ''
  if (c.username === undefined) c.username = null
  if (c.isPublic === undefined) c.isPublic = !!c.username
  if (c.invite === undefined) c.invite = null
  if (!Array.isArray(c.banned)) c.banned = []
  if (!c.titles || typeof c.titles !== 'object') c.titles = {}
  if (!c.rights || typeof c.rights !== 'object') c.rights = {}
  if (!c.restricted || typeof c.restricted !== 'object') c.restricted = {}
  if (!Array.isArray(c.removed)) {
    /* Chats banned somebody before the removed list existed; seed it from the
       flat ban array so nobody is stuck outside with no way back in. */
    c.removed = (c.banned || []).map(id => ({ id, by: c.creatorId || null, at: c.createdAt || 0, reason: '' }))
  }
  if (!Array.isArray(c.links)) c.links = []
  if (!Array.isArray(c.requests)) c.requests = []
  if (!Array.isArray(c.actions)) c.actions = []
}

function normUser (s) { return String(s || '').trim().toLowerCase().replace(/^@/, '') }

function ensureSuperAdmin () {
  if (!db.users.length) return

  const ai = process.argv.indexOf('--make-admin')
  const want = normUser(ai > -1 ? process.argv[ai + 1] : (process.env.SUPER_ADMIN || 'iamamir'))
  if (want) {
    const u = db.users.find(x => x.username === want)
    if (!u) console.log('⚠  کاربر «' + want + '» پیدا نشد؛ سوپرادمین تغییر نکرد')
    else if (!u.superAdmin) { u.superAdmin = true; save(); console.log('✓ «' + u.username + '» سوپرادمین شد') }
    else console.log('✓ «' + u.username + '» از پیش سوپرادمین بود')
  }

  if (!db.users.some(u => u.superAdmin)) {
    const first = db.users.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0]
    first.superAdmin = true
    save()
    console.log('✓ مدیری وجود نداشت — «' + first.username + '» سوپرادمین شد')
  }

  const sa = db.users.find(u => u.superAdmin)
  const pub = db.chats.find(c => c.id === 'public')
  if (sa && pub) {
    let touched = false
    if (!pub.creatorId) { pub.creatorId = sa.id; touched = true }
    pub.admins = Array.isArray(pub.admins) ? pub.admins : []
    if (!pub.admins.includes(pub.creatorId)) { pub.admins.push(pub.creatorId); touched = true }
    if (!pub.titles) { pub.titles = {}; touched = true }
    if (!pub.titles[pub.creatorId]) { pub.titles[pub.creatorId] = 'مالک'; touched = true }
    if (touched) { save(); console.log('✓ گفتگوی عمومی مدیر پیدا کرد') }
  }
}

/*
 * ============================================================
 *
 * ============================================================
 */
function purgeUnusedUsers () {
  const pi = process.argv.indexOf('--purge-unused')
  if (pi === -1) return
  const days = Number(process.argv[pi + 1]) > 0 ? Number(process.argv[pi + 1]) : 7
  const apply = process.argv.includes('--yes')
  const cutoff = Date.now() - days * 24 * 3600 * 1000

  const authored = new Set()
  for (const cid of Object.keys(db.messages || {})) {
    for (const m of db.messages[cid] || []) if (m.authorId) authored.add(m.authorId)
  }

  const dead = db.users.filter(u =>
    !u.superAdmin && !u.isAdmin &&
    !authored.has(u.id) &&
    (u.createdAt || 0) < cutoff
  )

  console.log('\n── پاک‌سازی حساب‌های بلااستفاده ──')
  console.log('کل حساب‌ها: ' + db.users.length + '  •  قدیمی‌تر از ' + days + ' روز و بدون هیچ پیامی: ' + dead.length)
  for (const u of dead.slice(0, 50)) {
    console.log('   • @' + (u.username || 'بدون نام‌کاربری') + '  (' + (u.name || '') + ')')
  }
  if (dead.length > 50) console.log('   … و ' + (dead.length - 50) + ' مورد دیگر')

  if (!dead.length) { console.log('چیزی برای پاک کردن نیست.\n'); process.exit(0) }
  if (!apply) {
    console.log('\nاین فقط گزارش بود و چیزی حذف نشد.')
    console.log('برای حذف واقعی: node server.js --purge-unused ' + days + ' --yes\n')
    process.exit(0)
  }

  try {
    fs.copyFileSync(DATA_FILE, DATA_FILE + '.before-purge')
    console.log('پشتیبان گرفته شد: ' + DATA_FILE + '.before-purge')
  } catch (e) { console.log('پشتیبان گرفته نشد: ' + e.message) }

  const ids = new Set(dead.map(u => u.id))
  db.users = db.users.filter(u => !ids.has(u.id))
  for (const c of db.chats) {
    if (Array.isArray(c.members)) c.members = c.members.filter(id => !ids.has(id))
    if (c.admins) c.admins = c.admins.filter(id => !ids.has(id))
  }
  const gone = db.chats.filter(c => c.id !== 'public' && Array.isArray(c.members) && c.members.length === 0)
  const goneIds = new Set(gone.map(c => c.id))
  db.chats = db.chats.filter(c => !goneIds.has(c.id))
  for (const id of goneIds) delete db.messages[id]
  for (const id of ids) { if (db.reads) delete db.reads[id] }

  try {
    fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(db))
    fs.renameSync(DATA_FILE + '.tmp', DATA_FILE)
    console.log('✓ ' + ids.size + ' حساب و ' + goneIds.size + ' گفتگوی خالی پاک شد.\n')
  } catch (e) { console.error('ذخیره ناموفق: ' + e.message) }
  process.exit(0)
}
purgeUnusedUsers()

if (!db.chats.some(c => c.id === 'public')) {
  db.chats.push({ id: 'public', type: 'channel', title: 'کانال عمومی', members: 'all', lastSeq: 0, createdAt: Date.now() })
  db.messages.public = []
}
let saveTimer = null
function save () {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(db))
      fs.renameSync(DATA_FILE + '.tmp', DATA_FILE)
    } catch (e) { console.error('ذخیره ناموفق:', e.message) }
  }, 150)
}

{
  const pub0 = db.chats.find(c => c.id === 'public')
  if (pub0 && pub0.type !== 'channel') {
    pub0.type = 'channel'
    if (!pub0.title || pub0.title === 'گفتگوی عمومی' || pub0.title === 'Public chat') {
      pub0.title = 'کانال عمومی'
    }
    save()
    console.log('✓ گفتگوی عمومی به کانال عمومی تبدیل شد')
  }
}

try { seedStickers() } catch (e) { console.error('برچسب پیش‌فرض ساخته نشد:', e.message) }


let SECRET
let SECRET_IS_NEW = false
try { SECRET = fs.readFileSync(SECRET_FILE, 'utf8') } catch {
  SECRET = crypto.randomBytes(32).toString('hex')
  SECRET_IS_NEW = true
  fs.writeFileSync(SECRET_FILE, SECRET, {flag:'wx',mode:0o600})
}
const uid = () => Date.now().toString(36) + crypto.randomBytes(6).toString('hex')

function makeToken (userId, sid) {
  const owner = db.users.find(x => x.id === userId)
  const payload = {
    u: userId,
    v: (owner && owner.tokenVersion) || 0,
    s: sid || null,
    iat: Date.now(),
    exp: Date.now() + 30 * 864e5
  }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return body + '.' + mac
}
function checkToken (token) {
  try {
    const [body, mac] = String(token || '').split('.')
    const expect = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
    if (!mac || mac.length !== expect.length ||
        !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    if (!p.u || p.exp < Date.now()) return null
    const u = db.users.find(x => x.id === p.u) || null
    if (!u) return null
    if (u.deleted || u.banned) return null
    if (((p.v) || 0) !== ((u.tokenVersion) || 0)) return null
    if (p.s && !(db.devices[u.id] || []).some(d=>d.sid===p.s)) return null
    if (p.s && Array.isArray(u.revokedSessions) && u.revokedSessions.includes(p.s)) return null
    return u
  } catch { return null }
}
/* ------------------------------------------------------------------ *
 * Media key ring
 *
 * Uploads are stored encrypted with the key in `.secret`. Moving the
 * installation to another folder or another machine without carrying that
 * file over leaves the files unreadable: the server decrypts them with a
 * fresh key and hands the client noise, which shows up as "media failed to
 * load" on a clip that used to play.
 *
 * Older keys can therefore be listed in `.secret.keys`, one per line, or in
 * the MEDIA_SECRETS variable. Every stored file is opened with the key that
 * yields a recognisable file signature, so a mixed folder keeps working and
 * no re-encryption is needed.
 * ------------------------------------------------------------------ */
const KEYS_FILE = path.join(ROOT, '.secret.keys')

function mediaKeys () {
  const out = [SECRET]
  const add = v => {
    const k = String(v || '').trim()
    if (k && out.indexOf(k) < 0) out.push(k)
  }
  try {
    if (fs.existsSync(KEYS_FILE)) {
      for (const line of fs.readFileSync(KEYS_FILE, 'utf8').split(/\r?\n/)) {
        if (line.trim() && line.trim()[0] !== '#') add(line)
      }
    }
  } catch (e) { }
  for (const v of String(process.env.MEDIA_SECRETS || '').split(',')) add(v)
  return out
}

let MEDIA_KEYS = mediaKeys()

/** Known leading bytes, used to tell a real file from noise. */
function looksLikeFile (buf) {
  if (!buf || buf.length < 4) return false
  const b = buf
  const hex = b.subarray(0, 12).toString('hex')
  const ascii = b.subarray(0, 12).toString('latin1')
  if (hex.startsWith('ffd8ff')) return true                    /* jpeg */
  if (hex.startsWith('89504e470d0a1a0a')) return true          /* png */
  if (ascii.startsWith('GIF8')) return true                    /* gif */
  if (ascii.startsWith('RIFF')) return true                    /* wav, webp, avi */
  if (ascii.startsWith('OggS')) return true                    /* ogg, opus */
  if (ascii.startsWith('%PDF')) return true                    /* pdf */
  if (ascii.startsWith('ID3')) return true                     /* mp3 with tags */
  if (hex.startsWith('fffb') || hex.startsWith('fff3') || hex.startsWith('fffa')) return true /* mp3 */
  if (hex.startsWith('1a45dfa3')) return true                  /* webm, mkv */
  if (ascii.startsWith('PK\u0003\u0004')) return true            /* zip, docx */
  if (ascii.startsWith('Rar!')) return true                    /* rar */
  if (ascii.startsWith('7z')) return true                      /* 7z */
  if (hex.startsWith('fd377a58')) return true                  /* xz */
  if (hex.startsWith('1f8b')) return true                      /* gzip */
  if (b.length > 8 && b.subarray(4, 8).toString('latin1') === 'ftyp') return true /* mp4, m4a, mov */
  if (b.length > 8 && b.subarray(4, 8).toString('latin1') === 'free') return true
  if (ascii.startsWith('\u0000\u0000\u0001')) return true          /* mpeg stream */
  if (ascii.startsWith('#!AMR')) return true                   /* amr */
  if (ascii.startsWith('fLaC')) return true                    /* flac */
  return false
}

const keyMemo = new Map()

/**
 * Picks the key that actually opens this file, preferring the current one.
 * The answer is remembered per file so the probe runs once.
 */
function keyForFile (full, head) {
  const memo = keyMemo.get(full)
  if (memo) return memo
  const keys = MEDIA_KEYS
  let fallback = keys[0]
  for (const key of keys) {
    try {
      const probe = MC.decipherAt(key, head, 0)
      const fd = fs.openSync(full, 'r')
      const raw = Buffer.alloc(64)
      const n = fs.readSync(fd, raw, 0, 64, probe.fileStart)
      fs.closeSync(fd)
      const plain = probe.decipher.update(raw.subarray(0, n))
      if (looksLikeFile(plain)) {
        keyMemo.set(full, key)
        if (key !== keys[0]) {
          console.log('\u2139 ' + path.basename(full) + ' was opened with an older media key')
        }
        return key
      }
    } catch (e) { }
  }
  keyMemo.set(full, fallback)
  return fallback
}

/** Warns once when stored media cannot be opened with any known key. */
function auditMediaKeys () {
  let checked = 0
  let broken = 0
  try {
    for (const name of fs.readdirSync(UPLOAD_DIR)) {
      if (checked >= 40) break
      const full = path.join(UPLOAD_DIR, name)
      let st
      try { st = fs.statSync(full) } catch (e) { continue }
      if (!st.isFile() || st.size <= MC.HEADER) continue
      const fd = fs.openSync(full, 'r')
      const head = Buffer.alloc(MC.HEADER)
      const n = fs.readSync(fd, head, 0, MC.HEADER, 0)
      fs.closeSync(fd)
      if (!MC.isEncrypted(head.subarray(0, n))) continue
      checked++
      const key = keyForFile(full, head)
      const probe = MC.decipherAt(key, head, 0)
      const fd2 = fs.openSync(full, 'r')
      const raw = Buffer.alloc(64)
      const n2 = fs.readSync(fd2, raw, 0, 64, probe.fileStart)
      fs.closeSync(fd2)
      if (!looksLikeFile(probe.decipher.update(raw.subarray(0, n2)))) broken++
    }
  } catch (e) { return }
  if (!broken) return
  console.log('')
  console.log('\u26a0  ' + broken + ' of the ' + checked + ' stored files cannot be decrypted with the current key.')
  console.log('   They were uploaded by an installation with a different .secret file.')
  console.log('   Copy the old .secret next to server.js, or add its contents as a line in')
  console.log('   .secret.keys, and photos, voice clips and documents will open again:')
  console.log('     node tools/mediakey.js import <old-secret>')
  console.log('     node tools/mediakey.js check')
  console.log('')
}

const hashPass = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString('hex')

/**
 * Digests produced by the older builds, before the switch to scrypt.
 *
 * Accounts created back then still carry a short digest, which no longer
 * matches anything scrypt produces. Without this list the owner of such an
 * account is locked out for good, with the server insisting the password is
 * wrong. Every candidate is compared in constant order and only used to let
 * the account in once, after which it is re-hashed with scrypt.
 */
const legacyDigests = (password, salt) => {
  const p = String(password)
  const s = String(salt || '')
  const d = (algo, v) => crypto.createHash(algo).update(v).digest('hex')
  const mac = (algo, key, v) => crypto.createHmac(algo, key).update(v).digest('hex')
  const out = [
    d('sha1', s + p), d('sha1', p + s), d('sha1', p),
    d('sha256', s + p), d('sha256', p + s), d('sha256', p),
    d('md5', s + p), d('md5', p + s),
    mac('sha1', s, p), mac('sha256', s, p), mac('sha1', p, s)
  ]
  try {
    out.push(crypto.pbkdf2Sync(p, s, 1000, 20, 'sha1').toString('hex'))
    out.push(crypto.pbkdf2Sync(p, s, 10000, 20, 'sha1').toString('hex'))
    out.push(crypto.pbkdf2Sync(p, s, 1000, 32, 'sha256').toString('hex'))
  } catch (e) { }
  return out
}

/** True when the password opens this account, upgrading a legacy digest. */
const verifyPass = (user, password) => {
  if (!user || !user.passHash) return false
  if (hashPass(password, user.salt) === user.passHash) return true
  if (legacyDigests(password, user.salt).indexOf(user.passHash) > -1) {
    user.salt = crypto.randomBytes(16).toString('hex')
    user.passHash = hashPass(password, user.salt)
    user.passUpgradedAt = Date.now()
    try { save() } catch (e) { }
    console.log('\u2713 legacy password upgraded for ' + user.username)
    return true
  }
  return false
}

const WORDS = ('abandon,ability,able,about,above,absent,absorb,abstract,absurd,abuse,access,accident,' +
  'account,accuse,achieve,acid,acoustic,acquire,across,action,actor,actress,actual,adapt,add,addict,' +
  'address,adjust,admit,adult,advance,advice,aerobic,affair,afford,afraid,again,age,agent,agree,ahead,' +
  'aim,air,airport,aisle,alarm,album,alcohol,alert,alien,all,alley,allow,almost,alone,alpha,already,' +
  'also,alter,always,amateur,amazing,among,amount,amused,analyst,anchor,ancient,anger,angle,angry,' +
  'animal,ankle,announce,annual,another,answer,antenna,antique,anxiety,any,apart,apology,appear,apple,' +
  'approve,april,arch,arctic,area,arena,argue,arm,armed,armor,army,around,arrange,arrest,arrive,arrow,' +
  'art,artist,artwork,ask,aspect,assault,asset,assist,assume,asthma,athlete,atom,attack,attend,' +
  'attitude,attract,auction,audit,august,aunt,author,auto,autumn,average,avocado,avoid,awake,aware,' +
  'away,awesome,awful,awkward,axis,baby,bachelor,bacon,badge,bag,balance,balcony,ball,bamboo,banana,' +
  'banner,bar,barely,bargain,barrel,base,basic,basket,battle,beach,bean,beauty,because,become,beef,' +
  'before,begin,behave,behind,believe,below,belt,bench,benefit,best,betray,better,between,beyond,' +
  'bicycle,bid,bike,bind,biology,bird,birth,bitter,black,blade,blame,blanket,blast,bleak,bless,blind,' +
  'blood,blossom,blouse,blue,blur,blush,board,boat,body,boil,bomb,bone,bonus,book,boost,border,boring,' +
  'borrow,boss,bottom,bounce,box,boy,bracket,brain,brand,brass,brave,bread,breeze,brick,bridge,brief,' +
  'bright,bring,brisk,broccoli,broken,bronze,broom,brother,brown,brush,bubble,buddy,budget,buffalo,' +
  'build,bulb,bulk,bullet,bundle,bunker,burden,burger,burst,bus,business,busy,butter,buyer,buzz').split(',')

function makePhrase (n) {
  const out = []
  for (let i = 0; i < (n || 12); i++) out.push(WORDS[crypto.randomBytes(2).readUInt16BE(0) % WORDS.length])
  return out.join(' ')
}
const normPhrase = (s) => String(s || '').toLowerCase().trim().replace(/[\s،,]+/g, ' ')
const hashPhrase = (phrase, salt) => crypto.scryptSync(normPhrase(phrase), salt, 32).toString('hex')

const loginFails = new Map()
function loginGuard (key) {
  const now = Date.now()
  const rec = loginFails.get(key) || { n: 0, until: 0 }
  const locked = rec.until > now
  return {
    locked,
    wait: locked ? Math.ceil((rec.until - now) / 1000) : 0,
    fail () {
      rec.n++
      if (rec.n >= 5) rec.until = now + Math.min(300000, 1000 * Math.pow(2, rec.n - 4))
      loginFails.set(key, rec)
    },
    reset () { loginFails.delete(key) }
  }
}

function uaLabel (ua) {
  ua = String(ua || '')
  const os = /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iOS/i.test(ua) ? 'iOS'
      : /Windows/i.test(ua) ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua) ? 'macOS'
          : /Linux/i.test(ua) ? 'Linux' : 'نامشخص'
  const br = /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
      : /Chrome\//i.test(ua) ? 'Chrome'
        : /Firefox\//i.test(ua) ? 'Firefox'
          : /Safari\//i.test(ua) ? 'Safari' : 'مرورگر'
  return br + ' — ' + os
}

function recordSession (user, req, how) {
  const sid = uid()
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.remoteAddress) || ''
  const entry = {
    sid,
    deviceId: String(req.headers['x-device-id'] || '') || sid,
    label: uaLabel(req.headers['user-agent']),
    ua: String(req.headers['user-agent'] || '').slice(0, 200),
    ip: ip.replace(/^::ffff:/, ''),
    how: how || 'ورود',
    createdAt: Date.now(),
    lastActive: Date.now()
  }
  if (!db.devices[user.id]) db.devices[user.id] = []
  db.devices[user.id] = db.devices[user.id].filter(d => d.deviceId !== entry.deviceId)
  db.devices[user.id].push(entry)
  if (db.devices[user.id].length > 30) db.devices[user.id] = db.devices[user.id].slice(-30)
  if (!Array.isArray(user.loginHistory)) user.loginHistory = []
  user.loginHistory.push({ at: entry.createdAt, label: entry.label, ip: entry.ip, how: entry.how })
  if (user.loginHistory.length > 50) user.loginHistory = user.loginHistory.slice(-50)
  return sid
}
const bearer = req => { const a = req.headers.authorization || ''; return a.startsWith('Bearer ') ? a.slice(7) : null }

const clients = new Map()
function sendEvent (res, ev) { try { res.write(`data: ${JSON.stringify(ev)}\n\n`) } catch {} }

const UPDATE_LOG_MAX = 400
const updateLog = new Map()   // userId -> { pts, items: [{ pts, ev }] }
const waiters = new Map()     // userId -> Set({ res, pts })

function logUpdate (userId, ev) {
  let log = updateLog.get(userId)
  if (!log) { log = { pts: 0, items: [] }; updateLog.set(userId, log) }
  log.pts++
  log.items.push({ pts: log.pts, ev })
  if (log.items.length > UPDATE_LOG_MAX) log.items.splice(0, log.items.length - UPDATE_LOG_MAX)
  const ws = waiters.get(userId)
  if (ws) {
    for (const w of [...ws]) {
      ws.delete(w)
      try { clearTimeout(w.timer) } catch {}
      try { w.deliver() } catch {}
    }
    if (!ws.size) waiters.delete(userId)
  }
  return log.pts
}
function eventAllowed (ev, userId, dev) {
  if(ev._deviceId && ev._deviceId!==dev)return false
  if(ev._secret && !dev)return false
  return true
}
function diffFor (userId, pts, req) {
  const log=updateLog.get(userId) || {pts:0,items:[]}
  const oldest=log.items.length?log.items[0].pts:log.pts+1
  if(pts<oldest-1 || pts>log.pts)return {pts:log.pts,tooLong:true,updates:[]}
  const dev=deviceOf(req)
  return {pts:log.pts,tooLong:false,updates:log.items.filter(i=>i.pts>pts && eventAllowed(i.ev,userId,dev)).map(i=>({pts:i.pts,t:i.ev.t,d:i.ev.d}))}
}
function pushToUser (userId, ev) {
  const chat=ev.d && ev.d.chatId ? db.chats.find(c=>c.id===ev.d.chatId) : null
  if(chat && chat.secret) {
    const state=secretStateOf(chat)
    if(state==='quarantined')return
    if(state==='pending' && !['chat.created','chat.updated'].includes(ev.t))return
    const target=secretDeviceOf(chat,userId)
    if(state==='active' && !target)return
    ev={...ev,_secret:true,_deviceId:target || null}
  }
  logUpdate(userId,ev)
  const set=clients.get(userId)
  if(set)for(const res of [...set]) {
    if(res._token && !checkToken(res._token)){try{res.end()}catch(_){};set.delete(res);continue}
    if(eventAllowed(ev,userId,res._deviceId))sendEvent(res,{t:ev.t,d:ev.d})
  }
}
function chatMembers (chat) { return chat.members === 'all' ? db.users.map(u => u.id) : chat.members }
function broadcastChat (chat, ev) { for (const id of chatMembers(chat)) pushToUser(id, ev) }
function broadcastAll (ev) { for (const [, set] of clients) for (const r of set) sendEvent(r, ev) }

/*
 * ============================================================
 *
 * ============================================================
 */
function serviceMsg (chat, authorId, kind, text, svc) {
  chat.lastSeq++
  const msg = {
    seq: chat.lastSeq,
    id: uid(),
    authorId: authorId,
    text: String(text || ''),
    service: kind,
    svc: Array.isArray(svc) ? svc : null,
    sentAt: Date.now()
  }
  ;(db.messages[chat.id] = db.messages[chat.id] || []).push(msg)
  save()
  broadcastChat(chat, { t: 'msg.new', d: { chatId: chat.id, message: withAuthor(msg, authorId) } })
  return msg
}

const SYS_ID = 'sysbot'
function systemUser () {
  let u = db.users.find(x => x.id === SYS_ID)
  if (!u) {
    u = {
      id: SYS_ID,
      name: 'سرویس پیام‌رسان',
      username: 'service',
      bio: 'اعلان‌های امنیتی و کد ورود',
      salt: crypto.randomBytes(8).toString('hex'),
      passHash: crypto.randomBytes(16).toString('hex'),
      createdAt: Date.now(), tokenVersion: 999999
    }
    db.users.push(u)
  }
  u.bot = true
  u.verifiedBot = true
  u.bio = '\u0627\u0639\u0644\u0627\u0646\u200c\u0647\u0627\u06cc \u0627\u0645\u0646\u06cc\u062a\u06cc\u060c \u06a9\u062f \u0648\u0631\u0648\u062f \u0648 \u062e\u0648\u0634\u200c\u0622\u0645\u062f\u06af\u0648\u06cc\u06cc'
  try {
    const svgPath = path.join(PUBLIC_DIR, 'sysbot.svg')
    if (!fs.existsSync(svgPath)) {
      fs.writeFileSync(svgPath,
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#2B7FD4"/><stop offset="1" stop-color="#1B6FC4"/></linearGradient></defs>' +
        '<rect width="120" height="120" rx="26" fill="url(#g)"/>' +
        '<rect x="32" y="40" width="56" height="44" rx="14" fill="none" stroke="#fff" stroke-width="6"/>' +
        '<circle cx="48" cy="62" r="5" fill="#fff"/><circle cx="72" cy="62" r="5" fill="#fff"/>' +
        '<path d="M60 28v12M44 84l-6 10M76 84l6 10" stroke="#fff" stroke-width="6" stroke-linecap="round"/>' +
        '<circle cx="60" cy="24" r="6" fill="#fff"/></svg>')
    }
    u.avatar = '/sysbot.svg'
  } catch (e) { }
  return u
}
/*
 * One-time back-fill. Sign-in notices written before structured payloads
 * existed are plain Persian sentences; parse the four labelled fields back
 * out so older history renders in the reader's language too. The original
 * text is left untouched as a fallback.
 */
function migrateServiceNotices () {
  const LBL = {
    'دستگاه': 'device',
    'روش': 'how',
    'نشانی': 'ip',
    'زمان': 'time'
  }
  let touched = 0
  try {
    for (const chatId of Object.keys(db.messages || {})) {
      for (const m of db.messages[chatId] || []) {
        if (!m || !m.notice || m.nx || typeof m.text !== 'string') continue
        if (m.text.indexOf('ورود تازه به حساب') !== 0) continue
        const nx = { kind: 'new_device', device: '', how: '', ip: '', at: m.sentAt || 0 }
        for (const line of m.text.split('\n')) {
          const cut = line.indexOf(':')
          if (cut < 1) continue
          const key = LBL[line.slice(0, cut).trim()]
          if (!key) continue
          const val = line.slice(cut + 1).trim()
          if (key === 'time') nx.timeText = val
          else nx[key] = val
        }
        m.nx = nx
        touched++
      }
    }
    if (touched) {
      save()
      console.log('[migrate] structured ' + touched + ' service notice(s)')
    }
  } catch (e) {}
}
migrateServiceNotices()

function systemChat (userId) {
  systemUser()
  let chat = db.chats.find(c => c.type === 'private' && Array.isArray(c.members) &&
    c.members.length === 2 && c.members.includes(SYS_ID) && c.members.includes(userId))
  if (!chat) {
    chat = { id: uid(), type: 'private', members: [SYS_ID, userId], lastSeq: 0, createdAt: Date.now(), system: true }
    db.chats.push(chat)
    pushToUser(userId, { t: 'chat.created', d: { chatId: chat.id } })
  }
  return chat
}
function sysNotify (userId, text, nx) {
  try {
    const chat = systemChat(userId)
    chat.lastSeq++
    const msg = { seq: chat.lastSeq, id: uid(), authorId: SYS_ID, text: String(text), sentAt: Date.now(), notice: true }
    if (nx && typeof nx === 'object') msg.nx = nx
    ;(db.messages[chat.id] = db.messages[chat.id] || []).push(msg)
    save()
    broadcastChat(chat, { t: 'msg.new', d: { chatId: chat.id, message: withAuthor(msg, SYS_ID) } })
    return chat
  } catch (e) { return null }
}
function notifyNewDevice (user, how) {
  try {
    const list = db.devices[user.id] || []
    const d = list[list.length - 1]
    if (!d) return
    const nx = {
      kind: 'new_device',
      device: d.label || '',
      how: how || d.how || '',
      ip: d.ip || '',
      at: d.createdAt || Date.now()
    }
    sysNotify(user.id,
      'ورود تازه به حساب شما\n\n' +
      'دستگاه: ' + (d.label || '-') + '\n' +
      'روش: ' + (how || d.how || '-') + '\n' +
      'نشانی: ' + (d.ip || '-') + '\n' +
      'زمان: ' + clock2(d.createdAt || Date.now()) + '\n\n' +
      'اگر خودتان بودید این پیام را نادیده بگیرید؛ ' +
      'در غیر این صورت از تنظیمات ، بخش دستگاه‌ها، ' +
      'نشست را ببندید و رمز را عوض کنید.', nx)
  } catch (e) {}
}
function clock2 (ts) {
  const d = new Date(ts)
  const two = n => (n < 10 ? '0' : '') + n
  return two(d.getHours()) + ':' + two(d.getMinutes())
}
function onlineUserIds () {
  const out = []
  for (const [id, set] of clients) if (set && set.size) out.push(id)
  return out
}

/* ---------- Helpers ---------- */
function readBody (req, limit) {
  const max = limit || 1e6
  return new Promise((resolve, reject) => {
    let buf = ''
    req.on('data', c => { buf += c; if (buf.length > max) { req.destroy(); reject(new Error('حجم زیاد')) } })
    req.on('end', () => { try { resolve(buf ? JSON.parse(buf) : {}) } catch { resolve({}) } })
    req.on('error', reject)
  })
}
function json (res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(obj))
}

const NETWORK_FILE = path.join(DATA_DIR, 'network.json')
const ROOT_NETWORK_FILE = path.join(ROOT, 'network.json')

function readNetworkFile () {
  for (const f of [NETWORK_FILE, ROOT_NETWORK_FILE]) {
    try {
      if (fs.existsSync(f)) {
        const parsed = JSON.parse(fs.readFileSync(f, 'utf8'))
        if (parsed && parsed.wanIp) return parsed
      }
    } catch (_) {}
  }
  return null
}

function writeNetworkFile (obj) {
  try {
    const data = JSON.stringify(obj, null, 2)
    try { fs.writeFileSync(NETWORK_FILE, data) } catch (_) {}
    try { fs.writeFileSync(ROOT_NETWORK_FILE, data) } catch (_) {}
  } catch (_) {}
}

function findPhysicalLanIp () {
  if (process.env.HOST_LAN_IP && !/^(127\.|0\.0\.0\.0)/.test(process.env.HOST_LAN_IP)) {
    return process.env.HOST_LAN_IP
  }
  try {
    const nets = require('os').networkInterfaces()
    for (const name of Object.keys(nets)) {
      if (/singbox|tun|tailscale|loopback|vethernet|docker/i.test(name)) continue
      for (const ni of nets[name] || []) {
        if (ni.family === 'IPv4' && !ni.internal && (ni.address.startsWith('192.168.') || ni.address.startsWith('172.20.') || ni.address.startsWith('10.'))) {
          return ni.address
        }
      }
    }
  } catch (_) {}
  return null
}

let cachedPublicIpData = null
let lastPublicIpFetch = 0

function getPublicIp (force = false) {
  return new Promise(resolve => {
    const fromFile = readNetworkFile()
    if (!force && fromFile && fromFile.wanIp && Date.now() - (fromFile.updatedAt || 0) < 180000) {
      cachedPublicIpData = {
        ip: fromFile.wanIp,
        country: fromFile.country || '',
        org: fromFile.org || '',
        isVpn: !!fromFile.isVpn,
        source: 'network.json'
      }
      return resolve(cachedPublicIpData)
    }

    if (!force && cachedPublicIpData && Date.now() - lastPublicIpFetch < 20000) {
      return resolve(cachedPublicIpData)
    }

    const physicalLan = findPhysicalLanIp()
    const options = { timeout: 3500 }
    if (physicalLan) {
      options.localAddress = physicalLan
    }

    const https = require('https')
    const http = require('http')

    const fetchJson = (url, isHttps = true) => new Promise(res => {
      const mod = isHttps ? https : http
      const req = mod.get(url, options, response => {
        let d = ''
        response.on('data', c => d += c)
        response.on('end', () => {
          try { res(JSON.parse(d)) } catch (_) { res(null) }
        })
      })
      req.on('error', () => res(null))
      req.on('timeout', () => { req.destroy(); res(null) })
    })

    const fetchText = (url, isHttps = true) => new Promise(res => {
      const mod = isHttps ? https : http
      const req = mod.get(url, options, response => {
        let d = ''
        response.on('data', c => d += c)
        response.on('end', () => {
          const ip = d.trim()
          if (/^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/.test(ip)) res(ip)
          else res(null)
        })
      })
      req.on('error', () => res(null))
      req.on('timeout', () => { req.destroy(); res(null) })
    })

    fetchJson('https://api.ipify.org?format=json').then(async ipifyRes => {
      let realIp = ipifyRes && ipifyRes.ip ? ipifyRes.ip : null
      if (!realIp) {
        realIp = await fetchText('http://icanhazip.com', false)
      }
      if (!realIp && fromFile && fromFile.wanIp) {
        realIp = fromFile.wanIp
      }

      if (realIp) {
        let geoInfo = null
        try {
          geoInfo = await fetchJson('http://ip-api.com/json/' + realIp, false)
        } catch (_) {}

        const countryCode = geoInfo && geoInfo.countryCode ? geoInfo.countryCode : (geoInfo && geoInfo.country === 'Iran' ? 'IR' : '')
        const org = geoInfo && (geoInfo.isp || geoInfo.org) ? (geoInfo.isp || geoInfo.org) : ''
        const isVpn = !!(countryCode && countryCode !== 'IR')

        if (fromFile && fromFile.wanIp && !fromFile.isVpn && isVpn) {
          cachedPublicIpData = {
            ip: fromFile.wanIp,
            country: fromFile.country || 'IR',
            org: fromFile.org || 'Direct Network',
            isVpn: false,
            source: 'network.json'
          }
          return resolve(cachedPublicIpData)
        }

        cachedPublicIpData = {
          ip: realIp,
          country: countryCode,
          org: org,
          isVpn,
          source: 'detected'
        }
        lastPublicIpFetch = Date.now()
        writeNetworkFile({
          lanIp: physicalLan || '',
          wanIp: realIp,
          country: countryCode,
          org: org,
          isVpn,
          updatedAt: Date.now()
        })
        return resolve(cachedPublicIpData)
      }

      resolve(fromFile || cachedPublicIpData || { ip: null, country: '', org: '', isVpn: false })
    }).catch(() => {
      resolve(fromFile || cachedPublicIpData || { ip: null, country: '', org: '', isVpn: false })
    })
  })
}

function testPortReachable (host, targetPort) {
  return new Promise(resolve => {
    if (!host || host === 'localhost' || host === '127.0.0.1' || /^192\.168\./.test(host) || /^172\./.test(host) || /^10\./.test(host)) {
      return resolve({ tested: false, open: false, error: 'local_ip_cannot_be_probed_from_wan' })
    }
    const https = require('https')
    const postData = JSON.stringify({ host, ports: [targetPort] })
    const req = https.request('https://portchecker.io/api/v1/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      timeout: 4500
    }, res => {
      let d = ''
      res.on('data', c => d += c)
      res.on('end', () => {
        try {
          const j = JSON.parse(d)
          if (j && Array.isArray(j.check) && j.check.length > 0) {
            return resolve({ tested: true, open: !!j.check[0].status, error: null })
          }
          resolve({ tested: false, open: false, error: 'probe_invalid_response' })
        } catch (e) {
          resolve({ tested: false, open: false, error: e.message })
        }
      })
    })
    req.on('error', err => resolve({ tested: false, open: null, probeFailed: true, error: err.code || err.message }))
    req.on('timeout', () => { req.destroy(); resolve({ tested: false, open: null, probeFailed: true, error: 'timeout' }) })
    req.write(postData)
    req.end()
  })
}
function clientIsOnline (id) { return clients.has(id) || (onlineTouch.get(id) || 0) > Date.now() - 45000 }
const onlineTouch = new Map()

function touchSeen (userId) {
  const u = db.users.find(x => x.id === userId)
  if (u) u.lastSeen = Date.now()
}

setInterval(() => {
  const now = Date.now()
  let changed = false
  for (const [id, ts] of onlineTouch) {
    if (now - ts > 45000) {
      onlineTouch.delete(id)
      if (clients.has(id)) continue
      const u = db.users.find(x => x.id === id)
      if (u) {
        u.lastSeen = ts
        changed = true
        broadcastAll({ t: 'presence', d: { userId: id, online: false, lastSeen: u.lastSeen } })
      }
    }
  }
  if (changed) save()
}, 20000).unref?.()

const DELETED_NAME = 'Deleted Account'
const GHOST_AVATAR = '/ghost.svg'

function publicUser (u, viewerId) {
  /* A deleted account keeps its identifier so old messages still resolve to
     somebody, but every personal detail is replaced by a tombstone. */
  if (u && u.deleted) {
    return {
      id: u.id,
      username: null,
      name: DELETED_NAME,
      avatar: GHOST_AVATAR,
      photos: [],
      bio: '',
      online: false,
      lastSeen: null,
      hideLastSeen: true,
      superAdmin: false,
      deleted: true
    }
  }
  const isSelf = viewerId && viewerId === u.id
  const canSeeLastSeen = isSelf || !viewerId || privacyAllows(u.id, viewerId, 'lastSeen')
  const canSeePhoto = isSelf || !viewerId || privacyAllows(u.id, viewerId, 'seePhoto')
  const canSeeBio = isSelf || !viewerId || privacyAllows(u.id, viewerId, 'seeBio')
  const rawPhotos = Array.isArray(u.photos) ? u.photos : []
  const photos = canSeePhoto ? rawPhotos : []
  const main = canSeePhoto ? (photos.length ? photos[0].url : (u.avatar || null)) : null
  const bio = canSeeBio ? (u.bio || '') : ''
  const lastSeen = canSeeLastSeen && !u.hideLastSeen ? (u.lastSeen || null) : null
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    avatar: main,
    photos: photos.map(ph => ({ id: ph.id, url: ph.url, at: ph.at || null })),
    bio,
    online: canSeeLastSeen ? clientIsOnline(u.id) : false,
    lastSeen,
    hideLastSeen: !canSeeLastSeen || !!u.hideLastSeen,
    superAdmin: !!u.superAdmin,
    badge: u.badge || null
  }
}

/* ------------------------------------------------------------------ *
 * Privacy rules
 * ------------------------------------------------------------------ */
const PRIVACY_KEYS = ['groupAdd', 'callsFrom', 'voiceMessages', 'forwardLink', 'seePhoto', 'seePhone', 'seeBio', 'seeStories', 'lastSeen']
const PRIVACY_DEFAULT = {
  groupAdd: 'everyone',
  callsFrom: 'everyone',
  voiceMessages: 'everyone',
  forwardLink: 'everyone',
  seePhoto: 'everyone',
  seePhone: 'contacts',
  seeBio: 'everyone',
  seeStories: 'contacts',
  lastSeen: 'everyone'
}

function privacyBag (u) {
  if (!u.privacy || typeof u.privacy !== 'object') u.privacy = {}
  return u.privacy
}

const PRIVACY_VALUES = ['everyone', 'contacts', 'close_friends', 'nobody']

function privacyRule (u, key) {
  const v = privacyBag(u)[key]
  return PRIVACY_VALUES.includes(v) ? v : (PRIVACY_DEFAULT[key] || 'everyone')
}

function setPrivacyRule (u, key, value) {
  const v = String(value || '')
  if (!PRIVACY_VALUES.includes(v)) return
  privacyBag(u)[key] = v
}

function privacyExcept (u, key) {
  const list = privacyBag(u)[key + 'Except']
  return Array.isArray(list) ? list : []
}

function setPrivacyExcept (u, key, list) {
  if (!Array.isArray(list)) return
  privacyBag(u)[key + 'Except'] = [...new Set(list.map(x => String(x || '').slice(0, 64)).filter(Boolean))].slice(0, 200)
}

function privacyView (u) {
  const out = {
    hideLastSeen: !!u.hideLastSeen,
    phoneDiscoverable: u.phoneDiscoverable !== false
  }
  const rules = {}
  for (const key of PRIVACY_KEYS) {
    const val = privacyRule(u, key)
    out[key] = val
    rules[key] = val
    out[key + 'Except'] = privacyExcept(u, key)
  }
  out.privacy = rules
  return out
}

function isContactOf (targetId, actorId) {
  if (targetId === actorId) return true
  const list = (db.contacts && db.contacts[targetId]) || []
  return list.includes(actorId)
}

function isCloseFriendOf (targetId, actorId) {
  if (targetId === actorId) return true
  const list = (db.closeFriends && db.closeFriends[targetId]) || []
  return list.includes(actorId)
}

/**
 * Whether `actorId` is inside the audience `targetId` chose for `key`.
 * The exception list always wins, in both directions.
 */
function privacyAllows (targetId, actorId, key) {
  const target = db.users.find(u => u.id === targetId)
  if (!target) return true
  if (target.id === actorId) return true
  const rule = privacyRule(target, key)
  const except = privacyExcept(target, key)
  const listed = except.includes(actorId)
  if (rule === 'nobody') return listed
  if (rule === 'contacts') return listed || isContactOf(targetId, actorId)
  if (rule === 'close_friends') return listed || isCloseFriendOf(targetId, actorId)
  return !listed
}

/** Group invitations also respect a plain block. */
function mayAddToChat (actorId, targetId) {
  if (actorId === targetId) return true
  if (isBlocked(targetId, actorId)) return false
  return privacyAllows(targetId, actorId, 'groupAdd')
}

function selfUser (u) {
  const pu = publicUser(u, u ? u.id : null)
  pu.phone = u.phone || ''
  pu.phoneCountry = u.phoneCountry || ''
  pu.phoneDiscoverable = u.phoneDiscoverable !== false
  /* An account created by an administrator carries a password the
     administrator knows, so the client is told to demand a new one at the
     first sign-in. Cleared by /api/password. */
  pu.mustChangePassword = !!u.mustChangePassword
  return pu
}

function aliasOf (viewerId, targetId) {
  const m = db.contactNames[viewerId]
  if (!m) return ''
  const v = m[targetId]
  return typeof v === 'string' ? v.trim() : ''
}

function dialogFor (user, chat) {
  const msgs = chat.secret && secretStateOf(chat)!=='active' ? [] : (db.messages[chat.id] || []).filter(m=>!m.burned && !(m.expiresAt && m.expiresAt<=Date.now()))
  const readSeq = (db.reads[chat.id] || {})[user.id] || 0
  let last = null
  for (let i = msgs.length - 1; i >= 0; i--) { if (!msgs[i].deleted) { last = msgs[i]; break } }
  let title = chat.title
  let peer = null
  if (chat.type === 'private') {
    const pid = chat.members.find(m => m !== user.id) || user.id
    const pu = db.users.find(u => u.id === pid)
    peer = pu ? publicUser(pu, user.id) : null
    title = pu ? pu.name : 'کاربر حذف‌شده'
    if (peer) {
      const al = aliasOf(user.id, peer.id)
      peer.alias = al
      peer.realName = pu ? pu.name : ''
      if (al) { peer.name = al; title = al }
      if (pu && pu.phone && pu.phoneDiscoverable !== false) peer.phone = pu.phone
    }
  }
  if (chat.type === 'saved') title = 'پیام‌های ذخیره‌شده'
  let unread = 0
  for (const m of msgs) if (m.seq > readSeq && !m.deleted && m.authorId !== user.id) unread++
  return {
    ...(chat.secret ? secretMeta(chat,user) : {}),
    id: chat.id,
    type: chat.type,
    title,
    peer,
    system: !!chat.system,
    unread,
    lastSeq: chat.lastSeq,
    readSeq,
    pinnedSeq: chat.pinnedSeq || null,
    pinned: chat.pinned || [],
    creatorId: chat.creatorId || null,
    admins: chat.admins || [],
    titles: chat.titles || {},
    isAdmin: !!user.superAdmin || isAdmin(chat, user.id),
    isCreator: isCreator(chat, user.id),
    myRights: adminRights(chat, user.id),
    myRestriction: restrictionOf(chat, user.id),
    rights: chat.rights || {},
    removedCount: (chat.removed || []).length,
    requestCount: (chat.requests || []).length,
    canSend: (!chat.secret || secretStateOf(chat)==='active') && canSend(chat, user.id),
    canPin: canPin(chat, user.id),
    username: chat.username || null,
    linkedChatId: chat.linkedChatId || (db.chats.find(c => c.type === 'group' && c.linkedChannelId === chat.id)?.id) || null,
    linkedChatTitle: (() => {
      const gid = chat.linkedChatId || (db.chats.find(c => c.type === 'group' && c.linkedChannelId === chat.id)?.id)
      return gid ? (db.chats.find(c => c.id === gid)?.title || null) : null
    })(),
    linkedChannelId: chat.linkedChannelId || null,
    secret: !!chat.secret,
    e2e: chat.secret && chat.type==='private' ? 'pair' : null,
    isPublic: !!chat.isPublic,
    about: chat.about || '',
    slowMode: chat.slowMode || 0,
    perms: chat.perms || null,
    blocked: chat.type === 'private' && peer ? isBlocked(user.id, peer.id) : false,
    /* Set when the other side blocked this account. The client uses it to
       take the composer away instead of letting a message fail on send. */
    blockedByPeer: chat.type === 'private' && peer ? isBlocked(peer.id, user.id) : false,
    /* Either direction means the conversation is closed for writing. */
    blockClosed: chat.type === 'private' && peer ? blockedEither(user.id, peer.id) : false,
    peerPresence: chat.type === 'private' && peer ? presenceFor(peer, user.id) : null,
    draft: chat.secret ? null : ((db.drafts[user.id] || {})[chat.id] || null),
    folderId: (((db.prefs[user.id] || {})[chat.id] || {}).folderId) || null,
    scheduledCount: ((db.scheduled[chat.id] || []).filter(s => s.authorId === user.id).length),
    avatar: chat.avatar || null,
    muted: !!(((db.prefs[user.id] || {})[chat.id] || {}).muted),
    pinnedChat: !!(((db.prefs[user.id] || {})[chat.id] || {}).pinned),
    archived: !!(((db.prefs[user.id] || {})[chat.id] || {}).archived),
    canSendVoice: chat.type !== 'private' || !peer ? true : privacyAllows(peer.id, user.id, 'voiceMessages'),
    memberCount: chat.members === 'all' ? db.users.length : chat.members.length,
    peerRead: chat.type === 'private' && peer ? ((db.reads[chat.id] || {})[peer.id] || 0) : null,
    onlineCount: chat.type === 'private' || chat.type === 'saved' ? null : chatMembers(chat).filter(id => clientIsOnline(id)).length,
    groupRead: chat.type === 'private' || chat.type === 'saved' ? null : (function () {
      const others = chatMembers(chat).filter(id => id !== user.id)
      if (!others.length) return 0
      const r = db.reads[chat.id] || {}
      let min = Infinity
      for (const id of others) min = Math.min(min, r[id] || 0)
      return min === Infinity ? 0 : min
    })(),
    readCount: chat.type === 'private' || chat.type === 'saved' ? null : Object.keys(db.reads[chat.id] || {}).filter(id => id !== user.id).length,
    last: last ? { text: last.text, media: last.media || null, authorId: last.authorId, authorName: authorName(last.authorId), sentAt: last.sentAt, seq: last.seq } : null,
    sortKey: last ? last.sentAt : chat.createdAt,
  }
}
function findChatOf (user, chatId) {
  const chat = db.chats.find(c => c.id === chatId)
  if (!chat) return null
  if (chat.members !== 'all' && !chat.members.includes(user.id)) {
    if (chat.type === 'channel' || chat.isPublic || chat.linkedChannelId || db.chats.some(c => c.type === 'channel' && c.linkedChatId === chat.id)) {
      if (!Array.isArray(chat.members)) chat.members = []
      chat.members.push(user.id)
      save()
      return chat
    }
    return null
  }
  requireSecretContent(chat,user.id)
  return chat
}
function authorName (id) { const u = db.users.find(x => x.id === id); return u ? u.name : '؟' }
function authorAvatar (id, viewerId) {
  const u = db.users.find(x => x.id === id)
  if (!u) return ''
  if (viewerId && viewerId !== id && !privacyAllows(id, viewerId, 'seePhoto')) return ''
  return u.avatar || ''
}

function isCreator (chat, userId) { return chat.creatorId === userId }
function isAdmin (chat, userId) { return isCreator(chat, userId) || (chat.admins || []).includes(userId) }

/* ------------------------------------------------------------------ *
 * Administration
 *
 * `chat.admins` stays a flat list of identifiers so that older clients
 * keep working, while `chat.rights` records what each administrator is
 * actually allowed to do. Someone promoted before this model existed
 * has no entry and inherits the classic set: everything except the two
 * rights that were never implicit, appointing other administrators and
 * posting anonymously.
 * ------------------------------------------------------------------ */
const ADMIN_RIGHTS = ['changeInfo', 'postMessages', 'editMessages', 'deleteMessages',
  'banUsers', 'inviteUsers', 'pinMessages', 'manageCall', 'addAdmins', 'anonymous']
/* Every right a plain member can hold. /api/restrict and the chat-wide
   defaults both rebuild their rows from this list, so a right that is not
   named here cannot be taken away -- which is exactly how the voice toggle
   used to be accepted and then silently dropped. */
const MEMBER_RIGHTS = ['sendMessages', 'sendMedia', 'sendVoice', 'sendStickers',
  'sendPolls', 'embedLinks', 'addMembers', 'pinMessages', 'changeInfo']
const LEGACY_ADMIN = (function () {
  const r = {}
  for (const k of ADMIN_RIGHTS) r[k] = true
  r.addAdmins = false
  r.anonymous = false
  return r
})()

/** Narrows an arbitrary object down to the known rights, dropping metadata. */
function rightSet (src, on) {
  const r = {}
  for (const k of ADMIN_RIGHTS) r[k] = src ? !!src[k] : !!on
  return r
}

/** The effective rights of an administrator, or null when they are not one. */
function adminRights (chat, userId) {
  if (isCreator(chat, userId)) {
    const r = rightSet(null, true)
    r.anonymous = !!(((chat.rights || {})[userId] || {}).anonymous)
    return r
  }
  if (!(chat.admins || []).includes(userId)) return null
  return rightSet((chat.rights || {})[userId] || LEGACY_ADMIN, false)
}

function may (chat, userId, right) {
  const who = db.users.find(x => x.id === userId)
  if (who && who.superAdmin) return true
  const r = adminRights(chat, userId)
  return !!(r && r[right])
}

/** An individual restriction, forgotten automatically once it expires. */
function restrictionOf (chat, userId) {
  const r = (chat.restricted || {})[userId]
  if (!r) return null
  if (r.until && r.until < Date.now()) {
    delete chat.restricted[userId]
    save()
    return null
  }
  return r
}

/** A member may act unless their own restriction or the chat default forbids it. */
function memberMay (chat, userId, right) {
  if (isAdmin(chat, userId)) return true
  const own = restrictionOf(chat, userId)
  if (own && own[right] === false) return false
  if (chat.perms && chat.perms[right] === false) return false
  return true
}

function removedList (chat) {
  if (!Array.isArray(chat.removed)) chat.removed = []
  return chat.removed
}

function requestList (chat) {
  if (!Array.isArray(chat.requests)) chat.requests = []
  return chat.requests
}

/** Appends to the moderation history shown under Recent actions. */
function logAction (chat, byId, kind, meta) {
  if (!Array.isArray(chat.actions)) chat.actions = []
  chat.actions.push({ id: uid(), at: Date.now(), by: byId, kind, meta: meta || null })
  if (chat.actions.length > 600) chat.actions = chat.actions.slice(-600)
}

function linkList (chat) {
  if (!Array.isArray(chat.links)) chat.links = []
  return chat.links
}

function linkUsable (l) {
  if (!l || l.revoked) return false
  if (l.expires && l.expires < Date.now()) return false
  if (l.limit && (l.used || 0) >= l.limit) return false
  return true
}

function linkView (chat, l) {
  const by = db.users.find(u => u.id === l.by)
  return {
    code: l.code,
    name: l.name || '',
    by: l.by,
    byName: by ? by.name : '',
    at: l.at,
    limit: l.limit || 0,
    used: l.used || 0,
    expires: l.expires || 0,
    approval: !!l.approval,
    revoked: !!l.revoked,
    usable: linkUsable(l),
    primary: chat.invite === l.code,
    link: '/join/' + l.code
  }
}

function newLink (chat, byId, opts) {
  const o = opts || {}
  const l = {
    code: crypto.randomBytes(9).toString('base64url'),
    by: byId,
    at: Date.now(),
    name: String(o.name || '').slice(0, 32),
    limit: Math.max(0, Math.min(100000, Number(o.limit) || 0)),
    expires: Number(o.expires) > 0 ? Number(o.expires) : 0,
    approval: !!o.approval,
    used: 0,
    revoked: false
  }
  linkList(chat).push(l)
  return l
}
function canSend (chat, userId) {
  if((db.users.find(u=>u.id===userId) || {}).superAdmin)return true
  if ((chat.banned || []).includes(userId)) return false
  if (chat.type === 'channel') return isCreator(chat, userId) || may(chat, userId, 'postMessages')
  if (chat.type === 'group') return memberMay(chat, userId, 'sendMessages')
  return true
}
/**
 * Which kind of attachment a member may post. Voice notes and video notes
 * follow the media right, stickers and animations follow their own, and a
 * poll is a poll. Channels fall back to the posting right.
 */
const MEDIA_DENIED = {
  image: 'اجازهٔ ارسال عکس را ندارید',
  video: 'اجازهٔ ارسال فیلم را ندارید',
  file: 'اجازهٔ ارسال فایل را ندارید',
  audio: 'اجازهٔ ارسال آهنگ را ندارید',
  voice: 'اجازهٔ ارسال پیام صوتی را ندارید',
  videonote: 'اجازهٔ ارسال پیام ویدیویی را ندارید',
  sticker: 'اجازهٔ ارسال استیکر را ندارید',
  gif: 'اجازهٔ ارسال گیف را ندارید'
}

const MEDIA_RIGHT = {
  image: 'sendMedia',
  video: 'sendMedia',
  file: 'sendMedia',
  audio: 'sendMedia',
  voice: 'sendVoice',
  videonote: 'sendVoice',
  sticker: 'sendStickers',
  gif: 'sendStickers'
}

function canSendKind (chat, userId, kind) {
  if (chat.type === 'private' || chat.type === 'saved') return true
  if (chat.type === 'channel') return canSend(chat, userId)
  /* Losing the right to write removes every attachment along with it. */
  if (!memberMay(chat, userId, 'sendMessages')) return false
  const right = MEDIA_RIGHT[kind] || 'sendMedia'
  if (right === 'sendVoice') {
    /* Chats stored before sendVoice existed have no value for it; those fall
       back to the media right rather than blocking anybody outright. */
    const own = restrictionOf(chat, userId)
    const chatPerm = chat.perms || {}
    if (own && own.sendVoice === undefined && own.sendMedia === false) return false
    if (own === null && chatPerm.sendVoice === undefined && chatPerm.sendMedia === false) return false
  }
  return memberMay(chat, userId, right)
}

/* Can this person moderate the chat at all? A workspace superadmin always
   can, the creator always can, and an administrator can when the named right
   was granted. Every group endpoint routes through this so the browser UI and
   the server can never disagree again. */
function canModerate (chat, userId, right) {
  const u = db.users.find(x => x.id === userId)
  if (u && u.superAdmin) return true
  if (isCreator(chat, userId)) return true
  return may(chat, userId, right)
}

/* Who may delete somebody else's message. Superadmins can clear anything,
   including a public channel they never posted in; the creator and any
   administrator holding deleteMessages can clear their own chat. */
function canDeleteAny (chat, userId) {
  return canModerate(chat, userId, 'deleteMessages')
}

function canPin (chat, userId) {
  if (chat.type === 'private' || chat.type === 'saved') return true
  const pu = db.users.find(x => x.id === userId)
  if (pu && pu.superAdmin) return true
  if (isAdmin(chat, userId)) return isCreator(chat, userId) || may(chat, userId, 'pinMessages')
  return memberMay(chat, userId, 'pinMessages') && !!(chat.perms && chat.perms.pinMessages)
}
function canChangeInfo (chat, userId) {
  if((db.users.find(u=>u.id===userId) || {}).superAdmin)return true
  if (isAdmin(chat, userId)) return isCreator(chat, userId) || may(chat, userId, 'changeInfo')
  return memberMay(chat, userId, 'changeInfo') && !!(chat.perms && chat.perms.changeInfo)
}
function canInvite (chat, userId) {
  if((db.users.find(u=>u.id===userId) || {}).superAdmin)return true
  if (isAdmin(chat, userId)) return isCreator(chat, userId) || may(chat, userId, 'inviteUsers')
  return memberMay(chat, userId, 'addMembers') && !!(chat.perms && chat.perms.addMembers)
}
function isBlocked (byId, whoId) { return (db.blocked[byId] || []).includes(whoId) }

/* Either direction seals the conversation: the one who blocked should not
   keep a live chat either, and neither side may read the other's presence. */
function blockedEither (aId, bId) {
  return isBlocked(aId, bId) || isBlocked(bId, aId)
}

/* Presence a viewer is allowed to see. Blocking hides it outright, which is
   what "they should not even see my last seen" means. */
function presenceFor (target, viewerId) {
  if (!target) return { online: false, lastSeen: null }
  if (viewerId && target.id !== viewerId && blockedEither(target.id, viewerId)) {
    return { online: false, lastSeen: null }
  }
  return {
    online: clientIsOnline(target.id),
    lastSeen: target.hideLastSeen ? null : (target.lastSeen || null)
  }
}
function slowModeLeft (chat, userId) {
  if (!chat.slowMode || isAdmin(chat, userId) || (db.users.find(u=>u.id===userId) || {}).superAdmin) return 0
  const sent=(chat.lastSentBy || {})[userId] || 0
  if(sent && sent+chat.slowMode*1000>Date.now())return Math.ceil((sent+chat.slowMode*1000-Date.now())/1000)
  const msgs = db.messages[chat.id] || []
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].authorId === userId) {
      const left = chat.slowMode * 1000 - (Date.now() - msgs[i].sentAt)
      return left > 0 ? Math.ceil(left / 1000) : 0
    }
  }
  return 0
}
function chatByUsername (name) {
  const n = String(name || '').toLowerCase().replace(/^@/, '')
  return db.chats.find(c => (c.username || '').toLowerCase() === n) || null
}
function inviteOf (chat) {
  if (!chat.invite) { chat.invite = crypto.randomBytes(9).toString('base64url'); save() }
  return chat.invite
}
function validPoll (poll) {
  if (!poll || typeof poll !== 'object') return null
  const question = String(poll.question || '').trim().slice(0, 255)
  const options = (Array.isArray(poll.options) ? poll.options : [])
    .map(o => String(o || '').trim().slice(0, 100)).filter(Boolean).slice(0, 10)
  if (!question || options.length < 2) return null
  return {
    question,
    options,
    multiple: !!poll.multiple,
    quizAnswer: Number.isInteger(poll.quizAnswer) && poll.quizAnswer >= 0 && poll.quizAnswer < options.length ? poll.quizAnswer : undefined,
    explanation: String(poll.explanation || '').trim().slice(0, 200) || undefined,
    anonymous: poll.anonymous === false ? false : true,
    closed: false,
    votes: {}, // userId -> [optionIndex]
  }
}
function pollView (poll, userId) {
  if (!poll) return undefined
  const counts = poll.options.map(() => 0)
  let total = 0
  for (const uidKey of Object.keys(poll.votes || {})) {
    for (const i of poll.votes[uidKey]) if (counts[i] !== undefined) { counts[i]++; total++ }
  }
  return {
    question: poll.question, options: poll.options, multiple: poll.multiple, quiz: poll.quizAnswer !== undefined,
    quizAnswer: poll.closed || (poll.votes || {})[userId] ? poll.quizAnswer : undefined,
    explanation: poll.closed || (poll.votes || {})[userId] ? poll.explanation : undefined,
    anonymous: poll.anonymous, closed: poll.closed, counts, total,
    voters: poll.anonymous ? undefined : Object.keys(poll.votes || {}).slice(0, 50).map(id => ({ id, name: authorName(id), choices: poll.votes[id] })),
    my: (poll.votes || {})[userId] || null,
  }
}
function markReadAt (chatId, userId, at) {
  const m = (db.readAt[chatId] = db.readAt[chatId] || {})
  const t = Number(at) || Date.now()
  if (!m[userId] || t > m[userId]) m[userId] = t
}

function withAuthor (m, userId) {
  const authorUser = db.users.find(x => x.id === m.authorId)
  const out = {
    ...m,
    authorName: authorName(m.authorId),
    authorAvatar: authorAvatar(m.authorId, userId),
    authorBadge: (authorUser && authorUser.badge) || null
  }
  if (m.poll) out.poll = pollView(m.poll, userId)
  if (m.viewedBy) { out.views = m.viewedBy.length; delete out.viewedBy }
  if (m.commentCount !== undefined) out.commentCount = m.commentCount
  if (m.threadPostSeq !== undefined) out.threadPostSeq = m.threadPostSeq
  if (m.channelPostSeq !== undefined) out.channelPostSeq = m.channelPostSeq
  if (m.discussionChatId !== undefined) out.discussionChatId = m.discussionChatId
  if (m.effect !== undefined) out.effect = m.effect
  if (m.stickers !== undefined) out.stickers = m.stickers
  if (m.fwdFrom) {
    const canLink = !m.fwdFrom.userId || privacyAllows(m.fwdFrom.userId, userId, 'forwardLink')
    const canPhoto = !m.fwdFrom.userId || privacyAllows(m.fwdFrom.userId, userId, 'seePhoto')
    out.fwdFrom = {
      ...m.fwdFrom,
      userId: canLink ? m.fwdFrom.userId : null,
      avatar: canPhoto ? m.fwdFrom.avatar : null
    }
  }
  return out
}
function visibleFor (m, userId) { return !(m.hiddenFor || []).includes(userId) }

/* BACKEND_14024: explicit, session-bound two-device secret conversations. */
function deviceOf (req) {
  req = req || REQUEST_CONTEXT.getStore()
  if (!req) return ''
  try {
    const u = new URL(req.url, 'http://localhost')
    const token = bearer(req) || u.searchParams.get('token')
    const user = checkToken(token)
    if (!user) return ''
    const pay = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString())
    const sid = pay.s
    const row = (db.devices[user.id] || []).find(d => sid && d.sid === sid)
    const supplied = String(req.headers['x-device-id'] || u.searchParams.get('deviceId') || '')
    return row && row.deviceId === supplied && /^[A-Za-z0-9._:-]{1,128}$/.test(supplied) ? supplied : ''
  } catch (_) { return '' }
}
function secretDeviceOf (chat, userId) { return String((chat.devices || {})[userId] || '') }
function secretStateOf (chat) {
  if (!chat.secret) return null
  if (chat.secretVersion !== 2 || chat.type !== 'private' || !Array.isArray(chat.members) || chat.members.length !== 2) return 'quarantined'
  if (chat.secretState === 'active' && chat.members.every(id => secretDeviceOf(chat, id) && (chat.deviceBundles || {})[id])) return 'active'
  return chat.secretState === 'pending' ? 'pending' : 'quarantined'
}
function secretVisible (chat, userId, dev) {
  if (!chat.secret) return true
  if (!dev || !Array.isArray(chat.members) || !chat.members.includes(userId)) return false
  const state = secretStateOf(chat), bound = secretDeviceOf(chat, userId)
  if (state === 'active') return bound === dev
  if (state === 'pending') return userId === chat.secretInitiatorId ? bound === dev : true
  return !bound || bound === dev // metadata only; never claim a legacy chat
}
function secretError (code, status) { const e = new Error(code); e.apiCode = code; e.status = status; throw e }
function requireSecretContent (chat, userId, req) {
  if (!chat.secret) return
  if (!secretVisible(chat, userId, deviceOf(req))) secretError('CHAT_NOT_FOUND', 404)
  const state = secretStateOf(chat)
  if (state !== 'active') secretError(state === 'pending' ? 'SECRET_PENDING' : 'SECRET_QUARANTINED', 409)
}
function currentBundle (userId, dev) { return (((db.deviceKeys || {})[userId] || {})[dev]) || null }
function secretMeta (chat, user) {
  const state = secretStateOf(chat)
  return { secretState: state, secretPending: state === 'pending', secretInitiatorId: chat.secretInitiatorId || null,
    secretCanAccept: state === 'pending' && chat.secretInitiatorId !== user.id,
    secretDeviceId: secretDeviceOf(chat,user.id) || null,
    secretPeerDeviceId: state === 'active' ? secretDeviceOf(chat,chat.members.find(id=>id!==user.id)) : null }
}
function purgeReplay (chatId, seqs) {
  for (const log of updateLog.values()) log.items = log.items.filter(i => {
    const d=i.ev.d || {}; if (d.chatId !== chatId) return true
    if (!seqs) return false
    return !seqs.includes(Number(d.seq || (d.message && d.message.seq))) && !(d.seqs || []).some(x=>seqs.includes(x))
  })
}
function revokeSecret (chat, reason) {
  const ids = [...chat.members]
  purgeReplay(chat.id)
  for (const m of db.messages[chat.id] || []) if(m.media) burnMediaFile(m.media)
  db.chats = db.chats.filter(c=>c.id!==chat.id)
  for (const key of ['messages','reads','readAt','scheduled']) if(db[key]) delete db[key][chat.id]
  for (const id of ids) {
    for (const key of ['drafts','prefs']) if(db[key] && db[key][id]) delete db[key][id][chat.id]
    if(db.hidden[id]) db.hidden[id]=db.hidden[id].filter(x=>x!==chat.id)
    db.mentions[id]=(db.mentions[id] || []).filter(x=>x.chatId!==chat.id)
  }
  db.calls=(db.calls || []).filter(c=>c.chatId!==chat.id)
  for(const [k,c] of CALLS) if(c.chatId===chat.id) CALLS.delete(k)
  save()
  for(const id of ids) pushToUser(id,{t:'chat.left',d:{chatId:chat.id,secret:true,forBoth:true,reason:reason || 'revoked'}})
}
function revokeDeviceSecrets (userId, devices) {
  for(const c of [...db.chats]) if(c.secret && Array.isArray(c.members) && c.members.includes(userId) &&
    (!devices || devices.includes(secretDeviceOf(c,userId)))) revokeSecret(c,'device-revoked')
}
function secretEnvelope (text, media, poll, fwd) {
  if(!/^E2E1:[A-Za-z0-9+/=_-]+$/.test(String(text || '')) || poll || fwd) return false
  if(!media) return true
  // The only allowed outer attachment is opaque client-encrypted ciphertext.
  return media.kind==='file' && media.name==='sec.bin' && /^\/uploads\/[A-Za-z0-9._-]+$/.test(String(media.url || '')) &&
    Object.keys(media).every(k=>['url','kind','name','size','once','ttl'].includes(k))
}
function backendSecretRoutes (user, req, res, p, url, body) {
  const dev=deviceOf(req)
  const route=/^\/api\/chats\/([^/]+)\/secret\/(accept|revoke)$/.exec(p)
  if(route && req.method==='POST') {
    if(!dev) secretError('DEVICE_SESSION_REQUIRED',409)
    const chat=db.chats.find(c=>c.id===route[1] && c.secret && Array.isArray(c.members) && c.members.includes(user.id))
    if(!chat) secretError('CHAT_NOT_FOUND',404)
    if(route[2]==='revoke') { revokeSecret(chat); json(res,200,{ok:true,forBoth:true}); return true }
    const state=secretStateOf(chat)
    if(state==='quarantined') secretError('SECRET_QUARANTINED',409)
    if(state==='active') {
      if(secretDeviceOf(chat,user.id)!==dev) secretError('SECRET_ALREADY_ACCEPTED',409)
      json(res,200,dialogFor(user,chat));return true
    }
    if(chat.secretInitiatorId===user.id) secretError('PEER_ACCEPTANCE_REQUIRED',403)
    const bundle=currentBundle(user.id,dev)
    if(!bundle) secretError('DEVICE_KEYS_REQUIRED',409)
    chat.devices[user.id]=dev
    chat.deviceBundles[user.id]=JSON.parse(JSON.stringify(bundle))
    chat.secretState='active';chat.secretAcceptedAt=Date.now()
    save();broadcastChat(chat,{t:'chat.updated',d:{chatId:chat.id,secretState:'active'}})
    json(res,200,dialogFor(user,chat));return true
  }
  if(p==='/api/leave' && req.method==='POST') {
    const chat=db.chats.find(c=>c.id===body.chatId && c.secret && Array.isArray(c.members) && c.members.includes(user.id))
    if(chat) { if(!dev)secretError('DEVICE_SESSION_REQUIRED',409);revokeSecret(chat);json(res,200,{ok:true,forBoth:true});return true }
  }
  if(p==='/api/chats' && req.method==='POST' && body.secret) {
    if(!dev) secretError('DEVICE_SESSION_REQUIRED',409)
    const key=String(body.peerId || body.userId || body.username || '').replace(/^@/,'')
    const peer=db.users.find(u=>u.id===key || u.username===key)
    if(!peer || peer.deleted || peer.id===user.id) secretError('PEER_NOT_FOUND',404)
    if(blockedEither(user.id,peer.id))secretError('BLOCKED',403)
    const bundle=currentBundle(user.id,dev)
    if(!bundle)secretError('DEVICE_KEYS_REQUIRED',409)
    let chat=db.chats.find(c=>c.secret && c.type==='private' && c.members.includes(peer.id) && c.members.includes(user.id) &&
      ['pending','active'].includes(secretStateOf(c)) && secretDeviceOf(c,user.id)===dev)
    if(!chat) {
      chat={id:uid(),type:'private',members:[user.id,peer.id],secret:true,secretVersion:2,secretState:'pending',secretInitiatorId:user.id,
        devices:{[user.id]:dev},deviceBundles:{[user.id]:JSON.parse(JSON.stringify(bundle))},lastSeq:0,createdAt:Date.now()}
      db.chats.push(chat);db.messages[chat.id]=[];save()
      broadcastChat(chat,{t:'chat.created',d:{chatId:chat.id,secretState:'pending'}})
    }
    json(res,200,dialogFor(user,chat));return true
  }
  if(p==='/api/groups' && req.method==='POST' && body.secret)secretError('SECRET_PRIVATE_ONLY',400)
  if(p==='/api/keys') {
    if(!dev)secretError('DEVICE_SESSION_REQUIRED',409)
    db.deviceKeys=db.deviceKeys || {};db.deviceKeys[user.id]=db.deviceKeys[user.id] || {}
    if(req.method==='POST') {
      const good=(v,max)=>typeof v==='string' && v.length>0 && v.length<=max && /^[A-Za-z0-9+/=_-]+$/.test(v)
      if(!good(body.ik,256)||!good(body.spk,256)||!good(body.sig,512))secretError('INVALID_KEYS',400)
      const prev=currentBundle(user.id,dev),rotated=prev && (prev.ik!==body.ik || prev.spk!==body.spk)
      const otp=(Array.isArray(body.otp)?body.otp:[]).filter(k=>good(k,256)).slice(0,100)
      db.deviceKeys[user.id][dev]={ik:body.ik,spk:body.spk,sig:body.sig,otp,deviceId:dev,at:Date.now(),gen:(prev && prev.gen || 0)+(rotated?1:0)}
      if(rotated)revokeDeviceSecrets(user.id,[dev])
      save();json(res,200,{ok:true,otp:otp.length,gen:db.deviceKeys[user.id][dev].gen});return true
    }
    const cid=url.searchParams.get('chatId'), chat=cid?findChatOf(user,cid):null
    if(cid && !chat)secretError('CHAT_NOT_FOUND',404)
    const out={},wanted=String(url.searchParams.get('ids') || '').split(',').slice(0,50)
    for(const id of wanted) {
      const k=chat && chat.secret ? (chat.deviceBundles || {})[id] : id===user.id ? currentBundle(user.id,dev) : null
      if(!k)continue
      out[id]={ik:k.ik,spk:k.spk,sig:k.sig,gen:k.gen || 0,at:k.at,deviceId:k.deviceId,otp:id===user.id?null:(k.otp || []).shift() || null}
    }
    save();const mine=currentBundle(user.id,dev)
    json(res,200,{keys:out,mine:!!mine,otpLeft:mine?(mine.otp || []).length:0});return true
  }
  return false
}

/* ---------- one-time media ---------- */

/* Removes the stored file as well as the row, so a burned photo leaves nothing
   behind in the database, on disk, or in a later export. */
function burnMediaFile (media) {
  if (!media) return
  for (const u of [media.url,media.thumb,media.poster]) {
    try {
      const pathName=new URL(String(u||''),'http://local.invalid').pathname
      if (!/^\/uploads\/[^/]+$/.test(pathName)) continue
      const name=decodeURIComponent(pathName.slice(9))
      if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) continue
      db.timedFiles[name]=true
      const f=path.join(UPLOAD_DIR,name)
      if(fs.existsSync(f))fs.unlinkSync(f)
    } catch(e){ console.error('Media cleanup failed:',e.message) }
  }
}
function consumeTimedMessage(chat,msg,by) {
  if(!msg || (!msg.burned && !(msg.media && msg.media.once) && !msg.expiresAt))return false
  if(msg.media)burnMediaFile(msg.media)
  db.messages[chat.id]=(db.messages[chat.id] || []).filter(m=>m.seq!==msg.seq)
  chat.pinned=(chat.pinned || []).filter(seq=>seq!==msg.seq)
  chat.pinnedSeq=chat.pinned.length?chat.pinned[chat.pinned.length-1]:null
  db.reports=(db.reports || []).filter(r=>!(r.chatId===chat.id && r.seq===msg.seq))
  for(const id of Object.keys(db.mentions || {}))db.mentions[id]=db.mentions[id].filter(m=>!(m.chatId===chat.id && m.seq===msg.seq))
  for(const m of db.messages[chat.id])if(m.replyTo===msg.seq)delete m.replyTo
  purgeReplay(chat.id,[msg.seq])
  save()
  broadcastChat(chat,{t:'msg.removed',d:{chatId:chat.id,seq:msg.seq,seqs:[msg.seq],by,reason:'expired',hard:true}})
  return true
}
function sweepTimedMessages () {
  const now=Date.now()
  for(const chat of db.chats)for(const m of [...(db.messages[chat.id] || [])]) {
    if(m.burned || (m.expiresAt && m.expiresAt<=now))consumeTimedMessage(chat,m,m.openedBy)
  }
}
setInterval(sweepTimedMessages,1000).unref()

/* ---------- call log ---------- */

/* Calls in progress are tracked in memory and only the finished result is
   written down, which keeps the signalling relay stateless-looking while still
   producing a history that can show who called, when, and for how long. */
const CALLS = new Map()
setInterval(()=>{for(const [key,c] of CALLS){if(!c.answeredAt && c.startedAt<Date.now()-90000){CALLS.delete(key);callLogPush({id:uid(),kind:'private',callId:c.callId,chatId:c.chatId,fromId:c.fromId,members:c.members,video:c.video,at:c.startedAt,endedAt:c.startedAt+90000,duration:0,status:'missed'})}}},1000).unref()

function callLogPush (entry) {
  entry.endedAt=entry.endedAt || Date.now()
  const list = (db.calls = Array.isArray(db.calls) ? db.calls : [])
  list.push(entry)
  if (list.length > 4000) list.splice(0, list.length - 4000)
  save()
  for (const id of entry.members || []) pushToUser(id, { t: 'call.logged', d: { id: entry.id,chatId:entry.chatId } })
}

function callLogSignal (chat, user, kind, body) {
  const callId = String(body.callId || '') || chat.id
  const key = chat.id + ':' + callId
  let rec = CALLS.get(key)
  if (kind === 'offer' || kind === 'ring') {
    if (!rec) {
      CALLS.set(key, {
        callId,
        chatId: chat.id,
        video: !!body.video,
        fromId: user.id,
        members: (chat.members || []).slice(),
        startedAt: Date.now(),
        answeredAt: 0
      })
    }
    return
  }
  if (!rec) return
  if (kind === 'answer') {
    if(rec.fromId===user.id)return
    if (!rec.answeredAt) rec.answeredAt = Date.now()
    return
  }
  if (kind !== 'end' && kind !== 'busy') return
  CALLS.delete(key)
  callLogPush({
    id: uid(),
    kind: 'private',
    callId: rec.callId,
    chatId: rec.chatId,
    video: !!rec.video,
    fromId: rec.fromId,
    members: rec.members,
    at: rec.startedAt,
    duration: rec.answeredAt ? Math.max(0, Math.round((Date.now() - rec.answeredAt) / 1000)) : 0,
    status: rec.answeredAt ? 'answered' : (kind === 'busy' ? 'declined' : 'missed')
  })
}

function gcallLog (chat, room, byId) {
  if (!room || room.logged) return
  room.logged = true
  const started = room.startedAt || Date.now()
  callLogPush({
    id: uid(),
    kind: 'group',
    callId: room.callId,
    chatId: chat.id,
    video: !!room.video,
    fromId: room.startedBy || byId || '',
    members: chatMembers(chat),
    at: started,
    duration: Math.max(0, Math.round((Date.now() - started) / 1000)),
    status: 'answered',
    participants: room.peak || (room.parts ? room.parts.size : 0)
  })
}

function callLogFor (user, limit) {
  const list = Array.isArray(db.calls) ? db.calls : []
  const out = []
  for (let i = list.length - 1; i >= 0 && out.length < limit; i--) {
    const c = list[i]
    if (!c || !Array.isArray(c.members) || !c.members.includes(user.id)) continue
    if((c.endedAt || c.at || 0)<=((db.callClearAt || {})[user.id] || 0))continue
    const peerId = c.kind === 'group' ? '' : (c.members.find(x => x !== user.id) || '')
    const peer = peerId ? db.users.find(u => u.id === peerId) : null
    const chat = db.chats.find(x => x.id === c.chatId)
    if(chat && chat.secret && !secretVisible(chat,user.id,deviceOf()))continue
    const missed=c.status==='missed' && c.fromId!==user.id
    out.push({
      missed,unread:missed && (c.endedAt || c.at || 0)>((db.callReadAt || {})[user.id] || 0),endedAt:c.endedAt || c.at || 0,
      id: c.id,
      kind: c.kind || 'private',
      chatId: c.chatId,
      title: c.kind === 'group' ? ((chat && chat.title) || '') : (peer ? (peer.name || peer.username || '') : ''),
      peer: peer ? publicUser(peer) : null,
      video: !!c.video,
      outgoing: c.fromId === user.id,
      status: c.status || 'answered',
      at: c.at || 0,
      duration: c.duration || 0,
      participants: c.participants || 0
    })
  }
  return out
}

function validMedia (media) {
  if (!media || typeof media !== 'object') return null
  const url = String(media.url || '')
  if (!/^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,16})?$/i.test(url)) return null
  const kind = ['image', 'video', 'audio', 'voice', 'file', 'sticker', 'gif', 'videonote'].includes(media.kind) ? media.kind : 'file'
  return {
    url,
    kind,
    name: String(media.name || 'file').slice(0, 120),
    size: Math.max(0, Number(media.size) || 0),
    duration: media.duration ? Math.min(3600, Number(media.duration) || 0) : undefined,
    emoji: kind === 'sticker' && media.emoji ? String(media.emoji).slice(0, 8) : undefined,
    packId: kind === 'sticker' && media.packId ? String(media.packId).slice(0, 64) : undefined,
    blur: media.blur && String(media.blur).slice(0, 5) === 'data:' ? String(media.blur).slice(0, 4000) : undefined,
    width: media.width ? Math.min(8192, Number(media.width) || 0) : undefined,
    height: media.height ? Math.min(8192, Number(media.height) || 0) : undefined,
    spoiler: media.spoiler ? true : undefined,
    /* A one-time item is destroyed as soon as the recipient has opened it, so
       no copy survives in the database or on disk. */
    once: media.once ? true : undefined,
    ttl: media.ttl ? Math.min(60, Math.max(1, Number(media.ttl) || 0)) : undefined,
  }
}

function deliverScheduled (item) {
  const chat = db.chats.find(c => c.id === item.chatId)
  if (!chat) return
  const sender=db.users.find(u=>u.id===item.authorId)
  if(!sender||sender.deleted||chat.secret||!chatMembers(chat).includes(item.authorId)||!canSend(chat,item.authorId))return
  if(item.poll&&!memberMay(chat,item.authorId,'sendPolls'))return
  if(/(?:https?:\/\/|www\.)/i.test(item.text || '') && !memberMay(chat,item.authorId,'embedLinks'))return
  const slow=slowModeLeft(chat,item.authorId)
  if(slow){item.at=Date.now()+slow*1000;(db.scheduled[chat.id]=db.scheduled[chat.id] || []).push(item);save();return}
  chat.lastSentBy=chat.lastSentBy || {};chat.lastSentBy[item.authorId]=Date.now()
  if(chat.type==='private'){
    const other=chat.members.find(x=>x!==item.authorId)
    if(isBlocked(other,item.authorId)||isBlocked(item.authorId,other))return
  }
  if(item.media&&!sender.superAdmin&&!isAdmin(chat,item.authorId)&&!canSendKind(chat,item.authorId,item.media.kind))return
  chat.lastSeq++
  const msg = {
    seq: chat.lastSeq, id: uid(), authorId: item.authorId,
    text: item.text || '', media: item.media, poll: item.poll,
    replyTo: item.replyTo, silent: item.silent || undefined,
    effect: item.effect || undefined, noPreview: item.noPreview || undefined,
    viewedBy: chat.type === 'channel' ? [] : undefined,
    sentAt: Date.now(), wasScheduled: true,
  }
  ;(db.messages[chat.id] = db.messages[chat.id] || []).push(msg)
  ;(db.reads[chat.id] = db.reads[chat.id] || {})[item.authorId] = msg.seq
  markReadAt(chat.id, item.authorId)
  save()
  broadcastChat(chat, { t: 'msg.new', d: { chatId: chat.id, message: withAuthor(msg, item.authorId) } })
  queuePreview(chat, msg)
}
setInterval(() => {
  const now = Date.now()
  let changed = false
  for (const chatId of Object.keys(db.scheduled)) {
    const due = (db.scheduled[chatId] || []).filter(s => s.at <= now)
    if (!due.length) continue
    db.scheduled[chatId] = db.scheduled[chatId].filter(s => s.at > now)
    for (const item of due) deliverScheduled(item)
    changed = true
  }
  if (changed) save()
}, 5000).unref()

/* ===================================================================== *
 * v14.0.88 — message effects, link previews, translation
 * ===================================================================== */

/* One sanitiser for every place an effect enters the database (send,
   schedule). New effects travel as { name: <classic fallback>, style: <id> }
   so older clients and the native app still play something sensible. */
function cleanEffect (e) {
  if (!e || typeof e !== 'object') return undefined
  const out = {
    name: String(e.name || '').slice(0, 32),
    type: String(e.type || 'bubble').slice(0, 16),
    style: e.style ? (String(e.style).replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || undefined) : undefined
  }
  if (!out.name && !out.style) return undefined
  if (e.auto) out.auto = true
  return out
}

/* Fixed-window limiter for the outbound helpers (preview, translate). */
const RATE = new Map()
function rateOk (key, max, windowMs) {
  const now = Date.now()
  let r = RATE.get(key)
  if (!r || now - r.at > windowMs) { r = { at: now, n: 0 }; RATE.set(key, r) }
  r.n++
  if (RATE.size > 5000) { for (const [k, v] of RATE) if (now - v.at > 600000) RATE.delete(k) }
  return r.n <= max
}

/* ---------- link previews ---------- */
const PREVIEW_URL_RX = /(?:https?:\/\/|www\.)[^\s<>"'`«»]+/i
function firstUrl (text) {
  const m = String(text || '').match(PREVIEW_URL_RX)
  if (!m) return ''
  let u = m[0]
  /* trailing punctuation belongs to the sentence, not to the link */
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
const previewsOn = () => db.settings.linkPreviews !== false
/* v14.0.89: the translate key never travels back to a browser - only whether it is set */
function shownSettings () {
  const out = Object.assign({}, db.settings)
  out.translateKey = db.settings.translateKey ? '\u2022\u2022\u2022\u2022' : ''
  return out
}
const PREVIEW_CACHE = new Map() /* url -> { at, preview } | { at, pending } */
let previewActive = 0
const previewWaiters = []
function previewSlot () {
  if (previewActive < 4) { previewActive++; return Promise.resolve() }
  if (previewWaiters.length > 60) return Promise.reject(new Error('busy'))
  return new Promise(r => previewWaiters.push(r)).then(() => { previewActive++ })
}
function previewRelease () { previewActive = Math.max(0, previewActive - 1); const n = previewWaiters.shift(); if (n) n() }

function getPreview (url, ownerId) {
  const hit = PREVIEW_CACHE.get(url)
  if (hit && hit.pending) return hit.pending
  if (hit && Date.now() - hit.at < (hit.preview ? 6 * 3600e3 : 10 * 60e3)) {
    const img = hit.preview && hit.preview.image
    if (!img || fs.existsSync(path.join(UPLOAD_DIR, img.slice(9)))) return Promise.resolve(hit.preview)
  }
  const pending = previewSlot().then(async () => {
    try {
      const r = await EXTRAS.linkPreview(url, { allowPrivate: db.settings.linkPreviewLan === true })
      if (!r) return null
      const pv = { src: url, url: r.url, site: r.site, title: r.title, desc: r.desc }
      if (r.imageBuf) {
        const id = uid() + (r.imageExt || '.jpg')
        fs.writeFileSync(path.join(UPLOAD_DIR, id), MC.encryptBuffer(SECRET, r.imageBuf))
        db.uploadOwners = db.uploadOwners || {}
        db.uploadOwners[id] = { userId: null, deviceId: 'link-preview', preview: true }
        pv.image = '/uploads/' + id
        pv.iw = r.iw || 0
        pv.ih = r.ih || 0
      }
      /* big landscape art goes on top of the card, anything else is a thumbnail */
      pv.layout = pv.image ? ((pv.iw >= 300 && pv.iw / Math.max(1, pv.ih) >= 1.25) ? 'large' : 'small') : 'text'
      pv.at = Date.now()
      return pv
    } catch (e) { return null } finally { previewRelease() }
  }, () => null)
  PREVIEW_CACHE.set(url, { at: Date.now(), pending })
  return pending.then(pv => {
    PREVIEW_CACHE.set(url, { at: Date.now(), preview: pv })
    if (PREVIEW_CACHE.size > 400) PREVIEW_CACHE.delete(PREVIEW_CACHE.keys().next().value)
    return pv
  })
}

/* Fetches the card for a freshly stored message and pushes it to the chat as
   `msg.preview`. Secret chats never reach this: the server cannot read them,
   and asking it to fetch their links would leak what was said. */
function queuePreview (chat, msg) {
  try {
    if (!previewsOn() || !chat || chat.secret || !msg || msg.deleted || msg.noPreview || msg.media || msg.poll) return
    const url = firstUrl(msg.text)
    if (!url) return
    const seq = msg.seq
    const chatId = chat.id
    const want = msg.text
    getPreview(url, msg.authorId).then(pv => {
      if (!pv) return
      const live = (db.messages[chatId] || []).find(x => x.seq === seq)
      if (!live || live.deleted || live.noPreview || live.text !== want) return
      live.preview = Object.assign({}, pv)
      save()
      const c = db.chats.find(x => x.id === chatId)
      if (c) broadcastChat(c, { t: 'msg.preview', d: { chatId, seq, preview: live.preview } })
    }).catch(() => {})
  } catch (e) {}
}
function previewAfterEdit (chat, m) {
  if (!chat || chat.secret || !m) return
  const url = firstUrl(m.text)
  if (!url || m.media) {
    if (m.preview) {
      delete m.preview
      save()
      broadcastChat(chat, { t: 'msg.preview', d: { chatId: chat.id, seq: m.seq, preview: null } })
    }
    return
  }
  if (m.preview && m.preview.src === url) return
  queuePreview(chat, m)
}

/* ---------- translation ---------- */
const TR_CACHE = new Map()
const translateMode = () => {
  const v = String(db.settings.translate || 'google')
  return v === 'off' || v === 'libre' ? v : 'google'
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'audio/webm',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json; charset=utf-8', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.zip': 'application/zip', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.otf': 'font/otf',
  '.apk': 'application/vnd.android.package-archive',
  '.wasm': 'application/wasm', '.mjs': 'text/javascript; charset=utf-8', '.tflite': 'application/octet-stream',
  '.7z': 'application/x-7z-compressed', '.rar': 'application/vnd.rar',
  '.tar': 'application/x-tar', '.gz': 'application/gzip', '.tgz': 'application/gzip',
  '.bz2': 'application/x-bzip2', '.xz': 'application/x-xz',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.rtf': 'application/rtf', '.epub': 'application/epub+zip',
  '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml', '.yml': 'text/yaml; charset=utf-8', '.yaml': 'text/yaml; charset=utf-8',
  '.ini': 'text/plain; charset=utf-8', '.log': 'text/plain; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8', '.vtt': 'text/vtt',
  '.avif': 'image/avif', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.heic': 'image/heic', '.heif': 'image/heif',
  '.opus': 'audio/opus', '.oga': 'audio/ogg', '.flac': 'audio/flac',
  '.aac': 'audio/aac', '.mid': 'audio/midi', '.amr': 'audio/amr', '.wma': 'audio/x-ms-wma',
  '.m4v': 'video/x-m4v', '.avi': 'video/x-msvideo', '.3gp': 'video/3gpp',
  '.wmv': 'video/x-ms-wmv', '.flv': 'video/x-flv', '.ogv': 'video/ogg', '.ts': 'video/mp2t',
  '.exe': 'application/octet-stream', '.msi': 'application/octet-stream',
  '.dmg': 'application/octet-stream', '.iso': 'application/octet-stream',
  '.deb': 'application/vnd.debian.binary-package', '.rpm': 'application/x-rpm',
  '.torrent': 'application/x-bittorrent',
}

const APP_VERSION = '14.1.1'
const DATA_EPOCH = (() => {
  try {
    if (!db.epoch) {
      db.epoch = 'e' + Date.now().toString(36)
      try { save() } catch (e) {}
    }
    return db.epoch
  } catch (e) { return 'e0' }
})()
const MAX_PHOTOS = 8
const PHOTO_URL_RE = /^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,16})?$/i

/*
 * ============================================================
 *
 * ============================================================
 */
const E164_RE = /^\+[1-9]\d{6,17}$/
const phoneHashOf = e164 => crypto.createHash('sha256').update(String(e164 || '')).digest('hex')

function normalizeUploadUrl (raw) {
  const s = String(raw || '').trim()
  const m = s.match(/^https?:\/\/[^/]+(\/uploads\/.+)$/i)
  return m ? m[1] : s
}
const API_VERSION = 1

const VOICE = new Map()
const VOICE_KEEP = 40
const VOICE_MAX_PULL = 12
const VOICE_MAX_CHUNK = 200000
const VOICE_IDLE_MS = 120000
const VIDEO_LANE = '#v'

function voiceRoom (id) {
  const now = Date.now()
  for (const [k, v] of VOICE) if (now - v.at > VOICE_IDLE_MS) VOICE.delete(k)
  let r = VOICE.get(id)
  if (!r) {
    r = { lanes: new Map(), at: now }
    VOICE.set(id, r)
  }
  return r
}

/* Group calls (voice chats). One live room per chat, mesh WebRTC between the
   members; the server only keeps the roster and relays signalling. */
const GCALL = new Map()
const GCALL_IDLE_MS = 300000
const GCALL_MAX = 30

function gcallSweep () {
  const now = Date.now()
  for (const [k, v] of GCALL) if (now - v.at > GCALL_IDLE_MS) GCALL.delete(k)
}

function gcallState (chatId) {
  const r = GCALL.get(chatId)
  if (!r) return null
  return {
    chatId: chatId,
    callId: r.callId,
    video: !!r.video,
    startedBy: r.startedBy,
    startedAt: r.startedAt,
    parts: [...r.parts.entries()].map(([id, s]) => ({ userId: id, muted: !!s.muted, cam: !!s.cam, hand: !!s.hand, pcm: !!s.pcm }))
  }
}

const server = http.createServer((req, res) => REQUEST_CONTEXT.run(req, async () => {
  const url = new URL(req.url, 'http://localhost')
  let p = url.pathname

  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Device-Id, X-Client, Range')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Expose-Headers', 'X-Api-Version, Content-Length, Content-Range, Accept-Ranges')
  res.setHeader('X-Api-Version', String(API_VERSION))
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  if (p.startsWith('/api/v1/')) p = '/api/' + p.slice('/api/v1/'.length)
  try {
    /* ----- SSE ----- */
    if (p === '/api/events') {
      const user = checkToken(url.searchParams.get('token'))
      if (!user) { res.writeHead(401); return res.end() }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
      res.write('retry: 2000\n\n')
      res.write('data: {"t":"hello","d":{}}\n\n')
      let set = clients.get(user.id)
      const wasOffline = !set
      if (!set) { set = new Set(); clients.set(user.id, set) }
      res._token=url.searchParams.get('token');res._deviceId=deviceOf(req)
      set.add(res)
      if (wasOffline) broadcastAll({ t: 'presence', d: { userId: user.id, online: true } })
      const hb = setInterval(() => { try { res.write('data: {"t":"hb","d":{}}\n\n') } catch {} }, 15000)
      req.on('close', () => {
        clearInterval(hb)
        set.delete(res)
        if (set.size === 0) {
          clients.delete(user.id)
          user.lastSeen = Date.now(); save()
          broadcastAll({ t: 'presence', d: { userId: user.id, online: false, lastSeen: user.lastSeen } })
        }
      })
      return
    }

    if (p === '/api/upload' && req.method === 'POST') {
      const user = checkToken(bearer(req))
      if (!user) return json(res, 401, { error: 'ورود لازم است' })
      const name = String(url.searchParams.get('name') || 'file').replace(/[\/\<>"'`]/g, '_').slice(0, 120)
      const id = uid() + safeExt(name)

      try {
        if (!fs.existsSync(UPLOAD_DIR)) {
          fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o777 })
        }
      } catch (eDir) {
        console.error('[UPLOAD DIR ERROR]', eDir)
      }

      const dest = path.join(UPLOAD_DIR, id)
      const chunks = []
      let size = 0
      let dead = false

      req.on('data', c => {
        if (dead) return
        size += c.length
        if (size > MAX_UPLOAD) {
          dead = true
          return json(res, 413, { error: 'حجم فایل بیش از ' + MAX_UPLOAD_MB + ' مگابایت است' })
        }
        chunks.push(c)
      })

      req.on('aborted', () => {
        if (dead) return
        dead = true
        return json(res, 400, { error: 'بارگذاری نیمه‌کاره ماند' })
      })

      req.on('error', (err) => {
        if (dead) return
        dead = true
        return json(res, 400, { error: 'خطای انتقال داده در بارگذاری' })
      })

      req.on('end', () => {
        if (dead) return
        dead = true
        try {
          const buf = Buffer.concat(chunks)
          const encrypted = MC.encryptBuffer(SECRET, buf)
          fs.writeFileSync(dest, encrypted)
          db.uploadOwners = db.uploadOwners || {}
          db.uploadOwners[id] = { userId: user.id, deviceId: deviceOf(req) }
          save()
          return json(res, 200, { url: '/uploads/' + id, name, size: buf.length })
        } catch (err) {
          console.error('[UPLOAD WRITE ERROR]', err)
          return json(res, 500, { error: 'نوشتن فایل ممکن نشد: ' + (err && err.message ? err.message : '') })
        }
      })
      return
    }

    /* ----- API ----- */
    if (p.startsWith('/api/')) {
      const body = (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') ? await readBody(req, (p === '/api/import' && req.headers.authorization) ? 24e6 : 0) : {}

      if (p === '/api/config' || p === '/api/health') {
        return json(res, 200, {
          ok: true,
          app: 'پیام‌رسان',
          version: APP_VERSION,
          apiVersion: API_VERSION,
          serverTime: Date.now(),
          features: ['sse', 'longpoll', 'upload', 'groups', 'channels', 'reactions', 'voice', 'push-register',
            'admins', 'permissions', 'slowmode', 'invite-links', 'public-usernames', 'join-by-link',
            'polls', 'quiz', 'forward', 'multi-pin', 'delete-for-all', 'history-pagination',
            'global-search', 'contacts', 'block', 'cloud-drafts', 'folders', 'scheduled', 'channel-views', 'sessions',
            'admin-rights', 'removed-list', 'restrictions', 'multi-invite-links', 'join-requests',
            'recent-actions', 'call-log', 'one-time-media', 'picture-in-picture',
            'scheduled-effects', 'tapback-replace'].concat(previewsOn() ? ['link-previews'] : [], translateMode() !== 'off' ? ['translate'] : []),
          linkPreviews: previewsOn(),
          translate: translateMode() !== 'off',
          maxUploadBytes: MAX_UPLOAD,
          maxUploadMb: MAX_UPLOAD_MB,
          maxTextLength: 4096,
          transports: { sse: '/api/events', longPoll: '/api/updates' },
          users: db.users.length,
        })
      }

      if (p === '/api/app/update' && req.method === 'GET') {
        const set = db.settings || {}
        return json(res, 200, {
          ok: true,
          version: '14.0.91',
          /* bump only together with a rebuilt APK in dlist/, otherwise the app
             would offer the same APK forever (14091 = native 14.0.91) */
          versionCode: 14091,
          minSupportedVersionCode: Number(set.minVersionCode || 14020),
          forceUpdate: !!set.forceUpdate,
          apkUrl: '/dlist/messenger-native.apk',
          whatsNew: '• رفع کرش اندروید در هنگام باز کردن چت‌ها\n• قابلیت فوروارد پیشرفته چندگانه با جستجو، تب‌ها، تنظیمات فرستنده و کپشن و یادداشت\n• موزیک‌پلیر بازطراحی‌شده با کنترل سرعت پخش، صف هوشمند و پشتیبانی از MediaSession\n• اسلایدر کنترل شدت افکت Liquid Glass در وب و اندروید و بهینه‌سازی عملکرد حالت MAX\n• دکمه انتخاب چندگانه چت‌ها در هدر به‌جای آیکون مداد قبلی\n• استانداردسازی اندازه فونت، ایموجی‌ها و ریکشن‌ها در پیام‌های کانال مطابق تلگرام وب\n• اصلاح اسکلتون لودینگ اولیه و بهینه‌سازی نمایش PWA در آیفون و iOS',
          whatsNewEn: '• Fixed Android crash when opening chats\n• Advanced multi-target forward dialog with search, tabs, comment and sender options\n• Modern redesigned music player with playback speed, smart playlist and MediaSession\n• Liquid Glass intensity slider for Web and Android with optimized MAX mode\n• Chat selection mode in header replacing the extra compose pencil\n• Normalized channel message fonts, emojis and reactions matching Telegram Web\n• Modernized skeleton loader and iOS PWA safe area layout optimizations'
        })
      }

      if (p === '/api/ping') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
        return json(res, 200, { ok: true, pong: Date.now() })
      }

      if (p === '/api/speedtest') {
        if (req.method === 'POST') {
          return json(res, 200, { ok: true, time: Date.now() })
        }
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
          'Content-Length': '2097152'
        })
        const chunk = Buffer.alloc(65536, 0xAA)
        for (let i = 0; i < 32; i++) res.write(chunk)
        return res.end()
      }

      if (p === '/api/status' || p === '/api/network-info') {
        const lan = lanAddresses()
        let activeCount = 0
        try {
          for (const [, set] of clients) activeCount += (set ? set.size : 0)
        } catch (_) {}
        const msgCount = Object.values(db.messages).reduce((sum, list) => sum + (list ? list.length : 0), 0)
        const ipData = cachedPublicIpData || {}
        return json(res, 200, {
          ok: true,
          app: 'Messenger',
          version: APP_VERSION,
          uptime: Math.round(process.uptime()),
          serverTime: Date.now(),
          port: PORT,
          interfaces: lan,
          publicIp: ipData.ip || null,
          country: ipData.country || '',
          org: ipData.org || '',
          isVpn: !!ipData.isVpn,
          stats: {
            users: (db.users || []).length,
            chats: (db.chats || []).length,
            messages: msgCount,
            activeConnections: activeCount,
            ramMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
            heapMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
          }
        })
      }

      if (p === '/api/public-ip') {
        const force = url.searchParams.get('refresh') === '1'
        const customSet = (url.searchParams.get('set') || url.searchParams.get('ip') || '').trim()
        if (customSet && /^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$/.test(customSet)) {
          const physicalLan = findPhysicalLanIp()
          cachedPublicIpData = {
            ip: customSet,
            country: 'IR',
            org: 'Saved / Current Network',
            isVpn: false,
            source: 'manual'
          }
          lastPublicIpFetch = Date.now()
          writeNetworkFile({
            lanIp: physicalLan || '',
            wanIp: customSet,
            country: 'IR',
            org: 'Saved / Current Network',
            isVpn: false,
            updatedAt: Date.now()
          })
          return json(res, 200, { ok: true, ip: customSet, country: 'IR', org: 'Saved / Current Network', isVpn: false, port: PORT })
        }

        const clientIp = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress.replace(/^.*:/, '') : ''
        try {
          const data = await getPublicIp(force)
          return json(res, 200, {
            ok: true,
            ip: data.ip || null,
            country: data.country || '',
            org: data.org || '',
            isVpn: !!data.isVpn,
            port: PORT,
            clientIp
          })
        } catch (e) {
          return json(res, 200, { ok: false, ip: null, error: e.message })
        }
      }

      if (p === '/api/check-port') {
        const queryHost = String(url.searchParams.get('host') || url.searchParams.get('ip') || '').trim()
        const checkPort = parseInt(url.searchParams.get('port') || PORT, 10) || 3000

        try {
          let detectedIp = null
          try {
            const data = await getPublicIp(false)
            detectedIp = data ? data.ip : null
          } catch (_) {}
          const targetHost = queryHost || detectedIp

          if (!targetHost) {
            return json(res, 200, {
              ok: false,
              open: false,
              tested: false,
              error: 'no_host',
              message: 'آی‌پی عمومی شناسایی نشد',
              detectedIp: null
            })
          }

          const result = await testPortReachable(targetHost, checkPort)
          return json(res, 200, {
            ok: true,
            host: targetHost,
            detectedIp,
            port: checkPort,
            open: result.open,
            tested: !!result.tested,
            probeFailed: !!result.probeFailed,
            error: result.error || null,
            time: Date.now()
          })
        } catch (err) {
          return json(res, 200, { ok: false, open: false, tested: false, error: err.message })
        }
      }

      if (p === '/api/register' && req.method === 'POST') {
        /* A closed instance still lets the very first account through,
           otherwise a fresh install could never be set up. */
        if (db.settings.allowRegister === false && db.users.length > 0) {
          return json(res, 403, { error: 'ثبت‌نام در این سرور بسته است' })
        }
        const username = String(body.username || '').trim().toLowerCase()
        const name = String(body.name || '').trim()
        const password = String(body.password || '')
        if (!/^[a-z0-9_]{3,32}$/.test(username)) return json(res, 400, { error: 'نام کاربری باید ۳ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد' })
        if (!name || name.length > 64) return json(res, 400, { error: 'نام نمایشی را وارد کنید' })
        if (password.length < 4) return json(res, 400, { error: 'رمز عبور حداقل ۴ کاراکتر باشد' })
        if (db.users.some(u => u.username === username)) return json(res, 409, { error: 'این نام کاربری قبلاً گرفته شده' })
        let phone = ''
        let phoneHash = ''
        const phoneCountry = String(body.phoneCountry || '').slice(0, 2).toUpperCase()
        if (body.phone) {
          phone = String(body.phone).trim()
          if (!E164_RE.test(phone)) return json(res, 400, { error: 'شمارهٔ تلفن نامعتبر است' })
          phoneHash = phoneHashOf(phone)
          if (db.users.some(u => u.phoneHash === phoneHash)) return json(res, 409, { error: 'این شماره قبلاً ثبت شده است' })
        }
        const salt = crypto.randomBytes(16).toString('hex')
        const phrase = makePhrase(12)
        const recSalt = crypto.randomBytes(16).toString('hex')
        const isFirst = db.users.length === 0
        const user = {
          id: uid(), username, name, salt, passHash: hashPass(password, salt),
          avatar: null, photos: [], createdAt: Date.now(), lastSeen: null,
          tokenVersion: 0, revokedSessions: [],
          recSalt, recHash: hashPhrase(phrase, recSalt), recCreatedAt: Date.now(), recSavedAt: null,
          loginHistory: [],
          phone, phoneHash, phoneCountry, phoneDiscoverable: true,
          superAdmin: isFirst, banned: false, banReason: null, bannedAt: null
        }
        db.users.push(user)
        const sid = recordSession(user, req, 'ثبت‌نام')
        try {
          sysNotify(user.id,
            'سلام ' + user.name + '! 👋\n\n' +
            'به پیام‌رسان محلی خوش آمدید. همه‌ی پیام‌ها روی همین شبکه می‌ماند و بیرون نمی‌رود.\n\n' +
            '• شناسه‌ی شما: @' + user.username + '\n' +
            '• برای شروع گفتگو روی دکمه‌ی + بزنید\n' +
            '• عبارت بازیابی ۱۲ کلمه‌ای را یادداشت کنید\n' +
            '• هر ورود تازه را همینجا خبر می‌دهم')
        } catch (e) { }
        if (user.phoneHash) {
          try {
            for (const [uid, cList] of Object.entries(db.contacts || {})) {
              if (uid !== user.id && Array.isArray(cList) && cList.includes(user.id)) {
                pushToUser(uid, {
                  t: 'contact.joined',
                  d: { userId: user.id, name: user.name, username: user.username, at: Date.now() }
                })
              }
            }
          } catch (_) {}
        }
        save()
        return json(res, 200, {
          token: makeToken(user.id, sid), user: selfUser(user),
          recoveryPhrase: phrase, recoveryWords: phrase.split(' ')
        })
      }

      if (p === '/api/login/code' && req.method === 'POST') {
        const username = String(body.username || '').trim().toLowerCase().replace(/^@/, '')
        const user = db.users.find(u => u.username === username)
        if (user && !user.banned && (db.devices[user.id] || []).length) {
          db.loginCodes = db.loginCodes || {}
          const code = String(Math.floor(10000 + Math.random() * 90000))
          db.loginCodes[user.id] = { code, exp: Date.now() + 5 * 60 * 1000, tries: 0 }
          sysNotify(user.id,
            'کد ورود شما: ' + code + '\n\n' +
            'این کد تا ۵ دقیقه معتبر است. ' +
            'آن را با هیچ‌کس در میان نگذارید؛ ' +
            'ما هرگز کد را از شما نمی‌پرسیم.')
          save()
        }
        return json(res, 200, { sent: true })
      }
      if (p === '/api/login/verify' && req.method === 'POST') {
        const username = String(body.username || '').trim().toLowerCase().replace(/^@/, '')
        const user = db.users.find(u => u.username === username)
        const bad = { error: 'کد نامعتبر یا منقضی شده است' }
        db.loginCodes = db.loginCodes || {}
        const rec = user ? db.loginCodes[user.id] : null
        if (!user || !rec || rec.exp < Date.now()) return json(res, 401, bad)
        if (user.banned) return json(res, 403, { error: 'حساب شما مسدود شده است', banned: true })
        rec.tries = (rec.tries || 0) + 1
        if (rec.tries > 5) {
          delete db.loginCodes[user.id]; save()
          return json(res, 429, { error: 'تلاش بیش از حد؛ کد تازه بگیرید' })
        }
        if (rec.code !== String(body.code || '').trim()) { save(); return json(res, 401, bad) }
        delete db.loginCodes[user.id]
        const sid = recordSession(user, req, 'ورود با کد')
        save()
        notifyNewDevice(user, 'ورود با کد یکبارمصرف')
        return json(res, 200, {
          token: makeToken(user.id, sid), user: selfUser(user),
          recoveryPending: !user.recSavedAt, superAdmin: !!user.superAdmin
        })
      }
      if (p === '/api/login' && req.method === 'POST') {
        const username = String(body.username || '').trim().toLowerCase()
        const user = db.users.find(u => u.username === username)
        if (!user) return json(res, 401, { error: 'نام کاربری یا رمز عبور اشتباه است' })
        const lock = loginGuard(user.id)
        if (lock.locked) return json(res, 429, { error: 'تلاش بیش از حد؛ ' + lock.wait + ' ثانیه صبر کنید' })
        if (!verifyPass(user, String(body.password || ''))) {
          lock.fail()
          return json(res, 401, { error: 'نام کاربری یا رمز عبور اشتباه است' })
        }
        lock.reset()
        if (user.twoStepHash) {
          const code = String(body.twoStep || body.code || '')
          if (!code) return json(res, 403, { need2fa: true, hint: user.twoStepHint || '', error: 'رمز دومرحله‌ای لازم است' })
          if (hashPass(code, user.salt) !== user.twoStepHash) return json(res, 403, { need2fa: true, error: 'رمز دومرحله‌ای اشتباه است' })
        }
        if (user.banned) return json(res, 403, { error: 'حساب شما مسدود شده است' + (user.banReason ? '؛ ' + user.banReason : ''), banned: true })
        const knownIds = (db.devices[user.id] || []).map(d => d.deviceId)
        const sid = recordSession(user, req, 'ورود با رمز')
        save()
        const fresh = (db.devices[user.id] || []).slice(-1)[0]
        if (fresh && !knownIds.includes(fresh.deviceId)) notifyNewDevice(user, 'ورود با رمز')
        return json(res, 200, {
          token: makeToken(user.id, sid), user: selfUser(user),
          recoveryPending: !user.recSavedAt,
          superAdmin: !!user.superAdmin
        })
      }

      if (p === '/api/recover' && req.method === 'POST') {
        const username = String(body.username || '').trim().toLowerCase().replace(/^@/, '')
        const user = db.users.find(u => u.username === username)
        const newPass = String(body.newPassword || '')
        if (newPass.length < 4) return json(res, 400, { error: 'رمز تازه حداقل ۴ کاراکتر باشد' })
        if (!user || !user.recHash) return json(res, 401, { error: 'عبارت بازیابی نادرست است' })
        const lock = loginGuard('rec:' + user.id)
        if (lock.locked) return json(res, 429, { error: 'تلاش بیش از حد؛ ' + lock.wait + ' ثانیه صبر کنید' })
        const given = hashPhrase(body.phrase, user.recSalt)
        const ok = given.length === user.recHash.length &&
          crypto.timingSafeEqual(Buffer.from(given), Buffer.from(user.recHash))
        if (!ok) { lock.fail(); return json(res, 401, { error: 'عبارت بازیابی نادرست است' }) }
        lock.reset()
        user.salt = crypto.randomBytes(16).toString('hex')
        user.passHash = hashPass(newPass, user.salt)
        user.twoStepHash = null
        user.tokenVersion = (user.tokenVersion || 0) + 1
        revokeDeviceSecrets(user.id,null)
        db.devices[user.id] = []
        const phrase = makePhrase(12)
        user.recSalt = crypto.randomBytes(16).toString('hex')
        user.recHash = hashPhrase(phrase, user.recSalt)
        user.recCreatedAt = Date.now(); user.recSavedAt = null
        const sid = recordSession(user, req, 'بازیابی با عبارت')
        save()
        return json(res, 200, {
          token: makeToken(user.id, sid), user: selfUser(user),
          recoveryPhrase: phrase, recoveryWords: phrase.split(' ')
        })
      }

      const user = checkToken(bearer(req))
      if (!user) return json(res, 401, { error: 'ابتدا وارد شوید' })

      sweepTimedMessages()
      if (backendSecretRoutes(user,req,res,p,url,body)) return

      if (p === '/api/me') return json(res, 200, { user: selfUser(user), epoch: DATA_EPOCH, version: APP_VERSION })

      if (p === '/api/sync' && req.method === 'GET') {
        const hid = db.hidden[user.id] || []
        const chats = db.chats
          .filter(c => (c.members === 'all' || c.members.includes(user.id)) && !hid.includes(c.id))
          .filter(c => secretVisible(c, user.id, deviceOf(req)))
          .map(c => dialogFor(user, c))
        const log = updateLog.get(user.id) || { pts: 0 }
        return json(res, 200, {
          user: selfUser(user), chats, pts: log.pts, serverTime: Date.now(),
          unreadMissedCalls:callLogFor(user,4000).filter(c=>c.unread).length,callsReadAt:(db.callReadAt || {})[user.id] || 0,
          contactNames: db.contactNames[user.id] || {},
          appLock: db.appLock[user.id] || { on: false },
          openReports: user.superAdmin ? (db.reports || []).filter(r => !r.resolved).length : 0,
          version: APP_VERSION, apiVersion: API_VERSION
        })
      }

      if (p === '/api/updates' && req.method === 'GET') {
        const since = Math.max(0, Number(url.searchParams.get('pts')) || 0)
        const rawTimeout = url.searchParams.get('timeout')
        const timeout = rawTimeout === null || rawTimeout === ''
          ? 25000
          : Math.min(60000, Math.max(0, Number(rawTimeout) || 0))
        onlineTouch.set(user.id, Date.now())
        touchSeen(user.id)
        if (!clients.has(user.id)) broadcastAll({ t: 'presence', d: { userId: user.id, online: true } })
        const first = diffFor(user.id, since, req)
        if (first.updates.length || first.tooLong || timeout === 0) return json(res, 200, first)
        const entry = {
          deliver: () => { if (entry.done) return; entry.done = true; json(res, 200, diffFor(user.id, since, req)) },
          timer: setTimeout(() => {
            const set = waiters.get(user.id); if (set) set.delete(entry)
            if (!entry.done) { entry.done = true; json(res, 200, { pts: since, tooLong: false, updates: [] }) }
          }, timeout),
        }
        let set = waiters.get(user.id)
        if (!set) { set = new Set(); waiters.set(user.id, set) }
        set.add(entry)
        req.on('close', () => { clearTimeout(entry.timer); entry.done = true; const s = waiters.get(user.id); if (s) s.delete(entry) })
        return
      }

      if (p === '/api/devices' && req.method === 'POST') {
        db.devices = db.devices || {}
        const list = (db.devices[user.id] = db.devices[user.id] || [])
        const deviceId = String(body.deviceId || req.headers['x-device-id'] || uid()).slice(0, 64)
        const rec = {
          deviceId,
          platform: ['android', 'ios', 'web', 'desktop'].includes(body.platform) ? body.platform : 'web',
          name: String(body.name || '').slice(0, 64),
          pushToken: body.pushToken ? String(body.pushToken).slice(0, 512) : null,
          lastSeen: Date.now(),
        }
        const i = list.findIndex(d => d.deviceId === deviceId)
        if (i >= 0) list[i] = { ...list[i], ...rec }; else list.push(rec)
        save()
        return json(res, 200, { ok: true, device: rec })
      }
      if (p === '/api/keys' && req.method === 'POST') {
        const b64 = (v, max) => {
          const t = String(v || '')
          return (t && t.length <= max && /^[A-Za-z0-9+/=_-]+$/.test(t)) ? t : ''
        }
        const ik = b64(body.ik, 256)
        const spk = b64(body.spk, 256)
        const sig = b64(body.sig, 512)
        if (!ik || !spk || !sig) return json(res, 400, { error: 'کلید نامعتبر است' })
        const otp = (Array.isArray(body.otp) ? body.otp : [])
          .map(x => b64(x, 256)).filter(Boolean).slice(0, 100)
        const prev = db.keys[user.id]
        const rotated = !!(prev && prev.ik && prev.ik !== ik)
        db.keys[user.id] = { ik, spk, sig, at: Date.now(), otp, gen: (prev && prev.gen || 0) + (rotated ? 1 : 0) }
        save()
        if (rotated) {
          for (const c of db.chats) {
            if (!c.secret || c.members === 'all' || !c.members.includes(user.id)) continue
            for (const mid of c.members) if (mid !== user.id) pushToUser(mid, { t: 'keys.rotated', d: { userId: user.id, chatId: c.id } })
          }
        }
        return json(res, 200, { ok: true, otp: db.keys[user.id].otp.length, gen: db.keys[user.id].gen })
      }

      if (p === '/api/keys' && req.method === 'GET') {
        const want = String(url.searchParams.get('ids') || '').split(',')
          .map(x => x.trim()).filter(Boolean).slice(0, 50)
        const out = {}
        let used = false
        for (const id of want) {
          const k = db.keys[id]
          if (!k) continue
          let one = null
          if (id !== user.id && k.otp && k.otp.length) { one = k.otp.shift(); used = true }
          out[id] = { ik: k.ik, spk: k.spk, sig: k.sig, otp: one, gen: k.gen || 0, at: k.at || 0 }
        }
        if (used) save()
        return json(res, 200, { keys: out, mine: !!db.keys[user.id], otpLeft: (db.keys[user.id] && db.keys[user.id].otp || []).length })
      }

      if (p === '/api/devices' && req.method === 'GET') {
        return json(res, 200, { devices: ((db.devices || {})[user.id] || []) })
      }

      if (p === '/api/privacy' && req.method === 'POST') {
        if (body.hideLastSeen !== undefined) user.hideLastSeen = !!body.hideLastSeen
        if (body.phoneDiscoverable !== undefined) user.phoneDiscoverable = !!body.phoneDiscoverable
        for (const key of PRIVACY_KEYS) {
          if (body[key] !== undefined) setPrivacyRule(user, key, body[key])
          const ex = key + 'Except'
          if (body[ex] !== undefined) setPrivacyExcept(user, key, body[ex])
        }
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, Object.assign({ ok: true }, privacyView(user)))
      }
      if (p === '/api/privacy' && req.method === 'GET') {
        return json(res, 200, privacyView(user))
      }

      if (p === '/api/profile' && req.method === 'POST') {
        if (body.name !== undefined) {
          const name = String(body.name || '').trim()
          if (!name || name.length > 64) return json(res, 400, { error: 'نام نامعتبر است' })
          user.name = name
        }
        if (body.avatar !== undefined) {
          if (!Array.isArray(user.photos)) user.photos = []
          if (body.avatar === null) {
            user.photos.shift()
            user.avatar = user.photos.length ? user.photos[0].url : null
          } else if (PHOTO_URL_RE.test(normalizeUploadUrl(String(body.avatar)))) {
            const url = normalizeUploadUrl(String(body.avatar))
            user.photos = user.photos.filter(ph => ph.url !== url)
            user.photos.unshift({ id: 'ph' + crypto.randomBytes(8).toString('hex'), url, at: Date.now() })
            if (user.photos.length > MAX_PHOTOS) user.photos = user.photos.slice(0, MAX_PHOTOS)
            user.avatar = url
          }
        }
        if (body.bio !== undefined) user.bio = String(body.bio || '').trim().slice(0, 140)
        if (body.phone !== undefined) {
          const ph = String(body.phone || '').trim()
          if (!ph) {
            user.phone = ''
            user.phoneHash = ''
            user.phoneCountry = ''
          } else {
            if (!E164_RE.test(ph)) return json(res, 400, { error: 'شمارهٔ تلفن نامعتبر است' })
            const h = phoneHashOf(ph)
            const taken = db.users.find(u2 => u2.id !== user.id && u2.phoneHash === h)
            if (taken) return json(res, 409, { error: 'این شماره قبلاً ثبت شده است' })
            user.phone = ph
            user.phoneHash = h
            if (body.phoneCountry !== undefined) user.phoneCountry = String(body.phoneCountry || '').slice(0, 2).toUpperCase()
          }
        }
        if (body.phoneDiscoverable !== undefined) user.phoneDiscoverable = !!body.phoneDiscoverable
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, { user: selfUser(user) })
      }

      /*
       * ============================================================
       *
       * ============================================================
       */
      if (p === '/api/contacts/match' && req.method === 'POST') {
        const raw = Array.isArray(body.hashes) ? body.hashes : []
        const want = new Set(raw
          .map(h => String(h || '').toLowerCase())
          .filter(h => /^[0-9a-f]{64}$/.test(h))
          .slice(0, 2000))
        if (!want.size) return json(res, 200, { users: [] })
        const found = db.users.filter(u2 =>
          u2.id !== user.id && !u2.banned && !u2.deleted &&
          u2.phoneHash && want.has(u2.phoneHash) &&
          u2.phoneDiscoverable !== false
        ).slice(0, 500).map(publicUser)
        if (found.length) {
          db.contacts[user.id] = db.contacts[user.id] || []
          for (const f of found) if (!db.contacts[user.id].includes(f.id)) db.contacts[user.id].push(f.id)
          save()
        }
        return json(res, 200, { users: found })
      }

      if (p === '/api/profile/photos' && req.method === 'GET') {
        return json(res, 200, { photos: publicUser(user).photos })
      }

      if (p === '/api/profile/photo' && req.method === 'POST') {
        const url = normalizeUploadUrl(String(body.url || ''))
        if (!PHOTO_URL_RE.test(url)) return json(res, 400, { error: 'نشانی تصویر نامعتبر است' })
        if (!Array.isArray(user.photos)) user.photos = []
        if (user.photos.length >= MAX_PHOTOS) return json(res, 400, { error: 'حداکثر ' + MAX_PHOTOS + ' عکس پروفایل' })
        user.photos = user.photos.filter(ph => ph.url !== url)
        user.photos.unshift({ id: 'ph' + crypto.randomBytes(8).toString('hex'), url, at: Date.now() })
        user.avatar = user.photos[0].url
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, { user: publicUser(user) })
      }

      if (p === '/api/profile/photo/remove' && req.method === 'POST') {
        if (!Array.isArray(user.photos)) user.photos = []
        const key = String(body.photoId || body.url || '')
        const before = user.photos.length
        user.photos = user.photos.filter(ph => ph.id !== key && ph.url !== key)
        if (user.photos.length === before) return json(res, 404, { error: 'این عکس پیدا نشد' })
        user.avatar = user.photos.length ? user.photos[0].url : null
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, { user: publicUser(user) })
      }

      if (p === '/api/profile/photo/main' && req.method === 'POST') {
        if (!Array.isArray(user.photos)) user.photos = []
        const key = String(body.photoId || body.url || '')
        const hit = user.photos.find(ph => ph.id === key || ph.url === key)
        if (!hit) return json(res, 404, { error: 'این عکس پیدا نشد' })
        user.photos = [hit].concat(user.photos.filter(ph => ph !== hit))
        user.avatar = hit.url
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, { user: publicUser(user) })
      }

      if (p === '/api/password' && req.method === 'POST') {
        const cur = String(body.current || '')
        const next = String(body.next || '')
        if (!verifyPass(user, cur)) return json(res, 403, { error: 'گذرواژهٔ فعلی درست نیست' })
        if (next.length < 8) return json(res, 400, { error: 'گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد' })
        if (next === cur) return json(res, 400, { error: 'گذرواژهٔ تازه باید با گذرواژهٔ پیشین فرق داشته باشد' })
        user.salt = crypto.randomBytes(16).toString('hex')
        user.passHash = hashPass(next, user.salt)
        user.passChangedAt = Date.now()
        /* Whatever the administrator handed out is now gone, so the demand to
           change it is satisfied and never asked again. */
        if (user.mustChangePassword) delete user.mustChangePassword
        save()
        return json(res, 200, { ok: true, token: makeToken(user.id) })
      }

      if (p === '/api/username' && req.method === 'POST') {
        const raw = String(body.username || '').trim().replace(/^@/, '')
        if (!/^[a-zA-Z0-9_]{5,32}$/.test(raw)) {
          return json(res, 400, { error: 'شناسه باید ۵ تا ۳۲ نویسه، فقط حروف انگلیسی، عدد و خط زیر باشد' })
        }
        const low = raw.toLowerCase()
        if (['admin', 'support', 'system', 'telegram', 'me', 'saved', 'null', 'root'].includes(low)) {
          return json(res, 400, { error: 'این شناسه رزرو شده است' })
        }
        const takenUser = db.users.some(u => u.id !== user.id && String(u.username || '').toLowerCase() === low)
        const takenChat = db.chats.some(c => String(c.username || '').toLowerCase() === low)
        if (takenUser || takenChat) return json(res, 409, { error: 'این شناسه قبلاً گرفته شده است' })
        user.username = raw
        save()
        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        return json(res, 200, { ok: true, user: publicUser(user) })
      }

      if (p === '/api/username' && req.method === 'GET') {
        const raw = String(url.searchParams.get('q') || '').trim().replace(/^@/, '')
        if (!/^[a-zA-Z0-9_]{5,32}$/.test(raw)) return json(res, 200, { available: false, reason: 'format' })
        const low = raw.toLowerCase()
        const taken = db.users.some(u => u.id !== user.id && String(u.username || '').toLowerCase() === low) ||
          db.chats.some(c => String(c.username || '').toLowerCase() === low)
        return json(res, 200, { available: !taken, reason: taken ? 'taken' : null })
      }

      function packDto (pk) {
        return {
          id: pk.id,
          title: pk.title,
          slug: pk.slug,
          icon: pk.icon || (pk.items[0] ? pk.items[0].url : null),
          authorId: pk.authorId,
          authorName: authorName(pk.authorId),
          isPublic: !!pk.public,
          mine: pk.authorId === user.id,
          canEdit: pk.authorId === user.id || !!user.superAdmin,
          byAdmin: pk.authorId !== user.id && !!user.superAdmin,
          count: pk.items.length,
          items: pk.items,
          createdAt: pk.createdAt,
        }
      }
      function packFor (id) {
        const pack = db.stickerPacks.find(pk => pk.id === id)
        if (!pack) return { error: 'بسته یافت نشد', status: 404 }
        if (pack.authorId !== user.id && !user.superAdmin) {
          return { error: 'دسترسی ندارید', status: 403 }
        }
        return { pack }
      }
      function myPacks () {
        const inst = db.stickerInstalls[user.id] || []
        return db.stickerPacks.filter(pk => pk.isDefault || pk.authorId === user.id || inst.includes(pk.id))
      }

      if (p === '/api/stickers' && req.method === 'GET') {
        const all = String(url.searchParams.get('all') || '') === '1'
        const list = all
          ? (user.superAdmin ? db.stickerPacks.slice() : db.stickerPacks.filter(pk => pk.public || pk.authorId === user.id))
          : myPacks()
        return json(res, 200, {
          packs: list.map(packDto),
          installed: db.stickerInstalls[user.id] || [],
          recent: (db.stickerRecent[user.id] || []).slice(0, 24),
        })
      }

      if (p === '/api/stickers/pack' && req.method === 'POST') {
        const title = String(body.title || '').trim().slice(0, 48)
        if (!title) return json(res, 400, { error: 'نام بسته لازم است' })
        if ((db.stickerPacks.filter(pk => pk.authorId === user.id)).length >= 30) {
          return json(res, 400, { error: 'حداکثر ۳۰ بسته می‌توانید بسازید' })
        }
        let slug = String(body.slug || title).trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32)
        if (slug.length < 3) slug = 'pack' + crypto.randomBytes(3).toString('hex')
        if (db.stickerPacks.some(pk => pk.slug.toLowerCase() === slug.toLowerCase())) slug += crypto.randomBytes(2).toString('hex')
        const pack = {
          id: uid(),
          title,
          slug,
          authorId: user.id,
          icon: null,
          items: [],
          public: body.public === undefined ? true : !!body.public,
          createdAt: Date.now(),
        }
        db.stickerPacks.push(pack)
        ;(db.stickerInstalls[user.id] = db.stickerInstalls[user.id] || []).push(pack.id)
        save()
        return json(res, 200, { pack: packDto(pack) })
      }

      if (p === '/api/stickers/add' && req.method === 'POST') {
        const got = packFor(body.packId)
        if (got.error) return json(res, got.status, { error: got.error })
        const pack = got.pack
        if (pack.items.length >= 120) return json(res, 400, { error: 'هر بسته حداکثر ۱۲۰ برچسب دارد' })
        const u2 = String(body.url || '')
        if (!/^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,16})?$/i.test(u2)) return json(res, 400, { error: 'فایل برچسب نامعتبر است' })
        const item = { id: uid(), url: u2, emoji: String(body.emoji || '⭐').slice(0, 8) }
        pack.items.push(item)
        if (!pack.icon) pack.icon = item.url
        save()
        pushToUser(pack.authorId, { t: 'stickers.updated', d: { packId: pack.id } })
        return json(res, 200, { pack: packDto(pack) })
      }

      if (p === '/api/stickers/remove' && req.method === 'POST') {
        const got = packFor(body.packId)
        if (got.error) return json(res, got.status, { error: got.error })
        const pack = got.pack
        pack.items = pack.items.filter(it => it.id !== body.itemId)
        if (pack.icon && !pack.items.some(it => it.url === pack.icon)) pack.icon = pack.items[0] ? pack.items[0].url : null
        save()
        return json(res, 200, { pack: packDto(pack) })
      }

      if (p === '/api/stickers/pack/update' && req.method === 'POST') {
        const got = packFor(body.packId)
        if (got.error) return json(res, got.status, { error: got.error })
        const pack = got.pack
        if (body.title !== undefined) {
          const t = String(body.title || '').trim().slice(0, 48)
          if (t) pack.title = t
        }
        if (body.public !== undefined) pack.public = !!body.public
        if (body.icon !== undefined && /^\/uploads\//.test(String(body.icon || ''))) pack.icon = String(body.icon)
        save()
        return json(res, 200, { pack: packDto(pack) })
      }

      if (p === '/api/stickers/delete' && req.method === 'POST') {
        const idx = db.stickerPacks.findIndex(pk => pk.id === body.packId)
        if (idx < 0) return json(res, 404, { error: 'بسته یافت نشد' })
        const target = db.stickerPacks[idx]
        if (target.authorId !== user.id && !user.superAdmin) {
          return json(res, 403, { error: 'دسترسی ندارید' })
        }
        if (target.isDefault) return json(res, 400, { error: 'بستهٔ پیش‌فرض حذف نمی‌شود' })
        db.stickerPacks.splice(idx, 1)
        for (const uidKey of Object.keys(db.stickerInstalls)) {
          db.stickerInstalls[uidKey] = (db.stickerInstalls[uidKey] || []).filter(x => x !== body.packId)
        }
        save()
        if (target.authorId !== user.id) {
          pushToUser(target.authorId, { t: 'stickers.updated', d: { packId: target.id, deleted: true } })
        }
        return json(res, 200, { ok: true })
      }

      if (p === '/api/stickers/install' && req.method === 'POST') {
        const pack = db.stickerPacks.find(pk => pk.id === body.packId || pk.slug === body.slug)
        if (!pack) return json(res, 404, { error: 'بسته یافت نشد' })
        if (!pack.public && pack.authorId !== user.id) return json(res, 403, { error: 'این بسته خصوصی است' })
        const list = (db.stickerInstalls[user.id] = db.stickerInstalls[user.id] || [])
        const on = body.install === undefined ? true : !!body.install
        const has = list.includes(pack.id)
        if (on && !has) list.push(pack.id)
        if (!on && has) db.stickerInstalls[user.id] = list.filter(x => x !== pack.id)
        save()
        return json(res, 200, { ok: true, installed: on, pack: packDto(pack) })
      }

      if (p === '/api/stickers/recent' && req.method === 'POST') {
        const u3 = String((body.sticker || {}).url || '')
        if (!/^\/uploads\//.test(u3)) return json(res, 400, { error: 'نامعتبر' })
        const list = (db.stickerRecent[user.id] || []).filter(s => s.url !== u3)
        list.unshift({ url: u3, emoji: String((body.sticker || {}).emoji || '').slice(0, 8), packId: String((body.sticker || {}).packId || '').slice(0, 64) })
        db.stickerRecent[user.id] = list.slice(0, 40)
        save()
        return json(res, 200, { ok: true })
      }

      if (p === '/api/export' && req.method === 'GET') {
        const myChats = db.chats.filter(c => !c.secret && (c.members === 'all' || c.members.includes(user.id)))
        const out = {
          exportedAt: new Date().toISOString(),
          appVersion: APP_VERSION,
          user: publicUser(user),
          chats: myChats.map(c => ({
            id: c.id,
            type: c.type,
            title: c.title || null,
            createdAt: c.createdAt,
            messages: (db.messages[c.id] || []).filter(m => !m.deleted).map(m => ({
              seq: m.seq,
              author: authorName(m.authorId),
              authorId: m.authorId,
              text: m.text || '',
              media: m.media || null,
              poll: m.poll || null,
              sentAt: new Date(m.sentAt).toISOString(),
              editedAt: m.editedAt ? new Date(m.editedAt).toISOString() : null,
            })),
          })),
          contacts: (db.contacts[user.id] || []).map(id => authorName(id)),
          folders: (db.folders[user.id] || []),
        }
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'content-disposition': 'attachment; filename="messenger-backup.json"',
          'access-control-allow-origin': '*',
        })
        return res.end(JSON.stringify(out, null, 2))
      }

      if (p === '/api/import' && req.method === 'POST') {
        const back = body && (body.backup || body)
        if (!back || !Array.isArray(back.chats)) return json(res, 400, { error: 'فایل پشتیبان معتبر نیست' })

        if (Array.isArray(back.folders)) {
          db.folders[user.id] = back.folders.slice(0, 40)
        }
        if (Array.isArray(back.contacts)) {
          const byName = new Map(db.users.map(u => [String(u.name || ''), u.id]))
          const ids = db.contacts[user.id] = db.contacts[user.id] || []
          for (const nm of back.contacts) {
            const id = byName.get(String(nm || ''))
            if (id && id !== user.id && !ids.includes(id)) ids.push(id)
          }
        }

        /* The transcript lands in its own chat so nothing live is disturbed. */
        let restored = 0
        const chat = {
          id: uid(), type: 'group', members: [user.id],
          title: 'بازگردانی‌شده' + ' — ' + new Date().toISOString().slice(0, 10),
          creatorId: user.id, admins: [user.id], lastSeq: 0, createdAt: Date.now()
        }
        db.chats.push(chat)
        const out = db.messages[chat.id] = []
        for (const c of back.chats.slice(0, 200)) {
          const msgs = Array.isArray(c.messages) ? c.messages : []
          if (!msgs.length) continue
          out.push({
            seq: ++chat.lastSeq, authorId: SYS_ID, sentAt: Date.now(),
            text: '── ' + String(c.title || c.type || '') + ' ──', system: true
          })
          for (const m of msgs.slice(0, 5000)) {
            const at = Date.parse(m.sentAt || '') || Date.now()
            out.push({
              seq: ++chat.lastSeq, authorId: user.id, sentAt: at,
              text: '[' + String(m.author || '') + '] ' + String(m.text || ''),
              imported: true
            })
            restored++
          }
        }
        save()
        pushToUser(user.id, { t: 'chat.created', d: {chatId:chat.id} })
        return json(res, 200, { ok: true, chatId: chat.id, messages: restored })
      }

      if (p === '/api/markUnread' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const reads = (db.reads[chat.id] = db.reads[chat.id] || {})
        reads[user.id] = Math.max(0, chat.lastSeq - 1)
        save()
        pushToUser(user.id, { t: 'msg.read', d: { chatId: chat.id, userId: user.id, maxSeq: reads[user.id] } })
        return json(res, 200, { ok: true, maxSeq: reads[user.id] })
      }

      if (p === '/api/call' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if(chat.secret && body.mode==='pcm')secretError('SECRET_VOICE_RELAY_UNSUPPORTED',400)
        if (chat.type !== 'private') return json(res, 400, { error: 'تماس فقط در گفتگوی خصوصی ممکن است' })
        const kind = String(body.kind || '')
        if (!['offer', 'answer', 'ice', 'end', 'ring', 'busy'].includes(kind)) return json(res, 400, { error: 'نوع سیگنال نامعتبر' })
        const peerId = (chat.members || []).find(id => id !== user.id)
        if (!peerId) return json(res, 400, { error: 'مخاطب پیدا نشد' })
        if (blockedEither(peerId,user.id)) return json(res,403,{error:'CALL_BLOCKED',message:'امکان برقراری تماس با این کاربر نیست'})
        if (['offer', 'ring'].includes(kind) && !privacyAllows(peerId,user.id,'callsFrom')) {
          return json(res,403,{error:'CALL_NOT_ALLOWED',message:'این کاربر دریافت تماس را در تنظیمات حریم خصوصی محدود کرده است'})
        }
        pushToUser(peerId, {
          t: 'call',
          d: {
            chatId: chat.id,
            kind,
            video: !!body.video,
            callId: String(body.callId || ''),
            mode: String(body.mode || ''),
            from: publicUser(user),
            payload: body.payload || null,
          },
        })
        callLogSignal(chat, user, kind, body)
        return json(res, 200, { ok: true })
      }

      if(p.startsWith('/api/voice/')){
        const cid=String(body.callId || url.searchParams.get('callId') || '').replace(/#v$/,'')
        const rec=[...CALLS.values()].find(c=>c.callId===cid)
        if(rec){const cc=findChatOf(user,rec.chatId);if(!cc)secretError('NOT_A_MEMBER',403);if(cc.secret)secretError('SECRET_VOICE_RELAY_UNSUPPORTED',400)}
      }
      if (p === '/api/voice/push' && req.method === 'POST') {
        const callId = String(body.callId || '').slice(0, 64)
        const data = String(body.data || '')
        if (!callId || !data) return json(res, 400, { error: 'دادهٔ صدا نامعتبر است' })
        if (data.length > VOICE_MAX_CHUNK) return json(res, 413, { error: 'قطعهٔ صدا بزرگ است' })
        const room = voiceRoom(callId)
        let lane = room.lanes.get(user.id)
        if (!lane) {
          lane = { seq: 0, chunks: [] }
          room.lanes.set(user.id, lane)
        }
        lane.seq += 1
        lane.chunks.push({ seq: lane.seq, data })
        /* a "#v" room carries camera frames: only the freshest one is worth keeping */
        const keep = callId.endsWith(VIDEO_LANE) ? 2 : VOICE_KEEP
        if (lane.chunks.length > keep) lane.chunks.splice(0, lane.chunks.length - keep)
        room.at = Date.now()
        return json(res, 200, { ok: true, seq: lane.seq })
      }

      if (p === '/api/voice/pull' && req.method === 'GET') {
        const callId = String(url.searchParams.get('callId') || '').slice(0, 64)
        const since = Math.max(0, Number(url.searchParams.get('since')) || 0)
        const room = VOICE.get(callId)
        if (!room) return json(res, 200, { chunks: [], last: since })
        room.at = Date.now()
        let last = since
        const out = []
        for (const [uid, lane] of room.lanes) {
          if (uid === user.id) continue
          for (const c of lane.chunks) {
            if (c.seq > since) {
              out.push(c.data)
              if (c.seq > last) last = c.seq
            }
          }
        }
        const cap = callId.endsWith(VIDEO_LANE) ? 1 : VOICE_MAX_PULL
        return json(res, 200, { chunks: out.slice(-cap), last })
      }

      if (p === '/api/voice/end' && req.method === 'POST') {
        VOICE.delete(String(body.callId || '').slice(0, 64))
        return json(res, 200, { ok: true })
      }

      /* ---------- group calls: roster + signalling relay ---------- */
      if (p === '/api/calls' && req.method === 'GET') {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 60))
        const calls=callLogFor(user,limit)
        return json(res,200,{calls,unreadMissed:callLogFor(user,4000).filter(c=>c.unread).length,readAt:(db.callReadAt || {})[user.id] || 0})
      }

      if ((p==='/api/calls/clear' || p==='/api/calls/read') && req.method==='POST') {
        db.callReadAt=db.callReadAt || {};db.callReadAt[user.id]=Date.now()
        if(p.endsWith('/clear')){db.callClearAt=db.callClearAt || {};db.callClearAt[user.id]=Date.now()}
        save();pushToUser(user.id,{t:'calls.read',d:{readAt:db.callReadAt[user.id],unreadMissed:0}})
        return json(res,200,{ok:true,unreadMissed:0,readAt:db.callReadAt[user.id]})
      }

      if (p === '/api/gcall' && req.method === 'GET') {
        gcallSweep()
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 200, { call: null })
        return json(res, 200, { call: gcallState(chat.id) })
      }

      if (p === '/api/gcall' && req.method === 'POST') {
        gcallSweep()
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو پیدا نشد' })
        if (chat.type !== 'group' && chat.type !== 'channel') {
          return json(res, 400, { error: 'تماس گروهی فقط در گروه و کانال است' })
        }
        const kind = String(body.kind || '')
        const boss = canModerate(chat,user.id,'manageCall')
        let room = GCALL.get(chat.id)

        if (kind === 'start' || kind === 'join') {
          if (!room) {
            if (kind === 'start' && !boss && chat.type === 'channel') {
              return json(res, 403, { error: 'دسترسی ندارید' })
            }
            room = {
              callId: 'g' + Math.random().toString(36).slice(2, 10),
              video: !!body.video,
              startedBy: user.id,
              startedAt: Date.now(),
              at: Date.now(),
              parts: new Map()
            }
            GCALL.set(chat.id, room)
          }
          if (room.parts.size >= GCALL_MAX && !room.parts.has(user.id)) {
            return json(res, 429, { error: 'ظرفیت تماس پر است' })
          }
          if (!room.parts.has(user.id)) {
            room.parts.set(user.id, { muted: false, cam: !!body.video, hand: false, pcm: !!body.pcm, at: Date.now() })
          }
          room.at = Date.now()
          const st = gcallState(chat.id)
          broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'join', userId: user.id, from: publicUser(user) }, st) })
          return json(res, 200, { ok: true, call: st, isAdmin: boss })
        }

        if (!room) return json(res, 200, { ok: true, call: null })
        room.at = Date.now()
        if (room.parts.size > (room.peak || 0)) room.peak = room.parts.size

        if (kind === 'leave') {
          room.parts.delete(user.id)
          if (!room.parts.size) {
            GCALL.delete(chat.id)
            gcallLog(chat, room)
            broadcastChat(chat, { t: 'gcall', d: { kind: 'ended', chatId: chat.id, callId: room.callId } })
            return json(res, 200, { ok: true, call: null })
          }
          broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'leave', userId: user.id }, gcallState(chat.id)) })
          return json(res, 200, { ok: true, call: gcallState(chat.id) })
        }

        if (kind === 'signal') {
          const to = String(body.toId || '')
          if (!to || !room.parts.has(to)) return json(res, 200, { ok: true })
          if (isBlocked(to, user.id)) return json(res, 403, { error: 'دسترسی مسدود است' })
          pushToUser(to, {
            t: 'gcall',
            d: {
              kind: 'signal',
              chatId: chat.id,
              callId: room.callId,
              sub: String(body.sub || ''),
              from: user.id,
              payload: body.payload || null
            }
          })
          return json(res, 200, { ok: true })
        }

        if (kind === 'state') {
          const me = room.parts.get(user.id)
          if (!me) return json(res, 200, { ok: true, call: gcallState(chat.id) })
          if (body.muted != null) me.muted = !!body.muted
          if (body.cam != null) me.cam = !!body.cam
          if (body.hand != null) me.hand = !!body.hand
          /* a native client speaks PCM over the relay instead of WebRTC */
          if (body.pcm != null) me.pcm = !!body.pcm
          broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'state', userId: user.id }, gcallState(chat.id)) })
          return json(res, 200, { ok: true, call: gcallState(chat.id) })
        }

        /* moderation: only the chat creator and its admins */
        if (kind === 'mute' || kind === 'kick' || kind === 'end' || kind === 'muteAll') {
          if (!boss) return json(res, 403, { error: 'دسترسی ندارید' })

          if (kind === 'end') {
            GCALL.delete(chat.id)
            gcallLog(chat, room, user.id)
            broadcastChat(chat, { t: 'gcall', d: { kind: 'ended', chatId: chat.id, callId: room.callId, by: user.id } })
            return json(res, 200, { ok: true, call: null })
          }

          if (kind === 'muteAll') {
            for (const [id, st] of room.parts) if (id !== user.id) st.muted = true
            broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'force', by: user.id, all: true, muted: true }, gcallState(chat.id)) })
            return json(res, 200, { ok: true, call: gcallState(chat.id) })
          }

          const target = String(body.userId || '')
          const st = room.parts.get(target)
          if (!st) return json(res, 404, { error: 'این کاربر در تماس نیست' })
          if (isCreator(chat, target) && !isCreator(chat, user.id)) {
            return json(res, 403, { error: 'دسترسی ندارید' })
          }

          if (kind === 'mute') {
            st.muted = body.muted == null ? true : !!body.muted
            broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'force', by: user.id, userId: target, muted: st.muted }, gcallState(chat.id)) })
            return json(res, 200, { ok: true, call: gcallState(chat.id) })
          }

          room.parts.delete(target)
          pushToUser(target, { t: 'gcall', d: { kind: 'kicked', chatId: chat.id, callId: room.callId, by: user.id } })
          if (!room.parts.size) {
            GCALL.delete(chat.id)
            gcallLog(chat, room, user.id)
            broadcastChat(chat, { t: 'gcall', d: { kind: 'ended', chatId: chat.id, callId: room.callId } })
            return json(res, 200, { ok: true, call: null })
          }
          broadcastChat(chat, { t: 'gcall', d: Object.assign({ kind: 'leave', userId: target, by: user.id }, gcallState(chat.id)) })
          return json(res, 200, { ok: true, call: gcallState(chat.id) })
        }

        return json(res, 400, { error: 'نوع نامعتبر' })
      }

      if (p === '/api/users') {
        if (url.searchParams.get('all')) {
          if (user.superAdmin) {
            return json(res, 200, { users: db.users.filter(u => u.id !== user.id && !u.banned && !u.deleted).map(publicUser) })
          }
          const allow = new Set(db.contacts[user.id] || [])
          for (const ch of db.chats) {
            if (ch.id === 'public' || ch.isPublic || ch.members === 'all') continue
            const ids = Array.isArray(ch.members) ? ch.members : (ch.memberIds || [])
            if (!ids.includes(user.id)) continue
            for (const id of ids) if (id !== user.id) allow.add(id)
          }
          const list = db.users.filter(u2 => u2.id !== user.id && !u2.banned && !u2.deleted && allow.has(u2.id)).map(publicUser)
          return json(res, 200, { users: list, limited: true })
        }
        const q = String(url.searchParams.get('q') || '').trim().toLowerCase()
        if (!q) return json(res, 200, { users: [] })
        const contacts = db.contacts[user.id] || []
        const users = db.users.filter(u2 => {
          if (u2.id === user.id || u2.banned) return false
          if (u2.username === q.replace(/^@/, '')) return true
          if (contacts.includes(u2.id) && u2.name.toLowerCase().includes(q)) return true
          return false
        }).slice(0, 10).map(publicUser)
        return json(res, 200, { users, exactOnly: !user.superAdmin })
      }

      if (p === '/api/report' && req.method === 'POST') {
        if((db.chats.find(c=>c.id===body.chatId) || {}).secret)secretError('SECRET_REPORT_UNSUPPORTED',400)
        db.reports = db.reports || []
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const msg = (db.messages[chat.id] || []).find(x => x.seq === body.seq)
        if (!msg) return json(res, 404, { error: 'پیام یافت نشد' })
        const reasons = ['spam', 'violence', 'porn', 'child', 'fake', 'illegal', 'other', 'explicit']
        const rawReason = String(body.reason || '').trim()
        if (!reasons.includes(rawReason)) return json(res, 400, { error: 'دلیل گزارش نامعتبر است' })
        const reason = rawReason === 'explicit' ? 'porn' : rawReason
        if (msg.authorId === user.id) return json(res, 400, { error: 'پیام خودتان را نمی‌توانید گزارش کنید' })
        if (db.reports.some(r => r.byId === user.id && r.chatId === chat.id && r.seq === msg.seq)) {
          return json(res, 200, { ok: true, duplicate: true })
        }
        db.reports.push({
          id: uid(), chatId: chat.id, chatTitle: chat.title || 'گفتگوی خصوصی', seq: msg.seq,
          byId: user.id, byName: user.name,
          authorId: msg.authorId, authorName: (db.users.find(u2 => u2.id === msg.authorId) || {}).name || '?',
          reason, note: String(body.note || '').slice(0, 300),
          text: String(msg.text || '').slice(0, 300),
          media: msg.media || null,
          at: Date.now(), resolved: false
        })
        if (db.reports.length > 1000) db.reports = db.reports.slice(-1000)
        save()
        return json(res, 200, { ok: true })
      }

      if (p.startsWith('/api/admin/')) {
        if (!user.superAdmin) return json(res, 403, { error: 'فقط سوپرادمین دسترسی دارد' })
        db.reports = db.reports || []

        if (p === '/api/admin/stats') {
          let msgCount = 0
          let mediaCount = 0
          const dayAgo = Date.now() - 86400000
          let msgToday = 0
          for (const k in db.messages) {
            const arr = db.messages[k]
            msgCount += arr.length
            for (const m of arr) {
              if (m.media) mediaCount++
              if ((m.sentAt || 0) > dayAgo) msgToday++
            }
          }
          return json(res, 200, {
            users: db.users.length,
            banned: db.users.filter(u2 => u2.banned).length,
            admins: db.users.filter(u2 => u2.superAdmin).length,
            chats: db.chats.length,
            groups: db.chats.filter(c => c.type === 'group').length,
            channels: db.chats.filter(c => c.type === 'channel').length,
            privates: db.chats.filter(c => c.type === 'private').length,
            messages: msgCount,
            media: mediaCount,
            msgToday: msgToday,
            today: db.users.filter(u2 => (u2.createdAt || 0) > dayAgo).length,
            reports: db.reports.filter(r => !r.resolved).length,
            reportsAll: db.reports.length,
            online: onlineUserIds().length,
            runtime: 'node',
            version: APP_VERSION || '',
            uptime: Math.round(process.uptime()),
            memoryMb: Math.round(process.memoryUsage().heapUsed / 1e6)
          })
        }

        if (p === '/api/admin/users') {
          const q = String(url.searchParams.get('q') || '').trim().toLowerCase().replace(/^@/, '')
          const list = db.users
            .filter(u2 => !q || String(u2.username || '').toLowerCase().includes(q) ||
              String(u2.name || '').toLowerCase().includes(q) || u2.id === q)
            .map(u2 => ({
              ...publicUser(u2),
              superAdmin: !!u2.superAdmin, banned: !!u2.banned && !u2.deleted, banReason: u2.banReason || null,
              createdAt: u2.createdAt, lastSeen: u2.lastSeen,
              sessions: ((db.devices || {})[u2.id] || []).length,
              chats: db.chats.filter(c => c.members !== 'all' && c.members.includes(u2.id)).length,
              isMe: u2.id === user.id
            }))
          return json(res, 200, { users: list })
        }

        if (p === '/api/admin/ban' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          if (t.superAdmin) return json(res, 400, { error: 'سوپرادمین را نمی‌توان مسدود کرد' })
          t.banned = !!body.banned
          t.banReason = t.banned ? String(body.reason || '').slice(0, 200) : null
          t.bannedAt = t.banned ? Date.now() : null
          if (t.banned) {
            t.tokenVersion = (t.tokenVersion || 0) + 1
            db.devices[t.id] = []
            pushToUser(t.id, { t: 'account.banned', d: { reason: t.banReason } })
          }
          save()
          return json(res, 200, { ok: true, banned: t.banned })
        }

        if (p === '/api/admin/promote' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          const sup = !!body.superAdmin
          if (!sup && t.id === user.id) return json(res, 400, { error: 'نمی‌توانید دسترسی خودتان را بردارید' })
          t.superAdmin = sup
          save()
          pushToUser(t.id, { t: 'account.role', d: { superAdmin: sup } })
          return json(res, 200, { ok: true, superAdmin: sup })
        }

        if (p === '/api/admin/logout' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          t.tokenVersion = (t.tokenVersion || 0) + 1
          db.devices[t.id] = []
          pushToUser(t.id, { t: 'account.logout', d: {} })
          save()
          return json(res, 200, { ok: true })
        }

        if (p === '/api/admin/badge' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          const b = body.badge ? String(body.badge).trim().slice(0, 32) : null
          t.badge = b
          save()
          broadcastAll({ t: 'user.updated', d: { user: publicUser(t) } })
          return json(res, 200, { ok: true, badge: b })
        }

        if (p === '/api/admin/reports') {
          return json(res, 200, { reports: db.reports.slice().reverse().slice(0, 200) })
        }

        if (p === '/api/admin/reports/resolve' && req.method === 'POST') {
          const r = db.reports.find(x => x.id === body.id)
          if (r) {
            r.resolved = true; r.resolvedAt = Date.now(); save()
            if (r.byId) {
              sysNotify(r.byId, 'گزارش شما دربارهٔ پیام در گفتگوی مربوطه توسط تیم مدیریت بررسی و رسیدگی شد. از همکاری شما سپاسگزاریم.')
            }
            if (r.authorId && r.authorId !== 'sysbot') {
              sysNotify(r.authorId, '⚠️ اخطار مدیریت: یکی از پیام‌های شما به دلیل نقض قوانین گزارش و توسط تیم نظارت تأیید شد. لطفاً در ارسال محتوا دقت فرمایید.\n\n⚠️ Warning: One of your messages was reported and confirmed for violating community rules. Please adhere to the guidelines.')
            }
          }
          return json(res, 200, { ok: true })
        }


        if (p === '/api/admin/edit' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          if (body.name != null) {
            const nm = String(body.name).trim()
            if (nm.length < 2) return json(res, 400, { error: 'نام باید دست‌کم ۲ نویسه باشد' })
            t.name = nm.slice(0, 64)
          }
          if (body.username != null) {
            const un = normUser(body.username)
            if (un) {
              if (!/^[a-z0-9_]{3,32}$/.test(un)) return json(res, 400, { error: 'شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)' })
              if (db.users.some(u2 => u2.id !== t.id && normUser(u2.username) === un)) return json(res, 400, { error: 'این شناسه قبلاً گرفته شده است' })
            }
            t.username = un
          }
          if (body.about != null) t.bio = String(body.about).slice(0, 300)
          if (body.pass) {
            const pw = String(body.pass)
            if (pw.length < 4) return json(res, 400, { error: 'رمز باید دست‌کم ۴ نویسه باشد' })
            t.salt = crypto.randomBytes(16).toString('hex')
            t.passHash = hashPass(pw, t.salt)
            t.passChangedAt = Date.now()
            t.tokenVersion = (t.tokenVersion || 0) + 1
            db.devices[t.id] = []
            pushToUser(t.id, { t: 'account.logout', d: {} })
          }
          save()
          return json(res, 200, { ok: true })
        }

        if (p === '/api/admin/delete' && req.method === 'POST') {
          const t = db.users.find(u2 => u2.id === body.userId)
          if (!t) return json(res, 404, { error: 'کاربر یافت نشد' })
          if (t.superAdmin) return json(res, 400, { error: 'سوپرادمین را نمی‌توان حذف کرد' })
          const id = t.id
          db.users = db.users.filter(u2 => u2.id !== id)
          for (const c of db.chats) {
            if (Array.isArray(c.members)) c.members = c.members.filter(m => m !== id)
            if (Array.isArray(c.admins)) c.admins = c.admins.filter(m => m !== id)
          }
          for (const k in db.reads) if (db.reads[k]) delete db.reads[k][id]
          delete db.contacts[id]
          delete db.hidden[id]
          delete db.mentions[id]
          if (db.devices) delete db.devices[id]
          pushToUser(id, { t: 'account.logout', d: {} })
          for (const k in db.contacts) if (Array.isArray(db.contacts[k])) db.contacts[k] = db.contacts[k].filter(x => x !== id)
          db.reports = db.reports.filter(r => r.byId !== id)
          save()
          return json(res, 200, { ok: true })
        }

        if (p === '/api/admin/chats') {
          const q = String(url.searchParams.get('q') || '').trim().toLowerCase()
          const list = db.chats
            .filter(c => !q || String(c.title || '').toLowerCase().includes(q) || c.id === q)
            .slice(0, 200)
            .map(c => ({
              id: c.id, type: c.type, title: c.title || '', avatar: c.avatar || '',
              ownerId: c.creatorId || '', isPublic: c.members === 'all' || !!c.isPublic,
              lastSeq: c.lastSeq || 0, createdAt: c.createdAt || 0,
              members: c.members === 'all' ? db.users.length : (c.members || []).length
            }))
          return json(res, 200, { chats: list })
        }

        if (p === '/api/admin/chat/delete' && req.method === 'POST') {
          const id = String(body.chatId || '')
          if (id === 'public') return json(res, 400, { error: 'کانال عمومی حذف نمی‌شود' })
          const c = db.chats.find(x => x.id === id)
          if (!c) return json(res, 404, { error: 'گفتگو یافت نشد' })
          db.chats = db.chats.filter(x => x.id !== id)
          delete db.messages[id]
          delete db.reads[id]
          delete db.readAt[id]
          db.reports = db.reports.filter(r => r.chatId !== id)
          save()
          return json(res, 200, { ok: true })
        }

        if (p === '/api/admin/message/delete' && req.method === 'POST') {
          const c = db.chats.find(x => x.id === String(body.chatId || ''))
          if (!c) return json(res, 404, { error: 'گفتگو یافت نشد' })
          const m = (db.messages[c.id] || []).find(x => x.seq === Number(body.seq))
          if (!m) return json(res, 404, { error: 'پیام یافت نشد' })
          m.deleted = true; m.text = null
          delete m.media; delete m.reactions; delete m.poll
          save()
          broadcastChat(c, { t: 'msg.deleted', d: { chatId: c.id, seq: m.seq, seqs: [m.seq] } })
          return json(res, 200, { ok: true })
        }

        /* An administrator can hand out an account even on a server where
           self-registration is closed. The password given here is temporary by
           design: the account is flagged, the client demands a new password at
           the first sign-in, and the flag clears once it is changed. */
        if (p === '/api/admin/users/create' && req.method === 'POST') {
          const username = String(body.username || '').trim().toLowerCase().replace(/^@/, '')
          const name = String(body.name || '').trim()
          const password = String(body.password || '')
          if (!/^[a-z0-9_]{3,32}$/.test(username)) {
            return json(res, 400, { error: 'نام کاربری باید ۳ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد' })
          }
          if (!name || name.length > 64) return json(res, 400, { error: 'نام نمایشی را وارد کنید' })
          if (password.length < 4) return json(res, 400, { error: 'رمز عبور حداقل ۴ کاراکتر باشد' })
          if (db.users.some(u => String(u.username || '').toLowerCase() === username)) {
            return json(res, 409, { error: 'این نام کاربری قبلاً گرفته شده' })
          }
          const salt = crypto.randomBytes(16).toString('hex')
          const phrase = makePhrase(12)
          const recSalt = crypto.randomBytes(16).toString('hex')
          const fresh = {
            id: uid(), username, name, salt, passHash: hashPass(password, salt),
            avatar: null, photos: [], createdAt: Date.now(), lastSeen: null,
            tokenVersion: 0, revokedSessions: [],
            recSalt, recHash: hashPhrase(phrase, recSalt), recCreatedAt: Date.now(), recSavedAt: null,
            loginHistory: [],
            phone: '', phoneHash: '', phoneCountry: '', phoneDiscoverable: true,
            superAdmin: false, banned: false, banReason: null, bannedAt: null,
            mustChangePassword: true, createdByAdmin: user.id
          }
          db.users.push(fresh)
          try {
            sysNotify(fresh.id,
              'حساب شما توسط مدیر ساخته شد. 🔑\n\n' +
              'رمزی که به شما داده شده موقت است و مدیر هم آن را می‌داند؛ ' +
              'برای امنیت حسابتان همین الان از تنظیمات ← امنیت، گذرواژه را عوض کنید.\n\n' +
              '• شناسهٔ شما: @' + fresh.username)
          } catch (e) { }
          save()
          return json(res, 200, {
            ok: true,
            user: publicUser(fresh),
            recoveryPhrase: phrase,
            mustChangePassword: true
          })
        }

        if (p === '/api/admin/settings' && req.method === 'GET') {
          return json(res, 200, {
            settings: shownSettings(),
            purgePlan: db.purgePlan || null,
            users: db.users.filter(u => !u.deleted).length,
            version: APP_VERSION
          })
        }

        if (p === '/api/admin/settings' && req.method === 'POST') {
          if (body.allowRegister !== undefined) db.settings.allowRegister = !!body.allowRegister
          if (body.allowStories !== undefined) db.settings.allowStories = !!body.allowStories
          if (body.maxAccountsPerDevice !== undefined) {
            db.settings.maxAccountsPerDevice = Math.max(1, Math.min(3, Number(body.maxAccountsPerDevice) || 1))
          }
          if (body.retentionDays !== undefined) {
            db.settings.retentionDays = Math.max(0, Math.min(3650, Number(body.retentionDays) || 0))
          }
          if (body.minVersionCode !== undefined) db.settings.minVersionCode = Math.max(0, Number(body.minVersionCode) || 0)
          if (body.forceUpdate !== undefined) db.settings.forceUpdate = !!body.forceUpdate
          if (body.linkPreviews !== undefined) db.settings.linkPreviews = !!body.linkPreviews
          if (body.linkPreviewLan !== undefined) db.settings.linkPreviewLan = !!body.linkPreviewLan
          if (body.translate !== undefined) db.settings.translate = ['google', 'libre', 'off'].includes(String(body.translate)) ? String(body.translate) : 'google'
          if (body.translateUrl !== undefined) db.settings.translateUrl = /^https?:\/\/[^\s]{3,300}$/i.test(String(body.translateUrl).trim()) ? String(body.translateUrl).trim() : ''
          if (body.translateKey !== undefined) db.settings.translateKey = String(body.translateKey || '').slice(0, 200)
          save()
          return json(res, 200, { ok: true, settings: shownSettings() })
        }

        /* Tell everyone what is about to be deleted, and when, so there is
           time to take a backup. The plan is stored so the panel can show
           it and so the warning can be withdrawn. */
        if (p === '/api/admin/purge/warn' && req.method === 'POST') {
          const after = Number(body.after || 0)
          const before = Number(body.before || 0)
          if (!before || before <= after) return json(res, 400, { error: 'بازهٔ زمانی نامعتبر است' })
          const runAt = Number(body.at || 0) || (Date.now() + 86400000 * 3)
          db.purgePlan = {
            at: runAt, after, before,
            mediaOnly: !!body.mediaOnly,
            by: user.id, createdAt: Date.now()
          }
          const when = new Date(runAt).toISOString().slice(0, 10)
          const range = new Date(after || 0).toISOString().slice(0, 10) + ' — ' +
            new Date(before).toISOString().slice(0, 10)
          const text = String(body.text || '').trim().slice(0, 4000) ||
            ('پاک‌سازی پیام‌ها: ' + range + ' → ' + when)
          const nx = { kind: 'announce', id: uid(), title: 'پاک‌سازی پیام‌ها', body: text, at: Date.now(), from: user.id, pin: true }
          let sent = 0
          for (const u of db.users) {
            if (!u || u.id === SYS_ID || u.deleted) continue
            if (sysNotify(u.id, text, nx)) sent++
          }
          broadcastAll({ t: 'announce', d: nx })
          save()
          return json(res, 200, { ok: true, plan: db.purgePlan, delivered: sent })
        }

        if (p === '/api/admin/purge/cancel' && req.method === 'POST') {
          db.purgePlan = null
          save()
          return json(res, 200, { ok: true })
        }

        /* Delete messages inside a date range. Always run with dryRun first
           from the panel: it reports the counts without touching anything. */
        if (p === '/api/admin/purge' && req.method === 'POST') {
          const after = Number(body.after || 0)
          const before = Number(body.before || 0)
          if (!before || before <= after) return json(res, 400, { error: 'بازهٔ زمانی نامعتبر است' })
          const mediaOnly = !!body.mediaOnly
          const dry = body.dryRun !== false
          if (!dry && body.confirm !== 'PURGE') return json(res, 400, { error: 'برای انجام این کار باید تأیید کنید' })

          let hitMsgs = 0
          let hitMedia = 0
          const touched = []
          for (const chatId of Object.keys(db.messages || {})) {
            const list = db.messages[chatId] || []
            let n = 0
            for (const m of list) {
              if (!m || m.deleted) continue
              const at = Number(m.sentAt || 0)
              if (at < after || at > before) continue
              if (mediaOnly && !m.media) continue
              n++
              hitMsgs++
              if (m.media) hitMedia++
              if (dry) continue
              if (m.media) { try { burnMediaFile(m.media) } catch (e) {} }
              if (mediaOnly) { m.media = null } else {
                m.deleted = true
                m.text = ''
                m.media = null
                m.poll = null
              }
            }
            if (n) touched.push({ chatId, count: n })
          }

          if (!dry) {
            db.purgePlan = null
            save()
            /* Every open client rebuilds its history rather than keeping
               rows that no longer exist on the server. */
            broadcastAll({ t: 'purged', d: { after, before, mediaOnly, messages: hitMsgs } })
          }
          return json(res, 200, {
            ok: true, dryRun: dry, messages: hitMsgs, media: hitMedia,
            chats: touched.length, detail: touched.slice(0, 200)
          })
        }

        /* A snapshot that /api/admin/db-import can put back. */
        if (p === '/api/admin/db-export' && req.method === 'GET') {
          res.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': 'attachment; filename="messenger-snapshot.json"',
            'access-control-allow-origin': '*'
          })
          return res.end(JSON.stringify({
            kind: 'messenger-snapshot',
            version: APP_VERSION,
            at: new Date().toISOString(),
            db
          }))
        }

        if (p === '/api/admin/db-import' && req.method === 'POST') {
          const snap = body && body.db
          if (!snap || !Array.isArray(snap.users) || !Array.isArray(snap.chats)) {
            return json(res, 400, { error: 'فایل پشتیبان معتبر نیست' })
          }
          if (body.confirm !== 'REPLACE') return json(res, 400, { error: 'برای انجام این کار باید تأیید کنید' })
          /* Keep the running account signed in: without this the operator
             would lock themselves out mid-restore. */
          const keep = db.users.find(u => u.id === user.id)
          for (const k of Object.keys(snap)) db[k] = snap[k]
          db.settings = db.settings || {}
          if (keep && !db.users.some(u => u.id === keep.id)) db.users.push(keep)
          save()
          broadcastAll({ t: 'restored', d: { at: Date.now() } })
          return json(res, 200, { ok: true, users: db.users.length, chats: db.chats.length })
        }

        if (p === '/api/admin/broadcast' && req.method === 'POST') {
          const text = String(body.text || '').trim().slice(0, 4000)
          if (!text) return json(res, 400, { error: 'متن پیام خالی است' })
          const title = String(body.title || '').trim().slice(0, 200)
          const pin = body.pin !== false
          const at = Date.now()
          const announceId = uid()
          const target = String(body.target || 'all')
          const targetUserId = String(body.userId || '').trim()

          const nx = { kind: 'announce', id: announceId, title, body: text, at, from: user.id, pin }
          let sent = 0

          if (targetUserId) {
            const single = db.users.find(u => u.id === targetUserId || u.username === targetUserId.replace(/^@/, ''))
            if (!single) return json(res, 404, { error: 'کاربر مورد نظر یافت نشد' })
            if (sysNotify(single.id, text, nx)) sent++
            pushToUser(single.id, { t: 'announce', d: nx })
            return json(res, 200, { ok: true, delivered: sent, id: announceId, target: single.name })
          }

          const weekAgo = at - 7 * 86400000
          const monthAgo = at - 30 * 86400000

          for (const u of db.users) {
            if (!u || u.id === SYS_ID || u.deleted) continue
            if (target === 'week' && (u.createdAt || 0) < weekAgo) continue
            if (target === 'month' && Math.max(u.lastSeen || 0, u.createdAt || 0) < monthAgo) continue
            if (sysNotify(u.id, text, nx)) sent++
          }

          if (target === 'all') {
            broadcastAll({ t: 'announce', d: nx })
          } else {
            for (const u of db.users) {
              if (!u || u.id === SYS_ID || u.deleted) continue
              if (target === 'week' && (u.createdAt || 0) < weekAgo) continue
              if (target === 'month' && Math.max(u.lastSeen || 0, u.createdAt || 0) < monthAgo) continue
              pushToUser(u.id, { t: 'announce', d: nx })
            }
          }
          return json(res, 200, { ok: true, delivered: sent, id: announceId })
        }

        return json(res, 404, { error: 'مسیر مدیریتی یافت نشد' })
      }

      if (p === '/api/chats' && req.method === 'GET') {
        const hid = db.hidden[user.id] || []
        const dialogs = db.chats
          .filter(c => (c.members === 'all' || c.members.includes(user.id) || c.linkedChannelId || db.chats.some(ch => ch.type === 'channel' && ch.linkedChatId === c.id)) && !hid.includes(c.id))
          .filter(c => secretVisible(c, user.id, deviceOf(req)))
          .map(c => dialogFor(user, c))
        return json(res, 200, { chats: dialogs })
      }

      if (p === '/api/chats' && req.method === 'POST') {
        const pkey = String(body.peerId || body.userId || body.id || (body.peer && body.peer.id) || '').trim()
        const pname = String(body.username || (body.peer && body.peer.username) || '').trim().toLowerCase().replace(/^@/, '')
        let peer = pkey ? db.users.find(u => u.id === pkey) : null
        if (!peer && pname) peer = db.users.find(u => String(u.username || '').toLowerCase() === pname)
        if (!peer) return json(res, 404, { error: 'کاربر پیدا نشد' })
        if (peer.id === user.id) return json(res, 400, { error: 'برای گفتگو با خودتان از پیام‌های ذخیره‌شده استفاده کنید' })
        const wantSecret = !!body.secret
        const dev = deviceOf(req)
        /* Reuse a secret chat only on the device that negotiated it. Anywhere
           else this deliberately falls through and a fresh chat is created,
           because the old one could never be decrypted there. */
        let chat = db.chats.find(c => c.type === 'private' && c.members !== 'all' && !!c.secret === wantSecret &&
          c.members.includes(user.id) && c.members.includes(peer.id) &&
          (!wantSecret || secretVisible(c, user.id, dev)))
        if (!chat) {
          chat = { id: uid(), type: 'private', members: [user.id, peer.id], secret: wantSecret || undefined, devices: wantSecret ? {} : undefined, lastSeq: 0, createdAt: Date.now() }
          if (wantSecret) secretError('EXPLICIT_SECRET_HANDSHAKE_REQUIRED',409)
          db.chats.push(chat)
          db.messages[chat.id] = []
          save()
          /* both sides must see the fresh dialog at once - without this the
             peer only learns about a new (secret) chat on the next reload,
             which looked exactly like "the secret chat was never created" */
          for (const id of chat.members) pushToUser(id, { t: 'chat.created', d: { chatId: chat.id } })
        }
        if (wantSecret) secretError('EXPLICIT_SECRET_HANDSHAKE_REQUIRED',409)
        return json(res, 200, dialogFor(user, chat))
      }

      if (p === '/api/saved') {
        let chat = db.chats.find(c => c.type === 'saved' && c.members !== 'all' && c.members.length === 1 && c.members[0] === user.id)
        if (!chat) {
          chat = { id: uid(), type: 'saved', members: [user.id], lastSeq: 0, createdAt: Date.now() }
          db.chats.push(chat)
          db.messages[chat.id] = []
          save()
        }
        return json(res, 200, dialogFor(user, chat))
      }

      if (p === '/api/groups' && req.method === 'POST') {
        const title = String(body.title || '').trim()
        if (!title || title.length > 64) return json(res, 400, { error: 'نام گروه را وارد کنید' })
        const wanted = Array.isArray(body.memberIds) ? body.memberIds.filter(id => db.users.some(u => u.id === id && !u.deleted)) : []
        const declined = wanted.filter(id => !mayAddToChat(user.id, id))
        const ids = wanted.filter(id => !declined.includes(id))
        const members = [...new Set([user.id, ...ids])]
        const kind = body.kind === 'channel' ? 'channel' : 'group'
        let uname = String(body.username || '').trim().toLowerCase().replace(/^@/, '')
        const wantPublic = body.isPublic === undefined ? !!uname : !!body.isPublic
        if (wantPublic) {
          if (!uname) return json(res, 400, { error: 'شناسهٔ عمومی را وارد کنید' })
          if (!/^[a-z0-9_]{3,32}$/.test(uname)) return json(res, 400, { error: 'شناسه باید ۳ تا ۳۲ حرف انگلیسی، عدد یا زیرخط باشد' })
          if (['admin', 'support', 'system', 'telegram', 'me', 'saved', 'null', 'root'].includes(uname)) return json(res, 400, { error: 'این شناسه رزرو شده است' })
          if (db.users.some(u2 => String(u2.username || '').toLowerCase() === uname)) return json(res, 409, { error: 'این شناسه قبلاً گرفته شده است' })
          if (db.chats.some(c2 => String(c2.username || '').toLowerCase() === uname)) return json(res, 409, { error: 'این شناسه قبلاً گرفته شده است' })
        } else uname = ''
        const secret = !!body.secret && !wantPublic
        const chat = {perms:Object.fromEntries(MEMBER_RIGHTS.map(k=>[k,!['changeInfo','pinMessages'].includes(k)])),rights:{},restricted:{},titles:{},slowMode:0, id: uid(), type: kind, title, members, creatorId: user.id, admins: [user.id], avatar: null, username: uname || null, isPublic: !!wantPublic, secret: secret || undefined, lastSeq: 0, createdAt: Date.now() }
        db.chats.push(chat)
        db.messages[chat.id] = []
        save()
        for (const id of members) pushToUser(id, { t: 'chat.created', d: { chatId: chat.id } })
        const made = dialogFor(user, chat)
        if (declined.length) made.refused = declined.map(id => ({ id, name: authorName(id) }))
        return json(res, 200, made)
      }

      // Link or create discussion group for channel
      if (p === '/api/channels/link' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat || chat.type !== 'channel') return json(res, 404, { error: 'کانال یافت نشد' })
        if (!isAdmin(chat, user.id) && !user.superAdmin) return json(res, 403, { error: 'فقط مدیران کانال می‌توانند گروه بحث را مدیریت کنند' })

        const shouldCreate = !!body.createGroup
        const targetGroupId = body.linkedChatId ? String(body.linkedChatId).trim() : null

        if (shouldCreate) {
          const title = String(body.groupTitle || (chat.title + ' بحث و گفتگو')).trim()
          const newGroup = {
            perms: Object.fromEntries(MEMBER_RIGHTS.map(k => [k, !['changeInfo', 'pinMessages'].includes(k)])),
            rights: {},
            restricted: {},
            titles: {},
            slowMode: 0,
            id: uid(),
            type: 'group',
            title,
            members: [user.id],
            creatorId: user.id,
            admins: [user.id],
            avatar: chat.avatar || null,
            username: null,
            isPublic: false,
            linkedChannelId: chat.id,
            lastSeq: 0,
            createdAt: Date.now()
          }
          db.chats.push(newGroup)
          db.messages[newGroup.id] = []
          chat.linkedChatId = newGroup.id
          save()
          pushToUser(user.id, { t: 'chat.created', d: { chatId: newGroup.id } })
          broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, linkedChatId: newGroup.id, linkedChatTitle: newGroup.title } })
          return json(res, 200, { ok: true, linkedChatId: newGroup.id, group: dialogFor(user, newGroup) })
        } else if (targetGroupId) {
          const grp = db.chats.find(c => c.id === targetGroupId)
          if (!grp || grp.type !== 'group') return json(res, 400, { error: 'گروه نامعتبر است' })
          if (!isAdmin(grp, user.id) && !user.superAdmin) return json(res, 403, { error: 'باید در این گروه هم دسترسی مدیریت داشته باشید' })
          chat.linkedChatId = grp.id
          grp.linkedChannelId = chat.id
          save()
          broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, linkedChatId: grp.id, linkedChatTitle: grp.title } })
          return json(res, 200, { ok: true, linkedChatId: grp.id, group: dialogFor(user, grp) })
        } else {
          // Unlink
          if (chat.linkedChatId) {
            const oldGrp = db.chats.find(c => c.id === chat.linkedChatId)
            if (oldGrp) delete oldGrp.linkedChannelId
            delete chat.linkedChatId
            save()
            broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, linkedChatId: null, linkedChatTitle: null } })
          }
          return json(res, 200, { ok: true, linkedChatId: null })
        }
      }

      // Fetch comments for channel post
      if (p === '/api/comments' && req.method === 'GET') {
        const chatId = url.searchParams.get('chatId')
        const postSeq = Number(url.searchParams.get('postSeq')) || 0
        const chat = db.chats.find(c => c.id === chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const post = (db.messages[chat.id] || []).find(m => m.seq === postSeq)
        if (!post) return json(res, 404, { error: 'پست یافت نشد' })

        let comments = []
        let group = null
        if (chat.linkedChatId) {
          group = db.chats.find(c => c.id === chat.linkedChatId)
          if (group) {
            const allGroupMsgs = db.messages[group.id] || []
            comments = allGroupMsgs.filter(m =>
              !m.deleted && (m.threadPostSeq === postSeq || (post.discussionMsgSeq && m.replyTo === post.discussionMsgSeq))
            )
          }
        }

        return json(res, 200, {
          ok: true,
          post: withAuthor(post, user.id),
          comments: comments.map(c => withAuthor(c, user.id)),
          discussionChatId: group ? group.id : null,
          channelId: chat.id,
          postSeq
        })
      }

      // Post comment on channel post
      if (p === '/api/comments' && req.method === 'POST') {
        const chatId = body.chatId
        const postSeq = Number(body.postSeq) || 0
        const chat = findChatOf(user, chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const post = (db.messages[chat.id] || []).find(m => m.seq === postSeq)
        if (!post) return json(res, 404, { error: 'پست یافت نشد' })
        if (!chat.linkedChatId) return json(res, 400, { error: 'این کانال گروه بحث و گفتگو ندارد' })
        const group = db.chats.find(c => c.id === chat.linkedChatId)
        if (!group) return json(res, 404, { error: 'گروه گفتگوی متصل پیدا نشد' })

        // Add user to discussion group if not member yet
        if (!group.members.includes(user.id)) {
          group.members.push(user.id)
          pushToUser(user.id, { t: 'chat.created', d: { chatId: group.id } })
        }

        const text = String(body.text || '').trim()
        const media = validMedia(body.media)
        if (!text && !media) return json(res, 400, { error: 'متن دیدگاه را بنویسید' })

        const replyToSeq = Number(body.replyTo) || post.discussionMsgSeq || 0
        const commentMsg = {
          id: uid(),
          seq: ++group.lastSeq,
          authorId: user.id,
          text,
          media,
          replyTo: replyToSeq,
          threadPostSeq: post.seq,
          channelId: chat.id,
          sentAt: Date.now()
        }
        ;(db.messages[group.id] = db.messages[group.id] || []).push(commentMsg)
        ;(db.reads[group.id] = db.reads[group.id] || {})[user.id] = commentMsg.seq
        post.commentCount = (post.commentCount || 0) + 1
        save()

        const fullComment = withAuthor(commentMsg, user.id)
        broadcastChat(group, { t: 'msg.new', d: { chatId: group.id, message: fullComment } })
        broadcastChat(chat, { t: 'post.comment', d: { chatId: chat.id, postSeq: post.seq, commentCount: post.commentCount, lastComment: fullComment } })

        return json(res, 200, {
          ok: true,
          comment: fullComment,
          postSeq: post.seq,
          commentCount: post.commentCount
        })
      }

      if (p === '/api/messages' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        // Never expose expired media while waiting for the periodic cleanup tick.
        for (const m of (db.messages[chat.id] || [])) {
          if (!m.burned && m.expiresAt && m.expiresAt <= Date.now()) consumeTimedMessage(chat, m, m.openedBy)
        }
        const all = (db.messages[chat.id] || []).filter(m => visibleFor(m, user.id))
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 60))
        const beforeSeq = Number(url.searchParams.get('beforeSeq')) || 0
        const afterSeq = Number(url.searchParams.get('afterSeq')) || 0
        let list = all
        if (beforeSeq) list = all.filter(m => m.seq < beforeSeq)
        if (afterSeq) list = list.filter(m => m.seq > afterSeq)
        const page = beforeSeq ? list.slice(-limit) : list.slice(-limit)
        const hasMore = page.length ? page[0].seq > (all[0] ? all[0].seq : 0) : false
        return json(res, 200, { messages: page.map(m => withAuthor(m, user.id)), hasMore, total: all.length })
      }

      if ((p === '/api/messages/open' || p === '/api/messages/burn') && req.method === 'POST') {
        const chat=findChatOf(user,body.chatId)
        if(!chat)return json(res,404,{error:'Chat not found'})
        const msg=(db.messages[chat.id]||[]).find(m=>m.seq===Number(body.seq))
        if(!msg)return json(res,200,{ok:true,burned:true,removed:true})
        if(msg.burned)return json(res,200,{ok:true,burned:consumeTimedMessage(chat,msg,user.id),removed:true})
        if(!msg.media||!msg.media.once)return json(res,400,{error:'This message is not timed media'})
        if(msg.authorId===user.id)return json(res,200,{ok:true,mine:true,burned:false})
        if(p.endsWith('/burn'))return json(res,200,{ok:true,burned:consumeTimedMessage(chat,msg,user.id),removed:true})
        const ttl=Math.max(0,Math.min(60,Number(msg.media.ttl||0)))
        if(!msg.expiresAt){msg.expiresAt=Date.now()+(ttl>0?ttl*1000:300000);msg.openedBy=user.id;save()}
        if(msg.expiresAt<=Date.now())return json(res,200,{ok:true,burned:consumeTimedMessage(chat,msg,user.id),removed:true})
        return json(res,200,{ok:true,burned:false,expiresAt:msg.expiresAt,ttl,serverTime:Date.now()})
      }

      if (p === '/api/messages' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const clientId = body.tempId ? String(body.tempId).slice(0,160) : null
        if(clientId){
          const old=(db.messages[chat.id]||[]).find(m=>m.authorId===user.id&&m.clientId===clientId)
          if(old)return json(res,200,{message:withAuthor(old,user.id),seq:old.seq,sentAt:old.sentAt,tempId:clientId})
          const queued=(db.scheduled[chat.id]||[]).find(m=>m.authorId===user.id&&m.clientId===clientId)
          if(queued)return json(res,200,{scheduled:true,id:queued.id,at:queued.at})
        }
        if (!canSend(chat, user.id)) return json(res, 403, { error: 'اجازهٔ ارسال پیام در این گفتگو را ندارید' })
        if (chat.type === 'private') {
          const other = chat.members.find(x => x !== user.id)
          if (other && isBlocked(other, user.id)) return json(res, 403, { error: 'این کاربر شما را مسدود کرده است' })
          if (other && isBlocked(user.id, other)) return json(res, 403, { error: 'این کاربر را مسدود کرده‌اید' })
        }
        /* Sending proves this device holds the session keys, so it becomes
           the one device where this secret chat is listed. */
        if (chat.secret && !secretEnvelope(body.text,body.media,body.poll,body.fwdFrom)) secretError('ENCRYPTED_ENVELOPE_REQUIRED',400)
        if(chat.secret && body.media) {const own=(db.uploadOwners || {})[String(body.media.url).slice(9)];if(!own || own.userId!==user.id || own.deviceId!==deviceOf(req))secretError('UPLOAD_OWNERSHIP_REQUIRED',403)}
        const wait = slowModeLeft(chat, user.id)
        if (wait) return json(res, 429, { error: 'حالت آهسته فعال است — ' + wait + ' ثانیه صبر کنید', slowModeLeft: wait })
        const text = String(body.text || '').trim()
        const media = validMedia(body.media)
        const poll = validPoll(body.poll)
        if ((!text && !media && !poll) || text.length > (chat.secret?65536:4096)) return json(res, 400, { error: 'متن پیام نامعتبر است' })
        /* Rights are checked here as well as in the client, because a client
           is only a suggestion about what somebody is allowed to do. */
        if (media && !isAdmin(chat, user.id) && !user.superAdmin && !canSendKind(chat, user.id, media.kind)) {
          return json(res, 403, { error: MEDIA_DENIED[media.kind] || 'اجازهٔ ارسال این نوع پیام را ندارید' })
        }
        if (chat.type === 'private' && media && ['voice', 'audio_note', 'videonote', 'video_note'].includes(media.kind)) {
          const other = chat.members.find(x => x !== user.id)
          if (other && !privacyAllows(other, user.id, 'voiceMessages')) {
            return json(res, 403, { error: 'VOICE_MESSAGES_RESTRICTED', message: 'این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است' })
          }
        }
        if (poll && !isAdmin(chat, user.id) && !user.superAdmin && !memberMay(chat, user.id, 'sendPolls')) {
          return json(res, 403, { error: 'اجازهٔ ساخت نظرسنجی را ندارید' })
        }
        if(chat.secret && body.scheduleAt!==undefined)return json(res,400,{error:'Scheduling is unavailable in secret chats'})
        if(text && !chat.secret && /(?:https?:\/\/|www\.)/i.test(text) && !user.superAdmin && !memberMay(chat,user.id,'embedLinks'))return json(res,403,{error:'EMBED_LINKS_DENIED'})
        const scheduleAt = Number(body.scheduleAt) || 0
        if(body.scheduleAt!==undefined && body.scheduleAt!==null && (!Number.isFinite(Number(body.scheduleAt)) || scheduleAt<=Date.now()+1000))return json(res,400,{error:'Scheduled time must be in the future'})
        if (scheduleAt > Date.now() + 1000) {
          const item = { id: uid(), clientId, chatId: chat.id, authorId: user.id, text, media: media || undefined, poll: poll || undefined, replyTo: Number.isInteger(body.replyTo) ? body.replyTo : undefined, silent: !!body.silent, effect: cleanEffect(body.effect), noPreview: body.noPreview ? true : undefined, at: scheduleAt }
          ;(db.scheduled[chat.id] = db.scheduled[chat.id] || []).push(item)
          save()
          pushToUser(user.id, { t: 'scheduled.new', d: { chatId: chat.id, item } })
          return json(res, 200, { scheduled: true, id: item.id, at: item.at })
        }
        chat.lastSentBy=chat.lastSentBy || {};chat.lastSentBy[user.id]=Date.now()
        chat.lastSeq++
        const msg = {
          clientId,
          seq: chat.lastSeq,
          id: uid(),
          authorId: user.id,
          text,
          media: media || undefined,
          poll: poll || undefined,
          silent: body.silent ? true : undefined,
          replyTo: Number.isInteger(body.replyTo) ? body.replyTo : undefined,
          storyReply: body.storyReply && typeof body.storyReply === 'object'
            ? {
                storyId: String(body.storyReply.storyId || '').slice(0, 64),
                userId: String(body.storyReply.userId || '').slice(0, 64),
                userName: String(body.storyReply.userName || '').slice(0, 64),
                mediaUrl: String(body.storyReply.mediaUrl || '').slice(0, 500),
                mediaKind: String(body.storyReply.mediaKind || 'image').slice(0, 32),
                caption: String(body.storyReply.caption || '').slice(0, 200)
              }
            : undefined,
          wallpaperOffer: body.wallpaperOffer && typeof body.wallpaperOffer === 'object'
            ? {
                wallpaperId: String(body.wallpaperOffer.wallpaperId || '').slice(0, 500),
                blur: !!body.wallpaperOffer.blur,
                motion: !!body.wallpaperOffer.motion
              }
            : undefined,
          fwdFrom: body.fwdFrom && typeof body.fwdFrom === 'object'
            ? { userId: String(body.fwdFrom.userId || '').slice(0, 64), name: String(body.fwdFrom.name || '').slice(0, 64), chatId: String(body.fwdFrom.chatId || '').slice(0, 64), title: String(body.fwdFrom.title || '').slice(0, 64) }
            : (body.fwdFrom ? { name: String(body.fwdFrom).slice(0, 64) } : undefined),
          /* v14.0.87: new effects travel as { name: <classic fallback>, style: <new id> }
             so older clients (and the native app) still play something sensible */
          effect: cleanEffect(body.effect),
          noPreview: body.noPreview ? true : undefined,
          stickers: Array.isArray(body.stickers)
            ? body.stickers.slice(0, 5).map(s => ({
                id: String(s.id || uid()),
                emoji: String(s.emoji || '❤️').slice(0, 16),
                x: Number(s.x) || 0.5,
                y: Number(s.y) || 0.5,
                scale: Number(s.scale) || 1.0,
                rot: Number(s.rot) || 0,
                authorId: user.id
              }))
            : undefined,
          viewedBy: chat.type === 'channel' ? [] : undefined,
          sentAt: Date.now(),
        }

        // Telegram Channel Discussion Mirroring & Pinning
        if (chat.type === 'channel') {
          const linkedId = chat.linkedChatId || (db.chats.find(c => c.type === 'group' && c.linkedChannelId === chat.id)?.id)
          if (linkedId) {
            chat.linkedChatId = linkedId
            const linkedGroup = db.chats.find(c => c.id === linkedId)
            if (linkedGroup) {
              const mirrorMsg = {
                id: 'm_disc_' + msg.id,
                seq: ++linkedGroup.lastSeq,
                authorId: user.id,
                text: msg.text,
                media: msg.media,
                poll: msg.poll,
                fwdFrom: { chatId: chat.id, title: chat.title, seq: msg.seq },
                channelPostSeq: msg.seq,
                channelId: chat.id,
                sentAt: msg.sentAt
              }
              ;(db.messages[linkedGroup.id] = db.messages[linkedGroup.id] || []).push(mirrorMsg)
              msg.discussionMsgSeq = mirrorMsg.seq
              msg.discussionChatId = linkedGroup.id
              if (!Array.isArray(linkedGroup.pinned)) linkedGroup.pinned = []
              if (!linkedGroup.pinned.includes(mirrorMsg.seq)) linkedGroup.pinned.unshift(mirrorMsg.seq)
              linkedGroup.pinnedSeq = mirrorMsg.seq
              save()
              broadcastChat(linkedGroup, { t: 'msg.new', d: { chatId: linkedGroup.id, message: withAuthor(mirrorMsg, user.id) } })
              broadcastChat(linkedGroup, { t: 'chat.pin', d: { chatId: linkedGroup.id, pinned: linkedGroup.pinned, seq: mirrorMsg.seq, pinnedSeq: mirrorMsg.seq } })
              broadcastChat(chat, { t: 'msg.new', d: { chatId: linkedGroup.id, message: withAuthor(mirrorMsg, user.id) } })
              broadcastChat(chat, { t: 'chat.pin', d: { chatId: linkedGroup.id, pinned: linkedGroup.pinned, seq: mirrorMsg.seq, pinnedSeq: mirrorMsg.seq } })
            }
          }
        }

        // If replying in discussion group to a mirrored channel post, link as comment
        if (chat.type === 'group' && body.replyTo) {
          const replied = (db.messages[chat.id] || []).find(m => m.seq === Number(body.replyTo))
          if (replied) {
            const targetChannelPostSeq = replied.channelPostSeq || replied.threadPostSeq
            if (targetChannelPostSeq) {
              msg.threadPostSeq = targetChannelPostSeq
              const chId = replied.channelId || chat.linkedChannelId
              if (chId) {
                msg.channelId = chId
                const ch = db.chats.find(c => c.id === chId)
                if (ch) {
                  const chPost = (db.messages[ch.id] || []).find(m => m.seq === targetChannelPostSeq)
                  if (chPost) {
                    chPost.commentCount = (chPost.commentCount || 0) + 1
                    broadcastChat(ch, { t: 'post.comment', d: { chatId: ch.id, postSeq: targetChannelPostSeq, commentCount: chPost.commentCount } })
                  }
                }
              }
            }
          }
        }

        ;(db.messages[chat.id] = db.messages[chat.id] || []).push(msg)
        ;(db.reads[chat.id] = db.reads[chat.id] || {})[user.id] = msg.seq
        markReadAt(chat.id, user.id)
        for (const mid of chatMembers(chat)) { const h = db.hidden[mid]; if (h && h.includes(chat.id)) db.hidden[mid] = h.filter(x => x !== chat.id) }

        const mentioned = []
        if (text && !chat.secret) {
          const seen = new Set()
          const rx = /@([A-Za-z0-9_]{3,32})/g
          let mm
          while ((mm = rx.exec(text)) !== null) {
            const n = mm[1].toLowerCase()
            if (seen.has(n)) continue
            seen.add(n)
            const target = db.users.find(x => String(x.username || '').toLowerCase() === n)
            if (!target || target.id === user.id) continue
            if (!chatMembers(chat).includes(target.id)) continue
            mentioned.push({ id: target.id, username: target.username })
            ;(db.mentions[target.id] = db.mentions[target.id] || []).push({
              chatId: chat.id, seq: msg.seq, from: user.id, at: Date.now()
            })
            if (db.mentions[target.id].length > 100) db.mentions[target.id] = db.mentions[target.id].slice(-100)
            pushToUser(target.id, {
              t: 'mention',
              d: { chatId: chat.id, seq: msg.seq, from: publicUser(user), text: text.slice(0, 200) }
            })
          }
        }
        if (mentioned.length) msg.mentions = mentioned.map(x => x.id)

        save()
        const fullMsg = { ...withAuthor(msg, user.id), tempId: body.tempId }
        broadcastChat(chat, { t: 'msg.new', d: { chatId: chat.id, message: fullMsg } })
        queuePreview(chat, msg)
        return json(res, 200, {
          message: fullMsg,
          seq: msg.seq, id: msg.id, sentAt: msg.sentAt,
          mentioned: mentioned.map(x => x.username)
        })
      }

function maxStickersFor (text) {
  const t = String(text || '').trim()
  const lines = (t.match(/\n/g) || []).length + 1
  const len = t.length
  if (lines >= 5 || len >= 180) return 20
  if (lines >= 3 || len >= 80) return 15
  if (lines >= 2 || len >= 35) return 10
  return 5
}

      if (p === '/api/messages/sticker' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === Number(body.seq))
        if (!m || m.deleted) return json(res, 404, { error: 'پیام یافت نشد' })

        if (!Array.isArray(m.stickers)) m.stickers = []
        const existingIdx = body.id ? m.stickers.findIndex(s => s.id === body.id) : -1
        if (existingIdx >= 0) {
          m.stickers[existingIdx].x = Math.max(-0.95, Math.min(1.95, Number(body.x) ?? 0.5))
          m.stickers[existingIdx].y = Math.max(-0.95, Math.min(1.95, Number(body.y) ?? 0.5))
          if (body.rot !== undefined) m.stickers[existingIdx].rot = Math.max(-180, Math.min(180, Number(body.rot) || 0))
          if (body.scale !== undefined) m.stickers[existingIdx].scale = Math.max(0.6, Math.min(2.0, Number(body.scale) || 1.0))
          save()
          broadcastChat(chat, {
            t: 'msg.sticker',
            d: { chatId: chat.id, seq: m.seq, stickers: m.stickers, updated: m.stickers[existingIdx] }
          })
          return json(res, 200, { ok: true, stickers: m.stickers, updated: m.stickers[existingIdx] })
        }

        const maxSt = maxStickersFor(m.text)
        if (m.stickers.length >= maxSt) m.stickers.shift()

        const newSticker = {
          id: body.id ? String(body.id).slice(0, 32) : uid(),
          emoji: String(body.emoji || '❤️').slice(0, 48),
          x: Math.max(-0.95, Math.min(1.95, Number(body.x) ?? 0.5)),
          y: Math.max(-0.95, Math.min(1.95, Number(body.y) ?? 0.5)),
          scale: Math.max(0.6, Math.min(2.0, Number(body.scale) || 1.0)),
          rot: Math.max(-180, Math.min(180, Number(body.rot) || 0)),
          authorId: user.id,
          authorName: user.name,
          at: Date.now()
        }
        m.stickers.push(newSticker)
        save()

        broadcastChat(chat, {
          t: 'msg.sticker',
          d: { chatId: chat.id, seq: m.seq, stickers: m.stickers, added: newSticker }
        })

        return json(res, 200, { ok: true, stickers: m.stickers, added: newSticker })
      }

      if (p === '/api/edit' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === body.seq)
        if (!m || m.deleted || (m.authorId !== user.id && !canModerate(chat,user.id,'editMessages'))) return json(res,403,{error:'EDIT_DENIED'})
        if(!canSend(chat,user.id))return json(res,403,{error:'SEND_DENIED'})
        const text = String(body.text || '').trim()
        if (!text && !m.media) return json(res, 400, { error: 'متن پیام نامعتبر است' })
        if (text.length > (chat.secret?65536:4096)) return json(res, 400, { error: 'متن پیام طولانی است' })
        if(chat.secret && !secretEnvelope(text,null,null,null))secretError('ENCRYPTED_ENVELOPE_REQUIRED',400)
        m.text = text
        m.editedAt = Date.now()
        save()
        broadcastChat(chat, { t: 'msg.edited', d: { chatId: chat.id, seq: m.seq, text: m.text, editedAt: m.editedAt } })
        previewAfterEdit(chat, m)
        return json(res, 200, { ok: true })
      }

      if (p === '/api/react' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === body.seq)
        if (!m || m.deleted) return json(res, 404, { error: 'پیام یافت نشد' })
        const emoji = String(body.emoji || '').slice(0, 24)
        if (!emoji) return json(res, 400, { error: 'ایموجی نامعتبر' })
        m.reactions = m.reactions || {}
        /* v14.0.88 tapbacks: one reaction per person — picking another one
           replaces the old instead of stacking up to three. */
        if (body.replace && !(m.reactions[emoji] || []).includes(user.id)) {
          for (const k of Object.keys(m.reactions)) {
            m.reactions[k] = (m.reactions[k] || []).filter(x => x !== user.id)
            if (!m.reactions[k].length) delete m.reactions[k]
          }
        }
        const list = m.reactions[emoji] || []
        if (list.includes(user.id)) {
          m.reactions[emoji] = list.filter(x => x !== user.id)
          if (!m.reactions[emoji].length) delete m.reactions[emoji]
        } else {
          let mine = 0
          for (const k of Object.keys(m.reactions)) {
            if ((m.reactions[k] || []).includes(user.id)) mine++
          }
          if (mine >= 3) return json(res, 400, { error: 'حداکثر ۳ واکنش برای هر پیام' })
          m.reactions[emoji] = list.concat(user.id)
        }
        save()
        broadcastChat(chat, { t: 'msg.react', d: { chatId: chat.id, seq: m.seq, reactions: m.reactions } })
        return json(res, 200, { ok: true, reactions: m.reactions })
      }

      if (p === '/api/pin' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canPin(chat, user.id)) return json(res, 403, { error: 'اجازهٔ سنجاق کردن ندارید' })
        chat.pinned = Array.isArray(chat.pinned) ? chat.pinned : []
        if (body.seq === null) chat.pinned = []
        else {
          const m = (db.messages[chat.id] || []).find(x => x.seq === body.seq && !x.deleted)
          if (!m) return json(res, 404, { error: 'پیام یافت نشد' })
          if (chat.pinned.includes(m.seq)) chat.pinned = chat.pinned.filter(s => s !== m.seq)
          else chat.pinned = [...chat.pinned, m.seq].slice(-50).sort((a, b) => a - b)
        }
        chat.pinnedSeq = chat.pinned.length ? chat.pinned[chat.pinned.length - 1] : null
        save()
        broadcastChat(chat, { t: 'chat.pin', d: { chatId: chat.id, seq: chat.pinnedSeq, pinned: chat.pinned } })
        return json(res, 200, { ok: true, pinned: chat.pinned })
      }

      if (p === '/api/delete' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const seqs = Array.isArray(body.seqs) ? body.seqs.filter(Number.isInteger) : (Number.isInteger(body.seq) ? [body.seq] : [])
        if (!seqs.length) return json(res, 400, { error: 'پیامی انتخاب نشد' })
        const forAll = body.forAll !== false
        const done = []
        for (const sq of seqs) {
          const m = (db.messages[chat.id] || []).find(x => x.seq === sq)
          if (!m) continue
          /* The author may always withdraw their own message. Beyond that it
             takes the delete right in this chat, and a super administrator may
             clear anything anywhere, including the public channel. In 1-on-1 private
             chats (Telegram style), either participant can delete any message for both. */
          const isPrivate = chat.type === 'private'
          const mayAll = m.authorId === user.id ||
            isPrivate ||
            !!user.superAdmin ||
            isCreator(chat, user.id) ||
            may(chat, user.id, 'deleteMessages')
          if (forAll && mayAll) {
            m.deleted = true; m.text = null; delete m.media; delete m.reactions; delete m.poll
            if (chat.pinnedSeq === m.seq) chat.pinnedSeq = null
            chat.pinned = (chat.pinned || []).filter(s => s !== m.seq)
            done.push(m.seq)
          } else {
            m.hiddenFor = [...new Set([...(m.hiddenFor || []), user.id])]
          }
        }
        save()
        if (done.length) broadcastChat(chat, { t: 'msg.deleted', d: { chatId: chat.id, seq: done[0], seqs: done } })
        else pushToUser(user.id, { t: 'msg.deleted', d: { chatId: chat.id, seq: seqs[0], seqs, forMe: true } })
        return json(res, 200, { ok: true, deleted: done })
      }

      if (p === '/api/read' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const maxSeq = Math.min(Number(body.maxSeq) || 0, chat.lastSeq)
        const reads = (db.reads[chat.id] = db.reads[chat.id] || {})
        if (maxSeq > (reads[user.id] || 0)) {
          reads[user.id] = maxSeq
          markReadAt(chat.id, user.id, body.at)
          save()
          broadcastChat(chat, { t: 'msg.read', d: { chatId: chat.id, userId: user.id, maxSeq, at: (db.readAt[chat.id] || {})[user.id] } })
        }
        return json(res, 200, { ok: true })
      }

      if (p === '/api/typing' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const kinds = ['typing', 'voice', 'video', 'photo', 'file', 'effect']
        const kind = kinds.includes(String(body.kind || '')) ? String(body.kind) : 'typing'
        for (const id of chatMembers(chat)) {
          if (id !== user.id) {
            pushToUser(id, {
              t: 'typing',
              d: { chatId: chat.id, userId: user.id, name: user.name, kind: kind, emoji: String(body.emoji || '').slice(0, 16) }
            })
          }
        }
        return json(res, 200, { ok: true })
      }

      if ((p === '/api/pref' || p === '/api/prefs') && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const prefs = (db.prefs[user.id] = db.prefs[user.id] || {})
        const pr = (prefs[chat.id] = prefs[chat.id] || {})
        if (body.muted !== undefined) pr.muted = !!body.muted
        if (body.pinned !== undefined) pr.pinned = !!body.pinned
        if (body.archived !== undefined) pr.archived = !!body.archived
        save()
        pushToUser(user.id, { t: 'chat.pref', d: { chatId: chat.id, muted: !!pr.muted, pinned: !!pr.pinned, archived: !!pr.archived } })
        return json(res, 200, { ok: true, muted: !!pr.muted, pinned: !!pr.pinned, archived: !!pr.archived })
      }

      if (p === '/api/updateChat' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.type !== 'group' && chat.type !== 'channel') return json(res, 403, { error: 'این گفتگو قابل ویرایش نیست' })
        if (!user.superAdmin && !canChangeInfo(chat,user.id)) return json(res,403,{error:'CHANGE_INFO_DENIED'})
        if (body.title !== undefined) {
          const title = String(body.title || '').trim()
          if (!title || title.length > 64) return json(res, 400, { error: 'نام معتبر وارد کنید' })
          chat.title = title
        }
        if (body.avatar !== undefined) {
          if (body.avatar === null) chat.avatar = null
          else if (/^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,16})?$/i.test(String(body.avatar))) chat.avatar = String(body.avatar)
          else return json(res, 400, { error: 'آدرس عکس معتبر نیست' })
        }
        save()
        broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
        return json(res, 200, dialogFor(user, chat))
      }

      if (p === '/api/addMembers' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.type !== 'group' && chat.type !== 'channel') return json(res, 403, { error: 'فقط در گروه و کانال ممکن است' })
        if (!canInvite(chat, user.id) && !user.superAdmin) return json(res, 403, { error: 'اجازهٔ افزودن عضو را ندارید' })
        const wanted = Array.isArray(body.memberIds)
          ? body.memberIds.filter(id => db.users.some(u => u.id === id && !u.deleted) && !chat.members.includes(id))
          : []
        /* Somebody who has closed the door to group invitations is skipped,
           and the caller is told exactly who refused. */
        const refused = wanted.filter(id => !mayAddToChat(user.id, id))
        const ids = wanted.filter(id => !refused.includes(id))
        if (!ids.length) {
          if (refused.length) {
            return json(res, 403, {
              error: refused.length === 1
                ? authorName(refused[0]) + ' اجازهٔ افزودن به گروه را نداده است'
                : 'هیچ‌کدام از این کاربران اجازهٔ افزودن به گروه را نداده‌اند',
              refused: refused.map(id => ({ id, name: authorName(id) }))
            })
          }
          return json(res, 400, { error: 'عضو جدیدی انتخاب نشد' })
        }
        chat.members.push(...ids)
        save()
        for (const id of ids) pushToUser(id, { t: 'chat.created', d: { chatId: chat.id } })
        for (const id of ids) serviceMsg(chat, id, 'add', user.name + ' ' + authorName(id) + ' را اضافه کرد', [user.name, authorName(id)])
        broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
        logAction(chat, user.id, 'member.add', { added: ids })
        const out = dialogFor(user, chat)
        out.added = ids
        if (refused.length) out.refused = refused.map(id => ({ id, name: authorName(id) }))
        return json(res, 200, out)
      }

      if (p === '/api/memberTitle' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat,user.id,'addAdmins'))return json(res,403,{error:'ADMIN_TITLE_DENIED'})
        const target = String(body.userId || '')
        if (!chatMembers(chat).includes(target)) return json(res, 400, { error: 'کاربر عضو نیست' })
        if(!isAdmin(chat,target))return json(res,400,{error:'ADMIN_TITLE_REQUIRES_ADMIN'})
        if(!isCreator(chat,user.id) && !user.superAdmin && ((chat.rights || {})[target] || {}).by!==user.id)return json(res,403,{error:'ADMIN_PROTECTED'})
        if(target===chat.creatorId && user.id!==target && !user.superAdmin)return json(res,403,{error:'OWNER_PROTECTED'})
        chat.titles = chat.titles || {}
        const t = String(body.title || '').trim().slice(0, 16)
        if (!t) delete chat.titles[target]
        else chat.titles[target] = t
        save()
        broadcastChat(chat, { t: 'chat.titles', d: { chatId: chat.id, titles: chat.titles } })
        return json(res, 200, { ok: true, titles: chat.titles })
      }

      if (p === '/api/batch' && req.method === 'POST') {
        const acts = Array.isArray(body.actions) ? body.actions.slice(0, 300) : []
        const applied = []
        const failed = []
        for (const a of acts) {
          const aid = String((a && a.id) || '')
          try {
            const t = String((a && a.t) || '')
            const d = (a && a.d) || {}
            const at = Number(a && a.at) || Date.now()
            const chat = d.chatId ? findChatOf(user, d.chatId) : null

            if (t === 'pref' && chat) {
              const prefs = (db.prefs[user.id] = db.prefs[user.id] || {})
              const pr = (prefs[chat.id] = prefs[chat.id] || {})
              if (d.muted !== undefined) pr.muted = !!d.muted
              if (d.pinned !== undefined) pr.pinned = !!d.pinned
              if (d.archived !== undefined) pr.archived = !!d.archived
              if (d.folderId !== undefined) pr.folderId = d.folderId || null
              pushToUser(user.id, { t: 'chat.pref', d: { chatId: chat.id, muted: !!pr.muted, pinned: !!pr.pinned, archived: !!pr.archived } })
            } else if (t === 'read' && chat) {
              const mx = Math.min(Number(d.maxSeq) || 0, chat.lastSeq)
              const reads = (db.reads[chat.id] = db.reads[chat.id] || {})
              if (mx > (reads[user.id] || 0)) {
                reads[user.id] = mx
                markReadAt(chat.id, user.id, at)
                broadcastChat(chat, { t: 'msg.read', d: { chatId: chat.id, userId: user.id, maxSeq: mx, at } })
              }
            } else if (t === 'react' && chat) {
              const m = (db.messages[chat.id] || []).find(x => x.seq === Number(d.seq))
              if (m) {
                const emoji = String(d.emoji || '').slice(0, 8)
                m.reactions = m.reactions || {}
                for (const k of Object.keys(m.reactions)) {
                  m.reactions[k] = m.reactions[k].filter(x => x !== user.id)
                  if (!m.reactions[k].length) delete m.reactions[k]
                }
                if (emoji) m.reactions[emoji] = (m.reactions[emoji] || []).concat(user.id)
                broadcastChat(chat, { t: 'msg.react', d: { chatId: chat.id, seq: m.seq, reactions: m.reactions } })
              }
            } else if (t === 'pinMsg' && chat && canPin(chat, user.id)) {
              const sq = Number(d.seq) || 0
              chat.pinned = Array.isArray(chat.pinned) ? chat.pinned : []
              if (chat.pinned.includes(sq)) chat.pinned = chat.pinned.filter(x => x !== sq)
              else if (sq) chat.pinned = [...chat.pinned, sq].slice(-50).sort((x, y) => x - y)
              chat.pinnedSeq = chat.pinned.length ? chat.pinned[chat.pinned.length - 1] : null
              broadcastChat(chat, { t: 'chat.pin', d: { chatId: chat.id, seq: chat.pinnedSeq, pinned: chat.pinned } })
            } else if (t === 'draft' && chat) {
              if(chat.secret)throw new Error('SECRET_DRAFT_UNSUPPORTED')
              const dr = (db.drafts[user.id] = db.drafts[user.id] || {})
              if (String(d.text || '').trim()) dr[chat.id] = { text: String(d.text).slice(0, 4000), replyTo: d.replyTo || null, at }
              else delete dr[chat.id]
            } else if (t === 'profile') {
              if (d.name !== undefined && String(d.name).trim()) user.name = String(d.name).trim().slice(0, 60)
              if (d.bio !== undefined) user.bio = String(d.bio || '').slice(0, 200)
            } else if (t === 'contact') {
              const list = (db.contacts[user.id] = db.contacts[user.id] || [])
              const tid = String(d.userId || '')
              if (d.add === false) db.contacts[user.id] = list.filter(x => x !== tid)
              else if (tid && !list.includes(tid)) list.push(tid)
            }
            applied.push(aid)
          } catch (e) {
            failed.push(aid)
          }
        }
        save()
        const log2 = updateLog.get(user.id) || { pts: 0 }
        return json(res, 200, { ok: true, applied, failed, pts: log2.pts, serverTime: Date.now() })
      }

      if (p === '/api/members' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const all = chatMembers(chat)
        const seeMembers = chat.type !== 'channel' || isAdmin(chat, user.id) || !!user.superAdmin
        const ids = seeMembers ? all.slice(0, 200) : []
        return json(res, 200, {
          members: ids.map(id => db.users.find(u => u.id === id)).filter(Boolean).map(publicUser),
          count: all.length,
          memberCount: all.length,
          membersHidden: !seeMembers,
          creatorId: chat.creatorId || null,
          admins: chat.admins || [],
          titles: chat.titles || {},
          rights: chat.rights || {},
          restricted: chat.restricted || {},
          perms: chat.perms || null,
          removedCount: (chat.removed || []).length,
          requestCount: (chat.requests || []).length
        })
      }

      if (p === '/api/clear' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.id === 'public') return json(res, 403, { error: 'کانال عمومی پاک نمی‌شود' })
        if ((chat.type === 'group' || chat.type === 'channel') && chat.creatorId !== user.id) return json(res, 403, { error: 'فقط سازنده می‌تواند تاریخچه را پاک کند' })
        db.messages[chat.id] = []
        chat.pinnedSeq = null
        db.reads[chat.id] = {}
        save()
        broadcastChat(chat, { t: 'chat.cleared', d: { chatId: chat.id } })
        return json(res, 200, { ok: true })
      }

      if (p === '/api/leave' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.id === 'public') return json(res, 403, { error: 'کانال عمومی را نمی‌توان ترک کرد' })
        if (chat.type === 'group' || chat.type === 'channel') {
          chat.members = chat.members.filter(x => x !== user.id)
          save()
          serviceMsg(chat, user.id, 'leave', user.name + ' گروه را ترک کرد', [user.name])
          pushToUser(user.id, { t: 'chat.left', d: { chatId: chat.id } })
          broadcastChat(chat, { t: 'chat.created', d: { chatId: chat.id } })
          if (!chat.members.length) { db.chats = db.chats.filter(c => c.id !== chat.id); delete db.messages[chat.id]; save() }
        } else if (body.forBoth) {
          const others = chatMembers(chat).filter(x => x !== user.id)
          delete db.messages[chat.id]
          db.chats = db.chats.filter(c => c.id !== chat.id)
          delete db.reads[chat.id]
          delete db.readAt[chat.id]
          save()
          pushToUser(user.id, { t: 'chat.left', d: { chatId: chat.id } })
          for (const id of others) {
            pushToUser(id, { t: 'chat.left', d: { chatId: chat.id } })
          }
        } else {
          const h = (db.hidden[user.id] = db.hidden[user.id] || [])
          if (!h.includes(chat.id)) h.push(chat.id)
          save()
          pushToUser(user.id, { t: 'chat.left', d: { chatId: chat.id } })
        }
        return json(res, 200, { ok: true })
      }


      if (p === '/api/admins' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const boss = isCreator(chat, user.id) || !!user.superAdmin
        if (!boss && !may(chat, user.id, 'addAdmins')) return json(res, 403, { error: 'اجازه ندارید' })
        const target = String(body.userId || '')
        if (target === chat.creatorId) return json(res, 403, { error: 'این کار روی سازنده ممکن نیست' })
        if (!chatMembers(chat).includes(target)) return json(res, 400, { error: 'کاربر عضو نیست' })
        chat.admins = Array.isArray(chat.admins) ? chat.admins : []
        chat.rights = chat.rights || {}
        chat.titles = chat.titles || {}

        if (body.promote === false) {
          /* Only the creator, or the administrator who handed out the role, may take it back. */
          const grantedBy = (chat.rights[target] || {}).by
          if (!boss && grantedBy !== user.id) return json(res, 403, { error: 'اجازه ندارید' })
          chat.admins = chat.admins.filter(x => x !== target)
          delete chat.rights[target]
          delete chat.titles[target]
          logAction(chat, user.id, 'admin.demote', { target })
        } else {
          if(!boss && isAdmin(chat,target) && (chat.rights[target] || {}).by!==user.id)return json(res,403,{error:'ADMIN_PROTECTED'})
          const mine = adminRights(chat, user.id)
          const want = rightSet(body.rights && typeof body.rights === 'object' ? body.rights : LEGACY_ADMIN, false)
          /* Nobody can hand out a right they do not hold themselves. */
          if (!boss) for (const k of ADMIN_RIGHTS) if (want[k] && !(mine && mine[k])) want[k] = false
          if (!ADMIN_RIGHTS.some(k => want[k])) return json(res, 400, { error: 'حداقل یک اختیار انتخاب کنید' })
          const stored = rightSet(want, false)
          stored.by = user.id
          stored.at = Date.now()
          chat.rights[target] = stored
          if (!chat.admins.includes(target)) chat.admins.push(target)
          if (body.title !== undefined) {
            const t = String(body.title || '').slice(0, 16)
            if (t) chat.titles[target] = t
            else delete chat.titles[target]
          }
          logAction(chat, user.id, 'admin.promote', { target, rights: want, title: chat.titles[target] || '' })
        }
        save()
        broadcastChat(chat, { t: 'chat.admins', d: { chatId: chat.id, admins: chat.admins, rights: chat.rights, titles: chat.titles } })
        return json(res, 200, { ok: true, admins: chat.admins, rights: chat.rights, titles: chat.titles })
      }

      if (p === '/api/kick' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'banUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        if (chat.members === 'all') return json(res, 400, { error: 'در کانال عمومی ممکن نیست' })
        const target = String(body.userId || '')
        if (target === chat.creatorId) return json(res, 403, { error: 'این کار روی سازنده ممکن نیست' })
        /* An administrator outranks members but not their peers. */
        if (isAdmin(chat, target) && !isCreator(chat, user.id) && !user.superAdmin) {
          return json(res, 403, { error: 'اجازه ندارید' })
        }
        const wasMember = chat.members.includes(target)
        chat.members = chat.members.filter(x => x !== target)
        chat.admins = (chat.admins || []).filter(x => x !== target)
        if (chat.rights) delete chat.rights[target]
        if (chat.titles) delete chat.titles[target]
        if (chat.restricted) delete chat.restricted[target]
        chat.requests = requestList(chat).filter(r => r.id !== target)

        /* Removing somebody also bars the door: they land on the removed list and
           cannot walk back in through a link until an administrator lets them. */
        const ban = body.ban !== false
        const reason = String(body.reason || '').slice(0, 200)
        if (ban) {
          chat.banned = [...new Set([...(chat.banned || []), target])]
          const list = removedList(chat).filter(r => r.id !== target)
          list.push({ id: target, by: user.id, at: Date.now(), reason })
          chat.removed = list
        }
        save()
        if (wasMember) serviceMsg(chat, target, 'kick', user.name + ' ' + authorName(target) + ' را حذف کرد', [user.name, authorName(target)])
        logAction(chat, user.id, ban ? 'member.ban' : 'member.kick', { target, reason })
        pushToUser(target, { t: 'chat.left', d: { chatId: chat.id } })
        broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
        return json(res, 200, { ok: true, removed: (chat.removed || []).length })
      }

      /* ------------------------- removed members ------------------------- */
      if (p === '/api/banned' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'banUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        const rows = removedList(chat).slice().sort((a, b) => (b.at || 0) - (a.at || 0)).map(r => {
          const who = db.users.find(u2 => u2.id === r.id)
          const by = db.users.find(u2 => u2.id === r.by)
          return {
            user: who ? publicUser(who) : { id: r.id, name: r.id, username: null, avatar: null },
            by: r.by || null,
            byName: by ? by.name : '',
            at: r.at || 0,
            reason: r.reason || ''
          }
        })
        return json(res, 200, { removed: rows, count: rows.length })
      }

      if (p === '/api/unban' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'banUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        const target = String(body.userId || '')
        chat.banned = (chat.banned || []).filter(x => x !== target)
        chat.removed = removedList(chat).filter(r => r.id !== target)
        /* `invite` puts them straight back in; without it they are merely free to return. */
        if (body.invite && Array.isArray(chat.members) && !chat.members.includes(target)) {
          chat.members.push(target)
          pushToUser(target, { t: 'chat.created', d: { chatId: chat.id } })
        }
        save()
        logAction(chat, user.id, 'member.unban', { target, invited: !!body.invite })
        broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
        return json(res, 200, { ok: true, count: (chat.removed || []).length })
      }

      /* ---------------------- individual restrictions -------------------- */
      if (p === '/api/restrict' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'banUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        const target = String(body.userId || '')
        if (target === chat.creatorId) return json(res, 403, { error: 'این کار روی سازنده ممکن نیست' })
        if (!chatMembers(chat).includes(target)) return json(res, 400, { error: 'کاربر عضو نیست' })
        if(isAdmin(chat,target))return json(res,403,{error:'ADMIN_PROTECTED'})
        chat.restricted = chat.restricted || {}
        if (body.clear) {
          delete chat.restricted[target]
          logAction(chat, user.id, 'member.unrestrict', { target })
        } else {
          /* Absent keys stay allowed, so a caller only has to send what it takes away. */
          const src = body.rights && typeof body.rights === 'object' ? body.rights : {}
          const row = { until: Number(body.until) > 0 ? Number(body.until) : 0 }
          for (const k of MEMBER_RIGHTS) row[k] = src[k] !== false
          chat.restricted[target] = row
          logAction(chat, user.id, 'member.restrict', { target, rights: row, until: row.until })
        }
        save()
        broadcastChat(chat, { t: 'chat.restricted', d: { chatId: chat.id, userId: target, restriction: chat.restricted[target] || null } })
        return json(res, 200, { ok: true, restriction: chat.restricted[target] || null })
      }

      /* --------------------------- invite links -------------------------- */
      if (p === '/api/links' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canInvite(chat, user.id)) return json(res, 403, { error: 'اجازه ندارید' })
        /* An administrator sees the links they made; the creator sees every one. */
        const all = isCreator(chat, user.id) || !!user.superAdmin
        const rows = linkList(chat).filter(l => all || l.by === user.id).map(l => linkView(chat, l))
        if (!rows.some(r => r.primary)) {
          rows.unshift({
            code: inviteOf(chat), name: '', by: chat.creatorId || null, byName: '',
            at: chat.createdAt || 0, limit: 0, used: 0, expires: 0, approval: false,
            revoked: false, usable: true, primary: true, link: '/join/' + inviteOf(chat)
          })
        }
        return json(res, 200, { links: rows, count: rows.length })
      }

      if (p === '/api/links' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.type !== 'group' && chat.type !== 'channel') return json(res, 400, { error: 'فقط برای گروه و کانال' })
        if (!canInvite(chat, user.id)) return json(res, 403, { error: 'اجازه ندارید' })
        const act = String(body.action || 'create')
        if (act === 'create') {
          const made = newLink(chat, user.id, body)
          save()
          logAction(chat, user.id, 'link.create', { code: made.code, name: made.name })
          return json(res, 200, { ok: true, link: linkView(chat, made) })
        }
        const l = linkList(chat).find(x => x.code === String(body.code || ''))
        if (!l) return json(res, 404, { error: 'لینک یافت نشد' })
        if (l.by !== user.id && !isCreator(chat, user.id) && !user.superAdmin) return json(res, 403, { error: 'اجازه ندارید' })
        if (act === 'revoke') {
          l.revoked = true
          if (chat.invite === l.code) chat.invite = crypto.randomBytes(9).toString('base64url')
          logAction(chat, user.id, 'link.revoke', { code: l.code })
        } else if (act === 'delete') {
          chat.links = linkList(chat).filter(x => x.code !== l.code)
          logAction(chat, user.id, 'link.delete', { code: l.code })
        } else {
          if (body.name !== undefined) l.name = String(body.name || '').slice(0, 32)
          if (body.limit !== undefined) l.limit = Math.max(0, Math.min(100000, Number(body.limit) || 0))
          if (body.expires !== undefined) l.expires = Number(body.expires) > 0 ? Number(body.expires) : 0
          if (body.approval !== undefined) l.approval = !!body.approval
          logAction(chat, user.id, 'link.edit', { code: l.code })
        }
        save()
        return json(res, 200, { ok: true, link: linkList(chat).includes(l) ? linkView(chat, l) : null })
      }

      /* -------------------------- join requests -------------------------- */
      if (p === '/api/requests' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'inviteUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        const rows = requestList(chat).map(r => {
          const who = db.users.find(u2 => u2.id === r.id)
          return who ? { user: publicUser(who), at: r.at || 0, via: r.via || '' } : null
        }).filter(Boolean)
        return json(res, 200, { requests: rows, count: rows.length })
      }

      if (p === '/api/requests' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!canModerate(chat, user.id, 'inviteUsers')) return json(res, 403, { error: 'اجازه ندارید' })
        const target = String(body.userId || '')
        const row = requestList(chat).find(r => r.id === target)
        if (!row) return json(res, 404, { error: 'درخواستی یافت نشد' })
        chat.requests = requestList(chat).filter(r => r.id !== target)
        if (body.approve) {
          if (Array.isArray(chat.members) && !chat.members.includes(target)) chat.members.push(target)
          const via = linkList(chat).find(x => x.code === row.via)
          if (via) via.used = (via.used || 0) + 1
          save()
          serviceMsg(chat, target, 'join', authorName(target) + ' عضو شد', [authorName(target)])
          pushToUser(target, { t: 'chat.created', d: { chatId: chat.id } })
          logAction(chat, user.id, 'request.approve', { target })
        } else {
          save()
          pushToUser(target, { t: 'chat.declined', d: { chatId: chat.id } })
          logAction(chat, user.id, 'request.decline', { target })
        }
        broadcastChat(chat, { t: 'chat.requests', d: { chatId: chat.id, count: (chat.requests || []).length } })
        return json(res, 200, { ok: true, count: (chat.requests || []).length })
      }

      /* -------------------------- recent actions ------------------------- */
      if (p === '/api/actions' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (!isAdmin(chat, user.id) && !user.superAdmin) return json(res, 403, { error: 'اجازه ندارید' })
        const lim = Math.max(1, Math.min(300, Number(url.searchParams.get('limit')) || 100))
        const rows = (chat.actions || []).slice(-lim).reverse().map(a => {
          const by = db.users.find(u2 => u2.id === a.by)
          const tid = a.meta && a.meta.target ? a.meta.target : null
          const tgt = tid ? db.users.find(u2 => u2.id === tid) : null
          return {
            id: a.id, at: a.at, kind: a.kind,
            by: a.by, byName: by ? by.name : '',
            target: tid, targetName: tgt ? tgt.name : (tid || ''),
            meta: a.meta || null
          }
        })
        return json(res, 200, { actions: rows, count: (chat.actions || []).length })
      }

      if (p === '/api/chatSettings' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if ((body.perms!==undefined || body.slowMode!==undefined) && !canModerate(chat,user.id,'banUsers'))return json(res,403,{error:'MANAGE_PERMISSIONS_DENIED'})
        if ((body.about!==undefined || body.username!==undefined) && !canModerate(chat,user.id,'changeInfo'))return json(res,403,{error:'CHANGE_INFO_DENIED'})
        if (body.perms && typeof body.perms === 'object') {
          chat.perms = chat.perms || {}
          for (const k of MEMBER_RIGHTS) {
            if (body.perms[k] !== undefined) chat.perms[k] = !!body.perms[k]
          }
        }
        if (body.slowMode !== undefined) chat.slowMode = Math.max(0, Math.min(3600, Number(body.slowMode) || 0))
        if (body.about !== undefined) chat.about = String(body.about || '').slice(0, 255)
        if (body.username !== undefined) {
          if (body.username === null || body.username === '') { chat.username = null; chat.isPublic = false }
          else {
            const u2 = String(body.username).toLowerCase().replace(/^@/, '')
            if (!/^[a-z0-9_]{5,32}$/.test(u2)) return json(res, 400, { error: 'نام کاربری ۵ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد' })
            if (db.users.some(u3 => u3.username === u2) || db.chats.some(c => c.id !== chat.id && (c.username || '') === u2)) return json(res, 409, { error: 'این نام گرفته شده است' })
            chat.username = u2
            chat.isPublic = true
          }
        }
        save()
        broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
        return json(res, 200, dialogFor(user, chat))
      }

      if (p === '/api/invite' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if (chat.type !== 'group' && chat.type !== 'channel') return json(res, 400, { error: 'فقط برای گروه و کانال' })
        if (!canInvite(chat, user.id)) return json(res, 403, { error: 'اجازهٔ ساخت لینک دعوت ندارید' })
        if (body.revoke) { chat.invite = crypto.randomBytes(9).toString('base64url'); save() }
        return json(res, 200, { invite: inviteOf(chat), link: '/join/' + inviteOf(chat), username: chat.username || null })
      }

      if (p === '/api/join' && req.method === 'POST') {
        const key = String(body.invite || body.username || '').trim().replace(/^.*\/join\//, '').replace(/^@/, '')
        if (!key) return json(res, 400, { error: 'لینک یا نام کاربری را وارد کنید' })
        const byLink = db.chats.find(c => (c.links || []).some(l => l.code === key))
        const chat = db.chats.find(c => c.invite === key) || byLink || chatByUsername(key)
        const used = chat ? linkList(chat).find(l => l.code === key) : null
        if (used && !linkUsable(used)) return json(res, 410, { error: 'این لینک دیگر کار نمی‌کند' })
        const joining = chat && chat.members !== 'all' && !chat.members.includes(user.id)
        if (used && used.approval && joining) {
          /* The link asks for approval, so the visitor waits in the request queue
             instead of appearing in the member list. */
          const queue = requestList(chat)
          if (!queue.some(r => r.id === user.id)) {
            queue.push({ id: user.id, at: Date.now(), via: used.code })
            save()
          }
          for (const aid of new Set([chat.creatorId].concat(chat.admins || []))) {
            if (aid) pushToUser(aid, { t: 'chat.requests', d: { chatId: chat.id, count: queue.length } })
          }
          return json(res, 200, { pending: true, chatId: chat.id, title: chat.title })
        }
        if (used && joining) { used.used = (used.used || 0) + 1 }
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        if ((chat.banned || []).includes(user.id)) return json(res, 403, { error: 'شما از این گفتگو محروم شده‌اید' })
        if (chat.members !== 'all' && !chat.members.includes(user.id)) {
          chat.members.push(user.id)
          save()
          serviceMsg(chat, user.id, 'join', user.name + ' عضو شد', [user.name])
          broadcastChat(chat, { t: 'chat.updated', d: { chatId: chat.id, title: chat.title, avatar: chat.avatar || null } })
          pushToUser(user.id, { t: 'chat.created', d: { chatId: chat.id } })
        }
        return json(res, 200, dialogFor(user, chat))
      }

      if (p === '/api/search' && req.method === 'GET') {
        const qRaw = String(url.searchParams.get('q') || '').trim()
        const q = qRaw.toLowerCase()
        const only = url.searchParams.get('chatId')
        if (!q) return json(res, 200, { users: [], chats: [], messages: [] })
        /* A pasted link is a perfectly normal thing to search for. `/api/join`
           already peels `https://host/join/<token>`, `#join=<token>` and a
           leading `@` off; search did not, so the invite link of a public group
           found nothing at all - exactly what the user hit. The token keeps its
           case (base64url), the username does not. */
        const keyRaw = qRaw.replace(/^.*\/join\//, '').replace(/^#?join=/, '').replace(/^@/, '').split(/[?#\/]/)[0].trim()
        const key = keyRaw.toLowerCase()
        /*
         * ══════════════════════════════════════════════════════════════
         *
         * ══════════════════════════════════════════════════════════════
         */
        const exact = q.replace(/^@/, '')
        const myContacts = db.contacts[user.id] || []
        const users = db.users.filter(u2 => {
          if (u2.id === user.id || u2.banned) return false
          const un = String(u2.username || '').toLowerCase()
          if (un && (un === exact || un === key)) return true
          if (myContacts.includes(u2.id) && String(u2.name || '').toLowerCase().includes(q)) return true
          return false
        }).slice(0, 20).map(publicUser)
        const chats = db.chats
          .filter(c => {
            if(c.secret)return false
            const mine = c.members === 'all' || c.members.includes(user.id)
            const pub = !!c.username || !!c.isPublic
            if (mine && (c.title || '').toLowerCase().includes(q)) return true
            /* the exact invite token: whoever holds it may already join, so
               finding the chat with it leaks nothing new - and it is the only
               way a private group can be reached by link */
            if (c.invite && keyRaw && c.invite === keyRaw) return true
            if (!pub || c.secret) return false
            if (String(c.username || '').toLowerCase() === exact) return true
            if (key && String(c.username || '').toLowerCase() === key) return true
            /* public chats are discoverable by name, like Telegram; two letters
               is the floor so a single keystroke does not list the server */
            return q.length >= 2 && (c.title || '').toLowerCase().includes(q)
          })
          .slice(0, 20).map(c => ({
            id: c.id,
            title: c.title || '',
            type: c.type,
            username: c.username || null,
            avatar: c.avatar || null,
            memberCount: c.members === 'all' ? db.users.length : (Array.isArray(c.members) ? c.members.length : 0),
            /* echoed back only when the caller already pasted it */
            invite: (c.invite && keyRaw && c.invite === keyRaw) ? c.invite : null,
            joined: c.members === 'all' || c.members.includes(user.id)
          }))
        const messages = []
        for (const c of db.chats) {
          if (c.members !== 'all' && !c.members.includes(user.id)) continue
          if (c.secret) continue
          if (only && c.id !== only) continue
          for (const m of (db.messages[c.id] || [])) {
            if (m.deleted || !visibleFor(m, user.id)) continue
            const mediaName = ((m.media && (m.media.name || m.media.url)) || '').toLowerCase()
            if ((m.text || '').toLowerCase().includes(q) || mediaName.includes(q)) {
              messages.push({ chatId: c.id, chatTitle: c.type === 'private' ? authorName((c.members.find(x => x !== user.id) || user.id)) : (c.title || ''), ...withAuthor(m, user.id) })
            }
          }
        }
        messages.sort((a, b) => b.sentAt - a.sentAt)
        return json(res, 200, { users, chats, messages: messages.slice(0, 60) })
      }

      if (p === '/api/forward' && req.method === 'POST') {
        const from = findChatOf(user, body.fromChatId)
        if (!from) return json(res, 404, { error: 'گفتگوی مبدأ یافت نشد' })
        if (from.secret) return json(res, 400, { error: 'در چتِ سرّی هدایت ممکن نیست' })
        const seqs = (Array.isArray(body.seqs) ? body.seqs : [body.seq]).filter(Number.isInteger)
        const targets = (Array.isArray(body.toChatIds) ? body.toChatIds : [body.toChatId]).filter(Boolean)
        if (!seqs.length || !targets.length) return json(res, 400, { error: 'پیام یا مقصد انتخاب نشد' })
        const results = []
        const errors = []
        const dropAuth = !!body.dropAuthor
        const dropCap = !!body.dropCaption
        const isSilent = !!body.silent
        const comment = typeof body.comment === 'string' ? body.comment.trim() : ''

        for (const tid of targets) {
          const to = findChatOf(user, tid)
          if (!to) { errors.push({ chatId: tid, error: 'گفتگو یافت نشد' }); continue }
          if (to.secret) { errors.push({ chatId: tid, error: 'هدایت به چت سرّی پشتیبانی نمی‌شود' }); continue }
          if (!canSend(to, user.id)) { errors.push({ chatId: tid, error: 'اجازه ارسال در این گفتگو را ندارید' }); continue }
          const wait = slowModeLeft(to, user.id)
          if (wait) { errors.push({ chatId: tid, error: 'SLOW_MODE', slowModeLeft: wait }); continue }

          let sentCount = 0
          for (const sq of seqs) {
            const src = (db.messages[from.id] || []).find(x => x.seq === sq && !x.deleted)
            if (!src || !visibleFor(src, user.id)) continue
            if (src.media && src.media.once) continue
            if (src.media && !user.superAdmin && !canSendKind(to, user.id, src.media.kind)) continue
            if (src.poll && !memberMay(to, user.id, 'sendPolls')) continue
            if (/(?:https?:\/\/|www\.)/i.test(src.text || '') && !memberMay(to, user.id, 'embedLinks')) continue

            to.lastSentBy = to.lastSentBy || {}; to.lastSentBy[user.id] = Date.now()
            to.lastSeq++
            const hasMedia = !!src.media
            const msgText = (dropCap && hasMedia) ? '' : (src.text || '')
            const msg = {
              seq: to.lastSeq, id: uid(), authorId: user.id,
              text: msgText, media: src.media,
              poll: src.poll ? { ...src.poll, votes: {} } : undefined,
              fwdFrom: dropAuth ? undefined : (src.fwdFrom || {
                userId: src.authorId,
                name: authorName(src.authorId),
                avatar: authorAvatar(src.authorId),
                chatId: from.id,
                title: from.type === 'private' ? '' : (from.title || '')
              }),
              sentAt: Date.now(),
              silent: isSilent || undefined
            }
            ;(db.messages[to.id] = db.messages[to.id] || []).push(msg)
            ;(db.reads[to.id] = db.reads[to.id] || {})[user.id] = msg.seq
            markReadAt(to.id, user.id)
            broadcastChat(to, { t: 'msg.new', d: { chatId: to.id, message: withAuthor(msg, user.id) } })
            results.push({ chatId: to.id, seq: msg.seq })
            sentCount++
          }

          if (sentCount > 0 && comment) {
            to.lastSeq++
            const cmsg = {
              seq: to.lastSeq, id: uid(), authorId: user.id,
              text: comment,
              sentAt: Date.now(),
              silent: isSilent || undefined
            }
            ;(db.messages[to.id] = db.messages[to.id] || []).push(cmsg)
            ;(db.reads[to.id] = db.reads[to.id] || {})[user.id] = cmsg.seq
            markReadAt(to.id, user.id)
            broadcastChat(to, { t: 'msg.new', d: { chatId: to.id, message: withAuthor(cmsg, user.id) } })
            results.push({ chatId: to.id, seq: cmsg.seq })
          }
        }
        if (results.length > 0) save()
        if (!results.length && errors.length) {
          return json(res, 400, { ok: false, error: errors[0].error, errors })
        }
        return json(res, 200, { ok: true, sent: results, errors })
      }

      if (p === '/api/poll/vote' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === body.seq && !x.deleted)
        if (!m || !m.poll) return json(res, 404, { error: 'رأی‌گیری یافت نشد' })
        if (m.poll.closed) return json(res, 403, { error: 'رأی‌گیری بسته شده است' })
        let choices = Array.isArray(body.choices) ? body.choices : [body.choice]
        choices = choices.filter(i => Number.isInteger(i) && i >= 0 && i < m.poll.options.length)
        if (!m.poll.multiple) choices = choices.slice(0, 1)
        if (!choices.length) delete m.poll.votes[user.id]
        else m.poll.votes[user.id] = choices
        save()
        for (const memberId of chatMembers(chat)) pushToUser(memberId, { t: 'poll.update', d: { chatId: chat.id, seq: m.seq, poll: pollView(m.poll, memberId) } })
        return json(res, 200, { poll: pollView(m.poll, user.id) })
      }
      if (p === '/api/poll/close' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === body.seq && !x.deleted)
        if (!m || !m.poll) return json(res, 404, { error: 'رأی‌گیری یافت نشد' })
        if (m.authorId !== user.id && !canModerate(chat, user.id, 'editMessages')) return json(res, 403, { error: 'اجازه ندارید' })
        m.poll.closed = true
        save()
        for (const memberId of chatMembers(chat)) pushToUser(memberId, { t: 'poll.update', d: { chatId: chat.id, seq: m.seq, poll: pollView(m.poll, memberId) } })
        return json(res, 200, { ok: true })
      }

      if (p === '/api/views' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const seqs = (Array.isArray(body.seqs) ? body.seqs : [body.seq]).filter(Number.isInteger)
        const out = {}
        for (const sq of seqs) {
          const m = (db.messages[chat.id] || []).find(x => x.seq === sq && !x.deleted)
          if (!m || !m.viewedBy) continue
          if (!m.viewedBy.includes(user.id)) m.viewedBy.push(user.id)
          out[sq] = m.viewedBy.length
        }
        save()
        broadcastChat(chat, { t: 'msg.views', d: { chatId: chat.id, views: out } })
        return json(res, 200, { views: out })
      }

      if (p === '/api/block' && req.method === 'POST') {
        const target = String(body.userId || '')
        if (!db.users.some(u2 => u2.id === target)) return json(res, 404, { error: 'کاربر یافت نشد' })
        const list = (db.blocked[user.id] = db.blocked[user.id] || [])
        if (body.block === false) db.blocked[user.id] = list.filter(x => x !== target)
        else if (!list.includes(target)) list.push(target)
        save()
        pushToUser(user.id, { t: 'user.blocked', d: { userId: target, blocked: (db.blocked[user.id] || []).includes(target) } })
        return json(res, 200, { blocked: db.blocked[user.id] || [] })
      }
      if (p === '/api/block' && req.method === 'GET') {
        return json(res, 200, { blocked: (db.blocked[user.id] || []).map(id => db.users.find(u2 => u2.id === id)).filter(Boolean).map(publicUser) })
      }

      /* ---------------- v14.0.88: translate, link previews ---------------- */
      if (p === '/api/translate' && req.method === 'POST') {
        const mode = translateMode()
        if (mode === 'off') return json(res, 403, { error: 'TRANSLATE_DISABLED' })
        const text = String(body.text || '').slice(0, 5000).trim()
        const to = String(body.to || 'fa').slice(0, 10)
        if (!text) return json(res, 400, { error: 'EMPTY_TEXT' })
        if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(to)) return json(res, 400, { error: 'BAD_LANGUAGE' })
        const key = mode + '|' + to + '|' + crypto.createHash('sha1').update(text).digest('hex')
        const hit = TR_CACHE.get(key)
        if (hit) return json(res, 200, Object.assign({ cached: true }, hit))
        if (!rateOk('tr:' + user.id, 40, 60000)) return json(res, 429, { error: 'RATE_LIMITED' })
        try {
          const r = await EXTRAS.translate(text, to, { provider: mode, url: db.settings.translateUrl, key: db.settings.translateKey })
          if (!r || !r.text) return json(res, 502, { error: 'TRANSLATE_FAILED' })
          const out = { text: String(r.text).slice(0, 20000), from: String(r.from || '').slice(0, 12), to }
          TR_CACHE.set(key, out)
          if (TR_CACHE.size > 1500) TR_CACHE.delete(TR_CACHE.keys().next().value)
          return json(res, 200, out)
        } catch (e) {
          return json(res, 502, { error: 'TRANSLATE_FAILED' })
        }
      }
      if (p === '/api/link-preview' && req.method === 'GET') {
        if (!previewsOn()) return json(res, 200, { preview: null, off: true })
        const target = firstUrl(String(url.searchParams.get('url') || '').slice(0, 2000))
        if (!target) return json(res, 400, { error: 'BAD_URL' })
        if (!rateOk('lp:' + user.id, 30, 60000)) return json(res, 429, { error: 'RATE_LIMITED' })
        const pv = await getPreview(target, user.id)
        return json(res, 200, { preview: pv || null })
      }
      if (p === '/api/preview/remove' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const m = (db.messages[chat.id] || []).find(x => x.seq === Number(body.seq))
        if (!m || m.deleted) return json(res, 404, { error: 'پیام یافت نشد' })
        if (m.authorId !== user.id) return json(res, 403, { error: 'PREVIEW_DENIED' })
        delete m.preview
        m.noPreview = true
        save()
        broadcastChat(chat, { t: 'msg.preview', d: { chatId: chat.id, seq: m.seq, preview: null } })
        return json(res, 200, { ok: true })
      }

      if (p === '/api/applock' && req.method === 'GET') {
        return json(res, 200, { lock: db.appLock[user.id] || { on: false } })
      }
      if (p === '/api/applock' && req.method === 'POST') {
        const on = body.on !== false && body.on !== undefined ? !!body.on : false
        if (!on) {
          delete db.appLock[user.id]
          save()
          pushToUser(user.id, { t: 'applock.updated', d: { lock: { on: false } } })
          return json(res, 200, { lock: { on: false } })
        }
        const salt = String(body.salt || '').slice(0, 64)
        const hash = String(body.hash || '').slice(0, 128)
        if (!/^[0-9a-f]{16,}$/i.test(salt) || !/^[0-9a-f]{32,}$/i.test(hash)) {
          return json(res, 400, { error: 'رمز قفل نامعتبر است' })
        }
        const after = Math.max(0, Math.min(86400, Number(body.after) || 0))
        const lock = {
          on: true,
          salt,
          hash,
          after,
          bio: body.bio !== false,
          updatedAt: Date.now()
        }
        db.appLock[user.id] = lock
        save()
        pushToUser(user.id, { t: 'applock.updated', d: { lock } })
        return json(res, 200, { lock })
      }

      if (p === '/api/contacts' && req.method === 'POST') {
        const target = String(body.userId || '')
        if (!db.users.some(u2 => u2.id === target) || target === user.id) return json(res, 404, { error: 'کاربر یافت نشد' })
        const list = (db.contacts[user.id] = db.contacts[user.id] || [])
        if (body.add === false) db.contacts[user.id] = list.filter(x => x !== target)
        else if (!list.includes(target)) list.push(target)
        save()
        return json(res, 200, { contacts: db.contacts[user.id] || [] })
      }
      if (p === '/api/contacts' && req.method === 'GET') {
        return json(res, 200, {
          contacts: (db.contacts[user.id] || []).map(id => db.users.find(u2 => u2.id === id)).filter(Boolean).map(u2 => {
            const pu = publicUser(u2)
            const al = aliasOf(user.id, u2.id)
            pu.alias = al
            pu.realName = u2.name
            if (al) pu.name = al
            return pu
          }),
          names: db.contactNames[user.id] || {}
        })
      }

      if (p === '/api/contacts/name' && req.method === 'POST') {
        const target = String(body.userId || '')
        const tu = db.users.find(u2 => u2.id === target)
        if (!tu || target === user.id) return json(res, 404, { error: 'کاربر یافت نشد' })
        const name = String(body.name == null ? '' : body.name).trim().slice(0, 64)
        const m = (db.contactNames[user.id] = db.contactNames[user.id] || {})
        if (!name) delete m[target]
        else m[target] = name
        if (name) {
          const list = (db.contacts[user.id] = db.contacts[user.id] || [])
          if (!list.includes(target)) list.push(target)
        }
        save()
        pushToUser(user.id, { t: 'contact.name', d: { userId: target, name: name, realName: tu.name } })
        return json(res, 200, { ok: true, userId: target, name: name, realName: tu.name })
      }

      if (p === '/api/draft' && req.method === 'POST') {
        const sc=db.chats.find(c=>c.id===body.chatId);if(sc && sc.secret)secretError('SECRET_DRAFT_UNSUPPORTED',400)
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const d = (db.drafts[user.id] = db.drafts[user.id] || {})
        const text = String(body.text || '')
        if (!text.trim()) delete d[chat.id]
        else d[chat.id] = { text: text.slice(0, 4096), replyTo: Number.isInteger(body.replyTo) ? body.replyTo : null, at: Date.now() }
        save()
        pushToUser(user.id, { t: 'draft.updated', d: { chatId: chat.id, draft: d[chat.id] || null } })
        return json(res, 200, { ok: true })
      }

      if (p === '/api/folders' && req.method === 'GET') {
        return json(res, 200, { folders: db.folders[user.id] || [] })
      }
      if (p === '/api/folders' && req.method === 'POST') {
        const list = (db.folders[user.id] = db.folders[user.id] || [])
        if (body.remove) {
          db.folders[user.id] = list.filter(f => f.id !== body.remove)
        } else {
          const title = String(body.title || '').trim().slice(0, 32)
          if (!title) return json(res, 400, { error: 'نام پوشه را وارد کنید' })
          const chatIds = (Array.isArray(body.chatIds) ? body.chatIds : []).filter(id => db.chats.some(c => c.id === id))
          const f = { id: body.id || uid(), title, emoji: String(body.emoji || 'folder').slice(0, 16), chatIds }
          const i = list.findIndex(x => x.id === f.id)
          if (i >= 0) list[i] = f; else list.push(f)
        }
        save()
        pushToUser(user.id, { t: 'folders.updated', d: { folders: db.folders[user.id] || [] } })
        return json(res, 200, { folders: db.folders[user.id] || [] })
      }

      if (p === '/api/scheduled' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        return json(res, 200, { items: (db.scheduled[chat.id] || []).filter(s => s.authorId === user.id) })
      }
      if (p === '/api/scheduled' && req.method === 'POST') {
        const chat = findChatOf(user, body.chatId)
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const list = db.scheduled[chat.id] || []
        const item = list.find(s => s.id === body.id && s.authorId === user.id)
        if (!item) return json(res, 404, { error: 'پیام زمان‌بندی‌شده یافت نشد' })
        if(body.at!==undefined || body.scheduleAt!==undefined){
          const at=Number(body.at!==undefined?body.at:body.scheduleAt)
          if(!Number.isFinite(at)||at<=Date.now()+1000)return json(res,400,{error:'Scheduled time must be in the future'})
          item.at=at;save();return json(res,200,{ok:true,id:item.id,at})
        }
        db.scheduled[chat.id] = list.filter(s => s.id !== item.id)
        save()
        if (body.sendNow) { deliverScheduled(item); return json(res, 200, { sent: true }) }
        pushToUser(user.id, { t: 'scheduled.removed', d: { chatId: chat.id, id: item.id } })
        return json(res, 200, { ok: true })
      }

      /* ---------------------------------------------------------------- *
       * Removing an account
       *
       * The row itself has to stay: messages, group memberships and
       * reactions all point at this identifier, and dropping it would leave
       * holes all over other people's conversations. Instead every personal
       * detail is erased and the account becomes a tombstone, which the
       * client draws as a deleted account.
       * ---------------------------------------------------------------- */
      if ((p === '/api/account' && req.method === 'DELETE') ||
          (p === '/api/account/delete' && req.method === 'POST')) {
        const pass = String(body.password || '')
        if (!pass) return json(res, 400, { error: 'براي حذف حساب گذرواژه را وارد کنيد' })
        if (!verifyPass(user, pass)) return json(res, 403, { error: 'گذرواژه درست نيست' })
        if (user.superAdmin && db.users.filter(u => u.superAdmin && !u.deleted).length < 2) {
          return json(res, 400, { error: 'شما تنها مدير کل هستيد؛ اول کس ديگري را مدير کل کنيد' })
        }
        const gone = user.id
        revokeDeviceSecrets(gone,null)

        /* Step out of every group and channel, handing over anything this
           account was in charge of so no chat is left without an owner. */
        for (const c of db.chats) {
          if (!Array.isArray(c.members)) continue
          if (c.type === 'private') continue
          const wasMember = c.members.includes(gone)
          if (wasMember) c.members = c.members.filter(x => x !== gone)
          c.admins = (c.admins || []).filter(x => x !== gone)
          if (c.rights) delete c.rights[gone]
          if (c.restricted) delete c.restricted[gone]
          if (c.titles) delete c.titles[gone]
          if (c.creatorId === gone) {
            const heir = (c.admins || []).find(Boolean) || (c.members || []).find(Boolean) || null
            c.creatorId = heir
            if (heir && !(c.admins || []).includes(heir)) c.admins = [...(c.admins || []), heir]
          }
          if (wasMember) broadcastChat(c, { t: 'chat.updated', d: { chatId: c.id, title: c.title, avatar: c.avatar || null } })
        }

        /* Drafts, folders, blocks and devices are personal, so they go. */
        delete db.blocked[gone]
        for (const k of Object.keys(db.blocked)) {
          if (Array.isArray(db.blocked[k])) db.blocked[k] = db.blocked[k].filter(x => x !== gone)
        }
        if (db.folders) delete db.folders[gone]
        if (db.devices) delete db.devices[gone]
        if (db.contactNames) delete db.contactNames[gone]
        // Purge the account-bound lock and personal drafts/preferences too.
        for (const store of [db.appLock, db.drafts, db.prefs, db.hidden, db.contacts, db.keys, db.deviceKeys, db.gifs, db.mentions, db.stickerInstalls, db.stickerRecent]) {
          if (store) delete store[gone]
        }
        for (const rows of [db.reads, db.readAt]) {
          if (rows) for (const value of Object.values(rows)) if (value && typeof value === 'object') delete value[gone]
        }
        for (const list of Object.values(db.contacts || {})) {
          if (Array.isArray(list)) { let i; while ((i = list.indexOf(gone)) !== -1) list.splice(i, 1) }
        }
        for (const cid of Object.keys(db.scheduled || {})) {
          db.scheduled[cid] = (db.scheduled[cid] || []).filter(x => x.authorId !== gone)
        }

        if (body.wipeMessages) {
          /* Optional: also blank out everything this account ever wrote. */
          for (const cid of Object.keys(db.messages || {})) {
            for (const m of db.messages[cid] || []) {
              if (m.authorId !== gone || m.deleted) continue
              m.deleted = true
              m.text = null
              delete m.media
              delete m.reactions
              delete m.poll
            }
          }
        }

        user.deleted = true
        user.deletedAt = Date.now()
        user.name = 'Deleted Account'
        user.username = null
        user.avatar = null
        user.photos = []
        user.bio = ''
        user.phone = ''
        user.phoneCountry = ''
        user.phoneDiscoverable = false
        user.hideLastSeen = true
        user.lastSeen = null
        user.superAdmin = false
        user.privacy = {}
        user.passHash = null
        user.salt = null
        user.recoveryHash = null
        user.recHash = null
        user.recSalt = null
        user.recCreatedAt = null
        user.recSavedAt = null
        user.phoneHash = null
        user.twoStepHash = null
        user.twoStepHint = ''
        user.loginHistory = []
        user.tokenVersion = (user.tokenVersion || 0) + 1
        user.revokedSessions = []
        save()

        broadcastAll({ t: 'user.updated', d: { user: publicUser(user) } })
        pushToUser(gone, { t: 'account.deleted', d: {} })
        return json(res, 200, { ok: true, deleted: true })
      }

      if (p === '/api/sessions' && req.method === 'GET') {
        const list = (db.devices[user.id] || []).map(d => ({ ...d, current: d.deviceId === req.headers['x-device-id'] }))
        return json(res, 200, { sessions: list })
      }
      if (p === '/api/sessions' && req.method === 'POST') {
        const list = db.devices[user.id] || []
        const cur = String(req.headers['x-device-id'] || '')
        const kill = String(body.revoke || body.remove || body.deviceId || '')
        const killed = body.all ? list.filter(d => d.deviceId !== cur) : list.filter(d => d.deviceId === kill)
        db.devices[user.id] = body.all ? list.filter(d => d.deviceId === cur) : list.filter(d => d.deviceId !== kill)
        if (!Array.isArray(user.revokedSessions)) user.revokedSessions = []
        revokeDeviceSecrets(user.id,killed.map(d=>d.deviceId))
        killed.forEach(d => { if (d.sid) user.revokedSessions.push(d.sid) })
        if (user.revokedSessions.length > 200) user.revokedSessions = user.revokedSessions.slice(-200)
        save()
        return json(res, 200, { sessions: db.devices[user.id], revoked: killed.length })
      }

      if (p === '/api/logout' && req.method === 'POST') {
        revokeDeviceSecrets(user.id,body.all?null:[deviceOf(req)])
        const cur = String(req.headers['x-device-id'] || '')
        if (body.all) {
          user.tokenVersion = (user.tokenVersion || 0) + 1
          db.devices[user.id] = []
          save()
          return json(res, 200, { ok: true, all: true })
        }
        db.devices[user.id] = (db.devices[user.id] || []).filter(d => d.deviceId !== cur)
        save()
        return json(res, 200, { ok: true })
      }

      if (p === '/api/recovery' && req.method === 'GET') {
        return json(res, 200, {
          hasPhrase: !!user.recHash,
          saved: !!user.recSavedAt,
          createdAt: user.recCreatedAt || null,
          twoStep: !!user.twoStepHash,
          loginHistory: (user.loginHistory || []).slice(-15).reverse()
        })
      }
      if (p === '/api/recovery/confirm' && req.method === 'POST') {
        if (!user.recHash) return json(res, 400, { error: 'عبارت بازیابی وجود ندارد' })
        const given = hashPhrase(body.phrase, user.recSalt)
        const ok = given.length === user.recHash.length &&
          crypto.timingSafeEqual(Buffer.from(given), Buffer.from(user.recHash))
        if (!ok) return json(res, 400, { error: 'عبارت واردشده با عبارت شما یکی نیست' })
        user.recSavedAt = Date.now(); save()
        return json(res, 200, { ok: true, saved: true })
      }
      if (p === '/api/recovery/new' && req.method === 'POST') {
        if (!verifyPass(user, String(body.password || ''))) {
          return json(res, 403, { error: 'رمز عبور فعلی اشتباه است' })
        }
        const phrase = makePhrase(12)
        user.recSalt = crypto.randomBytes(16).toString('hex')
        user.recHash = hashPhrase(phrase, user.recSalt)
        user.recCreatedAt = Date.now(); user.recSavedAt = null
        save()
        return json(res, 200, { recoveryPhrase: phrase, recoveryWords: phrase.split(' ') })
      }
      if (p === '/api/twostep' && req.method === 'POST') {
        if (!verifyPass(user, String(body.password || ''))) {
          return json(res, 403, { error: 'رمز عبور فعلی اشتباه است' })
        }
        const code = String(body.code || '')
        if (!code) { user.twoStepHash = null; user.twoStepHint = ''; save(); return json(res, 200, { twoStep: false }) }
        if (code.length < 4) return json(res, 400, { error: 'رمز دوم حداقل ۴ کاراکتر باشد' })
        user.twoStepHash = hashPass(code, user.salt)
        user.twoStepHint = String(body.hint || '').slice(0, 60)
        save()
        return json(res, 200, { twoStep: true })
      }

      if (p === '/api/resolveMentions' && req.method === 'POST') {
        const names = Array.isArray(body.usernames) ? body.usernames.slice(0, 60) : []
        const out = {}
        names.forEach(raw => {
          const n = String(raw || '').toLowerCase().replace(/^@/, '')
          if (!n) return
          const u2 = db.users.find(x => String(x.username || '').toLowerCase() === n)
          if (u2) { out[n] = { type: 'user', ...publicUser(u2) }; return }
          const c2 = db.chats.find(c => String(c.username || '').toLowerCase() === n)
          if (c2) out[n] = { type: 'chat', id: c2.id, title: c2.title || '', username: c2.username, avatar: c2.avatar || null }
        })
        return json(res, 200, { resolved: out })
      }

      if (p === '/api/emojipack' && req.method === 'GET') {
        return json(res, 200, { pack: db.emojiPack })
      }
      if (p === '/api/emojipack' && req.method === 'POST') {
        const map = body && body.map
        if (!map || typeof map !== 'object') return json(res, 400, { error: 'نقشهٔ ایموجی نامعتبر است' })
        const keys = Object.keys(map)
        if (!keys.length) return json(res, 400, { error: 'بسته خالی است' })
        if (keys.length > 6000) return json(res, 400, { error: 'تعداد ایموجی بیش از حد مجاز است' })
        const clean = {}
        for (const k of keys) {
          const v = String(map[k] || '')
          if (!/^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,16})?$/i.test(v)) continue
          if (k.length > 24) continue
          clean[k] = v
        }
        if (!Object.keys(clean).length) return json(res, 400, { error: 'هیچ تصویر معتبری در بسته نبود' })
        db.emojiPack = {
          name: String((body && body.name) || 'بستهٔ سفارشی').slice(0, 60),
          map: clean,
          count: Object.keys(clean).length,
          byUserId: user.id,
          updatedAt: Date.now()
        }
        save()
        broadcastAll({ t: 'emojipack', d: { count: db.emojiPack.count, name: db.emojiPack.name } })
        return json(res, 200, { pack: db.emojiPack })
      }
      if (p === '/api/emojipack' && req.method === 'DELETE') {
        db.emojiPack = null
        save()
        broadcastAll({ t: 'emojipack', d: { count: 0 } })
        return json(res, 200, { ok: true })
      }

      if (p === '/api/gifs' && req.method === 'GET') {
        return json(res, 200, { gifs: db.gifs[user.id] || [] })
      }
      if (p === '/api/gifs' && req.method === 'POST') {
        const url2 = String(body.url || '')
        if (!/^\/uploads\/[A-Za-z0-9._-]{1,200}$/.test(url2)) return json(res, 400, { error: 'آدرس گیف نامعتبر است' })
        if (!db.gifs[user.id]) db.gifs[user.id] = []
        const list = db.gifs[user.id].filter(g => g.url !== url2)
        list.unshift({
          url: url2,
          width: Number(body.width) || 0,
          height: Number(body.height) || 0,
          title: String(body.title || '').slice(0, 60),
          addedAt: Date.now()
        })
        db.gifs[user.id] = list.slice(0, 200)
        save()
        return json(res, 200, { gifs: db.gifs[user.id] })
      }
      if (p === '/api/gifs' && req.method === 'DELETE') {
        db.gifs[user.id] = (db.gifs[user.id] || []).filter(g => g.url !== String(body.url || ''))
        save()
        return json(res, 200, { gifs: db.gifs[user.id] })
      }

      /* ----- Stories ----- */
      if (p === '/api/stories' && req.method === 'GET') {
        if (db.settings.allowStories === false) {
          return json(res, 200, { ok: true, disabled: true, myStories: [], userStories: [] })
        }
        const now = Date.now()
        const hidden = new Set((db.storyHides || {})[user.id] || [])
        const active = (db.stories || []).filter(s => (s.expiresAt || 0) > now)
        const myStories = []
        const grouped = new Map()

        for (const s of active) {
          const u = db.users.find(x => x.id === s.userId)
          const views = Array.isArray(s.views) ? s.views : []
          const likes = Array.isArray(s.likes) ? s.likes : []
          const item = {
            id: s.id,
            userId: s.userId,
            userName: u ? (u.name || u.username) : 'کاربر',
            userUsername: u ? (u.username || '') : '',
            userAvatar: u ? (u.avatar || '') : '',
            media: s.media || null,
            caption: s.caption || '',
            duration: s.duration || 5,
            createdAt: s.createdAt,
            expiresAt: s.expiresAt,
            viewsCount: views.length,
            isViewed: views.includes(user.id),
            isLiked: likes.includes(user.id),
            likesCount: likes.length
          }
          if (s.userId === user.id) {
            myStories.push(item)
          } else if (!hidden.has(s.userId)) {
            if (!privacyAllows(s.userId, user.id, 'seeStories')) continue
            if (item.media && item.media.privacy === 'close_friends') {
              const cf = (db.closeFriends || {})[s.userId] || []
              if (!cf.includes(user.id)) continue
            }

            if (!grouped.has(s.userId)) {
              grouped.set(s.userId, {
                user: { id: s.userId, name: u ? (u.name || '') : '', username: u ? (u.username || '') : '', avatar: u ? (u.avatar || '') : '' },
                stories: [],
                hasUnread: false
              })
            }
            const g = grouped.get(s.userId)
            g.stories.push(item)
            if (!item.isViewed) g.hasUnread = true
          }
        }
        const userStories = Array.from(grouped.values()).sort((a, b) => {
          if (a.hasUnread !== b.hasUnread) return a.hasUnread ? -1 : 1
          const aLast = a.stories[a.stories.length - 1]?.createdAt || 0
          const bLast = b.stories[b.stories.length - 1]?.createdAt || 0
          return bLast - aLast
        })
        return json(res, 200, { ok: true, myStories, userStories })
      }

      if (p === '/api/stories' && req.method === 'POST') {
        if (db.settings.allowStories === false) {
          return json(res, 403, { error: 'استوری توسط مدیر غیرفعال شده است' })
        }
        const media = body.media
        if (!media || !media.url) return json(res, 400, { error: 'رسانه معتبر نیست' })
        const now = Date.now()
        const sid = uid()
        const cap = String(body.caption || '').slice(0, 1000)
        const dur = Math.max(3, Math.min(60, Number(body.duration || 5)))
        const exp = now + 24 * 3600 * 1000
        const item = {
          id: sid,
          userId: user.id,
          media,
          caption: cap,
          duration: dur,
          createdAt: now,
          expiresAt: exp,
          views: [],
          likes: []
        }
        db.stories = db.stories || []
        db.stories.push(item)
        save()
        broadcastAll({
          t: 'story.new',
          d: { storyId: sid, userId: user.id, userName: user.name, userAvatar: user.avatar || '' }
        })
        return json(res, 200, { ok: true, id: sid, createdAt: now, expiresAt: exp })
      }

      if (p === '/api/stories/viewers' && req.method === 'GET') {
        const sid = String(url.searchParams.get('storyId') || '')
        const story = (db.stories || []).find(s => s.id === sid)
        if (!story) return json(res, 404, { error: 'استوری یافت نشد' })
        const views = Array.isArray(story.views) ? story.views : []
        const likes = Array.isArray(story.likes) ? story.likes : []
        const viewers = views.map(uid => {
          const u = db.users.find(x => x.id === uid)
          return {
            user: u ? publicUser(u) : { id: uid, name: 'کاربر', username: '', avatar: null },
            liked: likes.includes(uid)
          }
        })
        return json(res, 200, { ok: true, viewers, likesCount: likes.length, viewsCount: views.length })
      }

      if (p === '/api/stories/view' && req.method === 'POST') {
        const sid = String(body.storyId || '')
        const item = (db.stories || []).find(s => s.id === sid)
        if (item) {
          item.views = Array.isArray(item.views) ? item.views : []
          if (!item.views.includes(user.id)) {
            item.views.push(user.id)
            save()
          }
        }
        return json(res, 200, { ok: true })
      }

      if (p === '/api/stories/like' && req.method === 'POST') {
        const sid = String(body.storyId || '')
        const item = (db.stories || []).find(s => s.id === sid)
        let liked = false
        if (item) {
          item.likes = Array.isArray(item.likes) ? item.likes : []
          if (item.likes.includes(user.id)) {
            item.likes = item.likes.filter(id => id !== user.id)
            liked = false
          } else {
            item.likes.push(user.id)
            liked = true
          }
          save()
        }
        return json(res, 200, { ok: true, liked })
      }

      if (p === '/api/stories/hide' && req.method === 'POST') {
        const targetId = String(body.userId || '')
        const hide = body.hide !== false
        if (!targetId) return json(res, 400, { error: 'userId required' })
        db.storyHides = db.storyHides || {}
        let list = db.storyHides[user.id] || []
        if (hide) {
          if (!list.includes(targetId)) list.push(targetId)
        } else {
          list = list.filter(id => id !== targetId)
        }
        db.storyHides[user.id] = list
        save()
        return json(res, 200, { ok: true, hidden: hide })
      }

      if (p === '/api/stories/user' && req.method === 'GET') {
        const uid = url.searchParams.get('userId') || user.id
        const now = Date.now()
        const rows = (db.stories || []).filter(s => s.userId === uid && (s.expiresAt || 0) > now)
        const u = db.users.find(x => x.id === uid)
        const items = rows.map(r => {
          const views = Array.isArray(r.views) ? r.views : []
          const likes = Array.isArray(r.likes) ? r.likes : []
          return {
            id: r.id,
            userId: r.userId,
            userName: u ? (u.name || '') : '',
            userAvatar: u ? (u.avatar || '') : '',
            media: r.media || null,
            caption: r.caption || '',
            duration: r.duration || 5,
            createdAt: r.createdAt,
            expiresAt: r.expiresAt,
            viewsCount: views.length,
            isViewed: views.includes(user.id),
            isLiked: likes.includes(user.id),
            likesCount: likes.length
          }
        })
        return json(res, 200, { ok: true, stories: items })
      }

      if (p === '/api/stories' && req.method === 'DELETE') {
        const sid = String(body.storyId || url.searchParams.get('storyId') || '')
        const idx = (db.stories || []).findIndex(s => s.id === sid)
        if (idx < 0) return json(res, 404, { error: 'story not found' })
        const item = db.stories[idx]
        if (item.userId !== user.id && !user.superAdmin) return json(res, 403, { error: 'access denied' })
        db.stories.splice(idx, 1)
        save()
        return json(res, 200, { ok: true })
      }

      if (p === '/api/readers' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const seq = Number(url.searchParams.get('seq')) || 0
        const reads = db.reads[chat.id] || {}
        const times = db.readAt[chat.id] || {}
        const msg = (db.messages[chat.id] || []).find(mm => mm.seq === seq) || null
        const rx = (msg && msg.reactions) || {}
        const reactOf = (id) => {
          for (const k of Object.keys(rx)) if ((rx[k] || []).includes(id)) return k
          return null
        }
        const candidateIds = new Set(chatMembers(chat).filter(id => (reads[id] || 0) >= seq))
        for (const k of Object.keys(rx)) {
          for (const uid of (rx[k] || [])) candidateIds.add(uid)
        }

        const readers = Array.from(candidateIds)
          .map(id => {
            const u2 = db.users.find(x => x.id === id)
            if (!u2) return null
            const pu = publicUser(u2)
            pu.at = times[id] || (msg ? msg.at : null)
            pu.reaction = reactOf(id)
            pu.admin = isAdmin(chat, id)
            pu.title = ((chat.titles || {})[id]) || null
            return pu
          })
          .filter(Boolean)
          .sort((a, b) => {
            if (a.reaction && !b.reaction) return -1
            if (!a.reaction && b.reaction) return 1
            return (b.at || 0) - (a.at || 0)
          })
        const total = chatMembers(chat).filter(id => id !== user.id).length
        /* A channel never names its readers. Telegram only shows a view count
           there, because the subscriber list of a public channel is private and
           a per-message reader list would hand the whole list to anyone who
           opened a message. Groups and private chats keep the named list. */
        const hideNames = chat.type === 'channel'
        return json(res, 200, {
          readers: hideNames ? [] : readers.slice(0, 200),
          views: readers.length,
          namesHidden: hideNames,
          total,
          type: chat.type,
          sentAt: msg ? (msg.at || null) : null,
          editedAt: msg && msg.editedAt ? msg.editedAt : null,
          deliveredCount: readers.length
        })
      }

      if (p === '/api/chatFull' && req.method === 'GET') {
        const chat = findChatOf(user, url.searchParams.get('chatId'))
        if (!chat) return json(res, 404, { error: 'گفتگو یافت نشد' })
        const msgs = (db.messages[chat.id] || []).filter(m => !m.deleted && visibleFor(m, user.id))
        const allIdsOf = chatMembers(chat)
        const seeMembers = chat.type !== 'channel' || isAdmin(chat, user.id) || !!user.superAdmin
        return json(res, 200, {
          chat: dialogFor(user, chat),
          members: seeMembers
            ? allIdsOf.slice(0, 200).map(id => db.users.find(u2 => u2.id === id)).filter(Boolean).map(publicUser)
            : [],
          count: allIdsOf.length,
          memberCount: allIdsOf.length,
          membersHidden: !seeMembers,
          admins: chat.admins || [],
          titles: chat.titles || {},
          banned: (chat.banned || []).map(id => db.users.find(u2 => u2.id === id)).filter(Boolean).map(publicUser),
          invite: (chat.type === 'group' || chat.type === 'channel') && isAdmin(chat, user.id) ? inviteOf(chat) : null,
          pinnedMessages: (chat.pinned || []).map(sq => msgs.find(m => m.seq === sq)).filter(Boolean).map(m => withAuthor(m, user.id)),
          media: msgs.filter(m => m.media).slice(-120).map(m => withAuthor(m, user.id)),
          links: msgs.filter(m => /https?:\/\//i.test(m.text || '')).slice(-60).map(m => withAuthor(m, user.id)),
        })
      }

      return json(res, 404, { error: 'یافت نشد' })
    }

    if (p.startsWith('/dlist/')) {
      const name = path.basename(p)
      let full = path.join(__dirname, 'dlist', name)
      if (!fs.existsSync(full)) full = path.join(__dirname, 'native', 'dist', name)
      if (!fs.existsSync(full)) { res.writeHead(404); return res.end('not found') }
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="' + name + '"',
        'Content-Length': fs.statSync(full).size
      })
      return fs.createReadStream(full).pipe(res)
    }

    if (p.startsWith('/uploads/')) {
      sweepTimedMessages()
      const name = path.basename(p)
      if(db.timedFiles[name]){res.writeHead(410,{'Cache-Control':'no-store'});return res.end('Expired media')}
      const full = path.join(UPLOAD_DIR, name)
      fs.stat(full, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); return res.end('not found') }
        const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream'

        let head = Buffer.alloc(0)
        try {
          const fd = fs.openSync(full, 'r')
          const b = Buffer.alloc(MC.HEADER)
          const n = fs.readSync(fd, b, 0, MC.HEADER, 0)
          fs.closeSync(fd)
          head = b.subarray(0, n)
        } catch (e) {}
        const enc = MC.isEncrypted(head)
        const size = enc ? Math.max(0, st.size - MC.HEADER) : st.size

        const risky = /^\.(html?|xht(ml)?|svgz?|xml|xsl|mht(ml)?)$/i.test(path.extname(full))
        const safeType = risky ? 'application/octet-stream' : type
        const base = {
          'Content-Type': safeType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store, max-age=0',
          'Accept-Ranges': 'bytes',
        }
        const want = String(url.searchParams.get('name') || '').slice(0, 120)
        const clean = want.replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, '_').trim()
        if (clean || risky) {
          const fallback = (clean || name).replace(/[^ -~]/g, '_')
          base['Content-Disposition'] = (risky ? 'attachment' : 'inline') +
            '; filename="' + fallback + '"' +
            (clean ? "; filename*=UTF-8''" + encodeURIComponent(clean) : '')
        }
        const range = req.headers.range
        const mr = range && /^bytes=(\d*)-(\d*)$/.exec(String(range).trim())
        let start = 0
        let end = size - 1
        let partial = false
        if (mr) {
          let s = mr[1] === '' ? null : parseInt(mr[1], 10)
          let e = mr[2] === '' ? null : parseInt(mr[2], 10)
          if (s === null && e !== null) { s = Math.max(0, size - e); e = size - 1 }
          if (s === null) s = 0
          if (e === null || e >= size) e = size - 1
          if (s > e || s >= size) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + size })
            return res.end()
          }
          start = s; end = e; partial = true
          base['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
        }
        base['Content-Length'] = end - start + 1
        res.writeHead(partial ? 206 : 200, base)
        if (req.method === 'HEAD') return res.end()

        if (!enc) {
          return fs.createReadStream(full, partial ? { start, end } : undefined).pipe(res)
        }
        const d = MC.decipherAt(keyForFile(full, head), head, start)
        const rs = fs.createReadStream(full, { start: d.fileStart, end: MC.HEADER + end })
        let skip = d.skip
        rs.on('error', () => { try { res.end() } catch (e2) {} })
        rs.on('data', chunk => {
          let out = d.decipher.update(chunk)
          if (skip > 0) {
            if (out.length <= skip) { skip -= out.length; return }
            out = out.subarray(skip)
            skip = 0
          }
          if (out.length) res.write(out)
        })
        rs.on('end', () => {
          try {
            let tail = d.decipher.final()
            if (skip > 0 && tail.length) { tail = tail.subarray(Math.min(skip, tail.length)) }
            if (tail.length) res.write(tail)
          } catch (e2) {}
          res.end()
        })
      })
      return
    }

    const STATIC_CACHE = global.__STATIC_CACHE || (global.__STATIC_CACHE = new Map())
    let file = p === '/' ? '/index.html' : p
    if (p === '/status' || p === '/network' || p === '/dashboard') file = '/status.html'
    file = path.normalize(file).replace(/^(\.\.[\/\\])+/, '')
    const full = path.join(ROOT, 'public', file)
    if (!full.startsWith(path.join(ROOT, 'public'))) { res.writeHead(403); return res.end() }

    fs.stat(full, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); return res.end('not found') }

      const ext = path.extname(full).toLowerCase()
      const cType = MIME[ext] || 'application/octet-stream'
      const etag = `"${st.size}-${Math.floor(st.mtimeMs)}"`

      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { 'ETag': etag })
        return res.end()
      }

      const hasVersion = url.searchParams.has('v')
      const isFontOrAsset = /^\.(woff2?|ttf|otf|eot|webp|png|jpg|jpeg|gif)$/i.test(ext)
      const isHtml = ext === '.html'
      const cacheControl = isHtml
        ? 'no-cache, must-revalidate'
        : (hasVersion || isFontOrAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=86400')

      const acceptEncoding = req.headers['accept-encoding'] || ''
      const canGzip = /\bgzip\b/i.test(acceptEncoding) && /^(text\/|application\/(javascript|json|manifest\+json|xml)|image\/svg\+xml)/i.test(cType)

      /* v14.0.88: the on-device ML runtime (public/vendor) ships a ~9 MB wasm
         that gzips to ~3 MB. It is far too big for the synchronous path below,
         so it is compressed once in the background and served from memory. */
      if (ext === '.wasm') {
        const BIG = global.__BIG_GZ || (global.__BIG_GZ = new Map())
        const okGz = /\bgzip\b/i.test(acceptEncoding)
        const ent = BIG.get(full)
        const head = { 'Content-Type': cType, 'Cache-Control': cacheControl, 'ETag': etag, 'Vary': 'Accept-Encoding' }
        if (okGz && ent && ent.mtime === st.mtimeMs && ent.gz) {
          res.writeHead(200, Object.assign(head, { 'Content-Encoding': 'gzip', 'Content-Length': ent.gz.length }))
          return res.end(ent.gz)
        }
        if (!ent || ent.mtime !== st.mtimeMs) {
          BIG.set(full, { mtime: st.mtimeMs, gz: null })
          fs.readFile(full, (e1, raw) => {
            if (e1) return
            zlib.gzip(raw, { level: 6 }, (e2, gz) => { if (!e2) BIG.set(full, { mtime: st.mtimeMs, gz }) })
          })
        }
        res.writeHead(200, Object.assign(head, { 'Content-Length': st.size }))
        return fs.createReadStream(full).pipe(res)
      }

      const cached = STATIC_CACHE.get(full)
      if (cached && cached.mtime === st.mtimeMs) {
        const sendGz = canGzip && cached.gz
        res.writeHead(200, {
          'Content-Type': cType,
          'Content-Length': sendGz ? cached.gz.length : cached.raw.length,
          'Cache-Control': cacheControl,
          'ETag': etag,
          'Vary': 'Accept-Encoding',
          ...(sendGz ? { 'Content-Encoding': 'gzip' } : {})
        })
        return res.end(sendGz ? cached.gz : cached.raw)
      }

      fs.readFile(full, (rErr, rawData) => {
        if (rErr) { res.writeHead(404); return res.end('not found') }

        let gzData = null
        if (canGzip && rawData.length > 512) {
          try { gzData = zlib.gzipSync(rawData, { level: 6 }) } catch (_) {}
        }

        if (st.size < 2 * 1024 * 1024) {
          if (STATIC_CACHE.size > 200) STATIC_CACHE.clear()
          STATIC_CACHE.set(full, { mtime: st.mtimeMs, raw: rawData, gz: gzData })
        }

        const sendGz = canGzip && gzData
        res.writeHead(200, {
          'Content-Type': cType,
          'Content-Length': sendGz ? gzData.length : rawData.length,
          'Cache-Control': cacheControl,
          'ETag': etag,
          'Vary': 'Accept-Encoding',
          ...(sendGz ? { 'Content-Encoding': 'gzip' } : {})
        })
        res.end(sendGz ? gzData : rawData)
      })
    })
  } catch (e) {
    if(e.apiCode) { try { json(res,e.status || 400,{error:e.apiCode,code:e.apiCode}) } catch (_) {}; return }
    console.error('Request failed:', e)
    try { json(res, 500, { error: 'خطای داخلی سرور' }) } catch {}
  }
}))

try { auditMediaKeys() } catch (e) { }
try { ensureSuperAdmin() } catch (e) { console.error('تعیین سوپرادمین ناموفق:', e.message) }

function lanAddresses () {
  const out = []
  const hostIp = process.env.HOST_LAN_IP || process.env.LAN_IP
  if (hostIp && !/^(127\.|0\.0\.0\.0)/.test(hostIp)) {
    out.push({ name: 'Host Wi-Fi (LAN)', address: hostIp })
  }
  try {
    const nets = require('os').networkInterfaces()
    for (const name of Object.keys(nets)) {
      for (const ni of (nets[name] || [])) {
        if (ni.family === 'IPv4' && !ni.internal && ni.address !== hostIp) out.push({ name, address: ni.address })
      }
    }
  } catch {}
  return out
}

server.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddresses()
  console.log('')
  console.log('  ==============================================================')
  console.log('    MESSENGER ' + APP_VERSION + ' — STANDALONE SERVER READY')
  console.log('  ==============================================================')
  console.log('  [DASHBOARD] وضعیت سرور و لتنسی: http://localhost:' + PORT + '/status')
  console.log('  [WEB CLIENT] ورود به پیام‌رسان: http://localhost:' + PORT)
  if (lan.length) {
    console.log('')
    console.log('  [NETWORK] آدرس‌های اتصال در شبکهٔ داخلی و اینترانت:')
    for (const a of lan) console.log('            http://' + a.address + ':' + PORT + '   (' + a.name + ')')
    console.log('')
    console.log('  [ANDROID APK] دانلود مستقیم اپ: http://localhost:' + PORT + '/dlist/messenger-native.apk')
  } else {
    console.log('  [هشدار] کارت شبکهٔ فعالی پیدا نشد — وای‌فای یا شبکه را بررسی کنید.')
  }
  console.log('  [EXIT] برای توقف سرور: Ctrl+C')
  console.log('  ==============================================================')
  console.log('')
})
