package ir.local.messenger

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

object UploadCoordinator {

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val activeUploads = ConcurrentHashMap<String, UploadTask>()
    var onProgressChanged: ((chatId: String, percent: Int) -> Unit)? = null
    var onUploadSuccess: ((chatId: String) -> Unit)? = null

    class UploadTask(
        val chatId: String,
        val kind: String = "photo",
        var percent: Int = 0,
        var job: Job? = null,
        val isCancelled: AtomicBoolean = AtomicBoolean(false),
        var sentSeq: Int = 0
    )

    fun hasActiveUploads(): Boolean = activeUploads.isNotEmpty()

    fun overallProgress(): Int {
        if (activeUploads.isEmpty()) return 100
        return (activeUploads.values.map { it.percent }.average()).toInt().coerceIn(0, 100)
    }

    fun currentKind(chatId: String): String? =
        activeUploads.values.firstOrNull { it.chatId == chatId }?.kind

    fun isUploading(chatId: String): Boolean = activeUploads.values.any { it.chatId == chatId }

    fun currentProgress(chatId: String): Int =
        activeUploads.values.firstOrNull { it.chatId == chatId }?.percent ?: 0

    fun cancel(chatId: String, context: Context? = null) {
        val targets = activeUploads.filter { it.value.chatId == chatId }
        for ((tid, task) in targets) {
            task.isCancelled.set(true)
            try { task.job?.cancel() } catch (_: Exception) {}
            val seq = task.sentSeq
            if (seq > 0) {
                scope.launch {
                    try { Api.deleteMessages(chatId, listOf(seq), true) } catch (_: Exception) {}
                }
            }
            activeUploads.remove(tid)
        }
        onProgressChanged?.invoke(chatId, 100)
        context?.let { ctx ->
            if (hasActiveUploads()) {
                UploadService.update(ctx)
            } else {
                UploadService.stop(ctx)
            }
        }
    }

    fun cancelAll(context: Context) {
        for ((_, task) in activeUploads) {
            task.isCancelled.set(true)
            try { task.job?.cancel() } catch (_: Exception) {}
            val seq = task.sentSeq
            val cid = task.chatId
            if (seq > 0 && cid.isNotBlank()) {
                scope.launch {
                    try { Api.deleteMessages(cid, listOf(seq), true) } catch (_: Exception) {}
                }
            }
        }
        activeUploads.clear()
        UploadService.stop(context)
    }

