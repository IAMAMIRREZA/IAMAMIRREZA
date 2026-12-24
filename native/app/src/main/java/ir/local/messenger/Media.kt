package ir.local.messenger

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.BitmapShader
import android.graphics.ImageDecoder
import android.graphics.Movie
import android.graphics.Shader
import android.graphics.drawable.Animatable
import android.graphics.drawable.AnimatedImageDrawable
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

object Media {

    private val main = Handler(Looper.getMainLooper())
    private var pool: ExecutorService? = null
    private var decodePool: ExecutorService? = null
    private var cache: LruCache<String, Bitmap>? = null

    @Synchronized
    private fun pool(): ExecutorService {
        val existing = pool
        if (existing != null) return existing
        val created: ExecutorService =
            Executors.newFixedThreadPool(if (App.tier == App.TIER_LOW) 3 else 6)
        pool = created
        return created
    }

    @Synchronized
    private fun decodePool(): ExecutorService {
        val existing = decodePool
        if (existing != null) return existing
        val cores = Runtime.getRuntime().availableProcessors().coerceIn(2, 6)
        val created: ExecutorService =
            Executors.newFixedThreadPool(if (App.tier == App.TIER_LOW) 2 else cores)
        decodePool = created
        return created
    }

    @Synchronized
    private fun cache(): LruCache<String, Bitmap> {
        val existing = cache
        if (existing != null) return existing
        val maxKb = (Runtime.getRuntime().maxMemory() / 1024L).toInt()
        val portion = when (App.tier) {
            App.TIER_LOW -> maxKb / 8
            App.TIER_HIGH -> maxKb / 4
            else -> maxKb / 5
        }
        val minCap = if (App.tier == App.TIER_LOW) 8192 else 24576
        val created: LruCache<String, Bitmap> =
            object : LruCache<String, Bitmap>(if (portion < minCap) minCap else portion) {
                override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
            }
        cache = created
        return created
    }

    private fun keyOf(s: String): String = MediaCache.key(s)

    fun storeBytes(ctx: Context): Long = MediaCache.bytes(ctx)

    fun forget(ctx: Context, url: String) = drop(ctx, url)

    fun clearStore(ctx: Context) {
        cache().evictAll()
        MediaCache.clear(ctx)
        // Legacy files lack an account tag. Never reuse them for another account.
        for (root in listOf(File(ctx.filesDir, "media"), File(ctx.cacheDir, "media"))) {
            try { root.listFiles()?.filter { it.isFile }?.forEach { it.delete() } } catch (_: Exception) { }
        }
    }

    fun trimStore(ctx: Context) {
        val app = ctx.applicationContext
        pool().execute { MediaCache.trim(app) }
    }

    /** Blocking; invoke from Media.run/Dispatchers.IO, not the UI thread. */
    fun fileFor(ctx: Context, url: String, chatId: String? = null): File? =
        if(url.startsWith("secret://"))SecretMedia14024.fileFor(ctx,url) else MediaHttp.fileFor(ctx, url, chatId)

    fun drop(ctx: Context, url: String) {
        if (url.isBlank()) return
        if(url.startsWith("secret://"))SecretMedia14024.forget(ctx,url)
        MediaCache.drop(ctx, url)
        cache().evictAll()
    }

    fun cachedOnly(ctx: Context, url: String): Boolean {
        if (Store.autoDownload) return false
        return !isCached(ctx, url)
    }

    fun isCached(ctx: Context, url: String): Boolean =
        if(url.startsWith("secret://"))SecretMedia14024.cached(ctx,url)!=null else url.isNotBlank() && MediaCache.peek(ctx, url, false) != null

    fun pathIfCached(ctx: Context, url: String): String? =
        if(url.startsWith("secret://"))SecretMedia14024.cached(ctx,url)?.absolutePath else if (url.isBlank()) null else MediaCache.peek(ctx, url)?.absolutePath

