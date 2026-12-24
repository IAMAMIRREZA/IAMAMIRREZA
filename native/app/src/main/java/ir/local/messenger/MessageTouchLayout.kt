package ir.local.messenger

import android.content.ClipData
import android.content.ClipDescription
import android.content.Context
import android.graphics.Canvas
import android.os.Build
import android.util.AttributeSet
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.hypot

/** Only a touch starting on a placed sticker belongs to this recognizer. */
class MessageTouchLayout @JvmOverloads constructor(ctx: Context, attrs: AttributeSet? = null) : LinearLayout(ctx, attrs) {
    var stickerBubble: BubbleLayout? = null
    var stickerSeq: Int = 0
    var stickerGesturesEnabled: Boolean = false
    private var candidate: JSONObject? = null
    private var downX = 0f
    private var downY = 0f
    private var armed = false
    private val slop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()
    private val hold = Runnable {
        val st = candidate ?: return@Runnable
        if (!stickerGesturesEnabled || stickerSeq <= 0 || !isAttachedToWindow) return@Runnable
        val id = st.optString("id", "")
        val value = st.optString("emoji", "")
        if (id.isBlank() || value.isBlank()) return@Runnable
        val payload = JSONObject().put("isStickerMove", true).put("id", id).put("emoji", value).put("seq", stickerSeq).toString()
        val item = ClipData("message-sticker", arrayOf(ClipDescription.MIMETYPE_TEXT_PLAIN), ClipData.Item(payload))
        val label = TextView(context).apply {
            textSize = if (value.length > 8) 15f else 32f
            Emoji.applyInto(this, value)
            measure(MeasureSpec.makeMeasureSpec((180 * resources.displayMetrics.density).toInt(), MeasureSpec.AT_MOST), MeasureSpec.makeMeasureSpec((56 * resources.displayMetrics.density).toInt(), MeasureSpec.AT_MOST))
            layout(0, 0, measuredWidth.coerceAtLeast(1), measuredHeight.coerceAtLeast(1))
        }
        parent?.requestDisallowInterceptTouchEvent(true)
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        val shadow = View.DragShadowBuilder(label)
        armed = if (Build.VERSION.SDK_INT >= 24) startDragAndDrop(item, shadow, null, 0) else @Suppress("DEPRECATION") startDrag(item, shadow, null, 0)
        if (!armed) parent?.requestDisallowInterceptTouchEvent(false)
    }
    private fun hit(x: Float, y: Float): JSONObject? {
        val bubble = stickerBubble ?: return null
        val arr = bubble.stickers ?: return null
        val loc = IntArray(2); bubble.getLocationOnScreen(loc)
        val rx = x - loc[0]; val ry = y - loc[1]
        val density = resources.displayMetrics.density
        for (i in arr.length() - 1 downTo 0) {
            val st = arr.optJSONObject(i) ?: continue
            if (st.optString("id", "").isBlank()) continue
            val emoji = st.optString("emoji", "")
            val scale = st.optDouble("scale", 1.0).toFloat().coerceIn(.6f, 2f)
            val cx = (st.optDouble("x", .5) * bubble.width).toFloat()
            val cy = (st.optDouble("y", .5) * bubble.height).toFloat()
            val halfWidth = (if (emoji.length > 8 && Emoji.codeOf(emoji) == null) (emoji.length.coerceAtMost(32) * 4.5f + 12f) else 24f) * density * scale
            val halfHeight = 24f * density * scale
            if (abs(rx - cx) <= halfWidth && abs(ry - cy) <= halfHeight) return st
        }
        return null
    }
    fun cancelPendingStickerGesture() { removeCallbacks(hold); candidate = null; armed = false }
    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN && stickerGesturesEnabled) {
            candidate = hit(ev.rawX, ev.rawY)
            return candidate != null
        }
        return false
    }
    override fun onTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> { downX = ev.rawX; downY = ev.rawY; armed = false; postDelayed(hold, 300L); return true }
            MotionEvent.ACTION_MOVE -> if (!armed && hypot(ev.rawX - downX, ev.rawY - downY) > slop) { removeCallbacks(hold); candidate = null }
            MotionEvent.ACTION_UP -> { removeCallbacks(hold); candidate = null; if (!armed) performClick(); armed = false }
            MotionEvent.ACTION_CANCEL -> { removeCallbacks(hold); candidate = null; armed = false }
        }
        return true
    }
    override fun performClick(): Boolean { super.performClick(); return true }
    override fun onDetachedFromWindow() { removeCallbacks(hold); candidate = null; super.onDetachedFromWindow() }
}
