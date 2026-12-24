package ir.local.messenger

import android.app.Activity
import android.content.Intent
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.ContextCompat

/**
 * Shared bottom tab bar. Every host screen draws the same bar, so the bar never
 * disappears while switching between Contacts / Chats / Settings.
 */
object TabBar {

    const val CONTACTS = 0
    const val CHATS = 1
    const val SETTINGS = 2

    private var pending = -1

    private class Jiggle(private val cycles: Float, private val damp: Float) :
        android.view.animation.Interpolator {
        override fun getInterpolation(t: Float): Float {
            if (t <= 0f) return 0f
            if (t >= 1f) return 1f
            val e = Math.exp((-damp * t).toDouble())
            val c = Math.cos(2.0 * Math.PI * cycles * t)
            return (1.0 - e * c).toFloat()
        }
    }

    private val JIG_ICON = Jiggle(1.9f, 5.6f)

    private val JIG_PILL = Jiggle(1.35f, 5.0f)

    private const val BEAM = 0.85f

    private fun beam(bar: View?, pill: View, level: Float) {
        if (bar == null || NativeSettingsData.powerSavingEnabled) return
        val w = bar.width
        if (w <= 0 || pill.width <= 0) return
        val cx = pill.left + pill.translationX + pill.width / 2f
        Glass.spot(bar, cx / w, 0.5f, level)
    }

