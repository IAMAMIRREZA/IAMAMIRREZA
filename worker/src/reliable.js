/* Durable scheduling, expiry and delivery. All timestamps are Unix milliseconds.
 * Important mutations are persisted before notifying clients. No failed write is
 * reported as a successful delivery. This module has no browser dependencies. */
const ready = new WeakMap()
let schemaReliableReady = false
export async function ensureReliable(env) {
  if (schemaReliableReady) return
  if (ready.has(env.DB)) { schemaReliableReady = true; return ready.get(env.DB) }
  schemaReliableReady = true
  const job = (async () => {
    const adds = [
      'ALTER TABLE messages ADD COLUMN burned INTEGER DEFAULT 0',
      'ALTER TABLE messages ADD COLUMN clientId TEXT',
      'ALTER TABLE messages ADD COLUMN nx TEXT',
      'ALTER TABLE messages ADD COLUMN service TEXT'
    ]
    for (const sql of adds) {
      try { await env.DB.prepare(sql).run() } catch (e) {
        if (!/duplicate column|already exists/i.test(String(e))) throw e
      }
    }
    for (const sql of [
      'CREATE UNIQUE INDEX IF NOT EXISTS messages_client_id ON messages(chatId, authorId, clientId)',
      "CREATE TABLE IF NOT EXISTS scheduled_messages (id TEXT PRIMARY KEY, chatId TEXT NOT NULL, authorId TEXT NOT NULL, payload TEXT NOT NULL, at INTEGER NOT NULL, createdAt INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', lockUntil INTEGER DEFAULT 0, clientId TEXT, error TEXT)",
      'CREATE UNIQUE INDEX IF NOT EXISTS scheduled_client_id ON scheduled_messages(chatId, authorId, clientId)',
      'CREATE INDEX IF NOT EXISTS scheduled_due ON scheduled_messages(status, at)',
      'CREATE TABLE IF NOT EXISTS timed_media (chatId TEXT NOT NULL, seq INTEGER NOT NULL, expiresAt INTEGER, openedBy TEXT, burned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(chatId,seq))',
      'CREATE INDEX IF NOT EXISTS timed_due ON timed_media(burned, expiresAt)',
      'CREATE TABLE IF NOT EXISTS timed_files (key TEXT PRIMARY KEY, chatId TEXT NOT NULL, seq INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS announcements (id TEXT PRIMARY KEY, payload TEXT NOT NULL, createdAt INTEGER NOT NULL)',
      "CREATE TABLE IF NOT EXISTS announcement_delivery (id TEXT NOT NULL, userId TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', at INTEGER DEFAULT 0, PRIMARY KEY(id,userId))"
    ]) await env.DB.prepare(sql).run()
  })()
  ready.set(env.DB, job)
  try { await job } catch (e) { ready.delete(env.DB); throw e }
}

export function fileKeys(media) {
  const keys = new Set()
  if (!media) return []
  for (const value of [media.url, media.thumb, media.poster]) {
    if (typeof value !== 'string') continue
    try {
      const u = new URL(value, 'https://local.invalid')
      if (!/^\/uploads\/[^/]+$/.test(u.pathname)) continue
      const k = decodeURIComponent(u.pathname.slice(9))
      if (k && !k.includes('/') && !k.includes('..') && !k.includes('\\')) keys.add(k)
    } catch (_) {}
  }
  return [...keys]
}

export async function registerTimedFiles(env, chatId, seq, media) {
  if (!media || !media.once) return
  await env.DB.prepare('INSERT OR IGNORE INTO timed_media(chatId,seq) VALUES (?,?)').bind(chatId, seq).run()
  for (const key of fileKeys(media)) await env.DB.prepare('INSERT OR IGNORE INTO timed_files(key,chatId,seq) VALUES (?,?,?)').bind(key, chatId, seq).run()
}

export async function deleteMediaBytes(env, media) {
  for (const key of fileKeys(media)) {
    if (env.FILES) await env.FILES.delete(key)
    if (env.MEDIA) await env.MEDIA.delete('f:' + key)
  }
}

