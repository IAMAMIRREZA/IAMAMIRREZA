package ir.local.messenger

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.CheckBox
import android.widget.EditText
import android.widget.GridLayout
import android.widget.ImageView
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
import org.json.JSONObject

/**
 * Sticker pack manager - the native twin of the web manager in stickers7.js.
 *
 * It speaks the very same routes the web client uses, nothing invented:
 *   GET  /api/stickers            -> my packs + installed ids + recent
 *   GET  /api/stickers?all=1      -> every public pack on this server
 *   POST /api/stickers/pack       -> create a pack
 *   POST /api/stickers/add        -> add one sticker to my pack
 *   POST /api/stickers/remove     -> drop one sticker from my pack
 *   POST /api/stickers/install    -> add / remove a pack from my list (by id or slug)
 *   POST /api/stickers/delete     -> delete a pack I own
 *
 * Layout is activity_prefs so the page looks exactly like the other settings
 * screens and no new layout file is needed.
 */
class StickersActivity : AppCompatActivity() {

    private data class Item(val id: String, val url: String, val emoji: String)

    private data class Pack(
        val id: String,
        val title: String,
        val slug: String,
        val icon: String,
        val authorName: String,
        val mine: Boolean,
        val canEdit: Boolean,
        val count: Int,
        val items: List<Item>
    ) {
        val byAdmin: Boolean get() = canEdit && !mine
    }

    private lateinit var box: LinearLayout
    private var dp = 1f
    private val myPacks = ArrayList<Pack>()
    private val allPacks = ArrayList<Pack>()
    private var tab = 0
    private var busy = false
    private var pendingPack = ""
    private var browseQuery = ""

