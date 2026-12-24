package ir.local.messenger

import android.content.Context
import android.graphics.Color
import androidx.core.content.ContextCompat

object Palette {

    class ThemeColors(
        val dark: Boolean,
        val bg: Int,
        val panel: Int,
        val panel2: Int,
        val inBub: Int,
        val outBub: Int,
        val text: Int,
        val sub: Int,
        val accent: Int,
        val border: Int
    )

    class Theme(
        val id: String,
        val fa: String,
        val en: String,
        val darkTheme: ThemeColors,
        val lightTheme: ThemeColors
    ) {
        val label: String get() = if (App.isEnglish()) en else fa

        fun colors(dark: Boolean): ThemeColors = if (dark) darkTheme else lightTheme

        val dark: Boolean get() = isSysDark()
        val bg: Int get() = colors(isSysDark()).bg
        val panel: Int get() = colors(isSysDark()).panel
        val panel2: Int get() = colors(isSysDark()).panel2
        val inBub: Int get() = colors(isSysDark()).inBub
        val outBub: Int get() = colors(isSysDark()).outBub
        val text: Int get() = colors(isSysDark()).text
        val sub: Int get() = colors(isSysDark()).sub
        val accent: Int get() = colors(isSysDark()).accent
        val border: Int get() = colors(isSysDark()).border
    }

    private fun c(s: String): Int = Color.parseColor(s)

    fun isSysDark(ctx: Context? = null): Boolean {
        when (Store.themeMode) {
            1 -> return false
            2 -> return true
        }
        val c = ctx ?: App.instanceOrNull
        if (c != null) {
            val mode = c.resources.configuration.uiMode and
                android.content.res.Configuration.UI_MODE_NIGHT_MASK
            return mode == android.content.res.Configuration.UI_MODE_NIGHT_YES
        }
        return false
    }

