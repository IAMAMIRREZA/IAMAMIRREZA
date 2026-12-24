/* Backend 14024: fail-closed device/secret and fine-grained chat policy.
 * Public bundles only. This is authorization, not an audit of client E2E. */
const initialized = new WeakMap()
let schemaBackendReady = false
export const ADMIN_RIGHTS = ['changeInfo','postMessages','editMessages','deleteMessages','banUsers','inviteUsers','pinMessages','manageCall','addAdmins','anonymous']
export const MEMBER_RIGHTS = ['sendMessages','sendMedia','sendVoice','sendStickers','sendPolls','embedLinks','addMembers','pinMessages','changeInfo']
const defaults = Object.fromEntries(MEMBER_RIGHTS.map(k=>[k,!['pinMessages','changeInfo'].includes(k)]))
const legacyAdmin = Object.fromEntries(ADMIN_RIGHTS.map(k=>[k,!['addAdmins','anonymous'].includes(k)]))
const deviceRx = /^[A-Za-z0-9._:-]{1,128}$/
export function fail(code,status=403) { throw Object.assign(new Error(code),{apiCode:code,status}) }
export function parseStored(raw,fallback) {
  if(raw===null || raw===undefined || raw==='')return fallback
  try{return JSON.parse(raw)}catch(_){fail('INVALID_STORED_JSON',503)}
}
export async function ensureBackend(env) {
  if(schemaBackendReady)return
  if(initialized.has(env.DB)){schemaBackendReady=true;return initialized.get(env.DB)}
  schemaBackendReady=true
  const job=(async()=>{
    for(const sql of [
      'CREATE TABLE IF NOT EXISTS device_sessions (sid TEXT PRIMARY KEY,userId TEXT NOT NULL,deviceId TEXT NOT NULL,createdAt INTEGER,lastSeen INTEGER,revoked INTEGER DEFAULT 0)',
      'CREATE INDEX IF NOT EXISTS device_sessions_user ON device_sessions(userId,deviceId)',
      'CREATE TABLE IF NOT EXISTS device_keys (userId TEXT NOT NULL,deviceId TEXT NOT NULL,bundle TEXT NOT NULL,PRIMARY KEY(userId,deviceId))',
      'CREATE TABLE IF NOT EXISTS secret_chats (chatId TEXT PRIMARY KEY,state TEXT NOT NULL,initiatorId TEXT NOT NULL,initiatorDeviceId TEXT NOT NULL,peerId TEXT NOT NULL,peerDeviceId TEXT,initiatorBundle TEXT NOT NULL,peerBundle TEXT,acceptedAt INTEGER)',
      'CREATE TABLE IF NOT EXISTS chat_policy (chatId TEXT PRIMARY KEY,value TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS send_clock (chatId TEXT NOT NULL,userId TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(chatId,userId))',
      'CREATE TABLE IF NOT EXISTS upload_owners (key TEXT PRIMARY KEY,userId TEXT NOT NULL,deviceId TEXT)',
      'CREATE TABLE IF NOT EXISTS call_events (id TEXT PRIMARY KEY,chatId TEXT NOT NULL,callId TEXT NOT NULL,fromId TEXT NOT NULL,toId TEXT NOT NULL,video INTEGER,startedAt INTEGER,answeredAt INTEGER DEFAULT 0,endedAt INTEGER DEFAULT 0,status TEXT,UNIQUE(chatId,callId))',
      'CREATE TABLE IF NOT EXISTS call_reads (userId TEXT PRIMARY KEY,readAt INTEGER DEFAULT 0,clearedAt INTEGER DEFAULT 0)',
      "CREATE VIEW IF NOT EXISTS live_messages AS SELECT m.* FROM messages m LEFT JOIN timed_media t ON t.chatId=m.chatId AND t.seq=m.seq WHERE COALESCE(m.burned,0)=0 AND COALESCE(t.burned,0)=0 AND (t.expiresAt IS NULL OR t.expiresAt>(julianday('now')-2440587.5)*86400000)"
    ])await env.DB.prepare(sql).run()
  })()
  initialized.set(env.DB,job)
  try{await job}catch(e){initialized.delete(env.DB);throw e}
}
export async function newSession(env,userId,deviceId) {
  if(!deviceRx.test(deviceId || ''))return null
  const sid=crypto.randomUUID(),now=Date.now()
  await env.DB.batch([
    env.DB.prepare('UPDATE device_sessions SET revoked=1 WHERE userId=? AND deviceId=?').bind(userId,deviceId),
    env.DB.prepare('INSERT INTO device_sessions(sid,userId,deviceId,createdAt,lastSeen) VALUES (?,?,?,?,?)').bind(sid,userId,deviceId,now,now)
  ])
  return sid
}
export async function sessionRow(env,userId,sid) {
  if(!sid)return null
  return env.DB.prepare('SELECT * FROM device_sessions WHERE userId=? AND sid=? AND revoked=0').bind(userId,sid).first()
}
export function requestDevice(req,url,user) {
  const supplied=String(req.headers.get('x-device-id') || url.searchParams.get('deviceId') || '')
  return user._boundDevice && supplied===user._boundDevice ? supplied : ''
}
export async function secretRow(env,chatId) { return env.DB.prepare('SELECT * FROM secret_chats WHERE chatId=?').bind(chatId).first() }
function boundTo(row,userId) { return row ? userId===row.initiatorId ? row.initiatorDeviceId : userId===row.peerId ? row.peerDeviceId : null : null }
function secretVisible(row,userId,dev) {
  if(!dev)return false
  if(!row)return true // quarantine metadata, never content or an automatic binding
  if(row.state==='active')return boundTo(row,userId)===dev
  if(row.state==='pending')return row.initiatorId===userId ? row.initiatorDeviceId===dev : row.peerId===userId
  return false
}
export async function chatContext(env,user,chatId,metadata=false) {
  const c=await env.DB.prepare('SELECT * FROM chats WHERE id=?').bind(chatId).first()
  if(!c)fail('CHAT_NOT_FOUND',404)
  const m=await env.DB.prepare('SELECT role FROM members WHERE chatId=? AND userId=?').bind(chatId,user.id).first()
  if(c.id!=='public' && !m)fail('NOT_A_MEMBER',403)
  const pol=await env.DB.prepare('SELECT value FROM chat_policy WHERE chatId=?').bind(chatId).first()
  const p=pol?parseStored(pol.value,{}):{}
  if(!p || Array.isArray(p) || typeof p!=='object')fail('INVALID_STORED_POLICY',503)
  const row=c.secret?await secretRow(env,chatId):null
  if(c.secret) {
    if(!secretVisible(row,user.id,user._deviceId))fail('CHAT_NOT_FOUND',404)
    if(!metadata && (!row || row.state!=='active'))fail(row?'SECRET_PENDING':'SECRET_QUARANTINED',409)
  }
  const role=(m && m.role) || '',boss=!!user.superAdmin || c.ownerId===user.id || role==='owner'
  const admin=boss || role==='admin'
  const rights=boss ? Object.fromEntries(ADMIN_RIGHTS.map(k=>[k,k!=='anonymous'])) : role==='admin' ? {...legacyAdmin,...((p.rights || {})[user.id] || {})} : null
  const own=(p.restricted || {})[user.id]
  const restriction=own && (!own.until || own.until>Date.now()) ? own : null
  return {c,p,row,role,boss,admin,rights,restriction,user}
}
export function may(ctx,right) { return ctx.boss || !!(ctx.rights && ctx.rights[right]) }
export function memberMay(ctx,right) {
  if(ctx.admin)return true
  if((ctx.p.banned || []).includes(ctx.user.id))return false
  return (!ctx.restriction || ctx.restriction[right]!==false) && (ctx.p.perms || defaults)[right]!==false
}
export function canSend(ctx) {
  if(ctx.user.superAdmin)return true
  if((ctx.p.banned || []).includes(ctx.user.id))return false
  return ctx.c.type==='channel'?may(ctx,'postMessages'):memberMay(ctx,'sendMessages')
}
export function canMemberAction(ctx,adminRight,memberRight) {
  if(ctx.admin)return may(ctx,adminRight)
  return memberMay(ctx,memberRight) && !!({...defaults,...ctx.p.perms})[memberRight]
}
async function setPolicy(env,chatId,p) { await env.DB.prepare('INSERT INTO chat_policy(chatId,value) VALUES (?,?) ON CONFLICT(chatId) DO UPDATE SET value=excluded.value').bind(chatId,JSON.stringify(p)).run() }
export async function decorateDialogs(env,user,list) {
  if (!list || !list.length) return []
  const ids = list.map(d => d.id)
  const marks = ids.map(() => '?').join(',')

  const batchRes = await env.DB.batch([
    env.DB.prepare('SELECT * FROM chats WHERE id IN (' + marks + ')').bind(...ids),
    env.DB.prepare('SELECT chatId, userId, role FROM members WHERE chatId IN (' + marks + ') AND (userId = ? OR role IN (\'owner\',\'admin\'))').bind(...ids, user.id),
    env.DB.prepare('SELECT chatId, value FROM chat_policy WHERE chatId IN (' + marks + ')').bind(...ids),
    env.DB.prepare('SELECT * FROM secret_chats WHERE chatId IN (' + marks + ')').bind(...ids)
  ])

  const chatsById = {}
  for (const c of (batchRes[0] && batchRes[0].results) || []) chatsById[c.id] = c

  const myRoleByChat = {}
  const adminIdsByChat = {}
  for (const m of (batchRes[1] && batchRes[1].results) || []) {
    if (m.userId === user.id) myRoleByChat[m.chatId] = m.role || 'member'
    if (['owner', 'admin'].includes(m.role)) {
      if (!adminIdsByChat[m.chatId]) adminIdsByChat[m.chatId] = []
      adminIdsByChat[m.chatId].push(m.userId)
    }
  }

  const policyByChat = {}
  for (const p of (batchRes[2] && batchRes[2].results) || []) {
    policyByChat[p.chatId] = parseStored(p.value, {})
  }

  const secretByChat = {}
  for (const s of (batchRes[3] && batchRes[3].results) || []) {
    secretByChat[s.chatId] = s
  }

  const out = []
  for (const d of list) {
    const c = chatsById[d.id] || d
    if (!c) continue
    const role = myRoleByChat[d.id] || (c.ownerId === user.id ? 'owner' : '') || (c.id === 'public' || c.isPublic ? 'member' : '')
    if (c.id !== 'public' && !c.isPublic && !role && c.ownerId !== user.id) continue

    const p = policyByChat[d.id] || {}
    const row = c.secret ? (secretByChat[d.id] || null) : null
    if (c.secret && !secretVisible(row, user.id, user._deviceId)) continue

    const boss = !!user.superAdmin || c.ownerId === user.id || role === 'owner'
    const admin = boss || role === 'admin'
    const rights = boss ? Object.fromEntries(ADMIN_RIGHTS.map(k=>[k,k!=='anonymous'])) : role==='admin' ? {...legacyAdmin,...((p.rights || {})[user.id] || {})} : null
    const own = (p.restricted || {})[user.id]
    const restriction = own && (!own.until || own.until>Date.now()) ? own : null
    const x = {c, p, row, role, boss, admin, rights, restriction, user}
    const roles = adminIdsByChat[d.id] || []

    const state = c.secret ? (row ? row.state : 'quarantined') : null
    const redacted = c.secret && state !== 'active'

    out.push({
      ...d,
      isAdmin: admin,
      isCreator: boss,
      admins: roles,
      myRights: rights,
      myRestriction: restriction,
      rights: p.rights || {},
      titles: p.titles || {},
      perms: { ...defaults, ...p.perms },
      slowMode: p.slowMode || 0,
      canSend: !redacted && canSend(x),
      canPin: !redacted && (['private', 'saved'].includes(c.type) || canMemberAction(x, 'pinMessages', 'pinMessages')),
      ...(c.secret ? {
        secretState: state,
        secretPending: state === 'pending',
        secretInitiatorId: row ? row.initiatorId : null,
        secretCanAccept: !!(row && state === 'pending' && row.peerId === user.id),
        secretDeviceId: boundTo(row, user.id),
        secretPeerDeviceId: state === 'active' ? boundTo(row, row.initiatorId === user.id ? row.peerId : row.initiatorId) : null,
        e2e: c.type === 'private' ? 'pair' : null,
        draft: null,
        scheduledCount: 0
      } : {}),
      ...(redacted ? {
        last: null,
        lastText: '',
        lastSeq: 0,
        readSeq: 0,
        unread: 0,
        pinned: [],
        lastAt: c.createdAt
      } : {})
    })
  }
  return out
}
export async function filterChatList(env,user,list) {
  if (!list || !list.length) return []
  const secrets = list.filter(c => c.secret)
  if (!secrets.length) return list
  const marks = secrets.map(() => '?').join(',')
  const rows = (await env.DB.prepare('SELECT * FROM secret_chats WHERE chatId IN (' + marks + ')').bind(...secrets.map(c => c.id)).all()).results || []
  const rowByChat = {}
  for (const r of rows) rowByChat[r.chatId] = r
  const out = []
  for (const c of list) {
    if (!c.secret || secretVisible(rowByChat[c.id], user.id, user._deviceId)) out.push(c)
  }
  return out
}
export async function eventScope(env,userId,chatId,event) {
  if(!chatId)return {}
  const c=await env.DB.prepare('SELECT secret FROM chats WHERE id=?').bind(chatId).first()
  if(!c)return event==='chat.left'?{}:null
  if(!c.secret)return {}
  const row=await secretRow(env,chatId)
  if(!row)return null
  if(row.state==='pending' && !['chat.created','chat.updated'].includes(event))return null
  const dev=boundTo(row,userId)
  if(row.state==='active' && !dev)return null
  return {_secret:true,_deviceId:dev || null}
}
export async function revokeSecret(env,chatId,H,reason='revoked') {
  const ms=(await env.DB.prepare('SELECT userId FROM members WHERE chatId=?').bind(chatId).all()).results.map(x=>x.userId)
  const media=(await env.DB.prepare('SELECT media FROM messages WHERE chatId=? AND media IS NOT NULL').bind(chatId).all()).results
  if(H.forgetEvents)await H.forgetEvents(env,chatId,null,ms)
  for(const r of media)await H.deleteMediaBytes(env,parseStored(r.media,null))
  const stmts=['messages','members','reads','prefs','scheduled_messages','timed_media','timed_files','secret_chats','chat_policy','send_clock','call_events'].map(table=>env.DB.prepare('DELETE FROM '+table+' WHERE chatId=?').bind(chatId))
  stmts.push(env.DB.prepare('DELETE FROM chats WHERE id=?').bind(chatId))
  await env.DB.batch(stmts)
  for(const id of ms)await H.emitUser(env,id,'chat.left',{chatId,secret:true,forBoth:true,reason})
}
export async function revokeDeviceSecrets(env,userId,devices,H) {
  const rs=(await env.DB.prepare('SELECT * FROM secret_chats WHERE initiatorId=? OR peerId=?').bind(userId,userId).all()).results
  for(const row of rs)if(!devices || devices.includes(boundTo(row,userId)))await revokeSecret(env,row.chatId,H,'device-revoked')
  if(!devices) {
    const legacy=(await env.DB.prepare('SELECT c.id FROM chats c JOIN members m ON m.chatId=c.id WHERE c.secret=1 AND m.userId=?').bind(userId).all()).results
    for(const c of legacy)await revokeSecret(env,c.id,H,'account-revoked')
  }
}
async function bundleOf(env,userId,dev) {
  const r=await env.DB.prepare('SELECT bundle FROM device_keys WHERE userId=? AND deviceId=?').bind(userId,dev).first()
  return r?parseStored(r.bundle,null):null
}
export async function secretRoutes(env,user,p,req,url,body,H) {
  const dev=user._deviceId
  const route=/^\/api\/chats\/([^/]+)\/secret\/(accept|revoke)$/.exec(p)
  const post=req.method==='POST'
  if(route && post) {
    if(!dev)fail('DEVICE_SESSION_REQUIRED',409)
    const x=await chatContextForRevoke(env,user,route[1])
    if(!x.secret)fail('CHAT_NOT_FOUND',404)
    if(route[2]==='revoke'){await revokeSecret(env,x.id,H);return H.json({ok:true,forBoth:true})}
    let row=await secretRow(env,x.id)
    if(!row)fail('SECRET_QUARANTINED',409)
    if(row.state==='pending') {
      if(row.peerId!==user.id)fail('PEER_ACCEPTANCE_REQUIRED')
      const bundle=await bundleOf(env,user.id,dev)
      if(!bundle)fail('DEVICE_KEYS_REQUIRED',409)
      await env.DB.prepare("UPDATE secret_chats SET state='active',peerDeviceId=?,peerBundle=?,acceptedAt=? WHERE chatId=? AND state='pending' AND peerDeviceId IS NULL").bind(dev,JSON.stringify(bundle),Date.now(),x.id).run()
      row=await secretRow(env,x.id)
    }
    if(boundTo(row,user.id)!==dev)fail('SECRET_ALREADY_ACCEPTED',409)
    await H.emit(env,x.id,'chat.updated',{chatId:x.id,secretState:'active'})
    return H.json(await H.dialog(env,user,x.id))
  }
  if(post && p==='/api/leave') {
    const c=await env.DB.prepare('SELECT * FROM chats WHERE id=?').bind(String(body.chatId || '')).first()
    if(c && c.secret) {
      if(!dev)fail('DEVICE_SESSION_REQUIRED',409)
      await chatContextForRevoke(env,user,c.id);await revokeSecret(env,c.id,H)
      return H.json({ok:true,forBoth:true})
    }
  }
  if(post && (p==='/api/groups' || (p==='/api/chat' && body.type!=='private')) && body.secret)fail('SECRET_PRIVATE_ONLY',400)
  if(post && (p==='/api/chats' || p==='/api/chat') && body.secret) {
    if(!dev)fail('DEVICE_SESSION_REQUIRED',409)
    const key=String(body.peerId || body.userId || body.username || '').replace(/^@/,'')
    const other=await env.DB.prepare('SELECT * FROM users WHERE id=? OR username=?').bind(key,key).first()
    if(!other || other.deleted || other.id===user.id)fail('PEER_NOT_FOUND',404)
    const blocked=await env.DB.prepare('SELECT 1 FROM blocks WHERE (userId=? AND peerId=?) OR (userId=? AND peerId=?)').bind(user.id,other.id,other.id,user.id).first()
    if(blocked)fail('BLOCKED')
    const bundle=await bundleOf(env,user.id,dev)
    if(!bundle)fail('DEVICE_KEYS_REQUIRED',409)
    const old=await env.DB.prepare("SELECT chatId FROM secret_chats WHERE (initiatorId=? AND initiatorDeviceId=? AND peerId=?) OR (peerId=? AND peerDeviceId=? AND initiatorId=? AND state='active') LIMIT 1").bind(user.id,dev,other.id,user.id,dev,other.id).first()
    if(old)return H.json(await H.dialog(env,user,old.chatId))
    const id=crypto.randomUUID(),now=Date.now()
    await env.DB.batch([
      env.DB.prepare("INSERT INTO chats(id,type,title,secret,lastSeq,createdAt) VALUES (?,'private','',1,0,?)").bind(id,now),
      env.DB.prepare("INSERT INTO members(chatId,userId,role,joinedAt) VALUES (?,?,'owner',?)").bind(id,user.id,now),
      env.DB.prepare("INSERT INTO members(chatId,userId,role,joinedAt) VALUES (?,?,'member',?)").bind(id,other.id,now),
      env.DB.prepare("INSERT INTO secret_chats(chatId,state,initiatorId,initiatorDeviceId,peerId,initiatorBundle) VALUES (?,'pending',?,?,?,?)").bind(id,user.id,dev,other.id,JSON.stringify(bundle))
    ])
    await H.emit(env,id,'chat.created',{chatId:id,secretState:'pending'})
    return H.json(await H.dialog(env,user,id))
  }
  if(p==='/api/keys') {
    if(!dev)fail('DEVICE_SESSION_REQUIRED',409)
    if(post) {
      const good=(v,n)=>typeof v==='string' && v.length>0 && v.length<=n && /^[A-Za-z0-9+/=_-]+$/.test(v)
      if(!good(body.ik,256)||!good(body.spk,256)||!good(body.sig,512))fail('INVALID_KEYS',400)
      const old=await bundleOf(env,user.id,dev),rotated=old && (old.ik!==body.ik || old.spk!==body.spk)
      const bundle={ik:body.ik,spk:body.spk,sig:body.sig,otp:(Array.isArray(body.otp)?body.otp:[]).filter(k=>good(k,256)).slice(0,100),deviceId:dev,at:Date.now(),gen:(old && old.gen || 0)+(rotated?1:0)}
      await env.DB.prepare('INSERT INTO device_keys(userId,deviceId,bundle) VALUES (?,?,?) ON CONFLICT(userId,deviceId) DO UPDATE SET bundle=excluded.bundle').bind(user.id,dev,JSON.stringify(bundle)).run()
      if(rotated)await revokeDeviceSecrets(env,user.id,[dev],H)
      return H.json({ok:true,otp:bundle.otp.length,gen:bundle.gen})
    }
    const cid=url.searchParams.get('chatId'),x=cid?await chatContext(env,user,cid):null
    const mine=await bundleOf(env,user.id,dev),out={}
    for(const id of String(url.searchParams.get('ids') || '').split(',').slice(0,50)) {
      const field=x && x.row ? id===x.row.initiatorId?'initiatorBundle':id===x.row.peerId?'peerBundle':null:null
      const raw=field?x.row[field]:null
      const k=raw?parseStored(raw,null):id===user.id?mine:null
      if(!k)continue
      let otp=null
      if(id!==user.id && field && (k.otp || []).length) {
        const one=k.otp.shift()
        const changed=await env.DB.prepare('UPDATE secret_chats SET '+field+'=? WHERE chatId=? AND '+field+'=? RETURNING chatId').bind(JSON.stringify(k),cid,raw).first()
        if(changed)otp=one
      }
      out[id]={ik:k.ik,spk:k.spk,sig:k.sig,otp,gen:k.gen || 0,at:k.at,deviceId:k.deviceId}
    }
    return H.json({keys:out,mine:!!mine,otpLeft:mine?(mine.otp || []).length:0})
  }
  return null
}
async function chatContextForRevoke(env,user,chatId) {
  const c=await env.DB.prepare('SELECT c.* FROM chats c JOIN members m ON m.chatId=c.id WHERE c.id=? AND m.userId=?').bind(chatId,user.id).first()
  if(!c)fail('CHAT_NOT_FOUND',404)
  return c
}
export async function validateSend(env,user,body,claim=true) {
  const x=await chatContext(env,user,String(body.chatId || ''))
  if(!canSend(x))fail('SEND_DENIED')
  const {text,media,poll}=body
  if(x.c.secret) {
    if(!/^E2E1:[A-Za-z0-9+/=_-]+$/.test(String(text || '')) || poll || body.fwdFrom)fail('ENCRYPTED_ENVELOPE_REQUIRED',400)
    if(media && !(media.kind==='file' && media.name==='sec.bin' && /^\/uploads\/[A-Za-z0-9._-]+$/.test(String(media.url || '')) && Object.keys(media).every(k=>['url','kind','name','size','once','ttl'].includes(k))))fail('OPAQUE_MEDIA_REQUIRED',400)
    if(media) {
      const own=await env.DB.prepare('SELECT userId,deviceId FROM upload_owners WHERE key=?').bind(media.url.slice(9)).first()
      if(!own || own.userId!==user.id || own.deviceId!==user._deviceId)fail('UPLOAD_OWNERSHIP_REQUIRED')
    }
    if(body.scheduleAt!==undefined)fail('SECRET_SCHEDULE_UNSUPPORTED',400)
  }
  if(media && !x.admin) {
    const right=['voice','videonote'].includes(media.kind)?'sendVoice':['sticker','gif'].includes(media.kind)?'sendStickers':'sendMedia'
    if(!memberMay(x,right))fail('MEDIA_RIGHT_DENIED')
    if(right==='sendVoice' && (x.p.perms || {}).sendVoice===undefined && !memberMay(x,'sendMedia'))fail('MEDIA_RIGHT_DENIED')
  }
  if(poll && !memberMay(x,'sendPolls'))fail('POLL_RIGHT_DENIED')
  if(!x.c.secret && /(?:https?:\/\/|www\.)/i.test(String(text || '')) && !memberMay(x,'embedLinks'))fail('EMBED_LINKS_DENIED')
  if(claim && body.scheduleAt===undefined && !x.admin && Number(x.p.slowMode)>0) {
    const now=Date.now(),gap=Math.min(3600,Math.max(0,Number(x.p.slowMode)))*1000
    const got=await env.DB.prepare('INSERT INTO send_clock(chatId,userId,at) VALUES (?,?,?) ON CONFLICT(chatId,userId) DO UPDATE SET at=excluded.at WHERE send_clock.at<=? RETURNING at').bind(x.c.id,user.id,now,now-gap).first()
    if(!got) {
      const old=await env.DB.prepare('SELECT at FROM send_clock WHERE chatId=? AND userId=?').bind(x.c.id,user.id).first()
      throw Object.assign(new Error('SLOW_MODE'),{apiCode:'SLOW_MODE',status:429,slowModeLeft:Math.max(1,Math.ceil((old.at+gap-now)/1000))})
    }
  }
  return x
}
export async function groupRoutes(env,user,p,req,url,body,H) {
  const supported=['/api/chatSettings','/api/admins','/api/memberTitle','/api/restrict','/api/banned','/api/unban','/api/kick','/api/actions']
  if(!supported.includes(p))return null
  const x=await chatContext(env,user,String(body.chatId || url.searchParams.get('chatId') || ''))
  if(!['group','channel'].includes(x.c.type))fail('GROUP_REQUIRED',400)
  const c=x.c,pol=x.p,target=String(body.userId || ''),roles=(await env.DB.prepare('SELECT userId,role FROM members WHERE chatId=?').bind(c.id).all()).results
  const targetRole=(roles.find(r=>r.userId===target) || {}).role
  const targetAdmin=['owner','admin'].includes(targetRole)
  const protectedTarget=target===c.ownerId || targetRole==='owner'

  const recordAction = (kind, tgt, meta = null) => {
    pol.actions = pol.actions || []
    pol.actions.push({ id: crypto.randomUUID(), at: Date.now(), by: user.id, kind, target: tgt || null, meta })
    if (pol.actions.length > 250) pol.actions.splice(0, pol.actions.length - 250)
  }

  if (p === '/api/actions') {
    if (!x.admin && !user.superAdmin) fail('ADMIN_REQUIRED', 403)
    const lim = Math.max(1, Math.min(300, Number(url.searchParams.get('limit')) || 100))
    const rawActions = (pol.actions || []).slice(-lim).reverse()
    const userIds = [...new Set(rawActions.flatMap(a => [a.by, a.target]).filter(Boolean))]
    const marks = userIds.map(() => '?').join(',')
    const users = userIds.length ? (await env.DB.prepare('SELECT id, name FROM users WHERE id IN (' + marks + ')').bind(...userIds).all()).results || [] : []
    const uMap = {}
    for (const u of users) uMap[u.id] = u.name
    const rows = rawActions.map(a => ({
      id: a.id, at: a.at, kind: a.kind,
      by: a.by, byName: uMap[a.by] || '',
      target: a.target, targetName: uMap[a.target] || a.target || '',
      meta: a.meta || null
    }))
    return H.json({ actions: rows, count: (pol.actions || []).length })
  }

  if(p==='/api/chatSettings') {
    if((body.perms!==undefined || body.slowMode!==undefined) && !may(x,'banUsers'))fail('MANAGE_PERMISSIONS_DENIED')
    if((body.about!==undefined || body.username!==undefined) && !may(x,'changeInfo'))fail('CHANGE_INFO_DENIED')
    if(body.perms) {pol.perms={...defaults,...pol.perms};for(const k of MEMBER_RIGHTS)if(body.perms[k]!==undefined)pol.perms[k]=!!body.perms[k]}
    if(body.slowMode!==undefined)pol.slowMode=Math.max(0,Math.min(3600,Number(body.slowMode)||0))
    if(body.username!==undefined) {
      const un=String(body.username || '').toLowerCase().replace(/^@/,'')
      if(un && !/^[a-z0-9_]{3,32}$/.test(un))fail('INVALID_USERNAME',400)
      if(un && (await env.DB.prepare('SELECT id FROM chats WHERE username=? AND id<>? UNION SELECT id FROM users WHERE username=?').bind(un,c.id,un).first()))fail('USERNAME_TAKEN',409)
      await env.DB.prepare('UPDATE chats SET username=?,isPublic=? WHERE id=?').bind(un,un?1:0,c.id).run()
    }
    if(body.about!==undefined)await env.DB.prepare('UPDATE chats SET about=? WHERE id=?').bind(String(body.about || '').slice(0,255),c.id).run()
    recordAction('chat.edit', null)
  } else if(p==='/api/admins' || p==='/api/memberTitle') {
    if(!may(x,'addAdmins'))fail('ADMIN_PERMISSION_DENIED')
    if(!targetRole)fail('NOT_A_MEMBER',400)
    if(protectedTarget && !(p==='/api/memberTitle' && (target===user.id || user.superAdmin)))fail('OWNER_PROTECTED')
    pol.rights=pol.rights || {};pol.titles=pol.titles || {}
    if(!x.boss && targetAdmin && (pol.rights[target] || {}).by!==user.id)fail('ADMIN_PROTECTED')
    if(p==='/api/memberTitle') {if(!targetAdmin)fail('ADMIN_TITLE_REQUIRES_ADMIN',400)}
    else if(body.promote===false || body.admin===false) {
      await env.DB.prepare("UPDATE members SET role='member' WHERE chatId=? AND userId=?").bind(c.id,target).run()
      delete pol.rights[target];delete pol.titles[target]
      recordAction('admin.demote', target)
    } else {
      const src=body.rights || legacyAdmin,want=Object.fromEntries(ADMIN_RIGHTS.map(k=>[k,!!src[k] && (x.boss || !!(x.rights || {})[k])]))
      if(!Object.values(want).some(Boolean))fail('EMPTY_ADMIN_RIGHTS',400)
      pol.rights[target]={...want,by:user.id,at:Date.now()}
      await env.DB.prepare("UPDATE members SET role='admin' WHERE chatId=? AND userId=?").bind(c.id,target).run()
      recordAction('admin.promote', target)
    }
    if(body.title!==undefined && body.promote!==false && body.admin!==false) {
      const title=String(body.title || '').trim().slice(0,16)
      if(title)pol.titles[target]=title;else delete pol.titles[target]
    }
  } else {
    if(!may(x,'banUsers'))fail('BAN_PERMISSION_DENIED')
    if(p==='/api/banned')return H.json({removed:pol.removed || [],count:(pol.removed || []).length})
    if(protectedTarget || (targetAdmin && (!x.boss || p==='/api/restrict')))fail('ADMIN_PROTECTED')
    if(p==='/api/restrict') {
      if(!targetRole)fail('NOT_A_MEMBER',400)
      pol.restricted=pol.restricted || {}
      if(body.clear) {
        delete pol.restricted[target]
        recordAction('member.unrestrict', target)
      } else {
        pol.restricted[target]={...Object.fromEntries(MEMBER_RIGHTS.map(k=>[k,(body.rights || {})[k]!==false])),until:Math.max(0,Number(body.until)||0)}
        recordAction('member.restrict', target)
      }
    } else if(p==='/api/kick') {
      if(c.id==='public')fail('PUBLIC_MEMBERSHIP_FIXED',400)
      await env.DB.prepare('DELETE FROM members WHERE chatId=? AND userId=?').bind(c.id,target).run()
      for(const k of ['rights','titles','restricted'])if(pol[k])delete pol[k][target]
      if(body.ban!==false) {pol.banned=[...new Set([...(pol.banned || []),target])];pol.removed=[...(pol.removed || []).filter(r=>r.id!==target),{id:target,by:user.id,at:Date.now(),reason:String(body.reason || '').slice(0,200)}]}
      await H.emitUser(env,target,'chat.left',{chatId:c.id})
      recordAction(body.ban !== false ? 'member.ban' : 'member.kick', target)
    } else if(p==='/api/unban') {
      pol.banned=(pol.banned || []).filter(id=>id!==target);pol.removed=(pol.removed || []).filter(r=>r.id!==target)
      if(body.invite && may(x,'inviteUsers'))await env.DB.prepare("INSERT OR IGNORE INTO members(chatId,userId,role,joinedAt) SELECT ?,id,'member',? FROM users WHERE id=? AND COALESCE(deleted,0)=0").bind(c.id,Date.now(),target).run()
      recordAction('member.unban', target)
    }
  }
  await setPolicy(env,c.id,pol)
  const d=await H.dialog(env,user,c.id)
  await H.emit(env,c.id,'chat.updated',{chatId:c.id})
  return H.json({...d,ok:true,rights:pol.rights || {},titles:pol.titles || {},restriction:(pol.restricted || {})[target] || null})
}
export async function guardRoute(env,user,p,req,url,body) {
  const cid=String(body.chatId || url.searchParams.get('chatId') || '')
  if(!cid || p.startsWith('/api/admin/') || p==='/api/join' || p==='/api/comments' || p==='/api/messages/sticker' || p==='/api/channels/link')return
  const x=await chatContext(env,user,cid)
  if(p==='/api/updateChat' && !canMemberAction(x,'changeInfo','changeInfo'))fail('CHANGE_INFO_DENIED')
  if(p==='/api/addMembers' && !canMemberAction(x,'inviteUsers','addMembers'))fail('INVITE_DENIED')
  if(p==='/api/pin' && !['private','saved'].includes(x.c.type) && !canMemberAction(x,'pinMessages','pinMessages'))fail('PIN_DENIED')
  if(p==='/api/clear' && ['group','channel'].includes(x.c.type) && !x.boss)fail('OWNER_REQUIRED')
  if(x.c.secret && ['/api/draft','/api/forward','/api/scheduled','/api/report'].includes(p))fail('SECRET_OPERATION_UNSUPPORTED',400)
  if(x.c.secret && p==='/api/call' && body.mode==='pcm')fail('SECRET_VOICE_RELAY_UNSUPPORTED',400)
}
export async function callSignal(env,user,body) {
  const chatId=String(body.chatId),callId=String(body.callId || chatId).slice(0,128),now=Date.now()
  const peer=await env.DB.prepare('SELECT userId FROM members WHERE chatId=? AND userId<>? LIMIT 1').bind(chatId,user.id).first()
  if(!peer)return
  if(['offer','ring'].includes(body.kind))await env.DB.prepare("INSERT OR IGNORE INTO call_events(id,chatId,callId,fromId,toId,video,startedAt,status) VALUES (?,?,?,?,?,?,?,'ringing')").bind(crypto.randomUUID(),chatId,callId,user.id,peer.userId,body.video?1:0,now).run()
  else if(body.kind==='answer')await env.DB.prepare('UPDATE call_events SET answeredAt=? WHERE chatId=? AND callId=? AND toId=? AND endedAt=0 AND answeredAt=0').bind(now,chatId,callId,user.id).run()
  else if(['end','busy'].includes(body.kind))await env.DB.prepare("UPDATE call_events SET endedAt=?,status=CASE WHEN answeredAt>0 THEN 'answered' WHEN ?='busy' THEN 'declined' ELSE 'missed' END WHERE chatId=? AND callId=? AND endedAt=0").bind(now,body.kind,chatId,callId).run()
}
export async function callsSummary(env, user) {
  const read = await env.DB.prepare('SELECT readAt, clearedAt FROM call_reads WHERE userId=?').bind(user.id).first() || { readAt: 0, clearedAt: 0 }
  const readAt = Number(read.readAt) || 0
  const unread = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM call_events WHERE toId=? AND status='missed' AND endedAt>?"
  ).bind(user.id, readAt).first()
  return { unreadMissed: (unread && unread.n) || 0, readAt: readAt }
}

