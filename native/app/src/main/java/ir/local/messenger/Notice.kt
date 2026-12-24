package ir.local.messenger

import android.content.Context

/**
 * Rebuilds server-generated service notices in the language the app runs in.
 *
 * Sign-in notices are composed and stored by the server as a finished Persian
 * sentence, so they arrive inside the message body where no string resource can
 * reach them. Newer servers also attach a structured payload, but the stored
 * text stays authoritative for history and for older builds. Parsing the four
 * labelled fields back out lets the sentence be re-rendered from string
 * resources, which means the platform picks the translation automatically.
 *
 * Anything that is not a recognised notice is returned untouched.
 */
object Notice {

    /** No tokens in preference names; acknowledgement is scoped to server + account. */
    fun scope(): String {
        val raw = Accounts.serverKey(Store.server) + "\u0000" + (Store.userId ?: "signed-out")
        return java.security.MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 255) }
    }

    private fun inbox(ctx: Context) = ctx.applicationContext.getSharedPreferences(
        "messenger.notices.v1." + scope(), Context.MODE_PRIVATE)

    private fun globalSeen(ctx: Context) = ctx.applicationContext.getSharedPreferences(
        "messenger.seen_notices.v2", Context.MODE_PRIVATE)

    fun idOf(data: org.json.JSONObject): String = data.optString("id").ifBlank {
        val raw = data.optString("title") + "\n" + data.optString("body", data.optString("text")) + "\n" + data.optLong("at")
        java.security.MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 255) }
    }

    @Synchronized
    fun isSeen(ctx: Context, id: String): Boolean {
        if (id.isBlank()) return true
        return globalSeen(ctx).getBoolean("seen:$id", false) || inbox(ctx).getBoolean("seen:$id", false)
    }

    @Synchronized
    fun pending(ctx: Context): List<org.json.JSONObject> {
        val arr = try { org.json.JSONArray(inbox(ctx).getString("pending", "[]")) } catch (_: Exception) { org.json.JSONArray() }
        return (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }.filter { !isSeen(ctx, idOf(it)) }
    }

    /** Persist before display; backgrounded or interrupted dialogs stay pending. */
    @Synchronized
    fun enqueue(ctx: Context, data: org.json.JSONObject) {
        if (!Store.isLoggedIn || data.optString("body").ifBlank { data.optString("text") }.isBlank()) return
        val id = idOf(data)
        if (isSeen(ctx, id)) return
        val prefs = inbox(ctx)
        val rows = pending(ctx)
        if (rows.any { idOf(it) == id }) return
        val copy = org.json.JSONObject(data.toString()).put("id", id)
        prefs.edit().putString("pending", org.json.JSONArray(rows + copy).toString()).apply()
    }

    @Synchronized
    fun acknowledge(ctx: Context, id: String) {
        if (id.isBlank()) return
        globalSeen(ctx).edit().putBoolean("seen:$id", true).apply()
        val prefs = inbox(ctx)
        prefs.edit()
            .putBoolean("seen:$id", true)
            .putString("pending", org.json.JSONArray(pending(ctx).filter { idOf(it) != id }).toString())
            .apply()
    }

    private const val HEADER = "\u0648\u0631\u0648\u062f \u062a\u0627\u0632\u0647 \u0628\u0647 \u062d\u0633\u0627\u0628"

    private const val L_DEVICE = "\u062f\u0633\u062a\u06af\u0627\u0647"
    private const val L_HOW = "\u0631\u0648\u0634"
    private const val L_IP = "\u0646\u0634\u0627\u0646\u06cc"
    private const val L_TIME = "\u0632\u0645\u0627\u0646"

    /** Known sign-in methods. Unrecognised values are passed through as-is. */
    private val HOW_KEYS = mapOf(
        "\u0648\u0631\u0648\u062f \u0628\u0627 \u0631\u0645\u0632" to R.string.notice_how_password,
        "\u0648\u0631\u0648\u062f \u0628\u0627 \u06a9\u062f" to R.string.notice_how_code,
        "\u0648\u0631\u0648\u062f \u0628\u0627 \u0628\u0627\u0632\u06cc\u0627\u0628\u06cc" to R.string.notice_how_recovery,
        "\u062b\u0628\u062a\u200c\u0646\u0627\u0645" to R.string.notice_how_signup
    )

    fun isNotice(raw: String?): Boolean =
        raw != null && raw.startsWith(HEADER)

    /**
     * @param raw the message body exactly as the server stored it.
     * @return the notice rendered from string resources, or [raw] unchanged.
     */
    fun localize(ctx: Context?, raw: String?): String {
        val text = raw ?: return ""
        if (ctx == null || !text.startsWith(HEADER)) return text

        var device = ""
        var how = ""
        var ip = ""
        var time = ""

        for (line in text.split("\n")) {
            val cut = line.indexOf(':')
            if (cut < 1) continue
            val value = line.substring(cut + 1).trim()
            when (line.substring(0, cut).trim()) {
                L_DEVICE -> device = value
                L_HOW -> how = value
                L_IP -> ip = value
                L_TIME -> time = value
            }
        }

        /* A notice with no recognisable fields is more useful in its original
           form than as a template full of dashes. */
        if (device.isBlank() && how.isBlank() && ip.isBlank() && time.isBlank()) return text

        val dash = ctx.getString(R.string.notice_unknown)
        return ctx.getString(
            R.string.notice_new_device,
            device.ifBlank { dash },
            translateHow(ctx, how).ifBlank { dash },
            ip.ifBlank { dash },
            time.ifBlank { dash }
        )
    }

    private fun translateHow(ctx: Context, how: String): String {
        val key = how.trim()
        if (key.isEmpty()) return ""
        val res = HOW_KEYS[key] ?: return key
        return ctx.getString(res)
    }
}
