package ir.local.messenger

import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

object DynamicIslandView {
    private val main = Handler(Looper.getMainLooper())
    private var currentView: View? = null
    private var dismissRunner: Runnable? = null

    data class Item(
        val chatId: String,
        val senderName: String,
        val text: String,
        val avatarUrl: String?
    )

    private val stack = mutableListOf<Item>()

    fun show(activity: Activity, chatId: String, senderName: String, text: String, avatarUrl: String? = null) {
        if (!Store.dynamicIslandEnabled) return
        if (activity.isFinishing || activity.isDestroyed) return
        if (Store.activeChatId == chatId) return

        main.post {
            val item = Item(chatId, senderName, text, avatarUrl)
            stack.removeAll { it.chatId == chatId && it.text == text }
            stack.add(0, item)
            if (stack.size > 5) stack.removeAt(stack.size - 1)

            render(activity)
        }
    }

    private fun render(activity: Activity) {
        if (stack.isEmpty()) {
            dismissImmediate()
            return
        }

        val item = stack[0]
        val decor = activity.window?.decorView as? ViewGroup ?: return
        val dp = activity.resources.displayMetrics.density

        val topMarginPx = when (Store.dynamicIslandPosition) {
            0 -> (10 * dp).toInt()
            2 -> (54 * dp).toInt()
            else -> {
                var cutoutHeight = 0
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    val insets = decor.rootWindowInsets
                    val cutout = insets?.displayCutout
                    if (cutout != null) {
                        cutoutHeight = cutout.safeInsetTop
                    }
                }
                if (cutoutHeight > 0) Math.max(cutoutHeight + (4 * dp).toInt(), (36 * dp).toInt())
                else (38 * dp).toInt()
            }
        }

        val existing = currentView
        val existingPill = if (existing is FrameLayout && existing.childCount > 1) {
            existing.getChildAt(1) as? LinearLayout
        } else {
            existing as? LinearLayout
        }

        if (existingPill != null && existingPill.isAttachedToWindow) {
            updatePillContents(existingPill, item, stack.size, activity, dp)
            scheduleDismiss()
            return
        }

        dismissImmediate()

        val container = FrameLayout(activity).apply {
            clipChildren = false
            clipToPadding = false
        }

