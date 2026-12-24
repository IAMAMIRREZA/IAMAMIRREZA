package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.util.AttributeSet
import android.view.View

class Aurora @JvmOverloads constructor(
    ctx: Context,
    attrs: AttributeSet? = null
) : View(ctx, attrs) {

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var phase = 0f
    private var anim: android.animation.ValueAnimator? = null

    private var focus = 0f
    private var focusTarget = 0f

    private var tone = 0x2478D4

    fun paintTone(c: Int) {
        tone = c
        invalidate()
    }

    fun focusOn(index: Int, count: Int) {
        focusTarget = if (count <= 1) 0f else index.toFloat() / (count - 1).toFloat()
        if (!App.animationsEnabled) {
            focus = focusTarget
            invalidate()
            return
        }
        val from = focus
        val a = android.animation.ValueAnimator.ofFloat(0f, 1f)
        a.duration = 620L
        a.interpolator = android.view.animation.AnimationUtils
            .loadInterpolator(context, R.interpolator.emphasized_out)
        a.addUpdateListener { v ->
            val t = v.animatedValue as Float
            focus = from + (focusTarget - from) * t
            invalidate()
        }
        a.start()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (!App.animationsEnabled) return
        val a = android.animation.ValueAnimator.ofFloat(0f, 1f)
        a.duration = 24000L
        a.repeatCount = android.animation.ValueAnimator.INFINITE
        a.interpolator = android.view.animation.LinearInterpolator()
        a.addUpdateListener { v ->
            phase = v.animatedValue as Float
            invalidate()
        }
        a.start()
        anim = a
    }

    override fun onDetachedFromWindow() {
        anim?.cancel()
        anim = null
        super.onDetachedFromWindow()
    }

    private fun blob(cx: Float, cy: Float, r: Float, alpha: Int, color: Int, canvas: Canvas) {
        if (r <= 0f) return
        val c = (color and 0x00FFFFFF) or (alpha shl 24)
        paint.shader = RadialGradient(
            cx, cy, r, c, color and 0x00FFFFFF, Shader.TileMode.CLAMP
        )
        canvas.drawCircle(cx, cy, r, paint)
    }

    override fun onDraw(canvas: Canvas) {
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return
        val t = phase * 2f * Math.PI.toFloat()
        val soft = tone
        val warm = Ui.mixTone(soft, 0.42f)

        blob(
            w * (0.82f - 0.18f * focus) + 26f * kotlin.math.sin(t),
            h * (0.16f + 0.05f * focus) + 20f * kotlin.math.cos(t * 0.8f),
            w * 0.72f, 0x33, soft, canvas
        )
        blob(
            w * (0.12f + 0.2f * focus) + 22f * kotlin.math.cos(t * 1.1f),
            h * (0.78f - 0.06f * focus) + 24f * kotlin.math.sin(t * 0.9f),
            w * 0.62f, 0x2B, warm, canvas
        )
        blob(
            w * 0.5f + 34f * kotlin.math.sin(t * 1.4f + focus * 3f),
            h * (0.42f + 0.04f * focus) + 18f * kotlin.math.cos(t * 1.6f),
            w * 0.42f, 0x22, soft, canvas
        )
        paint.shader = null
    }
}