    fun attach(a: Activity, active: Int, onReselect: (() -> Unit)? = null) {
        paint(a, R.id.tab_contacts, R.id.tab_contacts_icon, R.id.tab_contacts_label, active == CONTACTS)
        paint(a, R.id.tab_chats, R.id.tab_chats_icon, R.id.tab_chats_label, active == CHATS)
        paint(a, R.id.tab_settings, R.id.tab_settings_icon, R.id.tab_settings_label, active == SETTINGS)

        wire(a, R.id.tab_contacts, active, CONTACTS, onReselect)
        wire(a, R.id.tab_chats, active, CHATS, onReselect)
        wire(a, R.id.tab_settings, active, SETTINGS, onReselect)
        movePill(a, active)

        a.findViewById<View>(R.id.tab_settings)?.setOnLongClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
            showAccountSwitcher(a)
            true
        }
    }

    fun showAccountSwitcher(a: Activity) {
        val accounts = Accounts.rows(a)
        if (accounts.isEmpty()) return

        val d = a.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val dialog = android.app.Dialog(a)
        dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)

        val root = android.widget.LinearLayout(a).apply {
            orientation = android.widget.LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(px(12f), px(8f), px(12f), px(8f))
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Accent.col(a, R.color.panel))
                cornerRadius = 28f * d
                setStroke(px(1f), Accent.col(a, R.color.divider))
            }
            elevation = 12f * d
            layoutDirection = android.view.View.LAYOUT_DIRECTION_LOCALE
        }

        val myId = Store.userId ?: ""

        for (acc in accounts) {
            val accId = acc.optString("id", "")
            val isActive = accId == myId
            val name = acc.optString("name", "").ifBlank { acc.optString("username", "Account") }
            val avatarUrl = acc.optString("avatar", "").ifBlank {
                if (isActive) (Store.userAvatar ?: "") else ""
            }
            val initial = name.trim().take(1).uppercase()

            val itemBox = android.widget.FrameLayout(a).apply {
                val size = px(46f)
                layoutParams = android.widget.LinearLayout.LayoutParams(size, size).apply { marginEnd = px(8f) }

                val tv = TextView(a).apply {
                    text = initial
                    textSize = 17f
                    gravity = android.view.Gravity.CENTER
                    setTextColor(android.graphics.Color.WHITE)
                    background = android.graphics.drawable.GradientDrawable().apply {
                        shape = android.graphics.drawable.GradientDrawable.OVAL
                        setColor(Accent.col(a, R.color.panel2))
                        if (isActive) {
                            setStroke(px(2.5f), Ui.accent(a))
                        }
                    }
                }
                addView(tv, android.widget.FrameLayout.LayoutParams(-1, -1))
                if (avatarUrl.isNotBlank()) {
                    Media.avatarInto(tv, avatarUrl, initial)
                } else {
                    Ui.avatarPaint(tv, accId)
                }
                isClickable = true
                setOnClickListener {
                    dialog.dismiss()
                    if (!isActive) {
                        Accounts.switchTo(a, accId, acc.optString("server", ""))
                    }
                }
                Ui.press(this)
            }
            root.addView(itemBox)
        }

        if (Accounts.canAdd(a)) {
            val addBtn = android.widget.FrameLayout(a).apply {
                val size = px(46f)
                layoutParams = android.widget.LinearLayout.LayoutParams(size, size)
                background = android.graphics.drawable.GradientDrawable().apply {
                    shape = android.graphics.drawable.GradientDrawable.OVAL
                    setColor(Accent.col(a, R.color.panel2))
                    setStroke(px(1f), Accent.col(a, R.color.divider))
                }
                val icon = ImageView(a).apply {
                    setImageResource(R.drawable.ic_plus)
                    setColorFilter(Ui.accent(a))
                    setPadding(px(11f), px(11f), px(11f), px(11f))
                }
                addView(icon, android.widget.FrameLayout.LayoutParams(-1, -1))
                isClickable = true
                setOnClickListener {
                    dialog.dismiss()
                    Accounts.beginAdd(a)
                }
                Ui.press(this)
            }
            root.addView(addBtn)
        }

        dialog.setContentView(root)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setGravity(android.view.Gravity.BOTTOM or android.view.Gravity.END)
        dialog.window?.attributes?.y = px(74f)
        dialog.window?.attributes?.x = px(16f)
        Glass.blurWindow(dialog.window)

        root.scaleX = 0.7f
        root.scaleY = 0.7f
        root.alpha = 0f
        dialog.setOnShowListener {
            root.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(220).setInterpolator(android.view.animation.OvershootInterpolator(1.2f)).start()
        }

        dialog.show()
    }

    private fun boxId(i: Int): Int = when (i) {
        CONTACTS -> R.id.tab_contacts
        SETTINGS -> R.id.tab_settings
        else -> R.id.tab_chats
    }

    /**
     * Slides the selection pill under the active tab. When the user arrives
     * from another tab the pill starts at the old slot and glides across, so
     * the only thing that moves is the selection itself.
     */
    private var animating = false

    fun sync(a: Activity) {
        val active = when (a) {
            is MainActivity -> CHATS
            is ContactsActivity -> CONTACTS
            is SettingsActivity -> SETTINGS
            else -> -1
        }
        if (active < 0) return
        movePill(a, active)
    }

    private fun movePill(a: Activity, active: Int) {
        val pill = a.findViewById<View>(R.id.tab_pill_view) ?: return
        val bar = a.findViewById<View>(R.id.tab_bar)
        val from = pending
        pending = -1
        pill.post { place(a, pill, active, from) }
        bar?.addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
            override fun onLayoutChange(
                v: View, l: Int, t: Int, r: Int, b: Int,
                ol: Int, ot: Int, orr: Int, ob: Int
            ) {
                v.removeOnLayoutChangeListener(this)
                if (!animating) place(a, pill, active, -1)
            }
        })
    }

    private fun place(a: Activity, pill: View, active: Int, from: Int) {
        val row = a.findViewById<View>(R.id.tab_row) ?: return
        val box = a.findViewById<View>(boxId(active)) ?: return
        if (box.width <= 0) return
        val lp = pill.layoutParams
        if (lp.width != box.width || lp.height != box.height) {
            lp.width = box.width
            lp.height = box.height
            pill.layoutParams = lp
            pill.requestLayout()
        }
        Ui.tintBg(pill, (Ui.accent(a) and 0x00FFFFFF) or (0x26 shl 24))
        pill.visibility = View.VISIBLE
        val bar = a.findViewById<View>(R.id.tab_bar)
        val target = (row.left + box.left - pill.left).toFloat()
        val src = if (from >= 0 && from != active) a.findViewById<View>(boxId(from)) else null
        if (src != null && Ui.animationsEnabled) {
            pill.animate().cancel()
            pill.translationX = (row.left + src.left - pill.left).toFloat()
            pill.scaleX = 0.84f
            pill.scaleY = 0.92f
            animating = true
            beam(bar, pill, BEAM)
            pill.animate().translationX(target).scaleX(1f).scaleY(1f).setDuration(300L)
                .setInterpolator(
                    android.view.animation.AnimationUtils
                        .loadInterpolator(a, R.interpolator.emphasized_out)
                )
                .setUpdateListener { beam(bar, pill, BEAM) }
                .withEndAction { animating = false; beam(bar, pill, BEAM) }.start()
        } else if (!animating) {
            pill.animate().cancel()
            pill.translationX = target
            pill.scaleX = 1f
            pill.scaleY = 1f
            beam(bar, pill, BEAM)
        }
    }

    private fun wire(a: Activity, boxId: Int, active: Int, target: Int, onReselect: (() -> Unit)?) {
        val box = a.findViewById<View>(boxId) ?: return
        box.setOnClickListener {
            jiggle(a, target, active)
            bloom(box)
            if (target == active) {
                pillJiggle(a)
                onReselect?.invoke()
                return@setOnClickListener
            }
            go(a, target)
        }
    }

    private fun jiggle(a: Activity, target: Int, active: Int) {
        if (!Ui.animationsEnabled) return
        val iconId = when (target) {
            CONTACTS -> R.id.tab_contacts_icon
            SETTINGS -> R.id.tab_settings_icon
            else -> R.id.tab_chats_icon
        }
        val icon = a.findViewById<View>(iconId) ?: return
        val rest = if (target == active) 1.06f else 1f
        icon.animate().cancel()
        icon.scaleX = rest * 0.84f
        icon.scaleY = rest * 0.84f
        icon.rotation = -8f
        icon.animate().scaleX(rest).scaleY(rest).rotation(0f)
            .setDuration(520L).setInterpolator(JIG_ICON).start()
    }

    private fun pillJiggle(a: Activity) {
        if (!Ui.animationsEnabled || animating) return
        val pill = a.findViewById<View>(R.id.tab_pill_view) ?: return
        if (pill.visibility != View.VISIBLE) return
        pill.animate().cancel()
        pill.scaleX = 0.90f
        pill.scaleY = 0.86f
        pill.animate().scaleX(1f).scaleY(1f)
            .setDuration(480L).setInterpolator(JIG_PILL).start()
    }

    private fun bloom(box: View) {
        if (!Ui.animationsEnabled) return
        try {
            val loc = IntArray(2)
            box.getLocationOnScreen(loc)
            Glass.bloom(
                box,
                loc[0] + box.width / 2f,
                loc[1] + box.height / 2f,
                box.width * 1.15f
            )
        } catch (e: Throwable) {
        }
    }

    private fun go(a: Activity, target: Int) {
        val cls = when (target) {
            CONTACTS -> ContactsActivity::class.java
            SETTINGS -> SettingsActivity::class.java
            else -> MainActivity::class.java
        }
        val current = when (a) {
            is ContactsActivity -> CONTACTS
            is SettingsActivity -> SETTINGS
            else -> CHATS
        }
        pending = current
        val i = Intent(a, cls)
        i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        a.startActivity(i)
        if (a !is MainActivity) {
            a.finish()
        }
        if (Ui.animationsEnabled) {
            a.overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
        } else {
            a.overridePendingTransition(0, 0)
        }
    }

    private fun paint(a: Activity, boxId: Int, iconId: Int, labelId: Int, on: Boolean) {
        val color = if (on) Ui.accent(a) else ContextCompat.getColor(a, R.color.tab_off)
        val icon = a.findViewById<ImageView>(iconId)
        if (icon != null) {
            icon.setColorFilter(color)
            icon.scaleX = if (on) 1.06f else 1f
            icon.scaleY = if (on) 1.06f else 1f
            icon.alpha = if (on) 1f else 0.85f
        }
        val label = a.findViewById<TextView>(labelId)
        if (label != null) {
            label.setTextColor(color)
            label.alpha = if (on) 1f else 0.85f
            label.setTypeface(
                label.typeface,
                if (on) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL
            )
        }
        val box = a.findViewById<View>(boxId) ?: return
        box.background = null
        box.isClickable = true
        box.isFocusable = true
    }
}