        // Cosmic ambient glowing halo if enabled
        if (Store.dynamicIslandHalo) {
            val halo = CosmicHaloView(activity).apply {
                startPulse()
            }
            val pad = (-18 * dp).toInt()
            val haloLp = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ).apply {
                setMargins(pad, pad, pad, pad)
            }
            container.addView(halo, haloLp)
        }

        val pill = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val padH = (14 * dp).toInt()
            val padV = (9 * dp).toInt()
            setPadding(padH, padV, padH, padV)

            val glassy = Store.dynamicIslandGlass
            background = GradientDrawable().apply {
                if (glassy) {
                    setColor(Color.parseColor("#C8161D28"))
                    cornerRadius = 34 * dp
                    setStroke((1.2f * dp).toInt(), Color.parseColor("#55FFFFFF"))
                } else {
                    setColor(Color.parseColor("#FA000000"))
                    cornerRadius = 34 * dp
                    setStroke((1 * dp).toInt(), Color.parseColor("#33FFFFFF"))
                }
            }
            elevation = 18 * dp
        }

        // Circular avatar with initial fallback
        val initial = item.senderName.trim().take(1).uppercase()
        val av = TextView(activity).apply {
            val size = (38 * dp).toInt()
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                marginEnd = (11 * dp).toInt()
            }
            text = initial
            textSize = 15f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Ui.accent(activity))
            }
            if (!item.avatarUrl.isNullOrBlank()) {
                Media.avatarInto(this, item.avatarUrl, initial)
            }
        }
        pill.addView(av)

        // Text column
        val info = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val topRow = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val titleView = TextView(activity).apply {
            textSize = 13.5f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            Emoji.applyInto(this, item.senderName)
        }
        topRow.addView(titleView)

        val stackBadge = TextView(activity).apply {
            textSize = 10.5f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setPadding((6 * dp).toInt(), (1 * dp).toInt(), (6 * dp).toInt(), (1 * dp).toInt())
            background = GradientDrawable().apply {
                setColor(Ui.accent(activity))
                cornerRadius = 10 * dp
            }
            visibility = if (stack.size > 1) View.VISIBLE else View.GONE
            text = "+${stack.size - 1}"
        }
        topRow.addView(stackBadge)

        info.addView(topRow)

        val msgView = TextView(activity).apply {
            textSize = 12f
            setTextColor(Color.parseColor("#B8FFFFFF"))
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            Emoji.applyInto(this, item.text)
        }
        info.addView(msgView)

        pill.addView(info)
        container.addView(pill, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        val screenW = decor.width.takeIf { it > 0 } ?: activity.resources.displayMetrics.widthPixels
        val maxPillWidth = minOf((360 * dp).toInt(), screenW - (24 * dp).toInt()).coerceAtLeast((260 * dp).toInt())
        val lp = FrameLayout.LayoutParams(
            maxPillWidth,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            topMargin = topMarginPx
        }
        container.layoutParams = lp

        container.translationY = -45 * dp
        container.alpha = 0f
        container.scaleX = 0.35f
        container.scaleY = 0.5f

        decor.addView(container)
        currentView = container

        container.animate()
            .translationY(0f)
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(380L)
            .setInterpolator(OvershootInterpolator(1.25f))
            .start()

        var swiped = false
        pill.setOnClickListener {
            if (swiped) {
                swiped = false
                return@setOnClickListener
            }
            val top = if (stack.isNotEmpty()) stack[0] else item
            dismissImmediate()
            val i = Intent(activity, ChatActivity::class.java).apply {
                putExtra("chatId", top.chatId)
                putExtra("title", top.senderName)
            }
            activity.startActivity(i)
        }

        var startY = 0f
        pill.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startY = event.rawY
                    swiped = false
                    dismissRunner?.let { main.removeCallbacks(it) }
                    false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dy = event.rawY - startY
                    if (Math.abs(dy) > 12 * dp) swiped = true
                    if (dy < 0) {
                        container.translationY = dy
                        container.scaleX = Math.max(0.7f, 1f + dy * 0.002f)
                        container.alpha = Math.max(0.2f, 1f + dy * 0.01f)
                    } else if (dy > 0 && stack.size > 1) {
                        container.translationY = dy * 0.35f
                    }
                    false
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val dy = event.rawY - startY
                    container.translationY = 0f
                    container.scaleX = 1f
                    container.alpha = 1f
                    if (dy < -20 * dp) {
                        swiped = true
                        dismissTop(activity)
                        true
                    } else if (dy > 20 * dp && stack.size > 1) {
                        swiped = true
                        val first = stack.removeAt(0)
                        stack.add(first)
                        render(activity)
                        true
                    } else {
                        scheduleDismiss()
                        swiped
                    }
                }
                else -> false
            }
        }

        scheduleDismiss()
    }

    private fun updatePillContents(pill: LinearLayout, item: Item, total: Int, activity: Activity, dp: Float) {
        val av = pill.getChildAt(0) as? TextView
        if (av != null) {
            val initial = item.senderName.trim().take(1).uppercase()
            av.text = initial
            av.background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Ui.accent(activity))
            }
            if (!item.avatarUrl.isNullOrBlank()) {
                Media.avatarInto(av, item.avatarUrl, initial)
            }
        }

        val info = pill.getChildAt(1) as? LinearLayout
        val topRow = info?.getChildAt(0) as? LinearLayout
        val titleView = topRow?.getChildAt(0) as? TextView
        val stackBadge = topRow?.getChildAt(1) as? TextView
        val msgView = info?.getChildAt(1) as? TextView

        if (titleView != null) Emoji.applyInto(titleView, item.senderName)
        if (msgView != null) Emoji.applyInto(msgView, item.text)
        if (stackBadge != null) {
            stackBadge.visibility = if (total > 1) View.VISIBLE else View.GONE
            stackBadge.text = "+${total - 1}"
        }

        pill.animate()
            .scaleX(1.03f)
            .scaleY(1.03f)
            .setDuration(120L)
            .withEndAction {
                pill.animate().scaleX(1f).scaleY(1f).setDuration(180L).start()
            }
            .start()
    }

    private fun dismissTop(activity: Activity) {
        if (stack.isNotEmpty()) stack.removeAt(0)
        if (stack.isNotEmpty()) {
            render(activity)
        } else {
            dismissImmediate()
        }
    }

    private fun scheduleDismiss() {
        dismissRunner?.let { main.removeCallbacks(it) }
        val r = Runnable { dismissImmediate() }
        dismissRunner = r
        main.postDelayed(r, 4800L)
    }

    fun dismissImmediate() {
        dismissRunner?.let { main.removeCallbacks(it) }
        dismissRunner = null
        stack.clear()
        val v = currentView ?: return
        currentView = null
        (v as? ViewGroup)?.let { vg ->
            for (idx in 0 until vg.childCount) {
                (vg.getChildAt(idx) as? CosmicHaloView)?.stopPulse()
            }
        }
        v.animate()
            .translationY(-40f)
            .alpha(0f)
            .scaleX(0.25f)
            .scaleY(0.4f)
            .setDuration(260L)
            .setInterpolator(DecelerateInterpolator(1.8f))
            .withEndAction {
                try {
                    (v.parent as? ViewGroup)?.removeView(v)
                } catch (_: Exception) {}
            }
            .start()
    }

    class CosmicHaloView(context: Context) : View(context) {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }
        private val auraPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
        }
        private var pulseAnimator: ValueAnimator? = null

        init {
            setLayerType(LAYER_TYPE_SOFTWARE, null)
        }

        override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
            super.onSizeChanged(w, h, oldw, oldh)
            if (w <= 0 || h <= 0) return
            val dp = resources.displayMetrics.density
            val cx = w / 2f
            val cy = h / 2f
            val radius = Math.max(w, h) / 1.5f
            val accent = Ui.accent(context)
            val colors = intArrayOf(
                Color.argb(70, Color.red(accent), Color.green(accent), Color.blue(accent)),
                Color.argb(30, Color.red(accent), Color.green(accent), Color.blue(accent)),
                Color.TRANSPARENT
            )
            val stops = floatArrayOf(0.0f, 0.52f, 1.0f)
            paint.shader = RadialGradient(cx, cy, radius, colors, stops, Shader.TileMode.CLAMP)
            paint.maskFilter = null

            auraPaint.color = Color.TRANSPARENT
            auraPaint.strokeWidth = 0f
            auraPaint.maskFilter = null
        }

        override fun onDraw(canvas: Canvas) {
            val dp = resources.displayMetrics.density
            val inset = 10f * dp
            if (width <= inset * 2 || height <= inset * 2) return
            val r = RectF(inset, inset, width - inset, height - inset)
            val cr = 34f * dp
            canvas.drawRoundRect(r, cr, cr, paint)
        }

        fun startPulse() {
            pulseAnimator?.cancel()
            pulseAnimator = ValueAnimator.ofFloat(0.70f, 1.0f).apply {
                duration = 2200L
                repeatMode = ValueAnimator.REVERSE
                repeatCount = ValueAnimator.INFINITE
                interpolator = AccelerateDecelerateInterpolator()
                addUpdateListener { va ->
                    val v = va.animatedValue as Float
                    alpha = v
                    val s = 0.96f + (v - 0.70f) / 0.30f * 0.08f
                    scaleX = s
                    scaleY = s
                }
                start()
            }
        }

        fun stopPulse() {
            pulseAnimator?.cancel()
            pulseAnimator = null
        }
    }
}
