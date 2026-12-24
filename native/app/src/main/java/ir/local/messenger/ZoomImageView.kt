package ir.local.messenger

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Matrix
import android.graphics.RectF
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import androidx.appcompat.widget.AppCompatImageView

/**
 * Telegram-like zoomable image surface.
 *
 * Pinch to zoom, double tap to toggle zoom with animation, pan while zoomed,
 * and drag down to dismiss with a fading backdrop. No external library:
 * only Matrix plus the platform gesture detectors, so it stays light on
 * low-end phones.
 */
class ZoomImageView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0
) : AppCompatImageView(context, attrs, defStyle) {

    private val m = Matrix()
    private val values = FloatArray(9)
    private val bounds = RectF()

    private var baseScale = 1f
    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var dragging = false
    private var panning = false
    private var slop = 0
    private var zoomAnim: ValueAnimator? = null
    private var backAnim: ValueAnimator? = null

    var onSingleTap: (() -> Unit)? = null
    var onDismissProgress: ((Float) -> Unit)? = null
    var onDismiss: (() -> Unit)? = null

    private val scaleDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                val current = currentScale()
                var factor = detector.scaleFactor
                val next = current * factor
                val min = baseScale
                val max = baseScale * 6f
                if (next < min) factor = min / current
                if (next > max) factor = max / current
                m.postScale(factor, factor, detector.focusX, detector.focusY)
                clamp()
                imageMatrix = m
                return true
            }
        }
    )

    private val tapDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true

            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                onSingleTap?.invoke()
                return true
            }

            override fun onDoubleTap(e: MotionEvent): Boolean {
                val zoomed = currentScale() > baseScale * 1.05f
                if (zoomed) animateZoom(baseScale, width / 2f, height / 2f)
                else animateZoom(baseScale * 2.6f, e.x, e.y)
                return true
            }
        }
    )

    init {
        scaleType = ScaleType.MATRIX
        slop = ViewConfiguration.get(context).scaledTouchSlop
        isClickable = true
    }

    // ---------- layout ----------

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        fit()
    }

    override fun setImageDrawable(drawable: android.graphics.drawable.Drawable?) {
        super.setImageDrawable(drawable)
        post { fit() }
    }

    /** Recomputes the fit-to-screen matrix and clears any leftover zoom. */
    fun fit() {
        val d = drawable ?: return
        val vw = width.toFloat()
        val vh = height.toFloat()
        val dw = d.intrinsicWidth.toFloat()
        val dh = d.intrinsicHeight.toFloat()
        if (vw <= 0f || vh <= 0f || dw <= 0f || dh <= 0f) return
        val s = minOf(vw / dw, vh / dh)
        baseScale = s
        m.reset()
        m.postScale(s, s)
        m.postTranslate((vw - dw * s) / 2f, (vh - dh * s) / 2f)
        imageMatrix = m
        scaleX = 1f
        scaleY = 1f
        translationX = 0f
        translationY = 0f
    }

    fun isZoomed(): Boolean = currentScale() > baseScale * 1.05f

    private fun currentScale(): Float {
        m.getValues(values)
        return values[Matrix.MSCALE_X]
    }

    private fun rect(): RectF {
        val d = drawable
        bounds.set(0f, 0f, 0f, 0f)
        if (d != null) {
            bounds.set(0f, 0f, d.intrinsicWidth.toFloat(), d.intrinsicHeight.toFloat())
            m.mapRect(bounds)
        }
        return bounds
    }

    private fun clamp() {
        val r = rect()
        val vw = width.toFloat()
        val vh = height.toFloat()
        var dx = 0f
        var dy = 0f
        if (r.width() <= vw) dx = vw / 2f - r.centerX()
        else {
            if (r.left > 0f) dx = -r.left
            if (r.right < vw) dx = vw - r.right
        }
        if (r.height() <= vh) dy = vh / 2f - r.centerY()
        else {
            if (r.top > 0f) dy = -r.top
            if (r.bottom < vh) dy = vh - r.bottom
        }
        if (dx != 0f || dy != 0f) m.postTranslate(dx, dy)
    }

    private fun animateZoom(target: Float, px: Float, py: Float) {
        zoomAnim?.cancel()
        val from = currentScale()
        if (!App.animationsEnabled) {
            val f = target / from
            m.postScale(f, f, px, py)
            clamp()
            imageMatrix = m
            return
        }
        val anim = ValueAnimator.ofFloat(from, target)
        anim.duration = 230L
        anim.interpolator = DecelerateInterpolator()
        anim.addUpdateListener { a ->
            val v = a.animatedValue as Float
            val f = v / currentScale()
            m.postScale(f, f, px, py)
            clamp()
            imageMatrix = m
        }
        anim.start()
        zoomAnim = anim
    }

    // ---------- touch ----------

    override fun onTouchEvent(event: MotionEvent): Boolean {
        scaleDetector.onTouchEvent(event)
        tapDetector.onTouchEvent(event)

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                backAnim?.cancel()
                downX = event.x
                downY = event.y
                lastX = event.x
                lastY = event.y
                dragging = false
                panning = false
            }

            MotionEvent.ACTION_MOVE -> {
                if (scaleDetector.isInProgress || event.pointerCount > 1) {
                    lastX = event.x
                    lastY = event.y
                    return true
                }
                val dx = event.x - lastX
                val dy = event.y - lastY
                val totalX = event.x - downX
                val totalY = event.y - downY

                if (isZoomed()) {
                    panning = true
                    parent?.requestDisallowInterceptTouchEvent(true)
                    m.postTranslate(dx, dy)
                    clamp()
                    imageMatrix = m
                } else {
                    if (!dragging &&
                        kotlin.math.abs(totalY) > slop &&
                        kotlin.math.abs(totalY) > kotlin.math.abs(totalX)
                    ) {
                        dragging = true
                        parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    if (dragging) {
                        val viewH = if (height > 0) height.toFloat() else 1f
                        val ratio = kotlin.math.min(1f, kotlin.math.abs(totalY) / viewH)
                        translationY = totalY
                        translationX = totalX * 0.4f
                        val shrink = 1f - ratio * 0.35f
                        scaleX = shrink
                        scaleY = shrink
                        onDismissProgress?.invoke(1f - ratio)
                    }
                }
                lastX = event.x
                lastY = event.y
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (dragging) {
                    val viewH = if (height > 0) height.toFloat() else 1f
                    val far = kotlin.math.abs(translationY) > viewH * 0.16f
                    if (far && event.actionMasked == MotionEvent.ACTION_UP) onDismiss?.invoke()
                    else springBack()
                }
                dragging = false
                panning = false
                parent?.requestDisallowInterceptTouchEvent(false)
            }
        }
        return true
    }

    private fun springBack() {
        val fromY = translationY
        val fromX = translationX
        val fromScale = scaleX
        if (!App.animationsEnabled) {
            translationY = 0f
            translationX = 0f
            scaleX = 1f
            scaleY = 1f
            onDismissProgress?.invoke(1f)
            return
        }
        val anim = ValueAnimator.ofFloat(1f, 0f)
        anim.duration = 200L
        anim.interpolator = DecelerateInterpolator()
        anim.addUpdateListener { a ->
            val t = a.animatedValue as Float
            translationY = fromY * t
            translationX = fromX * t
            val s = fromScale + (1f - fromScale) * (1f - t)
            scaleX = s
            scaleY = s
            onDismissProgress?.invoke(1f)
        }
        anim.start()
        backAnim = anim
    }
}
