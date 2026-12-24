package ir.local.messenger

import android.app.Activity
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/** Persistent exact speed plus reversible press/drag preview (restored on UP/CANCEL/detach). */
class PlaybackSpeedController(private val activity: Activity, private val player: () -> MediaPlayer?,
                              private val label: (String) -> Unit) {
    var selected = 1f
        private set
    private val ui = Handler(Looper.getMainLooper())
    private var pending: Runnable? = null
    private var gestureView: View? = null
    private var active = false
    private var downX = 0f
    private var downY = 0f
    private var original = 1f
    private val slop = ViewConfiguration.get(activity).scaledTouchSlop
    fun text(value: Float = selected): String = String.format(Locale.US, "%.2f", value).trimEnd('0').trimEnd('.') + "×"
    fun apply(value: Float, remember: Boolean = true): Boolean {
        if (!value.isFinite() || value < 0.25f || value > 10f) return false
        if (!PreparedPlayers.speed(player(), value)) return false
        if (remember) selected = value
        label(text(value))
        return true
    }
    fun onPrepared() { apply(selected, false) }
    fun menu(anchor: View) {
        if (Build.VERSION.SDK_INT < 23 || !PreparedPlayers.isPrepared(player())) {
            Toast.makeText(activity, NativeMediaText.text(activity, "Speed is unavailable until playback is ready (Android 6+).", "سرعت پس از آماده شدن پخش در اندروید ۶ و بالاتر در دسترس است."), Toast.LENGTH_SHORT).show(); return
        }
        cancelGesture()
        val values = floatArrayOf(0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f, 3f, 5f, 10f)
        val popup = PopupMenu(activity, anchor)
        values.forEachIndexed { i, v -> popup.menu.add(0, i, i, text(v)) }
        popup.menu.add(0, 100, 100, NativeMediaText.text(activity, "Exact speed…", "سرعت دقیق…"))
        popup.setOnMenuItemClickListener {
            if (it.itemId == 100) exactDialog() else if (!apply(values[it.itemId])) unsupported()
            true
        }
        popup.show()
    }
    private fun unsupported() = Toast.makeText(activity,
        NativeMediaText.text(activity, "This decoder cannot use that speed.", "این رمزگشا از این سرعت پشتیبانی نمی‌کند."), Toast.LENGTH_SHORT).show()
    private fun exactDialog() {
        val d = activity.resources.displayMetrics.density
        val box = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setPadding((24*d).toInt(), (12*d).toInt(), (24*d).toInt(), 0) }
        val hint = TextView(activity).apply { text = "0.25× – 10.00×"; textSize = 16f }
        val input = EditText(activity).apply { inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL; setText(this@PlaybackSpeedController.text(selected).removeSuffix("×")); selectAll(); contentDescription = NativeMediaText.text(activity, "Playback speed", "سرعت پخش") }
        val slider = SeekBar(activity).apply { max = 975; progress = ((selected - 0.25f) * 100).roundToInt(); minimumHeight = (44*d).toInt() }
        slider.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, user: Boolean) { if (user) input.setText(String.format(Locale.US, "%.2f", 0.25f + p/100f)) }
            override fun onStartTrackingTouch(s: SeekBar?) { }
            override fun onStopTrackingTouch(s: SeekBar?) { }
        })
        box.addView(hint); box.addView(input); box.addView(slider)
        val dialog = Ui.AccentBuilder(activity).setTitle(NativeMediaText.text(activity, "Playback speed", "سرعت پخش"))
            .setView(box).setPositiveButton(android.R.string.ok, null).setNegativeButton(android.R.string.cancel, null).create()
        dialog.setOnShowListener {
            dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val value = input.text.toString().replace('٫', '.').replace(',', '.').map {
                    when (it) { in '۰'..'۹' -> '0' + (it - '۰'); in '٠'..'٩' -> '0' + (it - '٠'); else -> it }
                }.joinToString("").toFloatOrNull()
                if (value == null || !value.isFinite() || value !in 0.25f..10f) input.error = "0.25 – 10.00"
                else if (!apply(value)) unsupported() else dialog.dismiss()
            }
        }
        dialog.show()
    }
    fun attachGesture(view: View, onTap: () -> Unit) {
        view.setOnClickListener { onTap() }
        view.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    cancelGesture(); downX = ev.rawX; downY = ev.rawY; gestureView = v
                    val isRightSide = ev.x > v.width / 2f
                    pending = Runnable {
                        pending = null
                        if (PreparedPlayers.isPrepared(player())) {
                            original = selected
                            val boostSpeed = if (isRightSide) 2.0f else 0.5f
                            active = apply(boostSpeed, false)
                            if (active) {
                                v.parent?.requestDisallowInterceptTouchEvent(true)
                                try {
                                    v.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                                } catch (_: Exception) {}
                            }
                        }
                    }.also { ui.postDelayed(it, 240L) }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (active) {
                        val span = v.width.coerceAtLeast(1).toFloat()
                        val speed = (2.0f + (ev.rawX - downX) / span * 5f).coerceIn(0.25f, 5f)
                        apply((speed * 10).roundToInt() / 10f, false)
                    } else if (abs(ev.rawX-downX) > slop || abs(ev.rawY-downY) > slop) {
                        pending?.let { ui.removeCallbacks(it) }; pending = null
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    val tap = !active && abs(ev.rawX-downX) <= slop && abs(ev.rawY-downY) <= slop
                    cancelGesture()
                    if (tap) v.performClick()
                    true
                }
                MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> { cancelGesture(); true }
                else -> true
            }
        }
        view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(v: View) { }
            override fun onViewDetachedFromWindow(v: View) { cancelGesture() }
        })
    }
    fun cancelGesture() {
        pending?.let { ui.removeCallbacks(it) }; pending = null
        if (active) { apply(original, false); active = false }
        gestureView?.parent?.requestDisallowInterceptTouchEvent(false)
        gestureView = null
        label(text())
    }
}
