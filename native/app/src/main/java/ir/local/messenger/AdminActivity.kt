package ir.local.messenger

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class AdminActivity : AppCompatActivity() {

    private lateinit var box: LinearLayout
    private var page = ""
    private var busy = false

    private var users = JSONArray()
    private var chats = JSONArray()
    private var reports = JSONArray()
    private var stats: JSONObject? = null
    private var query = ""

    private var repFilter = "open"

    private val dp: Float get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)
        box = findViewById(R.id.pf_box)
        page = intent.getStringExtra("page") ?: ""
        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }
        findViewById<TextView>(R.id.pf_title).setText(titleRes())
        Ui.paintAccent(findViewById(R.id.pf_box))
        load()
    }

    private fun titleRes(): Int = when (page) {
        "users" -> R.string.admin_users
        "chats" -> R.string.admin_chats
        "reports" -> R.string.admin_reports
        "broadcast" -> R.string.admin_broadcast
        else -> R.string.admin_panel
    }

    /* ---------- Networking ---------- */

    private fun run(build: Boolean = true, work: suspend () -> Unit) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { work() }
                if (build) render()
            } catch (e: Exception) {
                Toast.makeText(this@AdminActivity, e.message ?: "", Toast.LENGTH_LONG).show()
                if (build) render()
            } finally {
                busy = false
            }
        }
    }

    private fun load() {
        spinner()
        run {
            when (page) {
                "users" -> users = Api.adminUsers(query)
                "chats" -> chats = Api.adminChats(query)
                "reports" -> reports = Api.adminReports()
                "broadcast" -> {}
                else -> stats = Api.adminStats()
            }
        }
    }

    private fun spinner() {
        box.removeAllViews()
        val tv = TextView(this)
        tv.setText(R.string.admin_loading)
        tv.setTextColor(ContextCompat.getColor(this, R.color.sub))
        tv.textSize = 14f
        tv.gravity = Gravity.CENTER
        tv.setPadding(0, (40 * dp).toInt(), 0, (40 * dp).toInt())
        box.addView(tv)
    }

    private fun render() {
        box.removeAllViews()
        when (page) {
            "users" -> buildUsers()
            "chats" -> buildChats()
            "reports" -> buildReports()
            "broadcast" -> buildBroadcast()
            else -> buildHome()
        }
        Ui.paintAccent(box)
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

    private fun header(textRes: Int) {
        val tv = TextView(this)
        tv.setText(textRes)
        tv.setTextColor(Ui.accent(this))
        tv.textSize = 13f
        tv.setTypeface(tv.typeface, android.graphics.Typeface.BOLD)
        tv.setPadding((16 * dp).toInt(), (16 * dp).toInt(), (16 * dp).toInt(), (2 * dp).toInt())
        box.addView(tv)
    }

    private fun note(text: String) {
        val tv = TextView(this)
        tv.text = text
        tv.setTextColor(ContextCompat.getColor(this, R.color.sub))
        tv.textSize = 12.5f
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

    private fun ripple(): Int {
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
        accent: Boolean = false,
        onClick: (() -> Unit)? = null
    ): LinearLayout {
        val r = LinearLayout(this)
        r.orientation = LinearLayout.HORIZONTAL
        r.gravity = Gravity.CENTER_VERTICAL
        r.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        r.setPadding((16 * dp).toInt(), (13 * dp).toInt(), (16 * dp).toInt(), (13 * dp).toInt())
        if (onClick != null) Ui.surface(r, ripple())

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        val t = TextView(this)
        t.text = title
        t.textSize = 15.5f
        t.setTextColor(
            when {
                danger -> ContextCompat.getColor(this, R.color.danger)
                accent -> Ui.accent(this)
                else -> ContextCompat.getColor(this, R.color.text)
            }
        )
        col.addView(t)
        if (!sub.isNullOrBlank()) {
            val s = TextView(this)
            s.text = sub
            s.setTextColor(ContextCompat.getColor(this, R.color.sub))
            s.textSize = 12.5f
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = (2 * dp).toInt()
            s.layoutParams = lp
            col.addView(s)
        }
        r.addView(col)

        if (value.isNotEmpty()) {
            val v = TextView(this)
            v.text = value
            v.setTextColor(ContextCompat.getColor(this, R.color.sub))
            v.textSize = 14f
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.marginStart = (10 * dp).toInt()
            v.layoutParams = lp
            r.addView(v)
        }
        if (onClick != null) r.setOnClickListener { onClick() } else r.isClickable = false
        parent.addView(r)
        return r
    }

    private fun searchBox(hintRes: Int) {
        val e = EditText(this)
        e.hint = getString(hintRes)
        e.setText(query)
        e.setSingleLine(true)
        e.imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH
        Ui.surface(e, R.drawable.field_bg)
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        e.textSize = 15f
        e.setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (12 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        e.layoutParams = lp
        e.setOnEditorActionListener { _, _, _ ->
            query = e.text.toString().trim()
            hideKeyboard(e)
            load()
            true
        }
        box.addView(e)
    }

    private fun filterBar(items: List<Pair<String, String>>, active: String, onPick: (String) -> Unit) {
        val scroll = HorizontalScrollView(this)
        scroll.isHorizontalScrollBarEnabled = false
        scroll.layoutDirection = View.LAYOUT_DIRECTION_LOCALE
        val bar = LinearLayout(this)
        bar.orientation = LinearLayout.HORIZONTAL
        bar.setPadding((10 * dp).toInt(), (12 * dp).toInt(), (10 * dp).toInt(), 0)
        val accent = Ui.accent(this)
        val sub = ContextCompat.getColor(this, R.color.sub)
        val on = ContextCompat.getColor(this, R.color.white)
        for ((key, label) in items) {
            val t = TextView(this)
            t.text = label
            t.textSize = 13.5f
            val isOn = key == active
            Ui.surface(t, if (isOn) R.drawable.chip_on else R.drawable.chip_off)
            if (isOn) Ui.tintBg(t, accent)
            t.setTextColor(if (isOn) on else sub)
            t.setPadding((14 * dp).toInt(), (8 * dp).toInt(), (14 * dp).toInt(), (8 * dp).toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = (8 * dp).toInt()
            t.layoutParams = lp
            Ui.press(t)
            t.setOnClickListener { if (!isOn) onPick(key) }
            bar.addView(t)
        }
        scroll.addView(bar)
        box.addView(scroll)
    }

    private fun hideKeyboard(v: View) {
        try {
            val im = getSystemService(Context.INPUT_METHOD_SERVICE)
                as android.view.inputmethod.InputMethodManager
            im.hideSoftInputFromWindow(v.windowToken, 0)
        } catch (e: Exception) {
        }
    }

    private fun num(n: Int): String = Presence.faNum(n.toString())

    private fun ago(ms: Long): String {
        if (ms <= 0L) return "—"
        val diff = System.currentTimeMillis() - ms
        val min = diff / 60000
        return when {
            min < 1 -> getString(R.string.admin_just_now)
            min < 60 -> getString(R.string.admin_min_ago, num(min.toInt()))
            min < 1440 -> getString(R.string.admin_hour_ago, num((min / 60).toInt()))
            else -> getString(R.string.admin_day_ago, num((min / 1440).toInt()))
        }
    }

    private fun confirm(msg: String, danger: Boolean = false, onYes: () -> Unit) {
        val d = Ui.AccentBuilder(this)
            .setMessage(msg)
            .setPositiveButton(R.string.confirm) { _, _ -> onYes() }
            .setNegativeButton(R.string.cancel, null)
            .show()
        if (danger) {
            d.getButton(android.app.AlertDialog.BUTTON_POSITIVE)
                ?.setTextColor(ContextCompat.getColor(this, R.color.danger))
        }
    }

    private fun field(hintRes: Int, value: String, password: Boolean = false): EditText {
        val e = EditText(this)
        e.hint = getString(hintRes)
        e.setText(value)
        e.setSingleLine(true)
        if (password) e.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        e.textSize = 15f
        return e
    }

    private fun dialogBox(vararg views: View): LinearLayout {
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        wrap.setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), 0)
        for (v in views) wrap.addView(v)
        return wrap
    }


    private fun buildHome() {
        val s = stats
        if (s == null) {
            note(getString(R.string.admin_no_access))
            return
        }
        header(R.string.admin_overview)
        val c = card()
        row(c, getString(R.string.admin_stat_users), num(s.optInt("users")))
        divider(c)
        row(c, getString(R.string.admin_stat_online), num(s.optInt("online")))
        divider(c)
        row(c, getString(R.string.admin_stat_today), num(s.optInt("today")))
        divider(c)
        row(c, getString(R.string.admin_stat_banned), num(s.optInt("banned")))
        divider(c)
        row(c, getString(R.string.admin_stat_admins), num(s.optInt("admins")))

        header(R.string.admin_content)
        val c2 = card()
        row(c2, getString(R.string.admin_stat_chats), num(s.optInt("chats")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_groups), num(s.optInt("groups")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_channels), num(s.optInt("channels")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_privates), num(s.optInt("privates")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_messages), num(s.optInt("messages")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_today_msgs), num(s.optInt("msgToday")))
        divider(c2)
        row(c2, getString(R.string.admin_stat_media), num(s.optInt("media")))

        header(R.string.admin_manage)
        val c3 = card()
        row(c3, getString(R.string.admin_users), num(s.optInt("users")), getString(R.string.admin_users_sub), accent = true) { open("users") }
        divider(c3)
        row(c3, getString(R.string.admin_chats), num(s.optInt("chats")), getString(R.string.admin_chats_sub), accent = true) { open("chats") }
        divider(c3)
        row(c3, getString(R.string.admin_reports), num(s.optInt("reports")), getString(R.string.admin_reports_sub), accent = true) { open("reports") }
        divider(c3)
        row(c3, getString(R.string.admin_broadcast), "", getString(R.string.admin_broadcast_sub), accent = true) { open("broadcast") }
        /* The web panel can already do these three. Without them the native
           panel could only look at the server, never change it. */
        divider(c3)
        row(c3, getString(R.string.final_server_settings), "", getString(R.string.final_server_settings_sub), accent = true) { settingsSheet() }
        divider(c3)
        row(c3, getString(R.string.admin_force_update_title), "", getString(R.string.admin_force_update_sub), accent = true) { openForceUpdateDialog() }
        divider(c3)
        row(
            c3,
            getString(R.string.admin_new_user),
            "",
            getString(R.string.admin_new_user_sub),
            accent = true
        ) { newUserDialog() }
        divider(c3)
        row(c3, getString(R.string.final_export), "", getString(R.string.final_export_sub), accent = true) { doExport() }
        divider(c3)
        row(c3, getString(R.string.final_import), "", getString(R.string.final_import_sub), danger = true) { pickBackup() }

        divider(c3)
        row(c3, getString(R.string.final_purge_title), "", getString(R.string.final_purge_hint), accent = true) { purgeDialog() }

        header(R.string.admin_server)
        val c4 = card()
        row(c4, getString(R.string.admin_runtime), s.optString("runtime", "—"))
        divider(c4)
        row(c4, getString(R.string.admin_version), Presence.faNum(s.optString("version", "—")))
        if (s.has("uptime")) {
            divider(c4)
            row(c4, getString(R.string.admin_uptime), clock(s.optInt("uptime")))
        }
        if (s.has("memoryMb")) {
            divider(c4)
            row(c4, getString(R.string.admin_memory), getString(R.string.admin_mb, num(s.optInt("memoryMb"))))
        }
        note(getString(R.string.admin_footer))
    }

    /* ============================================================
     * Server settings and backups
     * ============================================================
     */

    private val reqBackup = 9101

    private fun toastMsg(t: String) {
        Toast.makeText(this, t, Toast.LENGTH_SHORT).show()
    }

    /*
     * Whether a stranger may register at all, and how long messages are kept.
     * The values are read back from the server first, so the dialog can never
     * show a stale switch.
     */
    private fun settingsSheet() {
        run(build = false) {
            val res = Api.adminSettings()
            val s = res.optJSONObject("settings") ?: JSONObject()
            val plan = res.optJSONObject("purgePlan")
            runOnUiThread { settingsDialog(s, plan) }
        }
    }

    private fun openForceUpdateDialog() {
        run(build = false) {
            val res = Api.adminSettings()
            val s = res.optJSONObject("settings") ?: JSONObject()
            runOnUiThread {
                val d = resources.displayMetrics.density
                fun px(n: Float) = (n * d).toInt()

                val minVer = EditText(this).apply {
                    hint = getString(R.string.killswitch_min_version_hint)
                    setText(s.optInt("minVersionCode", 14020).toString())
                    inputType = InputType.TYPE_CLASS_NUMBER
                    setSingleLine(true)
                    textSize = 15.5f
                    setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
                    setHintTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
                    background = android.graphics.drawable.GradientDrawable().apply {
                        cornerRadius = 12f * d
                        setColor(Accent.col(this@AdminActivity, R.color.panel2))
                        setStroke(px(1f), Accent.col(this@AdminActivity, R.color.divider))
                    }
                    setPadding(px(14f), px(12f), px(14f), px(12f))
                }

                val force = android.widget.CheckBox(this).apply {
                    text = getString(R.string.killswitch_checkbox_label)
                    isChecked = s.optBoolean("forceUpdate", false)
                    setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
                    textSize = 14f
                    setPadding(0, px(8f), 0, px(8f))
                }

                val hint = TextView(this).apply {
                    textSize = 13f
                    setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
                    text = getString(R.string.killswitch_hint_text)
                    setPadding(0, px(4f), 0, px(8f))
                }

                Ui.AccentBuilder(this)
                    .setTitle(R.string.admin_force_update_title)
                    .setView(dialogBox(minVer, force, hint))
                    .setPositiveButton(R.string.save) { _, _ ->
                        val days = s.optInt("retentionDays", 0)
                        val allow = s.optBoolean("allowRegister", true)
                        val code = minVer.text.toString().trim().toIntOrNull() ?: 14020
                        val forceOn = force.isChecked
                        run(build = false) {
                            Api.adminSettingsSave(allow, days, code, forceOn)
                            runOnUiThread { toastMsg(getString(R.string.final_saved)) }
                        }
                    }
                    .setNegativeButton(R.string.cancel, null)
                    .show()
            }
        }
    }

    private fun settingsDialog(s: JSONObject, plan: JSONObject?) {
        val isEn = Ui.locale(this).language == "en"
        val allow = android.widget.CheckBox(this).apply {
            text = getString(R.string.final_allow_register)
            isChecked = s.optBoolean("allowRegister", true)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
        }

        val allowStories = android.widget.CheckBox(this).apply {
            text = if (isEn) "Enable Stories feature" else "فعال‌سازی قابلیت استوری"
            isChecked = s.optBoolean("allowStories", true)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
        }

        val d = resources.displayMetrics.density
        fun px(n: Float) = (n * d).toInt()

        val minVer = EditText(this).apply {
            hint = if (isEn) "Minimum version code (e.g. 14020)" else "حداقل شماره نسخه مجاز (مثلاً 14020)"
            setText(s.optInt("minVersionCode", 14020).toString())
            inputType = InputType.TYPE_CLASS_NUMBER
            setSingleLine(true)
            textSize = 15f
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            setHintTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 12f * d
                setColor(Accent.col(this@AdminActivity, R.color.panel2))
                setStroke(px(1f), Accent.col(this@AdminActivity, R.color.divider))
            }
            setPadding(px(14f), px(10f), px(14f), px(10f))
        }

        val force = android.widget.CheckBox(this).apply {
            text = if (isEn) "Force update (block older versions)" else "اجبار به‌روزرسانی (مسدود کردن نسخه‌های قدیمی‌تر)"
            isChecked = s.optBoolean("forceUpdate", false)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            setPadding(0, px(6f), 0, px(6f))
        }

        val hint = TextView(this).apply {
            textSize = 13f
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
            text = if (plan != null) getString(R.string.final_purge_active) else getString(R.string.final_purge_hint)
        }

        Ui.AccentBuilder(this)
            .setTitle(getString(R.string.final_server_settings))
            .setView(dialogBox(allow, allowStories, minVer, force, hint))
            .setPositiveButton(R.string.save) { _, _ ->
                val on = allow.isChecked
                val storiesOn = allowStories.isChecked
                val days = s.optInt("retentionDays", 0)
                val code = minVer.text.toString().trim().toIntOrNull() ?: 14020
                val forceOn = force.isChecked
                run(build = false) {
                    Api.adminSettingsSave(on, days, code, forceOn, storiesOn)
                    runOnUiThread { toastMsg(getString(R.string.final_saved)) }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /* Handing out an account by hand is the only way in on a server where
       self-registration is closed. The password typed here is temporary: the
       server flags the account, and its owner is asked for a new one at the
       first sign-in, so a password the administrator knows never stays. */
    private fun newUserDialog() {
        val name = field(R.string.admin_nu_name, "")
        val user = field(R.string.admin_nu_user, "")
        val pass = field(R.string.admin_nu_pass, "")
        val hint = TextView(this)
        hint.textSize = 13f
        hint.setTextColor(ContextCompat.getColor(this, R.color.sub))
        hint.text = getString(R.string.admin_new_user_sub)
        val dlg = Ui.AccentBuilder(this)
            .setTitle(R.string.admin_new_user)
            .setView(dialogBox(name, user, pass, hint))
            .setPositiveButton(R.string.admin_nu_create, null)
            .setNegativeButton(R.string.cancel, null)
            .show()
        dlg.getButton(android.app.AlertDialog.BUTTON_POSITIVE)?.setOnClickListener {
            val n = name.text.toString().trim()
            val u = user.text.toString().trim().removePrefix("@")
            val p = pass.text.toString()
            if (n.isEmpty() || u.isEmpty() || p.length < 4) {
                toastMsg(getString(R.string.admin_nu_need))
                return@setOnClickListener
            }
            toastMsg(getString(R.string.admin_nu_working))
            dlg.dismiss()
            run(build = false) {
                Api.adminCreateUser(n, u, p)
                runOnUiThread { toastMsg(getString(R.string.admin_nu_done) + ": @" + u) }
            }
        }
    }

    /*
     * A backup nobody can put back is not a backup, so export and import sit
     * next to each other. The snapshot is written into the app's own folder,
     * which needs no storage permission on any supported version.
     */
    private fun doExport() {
        run(build = false) {
            val snap = Api.adminDbExport()
            val dir = getExternalFilesDir(null) ?: filesDir
            val f = java.io.File(dir, "messenger-snapshot-" + System.currentTimeMillis() + ".json")
            f.writeText(snap.toString())
            runOnUiThread { toastMsg(getString(R.string.final_saved_path) + f.absolutePath) }
        }
    }

    private fun pickBackup() {
        try {
            val i = android.content.Intent(android.content.Intent.ACTION_GET_CONTENT)
            i.addCategory(android.content.Intent.CATEGORY_OPENABLE)
            i.type = "*/*"
            startActivityForResult(i, reqBackup)
        } catch (e: Exception) {
            toastMsg(e.message ?: "")
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != reqBackup || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        confirm(getString(R.string.final_restore_confirm), danger = true) {
            doImport(uri)
        }
    }

    private fun doImport(uri: android.net.Uri) {
        run {
            val txt = contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: ""
            /* Accept both the file the export endpoint produces and a bare
               database object, since operators hand over either one. */
            val root = JSONObject(txt)
            val snap = root.optJSONObject("db") ?: root
            val res = Api.adminDbImport(snap)
            val n = res.optInt("users")
            stats = Api.adminStats()
            runOnUiThread { toastMsg(getString(R.string.final_restored)) }
        }
    }

    private fun purgeDialog() {
        val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
        fmt.isLenient = false
        val from = field(R.string.final_from, fmt.format(java.util.Date(System.currentTimeMillis() - 30L * 86400000L)))
        val to = field(R.string.final_through, fmt.format(java.util.Date()))
        val media = android.widget.CheckBox(this)
        media.text = getString(R.string.final_media_only)
        media.setTextColor(ContextCompat.getColor(this, R.color.text))
        val dlg = Ui.AccentBuilder(this)
            .setTitle(R.string.final_purge_title)
            .setView(dialogBox(from, to, media))
            .setPositiveButton(R.string.final_preview, null)
            .setNeutralButton(R.string.final_cancel_warning) { _, _ -> run(build = false) { Api.adminPurgeCancel(); runOnUiThread { toastMsg(getString(R.string.final_cancelled)) } } }
            .setNegativeButton(R.string.cancel, null).show()
        dlg.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            try {
                val after = fmt.parse(from.text.toString().trim())?.time ?: 0L
                val before = (fmt.parse(to.text.toString().trim())?.time ?: 0L) + 86400000L - 1L
                require(after > 0L && before >= after)
                val only = media.isChecked
                run(build = false) {
                    val result = Api.adminPurge(after, before, true, only)
                    runOnUiThread {
                        dlg.dismiss()
                        Ui.AccentBuilder(this)
                            .setTitle(getString(R.string.final_preview_count, result.optInt("messages"), result.optInt("chats")))
                            .setItems(arrayOf(getString(R.string.final_warn), getString(R.string.final_delete))) { _, which ->
                                if (which == 0) run(build = false) {
                                    val d = Api.adminPurgeWarn(after, before, only)
                                    runOnUiThread { toastMsg(getString(R.string.final_delivered, d.optInt("delivered"), d.optInt("queued"))) }
                                } else confirm(getString(R.string.final_delete) + "?", danger = true) {
                                    run(build = false) { Api.adminPurge(after, before, false, only); runOnUiThread { toastMsg(getString(R.string.final_saved)) } }
                                }
                            }.setNegativeButton(R.string.cancel, null).show()
                    }
                }
            } catch (_: Exception) { toastMsg(getString(R.string.final_invalid_range)) }
        }
    }

    private fun clock(sec: Int): String {
        val h = sec / 3600
        val m = (sec % 3600) / 60
        return if (h > 0) getString(R.string.admin_hm, num(h), num(m)) else getString(R.string.admin_m, num(m))
    }

    private fun open(p: String) {
        val i = android.content.Intent(this, AdminActivity::class.java)
        i.putExtra("page", p)
        startActivity(i)
    }


    private fun buildUsers() {
        searchBox(R.string.admin_search_users)
        if (users.length() == 0) {
            note(getString(R.string.admin_empty))
            return
        }
        note(getString(R.string.admin_count, num(users.length())))
        val c = card()
        for (i in 0 until users.length()) {
            val u = users.optJSONObject(i) ?: continue
            if (i > 0) divider(c)
            val name = u.optString("name", "")
            val badge = u.optString("badge", "")
            val nameDisplay = if (badge.isNotBlank()) "$name $badge" else name
            val handle = u.optString("username", "")
            val banned = u.optBoolean("banned", false)
            val superA = u.optBoolean("superAdmin", false)
            val marks = StringBuilder()
            if (superA) marks.append(getString(R.string.admin_badge_super))
            if (banned) {
                if (marks.isNotEmpty()) marks.append(" · ")
                marks.append(getString(R.string.admin_badge_banned))
            }
            val sub = StringBuilder()
            if (handle.isNotBlank()) sub.append("@").append(handle)
            if (marks.isNotEmpty()) {
                if (sub.isNotEmpty()) sub.append(" · ")
                sub.append(marks)
            }
            if (u.has("sessions")) {
                if (sub.isNotEmpty()) sub.append(" · ")
                sub.append(getString(R.string.admin_sessions_n, num(u.optInt("sessions"))))
            }
            val seen = if (u.optBoolean("online", false)) getString(R.string.presence_online)
            else ago(u.optLong("lastSeen", 0L))
            row(c, nameDisplay, seen, sub.toString(), danger = banned) { userSheet(u) }
        }
    }

    private fun userSheet(u: JSONObject) {
        val id = u.optString("id", "")
        if (id.isBlank()) return
        val isMe = u.optBoolean("isMe", false) || id == Store.userId
        val banned = u.optBoolean("banned", false)
        val superA = u.optBoolean("superAdmin", false)

        val sheet = Ui.Sheet(this)
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        Ui.surface(wrap, R.drawable.sheet_bg)
        wrap.setPadding(0, (10 * dp).toInt(), 0, (14 * dp).toInt())

        val head = TextView(this)
        val currentBadge = u.optString("badge", "")
        head.text = u.optString("name", "") + (if (currentBadge.isNotBlank()) " $currentBadge" else "")
        head.textSize = 17f
        head.setTypeface(head.typeface, android.graphics.Typeface.BOLD)
        head.setTextColor(ContextCompat.getColor(this, R.color.text))
        head.setPadding((18 * dp).toInt(), (6 * dp).toInt(), (18 * dp).toInt(), (2 * dp).toInt())
        wrap.addView(head)

        val meta = TextView(this)
        val handle = u.optString("username", "")
        meta.text = listOf(
            if (handle.isBlank()) "" else "@$handle",
            getString(R.string.admin_sessions_n, num(u.optInt("sessions"))),
            getString(R.string.admin_chats_n, num(u.optInt("chats")))
        ).filter { it.isNotBlank() }.joinToString(" · ")
        meta.textSize = 12.5f
        meta.setTextColor(ContextCompat.getColor(this, R.color.sub))
        meta.setPadding((18 * dp).toInt(), 0, (18 * dp).toInt(), (10 * dp).toInt())
        wrap.addView(meta)

        fun act(labelRes: Int, danger: Boolean = false, onTap: () -> Unit) {
            val t = TextView(this)
            t.setText(labelRes)
            t.textSize = 15.5f
            t.setTextColor(
                ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text)
            )
            Ui.surface(t, ripple())
            t.setPadding((18 * dp).toInt(), (14 * dp).toInt(), (18 * dp).toInt(), (14 * dp).toInt())
            t.setOnClickListener {
                sheet.dismiss()
                onTap()
            }
            wrap.addView(t)
        }

        act(R.string.admin_edit_user) { askEditUser(u) }
        act(R.string.admin_user_badge) { askBadgeUser(u) }
        if (!isMe) {
            act(if (banned) R.string.admin_unban else R.string.admin_ban, danger = !banned) {
                if (banned) doBan(id, false, "") else askBan(id)
            }
            act(if (superA) R.string.admin_demote else R.string.admin_promote) {
                confirm(
                    getString(
                        if (superA) R.string.admin_demote_q else R.string.admin_promote_q,
                        u.optString("name", "")
                    )
                ) { run { Api.adminPromote(id, !superA); users = Api.adminUsers(query) } }
            }
        }
        act(R.string.admin_kill_sessions) {
            confirm(getString(R.string.admin_kill_sessions_q)) {
                run { Api.adminLogout(id); users = Api.adminUsers(query) }
            }
        }
        if (!isMe && !superA) {
            act(R.string.admin_delete_user, danger = true) {
                confirm(getString(R.string.admin_delete_user_q, u.optString("name", "")), danger = true) {
                    run { Api.adminDelete(id); users = Api.adminUsers(query) }
                }
            }
        }

        sheet.setContentView(wrap)
        sheet.window?.let { w ->
            w.setBackgroundDrawableResource(android.R.color.transparent)
            w.setLayout(
                android.view.WindowManager.LayoutParams.MATCH_PARENT,
                android.view.WindowManager.LayoutParams.WRAP_CONTENT
            )
            w.setGravity(Gravity.BOTTOM)
        }
        sheet.show()
    }

    private fun askBan(id: String, preset: String = "", reload: (suspend () -> Unit)? = null) {
        val reason = field(R.string.admin_ban_reason, preset)
        Ui.AccentBuilder(this)
            .setTitle(R.string.admin_ban)
            .setView(dialogBox(reason))
            .setPositiveButton(R.string.confirm) { _, _ ->
                doBan(id, true, reason.text.toString().trim(), reload)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun doBan(
        id: String,
        banned: Boolean,
        reason: String,
        reload: (suspend () -> Unit)? = null
    ) {
        run {
            Api.adminBan(id, banned, reason)
            if (reload != null) reload() else users = Api.adminUsers(query)
        }
    }

    private fun askEditUser(u: JSONObject) {
        val id = u.optString("id", "")
        val name = field(R.string.admin_field_name, u.optString("name", ""))
        val handle = field(R.string.admin_field_username, u.optString("username", ""))
        val about = field(R.string.admin_field_about, u.optString("bio", u.optString("about", "")))
        val pass = field(R.string.admin_field_pass, "", password = true)
        Ui.AccentBuilder(this)
            .setTitle(R.string.admin_edit_user)
            .setView(dialogBox(name, handle, about, pass))
            .setPositiveButton(R.string.save) { _, _ ->
                run {
                    Api.adminEdit(
                        id,
                        name = name.text.toString().trim(),
                        username = handle.text.toString().trim(),
                        about = about.text.toString(),
                        pass = pass.text.toString().trim()
                    )
                    users = Api.adminUsers(query)
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askBadgeUser(u: JSONObject) {
        val id = u.optString("id", "")
        val name = u.optString("name", "")
        val isEn = Ui.locale(this).language == "en"
        val badges = arrayOf("🤡", "💩", "🗿", "👑", "🦄", "🚀", "🤖", "🍌", "🐸", "🍕", "🎩", "👻", "🏆", "💎", "🍿", "🍄", "🦥", "🦁", "⚡", "🕶️", "🔥", "❤️", "🎪", "🥒")
        val grid = android.widget.GridLayout(this).apply {
            columnCount = 6
            val pad = (12 * dp).toInt()
            setPadding(pad, pad, pad, pad)
        }
        val dialog = Ui.Sheet(this)
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            Ui.surface(this, R.drawable.sheet_bg)
            val pad = (16 * dp).toInt()
            setPadding(pad, pad, pad, pad)
        }
        val title = TextView(this).apply {
            text = (if (isEn) "Select badge for " else "انتخاب نشان برای ") + name
            textSize = 16f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            setPadding(0, 0, 0, (8 * dp).toInt())
        }
        wrap.addView(title)

        val cell = (44 * dp).toInt()
        for (b in badges) {
            val tv = TextView(this).apply {
                textSize = 24f
                gravity = Gravity.CENTER
                val lp = android.widget.GridLayout.LayoutParams().apply {
                    width = cell
                    height = cell
                }
                layoutParams = lp
                Emoji.applyInto(this, b)
                setOnClickListener {
                    dialog.dismiss()
                    run {
                        Api.call("admin/badge", JSONObject().put("userId", id).put("badge", b))
                        users = Api.adminUsers(query)
                    }
                }
            }
            grid.addView(tv)
        }
        wrap.addView(grid)

        val clearBtn = TextView(this).apply {
            text = getString(R.string.admin_user_badge_remove)
            textSize = 14f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.danger))
            gravity = Gravity.CENTER
            setPadding(0, (12 * dp).toInt(), 0, (8 * dp).toInt())
            setOnClickListener {
                dialog.dismiss()
                run {
                    Api.call("admin/badge", JSONObject().put("userId", id).put("badge", ""))
                    users = Api.adminUsers(query)
                }
            }
        }
        wrap.addView(clearBtn)
        dialog.setContentView(wrap)
        dialog.show()
    }


    private fun buildChats() {
        searchBox(R.string.admin_search_chats)
        if (chats.length() == 0) {
            note(getString(R.string.admin_empty))
            return
        }
        note(getString(R.string.admin_count, num(chats.length())))
        val c = card()
        for (i in 0 until chats.length()) {
            val ch = chats.optJSONObject(i) ?: continue
            if (i > 0) divider(c)
            val id = ch.optString("id", "")
            val title = ch.optString("title", "").ifBlank { getString(R.string.admin_untitled) }
            val kind = when (ch.optString("type", "")) {
                "group" -> getString(R.string.admin_kind_group)
                "channel" -> getString(R.string.admin_kind_channel)
                "saved" -> getString(R.string.admin_kind_saved)
                else -> getString(R.string.admin_kind_private)
            }
            val sub = kind + " · " +
                getString(R.string.admin_members_n, num(ch.optInt("members"))) +
                " · " + getString(R.string.admin_msgs_n, num(ch.optInt("lastSeq")))
            row(c, title, "", sub) { chatSheet(id, title, ch) }
        }
    }

    private fun chatSheet(id: String, title: String, ch: JSONObject) {
        val sheet = Ui.Sheet(this)
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        Ui.surface(wrap, R.drawable.sheet_bg)
        wrap.setPadding(0, (10 * dp).toInt(), 0, (14 * dp).toInt())

        val head = TextView(this)
        head.text = title
        head.textSize = 17f
        head.setTypeface(head.typeface, android.graphics.Typeface.BOLD)
        head.setTextColor(ContextCompat.getColor(this, R.color.text))
        head.setPadding((18 * dp).toInt(), (6 * dp).toInt(), (18 * dp).toInt(), (2 * dp).toInt())
        wrap.addView(head)

        val meta = TextView(this)
        meta.text = Presence.faNum(id)
        meta.textSize = 12f
        meta.setTextColor(ContextCompat.getColor(this, R.color.sub))
        meta.setPadding((18 * dp).toInt(), 0, (18 * dp).toInt(), (10 * dp).toInt())
        wrap.addView(meta)

        fun act(labelRes: Int, danger: Boolean = false, onTap: () -> Unit) {
            val t = TextView(this)
            t.setText(labelRes)
            t.textSize = 15.5f
            t.setTextColor(ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text))
            Ui.surface(t, ripple())
            t.setPadding((18 * dp).toInt(), (14 * dp).toInt(), (18 * dp).toInt(), (14 * dp).toInt())
            t.setOnClickListener {
                sheet.dismiss()
                onTap()
            }
            wrap.addView(t)
        }

        act(R.string.admin_open_chat) {
            val i = android.content.Intent(this, ChatActivity::class.java)
            i.putExtra("chatId", id)
            i.putExtra("title", title)
            startActivity(i)
        }
        act(R.string.admin_del_message) { askDeleteMessage(id) }
        if (id != "public") {
            act(R.string.admin_del_chat, danger = true) {
                confirm(getString(R.string.admin_del_chat_q, title), danger = true) {
                    run { Api.adminChatDelete(id); chats = Api.adminChats(query) }
                }
            }
        }

        sheet.setContentView(wrap)
        sheet.window?.let { w ->
            w.setBackgroundDrawableResource(android.R.color.transparent)
            w.setLayout(
                android.view.WindowManager.LayoutParams.MATCH_PARENT,
                android.view.WindowManager.LayoutParams.WRAP_CONTENT
            )
            w.setGravity(Gravity.BOTTOM)
        }
        sheet.show()
    }

    private fun askDeleteMessage(chatId: String) {
        val seq = field(R.string.admin_seq_hint, "")
        seq.inputType = InputType.TYPE_CLASS_NUMBER
        Ui.AccentBuilder(this)
            .setTitle(R.string.admin_del_message)
            .setView(dialogBox(seq))
            .setPositiveButton(R.string.confirm) { _, _ ->
                val n = seq.text.toString().trim().toIntOrNull()
                if (n == null || n <= 0) {
                    Toast.makeText(this, R.string.admin_seq_bad, Toast.LENGTH_SHORT).show()
                } else {
                    run(build = false) { Api.adminMessageDelete(chatId, n) }
                    Toast.makeText(this, R.string.admin_done, Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }


    private fun reasonText(key: String): String = when (key) {
        "spam" -> getString(R.string.admin_reason_spam)
        "violence" -> getString(R.string.admin_reason_violence)
        "porn" -> getString(R.string.admin_reason_porn)
        "child" -> getString(R.string.admin_reason_child)
        "fake" -> getString(R.string.admin_reason_fake)
        "illegal" -> getString(R.string.admin_reason_illegal)
        "other" -> getString(R.string.admin_reason_other)
        else -> if (key.isBlank()) getString(R.string.admin_report_generic) else key
    }

    private fun buildReports() {
        if (reports.length() == 0) {
            note(getString(R.string.admin_no_reports))
            return
        }
        var open = 0
        for (i in 0 until reports.length()) {
            if (!(reports.optJSONObject(i)?.optBoolean("resolved", false) ?: true)) open++
        }
        val total = reports.length()
        filterBar(
            listOf(
                "open" to getString(R.string.admin_filter_open, num(open)),
                "all" to getString(R.string.admin_filter_all, num(total)),
                "done" to getString(R.string.admin_filter_done, num(total - open))
            ),
            repFilter
        ) { key ->
            repFilter = key
            render()
        }

        val rows = ArrayList<JSONObject>()
        for (i in 0 until total) {
            val r = reports.optJSONObject(i) ?: continue
            val done = r.optBoolean("resolved", false)
            if (repFilter == "open" && done) continue
            if (repFilter == "done" && !done) continue
            rows.add(r)
        }
        if (rows.isEmpty()) {
            note(
                getString(
                    if (repFilter == "open") R.string.admin_no_open_reports
                    else R.string.admin_no_reports_cat
                )
            )
            return
        }
        val c = card()
        for ((i, r) in rows.withIndex()) {
            if (i > 0) divider(c)
            val done = r.optBoolean("resolved", false)
            val kind = reasonText(r.optString("reason", ""))
            val sub = listOf(
                getString(R.string.admin_report_author, r.optString("authorName", "?")),
                r.optString("chatTitle", "").ifBlank { r.optString("chatId", "") },
                getString(R.string.admin_report_seq, num(r.optInt("seq"))),
                getString(R.string.admin_report_by, r.optString("byName", "?")),
                ago(r.optLong("at", 0L))
            ).filter { it.isNotBlank() }.joinToString(" · ")
            val body = r.optString("text", "").trim()
            val nte = r.optString("note", "").trim()
            val title = if (body.isNotBlank()) "$kind — $body" else kind
            row(
                c, title,
                getString(if (done) R.string.admin_report_done else R.string.admin_report_open),
                if (nte.isBlank()) sub else getString(R.string.admin_report_note, nte) + " · " + sub,
                danger = !done
            ) { reportSheet(r) }
        }
    }

    private fun reportSheet(r: JSONObject) {
        val id = r.optString("id", "")
        val chatId = r.optString("chatId", "")
        val seq = r.optInt("seq", 0)
        val authorId = r.optString("authorId", "")
        val done = r.optBoolean("resolved", false)
        val reason = reasonText(r.optString("reason", ""))
        val refresh: suspend () -> Unit = { reports = Api.adminReports() }

        val sheet = Ui.Sheet(this)
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        Ui.surface(wrap, R.drawable.sheet_bg)
        wrap.setPadding(0, (10 * dp).toInt(), 0, (14 * dp).toInt())

        val head = TextView(this)
        head.text = reason
        head.textSize = 17f
        head.setTypeface(head.typeface, android.graphics.Typeface.BOLD)
        head.setTextColor(ContextCompat.getColor(this, R.color.text))
        head.setPadding((18 * dp).toInt(), (6 * dp).toInt(), (18 * dp).toInt(), (2 * dp).toInt())
        wrap.addView(head)

        val text = TextView(this)
        text.text = r.optString("text", "").trim()
            .ifBlank { getString(R.string.admin_report_no_text) }
        text.textSize = 14f
        text.maxLines = 6
        text.setTextColor(ContextCompat.getColor(this, R.color.text))
        text.setPadding((18 * dp).toInt(), (2 * dp).toInt(), (18 * dp).toInt(), (4 * dp).toInt())
        wrap.addView(text)

        val meta = TextView(this)
        meta.text = listOf(
            getString(R.string.admin_report_author, r.optString("authorName", "?")),
            getString(R.string.admin_report_by, r.optString("byName", "?")),
            getString(R.string.admin_report_seq, num(seq)),
            ago(r.optLong("at", 0L))
        ).filter { it.isNotBlank() }.joinToString(" · ")
        meta.textSize = 12.5f
        meta.setTextColor(ContextCompat.getColor(this, R.color.sub))
        meta.setPadding((18 * dp).toInt(), 0, (18 * dp).toInt(), (10 * dp).toInt())
        wrap.addView(meta)

        val media = r.optJSONObject("media")
        if (media != null) {
            val mUrl = media.optString("url")
            val mKind = media.optString("kind", "file")
            val isEn = Ui.locale(this).language == "en"

            val mediaCard = android.widget.FrameLayout(this).apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    (200 * dp).toInt()
                ).apply {
                    setMargins((18 * dp).toInt(), (4 * dp).toInt(), (18 * dp).toInt(), (12 * dp).toInt())
                }
                background = GradientDrawable().apply {
                    cornerRadius = 14f * dp
                    setColor(android.graphics.Color.parseColor("#1C1C1E"))
                }
            }

            val img = android.widget.ImageView(this).apply {
                layoutParams = android.widget.FrameLayout.LayoutParams(-1, -1)
                scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                clipToOutline = true
            }
            mediaCard.addView(img)

            val spoilerCover = android.widget.FrameLayout(this).apply {
                layoutParams = android.widget.FrameLayout.LayoutParams(-1, -1)
                background = GradientDrawable().apply {
                    cornerRadius = 14f * dp
                    setColor(android.graphics.Color.parseColor("#E6121214"))
                }
            }

            val coverBox = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                layoutParams = android.widget.FrameLayout.LayoutParams(-2, -2, Gravity.CENTER)
            }

            val eyeIcon = android.widget.ImageView(this).apply {
                layoutParams = LinearLayout.LayoutParams((32 * dp).toInt(), (32 * dp).toInt())
                setImageResource(R.drawable.ic_eye)
                setColorFilter(android.graphics.Color.WHITE)
            }

            val coverLabel = TextView(this).apply {
                this.text = if (isEn) "Reported Media ($mKind)\nTap to safely inspect" else "رسانه گزارش‌شده ($mKind)\nبرای بررسی امن لمس کنید"
                this.setTextColor(android.graphics.Color.WHITE)
                this.textSize = 13.5f
                this.gravity = Gravity.CENTER
                this.setPadding(0, (6 * dp).toInt(), 0, 0)
            }

            coverBox.addView(eyeIcon)
            coverBox.addView(coverLabel)
            spoilerCover.addView(coverBox)
            mediaCard.addView(spoilerCover)

            var isRevealed = false
            mediaCard.setOnClickListener {
                isRevealed = !isRevealed
                if (isRevealed) {
                    spoilerCover.animate().alpha(0f).setDuration(220L).withEndAction { spoilerCover.visibility = View.GONE }.start()
                    if (mUrl.isNotBlank()) {
                        if (mKind == "video") Media.frameInto(img, mUrl, 480)
                        else Media.into(img, mUrl, 720, force = true)
                    }
                } else {
                    spoilerCover.visibility = View.VISIBLE
                    spoilerCover.animate().alpha(1f).setDuration(220L).start()
                }
            }
            wrap.addView(mediaCard)
        }

        fun act(labelRes: Int, danger: Boolean = false, onTap: () -> Unit) {
            val t = TextView(this)
            t.setText(labelRes)
            t.textSize = 15.5f
            t.setTextColor(ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text))
            Ui.surface(t, ripple())
            t.setPadding((18 * dp).toInt(), (14 * dp).toInt(), (18 * dp).toInt(), (14 * dp).toInt())
            t.setOnClickListener {
                sheet.dismiss()
                onTap()
            }
            wrap.addView(t)
        }

        if (!done && id.isNotBlank()) {
            act(R.string.admin_report_resolve) {
                confirm(getString(R.string.admin_report_resolve_q)) {
                    run { Api.adminReportResolve(id); refresh() }
                }
            }
        }
        if (chatId.isNotBlank()) {
            act(R.string.admin_open_chat) {
                val i = android.content.Intent(this, ChatActivity::class.java)
                i.putExtra("chatId", chatId)
                i.putExtra("title", r.optString("chatTitle", ""))
                startActivity(i)
            }
            if (seq > 0) {
                act(R.string.admin_del_message, danger = true) {
                    confirm(getString(R.string.admin_del_message_q), danger = true) {
                        run {
                            Api.adminMessageDelete(chatId, seq)
                            if (!done && id.isNotBlank()) Api.adminReportResolve(id)
                            refresh()
                        }
                    }
                }
            }
        }
        if (authorId.isNotBlank() && authorId != Store.userId) {
            act(R.string.admin_report_ban_author, danger = true) {
                askBan(authorId, reason, refresh)
            }
        }

        sheet.setContentView(wrap)
        sheet.window?.let { w ->
            w.setBackgroundDrawableResource(android.R.color.transparent)
            w.setLayout(
                android.view.WindowManager.LayoutParams.MATCH_PARENT,
                android.view.WindowManager.LayoutParams.WRAP_CONTENT
            )
            w.setGravity(Gravity.BOTTOM)
        }
        sheet.show()
    }


    private fun buildBroadcast() {
        note(getString(R.string.admin_broadcast_note))

        val titleEdit = EditText(this).apply {
            hint = getString(R.string.admin_broadcast_title_hint)
            Ui.surface(this, R.drawable.field_bg)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            setHintTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
            textSize = 15f
            isSingleLine = true
            setPadding((14 * dp).toInt(), (10 * dp).toInt(), (14 * dp).toInt(), (10 * dp).toInt())
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (10 * dp).toInt()
                marginStart = (10 * dp).toInt()
                marginEnd = (10 * dp).toInt()
            }
        }
        box.addView(titleEdit)

        val targetOptions = arrayOf(
            getString(R.string.admin_target_all) to "all",
            getString(R.string.admin_target_week) to "week",
            getString(R.string.admin_target_month) to "month",
            getString(R.string.admin_target_direct) to "direct"
        )
        var selectedTarget = "all"

        val targetBtn = TextView(this).apply {
            text = "${getString(R.string.admin_target_label)}: ${targetOptions[0].first}"
            textSize = 14f
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            Ui.surface(this, R.drawable.field_bg)
            setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (10 * dp).toInt()
                marginStart = (10 * dp).toInt()
                marginEnd = (10 * dp).toInt()
            }
        }
        box.addView(targetBtn)

        val directUserEdit = EditText(this).apply {
            hint = getString(R.string.admin_target_user_hint)
            Ui.surface(this, R.drawable.field_bg)
            setTextColor(ContextCompat.getColor(this@AdminActivity, R.color.text))
            setHintTextColor(ContextCompat.getColor(this@AdminActivity, R.color.sub))
            textSize = 14.5f
            isSingleLine = true
            visibility = View.GONE
            setPadding((14 * dp).toInt(), (10 * dp).toInt(), (14 * dp).toInt(), (10 * dp).toInt())
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (8 * dp).toInt()
                marginStart = (10 * dp).toInt()
                marginEnd = (10 * dp).toInt()
            }
        }
        box.addView(directUserEdit)

        targetBtn.setOnClickListener {
            val labels = targetOptions.map { it.first }.toTypedArray()
            androidx.appcompat.app.AlertDialog.Builder(this)
                .setTitle(R.string.admin_target_label)
                .setItems(labels) { _, which ->
                    selectedTarget = targetOptions[which].second
                    targetBtn.text = "${getString(R.string.admin_target_label)}: ${targetOptions[which].first}"
                    directUserEdit.visibility = if (selectedTarget == "direct") View.VISIBLE else View.GONE
                }
                .show()
        }

        val e = EditText(this)
        e.hint = getString(R.string.admin_broadcast_hint)
        Ui.surface(e, R.drawable.field_bg)
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        e.textSize = 15f
        e.gravity = Gravity.TOP or Gravity.START
        e.minLines = 4
        e.maxLines = 10
        e.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        e.setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (10 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        e.layoutParams = lp
        box.addView(e)

        val btn = TextView(this)
        btn.setText(R.string.admin_broadcast_send)
        btn.gravity = Gravity.CENTER
        btn.textSize = 15.5f
        btn.setTypeface(btn.typeface, android.graphics.Typeface.BOLD)
        btn.setTextColor(ContextCompat.getColor(this, R.color.on_accent))
        Ui.surface(btn, R.drawable.btn_accent)
        Ui.tintBg(btn, Ui.accent(this))
        val blp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            (48 * dp).toInt()
        )
        blp.topMargin = (14 * dp).toInt()
        blp.marginStart = (10 * dp).toInt()
        blp.marginEnd = (10 * dp).toInt()
        btn.layoutParams = blp
        Ui.press(btn)
        btn.setOnClickListener {
            val text = e.text.toString().trim()
            if (text.isEmpty()) {
                Ui.shake(e)
                return@setOnClickListener
            }
            val title = titleEdit.text.toString().trim().ifBlank { null }
            val directUid = directUserEdit.text.toString().trim().removePrefix("@").ifBlank { null }
            if (selectedTarget == "direct" && directUid == null) {
                Ui.shake(directUserEdit)
                return@setOnClickListener
            }
            confirm(getString(R.string.admin_broadcast_q)) {
                hideKeyboard(e)
                run(build = false) { Api.adminBroadcast(text, title, selectedTarget, directUid) }
                e.setText("")
                titleEdit.setText("")
                directUserEdit.setText("")
                Toast.makeText(this, R.string.admin_broadcast_sent, Toast.LENGTH_SHORT).show()
            }
        }
        box.addView(btn)
    }
}
