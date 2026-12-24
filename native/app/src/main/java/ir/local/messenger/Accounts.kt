package ir.local.messenger

import android.content.Context
import android.content.Intent
import org.json.JSONArray
import org.json.JSONObject

/**
 * Up to three signed-in accounts on one device.
 *
 * Every row carries its own token. Switching rewrites the active session and
 * restarts the task, which is the only safe way to do it here: the chat list,
 * the draft cache and the end-to-end key material all live per session, so a
 * soft swap would leak one account's data into another's screen.
 *
 * The device identity is deliberately never rotated on a switch. Secret chats
 * are bound to (chat, account, device) on the server, so keeping the device
 * stable is exactly what makes a secret chat stay on this phone and leave no
 * trace on the web client or on a second phone.
 */
object Accounts {

    const val MAX = 3

    private const val PREF = "messenger.accounts"
    private const val KEY = "list"
    private const val PENDING = "adding"

    private fun sp(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(PREF, Context.MODE_PRIVATE)

    fun list(ctx: Context): JSONArray = try {
        JSONArray(sp(ctx).getString(KEY, "[]") ?: "[]")
    } catch (e: Throwable) {
        JSONArray()
    }

    private fun save(ctx: Context, arr: JSONArray) {
        sp(ctx).edit().putString(KEY, arr.toString()).apply()
    }

    fun count(ctx: Context): Int = list(ctx).length()

    fun canAdd(ctx: Context): Boolean = count(ctx) < MAX

    fun rows(ctx: Context): List<JSONObject> {
        val arr = list(ctx)
        val out = ArrayList<JSONObject>(arr.length())
        for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { out.add(it) }
        return out
    }

    fun activeId(ctx: Context): String? = Store.userId

    fun isActive(ctx: Context, row: JSONObject): Boolean =
        row.optString("id") == (Store.userId ?: "") && serverKey(row.optString("server")) == serverKey(Store.server)

    /**
     * Record whoever is signed in right now. Safe to call repeatedly; it
     * refreshes the stored name, handle and token for an existing row.
     */
    fun remember(ctx: Context) {
        val id = Store.userId ?: return
        val tok = Store.token ?: return
        if (id.isBlank() || tok.isBlank()) return

        val arr = list(ctx)
        var found = -1
        for (i in 0 until arr.length()) {
            if (arr.optJSONObject(i)?.let { it.optString("id") == id && serverKey(it.optString("server")) == serverKey(Store.server) } == true) { found = i; break }
        }

        val row = JSONObject()
        row.put("id", id)
        row.put("name", Store.userName ?: "")
        row.put("username", Store.userHandle ?: "")
        row.put("avatar", Store.userAvatar ?: "")
        row.put("token", tok)
        row.put("server", Store.server)
        row.put("superAdmin", Store.superAdmin)
        row.put("at", System.currentTimeMillis())

        if (found >= 0) {
            arr.put(found, row)
        } else if (arr.length() < MAX) {
            arr.put(row)
        } else {
            // Full: replace the least recently used row rather than refusing,
            // otherwise a fresh sign-in would silently not be remembered.
            var oldest = 0
            var oldestAt = Long.MAX_VALUE
            for (i in 0 until arr.length()) {
                val at = arr.optJSONObject(i)?.optLong("at", 0L) ?: 0L
                if (at < oldestAt) { oldestAt = at; oldest = i }
            }
            arr.put(oldest, row)
        }

        save(ctx, arr)
        sp(ctx).edit().remove(PENDING).apply()
    }

    fun serverKey(raw: String): String = try {
        val uri = java.net.URI(raw.trim().trimEnd('/'))
        java.net.URI(uri.scheme?.lowercase(java.util.Locale.ROOT), null,
            uri.host?.lowercase(java.util.Locale.ROOT), uri.port, uri.path, null, null).toString()
    } catch (_: Exception) { raw.trim().trimEnd('/') }

    private fun rowOf(ctx: Context, id: String, server: String? = null): JSONObject? =
        rows(ctx).firstOrNull { it.optString("id") == id &&
            (server == null || serverKey(it.optString("server")) == serverKey(server)) }

    fun serverLabel(row: JSONObject): String = try {
        val uri = java.net.URI(row.optString("server"))
        (uri.host ?: "") + if (uri.port > 0) ":" + uri.port else ""
    } catch (_: Exception) { "" }

    /** Drop session identity only. Store/AppLock own account-scoped lock state. */
    private fun clearSession() {
        Store.token = null
        Store.userId = null
        Store.userName = null
        Store.userHandle = null
        Store.superAdmin = false
    }

    fun switchTo(ctx: Context, id: String, server: String? = null) {
        try {
            remember(ctx)
            val row = rowOf(ctx, id, server) ?: return
            if (row.optString("id") == (Store.userId ?: "") && serverKey(row.optString("server")) == serverKey(Store.server)) return

            Realtime.stop()
            try { NotifyService.stop(ctx) } catch (_: Throwable) {}
            try { DynamicIslandView.dismissImmediate() } catch (_: Throwable) {}
            try { Emoji.clearBitmaps() } catch (_: Throwable) {}
            clearSession()
            val srv = row.optString("server", "")
            if (srv.isNotBlank()) Store.server = srv
            Store.token = row.optString("token", "")
            Store.userId = row.optString("id", "")
            Store.userName = row.optString("name", "")
            Store.userHandle = row.optString("username", "")
            Store.userAvatar = row.optString("avatar", "").takeIf { it.isNotBlank() }
            Store.superAdmin = row.optBoolean("superAdmin", false)
            Store.pts = 0L
            Store.activeChatId = ""
            sp(ctx).edit().remove(PENDING).apply()

            android.os.Handler(android.os.Looper.getMainLooper()).post {
                try {
                    restart(ctx)
                } catch (e: Throwable) {
                    val app = ctx.applicationContext
                    val i = Intent(app, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
                    }
                    app.startActivity(i)
                }
            }
        } catch (e: Throwable) {
            Crash.note("account-switch", e)
        }
    }

    /** Sign in an extra account without discarding the ones already here. */
    fun beginAdd(ctx: Context) {
        if (!canAdd(ctx)) return
        remember(ctx)
        sp(ctx).edit().putBoolean(PENDING, true)
            .putString("returnId", Store.userId).putString("returnServer", Store.server).apply()
        Realtime.stop()
        try { NotifyService.stop(ctx) } catch (_: Throwable) {}
        try { DynamicIslandView.dismissImmediate() } catch (_: Throwable) {}
        clearSession()
        val i = Intent(ctx, LoginActivity::class.java)
        i.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        ctx.startActivity(i)
        if (ctx is android.app.Activity) ctx.finish()
    }

    fun isAdding(ctx: Context): Boolean = sp(ctx).getBoolean(PENDING, false)

    fun cancelAdd(ctx: Context): Boolean {
        if (!isAdding(ctx)) return false
        val id = sp(ctx).getString("returnId", null) ?: return false
        val server = sp(ctx).getString("returnServer", null)
        if (rowOf(ctx, id, server) == null) return false
        switchTo(ctx, id, server)
        return true
    }

    fun remove(ctx: Context, id: String, server: String? = null) {
        val keep = JSONArray()
        var removedActive = false
        val targetId = id.trim()
        val targetServer = server?.trim()?.takeIf { it.isNotBlank() }
        for (r in rows(ctx)) {
            val sameId = r.optString("id").trim() == targetId
            val sameServer = targetServer == null || serverKey(r.optString("server")) == serverKey(targetServer)
            if (sameId && sameServer) {
                if (isActive(ctx, r)) removedActive = true
            } else {
                keep.put(r)
            }
        }
        save(ctx, keep)

        if (!removedActive) return

        Realtime.stop()
        try { NotifyService.stop(ctx) } catch (_: Throwable) {}
        try { DynamicIslandView.dismissImmediate() } catch (_: Throwable) {}
        try { Emoji.clearBitmaps() } catch (_: Throwable) {}
        clearSession()

        if (keep.length() > 0) {
            val next = keep.optJSONObject(0) ?: return
            switchTo(ctx, next.optString("id"), next.optString("server"))
        } else {
            Store.logout()
            val i = Intent(ctx, LoginActivity::class.java)
            i.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            ctx.startActivity(i)
        }
    }

    private fun restart(ctx: Context) {
        val i = Intent(ctx, MainActivity::class.java)
        i.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        ctx.startActivity(i)
    }

    fun label(row: JSONObject): String {
        val n = row.optString("name", "")
        if (n.isNotBlank()) return n
        val h = row.optString("username", "")
        return if (h.isNotBlank()) "@" + h else row.optString("id", "?")
    }
}
