package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View

/**
 * High-performance 3x3 Pattern Lock View with smooth lines and haptic feedback.
 */
class PatternLockView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    private val d = resources.displayMetrics.density
    private fun px(v: Float) = v * d

    private val selectedPoints = ArrayList<Int>()
    private var currentTouchX = 0f
    private var currentTouchY = 0f
    private var isTouching = false
    private var isError = false

    private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = px(4f)
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    private val dotNormalPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.parseColor("#44808080")
    }

    private val dotSelectedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    var onPatternListener: ((String) -> Unit)? = null

    private fun getAccentColor(): Int = Ui.accent(context)
    private val dangerColor = Color.parseColor("#E53935")

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val target = if (w > 0) w else (280 * d).toInt()
        setMeasuredDimension(target, target)
    }

    private fun getDotCoords(index: Int): Pair<Float, Float> {
        val w = width.toFloat()
        val h = height.toFloat()
        val padding = px(36f)
        val cellW = (w - padding * 2) / 2f
        val cellH = (h - padding * 2) / 2f
        val col = index % 3
        val row = index / 3
        val cx = padding + col * cellW
        val cy = padding + row * cellH
        return Pair(cx, cy)
    }

    private fun findDotAt(x: Float, y: Float): Int? {
        val hitRadius = px(32f)
        for (i in 0 until 9) {
            val (cx, cy) = getDotCoords(i)
            val dx = x - cx
            val dy = y - cy
            if (dx * dx + dy * dy <= hitRadius * hitRadius) {
                return i
            }
        }
        return null
    }

    private fun vibrate() {
        try {
            val vib = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= 26) {
                vib?.vibrate(VibrationEffect.createOneShot(18L, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vib?.vibrate(18L)
            }
        } catch (_: Exception) {}
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!isEnabled) return false
        val x = event.x
        val y = event.y

        when (event.action) {
            MotionEvent.ACTION_DOWN -> {
                isError = false
                selectedPoints.clear()
                isTouching = true
                val dot = findDotAt(x, y)
                if (dot != null) {
                    selectedPoints.add(dot)
                    vibrate()
                }
                currentTouchX = x
                currentTouchY = y
                invalidate()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                currentTouchX = x
                currentTouchY = y
                val dot = findDotAt(x, y)
                if (dot != null && !selectedPoints.contains(dot)) {
                    selectedPoints.add(dot)
                    vibrate()
                }
                invalidate()
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                isTouching = false
                invalidate()
                if (selectedPoints.isNotEmpty()) {
                    val pattern = selectedPoints.joinToString("")
                    onPatternListener?.invoke(pattern)
                }
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    fun showSuccess() {
        isError = false
        postDelayed({
            clear()
        }, 300)
    }

    fun showError() {
        isError = true
        vibrate()
        invalidate()
        postDelayed({
            clear()
        }, 600)
    }

    fun clear() {
        selectedPoints.clear()
        isError = false
        isTouching = false
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val activeColor = if (isError) dangerColor else getAccentColor()

        // Draw connecting lines
        if (selectedPoints.isNotEmpty()) {
            linePaint.color = activeColor
            val path = Path()
            val (firstX, firstY) = getDotCoords(selectedPoints[0])
            path.moveTo(firstX, firstY)
            for (i in 1 until selectedPoints.size) {
                val (cx, cy) = getDotCoords(selectedPoints[i])
                path.lineTo(cx, cy)
            }
            if (isTouching) {
                path.lineTo(currentTouchX, currentTouchY)
            }
            canvas.drawPath(path, linePaint)
        }

        // Draw dots and outer rings
        for (i in 0 until 9) {
            val (cx, cy) = getDotCoords(i)
            val selected = selectedPoints.contains(i)

            if (selected) {
                // Outer translucent glowing ring
                ringPaint.color = (activeColor and 0x00FFFFFF) or 0x33000000
                canvas.drawCircle(cx, cy, px(24f), ringPaint)

                // Inner filled circle
                dotSelectedPaint.color = activeColor
                canvas.drawCircle(cx, cy, px(8f), dotSelectedPaint)
            } else {
                // Inactive dot
                canvas.drawCircle(cx, cy, px(6f), dotNormalPaint)
            }
        }
    }
}
