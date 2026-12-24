package ir.local.messenger

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Intent
import android.os.Bundle
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.DrawableCompat

class IntroActivity : AppCompatActivity() {

    private data class Slide(val art: Int, val title: Int, val desc: Int)

    private val slides = listOf(
        Slide(R.drawable.ic_intro_chat, R.string.intro_t1, R.string.intro_d1),
        Slide(R.drawable.ic_intro_lock, R.string.intro_t2, R.string.intro_d2),
        Slide(R.drawable.ic_intro_group, R.string.intro_t3, R.string.intro_d3),
        Slide(R.drawable.ic_intro_bolt, R.string.intro_t5, R.string.intro_d5),
        Slide(R.drawable.ic_intro_phone, R.string.intro_t4, R.string.intro_d4)
    )

    private var index = 0
    private lateinit var art: ImageView
    private lateinit var halo: FrameLayout
    private lateinit var title: TextView
    private lateinit var desc: TextView
    private lateinit var next: TextView
    private lateinit var dots: LinearLayout
    private lateinit var slideBox: View
    private var aurora: Aurora? = null
    private var detector: GestureDetector? = null

    private val loops = ArrayList<ObjectAnimator>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // only skip the tour on a normal cold start, never when replayed from Settings
        if (Store.introSeen && !isReplay()) {
            leave()
            return
        }
        setContentView(R.layout.activity_intro)
        Ui.edgeToEdge(this, findViewById(R.id.intro_root))

        art = findViewById(R.id.intro_art)
        halo = findViewById(R.id.intro_halo)
        title = findViewById(R.id.intro_title)
        desc = findViewById(R.id.intro_desc)
        next = findViewById(R.id.intro_next)
        dots = findViewById(R.id.intro_dots)
        slideBox = findViewById(R.id.intro_slide)
        // Long translations and large Android text sizes can scroll rather than overlap Next.
        (slideBox.parent as? ViewGroup)?.let { parent ->
            val at = parent.indexOfChild(slideBox)
            val old = slideBox.layoutParams
            parent.removeView(slideBox)
            val scroll = android.widget.ScrollView(this)
            scroll.isFillViewport = true
            scroll.isVerticalScrollBarEnabled = false
            scroll.addView(slideBox, ViewGroup.LayoutParams(-1, -2))
            parent.addView(scroll, at, old)
        }
        aurora = findViewById(R.id.intro_aurora)
        if (NativeSettingsData.powerSavingEnabled) aurora?.visibility = View.GONE

        val tone = Ui.accent(this)
        aurora?.paintTone(tone)
        Ui.tintBg(next, tone)
        next.setTextColor(Ui.onColor(tone))
        haloTint(tone)

        index = (savedInstanceState?.getInt("slide") ?: intent.getIntExtra("slide", 0)).coerceIn(0, slides.size - 1)
        buildDots()
        paint(false, 0)
        aurora?.focusOn(index, slides.size)

        // first frame gets the same staggered entrance as a swipe
        art.post {
            if (Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled) enterAll(0f, true)
        }

        findViewById<View>(R.id.intro_skip).setOnClickListener { finishIntro() }
        Ui.press(findViewById(R.id.intro_skip))

        Ui.insetPad(findViewById(R.id.intro_top), top = true)
        Ui.insetMargin(findViewById(R.id.intro_next))

        val glassBtn = findViewById<TextView>(R.id.intro_glass)
        paintGlassPill(glassBtn)
        Ui.press(glassBtn)
        glassBtn.setOnClickListener {
            Store.glassMode = !Store.glassMode
            Glass.invalidate()
            Ui.invalidateAccent()
            restartIntro()
        }

        val langBtn = findViewById<TextView>(R.id.intro_lang)
        langBtn.text = if (isEn()) "FA" else "EN"
        Ui.press(langBtn)
        langBtn.setOnClickListener {
            val next = if (isEn()) "fa" else "en"
            Store.lang = next
            App.applyLang(next)
            restartIntro()
        }
        Ui.readable(findViewById(R.id.intro_root))
        next.setOnClickListener {
            tapPulse(it)
            goTo(index + 1)
        }

