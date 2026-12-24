package ir.local.messenger

import android.content.Context
import android.graphics.Color
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.style.BackgroundColorSpan
import android.text.style.CharacterStyle
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.text.style.LeadingMarginSpan
import android.text.style.QuoteSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UpdateAppearance
import android.view.View
import android.widget.TextView
import java.util.regex.Pattern

object Markup {


    private val P_BOLD = Pattern.compile("\\*\\*([^*\\n]{1,400})\\*\\*")
    private val P_ITAL = Pattern.compile("__([^_\\n]{1,400})__")
    private val P_STRIKE = Pattern.compile("~~([^~\\n]{1,400})~~")
    private val P_CODE = Pattern.compile("`([^`\\n]{1,400})`")
    private val P_SPOIL = Pattern.compile("\\|\\|([^|\\n]{1,400})\\|\\|")
    private val P_MD_LINK = Pattern.compile("\\[([^\\]\\n]{1,300})\\]\\((https?://\\S{2,300})\\)")
    private val P_LINK = Pattern.compile("https?://\\S{2,300}")
    private val P_MENTION = Pattern.compile("@([A-Za-z0-9_]{3,32})")
    private val P_PHONE = Pattern.compile("(?<!\\w)(?:\\+98|0)?9\\d{9}(?!\\w)|(?<!\\w)\\+\\d{8,15}(?!\\w)")
    private val P_TAG = Pattern.compile("#([\\p{L}\\p{N}_]{2,40})")

    @JvmStatic
    fun hasMarkup(s: CharSequence?): Boolean {
        if (s == null || s.length < 2) return false
        val t = s.toString()
        return t.contains("**") || t.contains("__") || t.contains("~~") ||
            t.contains("`") || t.contains("||") || t.contains("](") || t.startsWith(">") ||
            t.contains("\n>") || t.contains("http") || t.contains("@") || t.contains("#") ||
            P_PHONE.matcher(t).find()
    }

    /**
     * True for an end-to-end envelope this build cannot open: the web clients
     * hold the keys, so on the phone we show a lock line instead of leaking
     * base64 into the bubble. Prefixes match `public/e2e-core.js`.
     */
    fun isSealed(raw: CharSequence?): Boolean {
        val t = raw?.toString() ?: return false
        return t.startsWith("E2E1:") || t.startsWith("E2G1:") || t.startsWith("E2K1:")
    }

    /** The lock placeholder shown in place of an envelope we cannot open. */
    fun sealedLabel(ctx: Context?): String =
        ctx?.getString(R.string.secret_sealed) ?: "\uD83D\uDD12"

