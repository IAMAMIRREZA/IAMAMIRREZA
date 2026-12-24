package ir.local.messenger

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import androidx.core.content.ContextCompat

object Accent {

    private var mapPick = -1
    private var mapNight = false
    private var mapTheme = -1
    private var map: HashMap<Int, Int> = HashMap()

    private class Memo(val source: Drawable.ConstantState, val applied: Drawable)

    private val sampled = HashMap<Drawable.ConstantState, Int>()

    private fun night(ctx: Context): Boolean {
        val mode = ctx.resources.configuration.uiMode and
            android.content.res.Configuration.UI_MODE_NIGHT_MASK
        return mode == android.content.res.Configuration.UI_MODE_NIGHT_YES
    }

    private fun res(ctx: Context, id: Int): Int = ContextCompat.getColor(ctx, id)

    private fun mix(a: Int, b: Int, t: Float): Int {
        val k = t.coerceIn(0f, 1f)
        return Color.argb(
            255,
            (Color.red(a) + (Color.red(b) - Color.red(a)) * k).toInt(),
            (Color.green(a) + (Color.green(b) - Color.green(a)) * k).toInt(),
            (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k).toInt()
        )
    }

    private fun darken(c: Int, k: Float): Int = mix(c, Color.BLACK, k)
    private fun lighten(c: Int, k: Float): Int = mix(c, Color.WHITE, k)

    private fun table(ctx: Context): HashMap<Int, Int> {
        val pick = Store.accentPick
        val dark = night(ctx)
        val theme = Store.themePick
        if (pick == mapPick && dark == mapNight && theme == mapTheme && map.isNotEmpty()) return map
        val t = HashMap<Int, Int>()
        mapPick = pick
        mapNight = dark
        mapTheme = theme
        map = t

        t.putAll(Palette.table(ctx))

        if (pick <= 0) return t

        val a = Ui.accentAt(ctx, pick)
        val soft = if (dark) darken(a, 0.66f) else lighten(a, 0.86f)
        val deep = if (dark) lighten(a, 0.34f) else darken(a, 0.38f)
        val bubble = if (dark) darken(a, 0.34f) else a
        val faint = lighten(a, 0.80f)

        fun force(id: Int, to: Int) {
            t[res(ctx, id)] = to
        }
        force(R.color.accent, a)
        force(R.color.icon_tint, a)
        force(R.color.bubble_out, bubble)
        force(R.color.accent2, if (dark) lighten(a, 0.34f) else darken(a, 0.14f))
        force(R.color.accent_soft, soft)
        force(R.color.conn_bg, soft)
        force(R.color.conn_text, deep)
        force(R.color.time_out, faint)
        force(R.color.text_out, Palette.fit(Color.WHITE, bubble, 4.5))
        return t
    }

    private fun mapping(): Boolean = Store.accentPick > 0 || Store.themePick > 0

    fun of(ctx: Context, color: Int): Int {
        if (!mapping()) return color
        if (Color.alpha(color) == 0) return color
        val t = table(ctx)
        val opaque = color or 0xFF000000.toInt()
        val hit = t[opaque] ?: return color
        return (hit and 0x00FFFFFF) or (color and 0xFF000000.toInt())
    }

    fun col(ctx: Context, id: Int): Int = of(ctx, ContextCompat.getColor(ctx, id))

    fun drawable(ctx: Context, id: Int): Drawable? {
        val d = ContextCompat.getDrawable(ctx, id) ?: return null
        if (!mapping()) return d
        val m = d.mutate()
        recolor(ctx, m)
        return m
    }

    private fun list(ctx: Context, l: ColorStateList?): ColorStateList? {
        if (l == null) return null
        val d = l.defaultColor
        val n = of(ctx, d)
        if (n == d) return null
        return ColorStateList.valueOf(n)
    }

    private fun dominant(d: Drawable): Int {
        val key = d.constantState
        if (key != null) sampled[key]?.let { return it }
        var out = 0
        try {
            val n = 12
            val copy = key?.newDrawable()?.mutate() ?: d
            val bmp = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            copy.setBounds(0, 0, n, n)
            copy.draw(c)
            val counts = HashMap<Int, Int>()
            for (y in 0 until n) for (x in 0 until n) {
                val p = bmp.getPixel(x, y)
                if (Color.alpha(p) > 210) counts[p] = (counts[p] ?: 0) + 1
            }
            bmp.recycle()
            var best = 0
            for ((col, cnt) in counts) if (cnt > best) {
                best = cnt
                out = col
            }
        } catch (e: Throwable) {
            out = 0
        }
        if (key != null && sampled.size < 400) sampled[key] = out
        return out
    }