    val list: List<Theme> = listOf(
        Theme("night", "شبِ تلگرام", "Telegram Night",
            ThemeColors(true, c("#0e1621"), c("#17212b"), c("#242f3d"), c("#182533"), c("#2b5278"), c("#f5f5f5"), c("#708499"), c("#5288c1"), c("#101921")),
            ThemeColors(false, c("#e7ebf0"), c("#ffffff"), c("#f1f4f7"), c("#ffffff"), c("#e3fee0"), c("#0b0f14"), c("#707579"), c("#3390ec"), c("#dfe4e8"))),
        Theme("day", "روز", "Day",
            ThemeColors(true, c("#0e1621"), c("#17212b"), c("#242f3d"), c("#182533"), c("#2b5278"), c("#f5f5f5"), c("#708499"), c("#5288c1"), c("#101921")),
            ThemeColors(false, c("#e7ebf0"), c("#ffffff"), c("#f1f4f7"), c("#ffffff"), c("#e3fee0"), c("#0b0f14"), c("#707579"), c("#3390ec"), c("#dfe4e8"))),
        Theme("indigo", "نیلی", "Indigo",
            ThemeColors(true, c("#0d1020"), c("#161a2e"), c("#202641"), c("#1b2140"), c("#3b3f8f"), c("#eceefb"), c("#8b90b8"), c("#7c83ff"), c("#0a0d1a")),
            ThemeColors(false, c("#edf0f8"), c("#ffffff"), c("#e3e7f4"), c("#ffffff"), c("#dfe4fc"), c("#121530"), c("#5c6284"), c("#505ad4"), c("#d8deee"))),
        Theme("forest", "جنگل", "Forest",
            ThemeColors(true, c("#0c1512"), c("#12211c"), c("#1b2f28"), c("#16261f"), c("#2f6b4f"), c("#eaf4ee"), c("#7d9b8c"), c("#3fae74"), c("#0a120f")),
            ThemeColors(false, c("#eaf2ed"), c("#ffffff"), c("#dfeee4"), c("#ffffff"), c("#d7f2e2"), c("#0d2218"), c("#4e6e5d"), c("#228a55"), c("#d4e5db"))),
        Theme("ember", "شفق", "Ember",
            ThemeColors(true, c("#141010"), c("#201817"), c("#2e2220"), c("#241b19"), c("#8a4326"), c("#f7eee9"), c("#a89189"), c("#ef7d45"), c("#120e0d")),
            ThemeColors(false, c("#f7ede8"), c("#ffffff"), c("#fae4dc"), c("#ffffff"), c("#fde4d8"), c("#2a140e"), c("#7d5950"), c("#d65520"), c("#ecd5cc"))),
        Theme("orchid", "ارغوان", "Orchid",
            ThemeColors(true, c("#120d18"), c("#1c1426"), c("#291c37"), c("#221830"), c("#6c3b8f"), c("#f3ecf9"), c("#a38fb5"), c("#c063e8"), c("#0f0a14")),
            ThemeColors(false, c("#f4ecf8"), c("#ffffff"), c("#ecddf2"), c("#ffffff"), c("#f3defa"), c("#22102c"), c("#735384"), c("#9c32c9"), c("#e6d3ee"))),
        Theme("midnight", "نیمه‌شب", "Midnight",
            ThemeColors(true, c("#000000"), c("#0b0b0d"), c("#17181c"), c("#131417"), c("#0f5f66"), c("#f2f4f6"), c("#7e8590"), c("#2ad3c6"), c("#000000")),
            ThemeColors(false, c("#eaf1f4"), c("#ffffff"), c("#dfeaee"), c("#ffffff"), c("#d2f2f4"), c("#0d1e22"), c("#526b72"), c("#0f8a94"), c("#d3e2e7"))),
        Theme("paper", "کاغذ", "Paper",
            ThemeColors(true, c("#1a1612"), c("#25201a"), c("#302a23"), c("#29231d"), c("#5e4324"), c("#f2ebe1"), c("#a19688"), c("#d49547"), c("#14110e")),
            ThemeColors(false, c("#efe7da"), c("#fdf8f0"), c("#f4ece0"), c("#fffdf8"), c("#d8ecd2"), c("#221c14"), c("#6d6459"), c("#b3762f"), c("#e2d6c4"))),
        Theme("lagoon", "مرجانی", "Lagoon",
            ThemeColors(true, c("#091519"), c("#102126"), c("#182e34"), c("#14272d"), c("#175e6d"), c("#e5f6f8"), c("#6e939d"), c("#1bb7cb"), c("#060f12")),
            ThemeColors(false, c("#e3eff2"), c("#ffffff"), c("#eef6f8"), c("#ffffff"), c("#cdeef0"), c("#0c1a1e"), c("#5c7a82"), c("#0f8f9e"), c("#d5e6ea"))),
        Theme("slate", "سنگی", "Slate",
            ThemeColors(true, c("#111418"), c("#191e24"), c("#242b33"), c("#1f252d"), c("#324e75"), c("#eef1f5"), c("#828e9e"), c("#628ecb"), c("#0d0f12")),
            ThemeColors(false, c("#eaecef"), c("#fbfcfd"), c("#f1f3f6"), c("#ffffff"), c("#dde5ef"), c("#12161c"), c("#65707e"), c("#4a6fa5"), c("#dde1e7"))),
        Theme("vice", "وایس سیتی", "Vice City",
            ThemeColors(true, c("#150a2b"), c("#1e0f38"), c("#2c1550"), c("#271447"), c("#b02a7d"), c("#fdf0ff"), c("#c4a3e8"), c("#ff2e88"), c("#3a1a5e")),
            ThemeColors(false, c("#f6eefc"), c("#ffffff"), c("#eddef7"), c("#ffffff"), c("#fcd6eb"), c("#260e40"), c("#7b4f99"), c("#e61a72"), c("#e8d3f4"))),
        Theme("amoled", "مشکی عمیق", "Deep Black",
            ThemeColors(true, c("#000000"), c("#050505"), c("#0a0a0a"), c("#0d0d0d"), c("#123a3f"), c("#f2f4f6"), c("#6f7680"), c("#2ad3c6"), c("#000000")),
            ThemeColors(false, c("#f2f3f5"), c("#ffffff"), c("#e6e8eb"), c("#ffffff"), c("#d2ebe7"), c("#000000"), c("#595e66"), c("#0d8277"), c("#d8dbdf")))
    )

    fun backdrop(ctx: Context): android.graphics.drawable.Drawable? {
        val th = active() ?: return null
        if (th.id != "vice") return null
        val isDark = isSysDark(ctx)
        val bg = th.colors(isDark).bg
        return try {
            if (isDark) {
                val night = android.graphics.drawable.GradientDrawable(
                    android.graphics.drawable.GradientDrawable.Orientation.BOTTOM_TOP,
                    intArrayOf(c("#3a1550"), c("#2a1247"), c("#1e0f38"), bg)
                )
                val glow = android.graphics.drawable.GradientDrawable()
                glow.shape = android.graphics.drawable.GradientDrawable.RECTANGLE
                glow.gradientType = android.graphics.drawable.GradientDrawable.RADIAL_GRADIENT
                glow.setGradientCenter(0.5f, 1.04f)
                glow.gradientRadius = ctx.resources.displayMetrics.widthPixels * 1.15f
                glow.colors = intArrayOf(c("#57ff2e88"), c("#1eff7a3d"), c("#00ff7a3d"))
                android.graphics.drawable.LayerDrawable(arrayOf(night, glow))
            } else {
                val day = android.graphics.drawable.GradientDrawable(
                    android.graphics.drawable.GradientDrawable.Orientation.BOTTOM_TOP,
                    intArrayOf(c("#ecd5f7"), c("#f3e3fa"), c("#f8eefa"), bg)
                )
                val glow = android.graphics.drawable.GradientDrawable()
                glow.shape = android.graphics.drawable.GradientDrawable.RECTANGLE
                glow.gradientType = android.graphics.drawable.GradientDrawable.RADIAL_GRADIENT
                glow.setGradientCenter(0.5f, 1.04f)
                glow.gradientRadius = ctx.resources.displayMetrics.widthPixels * 1.15f
                glow.colors = intArrayOf(c("#33e61a72"), c("#15ff6b9d"), c("#00ff6b9d"))
                android.graphics.drawable.LayerDrawable(arrayOf(day, glow))
            }
        } catch (e: Throwable) { null }
    }

