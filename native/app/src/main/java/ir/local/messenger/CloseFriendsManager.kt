package ir.local.messenger

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

object CloseFriendsManager {

    fun show(activity: Activity, onUpdated: (() -> Unit)? = null) {
        val isEn = Ui.locale(activity).language == "en"
        val d = activity.resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val recentChats = ShareUi14024.recent(activity).filter {
            it.optString("type") == "private" || it.has("peer")
        }

        val currentFriends = HashSet(Store.closeFriends)

        val sheet = Ui.Sheet(activity)
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(16f), px(12f), px(16f), px(20f))
            background = GradientDrawable().apply {
                setColor(Accent.col(activity, R.color.panel))
                cornerRadii = floatArrayOf(20f * d, 20f * d, 20f * d, 20f * d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(activity).apply {
            layoutParams = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            background = GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Color.parseColor("#44FFFFFF"))
            }
        }
        root.addView(grab)

        val head = TextView(activity).apply {
            text = if (isEn) "★ Close Friends (${currentFriends.size})" else "★ دوستان نزدیک (${Presence.faNum(currentFriends.size.toString())})"
            textSize = 17f
            setTextColor(Color.parseColor("#34C759"))
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, 0, 0, px(4f))
        }
        root.addView(head)

        val sub = TextView(activity).apply {
            text = if (isEn) "Only people in this list can see your Close Friends stories." else "تنها افرادی که در این لیست هستند می‌توانند استوری‌های دوستان نزدیک شما را ببینند."
            textSize = 12.5f
            setTextColor(Accent.col(activity, R.color.sub))
            setPadding(0, 0, 0, px(12f))
        }
        root.addView(sub)

        val scroll = ScrollView(activity).apply {
            layoutParams = LinearLayout.LayoutParams(-1, px(300f))
        }
        val list = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
        }
        scroll.addView(list)
        root.addView(scroll)

        for (c in recentChats) {
            val peer = c.optJSONObject("peer")
            val uid = peer?.optString("id") ?: c.optString("id")
            val title = peer?.optString("name") ?: c.optString("title")
            val avatarUrl = peer?.optString("avatar") ?: c.optString("avatar")
            if (uid.isBlank() || uid == Store.userId) continue

            val row = LinearLayout(activity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, px(8f), 0, px(8f))
                isClickable = true
                isFocusable = true
            }

            val av = TextView(activity).apply {
                val s = px(40f)
                layoutParams = LinearLayout.LayoutParams(s, s)
                text = title.trim().take(1).uppercase()
                textSize = 15f
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Ui.accent(activity))
                }
                Media.avatarInto(this, avatarUrl, title.take(1))
            }

            val tv = TextView(activity).apply {
                text = title
                textSize = 15f
                setTextColor(Accent.col(activity, R.color.text))
                setTypeface(typeface, Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = px(12f) }
            }

            val checkBtn = TextView(activity).apply {
                val isFriend = currentFriends.contains(uid)
                text = if (isFriend) "★ " + (if (isEn) "Added" else "افزوده شد") else (if (isEn) "Add" else "افزودن")
                textSize = 13f
                setTypeface(typeface, Typeface.BOLD)
                setPadding(px(14f), px(6f), px(14f), px(6f))
                setTextColor(if (isFriend) Color.WHITE else Color.parseColor("#34C759"))
                background = GradientDrawable().apply {
                    cornerRadius = 16f * d
                    if (isFriend) {
                        setColor(Color.parseColor("#34C759"))
                    } else {
                        setColor(Accent.col(activity, R.color.panel2))
                        setStroke(px(1f), Color.parseColor("#34C759"))
                    }
                }
            }

            row.setOnClickListener {
                if (currentFriends.contains(uid)) {
                    currentFriends.remove(uid)
                    checkBtn.text = if (isEn) "Add" else "افزودن"
                    checkBtn.setTextColor(Color.parseColor("#34C759"))
                    checkBtn.background = GradientDrawable().apply {
                        cornerRadius = 16f * d
                        setColor(Accent.col(activity, R.color.panel2))
                        setStroke(px(1f), Color.parseColor("#34C759"))
                    }
                } else {
                    currentFriends.add(uid)
                    checkBtn.text = "★ " + (if (isEn) "Added" else "افزوده شد")
                    checkBtn.setTextColor(Color.WHITE)
                    checkBtn.background = GradientDrawable().apply {
                        cornerRadius = 16f * d
                        setColor(Color.parseColor("#34C759"))
                    }
                }
                head.text = if (isEn) "★ Close Friends (${currentFriends.size})" else "★ دوستان نزدیک (${Presence.faNum(currentFriends.size.toString())})"
                Store.closeFriends = currentFriends
                onUpdated?.invoke()
            }

            row.addView(av)
            row.addView(tv)
            row.addView(checkBtn)
            list.addView(row)
        }

        sheet.setContentView(root)
        sheet.show()
    }
}
