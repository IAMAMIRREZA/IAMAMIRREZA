package ir.local.messenger

import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.animation.OvershootInterpolator
import androidx.recyclerview.widget.RecyclerView
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sign

/**
 * iOS-like rubber band at the ends of a list.
 *
 * v14.0.89: the pull is measured from the moment the list reaches its edge,
 * not from ACTION_DOWN. Before, a fling that ran into the top and kept going
 * made the list jump by the whole drag distance in a single frame.
 */
object BounceOverScroll {

    fun attach(rv: RecyclerView, maxOverScrollDp: Float = 52f, damping: Float = 0.4f) {
        val max = maxOverScrollDp * rv.resources.displayMetrics.density
        val slop = ViewConfiguration.get(rv.context).scaledTouchSlop.toFloat()
        val back = OvershootInterpolator(1.1f)
        var lastY = 0f
        var pull = 0f
        var pointer = -1

        fun yOf(e: MotionEvent): Float {
            val i = e.findPointerIndex(pointer)
            return if (i >= 0) e.getY(i) + (e.rawY - e.y) else e.rawY
        }

        fun settle(t: RecyclerView) {
            pull = 0f
            pointer = -1
            if (t.translationY != 0f) {
                if (App.animationsEnabled) {
                    t.animate().translationY(0f).setDuration(320L).setInterpolator(back).start()
                } else {
                    t.translationY = 0f
                }
            }
        }

        rv.addOnItemTouchListener(object : RecyclerView.OnItemTouchListener {
            override fun onInterceptTouchEvent(t: RecyclerView, e: MotionEvent): Boolean {
                when (e.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        pointer = e.getPointerId(0)
                        lastY = e.rawY
                        pull = 0f
                        if (t.translationY != 0f) t.animate().cancel()
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val y = yOf(e)
                        val dy = y - lastY
                        val atTop = !t.canScrollVertically(-1)
                        val atBottom = !t.canScrollVertically(1)
                        if ((atTop && dy > slop) || (atBottom && dy < -slop)) {
                            lastY = y
                            return true
                        }
                        if (!atTop && !atBottom) lastY = y
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> settle(t)
                }
                return false
            }

            override fun onTouchEvent(t: RecyclerView, e: MotionEvent) {
                when (e.actionMasked) {
                    MotionEvent.ACTION_MOVE -> {
                        val y = yOf(e)
                        val step = y - lastY
                        lastY = y
                        val before = pull
                        pull += step * damping
                        if (before != 0f && sign(before) != sign(pull)) pull = 0f
                        val ty = max * (1f - exp(-abs(pull) / max)) * sign(pull)
                        if (ty != t.translationY) t.translationY = ty
                    }
                    MotionEvent.ACTION_POINTER_UP -> {
                        val i = e.actionIndex
                        if (e.getPointerId(i) == pointer) {
                            val n = if (i == 0) 1 else 0
                            pointer = e.getPointerId(n)
                            lastY = e.getY(n) + (e.rawY - e.y)
                        }
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> settle(t)
                }
            }

            override fun onRequestDisallowInterceptTouchEvent(disallow: Boolean) {}
        })
    }
}