    @JvmStatic
    fun applyInto(tv: TextView, raw: CharSequence, onMention: ((String) -> Unit)?) {
        val text = raw.toString()
        if (isSealed(text)) {
            tv.text = sealedLabel(tv.context)
            return
        }
        if (!hasMarkup(text)) {
            tv.movementMethod = null
            Emoji.applyInto(tv, raw)
            return
        }
        val ctx = tv.context
        val out = SpannableStringBuilder(text)

        val codeRanges = ArrayList<IntArray>()
        stripFences(out, codeRanges, ctx)

        pass(out, P_CODE, codeRanges, ctx) { _, _ ->
            arrayOf<Any>(
                TypefaceSpan("monospace"),
                BackgroundColorSpan(codeBg(ctx)),
                RelativeSizeSpan(0.94f)
            )
        }

        pass(out, P_SPOIL, codeRanges, ctx) { s, e ->
            arrayOf<Any>(SpoilerSpan(spoilerBg(ctx)))
        }
        pass(out, P_BOLD, codeRanges, ctx) { _, _ ->
            arrayOf<Any>(StyleSpan(android.graphics.Typeface.BOLD))
        }
        pass(out, P_ITAL, codeRanges, ctx) { _, _ ->
            arrayOf<Any>(StyleSpan(android.graphics.Typeface.ITALIC))
        }
        pass(out, P_STRIKE, codeRanges, ctx) { _, _ ->
            arrayOf<Any>(StrikethroughSpan())
        }

        quoteLines(out, ctx)
        headingLines(out, ctx)

        val mdLinks = ArrayList<Pair<IntRange, String>>()
        var mLink = P_MD_LINK.matcher(out)
        while (mLink.find()) {
            val label = mLink.group(1) ?: ""
            val url = mLink.group(2) ?: ""
            val start = mLink.start()
            out.replace(start, mLink.end(), label)
            mdLinks.add(Pair(start until (start + label.length), url))
            mLink = P_MD_LINK.matcher(out)
        }
        for (item in mdLinks) {
            val url = item.second
            val range = item.first
            out.setSpan(LongClickableSpan(
                onClickAction = { widget ->
                    try {
                        widget.context.startActivity(android.content.Intent(
                            android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)
                        ))
                    } catch (_: Exception) {}
                },
                onLongClickAction = { widget ->
                    (widget.context as? android.app.Activity)?.let { act ->
                        LinkActionDialog.show(act, LinkActionDialog.TargetType.LINK, url)
                    }
                },
                colorProvider = { linkColor(ctx, tv) },
                isUnderline = true
            ), range.first, range.last + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }

        mark(out, P_LINK, codeRanges) { m ->
            val url = m
            arrayOf<Any>(LongClickableSpan(
                onClickAction = { widget ->
                    try {
                        val fullUrl = if (!url.startsWith("http://") && !url.startsWith("https://")) "https://$url" else url
                        widget.context.startActivity(android.content.Intent(
                            android.content.Intent.ACTION_VIEW, android.net.Uri.parse(fullUrl)
                        ))
                    } catch (_: Exception) {}
                },
                onLongClickAction = { widget ->
                    (widget.context as? android.app.Activity)?.let { act ->
                        LinkActionDialog.show(act, LinkActionDialog.TargetType.LINK, url)
                    }
                },
                colorProvider = { linkColor(ctx, tv) },
                isUnderline = true
            ))
        }

        if (onMention != null) {
            mark(out, P_MENTION, codeRanges) { m ->
                val uname = m.removePrefix("@")
                arrayOf<Any>(LongClickableSpan(
                    onClickAction = { onMention(uname) },
                    onLongClickAction = { widget ->
                        (widget.context as? android.app.Activity)?.let { act ->
                            LinkActionDialog.show(act, LinkActionDialog.TargetType.MENTION, "@$uname", onOpenProfile = { onMention(uname) })
                        }
                    },
                    colorProvider = { linkColor(ctx, tv) },
                    isBold = true,
                    isUnderline = true
                ))
            }
        }

        mark(out, P_PHONE, codeRanges) { m ->
            val phone = m.trim()
            arrayOf<Any>(LongClickableSpan(
                onClickAction = { widget ->
                    (widget.context as? android.app.Activity)?.let { act ->
                        LinkActionDialog.show(act, LinkActionDialog.TargetType.PHONE, phone, onOpenProfile = onMention)
                    }
                },
                onLongClickAction = { widget ->
                    (widget.context as? android.app.Activity)?.let { act ->
                        LinkActionDialog.show(act, LinkActionDialog.TargetType.PHONE, phone, onOpenProfile = onMention)
                    }
                },
                colorProvider = { linkColor(ctx, tv) },
                isUnderline = true
            ))
        }

        mark(out, P_TAG, codeRanges) { _ ->
            arrayOf<Any>(ForegroundColorSpan(linkColor(ctx, tv)))
        }

        tv.movementMethod = LinkTouchMovementMethod()
        tv.highlightColor = Color.TRANSPARENT
        tv.setText(out, TextView.BufferType.SPANNABLE)
        val live = (tv.text as? Spannable) ?: out

        val px = (tv.textSize * 1.2f).toInt().coerceAtLeast(16)
        if (Emoji.useImages()) Emoji.spanInto(tv, live, px)
        else if (!Emoji.isReady && Store.emojiApple) {
            val weak = java.lang.ref.WeakReference(tv)
            Emoji.ensure(tv.context) { weak.get()?.let { host -> if (host.text === live && Emoji.useImages()) Emoji.spanInto(host, live, px) } }
        }

        installSpoilerTap(tv, live)
    }