export async function burnStored(env,chatId,seq,H) {
  const row=await env.DB.prepare('SELECT * FROM messages WHERE chatId=? AND seq=?').bind(chatId,seq).first()
  if(!row)return true
  let media
  try{media=JSON.parse(row.media || 'null')}catch(_){throw new Error('INVALID_STORED_MEDIA')}
  if(!row.burned && (!media || !media.once))return false
  await env.DB.prepare('INSERT INTO timed_media(chatId,seq,burned) VALUES (?,?,1) ON CONFLICT(chatId,seq) DO UPDATE SET burned=1').bind(chatId,seq).run()
  if(H.forgetEvents)await H.forgetEvents(env,chatId,[seq])
  await deleteMediaBytes(env,media)
  const chat=await env.DB.prepare('SELECT pinned FROM chats WHERE id=?').bind(chatId).first()
  const pinned=chat && chat.pinned ? JSON.parse(chat.pinned).filter(s=>s!==seq):[]
  await env.DB.batch([
    env.DB.prepare('DELETE FROM messages WHERE chatId=? AND seq=?').bind(chatId,seq),
    env.DB.prepare('UPDATE chats SET pinned=? WHERE id=?').bind(JSON.stringify(pinned),chatId),
    env.DB.prepare('DELETE FROM reports WHERE chatId=? AND seq=?').bind(chatId,seq)
  ])
  await H.emit(env,chatId,'msg.removed',{chatId,seq,seqs:[seq],reason:'expired',hard:true})
  return true
}

export async function timedRoute(env, user, p, body, H) {
  const chatId = String(body.chatId || '')
  const seq = Number(body.seq || 0)
  if (!chatId || !Number.isInteger(seq) || seq < 1) return H.bad('Message not found', 404)
  if (!await H.isMember(env, chatId, user.id)) return H.bad('Not a member', 403)
  const m = await env.DB.prepare('SELECT * FROM messages WHERE chatId=? AND seq=?').bind(chatId, seq).first()
  if (!m) return H.json({ok:true,burned:true,removed:true})
  if (m.burned) return H.json({ ok: true, burned: true,removed:true })
  let media
  try { media = JSON.parse(m.media || 'null') } catch (_) { media = null }
  if (!media || !media.once) return H.bad('This message is not timed media', 400)
  if (m.authorId === user.id) return H.json({ ok: true, mine: true, burned: false })
  await registerTimedFiles(env, chatId, seq, media)
  if (p.endsWith('/burn')) return H.json({ ok: true, burned: await burnStored(env, chatId, seq, H),removed:true })
  const ttl = Math.max(0, Math.min(60, Number(media.ttl || 0)))
  // View-once has no countdown, but an abandoned viewer expires after 5 min.
  const end = Date.now() + (ttl > 0 ? ttl * 1000 : 300000)
  await env.DB.prepare('UPDATE timed_media SET expiresAt=?,openedBy=? WHERE chatId=? AND seq=? AND expiresAt IS NULL').bind(end, user.id, chatId, seq).run()
  const state = await env.DB.prepare('SELECT * FROM timed_media WHERE chatId=? AND seq=?').bind(chatId, seq).first()
  if (state.burned || state.expiresAt <= Date.now()) {
    await burnStored(env, chatId, seq, H)
    return H.json({ ok: true, burned: true,removed:true })
  }
  await armMaintenance(env)
  return H.json({ ok: true, burned: false, expiresAt: state.expiresAt, ttl, serverTime: Date.now() })
}

const timedStateCache = new Map()
export async function timedFileState(env, key, H) {
  const cached = timedStateCache.get(key)
  if (cached && Date.now() < cached.exp) return cached.val
  const row = await env.DB.prepare('SELECT t.* FROM timed_files f JOIN timed_media t ON t.chatId=f.chatId AND t.seq=f.seq WHERE f.key=?').bind(key).first()
  if (!row) {
    timedStateCache.set(key, { val: null, exp: Date.now() + 300000 })
    if (timedStateCache.size > 1000) timedStateCache.delete(timedStateCache.keys().next().value)
    return null
  }
  if (row.burned || (row.expiresAt && row.expiresAt <= Date.now())) {
    try { await burnStored(env, row.chatId, row.seq, H) } catch (e) { console.error('timed cleanup:', String(e)) }
    return { burned: true }
  }
  return { burned: false }
}

