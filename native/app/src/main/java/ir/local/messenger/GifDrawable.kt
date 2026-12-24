package ir.local.messenger

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Movie
import android.graphics.PixelFormat
import android.graphics.drawable.Animatable
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import kotlin.math.min

/**
 * Animated GIF player built only on the framework Movie decoder.
 * No Glide, no Fresco, no native library: it also runs on Android 5 phones.
 * The host ImageView must be switched to a software layer, see Media.gifInto.
 */
class GifDrawable(private val movie: Movie) : Drawable(), Animatable {

    private val handler = Handler(Looper.getMainLooper())
    private var startedAt = 0L
    private var running = false
    private var alphaValue = 255

    private val tick = object : Runnable {
        override fun run() {
            if (!running) return
            invalidateSelf()
            handler.postDelayed(this, FRAME_MS)
        }
    }

    override fun getIntrinsicWidth(): Int = if (movie.width() > 0) movie.width() else -1

    override fun getIntrinsicHeight(): Int = if (movie.height() > 0) movie.height() else -1

    override fun draw(canvas: Canvas) {
        val w = movie.width()
        val h = movie.height()
        if (w <= 0 || h <= 0) return
        val total = if (movie.duration() > 0) movie.duration() else 1000
        if (startedAt == 0L) startedAt = SystemClock.uptimeMillis()
        val rel = ((SystemClock.uptimeMillis() - startedAt) % total).toInt()
        movie.setTime(rel)

        val b = bounds
        val scale = min(b.width().toFloat() / w, b.height().toFloat() / h)
        val dx = b.left + (b.width() - w * scale) / 2f
        val dy = b.top + (b.height() - h * scale) / 2f
        val saved = canvas.save()
        canvas.translate(dx, dy)
        if (scale > 0f) canvas.scale(scale, scale)
        try {
            movie.draw(canvas, 0f, 0f)
        } catch (e: Exception) {
            // a broken frame must never crash the chat
        }
        canvas.restoreToCount(saved)
    }

    override fun setAlpha(alpha: Int) { alphaValue = alpha }

    override fun getAlpha(): Int = alphaValue

    override fun setColorFilter(colorFilter: ColorFilter?) { }

    @Deprecated("framework requirement")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT

    override fun start() {
        if (running) return
        running = true
        if (startedAt == 0L) startedAt = SystemClock.uptimeMillis()
        handler.post(tick)
    }

    override fun stop() {
        running = false
        handler.removeCallbacks(tick)
    }

    override fun isRunning(): Boolean = running

    companion object {
        /** 25 frames per second is plenty and keeps weak phones cool. */
        private const val FRAME_MS = 40L
    }
}
