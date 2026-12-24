package ir.local.messenger

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import kotlin.math.cos
import kotlin.math.sin

object ReactionAnimationEngine {

    private fun isEmojiCodePoint(cp: Int): Boolean {
        return (cp in 0x1F300..0x1FAFF) ||
               (cp in 0x1F1E6..0x1F1FF) ||
               (cp in 0x2600..0x27BF) ||
               (cp in 0x231A..0x23FA) ||
               (cp in 0x2B50..0x2B55) ||
               (cp in 0x3030..0x303D) ||
               (cp in 0x3297..0x3299) ||
               (cp in 0x203C..0x2049) ||
               (cp in 0x2122..0x21AA) ||
               (cp in 0x25AA..0x25FE) ||
               cp == 0xFE0F || cp == 0x200D || cp == 0x20E3
    }

    fun emojiCount(text: String): Int {
        val t = text.trim()
        if (t.isEmpty() || t.length > 80) return 0
        var count = 0
        var i = 0
        var joined = false
        while (i < t.length) {
            val cp = t.codePointAt(i)
            i += Character.charCount(cp)
            if (Character.isWhitespace(cp)) { if (joined) return 0; continue }
            if (cp == 0x200D) { if (count == 0 || joined) return 0; joined = true; continue }
            if (cp == 0xFE0F || cp == 0xFE0E || cp in 0x1F3FB..0x1F3FF || cp in 0xE0020..0xE007F) {
                if (count == 0 || joined) return 0
                continue
            }
            if (cp in 0x30..0x39 || cp == 0x23 || cp == 0x2A) {
                if (joined) return 0
                if (i < t.length && t.codePointAt(i) == 0xFE0F) i++
                if (i >= t.length || t.codePointAt(i) != 0x20E3) return 0
                i++; count++; continue
            }
            if (cp in 0x1F1E6..0x1F1FF) {
                if (joined || i >= t.length) return 0
                val next = t.codePointAt(i)
                if (next !in 0x1F1E6..0x1F1FF) return 0
                i += Character.charCount(next); count++; continue
            }
            if (!isEmojiCodePoint(cp) || cp == 0x20E3) return 0
            if (!joined) count++
            joined = false
        }
        return if (joined) 0 else count
    }

    fun isStandaloneEmoji(text: String): Boolean {
        val count = emojiCount(text)
        return count in 1..4
    }

    fun stopAnimation(view: View) {
        val anim = view.getTag(R.id.anim_tag_id) as? ValueAnimator
        anim?.cancel()
        view.setTag(R.id.anim_tag_id, null)
        view.scaleX = 1f
        view.scaleY = 1f
        view.rotation = 0f
        view.translationY = 0f
    }

