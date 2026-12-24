package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.AttributeSet
import android.view.View
import androidx.core.content.ContextCompat

/** Telegram-like voice waveform: stable bars per message, filled up to progress. */
class WaveView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    style: Int = 0
) : View(context, attrs, style) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var bars: FloatArray = FloatArray(0)

    var max: Int = 100

    var progress: Int = 0
        set(value) {
            field = value.coerceIn(0, 100)
            invalidate()
        }

    /** message seq: gives every voice note its own stable shape */
    var seed: Int = 0
        set(value) {
            field = value
            bars = FloatArray(0)
            invalidate()
        }

    var doneColor: Int = 0
    var restColor: Int = 0

    private fun build(count: Int) {
        val out = FloatArray(count)
        var x = (seed * 2654435761L.toInt()) or 1
        for (i in 0 until count) {
            x = x xor (x shl 13)
            x = x xor (x ushr 17)
            x = x xor (x shl 5)
            val n = Math.abs(x % 1000) / 1000f
            val wave = 0.45f + 0.55f * Math.abs(Math.sin(i * 0.55).toFloat())
            out[i] = (0.22f + 0.78f * n) * wave
        }
        bars = out
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val d = resources.displayMetrics.density
        val bw = 2.2f * d
        val gap = 1.6f * d
        val count = Math.max(6, ((w + gap) / (bw + gap)).toInt())
        if (bars.size != count) build(count)
        val done = if (doneColor != 0) doneColor else Ui.accent(context)
        val rest = if (restColor != 0) restColor else ContextCompat.getColor(context, R.color.divider)
        val edge = w * (progress.coerceIn(0, 100) / 100f)
        var x = 0f
        for (i in 0 until count) {
            val bh = Math.max(2f * d, bars[i] * h)
            val top = (h - bh) / 2f
            paint.color = if (x + bw <= edge) done else rest
            canvas.drawRoundRect(x, top, x + bw, top + bh, bw / 2f, bw / 2f, paint)
            x += bw + gap
        }
    }
}
