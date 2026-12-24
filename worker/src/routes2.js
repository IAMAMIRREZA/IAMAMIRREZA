import * as BP from './backend14024.js'
/* Second half of the server.js port: every route index.js did not cover.
 * Shapes mirror server.js exactly, because the same web client talks to both.
 * index.js calls extraRoutes() right before the fallback response.
 */

const extraReady = new WeakSet()

const STICKER_SEED = [
  ['smile', 'lachlan'], ['grin', 'khande'], ['heart', 'ghalb'], ['thumb', 'taeed'],
  ['cry', 'gerye'], ['wow', 'taajjob'], ['sleep', 'khab'], ['fire', 'atash'],
  ['star', 'setare'], ['cool', 'eynaki'], ['broken', 'ghalb shekaste'], ['party', 'jashn']
]

async function seedStickers (env) {
  const row = await env.DB.prepare('SELECT id FROM stickerpacks WHERE isDefault = 1 LIMIT 1').first()
  if (row) return
  const items = STICKER_SEED.map(function (pair) { return { id: 'stkseed' + pair[0], url: '/stickers/' + pair[0] + '.png', emoji: pair[1] } })
  await env.DB.prepare(
    'INSERT OR IGNORE INTO stickerpacks (id, title, slug, authorId, icon, items, isPublic, isDefault, createdAt) VALUES (?,?,?,?,?,?,?,?,?)'
  ).bind('packclassic', 'Classic stickers', 'classic', 'system', items[0].url, JSON.stringify(items), 1, 1, Date.now()).run()
}

let schemaExtraReady = false
export async function ensureExtra (env) {
  if (schemaExtraReady) return
  if (extraReady.has(env.DB)) { schemaExtraReady = true; return }
  extraReady.add(env.DB)
  schemaExtraReady = true
  try {
    await env.DB.batch([
      env.DB.prepare('CREATE TABLE IF NOT EXISTS userdata (userId TEXT NOT NULL, k TEXT NOT NULL, v TEXT, PRIMARY KEY (userId, k))'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS blocks (userId TEXT NOT NULL, peerId TEXT NOT NULL, PRIMARY KEY (userId, peerId))'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS stickerpacks (id TEXT PRIMARY KEY, title TEXT, slug TEXT, authorId TEXT, icon TEXT, items TEXT, isPublic INTEGER, isDefault INTEGER, createdAt INTEGER)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS stickerinstalls (userId TEXT NOT NULL, packId TEXT NOT NULL, PRIMARY KEY (userId, packId))'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS contacts (userId TEXT NOT NULL, contactId TEXT NOT NULL, createdAt INTEGER, PRIMARY KEY (userId, contactId))'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS e2e_keys (userId TEXT PRIMARY KEY, ik TEXT NOT NULL, spk TEXT NOT NULL, sig TEXT NOT NULL, gen INTEGER DEFAULT 0, at INTEGER)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS e2e_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, userId TEXT NOT NULL, k TEXT NOT NULL)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS e2e_otp_user ON e2e_otp(userId, id)'),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, userId TEXT NOT NULL, media TEXT NOT NULL, caption TEXT, duration INTEGER DEFAULT 5, createdAt INTEGER, expiresAt INTEGER, views TEXT DEFAULT '[]', likes TEXT DEFAULT '[]')"),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS stories_user ON stories (userId)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS stories_exp ON stories (expiresAt)'),
      env.DB.prepare('CREATE TABLE IF NOT EXISTS story_hides (userId TEXT NOT NULL, hiddenUserId TEXT NOT NULL, PRIMARY KEY (userId, hiddenUserId))')
    ])
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE messages ADD COLUMN hiddenFor TEXT').run()
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE users ADD COLUMN photos TEXT').run()
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE chats ADD COLUMN invite TEXT').run()
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE messages ADD COLUMN service TEXT').run()
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE contacts ADD COLUMN alias TEXT').run()
  } catch (e) {}
  try {
    await env.DB.prepare('ALTER TABLE chats ADD COLUMN secret INTEGER DEFAULT 0').run()
  } catch (e) {}
  try {
    await env.DB.prepare('DROP INDEX IF EXISTS users_name_ci').run()
  } catch (e) {}
  try {
    await seedStickers(env)
  } catch (e) {}
}

async function getData(env,userId,k,fb) {const r=await env.DB.prepare('SELECT v FROM userdata WHERE userId=? AND k=?').bind(userId,k).first();return r?BP.parseStored(r.v,fb):fb}

async function setData (env, userId, k, val) {
  await env.DB.prepare('INSERT OR REPLACE INTO userdata (userId, k, v) VALUES (?,?,?)')
    .bind(userId, k, JSON.stringify(val)).run()
}

export async function aliasMap (env, userId) {
  const out = {}
  try {
    const rs = await env.DB.prepare(
      "SELECT contactId, alias FROM contacts WHERE userId = ? AND alias IS NOT NULL AND alias <> ''"
    ).bind(userId).all()
    for (const r of rs.results || []) out[r.contactId] = r.alias
  } catch (e) {}
  return out
}

export async function appLockOf (env, userId) {
  const v = await getData(env, userId, 'applock', null)
  return v && v.on ? v : { on: false }
}

export async function privacyAllowsWorker (env, targetId, actorId, key) {
  if (!targetId || targetId === actorId) return true
  const priv = await getData(env, targetId, 'privacy', {})
  const rule = priv[key] || (key === 'seePhone' || key === 'seeStories' ? 'contacts' : 'everyone')
  const except = Array.isArray(priv[key + 'Except']) ? priv[key + 'Except'] : []
  const listed = except.includes(actorId)
  if (rule === 'nobody') return listed
  if (rule === 'contacts') {
    if (listed) return true
    try {
      const isContact = await env.DB.prepare('SELECT 1 FROM contacts WHERE userId = ? AND contactId = ? LIMIT 1')
        .bind(targetId, actorId).first()
      return !!isContact
    } catch (_) { return false }
  }
  if (rule === 'close_friends') {
    if (listed) return true
    const cf = await getData(env, targetId, 'close_friends', [])
    return Array.isArray(cf) && cf.includes(actorId)
  }
  return !listed
}

/* server.js sends a rendered poll (counts/total/my), never the raw votes map */export function pollView (poll, userId) {
  if (!poll) return null
  const options = Array.isArray(poll.options) ? poll.options : []
  const votes = poll.votes || {}
  const counts = options.map(() => 0)
  let total = 0
  for (const id of Object.keys(votes)) {
    for (const i of votes[id] || []) if (counts[i] !== undefined) { counts[i]++; total++ }
  }
  const mine = votes[userId] || null
  const seen = !!poll.closed || !!mine
  return {
    question: poll.question || '',
    options: options,
    multiple: !!poll.multiple,
    quiz: poll.quizAnswer !== undefined && poll.quizAnswer !== null,
    quizAnswer: seen ? poll.quizAnswer : undefined,
    explanation: seen ? poll.explanation : undefined,
    anonymous: !!poll.anonymous,
    closed: !!poll.closed,
    counts: counts,
    total: total,
    my: mine
  }
}

/* One batched round trip for the whole dialog list.
 * The old dialogFor() ran 4-5 queries per chat, which is what made the hosted
 * version feel like it takes seconds: 20 chats meant ~100 sequential D1 calls. */