    fun warm(ctx: Context, url: String, then: (() -> Unit)? = null) {
        if (url.isBlank()) return
        if (isCached(ctx, url)) { then?.let { main.post(it) }; return }
        val app = ctx.applicationContext
        pool().execute {
            val f = try { fileFor(app, url) } catch (e: Exception) { null }
            if (f != null && then != null) main.post(then)
        }
    }

    private fun fadeIn(iv: ImageView) {
        if (!App.animationsEnabled) return
        iv.alpha = 0f
        iv.animate().alpha(1f).setDuration(190L).start()
    }

    private fun decode(f: File, maxPx: Int): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(f.absolutePath, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            var sample = 1
            val longest = if (bounds.outWidth > bounds.outHeight) bounds.outWidth else bounds.outHeight
            while (longest / sample > maxPx) sample *= 2
            val mime = (bounds.outMimeType ?: "").lowercase()
            val hasAlpha = mime.contains("png") || mime.contains("webp")
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = if (hasAlpha) Bitmap.Config.ARGB_8888 else Bitmap.Config.RGB_565
                inDither = true
            }
            BitmapFactory.decodeFile(f.absolutePath, opts)
        } catch (e: OutOfMemoryError) {
            null
        } catch (e: Exception) {
            null
        }
    }

    fun into(iv: ImageView, url: String, maxPx: Int = 720, force: Boolean = false, onLoaded: (() -> Unit)? = null) {
        if (iv.layerType == View.LAYER_TYPE_SOFTWARE) iv.setLayerType(View.LAYER_TYPE_NONE, null)
        val key = MediaSettings.scope() + ":" + url + "@" + maxPx
        if (iv.tag == key && iv.drawable != null) {
            onLoaded?.invoke()
            return
        }
        iv.tag = key
        val hit = cache().get(key)
        if (hit != null) {
            iv.setImageBitmap(hit)
            onLoaded?.invoke()
            return
        }
        iv.setImageBitmap(null)
        val ctx = iv.context.applicationContext
        if (!force && cachedOnly(ctx, url)) return

        decodePool().execute {
            if (iv.tag != key) return@execute
            val f = fileFor(ctx, url)
            if (iv.tag != key) return@execute
            val bmp = if (f != null) decode(f, maxPx) else null
            if (bmp != null) {
                cache().put(key, bmp)
                main.post {
                    if (iv.tag == key) {
                        iv.setImageBitmap(bmp)
                        fadeIn(iv)
                        onLoaded?.invoke()
                    }
                }
            } else {
                main.post {
                    if (iv.tag == key) {
                        onLoaded?.invoke()
                    }
                }
            }
        }
    }

    fun isVideoGif(url: String?): Boolean =
        !url.isNullOrBlank() && Regex("\\.(mp4|webm)(\\?|$)", RegexOption.IGNORE_CASE).containsMatchIn(url)

    fun frameKey(url: String, maxPx: Int): String = MediaSettings.scope() + ":frame:" + url + ":" + maxPx

    fun anyGifInto(iv: ImageView, url: String, maxPx: Int = 720, force: Boolean = false) {
        if (isVideoGif(url)) frameInto(iv, url, maxPx, force)
        else gifInto(iv, url, maxPx, force)
    }

    /**
     * Plays an animated GIF into any ImageView.
     * Android 9 and newer use the framework AnimatedImageDrawable,
     * older phones fall back to Movie inside GifDrawable.
     * If the file is not animated, the still loader takes over.
     */
    fun gifInto(iv: ImageView, url: String, maxPx: Int = 720, force: Boolean = false) {
        iv.tag = url
        val ctx = iv.context.applicationContext
        if (!force && cachedOnly(ctx, url)) return
        pool().execute {
            val f = fileFor(ctx, url)
            val d = if (f == null) null else animatedFrom(f)
            onMain {
                if (iv.tag != url) return@onMain
                if (d == null) {
                    into(iv, url, maxPx, force)
                    return@onMain
                }
                if (d is GifDrawable) {
                    iv.setLayerType(View.LAYER_TYPE_SOFTWARE, null)
                } else if (iv.layerType == View.LAYER_TYPE_SOFTWARE) {
                    iv.setLayerType(View.LAYER_TYPE_NONE, null)
                }
                iv.setImageDrawable(d)
                if (d is Animatable) d.start()
            }
        }
    }

    /** Returns an animated drawable, or null when the file is a still image. */
    fun animatedFrom(f: File): Drawable? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                val src = ImageDecoder.createSource(f)
                val d = ImageDecoder.decodeDrawable(src)
                if (d is AnimatedImageDrawable) {
                    d.repeatCount = AnimatedImageDrawable.REPEAT_INFINITE
                    return d
                }
                return null
            } catch (e: Exception) {
                // fall through to Movie
            } catch (e: OutOfMemoryError) {
                return null
            }
        }
        return try {
            val mv = Movie.decodeFile(f.absolutePath)
            if (mv != null && mv.width() > 0 && mv.duration() > 0) GifDrawable(mv) else null
        } catch (e: Exception) {
            null
        } catch (e: OutOfMemoryError) {
            null
        }
    }

    fun videoDims(ctx: Context, uri: android.net.Uri): IntArray? {
        val mr = android.media.MediaMetadataRetriever()
        return try {
            mr.setDataSource(ctx, uri)
            val w = mr.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            val h = mr.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            val rot = mr.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (w <= 0 || h <= 0) null
            else if (rot == 90 || rot == 270) intArrayOf(h, w)
            else intArrayOf(w, h)
        } catch (e: Throwable) {
            null
        } finally {
            try { mr.release() } catch (e: Throwable) { }
        }
    }

    const val SEND_MAX_EDGE = 1280

    fun compressForSend(
        ctx: Context,
        uri: android.net.Uri,
        maxEdge: Int = SEND_MAX_EDGE,
        quality: Int = 75
    ): ByteArray? {
        val rawBytes = try {
            ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        } catch (_: Throwable) { null } ?: return null
        if (rawBytes.isEmpty()) return null

        return compressBytesForSend(rawBytes, maxEdge, quality)
    }

    fun compressBytesForSend(
        rawBytes: ByteArray,
        maxEdge: Int = SEND_MAX_EDGE,
        quality: Int = 75
    ): ByteArray? {
        var bmp: Bitmap? = null
        var fin: Bitmap? = null
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
            val ow = bounds.outWidth
            val oh = bounds.outHeight
            if (ow <= 0 || oh <= 0) return null
            val mime = (bounds.outMimeType ?: "").lowercase()
            if (mime.contains("gif")) return null

            var sample = 1
            val longest = maxOf(ow, oh)
            while (longest / (sample * 2) >= maxEdge) sample *= 2

            val decodeOpts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, decodeOpts) ?: return null

            val rot = try {
                val bais = java.io.ByteArrayInputStream(rawBytes)
                val exif = android.media.ExifInterface(bais)
                when (exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL)) {
                    android.media.ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    android.media.ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    android.media.ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
            } catch (_: Throwable) { 0f }

            val bw = bmp.width
            val bh = bmp.height
            if (bw <= 0 || bh <= 0) return null
            val big = maxOf(bw, bh)
            val scale = if (big > maxEdge) maxEdge.toFloat() / big.toFloat() else 1f
            val m = Matrix()
            if (scale < 1f) m.postScale(scale, scale)
            if (rot != 0f) m.postRotate(rot)
            fin = if (m.isIdentity) bmp else Bitmap.createBitmap(bmp, 0, 0, bw, bh, m, true)

            val bos = java.io.ByteArrayOutputStream()
            fin.compress(Bitmap.CompressFormat.JPEG, quality, bos)
            val out = bos.toByteArray()
            if (out.isNotEmpty() && (out.size < rawBytes.size || scale < 1f || rot != 0f)) out else (if (out.isNotEmpty()) out else rawBytes)
        } catch (_: OutOfMemoryError) {
            null
        } catch (_: Throwable) {
            null
        } finally {
            try { if (fin != null && fin !== bmp) fin?.recycle() } catch (_: Throwable) {}
            try { bmp?.recycle() } catch (_: Throwable) {}
        }
    }

    fun loadFull(ctx: Context, url: String, maxPx: Int): Bitmap? {
        val f = fileFor(ctx, url) ?: return null
        return decode(f, maxPx)
    }

    fun run(task: () -> Unit) = pool().execute(task)

    fun onMain(task: () -> Unit) = main.post(task)

    /**
     * Telegram style stripped thumbnail: a 32px JPEG carried inside the message
     * so the receiver can show a blurred cover before downloading anything.
     */
    fun stripThumb(bytes: ByteArray): String {
        return try {
            val opts = android.graphics.BitmapFactory.Options()
            opts.inJustDecodeBounds = true
            android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
            var sample = 1
            val big = if (opts.outWidth > opts.outHeight) opts.outWidth else opts.outHeight
            while (big / sample > 64) sample *= 2
            val real = android.graphics.BitmapFactory.Options()
            real.inSampleSize = sample
            val src = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, real)
                ?: return ""
            val w = if (src.width > src.height) 32 else (32 * src.width / (if (src.height == 0) 1 else src.height))
            val h = if (src.width > src.height) (32 * src.height / (if (src.width == 0) 1 else src.width)) else 32
            val small = android.graphics.Bitmap.createScaledBitmap(
                src, if (w < 2) 2 else w, if (h < 2) 2 else h, true
            )
            val out = java.io.ByteArrayOutputStream()
            small.compress(android.graphics.Bitmap.CompressFormat.JPEG, 45, out)
            if (small !== src) src.recycle()
            small.recycle()
            "data:image/jpeg;base64," + android.util.Base64.encodeToString(
                out.toByteArray(), android.util.Base64.NO_WRAP
            )
        } catch (e: Throwable) {
            ""
        }
    }

    /** decodes a stripped thumbnail back into a soft, blurred cover bitmap */
    fun blurCover(data: String, sizePx: Int): android.graphics.Bitmap? {
        if (data.isBlank() || !data.startsWith("data:")) return null
        return try {
            val raw = data.substringAfter("base64,", "")
            if (raw.isBlank()) return null
            val b = android.util.Base64.decode(raw, android.util.Base64.DEFAULT)
            val small = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.size) ?: return null
            val ratio = if (small.width == 0) 1f else small.height.toFloat() / small.width
            val h = (sizePx * ratio).toInt()
            val cover = android.graphics.Bitmap.createScaledBitmap(
                small, sizePx, if (h < 2) 2 else h, true
            )
            small.recycle()
            cover
        } catch (e: Throwable) {
            null
        }
    }

    /** first frame of a video / round video message, cached like any image */
    fun frameInto(iv: ImageView, url: String, maxPx: Int = 480, force: Boolean = false) {
        val key = frameKey(url, maxPx)
        iv.tag = key
        val hit = cache().get(key)
        if (hit != null) {
            iv.setImageBitmap(hit)
            return
        }
        iv.setImageBitmap(null)
        val ctx = iv.context.applicationContext
        if (!force && cachedOnly(ctx, url)) return
        pool().execute {
            val f = fileFor(ctx, url)
            var bmp: Bitmap? = null
            if (f != null) {
                val mr = android.media.MediaMetadataRetriever()
                try {
                    mr.setDataSource(f.absolutePath)
                    bmp = mr.getFrameAtTime(0L)
                } catch (e: Throwable) {
                    bmp = null
                } finally {
                    try { mr.release() } catch (e: Throwable) { }
                }
            }
            if (bmp != null) {
                val big = if (bmp.width > bmp.height) bmp.width else bmp.height
                if (big > maxPx) {
                    val sc = maxPx.toFloat() / big
                    val small = Bitmap.createScaledBitmap(
                        bmp, (bmp.width * sc).toInt(), (bmp.height * sc).toInt(), true
                    )
                    if (small != bmp) bmp.recycle()
                    bmp = small
                }
                cache().put(key, bmp)
                val shot = bmp
                iv.post {
                    if (iv.tag == key) {
                        iv.setImageBitmap(shot)
                        fadeIn(iv)
                    }
                }
            }
        }
    }

    fun humanSize(bytes: Long): String {
        if (bytes <= 0) return ""
        val kb = bytes / 1024.0
        if (kb < 1024) {
            val t = String.format(java.util.Locale.US, "%.0f", kb)
            return Store.str(R.string.size_kb, Presence.faNum(t))
        }
        val mb = kb / 1024.0
        val t2 = String.format(java.util.Locale.US, "%.1f", mb)
        return Store.str(R.string.size_mb, Presence.faNum(t2))
    }

    fun avatarInto(tv: TextView, url: String?, initial: String) {
        val dens = tv.resources.displayMetrics.density
        val size = if (tv.width > 0) tv.width else (48 * dens).toInt()
        /* org.json hands back the *string* "null" for a JSON null, so a server
           answering `avatar: null` used to send us off fetching "null" */
        if (url == null || url.isBlank() || url == "null") {
            tv.tag = null
            tv.text = initial
            return
        }
        val key = MediaSettings.scope() + ":avatar:" + url + "@" + size
        tv.tag = key
        val hit = cache().get(key)
        if (hit != null) {
            tv.text = ""
            tv.background = BitmapDrawable(tv.resources, hit)
            return
        }
        tv.text = initial
        val ctx = tv.context.applicationContext
        pool().execute {
            val f = fileFor(ctx, url)
            val raw = if (f != null) decode(f, size * 2) else null
            val round = if (raw != null) circle(raw, size) else null
            if (round != null) {
                cache().put(key, round)
                main.post {
                    if (tv.tag == key) {
                        tv.text = ""
                        tv.background = BitmapDrawable(tv.resources, round)
                    }
                }
            }
        }
    }

    fun avatarImageInto(iv: ImageView, url: String?, sizePx: Int) {
        val size = if (sizePx > 0) sizePx else (40 * iv.resources.displayMetrics.density).toInt()
        if (url == null || url.isBlank() || url == "null") {
            iv.tag = null
            iv.setImageDrawable(null)
            return
        }
        val key = MediaSettings.scope() + ":avatar_img:" + url + "@" + size
        iv.tag = key
        val hit = cache().get(key)
        if (hit != null) {
            iv.setImageBitmap(hit)
            return
        }
        val ctx = iv.context.applicationContext
        decodePool().execute {
            val f = fileFor(ctx, url)
            val raw = if (f != null) decode(f, size * 2) else null
            val round = if (raw != null) circle(raw, size) else null
            if (round != null) {
                cache().put(key, round)
                main.post {
                    if (iv.tag == key) {
                        iv.setImageBitmap(round)
                    }
                }
            }
        }
    }

    fun circle(src: Bitmap, sizePx: Int): Bitmap {
        val size = if (sizePx > 0) sizePx else src.width
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val sw = src.width.toFloat()
        val sh = src.height.toFloat()
        val scale = if (size / sw > size / sh) size / sw else size / sh
        val mtx = Matrix()
        mtx.setScale(scale, scale)
        mtx.postTranslate((size - sw * scale) / 2f, (size - sh * scale) / 2f)
        val shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        shader.setLocalMatrix(mtx)
        paint.shader = shader
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint)
        return out
    }
}
