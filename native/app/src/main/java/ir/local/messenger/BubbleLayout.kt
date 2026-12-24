package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.util.AttributeSet
import android.widget.LinearLayout
import org.json.JSONArray

class BubbleLayout @JvmOverloads constructor(
    ctx: Context,
    attrs: AttributeSet? = null,
    style: Int = 0
) : LinearLayout(ctx, attrs, style) {

    init {
        clipChildren = false
        clipToPadding = false
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        clipChildren = false
        clipToPadding = false
        (parent as? android.view.ViewGroup)?.let { p ->
            p.clipChildren = false
            p.clipToPadding = false
            (p.parent as? android.view.ViewGroup)?.let { p2 ->
                p2.clipChildren = false
                p2.clipToPadding = false
            }
        }
    }

    var shareSpacePx: Int = 0
        set(value) {
            if (field != value) {
                field = value
                requestLayout()
            }
        }

    var stickers: JSONArray? = null
        set(value) {
            val had = field != null && field!!.length() > 0
            val has = value != null && value.length() > 0
            field = value
            if (had != has) requestLayout() else invalidate()
        }

    override fun onMeasure(widthSpec: Int, heightSpec: Int) {
        val dp = resources.displayMetrics.density
        val viewport = resources.displayMetrics.widthPixels - (20 * dp).toInt() - shareSpacePx
        val cap = minOf(resources.getDimensionPixelSize(R.dimen.bubble_max), viewport.coerceAtLeast(1))
        var spec = widthSpec
        if (cap > 0) {
            val mode = MeasureSpec.getMode(widthSpec)
            val size = MeasureSpec.getSize(widthSpec)
            if (mode != MeasureSpec.UNSPECIFIED && size > cap) {
                spec = MeasureSpec.makeMeasureSpec(cap, mode)
            }
        }
        super.onMeasure(spec, heightSpec)

        // For short bubbles with attached stickers, ensure comfortable width so stickers don't crowd
        if (stickers != null && stickers!!.length() > 0) {
            val minW = (130 * dp).toInt().coerceAtMost(cap)
            if (measuredWidth < minW) {
                setMeasuredDimension(minW, measuredHeight)
            }
        }
    }

    override fun dispatchDraw(canvas: Canvas) {
        super.dispatchDraw(canvas)
        val arr = stickers ?: return
        if (arr.length() == 0) return
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        val dp = resources.displayMetrics.density
        val sz = (34f * dp).toInt()

        for (i in 0 until arr.length()) {
            val st = arr.optJSONObject(i) ?: continue
            val emoji = st.optString("emoji", "")
            if (emoji.isBlank()) continue
            val x = (st.optDouble("x", 0.5) * w).toFloat()
            val y = (st.optDouble("y", 0.5) * h).toFloat()
            val rot = st.optDouble("rot", 0.0).toFloat()
            val scale = st.optDouble("scale", 1.0).toFloat()

            canvas.save()
            canvas.translate(x, y)
            canvas.rotate(rot)
            canvas.scale(scale, scale)

            val code = Emoji.codeOf(emoji)
            var bmp: android.graphics.Bitmap? = null
            if (code != null) {
                bmp = Emoji.bitmap(context, code, sz) { postInvalidate() }
            }
            if (bmp != null) {
                val rect = Rect(-sz / 2, -sz / 2, sz / 2, sz / 2)
                canvas.drawBitmap(bmp, null, rect, null)
            } else {
                val isMultiChar = emoji.length > 2 && !ReactionAnimationEngine.isStandaloneEmoji(emoji)
                if (isMultiChar) {
                    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        textSize = 13.5f * dp
                        color = android.graphics.Color.WHITE
                        typeface = android.graphics.Typeface.DEFAULT_BOLD
                        textAlign = Paint.Align.CENTER
                    }
                    val textWidth = textPaint.measureText(emoji)
                    val padH = 10f * dp
                    val pillW = textWidth + padH * 2
                    val pillH = 26f * dp
                    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = android.graphics.Color.argb(220, 20, 28, 40)
                        style = Paint.Style.FILL
                        setShadowLayer(4f * dp, 0f, 2f * dp, android.graphics.Color.argb(90, 0, 0, 0))
                    }
                    val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = android.graphics.Color.argb(70, 255, 255, 255)
                        style = Paint.Style.STROKE
                        strokeWidth = 1f * dp
                    }
                    val r = android.graphics.RectF(-pillW / 2, -pillH / 2, pillW / 2, pillH / 2)
                    canvas.drawRoundRect(r, 13f * dp, 13f * dp, bgPaint)
                    canvas.drawRoundRect(r, 13f * dp, 13f * dp, strokePaint)
                    canvas.drawText(emoji, 0f, 4.5f * dp, textPaint)
                } else {
                    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        textSize = 28f * dp
                        textAlign = Paint.Align.CENTER
                    }
                    canvas.drawText(emoji, 0f, 9f * dp, paint)
                }
            }
            canvas.restore()
        }
    }
}
