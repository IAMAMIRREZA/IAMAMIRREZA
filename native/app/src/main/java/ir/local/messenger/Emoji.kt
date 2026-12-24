package ir.local.messenger

import android.content.Context
import android.graphics.Bitmap
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.view.View
import android.widget.ImageView
import android.widget.TextView
import org.json.JSONArray
import java.util.regex.Pattern

object Emoji {

    data class Cat(val key: String, val fa: String, val list: List<String>)

    private val codes = HashMap<String, String>()
    private val order = ArrayList<String>()
    private val cats = ArrayList<Cat>()

    private val bitmaps = HashMap<String, Bitmap>()
    private val failed = HashSet<String>()
    private val requested = HashSet<String>()
    private val bitmapWaiters = HashMap<String, MutableList<() -> Unit>>()
    private val readyWaiters = ArrayList<() -> Unit>()

    fun clearBitmaps() {
        synchronized(bitmaps) { bitmaps.clear() }
        synchronized(failed) { failed.clear() }
        loaded = false
    }

    @Volatile private var loaded = false
    @Volatile private var loading = false
    @Volatile private var pattern: Pattern? = null
    // Exact UTF-16 first units from the loaded map: a cheap, lossless guard
    // before trying thousands of regex alternatives on ordinary chat text.
    @Volatile private var emojiStarts = BooleanArray(65536)
    private fun mayContainEmoji(text: CharSequence): Boolean {
        val starts = emojiStarts
        for (i in 0 until text.length) if (starts[text[i].code]) return true
        return false
    }

    val isReady: Boolean get() = loaded

    fun useImages(): Boolean = Store.emojiApple && loaded && codes.isNotEmpty()

    fun categories(): List<Cat> = cats

    fun allEmoji(): List<String> = order

    fun has(e: String): Boolean = codes.containsKey(e)

    fun codeOf(e: String): String? = codes[e]

    fun ensure(ctx: Context, onDone: (() -> Unit)? = null) {
        synchronized(readyWaiters) {
            if (loaded) { if (onDone != null) Media.onMain { onDone() }; return }
            if (onDone != null) readyWaiters.add(onDone)
            if (loading) return
            loading = true
        }
        val app = ctx.applicationContext
        Media.run {
            try { readMap(app) } catch (_: Exception) { }
            try { readCats(app) } catch (_: Exception) { }
            val callbacks: List<() -> Unit>
            synchronized(readyWaiters) {
                loaded = codes.isNotEmpty()
                loading = false
                callbacks = readyWaiters.toList()
                readyWaiters.clear()
            }
            if (loaded) {
                Media.onMain { callbacks.forEach { cb -> try { cb() } catch (_: Exception) {} }; fireReady() }
            }
        }
    }

    fun preloadAll(ctx: Context, onProgress: ((loaded: Int, total: Int) -> Unit)? = null, onDone: ((Int) -> Unit)? = null) {
        val app = ctx.applicationContext
        ensure(app) {
            val allCodes = ArrayList(codes.values.toSet())
            val ext = if (appleMap) ".png" else ".webp"
            val dir = if (appleMap) "/emoji-apple/" else "/emoji/"
            val total = allCodes.size
            if (total == 0) {
                Media.onMain { onDone?.invoke(0) }
                return@ensure
            }
            val count = java.util.concurrent.atomic.AtomicInteger(0)
            val processed = java.util.concurrent.atomic.AtomicInteger(0)
            val pool = java.util.concurrent.Executors.newFixedThreadPool(16)
            for (c in allCodes) {
                pool.execute {
                    try {
                        var bundled = false
                        if (appleMap) {
                            try {
                                app.assets.open("emoji-apple/$c.webp").use { bundled = true }
                            } catch (_: Exception) {}
                        }
                        if (!bundled) {
                            try {
                                app.assets.open("emoji/$c.webp").use { bundled = true }
                            } catch (_: Exception) {}
                        }
                        if (bundled || Media.isCached(app, dir + c + ext)) {
                            count.incrementAndGet()
                        } else {
                            if (Media.fileFor(app, dir + c + ext) != null) count.incrementAndGet()
                        }
                    } catch (_: Exception) {}
                    val p = processed.incrementAndGet()
                    if (p % 20 == 0 || p == total) {
                        val currCount = count.get()
                        Media.onMain { onProgress?.invoke(currCount, total) }
                    }
                    if (p == total) {
                        pool.shutdown()
                        Media.onMain {
                            fireReady()
                            onDone?.invoke(count.get())
                        }
                    }
                }
            }
        }
    }

