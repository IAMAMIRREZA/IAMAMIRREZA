package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.WindowManager
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.DrawableCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/**
 * Shared window helpers.
 *
 * The app draws behind the status bar on every phone from Android 5 upward,
 * exactly like recent Telegram builds: the wallpaper and the message list fill
 * the whole screen while the header, the tab bar and the composer keep a safe
 * padding so nothing hides under the notch or the punch hole camera.
 */
object Ui {
    val animationsEnabled: Boolean
        get() = App.animationsEnabled && !NativeSettingsData.powerSavingEnabled


    /** Locale-aware digits; selecting English never inherits Persian numerals. */
    fun number(value: String): String = if (App.isEnglish()) {
        value.map { ch ->
            when (ch) {
                in '\u06f0'..'\u06f9' -> '0' + (ch - '\u06f0')
                in '\u0660'..'\u0669' -> '0' + (ch - '\u0660')
                else -> ch
            }
        }.joinToString("")
    } else Presence.faNum(value)

    @Suppress("DEPRECATION")
    fun locale(ctx: Context): java.util.Locale {
        val appLocale = androidx.appcompat.app.AppCompatDelegate.getApplicationLocales().get(0)
        if (appLocale != null) return appLocale
        if (Store.lang.isNotBlank()) return java.util.Locale.forLanguageTag(Store.lang)
        return if (Build.VERSION.SDK_INT >= 24) ctx.resources.configuration.locales[0]
        else ctx.resources.configuration.locale
    }

    /** Grow text controls instead of clipping when Android font scaling is large. */
    fun readable(v: View?) {
        if (v == null) return
        if (v is android.widget.TextView) {
            if (v.isClickable || v is android.widget.EditText) {
                v.minimumHeight = maxOf(v.minimumHeight, (48 * v.resources.displayMetrics.density).toInt())
                val lp = v.layoutParams
                if (lp != null && lp.height > 0 && v.resources.configuration.fontScale > 1.1f) {
                    lp.height = android.view.ViewGroup.LayoutParams.WRAP_CONTENT
                    v.layoutParams = lp
                }
            }
        }
        if (v is android.view.ViewGroup) for (i in 0 until v.childCount) readable(v.getChildAt(i))
    }

    fun isNight(a: Activity): Boolean {
        val mode = a.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return mode == Configuration.UI_MODE_NIGHT_YES
    }

    /** last measured system bar insets, so late views can still be padded */
    var topInset: Int = 0
        private set
    var bottomInset: Int = 0
        private set

