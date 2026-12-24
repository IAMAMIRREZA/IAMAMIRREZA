package ir.local.messenger

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import java.io.FilterInputStream
import java.io.FilterOutputStream
import java.io.InputStream
import java.io.OutputStream

/** Counts app payload bytes, not carrier billing/wire overhead. No URLs, headers or secrets stored. */
object NetworkMeter {
    data class Usage(val network: String, val received: Long, val sent: Long)
    private const val PREFS = "messenger.network.v1"
    private val lock = Any()
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun network(context: Context): String = try {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        if (Build.VERSION.SDK_INT >= 23) {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            when {
                caps == null -> "offline"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                else -> "other"
            }
        } else {
            @Suppress("DEPRECATION") val active = cm.activeNetworkInfo
            @Suppress("DEPRECATION")
            when {
                active == null || !active.isConnected -> "offline"
                active.type == ConnectivityManager.TYPE_WIFI -> "wifi"
                active.type == ConnectivityManager.TYPE_MOBILE -> "cellular"
                else -> "other"
            }
        }
    } catch (_: Exception) { "other" }

    private class Counter(c: Context, private val direction: String, category: String) {
        private val app = c.applicationContext
        private val sp = prefs(app)
        private val prefix = MediaSettings.scope() + ":"
        private val generation = synchronized(lock) { sp.getLong(prefix + "generation", 0L) }
        private val kind = if (category in setOf("media", "api", "upload")) category else "other"
        private val net = network(app)
        private var pending = 0L
        fun add(bytes: Int) { if (bytes > 0) { pending += bytes; if (pending >= 64 * 1024L) flush() } }
        fun flush() {
            if (pending <= 0L) return
            synchronized(lock) {
                if (generation == sp.getLong(prefix + "generation", 0L)) {
                    val key = prefix + net + ":" + direction
                    val categoryKey = prefix + "category:" + kind + ":" + direction
                    val a = sp.getLong(key, 0L)
                    val b = sp.getLong(categoryKey, 0L)
                    sp.edit().putLong(key, a + pending).putLong(categoryKey, b + pending).apply()
                }
                pending = 0L
            }
        }
    }
    fun input(context: Context, source: InputStream, category: String = "api"): InputStream =
        object : FilterInputStream(source) {
            val counter = Counter(context, "rx", category)
            override fun read(): Int = `in`.read().also { if (it >= 0) counter.add(1) else counter.flush() }
            override fun read(b: ByteArray, off: Int, len: Int): Int = `in`.read(b, off, len).also {
                if (it > 0) counter.add(it) else if (it < 0) counter.flush()
            }
            override fun close() { try { super.close() } finally { counter.flush() } }
        }
    fun output(context: Context, target: OutputStream, category: String = "upload"): OutputStream =
        object : FilterOutputStream(target) {
            val counter = Counter(context, "tx", category)
            override fun write(b: Int) { out.write(b); counter.add(1) }
            override fun write(b: ByteArray, off: Int, len: Int) { out.write(b, off, len); counter.add(len) }
            override fun flush() { try { out.flush() } finally { counter.flush() } }
            override fun close() { try { super.close() } finally { counter.flush() } }
        }
    fun snapshot(context: Context): List<Usage> = synchronized(lock) {
        val sp = prefs(context)
        val p = MediaSettings.scope() + ":"
        listOf("wifi", "cellular", "other", "offline").map { Usage(it, sp.getLong(p + it + ":rx", 0L), sp.getLong(p + it + ":tx", 0L)) }
    }
    fun reset(context: Context) = synchronized(lock) {
        val sp = prefs(context)
        val p = MediaSettings.scope() + ":"
        val next = sp.getLong(p + "generation", 0L) + 1L
        val edit = sp.edit()
        sp.all.keys.filter { it.startsWith(p) }.forEach { edit.remove(it) }
        edit.putLong(p + "generation", next).apply()
    }
}
