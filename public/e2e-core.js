/*
 * =====================================================================
 *
 * ====================================================================
 */
(function (W, D) {
  'use strict'

  var C = W.crypto && W.crypto.subtle ? W.crypto.subtle : null
  var CURVE = { name: 'ECDH', namedCurve: 'P-256' }
  var SIGN = { name: 'ECDSA', namedCurve: 'P-256' }
  var SHA = { name: 'ECDSA', hash: { name: 'SHA-256' } }
  var RAW = 65

  function ok () { return !!C }

  function u8 (n) { var a = new Uint8Array(n); W.crypto.getRandomValues(a); return a }
  function cat () {
    var t = 0, i, a = arguments
    for (i = 0; i < a.length; i++) t += a[i].length
    var out = new Uint8Array(t), o = 0
    for (i = 0; i < a.length; i++) { out.set(a[i], o); o += a[i].length }
    return out
  }
  function eq (a, b) {
    if (!a || !b || a.length !== b.length) return false
    var v = 0
    for (var i = 0; i < a.length; i++) v |= a[i] ^ b[i]
    return v === 0
  }
  function b64 (buf) {
    var b = new Uint8Array(buf), s = ''
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
    return W.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }
  function unb64 (str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/')
    while (s.length % 4) s += '='
    var raw = W.atob(s), out = new Uint8Array(raw.length)
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out
  }
  function utf8 (s) { return new TextEncoder().encode(String(s)) }
  function unutf8 (b) { return new TextDecoder().decode(b) }
  function num32 (n) {
    var a = new Uint8Array(4)
    a[0] = (n >>> 24) & 255; a[1] = (n >>> 16) & 255; a[2] = (n >>> 8) & 255; a[3] = n & 255
    return a
  }
  function read32 (b, at) { return ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0 }

  function genDH () { return C.generateKey(CURVE, true, ['deriveBits']) }
  function genSign () { return C.generateKey(SIGN, true, ['sign', 'verify']) }
  function pubRaw (k) { return C.exportKey('raw', k).then(function (b) { return new Uint8Array(b) }) }
  function impDH (raw) { return C.importKey('raw', raw, CURVE, true, []) }
  function impVerify (raw) { return C.importKey('raw', raw, SIGN, true, ['verify']) }
  function expPriv (k) { return C.exportKey('jwk', k) }
  function impPrivDH (jwk) { return C.importKey('jwk', jwk, CURVE, true, ['deriveBits']) }
  function impPrivSign (jwk) { return C.importKey('jwk', jwk, SIGN, true, ['sign']) }

  function dh (priv, pub) {
    return impDH(pub).then(function (p) {
      return C.deriveBits({ name: 'ECDH', public: p }, priv, 256)
    }).then(function (b) { return new Uint8Array(b) })
  }

  /* ---------- HKDF-SHA256 ---------- */
  function hkdf (ikm, salt, info, len) {
    return C.importKey('raw', ikm, 'HKDF', false, ['deriveBits']).then(function (k) {
      return C.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt || new Uint8Array(32), info: utf8(info) }, k, len * 8)
    }).then(function (b) { return new Uint8Array(b) })
  }
  function sha256 (bytes) { return C.digest('SHA-256', bytes).then(function (b) { return new Uint8Array(b) }) }

  /* ---------- AES-256-GCM ---------- */
  function aesKey (raw) { return C.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']) }
  function seal (raw, plain, aad) {
    var iv = u8(12)
    return aesKey(raw).then(function (k) {
      return C.encrypt({ name: 'AES-GCM', iv: iv, additionalData: aad || new Uint8Array(0), tagLength: 128 }, k, plain)
    }).then(function (ct) { return cat(iv, new Uint8Array(ct)) })
  }
  function unseal (raw, blob, aad) {
    var iv = blob.subarray(0, 12), ct = blob.subarray(12)
    return aesKey(raw).then(function (k) {
      return C.decrypt({ name: 'AES-GCM', iv: iv, additionalData: aad || new Uint8Array(0), tagLength: 128 }, k, ct)
    }).then(function (p) { return new Uint8Array(p) })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  var DB_NAME = 'mrx-e2e'
  var DB_VER = 1
  var db = null

  function idb () {
    if (db) return Promise.resolve(db)
    if (!W.indexedDB) return Promise.reject(new Error('no idb'))
    return new Promise(function (res, rej) {
      var rq
      try { rq = W.indexedDB.open(DB_NAME, DB_VER) } catch (e) { rej(e); return }
      rq.onupgradeneeded = function () {
        var d = rq.result
        if (!d.objectStoreNames.contains('self')) d.createObjectStore('self')
        if (!d.objectStoreNames.contains('sess')) d.createObjectStore('sess')
        if (!d.objectStoreNames.contains('peer')) d.createObjectStore('peer')
      }
      rq.onsuccess = function () { db = rq.result; res(db) }
      rq.onerror = function () { rej(rq.error || new Error('idb')) }
    })
  }
  function put (store, key, val) {
    return idb().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, 'readwrite')
        t.objectStore(store).put(val, key)
        t.oncomplete = function () { res(true) }
        t.onerror = function () { rej(t.error) }
      })
    })
  }
  function get (store, key) {
    return idb().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, 'readonly')
        var rq = t.objectStore(store).get(key)
        rq.onsuccess = function () { res(rq.result || null) }
        rq.onerror = function () { rej(rq.error) }
      })
    })
  }
  function del (store, key) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(store, 'readwrite')
        t.objectStore(store).delete(key)
        t.oncomplete = function () { res(true) }
        t.onerror = function () { res(false) }
      })
    })
  }
  function keysOf (store) {
    return idb().then(function (d) {
      return new Promise(function (res) {
        var t = d.transaction(store, 'readonly')
        var rq = t.objectStore(store).getAllKeys()
        rq.onsuccess = function () { res(rq.result || []) }
        rq.onerror = function () { res([]) }
      })
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  var ident = null            /* { me, ik:{pub,priv}, sk:{pub,priv}, spk:{pub,priv,sig}, otp:{id:{pub,priv}} } */

  function identKey (me) { return 'ident:' + String(me || '') }

  function makeOtp (n) {
    var jobs = [], i
    for (i = 0; i < n; i++) jobs.push(genDH())
    return Promise.all(jobs).then(function (pairs) {
      return Promise.all(pairs.map(function (p) {
        return Promise.all([pubRaw(p.publicKey), expPriv(p.privateKey)])
          .then(function (r) { return { pub: b64(r[0]), priv: r[1] } })
      }))
    })
  }

  function identity (me) {
    if (!ok()) return Promise.reject(new Error('no-crypto'))
    if (ident && ident.me === me) return Promise.resolve(ident)
    return get('self', identKey(me)).then(function (saved) {
      if (saved && saved.ik && saved.sk && saved.spk) { ident = saved; return ident }
      return Promise.all([genDH(), genSign(), genDH()]).then(function (g) {
        var ikPair = g[0], skPair = g[1], spkPair = g[2]
        return Promise.all([
          pubRaw(ikPair.publicKey), expPriv(ikPair.privateKey),
          pubRaw(skPair.publicKey), expPriv(skPair.privateKey),
          pubRaw(spkPair.publicKey), expPriv(spkPair.privateKey),
          makeOtp(100)
        ]).then(function (r) {
          return C.sign(SHA, skPair.privateKey, r[4]).then(function (sig) {
            ident = {
              me: me,
              ik: { pub: b64(r[0]), priv: r[1] },
              sk: { pub: b64(r[2]), priv: r[3] },
              spk: { pub: b64(r[4]), priv: r[5], sig: b64(new Uint8Array(sig)) },
              otp: r[6],
              at: Date.now()
            }
            return put('self', identKey(me), ident).then(function () { return ident })
          })
        })
      })
    })
  }

  function bundle (me) {
    return identity(me).then(function (id) {
      return {
        ik: b64(cat(unb64(id.ik.pub), unb64(id.sk.pub))),
        spk: id.spk.pub,
        sig: id.spk.sig,
        otp: id.otp.map(function (o) { return o.pub })
      }
    })
  }

  function verifyBundle (raw) {
    var both
    try { both = unb64(raw.ik) } catch (e) { return Promise.reject(new Error('bad-ik')) }
    if (both.length !== RAW * 2) return Promise.reject(new Error('bad-ik-len'))
    var ik = both.subarray(0, RAW), sk = both.subarray(RAW)
    var spk = unb64(raw.spk), sig = unb64(raw.sig)
    if (spk.length !== RAW) return Promise.reject(new Error('bad-spk'))
    return impVerify(sk).then(function (v) {
      return C.verify(SHA, v, sig, spk)
    }).then(function (good) {
      if (!good) throw new Error('bad-sig')
      return { ik: ik, sk: sk, spk: spk, otp: raw.otp ? unb64(raw.otp) : null, gen: raw.gen || 0 }
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function safety (myIk, mySk, peerIk, peerSk) {
    var mine = cat(unb64(myIk), unb64(mySk))
    var theirs = cat(peerIk, peerSk)
    var a = b64(mine), b = b64(theirs)
    var first = a < b ? mine : theirs
    var second = a < b ? theirs : mine
    var acc = cat(utf8('mrx-safety-1'), first, second)
    var i = 0
    function round () {
      if (i >= 5200) return Promise.resolve(acc)
      i++
      return sha256(cat(acc, first, second)).then(function (h) { acc = h; return round() })
    }
    return round().then(function (h) {
      var out = [], n
      for (n = 0; n < 12; n++) {
        var v = ((read32(h, (n * 2) % 28) ^ (h[(n * 3) % 32] << 8)) >>> 0) % 100000
        out.push(String(v + 100000).slice(1))
      }
      return out
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function x3dhInit (id, peer) {
    return Promise.all([impPrivDH(id.ik.priv), genDH()]).then(function (r) {
      var ikPriv = r[0], ek = r[1]
      var jobs = [dh(ikPriv, peer.spk), dh(ek.privateKey, peer.ik), dh(ek.privateKey, peer.spk)]
      if (peer.otp) jobs.push(dh(ek.privateKey, peer.otp))
      return Promise.all(jobs).then(function (secrets) {
        return hkdf(cat.apply(null, secrets), null, 'mrx-x3dh-1', 32).then(function (root) {
          return pubRaw(ek.publicKey).then(function (ekPub) {
            return { root: root, ekPub: ekPub }
          })
        })
      })
    })
  }

  function x3dhRecv (id, peerIk, ekPub, otpPub) {
    var jobs = [impPrivDH(id.spk.priv), impPrivDH(id.ik.priv)]
    var mineOtp = null
    if (otpPub) {
      var want = b64(otpPub)
      for (var i = 0; i < id.otp.length; i++) if (id.otp[i].pub === want) { mineOtp = id.otp[i]; break }
    }
    if (mineOtp) jobs.push(impPrivDH(mineOtp.priv))
    return Promise.all(jobs).then(function (r) {
      var spkPriv = r[0], ikPriv = r[1], otpPriv = r[2] || null
      var d = [dh(spkPriv, peerIk), dh(ikPriv, ekPub), dh(spkPriv, ekPub)]
      if (otpPriv) d.push(dh(otpPriv, ekPub))
      return Promise.all(d).then(function (secrets) {
        return hkdf(cat.apply(null, secrets), null, 'mrx-x3dh-1', 32).then(function (root) {
          return { root: root, usedOtp: mineOtp ? mineOtp.pub : null }
        })
      })
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function kdfRoot (root, dhOut) {
    return hkdf(dhOut, root, 'mrx-ratchet-1', 64).then(function (out) {
      return { root: out.subarray(0, 32), chain: out.subarray(32) }
    })
  }
  function kdfChain (chain) {
    return hkdf(chain, null, 'mrx-chain-1', 64).then(function (out) {
      return { next: out.subarray(0, 32), msg: out.subarray(32) }
    })
  }

  var MAX_SKIP = 400
  var V = 1
  var T_MSG = 1
  var T_HELLO = 2

  function sessKey (me, chatId) { return 'sess:' + me + ':' + chatId }
  function loadSess (me, chatId) { return get('sess', sessKey(me, chatId)) }
  function saveSess (s) { return put('sess', sessKey(s.me, s.chatId), s) }
  function dropSess (me, chatId) { return del('sess', sessKey(me, chatId)) }

  function startAsInitiator (me, chatId, peerId, peer) {
    return identity(me).then(function (id) {
      return x3dhInit(id, peer).then(function (r) {
        return genDH().then(function (rk) {
          return dh(rk.privateKey, peer.spk).then(function (shared) {
            return kdfRoot(r.root, shared).then(function (kk) {
              return Promise.all([pubRaw(rk.publicKey), expPriv(rk.privateKey)]).then(function (p) {
                var s = {
                  me: me, chatId: chatId, peerId: peerId,
                  peerIk: b64(peer.ik), peerSk: b64(peer.sk), gen: peer.gen || 0,
                  root: b64(kk.root),
                  send: b64(kk.chain), recv: null,
                  dhPub: b64(p[0]), dhPriv: p[1], peerDh: b64(peer.spk),
                  ns: 0, nr: 0, pn: 0, skipped: {},
                  hello: {
                    ik: id.ik.pub, sk: id.sk.pub,
                    ek: b64(r.ekPub), otp: peer.otp ? b64(peer.otp) : null
                  },
                  at: Date.now()
                }
                return saveSess(s).then(function () { return s })
              })
            })
          })
        })
      })
    })
  }

  function startAsResponder (me, chatId, peerId, h) {
    return identity(me).then(function (id) {
      return x3dhRecv(id, h.ik, h.ek, h.otp).then(function (r) {
        return impPrivDH(id.spk.priv).then(function (spkPriv) {
          return dh(spkPriv, h.dhPub).then(function (shared) {
            return kdfRoot(r.root, shared).then(function (kk) {
              var s = {
                me: me, chatId: chatId, peerId: peerId,
                peerIk: b64(h.ik), peerSk: b64(h.sk), gen: 0,
                root: b64(kk.root),
                send: null, recv: b64(kk.chain),
                dhPub: id.spk.pub, dhPriv: id.spk.priv, peerDh: b64(h.dhPub),
                ns: 0, nr: 0, pn: 0, skipped: {},
                hello: null, usedOtp: r.usedOtp, at: Date.now()
              }
              return saveSess(s).then(function () { return s })
            })
          })
        })
      })
    })
  }

  function turnSend (s) {
    return genDH().then(function (rk) {
      return Promise.all([pubRaw(rk.publicKey), expPriv(rk.privateKey)]).then(function (p) {
        return dh(rk.privateKey, unb64(s.peerDh)).then(function (shared) {
          return kdfRoot(unb64(s.root), shared).then(function (kk) {
            s.pn = s.ns
            s.root = b64(kk.root)
            s.send = b64(kk.chain)
            s.dhPub = b64(p[0])
            s.dhPriv = p[1]
            s.ns = 0
            return s
          })
        })
      })
    })
  }

  function encrypt (s, plainBytes) {
    if (!s.peerDh) return Promise.reject(new Error('no-peer-key'))
    var pre = s.send ? Promise.resolve(s) : turnSend(s)
    return pre.then(function () { return encryptOn(s, plainBytes) })
  }

  function encryptOn (s, plainBytes) {
    return kdfChain(unb64(s.send)).then(function (kk) {
      s.send = b64(kk.next)
      var n = s.ns
      s.ns++
      var type = s.hello ? T_HELLO : T_MSG
      var head = [new Uint8Array([V, type])]
      if (s.hello) {
        head.push(unb64(s.hello.ik), unb64(s.hello.sk), unb64(s.hello.ek))
        head.push(new Uint8Array([s.hello.otp ? 1 : 0]))
        if (s.hello.otp) head.push(unb64(s.hello.otp))
      }
      head.push(unb64(s.dhPub), num32(s.pn), num32(n))
      var aad = cat.apply(null, head)
      return seal(kk.msg, plainBytes, aad).then(function (blob) {
        return saveSess(s).then(function () { return cat(aad, blob) })
      })
    })
  }

  function parse (bytes) {
    if (!bytes || bytes.length < 2 || bytes[0] !== V) throw new Error('bad-version')
    var t = bytes[1], at = 2, h = { type: t }
    if (t === T_HELLO) {
      if (bytes.length < 2 + RAW * 3 + 1) throw new Error('short-hello')
      h.ik = bytes.subarray(at, at + RAW); at += RAW
      h.sk = bytes.subarray(at, at + RAW); at += RAW
      h.ek = bytes.subarray(at, at + RAW); at += RAW
      var hasOtp = bytes[at]; at += 1
      if (hasOtp) { h.otp = bytes.subarray(at, at + RAW); at += RAW } else h.otp = null
    } else if (t !== T_MSG) throw new Error('bad-type')
    if (bytes.length < at + RAW + 8 + 28) throw new Error('short-msg')
    h.dhPub = bytes.subarray(at, at + RAW); at += RAW
    h.pn = read32(bytes, at); at += 4
    h.n = read32(bytes, at); at += 4
    h.aad = bytes.subarray(0, at)
    h.body = bytes.subarray(at)
    return h
  }

  function skipKey (dhPub, n) { return dhPub + ':' + n }

  function skipTo (s, upto) {
    if (!s.recv) return Promise.resolve()
    if (upto - s.nr > MAX_SKIP) return Promise.reject(new Error('too-many-skipped'))
    function step () {
      if (s.nr >= upto) return Promise.resolve()
      return kdfChain(unb64(s.recv)).then(function (kk) {
        s.skipped[skipKey(s.peerDh, s.nr)] = b64(kk.msg)
        s.recv = b64(kk.next)
        s.nr++
        prune(s)
        return step()
      })
    }
    return step()
  }

  function prune (s) {
    var ks = Object.keys(s.skipped)
    if (ks.length <= 900) return
    for (var i = 0; i < ks.length - 900; i++) delete s.skipped[ks[i]]
  }

  function turn (s, newPeerDh) {
    s.pn = s.ns
    return impPrivDH(s.dhPriv).then(function (priv) {
      return dh(priv, newPeerDh).then(function (shared) {
        return kdfRoot(unb64(s.root), shared).then(function (kk) {
          s.root = b64(kk.root)
          s.recv = b64(kk.chain)
          s.peerDh = b64(newPeerDh)
          s.nr = 0
          return genDH().then(function (rk) {
            return Promise.all([pubRaw(rk.publicKey), expPriv(rk.privateKey)]).then(function (p) {
              return dh(rk.privateKey, newPeerDh).then(function (sh2) {
                return kdfRoot(unb64(s.root), sh2).then(function (kk2) {
                  s.root = b64(kk2.root)
                  s.send = b64(kk2.chain)
                  s.dhPub = b64(p[0])
                  s.dhPriv = p[1]
                  s.ns = 0
                  s.hello = null
                  return s
                })
              })
            })
          })
        })
      })
    })
  }

  function decrypt (s, bytes) {
    var h
    try { h = parse(bytes) } catch (e) { return Promise.reject(e) }
    var dhB = b64(h.dhPub)
    if (dhB === s.dhPub) return Promise.reject(new Error('own-message'))
    var kept = s.skipped[skipKey(dhB, h.n)]
    if (kept) {
      return unseal(unb64(kept), h.body, h.aad).then(function (plain) {
        delete s.skipped[skipKey(dhB, h.n)]
        return saveSess(s).then(function () { return plain })
      })
    }
    var pre = Promise.resolve()
    if (dhB !== s.peerDh) {
      pre = skipTo(s, h.pn).then(function () { return turn(s, h.dhPub) })
    }
    return pre.then(function () {
      return skipTo(s, h.n)
    }).then(function () {
      if (!s.recv) throw new Error('no-recv-chain')
      return kdfChain(unb64(s.recv))
    }).then(function (kk) {
      return unseal(kk.msg, h.body, h.aad).then(function (plain) {
        s.recv = b64(kk.next)
        s.nr = h.n + 1
        s.hello = null
        return saveSess(s).then(function () { return plain })
      })
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  function senderKey (me, chatId) {
    return get('peer', 'sk:' + me + ':' + chatId).then(function (k) {
      if (k) return k
      var seed = u8(32)
      var k2 = { chain: b64(seed), n: 0, id: b64(u8(8)), at: Date.now() }
      return put('peer', 'sk:' + me + ':' + chatId, k2).then(function () { return k2 })
    })
  }
  function bumpSender (me, chatId, k) { return put('peer', 'sk:' + me + ':' + chatId, k) }
  function peerSender (me, chatId, from, id) { return get('peer', 'rk:' + me + ':' + chatId + ':' + from + ':' + id) }
  function putPeerSender (me, chatId, from, id, v) { return put('peer', 'rk:' + me + ':' + chatId + ':' + from + ':' + id, v) }

  function groupSeal (me, chatId, plainBytes) {
    return senderKey(me, chatId).then(function (k) {
      return kdfChain(unb64(k.chain)).then(function (kk) {
        var n = k.n
        k.chain = b64(kk.next); k.n++
        var idB = unb64(k.id)
        var aad = cat(new Uint8Array([V, 3]), idB, num32(n))
        return seal(kk.msg, plainBytes, aad).then(function (blob) {
          return bumpSender(me, chatId, k).then(function () { return cat(aad, blob) })
        })
      })
    })
  }

  function groupOpen (me, chatId, from, bytes) {
    if (!bytes || bytes.length < 2 + 8 + 4 + 28 || bytes[0] !== V || bytes[1] !== 3) return Promise.reject(new Error('bad-group-msg'))
    var idB = bytes.subarray(2, 10)
    var n = read32(bytes, 10)
    var aad = bytes.subarray(0, 14)
    var body = bytes.subarray(14)
    var id = b64(idB)
    return peerSender(me, chatId, from, id).then(function (st) {
      if (!st) throw new Error('no-sender-key')
      if (n - st.n > MAX_SKIP) throw new Error('too-many-skipped')
      function walk () {
        if (st.n > n) {
          var kept = st.skipped && st.skipped[n]
          if (!kept) throw new Error('sender-key-gone')
          return unseal(unb64(kept), body, aad).then(function (p) {
            delete st.skipped[n]
            return putPeerSender(me, chatId, from, id, st).then(function () { return p })
          })
        }
        return kdfChain(unb64(st.chain)).then(function (kk) {
          var cur = st.n
          st.chain = b64(kk.next); st.n++
          if (cur === n) {
            return unseal(kk.msg, body, aad).then(function (p) {
              return putPeerSender(me, chatId, from, id, st).then(function () { return p })
            })
          }
          st.skipped = st.skipped || {}
          st.skipped[cur] = b64(kk.msg)
          return walk()
        })
      }
      return walk()
    })
  }

  /*
   * ===================================================================
   *
   * ===================================================================
   */
  var fetcher = null
  function setFetcher (fn) { fetcher = fn }

  function peerBundle (peerId, chatId) {
    if (!fetcher) return Promise.reject(new Error('no-fetcher'))
    return Promise.resolve(fetcher([peerId], chatId)).then(function (map) {
      var raw = map && map[peerId]
      if (!raw || !raw.ik) throw new Error('no-keys')
      return verifyBundle(raw)
    })
  }

  var PRE = 'E2E1:'
  var GPRE = 'E2G1:'
  var KPRE = 'E2K1:'

  function isEnvelope (t) {
    var s = String(t || '')
    return s.indexOf(PRE) === 0 || s.indexOf(GPRE) === 0 || s.indexOf(KPRE) === 0
  }
  function kind (t) {
    var s = String(t || '')
    if (s.indexOf(PRE) === 0) return 'pair'
    if (s.indexOf(GPRE) === 0) return 'group'
    if (s.indexOf(KPRE) === 0) return 'keys'
    return null
  }

  function pairId (me, peerId) {
    var a = [String(me), String(peerId)].sort()
    return 'kx:' + a[0] + '|' + a[1]
  }

  function session (me, chatId, peerId) {
    return loadSess(me, chatId).then(function (s) {
      if (s) return s
      if (!peerId) return null
      return peerBundle(peerId, chatId).then(function (peer) {
        return startAsInitiator(me, chatId, peerId, peer)
      })
    })
  }

  function sealText (me, chatId, peerId, text) {
    return session(me, chatId, peerId).then(function (s) {
      if (!s) throw new Error('no-session')
      return encrypt(s, utf8(text)).then(function (bytes) { return PRE + b64(bytes) })
    })
  }

  function openText (me, chatId, peerId, env) {
    var bytes
    try { bytes = unb64(String(env).slice(PRE.length)) } catch (e) { return Promise.reject(new Error('bad-envelope')) }
    return loadSess(me, chatId).then(function (s) {
      if (s) return s
      var h = parse(bytes)
      if (h.type !== T_HELLO) throw new Error('no-session')
      return startAsResponder(me, chatId, peerId, h)
    }).then(function (s) {
      return decrypt(s, bytes).then(function (plain) { return unutf8(plain) })
    })
  }

  /* ---------- Groups ---------- */
  function sealGroup (me, chatId, text) {
    return groupSeal(me, chatId, utf8(text)).then(function (b) { return GPRE + b64(b) })
  }
  function openGroup (me, chatId, from, env) {
    return groupOpen(me, chatId, from, unb64(String(env).slice(GPRE.length)))
      .then(function (p) { return unutf8(p) })
  }

  function sealSenderKey (me, chatId, peerId) {
    return senderKey(me, chatId).then(function (k) {
      var payload = JSON.stringify({ chatId: chatId, id: k.id, chain: k.chain, n: k.n })
      return sealText(me, pairId(me, peerId), peerId, payload).then(function (env) {
        return KPRE + b64(utf8(JSON.stringify({ to: peerId, e: env })))
      })
    })
  }

  function openSenderKey (me, from, env) {
    var head
    try { head = JSON.parse(unutf8(unb64(String(env).slice(KPRE.length)))) } catch (e) { return Promise.reject(new Error('bad-keys-envelope')) }
    if (!head || head.to !== me) return Promise.resolve(null)
    return openText(me, pairId(me, from), from, head.e).then(function (json) {
      var k = JSON.parse(json)
      if (!k || !k.chatId || !k.id || !k.chain) throw new Error('bad-sender-key')
      return putPeerSender(me, k.chatId, from, k.id, { chain: k.chain, n: k.n || 0, skipped: {}, at: Date.now() })
        .then(function () { return k.chatId })
    })
  }

  function fileKey () { return b64(u8(32)) }
  function sealFile (keyB64, bytes) { return seal(unb64(keyB64), bytes, utf8('mrx-file-1')) }
  function openFile (keyB64, bytes) { return unseal(unb64(keyB64), bytes, utf8('mrx-file-1')) }

  function safetyOf (me, chatId) {
    return Promise.all([identity(me), loadSess(me, chatId)]).then(function (r) {
      var id = r[0], s = r[1]
      if (!s) return null
      return safety(id.ik.pub, id.sk.pub, unb64(s.peerIk), unb64(s.peerSk))
    })
  }
  function verified (me, chatId) { return get('peer', 'ok:' + me + ':' + chatId) }
  function setVerified (me, chatId, v) { return put('peer', 'ok:' + me + ':' + chatId, { v: !!v, at: Date.now() }) }

  function wipe (me) {
    ident = null
    return keysOf('sess').then(function (ks) {
      var jobs = ks.filter(function (k) { return String(k).indexOf('sess:' + me + ':') === 0 })
        .map(function (k) { return del('sess', k) })
      return Promise.all(jobs)
    }).then(function () {
      return keysOf('peer').then(function (ks) {
        var pre = String(me) + ':'
        return Promise.all(ks.filter(function (k) {
          var t = String(k)
          return (t.indexOf('sk:') === 0 || t.indexOf('rk:') === 0 || t.indexOf('ok:') === 0) &&
            t.slice(3).indexOf(pre) === 0
        }).map(function (k) { return del('peer', k) }))
      })
    }).then(function () { return del('self', identKey(me)) })
  }

  W.E2E = {
    ok: ok, setFetcher: setFetcher,
    identity: identity, bundle: bundle, verifyBundle: verifyBundle,
    session: session, dropSession: dropSess, pairId: pairId,
    sealText: sealText, openText: openText,
    sealGroup: sealGroup, openGroup: openGroup,
    sealSenderKey: sealSenderKey, openSenderKey: openSenderKey,
    fileKey: fileKey, sealFile: sealFile, openFile: openFile,
    safety: safetyOf, verified: verified, setVerified: setVerified,
    isEnvelope: isEnvelope, kind: kind, wipe: wipe,
    PRE: PRE, GPRE: GPRE, KPRE: KPRE,
    _low: { b64: b64, unb64: unb64, utf8: utf8, unutf8: unutf8, sha256: sha256, hkdf: hkdf, seal: seal, unseal: unseal, dh: dh, safetyRaw: safety, parse: parse }
  }
})(window, document)
