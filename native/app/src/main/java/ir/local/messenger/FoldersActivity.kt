package ir.local.messenger

import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray

/**
 * Chat folders, the same feature the web client has.
 *
 * Folder membership lives in the folder itself (chatIds on /api/folders), so a
 * folder is saved as a whole: title plus the picked chat ids. The screen reuses
 * activity_prefs so no new layout file is needed and the look stays identical
 * to the other settings pages.
 */
class FoldersActivity : AppCompatActivity() {

    private data class Folder(val id: String, val title: String, val chatIds: ArrayList<String>)
    private data class ChatRef(val id: String, val title: String, val type: String)

    private lateinit var box: LinearLayout
    private val folders = ArrayList<Folder>()
    private val chats = ArrayList<ChatRef>()
    private var dp = 1f
    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)
        dp = resources.displayMetrics.density
        box = findViewById(R.id.pf_box)
        box.setBackgroundColor(ContextCompat.getColor(this, R.color.panel2))
        findViewById<TextView>(R.id.pf_title).setText(R.string.folders_title)
        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }
        load()
    }

    // ---------- data ----------

    private fun load() {
        lifecycleScope.launch {
            try {
                val f = withContext(Dispatchers.IO) { Api.folders() }
                val c = withContext(Dispatchers.IO) { Api.chats() }
                folders.clear()
                for (i in 0 until f.length()) {
                    val o = f.optJSONObject(i) ?: continue
                    val ids = ArrayList<String>()
                    val arr = o.optJSONArray("chatIds")
                    if (arr != null) for (j in 0 until arr.length()) ids.add(arr.optString(j))
                    folders.add(Folder(o.optString("id"), o.optString("title", ""), ids))
                }
                chats.clear()
                for (i in 0 until c.length()) {
                    val o = c.optJSONObject(i) ?: continue
                    chats.add(ChatRef(o.optString("id"), o.optString("title", ""), o.optString("type", "private")))
                }
                paint()
            } catch (e: Exception) {
                toast(e.message ?: getString(R.string.viewer_load_failed))
            }
        }
    }

    private fun save(id: String?, title: String, ids: List<String>) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.saveFolder(id, title, ids) }
                toast(getString(R.string.folder_saved))
                load()
            } catch (e: Exception) {
                toast(e.message ?: getString(R.string.viewer_load_failed))
            } finally {
                busy = false
            }
        }
    }

    private fun remove(id: String) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.removeFolder(id) }
                toast(getString(R.string.folder_deleted))
                load()
            } catch (e: Exception) {
                toast(e.message ?: getString(R.string.viewer_load_failed))
            } finally {
                busy = false
            }
        }
    }

    // ---------- ui ----------

    private fun paint() {
        box.removeAllViews()

        val top = card()
        header(top, getString(R.string.folders_sub))
        row(top, getString(R.string.folder_new), "", false) { edit(null) }

        val list = card()
        if (folders.isEmpty()) {
            note(list, getString(R.string.folders_empty))
        } else {
            folders.forEachIndexed { i, f ->
                if (i > 0) divider(list)
                val count = f.chatIds.size.toString() + " " + getString(R.string.folder_count)
                row(list, f.title, Presence.faNum(count), false) { edit(f) }
            }
        }
    }

    private fun card(): LinearLayout {
        val card = LinearLayout(this)
        card.orientation = LinearLayout.VERTICAL
        Ui.surface(card, R.drawable.card_bg)
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (12 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        card.layoutParams = lp
        box.addView(card)
        return card
    }

    private fun header(parent: LinearLayout, text: String) {
        val t = TextView(this)
        t.text = text
        t.textSize = 13f
        t.setTextColor(Ui.accent(this))
        t.setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (4 * dp).toInt())
        parent.addView(t)
    }

    private fun note(parent: LinearLayout, text: String) {
        val t = TextView(this)
        t.text = text
        t.textSize = 13f
        t.setTextColor(ContextCompat.getColor(this, R.color.sub))
        t.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        parent.addView(t)
    }

    private fun divider(parent: LinearLayout) {
        val v = View(this)
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (0.5f * dp).toInt().coerceAtLeast(1))
        lp.marginStart = (16 * dp).toInt()
        v.layoutParams = lp
        v.setBackgroundColor(ContextCompat.getColor(this, R.color.divider))
        parent.addView(v)
    }

    private fun row(
        parent: LinearLayout,
        title: String,
        value: String,
        danger: Boolean,
        onClick: () -> Unit
    ) {
        val rowBox = LinearLayout(this)
        rowBox.orientation = LinearLayout.HORIZONTAL
        rowBox.gravity = Gravity.CENTER_VERTICAL
        rowBox.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        rowBox.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        rowBox.isClickable = true
        Ui.surface(rowBox, android.R.drawable.list_selector_background)
        rowBox.setOnClickListener { onClick() }

        val t = TextView(this)
        t.text = title
        t.textSize = 15.5f
        t.setTextColor(
            ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text)
        )
        val tlp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        t.layoutParams = tlp
        rowBox.addView(t)

        if (value.isNotEmpty()) {
            val v = TextView(this)
            v.text = value
            v.textSize = 14f
            v.setTextColor(ContextCompat.getColor(this, R.color.sub))
            rowBox.addView(v)
        }
        parent.addView(rowBox)
    }

    /** Create or edit one folder: name plus the chats that belong to it. */
    private fun edit(f: Folder?) {
        val outer = LinearLayout(this)
        outer.orientation = LinearLayout.VERTICAL
        outer.layoutDirection = View.LAYOUT_DIRECTION_LOCALE
        outer.setPadding((18 * dp).toInt(), (16 * dp).toInt(), (18 * dp).toInt(), (4 * dp).toInt())

        val name = EditText(this)
        name.hint = getString(R.string.folder_name)
        name.setText(f?.title ?: "")
        name.setSingleLine(true)
        Ui.surface(name, R.drawable.search_bg)
        name.setPadding((12 * dp).toInt(), (10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt())
        name.setTextColor(ContextCompat.getColor(this, R.color.text))
        name.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        name.textSize = 15f
        outer.addView(name)

        val head = TextView(this)
        head.text = getString(R.string.folder_pick)
        head.textSize = 13f
        head.setTextColor(Ui.accent(this))
        head.setPadding(0, (14 * dp).toInt(), 0, (4 * dp).toInt())
        outer.addView(head)

        val scroll = ScrollView(this)
        val slp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, (260 * dp).toInt()
        )
        scroll.layoutParams = slp
        val inner = LinearLayout(this)
        inner.orientation = LinearLayout.VERTICAL
        scroll.addView(inner)
        outer.addView(scroll)

        val picked = ArrayList<String>(f?.chatIds ?: ArrayList())
        for (c in chats) {
            val cb = CheckBox(this)
            cb.text = c.title
            cb.textSize = 15f
            cb.setTextColor(ContextCompat.getColor(this, R.color.text))
            cb.isChecked = picked.contains(c.id)
            cb.setOnCheckedChangeListener { _, on ->
                if (on) {
                    if (!picked.contains(c.id)) picked.add(c.id)
                } else {
                    picked.remove(c.id)
                }
            }
            inner.addView(cb)
        }

        val builder = Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(if (f == null) getString(R.string.folder_new) else getString(R.string.folder_edit))
            .setView(outer)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val title = name.text.toString().trim()
                if (title.isEmpty()) {
                    toast(getString(R.string.folder_need_name))
                    return@setPositiveButton
                }
                save(f?.id, title, picked)
            }
            .setNegativeButton(android.R.string.cancel, null)
        if (f != null) {
            builder.setNeutralButton(getString(R.string.folder_delete)) { _, _ -> remove(f.id) }
        }
        builder.show()
    }

    private fun toast(msg: String) {
        if (msg.isNotBlank()) Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }
}
