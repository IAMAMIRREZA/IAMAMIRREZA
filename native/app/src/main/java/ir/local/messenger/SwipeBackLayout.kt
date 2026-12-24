package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout

class SwipeBackLayout(context: Context) : FrameLayout(context) {

    private var targetView: View? = null
    private var activity: Activity? = null
    private var startX = 0f
    private var startY = 0f
    private var startT = 0L
    private var tracking = false
    private var active = false
    private val d = resources.displayMetrics.density
    private var scrim: View? = null

    fun attach(act: Activity, target: View) {
        this.activity = act
        this.targetView = target
        val parent = target.parent as? ViewGroup ?: return
        val index = parent.indexOfChild(target)
        val lp = target.layoutParams
        parent.removeView(target)
        addView(target, LayoutParams(-1, -1))
        parent.addView(this, index, lp)
    }

    private fun begin() {
        val act = activity ?: return
        if (scrim == null) {
            val dim = View(act).apply { setBackgroundColor(0x40000000) }
            addView(dim, 0, LayoutParams(-1, -1))
            scrim = dim
        }
        scrim?.alpha = 1f
        targetView?.elevation = 16f * d
    }

    private fun end() {
        targetView?.elevation = 0f
        scrim?.let { removeView(it) }
        scrim = null
    }

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = ev.x
                startY = ev.y
                startT = System.currentTimeMillis()
                tracking = ev.x < 44f * d
                active = false
            }
            MotionEvent.ACTION_MOVE -> if (tracking) {
                val dx = ev.x - startX
                val dy = Math.abs(ev.y - startY)
                if (!active && dx > 14f * d && dy < dx) {
                    active = true
                    begin()
                    parent?.requestDisallowInterceptTouchEvent(true)
                    return true
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                tracking = false
                active = false
            }
        }
        return active
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
        val target = targetView ?: return super.onTouchEvent(ev)
        val act = activity ?: return super.onTouchEvent(ev)
        when (ev.actionMasked) {
            MotionEvent.ACTION_MOVE -> if (active) {
                val dx = ev.x - startX
                val w = if (target.width > 0) target.width.toFloat() else 1f
                val shift = if (dx < 0f) 0f else dx
                val p = (shift / w).coerceIn(0f, 1f)
                target.translationX = shift
                val scale = 1f - 0.04f * p
                target.scaleX = scale
                target.scaleY = scale
                scrim?.alpha = 0.45f * (1f - p)
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (active) {
                val dx = ev.x - startX
                val ms = System.currentTimeMillis() - startT
                active = false
                tracking = false
                val fling = ms < 260L && dx > 60f * d
                val w = if (target.width > 0) target.width.toFloat() else 1f
                if (dx > w * 0.35f || fling) {
                    scrim?.animate()?.alpha(0f)?.setDuration(190L)?.start()
                    target.animate().translationX(w).scaleX(0.96f).scaleY(0.96f)
                        .setDuration(190L)
                        .setInterpolator(DecelerateInterpolator(1.8f))
                        .withEndAction {
                            end()
                            act.finish()
                            act.overridePendingTransition(0, 0)
                        }.start()
                } else {
                    scrim?.animate()?.alpha(0.45f)?.setDuration(220L)?.start()
                    target.animate().translationX(0f).scaleX(1f).scaleY(1f)
                        .setDuration(220L)
                        .setInterpolator(OvershootInterpolator(1.15f))
                        .withEndAction { end() }
                        .start()
                }
                return true
            }
        }
        return super.onTouchEvent(ev)
    }
}
