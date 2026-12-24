package ir.local.messenger

import android.app.Activity
import android.os.Handler
import android.os.Looper
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView

object UndoBar {

    private const val SECONDS = 5

    private val ui = Handler(Looper.getMainLooper())
    private var bar: View? = null
    private var ticker: Runnable? = null
    private var pending: (() -> Unit)? = null

    fun show(
        activity: Activity,
        label: String,
        preview: () -> Unit,
        commit: () -> Unit,
        revert: () -> Unit
    ) {
        flush()

        val root = activity.findViewById<ViewGroup>(android.R.id.content) ?: return
        preview()

        val view = LayoutInflater.from(activity).inflate(R.layout.view_undo, root, false)
        val d = activity.resources.displayMetrics.density
        val lp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT
        )
        lp.gravity = android.view.Gravity.BOTTOM
        lp.leftMargin = (12 * d).toInt()
        lp.rightMargin = (12 * d).toInt()
        lp.bottomMargin = (84 * d).toInt()
        view.layoutParams = lp
        root.addView(view)
        bar = view
        Ui.paintAccent(view)

        view.findViewById<TextView>(R.id.undo_text).text = label
        val ring = view.findViewById<UndoRing>(R.id.undo_ring)

        if (App.animationsEnabled) {
            view.alpha = 0f
            view.translationY = 14f * d
            view.animate().alpha(1f).translationY(0f).setDuration(190L).start()
        }

        var left = SECONDS
        ring.seconds = left
        ring.progress = 0f

        val done = { finish(view) { commit() } }
        pending = done

        val tick = object : Runnable {
            override fun run() {
                left -= 1
                if (left <= 0) { done(); return }
                ring.seconds = left
                ring.progress = (SECONDS - left).toFloat() / SECONDS
                ui.postDelayed(this, 1000L)
            }
        }
        ticker = tick
        ui.postDelayed(tick, 1000L)

        view.findViewById<View>(R.id.undo_action).let { act ->
            Ui.press(act)
            act.setOnClickListener { finish(view) { revert() } }
        }
    }

    fun flush() {
        val run = pending ?: return
        run()
    }

    fun dismiss() {
        stopTimer()
        pending = null
        val v = bar ?: return
        bar = null
        (v.parent as? ViewGroup)?.removeView(v)
    }

    private fun finish(view: View, action: () -> Unit) {
        stopTimer()
        pending = null
        if (bar === view) bar = null
        val parent = view.parent as? ViewGroup
        if (parent == null) { action(); return }
        if (App.animationsEnabled) {
            val d = view.resources.displayMetrics.density
            view.animate().alpha(0f).translationY(10f * d).setDuration(160L)
                .withEndAction { parent.removeView(view) }.start()
        } else {
            parent.removeView(view)
        }
        action()
    }

    private fun stopTimer() {
        val t = ticker
        if (t != null) ui.removeCallbacks(t)
        ticker = null
    }
}