export async function storeScheduled(env, user, body, H) {
  const at = Number(body.scheduleAt)
  if (!Number.isFinite(at) || at <= Date.now() + 1000) return H.bad('Scheduled time must be in the future', 400)
  if (at > Date.now() + 366 * 86400000) return H.bad('Schedule within one year', 400)
  const chatId = String(body.chatId)
  const clientId = body.tempId ? String(body.tempId).slice(0, 160) : null
  if (clientId) {
    const old = await env.DB.prepare('SELECT id,at FROM scheduled_messages WHERE chatId=? AND authorId=? AND clientId=?').bind(chatId, user.id, clientId).first()
    if (old) return H.json({ scheduled: true, id: old.id, at: old.at })
  }
  const id = H.rid('sched')
  const payload = { ...body }
  delete payload.scheduleAt
  delete payload.tempId
  await env.DB.prepare('INSERT INTO scheduled_messages(id,chatId,authorId,payload,at,createdAt,clientId) VALUES (?,?,?,?,?,?,?)').bind(id, chatId, user.id, JSON.stringify(payload), at, Date.now(), clientId).run()
  await H.emitUser(env, user.id, 'scheduled.new', { chatId, item: { ...payload, id, chatId, authorId: user.id, at } })
  await armMaintenance(env)
  return H.json({ scheduled: true, id, at })
}

async function dispatchOne(env, row, H, now = Date.now()) {
  const claimed = await env.DB.prepare("UPDATE scheduled_messages SET status='sending',lockUntil=? WHERE id=? AND (status IN ('pending','failed') OR (status='sending' AND lockUntil<?)) RETURNING *").bind(now + 120000, row.id, now).first()
  if (!claimed) return null
  try {
    const user = await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(row.authorId).first()
    if (!user || user.deleted || user.banned) throw Object.assign(new Error('Account unavailable'), { status: 403 })
    const payload = JSON.parse(row.payload)
    delete payload.scheduleAt
    const res = await H.sendMessage(env, user, { ...payload, chatId: row.chatId, tempId: 'scheduled:' + row.id })
    const d = await res.json()
    if (!res.ok) throw Object.assign(new Error(d.error || 'Delivery failed'), { status: res.status })
    await env.DB.prepare('DELETE FROM scheduled_messages WHERE id=?').bind(row.id).run()
    await H.emitUser(env, row.authorId, 'scheduled.removed', { chatId: row.chatId, id: row.id, sent: true })
    return d
  } catch (e) {
    const retry = !e.status || e.status >= 500
    await env.DB.prepare('UPDATE scheduled_messages SET status=?,at=?,lockUntil=0,error=? WHERE id=?').bind(retry ? 'pending' : 'failed', retry ? now + 60000 : row.at, String(e.message).slice(0, 240), row.id).run()
    throw e
  }
}

export async function scheduledRoute(env, user, req, url, body, H) {
  const chatId = String(req.method === 'GET' ? url.searchParams.get('chatId') || '' : body.chatId || '')
  if (!await H.isMember(env, chatId, user.id)) return H.bad('Not a member', 403)
  if (req.method === 'GET') {
    const rs = await env.DB.prepare('SELECT * FROM scheduled_messages WHERE chatId=? AND authorId=? ORDER BY at').bind(chatId, user.id).all()
    return H.json({ items: rs.results.map(r => ({ ...JSON.parse(r.payload), id:r.id, chatId:r.chatId, authorId:r.authorId, at:r.at, status:r.status, error:r.error })) })
  }
  const r = await env.DB.prepare('SELECT * FROM scheduled_messages WHERE id=? AND chatId=? AND authorId=?').bind(String(body.id || ''), chatId, user.id).first()
  if (!r) return H.bad('Scheduled message not found', 404)
  if (r.status === 'sending' && r.lockUntil > Date.now()) return H.bad('Delivery already in progress', 409)
  if (body.sendNow) {
    try { const message = await dispatchOne(env, r, H); return message ? H.json({ sent:true, ...message }) : H.bad('Delivery already in progress', 409) }
    catch(e) { return H.bad(e.message, e.status || 503) }
  }
  if (body.at !== undefined || body.scheduleAt !== undefined) {
    const at = Number(body.at !== undefined ? body.at : body.scheduleAt)
    if (!Number.isFinite(at) || at <= Date.now() + 1000) return H.bad('Scheduled time must be in the future', 400)
    const updated = await env.DB.prepare("UPDATE scheduled_messages SET at=?,status='pending',error=NULL WHERE id=? AND (status<>'sending' OR lockUntil<?) RETURNING id").bind(at, r.id, Date.now()).first()
    if (!updated) return H.bad('Delivery already in progress', 409)
    await armMaintenance(env)
    return H.json({ ok:true, id:r.id, at })
  }
  const deleted = await env.DB.prepare("DELETE FROM scheduled_messages WHERE id=? AND (status<>'sending' OR lockUntil<?) RETURNING id").bind(r.id, Date.now()).first()
  if (!deleted) return H.bad('Delivery already in progress', 409)
  await H.emitUser(env, user.id, 'scheduled.removed', { chatId, id:r.id })
  return H.json({ ok:true })
}