    fun active(): Theme? {
        val i = Store.themePick
        return if (i in 1..list.size) list[i - 1] else null
    }


    private fun lin(v: Int): Double {
        val s = v / 255.0
        return if (s <= 0.03928) s / 12.92 else Math.pow((s + 0.055) / 1.055, 2.4)
    }
    private fun lum(c: Int): Double =
        0.2126 * lin(Color.red(c)) + 0.7152 * lin(Color.green(c)) + 0.0722 * lin(Color.blue(c))

    fun ratio(a: Int, b: Int): Double {
        val la = lum(a); val lb = lum(b)
        val hi = Math.max(la, lb); val lo = Math.min(la, lb)
        return (hi + 0.05) / (lo + 0.05)
    }

    private fun mix(a: Int, b: Int, t: Double): Int {
        val k = t.coerceIn(0.0, 1.0)
        return Color.rgb(
            (Color.red(a) + (Color.red(b) - Color.red(a)) * k).toInt(),
            (Color.green(a) + (Color.green(b) - Color.green(a)) * k).toInt(),
            (Color.blue(a) + (Color.blue(b) - Color.blue(a)) * k).toInt()
        )
    }

    fun fit(fg: Int, bg: Int, need: Double): Int {
        if (ratio(fg, bg) >= need) return fg
        val toward = if (lum(bg) > 0.4) Color.BLACK else Color.WHITE
        var t = 0.06
        while (t <= 1.0) {
            val c2 = mix(fg, toward, t)
            if (ratio(c2, bg) >= need) return c2
            t += 0.06
        }
        return toward
    }

    fun table(ctx: Context): HashMap<Int, Int> {
        val t = HashMap<Int, Int>()
        val th = active() ?: return t
        val isDark = isSysDark(ctx)
        val colors = th.colors(isDark)

        val text = fit(colors.text, colors.bg, 4.5)
        val textOnPanel = fit(text, colors.panel, 4.5)
        val finalText = if (ratio(textOnPanel, colors.bg) >= 4.5) textOnPanel else text
        val sub = fit(colors.sub, colors.panel, 3.0)
        val onIn = fit(finalText, colors.inBub, 4.5)
        val onOut = fit(if (isDark) Color.WHITE else Color.BLACK, colors.outBub, 4.5)
        val timeIn = fit(sub, colors.inBub, 3.0)
        val timeOut = fit(onOut, colors.outBub, 3.0)
        val accentOnPanel = fit(colors.accent, colors.panel, 3.0)
        val soft = mix(colors.panel, colors.accent, if (isDark) 0.22 else 0.14)

        fun put(id: Int, to: Int) {
            val from = ContextCompat.getColor(ctx, id)
            if (!t.containsKey(from)) t[from] = to
        }

        put(R.color.bg, colors.bg)
        put(R.color.chat_bg, colors.bg)
        put(R.color.panel, colors.panel)
        put(R.color.card, colors.panel)
        put(R.color.panel2, colors.panel2)
        put(R.color.panel3, mix(colors.panel, colors.bg, 0.4))
        put(R.color.stroke, colors.border)
        put(R.color.divider, colors.border)
        put(R.color.text, finalText)
        put(R.color.sub, sub)
        put(R.color.text_in, onIn)
        put(R.color.text_out, onOut)
        put(R.color.time_in, timeIn)
        put(R.color.time_out, timeOut)
        /* ---------- Bubbles ---------- */
        put(R.color.bubble_in, colors.inBub)
        put(R.color.bubble_out, colors.outBub)
        put(R.color.accent, colors.accent)
        put(R.color.accent2, accentOnPanel)
        put(R.color.icon_tint, colors.accent)
        put(R.color.accent_soft, soft)
        put(R.color.conn_bg, soft)
        put(R.color.conn_text, fit(colors.accent, soft, 4.5))
        return t
    }

    fun audit(): String {
        val sb = StringBuilder()
        for (th in list) {
            val text = fit(th.text, th.bg, 4.5)
            sb.append(th.id)
                .append("  bg=").append(String.format("%.2f", ratio(text, th.bg)))
                .append("  panel=").append(String.format("%.2f", ratio(fit(text, th.panel, 4.5), th.panel)))
                .append("  sub=").append(String.format("%.2f", ratio(fit(th.sub, th.panel, 3.0), th.panel)))
                .append("  in=").append(String.format("%.2f", ratio(fit(text, th.inBub, 4.5), th.inBub)))
                .append("  out=").append(String.format("%.2f", ratio(fit(Color.WHITE, th.outBub, 4.5), th.outBub)))
                .append('\n')
        }
        return sb.toString()
    }
}