    /**
     * Makes the window truly edge to edge. Works on Android 5+ because
     * WindowCompat falls back to the classic system-ui flags below API 30.
     */
    fun edgeToEdge(a: Activity, root: View?, barColor: Int = 0) {
        val win = a.window
        val night = isNight(a)
        if (root != null) paintAccent(root)
        if (!Store.fullScreenChat) {
            win.statusBarColor = if (barColor != 0) barColor else Color.TRANSPARENT
            WindowCompat.getInsetsController(win, win.decorView).isAppearanceLightStatusBars = !night
            return
        }
        win.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS)
        win.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        WindowCompat.setDecorFitsSystemWindows(win, false)
        win.statusBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 27) win.navigationBarColor = Color.TRANSPARENT
        // let the content reach into the notch area; the header keeps its padding
        if (Build.VERSION.SDK_INT >= 28) {
            win.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        WindowCompat.getInsetsController(win, win.decorView).isAppearanceLightStatusBars = !night
        if (root != null) {
            ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
                val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                val cut = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
                topInset = if (cut.top > bars.top) cut.top else bars.top
                bottomInset = bars.bottom
                insets
            }
            ViewCompat.requestApplyInsets(root)
        }
    }

    /**
     * Keeps a bar (header pill, tab bar, composer) clear of the status bar,
     * the notch and the keyboard while the screen behind it stays full bleed.
     */
    fun insetPad(v: View?, top: Boolean = false, bottom: Boolean = false, ime: Boolean = false) {
        if (v == null) return
        val padL = v.paddingLeft
        val padR = v.paddingRight
        val baseTop = v.paddingTop
        val baseBottom = v.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(v) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val cut = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            val safeTop = if (cut.top > bars.top) cut.top else bars.top
            var extraBottom = 0
            if (bottom) extraBottom = bars.bottom
            if (ime && keyboard.bottom > extraBottom) extraBottom = keyboard.bottom
            view.setPadding(
                padL,
                if (top) baseTop + safeTop else baseTop,
                padR,
                baseBottom + extraBottom
            )
            insets
        }
        ViewCompat.requestApplyInsets(v)
    }

    /** Lifts a floating bar (tab pill) above the navigation bar. */
    fun insetMargin(v: View?) {
        if (v == null) return
        val lp = v.layoutParams as? android.view.ViewGroup.MarginLayoutParams ?: return
        val base = lp.bottomMargin
        ViewCompat.setOnApplyWindowInsetsListener(v) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val p = view.layoutParams as? android.view.ViewGroup.MarginLayoutParams
            if (p != null && p.bottomMargin != base + bars.bottom) {
                p.bottomMargin = base + bars.bottom
                view.layoutParams = p
            }
            insets
        }
        ViewCompat.requestApplyInsets(v)
    }

    /**
     * Floats a header pill below the status bar / notch by growing its top
     * MARGIN instead of its padding, so the capsule keeps its compact height
     * and the list keeps scrolling underneath it.
     */
    fun insetTop(v: View?) {
        if (v == null) return
        val lp = v.layoutParams as? android.view.ViewGroup.MarginLayoutParams ?: return
        val base = lp.topMargin
        ViewCompat.setOnApplyWindowInsetsListener(v) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val cut = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val safe = if (cut.top > bars.top) cut.top else bars.top
            val p = view.layoutParams as? android.view.ViewGroup.MarginLayoutParams
            if (p != null && p.topMargin != base + safe) {
                p.topMargin = base + safe
                view.layoutParams = p
            }
            insets
        }
        ViewCompat.requestApplyInsets(v)
    }

    private var pendingHint: String? = null

    fun hint(ctx: Context?, msg: String?) {
        if (ctx == null || msg.isNullOrBlank()) return
        if (!Store.autoToasts) { pendingHint = msg; return }
        try {
            android.widget.Toast.makeText(ctx, msg, android.widget.Toast.LENGTH_SHORT).show()
        } catch (e: Throwable) {
        }
    }

    fun flushHint(ctx: Context?): Boolean {
        val msg = pendingHint ?: return false
        pendingHint = null
        if (ctx == null) return false
        try {
            android.widget.Toast.makeText(ctx, msg, android.widget.Toast.LENGTH_SHORT).show()
        } catch (e: Throwable) {
            return false
        }
        return true
    }

    /**
     * Springy press feedback. Buttons shrink a little while the finger is down
     * and bounce back on release, which is what makes the UI feel alive.
     * High-end phones get a longer, softer bounce than low-RAM ones.
     */
    fun press(vararg views: View?) {
        for (v in views) bindPress(v)
    }

    private fun bindPress(v: View?) {
        if (v == null) return
        if (!animationsEnabled) return
        val glassy = Glass.enabled()
        val down = if (glassy) 0.962f else if (App.tier >= App.TIER_HIGH) 0.92f else 0.95f
        val dim = if (glassy) 0.94f else 0.88f
        val outMs = if (glassy) 340L else if (App.tier >= App.TIER_HIGH) 240L else 160L
        var sx = 0f
        var sy = 0f
        v.setOnTouchListener { view, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    sx = ev.rawX
                    sy = ev.rawY
                    view.animate().scaleX(down).scaleY(down).alpha(dim).setDuration(70L)
                        .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                    if (glassy) {
                        val d = view.resources.displayMetrics.density
                        var big = kotlin.math.max(view.width, view.height) * 2.1f
                        if (big < 130f * d) big = 130f * d
                        if (big > 330f * d) big = 330f * d
                        Glass.bloom(view, ev.rawX, ev.rawY, big)
                    }
                }
                android.view.MotionEvent.ACTION_MOVE -> if (glassy) {
                    val d = view.resources.displayMetrics.density
                    val dx = ev.rawX - sx
                    val dy = ev.rawY - sy
                    val cap = 10f * d
                    var tx = dx * 0.17f
                    var ty = dy * 0.17f
                    if (tx > cap) tx = cap
                    if (tx < -cap) tx = -cap
                    if (ty > cap) ty = cap
                    if (ty < -cap) ty = -cap
                    var m = kotlin.math.sqrt(dx * dx + dy * dy) / (70f * d)
                    if (m > 1f) m = 1f
                    val ax = kotlin.math.abs(dx)
                    val ay = kotlin.math.abs(dy)
                    val h = if (ax + ay > 0f) ax / (ax + ay) else 0.5f
                    view.animate().cancel()
                    view.translationX = tx
                    view.translationY = ty
                    view.scaleX = down + m * (0.035f * h - 0.014f * (1f - h))
                    view.scaleY = down + m * (0.035f * (1f - h) - 0.014f * h)
                }
                android.view.MotionEvent.ACTION_UP,
                android.view.MotionEvent.ACTION_CANCEL ->
                    view.animate().scaleX(1f).scaleY(1f).alpha(1f)
                        .translationX(0f).translationY(0f).setDuration(outMs)
                        .setInterpolator(
                            if (glassy) android.view.animation.OvershootInterpolator(1.5f)
                            else android.view.animation.OvershootInterpolator(2.4f)
                        ).start()
            }
            false
        }
    }

    /** staggered list entrance: rows rise and fade in one after another */
    fun enter(v: View?, index: Int) {
        if (v == null || !animationsEnabled) return
        if (index > 8) return
        val d = v.resources.displayMetrics.density
        v.alpha = 0f
        v.translationY = 14f * d
        v.animate().alpha(1f).translationY(0f)
            .setStartDelay(index * 26L)
            .setDuration(if (App.tier >= App.TIER_HIGH) 320L else 180L)
            .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
            .start()
    }

    /** quick pop used when a value changes (counters, chips, toggles) */
    fun pop(v: View?) {
        if (v == null || !animationsEnabled) return
        v.scaleX = 0.82f
        v.scaleY = 0.82f
        v.animate().scaleX(1f).scaleY(1f).setDuration(240L)
            .setInterpolator(android.view.animation.OvershootInterpolator(3f)).start()
    }

    /**
     * Repaints every view tagged accent / accentbg with the colour the user
     * picked, so changing the accent instantly reaches headers, FABs, the
     * composer and the tab bar instead of only the theme default.
     */
    fun bounce(v: View?) {
        if (v == null || !animationsEnabled) return
        val d = v.resources.displayMetrics.density
        v.translationY = 0f
        v.animate().translationY(-6f * d).setDuration(120L).withEndAction {
            v.animate().translationY(0f).setDuration(320L)
                .setInterpolator(android.view.animation.OvershootInterpolator(4f)).start()
        }.start()
    }

    fun swell(v: View?) {
        if (v == null || !animationsEnabled) return
        v.animate().scaleX(1.14f).scaleY(1.14f).setDuration(110L).withEndAction {
            v.animate().scaleX(1f).scaleY(1f).setDuration(260L)
                .setInterpolator(android.view.animation.OvershootInterpolator(3.2f)).start()
        }.start()
    }

    fun pulse(v: View?) {
        if (v == null || !animationsEnabled) return
        if (v.getTag(R.id.tag_pulse) != null) return
        v.setTag(R.id.tag_pulse, true)
        val a = android.view.animation.AlphaAnimation(1f, 0.45f)
        a.duration = 780L
        a.repeatMode = android.view.animation.Animation.REVERSE
        a.repeatCount = android.view.animation.Animation.INFINITE
        v.startAnimation(a)
    }

    fun stopPulse(v: View?) {
        if (v == null) return
        v.clearAnimation()
        v.setTag(R.id.tag_pulse, null)
    }

    fun spin(v: View?) {
        if (v == null || !animationsEnabled) return
        v.animate().rotationBy(180f).setDuration(420L)
            .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f)).start()
    }

    fun crossFade(v: View?, apply: () -> Unit) {
        if (v == null) return
        if (!animationsEnabled) {
            apply()
            return
        }
        v.animate().alpha(0f).setDuration(90L).withEndAction {
            apply()
            v.animate().alpha(1f).setDuration(160L).start()
        }.start()
    }

    fun slideIn(v: View?, index: Int) {
        if (v == null || !animationsEnabled) return
        val d = v.resources.displayMetrics.density
        v.alpha = 0f
        v.translationY = 14f * d
        v.animate().alpha(1f).translationY(0f).setStartDelay(40L * index).setDuration(300L)
            .setInterpolator(android.view.animation.DecelerateInterpolator(1.9f)).start()
    }

    /**
     * Swaps a view's background at runtime and keeps it consistent with the
     * rest of the app.
     *
     * `setBackgroundResource` loads the drawable straight from resources, which
     * throws away two things the app applies on top of every surface: the
     * accent colour the user picked, and the liquid-glass material built by
     * [Glass.decorate]. Anything that repaints on state change - segmented
     * controls, filter chips, tab strips, selected rows - therefore reverted to
     * the stock blue and to a flat fill on the very first tap.
     *
     * Route those swaps through here instead of calling the platform method
     * directly, and state changes stay on-theme.
     */
    fun surface(v: View?, res: Int) {
        val view = v ?: return
        NativeSettingsData.initialize(view.context)
        view.setBackgroundResource(res)
        if (!NativeSettingsData.powerSavingEnabled) Glass.decorate(view)
        Accent.harmonize(view)
    }

    /**
     * Rebuilds the glass material for a view and its children.
     *
     * Needed after a subtree is inflated, recycled or repainted outside the
     * normal accent pass, and after the glass setting itself is toggled.
     */
    fun reglass(v: View?) {
        val view = v ?: return
        if (!NativeSettingsData.powerSavingEnabled) Glass.decorate(view)
        if (view is android.view.ViewGroup) {
            for (i in 0 until view.childCount) reglass(view.getChildAt(i))
        }
    }

    fun paintAccent(root: View?) {
        if (root == null) return
        NativeSettingsData.initialize(root.context)
        NativeSettingsData.traffic(root.context)
        val color = accent(root.context)
        walkAccent(root, color)
        try { FontManager.apply(root) } catch (_: Throwable) {}
    }

    fun onColor(bg: Int): Int {
        val dark = Color.BLACK
        return if (androidx.core.graphics.ColorUtils.calculateContrast(Color.WHITE, bg or Color.BLACK) >=
            androidx.core.graphics.ColorUtils.calculateContrast(dark, bg or Color.BLACK)) Color.WHITE else dark
    }

    fun accentCircleIcon(btn: android.widget.ImageView?, color: Int) {
        if (btn == null) return
        btn.setTag(R.id.tag_accent_skip, true)
        val fg = onColor(color)
        btn.imageTintList = android.content.res.ColorStateList.valueOf(fg)
        btn.setColorFilter(fg)
        val bg = android.graphics.drawable.GradientDrawable()
        bg.shape = android.graphics.drawable.GradientDrawable.OVAL
        bg.setColor(color)
        btn.background = bg
    }

    fun accentGlyph(btn: android.widget.ImageView?, color: Int) {
        if (btn == null) return
        btn.setTag(R.id.tag_accent_skip, true)
        btn.imageTintList = android.content.res.ColorStateList.valueOf(color)
        btn.setColorFilter(color)
    }

    private fun walkAccent(v: View, color: Int) {
        if (!NativeSettingsData.powerSavingEnabled) Glass.decorate(v)
        Accent.harmonize(v)
        val tag = v.tag as? String
        if (tag != null) {
            if (tag.contains("accentbg")) tintBg(v, color)
            else if (tag.contains("accent")) {
                if (v is android.widget.ImageView) v.setColorFilter(color)
                else if (v is android.widget.TextView) v.setTextColor(color)
                else tintBg(v, color)
            }
        } else {
            val tint = android.content.res.ColorStateList.valueOf(color)
            when (v) {
                is android.widget.SeekBar -> {
                    v.progressTintList = tint
                    v.thumbTintList = tint
                }
                is android.widget.ProgressBar -> {
                    v.progressTintList = tint
                    if (v.isIndeterminate) v.indeterminateTintList = tint
                }
                is androidx.appcompat.widget.SwitchCompat -> {
                    v.thumbTintList = knobTint(v.context, color)
                    v.trackTintList = railTint(v.context, color)
                }
                is android.widget.Switch -> {
                    v.thumbTintList = knobTint(v.context, color)
                    v.trackTintList = railTint(v.context, color)
                }
                is android.widget.CompoundButton -> v.buttonTintList = knobTint(v.context, color)
                is android.widget.EditText -> {
                    try {
                        v.backgroundTintList = null
                        v.setTextColor(androidx.core.content.ContextCompat.getColor(v.context, R.color.text))
                        v.setHintTextColor(androidx.core.content.ContextCompat.getColor(v.context, R.color.sub))
                        v.highlightColor = (color and 0x00FFFFFF) or 0x55000000
                        if (android.os.Build.VERSION.SDK_INT >= 29) {
                            v.textCursorDrawable?.setTint(color)
                            v.textSelectHandle?.setTint(color)
                        }
                    } catch (e: Throwable) {
                    }
                }
            }
        }
        if (v is android.view.ViewGroup) {
            for (i in 0 until v.childCount) walkAccent(v.getChildAt(i), color)
        }
    }

    fun tintDialog(d: androidx.appcompat.app.AlertDialog) {
        val color = accent(d.context)
        val ids = intArrayOf(
            android.app.AlertDialog.BUTTON_POSITIVE,
            android.app.AlertDialog.BUTTON_NEGATIVE,
            android.app.AlertDialog.BUTTON_NEUTRAL
        )
        for (id in ids) {
            val b = d.getButton(id)
            if (b != null) {
                b.setTextColor(color)
                b.isAllCaps = false
            }
        }
        paintAccent(d.window?.decorView)
    }

    class AccentBuilder : androidx.appcompat.app.AlertDialog.Builder {
        constructor(ctx: Context) : super(ctx)
        constructor(ctx: Context, themeId: Int) : super(ctx, themeId)

        override fun show(): androidx.appcompat.app.AlertDialog {
            val d = super.show()
            try {
                Ui.tintDialog(d)
                Glass.blurWindow(d.window)
                val dv = d.window?.decorView
                if (dv != null && animationsEnabled) {
                    dv.scaleX = 0.94f
                    dv.scaleY = 0.94f
                    dv.alpha = 0f
                    dv.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(190L)
                        .setInterpolator(android.view.animation.DecelerateInterpolator(1.7f))
                        .start()
                }
            } catch (e: Throwable) {
            }
            return d
        }
    }

    class Sheet(ctx: Context) : android.app.Dialog(ctx, R.style.SheetDialog) {
        init {
            window?.let { w ->
                w.setBackgroundDrawableResource(android.R.color.transparent)
                w.setLayout(android.view.WindowManager.LayoutParams.MATCH_PARENT, android.view.WindowManager.LayoutParams.MATCH_PARENT)
                w.setGravity(android.view.Gravity.BOTTOM)
            }
        }

        override fun setContentView(view: View) {
            val container = android.widget.FrameLayout(context).apply {
                layoutParams = android.view.ViewGroup.LayoutParams(
                    android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                    android.view.ViewGroup.LayoutParams.MATCH_PARENT
                )
                setOnClickListener { dismiss() }
            }
            val lp = android.widget.FrameLayout.LayoutParams(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                gravity = android.view.Gravity.BOTTOM
            }
            view.layoutParams = lp
            view.isClickable = true
            container.addView(view)
            super.setContentView(container)
        }

        override fun show() {
            window?.let { w ->
                w.setBackgroundDrawableResource(android.R.color.transparent)
                w.setLayout(android.view.WindowManager.LayoutParams.MATCH_PARENT, android.view.WindowManager.LayoutParams.MATCH_PARENT)
                w.setGravity(android.view.Gravity.BOTTOM)
            }
            super.show()
            try {
                Glass.blurWindow(window)
                Ui.paintAccent(window?.decorView)
            } catch (e: Throwable) {
            }
        }
    }

    fun tintSwitch(v: View?) {
        if (v == null) return
        val color = accent(v.context)
        when (v) {
            is androidx.appcompat.widget.SwitchCompat -> {
                v.thumbTintList = knobTint(v.context, color)
                v.trackTintList = railTint(v.context, color)
            }
            is android.widget.Switch -> {
                v.thumbTintList = knobTint(v.context, color)
                v.trackTintList = railTint(v.context, color)
            }
            is android.widget.CompoundButton -> v.buttonTintList = knobTint(v.context, color)
        }
    }

    private fun knobTint(ctx: Context, color: Int): android.content.res.ColorStateList {
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        val off = ContextCompat.getColor(ctx, R.color.sub)
        return android.content.res.ColorStateList(states, intArrayOf(color, off))
    }

    private fun railTint(ctx: Context, color: Int): android.content.res.ColorStateList {
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        val on = (color and 0x00FFFFFF) or (0x8A shl 24)
        val off = ContextCompat.getColor(ctx, R.color.stroke)
        return android.content.res.ColorStateList(states, intArrayOf(on, off))
    }

    /** accent palette: index 0 keeps the theme colour */
    private val palette = intArrayOf(
        0,
        0xFFE0533D.toInt(),
        0xFF7E57F0.toInt(),
        0xFF2FA84F.toInt(),
        0xFFF0913B.toInt(),
        0xFFE04A87.toInt()
    )

    val accentCount: Int
        get() = palette.size

    private fun lum(c: Int): Double {
        fun ch(v: Int): Double {
            val s = v / 255.0
            return if (s <= 0.03928) s / 12.92 else Math.pow((s + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * ch(Color.red(c)) + 0.7152 * ch(Color.green(c)) + 0.0722 * ch(Color.blue(c))
    }

    private fun ratio(a: Int, b: Int): Double {
        val x = lum(a)
        val y = lum(b)
        return if (x > y) (x + 0.05) / (y + 0.05) else (y + 0.05) / (x + 0.05)
    }

    private fun blend(a: Int, b: Int, t: Double): Int {
        val k = t.coerceIn(0.0, 1.0)
        return Color.rgb(
            (Color.red(a) + (Color.red(b) - Color.red(a)) * k).toInt(),
            (Color.green(a) + (Color.green(b) - Color.green(a)) * k).toInt(),
            (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k).toInt()
        )
    }

    private var fitNight = false
    private val fitCache = HashMap<Int, Int>()

    private fun fit(ctx: Context, raw: Int): Int {
        val night = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        if (night != fitNight) {
            fitNight = night
            fitCache.clear()
        }
        fitCache[raw]?.let { return it }
        var c = raw
        if (night) {
            val bg = ContextCompat.getColor(ctx, R.color.bg)
            var k = 0.0
            while (ratio(c, bg) < 4.5 && k < 0.62) {
                k += 0.05
                c = blend(raw, Color.WHITE, k)
            }
        } else {
            var k = 0.0
            while (ratio(c, Color.WHITE) < 4.0 && k < 0.62) {
                k += 0.05
                c = blend(raw, Color.BLACK, k)
            }
        }
        fitCache[raw] = c
        return c
    }

    fun accentAt(ctx: Context, i: Int): Int {
        if (i <= 0 || i >= palette.size) return ContextCompat.getColor(ctx, R.color.accent)
        return fit(ctx, palette[i])
    }

    fun accent(ctx: Context): Int = accentAt(ctx, Store.accentPick)

    fun mixTone(color: Int, turn: Float): Int {
        val hsv = FloatArray(3)
        Color.colorToHSV(color, hsv)
        hsv[0] = (hsv[0] + turn * 360f) % 360f
        hsv[1] = (hsv[1] * 0.94f).coerceIn(0f, 1f)
        return Color.HSVToColor(Color.alpha(color), hsv)
    }

    fun invalidateAccent() {
        fitCache.clear()
        Accent.invalidate()
        Glass.invalidate()
    }

    var prevFrame: android.graphics.Bitmap? = null

    fun capture(a: Activity) {
        if (NativeSettingsData.powerSavingEnabled) return
        try {
            val v = a.findViewById<View>(android.R.id.content) ?: return
            val w = v.width
            val h = v.height
            if (w <= 0 || h <= 0) return
            val scale = if (App.tier >= App.TIER_HIGH) 0.6f else 0.42f
            val bw = (w * scale).toInt()
            val bh = (h * scale).toInt()
            if (bw <= 0 || bh <= 0) return
            val bmp = android.graphics.Bitmap.createBitmap(bw, bh, android.graphics.Bitmap.Config.RGB_565)
            val c = android.graphics.Canvas(bmp)
            c.drawColor(ContextCompat.getColor(a, R.color.bg))
            c.scale(scale, scale)
            v.draw(c)
            prevFrame = bmp
        } catch (e: Throwable) {
        }
    }

    /** tints any drawable background without touching the shared resource */
    /**
     * Short horizontal shake used for invalid input. Same timing everywhere so
     * every screen speaks the same motion language.
     */
    fun shake(v: View?) {
        val view = v ?: return
        if (!animationsEnabled) return
        view.animate().cancel()
        val d = view.resources.displayMetrics.density
        val a = android.animation.ObjectAnimator.ofFloat(
            view, View.TRANSLATION_X,
            0f, -7f * d, 6f * d, -4f * d, 3f * d, 0f
        )
        a.duration = 380L
        a.interpolator = android.view.animation.DecelerateInterpolator()
        a.start()
    }

    /** Soft "breathe in" used when a card or sheet appears. */
    fun rise(v: View?, delay: Long = 0L) {
        val view = v ?: return
        if (!animationsEnabled) {
            view.alpha = 1f
            view.translationY = 0f
            return
        }
        view.animate().cancel()
        view.alpha = 0f
        view.translationY = 14f * view.resources.displayMetrics.density
        view.animate().alpha(1f).translationY(0f).setStartDelay(delay).setDuration(360L)
            .setInterpolator(android.view.animation.DecelerateInterpolator(1.6f)).start()
    }

    fun tintBg(v: View?, color: Int) {
        val d = v?.background ?: return
        if (Glass.retint(v, color)) return
        val m = d.mutate()
        DrawableCompat.setTint(m, color)
        v.background = m
    }


    private fun shade(c: Int, towards: Int, k: Float): Int {
        val t = k.coerceIn(0f, 1f)
        return Color.argb(
            255,
            (Color.red(c) + (Color.red(towards) - Color.red(c)) * t).toInt(),
            (Color.green(c) + (Color.green(towards) - Color.green(c)) * t).toInt(),
            (Color.blue(c) + (Color.blue(towards) - Color.blue(c)) * t).toInt()
        )
    }

    /**
     * setBackgroundResource(R.drawable.avatar_bg)
     * background.mutate().setColorFilter(colorFor(id), SRC_IN)
     */
    fun avatarPaint(v: View?, seed: String) {
        val view = v ?: return
        val base = MainActivity.colorFor(seed)
        val g = android.graphics.drawable.GradientDrawable(
            android.graphics.drawable.GradientDrawable.Orientation.TL_BR,
            intArrayOf(shade(base, Color.WHITE, 0.22f), base, shade(base, Color.BLACK, 0.14f))
        )
        g.shape = android.graphics.drawable.GradientDrawable.OVAL
        view.background = g
    }

    fun badgeAfter(tv: android.widget.TextView?, label: String, tone: Int = 0) {
        val t = tv ?: return
        val base = t.text?.toString() ?: ""
        val sb = android.text.SpannableStringBuilder(base)
        val at = sb.length + 1
        sb.append("  ")
        sb.setSpan(BadgeSpan(t.context, label, tone), at, at + 1,
            android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        t.text = sb
    }

    private class BadgeSpan(ctx: Context, private val label: String, tone: Int = 0) :
        android.text.style.ReplacementSpan() {
        private val bg = if (tone != 0) tone else Ui.accent(ctx)
        private val fg = Ui.onColor(bg)
        private val d = ctx.resources.displayMetrics.density
        private val padX = 5f * d
        private val h = 15f * d
        private val r = 7.5f * d
        private val fill = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
        private val ink = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
        private val rect = android.graphics.RectF()

        private fun sized(from: android.graphics.Paint): android.graphics.Paint {
            ink.set(from)
            ink.textSize = from.textSize * 0.62f
            ink.isFakeBoldText = true
            ink.letterSpacing = 0.06f
            ink.isAntiAlias = true
            ink.color = fg
            return ink
        }

        override fun getSize(
            paint: android.graphics.Paint, text: CharSequence?, start: Int, end: Int,
            fm: android.graphics.Paint.FontMetricsInt?
        ): Int = (sized(paint).measureText(label) + padX * 2).toInt()

        override fun draw(
            canvas: android.graphics.Canvas, text: CharSequence?, start: Int, end: Int,
            x: Float, top: Int, y: Int, bottom: Int, paint: android.graphics.Paint
        ) {
            val tp = sized(paint)
            val w = tp.measureText(label) + padX * 2
            val cy = y - paint.textSize * 0.34f
            rect.set(x, cy - h / 2f, x + w, cy + h / 2f)
            fill.color = bg
            fill.style = android.graphics.Paint.Style.FILL
            canvas.drawRoundRect(rect, r, r, fill)
            val fmt = tp.fontMetrics
            val ty = rect.centerY() - (fmt.ascent + fmt.descent) / 2f
            canvas.drawText(label, x + padX, ty, tp)
        }
    }
}