export async function queueAnnouncement(env, user, nx, H) {
  await env.DB.prepare('INSERT OR IGNORE INTO announcements(id,payload,createdAt) VALUES (?,?,?)').bind(nx.id, JSON.stringify(nx), Date.now()).run()
  await env.DB.prepare("INSERT OR IGNORE INTO announcement_delivery(id,userId) SELECT ?,id FROM users WHERE id<>'sysbot' AND COALESCE(deleted,0)=0").bind(nx.id).run()
  await deliverAnnouncements(env, H, 3)
  await armMaintenance(env)
  const counts = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent FROM announcement_delivery WHERE id=?").bind(nx.id).first()
  return { ok:true, id:nx.id, delivered:Number(counts.sent || 0), queued:Number(counts.total || 0)-Number(counts.sent || 0) }
}

async function deliverAnnouncements(env, H, limit=4) {
  const rs = await env.DB.prepare("SELECT d.id,d.userId,a.payload FROM announcement_delivery d JOIN announcements a ON a.id=d.id WHERE d.status='pending' ORDER BY a.createdAt LIMIT ?").bind(limit).all()
  for (const row of rs.results || []) {
    try {
      const nx = JSON.parse(row.payload)
      const chatId = await H.sysNotify(env, row.userId, nx.body, nx)
      if (!chatId) throw new Error('Could not store service message')
      await H.emitUser(env, row.userId, 'announce', nx)
      await env.DB.prepare("UPDATE announcement_delivery SET status='sent',at=? WHERE id=? AND userId=?").bind(Date.now(), row.id,row.userId).run()
    } catch (e) { console.error('announcement delivery:', String(e)) }
  }
}

export async function runMaintenance(env, H, now=Date.now()) {
  await ensureReliable(env)
  const rs = await env.DB.prepare("SELECT * FROM scheduled_messages WHERE (status='pending' AND at<=?) OR (status='sending' AND lockUntil<?) ORDER BY at LIMIT 30").bind(now,now).all()
  for (const row of rs.results || []) { try { await dispatchOne(env,row,H,now) } catch(e) { console.error('scheduled delivery:',String(e)) } }
  const timed = await env.DB.prepare('SELECT t.chatId,t.seq FROM timed_media t JOIN messages m ON m.chatId=t.chatId AND m.seq=t.seq WHERE (m.burned=1 OR t.burned=1 OR (t.expiresAt IS NOT NULL AND t.expiresAt<=?)) LIMIT 50').bind(now).all()
  for (const row of timed.results || []) { try { await burnStored(env,row.chatId,row.seq,H) } catch(e) { console.error('timed cleanup:',String(e)) } }
  const old=await env.DB.prepare('SELECT chatId,seq FROM messages WHERE burned=1 LIMIT 100').all()
  for(const m of old.results || [])await burnStored(env,m.chatId,m.seq,H)
  await deliverAnnouncements(env,H)
}

export async function nextMaintenanceAt(env) {
  const rows = await env.DB.batch([
    env.DB.prepare("SELECT MIN(CASE WHEN status='sending' THEN lockUntil ELSE at END) AS at FROM scheduled_messages WHERE status IN ('pending','sending')"),
    env.DB.prepare('SELECT MIN(expiresAt) AS at FROM timed_media WHERE burned=0 AND expiresAt IS NOT NULL'),
    env.DB.prepare("SELECT COUNT(*) AS n FROM announcement_delivery WHERE status='pending'")
  ])
  const due = [rows[0].results[0].at, rows[1].results[0].at].filter(v => Number(v)>0).map(Number)
  if (rows[2].results[0].n) due.push(Date.now()+1500)
  return due.length ? Math.max(Date.now()+500,Math.min(...due)) : null
}

export async function armMaintenance(env) {
  if (!env.MAINTENANCE) return // cron and request fallback still drain queues
  const r = await env.MAINTENANCE.get(env.MAINTENANCE.idFromName('delivery')).fetch('https:' + '//maintenance/arm', {method:'POST'})
  if (!r.ok) throw new Error('Could not arm delivery alarm')
}
