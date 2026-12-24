package ir.local.messenger

import android.content.Context
import android.graphics.Typeface
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat

object FontManager {

    fun getFontRes(): Int {
        return when (Store.fontChoice) {
            "vazirmatn" -> R.font.font_vazirmatn
            "bnazanin" -> R.font.font_bnazanin
            else -> R.font.font_iransans
        }
    }

    private var cachedTypeface: Typeface? = null
    private var cachedKey: String = ""

    fun getTypeface(ctx: Context): Typeface {
        val cur = Store.fontChoice
        if (cachedTypeface != null && cachedKey == cur) return cachedTypeface!!
        val tf = try {
            ResourcesCompat.getFont(ctx.applicationContext, getFontRes()) ?: Typeface.DEFAULT
        } catch (_: Throwable) {
            Typeface.DEFAULT
        }
        cachedTypeface = tf
        cachedKey = cur
        return tf
    }

    fun apply(v: View?) {
        if (v == null) return
        val tf = getTypeface(v.context)
        walk(v, tf)
    }

    private fun walk(v: View, tf: Typeface) {
        if (v is TextView) {
            val isBold = v.typeface?.isBold == true
            v.setTypeface(tf, if (isBold) Typeface.BOLD else Typeface.NORMAL)
        }
        if (v is ViewGroup) {
            for (i in 0 until v.childCount) {
                walk(v.getChildAt(i), tf)
            }
        }
    }
}