    private fun readMap(ctx: Context) {
        val useApple = Store.emojiSet == 1 || Store.emojiApple
        var raw: String? = null
        if (useApple) {
            raw = try {
                ctx.assets.open("emoji-apple-map.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (_: Exception) {
                try { Media.fileFor(ctx, "/emoji-apple-map.json")?.readText(Charsets.UTF_8) } catch (_: Exception) { null }
            }
            appleMap = raw != null
        }
        if (raw == null) {
            raw = try {
                ctx.assets.open("emoji-map.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            } catch (_: Exception) {
                try { Media.fileFor(ctx, "/emoji-map.json")?.readText(Charsets.UTF_8) } catch (_: Exception) { null }
            }
        }
        if (raw == null) return
        val map = org.json.JSONObject(raw)
        codes.clear()
        order.clear()
        val keys = map.keys()
        while (keys.hasNext()) {
            val e = keys.next()
            val code = map.optString(e, "")
            if (e.isEmpty() || code.isEmpty()) continue
            if (codes.put(e, code) == null) order.add(e)
        }
        if (codes.isNotEmpty()) {
            val starts = BooleanArray(65536)
            for (key in codes.keys) if (key.isNotEmpty()) starts[key[0].code] = true
            emojiStarts = starts
            pattern = buildPattern()
        }
    }

    @Volatile private var appleMap = false

    private fun buildPattern(): Pattern? {
        val keys = ArrayList(codes.keys)
        keys.sortWith(Comparator { a, b -> b.length - a.length })
        val sb = StringBuilder()
        for (k in keys) {
            if (sb.isNotEmpty()) sb.append('|')
            sb.append(Pattern.quote(k))
        }
        return try { Pattern.compile(sb.toString()) } catch (e: Exception) { null }
    }

    private fun readCats(ctx: Context) {
        val raw = try {
            ctx.assets.open("emoji.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (_: Exception) {
            try { Media.fileFor(ctx, "/emoji.js")?.readText(Charsets.UTF_8) } catch (_: Exception) { null }
        } ?: return
        val at = raw.indexOf("EMOJI_CATS")
        if (at < 0) return
        val start = raw.indexOf('[', at)
        if (start < 0) return
        var depth = 0
        var end = -1
        var i = start
        var inStr = false
        while (i < raw.length) {
            val c = raw[i]
            if (inStr) {
                if (c == '\\') i++
                else if (c == '"') inStr = false
            } else when (c) {
                '"' -> inStr = true
                '[' -> depth++
                ']' -> { depth--; if (depth == 0) { end = i; i = raw.length } }
            }
            i++
        }
        if (end <= start) return
        val arr = JSONArray(raw.substring(start, end + 1))
        cats.clear()
        for (k in 0 until arr.length()) {
            val o = arr.optJSONObject(k) ?: continue
            val list = ArrayList<String>()
            val jl = o.optJSONArray("list")
            if (jl != null) for (j in 0 until jl.length()) {
                val e = jl.optString(j, "")
                if (e.isNotEmpty()) list.add(e)
            }
            if (list.isEmpty()) continue
            cats.add(Cat(o.optString("key", "c" + k), o.optString("fa", ""), list))
        }
    }


    private fun bitmapNow(code: String, px: Int): Bitmap? {
        val key = code + "@" + px
        synchronized(bitmaps) { return bitmaps[key] }
    }

    fun bitmap(ctx: Context, code: String, px: Int, onReady: (() -> Unit)? = null): Bitmap? {
        val key = code + "@" + px
        synchronized(bitmaps) { val hit = bitmaps[key]; if (hit != null) return hit }
        synchronized(failed) { if (failed.contains(key)) return null }
        val fresh = synchronized(requested) {
            if (onReady != null) bitmapWaiters.getOrPut(key) { ArrayList() }.add(onReady)
            requested.add(key)
        }
        if (!fresh) return null
        val app = ctx.applicationContext
        Media.run {
            var raw: Bitmap? = null
            if (appleMap) {
                try {
                    app.assets.open("emoji-apple/$code.webp").use { st ->
                        raw = android.graphics.BitmapFactory.decodeStream(st)
                    }
                } catch (_: Exception) {}
            }
            if (raw == null) {
                try {
                    app.assets.open("emoji/$code.webp").use { st ->
                        raw = android.graphics.BitmapFactory.decodeStream(st)
                    }
                } catch (_: Exception) {}
            }
            if (raw == null && appleMap) raw = Media.loadFull(app, "/emoji-apple/" + code + ".png", px * 2)
            if (raw == null) raw = Media.loadFull(app, "/emoji/" + code + ".webp", px * 2)
            val loadedRaw = raw
            val scaled = if (loadedRaw == null) null else try {
                Bitmap.createScaledBitmap(loadedRaw, px, px, true)
            } catch (e: Exception) { null } catch (e: OutOfMemoryError) { null }
            if (scaled != null) {
                synchronized(bitmaps) {
                    if (bitmaps.size > 900) bitmaps.clear()
                    bitmaps[key] = scaled
                }
            } else {
                synchronized(failed) {
                    if (failed.size > 500) failed.clear()
                    failed.add(key)
                }
            }
            val callbacks = synchronized(requested) { requested.remove(key); bitmapWaiters.remove(key) ?: emptyList() }
            if (callbacks.isNotEmpty()) Media.onMain { callbacks.forEach { cb -> try { cb() } catch (_: Exception) {} } }
            if (scaled != null) Media.onMain { fireReady() }
        }
        return null
    }


    private var readyListener: (() -> Unit)? = null
    private var readyQueued = false

    fun setReadyListener(l: (() -> Unit)?) { readyListener = l }

    private fun fireReady() {
        val l = readyListener ?: return
        if (readyQueued) return
        readyQueued = true
        Media.onMain {
            android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                readyQueued = false
                try { readyListener?.invoke() } catch (e: Throwable) { }
            }, 90L)
        }
    }

    class Span(private val bmp: Bitmap) : android.text.style.ReplacementSpan() {

        override fun getSize(
            paint: android.graphics.Paint,
            text: CharSequence?,
            start: Int,
            end: Int,
            fm: android.graphics.Paint.FontMetricsInt?
        ): Int {
            if (fm != null) {
                val src = paint.fontMetricsInt
                val mid = (src.ascent + src.descent) / 2
                val top = mid - bmp.height / 2
                val bottom = top + bmp.height
                fm.ascent = if (top < src.ascent) top else src.ascent
                fm.top = if (top < src.top) top else src.top
                fm.descent = if (bottom > src.descent) bottom else src.descent
                fm.bottom = if (bottom > src.bottom) bottom else src.bottom
            }
            return bmp.width
        }

        override fun draw(
            canvas: android.graphics.Canvas,
            text: CharSequence?,
            start: Int,
            end: Int,
            x: Float,
            top: Int,
            y: Int,
            bottom: Int,
            paint: android.graphics.Paint
        ) {
            val src = paint.fontMetricsInt
            val mid = (src.ascent + src.descent) / 2f
            canvas.drawBitmap(bmp, x, y + mid - bmp.height / 2f, null)
        }
    }

    fun applyInto(tv: TextView, text: CharSequence) {
        if (!useImages()) {
            tv.text = text
            if (!loaded && Store.emojiApple && text.isNotEmpty()) {
                val original = text.toString()
                val weak = java.lang.ref.WeakReference(tv)
                ensure(tv.context) { weak.get()?.let { view -> if (view.text.toString() == original && useImages()) applyInto(view, view.text) } }
            }
            return
        }
        tv.text = spanned(tv, text, true)
    }

    fun attachTo(et: android.widget.EditText) {
        val px = (et.textSize * 1.25f).toInt().coerceAtLeast(16)
        et.addTextChangedListener(object : android.text.TextWatcher {
            private var busy = false
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: android.text.Editable?) {
                if (busy || s == null || s.isEmpty() || !useImages()) return
                busy = true
                try {
                    val p = pattern ?: return
                    val old = s.getSpans(0, s.length, Span::class.java)
                    for (sp in old) s.removeSpan(sp)
                    if (!mayContainEmoji(s)) return
                    val m = p.matcher(s)
                    var found = 0
                    while (m.find() && found < 200) {
                        val code = codes[m.group()] ?: continue
                        found++
                        val bmp = bitmapNow(code, px) ?: bitmap(et.context, code, px) {
                            if (!busy) {
                                et.post {
                                    val cur = et.text
                                    if (cur != null && cur.isNotEmpty()) {
                                        val curSpans = cur.getSpans(0, cur.length, Span::class.java)
                                        for (sp in curSpans) cur.removeSpan(sp)
                                        spanInto(et, cur, px)
                                    }
                                }
                            }
                        } ?: continue
                        s.setSpan(Span(bmp), m.start(), m.end(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
                    }
                } catch (_: Exception) {}
                finally {
                    busy = false
                }
            }
        })
        ensure(et.context) { if (!et.text.isNullOrEmpty() && useImages()) spanInto(et, et.text, px) }
    }

    fun spanInto(host: TextView, text: Spannable, px: Int) {
        val p = pattern ?: return
        if (text.isEmpty()) return
        for (sp in text.getSpans(0, text.length, Span::class.java)) text.removeSpan(sp)
        if (!mayContainEmoji(text)) return
        val m = try { p.matcher(text) } catch (e: Exception) { return }
        var found = 0
        while (m.find() && found < 220) {
            val code = codes[m.group()] ?: continue
            found++
            val bmp = bitmapNow(code, px) ?: bitmap(host.context, code, px) {
                if (host.text === text && useImages()) try { spanInto(host, text, px) } catch (_: Throwable) { }
            } ?: continue
            try {
                text.setSpan(
                    Span(bmp),
                    m.start(), m.end(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE
                )
            } catch (e: Exception) { }
        }
    }

    private fun spanned(tv: TextView, text: CharSequence, retry: Boolean): CharSequence {
        val p = pattern
        if (p == null || text.isEmpty() || !mayContainEmoji(text)) return text
        val px = (tv.textSize * 1.2f).toInt().let { if (it < 16) 16 else it }
        val m = try { p.matcher(text) } catch (e: Exception) { return text }
        var out: SpannableStringBuilder? = null
        var waiting = false
        var found = 0
        while (m.find() && found < 220) {
            val code = codes[m.group()] ?: continue
            found++
            val callback: (() -> Unit)? = if (retry) ({ if (tv.text.toString() == text.toString() && useImages()) tv.text = spanned(tv, text, true) }) else null
            val bmp = bitmap(tv.context, code, px, callback)
            if (bmp == null) { waiting = true; continue }
            if (out == null) out = SpannableStringBuilder(text)
            out.setSpan(
                Span(bmp),
                m.start(), m.end(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE
            )
        }
        if (waiting && out == null) return text
        return out ?: text
    }

    fun intoCell(img: ImageView, label: TextView, e: String, px: Int) {
        val code = if (useImages()) codes[e] else null
        if (code == null) {
            img.tag = e
            img.visibility = View.GONE
            label.visibility = View.VISIBLE
            label.text = e
            if (!loaded && Store.emojiApple) {
                val weakImg = java.lang.ref.WeakReference(img)
                val weakLabel = java.lang.ref.WeakReference(label)
                ensure(img.context) { val image = weakImg.get(); val text = weakLabel.get(); if (image != null && text != null && image.tag == e) intoCell(image, text, e, px) }
            }
            return
        }
        label.visibility = View.GONE
        img.visibility = View.VISIBLE
        img.tag = code
        val bmp = bitmap(img.context, code, px) { if (img.tag == code) intoCell(img, label, e, px) }
        if (bmp != null) img.setImageBitmap(bmp) else img.setImageBitmap(null)
    }


    fun recent(): List<String> {
        val raw = Store.recentEmoji
        if (raw.isBlank()) return emptyList()
        val out = ArrayList<String>()
        for (part in raw.split("\u0000")) if (part.isNotEmpty()) out.add(part)
        return out
    }

    fun pushRecent(e: String) {
        if (e.isEmpty()) return
        val list = ArrayList<String>()
        list.add(e)
        for (x in recent()) if (x != e && list.size < 32) list.add(x)
        Store.recentEmoji = list.joinToString("\u0000")
    }
}
