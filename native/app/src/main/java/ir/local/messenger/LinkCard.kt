package ir.local.messenger

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject

/**
 * v14.0.89: the link preview card under a message, the same data the web
 * client shows (`message.preview`, built by the server):
 *   { src, url, site, title, desc, image, iw, ih, layout: large|small|text }
 * The card is made once per bubble and reused while the list recycles.
 */
object LinkCard {

    private const val TAG = "lp_card"

    private class Holder(
        val card: LinearLayout,
        val bar: View,
        val big: ImageView,
        val site: TextView,
        val title: TextView,
        val desc: TextView,
        val thumb: ImageView
    )

    fun hide(bubble: ViewGroup?) {
        val h = bubble?.getTag(R.id.tag_link_card) as? Holder ?: return
        h.card.visibility = View.GONE
    }

    /** shows [p] under [anchor] (the message text) inside [bubble] */
    fun bind(bubble: ViewGroup?, anchor: TextView, p: JSONObject?, outgoing: Boolean) {
        if (bubble == null) return
        if (p == null) {
            hide(bubble)
            return
        }
        val url = p.optString("url", "").ifBlank { p.optString("src", "") }
        val title = p.optString("title", "")
        val desc = p.optString("desc", "")
        val site = p.optString("site", "").ifBlank { hostOf(url) }
        if (url.isBlank() || (title.isBlank() && desc.isBlank() && site.isBlank())) {
            hide(bubble)
            return
        }
        val h = (bubble.getTag(R.id.tag_link_card) as? Holder) ?: make(bubble, anchor) ?: return
        val ctx = bubble.context
        val d = ctx.resources.displayMetrics.density
        val ink = anchor.currentTextColor
        /* on my own (accent-coloured) bubbles the accent would vanish */
        val tone = if (outgoing) ink else Ui.accent(ctx)

        (h.card.background as? GradientDrawable)?.setColor((tone and 0x00FFFFFF) or (0x1F shl 24))
        (h.bar.background as? GradientDrawable)?.setColor(tone)

        h.site.text = site
        h.site.setTextColor(tone)
        h.site.visibility = if (site.isBlank()) View.GONE else View.VISIBLE
        h.title.text = title
        h.title.setTextColor(ink)
        h.title.visibility = if (title.isBlank()) View.GONE else View.VISIBLE
        h.desc.text = desc
        h.desc.setTextColor((ink and 0x00FFFFFF) or (0xC8 shl 24))
        h.desc.visibility = if (desc.isBlank()) View.GONE else View.VISIBLE

        val img = p.optString("image", "")
        val layout = p.optString("layout", if (img.isBlank()) "text" else "small")
        h.big.visibility = View.GONE
        h.thumb.visibility = View.GONE
        if (img.isNotBlank() && layout == "large") {
            val iw = p.optInt("iw", 0)
            val ih = p.optInt("ih", 0)
            val w = 236f * d
            var hh = if (iw > 0 && ih > 0) w * ih / iw else w * 0.52f
            hh = hh.coerceIn(96f * d, 236f * d)
            h.big.layoutParams = (h.big.layoutParams as LinearLayout.LayoutParams).also { it.height = hh.toInt() }
            h.big.visibility = View.VISIBLE
            Media.into(h.big, img, 720, true)
        } else if (img.isNotBlank() && layout != "text") {
            h.thumb.visibility = View.VISIBLE
            Media.into(h.thumb, img, 160, true)
        }
        h.card.visibility = View.VISIBLE
        h.card.setOnClickListener { open(ctx, url) }
    }

    private fun make(bubble: ViewGroup, anchor: TextView): Holder? {
        val ctx = bubble.context
        val d = ctx.resources.displayMetrics.density
        val at = bubble.indexOfChild(anchor)
        if (at < 0) return null

        val card = LinearLayout(ctx)
        card.tag = TAG
        card.orientation = LinearLayout.HORIZONTAL
        card.background = GradientDrawable().apply { cornerRadius = 10f * d }
        card.setPadding(0, 0, (8 * d).toInt(), 0)
        card.isClickable = true
        card.isFocusable = true
        val clp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        )
        clp.topMargin = (6 * d).toInt()
        clp.bottomMargin = (2 * d).toInt()
        card.layoutParams = clp