    open class LongClickableSpan(
        private val onClickAction: (View) -> Unit,
        private val onLongClickAction: (View) -> Unit,
        private val colorProvider: () -> Int,
        private val isUnderline: Boolean = false,
        private val isBold: Boolean = false
    ) : ClickableSpan() {
        override fun onClick(widget: View) {
            onClickAction(widget)
        }
        fun onLongClick(widget: View) {
            onLongClickAction(widget)
        }
        override fun updateDrawState(ds: TextPaint) {
            ds.color = colorProvider()
            ds.isUnderlineText = isUnderline
            ds.isFakeBoldText = isBold
        }
    }

    class LinkTouchMovementMethod : android.text.method.LinkMovementMethod() {
        private val handler = android.os.Handler(android.os.Looper.getMainLooper())
        private var longPressRunnable: Runnable? = null
        private var startX = 0f
        private var startY = 0f
        private var activeSpan: LongClickableSpan? = null
        private var longPressed = false
        private var longPressTriggeredAt = 0L

        override fun onTouchEvent(widget: TextView, buffer: Spannable, event: android.view.MotionEvent): Boolean {
            val action = event.actionMasked
            val x = event.x.toInt() - widget.totalPaddingLeft + widget.scrollX
            val y = event.y.toInt() - widget.totalPaddingTop + widget.scrollY
            val layout = widget.layout
            val line = if (layout != null && y >= 0 && y <= layout.height) layout.getLineForVertical(y) else -1
            val off = if (layout != null && line >= 0 && line < layout.lineCount) {
                val lineLeft = layout.getLineLeft(line)
                val lineRight = layout.getLineRight(line)
                val minX = minOf(lineLeft, lineRight)
                val maxX = maxOf(lineLeft, lineRight)
                if (x >= minX && x <= maxX) {
                    layout.getOffsetForHorizontal(line, x.toFloat())
                } else -1
            } else -1

            val links = if (off >= 0) buffer.getSpans(off, off, LongClickableSpan::class.java) else emptyArray()
            val span = if (links.isNotEmpty()) {
                links.firstOrNull { s ->
                    val sStart = buffer.getSpanStart(s)
                    val sEnd = buffer.getSpanEnd(s)
                    off in sStart until sEnd
                }
            } else null

            when (action) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    startX = event.rawX
                    startY = event.rawY
                    longPressed = false
                    longPressTriggeredAt = 0L
                    longPressRunnable?.let { handler.removeCallbacks(it) }
                    longPressRunnable = null
                    activeSpan = span

                    longPressRunnable = Runnable {
                        longPressed = true
                        longPressTriggeredAt = android.os.SystemClock.uptimeMillis()
                        widget.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                        if (span != null) {
                            span.onLongClick(widget)
                        } else {
                            widget.performLongClick()
                        }
                    }
                    handler.postDelayed(longPressRunnable!!, 400L)
                    return true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val slop = android.view.ViewConfiguration.get(widget.context).scaledTouchSlop.toFloat()
                    val dx = Math.abs(event.rawX - startX)
                    val dy = Math.abs(event.rawY - startY)
                    if (dx > slop || dy > slop) {
                        longPressRunnable?.let { handler.removeCallbacks(it) }
                        longPressRunnable = null
                    }
                    return true
                }
                android.view.MotionEvent.ACTION_UP -> {
                    longPressRunnable?.let { handler.removeCallbacks(it) }
                    longPressRunnable = null
                    val curSpan = activeSpan
                    activeSpan = null
                    val wasLongPress = longPressed || (longPressTriggeredAt > 0L && android.os.SystemClock.uptimeMillis() - longPressTriggeredAt < 900L)
                    longPressed = false
                    longPressTriggeredAt = 0L
                    if (wasLongPress) {
                        return true
                    }
                    val slop = android.view.ViewConfiguration.get(widget.context).scaledTouchSlop.toFloat()
                    val dx = Math.abs(event.rawX - startX)
                    val dy = Math.abs(event.rawY - startY)
                    if (dx > slop * 1.5f || dy > slop * 1.5f) {
                        return true
                    }
                    if (curSpan != null) {
                        curSpan.onClick(widget)
                        return true
                    }
                    widget.performClick()
                    return true
                }
                android.view.MotionEvent.ACTION_CANCEL -> {
                    longPressRunnable?.let { handler.removeCallbacks(it) }
                    longPressRunnable = null
                    activeSpan = null
                    longPressed = false
                    longPressTriggeredAt = 0L
                    return true
                }
            }
            if (activeSpan != null) return true
            return super.onTouchEvent(widget, buffer, event)
        }
    }

    @JvmStatic
    fun plain(ctx: Context?, raw: CharSequence?): String {
        if (raw == null) return ""
        if (isSealed(raw)) return sealedLabel(ctx)
        if (!hasMarkup(raw)) return raw.toString()
        var s = spoilerDots(raw.toString())
        s = s.replace(Regex("```[\\s\\S]*?```"), ctx?.getString(R.string.markup_code_label) ?: "code")
        s = s.replace(Regex("\\*\\*([^*\\n]+)\\*\\*"), "$1")
        s = s.replace(Regex("__([^_\\n]+)__"), "$1")
        s = s.replace(Regex("~~([^~\\n]+)~~"), "$1")
        s = s.replace(Regex("`([^`\\n]+)`"), "$1")
        s = s.replace(Regex("(?m)^>\\s?"), "")
        return s
    }

    private fun spoilerDots(s: String): String {
        val m = P_SPOIL.matcher(s)
        val sb = StringBuilder()
        var at = 0
        while (m.find()) {
            sb.append(s, at, m.start())
            val n = m.group(1)?.length ?: 0
            sb.append("•".repeat(if (n > 8) 8 else if (n < 1) 1 else n))
            at = m.end()
        }
        sb.append(s, at, s.length)
        return sb.toString()
    }


    private fun stripFences(sb: SpannableStringBuilder, out: ArrayList<IntArray>, ctx: Context) {
        var guard = 0
        while (guard++ < 40) {
            val s = sb.indexOf("```")
            if (s < 0) break
            val e = sb.indexOf("```", s + 3)
            if (e < 0) break
            sb.delete(e, e + 3)
            sb.delete(s, s + 3)
            val from = s
            val to = e - 3
            if (to > from) {
                sb.setSpan(TypefaceSpan("monospace"), from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(BackgroundColorSpan(codeBg(ctx)), from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(RelativeSizeSpan(0.94f), from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(LeadingMarginSpan.Standard(dp(ctx, 10)), from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                out.add(intArrayOf(from, to))
            }
        }
    }

    private fun inRanges(ranges: List<IntArray>, s: Int, e: Int): Boolean {
        for (r in ranges) if (s >= r[0] && e <= r[1]) return true
        return false
    }

    private fun pass(
        sb: SpannableStringBuilder,
        p: Pattern,
        skip: List<IntArray>,
        ctx: Context,
        spans: (Int, Int) -> Array<Any>
    ) {
        val hits = ArrayList<IntArray>()
        val m = p.matcher(sb)
        while (m.find()) {
            if (inRanges(skip, m.start(), m.end())) continue
            hits.add(intArrayOf(m.start(), m.end(), m.start(1), m.end(1)))
        }
        for (i in hits.indices.reversed()) {
            val h = hits[i]
            val bodyStart = h[2]
            val bodyEnd = h[3]
            sb.delete(bodyEnd, h[1])
            sb.delete(h[0], bodyStart)
            val from = h[0]
            val to = h[0] + (bodyEnd - bodyStart)
            if (to <= from) continue
            for (sp in spans(from, to)) {
                sb.setSpan(sp, from, to, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
    }

    private fun mark(
        sb: SpannableStringBuilder,
        p: Pattern,
        skip: List<IntArray>,
        spans: (String) -> Array<Any>
    ) {
        val m = p.matcher(sb)
        val hits = ArrayList<IntArray>()
        val texts = ArrayList<String>()
        while (m.find()) {
            if (inRanges(skip, m.start(), m.end())) continue
            hits.add(intArrayOf(m.start(), m.end()))
            texts.add(m.group())
        }
        for (i in hits.indices) {
            for (sp in spans(texts[i])) {
                sb.setSpan(sp, hits[i][0], hits[i][1], Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
    }

    private fun quoteLines(sb: SpannableStringBuilder, ctx: Context) {
        var i = 0
        while (i < sb.length) {
            val lineStart = i
            var lineEnd = sb.indexOf("\n", i)
            if (lineEnd < 0) lineEnd = sb.length
            val head = if (lineEnd - lineStart >= 1) sb.subSequence(lineStart, lineStart + 1).toString() else ""
            if (head == ">") {
                var cut = 1
                if (lineStart + 1 < sb.length && sb[lineStart + 1] == ' ') cut = 2
                sb.delete(lineStart, lineStart + cut)
                lineEnd -= cut
                if (lineEnd > lineStart) {
                    sb.setSpan(
                        accentQuote(ctx),
                        lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                    )
                }
            }
            i = lineEnd + 1
        }
    }

    private fun headingLines(sb: SpannableStringBuilder, ctx: Context) {
        var i = 0
        while (i < sb.length) {
            val lineStart = i
            var lineEnd = sb.indexOf("\n", i)
            if (lineEnd < 0) lineEnd = sb.length
            val line = sb.subSequence(lineStart, lineEnd).toString()
            if (line.startsWith("### ")) {
                sb.delete(lineStart, lineStart + 4)
                lineEnd -= 4
                sb.setSpan(StyleSpan(android.graphics.Typeface.BOLD), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(RelativeSizeSpan(1.1f), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else if (line.startsWith("## ")) {
                sb.delete(lineStart, lineStart + 3)
                lineEnd -= 3
                sb.setSpan(StyleSpan(android.graphics.Typeface.BOLD), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(RelativeSizeSpan(1.2f), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else if (line.startsWith("# ")) {
                sb.delete(lineStart, lineStart + 2)
                lineEnd -= 2
                sb.setSpan(StyleSpan(android.graphics.Typeface.BOLD), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                sb.setSpan(RelativeSizeSpan(1.35f), lineStart, lineEnd, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            i = lineEnd + 1
        }
    }

    private fun accentQuote(ctx: Context): Any {
        val color = Ui.accent(ctx)
        return if (android.os.Build.VERSION.SDK_INT >= 28) {
            QuoteSpan(color, dp(ctx, 3), dp(ctx, 8))
        } else {
            @Suppress("DEPRECATION")
            QuoteSpan(color)
        }
    }

    class SpoilerSpan(private val cover: Int) : CharacterStyle(), UpdateAppearance {
        var revealed = false
        override fun updateDrawState(ds: TextPaint) {
            if (revealed) return
            ds.bgColor = cover
            ds.color = cover
            ds.isUnderlineText = false
        }
    }

    private fun installSpoilerTap(tv: TextView, sp: Spannable) {
        val spoilers = sp.getSpans(0, sp.length, SpoilerSpan::class.java)
        if (spoilers.isEmpty()) return
        for (s in spoilers) {
            val st = sp.getSpanStart(s)
            val en = sp.getSpanEnd(s)
            if (st < 0 || en <= st) continue
            sp.setSpan(object : ClickableSpan() {
                override fun onClick(widget: View) {
                    s.revealed = true
                    sp.setSpan(s, st, en, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                    (widget as? TextView)?.text = sp
                }
                override fun updateDrawState(ds: TextPaint) {  }
            }, st, en, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        tv.movementMethod = android.text.method.LinkMovementMethod.getInstance()
        tv.highlightColor = Color.TRANSPARENT
    }


    private fun dp(ctx: Context, v: Int): Int =
        (v * ctx.resources.displayMetrics.density).toInt()

    private fun codeBg(ctx: Context): Int {
        val dark = isDark(ctx)
        return if (dark) Color.argb(46, 255, 255, 255) else Color.argb(28, 0, 0, 0)
    }

    private fun spoilerBg(ctx: Context): Int {
        val dark = isDark(ctx)
        return if (dark) Color.rgb(94, 105, 118) else Color.rgb(176, 184, 193)
    }

    private fun isDark(ctx: Context): Boolean {
        return try {
            val mode = ctx.resources.configuration.uiMode and
                android.content.res.Configuration.UI_MODE_NIGHT_MASK
            mode == android.content.res.Configuration.UI_MODE_NIGHT_YES
        } catch (e: Exception) { true }
    }

    private fun linkColor(ctx: Context, tv: TextView): Int {
        val base = tv.currentTextColor
        val lum = 0.299f * Color.red(base) + 0.587f * Color.green(base) + 0.114f * Color.blue(base)
        return if (lum > 140f) Color.WHITE else Accent.col(ctx, R.color.accent2)
    }
}