    fun animateStandalone(view: View, text: String) {
        stopAnimation(view)
        if (!App.animationsEnabled || !Store.animatedEmojis) return

        val t = text.trim()
        val isHeart = t.contains("❤️") || t.contains("❤") || t.contains("💖") || t.contains("💓")
        val isFlame = t.contains("🔥")
        val isLaugh = t.contains("😂") || t.contains("🤣")
        val isLike = t.contains("👍")
        val isHeartEyes = t.contains("😍") || t.contains("🥰") || t.contains("🤩")
        val isParty = t.contains("🎉") || t.contains("🥳") || t.contains("🎊")
        val isClap = t.contains("👏")
        val isPoop = t.contains("💩")
        val isAngry = t.contains("😡") || t.contains("🤬")
        val isSad = t.contains("😢") || t.contains("😭") || t.contains("🥺")
        val isShock = t.contains("😮") || t.contains("😲") || t.contains("🤯")

        val anim = when {
            isHeart -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1400L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val s = when {
                            v < 0.15f -> 1f + (v / 0.15f) * 0.22f
                            v < 0.30f -> 1.22f - ((v - 0.15f) / 0.15f) * 0.18f
                            v < 0.45f -> 1.04f + ((v - 0.30f) / 0.15f) * 0.14f
                            v < 0.60f -> 1.18f - ((v - 0.45f) / 0.15f) * 0.18f
                            else -> 1f
                        }
                        view.scaleX = s
                        view.scaleY = s
                    }
                }
            }
            isFlame -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1600L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val s = 1f + 0.08f * sin(v * Math.PI * 2).toFloat()
                        val dy = -6f * sin(v * Math.PI * 2).toFloat()
                        view.scaleY = s
                        view.translationY = dy
                    }
                }
            }
            isLaugh -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1500L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val rot = 6f * sin(v * Math.PI * 4).toFloat() * (1f - v)
                        view.rotation = rot
                        view.scaleY = 1f + 0.06f * sin(v * Math.PI * 2).toFloat()
                    }
                }
            }
            isLike -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 2000L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        if (v < 0.3f) {
                            val p = v / 0.3f
                            view.translationY = -8f * sin(p * Math.PI).toFloat()
                            view.scaleX = 1f + 0.12f * sin(p * Math.PI).toFloat()
                            view.scaleY = view.scaleX
                        } else {
                            view.translationY = 0f
                            view.scaleX = 1f
                            view.scaleY = 1f
                        }
                    }
                }
            }
            isHeartEyes -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1800L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val s = 1f + 0.1f * sin(v * Math.PI * 2).toFloat()
                        view.scaleX = s
                        view.scaleY = s
                    }
                }
            }
            isParty -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1700L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val rot = 8f * sin(v * Math.PI * 2).toFloat()
                        val dy = -8f * sin(v * Math.PI).toFloat()
                        view.rotation = rot
                        view.translationY = dy
                        view.scaleX = 1f + 0.08f * sin(v * Math.PI * 2).toFloat()
                        view.scaleY = view.scaleX
                    }
                }
            }
            isClap -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1400L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val s = 1f + 0.12f * sin(v * Math.PI * 4).toFloat() * (1f - v)
                        view.scaleX = s
                        view.scaleY = s
                    }
                }
            }
            isPoop -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1900L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val sx = 1f + 0.12f * sin(v * Math.PI * 2).toFloat()
                        val sy = 1f - 0.08f * sin(v * Math.PI * 2).toFloat()
                        view.scaleX = sx
                        view.scaleY = sy
                    }
                }
            }
            isAngry -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1300L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val dx = 3f * sin(v * Math.PI * 12).toFloat() * (1f - v)
                        view.translationX = dx
                        view.scaleX = 1f + 0.06f * sin(v * Math.PI).toFloat()
                        view.scaleY = view.scaleX
                    }
                }
            }
            isSad -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 2400L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val dy = 5f * sin(v * Math.PI * 2).toFloat()
                        val rot = 3f * sin(v * Math.PI * 2).toFloat()
                        view.translationY = dy
                        view.rotation = rot
                    }
                }
            }
            isShock -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 1800L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val s = 1f + 0.14f * sin(v * Math.PI * 2).toFloat()
                        view.scaleX = s
                        view.scaleY = s
                    }
                }
            }
            else -> {
                ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = 2200L
                    repeatCount = ValueAnimator.INFINITE
                    addUpdateListener {
                        val v = it.animatedValue as Float
                        val dy = -4f * sin(v * Math.PI * 2).toFloat()
                        view.translationY = dy
                    }
                }
            }
        }

        view.setTag(R.id.anim_tag_id, anim)
        anim.start()
    }

    fun popChip(chip: View) {
        if (!App.animationsEnabled) return
        chip.scaleX = 0.72f
        chip.scaleY = 0.72f
        chip.animate()
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(280L)
            .setInterpolator(OvershootInterpolator(2.4f))
            .start()
    }

    private data class Particle(
        var x: Float,
        var y: Float,
        val vx: Float,
        val vy: Float,
        val size: Float,
        val char: String,
        val bmp: Bitmap?
    )

    fun burstEffect(activity: Activity, anchor: View, emoji: String, isLarge: Boolean = false) {
        if (!App.animationsEnabled) return
        if (activity.isFinishing || activity.isDestroyed) return

        val decor = activity.window?.decorView as? ViewGroup ?: return
        val loc = IntArray(2)
        anchor.getLocationInWindow(loc)

        val startX = loc[0] + anchor.width / 2f
        val startY = loc[1] + anchor.height / 2f
        val dp = activity.resources.displayMetrics.density

        val count = if (isLarge) 16 else 8
        val particles = ArrayList<Particle>(count)
        val symbol = emoji.trim()
        val szPx = ((if (isLarge) 36 else 26) * dp).toInt()
        val bitmapsList = ArrayList<Bitmap>()

        // 1. Direct code lookup
        val directCode = Emoji.codeOf(symbol) ?: Emoji.codeOf(symbol.replace("️", ""))
        if (directCode != null) {
            Emoji.bitmap(activity, directCode, szPx)?.let { bitmapsList.add(it) }
        }

        // 2. Multi-emoji parsing (e.g. "😄😄", "🔥❤️")
        if (bitmapsList.isEmpty()) {
            var i = 0
            while (i < symbol.length) {
                val cp = symbol.codePointAt(i)
                val charCount = Character.charCount(cp)
                var end = i + charCount
                while (end < symbol.length) {
                    val nextCp = symbol.codePointAt(end)
                    if (nextCp == 0xFE0F || nextCp == 0x200D || (nextCp in 0x1F3FB..0x1F3FF)) {
                        end += Character.charCount(nextCp)
                    } else break
                }
                val single = symbol.substring(i, end).trim()
                if (single.isNotEmpty()) {
                    val code = Emoji.codeOf(single) ?: Emoji.codeOf(single.replace("️", ""))
                    if (code != null) {
                        Emoji.bitmap(activity, code, szPx)?.let { bitmapsList.add(it) }
                    }
                }
                i = end
            }
        }

        for (i in 0 until count) {
            val angle = (Math.PI * 2 * i / count) + (Math.random() * 0.4 - 0.2)
            val speed = ((if (isLarge) 75 else 45) + Math.random() * 35) * dp
            val vx = (cos(angle) * speed).toFloat()
            val vy = (sin(angle) * speed - (30 * dp)).toFloat()
            val sz = ((if (isLarge) 26 else 18) + Math.random() * 8) * dp
            val pBmp = if (bitmapsList.isNotEmpty()) bitmapsList[i % bitmapsList.size] else null
            particles.add(Particle(startX, startY, vx, vy, sz.toFloat(), symbol, pBmp))
        }

        val overlayView = object : View(activity) {
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                typeface = Typeface.DEFAULT_BOLD
            }
            var fraction = 0f

            override fun onDraw(canvas: Canvas) {
                val t = fraction
                val alphaFactor = if (t < 0.6f) 1f else ((1f - t) / 0.4f).coerceIn(0f, 1f)
                paint.alpha = (alphaFactor * 255).toInt()

                val dstRect = RectF()

                for (p in particles) {
                    val curX = p.x + p.vx * t
                    val curY = p.y + p.vy * t + (55 * dp * t * t)
                    val pSize = p.size * (1f - t * 0.25f)
                    val bmp = p.bmp
                    if (bmp != null) {
                        dstRect.set(curX - pSize / 2f, curY - pSize / 2f, curX + pSize / 2f, curY + pSize / 2f)
                        canvas.drawBitmap(bmp, null as Rect?, dstRect, paint)
                    } else {
                        paint.textSize = pSize
                        canvas.drawText(p.char, curX - paint.textSize / 2f, curY + paint.textSize / 2f, paint)
                    }
                }
            }
        }

        overlayView.layout(0, 0, decor.width, decor.height)
        decor.overlay.add(overlayView)

        val anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = if (isLarge) 1100L else 750L
            interpolator = DecelerateInterpolator(1.4f)
            addUpdateListener {
                overlayView.fraction = it.animatedValue as Float
                overlayView.invalidate()
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    try {
                        decor.overlay.remove(overlayView)
                    } catch (_: Exception) {}
                }
            })
        }
        anim.start()
    }

    fun playBubbleEffect(view: View, effectName: String) {
        if (Ui.animationsEnabled) view.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
        NativeBubbleEffects.play(view, effectName)
    }

    private var activeWebView: android.webkit.WebView? = null
    private var activeFxView: View? = null
    private var activeAnim: ValueAnimator? = null
    private var activeHostContainer: ViewGroup? = null
    private var activeAnchor: java.lang.ref.WeakReference<View>? = null

    fun invalidateActive() {
        activeFxView?.postInvalidate()
    }

    fun dismissScreenEffect(): Boolean {
        val view = activeFxView ?: return false
        val host = activeHostContainer
        val animation = activeAnim
        // Clear first: cancel() can synchronously call onAnimationEnd.
        activeAnim = null
        activeFxView = null
        activeHostContainer = null
        activeAnchor = null
        animation?.cancel()
        val web = activeWebView
        activeWebView = null
        if (web != null && web === view) {
            try { host?.removeView(web); host?.overlay?.remove(web); web.stopLoading(); web.destroy() } catch (_: Exception) {}
            return true
        }

        try {
            view.animate().alpha(0f).setDuration(220L).withEndAction {
                try {
                    host?.removeView(view)
                    host?.overlay?.remove(view)
                } catch (_: Exception) {}
            }.start()
        } catch (_: Exception) {
            try {
                host?.removeView(view)
                host?.overlay?.remove(view)
            } catch (_: Exception) {}
        }
        return true
    }

    private fun startWebScreenEffect(activity: Activity, host: ViewGroup, id: String,
                                     anchor: View?, text: String, preview: Boolean): Boolean {
        var web: android.webkit.WebView? = null
        try {
            web = object : android.webkit.WebView(activity) {
                // Effects are visual overlays, never steal scrolling or input.
                override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean = false
            }
            val view = web
            view.setBackgroundColor(Color.TRANSPARENT)
            view.isVerticalScrollBarEnabled = false; view.isHorizontalScrollBarEnabled = false
            view.isFocusable = false; view.isClickable = false
            view.settings.javaScriptEnabled = true
            view.settings.domStorageEnabled = false
            view.settings.allowFileAccess = true
            view.settings.blockNetworkLoads = true
            view.settings.allowFileAccessFromFileURLs = false
            view.settings.allowUniversalAccessFromFileURLs = false
            val anchorLocation = IntArray(2); val hostLocation = IntArray(2)
            anchor?.getLocationOnScreen(anchorLocation); host.getLocationOnScreen(hostLocation)
            val scale = activity.resources.displayMetrics.density
            val r = org.json.JSONObject().apply {
                put("x", (anchorLocation[0]-hostLocation[0])/scale)
                put("y", (anchorLocation[1]-hostLocation[1])/scale)
                put("w", (anchor?.width ?: 1)/scale); put("h", (anchor?.height ?: 1)/scale)
            }
            val command = "window.nativeFxStart(" + org.json.JSONObject.quote(id) + "," + preview + "," + org.json.JSONObject.quote(text) + "," + r.toString() + ")"
            view.webViewClient = object : android.webkit.WebViewClient() {
                override fun onPageFinished(v: android.webkit.WebView, url: String) {
                    if (activeWebView !== v || url != "file:///android_asset/fx/index.html") return
                    v.evaluateJavascript(command) { result ->
                        if (activeWebView !== v) return@evaluateJavascript
                        if (result != "true") { dismissScreenEffect(); return@evaluateJavascript }
                        if (!preview) {
                            val began = android.os.SystemClock.uptimeMillis()
                            val poll = object : Runnable {
                                override fun run() {
                                    if (activeWebView !== v) return
                                    if (android.os.SystemClock.uptimeMillis() - began > 16000L) { dismissScreenEffect(); return }
                                    v.evaluateJavascript("Boolean(document.querySelector('.imessage-screen-fx'))") { playing ->
                                        if (activeWebView !== v) return@evaluateJavascript
                                        if (playing == "true") v.postDelayed(this, 500) else dismissScreenEffect()
                                    }
                                }
                            }
                            v.postDelayed(poll, 1000)
                        }
                    }
                }
            }
            host.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            activeWebView = view; activeFxView = view
            view.loadUrl("file:///android_asset/fx/index.html")
            return true
        } catch (_: Throwable) {
            if (web != null) { try { host.removeView(web); web.destroy() } catch (_: Throwable) {} }
            activeWebView = null; activeFxView = null
            return false
        }
    }

    fun playScreenEffect(activity: Activity, effectName: String, anchorView: View? = null, text: String = "", targetContainer: ViewGroup? = null) {
        if (!App.animationsEnabled || NativeSettingsData.powerSavingEnabled || activity.isFinishing || activity.isDestroyed) return
        dismissScreenEffect()
        (anchorView ?: activity.window?.decorView)?.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)

        val decor = targetContainer ?: (activity.window?.decorView as? ViewGroup) ?: return
        activeHostContainer = decor
        activeAnchor = if (anchorView != null) java.lang.ref.WeakReference(anchorView) else null
        val dp = activity.resources.displayMetrics.density

        // Use the exact same scene engine and assets as the web client. If WebView
        // cannot be created on this device, the existing native renderer remains.
        if (startWebScreenEffect(activity, decor, effectName, anchorView, text, targetContainer != null)) return

        val fxText = text.trim().ifBlank { "Hello" }
        val extraIds = setOf("snow", "sparkles", "bubbles", "petals", "emojirain", "shockwave", "warp", "rainbow", "disco")
        val extra = if (effectName in extraIds) ExtraScreenEffects(activity, effectName, text) else null

        val fxView = object : View(activity) {
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
            var progress = 0f

            override fun onDraw(canvas: Canvas) {
                val t = progress
                val w = canvas.width.toFloat()
                val h = canvas.height.toFloat()

                var targetX = w * 0.5f
                var targetY = h * 0.55f
                var targetW = 160f * dp
                var targetH = 48f * dp
                var targetRadius = 110f * dp

                val anch = activeAnchor?.get()
                if (anch != null && anch.isAttachedToWindow) {
                    val loc = IntArray(2)
                    anch.getLocationInWindow(loc)
                    val decorLoc = IntArray(2)
                    decor.getLocationInWindow(decorLoc)
                    targetX = (loc[0] - decorLoc[0]) + anch.width / 2f
                    targetY = (loc[1] - decorLoc[1]) + anch.height / 2f
                    targetW = anch.width.toFloat().coerceAtLeast(60f * dp)
                    targetH = anch.height.toFloat().coerceAtLeast(36f * dp)
                    targetRadius = (Math.max(targetW, targetH) * 0.72f + 18f * dp).coerceAtLeast(70f * dp)
                }

                if (extra != null) {
                    extra.draw(canvas, t, w, h, targetX, targetY)
                    return
                }
                when (effectName) {
                    "spotlight" -> {
                        paint.style = Paint.Style.FILL
                        val outerRadius = targetRadius + 140f * dp
                        val relStop = (targetRadius / outerRadius).coerceIn(0.2f, 0.52f)
                        val shader = android.graphics.RadialGradient(
                            targetX, targetY, outerRadius,
                            intArrayOf(
                                Color.argb(0, 0, 0, 0),
                                Color.argb(35, 255, 255, 255),
                                Color.argb(165, 4, 6, 12),
                                Color.argb(215, 4, 6, 12)
                            ),
                            floatArrayOf(0f, relStop, (relStop + 0.35f).coerceAtMost(0.85f), 1f),
                            android.graphics.Shader.TileMode.CLAMP
                        )
                        paint.shader = shader
                        canvas.drawRect(0f, 0f, w, h, paint)
                        paint.shader = null

                        // Soft luminous rounded halo precisely outlining the bubble
                        val haloRect = android.graphics.RectF(
                            targetX - targetW / 2f - 6f * dp,
                            targetY - targetH / 2f - 6f * dp,
                            targetX + targetW / 2f + 6f * dp,
                            targetY + targetH / 2f + 6f * dp
                        )
                        strokePaint.strokeWidth = 2.5f * dp
                        strokePaint.color = Color.argb(((1f - t * 0.25f) * 220).toInt().coerceIn(0, 255), 255, 255, 255)
                        canvas.drawRoundRect(haloRect, 18f * dp, 18f * dp, strokePaint)
                    }
                    "love" -> {
                        // Ambient warm vignette covering 100% full screen
                        paint.style = Paint.Style.FILL
                        paint.shader = null
                        paint.color = Color.argb((t * 110).toInt().coerceIn(0, 110), 180, 20, 60)
                        canvas.drawRect(0f, 0f, w, h, paint)

                        // Big beating heart
                        val heartSz = 140f * dp
                        val yPos = targetY - (h * 0.38f * t)
                        val beat = (Math.sin(t * 8 * Math.PI) * 0.12).toFloat()
                        val scale = 0.45f + t * 0.85f + beat
                        val alpha = if (t < 0.75f) 255 else ((1f - t) / 0.25f * 255).toInt().coerceIn(0, 255)

                        val codeHeart = Emoji.codeOf("❤️")
                        val heartBmp = if (codeHeart != null) Emoji.bitmap(activity, codeHeart, (heartSz * 1.5f).toInt()) else null
                        if (heartBmp != null) {
                            paint.alpha = alpha
                            val bw = heartBmp.width.toFloat() * scale
                            val bh = heartBmp.height.toFloat() * scale
                            val rect = RectF(targetX - bw / 2f, yPos - bh / 2f, targetX + bw / 2f, yPos + bh / 2f)
                            canvas.drawBitmap(heartBmp, null as Rect?, rect, paint)
                        } else {
                            paint.style = Paint.Style.FILL
                            paint.textSize = heartSz
                            paint.textAlign = Paint.Align.CENTER
                            paint.alpha = alpha
                            canvas.save()
                            canvas.scale(scale, scale, targetX, yPos)
                            canvas.drawText("❤️", targetX, yPos, paint)
                            canvas.restore()
                        }

                        // Fluttering mini hearts
                        val miniIcons = arrayOf("❤️", "💖", "💕", "✨", "🥰")
                        paint.textSize = 28f * dp
                        for (i in 0 until 18) {
                            val ang = (i * 20 + t * 180) * (Math.PI / 180)
                            val dist = (60f + (i % 4) * 35f) * dp * (0.3f + t * 0.9f)
                            val mx = targetX + (Math.cos(ang) * dist).toFloat()
                            val my = (targetY - (t * h * 0.45f)) + (Math.sin(ang) * dist * 0.5f).toFloat() - (i * 12 * dp)
                            if (my in 0f..h) {
                                paint.alpha = ((1f - t * 0.8f) * 230).toInt().coerceIn(0, 255)
                                val em = miniIcons[i % miniIcons.size]
                                val emCode = Emoji.codeOf(em)
                                val emBmp = if (emCode != null) Emoji.bitmap(activity, emCode, (28 * dp).toInt()) else null
                                if (emBmp != null) {
                                    val r = RectF(mx - emBmp.width / 2f, my - emBmp.height / 2f, mx + emBmp.width / 2f, my + emBmp.height / 2f)
                                    canvas.drawBitmap(emBmp, null as Rect?, r, paint)
                                } else {
                                    canvas.drawText(em, mx, my, paint)
                                }
                            }
                        }
                    }
                    "lasers" -> {
                        // Nightclub strobe ambient background
                        val strobeAlpha = (Math.abs(Math.sin(t * 14 * Math.PI)) * 140 + 80).toInt().coerceIn(60, 220)
                        canvas.drawColor(Color.argb(strobeAlpha, 15, 5, 28))

                        val laserColors = intArrayOf(
                            Color.parseColor("#00F3FF"),
                            Color.parseColor("#FF007F"),
                            Color.parseColor("#9B59B6"),
                            Color.parseColor("#00FF66"),
                            Color.parseColor("#FFE600"),
                            Color.WHITE
                        )

                        // Sweeping overhead laser rays
                        for (i in 0 until 16) {
                            val col = laserColors[i % laserColors.size]
                            val sweep = Math.sin((t * 5 * Math.PI + i * 0.4).toDouble()) * 0.45
                            val baseAngle = -Math.PI / 2 + (i - 8) * 0.14 + sweep
                            val rayLen = Math.max(w, h) * 1.6f
                            val endX = targetX + (Math.cos(baseAngle) * rayLen).toFloat()
                            val endY = targetY + (Math.sin(baseAngle) * rayLen).toFloat()

                            // Outer wide glow
                            strokePaint.strokeWidth = 7f * dp
                            strokePaint.color = Color.argb(85, Color.red(col), Color.green(col), Color.blue(col))
                            canvas.drawLine(targetX, targetY, endX, endY, strokePaint)

                            // Inner bright laser beam
                            strokePaint.strokeWidth = 2.5f * dp
                            strokePaint.color = col
                            canvas.drawLine(targetX, targetY, endX, endY, strokePaint)
                        }

                        // Horizontal scanning neon laser bar
                        val scanY = (h * ((t * 2.2f) % 1f))
                        paint.style = Paint.Style.FILL
                        paint.color = Color.parseColor("#8000F3FF")
                        canvas.drawRect(0f, scanY - 3f * dp, w, scanY + 3f * dp, paint)
                        paint.color = Color.WHITE
                        canvas.drawRect(0f, scanY - 1f * dp, w, scanY + 1f * dp, paint)
                    }
                    "echo" -> {
                        paint.style = Paint.Style.FILL
                        paint.textSize = 15f * dp
                        paint.textAlign = Paint.Align.CENTER

                        for (i in 0 until 24) {
                            val ang = (Math.PI * 2 * i / 24) + (i * 0.15)
                            val dist = (t * (Math.min(w, h) * 0.48f)) + (i * 8 * dp)
                            val ex = targetX + (Math.cos(ang) * dist).toFloat()
                            val ey = targetY + (Math.sin(ang) * dist).toFloat()
                            val bubbleW = (paint.measureText(fxText) + 24f * dp)
                            val bubbleH = 34f * dp

                            val alpha = ((1f - t) * 200).toInt().coerceIn(0, 255)
                            paint.color = Color.argb(alpha, 0, 122, 255)
                            val rect = android.graphics.RectF(ex - bubbleW / 2, ey - bubbleH / 2, ex + bubbleW / 2, ey + bubbleH / 2)
                            canvas.drawRoundRect(rect, 14f * dp, 14f * dp, paint)

                            paint.color = Color.argb(alpha, 255, 255, 255)
                            canvas.drawText(fxText, ex, ey + 5f * dp, paint)
                        }
                    }
                    "confetti", "celebration" -> {
                        val colors = intArrayOf(Color.RED, Color.YELLOW, Color.CYAN, Color.GREEN, Color.MAGENTA, Color.WHITE)
                        for (i in 0 until 60) {
                            val px = (w * ((i * 37) % 100) / 100f) + (Math.sin((t * 6 + i).toDouble()) * 20 * dp).toFloat()
                            val py = (h * t * 1.25f) - (i * 18 * dp)
                            if (py in 0f..h) {
                                paint.color = colors[i % colors.size]
                                paint.alpha = ((1f - t * 0.85f) * 255).toInt().coerceIn(0, 255)
                                canvas.drawRect(px, py, px + 9f * dp, py + 14f * dp, paint)
                            }
                        }
                    }
                    "balloons" -> {
                        val balloonColors = intArrayOf(
                            Color.parseColor("#E74C3C"),
                            Color.parseColor("#3498DB"),
                            Color.parseColor("#F1C40F"),
                            Color.parseColor("#2ECC71"),
                            Color.parseColor("#9B59B6"),
                            Color.parseColor("#E67E22")
                        )
                        for (i in 0 until 16) {
                            val bx = (w * (i * 21 % 86 + 6) / 100f) + (Math.sin((t * 3 + i).toDouble()) * 12 * dp).toFloat()
                            val by = (h * (1.2f - t * 1.55f)) - (i * 28 * dp)
                            val bRadius = (26 + (i % 5) * 4) * dp
                            paint.style = Paint.Style.FILL
                            paint.color = balloonColors[i % balloonColors.size]
                            paint.alpha = ((1f - t * 0.25f) * 255).toInt().coerceIn(0, 255)
                            canvas.drawCircle(bx, by, bRadius, paint)

                            // String attachment
                            strokePaint.strokeWidth = 1.5f * dp
                            strokePaint.color = Color.argb(120, 255, 255, 255)
                            canvas.drawLine(bx, by + bRadius, bx, by + bRadius + 28f * dp, strokePaint)
                        }
                    }
                    "fireworks" -> {
                        paint.style = Paint.Style.FILL
                        val centers = arrayOf(Pair(w * 0.3f, h * 0.25f), Pair(w * 0.7f, h * 0.22f), Pair(w * 0.5f, h * 0.42f), Pair(w * 0.25f, h * 0.45f))
                        for ((idx, center) in centers.withIndex()) {
                            val localT = (t * 2.2f - idx * 0.25f).coerceIn(0f, 1f)
                            if (localT > 0f) {
                                for (p in 0 until 32) {
                                    val ang = Math.PI * 2 * p / 32
                                    val dist = localT * 95f * dp
                                    val sx = center.first + (Math.cos(ang) * dist).toFloat()
                                    val sy = center.second + (Math.sin(ang) * dist).toFloat() + (localT * 18f * dp)
                                    val col = if (idx == 0) Color.YELLOW else (if (idx == 1) Color.CYAN else (if (idx == 2) Color.parseColor("#FF007F") else Color.GREEN))
                                    paint.color = col
                                    paint.alpha = ((1f - localT) * 255).toInt().coerceIn(0, 255)
                                    canvas.drawCircle(sx, sy, 3.5f * dp, paint)
                                }
                            }
                        }
                    }
                    "stars" -> {
                        // Cosmic deep night sky backdrop
                        paint.style = Paint.Style.FILL
                        paint.shader = null
                        paint.color = Color.argb(215, 6, 9, 22)
                        canvas.drawRect(0f, 0f, w, h, paint)

                        // Twinkling stars
                        paint.color = Color.WHITE
                        for (i in 0 until 40) {
                            val sx = (w * (i * 19 % 92 + 4) / 100f)
                            val sy = (h * (i * 23 % 92 + 4) / 100f)
                            val pulse = (sin((t * 10 + i).toDouble()) * 0.4 + 0.6).toFloat()
                            paint.alpha = (pulse * 220).toInt().coerceIn(40, 255)
                            canvas.drawCircle(sx, sy, 2f * dp * pulse, paint)
                        }

                        // Shooting meteor streaks
                        strokePaint.strokeCap = Paint.Cap.ROUND
                        for (i in 0 until 18) {
                            val localT = ((t * 2.5f) - (i * 0.12f)).coerceIn(0f, 1f)
                            if (localT > 0f && localT < 1f) {
                                val startMx = (w * (i * 29 % 110 - 5) / 100f)
                                val startMy = (h * (i * 17 % 45) / 100f)
                                val curMx = startMx + (localT * 220f * dp)
                                val curMy = startMy + (localT * 270f * dp)
                                val tailLen = 65f * dp
                                val tailX = curMx - (tailLen * 0.63f)
                                val tailY = curMy - (tailLen * 0.77f)

                                strokePaint.strokeWidth = 3.5f * dp
                                strokePaint.color = Color.argb(((1f - localT) * 160).toInt().coerceIn(0, 255), 100, 200, 255)
                                canvas.drawLine(tailX, tailY, curMx, curMy, strokePaint)

                                strokePaint.strokeWidth = 1.8f * dp
                                strokePaint.color = Color.argb(((1f - localT) * 255).toInt().coerceIn(0, 255), 255, 255, 255)
                                canvas.drawLine(tailX, tailY, curMx, curMy, strokePaint)
                            }
                        }
                    }
                    "flame" -> {
                        // Ambient warm amber flame vignette
                        paint.style = Paint.Style.FILL
                        paint.shader = null
                        val pulse = (sin(t * 8 * Math.PI) * 15 + 95).toInt().coerceIn(60, 130)
                        paint.color = Color.argb(pulse, 220, 50, 10)
                        canvas.drawRect(0f, 0f, w, h, paint)

                        // Rising flame embers
                        val flameColors = intArrayOf(
                            Color.parseColor("#FF3B00"),
                            Color.parseColor("#FF6A00"),
                            Color.parseColor("#FF9400"),
                            Color.parseColor("#FFC400"),
                            Color.parseColor("#FFE680"),
                            Color.WHITE
                        )
                        paint.style = Paint.Style.FILL
                        for (i in 0 until 42) {
                            val ex = (w * (i * 13 % 94 + 3) / 100f) + (sin((t * 6 + i).toDouble()) * 18 * dp).toFloat()
                            val ey = h - (h * 1.25f * ((t + (i * 0.05f)) % 1f))
                            if (ey in -20f..h) {
                                val col = flameColors[i % flameColors.size]
                                paint.color = col
                                val eRadius = (5 + (i % 5) * 2.2f) * dp * (1f - (ey / h) * 0.35f)
                                paint.alpha = ((1f - (h - ey) / h) * 240 + 15).toInt().coerceIn(40, 255)
                                canvas.drawCircle(ex, ey, eRadius, paint)
                            }
                        }
                    }
                    "aurora" -> {
                        // Deep night sky
                        paint.style = Paint.Style.FILL
                        paint.shader = null
                        paint.color = Color.argb(230, 8, 14, 28)
                        canvas.drawRect(0f, 0f, w, h, paint)

                        // Stars
                        paint.color = Color.WHITE
                        for (i in 0 until 35) {
                            val sx = (w * (i * 23 % 94 + 3) / 100f)
                            val sy = (h * (i * 19 % 80 + 5) / 100f)
                            val pulse = (sin((t * 8 + i).toDouble()) * 0.35 + 0.65).toFloat()
                            paint.alpha = (pulse * 200).toInt().coerceIn(30, 255)
                            canvas.drawCircle(sx, sy, 1.8f * dp * pulse, paint)
                        }

                        // Undulating Northern Lights curtains
                        val ribbonColors = intArrayOf(
                            Color.parseColor("#00FFA3"),
                            Color.parseColor("#00D2FF"),
                            Color.parseColor("#A855F7"),
                            Color.parseColor("#38BDF8")
                        )
                        for (r in 0 until 4) {
                            val col = ribbonColors[r]
                            val rPath = android.graphics.Path()
                            val baseY = h * (0.16f + r * 0.11f)
                            rPath.moveTo(0f, baseY)
                            var x = 0f
                            val step = 16f * dp
                            while (x <= w + step) {
                                val wave = (sin((x / (w * 0.45f) + t * 4 + r * 1.2).toDouble()) * 32 * dp).toFloat()
                                rPath.lineTo(x, baseY + wave)
                                x += step
                            }
                            rPath.lineTo(w, baseY + 90f * dp)
                            rPath.lineTo(0f, baseY + 90f * dp)
                            rPath.close()

                            val ribbonAlpha = (sin((t * 4 + r).toDouble()) * 35 + 85).toInt().coerceIn(40, 160)
                            paint.color = Color.argb(ribbonAlpha, Color.red(col), Color.green(col), Color.blue(col))
                            canvas.drawPath(rPath, paint)
                        }
                    }
                }
            }
        }

        // Preview is decorative: consuming its touches blocks effect swipes.
        fxView.isClickable = targetContainer == null
        fxView.isFocusable = targetContainer == null
        fxView.elevation = 9999f
        if (targetContainer == null) fxView.setOnClickListener { dismissScreenEffect() }

        val lp = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        if (targetContainer != null) {
            targetContainer.addView(fxView, lp)
        } else {
            decor.addView(fxView, lp)
        }
        activeFxView = fxView

        val anim = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = if (extra != null) 8000L else 3600L
            addUpdateListener {
                fxView.progress = it.animatedValue as Float
                fxView.invalidate()
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    dismissScreenEffect()
                }
            })
        }
        activeAnim = anim
        anim.start()
    }
}
