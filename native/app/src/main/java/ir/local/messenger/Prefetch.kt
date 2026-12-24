package ir.local.messenger

import android.content.Context
import org.json.JSONArray
import kotlin.concurrent.thread

object Prefetch {

    @Volatile private var running = false
    private var lastRun = 0L
    private val MAX_CHATS: Int
        get() = if (App.tier == App.TIER_LOW) 20 else 60

    fun run(ctx: Context, force: Boolean = false) {
        if (!Store.heavyCache || running) return
        if (Store.token.isNullOrBlank()) return
        val now = System.currentTimeMillis()
        if (!force && now - lastRun < 45_000L) return
        lastRun = now
        running = true
        val app = ctx.applicationContext
        thread(name = "chats-prefetch") {
            try {
                val chats = Api.chats()
                Cache.saveChats(app, chats)
                var i = 0
                while (i < chats.length() && i < MAX_CHATS) {
                    val c = chats.optJSONObject(i)
                    i++
                    if (c == null) continue
                    val id = c.optString("id", "")
                    if (id.isBlank()) continue
                    try {
                        val res = Api.messages(id, 60)
                        val arr = res.optJSONArray("messages")
                            ?: res.optJSONArray("items")
                            ?: JSONArray()
                        if (arr.length() > 0) Cache.saveMessages(app, id, arr)
                        warmMedia(app, c, arr)
                    } catch (e: Exception) {
                    }
                    try { Thread.sleep(20L) } catch (e: InterruptedException) { }
                }
                Store.lastSync = System.currentTimeMillis()
            } catch (e: Exception) {
            }
            running = false
        }
    }

    fun preloadChat(ctx: Context, chatId: String, limit: Int = 60) {
        if (chatId.isBlank() || Store.token.isNullOrBlank()) return
        val app = ctx.applicationContext
        thread(name = "fast-preload-$chatId", isDaemon = true, priority = Thread.MIN_PRIORITY) {
            try {
                if (Cache.loadMessages(app, chatId) != null) return@thread
                val res = Api.messages(chatId, limit)
                val arr = res.optJSONArray("messages") ?: res.optJSONArray("items") ?: JSONArray()
                if (arr.length() > 0) Cache.saveMessages(app, chatId, arr)
            } catch (_: Exception) {}
        }
    }

    private fun warmMedia(ctx: Context, chat: org.json.JSONObject, msgs: JSONArray) {
        try {
            val av = chat.optString("avatar", "")
            if (av.isNotBlank() && av != "null") Media.fileFor(ctx, av)
            val peer = chat.optJSONObject("peer")
            val pav = peer?.optString("avatar", "") ?: ""
            if (pav.isNotBlank() && pav != "null") Media.fileFor(ctx, pav)
        } catch (e: Exception) {
        }
        val seenAv = HashSet<String>()
        var j = msgs.length() - 1
        while (j >= 0 && seenAv.size < 30) {
            val m = msgs.optJSONObject(j)
            j--
            val a = m?.optString("authorAvatar", "") ?: ""
            if (a.isBlank() || a == "null" || !seenAv.add(a)) continue
            try { Media.fileFor(ctx, a) } catch (e: Exception) { }
        }
        var i = msgs.length() - 1
        var got = 0
        val cap = if (App.tier == App.TIER_LOW) 16 else 40
        while (i >= 0 && got < cap) {
            val m = msgs.optJSONObject(i)
            i--
            val media = m?.optJSONObject("media") ?: continue
            val kind = media.optString("kind", "")
            if (kind == "videonote") continue
            val size = media.optLong("size", 0L)
            if (size > 12_000_000L) continue
            val url = media.optString("url", "")
            if (url.isBlank()) continue
            try { Media.fileFor(ctx, url); got++ } catch (e: Exception) { }
        }
    }
}
