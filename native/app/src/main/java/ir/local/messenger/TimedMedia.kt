package ir.local.messenger

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Persistent burn outbox. The server owns expiry; this only reconciles a
 * temporarily offline device and removes local bytes as soon as it expires. */
object TimedMedia {
    @Volatile private var flushing = false
    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("messenger.timed", Context.MODE_PRIVATE)
    private fun key() = Store.server + ":" + (Store.userId ?: "")

    @Synchronized fun expire(ctx: Context, chatId: String, seq: Int, url: String?) {
        Store.markTimedBurned(chatId, seq)
        if (!url.isNullOrBlank()) Media.forget(ctx, url)
        val p = prefs(ctx)
        val k = key()
        val data = try { JSONObject(p.getString(k, "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
        data.put(chatId + ":" + seq, JSONObject().put("chatId", chatId).put("seq", seq))
        p.edit().putString(k, data.toString()).apply()
        flush(ctx)
    }

    @Synchronized fun flush(ctx: Context) {
        if (flushing || Store.token.isNullOrBlank()) return
        flushing = true
        val k = key()
        val token = Store.token
        val app = ctx.applicationContext
        Thread {
            try {
                val p = prefs(app)
                val rows = try { JSONObject(p.getString(k, "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
                val keys = rows.keys().asSequence().toList()
                for (id in keys) {
                    if (Store.token != token || key() != k) break
                    val row = rows.optJSONObject(id) ?: continue
                    try {
                        val r = Api.burnMedia(row.optString("chatId"), row.optInt("seq"))
                        if (r.optBoolean("burned", false)) {
                            synchronized(this) {
                                val latest = JSONObject(p.getString(k, "{}") ?: "{}")
                                latest.remove(id)
                                p.edit().putString(k, latest.toString()).apply()
                            }
                        }
                    } catch (_: Exception) { /* Keep it for the next connection. */ }
                }
            } finally { flushing = false }
        }.start()
    }
}
