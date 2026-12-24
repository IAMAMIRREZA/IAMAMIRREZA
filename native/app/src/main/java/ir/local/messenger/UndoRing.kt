package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View

class UndoRing @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0
) : View(context, attrs, defStyle) {

    private val track = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val arc = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }
    private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        isFakeBoldText = true
    }
    private val box = RectF()

    var seconds = 0
        set(v) { field = v; invalidate() }

    var progress = 0f
        set(v) { field = v.coerceIn(0f, 1f); invalidate() }

    override fun onDraw(canvas: Canvas) {
        val d = resources.displayMetrics.density
        val stroke = 2.4f * d
        val accent = Ui.accent(context)
        track.strokeWidth = stroke
        track.color = (accent and 0x00FFFFFF) or 0x3D000000
        arc.strokeWidth = stroke
        arc.color = accent
        label.color = accent
        label.textSize = 10.5f * d

        val pad = stroke / 2f + 0.5f
        box.set(pad, pad, width - pad, height - pad)
        canvas.drawArc(box, 0f, 360f, false, track)
        canvas.drawArc(box, -90f, 360f * progress, false, arc)

        val cy = height / 2f - (label.descent() + label.ascent()) / 2f
        canvas.drawText(Presence.faNum(seconds.toString()), width / 2f, cy, label)
    }
}