    private fun vectorish(d: Drawable): Boolean = when (d) {
        is android.graphics.drawable.BitmapDrawable -> false
        is android.graphics.drawable.NinePatchDrawable -> false
        is GifDrawable -> false
        else -> true
    }

    private fun recolor(ctx: Context, d: Drawable?, depth: Int = 0): Boolean {
        if (d == null || depth > 3) return false
        when (d) {
            is ColorDrawable -> {
                val n = of(ctx, d.color)
                if (n != d.color) {
                    d.color = n
                    return true
                }
                return false
            }
            is GradientDrawable -> {
                if (Build.VERSION.SDK_INT >= 24) {
                    var touched = false
                    val cols = d.colors
                    if (cols != null && cols.isNotEmpty()) {
                        val next = IntArray(cols.size)
                        for (i in cols.indices) next[i] = of(ctx, cols[i])
                        if (!next.contentEquals(cols)) {
                            d.colors = next
                            touched = true
                        }
                    } else {
                        val cur = d.color
                        val n = list(ctx, cur)
                        if (n != null) {
                            d.color = n
                            touched = true
                        }
                    }
                    return touched
                }
                val dom = dominant(d)
                val n = of(ctx, dom)
                if (dom != 0 && n != dom) {
                    d.setTint(n)
                    return true
                }
                return false
            }
            is RippleDrawable -> {
                var touched = false
                for (i in 0 until d.numberOfLayers) if (recolor(ctx, d.getDrawable(i), depth + 1)) touched = true
                return touched
            }
            is LayerDrawable -> {
                var touched = false
                for (i in 0 until d.numberOfLayers) if (recolor(ctx, d.getDrawable(i), depth + 1)) touched = true
                return touched
            }
            else -> {
                if (!vectorish(d)) return false
                val dom = dominant(d)
                if (dom == 0) return false
                val n = of(ctx, dom)
                if (n == dom) return false
                d.setTint(n)
                return true
            }
        }
    }

    fun harmonize(v: View) {
        if (!mapping()) return
        if (v.getTag(R.id.tag_accent_skip) != null) return
        val ctx = v.context ?: return
        try {
            if (v is TextView) {
                val src = (v.getTag(R.id.tag_accent_text) as? Int) ?: v.currentTextColor
                v.setTag(R.id.tag_accent_text, src)
                val n = of(ctx, src)
                if (n != v.currentTextColor) v.setTextColor(n)
                val hSrc = (v.getTag(R.id.tag_accent_hint) as? Int) ?: v.currentHintTextColor
                v.setTag(R.id.tag_accent_hint, hSrc)
                val hn = of(ctx, hSrc)
                if (hn != hSrc) v.setHintTextColor(hn)
            }
            if (v is ImageView) {
                val tl = v.imageTintList
                if (tl != null) {
                    val src = (v.getTag(R.id.tag_accent_tint) as? Int) ?: tl.defaultColor
                    v.setTag(R.id.tag_accent_tint, src)
                    val n = of(ctx, src)
                    if (n != tl.defaultColor) v.imageTintList = ColorStateList.valueOf(n)
                } else {
                    val d = v.drawable
                    if (d != null && vectorish(d)) {
                        val src = (v.getTag(R.id.tag_accent_tint) as? Int) ?: dominant(d)
                        v.setTag(R.id.tag_accent_tint, src)
                        val n = of(ctx, src)
                        if (src != 0 && n != src) v.setColorFilter(n)
                    }
                }            }
            val bg = v.background
            if (bg != null && !Glass.owns(bg)) {
                val memo = v.getTag(R.id.tag_accent_bg) as? Memo
                val src = if (memo != null && memo.applied === bg) memo.source else bg.constantState
                val probe = (src?.newDrawable(ctx.resources) ?: bg).mutate()
                if (recolor(ctx, probe)) {
                    v.background = probe
                    if (src != null) v.setTag(R.id.tag_accent_bg, Memo(src, probe))
                }
            }
        } catch (e: Throwable) {
        }
    }

    fun invalidate() {
        mapPick = -1
        mapTheme = -1
        map = HashMap()
    }
}
