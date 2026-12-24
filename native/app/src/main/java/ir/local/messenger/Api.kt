package ir.local.messenger

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object Api {

    class ApiError(val status: Int, message: String, val payload: JSONObject? = null) : Exception(message)

    private fun base(): String {
        var s = Store.server.trimEnd('/')
        if (!s.startsWith("http")) s = "http://$s"
        return s
    }

    private fun urlOf(path: String) = URL(base() + "/api/" + path.trimStart('/'))

    fun call(
        path: String,
        body: JSONObject? = null,
        method: String? = null,
        timeoutMs: Int = 20000
    ): JSONObject {
        val owner = Store.lockIdentity
        val auth = Store.token
        val device = Store.deviceId
        val wireBody = SecretMedia14024.prepare(path, body)
        check(owner == Store.lockIdentity) { "Account changed" }
        val conn = urlOf(path).openConnection() as HttpURLConnection
        conn.requestMethod = method ?: if (body != null) "POST" else "GET"
        conn.connectTimeout = 10000
        conn.readTimeout = timeoutMs
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        conn.setRequestProperty("Accept", "application/json")
        auth?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        conn.setRequestProperty("X-Device-Id", device)
        conn.useCaches = false

        if (wireBody != null) {
            conn.doOutput = true
            NetworkMeter.output(Store.app, conn.outputStream, "api").use { out ->
                out.write(wireBody.toString().toByteArray(Charsets.UTF_8));out.flush()
            }
        }

        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
        val raw = BufferedReader(InputStreamReader(NetworkMeter.input(Store.app,stream,"api"), Charsets.UTF_8)).use { it.readText() }
        conn.disconnect()

        check(owner == Store.lockIdentity) { "Account changed" }
        val json = try {
            if (raw.isBlank()) JSONObject() else JSONObject(raw)
        } catch (e: Exception) {
            throw ApiError(code, Store.str(R.string.bad_server_reply))
        }

        if (code !in 200..299) {
            throw ApiError(code, Errs.tr(json.optString("error", Store.str(R.string.server_error_code, code))), json)
        }
        if (json.optBoolean("unsupported", false) || (json.has("ok") && !json.optBoolean("ok", true))) {
            throw ApiError(code, Errs.tr(json.optString("error", Store.str(R.string.final_failed))), json)
        }
        return json
    }


    /* v14.0.89: what this server offers (translate, link previews, ...),
       read from /api/config and kept for ten minutes */
    @Volatile private var featureCache: Set<String>? = null
    @Volatile private var featureAt = 0L

    fun features(): Set<String> {
        val c = featureCache
        val now = System.currentTimeMillis()
        if (c != null && now - featureAt < 600_000L) return c
        return try {
            val j = call("config", null, null, 8000)
            val out = HashSet<String>()
            val a = j.optJSONArray("features")
            if (a != null) for (i in 0 until a.length()) out.add(a.optString(i))
            if (j.optBoolean("translate", false)) out.add("translate")
            if (j.optBoolean("linkPreviews", false)) out.add("link-previews")
            featureCache = out
            featureAt = now
            out
        } catch (e: Throwable) {
            c ?: emptySet()
        }
    }

    fun knownFeatures(): Set<String> = featureCache ?: emptySet()

    /** POST /api/translate { text, to } -> { text, from, to } */
    fun translate(text: String, to: String): JSONObject =
        call("translate", JSONObject().put("text", text.take(5000)).put("to", to), null, 25000)

    fun login(username: String, password: String, twoStep: String? = null): JSONObject =
        call("login", JSONObject().apply {
            put("username", username)
            put("password", password)
            if (!twoStep.isNullOrBlank()) put("twoStep", twoStep)
        })

    fun register(
        name: String,
        username: String,
        password: String,
        phone: String = "",
        phoneCountry: String = ""
    ): JSONObject =
        call("register", JSONObject().apply {
            put("name", name)
            put("username", username)
            put("password", password)
            if (phone.isNotBlank()) {
                put("phone", phone)
                if (phoneCountry.isNotBlank()) put("phoneCountry", phoneCountry)
            }
        })

    fun setPhone(phone: String, phoneCountry: String = ""): JSONObject =
        call("profile", JSONObject().apply {
            put("phone", phone)
            if (phoneCountry.isNotBlank()) put("phoneCountry", phoneCountry)
        })

    fun setPhoneDiscoverable(on: Boolean): JSONObject =
        call("privacy", JSONObject().apply { put("phoneDiscoverable", on) })

    fun matchContacts(hashes: List<String>): JSONArray =
        call("contacts/match", JSONObject().apply {
            put("hashes", org.json.JSONArray(hashes))
        }).optJSONArray("users") ?: JSONArray()

    fun me(): JSONObject = call("me")

    /* Permanent account removal. The password is re-checked by the server, and
       the account is turned into a tombstone ("Deleted Account" with the ghost
       picture) rather than being erased from other people's conversations. */
    fun deleteAccount(password: String, wipeMessages: Boolean): JSONObject =
        call("account/delete", JSONObject().apply {
            put("password", password)
            put("wipeMessages", wipeMessages)
        }, null, 45000)

    // ---------- Chats ----------

    fun sync(): JSONObject = call("sync", null, "GET", 30000)

    fun chats(): JSONArray = call("chats", null, "GET", 30000).optJSONArray("chats") ?: JSONArray()

    fun messages(chatId: String, limit: Int = 60, beforeSeq: Int? = null): JSONObject {
        val sb = StringBuilder("messages?chatId=")
        sb.append(URLEncoder.encode(chatId, "UTF-8"))
        sb.append("&limit=").append(limit)
        if (beforeSeq != null) sb.append("&beforeSeq=").append(beforeSeq)
        return call(sb.toString())
    }

    fun send(
        chatId: String,
        text: String,
        replyTo: Int? = null,
        storyReply: JSONObject? = null,
        wallpaperOffer: JSONObject? = null,
        effect: JSONObject? = null,
        tempId: String? = null
    ): JSONObject =
        call("messages", JSONObject().apply {
            put("chatId", chatId)
            put("text", text)
            if (replyTo != null) put("replyTo", replyTo)
            if (storyReply != null) put("storyReply", storyReply)
            if (wallpaperOffer != null) put("wallpaperOffer", wallpaperOffer)
            if (effect != null) put("effect", effect)
            if (!tempId.isNullOrBlank()) {
                put("tempId", tempId)
                put("clientId", tempId)
            }
        })

    // ---------- Scheduled messages ----------
    /* A scheduled message is an ordinary send carrying a future timestamp: the
       server holds it and dispatches it when due, so the queue can be listed,
       sent early or cancelled afterwards. */

    fun sendScheduled(
        chatId: String,
        text: String,
        at: Long,
        replyTo: Int? = null,
        effect: JSONObject? = null
    ): JSONObject {
        val result = call("messages", JSONObject().apply {
            put("chatId", chatId); put("text", text); put("scheduleAt", at)
            if (replyTo != null) put("replyTo", replyTo)
            if (effect != null) put("effect", effect)
        })
        if (!result.optBoolean("scheduled", false)) throw ApiError(502, Store.str(R.string.final_schedule_failed))
        return result
    }

    fun scheduledEdit(chatId: String, id: String, at: Long): JSONObject =
        call("scheduled", JSONObject().put("chatId", chatId).put("id", id).put("at", at))

    fun openTimedMedia(chatId: String, seq: Int): JSONObject =
        call("messages/open", JSONObject().put("chatId", chatId).put("seq", seq))

    fun burnMedia(chatId: String, seq: Int): JSONObject =
        call("messages/burn", JSONObject().put("chatId", chatId).put("seq", seq))

    fun scheduled(chatId: String): JSONArray {
        val r = call("scheduled?chatId=" + URLEncoder.encode(chatId, "UTF-8"), null, "GET")
        return r.optJSONArray("items") ?: r.optJSONArray("scheduled") ?: JSONArray()
    }

    fun scheduledSendNow(chatId: String, id: String): JSONObject =
        call("scheduled", JSONObject().apply {
            put("chatId", chatId)
            put("id", id)
            put("sendNow", true)
        })

    fun scheduledCancel(chatId: String, id: String): JSONObject =
        call("scheduled", JSONObject().apply {
            put("chatId", chatId)
            put("id", id)
        })

    fun read(chatId: String, maxSeq: Int): JSONObject =
        call("read", JSONObject().apply {
            put("chatId", chatId)
            put("maxSeq", maxSeq)
        })

    fun typing(chatId: String, kind: String = "typing", emoji: String? = null): JSONObject =
        call("typing", JSONObject().apply {
            put("chatId", chatId)
            if (kind != "typing") put("kind", kind)
            if (!emoji.isNullOrBlank()) put("emoji", emoji)
        })


    fun updates(pts: Long, timeoutSec: Int = 25): JSONObject =
        call("updates?pts=$pts&timeout=${timeoutSec * 1000}", null, "GET", (timeoutSec + 15) * 1000)

    // ---------- Media ----------

    fun upload(
        bytes: ByteArray,
        name: String,
        onProgress: ((Int) -> Unit)? = null
    ): JSONObject {
        val uploadOwner=Store.lockIdentity;val uploadBase=base();val uploadToken=Store.token;val uploadDevice=Store.deviceId
        val safe = URLEncoder.encode(name, "UTF-8")
        val conn = URL(uploadBase + "/api/upload?name=" + safe).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 10000
        conn.readTimeout = 120000
        conn.doOutput = true
        conn.useCaches = false
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        uploadToken?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }
        conn.setRequestProperty("X-Device-Id", uploadDevice)
        conn.setFixedLengthStreamingMode(bytes.size)

        val out = NetworkMeter.output(Store.app,conn.outputStream,"upload")
        val chunk = 64 * 1024
        var sent = 0
        while (sent < bytes.size) {
            val n = if (bytes.size - sent < chunk) bytes.size - sent else chunk
            out.write(bytes, sent, n)
            sent += n
            onProgress?.invoke((sent * 100L / bytes.size).toInt())
        }
        out.flush()
        out.close()

        val result=finishUpload(conn)
        check(Store.lockIdentity==uploadOwner&&Store.token==uploadToken&&Store.deviceId==uploadDevice&&base()==uploadBase){"Upload account changed; select the file again."}
        return result
    }

    fun uploadStream(
        input: java.io.InputStream,
        total: Long,
        name: String,
        onProgress: ((Int) -> Unit)? = null
    ): JSONObject {
        val uploadOwner=Store.lockIdentity;val uploadBase=base();val uploadToken=Store.token;val uploadDevice=Store.deviceId
        val safe = URLEncoder.encode(name, "UTF-8")
        val conn = URL(uploadBase + "/api/upload?name=" + safe).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 10000
        conn.readTimeout = 600000
        conn.doOutput = true
        conn.useCaches = false
        conn.setRequestProperty("Content-Type", "application/octet-stream")
        uploadToken?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }
        conn.setRequestProperty("X-Device-Id", uploadDevice)
        if (total > 0L) conn.setFixedLengthStreamingMode(total) else conn.setChunkedStreamingMode(0)

        var sent = 0L
        var lastPct = -1
        input.use { src ->
            NetworkMeter.output(Store.app,conn.outputStream,"upload").use { out ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = src.read(buf)
                    if (n <= 0) break
                    out.write(buf, 0, n)
                    sent += n
                    if (total > 0L) {
                        val pct = (sent * 100L / total).toInt()
                        if (pct != lastPct) { lastPct = pct; onProgress?.invoke(pct) }
                    }
                }
                out.flush()
            }
        }
        val result=finishUpload(conn)
        check(Store.lockIdentity==uploadOwner&&Store.token==uploadToken&&Store.deviceId==uploadDevice&&base()==uploadBase){"Upload account changed; select the file again."}
        return result
    }

    private fun finishUpload(conn: HttpURLConnection): JSONObject {
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
        val raw = BufferedReader(InputStreamReader(NetworkMeter.input(Store.app,stream,"api"), Charsets.UTF_8)).use { it.readText() }
        conn.disconnect()

        val json = try {
            if (raw.isBlank()) JSONObject() else JSONObject(raw)
        } catch (e: Exception) {
            throw ApiError(code, Store.str(R.string.bad_server_reply))
        }
        if (code !in 200..299) throw ApiError(code, Errs.tr(json.optString("error", Store.str(R.string.upload_failed_code, code))))
        return json
    }

    fun sendMedia(chatId: String, text: String, media: JSONObject, replyTo: Int? = null): JSONObject =
        call("messages", JSONObject().apply {
            put("chatId", chatId)
            if (text.isNotBlank()) put("text", text)
            put("media", media)
            if (replyTo != null) put("replyTo", replyTo)
        })


    fun users(q: String): JSONArray =
        call("users?q=" + URLEncoder.encode(q, "UTF-8")).optJSONArray("users") ?: JSONArray()

    fun contacts(): JSONArray {
        val res = call("contacts")
        val names = res.optJSONObject("names")
        if (names != null) Store.contactNamesJson = names.toString()
        return res.optJSONArray("contacts") ?: JSONArray()
    }

    fun setContact(userId: String, add: Boolean): JSONObject =
        call("contacts", JSONObject().apply {
            put("userId", userId)
            put("add", add)
        })

    fun setContactName(userId: String, name: String): JSONObject =
        call("contacts/name", JSONObject().apply {
            put("userId", userId)
            put("name", name)
        })

    fun blockUser(userId: String, block: Boolean): JSONObject =
        call("block", JSONObject().apply {
            put("userId", userId)
            put("block", block)
        })


    fun privateChat(peerId: String): JSONObject =
        call("chats", JSONObject().apply { put("peerId", peerId) })

    fun savedChat(): JSONObject = call("saved")

    fun createGroup(
        title: String,
        memberIds: List<String>,
        kind: String,
        username: String = "",
        isPublic: Boolean = false
    ): JSONObject =
        call("groups", JSONObject().apply {
            put("title", title)
            put("kind", kind)
            put("memberIds", JSONArray(memberIds))
            put("username", username)
            put("isPublic", isPublic)
        })


    fun members(chatId: String): JSONObject =
        call("members?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun chatFull(chatId: String): JSONObject =
        call("chatFull?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun readers(chatId: String, seq: Int): JSONObject =
        call("readers?chatId=" + URLEncoder.encode(chatId, "UTF-8") + "&seq=" + seq)

    fun memberTitle(chatId: String, userId: String, title: String): JSONObject =
        call("memberTitle", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("title", title)
        })

    fun batch(actions: JSONArray): JSONObject =
        call("batch", JSONObject().apply { put("actions", actions) }, null, 30000)

    fun addMembers(chatId: String, memberIds: List<String>): JSONObject =
        call("addMembers", JSONObject().apply {
            put("chatId", chatId)
            put("memberIds", JSONArray(memberIds))
        })

    fun updateChat(chatId: String, title: String?, avatar: String?): JSONObject =
        call("updateChat", JSONObject().apply {
            put("chatId", chatId)
            if (title != null) put("title", title)
            if (avatar != null) put("avatar", avatar)
        })

    fun chatSettings(
        chatId: String,
        about: String? = null,
        username: String? = null,
        perms: JSONObject? = null,
        slowMode: Int? = null,
        title: String? = null
    ): JSONObject =
        call("chatSettings", JSONObject().apply {
            put("chatId", chatId)
            if (about != null) put("about", about)
            if (username != null) put("username", username)
            if (perms != null) put("perms", perms)
            if (slowMode != null) put("slowMode", slowMode)
            if (title != null) put("title", title)
        })

    fun setAdmin(chatId: String, userId: String, promote: Boolean, rights: JSONObject? = null): JSONObject =
        call("admins", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("promote", promote)
            if (rights != null) put("rights", rights)
        })

    fun kick(chatId: String, userId: String): JSONObject =
        call("kick", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
        })

    /* ------------------------------------------------------------------
       Moderation: the removed list, restrictions, invite links, join
       requests and the action trail. The management sheet drives these;
       everything else keeps using the calls above.
       ------------------------------------------------------------------ */

    fun kick(chatId: String, userId: String, ban: Boolean, reason: String = ""): JSONObject =
        call("kick", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("ban", ban)
            if (reason.isNotEmpty()) put("reason", reason)
        })

    fun banned(chatId: String): JSONObject =
        call("banned?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun unban(chatId: String, userId: String, invite: Boolean = false): JSONObject =
        call("unban", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            if (invite) put("invite", true)
        })

    fun restrict(chatId: String, userId: String, rights: JSONObject, until: Long): JSONObject =
        call("restrict", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("rights", rights)
            put("until", until)
        })

    fun unrestrict(chatId: String, userId: String): JSONObject =
        call("restrict", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("clear", true)
        })

    fun links(chatId: String): JSONObject =
        call("links?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun linkAction(chatId: String, action: String, code: String): JSONObject =
        call("links", JSONObject().apply {
            put("chatId", chatId)
            put("action", action)
            put("code", code)
        })

    fun newLink(chatId: String, name: String, limit: Int, expires: Long, approval: Boolean): JSONObject =
        call("links", JSONObject().apply {
            put("chatId", chatId)
            put("action", "create")
            put("name", name)
            put("limit", limit)
            put("expires", expires)
            put("approval", approval)
        })

    fun requests(chatId: String): JSONObject =
        call("requests?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun answerRequest(chatId: String, userId: String, approve: Boolean): JSONObject =
        call("requests", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("approve", approve)
        })

    fun actions(chatId: String, limit: Int = 150): JSONObject =
        call("actions?chatId=" + URLEncoder.encode(chatId, "UTF-8") + "&limit=" + limit)

    fun setAdminRights(chatId: String, userId: String, rights: JSONObject, title: String): JSONObject =
        call("admins", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("rights", rights)
            put("title", title)
        })

    fun leave(chatId: String, forBoth: Boolean = false): JSONObject =
        call("leave", JSONObject().apply {
            put("chatId", chatId)
            if (forBoth) put("forBoth", true)
        })

    fun clearHistory(chatId: String): JSONObject =
        call("clear", JSONObject().apply { put("chatId", chatId) })

    fun reportMessage(chatId: String, seq: Int, reason: String, note: String = ""): JSONObject =
        call("report", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
            put("reason", reason)
            if (note.isNotBlank()) put("note", note)
        })

    fun pref(
        chatId: String,
        muted: Boolean? = null,
        pinned: Boolean? = null,
        archived: Boolean? = null
    ): JSONObject =
        call("pref", JSONObject().apply {
            put("chatId", chatId)
            if (muted != null) put("muted", muted)
            if (pinned != null) put("pinned", pinned)
            if (archived != null) put("archived", archived)
        })

    // ---------- folders, invite links and backup (phase 11) ----------

    /** All folders of the current user: [{id, title, emoji, chatIds}] */
    fun folders(): JSONArray = call("folders").optJSONArray("folders") ?: JSONArray()

    /** Creates or updates one folder and returns the whole fresh list. */
    fun saveFolder(id: String?, title: String, chatIds: List<String>): JSONArray =
        call("folders", JSONObject().apply {
            if (id != null) put("id", id)
            put("title", title)
            put("emoji", "folder")
            put("chatIds", JSONArray().apply { for (c in chatIds) put(c) })
        }).optJSONArray("folders") ?: JSONArray()

    fun removeFolder(id: String): JSONArray =
        call("folders", JSONObject().apply { put("remove", id) })
            .optJSONArray("folders") ?: JSONArray()

    /** Invite link of a group or channel; revoke=true mints a brand new one. */
    fun inviteLink(chatId: String, revoke: Boolean = false): JSONObject =
        call("invite", JSONObject().apply {
            put("chatId", chatId)
            if (revoke) put("revoke", true)
        })

    /** Joins by invite key, full /join/ link or @username. */
    fun joinByKey(key: String): JSONObject =
        call("join", JSONObject().apply { put("invite", key) })

    /** Full JSON backup of my own chats, messages, contacts and folders. */
    fun exportBackup(): JSONObject = call("export", null, "GET", 60000)


    fun privacy(hideLastSeen: Boolean): JSONObject =
        call("privacy", JSONObject().put("hideLastSeen", hideLastSeen))

    fun getPrivacy(): JSONObject = call("privacy", null, "GET")

    fun setPrivacyRule(key: String, value: String): JSONObject =
        call("privacy", JSONObject().put(key, value))

    fun setPrivacyExcept(key: String, except: List<String>): JSONObject =
        call("privacy", JSONObject().put(key + "Except", JSONArray(except)))

    fun getStories(): JSONObject = call("stories", null, "GET")

    fun postStory(media: JSONObject, caption: String, duration: Int = 5): JSONObject =
        call("stories", JSONObject().apply {
            put("media", media)
            put("caption", caption)
            put("duration", duration)
        })

    fun viewStory(storyId: String): JSONObject =
        call("stories/view", JSONObject().put("storyId", storyId))

    fun likeStory(storyId: String): JSONObject =
        call("stories/like", JSONObject().put("storyId", storyId))

    fun hideStory(userId: String, hide: Boolean): JSONObject =
        call("stories/hide", JSONObject().apply {
            put("userId", userId)
            put("hide", hide)
        })

    fun getUserStories(userId: String): JSONObject =
        call("stories/user?userId=" + URLEncoder.encode(userId, "UTF-8"), null, "GET")

    fun deleteStory(storyId: String): JSONObject =
        call("stories?storyId=" + URLEncoder.encode(storyId, "UTF-8"), null, "DELETE")

    fun profile(name: String?, bio: String?, avatar: String?): JSONObject =
        call("profile", JSONObject().apply {
            if (name != null) put("name", name)
            if (bio != null) put("bio", bio)
            if (avatar != null) put("avatar", avatar)
        })

    // server clears the photo only when avatar is JSON null; an empty string is ignored
    fun removeAvatar(): JSONObject =
        call("profile", JSONObject().apply { put("avatar", JSONObject.NULL) })


    /** Whole gallery, newest first. photos[0] is the main one. */
    fun profilePhotos(): JSONObject = call("profile/photos", null, "GET")

    /** Adds an uploaded image to the gallery and makes it the main photo. */
    fun profilePhotoAdd(url: String): JSONObject =
        call("profile/photo", JSONObject().apply { put("url", url) })

    fun profilePhotoRemove(photoId: String): JSONObject =
        call("profile/photo/remove", JSONObject().apply { put("photoId", photoId) })

    fun profilePhotoMain(photoId: String): JSONObject =
        call("profile/photo/main", JSONObject().apply { put("photoId", photoId) })

    fun setUsername(username: String): JSONObject =
        call("username", JSONObject().apply { put("username", username) })


    fun changePassword(current: String, next: String): JSONObject =
        call("password", JSONObject().apply {
            put("current", current)
            put("next", next)
        })

    fun blockedUsers(): JSONArray = call("block").optJSONArray("blocked") ?: JSONArray()

    fun appLock(): JSONObject = call("applock").optJSONObject("lock") ?: JSONObject()

    fun setAppLock(salt: String, hash: String, after: Int, bio: Boolean): JSONObject =
        call("applock", JSONObject().apply {
            put("on", true)
            put("salt", salt)
            put("hash", hash)
            put("after", after)
            put("bio", bio)
        })

    fun clearAppLock(): JSONObject =
        call("applock", JSONObject().apply { put("on", false) })

    fun sessions(): JSONArray = call("sessions").optJSONArray("sessions") ?: JSONArray()

    fun killSession(deviceId: String): JSONObject =
        call("sessions", JSONObject().apply { put("deviceId", deviceId) })

    fun killOtherSessions(): JSONObject =
        call("sessions", JSONObject().apply { put("all", true) })

    fun logoutAllDevices(): JSONObject =
        call("logout", JSONObject().apply { put("all", true) })

    fun registerDevice(name: String): JSONObject =
        call("devices", JSONObject().apply {
            put("deviceId", Store.deviceId)
            put("platform", "android")
            put("name", name)
        })

    fun recoveryState(): JSONObject = call("recovery")

    fun recover(username: String, phrase: String, newPassword: String): JSONObject =
        call("recover", JSONObject().apply {
            put("username", username)
            put("phrase", phrase)
            put("newPassword", newPassword)
        })

    fun recoveryNew(password: String): JSONObject =
        call("recovery/new", JSONObject().apply { put("password", password) })

    fun recoveryConfirm(phrase: String): JSONObject =
        call("recovery/confirm", JSONObject().apply { put("phrase", phrase) })

    fun twoStepSet(password: String, code: String, hint: String): JSONObject =
        call("twostep", JSONObject().apply {
            put("password", password)
            put("code", code)
            put("hint", hint)
        })

    fun twoStepOff(password: String): JSONObject =
        call("twostep", JSONObject().apply {
            put("password", password)
            put("code", "")
        })


    fun editMessage(chatId: String, seq: Int, text: String): JSONObject =
        call("edit", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
            put("text", text)
        })

    /* v14.0.89: one reaction per person (like the web since 14.0.88): with
       `replace` the server drops my other reactions before toggling this one */
    fun react(chatId: String, seq: Int, emoji: String, replace: Boolean = true): JSONObject =
        call("react", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
            put("emoji", emoji)
            if (replace) put("replace", true)
        })

    fun pin(chatId: String, seq: Int?): JSONObject =
        call("pin", JSONObject().apply {
            put("chatId", chatId)
            if (seq == null) put("seq", JSONObject.NULL) else put("seq", seq)
        })

    fun deleteMessages(chatId: String, seqs: List<Int>, forAll: Boolean): JSONObject =
        call("delete", JSONObject().apply {
            put("chatId", chatId)
            put("seqs", JSONArray(seqs))
            put("forAll", forAll)
        })

    fun forward(fromChatId: String, seqs: List<Int>, toChatIds: List<String>): JSONObject =
        forwardWithOptions(fromChatId, seqs, toChatIds, false, false)

    fun forwardWithOptions(
        fromChatId: String,
        seqs: List<Int>,
        toChatIds: List<String>,
        dropAuthor: Boolean = false,
        dropCaption: Boolean = false
    ): JSONObject =
        call("forward", JSONObject().apply {
            put("fromChatId", fromChatId)
            put("seqs", JSONArray(seqs))
            put("toChatIds", JSONArray(toChatIds))
            if (dropAuthor) put("dropAuthor", true)
            if (dropCaption) put("dropCaption", true)
        })

    fun search(q: String, chatId: String? = null): JSONObject {
        var path = "search?q=" + URLEncoder.encode(q, "UTF-8")
        if (chatId != null) path += "&chatId=" + URLEncoder.encode(chatId, "UTF-8")
        return call(path)
    }

    // ---------- Stickers ----------

    fun stickers(): JSONObject = call("stickers")

    fun stickersAll(): JSONObject = call("stickers?all=1")

    fun stickerInstall(packId: String, install: Boolean): JSONObject =
        call("stickers/install", JSONObject().apply {
            put("packId", packId)
            put("install", install)
        })

    fun stickerInstallBySlug(slug: String): JSONObject =
        call("stickers/install", JSONObject().apply {
            put("slug", slug)
            put("install", true)
        })

    fun stickerPackCreate(title: String, slug: String, isPublic: Boolean): JSONObject =
        call("stickers/pack", JSONObject().apply {
            put("title", title)
            put("slug", slug)
            put("public", isPublic)
        })

    fun stickerPackUpdate(packId: String, title: String? = null, isPublic: Boolean? = null, icon: String? = null): JSONObject =
        call("stickers/pack/update", JSONObject().apply {
            put("packId", packId)
            if (title != null) put("title", title)
            if (isPublic != null) put("public", isPublic)
            if (icon != null) put("icon", icon)
        })

    fun stickerPackDelete(packId: String): JSONObject =
        call("stickers/delete", JSONObject().apply { put("packId", packId) })

    fun stickerAdd(packId: String, url: String, emoji: String): JSONObject =
        call("stickers/add", JSONObject().apply {
            put("packId", packId)
            put("url", url)
            put("emoji", emoji)
        })

    fun stickerItemRemove(packId: String, itemId: String): JSONObject =
        call("stickers/remove", JSONObject().apply {
            put("packId", packId)
            put("itemId", itemId)
        })

    fun stickerRecent(url: String, emoji: String, packId: String): JSONObject =
        call("stickers/recent", JSONObject().apply {
            put("sticker", JSONObject().apply {
                put("url", url)
                put("emoji", emoji)
                put("packId", packId)
            })
        })

    fun sendSticker(chatId: String, url: String, emoji: String, packId: String, replyTo: Int? = null): JSONObject {
        val media = JSONObject()
        media.put("url", url)
        media.put("kind", "sticker")
        media.put("name", "sticker")
        media.put("size", 0)
        if (emoji.isNotBlank()) media.put("emoji", emoji)
        if (packId.isNotBlank()) media.put("packId", packId)
        return sendMedia(chatId, "", media, replyTo)
    }


    fun gifs(): JSONArray = call("gifs").optJSONArray("gifs") ?: JSONArray()

    fun addGif(url: String, width: Int = 0, height: Int = 0, title: String = ""): JSONArray {
        val r = call("gifs", JSONObject().apply {
            put("url", url)
            put("width", width)
            put("height", height)
            put("title", title)
        })
        return r.optJSONArray("gifs") ?: throw ApiError(0, Store.str(R.string.gifs_unsupported))
    }

    fun removeGif(url: String): JSONArray =
        call("gifs", JSONObject().apply { put("url", url) }, "DELETE")
            .optJSONArray("gifs") ?: JSONArray()

    fun sendGif(
        chatId: String,
        url: String,
        width: Int = 0,
        height: Int = 0,
        title: String = "gif",
        replyTo: Int? = null
    ): JSONObject {
        val media = JSONObject()
        media.put("url", url)
        media.put("kind", "gif")
        media.put("name", if (title.isBlank()) "gif" else title)
        media.put("size", 0)
        if (width > 0) media.put("width", width)
        if (height > 0) media.put("height", height)
        return sendMedia(chatId, "", media, replyTo)
    }


    fun sendPoll(
        chatId: String,
        question: String,
        options: List<String>,
        multiple: Boolean = false,
        quizAnswer: Int? = null,
        explanation: String? = null,
        anonymous: Boolean = true,
        replyTo: Int? = null
    ): JSONObject {
        val poll = JSONObject().apply {
            put("question", question)
            put("options", JSONArray(options))
            put("multiple", multiple)
            put("anonymous", anonymous)
            if (quizAnswer != null) put("quizAnswer", quizAnswer)
            if (!explanation.isNullOrBlank()) put("explanation", explanation)
        }
        return call("messages", JSONObject().apply {
            put("chatId", chatId)
            put("poll", poll)
            if (replyTo != null) put("replyTo", replyTo)
        })
    }

    fun pollVote(chatId: String, seq: Int, choices: List<Int>): JSONObject =
        call("poll/vote", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
            put("choices", JSONArray(choices))
        })

    fun pollClose(chatId: String, seq: Int): JSONObject =
        call("poll/close", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
        })

    fun sendVoice(
        chatId: String,
        url: String,
        durationSec: Int,
        size: Long,
        replyTo: Int? = null
    ): JSONObject {
        val media = JSONObject().apply {
            put("url", url)
            put("kind", "voice")
            put("name", "voice.m4a")
            put("size", size)
            put("duration", durationSec)
        }
        return sendMedia(chatId, "", media, replyTo)
    }


    fun callSignal(
        chatId: String,
        kind: String,
        callId: String,
        mode: String = "pcm",
        video: Boolean = false
    ): JSONObject =
        call("call", JSONObject().apply {
            put("chatId", chatId)
            put("kind", kind)
            put("callId", callId)
            put("video", video)
            put("payload", JSONObject().apply { put("mode", mode) })
        })

    fun voicePush(callId: String, data: String): JSONObject =
        call("voice/push", JSONObject().apply {
            put("callId", callId)
            put("data", data)
        }, null, 12000)

    fun voicePull(callId: String, since: Long): JSONObject =
        call(
            "voice/pull?callId=" + java.net.URLEncoder.encode(callId, "UTF-8") + "&since=" + since,
            null,
            null,
            12000
        )

    fun voiceEnd(callId: String): JSONObject =
        call("voice/end", JSONObject().apply { put("callId", callId) })

    /* ---- group calls (voice chats) ---- */

    /** Roster of the live voice chat of a group, or {call:null}. */
    /** Finished calls, newest first, one-to-one and group alike. */
    fun calls(limit: Int = 60): JSONObject = call("calls?limit=" + limit)

    fun gcallGet(chatId: String): JSONObject =
        call("gcall?chatId=" + java.net.URLEncoder.encode(chatId, "UTF-8"))

    /**
     * One entry point for every group-call verb the server knows:
     * join / leave / state / mute / kick / end / muteAll.
     * `pcm = true` tells the web clients to open their relay bridge,
     * because this device streams raw PCM instead of WebRTC.
     */
    fun gcall(
        chatId: String,
        kind: String,
        userId: String? = null,
        muted: Boolean? = null,
        cam: Boolean? = null,
        hand: Boolean? = null,
        video: Boolean = false,
        pcm: Boolean = true
    ): JSONObject =
        call("gcall", JSONObject().apply {
            put("chatId", chatId)
            put("kind", kind)
            put("video", video)
            put("pcm", pcm)
            if (userId != null) put("userId", userId)
            if (muted != null) put("muted", muted)
            if (cam != null) put("cam", cam)
            if (hand != null) put("hand", hand)
        })

    /**
     * True when the peer has already published its E2E key bundle. A secret
     * chat can only be armed after that, so the caller waits instead of
     * opening a dialog nobody can read.
     */
    fun hasKeys(userId: String): Boolean {
        val r = call("keys?ids=" + java.net.URLEncoder.encode(userId, "UTF-8"))
        val k = r.optJSONObject("keys")?.optJSONObject(userId) ?: return false
        return k.optString("ik", "").isNotBlank()
    }

    fun acceptSecret(chatId:String):JSONObject=call("chats/"+URLEncoder.encode(chatId,"UTF-8")+"/secret/accept",JSONObject())
    fun revokeSecret(chatId:String):JSONObject=call("chats/"+URLEncoder.encode(chatId,"UTF-8")+"/secret/revoke",JSONObject())
    fun callsRead():JSONObject=call("calls/read",JSONObject())

    /** Creates (or reuses) the secret dialog with a peer and returns it. */
    fun secretChat(peerId: String): JSONObject =
        call("chats", JSONObject().apply {
            put("peerId", peerId)
            put("secret", true)
        })

    fun abs(u: String?): String? {
        if (u.isNullOrBlank() || u.startsWith("secret://")) return null
        return if (u.startsWith("http")) u else base() + u
    }


    fun adminStats(): JSONObject = call("admin/stats")

    fun adminUsers(q: String = ""): JSONArray =
        call("admin/users" + if (q.isBlank()) "" else "?q=" + URLEncoder.encode(q, "UTF-8"))
            .optJSONArray("users") ?: JSONArray()

    fun adminBan(userId: String, banned: Boolean, reason: String = ""): JSONObject =
        call("admin/ban", JSONObject().apply {
            put("userId", userId)
            put("banned", banned)
            put("reason", reason)
        })

    fun adminPromote(userId: String, superAdmin: Boolean): JSONObject =
        call("admin/promote", JSONObject().apply {
            put("userId", userId)
            put("superAdmin", superAdmin)
        })

    fun adminLogout(userId: String): JSONObject =
        call("admin/logout", JSONObject().apply { put("userId", userId) })

    fun adminDelete(userId: String): JSONObject =
        call("admin/delete", JSONObject().apply { put("userId", userId) })

    fun adminEdit(
        userId: String,
        name: String? = null,
        username: String? = null,
        about: String? = null,
        pass: String? = null
    ): JSONObject =
        call("admin/edit", JSONObject().apply {
            put("userId", userId)
            if (name != null) put("name", name)
            if (username != null) put("username", username)
            if (about != null) put("about", about)
            if (!pass.isNullOrBlank()) put("pass", pass)
        })

    fun adminChats(q: String = ""): JSONArray =
        call("admin/chats" + if (q.isBlank()) "" else "?q=" + URLEncoder.encode(q, "UTF-8"))
            .optJSONArray("chats") ?: JSONArray()

    fun adminChatDelete(chatId: String): JSONObject =
        call("admin/chat/delete", JSONObject().apply { put("chatId", chatId) })

    fun adminMessageDelete(chatId: String, seq: Int): JSONObject =
        call("admin/message/delete", JSONObject().apply {
            put("chatId", chatId)
            put("seq", seq)
        })

    fun adminReports(): JSONArray =
        call("admin/reports").optJSONArray("reports") ?: JSONArray()

    fun adminReportResolve(id: String): JSONObject =
        call("admin/reports/resolve", JSONObject().apply { put("id", id) })

    fun adminBroadcast(text: String, title: String? = null, target: String? = null, userId: String? = null): JSONObject =
        call("admin/broadcast", JSONObject().apply {
            put("text", text)
            if (!title.isNullOrBlank()) put("title", title)
            if (!target.isNullOrBlank()) put("target", target)
            if (!userId.isNullOrBlank()) put("userId", userId)
        })

    /* The admin panel on the web reads and writes exactly these fields, so the
       native panel stays in step with it rather than inventing its own. */
    fun adminSettings(): JSONObject = call("admin/settings", null, "GET")

    /* An administrator hands out an account even when self-registration is
       closed. The password is temporary: the server flags the account so the
       owner is asked for a new one at the first sign-in. */
    fun adminCreateUser(name: String, username: String, password: String): JSONObject =
        call(
            "admin/users/create",
            JSONObject()
                .put("name", name)
                .put("username", username)
                .put("password", password),
            null,
            30000
        )

    fun adminSettingsSave(
        allowRegister: Boolean,
        retentionDays: Int,
        minVersionCode: Int = 14020,
        forceUpdate: Boolean = false,
        allowStories: Boolean = true
    ): JSONObject =
        call("admin/settings", JSONObject().apply {
            put("allowRegister", allowRegister)
            put("retentionDays", retentionDays)
            put("minVersionCode", minVersionCode)
            put("forceUpdate", forceUpdate)
            put("allowStories", allowStories)
        })

    fun adminPurgeWarn(after: Long, before: Long, mediaOnly: Boolean = false): JSONObject =
        call("admin/purge/warn", JSONObject().apply {
            put("after", after)
            put("before", before)
            put("mediaOnly", mediaOnly)
            put("at", System.currentTimeMillis() + 3L * 86400000L)
        })

    fun adminPurgeCancel(): JSONObject = call("admin/purge/cancel", JSONObject())

    /* dryRun is what the server assumes when nothing says otherwise, and it
       refuses a real purge unless the confirmation token comes with it. */
    fun adminPurge(after: Long, before: Long, dryRun: Boolean, mediaOnly: Boolean = false): JSONObject =
        call("admin/purge", JSONObject().apply {
            put("after", after)
            put("before", before)
            put("mediaOnly", mediaOnly)
            put("dryRun", dryRun)
            if (!dryRun) put("confirm", "PURGE")
        }, "POST", 120000)

    fun adminDbExport(): JSONObject = call("admin/db-export", null, "GET", 120000)

    fun adminDbImport(snapshotDb: JSONObject): JSONObject =
        call("admin/db-import", JSONObject().apply {
            put("db", snapshotDb)
            put("confirm", "REPLACE")
        }, "POST", 120000)
}
