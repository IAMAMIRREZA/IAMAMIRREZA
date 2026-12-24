package ir.local.messenger

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.text.InputType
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
import java.util.Calendar

/**
 * PHASE 10 - privacy and security, mirroring settings6.js on the web:
 * password, two step code, recovery phrase, active sessions, blocked users.
 * Rows are built in code so one light layout serves every page.
 */
class PrivacyActivity : AppCompatActivity() {

    private lateinit var box: LinearLayout
    private var page = "privacy"

    private var twoStepOn = false
    private var hideLastSeen = Store.hideLastSeen
    private var hasPhrase = false
    private var phraseSaved = false
    private var loginCount = 0

    private val dp: Float get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)

        box = findViewById(R.id.pf_box)
        page = intent.getStringExtra("page") ?: "privacy"

        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }
        findViewById<TextView>(R.id.pf_title).setText(
            when (page) {
                "sessions" -> R.string.sec_sessions
                "blocked" -> R.string.sec_blocked
                "applock" -> R.string.applock_title
                "rules" -> R.string.privacy_rules_title
                else -> R.string.sec_privacy
            }
        )

        when (page) {
            "sessions" -> loadSessions()
            "blocked" -> loadBlocked()
            "applock" -> buildAppLock()
            "rules" -> buildPrivacyRules()
            "phone" -> { buildPrivacy(); loadState(); box.post { askPhone() } }
            else -> { buildPrivacy(); loadState() }
        }
    }

    // ---------------- building blocks (same house style as PrefsActivity) ----------------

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
        r.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        r.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        Ui.surface(r, outValue())

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        val t = TextView(this)
        t.text = title
        t.textSize = 15.5f
        t.setTextColor(
            ContextCompat.getColor(this, if (danger) R.color.danger else R.color.text)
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
            r.addView(v)
        }
        if (onClick != null) r.setOnClickListener { onClick() } else r.isClickable = false
        parent.addView(r)
    }

    private fun toast(res: Int) = Toast.makeText(this, getString(res), Toast.LENGTH_SHORT).show()
    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun passwordField(hintRes: Int): EditText {
        val e = EditText(this)
        e.hint = getString(hintRes)
        e.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        e.textSize = 15f
        return e
    }

    private fun dialogBox(vararg views: View): LinearLayout {
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        wrap.layoutDirection = View.LAYOUT_DIRECTION_RTL
        wrap.setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), 0)
        for (v in views) wrap.addView(v)
        return wrap
    }

    private fun whenText(ms: Long): String {
        if (ms <= 0L) return ""
        val c = Calendar.getInstance()
        c.timeInMillis = ms
        fun two(n: Int) = if (n < 10) "0" + n else n.toString()
        return Presence.faNum(
            c.get(Calendar.YEAR).toString() + "/" + two(c.get(Calendar.MONTH) + 1) + "/" +
                two(c.get(Calendar.DAY_OF_MONTH)) + " " +
                two(c.get(Calendar.HOUR_OF_DAY)) + ":" + two(c.get(Calendar.MINUTE))
        )
    }

    // ---------------- main privacy page ----------------

    private fun buildPrivacy() {
        box.removeAllViews()

        header(R.string.sec_security)
        val c1 = card()
        row(c1, getString(R.string.pw_change), "", getString(R.string.pw_rule)) { askChangePassword() }
        divider(c1)
        row(
            c1,
            getString(R.string.twostep_label),
            if (twoStepOn) getString(R.string.twostep_on) else getString(R.string.twostep_off),
            getString(R.string.twostep_sub)
        ) { if (twoStepOn) askDisableTwoStep() else askEnableTwoStep() }
        divider(c1)
        row(
            c1,
            getString(R.string.recovery_label),
            if (!hasPhrase) getString(R.string.recovery_none)
            else if (phraseSaved) getString(R.string.recovery_saved) else getString(R.string.recovery_not_saved),
            getString(R.string.recovery_sub)
        ) { startActivity(Intent(this, RecoveryActivity::class.java)) }
        divider(c1)
        row(
            c1,
            getString(R.string.applock_title),
            if (!Store.lockOn) getString(R.string.applock_off)
            else if (Store.lockBio && AppLock.bioAvailable(this)) getString(R.string.applock_on_bio)
            else getString(R.string.applock_on_pin),
            getString(R.string.applock_row_sub)
        ) { open("applock") }
        divider(c1)
        row(
            c1,
            getString(R.string.privacy_rules_title),
            "",
            getString(R.string.privacy_rules_sub)
        ) { open("rules") }
        divider(c1)
        val isEn = Ui.locale(this).language == "en"
        val cfCount = Store.closeFriends.size
        row(
            c1,
            if (isEn) "Close Friends" else "دوستان نزدیک",
            if (cfCount > 0) Presence.faNum(cfCount.toString()) + " " + (if (isEn) "contacts" else "مخاطب") else (if (isEn) "None" else "بدون مخاطب"),
            if (isEn) "Who can see your Close Friends stories" else "افرادی که استوری‌های مخصوص شما را می‌بینند"
        ) {
            CloseFriendsManager.show(this) {
                buildPrivacy()
                loadState()
            }
        }

        val c15 = card()
        row(
            c15,
            getString(R.string.lastseen_label),
            if (hideLastSeen) getString(R.string.twostep_off) else getString(R.string.twostep_on),
            getString(R.string.lastseen_sub)
        ) { toggleLastSeen() }
        divider(c15)
        row(
            c15,
            getString(R.string.phone_number),
            if (Store.phone.isBlank()) getString(R.string.phone_add) else Presence.faNum(Store.phone),
            getString(R.string.phone_optional_note)
        ) { askPhone() }
        divider(c15)
        row(
            c15,
            getString(R.string.phone_discoverable),
            if (Store.phoneDiscoverable) getString(R.string.twostep_on) else getString(R.string.twostep_off),
            getString(R.string.phone_discoverable_sub)
        ) { togglePhoneDiscoverable() }

        header(R.string.devices_row_label)
        val c2 = card()
        row(c2, getString(R.string.sec_sessions), "", null) { open("sessions") }
        divider(c2)
        row(c2, getString(R.string.sec_blocked), "", null) { open("blocked") }

        if (loginCount > 0) {
            note(getString(R.string.login_history) + ": " + Presence.faNum(loginCount.toString()))
        }

        val c3 = card()
        row(c3, getString(R.string.logout_all), "", null, danger = true) { askLogoutAll() }
    }

    private fun buildPrivacyRules() {
        box.removeAllViews()
        header(R.string.privacy_rules_title)
        val c = card()

        data class Topic(val key: String, val titleRes: Int, val subRes: Int)
        val topics = listOf(
            Topic("lastSeen", R.string.privacy_last_seen, R.string.privacy_last_seen_sub),
            Topic("seeStories", R.string.privacy_see_stories, R.string.privacy_see_stories_sub),
            Topic("callsFrom", R.string.privacy_calls_from, R.string.privacy_calls_from_sub),
            Topic("voiceMessages", R.string.privacy_voice_messages, R.string.privacy_voice_messages_sub),
            Topic("groupAdd", R.string.privacy_group_add, R.string.privacy_group_add_sub),
            Topic("forwardLink", R.string.privacy_forward_link, R.string.privacy_forward_link_sub),
            Topic("seePhoto", R.string.privacy_see_photo, R.string.privacy_see_photo_sub),
            Topic("seePhone", R.string.privacy_see_phone, R.string.privacy_see_phone_sub),
            Topic("seeBio", R.string.privacy_see_bio, R.string.privacy_see_bio_sub)
        )

        val choices = listOf(
            "everyone" to getString(R.string.privacy_choice_everyone),
            "contacts" to getString(R.string.privacy_choice_contacts),
            "close_friends" to getString(R.string.privacy_choice_close_friends),
            "nobody" to getString(R.string.privacy_choice_nobody)
        )

        fun labelFor(v: String) = choices.firstOrNull { it.first == v }?.second ?: choices[0].second

        val views = HashMap<String, Pair<TextView, Topic>>()

        topics.forEachIndexed { i, t ->
            if (i > 0) divider(c)
            val defaultVal = if (t.key == "seePhone") "contacts" else "everyone"
            row(c, getString(t.titleRes), labelFor(defaultVal), getString(t.subRes)) {
                val current = views[t.key]?.first?.text?.toString() ?: labelFor(defaultVal)
                val checkIdx = choices.indexOfFirst { it.second == current }.coerceAtLeast(0)
                AlertDialog.Builder(this, R.style.AppDialog)
                    .setTitle(t.titleRes)
                    .setSingleChoiceItems(choices.map { it.second }.toTypedArray(), checkIdx) { dlg, which ->
                        dlg.dismiss()
                        val pick = choices[which]
                        views[t.key]?.first?.text = pick.second
                        lifecycleScope.launch(Dispatchers.IO) {
                            try {
                                Api.setPrivacyRule(t.key, pick.first)
                            } catch (_: Exception) {}
                        }
                    }
                    .setNeutralButton(R.string.privacy_exceptions_title) { _, _ ->
                        showExceptionsDialog(t.key, t.titleRes)
                    }
                    .setNegativeButton(android.R.string.cancel, null)
                    .show()
            }
            val rowView = c.getChildAt(c.childCount - 1) as? LinearLayout
            val valView = rowView?.getChildAt(rowView.childCount - 1) as? TextView
            if (valView != null) views[t.key] = Pair(valView, t)
        }

        note(getString(R.string.privacy_note))

        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val pObj = Api.getPrivacy()
                val privMap = pObj.optJSONObject("privacy")
                withContext(Dispatchers.Main) {
                    views.forEach { (key, pair) ->
                        val fromRoot = pObj.optString(key, "")
                        val fromNested = privMap?.optString(key, "") ?: ""
                        val fallback = if (key == "seePhone") "contacts" else "everyone"
                        val v = when {
                            fromRoot.isNotBlank() -> fromRoot
                            fromNested.isNotBlank() -> fromNested
                            else -> fallback
                        }
                        pair.first.text = labelFor(v)
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun showExceptionsDialog(topicKey: String, titleRes: Int) {
        val exKey = topicKey + "Except"
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val p = Api.getPrivacy()
                val list = p.optJSONArray(exKey) ?: p.optJSONObject("privacy")?.optJSONArray(exKey) ?: JSONArray()
                val currentUsers = mutableListOf<String>()
                for (j in 0 until list.length()) currentUsers.add(list.optString(j))

                data class Candidate(val id: String, val name: String, val username: String, val avatar: String)
                val candidates = ArrayList<Candidate>()
                val cached = Cache.loadChats(this@PrivacyActivity)
                if (cached != null) {
                    for (k in 0 until cached.length()) {
                        val c = cached.optJSONObject(k) ?: continue
                        if (c.optString("type") == "private") {
                            val peer = c.optJSONObject("peer")
                            val u = peer?.optString("username", "") ?: c.optString("username", "")
                            val nm = c.optString("title", peer?.optString("name", ""))
                            val id = peer?.optString("id", "") ?: c.optString("id", "")
                            if (u.isNotBlank() && candidates.none { it.username.equals(u, true) }) {
                                candidates.add(Candidate(id, nm, u, c.optString("avatar", "")))
                            }
                        }
                    }
                }
                try {
                    val cr = Api.contacts()
                    for (k in 0 until cr.length()) {
                        val o = cr.optJSONObject(k) ?: continue
                        val u = o.optString("username", "")
                        val nm = o.optString("name", "")
                        val id = o.optString("id", "")
                        if (u.isNotBlank() && candidates.none { it.username.equals(u, true) }) {
                            candidates.add(Candidate(id, nm, u, o.optString("avatar", "")))
                        }
                    }
                } catch (_: Exception) {}

                withContext(Dispatchers.Main) {
                    val dialog = android.app.Dialog(this@PrivacyActivity, R.style.AppDialog)
                    val d = resources.displayMetrics.density
                    fun px(v: Float) = (v * d).toInt()

                    val root = LinearLayout(this@PrivacyActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        setBackgroundResource(R.drawable.card_bg)
                        setPadding(px(16f), px(14f), px(16f), px(16f))
                    }

                    val head = LinearLayout(this@PrivacyActivity).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER_VERTICAL
                        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = px(10f) }
                    }
                    val titleTv = TextView(this@PrivacyActivity).apply {
                        text = getString(R.string.privacy_exceptions_title) + " (" + getString(titleRes) + ")"
                        setTextColor(Ui.accent(this@PrivacyActivity))
                        textSize = 15f
                        typeface = android.graphics.Typeface.DEFAULT_BOLD
                        layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                    }
                    val closeBtn = TextView(this@PrivacyActivity).apply {
                        text = "✕"
                        textSize = 18f
                        setTextColor(Accent.col(this@PrivacyActivity, R.color.sub))
                        setPadding(px(8f), px(4f), px(8f), px(4f))
                        setOnClickListener { dialog.dismiss() }
                    }
                    head.addView(titleTv)
                    head.addView(closeBtn)
                    root.addView(head)

                    val inputWrap = LinearLayout(this@PrivacyActivity).apply {
                        orientation = LinearLayout.HORIZONTAL
                        gravity = Gravity.CENTER_VERTICAL
                        background = android.graphics.drawable.GradientDrawable().apply {
                            setColor(Accent.col(this@PrivacyActivity, R.color.panel2))
                            cornerRadius = 14f * d
                        }
                        layoutParams = LinearLayout.LayoutParams(-1, px(42f)).apply { bottomMargin = px(10f) }
                        setPadding(px(10f), 0, px(10f), 0)
                    }
                    val input = EditText(this@PrivacyActivity).apply {
                        hint = getString(R.string.privacy_add_user_hint)
                        background = null
                        textSize = 14f
                        setTextColor(Accent.col(this@PrivacyActivity, R.color.text))
                        setHintTextColor(Accent.col(this@PrivacyActivity, R.color.sub))
                        layoutParams = LinearLayout.LayoutParams(0, -1, 1f)
                        setSingleLine(true)
                    }
                    val addBtn = TextView(this@PrivacyActivity).apply {
                        text = "+"
                        textSize = 22f
                        setTextColor(Ui.accent(this@PrivacyActivity))
                        setPadding(px(8f), 0, px(4f), 0)
                    }
                    inputWrap.addView(input)
                    inputWrap.addView(addBtn)
                    root.addView(inputWrap)

                    val scroll = android.widget.ScrollView(this@PrivacyActivity).apply {
                        layoutParams = LinearLayout.LayoutParams(-1, 0, 1f)
                    }
                    val listContainer = LinearLayout(this@PrivacyActivity).apply {
                        orientation = LinearLayout.VERTICAL
                    }
                    scroll.addView(listContainer)
                    root.addView(scroll)

                    fun saveAndSync() {
                        lifecycleScope.launch(Dispatchers.IO) {
                            try { Api.setPrivacyExcept(topicKey, currentUsers) } catch (_: Exception) {}
                        }
                    }

                    fun renderList() {
                        listContainer.removeAllViews()
                        val q = input.text.toString().trim().lowercase()

                        for (u in ArrayList(currentUsers)) {
                            if (candidates.none { it.username.equals(u, true) }) {
                                if (q.isNotEmpty() && !u.lowercase().contains(q)) continue
                                val row = LinearLayout(this@PrivacyActivity).apply {
                                    orientation = LinearLayout.HORIZONTAL
                                    gravity = Gravity.CENTER_VERTICAL
                                    setPadding(px(6f), px(8f), px(6f), px(8f))
                                    layoutParams = LinearLayout.LayoutParams(-1, -2)
                                }
                                val tv = TextView(this@PrivacyActivity).apply {
                                    text = "@$u"
                                    textSize = 14f
                                    setTextColor(Accent.col(this@PrivacyActivity, R.color.text))
                                    layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                                }
                                val cb = android.widget.CheckBox(this@PrivacyActivity).apply {
                                    isChecked = true
                                    setOnCheckedChangeListener { _, checked ->
                                        if (!checked) {
                                            currentUsers.remove(u)
                                            saveAndSync()
                                            renderList()
                                        }
                                    }
                                }
                                row.addView(tv)
                                row.addView(cb)
                                listContainer.addView(row)
                            }
                        }

                        val filtered = if (q.isEmpty()) candidates else candidates.filter {
                            it.name.lowercase().contains(q) || it.username.lowercase().contains(q)
                        }

                        for (cand in filtered) {
                            val row = LinearLayout(this@PrivacyActivity).apply {
                                orientation = LinearLayout.HORIZONTAL
                                gravity = Gravity.CENTER_VERTICAL
                                setPadding(px(6f), px(8f), px(6f), px(8f))
                                layoutParams = LinearLayout.LayoutParams(-1, -2)
                            }
                            val av = TextView(this@PrivacyActivity).apply {
                                layoutParams = LinearLayout.LayoutParams(px(38f), px(38f)).apply { marginEnd = px(10f) }
                                text = cand.name.take(1).ifBlank { "?" }
                                textSize = 14f
                                setTextColor(android.graphics.Color.WHITE)
                                gravity = Gravity.CENTER
                                background = ContextCompat.getDrawable(this@PrivacyActivity, R.drawable.avatar_bg)
                            }
                            Ui.avatarPaint(av, cand.id)
                            Media.avatarInto(av, cand.avatar, cand.name.take(1))

                            val info = LinearLayout(this@PrivacyActivity).apply {
                                orientation = LinearLayout.VERTICAL
                                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                            }
                            val nm = TextView(this@PrivacyActivity).apply {
                                text = cand.name
                                textSize = 14f
                                setTextColor(Accent.col(this@PrivacyActivity, R.color.text))
                                typeface = android.graphics.Typeface.DEFAULT_BOLD
                            }
                            val un = TextView(this@PrivacyActivity).apply {
                                text = "@" + cand.username
                                textSize = 12f
                                setTextColor(Accent.col(this@PrivacyActivity, R.color.sub))
                            }
                            info.addView(nm)
                            info.addView(un)

                            val isSel = currentUsers.any { it.equals(cand.username, true) }
                            val cb = android.widget.CheckBox(this@PrivacyActivity).apply {
                                isChecked = isSel
                                setOnCheckedChangeListener { _, checked ->
                                    if (checked) {
                                        if (!currentUsers.any { it.equals(cand.username, true) }) {
                                            currentUsers.add(cand.username)
                                        }
                                    } else {
                                        currentUsers.removeAll { it.equals(cand.username, true) }
                                    }
                                    saveAndSync()
                                }
                            }
                            row.setOnClickListener { cb.toggle() }
                            row.addView(av)
                            row.addView(info)
                            row.addView(cb)
                            listContainer.addView(row)
                        }
                    }

                    renderList()

                    input.addTextChangedListener(object : android.text.TextWatcher {
                        override fun afterTextChanged(s: android.text.Editable?) { renderList() }
                        override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                        override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                    })

                    addBtn.setOnClickListener {
                        val custom = input.text.toString().trim().removePrefix("@")
                        if (custom.isNotBlank() && !currentUsers.any { it.equals(custom, true) }) {
                            currentUsers.add(custom)
                            saveAndSync()
                            input.setText("")
                            renderList()
                            Toast.makeText(this@PrivacyActivity, R.string.privacy_user_added, Toast.LENGTH_SHORT).show()
                        }
                    }

                    dialog.setContentView(root)
                    dialog.window?.let { win ->
                        win.setBackgroundDrawableResource(android.R.color.transparent)
                        val maxH = (resources.displayMetrics.heightPixels * 0.68f).toInt()
                        win.setLayout(android.view.WindowManager.LayoutParams.MATCH_PARENT, maxH)
                        win.setGravity(Gravity.BOTTOM)
                    }
                    dialog.show()
                }
            } catch (_: Exception) {}
        }
    }


    private fun buildAppLock() {
        box.removeAllViews()
        val on = Store.lockOn
        val bioOk = AppLock.bioAvailable(this)

        header(R.string.applock_title)
        val c0 = card()
        val isPattern = Store.lockType == "pattern"
        row(
            c0,
            getString(if (on) R.string.applock_hero_on else R.string.applock_hero_off),
            getString(if (on) R.string.applock_on else R.string.applock_off),
            getString(
                if (!on) R.string.applock_hero_sub_off
                else if (Store.lockBio && bioOk) R.string.applock_hero_sub_on
                else R.string.applock_hero_sub_pin
            )
        ) { if (on) lockOff() else startTurnOnLock() }

        if (!on) {
            note(getString(R.string.applock_off_note))
            note(getString(R.string.applock_note))
            return
        }

        header(R.string.applock_ways)
        val c1 = card()
        row(
            c1,
            if (isPattern) getString(R.string.applock_pattern_change) else getString(R.string.applock_change_pin),
            if (isPattern) getString(R.string.applock_type_pattern) else if (Store.lockLen in 4..8) Presence.faNum(Store.lockLen.toString()) else "",
            if (isPattern) getString(R.string.applock_pattern_change_sub) else getString(R.string.applock_pin_hint)
        ) { if (isPattern) askLockPattern(false) else askLockPin(R.string.applock_new_pin, false) }
        divider(c1)
        row(
            c1,
            getString(R.string.applock_type_title),
            if (isPattern) getString(R.string.applock_type_pattern) else getString(R.string.applock_type_pin),
            getString(R.string.applock_type_sub)
        ) { pickLockType() }
        divider(c1)
        row(
            c1,
            getString(R.string.applock_bio_row),
            if (!bioOk) "" else getString(
                if (Store.lockBio) R.string.twostep_on else R.string.twostep_off
            ),
            getString(if (bioOk) R.string.applock_bio_sub_ok else R.string.applock_bio_sub_none)
        ) { if (!bioOk) toast(R.string.applock_bio_sub_none) else toggleLockBio() }

        header(R.string.duress_title)
        val cd = card()
        row(cd, getString(R.string.duress_title), getString(if (Store.duressHash.isBlank()) R.string.duress_off else R.string.duress_on), getString(if (isPattern) R.string.duress_pattern_unavailable else R.string.duress_description)) {
            if (isPattern) toast(R.string.duress_pattern_unavailable) else askDuress()
        }

        header(R.string.sec_applock_scope_when)
        val c2 = card()
        row(
            c2,
            getString(R.string.applock_scope_title),
            if (Store.lockIsDeviceOnly) getString(R.string.applock_scope_device) else getString(R.string.applock_scope_account),
            if (Store.lockIsDeviceOnly) getString(R.string.applock_scope_device_sub) else getString(R.string.applock_scope_account_sub)
        ) { pickLockScope() }
        divider(c2)
        row(c2, getString(R.string.applock_auto), AppLock.afterLabel(this, Store.lockAfter), null) {
            pickLockAfter()
        }
        divider(c2)
        row(c2, getString(R.string.applock_now), "", null) {
            AppLock.unlocked = false
            Store.lockLeftAt = 0L
            startActivity(Intent(this, AppLockActivity::class.java))
        }

        note(getString(R.string.applock_note))
    }

    private fun askDuress() {
        val current = pinField(R.string.duress_current)
        val one = pinField(R.string.duress_new)
        val two = pinField(R.string.duress_repeat)
        val all = android.widget.CheckBox(this).apply { setText(R.string.duress_all); isChecked = Store.duressAll }
        val dialog = Ui.AccentBuilder(this)
            .setTitle(R.string.duress_title)
            .setMessage(R.string.duress_warning)
            .setView(dialogBox(current, one, two, all))
            .setPositiveButton(R.string.save, null)
            .setNeutralButton(R.string.duress_disable, null)
            .setNegativeButton(R.string.cancel, null)
            .show()
        fun currentValid(): Boolean = AppLock.verify(current.text.toString())
        dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            if (!currentValid()) { toast(R.string.applock_wrong); return@setOnClickListener }
            Store.clearDuress(); dialog.dismiss(); buildAppLock()
        }
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val pin = one.text.toString()
            if (!currentValid()) { toast(R.string.applock_wrong); return@setOnClickListener }
            if (pin.length != current.text.length || pin.length !in 4..8 || pin == current.text.toString() || pin != two.text.toString()) { toast(R.string.duress_invalid); return@setOnClickListener }
            val salt = AppLock.randHex(16)
            Store.setDuress(salt, AppLock.hashOf(salt, pin), all.isChecked)
            dialog.dismiss(); buildAppLock()
        }
    }

    private fun startTurnOnLock() {
        val options = arrayOf(getString(R.string.applock_type_pin), getString(R.string.applock_type_pattern))
        Ui.AccentBuilder(this)
            .setTitle(R.string.applock_type_title)
            .setItems(options) { _, which ->
                if (which == 0) askLockPin(R.string.applock_set_pin, true)
                else askLockPattern(true)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun pickLockType() {
        val options = arrayOf(getString(R.string.applock_type_pin), getString(R.string.applock_type_pattern))
        val current = if (Store.lockType == "pattern") 1 else 0
        Ui.AccentBuilder(this)
            .setTitle(R.string.applock_type_title)
            .setSingleChoiceItems(options, current) { d, which ->
                d.dismiss()
                if (which == 0) askLockPin(R.string.applock_new_pin, false)
                else askLockPattern(false)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun pickLockScope() {
        val options = arrayOf(
            getString(R.string.applock_scope_device),
            getString(R.string.applock_scope_account)
        )
        val current = if (Store.lockIsDeviceOnly) 0 else 1
        Ui.AccentBuilder(this)
            .setTitle(R.string.applock_scope_title)
            .setSingleChoiceItems(options, current) { d, which ->
                d.dismiss()
                if (which == 0) {
                    Store.lockScope = "device"
                    lifecycleScope.launch {
                        try { withContext(Dispatchers.IO) { Api.clearAppLock() } } catch (_: Exception) {}
                    }
                    toast(getString(R.string.applock_scope_device_toast))
                } else {
                    Store.lockScope = "account"
                    pushLock()
                    toast(getString(R.string.applock_scope_account_toast))
                }
                buildAppLock()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askLockPattern(turningOn: Boolean) {
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(px(16f), px(12f), px(16f), px(16f))
        }

        val prompt = TextView(this).apply {
            text = getString(R.string.applock_pattern_draw)
            textSize = 15f
            setTextColor(Accent.col(this@PrivacyActivity, R.color.text))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, px(12f))
        }
        wrap.addView(prompt)

        val patternView = PatternLockView(this)
        wrap.addView(patternView, LinearLayout.LayoutParams(px(280f), px(280f)))

        var firstPattern: String? = null
        var dlg: AlertDialog? = null

        patternView.onPatternListener = { pattern ->
            if (pattern.length < 4) {
                prompt.text = getString(R.string.applock_pattern_short)
                prompt.setTextColor(android.graphics.Color.parseColor("#E53935"))
                patternView.showError()
            } else if (firstPattern == null) {
                firstPattern = pattern
                patternView.showSuccess()
                prompt.text = getString(R.string.applock_pattern_confirm)
                prompt.setTextColor(Accent.col(this@PrivacyActivity, R.color.accent))
            } else {
                if (firstPattern == pattern) {
                    patternView.showSuccess()
                    AppLock.enable(pattern)
                    Store.lockType = "pattern"
                    if (turningOn) Store.lockBio = AppLock.bioAvailable(this@PrivacyActivity)
                    pushLock()
                    toast(if (turningOn) R.string.applock_turned_on else R.string.applock_pin_changed)
                    dlg?.dismiss()
                    buildAppLock()
                } else {
                    patternView.showError()
                    prompt.text = getString(R.string.applock_pattern_mismatch)
                    prompt.setTextColor(android.graphics.Color.parseColor("#E53935"))
                    firstPattern = null
                }
            }
        }

        dlg = Ui.AccentBuilder(this)
            .setTitle(if (turningOn) getString(R.string.applock_pattern_set) else getString(R.string.applock_pattern_change))
            .setView(wrap)
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askLockPin(titleRes: Int, turningOn: Boolean) {
        val one = pinField(R.string.applock_pin_hint)
        val two = pinField(R.string.applock_pin_repeat)
        Ui.AccentBuilder(this)
            .setTitle(titleRes)
            .setView(dialogBox(one, two))
            .setPositiveButton(R.string.save) { _, _ ->
                val a = one.text.toString().filter { it in '0'..'9' }
                val b = two.text.toString().filter { it in '0'..'9' }
                if (a.length < 4) { toast(R.string.applock_pin_short); return@setPositiveButton }
                if (a != b) { toast(R.string.applock_pin_mismatch); return@setPositiveButton }
                AppLock.enable(a)
                Store.lockType = "pin"
                if (turningOn) Store.lockBio = AppLock.bioAvailable(this)
                pushLock()
                toast(if (turningOn) R.string.applock_turned_on else R.string.applock_pin_changed)
                buildAppLock()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun pinField(hintRes: Int): EditText {
        val e = EditText(this)
        e.hint = getString(hintRes)
        e.inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        e.filters = arrayOf(android.text.InputFilter.LengthFilter(8))
        e.setTextColor(ContextCompat.getColor(this, R.color.text))
        e.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        e.textSize = 15f
        return e
    }

    private fun lockOff() {
        AppLock.disable()
        lifecycleScope.launch {
            try { withContext(Dispatchers.IO) { Api.clearAppLock() } } catch (e: Exception) {}
        }
        toast(R.string.applock_turned_off)
        buildAppLock()
    }

    private fun toggleLockBio() {
        Store.lockBio = !Store.lockBio
        pushLock()
        toast(if (Store.lockBio) R.string.applock_bio_on else R.string.applock_bio_off)
        buildAppLock()
    }

    private fun pickLockAfter() {
        val labels = AppLock.AFTERS.map { AppLock.afterLabel(this, it) }.toTypedArray()
        val cur = AppLock.AFTERS.indexOf(Store.lockAfter).coerceAtLeast(0)
        Ui.AccentBuilder(this)
            .setTitle(R.string.applock_auto)
            .setSingleChoiceItems(labels, cur) { d, which ->
                Store.lockAfter = AppLock.AFTERS[which]
                pushLock()
                d.dismiss()
                buildAppLock()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun pushLock() {
        if (Store.lockIsDeviceOnly) return
        val salt = Store.lockSalt
        val hash = Store.lockHash
        val after = Store.lockAfter
        val bio = Store.lockBio
        if (salt.isBlank() || hash.isBlank()) return
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setAppLock(salt, hash, after, bio) }
            } catch (e: Exception) {
            }
        }
    }

    private fun askPhone() {
        val d = resources.displayMetrics.density
        val wrap = android.widget.LinearLayout(this)
        wrap.orientation = android.widget.LinearLayout.VERTICAL
        val pad = (18 * d).toInt()
        wrap.setPadding(pad, (8 * d).toInt(), pad, 0)

        val spin = android.widget.Spinner(this)
        val names = Phone.LIST.map { it.label() + "  +" + it.dial }
        val ad = android.widget.ArrayAdapter(this, android.R.layout.simple_spinner_item, names)
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        spin.adapter = ad
        val startIso = Store.phoneCountry.ifBlank { Phone.guess().iso }
        spin.setSelection(Phone.LIST.indexOfFirst { it.iso == startIso }.coerceAtLeast(0))
        wrap.addView(spin)

        val inp = android.widget.EditText(this)
        inp.hint = getString(R.string.phone_number)
        inp.inputType = android.text.InputType.TYPE_CLASS_PHONE
        inp.setSingleLine(true)
        val cur = Store.phone
        if (cur.isNotBlank()) {
            val c0 = Phone.byIso(Store.phoneCountry)
            inp.setText(if (c0 != null && cur.startsWith("+" + c0.dial)) cur.substring(1 + c0.dial.length) else cur)
        }
        val lp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (10 * d).toInt()
        inp.layoutParams = lp
        wrap.addView(inp)

        val note = TextView(this)
        note.text = getString(R.string.phone_optional_note)
        note.textSize = 11.5f
        note.setTextColor(ContextCompat.getColor(this, R.color.sub))
        note.setPadding(0, (10 * d).toInt(), 0, 0)
        wrap.addView(note)

        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.phone_number)
            .setView(wrap)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.phone_save) { _, _ ->
                val country = Phone.LIST.getOrNull(spin.selectedItemPosition) ?: Phone.LIST[0]
                val r = Phone.read(country, inp.text.toString())
                if (!r.ok) { toast(Phone.errorText(this, r)); return@setPositiveButton }
                savePhone(if (r.empty) "" else r.e164, if (r.empty) "" else r.iso)
            }
            .show()
    }

    private fun savePhone(e164: String, iso: String) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setPhone(e164, iso) }
                Store.phone = e164
                Store.phoneCountry = iso
                toast(getString(if (e164.isBlank()) R.string.phone_removed else R.string.phone_saved))
                buildPrivacy()
            } catch (e: Exception) {
                toast(e.message ?: "")
            }
        }
    }

    private fun togglePhoneDiscoverable() {
        val next = !Store.phoneDiscoverable
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setPhoneDiscoverable(next) }
                Store.phoneDiscoverable = next
                buildPrivacy()
            } catch (e: Exception) {
                toast(e.message ?: "")
            }
        }
    }

    private fun toggleLastSeen() {
        val next = !hideLastSeen
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.privacy(next) }
                hideLastSeen = next
                Store.hideLastSeen = next
                buildPrivacy()
            } catch (e: Exception) {
                toast(e.message ?: "")
            }
        }
    }

    private fun open(target: String) {
        val i = Intent(this, PrivacyActivity::class.java)
        i.putExtra("page", target)
        startActivity(i)
    }

    private fun loadState() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.recoveryState() }
                twoStepOn = res.optBoolean("twoStep", false)
                hasPhrase = res.optBoolean("hasPhrase", false)
                phraseSaved = res.optBoolean("saved", false)
                loginCount = res.optJSONArray("loginHistory")?.length() ?: 0
                buildPrivacy()
            } catch (e: Exception) {
                // offline: keep the page usable, values stay unknown
            }
        }
    }

    // ---------------- password ----------------

    private fun askChangePassword() {
        val cur = passwordField(R.string.pw_current)
        val next = passwordField(R.string.pw_next)
        val again = passwordField(R.string.pw_repeat)
        Ui.AccentBuilder(this)
            .setTitle(R.string.pw_change)
            .setView(dialogBox(cur, next, again))
            .setPositiveButton(R.string.save) { _, _ ->
                val a = cur.text.toString()
                val b = next.text.toString()
                val c = again.text.toString()
                if (b.length < 8) { toast(R.string.pw_rule); return@setPositiveButton }
                if (b != c) { toast(R.string.pw_mismatch); return@setPositiveButton }
                lifecycleScope.launch {
                    try {
                        val res = withContext(Dispatchers.IO) { Api.changePassword(a, b) }
                        val fresh = res.optString("token", "")
                        if (fresh.isNotEmpty()) Store.token = fresh
                        toast(R.string.pw_changed)
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------------- two step ----------------

    private fun askEnableTwoStep() {
        val pass = passwordField(R.string.pw_current)
        val code = passwordField(R.string.twostep_code)
        val hint = EditText(this)
        hint.hint = getString(R.string.twostep_hint)
        hint.setTextColor(ContextCompat.getColor(this, R.color.text))
        hint.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        hint.textSize = 15f
        Ui.AccentBuilder(this)
            .setTitle(R.string.twostep_label)
            .setView(dialogBox(pass, code, hint))
            .setPositiveButton(R.string.save) { _, _ ->
                val p = pass.text.toString()
                val c = code.text.toString()
                if (p.isBlank()) { toast(R.string.need_password); return@setPositiveButton }
                if (c.length < 4) { toast(R.string.twostep_code); return@setPositiveButton }
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.twoStepSet(p, c, hint.text.toString()) }
                        twoStepOn = true
                        buildPrivacy()
                        toast(R.string.twostep_saved)
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun askDisableTwoStep() {
        val pass = passwordField(R.string.pw_current)
        Ui.AccentBuilder(this)
            .setTitle(R.string.twostep_disable)
            .setView(dialogBox(pass))
            .setPositiveButton(R.string.confirm) { _, _ ->
                val p = pass.text.toString()
                if (p.isBlank()) { toast(R.string.need_password); return@setPositiveButton }
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.twoStepOff(p) }
                        twoStepOn = false
                        buildPrivacy()
                        toast(R.string.twostep_removed)
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------------- recovery phrase ----------------

    private fun askNewPhrase() {
        val pass = passwordField(R.string.pw_current)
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
                        val phrase = res.optString("recoveryPhrase", "")
                        hasPhrase = true
                        phraseSaved = false
                        buildPrivacy()
                        showPhrase(phrase)
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showPhrase(phrase: String) {
        if (phrase.isBlank()) return
        val tv = TextView(this)
        tv.text = phrase
        tv.textSize = 16f
        tv.setTextColor(ContextCompat.getColor(this, R.color.text))
        tv.setPadding((4 * dp).toInt(), (6 * dp).toInt(), (4 * dp).toInt(), (6 * dp).toInt())
        Ui.AccentBuilder(this)
            .setTitle(R.string.recovery_label)
            .setView(dialogBox(tv))
            .setPositiveButton(R.string.recovery_copy) { _, _ ->
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("recovery", phrase))
                toast(R.string.recovery_copied)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------------- sessions ----------------

    private fun loadSessions() {
        lifecycleScope.launch {
            try {
                val list = withContext(Dispatchers.IO) {
                    try { Api.registerDevice(Build.MODEL ?: "Android") } catch (ignore: Exception) {}
                    Api.sessions()
                }
                paintSessions(list)
            } catch (e: Exception) {
                box.removeAllViews()
                note(getString(R.string.conn_offline))
            }
        }
    }

    private fun paintSessions(list: JSONArray) {
        box.removeAllViews()
        val mine = Store.deviceId
        var others = 0

        val cur = card()
        var currentShown = false
        for (i in 0 until list.length()) {
            val d = list.optJSONObject(i) ?: continue
            if (d.optString("deviceId") != mine) continue
            row(
                cur,
                d.optString("name", Build.MODEL ?: "Android"),
                getString(R.string.sessions_current),
                d.optString("platform", "android") + " - " + whenText(d.optLong("lastSeen", 0L))
            )
            currentShown = true
        }
        if (!currentShown) {
            row(cur, Build.MODEL ?: "Android", getString(R.string.sessions_current), "android")
        }

        val rest = card()
        for (i in 0 until list.length()) {
            val d = list.optJSONObject(i) ?: continue
            val id = d.optString("deviceId")
            if (id == mine) continue
            if (others > 0) divider(rest)
            others++
            row(
                rest,
                d.optString("name", d.optString("platform", "?")),
                "",
                d.optString("platform", "") + " - " + whenText(d.optLong("lastSeen", 0L))
            ) { confirmKill(id) }
        }
        if (others == 0) {
            note(getString(R.string.sessions_empty))
        } else {
            val danger = card()
            row(danger, getString(R.string.sessions_kill_others), "", null, danger = true) {
                Ui.AccentBuilder(this)
                    .setMessage(R.string.sessions_kill_others)
                    .setPositiveButton(R.string.confirm) { _, _ ->
                        lifecycleScope.launch {
                            try {
                                withContext(Dispatchers.IO) { Api.killOtherSessions() }
                                toast(R.string.sessions_done)
                                loadSessions()
                            } catch (e: Exception) {
                                toast(e.message ?: getString(R.string.viewer_load_failed))
                            }
                        }
                    }
                    .setNegativeButton(R.string.cancel, null)
                    .show()
            }
        }
    }

    private fun confirmKill(deviceId: String) {
        Ui.AccentBuilder(this)
            .setMessage(R.string.sessions_terminate)
            .setPositiveButton(R.string.confirm) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.killSession(deviceId) }
                        toast(R.string.sessions_done)
                        loadSessions()
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------------- blocked users ----------------

    private fun loadBlocked() {
        lifecycleScope.launch {
            try {
                val list = withContext(Dispatchers.IO) { Api.blockedUsers() }
                box.removeAllViews()
                if (list.length() == 0) {
                    note(getString(R.string.blocked_empty))
                    return@launch
                }
                val c = card()
                for (i in 0 until list.length()) {
                    val u = list.optJSONObject(i) ?: continue
                    val id = u.optString("id")
                    val uname = u.optString("username", "")
                    if (i > 0) divider(c)
                    row(
                        c,
                        u.optString("name", uname),
                        getString(R.string.blocked_unblock),
                        if (uname.isEmpty()) null else "@" + uname
                    ) { confirmUnblock(id) }
                }
            } catch (e: Exception) {
                box.removeAllViews()
                note(getString(R.string.conn_offline))
            }
        }
    }

    private fun confirmUnblock(userId: String) {
        Ui.AccentBuilder(this)
            .setMessage(R.string.blocked_unblock)
            .setPositiveButton(R.string.confirm) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.blockUser(userId, false) }
                        toast(R.string.blocked_done)
                        loadBlocked()
                    } catch (e: Exception) {
                        toast(e.message ?: getString(R.string.viewer_load_failed))
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------------- logout everywhere ----------------

    private fun askLogoutAll() {
        Ui.AccentBuilder(this)
            .setMessage(R.string.logout_all)
            .setPositiveButton(R.string.confirm) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.logoutAllDevices() }
                    } catch (e: Exception) {
                        // even if the call fails we still drop the local session
                    }
                    Store.logout()
                    Realtime.stop()
                    NotifyService.stop(this@PrivacyActivity)
                    val i = Intent(this@PrivacyActivity, LoginActivity::class.java)
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    startActivity(i)
                    finish()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
