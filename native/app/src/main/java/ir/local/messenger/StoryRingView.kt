package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.SweepGradient
import android.util.AttributeSet
import android.view.View

class StoryRingView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    var hasUnread: Boolean = true
        set(value) {
            field = value
            updateShader()
            invalidate()
        }

    var isMyStory: Boolean = false
        set(value) {
            field = value
            updateShader()
            invalidate()
        }

    var hasStory: Boolean = true
        set(value) {
            field = value
            updateShader()
            invalidate()
        }

    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val rect = RectF()

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        updateShader()
    }

    private fun updateShader() {
        if (width <= 0 || height <= 0) return
        val dp = resources.displayMetrics.density
        ringPaint.strokeWidth = 2.4f * dp

        if (hasStory && hasUnread) {
            val colors = intArrayOf(
                Color.parseColor("#FF1493"), // Deep pink
                Color.parseColor("#9C27B0"), // Purple
                Color.parseColor("#00E5FF"), // Cyan
                Color.parseColor("#FF5722"), // Orange
                Color.parseColor("#FF1493")
            )
            ringPaint.shader = SweepGradient(width / 2f, height / 2f, colors, null)
            ringPaint.pathEffect = null
        } else if (hasStory) {
            ringPaint.shader = null
            ringPaint.color = Color.parseColor("#558899AA")
            ringPaint.pathEffect = null
        } else {
            ringPaint.shader = null
            ringPaint.color = Color.parseColor("#448899AA")
            val dash = 4f * dp
            ringPaint.pathEffect = android.graphics.DashPathEffect(floatArrayOf(dash, dash), 0f)
        }
    }

    override fun onDraw(canvas: Canvas) {
        val dp = resources.displayMetrics.density
        val pad = 2.5f * dp
        rect.set(pad, pad, width - pad, height - pad)
        canvas.drawOval(rect, ringPaint)
    }
}
