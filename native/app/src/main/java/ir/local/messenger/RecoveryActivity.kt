package ir.local.messenger

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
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
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Recovery phrase center, same flow as the web client:
 * gate (12 words) -> short verification quiz -> status page.
 */
class RecoveryActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_WORDS = "words"
        const val EXTRA_FIRST = "first"
    }

    private lateinit var box: LinearLayout
    private var words: List<String> = emptyList()
    private var firstRun = false
    private var hasPhrase = false
    private var savedFlag = false
    private var createdAt = 0L
    private var history: JSONArray = JSONArray()

    private val dp: Float get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)

        box = findViewById(R.id.pf_box)
        findViewById<TextView>(R.id.pf_title).setText(R.string.recovery_label)
        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }

        firstRun = intent.getBooleanExtra(EXTRA_FIRST, false)
        val raw = intent.getStringExtra(EXTRA_WORDS) ?: ""
        words = if (raw.isBlank()) emptyList()
        else raw.trim().split(" ").filter { w -> w.isNotBlank() }

        if (words.isEmpty()) loadState() else buildGate()
    }

    // ---------------- view helpers (house style) ----------------

    private fun card(): LinearLayout {
        val c = LinearLayout(this)
        c.orientation = LinearLayout.VERTICAL
        Ui.surface(c, R.drawable.card_bg)
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (12 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        c.layoutParams = lp
        box.addView(c)
        return c
    }

    private fun header(textRes: Int) {
        val tv = TextView(this)
        tv.setText(textRes)
        tv.setTextColor(Ui.accent(this))
        tv.textSize = 13f
        tv.setPadding((16 * dp).toInt(), (16 * dp).toInt(), (16 * dp).toInt(), (2 * dp).toInt())
        box.addView(tv)
    }

    private fun note(text: String, danger: Boolean = false) {
        val tv = TextView(this)
        tv.text = text
        tv.setTextColor(ContextCompat.getColor(this, if (danger) R.color.danger else R.color.sub))
        tv.textSize = 12.5f
        tv.setLineSpacing(0f, 1.35f)
        tv.setPadding((16 * dp).toInt(), (8 * dp).toInt(), (16 * dp).toInt(), (2 * dp).toInt())
        box.addView(tv)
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

    private fun outValue(): Int {
        val out = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
        return out.resourceId
    }

    private fun row(
        parent: LinearLayout,
        title: String,
        value: String = "",
        sub: String? = null,
        danger: Boolean = false,
        onClick: (() -> Unit)? = null
    ) {
        val r = LinearLayout(this)
        r.orientation = LinearLayout.HORIZONTAL
        r.gravity = Gravity.CENTER_VERTICAL
        r.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        Ui.surface(r, outValue())

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        val t = TextView(this)
        t.text = title
        t.textSize = 15.5f
        t.setTextColor(ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text))
        col.addView(t)
        if (!sub.isNullOrBlank()) {
            val s = TextView(this)
            s.text = sub
            s.textSize = 12.5f
            s.setTextColor(ContextCompat.getColor(this, R.color.sub))
            col.addView(s)
        }
        r.addView(col)
        if (value.isNotEmpty()) {
            val v = TextView(this)
            v.text = value
            v.textSize = 14f
            v.setTextColor(ContextCompat.getColor(this, R.color.sub))
            r.addView(v)
        }
        if (onClick != null) r.setOnClickListener { onClick() } else r.isClickable = false
        parent.addView(r)
    }

    private fun bigButton(label: String, primary: Boolean, onClick: () -> Unit) {
        val b = TextView(this)
        b.text = label
        b.textSize = 15f
        b.gravity = Gravity.CENTER
        b.setPadding((14 * dp).toInt(), (13 * dp).toInt(), (14 * dp).toInt(), (13 * dp).toInt())
        if (primary) {
            Ui.surface(b, R.drawable.btn_accent)
            b.setTextColor(ContextCompat.getColor(this, R.color.on_accent))
        } else {
            Ui.surface(b, R.drawable.pill_soft)
            b.setTextColor(Ui.accent(this))
        }
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (10 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        b.layoutParams = lp
        b.setOnClickListener { onClick() }
        box.addView(b)
    }

    private fun toast(res: Int) = Toast.makeText(this, getString(res), Toast.LENGTH_SHORT).show()
    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun dialogBox(vararg views: View): LinearLayout {
        val b = LinearLayout(this)
        b.orientation = LinearLayout.VERTICAL
        b.setPadding((18 * dp).toInt(), (6 * dp).toInt(), (18 * dp).toInt(), (2 * dp).toInt())
        for (v in views) b.addView(v)
        return b
    }

    private fun whenText(ms: Long): String {
        if (ms <= 0L) return ""
        val f = SimpleDateFormat("yyyy/MM/dd  HH:mm", Locale.US)
        return Presence.faNum(f.format(Date(ms)))
    }

    // ---------------- stage 1: the 12 words ----------------

    private fun buildGate() {
        box.removeAllViews()
        header(R.string.rec_gate_title)
        note(getString(R.string.rec_gate_note), true)

        val c = card()
        var i = 0
        while (i < words.size) {
            val line = LinearLayout(this)
            line.orientation = LinearLayout.HORIZONTAL
            line.setPadding((8 * dp).toInt(), (5 * dp).toInt(), (8 * dp).toInt(), (5 * dp).toInt())
            line.addView(wordCell(i))
            if (i + 1 < words.size) line.addView(wordCell(i + 1))
            else line.addView(spacer())
            c.addView(line)
            i += 2
        }

        bigButton(getString(R.string.rec_wrote), true) { verifyGate() }

        val actions = LinearLayout(this)
        actions.orientation = LinearLayout.HORIZONTAL
        val alp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        alp.topMargin = (8 * dp).toInt()
        alp.marginStart = (6 * dp).toInt()
        alp.marginEnd = (6 * dp).toInt()
        actions.layoutParams = alp
        actions.addView(smallAction(R.string.recovery_copy, R.drawable.ic_copy) { copyPhrase() })
        actions.addView(smallAction(R.string.rec_save_file, R.drawable.ic_download) { savePhraseFile() })
        box.addView(actions)

        if (firstRun) {
            val later = TextView(this).apply {
                setText(R.string.rec_later)
                textSize = 14.5f
                gravity = Gravity.CENTER
                typeface = android.graphics.Typeface.DEFAULT_BOLD
                Ui.surface(this, R.drawable.pill_soft)
                setTextColor(Ui.accent(this@RecoveryActivity))
                val llp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    (48 * dp).toInt()
                ).apply {
                    topMargin = (16 * dp).toInt()
                }
                layoutParams = llp
                setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
                Ui.press(this)
                setOnClickListener {
                    toast(R.string.rec_later_note)
                    finish()
                }
            }
            box.addView(later)
        }
        note(getString(R.string.recovery_warn))
    }

    private fun smallAction(labelRes: Int, iconRes: Int, onClick: () -> Unit): View {
        val b = TextView(this)
        b.setText(labelRes)
        b.textSize = 13.5f
        b.gravity = Gravity.CENTER
        Ui.surface(b, R.drawable.pill_soft)
        b.setTextColor(Ui.accent(this))
        b.setPadding((10 * dp).toInt(), (11 * dp).toInt(), (10 * dp).toInt(), (11 * dp).toInt())
        val icon = ContextCompat.getDrawable(this, iconRes)
        if (icon != null) {
            icon.setBounds(0, 0, (17 * dp).toInt(), (17 * dp).toInt())
            icon.setTint(Ui.accent(this))
            b.setCompoundDrawablesRelative(icon, null, null, null)
            b.compoundDrawablePadding = (7 * dp).toInt()
        }
        val lp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        lp.marginStart = (4 * dp).toInt()
        lp.marginEnd = (4 * dp).toInt()
        b.layoutParams = lp
        b.setOnClickListener { onClick() }
        return b
    }

    private fun cellLp(): LinearLayout.LayoutParams {
        val lp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        lp.marginStart = (4 * dp).toInt()
        lp.marginEnd = (4 * dp).toInt()
        return lp
    }

    private fun spacer(): View {
        val v = View(this)
        v.layoutParams = cellLp()
        return v
    }

    private fun wordCell(index: Int): View {
        val cell = LinearLayout(this)
        cell.orientation = LinearLayout.HORIZONTAL
        cell.gravity = Gravity.CENTER_VERTICAL
        Ui.surface(cell, R.drawable.search_bg)
        cell.setPadding((10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt())
        cell.layoutParams = cellLp()

        val n = TextView(this)
        n.text = Presence.faNum((index + 1).toString())
        n.textSize = 12f
        n.setTextColor(Ui.accent(this))
        n.minWidth = (20 * dp).toInt()
        cell.addView(n)

        val w = TextView(this)
        w.text = words[index]
        w.textSize = 15f
        w.setTextColor(ContextCompat.getColor(this, R.color.text))
        cell.addView(w)
        return cell
    }

    private fun phrase(): String = words.joinToString(" ")

    private fun copyPhrase() {
        try {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("recovery", phrase()))
            toast(R.string.recovery_copied)
        } catch (e: Exception) {
            toast(R.string.rec_copy_failed)
        }
    }

    private fun savePhraseFile() {
        try {
            val dir = getExternalFilesDir(null) ?: filesDir
            val f = File(dir, "recovery-phrase.txt")
            f.writeText(phrase())
            toast(getString(R.string.rec_saved_file, f.absolutePath))
        } catch (e: Exception) {
            toast(R.string.rec_save_failed)
        }
    }

    // ---------------- stage 2: verification quiz ----------------

    private fun verifyGate() {
        if (words.size < 4) return
        val picks = words.indices.shuffled().take(3).sorted()
        val fields = ArrayList<EditText>()
        val holder = LinearLayout(this)
        holder.orientation = LinearLayout.VERTICAL

        val hint = TextView(this)
        hint.setText(R.string.rec_verify_note)
        hint.textSize = 12.5f
        hint.setTextColor(ContextCompat.getColor(this, R.color.sub))
        holder.addView(hint)

        for (idx in picks) {
            val e = EditText(this)
            e.hint = getString(R.string.rec_word_n, Presence.faNum((idx + 1).toString()))
            e.setSingleLine()
            Ui.surface(e, R.drawable.search_bg)
            e.setPadding((12 * dp).toInt(), (10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = (8 * dp).toInt()
            e.layoutParams = lp
            fields.add(e)
            holder.addView(e)
        }

        Ui.AccentBuilder(this)
            .setTitle(R.string.rec_verify_title)
            .setView(dialogBox(holder))
            .setPositiveButton(R.string.confirm) { _, _ ->
                var ok = true
                for (k in picks.indices) {
                    val given = fields[k].text.toString().trim().lowercase(Locale.US)
                    if (given != words[picks[k]].trim().lowercase(Locale.US)) ok = false
                }
                if (!ok) { toast(R.string.rec_verify_bad); return@setPositiveButton }
                confirmSaved()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun confirmSaved() {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.recoveryConfirm(phrase()) }
                savedFlag = true
                hasPhrase = true
                toast(R.string.rec_verify_ok)
                if (firstRun) finish() else { words = emptyList(); loadState() }
            } catch (e: Exception) {
                toast(e.message ?: getString(R.string.rec_verify_bad))
            }
        }
    }

    // ---------------- stage 3: status page ----------------

    private fun loadState() {
        box.removeAllViews()
        note(getString(R.string.loading))
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.recoveryState() }
                hasPhrase = res.optBoolean("hasPhrase", false)
                savedFlag = res.optBoolean("saved", false)
                createdAt = res.optLong("createdAt", 0L)
                history = res.optJSONArray("loginHistory") ?: JSONArray()
            } catch (e: Exception) {
                // offline: still show the page with what we know
            }
            buildStatus()
        }
    }

    private fun buildStatus() {
        box.removeAllViews()
        header(R.string.rec_state_title)
        val c = card()
        row(
            c,
            getString(R.string.recovery_label),
            if (!hasPhrase) getString(R.string.recovery_none)
            else if (savedFlag) getString(R.string.recovery_saved)
            else getString(R.string.recovery_not_saved),
            getString(R.string.recovery_sub)
        )
        if (createdAt > 0L) {
            divider(c)
            row(c, getString(R.string.rec_created), whenText(createdAt))
        }
        if (hasPhrase && !savedFlag) note(getString(R.string.rec_pending_warn), true)
        note(getString(R.string.rec_show_again))

        val c2 = card()
        row(c2, getString(R.string.recovery_new), "", getString(R.string.rec_new_sub)) { askNewPhrase() }

        if (history.length() > 0) {
            header(R.string.rec_history)
            val c3 = card()
            var i = 0
            while (i < history.length() && i < 8) {
                val o = history.optJSONObject(i)
                if (o != null) {
                    if (i > 0) divider(c3)
                    val what = listOf("via", "device", "agent", "how")
                        .map { k -> o.optString(k, "") }
                        .firstOrNull { s -> s.isNotBlank() } ?: getString(R.string.rec_login)
                    val ip = o.optString("ip", "")
                    row(c3, what, whenText(o.optLong("at", 0L)), if (ip.isBlank()) null else ip)
                }
                i += 1
            }
        }
    }

    private fun askNewPhrase() {
        val pass = EditText(this)
        pass.setHint(R.string.pw_current)
        pass.setSingleLine()
        pass.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        Ui.surface(pass, R.drawable.search_bg)
        pass.setPadding((12 * dp).toInt(), (10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt())

        Ui.AccentBuilder(this)
            .setTitle(R.string.recovery_new)
            .setMessage(R.string.recovery_warn)
            .setView(dialogBox(pass))
            .setPositiveButton(R.string.confirm) { _, _ ->
                val p = pass.text.toString()
                if (p.isBlank()) { toast(R.string.need_password); return@setPositiveButton }
                lifecycleScope.launch {
                    try {
                        val res = withContext(Dispatchers.IO) { Api.recoveryNew(p) }
                        val arr = res.optJSONArray("recoveryWords")
                        val list = ArrayList<String>()
                        if (arr != null) {
                            var i = 0
                            while (i < arr.length()) { list.add(arr.optString(i, "")); i += 1 }
                        } else {
                            val ph = res.optString("recoveryPhrase", "")
                            if (ph.isNotBlank()) list.addAll(ph.trim().split(" "))
                        }
                        words = list.filter { w -> w.isNotBlank() }
                        savedFlag = false
                        hasPhrase = true
                        if (words.isEmpty()) buildStatus() else buildGate()
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
