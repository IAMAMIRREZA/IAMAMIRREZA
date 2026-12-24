package ir.local.messenger

import android.content.Context
import android.content.SharedPreferences
import java.security.MessageDigest

/** Shared contract for native settings, media storage and coordinator-owned UI. */
object MediaSettings {
    const val PREFS = "messenger.media.v1"
    const val AUTO_SAVE = "autoSaveIncoming" // Boolean, explicit opt-in; default false
    const val AUTO_SAVE_WIFI = "autoSaveWifiOnly" // Boolean; default true
    const val AUTO_SAVE_MAX_MB = "autoSaveMaxMb" // Int, 1..512; default 64
    const val CACHE_TTL_DAYS = "cacheTtlDays" // Int, 0..365; default 30; 0 disables TTL
    const val CHAT_CACHE_MB = "chatCacheCapMb" // Int, 8..2048; default 128
    const val MESSAGE_CACHE_MB = "messageCacheCapMb" // Int, 4..256; default 32
    const val MESSAGE_TTL_DAYS = "messageCacheTtlDays" // Int, 0..365; default 30
    const val MESSAGE_ROWS = "messageCacheRowsPerChat" // Int, 50..2000; default 400
    private const val MB = 1024L * 1024L

    fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun autoSave(context: Context): Boolean = prefs(context).getBoolean(AUTO_SAVE, true)
    fun wifiOnly(context: Context): Boolean = prefs(context).getBoolean(AUTO_SAVE_WIFI, false)
    fun autoSaveMaxBytes(context: Context): Long = prefs(context).getInt(AUTO_SAVE_MAX_MB, 64).coerceIn(1, 512) * MB
    fun mediaCapBytes(): Long = Store.mediaCapMb.let { if (it <= 0) 512 else it }.coerceIn(32, 8192) * MB
    fun perChatBytes(context: Context): Long = prefs(context).getInt(CHAT_CACHE_MB, 256).coerceIn(8, 2048) * MB
    fun messageCapBytes(context: Context): Long = prefs(context).getInt(MESSAGE_CACHE_MB, 64).coerceIn(4, 512) * MB
    fun messageRows(context: Context): Int = prefs(context).getInt(MESSAGE_ROWS, 1000).coerceIn(50, 4000)
    fun ttlMs(context: Context, messages: Boolean = false): Long =
        prefs(context).getInt(if (messages) MESSAGE_TTL_DAYS else CACHE_TTL_DAYS, 30).coerceIn(0, 365) * 86_400_000L
    fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 255) }
    private var cachedScope = ""
    private var cachedScopeKey = ""

    fun scope(): String {
        val currentKey = Store.server.trim().trimEnd('/') + "\n" + (Store.userId ?: "signed-out")
        if (currentKey == cachedScopeKey && cachedScope.isNotEmpty()) return cachedScope
        val s = digest(currentKey)
        cachedScopeKey = currentKey
        cachedScope = s
        return s
    }
}
