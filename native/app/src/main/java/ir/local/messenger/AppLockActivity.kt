package ir.local.messenger

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.content.Context
import android.os.Bundle
import android.os.CancellationSignal
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class AppLockActivity : AppCompatActivity() {

    private val dots = ArrayList<ImageView>()
    private val pin = StringBuilder()
    private val anims = ArrayList<ObjectAnimator>()

    private var busy = false
    private var bioBusy = false
    private var errored = false
    private var signal: CancellationSignal? = null

    private var card: View? = null
    private var sub: TextView? = null
    private var badge: View? = null
    private var bioRow: View? = null
    private var bioIcon: ImageView? = null

    private var accent = 0

    private val dp: Float get() = resources.displayMetrics.density

    private companion object {
        const val MAXPIN = 8
    }


    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            )
        } catch (e: Throwable) {
        }
        setContentView(R.layout.activity_applock)

        accent = Ui.accent(this)
        card = findViewById(R.id.al_card)
        sub = findViewById(R.id.al_sub)
        badge = findViewById(R.id.al_badge)
        bioRow = findViewById(R.id.al_bio)
        bioIcon = findViewById(R.id.al_bio_icon)

        Ui.accentGlyph(findViewById(R.id.al_badge_icon), Ui.onColor(accent))

        if (Store.lockType == "pattern") {
            findViewById<View>(R.id.al_dots)?.visibility = View.GONE
            findViewById<View>(R.id.al_pad)?.visibility = View.GONE
            sub?.text = getString(R.string.applock_pattern_enter)
            buildPatternView()
        } else {
            buildDots()
            buildPad()
        }
        setupBio()
        animateIn()
    }

    private fun buildPatternView() {
        val pad = findViewById<LinearLayout>(R.id.al_pad)
        val parent = pad.parent as? android.view.ViewGroup ?: return
        val pv = PatternLockView(this).apply {
            val d = resources.displayMetrics.density
            val size = (290 * d).toInt()
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                topMargin = (14 * d).toInt()
            }
            onPatternListener = { entered ->
                if (AppLock.verify(entered)) {
                    showSuccess()
                    success()
                } else {
                    showError()
                    Ui.shake(card)
                    buzz(90L)
                    say(getString(R.string.applock_wrong), true)
                }
            }
        }
        parent.addView(pv, parent.indexOfChild(pad))
    }

    override fun onStart() {
        super.onStart()
        AppLock.showing = true
        if (!AppLock.shouldLock()) {
            AppLock.showing = false
            finish()
            overridePendingTransition(0, 0)
        }
    }

    override fun onStop() {
        super.onStop()
        AppLock.showing = false
        cancelBio()
    }

    override fun onDestroy() {
        super.onDestroy()
        cancelBio()
        for (a in anims) {
            try { a.cancel() } catch (e: Throwable) {}
        }
        anims.clear()
    }

    @Suppress("DEPRECATION", "MissingSuperCall")
    override fun onBackPressed() {
        moveTaskToBack(true)
    }


    private fun buildDots() {
        val row = findViewById<LinearLayout>(R.id.al_dots)
        row.removeAllViews()
        dots.clear()
        val s = (11 * dp).toInt()
        val m = (5 * dp).toInt()
        for (i in 0 until MAXPIN) {
            val v = ImageView(this)
            val lp = LinearLayout.LayoutParams(s, s)
            lp.leftMargin = m
            lp.rightMargin = m
            v.layoutParams = lp
            v.setTag(R.id.tag_accent_skip, true)
            v.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            row.addView(v)
            dots.add(v)
        }
        paintDots(0, false)
    }

    private fun paintDots(n: Int, grew: Boolean) {
        for (i in dots.indices) {
            val d = dots[i]
            if (i < n) {
                d.setImageResource(R.drawable.al_dot_on)
                d.setColorFilter(accent)
            } else {
                d.setImageResource(R.drawable.al_dot_off)
                d.clearColorFilter()
            }
        }
        if (grew && n in 1..dots.size) Ui.pop(dots[n - 1])
    }

    /* ---------- Keyboard ---------- */

    private fun compact(): Boolean {
        val h = resources.displayMetrics.heightPixels / dp
        val w = resources.displayMetrics.widthPixels / dp
        return h < 700f || w < 360f
    }

    private fun buildPad() {
        val pad = findViewById<LinearLayout>(R.id.al_pad)
        pad.removeAllViews()
        val keys = arrayOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "back", "0", "ok")
        var i = 0
        for (r in 0 until 4) {
            val row = LinearLayout(this)
            row.orientation = LinearLayout.HORIZONTAL
            row.layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            for (c in 0 until 3) {
                row.addView(key(keys[i], i))
                i++
            }
            pad.addView(row)
        }
        /* The keypad is built in code, so it misses the accent-and-glass pass
           that runs over an inflated layout. Without this the digits kept the
           press and spotlight effects - both driven from the view, not from the
           background - while the circles themselves stayed flat. */
        pad.post { Ui.reglass(pad) }
    }

    private fun key(k: String, i: Int): View {
        val size = ((if (compact()) 60f else 66f) * dp).toInt()
        val m = (6 * dp).toInt()
        val v: View = when (k) {
            "back" -> auxKey(
                size, R.drawable.ic_backspace,
                ContextCompat.getColor(this, R.color.sub),
                getString(R.string.applock_clear_key)
            ) { onBack() }
            "ok" -> auxKey(
                size, R.drawable.ic_check, accent, getString(R.string.confirm)
            ) { submit() }
            else -> {
                val tv = TextView(this)
                tv.text = Presence.faNum(k)
                tv.gravity = Gravity.CENTER
                tv.textSize = if (compact()) 21f else 23f
                tv.setTextColor(ContextCompat.getColor(this, R.color.text))
                tv.setBackgroundResource(R.drawable.al_key_bg)
                tv.setTag(R.id.tag_accent_skip, true)
                Glass.force(tv)
                tv.setOnClickListener { onDigit(k) }
                tv
            }
        }
        val lp = LinearLayout.LayoutParams(size, size)
        lp.setMargins(m, m, m, m)
        v.layoutParams = lp
        v.isClickable = true
        v.isFocusable = true
        Ui.press(v)
        Ui.slideIn(v, i + 1)
        return v
    }

    private fun auxKey(
        size: Int,
        icon: Int,
        color: Int,
        label: String,
        onTap: () -> Unit
    ): ImageView {
        val iv = ImageView(this)
        iv.setImageResource(icon)
        iv.setBackgroundResource(R.drawable.al_key_ghost)
        val p = size / 4
        iv.setPadding(p, p, p, p)
        iv.setTag(R.id.tag_accent_skip, true)
        Glass.force(iv)
        iv.setColorFilter(color)
        iv.contentDescription = label
        iv.setOnClickListener { onTap() }
        return iv
    }


    private fun onDigit(d: String) {
        if (busy || pin.length >= MAXPIN) return
        clearError()
        pin.append(d)
        paintDots(pin.length, true)
        buzz(8L)
        val want = Store.lockLen
        if (want in 4..MAXPIN && pin.length == want) submit()
    }

    private fun onBack() {
        if (busy || pin.isEmpty()) return
        clearError()
        pin.deleteCharAt(pin.length - 1)
        paintDots(pin.length, false)
    }

    private fun submit() {
        if (busy) return
        if (pin.length < 4) {
            Ui.shake(card)
            buzz(60L)
            return
        }
        if (AppLock.verifyDuress(pin.toString())) {
            emergencyExit()
            return
        }
        if (AppLock.verify(pin.toString())) {
            Store.lockLen = pin.length
            success()
            return
        }
        pin.setLength(0)
        paintDots(0, false)
        Ui.shake(card)
        buzz(90L)
        say(getString(R.string.applock_wrong), true)
    }

    private fun emergencyExit() {
        if (busy) return
        busy = true
        cancelBio()
        pin.setLength(0)
        paintDots(0, false)
        val allDevices = Store.duressAll
        Realtime.stop()
        NotifyService.stop(this)
        val once = java.util.concurrent.atomic.AtomicBoolean(false)
        val handler = android.os.Handler(android.os.Looper.getMainLooper())
        val wipe = Runnable {
            if (!once.compareAndSet(false, true)) return@Runnable
            try {
                val am = getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
                if (!am.clearApplicationUserData()) {
                    busy = false
                    say(getString(R.string.duress_clear_failed), true)
                }
            } catch (_: Exception) {
                busy = false
                say(getString(R.string.duress_clear_failed), true)
            }
        }
        // Local wipe must not depend on a working network; revocation is best effort.
        handler.postDelayed(wipe, 4000L)
        Thread {
            try {
                if (!allDevices) Api.call("sessions", org.json.JSONObject().put("revoke", Store.deviceId), "POST", 2500)
                else Api.call("logout", org.json.JSONObject().put("all", true), "POST", 2500)
            } catch (_: Exception) {}
            handler.post(wipe)
        }.start()
    }

    private fun success() {
        if (busy) return
        busy = true
        cancelBio()
        AppLock.unlocked = true
        Store.lockLeftAt = 0L
        buzz(14L)
        Ui.swell(badge)
        val go = Runnable {
            finish()
            overridePendingTransition(0, android.R.anim.fade_out)
        }
        val host = card
        if (App.animationsEnabled && host != null) host.postDelayed(go, 190L) else go.run()
    }


    private fun clearError() {
        if (!errored) return
        say(getString(R.string.applock_enter_pin), false)
    }

    private fun say(text: String, bad: Boolean) {
        errored = bad
        val t = sub ?: return
        t.text = text
        t.setTextColor(ContextCompat.getColor(this, if (bad) R.color.danger else R.color.sub))
    }

    private fun buzz(ms: Long) {
        try {
            val vb = getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator ?: return
            if (!vb.hasVibrator()) return
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                vb.vibrate(android.os.VibrationEffect.createOneShot(ms, 110))
            } else {
                @Suppress("DEPRECATION") vb.vibrate(ms)
            }
        } catch (e: Throwable) {
        }
    }


    private fun setupBio() {
        val row = bioRow ?: return
        if (!Store.lockBio || !AppLock.bioAvailable(this)) {
            row.visibility = View.GONE
            return
        }
        row.visibility = View.VISIBLE
        row.setOnClickListener { startBio(true) }
        Ui.press(row)
        row.postDelayed({
            if (!isFinishing && !busy) startBio(false)
        }, 430L)
    }

    private fun startBio(manual: Boolean) {
        if (busy || bioBusy) return
        bioBusy = true
        Ui.pulse(bioIcon)
        signal = AppLock.bioPrompt(
            this,
            onOk = {
                bioBusy = false
                Ui.stopPulse(bioIcon)
                success()
            },
            onCancel = {
                bioBusy = false
                Ui.stopPulse(bioIcon)
                if (manual) say(getString(R.string.applock_use_pin), false)
            },
            onFail = { msg ->
                bioBusy = false
                Ui.stopPulse(bioIcon)
                if (manual) {
                    if (msg.isNullOrBlank()) say(getString(R.string.applock_use_pin), false)
                    else say(msg, true)
                }
            }
        )
        if (signal == null) {
            bioBusy = false
            Ui.stopPulse(bioIcon)
        }
    }

    private fun cancelBio() {
        try { signal?.cancel() } catch (e: Throwable) {}
        signal = null
        bioBusy = false
        Ui.stopPulse(bioIcon)
    }


    private fun animateIn() {
        Ui.rise(card, 0L)
        if (!App.animationsEnabled) return
        breathe(badge)
        ring(findViewById(R.id.al_pulse1), 0L)
        ring(findViewById(R.id.al_pulse2), 1300L)
        drift(findViewById(R.id.al_blob1), 46000L, 1f)
        drift(findViewById(R.id.al_blob2), 58000L, -1f)
    }

    private fun breathe(v: View?) {
        val view = v ?: return
        val a = ObjectAnimator.ofPropertyValuesHolder(
            view,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.055f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.055f)
        )
        a.duration = 1700L
        a.repeatMode = ObjectAnimator.REVERSE
        a.repeatCount = ObjectAnimator.INFINITE
        a.interpolator = android.view.animation.AccelerateDecelerateInterpolator()
        a.start()
        anims.add(a)
    }

    private fun ring(v: View?, delay: Long) {
        val view = v ?: return
        view.alpha = 0f
        val a = ObjectAnimator.ofPropertyValuesHolder(
            view,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.74f, 1.42f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.74f, 1.42f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 0.5f, 0f)
        )
        a.duration = 2600L
        a.startDelay = delay
        a.repeatCount = ObjectAnimator.INFINITE
        a.interpolator = android.view.animation.DecelerateInterpolator(1.4f)
        a.start()
        anims.add(a)
    }

    private fun drift(v: View?, dur: Long, dir: Float) {
        val view = v ?: return
        val a = ObjectAnimator.ofFloat(view, View.ROTATION, 0f, 360f * dir)
        a.duration = dur
        a.repeatCount = ObjectAnimator.INFINITE
        a.interpolator = android.view.animation.LinearInterpolator()
        a.start()
        anims.add(a)
    }
}
