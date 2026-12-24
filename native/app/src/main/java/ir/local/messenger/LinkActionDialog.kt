package ir.local.messenger

import android.app.Activity
import android.app.Dialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.ContextCompat

object LinkActionDialog {

    enum class TargetType {
        LINK,
        MENTION,
        PHONE
    }

    fun show(activity: Activity, type: TargetType, rawValue: String, onOpenProfile: ((String) -> Unit)? = null) {
        if (activity.isFinishing || activity.isDestroyed) return
        val value = rawValue.trim()
        val d = activity.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val isEn = Ui.locale(activity).language == "en"

        val dialog = Dialog(activity, R.style.AppDialog).apply {
            requestWindowFeature(Window.FEATURE_NO_TITLE)
            window?.let { win ->
                win.setBackgroundDrawableResource(android.R.color.transparent)
                win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
                win.setGravity(Gravity.CENTER)
                win.setDimAmount(0.46f)
                if (Build.VERSION.SDK_INT >= 31) {
                    win.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                    win.attributes = win.attributes.apply {
                        blurBehindRadius = px(24f)
                    }
                }
            }
        }

        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(px(24f), px(24f), px(24f), px(24f))
            setOnClickListener { dialog.dismiss() }
        }

        val card = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                setColor(Accent.col(activity, R.color.panel))
                cornerRadius = 18f * d
                setStroke(px(1f), Accent.col(activity, R.color.divider))
            }
            elevation = 16f * d
            setPadding(px(6f), px(6f), px(6f), px(6f))
            layoutParams = LinearLayout.LayoutParams(px(220f), ViewGroup.LayoutParams.WRAP_CONTENT)
            setOnClickListener { /* keep open */ }
        }

        fun addItem(title: String, iconRes: Int, onClick: () -> Unit) {
            val item = LinearLayout(activity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(px(14f), px(12f), px(14f), px(12f))
                background = GradientDrawable().apply {
                    cornerRadius = 12f * d
                    setColor(Color.TRANSPARENT)
                }
                isClickable = true
                Ui.press(this)
                setOnClickListener {
                    dialog.dismiss()
                    onClick()
                }
            }
            val ic = ImageView(activity).apply {
                setImageResource(iconRes)
                setColorFilter(Accent.col(activity, R.color.text))
                val size = px(20f)
                layoutParams = LinearLayout.LayoutParams(size, size).apply {
                    marginEnd = px(12f)
                }
            }
            val txt = TextView(activity).apply {
                text = title
                textSize = 15f
                setTextColor(Accent.col(activity, R.color.text))
            }
            item.addView(ic)
            item.addView(txt)
            card.addView(item)
        }

        fun copy(text: String, toastMsg: String) {
            val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("text", text))
            Toast.makeText(activity, toastMsg, Toast.LENGTH_SHORT).show()
        }

        when (type) {
            TargetType.LINK -> {
                addItem(if (isEn) "Open" else "باز کردن", R.drawable.ic_link) {
                    try {
                        val uri = Uri.parse(if (!value.startsWith("http")) "https://$value" else value)
                        activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (e: Exception) {
                        Toast.makeText(activity, e.message, Toast.LENGTH_SHORT).show()
                    }
                }
                addItem(if (isEn) "Copy Link" else "کپی پیوند", R.drawable.ic_copy) {
                    copy(value, if (isEn) "Link copied" else "پیوند کپی شد")
                }
                addItem(if (isEn) "Share" else "اشتراک‌گذاری", R.drawable.ic_share) {
                    try {
                        val i = Intent(Intent.ACTION_SEND).apply {
                            this.type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, value)
                        }
                        activity.startActivity(Intent.createChooser(i, value))
                    } catch (_: Exception) {}
                }
            }
            TargetType.MENTION -> {
                val uname = value.removePrefix("@")
                addItem(if (isEn) "View Profile" else "نمایش پروفایل", R.drawable.ic_user) {
                    onOpenProfile?.invoke(uname)
                }
                addItem(if (isEn) "Copy Username" else "کپی شناسه", R.drawable.ic_copy) {
                    copy("@$uname", if (isEn) "Username copied" else "شناسه کپی شد")
                }
            }
            TargetType.PHONE -> {
                addItem(if (isEn) "Call" else "تماس تلفنی", R.drawable.ic_phone) {
                    try {
                        val i = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$value"))
                        activity.startActivity(i)
                    } catch (e: Exception) {
                        Toast.makeText(activity, e.message, Toast.LENGTH_SHORT).show()
                    }
                }
                addItem(if (isEn) "Open in App" else "باز کردن در برنامه", R.drawable.ic_user) {
                    onOpenProfile?.invoke(value)
                }
                addItem(if (isEn) "Copy Number" else "کپی شماره", R.drawable.ic_copy) {
                    copy(value, if (isEn) "Phone number copied" else "شماره تلفن کپی شد")
                }
            }
        }

        root.addView(card)

        // Pill display at bottom
        val pill = TextView(activity).apply {
            text = value
            textSize = 13.5f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(px(16f), px(7f), px(16f), px(7f))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#D9121720"))
                cornerRadius = 16f * d
                setStroke(px(0.8f), Color.parseColor("#44FFFFFF"))
            }
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = px(12f)
            }
            layoutParams = lp
        }
        root.addView(pill)

        dialog.setContentView(root)
        dialog.show()
    }
}