    companion object {
        private const val PICK_STICKER = 4311
        private const val MAX_STICKER = 900L * 1024L
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)
        dp = resources.displayMetrics.density
        box = findViewById(R.id.pf_box)
        box.setBackgroundColor(ContextCompat.getColor(this, R.color.panel2))
        findViewById<TextView>(R.id.pf_title).setText(R.string.stickers_manage)
        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }
        load()
    }

    // ---------- data ----------

    private fun parsePack(o: JSONObject): Pack {
        val items = ArrayList<Item>()
        val arr = o.optJSONArray("items")
        if (arr != null) for (i in 0 until arr.length()) {
            val it = arr.optJSONObject(i) ?: continue
            val u = it.optString("url", "")
            if (u.isBlank()) continue
            items.add(Item(it.optString("id", ""), u, it.optString("emoji", "")))
        }
        val mine = o.optBoolean("mine", false)
        return Pack(
            o.optString("id", ""),
            o.optString("title", getString(R.string.stickers_title)),
            o.optString("slug", ""),
            o.optString("icon", ""),
            o.optString("authorName", ""),
            mine,
            if (o.has("canEdit")) o.optBoolean("canEdit", mine) else mine,
            o.optInt("count", items.size),
            items
        )
    }

    private fun load(keepTab: Boolean = true) {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.stickers() }
                myPacks.clear()
                val packs = res.optJSONArray("packs")
                if (packs != null) for (i in 0 until packs.length()) {
                    val o = packs.optJSONObject(i) ?: continue
                    myPacks.add(parsePack(o))
                }
                if (tab == 1) loadAll() else paint()
            } catch (e: Exception) {
                toast(e.message)
            }
        }
        if (!keepTab) tab = 0
    }

    private fun loadAll() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.stickersAll() }
                allPacks.clear()
                val packs = res.optJSONArray("packs")
                if (packs != null) for (i in 0 until packs.length()) {
                    val o = packs.optJSONObject(i) ?: continue
                    allPacks.add(parsePack(o))
                }
                paint()
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    // ---------- ui ----------

    private fun paint() {
        box.removeAllViews()
        tabsRow()
        when (tab) {
            1 -> paintBrowse()
            2 -> paintCreate()
            else -> paintMine()
        }
    }

    private fun tabsRow() {
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding((10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt(), 0)
        box.addView(row)
        val labels = intArrayOf(R.string.sticker_my_packs, R.string.sticker_browse, R.string.sticker_create)
        for (i in labels.indices) {
            val t = TextView(this)
            t.text = getString(labels[i])
            t.textSize = 13.5f
            t.setPadding((12 * dp).toInt(), (7 * dp).toInt(), (12 * dp).toInt(), (7 * dp).toInt())
            val on = i == tab
            Ui.surface(t, if (on) R.drawable.search_bg else 0)
            t.setTextColor((if (on) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub)))
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = (6 * dp).toInt()
            t.layoutParams = lp
            t.setOnClickListener {
                tab = i
                if (i == 1 && allPacks.isEmpty()) loadAll() else paint()
            }
            row.addView(t)
        }
    }

    private fun paintMine() {
        val card = card()
        if (myPacks.isEmpty()) {
            note(card, getString(R.string.sticker_no_packs))
        } else {
            myPacks.forEachIndexed { i, pk ->
                if (i > 0) divider(card)
                packRow(card, pk, false)
            }
        }
        val extra = card()
        row(extra, getString(R.string.sticker_join_slug), "") { askSlug() }
    }

    private fun paintBrowse() {
        val search = card()
        val field = EditText(this)
        field.hint = getString(R.string.sticker_browse)
        field.setSingleLine(true)
        field.setText(browseQuery)
        Ui.surface(field, R.drawable.search_bg)
        field.textSize = 14.5f
        field.setTextColor(ContextCompat.getColor(this, R.color.text))
        field.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (10 * dp).toInt()
        lp.bottomMargin = (10 * dp).toInt()
        lp.marginStart = (12 * dp).toInt()
        lp.marginEnd = (12 * dp).toInt()
        field.layoutParams = lp
        field.setPadding((12 * dp).toInt(), (9 * dp).toInt(), (12 * dp).toInt(), (9 * dp).toInt())
        search.addView(field)

        val list = card()
        val q = browseQuery.trim().removePrefix("@").lowercase()
        val found = allPacks.filter {
            q.isEmpty() || it.title.lowercase().contains(q) || it.slug.lowercase().contains(q)
        }
        if (found.isEmpty()) {
            note(list, getString(R.string.sticker_no_packs))
        } else {
            found.forEachIndexed { i, pk ->
                if (i > 0) divider(list)
                packRow(list, pk, true)
            }
        }
        field.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(s: android.text.Editable?) {
                browseQuery = s?.toString() ?: ""
                paint()
            }
        })
    }

    private fun paintCreate() {
        val card = card()
        header(card, getString(R.string.sticker_create))

        val name = field(card, getString(R.string.sticker_pack_name))
        val slug = field(card, getString(R.string.sticker_pack_slug))

        val pub = CheckBox(this)
        pub.text = getString(R.string.sticker_pack_public)
        pub.isChecked = true
        pub.textSize = 14f
        pub.setTextColor(ContextCompat.getColor(this, R.color.text))
        pub.setPadding((12 * dp).toInt(), (4 * dp).toInt(), (12 * dp).toInt(), (4 * dp).toInt())
        card.addView(pub)

        row(card, getString(R.string.sticker_create), "") {
            val title = name.text.toString().trim()
            if (title.isEmpty()) {
                toast(getString(R.string.sticker_pack_name))
                return@row
            }
            createPack(title, slug.text.toString().trim(), pub.isChecked)
        }
    }

    private fun packRow(parent: LinearLayout, pk: Pack, browsing: Boolean) {
        val rowBox = LinearLayout(this)
        rowBox.orientation = LinearLayout.HORIZONTAL
        rowBox.gravity = Gravity.CENTER_VERTICAL
        rowBox.setPadding((14 * dp).toInt(), (11 * dp).toInt(), (14 * dp).toInt(), (11 * dp).toInt())
        rowBox.isClickable = true
        Ui.surface(rowBox, android.R.drawable.list_selector_background)
        rowBox.setOnClickListener { openPack(pk) }

        val thumb = ImageView(this)
        val tlp = LinearLayout.LayoutParams((40 * dp).toInt(), (40 * dp).toInt())
        tlp.marginEnd = (12 * dp).toInt()
        thumb.layoutParams = tlp
        thumb.scaleType = ImageView.ScaleType.FIT_CENTER
        if (pk.icon.isNotBlank()) Media.into(thumb, pk.icon, 160)
        rowBox.addView(thumb)

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        val t = TextView(this)
        t.text = pk.title
        t.textSize = 15.5f
        t.setTextColor(ContextCompat.getColor(this, R.color.text))
        col.addView(t)
        val sub = TextView(this)
        val who = if (pk.mine) getString(R.string.sticker_by_me) else pk.authorName
        sub.text = Presence.faNum(pk.count.toString()) + " " + getString(R.string.sticker_items_count) +
            (if (pk.slug.isBlank()) "" else "  @" + pk.slug) +
            (if (who.isBlank()) "" else "  \u00b7  " + who) +
            (if (pk.byAdmin) "  \u00b7  " + getString(R.string.stk_admin_badge) else "")
        sub.textSize = 12.5f
        sub.setTextColor(ContextCompat.getColor(this, R.color.sub))
        col.addView(sub)
        rowBox.addView(col)

        val installed = myPacks.any { it.id == pk.id }
        val action = TextView(this)
        action.textSize = 13f
        action.setPadding((8 * dp).toInt(), (6 * dp).toInt(), (8 * dp).toInt(), (6 * dp).toInt())
        if (browsing && !pk.byAdmin) {
            action.text = getString(if (installed) R.string.sticker_installed else R.string.sticker_install)
            action.setTextColor((if (installed) ContextCompat.getColor(this, R.color.sub) else Ui.accent(this)))
            action.setOnClickListener { if (!installed) install(pk.id, true) }
        } else if (pk.canEdit) {
            /* \u0633\u0648\u067e\u0631\u0627\u062f\u0645\u06cc\u0646 \u062f\u0631 \u00ab\u06a9\u0627\u0648\u0634\u00bb \u0647\u0645 \u062f\u06a9\u0645\u0647\u0654 \u062d\u0630\u0641 \u0645\u06cc\u200c\u0628\u06cc\u0646\u062f: \u0628\u0633\u062a\u0647\u0654 \u0645\u062a\u062e\u0644\u0641 \u0631\u0627
               \u0628\u06cc \u0622\u0646\u200c\u06a9\u0647 \u0644\u0627\u0632\u0645 \u0628\u0627\u0634\u062f \u0627\u0648\u0644 \u0646\u0635\u0628\u0634 \u06a9\u0646\u062f \u0628\u0631\u0645\u06cc\u200c\u062f\u0627\u0631\u062f. */
            action.text = getString(if (pk.byAdmin) R.string.stk_admin_delete else R.string.sticker_delete_short)
            action.setTextColor(ContextCompat.getColor(this, R.color.danger))
            action.setOnClickListener { confirmDeletePack(pk) }
        } else {
            action.text = getString(R.string.sticker_uninstall)
            action.setTextColor(ContextCompat.getColor(this, R.color.sub))
            action.setOnClickListener { install(pk.id, false) }
        }
        rowBox.addView(action)
        parent.addView(rowBox)
    }

    /** Pack preview: every sticker, plus add / remove when the pack is mine. */
    private fun openPack(pk: Pack) {
        val outer = LinearLayout(this)
        outer.orientation = LinearLayout.VERTICAL
        outer.layoutDirection = View.LAYOUT_DIRECTION_RTL
        outer.setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (4 * dp).toInt())

        if (pk.items.isEmpty()) {
            val empty = TextView(this)
            empty.setText(R.string.sticker_pack_empty)
            empty.textSize = 13.5f
            empty.setTextColor(ContextCompat.getColor(this, R.color.sub))
            outer.addView(empty)
        } else {
            val scroll = ScrollView(this)
            scroll.layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, (300 * dp).toInt()
            )
            val grid = GridLayout(this)
            grid.columnCount = 4
            for (sticker in pk.items) {
                val cell = ImageView(this)
                val glp = GridLayout.LayoutParams()
                glp.width = (68 * dp).toInt()
                glp.height = (68 * dp).toInt()
                glp.setMargins((4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt())
                cell.layoutParams = glp
                cell.scaleType = ImageView.ScaleType.FIT_CENTER
                Media.into(cell, sticker.url, 200)
                if (pk.canEdit) cell.setOnClickListener { confirmRemoveItem(pk, sticker) }
                grid.addView(cell)
            }
            scroll.addView(grid)
            outer.addView(scroll)
        }

        val builder = Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(pk.title)
            .setView(outer)
            .setNegativeButton(R.string.close, null)
        if (pk.canEdit) {
            builder.setPositiveButton(R.string.sticker_add_item) { _, _ -> pickImage(pk.id) }
            builder.setNeutralButton(
                if (pk.byAdmin) R.string.stk_admin_delete else R.string.sticker_delete_short
            ) { _, _ -> confirmDeletePack(pk) }
        } else {
            val installed = myPacks.any { it.id == pk.id }
            builder.setPositiveButton(
                if (installed) R.string.sticker_uninstall else R.string.sticker_install
            ) { _, _ -> install(pk.id, !installed) }
        }
        builder.show()
    }

    // ---------- actions ----------

    private fun install(packId: String, on: Boolean) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.stickerInstall(packId, on) }
                toast(getString(if (on) R.string.sticker_installed else R.string.sticker_removed))
                load()
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                busy = false
            }
        }
    }

    private fun askSlug() {
        val input = EditText(this)
        input.hint = getString(R.string.sticker_pack_slug)
        input.setSingleLine(true)
        input.setTextColor(ContextCompat.getColor(this, R.color.text))
        input.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.sticker_join_slug)
            .setView(input)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val slug = input.text.toString().trim().removePrefix("@")
                if (slug.isEmpty()) return@setPositiveButton
                if (busy) return@setPositiveButton
                busy = true
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.stickerInstallBySlug(slug) }
                        toast(getString(R.string.sticker_installed))
                        load()
                    } catch (e: Exception) {
                        toast(e.message)
                    } finally {
                        busy = false
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun createPack(title: String, slug: String, isPublic: Boolean) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.stickerPackCreate(title, slug, isPublic) }
                toast(getString(R.string.sticker_pack_created))
                tab = 0
                load()
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                busy = false
            }
        }
    }

    private fun confirmDeletePack(pk: Pack) {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(pk.title)
            .setMessage(
                if (pk.byAdmin) getString(R.string.stk_admin_delete_q, pk.authorName)
                else getString(R.string.sticker_delete_pack_q)
            )
            .setPositiveButton(R.string.sticker_delete_short) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.stickerPackDelete(pk.id) }
                        toast(getString(if (pk.byAdmin) R.string.stk_admin_deleted else R.string.sticker_removed))
                        load()
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun confirmRemoveItem(pk: Pack, item: Item) {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(R.string.sticker_remove_item_q)
            .setPositiveButton(R.string.sticker_delete_short) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.stickerItemRemove(pk.id, item.id) }
                        toast(getString(R.string.sticker_removed))
                        load()
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun pickImage(packId: String) {
        pendingPack = packId
        val intent = Intent(Intent.ACTION_GET_CONTENT)
        intent.type = "image/*"
        try {
            startActivityForResult(
                Intent.createChooser(intent, getString(R.string.sticker_add_item)),
                PICK_STICKER
            )
        } catch (e: Exception) {
            toast(e.message)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICK_STICKER || resultCode != Activity.RESULT_OK) return
        val uri = data?.data ?: return
        if (pendingPack.isBlank()) return
        askEmoji { emoji -> uploadSticker(uri, emoji) }
    }

    private fun askEmoji(onDone: (String) -> Unit) {
        val input = EditText(this)
        input.hint = getString(R.string.sticker_ask_emoji)
        input.setSingleLine(true)
        input.setTextColor(ContextCompat.getColor(this, R.color.text))
        input.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.sticker_ask_emoji)
            .setView(input)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                onDone(input.text.toString().trim())
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun uploadSticker(uri: Uri, emoji: String) {
        if (busy) return
        busy = true
        val packId = pendingPack
        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { it.readBytes() }
                }
                if (bytes == null || bytes.isEmpty()) {
                    toast(getString(R.string.sticker_upload_failed))
                    return@launch
                }
                if (bytes.size > MAX_STICKER) {
                    toast(getString(R.string.sticker_too_big))
                    return@launch
                }
                val up = withContext(Dispatchers.IO) { Api.upload(bytes, "sticker.png") }
                val url = up.optString("url", "")
                if (url.isBlank()) {
                    toast(getString(R.string.sticker_upload_failed))
                    return@launch
                }
                withContext(Dispatchers.IO) { Api.stickerAdd(packId, url, emoji) }
                toast(getString(R.string.sent_ok))
                load()
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                busy = false
            }
        }
    }

    // ---------- small builders, same look as the other settings pages ----------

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
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            (0.5f * dp).toInt().coerceAtLeast(1)
        )
        lp.marginStart = (16 * dp).toInt()
        v.layoutParams = lp
        v.setBackgroundColor(ContextCompat.getColor(this, R.color.divider))
        parent.addView(v)
    }

    private fun field(parent: LinearLayout, hint: String): EditText {
        val e = EditText(this)
        e.hint = hint
        e.setSingleLine(true)
        Ui.surface(e, R.drawable.search_bg)
        e.textSize = 14.5f
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (8 * dp).toInt()
        lp.marginStart = (12 * dp).toInt()
        lp.marginEnd = (12 * dp).toInt()
        e.layoutParams = lp
        e.setPadding((12 * dp).toInt(), (9 * dp).toInt(), (12 * dp).toInt(), (9 * dp).toInt())
        parent.addView(e)
        return e
    }

    private fun row(parent: LinearLayout, title: String, value: String, onClick: () -> Unit) {
        val rowBox = LinearLayout(this)
        rowBox.orientation = LinearLayout.HORIZONTAL
        rowBox.gravity = Gravity.CENTER_VERTICAL
        rowBox.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        rowBox.isClickable = true
        Ui.surface(rowBox, android.R.drawable.list_selector_background)
        rowBox.setOnClickListener { onClick() }
        val t = TextView(this)
        t.text = title
        t.textSize = 15.5f
        t.setTextColor(Ui.accent(this))
        t.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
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

    private fun toast(msg: String?) {
        val text = if (msg.isNullOrBlank()) getString(R.string.viewer_load_failed) else msg
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
    }
}
