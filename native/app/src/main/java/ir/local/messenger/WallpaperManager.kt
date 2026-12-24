package ir.local.messenger

import android.content.Context
import android.graphics.*
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import androidx.core.content.ContextCompat
import java.io.File

object WallpaperManager {

    class TelegramPatternDrawable(
        private val isDark: Boolean,
        private val patternType: Int = 0
    ) : Drawable() {
        private val userScale: Float get() = try { Store.wallpaperPatternScale.coerceIn(0.6f, 2.4f) } catch (_: Exception) { 1.25f }

        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2.2f * userScale
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
            color = if (isDark) Color.argb(22, 255, 255, 255) else Color.argb(24, 10, 20, 30)
        }
        private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = if (isDark) Color.argb(12, 255, 255, 255) else Color.argb(14, 10, 20, 30)
        }

        override fun draw(canvas: Canvas) {
            val b = bounds
            val w = b.width().toFloat()
            val h = b.height().toFloat()
            if (w <= 0f || h <= 0f) return

            val sc = userScale
            val stepX = 104f * sc
            val stepY = 104f * sc
            paint.strokeWidth = 2.2f * sc

            var row = 0
            var y = 24f * sc
            while (y < h + stepY) {
                val offsetX = if (row % 2 == 1) (stepX / 2f) else 0f
                var x = offsetX - 24f * sc
                var col = 0
                while (x < w + stepX) {
                    val doodleIdx = (row * 3 + col + patternType) % 14
                    drawDoodle(canvas, x, y, doodleIdx, sc)
                    x += stepX
                    col++
                }
                y += stepY
                row++
            }
        }

        private fun drawDoodle(canvas: Canvas, cx: Float, cy: Float, type: Int, sc: Float) {
            canvas.save()
            canvas.translate(cx, cy)
            canvas.scale(sc, sc)
            when (type) {
                0 -> {
                    // Telegram Paper airplane
                    val path = Path().apply {
                        moveTo(-15f, 10f)
                        lineTo(17f, -15f)
                        lineTo(-6f, 17f)
                        lineTo(0f, 5f)
                        close()
                        moveTo(0f, 5f)
                        lineTo(17f, -15f)
                    }
                    canvas.drawPath(path, paint)
                }
                1 -> {
                    // Chat bubble
                    val r = RectF(-15f, -11f, 15f, 9f)
                    canvas.drawRoundRect(r, 6f, 6f, paint)
                    val tail = Path().apply {
                        moveTo(-6f, 9f)
                        lineTo(-13f, 16f)
                        lineTo(-1f, 9f)
                    }
                    canvas.drawPath(tail, paint)
                }
                2 -> {
                    // 5-point star
                    val star = Path().apply {
                        moveTo(0f, -14f)
                        lineTo(3.5f, -4f)
                        lineTo(14f, -3.5f)
                        lineTo(6.5f, 4f)
                        lineTo(8.5f, 14f)
                        lineTo(0f, 8.5f)
                        lineTo(-8.5f, 14f)
                        lineTo(-6.5f, 4f)
                        lineTo(-14f, -3.5f)
                        lineTo(-3.5f, -4f)
                        close()
                    }
                    canvas.drawPath(star, paint)
                }
                3 -> {
                    // Heart
                    val heart = Path().apply {
                        moveTo(0f, 12f)
                        cubicTo(-14f, 4f, -16f, -8f, -7f, -11f)
                        cubicTo(-1.5f, -13f, 0f, -6f, 0f, -6f)
                        cubicTo(0f, -6f, 1.5f, -13f, 7f, -11f)
                        cubicTo(16f, -8f, 14f, 4f, 0f, 12f)
                    }
                    canvas.drawPath(heart, paint)
                }
                4 -> {
                    // Coffee cup
                    val mug = RectF(-10f, -8f, 7f, 12f)
                    canvas.drawRoundRect(mug, 4f, 4f, paint)
                    val handle = RectF(7f, -4f, 14f, 7f)
                    canvas.drawArc(handle, -90f, 180f, false, paint)
                    canvas.drawLine(-6f, -12f, -6f, -9f, paint)
                    canvas.drawLine(0f, -13f, 0f, -9f, paint)
                }
                5 -> {
                    // Music note
                    canvas.drawCircle(-6f, 7f, 4f, fillPaint)
                    canvas.drawCircle(7f, 3f, 4f, fillPaint)
                    canvas.drawLine(-2f, 7f, -2f, -9f, paint)
                    canvas.drawLine(11f, 3f, 11f, -13f, paint)
                    canvas.drawLine(-2f, -9f, 11f, -13f, paint)
                }
                6 -> {
                    // Cloud / Moon
                    val moon = Path().apply {
                        val r1 = RectF(-12f, -12f, 12f, 12f)
                        arcTo(r1, -90f, 270f)
                        val r2 = RectF(-6f, -10f, 10f, 8f)
                        arcTo(r2, 180f, -270f)
                        close()
                    }
                    canvas.drawPath(moon, paint)
                }
                7 -> {
                    // Lightbulb (Idea)
                    canvas.drawCircle(0f, -4f, 9f, paint)
                    canvas.drawLine(-4f, 6f, 4f, 6f, paint)
                    canvas.drawLine(-3f, 10f, 3f, 10f, paint)
                }
                8 -> {
                    // Camera
                    val body = RectF(-14f, -7f, 14f, 11f)
                    canvas.drawRoundRect(body, 4f, 4f, paint)
                    val top = RectF(-5f, -11f, 5f, -7f)
                    canvas.drawRoundRect(top, 2f, 2f, paint)
                    canvas.drawCircle(0f, 2f, 5f, paint)
                }
                9 -> {
                    // Gamepad
                    val gp = RectF(-14f, -7f, 14f, 9f)
                    canvas.drawRoundRect(gp, 7f, 7f, paint)
                    canvas.drawLine(-8f, 1f, -4f, 1f, paint)
                    canvas.drawLine(-6f, -1f, -6f, 3f, paint)
                    canvas.drawCircle(6f, 1f, 1.8f, fillPaint)
                    canvas.drawCircle(9f, -1f, 1.8f, fillPaint)
                }
                10 -> {
                    // Paw print
                    canvas.drawCircle(0f, 4f, 5f, fillPaint)
                    canvas.drawCircle(-7f, -4f, 2.5f, fillPaint)
                    canvas.drawCircle(-2.5f, -8f, 2.5f, fillPaint)
                    canvas.drawCircle(2.5f, -8f, 2.5f, fillPaint)
                    canvas.drawCircle(7f, -4f, 2.5f, fillPaint)
                }
                11 -> {
                    // Gift box
                    val box = RectF(-11f, -6f, 11f, 12f)
                    canvas.drawRoundRect(box, 3f, 3f, paint)
                    canvas.drawLine(-11f, 2f, 11f, 2f, paint)
                    canvas.drawLine(0f, -6f, 0f, 12f, paint)
                    canvas.drawArc(RectF(-6f, -12f, 0f, -6f), 0f, 360f, false, paint)
                    canvas.drawArc(RectF(0f, -12f, 6f, -6f), 0f, 360f, false, paint)
                }
                12 -> {
                    // Rocket
                    val rPath = Path().apply {
                        moveTo(0f, -14f)
                        cubicTo(6f, -7f, 7f, 6f, 7f, 8f)
                        lineTo(-7f, 8f)
                        cubicTo(-7f, 6f, -6f, -7f, 0f, -14f)
                    }
                    canvas.drawPath(rPath, paint)
                    canvas.drawCircle(0f, -1f, 2.8f, fillPaint)
                    canvas.drawLine(-7f, 4f, -12f, 10f, paint)
                    canvas.drawLine(7f, 4f, 12f, 10f, paint)
                }
                else -> {
                    // Sparkles / Stars
                    canvas.drawCircle(0f, 0f, 3.5f, fillPaint)
                    canvas.drawCircle(-12f, -8f, 2.2f, fillPaint)
                    canvas.drawCircle(11f, 9f, 2.2f, fillPaint)
                }
            }
            canvas.restore()
        }

        override fun setAlpha(alpha: Int) {
            paint.alpha = alpha
            fillPaint.alpha = alpha / 2
        }
        override fun setColorFilter(colorFilter: ColorFilter?) {
            paint.colorFilter = colorFilter
        }
        override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }

    data class Item(
        val id: String,
        val labelRes: Int,
        val darkColors: IntArray,
        val lightColors: IntArray,
        val patternType: Int = 0,
        val orientation: GradientDrawable.Orientation = GradientDrawable.Orientation.TOP_BOTTOM
    )

    private fun c(hex: String) = Color.parseColor(hex)

    val list = listOf(
        Item("", R.string.paper_default, intArrayOf(c("#0E1621"), c("#17212B")), intArrayOf(c("#D5E5F2"), c("#E8F1F8")), 0),
        Item("night", R.string.paper_night, intArrayOf(c("#0A111A"), c("#0F1A26"), c("#172638")), intArrayOf(c("#C8DCF0"), c("#DCEAF7"), c("#EDF4FA")), 1, GradientDrawable.Orientation.BL_TR),
        Item("cosmos", R.string.paper_cosmos, intArrayOf(c("#130924"), c("#210F3E"), c("#35135C")), intArrayOf(c("#E5D9F8"), c("#EFE6FA"), c("#F8F3FD")), 2, GradientDrawable.Orientation.TL_BR),
        Item("emerald", R.string.paper_emerald, intArrayOf(c("#061712"), c("#0C2820"), c("#123D31")), intArrayOf(c("#D0EBE1"), c("#E0F4ED"), c("#EEF9F5")), 3, GradientDrawable.Orientation.TOP_BOTTOM),
        Item("sunset", R.string.paper_sunset, intArrayOf(c("#210B0B"), c("#3B1616"), c("#57201D")), intArrayOf(c("#FAD5C5"), c("#FCE3D8"), c("#FDF0E9")), 4, GradientDrawable.Orientation.TOP_BOTTOM),
        Item("oceanic", R.string.paper_oceanic, intArrayOf(c("#061726"), c("#0C2942"), c("#133F63")), intArrayOf(c("#CCE2F5"), c("#DEF0FC"), c("#EDF7FD")), 5, GradientDrawable.Orientation.LEFT_RIGHT),
        Item("neon", R.string.paper_neon, intArrayOf(c("#180629"), c("#2C0A45"), c("#470F5E")), intArrayOf(c("#F0D4FC"), c("#F6E4FD"), c("#FBF2FE")), 6, GradientDrawable.Orientation.BL_TR),
        Item("black", R.string.paper_black, intArrayOf(c("#000000"), c("#080808"), c("#101010")), intArrayOf(c("#E0E0E0"), c("#ECECEC"), c("#F5F5F5")), 7, GradientDrawable.Orientation.TOP_BOTTOM),
        Item("gray", R.string.paper_gray, intArrayOf(c("#12161C"), c("#1B222B"), c("#242E3B")), intArrayOf(c("#DDE1E6"), c("#E7EBF0"), c("#F2F4F7")), 0, GradientDrawable.Orientation.TOP_BOTTOM),
        Item("light", R.string.paper_light, intArrayOf(c("#181D24"), c("#222933"), c("#2B3440")), intArrayOf(c("#E4E8ED"), c("#EEF2F6"), c("#F8FAFC")), 1, GradientDrawable.Orientation.TOP_BOTTOM),
        Item("cream", R.string.paper_cream, intArrayOf(c("#1C1814"), c("#26211C"), c("#332C25")), intArrayOf(c("#ECE4D8"), c("#F5EEE2"), c("#FDF9F0")), 4, GradientDrawable.Orientation.TOP_BOTTOM)
    )

    fun drawableFor(ctx: Context, id: String?, blur: Boolean = false, blurRadius: Int = 12): Drawable {
        val key = id ?: ""
        val item = list.firstOrNull { it.id == key || (key == "" && it.id.isEmpty()) || (key == "default" && it.id.isEmpty()) }
        if (item != null) {
            val isDark = Palette.isSysDark(ctx)
            val colors = if (isDark) item.darkColors else item.lightColors
            val gd = GradientDrawable(item.orientation, colors).apply {
                gradientType = GradientDrawable.LINEAR_GRADIENT
            }
            val pat = TelegramPatternDrawable(isDark, item.patternType)
            val base = LayerDrawable(arrayOf(gd, pat))
            if (!blur) return base
            val alpha = ((blurRadius / 25f) * 140).toInt().coerceIn(30, 200)
            val overlay = GradientDrawable().apply { setColor(if (isDark) Color.argb(alpha, 10, 16, 24) else Color.argb(alpha, 255, 255, 255)) }
            return LayerDrawable(arrayOf(gd, pat, overlay))
        }

        if (key.startsWith("#")) {
            val col = try { Color.parseColor(key) } catch (_: Exception) { ContextCompat.getColor(ctx, R.color.chat_bg) }
            val gd = GradientDrawable().apply { setColor(col) }
            if (!blur) return gd
            val alpha = ((blurRadius / 25f) * 130).toInt().coerceIn(30, 190)
            val overlay = GradientDrawable().apply { setColor(Color.argb(alpha, 0, 0, 0)) }
            return LayerDrawable(arrayOf(gd, overlay))
        }

        if (key.startsWith("/") || key.startsWith("content://") || key.startsWith("file://") || key.startsWith("http://") || key.startsWith("https://")) {
            try {
                var rawBmp: Bitmap? = null
                if (key.startsWith("/uploads/") || key.startsWith("uploads/") || key.startsWith("http://") || key.startsWith("https://")) {
                    val cachedPath = Media.pathIfCached(ctx, key)
                    if (cachedPath != null) {
                        rawBmp = decodeSafe(cachedPath, 1280)
                    } else {
                        Media.warm(ctx, key) {
                            if (ctx is ChatActivity && !ctx.isFinishing && !ctx.isDestroyed) {
                                ctx.applyWallpaper()
                            }
                        }
                    }
                } else if (key.startsWith("/")) {
                    rawBmp = decodeSafe(key, 1280)
                } else {
                    val uri = android.net.Uri.parse(key)
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                    var sample = 1
                    while (bounds.outWidth / (sample * 2) >= 1280 || bounds.outHeight / (sample * 2) >= 1280) sample *= 2
                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = sample
                        inPreferredConfig = Bitmap.Config.RGB_565
                    }
                    rawBmp = ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
                }
                if (rawBmp != null) {
                    val finalBmp = if (blur && blurRadius > 0) fastBlur(rawBmp, blurRadius) else rawBmp
                    return BitmapDrawable(ctx.resources, finalBmp)
                }
            } catch (_: Throwable) {}
        }

        val bd = Palette.backdrop(ctx)
        if (bd != null) {
            if (!blur) return bd
            val overlay = GradientDrawable().apply { setColor(Color.argb(85, 12, 18, 26)) }
            return LayerDrawable(arrayOf(bd, overlay))
        }

        val defaultItem = list[0]
        val isDark = Palette.isSysDark(ctx)
        val colors = if (isDark) defaultItem.darkColors else defaultItem.lightColors
        val gd = GradientDrawable(defaultItem.orientation, colors).apply {
            gradientType = GradientDrawable.LINEAR_GRADIENT
        }
        val pat = TelegramPatternDrawable(isDark, defaultItem.patternType)
        val base = LayerDrawable(arrayOf(gd, pat))
        if (!blur) return base
        val overlay = GradientDrawable().apply { setColor(if (isDark) Color.argb(85, 12, 18, 26) else Color.argb(85, 255, 255, 255)) }
        return LayerDrawable(arrayOf(gd, pat, overlay))
    }

    fun decodeSafe(filePath: String, maxDim: Int = 1280): Bitmap? {
        val f = File(filePath)
        if (!f.exists() || f.length() == 0L) return null
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(f.absolutePath, bounds)
            var sample = 1
            while (bounds.outWidth / (sample * 2) >= maxDim || bounds.outHeight / (sample * 2) >= maxDim) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.RGB_565
            }
            BitmapFactory.decodeFile(f.absolutePath, opts)
        } catch (_: Throwable) { null }
    }

    fun fastBlur(src: Bitmap, radius: Int = 12): Bitmap {
        val w = (src.width / 3).coerceAtLeast(16)
        val h = (src.height / 3).coerceAtLeast(16)
        val small = Bitmap.createScaledBitmap(src, w, h, true)
        val out = small.copy(Bitmap.Config.ARGB_8888, true)
        val pixels = IntArray(w * h)
        out.getPixels(pixels, 0, w, 0, 0, w, h)
        val r = radius.coerceIn(1, 25)
        val wm = w - 1
        val hm = h - 1
        val wh = w * h
        val div = r + r + 1
        val rArr = IntArray(wh)
        val gArr = IntArray(wh)
        val bArr = IntArray(wh)
        var rsum: Int; var gsum: Int; var bsum: Int
        var p: Int; var yp: Int; var yi: Int; var yw: Int
        val vmin = IntArray(Math.max(w, h))
        var divsum = (div + 1) shr 1
        divsum *= divsum
        val dv = IntArray(256 * divsum)
        for (idx in 0 until 256 * divsum) dv[idx] = idx / divsum
        yw = 0; yi = 0
        for (yIdx in 0 until h) {
            rsum = 0; gsum = 0; bsum = 0
            for (iIdx in -r..r) {
                p = pixels[yi + Math.min(wm, Math.max(iIdx, 0))]
                rsum += (p and 0xff0000) shr 16
                gsum += (p and 0x00ff00) shr 8
                bsum += p and 0x0000ff
            }
            for (xIdx in 0 until w) {
                rArr[yi] = dv[rsum]
                gArr[yi] = dv[gsum]
                bArr[yi] = dv[bsum]
                if (yIdx == 0) vmin[xIdx] = Math.min(xIdx + r + 1, wm)
                val p1 = pixels[yw + vmin[xIdx]]
                val p2 = pixels[yw + Math.max(xIdx - r, 0)]
                rsum += ((p1 and 0xff0000) - (p2 and 0xff0000)) shr 16
                gsum += ((p1 and 0x00ff00) - (p2 and 0x00ff00)) shr 8
                bsum += (p1 and 0x0000ff) - (p2 and 0x0000ff)
                yi++
            }
            yw += w
        }
        for (xIdx in 0 until w) {
            rsum = 0; gsum = 0; bsum = 0
            yp = -r * w
            for (iIdx in -r..r) {
                yi = Math.max(0, yp) + xIdx
                rsum += rArr[yi]
                gsum += gArr[yi]
                bsum += bArr[yi]
                yp += w
            }
            yi = xIdx
            for (yIdx in 0 until h) {
                pixels[yi] = (-0x1000000 and pixels[yi]) or (dv[rsum] shl 16) or (dv[gsum] shl 8) or dv[bsum]
                if (xIdx == 0) vmin[yIdx] = Math.min(yIdx + r + 1, hm) * w
                val p1 = xIdx + vmin[yIdx]
                val p2 = xIdx + Math.max(yIdx - r, 0) * w
                rsum += rArr[p1] - rArr[p2]
                gsum += gArr[p1] - gArr[p2]
                bsum += bArr[p1] - bArr[p2]
                yi += w
            }
        }
        out.setPixels(pixels, 0, w, 0, 0, w, h)
        return out
    }
}
