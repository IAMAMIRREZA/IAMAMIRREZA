/*
 * =====================================================================
 *
 * ====================================================================
 */
(function (W, D) {
  'use strict'
  var E = null
  var PLAIN = new Map()
  var PEND = new Map()
  var MEDIA = new Map()
  var published = false
  var repaint = null

  function S () { return W.S }
  function me () { var s = S(); return (s && s.me && s.me.id) || '' }
  function chat (id) { var s = S(); return (s && s.chats && s.chats.get(id)) || null }
  function tr (s) { try { return (W.I18N && W.I18N.t(s)) || s } catch (e) { return s } }
  function toast (m) { try { W.toast(m) } catch (e) {} }
  function ready () { return !!(E && E.ok() && me()) }

  function paint () {
    if (repaint) return
    repaint = W.setTimeout(function () {
      repaint = null
      try { if (typeof W.renderMessages === 'function') W.renderMessages() } catch (e) {}
      try { if (typeof W.renderChatList === 'function') W.renderChatList() } catch (e) {}
    }, 60)
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function publish (force) {
    if (!ready() || (published && !force)) return Promise.resolve(false)
    return W.api('keys?ids=' + encodeURIComponent(me())).then(function (r) {
      var need = force || !r || !r.mine || (r.otpLeft || 0) < 20
      if (!need) { published = true; return false }
      return E.bundle(me()).then(function (b) {
        return W.api('keys', b).then(function () { published = true; return true })
      })
    }).catch(function () { return false })
  }

  function attachFetcher () {
    E.setFetcher(function (ids, cid) {
      var ctx=cid&&secretOf(cid)
      return W.api('keys?ids=' + encodeURIComponent(ids.join(',')) + (ctx&&ctx.type==='private'?'&chatId='+encodeURIComponent(cid):'')).then(function (r) {
        return (r && r.keys) || {}
      })
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function secretOf (id) { var c = chat(id); return c && c.secret ? c : null }

  /* ===================================================================
     Peer readiness - Telegram's "waiting for the other side" state.

     A secret chat cannot start before the peer has published a key
     bundle, which only happens once they open the app. Before, X3DH
     failed with a raw `no-keys` error. Now the composer locks with a
     clear notice and the dialog arms itself: the key directory is
     probed on presence events and on a slow timer, and the chat
     unlocks the moment a bundle shows up.
     =================================================================== */
  var WAIT=new Map(),waitTimer=null
  var WAITMSG='در انتظار تأیید مخاطب روی دستگاه انتخابی'
  function label(fa,en){return D.documentElement.lang==='en'?en:fa}
  function pending(c){return c&&c.secret&&c.type==='private'&&c.secretState!=='active'?(peerIdOf(c)||'pending'):''}
  function tick(){if(waitTimer||!WAIT.size)return;waitTimer=W.setInterval(function(){
    if(!WAIT.size){W.clearInterval(waitTimer);waitTimer=null;return}
    if(!D.hidden)WAIT.forEach(function(pid,cid){settle(cid,pid)})
  },8000)}
  function hold(c){if(c&&pending(c)){WAIT.set(c.id,peerIdOf(c));tick();try{W.composerVisibility(c)}catch(e){}}}
  function settle(cid,pid){return W.api('chats').then(function(r){
    var c=((r&&r.chats)||[]).find(function(x){return x.id===cid})
    if(!c){WAIT.delete(cid);return false}
    var was=pending(chat(cid));S().chats.set(cid,c)
    if(!pending(c)){WAIT.delete(cid);if(was&&S().active===cid){S().msgs.delete(cid);W.openChat(cid)}}
    try{W.renderChatList();if(S().active===cid)W.composerVisibility(c)}catch(e){}
    return !pending(c)
  }).catch(function(){return false})}
  function onPeerOnline(uid){WAIT.forEach(function(pid,cid){if(pid===uid)settle(cid,pid)})}
  function acceptSecret(c){if(!c||!c.secretCanAccept)return;W.showModal(function(m){
    var h=D.createElement('h3'),p=D.createElement('p'),row=D.createElement('div'),ok=D.createElement('button'),no=D.createElement('button')
    h.textContent=label('چت سرّی روی این دستگاه','Secret chat on this device')
    p.textContent=label('این گفتگو فقط روی این دستگاه و دستگاه درخواست‌کننده در دسترس خواهد بود.','This conversation will be available only on this device and the device that sent the invitation.')
    row.className='row-actions';ok.className='primary';ok.type=no.type='button';ok.textContent=label('تأیید روی این دستگاه','Accept on this device');no.textContent=label('انصراف','Cancel');no.onclick=W.closeModal
    ok.onclick=function(){ok.disabled=true;publish(true).then(function(){return W.api('chats/'+encodeURIComponent(c.id)+'/secret/accept',{})}).then(function(){W.closeModal();return settle(c.id,peerIdOf(c))}).catch(function(e){ok.disabled=false;toast(e.message)})}
    row.append(no,ok);m.append(h,p,row)
  })}
  function installLock(){var orig=W.composerVisibility;if(typeof orig!=='function')return;W.composerVisibility=function(c){
    orig.apply(null,arguments);if(!c||!c.secret||c.type!=='private')return
    var bar=D.getElementById('ch-locked'),comp=D.getElementById('composer');if(!bar||!comp)return
    if(!pending(c)){WAIT.delete(c.id);return}
    comp.classList.add('hidden');bar.classList.remove('hidden','ch-unblock');bar.style.textAlign='center'
    var legacy=c.secretState!=='pending'
    bar.textContent=legacy?label('این چت قدیمی اتصال تأییدشده به دستگاه ندارد؛ آن را حذف و دوباره شروع کنید.','This legacy chat has no verified device binding. Delete it and start a new secret chat.'):
      c.secretCanAccept?label('برای تأیید چت سرّی روی این دستگاه بزنید','Tap to accept this secret chat on this device'):label(WAITMSG,'Waiting for the recipient to accept on their device')
    bar.onclick=c.secretCanAccept?function(){acceptSecret(c)}:null;bar.setAttribute('role',c.secretCanAccept?'button':'status');bar.tabIndex=c.secretCanAccept?0:-1
    bar.onkeydown=function(e){if(c.secretCanAccept&&(e.key==='Enter'||e.key===' ')){e.preventDefault();acceptSecret(c)}}
    if(!legacy){WAIT.set(c.id,peerIdOf(c));tick()}
  }}
  function startWith(pid){if(!pid)return;if(!E||!E.ok()){toast(tr('رمزنگاری در این مرورگر ممکن نیست'));return}
    publish(true).then(function(){return W.api('chats',{peerId:pid,secret:true})}).then(function(d){
      var c=d.chat||d;if(!c.id)throw new Error('Invalid secret chat response');W.S.chats.set(c.id,c);W.renderChatList();W.openChat(c.id);hold(c)
    }).catch(function(e){toast(e.message)})
  }


  function membersOf (c) {
    if (Array.isArray(c.__e2eMembers)) return Promise.resolve(c.__e2eMembers)
    return W.api('members?chatId=' + encodeURIComponent(c.id)).then(function (r) {
      var list = ((r && r.members) || []).map(function (u) { return u.id }).filter(Boolean)
      c.__e2eMembers = list
      return list
    }, function () { return [] })
  }

  function shareSenderKey (c) {
    return membersOf(c).then(function (mem) {
      var others = mem.filter(function (x) { return x && x !== me() })
      if (!others.length) return null
      var seen = c.__e2eShared || (c.__e2eShared = {})
      var todo = others.filter(function (x) { return !seen[x] })
      if (!todo.length) return null
      return shareTo(c, todo)
    })
  }

  function shareTo (c, todo) {
    var seen = c.__e2eShared || (c.__e2eShared = {})
    return todo.reduce(function (p, uid) {
      return p.then(function () {
        return E.sealSenderKey(me(), c.id, uid).then(function (env) {
          return W.api('messages', { chatId: c.id, text: env }).then(function () { seen[uid] = 1 })
        }).catch(function () {  })
      })
    }, Promise.resolve())
  }

  function peerIdOf (c) {
    if (!c) return ''
    if (c.peer && c.peer.id) return c.peer.id
    if (Array.isArray(c.members)) {
      var f = c.members.filter(function (x) { return x !== me() })[0]
      if (f) return f
    }
    return c.peerId || ''
  }

  function sealFor (c, text) {
    if (c.type === 'private') {
      var peer = peerIdOf(c)
      if (!peer) return Promise.reject(new Error(tr('طرفِ گفت‌وگو پیدا نشد')))
      return E.sealText(me(), c.id, peer, text).catch(function (e) {
        var m = (e && e.message) || ''
        if (m === 'no-keys' || m === 'no-fetcher' || m === 'no-peer-key') {
          hold(c)
          throw new Error(tr(WAITMSG))
        }
        throw e
      })
    }
    return shareSenderKey(c).then(function () { return E.sealGroup(me(), c.id, text) })
  }

  function installSend () {
    var origSend = W.sendMessage
    if (typeof origSend !== 'function') return
    W.sendMessage = function (payload) {
      var s = S()
      var c = s ? secretOf(s.active) : null
      if (!c) return origSend(payload)
      payload = payload || {}
      if (!ready()) { toast(tr('رمزنگاری در این مرورگر ممکن نیست')); return Promise.resolve() }
      if (payload.media && !payload.__e2e) {
        toast(tr('در چتِ سرّی فقط متن، عکس، ویدیو و فایل فرستاده می‌شود'))
        return Promise.resolve()
      }
      var wp = pending(c)
      if (wp) { toast(LOCK + tr(WAITMSG)); hold(c); return Promise.resolve() }
      var body = payload.__e2e
        ? JSON.stringify({ t: payload.text || '', m: payload.__e2e })
        : String(payload.text == null ? '' : payload.text)
      if (!body) return Promise.resolve()
      if (utf8len(body) > 2600) { toast(tr('این پیام برای چتِ سرّی بلند است')); return Promise.resolve() }
      var shown = payload.__shown || null
      return sealFor(c, body).then(function (env) {
        remember(env, payload.text || '', payload.__e2e || null, shown, c.id)
        var out = { text: env, replyTo: payload.replyTo, fwdFrom: payload.fwdFrom }
        if (payload.__e2e) {
          out.media = { url: payload.__e2e.u, kind: 'file', name: 'sec.bin', size: payload.__e2e.s || 0, once:!!payload.__e2e.once, ttl:Number(payload.__e2e.ttl||0) }
        }
        return origSend(out)
      }).catch(function (e) {
        toast((e && e.message) || tr('رمزکردن این پیام نشد'))
      })
    }
  }

  function utf8len (s) { try { return new TextEncoder().encode(s).length } catch (e) { return String(s).length * 3 } }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function absU (u) { try { return abs(u) } catch (e) { return u } }

  function bytesOf (file) {
    if (file.arrayBuffer) return file.arrayBuffer().then(function (b) { return new Uint8Array(b) })
    return new Promise(function (res, rej) {
      var r = new FileReader()
      r.onload = function () { res(new Uint8Array(r.result)) }
      r.onerror = function () { rej(new Error('read')) }
      r.readAsArrayBuffer(file)
    })
  }

  function dimsOf (file, kind) {
    if (kind !== 'image') return Promise.resolve(null)
    try { return W.imageDims(file) } catch (e) { return Promise.resolve(null) }
  }

  function installMedia () {
    var orig = W.uploadSend
    if (typeof orig !== 'function') return
    W.uploadSend = function (file, kind, caption, known, spoiler, qual) {
      var s = S()
      var c = s ? secretOf(s.active) : null
      if (!c) return orig(file, kind, caption, known, spoiler, qual)
      if (!ready()) { toast(tr('رمزنگاری در این مرورگر ممکن نیست')); return Promise.resolve() }
      var wp = pending(c)
      if (wp) { toast(LOCK + tr(WAITMSG)); hold(c); return Promise.resolve() }
      if (kind === 'voice' || kind === 'sticker') {
        toast(tr('در چتِ سرّی فقط متن، عکس، ویدیو و فایل فرستاده می‌شود'))
        return Promise.resolve()
      }
      toast(tr('در حال رمزکردن و فرستادن…'))
      var shrunk = Promise.resolve(file)
      if (kind === 'image' && W.FILEKIT && W.FILEKIT.compressImage) {
        shrunk = W.FILEKIT.compressImage(file).then(function (r) { return (r && r.file) || file }, function () { return file })
      }
      return shrunk.then(function (f) {
        return Promise.all([bytesOf(f), dimsOf(f, kind)]).then(function (r) {
          var raw = r[0], dim = r[1] || {}
          var key = E.fileKey()
          var type = f.type || ''
          var local = ''
          try { local = W.URL.createObjectURL(new Blob([raw], { type: type })) } catch (e) {}
          return E.sealFile(key, raw).then(function (ct) {
            var blob = new Blob([ct], { type: 'application/octet-stream' })
            return W.uploadFile(blob, 'sec.bin').then(function (up) {
              var desc = {
                k: key, u: up.url, s: up.size || ct.length,
                kind: kind, name: f.name || 'file', size: raw.length, type: type,
                w: dim.width || (known && known.width) || 0,
                h: dim.height || (known && known.height) || 0,
                sp: spoiler ? 1 : 0,
                once: !!(W.onceIsArmed && W.onceIsArmed()),
                ttl: W.onceTtlOf ? W.onceTtlOf() : 0
              }
              return W.sendMessage({
                text: caption || '', __e2e: desc,
                __shown: {
                  url: local, kind: kind, name: desc.name, size: raw.length,
                  width: desc.w || undefined, height: desc.h || undefined,
                  spoiler: spoiler ? true : undefined, once:desc.once, ttl:desc.ttl
                }
              })
            })
          })
        })
      }).catch(function (e) { toast((e && e.message) || tr('فرستادنِ رمزشده نشد')) })
    }
  }

  /*
   * The sealed blob has to arrive whole and unmodified: the seal carries an
   * authentication tag, so a cached partial response, a range reply or a
   * request that lost the session all produce bytes that fail to open. That
   * failure used to be silent, which is what left a secret photo stuck on
   * "Decrypting media..." until the chat was reopened.
   */
  function openMedia (d) {
    var rawUrl = (d && d.u) || ''
    var fullUrl = typeof W.abs === 'function' ? W.abs(rawUrl) : absU(rawUrl)
    return W.fetch(fullUrl, {
      headers: { Range: 'bytes=0-', Authorization:'Bearer '+((W.S&&W.S.token)||localStorage.getItem('token')||''), 'X-Device-Id':localStorage.getItem('deviceId')||'' },
      cache: 'no-store',
      credentials: 'include'
    }).then(function (r) {
      if (!r.ok && r.status !== 206) throw new Error('media-' + r.status)
      return r.arrayBuffer()
    }).then(function (b) {
      var bytes = new Uint8Array(b)
      var want = Number(d.s || 0)
      if (want > 0 && bytes.length < want) throw new Error('media-short')
      return E.openFile(d.k, bytes)
    }).then(function (plain) {
      var mime = d.type || (d.kind === 'image' ? 'image/jpeg' : 'application/octet-stream')
      var url = W.URL.createObjectURL(new Blob([plain], { type: mime }))
      return {
        url: url, kind: d.kind || 'file', name: d.name || 'file', size: d.size || plain.length,
        duration:Number(d.duration||0), width: d.w || undefined, height: d.h || undefined, spoiler: d.sp ? true : undefined, once:!!d.once, ttl:Number(d.ttl||0)
      }
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  var LOCK = '🔒 '

  function unpack (txt) {
    if (txt && txt.charAt(0) === '{' && txt.indexOf('"m"') > 0) {
      try {
        var o = JSON.parse(txt)
        if (o && typeof o === 'object' && o.m && o.m.k) return { t: String(o.t || ''), d: o.m }
      } catch (e) {}
    }
    return { t: txt, d: null }
  }

  function cacheOf (env) { return PLAIN.get(pkey(env)) || null }

  function remember (env, text, desc, shown, chatId) {
    var v = { t: text || '', d: desc || null, m: shown || null, c: chatId || '' }
    PLAIN.set(pkey(env), v)
    persist()
    return env
  }

  function resolve (env, m, c) {
    var key = pkey(env)
    if (PLAIN.has(key) || PEND.has(key)) return
    PEND.set(key, 1)
    var k = E.kind(env)
    var from = m.authorId || ''
    var job
    if (from && from === me() && k !== 'keys') {
      PLAIN.set(key, { t: '', d: null, m: null, c: c.id, err: 'own-message' })
      PEND.delete(key)
      paint()
      return
    }
    if (k === 'keys') {
      job = E.openSenderKey(me(), from, env).then(function () { return null })
    } else if (k === 'group') {
      job = E.openGroup(me(), c.id, from, env).then(function (t) { return t })
    } else {
      job = E.openText(me(), c.id, from === me() ? peerIdOf(c) : from, env).then(function (t) { return t })
    }
    /* v14.0.87: نگهبانِ زمان. اگر بازکردن به هر دلیلی (شبکهٔ قطع، نشستِ
       بی‌دستگاه، صفِ قفل‌شده) هرگز تمام نشود، حباب برای همیشه روی «در حال
       بازکردن…» می‌ماند. بعد از ۲۰ ثانیه حباب صادقانه می‌گوید باز نشد؛ اگر
       کار بعداً تمام شود، نتیجهٔ واقعی همین را بازنویسی می‌کند. */
    var guard = W.setTimeout(function () {
      if (!PEND.has(key) || PLAIN.has(key)) return
      PLAIN.set(key, { t: '', d: null, m: null, c: c.id, err: 'slow' })
      paint()
    }, 20000)
    var settled = function () { W.clearTimeout(guard) }
    job.then(settled, settled)
    job.then(function (txt) {
      if (txt === null) { PLAIN.set(key, { t: '', d: null, m: null, c: c.id, proto: true }); paint(); return }
      var u = unpack(txt)
      PLAIN.set(key, { t: u.t, d: u.d, m: null, c: c.id })
      persist()
      if (!u.d) { paint(); return }
      return openMedia(u.d).then(function (md) {
        var v = PLAIN.get(key); if (v) v.m = md
        paint()
      }, function () {
        /* One retry, because the usual cause is a transient fetch rather than a
           bad key. After that the bubble says so instead of pretending it is
           still working. */
        var v = PLAIN.get(key)
        if (v && !v.mretry) {
          v.mretry = true
          return openMedia(u.d).then(function (md) {
            var w = PLAIN.get(key); if (w) { w.m = md; w.mfail = false }
            paint()
          }, function () {
            var w = PLAIN.get(key); if (w) w.mfail = true
            paint()
          })
        }
        if (v) v.mfail = true
        paint()
      })
    }, function (e) {
      PLAIN.set(key, { t: '', d: null, m: null, err: (e && e.message) || 'e2e' })
      paint()
    }).then(function () { PEND.delete(key) }, function () { PEND.delete(key) })
  }

  function shownText (env, m, c) {
    var v = cacheOf(env)
    if (!v) { resolve(env, m, c); return LOCK + tr('در حال بازکردن…') }
    if (v.proto) return ''
    if (v.err) {
      if (v.err === 'own-message') return LOCK + tr('متنِ این پیام روی این دستگاه نیست')
      return LOCK + (v.err === 'no-sender-key' ? tr('کلیدِ این پیام را ندارم') : tr('این پیام باز نشد'))
    }
    if (v.d && !v.m) {
      if (!v.mloading && !v.mfail) {
        v.mloading = true
        openMedia(v.d).then(function (md) {
          v.m = md
          v.mloading = false
          paint()
        }, function (err) {
          v.mfail = true
          v.mloading = false
          paint()
        })
      }
      if (v.mfail) return v.t || (LOCK + tr('رسانهٔ این پیام باز نشد'))
      return v.t || (LOCK + tr('در حال بازکردنِ رسانه…'))
    }
    return v.t
  }

  /**
   * Render token describing how far an envelope has progressed.
   *
   * `renderMessages()` diffs message nodes by key and recycles any node whose
   * key is unchanged. Decryption happens after the bubble has already been
   * painted, so without this token the placeholder node would be reused and
   * the bubble would stay on "Decrypting..." until the chat was reopened,
   * which rebuilds the list from scratch.
   */
  function stateToken (env) {
    var v = cacheOf(env)
    if (!v) return 'e2e:wait'
    if (v.proto) return 'e2e:proto'
    if (v.err) return 'e2e:err:' + v.err
    if (v.d && !v.m) return v.mfail ? 'e2e:media:err' : (v.mloading ? 'e2e:media:load' : 'e2e:media')
    return 'e2e:ok:' + (v.t ? v.t.length : 0) + (v.m ? ':hasmedia' : '')
  }

  function installKey () {
    var prev = W.msgKeyExtra
    W.msgKeyExtra = function (m) {
      var base = ''
      if (typeof prev === 'function') {
        try { base = prev(m) || '' } catch (e) { base = '' }
      }
      if (m && typeof m.text === 'string' && E && E.isEnvelope(m.text)) {
        return base + stateToken(m.text)
      }
      return base
    }
  }

  function installRender () {
    installKey()
    var origMsg = W.renderMsg
    if (typeof origMsg === 'function') {
      W.renderMsg = function (m, c, grp) {
        if (m && (m.burned || m.deleted)) return origMsg(m, c, grp)
        if (m && typeof m.text === 'string' && E && E.isEnvelope(m.text)) {
          var env = m.text
          var v = cacheOf(env)
          if (v && v.proto) {
            var hid = D.createElement('div')
            hid.className = 'e2e-proto'
            hid.style.display = 'none'
            return hid
          }
          var om = m.media
          m.text = shownText(env, m, c)
          m.e2e = env
          m.media = (v && v.m) ? v.m : null
          var node
          try { node = origMsg(m, c, grp) } finally {
            m.text = env
            m.media = om
          }
          try { node.classList.add('e2e-msg') } catch (e) {}
          return node
        }
        return origMsg(m, c, grp)
      }
    }
    var origPrev = W.previewOf
    if (typeof origPrev === 'function') {
      W.previewOf = function (m) {
        if (m && typeof m.text === 'string' && E && E.isEnvelope(m.text)) {
          var v = cacheOf(m.text)
          if (v && v.proto) return LOCK + tr('کلیدهای رمز')
          if (v && v.t) return v.t
          if (v && v.d) return LOCK + tr('رسانهٔ رمزشده')
          return LOCK + tr('پیامِ رمزشده')
        }
        return origPrev(m)
      }
    }
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  var LSK = 'mrx-e2e-plain'
  var CAP = 400
  var saveTimer = null

  function pkey (env) { return String(env).slice(-44) }

  function persist () {
    if (saveTimer) return
    saveTimer = W.setTimeout(function () {
      saveTimer = null
      try {
        var out = {}
        var ks = Array.from(PLAIN.keys())
        if (ks.length > CAP) {
          for (var i = 0; i < ks.length - CAP; i++) PLAIN.delete(ks[i])
          ks = Array.from(PLAIN.keys())
        }
        ks.forEach(function (k) {
          var v = PLAIN.get(k)
          if (!v || v.err) return
          out[k] = { t: v.t || '', d: v.d || null, c: v.c || '', p: v.proto ? 1 : 0 }
        })
        W.localStorage.setItem(LSK, JSON.stringify(out))
      } catch (e) {  }
    }, 400)
  }

  function restore () {
    try {
      var o = JSON.parse(W.localStorage.getItem(LSK) || '{}')
      Object.keys(o).forEach(function (k) {
        var v = o[k]
        PLAIN.set(k, { t: v.t || '', d: v.d || null, m: null, c: v.c || '', proto: !!v.p })
      })
    } catch (e) {}
  }

  function forgetMessage(env){var key=pkey(env),v=PLAIN.get(key);if(v&&v.m&&v.m.url&&v.m.url.indexOf('blob:')===0)try{W.URL.revokeObjectURL(v.m.url)}catch(e){};PLAIN.delete(key);persist()}
  function forget (chatId) {
    PLAIN.forEach(function (v, k) { if (v && v.c === chatId) PLAIN.delete(k) })
    persist()
    try { E.dropSession(me(), chatId) } catch (e) {}
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function safetySheet (chatId) {
    var c = chat(chatId)
    if (!c) return
    E.safety(me(), chatId).then(function (groups) {
      if (!groups) { toast(tr('این گفت‌وگو هنوز کلید ندارد')); return }
      E.verified(me(), chatId).then(function (v) {
        W.showModal(function (m) {
          var h = D.createElement('h3'); h.textContent = tr('شمارهٔ ایمنی')
          var p = D.createElement('div'); p.className = 'sub'
          p.textContent = tr('این عدد را با طرفِ مقابل بسنجید — رویاروی یا با تماسِ صوتی. اگر یکی بود، هیچ‌کس میانِ شما نیست.')
          var box = D.createElement('div'); box.className = 'e2e-sn'
          groups.forEach(function (g) {
            var s2 = D.createElement('span'); s2.className = 'e2e-sn-g'
            s2.textContent = (typeof W.faNum === 'function' ? W.faNum(g) : g)
            box.appendChild(s2)
          })
          m.append(h, p, box)
          var acts = D.createElement('div'); acts.className = 'row-actions'
          var no = D.createElement('button'); no.type = 'button'; no.textContent = tr('بستن')
          no.onclick = function () { try { W.closeModal() } catch (e) {} }
          var yes = D.createElement('button'); yes.type = 'button'; yes.className = 'primary'
          yes.textContent = (v && v.v) ? tr('تأیید برداشته شود') : tr('یکی بود، تأیید می‌کنم')
          yes.onclick = function () {
            E.setVerified(me(), chatId, !(v && v.v)).then(function () {
              try { W.closeModal() } catch (e) {}
              toast((v && v.v) ? tr('تأیید برداشته شد') : tr('این گفت‌وگو تأیید شد'))
              paint()
            })
          }
          acts.append(no, yes)
          m.appendChild(acts)
        }, 'e2e-modal')
      })
    }, function () { toast(tr('شمارهٔ ایمنی خوانده نشد')) })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function secretChatModal () {
    W.api('users?all=1').then(function (r) {
      var users = (r && r.users) || []
      var sel = new Set()
      W.showModal(function (m) {
        var h = D.createElement('h3'); h.textContent = tr('چت سرّی')
        var p = D.createElement('div'); p.className = 'sub'
        p.textContent = tr('پیام‌ها فقط روی همین دستگاه و دستگاهِ طرفِ مقابل باز می‌شوند. سرور کلید ندارد.')
        m.append(h, p)
        m.appendChild(W.pickerFor(users, sel, 'group'))
        var acts = D.createElement('div'); acts.className = 'row-actions'
        var no = D.createElement('button'); no.type = 'button'; no.textContent = tr('انصراف')
        no.onclick = function () { W.closeModal() }
        var ok = D.createElement('button'); ok.type = 'button'; ok.className = 'primary'
        ok.textContent = tr('شروع')
        ok.onclick = function () {
          var ids = Array.from(sel)
          if (!ids.length) { toast(tr('یک مخاطب برگزینید')); return }
          W.api('chats', { peerId: ids[0], secret: true }).then(function (d) {
            W.closeModal()
            W.S.chats.set(d.id, d)
            W.renderChatList()
            W.openChat(d.id)
            return publish(false)
          }).catch(function (e) { toast(e.message) })
        }
        acts.append(no, ok)
        m.appendChild(acts)
      })
    }, function (e) { toast(e.message) })
  }

  function installDrawer () {
    var orig = W.buildDrawer
    if (typeof orig !== 'function' || typeof W.drawerItem !== 'function') return
    W.buildDrawer = function () {
      orig.apply(null, arguments)
      try {
        var d = D.getElementById('drawer')
        if (!d) return
        var foot = d.querySelector('.drawer-footer')
        var add = function (ic, label, fn) {
          var el = W.drawerItem(ic, label, function () { W.closeDrawer(); fn() })
          el.classList.add('e2e-drawer')
          if (foot) d.insertBefore(el, foot); else d.appendChild(el)
        }
        if (!E) return
        add('lock', tr('چت سرّی'), secretChatModal)


      } catch (e) {}
    }
    try {
      var dd = D.getElementById('drawer')
      if (dd && dd.children.length && S() && S().me) W.buildDrawer()
    } catch (e) {}

    /* The drawer is usually built before the crypto context exists. Rebuild it
       once initialisation settles so the secret-chat entries are present in
       the session that just signed in, not only after a reload. */
    var tries = 0
    var poll = setInterval(function () {
      tries++
      if (tries > 40) { clearInterval(poll); return }
      try {
        if (!E || !E.ok()) return
        clearInterval(poll)
        var d2 = D.getElementById('drawer')
        if (d2 && d2.children.length && !D.querySelector('.e2e-drawer')) W.buildDrawer()
      } catch (e) { clearInterval(poll) }
    }, 500)
  }

  function installHead () {
    var orig = W.updateChatHead
    if (typeof orig !== 'function') return
    W.updateChatHead = function () {
      orig.apply(null, arguments)
      try {
        var s = S()
        var c = s ? chat(s.active) : null
        var host = D.querySelector('.chat-head')
        if (!host) return
        var prev = D.getElementById('e2e-lock')
        if (prev) prev.remove()
        if (!c || !c.secret) return
        var before = D.getElementById('chat-call')
        var b = D.createElement('button')
        b.type = 'button'
        b.id = 'e2e-lock'
        b.className = 'e2e-lock lg-surface lg-pill'
        b.title = tr('شمارهٔ ایمنی')
        b.innerHTML = W.icon('lock', 14)
        b.onclick = function (ev) { ev.stopPropagation(); safetySheet(c.id) }
        if (before && before.parentNode === host) host.insertBefore(b, before)
        else host.appendChild(b)
      } catch (e) {}
    }
  }

  /*
   * ===================================================================
   * ===================================================================
   */
  function installEvents () {
    var orig = W.handleEvent
    if (typeof orig !== 'function') return
    W.handleEvent = function (t, d) {
      try {
        if(t==='chat.left'&&d&&d.chatId){forget(d.chatId);WAIT.delete(d.chatId)}
        if (t === 'keys.rotated' && d && d.chatId) {
          E.dropSession(me(), d.chatId).catch(function () {})
          var c = chat(d.chatId)
          toast(LOCK + tr('کلیدِ رمز عوض شد — شمارهٔ ایمنی را دوباره بسنجید') +
            (c && c.title ? ' · ' + c.title : ''))
        } else if (t === 'presence' && d && d.userId && d.online) {
          onPeerOnline(d.userId)
        } else if (t === 'chat.updated' || t === 'chat.admins' || t === 'chat.left' || t === 'chat.created') {
          var cc = d && d.chatId ? chat(d.chatId) : null
          if (cc && cc.secret) { cc.__e2eMembers = null; cc.__e2eShared = null }
        } else if (t === 'msg.new' && d && d.message && typeof d.message.text === 'string' &&
                   E && E.kind(d.message.text) === 'keys') {
          resolve(d.message.text, d.message, chat(d.chatId) || { id: d.chatId })
        }
      } catch (e) {}
      return orig(t, d)
    }
  }

  /*
   * ===================================================================
   * ---------- Boot ----------
   *
   * ===================================================================
   */
  var hooked = false

  function install () {
    if (hooked) return
    hooked = true
    installSend()
    installMedia()
    installRender()
    installEvents()
    installDrawer()
    installHead()
    installLock()
    attachFetcher()
    restore()
  }

  function onLogin () {
    if (!ready()) return
    attachFetcher()
    publish(false)
  }

  function boot () {
    E = W.E2E || null
    if (!E || !E.ok()) {
      OUT.ok = false
      return
    }
    OUT.ok = true
    install()
    W.addEventListener('mrx-app-ready', onLogin)
    if (S() && S().me && S().me.id) onLogin()
  }

  var OUT = W.E2ECHAT = {
    ok: false,
    newChat: secretChatModal,
    forgetMessage: forgetMessage,
    startWith: startWith,
    acceptSecret: acceptSecret,
    safety: safetySheet,
    publish: publish,
    forget: forget,
    isSecret: function (id) { return !!secretOf(id) },
    wipe: function () {
      try { W.localStorage.removeItem(LSK) } catch (e) {}
      PLAIN.clear(); PEND.clear()
      try { return E.wipe(me()) } catch (e) { return Promise.resolve() }
    }
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