export async function fastSync (env, userId, list, superAdmin) {
  const out = []
  if (!list || !list.length) return out
  const ids = list.map(c => c.id)
  const marks = ids.map(() => '?').join(',')
  const priv = list.filter(c => c.type === 'private').map(c => c.id)
  const qs = [
    env.DB.prepare('SELECT m.chatId AS cid, m.seq, m.text, m.media, m.sentAt, m.authorId, m.deleted FROM live_messages m JOIN (SELECT chatId, MAX(seq) AS s FROM live_messages WHERE chatId IN (' + marks + ') AND deleted = 0 GROUP BY chatId) x ON x.chatId = m.chatId AND x.s = m.seq').bind(...ids),
    env.DB.prepare('SELECT * FROM prefs WHERE userId = ?').bind(userId),
    env.DB.prepare('SELECT m.chatId AS cid, COUNT(*) AS n FROM live_messages m LEFT JOIN reads r ON r.chatId = m.chatId AND r.userId = ? WHERE m.chatId IN (' + marks + ') AND m.deleted = 0 AND m.authorId <> ? AND m.seq > COALESCE(r.maxSeq, 0) GROUP BY m.chatId').bind(userId, ...ids, userId),
    env.DB.prepare('SELECT chatId AS cid, role FROM members WHERE userId = ? AND chatId IN (' + marks + ')').bind(userId, ...ids),
    env.DB.prepare('SELECT chatId AS cid, COUNT(*) AS n FROM members WHERE chatId IN (' + marks + ') GROUP BY chatId').bind(...ids),
    env.DB.prepare('SELECT chatId AS cid, userId, maxSeq FROM reads WHERE chatId IN (' + marks + ')').bind(...ids),
    env.DB.prepare("SELECT k, v FROM meta WHERE k LIKE 'linked:%'")
  ]
  if (priv.length) {
    const pm = priv.map(() => '?').join(',')
    qs.push(env.DB.prepare('SELECT mm.chatId AS cid, u.id AS uid, u.name AS uname, u.avatar AS uavatar, u.about AS uabout, u.username AS uuser, u.lastSeen AS ulast, u.hideLastSeen AS uhide, u.phone AS uphone, u.phoneDiscoverable AS updisc FROM members mm JOIN users u ON u.id = mm.userId WHERE mm.chatId IN (' + pm + ') AND mm.userId <> ?').bind(...priv, userId))
  }
  const res = await env.DB.batch(qs)
  const lastBy = {}
  const prefBy = {}
  const unreadBy = {}
  const roleBy = {}
  const countBy = {}
  const readsBy = {}
  const peerBy = {}
  const linkedBy = {}
  for (const r of (res[0] && res[0].results) || []) lastBy[r.cid] = r
  for (const r of (res[1] && res[1].results) || []) prefBy[r.chatId] = r
  for (const r of (res[2] && res[2].results) || []) unreadBy[r.cid] = r.n
  for (const r of (res[3] && res[3].results) || []) roleBy[r.cid] = r.role || 'member'
  for (const r of (res[4] && res[4].results) || []) countBy[r.cid] = r.n
  for (const r of (res[5] && res[5].results) || []) {
    if (!readsBy[r.cid]) readsBy[r.cid] = {}
    readsBy[r.cid][r.userId] = r.maxSeq || 0
  }
  for (const r of (res[6] && res[6].results) || []) {
    if (r.k && r.k.startsWith('linked:')) {
      linkedBy[r.k.slice('linked:'.length)] = r.v
    }
  }
  if (res[7]) for (const r of res[7].results || []) peerBy[r.cid] = r

  const aliasBy = {}
  if (priv.length) {
    try {
      const ar = await env.DB.prepare(
        "SELECT contactId, alias FROM contacts WHERE userId = ? AND alias IS NOT NULL AND alias <> ''"
      ).bind(userId).all()
      for (const r of ar.results || []) aliasBy[r.contactId] = r.alias
    } catch (e) {}
  }

  /*
   * ══════════════════════════════════════════════════════════════════
   *
   * ══════════════════════════════════════════════════════════════════
   */
  const blockedSet = new Set()
  /* Who blocked me. A block closes the dialog in both directions, so the
     client needs to know about it too -- previously only my own blocks were
     reported and the other direction leaked a usable composer and presence. */
  const blockedBySet = new Set()
  if (priv.length) {
    try {
      const br = await env.DB.prepare('SELECT peerId FROM blocks WHERE userId = ?').bind(userId).all()
      for (const r of br.results || []) blockedSet.add(r.peerId)
    } catch (e) {}
    try {
      const rb = await env.DB.prepare('SELECT userId AS them FROM blocks WHERE peerId = ?').bind(userId).all()
      for (const r of rb.results || []) blockedBySet.add(r.them)
    } catch (e) {}
  }

  /* names of the last-message authors, so the chat list preview matches server.js */
  const authorIds = []
  for (const k of Object.keys(lastBy)) if (lastBy[k].authorId) authorIds.push(lastBy[k].authorId)
  const lastNames = {}
  const uniqA = [...new Set(authorIds)]
  if (uniqA.length) {
    const am = uniqA.map(() => '?').join(',')
    const ar = await env.DB.prepare('SELECT id, name FROM users WHERE id IN (' + am + ')').bind(...uniqA).all()
    for (const r of ar.results || []) lastNames[r.id] = r.name
  }

  for (const c of list) {
    const last = lastBy[c.id]
    const pref = prefBy[c.id]
    const peer = peerBy[c.id]
    const alias = peer ? (aliasBy[peer.uid] || '') : ''
    const role = roleBy[c.id] || (c.ownerId === userId ? 'owner' : '') || (c.id === 'public' || c.isPublic ? 'member' : '')
    const reads = readsBy[c.id] || {}
    let groupRead = 0
    if (c.type !== 'private' && c.type !== 'saved') {
      const others = Object.keys(reads).filter(id => id !== userId)
      groupRead = others.length ? Math.min(...others.map(id => reads[id] || 0)) : 0
    }
    out.push({
      isAdmin: role === 'owner' || role === 'admin' || !!superAdmin,
      canSend: c.type !== 'channel' || role === 'owner' || role === 'admin' || !!superAdmin,
      canSendVoice: c.type !== 'private' || !peer ? true : await privacyAllowsWorker(env, peer.uid, userId, 'voiceMessages'),
      canPin: role === 'owner' || role === 'admin' || !!superAdmin,
      memberCount: countBy[c.id] || 0,
      isPublic: !!c.isPublic,
      titles: {},
      perms: null,
      slowMode: 0,
      blocked: !!(peer && blockedSet.has(peer.uid)),
      blockedByPeer: !!(peer && blockedBySet.has(peer.uid)),
      blockClosed: !!(peer && (blockedSet.has(peer.uid) || blockedBySet.has(peer.uid))),
      draft: null,
      folderId: null,
      scheduledCount: 0,
      onlineCount: null,
      peerRead: (c.type === 'private' && peer) ? (reads[peer.uid] || 0) : null,
      groupRead: (c.type === 'private' || c.type === 'saved') ? null : groupRead,
      readCount: (c.type === 'private' || c.type === 'saved') ? null : Object.keys(reads).filter(id => id !== userId).length,
      last: last ? {
        text: last.deleted ? '' : (last.text || ''),
        media: last.media ? JSON.parse(last.media) : null,
        authorId: last.authorId,
        authorName: lastNames[last.authorId] || '',
        sentAt: last.sentAt,
        seq: last.seq
      } : null,
      sortKey: last ? last.sentAt : c.createdAt,
      id: c.id,
      type: c.type,
      title: peer ? (alias || peer.uname) : (c.title || ''),
      username: c.username || '',
      avatar: peer ? (peer.uavatar || '') : (c.avatar || ''),
      about: c.about || '',
      peerId: peer ? peer.uid : null,
      peer: peer ? {
        id: peer.uid,
        name: alias || peer.uname,
        alias: alias,
        realName: peer.uname || '',
        username: peer.uuser || '',
        avatar: peer.uavatar || '',
        about: peer.uabout || '',
        lastSeen: peer.uhide ? 0 : (peer.ulast || 0),
        online: !peer.uhide && (peer.ulast || 0) > Date.now() - 70000,
        phone: (peer.uphone && peer.updisc !== 0) ? peer.uphone : ''
      } : null,
      ownerId: c.ownerId || '',
      creatorId: c.ownerId || '',
      lastSeq: c.lastSeq || 0,
      lastText: last ? (last.deleted ? '' : (last.text || '')) : '',
      lastAt: last ? last.sentAt : c.createdAt,
      unread: unreadBy[c.id] || 0,
      muted: !!(pref && pref.muted),
      pinnedChat: !!(pref && pref.pinnedChat),
      archived: !!(pref && pref.archived),
      pinned: c.pinned ? JSON.parse(c.pinned) : [],
      linkedChatId: linkedBy[c.id] || null,
      secret: !!c.secret,
      e2e: c.secret ? (c.type === 'private' ? 'pair' : 'sender-keys') : null
    })
  }
  return out
}

async function chatRow (env, id) {
  return env.DB.prepare('SELECT * FROM chats WHERE id = ?').bind(id).first()
}

async function dialog (env, userId, id, superAdmin) {
  const c = await chatRow(env, id)
  if (!c) return null
  const list = await fastSync(env, userId, [c], superAdmin)
  return list[0] || null
}

async function roleOf (env, chatId, userId) {
  const r = await env.DB.prepare('SELECT role FROM members WHERE chatId = ? AND userId = ?').bind(chatId, userId).first()
  return r ? (r.role || 'member') : ''
}

async function popOtp (env, userId) {
  for (let i = 0; i < 3; i++) {
    const r = await env.DB.prepare('SELECT id, k FROM e2e_otp WHERE userId = ? ORDER BY id LIMIT 1').bind(userId).first()
    if (!r) return null
    let n = 1
    try {
      const del = await env.DB.prepare('DELETE FROM e2e_otp WHERE id = ?').bind(r.id).run()
      if (del && del.meta && typeof del.meta.changes === 'number') n = del.meta.changes
    } catch (e) { n = 0 }
    if (n > 0) return r.k
  }
  return null
}

/*
 * ============================================================
 *
 * ============================================================
 */
async function serviceMsg (env, chat, authorId, kind, text, H) {
  try {
    const row = await env.DB.prepare('SELECT lastSeq FROM chats WHERE id = ?').bind(chat.id).first()
    const seq = ((row && row.lastSeq) || 0) + 1
    const now = Date.now()
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO messages (chatId, seq, authorId, text, media, poll, reactions, replyTo, fwdFrom, sentAt, service) ' +
        'VALUES (?,?,?,?,NULL,NULL,?,0,NULL,?,?)'
      ).bind(chat.id, seq, authorId, String(text || ''), '{}', now, kind),
      env.DB.prepare('UPDATE chats SET lastSeq = ? WHERE id = ?').bind(seq, chat.id)
    ])
    const names = await H.nameMap(env, [authorId])
    const msg = {
      id: chat.id + ':' + seq,
      seq: seq,
      chatId: chat.id,
      authorId: authorId,
      author: names[authorId] || '',
      authorName: names[authorId] || '',
      authorAvatar: null,
      text: String(text || ''),
      media: null,
      poll: null,
      reactions: {},
      replyTo: 0,
      fwdFrom: null,
      sentAt: now,
      editedAt: 0,
      deleted: false,
      service: kind
    }
    await H.emit(env, chat.id, 'msg.new', { message: msg })
    return msg
  } catch (e) { return null }
}

async function systemJoin (env, chat, user, H) {
  return serviceMsg(env, chat, user.id, 'join', (user.name || '') + ' عضو شد', H)
}

/* ---------- the routes ---------- */

