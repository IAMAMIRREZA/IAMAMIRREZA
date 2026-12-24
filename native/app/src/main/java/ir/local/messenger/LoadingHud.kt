package ir.local.messenger

import android.app.Activity
import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.Gravity
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView

object LoadingHud {
    private var activeDialog: Dialog? = null

    fun show(
        activity: Activity,
        message: String? = null,
        onCancel: (() -> Unit)? = null
    ): Dialog? {
        dismiss()
        if (activity.isFinishing || activity.isDestroyed) return null
        val d = activity.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val isEn = Ui.locale(activity).language == "en"
        val label = message ?: if (isEn) "Loading..." else "در حال بارگذاری..."

        val dialog = Dialog(activity, R.style.AppDialog).apply {
            requestWindowFeature(Window.FEATURE_NO_TITLE)
            window?.let { win ->
                win.setBackgroundDrawableResource(android.R.color.transparent)
                win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
                win.setGravity(Gravity.CENTER)
                win.setDimAmount(0.35f)
                if (Build.VERSION.SDK_INT >= 31) {
                    win.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                    win.attributes = win.attributes.apply {
                        blurBehindRadius = px(16f)
                    }
                }
            }
            setCancelable(true)
            setCanceledOnTouchOutside(true)
            setOnCancelListener {
                onCancel?.invoke()
            }
        }

        val root = FrameLayout(activity).apply {
            setOnClickListener {
                dialog.cancel()
            }
        }

        // Telegram style floating pill
        val card = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(px(20f), px(13f), px(18f), px(13f))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#EE161B22"))
                cornerRadius = 28f * d
                setStroke(px(1f), Color.parseColor("#33FFFFFF"))
            }
            elevation = 16f * d
            // Tapping card stops/cancels immediately
            setOnClickListener {
                dialog.cancel()
            }
        }

        val spinner = ProgressBar(activity).apply {
            isIndeterminate = true
            val size = px(24f)
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                marginEnd = px(13f)
            }
            indeterminateTintList = ColorStateList.valueOf(Ui.accent(activity))
        }

        val text = TextView(activity).apply {
            this.text = label
            textSize = 14.5f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }

        val closeIc = ImageView(activity).apply {
            setImageResource(R.drawable.ic_close)
            setColorFilter(Color.parseColor("#99FFFFFF"))
            val size = px(16f)
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                marginStart = px(14f)
            }
        }

        card.addView(spinner)
        card.addView(text)
        card.addView(closeIc)

        val cardLp = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.CENTER
        }
        root.addView(card, cardLp)

        dialog.setContentView(root)
        try {
            dialog.show()
            activeDialog = dialog
        } catch (_: Exception) {}
        return dialog
    }

    fun dismiss() {
        try {
            activeDialog?.dismiss()
        } catch (_: Exception) {}
        activeDialog = null
    }
}
