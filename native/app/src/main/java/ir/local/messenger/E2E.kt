package ir.local.messenger

import android.content.Context
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * End-to-end crypto for secret chats, wire-compatible with `public/e2e-core.js`.
 *
 * Same primitives as the web core so a phone and a browser can hold the two
 * ends of one session: ECDH P-256, ECDSA P-256 over SHA-256, HKDF-SHA256 and
 * AES-256-GCM, with base64url (no padding) on the wire. X3DH sets the root
 * key up, then a double ratchet walks it forward per message.
 *
 * Everything here is blocking; call it off the main thread.
 */
object E2E {

    private const val PREF = "mrx.e2e"
    const val PRE = "E2E1:"
    private const val RAW = 65          /* uncompressed P-256 point */
    private const val V = 1
    private const val T_MSG = 1
    private const val T_HELLO = 2
    private const val OTP_N = 50
    private const val MAX_SKIP = 400
    private const val PLAIN_CAP = 3000

    private val rnd = SecureRandom()
    private fun sp(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(PREF, Context.MODE_PRIVATE)

    /* ---------- bytes ---------- */

    /** base64url without padding, exactly what the web core puts on the wire. */
    fun b64(b: ByteArray): String =
        Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    fun unb64(s: String): ByteArray {
        var t = s.trim().replace('-', '+').replace('_', '/')
        while (t.length % 4 != 0) t += "="
        return Base64.decode(t, Base64.NO_WRAP)
    }

    private fun cat(vararg parts: ByteArray): ByteArray {
        var n = 0
        for (p in parts) n += p.size
        val out = ByteArray(n)
        var o = 0
        for (p in parts) { System.arraycopy(p, 0, out, o, p.size); o += p.size }
        return out
    }

    private fun rand(n: Int): ByteArray {
        val a = ByteArray(n)
        rnd.nextBytes(a)
        return a
    }

    private fun num32(n: Int) = byteArrayOf(
        (n ushr 24 and 255).toByte(), (n ushr 16 and 255).toByte(),
        (n ushr 8 and 255).toByte(), (n and 255).toByte()
    )

    private fun read32(b: ByteArray, at: Int): Int =
        ((b[at].toInt() and 255) shl 24) or ((b[at + 1].toInt() and 255) shl 16) or
            ((b[at + 2].toInt() and 255) shl 8) or (b[at + 3].toInt() and 255)

    private fun slice(b: ByteArray, from: Int, to: Int) = b.copyOfRange(from, to)

    /** Left-pads a positive BigInteger to a fixed width, dropping the sign byte. */
    private fun fixed(v: BigInteger, len: Int): ByteArray {
        var s = v.toByteArray()
        if (s.size > len) s = s.copyOfRange(s.size - len, s.size)
        if (s.size == len) return s
        val out = ByteArray(len)
        System.arraycopy(s, 0, out, len - s.size, s.size)
        return out
    }
    /* ---------- P-256 keys ---------- */

    private var curve: ECParameterSpec? = null

    private fun params(): ECParameterSpec {
        curve?.let { return it }
        val ap = AlgorithmParameters.getInstance("EC")
        ap.init(ECGenParameterSpec("secp256r1"))
        val p = ap.getParameterSpec(ECParameterSpec::class.java)
        curve = p
        return p
    }

    private fun genPair(): KeyPair {
        val g = KeyPairGenerator.getInstance("EC")
        g.initialize(ECGenParameterSpec("secp256r1"), rnd)
        return g.generateKeyPair()
    }

    /** `0x04 || X || Y`, the same 65 bytes WebCrypto exports as `raw`. */
    private fun pubRaw(k: PublicKey): ByteArray {
        val w = (k as ECPublicKey).w
        return cat(byteArrayOf(4), fixed(w.affineX, 32), fixed(w.affineY, 32))
    }

    private fun impPub(raw: ByteArray): PublicKey {
        if (raw.size != RAW || raw[0] != 4.toByte()) throw IllegalArgumentException("bad-point")
        val x = BigInteger(1, slice(raw, 1, 33))
        val y = BigInteger(1, slice(raw, 33, 65))
        return KeyFactory.getInstance("EC")
            .generatePublic(ECPublicKeySpec(ECPoint(x, y), params()))
    }

    /** Private scalar, 32 bytes. Only this side ever reads it, so the shape is ours. */
    private fun privRaw(k: PrivateKey): ByteArray = fixed((k as ECPrivateKey).s, 32)

    private fun impPriv(raw: ByteArray): PrivateKey =
        KeyFactory.getInstance("EC")
            .generatePrivate(ECPrivateKeySpec(BigInteger(1, raw), params()))

    /** ECDH shared secret = the X coordinate, matching `deriveBits(..., 256)`. */
    private fun dh(priv: PrivateKey, peerPub: ByteArray): ByteArray {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(priv)
        ka.doPhase(impPub(peerPub), true)
        return ka.generateSecret()
    }

    private fun dhB(privB64: String, peerPubB64: String) =
        dh(impPriv(unb64(privB64)), unb64(peerPubB64))
    /* ---------- HKDF-SHA256 ---------- */

    private fun hmac(key: ByteArray, data: ByteArray): ByteArray {
        val m = Mac.getInstance("HmacSHA256")
        m.init(SecretKeySpec(if (key.isEmpty()) ByteArray(32) else key, "HmacSHA256"))
        return m.doFinal(data)
    }

    /** `salt == null` means 32 zero bytes, the WebCrypto default the web core relies on. */
    private fun hkdf(ikm: ByteArray, salt: ByteArray?, info: String, len: Int): ByteArray {
        val prk = hmac(salt ?: ByteArray(32), ikm)
        val inf = info.toByteArray(Charsets.UTF_8)
        val out = ByteArray(len)
        var prev = ByteArray(0)
        var done = 0
        var c = 1
        while (done < len) {
            prev = hmac(prk, cat(prev, inf, byteArrayOf(c.toByte())))
            val take = minOf(prev.size, len - done)
            System.arraycopy(prev, 0, out, done, take)
            done += take
            c++
        }
        return out
    }

    private fun sha256(b: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(b)

    /* ---------- AES-256-GCM: iv || ciphertext || tag ---------- */

    private fun seal(key: ByteArray, plain: ByteArray, aad: ByteArray): ByteArray {
        val iv = rand(12)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
        c.updateAAD(aad)
        return cat(iv, c.doFinal(plain))
    }

    private fun unseal(key: ByteArray, blob: ByteArray, aad: ByteArray): ByteArray {
        if (blob.size < 13) throw IllegalArgumentException("short-blob")
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(
            Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"),
            GCMParameterSpec(128, slice(blob, 0, 12))
        )
        c.updateAAD(aad)
        return c.doFinal(blob, 12, blob.size - 12)
    }
    /* ---------- ECDSA: the JVM speaks DER, WebCrypto speaks r||s ---------- */

    private fun derOf(raw: ByteArray): ByteArray {
        val r = BigInteger(1, slice(raw, 0, 32))
        val s = BigInteger(1, slice(raw, 32, 64))
        val rb = r.toByteArray()
        val sb = s.toByteArray()
        val body = cat(byteArrayOf(2, rb.size.toByte()), rb, byteArrayOf(2, sb.size.toByte()), sb)
        return cat(byteArrayOf(0x30, body.size.toByte()), body)
    }

    private fun rawOf(der: ByteArray): ByteArray {
        var at = 2
        if (der.size < 8 || der[0] != 0x30.toByte()) throw IllegalArgumentException("bad-der")
        if (der[at] != 2.toByte()) throw IllegalArgumentException("bad-der-r")
        val rl = der[at + 1].toInt() and 255
        val r = BigInteger(1, slice(der, at + 2, at + 2 + rl))
        at += 2 + rl
        if (der[at] != 2.toByte()) throw IllegalArgumentException("bad-der-s")
        val sl = der[at + 1].toInt() and 255
        val s = BigInteger(1, slice(der, at + 2, at + 2 + sl))
        return cat(fixed(r, 32), fixed(s, 32))
    }

    private fun signRaw(priv: PrivateKey, data: ByteArray): ByteArray {
        val sg = Signature.getInstance("SHA256withECDSA")
        sg.initSign(priv)
        sg.update(data)
        return rawOf(sg.sign())
    }

    private fun verifyRaw(pub: ByteArray, sig: ByteArray, data: ByteArray): Boolean = try {
        val sg = Signature.getInstance("SHA256withECDSA")
        sg.initVerify(impPub(pub))
        sg.update(data)
        sg.verify(derOf(sig))
    } catch (e: Throwable) { false }
    /* ---------- identity ---------- */

    private fun identKey(me: String) = "ident:$me"

    /**
     * The long-lived identity: IK (ECDH), SK (ECDSA) and a rotating signed
     * prekey plus a pile of one-time prekeys. Generated once, then kept.
     */
    fun identity(ctx: Context, me: String): JSONObject {
        val p = sp(ctx)
        val saved = p.getString(identKey(me), null)
        if (saved != null) {
            try {
                val o = JSONObject(saved)
                if (o.has("ik") && o.has("sk") && o.has("spk")) return o
            } catch (e: Throwable) { /* regenerate below */ }
        }
        val ik = genPair()
        val sk = genPair()
        val spk = genPair()
        val otp = JSONArray()
        for (i in 0 until OTP_N) {
            val o = genPair()
            otp.put(
                JSONObject()
                    .put("pub", b64(pubRaw(o.public)))
                    .put("priv", b64(privRaw(o.private)))
            )
        }
        val spkPub = pubRaw(spk.public)
        val id = JSONObject()
            .put("me", me)
            .put("ik", JSONObject().put("pub", b64(pubRaw(ik.public))).put("priv", b64(privRaw(ik.private))))
            .put("sk", JSONObject().put("pub", b64(pubRaw(sk.public))).put("priv", b64(privRaw(sk.private))))
            .put(
                "spk",
                JSONObject()
                    .put("pub", b64(spkPub))
                    .put("priv", b64(privRaw(spk.private)))
                    .put("sig", b64(signRaw(sk.private, spkPub)))
            )
            .put("otp", otp)
            .put("at", System.currentTimeMillis())
        p.edit().putString(identKey(me), id.toString()).apply()
        return id
    }

    /** The public half, in the shape `POST /api/keys` expects. */
    fun bundle(ctx: Context, me: String): JSONObject {
        val id = identity(ctx, me)
        val ik = id.getJSONObject("ik").getString("pub")
        val sk = id.getJSONObject("sk").getString("pub")
        val spk = id.getJSONObject("spk")
        val otp = JSONArray()
        val list = id.optJSONArray("otp") ?: JSONArray()
        for (i in 0 until list.length()) otp.put(list.getJSONObject(i).getString("pub"))
        return JSONObject()
            .put("ik", b64(cat(unb64(ik), unb64(sk))))
            .put("spk", spk.getString("pub"))
            .put("sig", spk.getString("sig"))
            .put("otp", otp)
    }
    /**
     * Uploads our bundle when the directory has none for us, or when the peer
     * pool of one-time prekeys is running dry. Cheap enough to call on every
     * launch: it is one GET when nothing needs doing.
     */
    fun publish(ctx: Context, force: Boolean = false): Boolean {
        val me = Store.userId ?: return false
        if (me.isBlank()) return false
        return try {
            val r = Api.call("keys?ids=" + java.net.URLEncoder.encode(me, "UTF-8"))
            val mine = r.optBoolean("mine", false)
            val left = r.optInt("otpLeft", 0)
            if (!force && mine && left >= 20) return false
            Api.call("keys", bundle(ctx, me))
            true
        } catch (e: Throwable) { false }
    }

    /** Peer bundle with the signed prekey checked against their signing key. */
    private fun peerBundle(peerId: String, chatId: String? = null): JSONObject {
        val r = Api.call("keys?ids=" + java.net.URLEncoder.encode(peerId, "UTF-8") + (if(chatId.isNullOrBlank()) "" else "&chatId="+java.net.URLEncoder.encode(chatId,"UTF-8")))
        val k = r.optJSONObject("keys")?.optJSONObject(peerId)
            ?: throw IllegalStateException("no-keys")
        val both = unb64(k.optString("ik", ""))
        if (both.size != RAW * 2) throw IllegalStateException("bad-ik-len")
        val ik = slice(both, 0, RAW)
        val sk = slice(both, RAW, RAW * 2)
        val spk = unb64(k.optString("spk", ""))
        val sig = unb64(k.optString("sig", ""))
        if (spk.size != RAW) throw IllegalStateException("bad-spk")
        if (!verifyRaw(sk, sig, spk)) throw IllegalStateException("bad-sig")
        val otp = k.optString("otp", "")
        return JSONObject()
            .put("ik", b64(ik))
            .put("sk", b64(sk))
            .put("spk", b64(spk))
            .put("otp", if (otp.isBlank()) JSONObject.NULL else otp)
            .put("gen", k.optInt("gen", 0))
    }

    /** True when the peer already has a bundle, so a session can be armed now. */
    fun peerReady(peerId: String): Boolean = try {
        peerBundle(peerId); true
    } catch (e: Throwable) { false }
    /* ---------- sessions ---------- */

    private fun sessKey(me: String, chatId: String) = "sess:$me:$chatId"

    private fun loadSess(ctx: Context, me: String, chatId: String): JSONObject? {
        val raw = sp(ctx).getString(sessKey(me, chatId), null) ?: return null
        return try { JSONObject(raw) } catch (e: Throwable) { null }
    }

    private fun saveSess(ctx: Context, s: JSONObject) {
        sp(ctx).edit()
            .putString(sessKey(s.getString("me"), s.getString("chatId")), s.toString())
            .apply()
    }

    fun dropSess(ctx: Context, me: String, chatId: String) {
        val p=sp(ctx);val groupKey="pc:"+Store.lockIdentity+":"+chatId
        val editor=p.edit().remove(sessKey(me,chatId)).remove(groupKey)
        for(key in p.getStringSet(groupKey,emptySet())?:emptySet())editor.remove(key)
        editor.apply()
    }

    /** JSON has no real null for us: blank means "no chain yet". */
    private fun nz(o: JSONObject, k: String): String? {
        val v = o.optString(k, "")
        return if (v.isBlank() || v == "null") null else v
    }

    private class Kk(val root: ByteArray, val chain: ByteArray)

    private fun kdfRoot(root: ByteArray, dhOut: ByteArray): Kk {
        val out = hkdf(dhOut, root, "mrx-ratchet-1", 64)
        return Kk(slice(out, 0, 32), slice(out, 32, 64))
    }

    private fun kdfChain(chain: ByteArray): Kk {
        val out = hkdf(chain, null, "mrx-chain-1", 64)
        return Kk(slice(out, 0, 32), slice(out, 32, 64))
    }
    /* ---------- X3DH ----------
       Initiator: DH1 = IK_A*SPK_B, DH2 = EK_A*IK_B, DH3 = EK_A*SPK_B,
       DH4 = EK_A*OPK_B when a one-time prekey came with the bundle. */

    private fun startAsInitiator(
        ctx: Context, me: String, chatId: String, peerId: String, peer: JSONObject
    ): JSONObject {
        val id = identity(ctx, me)
        val ikPriv = impPriv(unb64(id.getJSONObject("ik").getString("priv")))
        val ek = genPair()
        val peerIk = unb64(peer.getString("ik"))
        val peerSpk = unb64(peer.getString("spk"))
        val otpRaw = peer.optString("otp", "")
        val hasOtp = otpRaw.isNotBlank() && otpRaw != "null"
        var ikm = cat(dh(ikPriv, peerSpk), dh(ek.private, peerIk), dh(ek.private, peerSpk))
        if (hasOtp) ikm = cat(ikm, dh(ek.private, unb64(otpRaw)))
        val root0 = hkdf(ikm, null, "mrx-x3dh-1", 32)

        val rk = genPair()
        val kk = kdfRoot(root0, dh(rk.private, peerSpk))
        val s = JSONObject()
            .put("me", me).put("chatId", chatId).put("peerId", peerId)
            .put("peerIk", peer.getString("ik")).put("peerSk", peer.getString("sk"))
            .put("gen", peer.optInt("gen", 0))
            .put("root", b64(kk.root))
            .put("send", b64(kk.chain)).put("recv", "")
            .put("dhPub", b64(pubRaw(rk.public))).put("dhPriv", b64(privRaw(rk.private)))
            .put("peerDh", peer.getString("spk"))
            .put("ns", 0).put("nr", 0).put("pn", 0).put("skipped", JSONObject())
            .put(
                "hello",
                JSONObject()
                    .put("ik", id.getJSONObject("ik").getString("pub"))
                    .put("sk", id.getJSONObject("sk").getString("pub"))
                    .put("ek", b64(pubRaw(ek.public)))
                    .put("otp", if (hasOtp) otpRaw else "")
            )
            .put("at", System.currentTimeMillis())
        saveSess(ctx, s)
        return s
    }
    /* Responder: the mirror image, using our signed prekey and, when the
       initiator claimed one, the matching one-time prekey. */
    private fun startAsResponder(
        ctx: Context, me: String, chatId: String, peerId: String, h: Hdr
    ): JSONObject {
        val id = identity(ctx, me)
        val spk = id.getJSONObject("spk")
        val spkPriv = impPriv(unb64(spk.getString("priv")))
        val ikPriv = impPriv(unb64(id.getJSONObject("ik").getString("priv")))
        val ik = h.ik ?: throw IllegalStateException("no-hello")
        val ek = h.ek ?: throw IllegalStateException("no-hello")

        var otpPriv: PrivateKey? = null
        var usedOtp = ""
        if (h.otp != null) {
            val want = b64(h.otp)
            val list = id.optJSONArray("otp") ?: JSONArray()
            for (i in 0 until list.length()) {
                val o = list.getJSONObject(i)
                if (o.getString("pub") == want) {
                    otpPriv = impPriv(unb64(o.getString("priv")))
                    usedOtp = want
                    break
                }
            }
        }
        var ikm = cat(dh(spkPriv, ik), dh(ikPriv, ek), dh(spkPriv, ek))
        if (otpPriv != null) ikm = cat(ikm, dh(otpPriv, ek))
        val root0 = hkdf(ikm, null, "mrx-x3dh-1", 32)
        val kk = kdfRoot(root0, dh(spkPriv, h.dhPub))
        val s = JSONObject()
            .put("me", me).put("chatId", chatId).put("peerId", peerId)
            .put("peerIk", b64(ik)).put("peerSk", b64(h.sk ?: ByteArray(0)))
            .put("gen", 0)
            .put("root", b64(kk.root))
            .put("send", "").put("recv", b64(kk.chain))
            .put("dhPub", spk.getString("pub")).put("dhPriv", spk.getString("priv"))
            .put("peerDh", b64(h.dhPub))
            .put("ns", 0).put("nr", 0).put("pn", 0).put("skipped", JSONObject())
            .put("hello", JSONObject.NULL).put("usedOtp", usedOtp)
            .put("at", System.currentTimeMillis())
        saveSess(ctx, s)
        return s
    }
    /* ---------- envelope header ---------- */

    private class Hdr(
        val type: Int, val ik: ByteArray?, val sk: ByteArray?, val ek: ByteArray?,
        val otp: ByteArray?, val dhPub: ByteArray, val pn: Int, val n: Int,
        val aad: ByteArray, val body: ByteArray
    )

    private fun parse(b: ByteArray): Hdr {
        if (b.size < 2 || b[0].toInt() != V) throw IllegalArgumentException("bad-version")
        val t = b[1].toInt()
        var at = 2
        var ik: ByteArray? = null
        var sk: ByteArray? = null
        var ek: ByteArray? = null
        var otp: ByteArray? = null
        if (t == T_HELLO) {
            if (b.size < 2 + RAW * 3 + 1) throw IllegalArgumentException("short-hello")
            ik = slice(b, at, at + RAW); at += RAW
            sk = slice(b, at, at + RAW); at += RAW
            ek = slice(b, at, at + RAW); at += RAW
            val has = b[at].toInt() != 0
            at += 1
            if (has) { otp = slice(b, at, at + RAW); at += RAW }
        } else if (t != T_MSG) throw IllegalArgumentException("bad-type")
        if (b.size < at + RAW + 8 + 28) throw IllegalArgumentException("short-msg")
        val dhPub = slice(b, at, at + RAW); at += RAW
        val pn = read32(b, at); at += 4
        val n = read32(b, at); at += 4
        return Hdr(t, ik, sk, ek, otp, dhPub, pn, n, slice(b, 0, at), slice(b, at, b.size))
    }
    /* ---------- double ratchet ---------- */

    /** First send on a responder session: a fresh DH step opens a send chain. */
    private fun turnSend(s: JSONObject) {
        val rk = genPair()
        val kk = kdfRoot(unb64(s.getString("root")), dh(rk.private, unb64(s.getString("peerDh"))))
        s.put("pn", s.optInt("ns", 0))
        s.put("root", b64(kk.root))
        s.put("send", b64(kk.chain))
        s.put("dhPub", b64(pubRaw(rk.public)))
        s.put("dhPriv", b64(privRaw(rk.private)))
        s.put("ns", 0)
    }

    private fun encryptOn(ctx: Context, s: JSONObject, plain: ByteArray): ByteArray {
        val kk = kdfChain(unb64(s.getString("send")))
        s.put("send", b64(kk.root))            /* chain steps forward */
        val n = s.optInt("ns", 0)
        s.put("ns", n + 1)
        val hello = s.optJSONObject("hello")
        var head = byteArrayOf(V.toByte(), (if (hello != null) T_HELLO else T_MSG).toByte())
        if (hello != null) {
            val otp = hello.optString("otp", "")
            val has = otp.isNotBlank() && otp != "null"
            head = cat(
                head, unb64(hello.getString("ik")), unb64(hello.getString("sk")),
                unb64(hello.getString("ek")), byteArrayOf(if (has) 1 else 0)
            )
            if (has) head = cat(head, unb64(otp))
        }
        val aad = cat(
            head, unb64(s.getString("dhPub")),
            num32(s.optInt("pn", 0)), num32(n)
        )
        val blob = seal(kk.chain, plain, aad)
        saveSess(ctx, s)
        return cat(aad, blob)
    }

    private fun skipName(dhPub: String, n: Int) = "$dhPub:$n"

    /** Stores message keys for anything that arrived out of order. */
    private fun skipTo(s: JSONObject, upto: Int) {
        val recv = nz(s, "recv") ?: return
        if (upto - s.optInt("nr", 0) > MAX_SKIP) throw IllegalStateException("too-many-skipped")
        var chain = unb64(recv)
        val skipped = s.optJSONObject("skipped") ?: JSONObject()
        var nr = s.optInt("nr", 0)
        val peerDh = s.getString("peerDh")
        while (nr < upto) {
            val kk = kdfChain(chain)
            skipped.put(skipName(peerDh, nr), b64(kk.chain))
            chain = kk.root
            nr++
        }
        val names = skipped.keys()
        val all = ArrayList<String>()
        while (names.hasNext()) all.add(names.next())
        if (all.size > 900) for (i in 0 until all.size - 900) skipped.remove(all[i])
        s.put("recv", b64(chain))
        s.put("nr", nr)
        s.put("skipped", skipped)
    }
    /** A new DH public from the peer: adopt their chain, then open a fresh ours. */
    private fun turn(s: JSONObject, newPeerDh: ByteArray) {
        s.put("pn", s.optInt("ns", 0))
        val priv = impPriv(unb64(s.getString("dhPriv")))
        val kk = kdfRoot(unb64(s.getString("root")), dh(priv, newPeerDh))
        s.put("root", b64(kk.root))
        s.put("recv", b64(kk.chain))
        s.put("peerDh", b64(newPeerDh))
        s.put("nr", 0)
        val rk = genPair()
        val kk2 = kdfRoot(unb64(s.getString("root")), dh(rk.private, newPeerDh))
        s.put("root", b64(kk2.root))
        s.put("send", b64(kk2.chain))
        s.put("dhPub", b64(pubRaw(rk.public)))
        s.put("dhPriv", b64(privRaw(rk.private)))
        s.put("ns", 0)
        s.put("hello", JSONObject.NULL)
    }

    private fun decryptBytes(ctx: Context, s: JSONObject, bytes: ByteArray): ByteArray {
        val h = parse(bytes)
        val dhB = b64(h.dhPub)
        if (dhB == s.optString("dhPub", "")) throw IllegalStateException("own-message")
        val skipped = s.optJSONObject("skipped") ?: JSONObject()
        val kept = skipped.optString(skipName(dhB, h.n), "")
        if (kept.isNotBlank()) {
            val plain = unseal(unb64(kept), h.body, h.aad)
            skipped.remove(skipName(dhB, h.n))
            s.put("skipped", skipped)
            saveSess(ctx, s)
            return plain
        }
        if (dhB != s.optString("peerDh", "")) {
            skipTo(s, h.pn)
            turn(s, h.dhPub)
        }
        skipTo(s, h.n)
        val recv = nz(s, "recv") ?: throw IllegalStateException("no-recv-chain")
        val kk = kdfChain(unb64(recv))
        val plain = unseal(kk.chain, h.body, h.aad)
        s.put("recv", b64(kk.root))
        s.put("nr", h.n + 1)
        s.put("hello", JSONObject.NULL)
        saveSess(ctx, s)
        return plain
    }
    /* ---------- plaintext cache ----------
       A ratchet key is spent once, so a decrypted message has to be kept or it
       becomes unreadable on the next redraw. Same trick as the web client. */

    private fun plainKey(env: String) = "p:" + b64(slice(sha256(env.toByteArray(Charsets.UTF_8)), 0, 16))

    fun forgetPlain(ctx:Context,env:String){sp(ctx).edit().remove(plainKey(env)).apply()}

    private fun cached(ctx: Context, env: String): String? = sp(ctx).getString(plainKey(env), null)

    private fun putPlain(ctx: Context, env: String, text: String, chatId:String) {
        val p = sp(ctx)
        val k = plainKey(env)
        val idx = (p.getString("idx", "") ?: "")
        val groupKey="pc:"+Store.lockIdentity+":"+chatId
        val group=HashSet(p.getStringSet(groupKey,emptySet())?:emptySet());group.add(k)
        val e = p.edit().putString(k, text).putStringSet(groupKey,group)
        if (idx.split('|').size > PLAIN_CAP) {
            val keep = idx.split('|').drop(PLAIN_CAP / 3)
            for (old in idx.split('|').take(PLAIN_CAP / 3)) if (old.isNotBlank()) e.remove(old)
            e.putString("idx", keep.joinToString("|") + "|" + k)
        } else {
            e.putString("idx", if (idx.isBlank()) k else "$idx|$k")
        }
        e.apply()
    }

    /* ---------- public API ---------- */

    /** True for a pairwise envelope, the only kind this build can open. */
    fun isPair(t: CharSequence?): Boolean = (t?.toString() ?: "").startsWith(PRE)

    /** Encrypts one outgoing message, arming the session on first use. */
    @Synchronized fun sealText(ctx: Context, chatId: String, peerId: String, text: String): String {
        val me = Store.userId ?: throw IllegalStateException("no-me")
        val s = loadSess(ctx, me, chatId)
            ?: startAsInitiator(ctx, me, chatId, peerId, peerBundle(peerId,chatId))
        if (nz(s, "send") == null) turnSend(s)
        val env = PRE + b64(encryptOn(ctx, s, text.toByteArray(Charsets.UTF_8)))
        putPlain(ctx, env, text,chatId)
        return env
    }

    /** Decrypts one envelope, becoming the responder when this is the first. */
    @Synchronized fun openText(ctx: Context, chatId: String, peerId: String, env: String): String {
        val me = Store.userId ?: throw IllegalStateException("no-me")
        val bytes = unb64(env.substring(PRE.length))
        var s = loadSess(ctx, me, chatId)
        if (s == null) {
            val h = parse(bytes)
            if (h.type != T_HELLO) throw IllegalStateException("no-session")
            s = startAsResponder(ctx, me, chatId, peerId, h)
        }
        return String(decryptBytes(ctx, s, bytes), Charsets.UTF_8)
    }

    /**
     * Envelope in, readable text out - cached, never throwing and never
     * touching the network, so the message list can call it while binding.
     * Anything we cannot open is handed back untouched for the lock line.
     */
    @Synchronized fun reveal(ctx: Context, chatId: String, peerId: String, from: String, text: String): String {
        if (!isPair(text)) return text
        val me = Store.userId ?: return text
        cached(ctx, text)?.let { return it }
        val who = if (from.isBlank() || from == me) peerId else from
        if (who.isBlank()) return text
        return try {
            val t = openText(ctx, chatId, who, text)
            putPlain(ctx, text, t,chatId)
            t
        } catch (e: Throwable) { text }
    }
}
