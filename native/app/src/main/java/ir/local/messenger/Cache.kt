package ir.local.messenger

import android.content.Context
import org.json.JSONArray
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/** Bounded account-scoped offline cache. Existing caller signatures remain compatible. */
object Cache {
    private const val CHATS = "chats.json"
    private data class Entry(val text: String, val at: Long)
    private val memory = ConcurrentHashMap<String, Entry>()
    private val generation = AtomicLong()
    private val diskLock = Any()
    private val io = Executors.newSingleThreadExecutor { r -> Thread(r, "cache-io").apply { isDaemon = true; priority = Thread.MIN_PRIORITY } }
    private fun dir(context: Context): File = File(context.filesDir, "cache-v2/" + MediaSettings.scope()).apply { mkdirs() }
    private fun name(chatId: String) = "chat_" + MediaSettings.digest(chatId) + ".json"
    private fun memKey(file: File) = file.absolutePath
    private fun alive(context: Context, at: Long): Boolean {
        val ttl = MediaSettings.ttlMs(context, true)
        return ttl == 0L || System.currentTimeMillis() - at < ttl
    }
    private fun clone(text: String): JSONArray? = try { JSONArray(text) } catch (_: Exception) { null }
    private fun putMemory(file: File, text: String, at: Long = System.currentTimeMillis()) {
        memory[memKey(file)] = Entry(text, at)
        while (memory.size > 80) memory.entries.minByOrNull { it.value.at }?.let { memory.remove(it.key, it.value) } ?: break
    }
    private fun write(context: Context, file: File, text: String) {
        putMemory(file, text)
        val token = generation.get()
        val scope = MediaSettings.scope()
        val app = context.applicationContext
        io.execute {
            synchronized(diskLock) {
                if (token != generation.get() || scope != MediaSettings.scope()) return@synchronized
                val tmp = File(file.path + ".part")
                try {
                    tmp.outputStream().use { out -> out.write(text.toByteArray(Charsets.UTF_8)); out.flush() }
                    if (!tmp.renameTo(file)) tmp.delete()
                    trimLocked(app)
                } catch (_: Exception) { tmp.delete() }
            }
        }
    }
    private fun read(context: Context, file: File): JSONArray? {
        val hit = memory[memKey(file)]
        if (hit != null && alive(context, hit.at)) return clone(hit.text)
        return synchronized(diskLock) {
            val hit2 = memory[memKey(file)]
            if (hit2 != null && alive(context, hit2.at)) return@synchronized clone(hit2.text)
            memory.remove(memKey(file))
            if (!file.isFile || !alive(context, file.lastModified()) || file.length() > MediaSettings.messageCapBytes(context)) {
                file.delete(); return@synchronized null
            }
            try {
                val text = file.readText()
                val result = clone(text) ?: return@synchronized null
                putMemory(file, text, file.lastModified())
                result
            } catch (_: Exception) { null }
        }
    }
    fun saveChats(context: Context, chats: JSONArray) {
        val text = chats.toString()
        if (text.toByteArray(Charsets.UTF_8).size > MediaSettings.messageCapBytes(context)) return
        write(context, File(dir(context), CHATS), text)
    }
    fun loadChats(context: Context): JSONArray? = read(context, File(dir(context), CHATS))

    /** Pass allowCache=false for secret conversations. Timed/view-once payloads are always excluded. */
    fun saveMessages(context: Context, chatId: String, messages: JSONArray, allowCache: Boolean = true) {
        if (!allowCache) { clearChat(context, chatId); return }
        val maxRows = MediaSettings.messageRows(context)
        val maxBytes = minOf(MediaSettings.messageCapBytes(context) / 4L, 4L * 1024L * 1024L)
        var size = 2L
        val selected = ArrayList<Any>()
        for (i in messages.length() - 1 downTo 0) {
            if (selected.size >= maxRows) break
            val obj = messages.optJSONObject(i) ?: continue
            val media = obj.optJSONObject("media")
            if (obj.optBoolean("secret", false) || media?.optBoolean("once", false) == true ||
                (media?.optInt("ttl", 0) ?: 0) > 0 || media?.optBoolean("burned", false) == true) continue
            val text = obj.toString()
            val n = text.toByteArray(Charsets.UTF_8).size + 1L
            if (n > maxBytes) continue
            if (size + n > maxBytes) break
            selected.add(obj)
            size += n
        }
        write(context, File(dir(context), name(chatId)), JSONArray(selected.asReversed()).toString())
    }
    fun loadMessages(context: Context, chatId: String): JSONArray? = read(context, File(dir(context), name(chatId)))

    fun saveChatFull(context: Context, chatId: String, data: org.json.JSONObject) {
        val file = File(dir(context), "full_" + MediaSettings.digest(chatId) + ".json")
        write(context, file, data.toString())
    }

    fun loadChatFull(context: Context, chatId: String): org.json.JSONObject? {
        val file = File(dir(context), "full_" + MediaSettings.digest(chatId) + ".json")
        return synchronized(diskLock) {
            try {
                if (file.isFile && alive(context, file.lastModified())) {
                    org.json.JSONObject(file.readText(Charsets.UTF_8))
                } else null
            } catch (_: Exception) { null }
        }
    }
    fun warm(context: Context) {
        val app = context.applicationContext
        io.execute { loadChats(app) }
    }
    fun bytes(context: Context): Long = synchronized(diskLock) {
        (dir(context).listFiles() ?: emptyArray()).filter { it.name.endsWith(".json") }.sumOf { it.length() }
    }
    fun chatBytes(context: Context, chatId: String): Long = File(dir(context), name(chatId)).length()
    fun clearChat(context: Context, chatId: String) = synchronized(diskLock) {
        generation.incrementAndGet()
        val f = File(dir(context), name(chatId))
        memory.remove(memKey(f)); f.delete()
    }
    fun trim(context: Context) = synchronized(diskLock) { trimLocked(context) }
    private fun trimLocked(context: Context) {
        val files = (dir(context).listFiles() ?: emptyArray()).filter { it.isFile && it.name.endsWith(".json") }.sortedBy { it.lastModified() }
        var used = files.sumOf { it.length() }
        val cap = MediaSettings.messageCapBytes(context)
        for (f in files) {
            if (alive(context, f.lastModified()) && used <= cap) continue
            val n = f.length()
            if (f.delete()) { used -= n; memory.remove(memKey(f)) }
        }
    }
    fun clear(context: Context) = synchronized(diskLock) {
        generation.incrementAndGet()
        memory.clear()
        (dir(context).listFiles() ?: emptyArray()).filter { it.isFile }.forEach { it.delete() }
        // Legacy account-unscoped cache is never read after upgrade.
        File(context.filesDir, "cache-v1").listFiles()?.filter { it.isFile }?.forEach { it.delete() }
    }
}
