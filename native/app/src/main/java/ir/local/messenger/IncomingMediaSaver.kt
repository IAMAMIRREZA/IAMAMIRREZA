package ir.local.messenger

import android.content.Context
import android.os.Build
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Coordinator calls only for NEW incoming messages after chat privacy is known, never history ingest. */
object IncomingMediaSaver {
    private val pending = ConcurrentHashMap.newKeySet<String>()
    private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "incoming-media-save").apply { isDaemon = true } }
    fun consider(context: Context, chatId: String, messageId: String, url: String, kind: String,
                 incoming: Boolean, secret: Boolean, once: Boolean, ttlSeconds: Int) {
        val app = context.applicationContext
        if (!incoming || secret || once || ttlSeconds > 0 || !MediaSettings.autoSave(app) || Build.VERSION.SDK_INT < 29) return
        if (url.isBlank() || chatId.isBlank() || messageId.isBlank() || kind !in setOf("image", "gif", "video", "videonote", "voice", "audio", "music")) return
        val scope = MediaSettings.scope()
        val key = MediaSettings.digest(scope + "\n" + chatId + "\n" + messageId + "\n" + url)
        val ledger = app.getSharedPreferences("messenger.saved-media.v1." + scope, Context.MODE_PRIVATE)
        if (ledger.contains(key) || !pending.add(key)) return
        io.execute {
            try {
                if (scope != MediaSettings.scope() || !MediaSettings.autoSave(app)) return@execute
                if (MediaSettings.wifiOnly(app) && NetworkMeter.network(app) != "wifi") return@execute
                val file = MediaHttp.fileFor(app, url, chatId, MediaSettings.autoSaveMaxBytes(app)) ?: return@execute
                val lease = MediaCache.pin(file)
                try {
                    if (scope != MediaSettings.scope() || !MediaSettings.autoSave(app) ||
                        (MediaSettings.wifiOnly(app) && NetworkMeter.network(app) != "wifi")) return@execute
                    if (MediaExports.saveOriginal(app, file, kind) == null) return@execute
                    val edit = ledger.edit().putLong(key, System.currentTimeMillis())
                    if (ledger.all.size >= 2000) ledger.all.entries.sortedBy { (it.value as? Long) ?: 0L }
                        .take(ledger.all.size - 1999).forEach { edit.remove(it.key) }
                    edit.apply()
                } finally { lease.close() }
            } finally { pending.remove(key) }
        }
    }
}
