package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View

class StoryDrawCanvasView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    private class Stroke(val path: Path, val paint: Paint)

    private val strokes = ArrayList<Stroke>()
    private var currentPath: Path? = null
    private var currentPaint: Paint? = null

    var isDrawingActive = false
    var activeColor: Int = Color.WHITE
        set(value) {
            field = value
        }

    fun undo(): Boolean {
        if (strokes.isNotEmpty()) {
            strokes.removeAt(strokes.size - 1)
            invalidate()
            return true
        }
        return false
    }

    fun clear() {
        strokes.clear()
        invalidate()
    }

    fun hasStrokes(): Boolean = strokes.isNotEmpty()

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!isDrawingActive) return false

        val x = event.x
        val y = event.y

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                val p = Path()
                p.moveTo(x, y)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = activeColor
                    style = Paint.Style.STROKE
                    strokeJoin = Paint.Join.ROUND
                    strokeCap = Paint.Cap.ROUND
                    strokeWidth = 10f * resources.displayMetrics.density
                }
                currentPath = p
                currentPaint = paint
                strokes.add(Stroke(p, paint))
                invalidate()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                currentPath?.lineTo(x, y)
                invalidate()
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                currentPath = null
                currentPaint = null
                return true
            }
        }
        return false
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        for (s in strokes) {
            canvas.drawPath(s.path, s.paint)
        }
    }

    fun renderTo(canvas: Canvas, scaleX: Float, scaleY: Float) {
        if (strokes.isEmpty()) return
        canvas.save()
        canvas.scale(scaleX, scaleY)
        for (s in strokes) {
            canvas.drawPath(s.path, s.paint)
        }
        canvas.restore()
    }
}
