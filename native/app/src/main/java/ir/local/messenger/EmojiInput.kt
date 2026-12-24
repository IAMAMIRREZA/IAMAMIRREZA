package ir.local.messenger

import android.text.Editable
import android.text.Spannable
import android.text.TextWatcher
import android.text.style.ImageSpan
import android.widget.EditText
import android.widget.TextView

object EmojiInput {

    @JvmStatic
    fun attach(field: EditText) {
        if (field.getTag(R.id.tag_emoji_input) != null) return
        field.setTag(R.id.tag_emoji_input, true)

        apply(field)

        field.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                if (field.getTag(R.id.tag_emoji_busy) != null) return
                field.setTag(R.id.tag_emoji_busy, true)
                try { apply(field) } finally { field.setTag(R.id.tag_emoji_busy, null) }
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        Emoji.ensure(field.context) { if (field.isAttachedToWindow) apply(field) }
        field.post { apply(field) }
    }

    @JvmStatic
    fun apply(field: EditText) {
        if (!Emoji.useImages()) return
        val text = field.text ?: return
        if (text.isEmpty()) return

        val old = text.getSpans(0, text.length, ImageSpan::class.java)
        for (sp in old) text.removeSpan(sp)
        val mine = text.getSpans(0, text.length, Emoji.Span::class.java)
        for (sp in mine) text.removeSpan(sp)

        val px = (field.textSize * 1.15f).toInt().coerceAtLeast(16)
        Emoji.spanInto(field, text, px)
    }

    @JvmStatic
    fun attachView(tv: TextView) {
        if (!Emoji.useImages()) return
        Emoji.applyInto(tv, tv.text ?: "")
    }

    @JvmStatic
    fun sweep(root: android.view.View?) {
        if (root == null) return
        if (!Emoji.useImages()) return
        if (root is EditText) { attach(root); return }
        if (root is android.view.ViewGroup) {
            for (i in 0 until root.childCount) sweep(root.getChildAt(i))
        }
    }
}