export async function extraRoutes (env, user, p, req, url, body, H) {
  const json = H.json
  const bad = H.bad
  const rid = H.rid
  const publicUser = H.publicUser
  const emit = H.emit
  const emitUser = H.emitUser
  const now = Date.now()
  const POST = req.method === 'POST'

  await ensureExtra(env)

  /* --- private chat by peer id / username (client: api('chats', {peerId})) --- */
  if (p === '/api/chats' && POST) {
    const key = String(body.peerId || body.username || body.userId || '').replace(/^@/, '')
    if (!key) return bad('peerId required')
    const other = await env.DB.prepare('SELECT * FROM users WHERE id = ? OR username = ? OR name = ?').bind(key, key, key).first()
    if (!other) return bad('user not found', 404)
    if (other.id === user.id) return savedChat(env, user, H)
    const wantSecret = !!body.secret
    const found = await env.DB.prepare(
      "SELECT c.id FROM chats c JOIN members a ON a.chatId = c.id AND a.userId = ? JOIN members b ON b.chatId = c.id AND b.userId = ? WHERE c.type = 'private' AND COALESCE(c.secret, 0) = ? LIMIT 1"
    ).bind(user.id, other.id, wantSecret ? 1 : 0).first()
    let id = found ? found.id : ''
    if (!id) {
      id = rid('c')
      await env.DB.batch([
        env.DB.prepare("INSERT INTO chats (id, type, title, secret, lastSeq, createdAt) VALUES (?, 'private', '', ?, 0, ?)").bind(id, wantSecret ? 1 : 0, now),
        env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, user.id, 'owner', now),
        env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, other.id, 'member', now)
      ])
      await emitUser(env, other.id, 'chat.created', { chatId: id })
    }
    /* Writing to someone puts them in *my* address book - I looked them up, so
       I know them. The reverse insert is gone: a stranger who writes to you no
       longer lands in your contacts silently. You get the Telegram-style "add to
       contacts" bar over the thread and decide yourself. */
    try {
      await env.DB.prepare('INSERT OR IGNORE INTO contacts (userId, contactId, createdAt) VALUES (?,?,?)')
        .bind(user.id, other.id, now).run()
    } catch (e) {}
    return json(await dialog(env, user.id, id, user.superAdmin))
  }

  /* --- saved messages --- */
  if (p === '/api/saved') return savedChat(env, user, H)

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/recovery' && !POST) {
    const savedAt = await getData(env, user.id, 'recSavedAt', 0)
    const madeAt = await getData(env, user.id, 'recCreatedAt', 0)
    return json({
      hasPhrase: !!user.phrase,
      saved: !!savedAt,
      createdAt: madeAt || null,
      twoStep: false,
      loginHistory: []
    })
  }

  if (p === '/api/recovery/confirm' && POST) {
    if (!user.phrase) return bad('عبارت بازیابی وجود ندارد')
    const given = String(body.phrase || '').trim().replace(/\s+/g, ' ')
    const h = await H.sha256(given)
    if (h !== user.phrase) return bad('عبارت واردشده با عبارت شما یکی نیست')
    await setData(env, user.id, 'recSavedAt', Date.now())
    return json({ ok: true, saved: true })
  }

  if (p === '/api/recovery/new' && POST) {
    const pass = String(body.password || body.pass || '')
    const ph = await H.sha256(pass)
    if (!pass || ph !== user.pass) return bad('رمز عبور فعلی اشتباه است', 403)
    const words = []
    for (let i = 0; i < 12; i++) words.push(Math.random().toString(36).slice(2, 7))
    const phrase = words.join(' ')
    await env.DB.prepare('UPDATE users SET phrase = ? WHERE id = ?')
      .bind(await H.sha256(phrase), user.id).run()
    await setData(env, user.id, 'recCreatedAt', Date.now())
    await setData(env, user.id, 'recSavedAt', 0)
    return json({ recoveryPhrase: phrase, recoveryWords: words, phrase: phrase })
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/keys' && POST) {
    const b64 = (v, max) => {
      const t = String(v || '')
      return (t && t.length <= max && /^[A-Za-z0-9+/=_-]+$/.test(t)) ? t : ''
    }
    const ik = b64(body.ik, 256)
    const spk = b64(body.spk, 256)
    const sig = b64(body.sig, 512)
    if (!ik || !spk || !sig) return bad('کلید نامعتبر است')
    const otp = (Array.isArray(body.otp) ? body.otp : []).map(x => b64(x, 256)).filter(Boolean).slice(0, 100)
    const prev = await env.DB.prepare('SELECT ik, gen FROM e2e_keys WHERE userId = ?').bind(user.id).first()
    const rotated = !!(prev && prev.ik && prev.ik !== ik)
    const gen = ((prev && prev.gen) || 0) + (rotated ? 1 : 0)
    const stmts = [
      env.DB.prepare('INSERT OR REPLACE INTO e2e_keys (userId, ik, spk, sig, gen, at) VALUES (?,?,?,?,?,?)')
        .bind(user.id, ik, spk, sig, gen, now),
      env.DB.prepare('DELETE FROM e2e_otp WHERE userId = ?').bind(user.id)
    ]
    for (const k of otp) stmts.push(env.DB.prepare('INSERT INTO e2e_otp (userId, k) VALUES (?,?)').bind(user.id, k))
    await env.DB.batch(stmts)
    if (rotated) {
      const rs = await env.DB.prepare(
        'SELECT DISTINCT m2.chatId AS cid, m2.userId AS uid FROM members m1 ' +
        'JOIN chats c ON c.id = m1.chatId ' +
        'JOIN members m2 ON m2.chatId = m1.chatId ' +
        'WHERE m1.userId = ? AND COALESCE(c.secret, 0) = 1 AND m2.userId <> ?'
      ).bind(user.id, user.id).all()
      for (const r of (rs.results || [])) {
        await emitUser(env, r.uid, 'keys.rotated', { userId: user.id, chatId: r.cid })
      }
    }
    return json({ ok: true, otp: otp.length, gen: gen })
  }

  if (p === '/api/keys' && !POST) {
    const want = String(url.searchParams.get('ids') || '').split(',')
      .map(x => x.trim()).filter(Boolean).slice(0, 50)
    const out = {}
    for (const id of want) {
      const k = await env.DB.prepare('SELECT * FROM e2e_keys WHERE userId = ?').bind(id).first()
      if (!k) continue
      const one = id === user.id ? null : await popOtp(env, id)
      out[id] = { ik: k.ik, spk: k.spk, sig: k.sig, otp: one, gen: k.gen || 0, at: k.at || 0 }
    }
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM e2e_otp WHERE userId = ?').bind(user.id).first()
    const mine = await env.DB.prepare('SELECT userId FROM e2e_keys WHERE userId = ?').bind(user.id).first()
    return json({ keys: out, mine: !!mine, otpLeft: (left && left.n) || 0 })
  }

  /* --- create group / channel --- */
  if (p === '/api/groups' && POST) {
    const title = String(body.title || '').trim()
    if (title.length < 2) return bad('title too short')
    const kind = body.kind === 'channel' ? 'channel' : 'group'
    const secret = !!body.secret
    const uname = secret ? '' : String(body.username || '').replace(/[^a-zA-Z0-9_]/g, '')
    if (uname) {
      const dup = await env.DB.prepare('SELECT id FROM chats WHERE lower(username) = lower(?)').bind(uname).first()
      if (dup) return bad('username already taken')
    }
    const id = rid('c')
    const stmts = [
      env.DB.prepare('INSERT INTO chats (id, type, title, username, isPublic, secret, ownerId, lastSeq, createdAt) VALUES (?,?,?,?,?,?,?,0,?)')
        .bind(id, kind, title, uname, (body.isPublic && !secret) ? 1 : 0, secret ? 1 : 0, user.id, now),
      env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, user.id, 'owner', now)
    ]
    const ids = Array.isArray(body.memberIds) ? body.memberIds : (Array.isArray(body.members) ? body.members : [])
    const allowedIds = []
    for (const m of ids) {
      if (!m || m === user.id) continue
      const ok = await privacyAllowsWorker(env, m, user.id, 'groupAdd')
      if (ok) {
        allowedIds.push(m)
        stmts.push(env.DB.prepare('INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, m, 'member', now))
      }
    }
    await env.DB.batch(stmts)
    for (const m of allowedIds) await emitUser(env, m, 'chat.created', { chatId: id })
    return json(await dialog(env, user.id, id, user.superAdmin))
  }

  /* --- update chat (title / avatar / about / username) --- */
  if (p === '/api/updateChat' && POST) {
    const chatId = String(body.chatId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('chat not found', 404)
    const role = await roleOf(env, chatId, user.id)
    if(!BP.canMemberAction(await BP.chatContext(env,user,chatId),'changeInfo','changeInfo'))return bad('not allowed',403)
    const sets = []
    const vals = []
    if (body.title !== undefined) { sets.push('title = ?'); vals.push(String(body.title).trim()) }
    if (body.avatar !== undefined) { sets.push('avatar = ?'); vals.push(String(body.avatar || '')) }
    if (body.about !== undefined) { sets.push('about = ?'); vals.push(String(body.about || '')) }
    if (body.username !== undefined) {
      const un = String(body.username || '').replace(/[^a-zA-Z0-9_]/g, '')
      if (un) {
        const dup = await env.DB.prepare('SELECT id FROM chats WHERE lower(username) = lower(?) AND id <> ?').bind(un, chatId).first()
        if (dup) return bad('username already taken')
      }
      sets.push('username = ?'); vals.push(un)
      sets.push('isPublic = ?'); vals.push(un ? 1 : 0)
    }
    if (sets.length) {
      vals.push(chatId)
      await env.DB.prepare('UPDATE chats SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run()
    }
    const d = await dialog(env, user.id, chatId, user.superAdmin)
    await emit(env, chatId, 'chat.updated', { chat: d })
    return json(d)
  }

  /* --- members / chatFull --- */
  if (p === '/api/members' || p === '/api/chatFull') {
    const chatId = url.searchParams.get('chatId') || String(body.chatId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('chat not found', 404)
    const myRole = await roleOf(env, chatId, user.id)
    const iAmAdmin = myRole === 'owner' || myRole === 'admin' || !!user.superAdmin
    const hideMembers = c.type === 'channel' && !iAmAdmin
    const rs = hideMembers ? { results: [] } : await env.DB.prepare(
      'SELECT u.*, m.role AS mrole FROM members m JOIN users u ON u.id = m.userId WHERE m.chatId = ? LIMIT 500'
    ).bind(chatId).all()
    const members = (rs.results || []).map(r => {
      const pu = publicUser(r)
      pu.role = r.mrole || 'member'
      return pu
    })
    let total = members.length
    if (hideMembers) {
      try {
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE chatId = ?').bind(chatId).first()
        total = (cnt && cnt.n) || 0
      } catch (e) { total = 0 }
    }
    const d = await dialog(env, user.id, chatId, user.superAdmin)

    let media = []
    let links = []
    try {
      const q = await env.DB.batch([
        env.DB.prepare(
          'SELECT * FROM live_messages WHERE chatId = ? AND deleted = 0 AND media IS NOT NULL ORDER BY seq DESC LIMIT 120'
        ).bind(chatId),
        env.DB.prepare(
          "SELECT * FROM live_messages WHERE chatId = ? AND deleted = 0 AND text LIKE '%http%' ORDER BY seq DESC LIMIT 60"
        ).bind(chatId)
      ])
      const rowsM = (q[0] && q[0].results) || []
      const rowsL = (q[1] && q[1].results) || []
      const who = await H.nameMap(env, rowsM.concat(rowsL).map(r => r.authorId))
      const shape = (r) => ({
        id: r.chatId + ':' + r.seq,
        seq: r.seq,
        chatId: r.chatId,
        authorId: r.authorId,
        author: who[r.authorId] || '',
        authorName: who[r.authorId] || '',
        text: r.text || '',
        media: r.media ? JSON.parse(r.media) : null,
        sentAt: r.sentAt,
        deleted: false
      })
      media = rowsM.reverse().map(shape)
      links = rowsL.reverse().map(shape)
    } catch (e) {
      media = []
      links = []
    }

    return json({
      chat: d,
      members: members,
      count: total,
      memberCount: total,
      membersHidden: hideMembers,
      creatorId: c.ownerId || '',
      ownerId: c.ownerId || '',
      myRole: myRole,
      inviteLink: c.username ? ('@' + c.username) : chatId,
      admins: members.filter(m => m.role === 'owner' || m.role === 'admin').map(m => m.id),
      titles: {},
      banned: [],
      pinnedMessages: [],
      media: media,
      links: links
    })
  }

  if (p === '/api/addMembers' && POST) {
    const chatId = String(body.chatId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('گفتگو یافت نشد', 404)
    const role = await roleOf(env, chatId, user.id)
    if (!role && !user.isAdmin) return bad('not allowed', 403)
    const ids = Array.isArray(body.memberIds) ? body.memberIds : []
    const fresh = []
    const refused = []
    for (const m of ids) {
      if (!m) continue
      const ok = await privacyAllowsWorker(env, m, user.id, 'groupAdd')
      if (!ok) { refused.push(m); continue }
      const has = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ? AND userId = ?')
        .bind(chatId, m).first()
      if (!has) fresh.push(m)
    }
    if (!fresh.length && refused.length) {
      return json({ ok: false, error: 'تنظیمات حریم خصوصی کاربران اجازه افزودن به گروه را نمی‌دهد', refused }, 403)
    }
    const stmts = []
    for (const m of fresh) {
      if (!m) continue
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(chatId, m, 'member', now))
    }
    if (stmts.length) await env.DB.batch(stmts)
    for (const m of ids) if (m) await emitUser(env, m, 'chat.created', { chatId: chatId })
    if (fresh.length) {
      const names = await H.nameMap(env, fresh)
      for (const m of fresh) {
        await serviceMsg(
          env, c, m, 'add',
          (user.name || '') + ' ' + (names[m] || '') + ' را اضافه کرد', H
        )
      }
    }
    const d = await dialog(env, user.id, chatId, user.superAdmin)
    await emit(env, chatId, 'chat.updated', { chat: d })
    return json(d)
  }

  if (p === '/api/kick' && POST) {
    const chatId = String(body.chatId || '')
    const target = String(body.userId || '')
    const role = await roleOf(env, chatId, user.id)
    if (role !== 'owner' && role !== 'admin' && !user.isAdmin) return bad('not allowed', 403)
    const c = await chatRow(env, chatId)
    await env.DB.prepare('DELETE FROM members WHERE chatId = ? AND userId = ?').bind(chatId, target).run()
    if (c) {
      const names = await H.nameMap(env, [target])
      await serviceMsg(
        env, c, target, 'kick',
        (user.name || '') + ' ' + (names[target] || '') + ' را حذف کرد', H
      )
    }
    await emitUser(env, target, 'chat.left', { chatId: chatId })
    await emit(env, chatId, 'chat.updated', { chat: await dialog(env, user.id, chatId, user.superAdmin) })
    return json({ ok: true })
  }

  if (p === '/api/admins' && POST) {
    const chatId = String(body.chatId || '')
    const target = String(body.userId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('chat not found', 404)
    if (c.ownerId !== user.id && !user.isAdmin) return bad('not allowed', 403)
    const makeAdmin = body.admin === undefined ? true : !!body.admin
    await env.DB.prepare('UPDATE members SET role = ? WHERE chatId = ? AND userId = ?')
      .bind(makeAdmin ? 'admin' : 'member', chatId, target).run()
    await emit(env, chatId, 'chat.admins', { chatId: chatId, userId: target, admin: makeAdmin })
    return json({ ok: true })
  }

  if (p === '/api/leave' && POST) {
    const chatId = String(body.chatId || '')
    if (chatId === 'public') return bad('cannot leave the public chat')
    /* «Also delete for …». */
    if (body.forBoth) {
      const c = await chatRow(env, chatId)
      if (!c) return bad('chat not found', 404)
      if (c.type !== 'private') return bad('حذف دوطرفه فقط در گفتگوی خصوصی ممکن است')
      let ids = []
      try {
        const rs = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ?').bind(chatId).all()
        ids = (rs.results || []).map(r => r.userId)
      } catch (e) { ids = [user.id] }
      if (!ids.includes(user.id)) return bad('not a member', 403)
      await env.DB.batch([
        env.DB.prepare('DELETE FROM live_messages WHERE chatId = ?').bind(chatId),
        env.DB.prepare('DELETE FROM members WHERE chatId = ?').bind(chatId),
        env.DB.prepare('DELETE FROM prefs WHERE chatId = ?').bind(chatId),
        env.DB.prepare('DELETE FROM reads WHERE chatId = ?').bind(chatId),
        env.DB.prepare('DELETE FROM chats WHERE id = ?').bind(chatId)
      ])
      for (const id of ids) await emitUser(env, id, 'chat.left', { chatId: chatId })
      return json({ ok: true, forBoth: true })
    }
    const leaving = await chatRow(env, chatId)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM members WHERE chatId = ? AND userId = ?').bind(chatId, user.id),
      env.DB.prepare('DELETE FROM prefs WHERE chatId = ? AND userId = ?').bind(chatId, user.id),
      env.DB.prepare('DELETE FROM reads WHERE chatId = ? AND userId = ?').bind(chatId, user.id)
    ])
    if (leaving && (leaving.type === 'group' || leaving.type === 'channel')) {
      await serviceMsg(env, leaving, user.id, 'leave', (user.name || '') + ' گروه را ترک کرد', H)
    }
    await emitUser(env, user.id, 'chat.left', { chatId: chatId })
    return json({ ok: true })
  }

  if (p === '/api/clear' && POST) {
    const chatId = String(body.chatId || '')
    const role = await roleOf(env, chatId, user.id)
    if (!role && !user.isAdmin) return bad('not allowed', 403)
    await env.DB.prepare('DELETE FROM live_messages WHERE chatId = ?').bind(chatId).run()
    await emit(env, chatId, 'chat.cleared', { chatId: chatId })
    return json({ ok: true })
  }

  if (p === '/api/markUnread' && POST) {
    const chatId = String(body.chatId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('chat not found', 404)
    const keep = Math.max(0, (c.lastSeq || 1) - 1)
    await env.DB.prepare('INSERT OR REPLACE INTO reads (chatId, userId, maxSeq, at) VALUES (?,?,?,?)')
      .bind(chatId, user.id, keep, now).run()
    return json({ ok: true })
  }

  if (p === '/api/block' && POST) {
    const target = String(body.userId || '')
    if (!target) return bad('userId required')
    if (body.block === false) {
      await env.DB.prepare('DELETE FROM blocks WHERE userId = ? AND peerId = ?').bind(user.id, target).run()
    } else {
      await env.DB.prepare('INSERT OR REPLACE INTO blocks (userId, peerId) VALUES (?,?)').bind(user.id, target).run()
    }
    await emitUser(env, user.id, 'user.blocked', { userId: target, blocked: body.block !== false })
    return json({ ok: true, blocked: body.block !== false })
  }

  if (p === '/api/block' && req.method === 'GET') {
    let rows = []
    try {
      const rs = await env.DB.prepare(
        'SELECT u.* FROM blocks b JOIN users u ON u.id = b.peerId WHERE b.userId = ?'
      ).bind(user.id).all()
      rows = rs.results || []
    } catch (e) { rows = [] }
    return json({ blocked: rows.map(publicUser) })
  }

  /*
   * ══════════════════════════════════════════════════════════════════
   * ══════════════════════════════════════════════════════════════════
   */
  if (p === '/api/applock' && req.method === 'GET') {
    return json({ lock: await appLockOf(env, user.id) })
  }
  if (p === '/api/applock' && POST) {
    const on = body.on !== false && body.on !== undefined ? !!body.on : false
    if (!on) {
      try { await setData(env, user.id, 'applock', { on: false }) } catch (e) {}
      await emitUser(env, user.id, 'applock.updated', { lock: { on: false } })
      return json({ lock: { on: false } })
    }
    const salt = String(body.salt || '').slice(0, 64)
    const hash = String(body.hash || '').slice(0, 128)
    if (!/^[0-9a-f]{16,}$/i.test(salt) || !/^[0-9a-f]{32,}$/i.test(hash)) {
      return bad('رمز قفل نامعتبر است')
    }
    const after = Math.max(0, Math.min(86400, Number(body.after) || 0))
    const lock = { on: true, salt, hash, after, bio: body.bio !== false, updatedAt: Date.now() }
    await setData(env, user.id, 'applock', lock)
    await emitUser(env, user.id, 'applock.updated', { lock })
    return json({ lock })
  }

  /* --- profile --- */
  if (p === '/api/profile' && POST) {
    const sets = []
    const vals = []
    if (body.name !== undefined) {
      const nm = String(body.name).trim()
      if (nm.length < 2) return bad('نام باید دست‌کم ۲ نویسه باشد')
      /* display names are free to repeat; only @username is unique */
      sets.push('name = ?'); vals.push(nm)
    }
    if (body.username !== undefined) {
      const un = String(body.username || '').replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '')
      if (un) {
        if (!/^[a-zA-Z0-9_]{3,32}$/.test(un)) return bad('شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)')
        const dup = await env.DB.prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id <> ?').bind(un, user.id).first()
        if (dup) return bad('این شناسه قبلاً گرفته شده است')
      }
      sets.push('username = ?'); vals.push(un)
    }
    if (body.bio !== undefined || body.about !== undefined) {
      sets.push('about = ?'); vals.push(String(body.bio !== undefined ? body.bio : body.about || '').slice(0, 300))
    }
    if (body.avatar !== undefined) { sets.push('avatar = ?'); vals.push(String(body.avatar || '')) }
    if (body.phone !== undefined) {
      const ph = String(body.phone || '').trim()
      if (!ph) {
        sets.push('phone = ?'); vals.push(null)
        sets.push('phoneHash = ?'); vals.push(null)
        sets.push('phoneCountry = ?'); vals.push(null)
      } else {
        if (!H.e164.test(ph)) return bad('شمارهٔ تلفن نامعتبر است')
        const h = await H.phoneHash(ph)
        const taken = await env.DB.prepare('SELECT id FROM users WHERE phoneHash = ? AND id <> ?').bind(h, user.id).first()
        if (taken) return bad('این شماره قبلاً ثبت شده است', 409)
        sets.push('phone = ?'); vals.push(ph)
        sets.push('phoneHash = ?'); vals.push(h)
        if (body.phoneCountry !== undefined) {
          sets.push('phoneCountry = ?'); vals.push(String(body.phoneCountry || '').slice(0, 2).toUpperCase())
        }
      }
    }
    if (body.phoneDiscoverable !== undefined) {
      sets.push('phoneDiscoverable = ?'); vals.push(body.phoneDiscoverable ? 1 : 0)
    }
    if (sets.length) {
      vals.push(user.id)
      await env.DB.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run()
    }
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first()
    await emitUser(env, user.id, 'user.updated', { user: publicUser(u) })
    return json({ ok: true, user: H.selfUser(u) })
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/contacts/match' && POST) {
    const raw = Array.isArray(body.hashes) ? body.hashes : []
    const want = [...new Set(raw
      .map(h => String(h || '').toLowerCase())
      .filter(h => /^[0-9a-f]{64}$/.test(h)))].slice(0, 1000)
    if (!want.length) return json({ users: [] })
    const found = []
    for (let i = 0; i < want.length; i += 100) {
      const part = want.slice(i, i + 100)
      const marks = part.map(() => '?').join(',')
      const rs = await env.DB.prepare(
        'SELECT * FROM users WHERE phoneHash IN (' + marks + ') AND id <> ? ' +
        'AND COALESCE(banned, 0) = 0 AND COALESCE(phoneDiscoverable, 1) = 1'
      ).bind(...part, user.id).all()
      for (const r of (rs.results || [])) found.push(r)
    }
    for (const f of found) {
      try {
        await env.DB.prepare('INSERT OR IGNORE INTO contacts (userId, contactId, createdAt) VALUES (?,?,?)')
          .bind(user.id, f.id, now).run()
      } catch (e) {}
    }
    return json({ users: found.slice(0, 500).map(publicUser) })
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p.indexOf('/api/profile/photo') === 0) {
    const readPhotos = (raw) => {
      try {
        const a = raw ? JSON.parse(raw) : []
        return Array.isArray(a) ? a.filter(x => x && x.url) : []
      } catch (e) { return [] }
    }
    const row = await env.DB.prepare('SELECT photos, avatar, createdAt FROM users WHERE id = ?')
      .bind(user.id).first()
    let photos = readPhotos(row && row.photos)
    if (!photos.length && row && row.avatar) {
      photos = [{ id: 'ph' + rid('').slice(1, 9), url: row.avatar, at: row.createdAt || now }]
    }

    const save = async () => {
      const av = photos.length ? photos[0].url : ''
      await env.DB.prepare('UPDATE users SET photos = ?, avatar = ? WHERE id = ?')
        .bind(JSON.stringify(photos.slice(0, 10)), av, user.id).run()
      const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first()
      await emitUser(env, user.id, 'user.updated', { user: publicUser(u) })
      return json({ ok: true, user: publicUser(u) })
    }

    if (p === '/api/profile/photo' && POST) {
      const u2 = String(body.url || '')
      if (!/^\/uploads\/[a-z0-9]+(\.[a-z0-9]{1,10})?$/i.test(u2)) {
        return bad('نشانی تصویر نامعتبر است')
      }
      if (photos.length >= 10) return bad('حداکثر ۱۰ عکس پروفایل')
      photos = photos.filter(ph => ph.url !== u2)
      photos.unshift({ id: 'ph' + rid('').slice(1, 9), url: u2, at: now })
      return save()
    }

    if (p === '/api/profile/photo/remove' && POST) {
      const key = String(body.photoId || body.url || '')
      const before = photos.length
      photos = photos.filter(ph => ph.id !== key && ph.url !== key)
      if (photos.length === before) return bad('این عکس پیدا نشد', 404)
      return save()
    }

    if (p === '/api/profile/photo/main' && POST) {
      const key = String(body.photoId || body.url || '')
      const hit = photos.find(ph => ph.id === key || ph.url === key)
      if (!hit) return bad('این عکس پیدا نشد', 404)
      photos = [hit].concat(photos.filter(ph => ph !== hit))
      return save()
    }

    if (p === '/api/profile/photos') {
      return json({ photos: photos })
    }
  }

  if (p === '/api/privacy') {
    if (POST) {
      if (body.hideLastSeen !== undefined) {
        await env.DB.prepare('UPDATE users SET hideLastSeen = ? WHERE id = ?').bind(body.hideLastSeen ? 1 : 0, user.id).run()
      }
      if (body.phoneDiscoverable !== undefined) {
        await env.DB.prepare('UPDATE users SET phoneDiscoverable = ? WHERE id = ?')
          .bind(body.phoneDiscoverable ? 1 : 0, user.id).run()
      }
      const rest = await getData(env, user.id, 'privacy', {})
      const merged = Object.assign({}, rest, body)
      await setData(env, user.id, 'privacy', merged)
      return json(Object.assign({
        ok: true,
        privacy: merged,
        hideLastSeen: body.hideLastSeen !== undefined ? !!body.hideLastSeen : !!user.hideLastSeen,
        phoneDiscoverable: body.phoneDiscoverable !== undefined ? !!body.phoneDiscoverable : (user.phoneDiscoverable !== 0)
      }, merged))
    }
    const priv = await getData(env, user.id, 'privacy', {})
    return json(Object.assign({
      ok: true,
      privacy: priv,
      hideLastSeen: !!user.hideLastSeen,
      phoneDiscoverable: user.phoneDiscoverable !== 0
    }, priv))
  }

  /* --- folders / drafts / devices / sessions / stickers (per user blobs) --- */
  if (p === '/api/folders') {
    if (POST) {
      let folders = await getData(env, user.id, 'folders', [])
      if (!Array.isArray(folders)) folders = []
      if (Array.isArray(body.folders)) {
        folders = body.folders
      } else if (body.remove) {
        folders = folders.filter(f => f.id !== body.remove)
      } else {
        const title = String(body.title || '').trim().slice(0, 32)
        if (!title) return json({ ok: false, error: 'Folder name is required' }, 400)
        const chatIds = Array.isArray(body.chatIds) ? body.chatIds : []
        const f = {
          id: body.id || ('f_' + Math.random().toString(36).slice(2, 10)),
          title,
          emoji: String(body.emoji || 'folder').slice(0, 16),
          chatIds
        }
        const i = folders.findIndex(x => x.id === f.id)
        if (i >= 0) folders[i] = f; else folders.push(f)
      }
      await setData(env, user.id, 'folders', folders)
      await emitUser(env, user.id, 'folders.updated', { folders: folders })
      return json({ ok: true, folders: folders })
    }
    return json({ ok: true, folders: await getData(env, user.id, 'folders', []) })
  }

  if (p === '/api/draft') {
    if (POST) {
      const chatId = String(body.chatId || '')
      const drafts = await getData(env, user.id, 'drafts', {})
      if (body.text) drafts[chatId] = String(body.text).slice(0, 4000)
      else delete drafts[chatId]
      await setData(env, user.id, 'drafts', drafts)
      return json({ ok: true })
    }
    return json({ drafts: await getData(env, user.id, 'drafts', {}) })
  }

  if (p === '/api/devices' || p === '/api/sessions') {
    const devices = await getData(env, user.id, 'devices', [])
    const cur = String(req.headers.get('x-device-id') || '')
    if (POST) {
      const wantRevoke = !!(body.revoke || body.remove || body.all)
      if (wantRevoke) {
        const kill = String(body.revoke || body.remove || '')
        const left = body.all
          ? devices.filter(d => d.deviceId === cur)
          : devices.filter(d => d.deviceId !== kill)
        await setData(env, user.id, 'devices', left)
        await env.DB.prepare('UPDATE users SET logoutAt = ? WHERE id = ?').bind(now, user.id).run()
        const fresh = await H.makeToken(env, user.id)
        return json({ ok: true, devices: left, sessions: left, token: fresh, revoked: devices.length - left.length })
      }
      const id = String(body.deviceId || req.headers.get('x-device-id') || rid('d'))
      const found = devices.find(d => d.deviceId === id)
      const rec = found || { deviceId: id, createdAt: now }
      rec.platform = body.platform || rec.platform || 'web'
      rec.name = body.name || rec.name || ''
      rec.lastSeen = now
      if (!found) devices.push(rec)
      await setData(env, user.id, 'devices', devices.slice(-20))
      return json({ ok: true, devices: devices, sessions: devices })
    }
    const marked = devices.map(d => Object.assign({}, d, { current: d.deviceId === cur }))
    return json({ devices: marked, sessions: marked })
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/gifs') {
    const OK_URL = /^\/uploads\/[A-Za-z0-9._-]{1,200}$/
    const list = await getData(env, user.id, 'gifs', [])

    if (POST) {
      const u2 = String(body.url || '')
      if (!OK_URL.test(u2)) return bad('آدرس گیف نامعتبر است')
      const next = [{
        url: u2,
        width: Number(body.width) || 0,
        height: Number(body.height) || 0,
        title: String(body.title || '').slice(0, 60),
        addedAt: now
      }].concat(list.filter(g => g.url !== u2)).slice(0, 200)
      await setData(env, user.id, 'gifs', next)
      return json({ gifs: next })
    }

    if (req.method === 'DELETE') {
      const u2 = String(body.url || '')
      const next = list.filter(g => g.url !== u2)
      await setData(env, user.id, 'gifs', next)
      return json({ gifs: next })
    }

    return json({ gifs: list })
  }

  if (p.startsWith('/api/stickers')) {
    const parseItems = raw => { try { return JSON.parse(raw || '[]') } catch (e) { return [] } }
    const packDto = async pk => {
      const items = parseItems(pk.items)
      let authorName = ''
      if (pk.authorId === 'system') authorName = 'Classic'
      else { const m = await H.nameMap(env, [pk.authorId]); authorName = m[pk.authorId] || '' }
      return {
        id: pk.id,
        title: pk.title,
        slug: pk.slug,
        icon: pk.icon || (items[0] ? items[0].url : null),
        authorId: pk.authorId,
        authorName: authorName,
        isPublic: !!pk.isPublic,
        mine: pk.authorId === user.id,
        canEdit: pk.authorId === user.id || !!user.superAdmin,
        byAdmin: pk.authorId !== user.id && !!user.superAdmin,
        count: items.length,
        items: items,
        createdAt: pk.createdAt
      }
    }
    const packFor = async id => {
      const pack = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ?').bind(String(id || '')).first()
      if (!pack) return { miss: bad('pack not found', 404) }
      if (pack.authorId !== user.id && !user.superAdmin) return { miss: bad('forbidden', 403) }
      return { pack: pack }
    }
    const installedIds = async () => {
      const rs = await env.DB.prepare('SELECT packId FROM stickerinstalls WHERE userId = ?').bind(user.id).all()
      return (rs.results || []).map(r => r.packId)
    }
    const recent = await getData(env, user.id, 'stickers.recent', [])

    if (p === '/api/stickers/recent' && POST) {
      const s = body.sticker || {}
      const u2 = String(s.url || '')
      const next = [{ url: u2, emoji: String(s.emoji || '').slice(0, 8), packId: String(s.packId || '').slice(0, 64) }]
        .concat(recent.filter(x => x.url !== u2)).slice(0, 40)
      await setData(env, user.id, 'stickers.recent', next)
      return json({ ok: true, recent: next })
    }

    if (p === '/api/stickers/pack' && POST) {
      const title = String(body.title || '').trim().slice(0, 48)
      if (!title) return bad('title required')
      const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM stickerpacks WHERE authorId = ?').bind(user.id).first()
      if (mine && mine.n >= 30) return bad('you can create at most 30 packs')
      let slug = String(body.slug || title).trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32)
      if (slug.length < 3) slug = 'pack' + rid('').slice(0, 8)
      const clash = await env.DB.prepare('SELECT id FROM stickerpacks WHERE lower(slug) = lower(?)').bind(slug).first()
      if (clash) slug += rid('').slice(0, 4)
      const id = rid('p')
      const isPublic = body.public === undefined ? 1 : (body.public ? 1 : 0)
      await env.DB.batch([
        env.DB.prepare('INSERT INTO stickerpacks (id, title, slug, authorId, icon, items, isPublic, isDefault, createdAt) VALUES (?,?,?,?,?,?,?,0,?)')
          .bind(id, title, slug, user.id, null, '[]', isPublic, now),
        env.DB.prepare('INSERT OR IGNORE INTO stickerinstalls (userId, packId) VALUES (?,?)').bind(user.id, id)
      ])
      const pack = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ?').bind(id).first()
      return json({ ok: true, pack: await packDto(pack) })
    }

    if (p === '/api/stickers/add' && POST) {
      const got = await packFor(body.packId)
      if (got.miss) return got.miss
      const pack = got.pack
      const items = parseItems(pack.items)
      if (items.length >= 120) return bad('a pack can hold at most 120 stickers')
      const u2 = String(body.url || '')
      if (!/^\/(uploads|stickers)\/[a-zA-Z0-9._-]+$/.test(u2)) return bad('invalid sticker file')
      const item = { id: rid('s'), url: u2, emoji: String(body.emoji || String.fromCodePoint(11088)).slice(0, 8) }
      items.push(item)
      const icon = pack.icon || item.url
      await env.DB.prepare('UPDATE stickerpacks SET items = ?, icon = ? WHERE id = ?').bind(JSON.stringify(items), icon, pack.id).run()
      const updated = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ?').bind(pack.id).first()
      await emitUser(env, pack.authorId, 'stickers.updated', { packId: pack.id })
      return json({ ok: true, pack: await packDto(updated) })
    }

    if (p === '/api/stickers/remove' && POST) {
      const got = await packFor(body.packId)
      if (got.miss) return got.miss
      const pack = got.pack
      let items = parseItems(pack.items).filter(it => it.id !== body.itemId)
      let icon = pack.icon
      if (icon && !items.some(it => it.url === icon)) icon = items[0] ? items[0].url : null
      await env.DB.prepare('UPDATE stickerpacks SET items = ?, icon = ? WHERE id = ?').bind(JSON.stringify(items), icon, pack.id).run()
      const updated = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ?').bind(pack.id).first()
      return json({ ok: true, pack: await packDto(updated) })
    }

    if (p === '/api/stickers/pack/update' && POST) {
      const got = await packFor(body.packId)
      if (got.miss) return got.miss
      const pack = got.pack
      let title = pack.title
      if (body.title !== undefined) { const t = String(body.title || '').trim().slice(0, 48); if (t) title = t }
      const isPublic = body.public !== undefined ? (body.public ? 1 : 0) : pack.isPublic
      let icon = pack.icon
      if (body.icon !== undefined && /^\/(uploads|stickers)\//.test(String(body.icon || ''))) icon = String(body.icon)
      await env.DB.prepare('UPDATE stickerpacks SET title = ?, isPublic = ?, icon = ? WHERE id = ?').bind(title, isPublic, icon, pack.id).run()
      const updated = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ?').bind(pack.id).first()
      return json({ ok: true, pack: await packDto(updated) })
    }

    if (p === '/api/stickers/delete' && POST) {
      const got = await packFor(body.packId)
      if (got.miss) return got.miss
      const pack = got.pack
      if (pack.isDefault) return bad('the default pack cannot be deleted')
      await env.DB.batch([
        env.DB.prepare('DELETE FROM stickerpacks WHERE id = ?').bind(pack.id),
        env.DB.prepare('DELETE FROM stickerinstalls WHERE packId = ?').bind(pack.id)
      ])
      if (pack.authorId !== user.id) {
        await emitUser(env, pack.authorId, 'stickers.updated', { packId: pack.id, deleted: true })
      }
      return json({ ok: true })
    }

    if (p === '/api/stickers/install' && POST) {
      const pack = await env.DB.prepare('SELECT * FROM stickerpacks WHERE id = ? OR slug = ?').bind(String(body.packId || ''), String(body.slug || '')).first()
      if (!pack) return bad('pack not found', 404)
      if (!pack.isPublic && pack.authorId !== user.id) return bad('this pack is private', 403)
      const on = body.install === undefined ? true : !!body.install
      if (on) await env.DB.prepare('INSERT OR IGNORE INTO stickerinstalls (userId, packId) VALUES (?,?)').bind(user.id, pack.id).run()
      else await env.DB.prepare('DELETE FROM stickerinstalls WHERE userId = ? AND packId = ?').bind(user.id, pack.id).run()
      return json({ ok: true, installed: on, pack: await packDto(pack) })
    }

    const all = String(url.searchParams.get('all') || '') === '1'
    let rows = []
    if (all) {
      rows = user.superAdmin
        ? (await env.DB.prepare('SELECT * FROM stickerpacks').all()).results || []
        : (await env.DB.prepare('SELECT * FROM stickerpacks WHERE isPublic = 1 OR authorId = ?').bind(user.id).all()).results || []
    } else {
      const installed = await installedIds()
      if (installed.length) {
        const marks = installed.map(() => '?').join(',')
        rows = (await env.DB.prepare('SELECT * FROM stickerpacks WHERE isDefault = 1 OR authorId = ? OR id IN (' + marks + ')').bind(user.id, ...installed).all()).results || []
      } else {
        rows = (await env.DB.prepare('SELECT * FROM stickerpacks WHERE isDefault = 1 OR authorId = ?').bind(user.id).all()).results || []
      }
    }
    const packs = await Promise.all(rows.map(packDto))
    return json({ packs: packs, stickers: packs, installed: await installedIds(), recent: recent.slice(0, 24) })
  }

  /* --- forward --- */
  if(p==='/api/forward' && POST) {
    const from=String(body.fromChatId || body.chatId || '')
    const x=await BP.chatContext(env,user,from)
    if(x.c.secret)BP.fail('SECRET_FORWARD_UNSUPPORTED',400)
    const seqs=(Array.isArray(body.seqs)?body.seqs:[body.seq]).map(Number).filter(n=>Number.isInteger(n) && n>0)
    const targets=Array.isArray(body.toChatIds)?body.toChatIds:[body.toChatId]
    const sent=[]
    for(const target of targets.filter(Boolean)) {
      const to=await BP.chatContext(env,user,target)
      if(to.c.secret)BP.fail('SECRET_FORWARD_UNSUPPORTED',400)
      for(const seq of seqs) {
        const m=await env.DB.prepare('SELECT * FROM live_messages WHERE chatId=? AND seq=? AND deleted=0 AND burned=0').bind(from,seq).first()
        if(!m || BP.parseStored(m.hiddenFor,[]).includes(user.id))continue
        const media=BP.parseStored(m.media,null)
        if(media && media.once)BP.fail('TIMED_FORWARD_UNSUPPORTED',400)
        let fwdObj = BP.parseStored(m.fwdFrom, null)
        if (!fwdObj) {
          const authorRow = await env.DB.prepare('SELECT name, avatar FROM users WHERE id=?').bind(m.authorId).first()
          fwdObj = {
            chatId: from,
            userId: m.authorId,
            name: authorRow ? (authorRow.name || '') : '',
            avatar: authorRow ? (authorRow.avatar || '') : '',
            title: x.c.type === 'private' ? '' : (x.c.title || '')
          }
        }
        const dropAuth = !!body.dropAuthor
        const dropCap = !!body.dropCaption
        const response=await H.sendMessage(env,user,{chatId:target,text:dropCap ? '' : m.text,media,poll:BP.parseStored(m.poll,null),fwdFrom:dropAuth ? undefined : fwdObj})
        if(!response.ok)return response
        const d=await response.json();sent.push({chatId:target,seq:d.seq})
      }
    }
    return json({ok:true,count:sent.length,sent})
  }

  /* --- polls --- */
  if ((p === '/api/poll/vote' || p === '/api/poll/close') && POST) {
    const chatId = String(body.chatId || '')
    const seq = Number(body.seq || 0)
    const row = await env.DB.prepare('SELECT poll,authorId FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
    if (!row || !row.poll) return bad('poll not found', 404)
    const poll = JSON.parse(row.poll)
    poll.votes = poll.votes || {}
    if (p === '/api/poll/close') {
      if(row.authorId!==user.id && !BP.may(await BP.chatContext(env,user,chatId),'editMessages'))BP.fail('EDIT_DENIED')
      poll.closed = true
    } else {
      if (poll.closed) return bad('poll closed', 403)
      let choices = (Array.isArray(body.choices) ? body.choices : []).map(Number)
        .filter(i => Number.isInteger(i) && i >= 0 && i < (poll.options || []).length)
      if (!poll.multiple) choices = choices.slice(0, 1)
      if (!choices.length) delete poll.votes[user.id]
      else poll.votes[user.id] = choices
    }
    await env.DB.prepare('UPDATE messages SET poll = ? WHERE chatId = ? AND seq = ?')
      .bind(JSON.stringify(poll), chatId, seq).run()
    await emit(env, chatId, 'poll.update', { seq: seq, poll: pollView(poll, null) })
    return json({ ok: true, poll: pollView(poll, user.id) })
  }

  /* --- who read a message / views --- */
  if (p === '/api/readers') {
    const chatId = url.searchParams.get('chatId') || ''
    const seq = Number(url.searchParams.get('seq') || 0)
    let rx = {}
    try {
      const msgRow = await env.DB.prepare('SELECT reactions FROM live_messages WHERE chatId = ? AND seq = ?').bind(chatId, seq).first()
      if (msgRow && msgRow.reactions) rx = JSON.parse(msgRow.reactions)
    } catch (_) {}
    const reactOf = (id) => {
      for (const k of Object.keys(rx)) if ((rx[k] || []).includes(id)) return k
      return null
    }
    const rs = await env.DB.prepare(
      'SELECT u.id, u.name, u.avatar, r.at FROM reads r JOIN users u ON u.id = r.userId WHERE r.chatId = ? AND r.maxSeq >= ? AND u.id <> ? LIMIT 100'
    ).bind(chatId, seq, user.id).all()
    const users = (rs.results || []).map(r => ({ id: r.id, name: r.name, avatar: r.avatar || '', at: r.at || 0, reaction: reactOf(r.id) }))
    /* In a channel the readers are the subscribers, so naming them would hand
       the whole subscriber list to anybody who opened a message. Only the
       number of views leaves the server. */
    const cr = await env.DB.prepare('SELECT type FROM chats WHERE id = ?').bind(chatId).first()
    if (cr && cr.type === 'channel') {
      return json({
        users: [], readers: [], count: users.length,
        views: users.length, namesHidden: true
      })
    }
    return json({ users: users, readers: users, count: users.length, views: users.length, namesHidden: false })
  }

  if (p === '/api/views') {
    const chatId = url.searchParams.get('chatId') || String(body.chatId || '')
    const seq = Number(url.searchParams.get('seq') || body.seq || 0)
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM reads WHERE chatId = ? AND maxSeq >= ?').bind(chatId, seq).first()
    return json({ views: (c && c.n) || 0 })
  }

  /* --- search --- */
  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/resolveMentions' && POST) {
    const raw = Array.isArray(body.usernames) ? body.usernames.slice(0, 60) : []
    const names = [...new Set(raw
      .map(s => String(s || '').toLowerCase().replace(/^@/, ''))
      .filter(s => /^[a-z0-9_]{3,32}$/.test(s)))]
    const out = {}
    if (!names.length) return json({ resolved: out })
    const marks = names.map(() => '?').join(',')
    const us = await env.DB.prepare(
      'SELECT * FROM users WHERE lower(username) IN (' + marks + ')'
    ).bind(...names).all()
    for (const u2 of (us.results || [])) {
      const key = String(u2.username || '').toLowerCase()
      out[key] = Object.assign({ type: 'user' }, publicUser(u2))
    }
    const left = names.filter(n => !out[n])
    if (left.length) {
      const m2 = left.map(() => '?').join(',')
      const cs = await env.DB.prepare(
        'SELECT * FROM chats WHERE lower(username) IN (' + m2 + ')'
      ).bind(...left).all()
      for (const c2 of (cs.results || [])) {
        out[String(c2.username || '').toLowerCase()] = {
          type: 'chat', id: c2.id, title: c2.title || '',
          username: c2.username, avatar: c2.avatar || null
        }
      }
    }
    return json({ resolved: out })
  }

  if (p === '/api/search') {
    const q = String(url.searchParams.get('q') || '').trim()
    if (!q) return json({ messages: [], chats: [], users: [] })
    const like = '%' + q + '%'
    /* a pasted link is a normal query: `/api/join` peels `.../join/<token>`,
       `#join=<token>` and `@` off, and search must recognise the same shapes or
       the invite link of a public group finds nothing */
    const keyRaw = q.replace(/^.*\/join\//, '').replace(/^#?join=/, '').replace(/^@/, '').split(/[?#\/]/)[0].trim()
    /*
     * ══════════════════════════════════════════════════════════════════
     *
     * ══════════════════════════════════════════════════════════════════
     */
    const exact = q.toLowerCase().replace(/^@/, '')
    const res = await env.DB.batch([
      env.DB.prepare('SELECT m.* FROM live_messages m JOIN members mm ON mm.chatId = m.chatId AND mm.userId = ? JOIN chats c ON c.id = m.chatId WHERE m.deleted = 0 AND COALESCE(c.secret, 0) = 0 AND m.text LIKE ? ORDER BY m.sentAt DESC LIMIT 40').bind(user.id, like),
      env.DB.prepare(
        'SELECT u.* FROM users u WHERE u.id <> ? AND COALESCE(u.banned, 0) = 0 AND (' +
          'lower(u.username) = ?' +
          ' OR (lower(u.name) LIKE ? AND u.id IN (SELECT contactId FROM contacts WHERE userId = ?))' +
        ') LIMIT 20'
      ).bind(user.id, exact, '%' + exact + '%', user.id),
      env.DB.prepare(
        /* `joined` lets the client tell "open it" from "ask to join it" without a
           second round trip - the node server already answered with it */
        'SELECT c.*, (c.id IN (SELECT chatId FROM members WHERE userId = ?)) AS joined FROM chats c WHERE COALESCE(c.secret,0)=0 AND (' +
          "(lower(c.username) = ? AND c.username IS NOT NULL AND c.username <> '')" +
          " OR (c.invite = ? AND ? <> '')" +
          ' OR (lower(c.title) LIKE ? AND c.id IN (SELECT chatId FROM members WHERE userId = ?))' +
          /* public chats are discoverable by name, like Telegram; two letters is
             the floor so one keystroke does not list the server */
          " OR (COALESCE(c.isPublic, 0) = 1 AND COALESCE(c.secret, 0) = 0 AND length(?) >= 2 AND lower(c.title) LIKE ?))" +
        ' LIMIT 20'
      ).bind(user.id, exact, keyRaw, keyRaw, '%' + exact + '%', user.id, q, '%' + q.toLowerCase() + '%')
    ])
    const rows = (res[0] && res[0].results) || []
    const names = await H.nameMap(env, rows.map(r => r.authorId))
    return json({
      messages: rows.map(r => ({
        seq: r.seq, chatId: r.chatId, authorId: r.authorId, author: names[r.authorId] || '',
        text: r.text || '', sentAt: r.sentAt
      })),
      users: ((res[1] && res[1].results) || []).map(publicUser),
      chats: ((res[2] && res[2].results) || []).map(c => ({
        id: c.id, title: c.title, type: c.type, avatar: c.avatar || '', username: c.username || '',
        /* echoed back only when the caller already pasted it */
        invite: (c.invite && keyRaw && c.invite === keyRaw) ? c.invite : null,
        joined: !!c.joined
      }))
    })
  }

  if (p === '/api/contacts' && !POST) {
    const rs = await env.DB.prepare(
      'SELECT u.* FROM contacts c JOIN users u ON u.id = c.contactId WHERE c.userId = ? ORDER BY c.createdAt DESC LIMIT 500'
    ).bind(user.id).all()
    const names = await aliasMap(env, user.id)
    const list = (rs.results || []).map(r => {
      const pu = publicUser(r)
      const al = names[r.id] || ''
      pu.alias = al
      pu.realName = r.name || ''
      if (al) pu.name = al
      return pu
    })
    return json({ contacts: list, users: list, names: names })
  }
  if (p === '/api/contacts/name' && POST) {
    const targetId = String(body.userId || body.contactId || '').trim()
    if (!targetId || targetId === user.id) return bad('userId required')
    const other = await env.DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(targetId).first()
    if (!other) return bad('user not found', 404)
    const name = String(body.name == null ? '' : body.name).trim().slice(0, 64)
    await env.DB.prepare('INSERT OR IGNORE INTO contacts (userId, contactId, createdAt) VALUES (?,?,?)')
      .bind(user.id, targetId, now).run()
    await env.DB.prepare('UPDATE contacts SET alias = ? WHERE userId = ? AND contactId = ?')
      .bind(name || null, user.id, targetId).run()
    if (!name) {
      try {
        await env.DB.prepare(
          'DELETE FROM contacts WHERE userId = ? AND contactId = ? AND createdAt = ? AND (alias IS NULL OR alias = \'\')'
        ).bind(user.id, targetId, now).run()
      } catch (e) {}
    }
    await H.emitUser(env, user.id, 'contact.name', { userId: targetId, name: name, realName: other.name || '' })
    return json({ ok: true, userId: targetId, name: name, realName: other.name || '' })
  }
  if (p === '/api/contacts' && POST) {
    const targetId = String(body.userId || body.contactId || '').trim()
    if (!targetId || targetId === user.id) return bad('userId required')
    if (body.add === false) {
      await env.DB.prepare('DELETE FROM contacts WHERE userId = ? AND contactId = ?').bind(user.id, targetId).run()
    } else {
      const other = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(targetId).first()
      if (!other) return bad('user not found', 404)
      await env.DB.prepare('INSERT OR IGNORE INTO contacts (userId, contactId, createdAt) VALUES (?,?,?)').bind(user.id, targetId, now).run()
    }
    const rs = await env.DB.prepare(
      'SELECT u.* FROM contacts c JOIN users u ON u.id = c.contactId WHERE c.userId = ? ORDER BY c.createdAt DESC LIMIT 500'
    ).bind(user.id).all()
    const names = await aliasMap(env, user.id)
    const list = (rs.results || []).map(r => {
      const pu = publicUser(r)
      const al = names[r.id] || ''
      pu.alias = al
      pu.realName = r.name || ''
      if (al) pu.name = al
      return pu
    })
    return json({ contacts: list, users: list, names: names })
  }

  /* --- join by @username or invite key --- */
  if (p === '/api/join' && POST) {
    const raw = String(body.invite || body.key || body.username || body.link || '').trim()
    const key = raw.replace(/^@/, '').replace(/^.*\/join\//, '').split('/').pop()
    if (!key) return bad('لینک یا نام کاربری را وارد کنید')
    const c = await env.DB.prepare(
      'SELECT * FROM chats WHERE invite = ? OR lower(username) = lower(?) OR id = ?'
    ).bind(key, key, key).first()
    if (!c) {
      const u2 = await env.DB.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(name) = lower(?)').bind(key, key).first()
      if (!u2) return bad('گفتگو یافت نشد', 404)
      return extraRoutes(env, user, '/api/chats', { method: 'POST', headers: req.headers }, url, { peerId: u2.id }, H)
    }
    const already = await env.DB.prepare('SELECT userId FROM members WHERE chatId = ? AND userId = ?')
      .bind(c.id, user.id).first()
    if (!already) {
      await env.DB.prepare('INSERT OR REPLACE INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)')
        .bind(c.id, user.id, 'member', now).run()
      await systemJoin(env, c, user, H)
      await emitUser(env, user.id, 'chat.created', { chatId: c.id })
    }
    const d = await dialog(env, user.id, c.id, user.superAdmin)
    return json(d)
  }

  /*
   * ============================================================
   *
   * ============================================================
   */
  if (p === '/api/invite') {
    const chatId = url.searchParams.get('chatId') || String(body.chatId || '')
    const c = await chatRow(env, chatId)
    if (!c) return bad('گفتگو یافت نشد', 404)
    if (c.type !== 'group' && c.type !== 'channel') return bad('فقط برای گروه و کانال')
    const role = await roleOf(env, c.id, user.id)
    if (!(role === 'owner' || role === 'admin' || user.superAdmin)) {
      return bad('اجازهٔ ساخت لینک دعوت ندارید', 403)
    }
    let token = c.invite || ''
    if (!token || body.revoke) {
      token = inviteToken()
      await env.DB.prepare('UPDATE chats SET invite = ? WHERE id = ?').bind(token, c.id).run()
    }
    return json({
      ok: true,
      invite: token,
      link: '/join/' + token,
      username: c.username || null,
      key: c.id
    })
  }

  /* --- Stories (Telegram style) --- */
  if (p === '/api/stories' && !POST && req.method === 'GET') {
    let set = {}
    try {
      if (typeof H.adminSettings === 'function') set = await H.adminSettings(env)
    } catch (_) {}
    if (set && set.allowStories === false) {
      return json({ ok: true, disabled: true, myStories: [], userStories: [] })
    }
    let hiddenRows = []
    let activeRows = []
    try {
      hiddenRows = (await env.DB.prepare('SELECT hiddenUserId FROM story_hides WHERE userId = ?').bind(user.id).all()).results || []
      activeRows = (await env.DB.prepare('SELECT s.*, u.name, u.username, u.avatar FROM stories s JOIN users u ON u.id = s.userId WHERE s.expiresAt > ? ORDER BY s.createdAt ASC').bind(now).all()).results || []
    } catch (e) {
      try {
        await env.DB.batch([
          env.DB.prepare("CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, userId TEXT NOT NULL, media TEXT NOT NULL, caption TEXT, duration INTEGER DEFAULT 5, createdAt INTEGER, expiresAt INTEGER, views TEXT DEFAULT '[]', likes TEXT DEFAULT '[]')"),
          env.DB.prepare('CREATE INDEX IF NOT EXISTS stories_user ON stories (userId)'),
          env.DB.prepare('CREATE INDEX IF NOT EXISTS stories_exp ON stories (expiresAt)'),
          env.DB.prepare('CREATE TABLE IF NOT EXISTS story_hides (userId TEXT NOT NULL, hiddenUserId TEXT NOT NULL, PRIMARY KEY (userId, hiddenUserId))')
        ])
        hiddenRows = (await env.DB.prepare('SELECT hiddenUserId FROM story_hides WHERE userId = ?').bind(user.id).all()).results || []
        activeRows = (await env.DB.prepare('SELECT s.*, u.name, u.username, u.avatar FROM stories s JOIN users u ON u.id = s.userId WHERE s.expiresAt > ? ORDER BY s.createdAt ASC').bind(now).all()).results || []
      } catch (_) {}
    }
    const hiddenSet = new Set(hiddenRows.map(r => r.hiddenUserId))

    const myStories = []
    const grouped = new Map()

    for (const r of activeRows) {
      let mediaObj = null
      try { mediaObj = JSON.parse(r.media) } catch (_) {}
      let viewsArr = []
      try { viewsArr = JSON.parse(r.views || '[]') } catch (_) {}
      let likesArr = []
      try { likesArr = JSON.parse(r.likes || '[]') } catch (_) {}

      const item = {
        id: r.id,
        userId: r.userId,
        userName: r.name || r.username || 'کاربر',
        userUsername: r.username || '',
        userAvatar: r.avatar || '',
        media: mediaObj,
        caption: r.caption || '',
        duration: r.duration || 5,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        viewsCount: viewsArr.length,
        isViewed: viewsArr.includes(user.id),
        isLiked: likesArr.includes(user.id),
        likesCount: likesArr.length
      }

      if (r.userId === user.id) {
        myStories.push(item)
      } else if (!hiddenSet.has(r.userId)) {
        // Enforce seeStories privacy rule
        const authorPrivacy = await getData(env, r.userId, 'privacy', {})
        const audience = authorPrivacy.seeStories || 'everyone'
        if (audience === 'nobody') continue
        if (audience === 'contacts') {
          const isContact = await env.DB.prepare(
            "SELECT 1 FROM contacts WHERE userId = ? AND contactId = ? UNION SELECT 1 FROM members a JOIN members b ON a.chatId = b.chatId JOIN chats c ON c.id = a.chatId WHERE a.userId = ? AND b.userId = ? AND c.type = 'private' LIMIT 1"
          ).bind(r.userId, user.id, r.userId, user.id).first()
          if (!isContact) continue
        }
        if (audience === 'close_friends' || (mediaObj && mediaObj.privacy === 'close_friends')) {
          const cf = await getData(env, r.userId, 'close_friends', [])
          if (!Array.isArray(cf) || !cf.includes(user.id)) continue
        }

        if (!grouped.has(r.userId)) {
          grouped.set(r.userId, {
            user: { id: r.userId, name: r.name || '', username: r.username || '', avatar: r.avatar || '' },
            stories: [],
            hasUnread: false
          })
        }
        const g = grouped.get(r.userId)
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

    return json({ ok: true, myStories, userStories })
  }

  if (p === '/api/stories' && POST) {
    let set = {}
    try {
      if (typeof H.adminSettings === 'function') set = await H.adminSettings(env)
    } catch (_) {}
    if (set && set.allowStories === false) {
      return bad('استوری توسط مدیر سرور غیرفعال شده است', 403)
    }
    const media = body.media
    if (!media || !media.url) return bad('رسانه معتبر نیست', 400)
    const sid = rid('st')
    const cap = String(body.caption || '').slice(0, 1000)
    const dur = Math.max(3, Math.min(60, Number(body.duration || 5)))
    const exp = now + 24 * 3600 * 1000

    await env.DB.prepare(
      'INSERT INTO stories (id, userId, media, caption, duration, createdAt, expiresAt, views, likes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(sid, user.id, JSON.stringify(media), cap, dur, now, exp, '[]', '[]').run()

    await emit(env, 'public', 'story.new', {
      storyId: sid,
      userId: user.id,
      userName: user.name,
      userAvatar: user.avatar || ''
    })

    return json({ ok: true, id: sid, createdAt: now, expiresAt: exp })
  }

  if (p === '/api/stories/viewers' && req.method === 'GET') {
    const sid = String(url.searchParams.get('storyId') || '')
    if (!sid) return bad('storyId required')
    const row = await env.DB.prepare('SELECT views, likes FROM stories WHERE id = ?').bind(sid).first()
    if (!row) return bad('story not found', 404)
    let views = []; try { views = JSON.parse(row.views || '[]') } catch (_) {}
    let likes = []; try { likes = JSON.parse(row.likes || '[]') } catch (_) {}
    const viewers = []
    for (const uid of views) {
      const u = await env.DB.prepare('SELECT id, name, username, avatar FROM users WHERE id = ?').bind(uid).first()
      viewers.push({
        user: u ? publicUser(u) : { id: uid, name: 'کاربر', username: '', avatar: null },
        liked: likes.includes(uid)
      })
    }
    return json({ ok: true, viewers, likesCount: likes.length, viewsCount: views.length })
  }

  if (p === '/api/stories/view' && POST) {
    const sid = String(body.storyId || '')
    if (!sid) return bad('storyId required')
    const row = await env.DB.prepare('SELECT views FROM stories WHERE id = ?').bind(sid).first()
    if (row) {
      let views = []
      try { views = JSON.parse(row.views || '[]') } catch (_) {}
      if (!views.includes(user.id)) {
        views.push(user.id)
        await env.DB.prepare('UPDATE stories SET views = ? WHERE id = ?').bind(JSON.stringify(views), sid).run()
      }
    }
    return json({ ok: true })
  }

  if (p === '/api/stories/like' && POST) {
    const sid = String(body.storyId || '')
    if (!sid) return bad('storyId required')
    const row = await env.DB.prepare('SELECT likes FROM stories WHERE id = ?').bind(sid).first()
    let liked = false
    if (row) {
      let likes = []
      try { likes = JSON.parse(row.likes || '[]') } catch (_) {}
      if (likes.includes(user.id)) {
        likes = likes.filter(id => id !== user.id)
        liked = false
      } else {
        likes.push(user.id)
        liked = true
      }
      await env.DB.prepare('UPDATE stories SET likes = ? WHERE id = ?').bind(JSON.stringify(likes), sid).run()
    }
    return json({ ok: true, liked })
  }

  if (p === '/api/stories/hide' && POST) {
    const targetId = String(body.userId || '')
    const hide = body.hide !== false
    if (!targetId) return bad('userId required')
    if (hide) {
      await env.DB.prepare('INSERT OR IGNORE INTO story_hides (userId, hiddenUserId) VALUES (?, ?)').bind(user.id, targetId).run()
    } else {
      await env.DB.prepare('DELETE FROM story_hides WHERE userId = ? AND hiddenUserId = ?').bind(user.id, targetId).run()
    }
    return json({ ok: true, hidden: hide })
  }

  if (p === '/api/stories/user' && req.method === 'GET') {
    const uid = url.searchParams.get('userId') || user.id
    const rows = (await env.DB.prepare('SELECT s.*, u.name, u.username, u.avatar FROM stories s JOIN users u ON u.id = s.userId WHERE s.userId = ? AND s.expiresAt > ? ORDER BY s.createdAt ASC').bind(uid, now).all()).results || []
    const items = rows.map(r => {
      let mediaObj = null; try { mediaObj = JSON.parse(r.media) } catch (_) {}
      let viewsArr = []; try { viewsArr = JSON.parse(r.views || '[]') } catch (_) {}
      let likesArr = []; try { likesArr = JSON.parse(r.likes || '[]') } catch (_) {}
      return {
        id: r.id,
        userId: r.userId,
        userName: r.name || '',
        userAvatar: r.avatar || '',
        media: mediaObj,
        caption: r.caption || '',
        duration: r.duration || 5,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        viewsCount: viewsArr.length,
        isViewed: viewsArr.includes(user.id),
        isLiked: likesArr.includes(user.id),
        likesCount: likesArr.length
      }
    })
    return json({ ok: true, stories: items })
  }

  if (p === '/api/stories' && req.method === 'DELETE') {
    const sid = String(body.storyId || url.searchParams.get('storyId') || '')
    if (!sid) return bad('storyId required')
    const row = await env.DB.prepare('SELECT userId FROM stories WHERE id = ?').bind(sid).first()
    if (!row) return bad('story not found', 404)
    if (row.userId !== user.id && !user.superAdmin) return bad('access denied', 403)
    await env.DB.prepare('DELETE FROM stories WHERE id = ?').bind(sid).run()
    return json({ ok: true })
  }

  return null
}

function inviteToken () {
  const b = new Uint8Array(9)
  crypto.getRandomValues(b)
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function savedChat (env, user, H) {
  const now = Date.now()
  let id = await getData(env, user.id, 'savedId', '')
  if (id) {
    const row = await chatRow(env, id)
    if (!row) id = ''
  }
  if (!id) {
    id = H.rid('c')
    await env.DB.batch([
      env.DB.prepare("INSERT INTO chats (id, type, title, ownerId, lastSeq, createdAt) VALUES (?, 'saved', 'Saved Messages', ?, 0, ?)").bind(id, user.id, now),
      env.DB.prepare('INSERT INTO members (chatId, userId, role, joinedAt) VALUES (?,?,?,?)').bind(id, user.id, 'owner', now)
    ])
    await setData(env, user.id, 'savedId', id)
  }
  return H.json(await dialog(env, user.id, id, user.superAdmin))
}
