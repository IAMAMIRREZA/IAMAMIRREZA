package ir.local.messenger

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.view.animation.OvershootInterpolator

class UploadRingView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
    }
    private val checkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
        color = Color.WHITE
    }
    private val solidPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    private val rect = RectF()
    private val checkPath = Path()
    private var angle = 0f
    private var animator: ValueAnimator? = null
    private var isSuccess = false
    private var successScale = 0f

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (visibility == VISIBLE && !isSuccess) startSpin()
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        stopSpin()
    }

    override fun setVisibility(v: Int) {
        super.setVisibility(v)
        if (v == VISIBLE) {
            if (!isSuccess) startSpin()
        } else {
            stopSpin()
            isSuccess = false
        }
    }

    fun startSpin() {
        if (animator?.isRunning == true) return
        isSuccess = false
        successScale = 0f
        animator = ValueAnimator.ofFloat(0f, 360f).apply {
            duration = 900L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener {
                angle = it.animatedValue as Float
                invalidate()
            }
            start()
        }
    }

    fun stopSpin() {
        animator?.cancel()
        animator = null
    }

    fun finishSuccess(onComplete: (() -> Unit)? = null) {
        stopSpin()
        isSuccess = true
        val va = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 450L
            interpolator = OvershootInterpolator(2.2f)
            addUpdateListener {
                successScale = it.animatedValue as Float
                invalidate()
            }
        }
        va.start()

        postDelayed({
            animate().alpha(0f).setDuration(220L).withEndAction {
                visibility = GONE
                alpha = 1f
                isSuccess = false
                onComplete?.invoke()
            }.start()
        }, 900L)
    }

    override fun onDraw(canvas: Canvas) {
        val dp = resources.displayMetrics.density
        val sw = 3f * dp
        val pad = sw / 2f + 0.5f * dp
        rect.set(pad, pad, width - pad, height - pad)

        val accent = Ui.accent(context)

        if (isSuccess) {
            // Draw filled success badge with checkmark
            solidPaint.color = Color.parseColor("#34C759") // iOS green
            val cx = width / 2f
            val cy = height / 2f
            val r = (width / 2f - pad) * successScale
            canvas.drawCircle(cx, cy, r, solidPaint)

            if (successScale > 0.4f) {
                checkPaint.strokeWidth = 3f * dp
                checkPath.reset()
                val left = cx - 9f * dp * successScale
                val midY = cy + 1f * dp * successScale
                val bottomX = cx - 2f * dp * successScale
                val bottomY = cy + 7f * dp * successScale
                val rightX = cx + 10f * dp * successScale
                val rightY = cy - 6f * dp * successScale

                checkPath.moveTo(left, midY)
                checkPath.lineTo(bottomX, bottomY)
                checkPath.lineTo(rightX, rightY)
                canvas.drawPath(checkPath, checkPaint)
            }
            return
        }

        bgPaint.strokeWidth = sw
        bgPaint.color = (accent and 0x00FFFFFF) or 0x33000000
        canvas.drawOval(rect, bgPaint)

        paint.strokeWidth = sw
        paint.color = accent
        canvas.drawArc(rect, angle, 90f, false, paint)
    }
}
