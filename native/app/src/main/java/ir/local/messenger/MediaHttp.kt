package ir.local.messenger

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Auth-aware bounded atomic downloads. Session headers never cross origins. */
object MediaHttp {
    fun absolute(raw: String): String? = try {
        when (Uri.parse(raw).scheme?.lowercase()) {
            "http", "https" -> raw
            null, "" -> Api.abs(if (raw.startsWith('/')) raw else "/$raw")
            else -> null
        }
    } catch (_: Exception) { null }
    private fun origin(u: URL): String = u.protocol.lowercase() + "://" + u.host.lowercase() + ":" +
        (if (u.port >= 0) u.port else u.defaultPort)
    fun headers(full: String): Map<String, String> = try {
        val base = Api.abs("/")?.let { URL(it) }
        if (base == null || origin(URL(full)) != origin(base)) emptyMap()
        else mutableMapOf<String, String>().apply {
            Store.token?.takeIf { it.isNotBlank() }?.let { put("Authorization", "Bearer $it") }
            Store.deviceId.takeIf { it.isNotBlank() }?.let { put("X-Device-Id", it) }
        }
    } catch (_: Exception) { emptyMap() }

    /** Blocking: call from a worker thread. A null result is not a completed download. */
    fun fileFor(context: Context, raw: String, chatId: String? = null,
                maxBytes: Long = MediaSettings.mediaCapBytes()): File? {
        if (raw.isBlank()) return null
        val app = context.applicationContext
        val account = MediaSettings.scope()
        val limit = minOf(maxBytes, MediaSettings.mediaCapBytes()).coerceAtLeast(1L)
        synchronized(MediaCache.transferLock(raw)) {
            val epoch = MediaCache.epoch()
            MediaCache.peek(app, raw)?.let {
                if (it.length() > limit) return null
                if (!chatId.isNullOrBlank()) MediaCache.tagChat(app, raw, chatId)
                return it
            }
            val target = MediaCache.file(app, raw)
            val tmp = File(target.path + ".part")
            var success = false
            try {
                val uri = Uri.parse(raw)
                when (uri.scheme?.lowercase()) {
                    "content" -> app.contentResolver.openInputStream(uri)?.use { copy(it, tmp, limit, -1L) } ?: return null
                    "file" -> {
                        val path = uri.path ?: return null
                        File(path).inputStream().use { copy(it, tmp, limit, File(path).length()) }
                    }
                    else -> {
                        var next = URL(absolute(raw) ?: return null)
                        var downloaded = false
                        for (hop in 0..5) {
                            val conn = next.openConnection() as? HttpURLConnection ?: return null
                            try {
                                if (account != MediaSettings.scope() || epoch != MediaCache.epoch()) return null
                                conn.connectTimeout = 12_000; conn.readTimeout = 30_000
                                conn.instanceFollowRedirects = false; conn.useCaches = false
                                conn.setRequestProperty("Accept-Encoding", "identity")
                                for ((k, v) in headers(next.toString())) conn.setRequestProperty(k, v)
                                val code = conn.responseCode
                                if (code in setOf(301, 302, 303, 307, 308)) {
                                    if (hop >= 5) return null
                                    val location = conn.getHeaderField("Location") ?: return null
                                    val redirected = URL(next, location)
                                    if (redirected.protocol !in setOf("https", "http") ||
                                        (next.protocol == "https" && redirected.protocol != "https")) return null
                                    next = redirected; continue
                                }
                                if (code !in 200..299 || code == 204 || code == 206) return null
                                val type = (conn.contentType ?: "").lowercase()
                                if (type.contains("text/html") || type.contains("application/json") || type.contains("text/plain")) return null
                                val expected = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                                if (expected > limit) return null
                                NetworkMeter.input(app, conn.inputStream, "media").use { copy(it, tmp, limit, expected) }
                                downloaded = true; break
                            } catch (_: Exception) {
                                try { conn.disconnect() } catch (_: Exception) {}
                            }
                        }
                        if (!downloaded) return null
                    }
                }
                if (tmp.length() <= 0L || !MediaCache.commit(app, tmp, target, epoch, account, chatId)) return null
                success = true
                return target
            } catch (_: Exception) { return null }
            finally { if (!success) tmp.delete() }
        }
    }
    private fun copy(input: InputStream, output: File, limit: Long, expected: Long) {
        require(expected <= limit) { "Media exceeds storage limit" }
        var count = 0L
        FileOutputStream(output).use { out ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                if (Thread.currentThread().isInterrupted) throw java.io.InterruptedIOException()
                val n = input.read(buf)
                if (n < 0) break
                if (n == 0) continue
                count += n
                if (count > limit) throw java.io.IOException("Media exceeds storage limit")
                out.write(buf, 0, n)
            }
            if (count <= 0L || (expected >= 0L && expected != count)) throw java.io.IOException("Incomplete media")
            out.flush(); out.fd.sync()
        }
    }
}