        val bar = View(ctx)
        bar.background = GradientDrawable().apply { cornerRadius = 2f * d }
        val blp = LinearLayout.LayoutParams((3 * d).toInt(), LinearLayout.LayoutParams.MATCH_PARENT)
        blp.marginEnd = (8 * d).toInt()
        card.addView(bar, blp)

        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(0, (6 * d).toInt(), 0, (7 * d).toInt())
        card.addView(col, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        val big = ImageView(ctx)
        big.scaleType = ImageView.ScaleType.CENTER_CROP
        big.clipToOutline = true
        big.background = GradientDrawable().apply {
            cornerRadius = 8f * d
            setColor(0x22000000)
        }
        val glp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (120 * d).toInt())
        glp.bottomMargin = (6 * d).toInt()
        big.visibility = View.GONE
        col.addView(big, glp)

        fun line(size: Float, bold: Boolean, lines: Int): TextView {
            val t = TextView(ctx)
            t.textSize = size
            if (bold) t.setTypeface(t.typeface, Typeface.BOLD)
            t.maxLines = lines
            t.ellipsize = TextUtils.TruncateAt.END
            t.maxWidth = (260 * d).toInt()
            t.textDirection = View.TEXT_DIRECTION_FIRST_STRONG
            col.addView(t, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
            ))
            return t
        }
        val site = line(13f, true, 1)
        val title = line(14f, true, 2)
        val desc = line(13f, false, 4)

        val thumb = ImageView(ctx)
        thumb.scaleType = ImageView.ScaleType.CENTER_CROP
        thumb.clipToOutline = true
        thumb.background = GradientDrawable().apply {
            cornerRadius = 8f * d
            setColor(0x22000000)
        }
        val tlp = LinearLayout.LayoutParams((56 * d).toInt(), (56 * d).toInt())
        tlp.topMargin = (7 * d).toInt()
        tlp.bottomMargin = (7 * d).toInt()
        tlp.marginStart = (8 * d).toInt()
        thumb.visibility = View.GONE
        card.addView(thumb, tlp)

        bubble.addView(card, at + 1)
        val h = Holder(card, bar, big, site, title, desc, thumb)
        bubble.setTag(R.id.tag_link_card, h)
        return h
    }

    private fun hostOf(url: String): String = try {
        (Uri.parse(url).host ?: "").removePrefix("www.")
    } catch (e: Throwable) {
        ""
    }

    fun open(ctx: Context, url: String) {
        val u = try {
            Uri.parse(url)
        } catch (e: Throwable) {
            null
        } ?: return
        val scheme = (u.scheme ?: "").lowercase()
        if (scheme != "http" && scheme != "https") return
        try {
            val i = Intent(Intent.ACTION_VIEW, u)
            i.addCategory(Intent.CATEGORY_BROWSABLE)
            if (ctx !is android.app.Activity) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
        } catch (e: Throwable) {
        }
    }
}

/**
 * v14.0.89: the small «Translated · Show original» line under a translated
 * message (translation itself: POST /api/translate, see server.js).
 */
object TranslateNote {

    fun bind(bubble: ViewGroup?, anchor: TextView, show: Boolean, onOriginal: () -> Unit) {
        if (bubble == null) return
        var tv = bubble.getTag(R.id.tag_translate_note) as? TextView
        if (!show) {
            tv?.visibility = View.GONE
            return
        }
        if (tv == null) {
            val at = bubble.indexOfChild(anchor)
            if (at < 0) return
            val ctx = bubble.context
            val d = ctx.resources.displayMetrics.density
            tv = TextView(ctx)
            tv.textSize = 12f
            tv.setPadding(0, (3 * d).toInt(), 0, (1 * d).toInt())
            tv.textDirection = View.TEXT_DIRECTION_LOCALE
            bubble.addView(tv, at + 1, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
            ))
            bubble.setTag(R.id.tag_translate_note, tv)
        }
        val ctx = bubble.context
        val ink = anchor.currentTextColor
        tv.setTextColor((ink and 0x00FFFFFF) or (0xB0 shl 24))
        tv.text = ctx.getString(R.string.translate_done) + " · " + ctx.getString(R.string.translate_show_original)
        tv.visibility = View.VISIBLE
        tv.setOnClickListener { onOriginal() }
    }
}
