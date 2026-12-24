package ir.local.messenger

import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.widget.EditText

object FormatBar {

    private class Fmt(val titleRes: Int, val wrap: String)

    private val ITEMS = listOf(
        Fmt(R.string.fmt_bold, "**"),
        Fmt(R.string.fmt_italic, "__"),
        Fmt(R.string.fmt_strike, "~~"),
        Fmt(R.string.fmt_code, "`"),
        Fmt(R.string.fmt_spoiler, "||"),
        Fmt(R.string.fmt_link, "link"),
        Fmt(R.string.fmt_quote, "> "),
        Fmt(R.string.fmt_heading, "# ")
    )

    private const val BASE = 0x0F0000

    @JvmStatic
    fun attach(field: EditText) {
        field.customSelectionActionModeCallback = object : ActionMode.Callback {
            override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
                ITEMS.forEachIndexed { i, f ->
                    menu.add(Menu.NONE, BASE + i, Menu.CATEGORY_SECONDARY + i, f.titleRes)
                }
                return true
            }

            override fun onPrepareActionMode(mode: ActionMode, menu: Menu): Boolean = false

            override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
                val idx = item.itemId - BASE
                if (idx < 0 || idx >= ITEMS.size) return false
                val wrapStr = ITEMS[idx].wrap
                if (wrapStr == "link") {
                    promptLink(field)
                } else if (wrapStr.endsWith(" ")) {
                    prefixLine(field, wrapStr)
                } else {
                    wrap(field, wrapStr)
                }
                mode.finish()
                return true
            }

            override fun onDestroyActionMode(mode: ActionMode) {}
        }
    }

    private fun prefixLine(field: EditText, prefix: String) {
        val text = field.text ?: return
        var s = field.selectionStart
        var e = field.selectionEnd
        if (s > e) { val t = s; s = e; e = t }
        if (s < 0 || e > text.length) return
        val selected = text.subSequence(s, e).toString()
        val formatted = prefix + selected
        text.replace(s, e, formatted)
        field.setSelection(s + formatted.length)
    }

    private fun promptLink(field: EditText) {
        val text = field.text ?: return
        var s = field.selectionStart
        var e = field.selectionEnd
        if (s > e) { val t = s; s = e; e = t }
        if (s < 0 || e > text.length || s == e) return
        val selected = text.subSequence(s, e).toString()
        val ctx = field.context
        val inp = EditText(ctx).apply {
            hint = "https://"
            setText("https://")
            setSelection(8)
            setSingleLine(true)
            val d = resources.displayMetrics.density
            setPadding((14 * d).toInt(), (10 * d).toInt(), (14 * d).toInt(), (10 * d).toInt())
        }
        Ui.AccentBuilder(ctx)
            .setTitle(ctx.getString(R.string.enter_url))
            .setView(inp)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val url = inp.text.toString().trim()
                if (url.isNotEmpty() && url != "https://") {
                    val formatted = "[$selected]($url)"
                    text.replace(s, e, formatted)
                    field.setSelection(s + formatted.length)
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun wrap(field: EditText, mark: String) {
        val text = field.text ?: return
        var s = field.selectionStart
        var e = field.selectionEnd
        if (s > e) { val t = s; s = e; e = t }
        if (s < 0 || e > text.length || s == e) return
        try {
            text.insert(e, mark)
            text.insert(s, mark)
            field.setSelection(s + mark.length, e + mark.length)
        } catch (ex: Exception) {
        }
    }

    @JvmStatic
    fun quoteInto(field: EditText) {
        val text = field.text ?: return
        val pos = field.selectionStart.coerceAtLeast(0)
        val atLineStart = pos == 0 || (pos - 1 < text.length && text[pos - 1] == '\n')
        val prefix = if (atLineStart) "> " else "\n> "
        try {
            text.insert(pos, prefix)
            field.setSelection(pos + prefix.length)
        } catch (ex: Exception) {
        }
    }
}