export async function callsData(env,user,limit=100) {
  const read=await env.DB.prepare('SELECT * FROM call_reads WHERE userId=?').bind(user.id).first() || {readAt:0,clearedAt:0}
  const rs=(await env.DB.prepare('SELECT * FROM call_events WHERE (fromId=? OR toId=?) AND endedAt>? ORDER BY endedAt DESC LIMIT ?').bind(user.id,user.id,read.clearedAt,limit).all()).results || []
  if (!rs.length) return { calls: [], unreadMissed: 0, readAt: read.readAt || 0 }

  const peerIds = [...new Set(rs.map(c => c.fromId === user.id ? c.toId : c.fromId))].filter(Boolean)
  const peerMarks = peerIds.map(() => '?').join(',')
  const peerRows = peerIds.length ? (await env.DB.prepare('SELECT id,name,username,avatar FROM users WHERE id IN (' + peerMarks + ')').bind(...peerIds).all()).results || [] : []
  const peerMap = {}
  for (const p of peerRows) peerMap[p.id] = p

  const calls=[]
  for(const c of rs) {
    const peer = peerMap[c.fromId===user.id?c.toId:c.fromId] || null
    calls.push({id:c.id,chatId:c.chatId,callId:c.callId,kind:'private',peer,title:peer?peer.name:'',outgoing:c.fromId===user.id,video:!!c.video,at:c.startedAt,endedAt:c.endedAt,
      status:c.status,duration:c.answeredAt?Math.max(0,Math.round((c.endedAt-c.answeredAt)/1000)):0,missed:c.status==='missed' && c.toId===user.id,unread:c.status==='missed' && c.toId===user.id && c.endedAt>read.readAt})
  }
  return {calls,unreadMissed:calls.filter(c=>c.unread).length,readAt:read.readAt || 0}
}
export async function callsRoute(env,user,p,req,body,H) {
  if(!['/api/calls','/api/calls/read','/api/calls/clear'].includes(p))return null
  if(req.method==='POST') {
    const now=Date.now()
    await env.DB.prepare('INSERT INTO call_reads(userId,readAt,clearedAt) VALUES (?,?,?) ON CONFLICT(userId) DO UPDATE SET readAt=excluded.readAt,clearedAt=MAX(call_reads.clearedAt,excluded.clearedAt)').bind(user.id,now,p.endsWith('/clear')?now:0).run()
    await H.emitUser(env,user.id,'calls.read',{readAt:now})
  }
  return H.json(await callsData(env,user))
}