        val density = resources.displayMetrics.density
        val minDx = 48f * density
        val listener = object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true
            override fun onFling(
                e1: MotionEvent?,
                e2: MotionEvent,
                velocityX: Float,
                velocityY: Float
            ): Boolean {
                val startX = e1?.x ?: return false
                val dx = e2.x - startX
                if (Math.abs(dx) < minDx) return false
                if (Math.abs(dx) < Math.abs(e2.y - (e1.y))) return false
                val forward = if (resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL) dx > 0f else dx < 0f
                if (forward) goTo(index + 1) else goTo(index - 1)
                return true
            }
        }
        val gd = GestureDetector(this, listener)
        detector = gd
        slideBox.setOnTouchListener { _, ev -> gd.onTouchEvent(ev) }
        findViewById<View>(R.id.intro_root).setOnTouchListener { _, ev -> gd.onTouchEvent(ev) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putInt("slide", index)
        super.onSaveInstanceState(outState)
    }

    private fun haloTint(tone: Int) {
        try {
            val bg = halo.background?.mutate() as? android.graphics.drawable.LayerDrawable ?: return
            (bg.getDrawable(0) as? android.graphics.drawable.GradientDrawable)
                ?.setColor((tone and 0x00FFFFFF) or 0x1F000000)
            (bg.getDrawable(1) as? android.graphics.drawable.GradientDrawable)
                ?.setStroke((1.4f * resources.displayMetrics.density).toInt(),
                    (tone and 0x00FFFFFF) or 0x59000000)
            halo.background = bg
        } catch (e: Throwable) {
        }
    }

    private fun goTo(target: Int) {
        if (target >= slides.size) {
            finishIntro()
            return
        }
        if (target < 0 || target == index) {
            if (Ui.animationsEnabled) Ui.shake(slideBox)
            return
        }
        val dir = if (target > index) 1 else -1
        index = target
        paint(true, dir)
        aurora?.focusOn(index, slides.size)
    }

    private fun buildDots() {
        dots.removeAllViews()
        val density = resources.displayMetrics.density
        for (i in slides.indices) {
            val d = View(this)
            val lp = LinearLayout.LayoutParams((8 * density).toInt(), (8 * density).toInt())
            lp.marginStart = (4 * density).toInt()
            lp.marginEnd = (4 * density).toInt()
            d.layoutParams = lp
            val page = i
            d.setOnClickListener { goTo(page) }
            dots.addView(d)
        }
    }

    private fun paintDots(animate: Boolean) {
        val d = resources.displayMetrics.density
        val small = (8 * d).toInt()
        val wide = (22 * d).toInt()
        for (i in 0 until dots.childCount) {
            val dot = dots.getChildAt(i)
            val on = i == index
            (dot.getTag(R.id.tag_pulse) as? ValueAnimator)?.cancel()
            Ui.surface(dot,
                if (on) R.drawable.intro_dot_on else R.drawable.intro_dot_off
            )
            if (on) Ui.tintBg(dot, Ui.accent(this))
            val target = if (on) wide else small
            val cur = dot.layoutParams.width
            if (!animate || !Ui.animationsEnabled || cur == target) {
                dot.layoutParams.width = target
                dot.requestLayout()
                dot.alpha = if (on) 1f else 0.45f
                continue
            }
            val a = ValueAnimator.ofInt(cur, target)
            a.duration = 300L
            a.interpolator = android.view.animation.AnimationUtils
                .loadInterpolator(this, R.interpolator.emphasized_out)
            a.addUpdateListener { v ->
                dot.layoutParams.width = v.animatedValue as Int
                dot.requestLayout()
            }
            dot.setTag(R.id.tag_pulse, a)
            a.start()
            dot.animate().alpha(if (on) 1f else 0.45f).setDuration(240L).start()
        }
    }

    private fun paint(animate: Boolean, dir: Int) {
        val s = slides[index]
        art.setImageResource(s.art)
        title.setText(s.title)
        desc.setText(s.desc)
        val last = index == slides.size - 1
        next.setText(if (last) R.string.intro_start else R.string.intro_next)
        findViewById<View>(R.id.intro_skip).visibility = if (last) View.INVISIBLE else View.VISIBLE
        paintDots(animate)
        if (animate && Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled) {
            val density = resources.displayMetrics.density
            val shift = (if (dir >= 0) 44f else -44f) * density
            slideBox.alpha = 1f
            slideBox.translationX = 0f
            enterAll(shift, false)
            if (last) shine()
        } else {
            slideBox.alpha = 1f
            slideBox.translationX = 0f
            for (v in listOf<View>(art, halo, title, desc)) {
                v.alpha = 1f
                v.translationX = 0f
                v.translationY = 0f
                v.scaleX = 1f
                v.scaleY = 1f
                v.rotation = 0f
            }
        }
    }

    private fun enterAll(shift: Float, first: Boolean) {
        val d = resources.displayMetrics.density
        enter(halo, shift * .7f, 0f, if (first) 40L else 0L, 360L, true)
        enter(art, shift * .3f, 0f, if (first) 60L else 20L, 340L, true)
        enter(title, shift, 14f * d, if (first) 120L else 70L, 300L, false)
        enter(desc, shift, 14f * d, if (first) 175L else 130L, 300L, false)
        enter(dots, shift * 0.35f, 10f * d, if (first) 230L else 180L, 280L, false)
        next.alpha = 0f
        next.translationY = 20f * d
        next.animate().alpha(1f).translationY(0f)
            .setStartDelay(if (first) 260L else 210L).setDuration(300L)
            .setInterpolator(DecelerateInterpolator(1.6f)).start()
    }

    private fun enter(v: View, shiftX: Float, shiftY: Float, delay: Long, dur: Long, pop: Boolean) {
        v.animate().cancel()
        v.alpha = 0f
        v.translationX = shiftX
        v.translationY = shiftY
        if (pop) {
            v.scaleX = 0.82f
            v.scaleY = 0.82f
            v.rotation = if (shiftX >= 0f) 8f else -8f
        }
        val a = v.animate()
            .alpha(1f)
            .translationX(0f)
            .translationY(0f)
            .setStartDelay(delay)
            .setDuration(dur)
            .setInterpolator(
                android.view.animation.AnimationUtils
                    .loadInterpolator(this, R.interpolator.emphasized_out)
            )
        if (pop) {
            a.scaleX(1f).scaleY(1f).rotation(0f)
            a.setInterpolator(OvershootInterpolator(1.5f))
        }
        a.start()
    }

    private fun tapPulse(v: View) {
        if (!Ui.animationsEnabled) return
        v.animate().cancel()
        v.scaleX = 0.96f
        v.scaleY = 0.94f
        v.animate().scaleX(1f).scaleY(1f).setDuration(260L)
            .setInterpolator(OvershootInterpolator(2.4f)).start()
    }

    private fun shine() {
        if (!Ui.animationsEnabled) return
        val v = next
        v.post {
            val w = v.width
            if (w <= 0) return@post
            val band = (w * 0.28f).coerceAtLeast(40f)
            val g = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(0x00FFFFFF, 0x40FFFFFF, 0x00FFFFFF)
            )
            val base = ContextCompat.getDrawable(this, R.drawable.btn_accent)?.mutate()
            if (base != null) DrawableCompat.setTint(base, Ui.accent(this))
            val layer = android.graphics.drawable.LayerDrawable(
                arrayOf(base ?: android.graphics.drawable.ColorDrawable(Ui.accent(this)), g)
            )
            v.background = layer
            val a = ValueAnimator.ofFloat(-band, w.toFloat())
            a.duration = 900L
            a.startDelay = 260L
            a.interpolator = AccelerateDecelerateInterpolator()
            a.addUpdateListener { it2 ->
                val x = it2.animatedValue as Float
                val left = x.toInt()
                val right = (w - (x + band)).toInt()
                layer.setLayerInset(1, left, 0, right, 0)
                v.invalidate()
            }
            a.addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(an: android.animation.Animator) {
                    val plain = ContextCompat.getDrawable(this@IntroActivity, R.drawable.btn_accent)?.mutate()
                    if (plain != null) DrawableCompat.setTint(plain, Ui.accent(this@IntroActivity))
                    v.background = plain
                }
            })
            a.start()
            shineAnim?.cancel()
            shineAnim = a
        }
    }

    private var shineAnim: ValueAnimator? = null


    private fun idleLoops() {
        stopLoops()
        if (!Ui.animationsEnabled) return
        val d = resources.displayMetrics.density

        loop(ObjectAnimator.ofFloat(art, View.TRANSLATION_Y, 0f, -6f * d, 0f), 3400L)
        loop(ObjectAnimator.ofFloat(art, View.ROTATION, -2.4f, 2.4f, -2.4f), 7200L)
        loop(ObjectAnimator.ofFloat(halo, View.SCALE_X, 1f, 1.035f, 1f), 4200L)
        loop(ObjectAnimator.ofFloat(halo, View.SCALE_Y, 1f, 1.035f, 1f), 4200L)
        loop(ObjectAnimator.ofFloat(next, View.SCALE_X, 1f, 1.028f, 1f), 2600L)
        loop(ObjectAnimator.ofFloat(next, View.SCALE_Y, 1f, 1.028f, 1f), 2600L)
    }

    private fun loop(a: ObjectAnimator, dur: Long) {
        a.duration = dur
        a.repeatCount = ValueAnimator.INFINITE
        a.interpolator = AccelerateDecelerateInterpolator()
        a.start()
        loops.add(a)
    }

    private fun stopLoops() {
        for (a in loops) {
            try { a.cancel() } catch (e: Throwable) { }
        }
        loops.clear()
        shineAnim?.cancel()
        shineAnim = null
    }

    override fun onDestroy() {
        stopLoops()
        super.onDestroy()
    }

    private fun finishIntro() {
        Store.introSeen = true
        leave()
    }

    private fun restartIntro() {
        val i = Intent(this, IntroActivity::class.java)
        if (isReplay()) i.putExtra("replay", true)
        i.putExtra("slide", index)
        i.addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION)
        startActivity(i)
        finish()
        overridePendingTransition(0, 0)
    }

    private fun paintGlassPill(tv: TextView) {
        val on = Store.glassMode
        tv.setText(R.string.glass_head)
        val tone = if (on) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub)
        tv.setTextColor(tone)
        tv.setCompoundDrawablesRelativeWithIntrinsicBounds(
            if (on) R.drawable.ic_check_small else 0, 0, 0, 0)
        tv.compoundDrawablePadding = (4 * resources.displayMetrics.density).toInt()
        val tick = tv.compoundDrawablesRelative[0]
        if (tick != null) {
            DrawableCompat.setTintList(tick, android.content.res.ColorStateList.valueOf(tone))
        }
        Ui.badgeAfter(tv, "BETA")
    }

    private fun isReplay(): Boolean = intent.getBooleanExtra("replay", false)

    private fun isEn(): Boolean = App.isEnglish()

    private fun leave() {
        if (isReplay()) {
            finish()
            overridePendingTransition(R.anim.fade_in, R.anim.fade_out)
            return
        }
        val target = if (Store.isLoggedIn) MainActivity::class.java else LoginActivity::class.java
        startActivity(Intent(this, target))
        finish()
        overridePendingTransition(R.anim.fade_in, R.anim.fade_out)
    }

    @Deprecated("back key walks one slide back before leaving")
    override fun onBackPressed() {
        if (index > 0) {
            goTo(index - 1)
            return
        }
        @Suppress("DEPRECATION")
        super.onBackPressed()
    }
}
