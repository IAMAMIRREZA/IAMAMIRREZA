package ir.local.messenger

import android.content.Context
import android.content.SharedPreferences
import android.net.TrafficStats
import android.os.Process
import org.json.JSONArray
import java.io.File

/** Device preferences only. No tokens, lock state, or server-side deletion here. */
object NativeSettingsData {
    private var uiPrefs: SharedPreferences? = null
    fun initialize(ctx: Context) {
        if (uiPrefs == null) uiPrefs = ctx.applicationContext.getSharedPreferences("messenger.native.ui.v1", Context.MODE_PRIVATE)
    }
    val powerSavingEnabled: Boolean get() = uiPrefs?.getBoolean("powerSaving", false) ?: false
    fun setPowerSaving(ctx: Context, on: Boolean) {
        initialize(ctx)
        uiPrefs?.edit()?.putBoolean("powerSaving", on)?.apply()
    }

    /** Shared contract with the media/cache implementation; existing keys are preserved. */
    fun media(ctx: Context): SharedPreferences = ctx.applicationContext.getSharedPreferences("messenger.media.v1", Context.MODE_PRIVATE)

    data class ChatCache(val id: String, val title: String, val type: String, val bytes: Long, val messageCount: Int)
    data class Storage(val media: Long, val messages: Long, val temporary: Long, val available: Long, val chats: List<ChatCache>) {
        val total: Long get() = media + messages + temporary
    }

    private fun size(file: File): Long {
        if (!file.exists()) return 0L
        if (file.isFile) return file.length()
        var bytes = 0L
        for (child in file.listFiles() ?: emptyArray()) {
            // Never walk a symbolic link outside the app cache tree.
            if (child.canonicalFile.parentFile == file.canonicalFile) bytes += size(child)
        }
        return bytes
    }

    private fun historyFile(ctx: Context, chatId: String): File {
        return File(File(ctx.filesDir,"cache-v2/"+MediaSettings.scope()),"chat_"+MediaSettings.digest(chatId)+".json")
    }

    /** Run off the UI thread. This reads file sizes, never message contents into a report. */
    fun storage(ctx: Context): Storage {
        val chats = Cache.loadChats(ctx) ?: JSONArray()
        val perChat = ArrayList<ChatCache>()
        for (i in 0 until chats.length()) {
            val row = chats.optJSONObject(i) ?: continue
            val id = row.optString("id")
            if (id.isBlank() || row.optBoolean("secret")) continue
            val file = historyFile(ctx, id)
            val n = if (file.exists()) Cache.loadMessages(ctx, id)?.length() ?: 0 else 0
            if (n > 0) perChat.add(ChatCache(id, row.optString("title"), row.optString("type", "private"), Cache.chatBytes(ctx,id)+MediaCache.chatBytes(ctx,id), n))
        }
        val legacyMedia = size(File(ctx.cacheDir, "media"))
        return Storage(
            Media.storeBytes(ctx), Cache.bytes(ctx),
            (size(ctx.cacheDir) - legacyMedia).coerceAtLeast(0L), ctx.filesDir.usableSpace,
            perChat.sortedByDescending { it.bytes }
        )
    }

    /** Clear this conversation's downloaded copy, not its server history. */
    fun clearChat(ctx: Context, chatId: String, includeAttachments: Boolean) {
        val scope = Notice.scope()
        if (includeAttachments) {
            MediaCache.clearChat(ctx,chatId)
            val messages = Cache.loadMessages(ctx, chatId) ?: JSONArray()
            val urls = LinkedHashSet<String>()
            for (i in 0 until messages.length()) {
                val media = messages.optJSONObject(i)?.optJSONObject("media") ?: continue
                for (key in listOf("url", "thumb", "thumbnail")) {
                    val url = media.optString(key)
                    if (url.isNotBlank() && url != "null") urls.add(url)
                }
            }
            for (url in urls) {
                if (Notice.scope() != scope) return
                Media.forget(ctx, url)
                Api.abs(url)?.takeIf { it != url }?.let { Media.forget(ctx, it) }
            }
        }
        // Public Cache API updates its in-memory mirror too; don't unlink live cache files.
        if (Notice.scope() == scope) Cache.saveMessages(ctx, chatId, JSONArray())
    }

    fun historyDays(ctx: Context, type: String): Int = media(ctx).getInt("historyDays." + type, -1)
    fun setHistoryDays(ctx: Context, type: String, days: Int) {
        media(ctx).edit().putInt("historyDays." + type, days).apply()
    }

    /** Per-type retention is an additional ceiling on the global history cache TTL. */
    fun applyHistoryRetention(ctx: Context) {
        val scope = Notice.scope()
        val chats = Cache.loadChats(ctx) ?: return
        val global = media(ctx).getInt("messageCacheTtlDays", 30).coerceAtLeast(0)
        val now = System.currentTimeMillis()
        for (i in 0 until chats.length()) {
            if (Notice.scope() != scope) return
            val row = chats.optJSONObject(i) ?: continue
            val id = row.optString("id")
            if (id.isBlank() || id == Store.activeChatId || row.optBoolean("secret")) continue
            val type = when (row.optString("type")) { "channel" -> "channel"; "group", "super" -> "group"; else -> "private" }
            val own = historyDays(ctx, type)
            val days = if (own < 0) global else if (global == 0) own else minOf(own, global)
            if (days <= 0) continue
            val file = historyFile(ctx, id)
            if (file.isFile && file.length() > 2 && now - file.lastModified() > days * 86_400_000L) {
                clearChat(ctx, id, false)
            }
        }
    }

    data class Traffic(val received: Long, val sent: Long, val since: Long, val supported: Boolean)

    /** Android UID counters include all accounts and network types. Not fabricated per-request data. */
    @Synchronized
    fun traffic(ctx: Context, reset: Boolean = false): Traffic {
        initialize(ctx)
        val prefs = uiPrefs ?: return Traffic(0, 0, 0, false)
        val rx = TrafficStats.getUidRxBytes(Process.myUid())
        val tx = TrafficStats.getUidTxBytes(Process.myUid())
        if (rx < 0 || tx < 0) return Traffic(0, 0, 0, false)
        val now = System.currentTimeMillis()
        val initialized = prefs.contains("traffic.lastRx") && !reset
        val lastRx = prefs.getLong("traffic.lastRx", rx)
        val lastTx = prefs.getLong("traffic.lastTx", tx)
        val received = if (!initialized) 0 else prefs.getLong("traffic.rx", 0) + if (rx >= lastRx) rx - lastRx else rx
        val sent = if (!initialized) 0 else prefs.getLong("traffic.tx", 0) + if (tx >= lastTx) tx - lastTx else tx
        val since = if (initialized) prefs.getLong("traffic.since", now) else now
        prefs.edit().putLong("traffic.lastRx", rx).putLong("traffic.lastTx", tx)
            .putLong("traffic.rx", received).putLong("traffic.tx", sent).putLong("traffic.since", since).apply()
        return Traffic(received, sent, since, true)
    }
}
