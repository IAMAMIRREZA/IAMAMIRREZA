package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.MotionEvent
import android.view.View

class TrimTrack(context: Context) : View(context) {

    private val bg = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sel = Paint(Paint.ANTI_ALIAS_FLAG)
    private val handle = Paint(Paint.ANTI_ALIAS_FLAG)
    private val cursorPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rect = RectF()

    private val d = context.resources.displayMetrics.density
    private val handleW = 12f * d
    private val radius = 8f * d

    var total = 0L
        set(v) { field = v; invalidate() }

    var startMs = 0L
        set(v) { field = v; invalidate() }

    var endMs = 0L
        set(v) { field = v; invalidate() }

    var cursor = 0f
        set(v) { field = v; invalidate() }

    var onChange: ((Long, Long) -> Unit)? = null

    private var dragging = 0

    init {
        bg.color = Accent.col(context, R.color.panel2)
        sel.color = Ui.accent(context)
        sel.alpha = 70
        handle.color = Ui.accent(context)
        cursorPaint.color = 0xFFFFFFFF.toInt()
        isClickable = true
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val top = h * 0.16f
        val bot = h * 0.84f

        rect.set(0f, top, w, bot)
        canvas.drawRoundRect(rect, radius, radius, bg)

        if (total <= 0L) return
        val a = xOf(startMs, w)
        val b = xOf(endMs, w)
        rect.set(a, top, b, bot)
        canvas.drawRect(rect, sel)

        val cx = (cursor.coerceIn(0f, 1f)) * w
        if (cx in a..b) canvas.drawRect(cx - d, top, cx + d, bot, cursorPaint)

        rect.set(a - handleW / 2f, top - 3f * d, a + handleW / 2f, bot + 3f * d)
        canvas.drawRoundRect(rect, 4f * d, 4f * d, handle)
        rect.set(b - handleW / 2f, top - 3f * d, b + handleW / 2f, bot + 3f * d)
        canvas.drawRoundRect(rect, 4f * d, 4f * d, handle)
    }

    private fun xOf(ms: Long, w: Float): Float {
        if (total <= 0L) return 0f
        return (ms.toFloat() / total) * w
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (total <= 0L) return false
        val w = width.toFloat()
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val a = xOf(startMs, w)
                val b = xOf(endMs, w)
                dragging = if (Math.abs(event.x - a) <= Math.abs(event.x - b)) 1 else 2
                parent?.requestDisallowInterceptTouchEvent(true)
                apply(event.x, w)
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (dragging == 0) return false
                apply(event.x, w)
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                dragging = 0
                parent?.requestDisallowInterceptTouchEvent(false)
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    private fun apply(x: Float, w: Float) {
        val p = (x / w).coerceIn(0f, 1f)
        val t = (p * total).toLong()
        val gap = 500L
        if (dragging == 1) startMs = t.coerceAtMost((endMs - gap).coerceAtLeast(0L))
        else endMs = t.coerceAtLeast((startMs + gap).coerceAtMost(total))
        onChange?.invoke(startMs, endMs)
    }
}
