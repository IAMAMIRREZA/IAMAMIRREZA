package ir.local.messenger

import android.app.Activity
import android.util.TypedValue
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView

object Orient {

    private class Rule(
        val id: Int,
        val size: Int = 0,
        val text: Int = 0,
        val top: Int = 0,
        val bottom: Int = 0,
        val height: Int = 0,
        val padH: Int = 0,
        val padTop: Int = 0
    )

    private val rules = arrayOf(
        Rule(R.id.emoji_panel, height = R.dimen.panel_h),
        // ---------- Calls ----------
        Rule(R.id.c_avatar, size = R.dimen.call_avatar, text = R.dimen.call_avatar_text, top = R.dimen.call_top_gap),
        Rule(R.id.c_active_row, bottom = R.dimen.call_bottom_gap),
        Rule(R.id.c_in_row, bottom = R.dimen.call_bottom_gap),
        Rule(R.id.intro_art, size = R.dimen.intro_art),
        Rule(R.id.intro_title, top = R.dimen.intro_gap, text = R.dimen.intro_title),
        Rule(R.id.intro_next, bottom = R.dimen.intro_btn_gap),
        // ---------- Sign-in ----------
        Rule(R.id.login_col, padH = R.dimen.login_side, padTop = R.dimen.login_top),
        Rule(R.id.logo_wrap, size = R.dimen.login_logo),
        Rule(R.id.logo_hero, size = R.dimen.login_hero),
        Rule(R.id.logo_img, size = R.dimen.login_mark),
        Rule(R.id.login_title, text = R.dimen.login_title),
        Rule(R.id.p_avatar, size = R.dimen.profile_avatar, text = R.dimen.profile_avatar_text)
    )

    fun apply(a: Activity) {
        val res = a.resources
        for (r in rules) {
            val v: View = a.findViewById(r.id) ?: continue
            try {
                val lp = v.layoutParams
                if (lp != null) {
                    if (r.size != 0) {
                        val n = res.getDimensionPixelSize(r.size)
                        lp.width = n
                        lp.height = n
                    }
                    if (r.height != 0) lp.height = res.getDimensionPixelSize(r.height)
                    if (lp is ViewGroup.MarginLayoutParams) {
                        if (r.top != 0) lp.topMargin = res.getDimensionPixelSize(r.top)
                        if (r.bottom != 0) lp.bottomMargin = res.getDimensionPixelSize(r.bottom)
                    }
                    v.layoutParams = lp
                }
                if (r.padH != 0 || r.padTop != 0) {
                    val h = if (r.padH != 0) res.getDimensionPixelSize(r.padH) else v.paddingStart
                    val t = if (r.padTop != 0) res.getDimensionPixelSize(r.padTop) else v.paddingTop
                    v.setPadding(h, t, h, v.paddingBottom)
                }
                if (r.text != 0 && v is TextView) {
                    v.setTextSize(TypedValue.COMPLEX_UNIT_PX, res.getDimension(r.text))
                }
            } catch (e: Throwable) {
            }
        }
        (a.findViewById<View>(R.id.c_active_row) as? LinearLayout)?.requestLayout()
    }
}