    fun displayName(context: Context, uri: Uri): String {
        var name = uri.lastPathSegment?.takeIf { it.isNotBlank() } ?: "file"
        try {
            context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && c.moveToFirst()) {
                    val v = c.getString(idx)
                    if (!v.isNullOrBlank()) name = v
                }
            }
        } catch (_: Exception) {}
        return name
    }

    fun uploadMedia(
        context: Context,
        chatId: String,
        uri: Uri,
        caption: String,
        kind: String = "image",
        spoiler: Boolean = false,
        qual: String = "compress",
        isSecret: Boolean = false
    ) {
        val app = context.applicationContext
        val taskId = "up_" + System.currentTimeMillis() + "_" + uri.hashCode()
        val pingKind = when (kind) {
            "video" -> "video"
            "file" -> "file"
            "voice" -> "voice"
            else -> "photo"
        }
        val task = UploadTask(chatId, pingKind)
        activeUploads[taskId] = task
        onProgressChanged?.invoke(chatId, 0)
        UploadService.start(app)

        var name = displayName(app, uri)
        scope.launch {
            try {
                Api.typing(chatId, pingKind)
            } catch (_: Exception) {}
        }

        task.job = scope.launch {
            var success = false
            try {
                if (task.isCancelled.get() || !isActive) return@launch
                onProgressChanged?.invoke(chatId, 5)
                val shouldCompress = (kind == "image" && qual != "file")
                val compressed = if (shouldCompress) {
                    try { Media.compressForSend(app, uri) } catch (_: Throwable) { null }
                } else null

                if (task.isCancelled.get() || !isActive) return@launch

                val buf: ByteArray? = compressed ?: try {
                    app.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                } catch (_: Exception) { null }

                if (compressed != null && (name.endsWith(".png", true) || !name.contains("."))) {
                    name = name.substringBeforeLast(".") + ".jpg"
                }

                if (task.isCancelled.get() || !isActive) return@launch

                if (buf != null && buf.isNotEmpty()) {
                    val res = if (isSecret) {
                        SecretMedia14024.upload(app, chatId, buf.inputStream(), name) { pct ->
                            if (!task.isCancelled.get() && isActive) {
                                val scaled = 10 + (pct * 85 / 100)
                                task.percent = scaled
                                onProgressChanged?.invoke(chatId, scaled)
                                UploadService.update(app)
                            }
                        }
                    } else {
                        Api.upload(buf, name) { pct ->
                            if (!task.isCancelled.get() && isActive) {
                                val scaled = 10 + (pct * 85 / 100)
                                task.percent = scaled
                                onProgressChanged?.invoke(chatId, scaled)
                                UploadService.update(app)
                            }
                        }
                    }

                    if (task.isCancelled.get() || !isActive) return@launch

                    val url = res.optString("url", "")
                    if (url.isNotBlank()) {
                        try {
                            MediaCache.file(app, url).writeBytes(buf)
                        } catch (_: Exception) {}
                        val mediaObj = JSONObject().apply {
                            put("url", url)
                            put("kind", if (qual == "file") "file" else kind)
                            put("name", name)
                            put("size", buf.size)
                            if (spoiler) put("spoiler", true)
                        }
                        if (task.isCancelled.get() || !isActive) return@launch
                        task.percent = 98
                        onProgressChanged?.invoke(chatId, 98)

                        val sendRes = Api.sendMedia(chatId, caption, mediaObj)
                        val seq = sendRes.optInt("seq", 0)
                        task.sentSeq = seq

                        if (task.isCancelled.get() || !isActive) {
                            if (seq > 0) {
                                Api.deleteMessages(chatId, listOf(seq), true)
                            }
                            return@launch
                        }
                        success = true
                    }
                }
            } catch (_: Exception) {
            } finally {
                activeUploads.remove(taskId)
                onProgressChanged?.invoke(chatId, 100)
                if (success && !task.isCancelled.get()) {
                    onUploadSuccess?.invoke(chatId)
                }
                if (hasActiveUploads()) {
                    UploadService.update(app)
                } else {
                    UploadService.stop(app)
                }
            }
        }
    }

    fun uploadAlbum(
        context: Context,
        chatId: String,
        uris: List<Uri>,
        caption: String,
        isSecret: Boolean = false,
        qual: String = "compress"
    ) {
        val app = context.applicationContext
        val taskId = "album_" + System.currentTimeMillis()
        val task = UploadTask(chatId, "photo")
        activeUploads[taskId] = task
        onProgressChanged?.invoke(chatId, 0)
        UploadService.start(app)

        val itemsToUpload = ArrayList<Pair<String, ByteArray>>()
        for (u in uris) {
            try {
                var n = displayName(app, u)
                val comp = if (qual != "file") {
                    try { Media.compressForSend(app, u) } catch (_: Throwable) { null }
                } else null
                val b = comp ?: app.contentResolver.openInputStream(u)?.use { it.readBytes() }
                if (comp != null && (n.endsWith(".png", true) || !n.contains("."))) {
                    n = n.substringBeforeLast(".") + ".jpg"
                }
                if (b != null && b.isNotEmpty()) {
                    itemsToUpload.add(Pair(n, b))
                }
            } catch (_: Exception) {}
        }

        scope.launch {
            try {
                Api.typing(chatId, "photo")
            } catch (_: Exception) {}
        }

        task.job = scope.launch {
            var success = false
            try {
                if (task.isCancelled.get() || !isActive) return@launch
                val albumItems = JSONArray()
                val totalCount = itemsToUpload.size
                for (i in itemsToUpload.indices) {
                    if (task.isCancelled.get() || !isActive) return@launch
                    val (name, raw) = itemsToUpload[i]
                    val res = if (isSecret) {
                        SecretMedia14024.upload(app, chatId, raw.inputStream(), name) { pct ->
                            if (!task.isCancelled.get() && isActive) {
                                val overall = if (totalCount > 0) ((i * 100 + pct) / totalCount).coerceIn(0, 100) else 100
                                task.percent = overall
                                onProgressChanged?.invoke(chatId, overall)
                                UploadService.update(app)
                            }
                        }
                    } else {
                        Api.upload(raw, name) { pct ->
                            if (!task.isCancelled.get() && isActive) {
                                val overall = if (totalCount > 0) ((i * 100 + pct) / totalCount).coerceIn(0, 100) else 100
                                task.percent = overall
                                onProgressChanged?.invoke(chatId, overall)
                                UploadService.update(app)
                            }
                        }
                    }
                    if (task.isCancelled.get() || !isActive) return@launch
                    val url = res.optString("url", "")
                    if (url.isNotBlank()) {
                        try {
                            MediaCache.file(app, url).writeBytes(raw)
                        } catch (_: Exception) {}
                        albumItems.put(JSONObject().apply {
                            put("url", url)
                            put("kind", "image")
                            put("name", name)
                            put("size", raw.size)
                        })
                    }
                }

                if (task.isCancelled.get() || !isActive) return@launch

                if (albumItems.length() > 0) {
                    val albumMedia = JSONObject().apply {
                        put("kind", "album")
                        put("items", albumItems)
                    }
                    val sendRes = Api.sendMedia(chatId, caption, albumMedia)
                    val seq = sendRes.optInt("seq", 0)
                    task.sentSeq = seq

                    if (task.isCancelled.get() || !isActive) {
                        if (seq > 0) Api.deleteMessages(chatId, listOf(seq), true)
                        return@launch
                    }
                    success = true
                }
            } catch (_: Exception) {
            } finally {
                activeUploads.remove(taskId)
                onProgressChanged?.invoke(chatId, 100)
                if (success && !task.isCancelled.get()) {
                    onUploadSuccess?.invoke(chatId)
                }
                if (hasActiveUploads()) {
                    UploadService.update(app)
                } else {
                    UploadService.stop(app)
                }
            }
        }
    }
}
