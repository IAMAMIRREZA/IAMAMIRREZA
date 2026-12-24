package ir.local.messenger

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/** Account-scoped disk LRU. Never evicts a pinned playback file or an in-flight .part. */
object MediaCache {
    private val lock = Any()
    private val version = java.util.concurrent.atomic.AtomicLong()
    fun epoch(): Long = version.get()
    fun commit(context: Context, tmp: File, target: File, epoch: Long, account: String, chatId: String?): Boolean = synchronized(lock) {
        if (epoch != version.get() || account != MediaSettings.scope() || !tmp.renameTo(target)) return@synchronized false
        record(context, target, chatId)
        true
    }
    private val pins = ConcurrentHashMap<String, Int>()
    private val stripes = Array(32) { Any() }
    private var cachedDir: File? = null
    private var cachedDirScope = ""
    private var lastTrimAt = 0L

    fun key(url: String): String = MediaSettings.digest(url)
    fun transferLock(url: String): Any = stripes[(url.hashCode() and Int.MAX_VALUE) % stripes.size]

    fun dir(context: Context): File {
        val s = MediaSettings.scope()
        if (s == cachedDirScope && cachedDir != null) return cachedDir!!
        val d = File(context.filesDir, "media-v2/" + s).apply { mkdirs() }
        cachedDir = d
        cachedDirScope = s
        return d
    }

    fun file(context: Context, url: String): File = File(dir(context), key(url))
    private fun metadata(file: File): File = File(file.parentFile, file.name + ".meta")
    private fun readMeta(file: File): JSONObject = try { JSONObject(metadata(file).readText()) } catch (_: Exception) { JSONObject() }
    private fun writeMeta(file: File, obj: JSONObject) {
        val target = metadata(file)
        val tmp = File(target.path + ".tmp")
        try { tmp.writeText(obj.toString()); if (!tmp.renameTo(target)) tmp.delete() } catch (_: Exception) { tmp.delete() }
    }
    fun peek(context: Context, url: String, touch: Boolean = true): File? = synchronized(lock) {
        val f = file(context, url)
        if (!f.isFile || f.length() <= 0L) return@synchronized null
        val ttl = MediaSettings.ttlMs(context)
        if (ttl > 0L && System.currentTimeMillis() - f.lastModified() >= ttl && !pins.containsKey(f.path)) {
            remove(f); return@synchronized null
        }
        if (touch && (System.currentTimeMillis() - f.lastModified() > 86400000L)) {
            try { f.setLastModified(System.currentTimeMillis()) } catch (_: Exception) {}
        }
        f
    }
    fun record(context: Context, file: File, chatId: String? = null, runTrim: Boolean = false) = synchronized(lock) {
        val meta = readMeta(file)
        var dirty = false
        if (!chatId.isNullOrBlank()) {
            val chat = key(chatId)
            val old = meta.optJSONArray("chats") ?: JSONArray()
            val ids = (0 until old.length()).map { old.optString(it) }.filter { it.isNotBlank() }.toMutableSet()
            if (!ids.contains(chat)) {
                ids.add(chat)
                meta.put("chats", JSONArray(ids.toList().takeLast(64)))
                dirty = true
            }
        }
        if (dirty || !meta.has("bytes")) {
            meta.put("bytes", file.length())
            file.setLastModified(System.currentTimeMillis())
            writeMeta(file, meta)
        }
        val now = System.currentTimeMillis()
        if (runTrim && (now - lastTrimAt > 600_000L)) {
            lastTrimAt = now
            Thread({ synchronized(lock) { trimLocked(context, setOf(file.path)) } }, "media-trim").start()
        }
    }
    fun tagChat(context: Context, url: String, chatId: String) {
        val f = peek(context, url, false) ?: return
        record(context, f, chatId, false)
    }
    fun pin(file: File): AutoCloseable {
        synchronized(lock) { pins[file.path] = (pins[file.path] ?: 0) + 1 }
        return object : AutoCloseable {
            private var closed = false
            override fun close() = synchronized(lock) {
                if (!closed) {
                    val n = (pins[file.path] ?: 1) - 1
                    if (n <= 0) pins.remove(file.path) else pins[file.path] = n
                    closed = true
                }
            }
        }
    }
    private fun entries(context: Context): List<File> = (dir(context).listFiles() ?: emptyArray())
        .filter { it.isFile && it.name.matches(Regex("[a-f0-9]{64}")) }
    private fun remove(file: File): Boolean {
        val ok = !file.exists() || file.delete()
        if (ok) metadata(file).delete()
        return ok
    }
    fun drop(context: Context, url: String) = synchronized(lock) {
        // Invalidate in-flight writes without ever blocking the UI on network IO.
        version.incrementAndGet()
        // Explicit deletion (including timed-media expiry) wins over cache pins.
        remove(file(context, url))
    }
    fun bytes(context: Context): Long = synchronized(lock) { entries(context).sumOf { it.length() } }
    fun chatBytes(context: Context, chatId: String): Long = synchronized(lock) {
        val id = key(chatId)
        entries(context).filter { chats(it).contains(id) }.sumOf { it.length() }
    }
    private fun chats(file: File): Set<String> {
        val arr = readMeta(file).optJSONArray("chats") ?: return emptySet()
        return (0 until arr.length()).map { arr.optString(it) }.toSet()
    }
    fun clearChat(context: Context, chatId: String) = synchronized(lock) {
        version.incrementAndGet()
        val id = key(chatId)
        entries(context).filter { id in chats(it) && !pins.containsKey(it.path) }.forEach { remove(it) }
    }
    fun clear(context: Context) = synchronized(lock) {
        version.incrementAndGet()
        entries(context).filter { !pins.containsKey(it.path) }.forEach { remove(it) }
    }
    fun trim(context: Context) = synchronized(lock) { trimLocked(context, emptySet()) }
    private fun trimLocked(context: Context, protected: Set<String>) {
        val now = System.currentTimeMillis()
        val ttl = MediaSettings.ttlMs(context)
        val files = entries(context).sortedBy { it.lastModified() }
        fun evictable(f: File) = f.path !in protected && !pins.containsKey(f.path)
        if (ttl > 0L) files.filter { now - it.lastModified() >= ttl && evictable(it) }.forEach { remove(it) }
        val chatTotals = HashMap<String, Long>()
        val owners = files.associateWith { chats(it) }
        for (f in files.filter { it.exists() }) for (chat in owners[f].orEmpty()) chatTotals[chat] = (chatTotals[chat] ?: 0L) + f.length()
        val perChat = MediaSettings.perChatBytes(context)
        var total = files.filter { it.exists() }.sumOf { it.length() }
        val cap = MediaSettings.mediaCapBytes()
        for (f in files) {
            if (!f.exists() || !evictable(f)) continue
            val overChat = owners[f].orEmpty().any { (chatTotals[it] ?: 0L) > perChat }
            if (total <= cap && !overChat) continue
            val n = f.length()
            if (remove(f)) {
                total -= n
                for (chat in owners[f].orEmpty()) chatTotals[chat] = ((chatTotals[chat] ?: 0L) - n).coerceAtLeast(0L)
            }
        }
        // Only abandoned transfer debris, not live downloads.
        dir(context).listFiles()?.filter { (it.name.endsWith(".part") || it.name.endsWith(".tmp")) && now - it.lastModified() > 86_400_000L }
            ?.forEach { it.delete() }
    }
}
