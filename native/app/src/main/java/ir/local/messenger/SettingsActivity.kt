package ir.local.messenger

import androidx.appcompat.app.AlertDialog
import android.content.Intent
import android.graphics.PorterDuff
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class SettingsActivity : AppCompatActivity() {

    private lateinit var avatarView: TextView
    private val myPhotos = ArrayList<String>()
    private lateinit var nameView: TextView
    private lateinit var usernameView: TextView
    private lateinit var nameValue: TextView
    private lateinit var bioValue: TextView
    private lateinit var usernameValue: TextView
    private lateinit var presenceView: TextView

    private var myId = ""
    private var busy = false

    private val picker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) openCropper(uri)
    }

    private val cropper = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val edited = res.data?.getStringExtra(PhotoEditorActivity.EXTRA_URI)
        if (res.resultCode == RESULT_OK && edited != null) uploadAvatar(Uri.parse(edited))
    }

    private fun openCropper(uri: Uri) {
        val i = Intent(this, PhotoEditorActivity::class.java)
        i.putExtra(PhotoEditorActivity.EXTRA_URI, uri.toString())
        i.putExtra(PhotoEditorActivity.EXTRA_SQUARE, true)
        cropper.launch(i)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)
        findViewById<android.view.View>(android.R.id.content).post { Ui.paintAccent(findViewById(android.R.id.content)) }
        Ui.edgeToEdge(this, findViewById(R.id.settings_root))
        Ui.insetPad(findViewById(R.id.settings_scroll), top = true, bottom = true)
        Ui.insetMargin(findViewById(R.id.tab_bar))
        TabBar.attach(this, TabBar.SETTINGS)

        avatarView = findViewById(R.id.s_avatar)
        nameView = findViewById(R.id.s_name)
        usernameView = findViewById(R.id.s_username)
        nameValue = findViewById(R.id.s_name_value)
        bioValue = findViewById(R.id.s_bio_value)
        usernameValue = findViewById(R.id.s_username_value)

        presenceView = findViewById(R.id.s_presence)
        findViewById<TextView>(R.id.s_server_value).text = Store.server
        findViewById<TextView>(R.id.s_version_value).text = Ui.number(appVersion())
        findViewById<TextView>(R.id.s_lang_value).text = when (Store.lang) {
            "en" -> getString(R.string.lang_en)
            "fa" -> getString(R.string.lang_fa)
            else -> getString(R.string.lang_system)
        }

        findViewById<View>(R.id.s_back).setOnClickListener { onBackPressed() }
        findViewById<View>(R.id.s_photo).setOnClickListener { picker.launch("image/*") }

        val openEdit = View.OnClickListener {
            startActivity(Intent(this, EditProfileActivity::class.java))
        }
        findViewById<View>(R.id.s_edit).setOnClickListener(openEdit)
        findViewById<View>(R.id.row_name).setOnClickListener(openEdit)
        findViewById<View>(R.id.row_bio).setOnClickListener(openEdit)
        findViewById<View>(R.id.row_username).setOnClickListener {
            val i = Intent(this, UsernameActivity::class.java)
            i.putExtra("username", usernameValue.text.toString().removePrefix("@").let { u -> if (u == "\u2014") "" else u })
            startActivity(i)
        }
        findViewById<View>(R.id.row_notif).setOnClickListener { openPrefs("notif") }
        findViewById<View>(R.id.row_privacy).setOnClickListener {
            startActivity(Intent(this, PrivacyActivity::class.java))
        }
        findViewById<View>(R.id.row_devices).setOnClickListener {
            val i = Intent(this, PrivacyActivity::class.java)
            i.putExtra("page", "sessions")
            startActivity(i)
        }
        findViewById<View>(R.id.row_look).setOnClickListener { openPrefs("look") }
        findViewById<View>(R.id.row_data).setOnClickListener { openPrefs("data") }
        findViewById<View>(R.id.row_lang).setOnClickListener { openPrefs("lang") }
        findViewById<View>(R.id.row_server).setOnClickListener { openPrefs("server") }
        findViewById<View>(R.id.row_about).setOnClickListener { openPrefs("about") }
        crashRow()
        findViewById<View>(R.id.row_stickers).setOnClickListener {
            startActivity(Intent(this, StickersActivity::class.java))
        }
        findViewById<View>(R.id.row_folders).setOnClickListener {
            startActivity(Intent(this, FoldersActivity::class.java))
        }
        findViewById<View>(R.id.row_join).setOnClickListener { askJoin() }
        findViewById<View>(R.id.row_backup).setOnClickListener { makeBackup() }
        findViewById<View>(R.id.row_intro).setOnClickListener {
            val i = Intent(this, IntroActivity::class.java)
            i.putExtra("replay", true)
            startActivity(i)
        }
        findViewById<View>(R.id.row_contacts).setOnClickListener {
            startActivity(Intent(this, ContactsActivity::class.java))
        }
        findViewById<View>(R.id.row_saved).setOnClickListener { openSaved() }
        findViewById<View>(R.id.s_logout).setOnClickListener {
            Ui.AccentBuilder(this)
                .setMessage(R.string.logout)
                .setPositiveButton(R.string.confirm) { _, _ ->
                    val curId = Store.userId ?: ""
                    val curServer = Store.server
                    if (curId.isNotBlank()) {
                        Accounts.remove(this, curId, curServer)
                        finish()
                    } else {
                        Store.logout()
                        Realtime.stop()
                        NotifyService.stop(this)
                        val i = Intent(this, LoginActivity::class.java)
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                        startActivity(i)
                        finish()
                    }
                }
                .setNegativeButton(R.string.cancel, null)
                .show()
        }

        loadMe()

        addRecoveryRow()
        addPhoneRow()
        addQrRow14024()
        addDeleteRow()
        springRows()
    }

    /* Permanent account deletion. It existed only on the web client, so the
       option was simply missing in the app. Kept at the very bottom, behind the
       account password, and it turns the account into the "Deleted Account"
       tombstone rather than tearing it out of other people's conversations. */
    private fun addDeleteRow() {
        try {
            val anchor = findViewById<View>(R.id.s_logout) ?: return
            val parent = anchor.parent as? android.view.ViewGroup ?: return
            if (parent.findViewWithTag<View>("delete_row") != null) return
            val d = resources.displayMetrics.density
            val row = android.widget.LinearLayout(this)
            row.tag = "delete_row"
            row.orientation = android.widget.LinearLayout.HORIZONTAL
            row.gravity=android.view.Gravity.CENTER_VERTICAL
            row.minimumHeight=(64*d).toInt();row.isFocusable=true
            row.setPadding((16 * d).toInt(), (14 * d).toInt(), (16 * d).toInt(), (14 * d).toInt())
            row.addView(android.widget.ImageView(this).apply{tag="accent";setImageResource(R.drawable.ic_group);setColorFilter(Ui.accent(this@SettingsActivity));importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},android.widget.LinearLayout.LayoutParams((22*d).toInt(),(22*d).toInt()))
            val textBox=android.widget.LinearLayout(this).apply{orientation=android.widget.LinearLayout.VERTICAL}
            row.addView(textBox,android.widget.LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=(16*d).toInt()})
            val title = TextView(this)
            title.text = getString(R.string.del_acc_row)
            title.textSize = 15.5f
            title.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.danger))
            row.addView(title)
            val sub = TextView(this)
            sub.text = getString(R.string.del_acc_sub)
            sub.textSize = 12.5f
            sub.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
            row.addView(sub)
            row.isClickable = true
            val out = android.util.TypedValue()
            theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
            if (out.resourceId != 0) row.setBackgroundResource(out.resourceId)
            row.setOnClickListener { askDeleteAccount() }
            try { Ui.press(row) } catch (e: Throwable) { }
            parent.addView(row, parent.indexOfChild(anchor) + 1)
        } catch (e: Throwable) { }
    }

    private fun askDeleteAccount() {
        val d = resources.displayMetrics.density
        val box = android.widget.LinearLayout(this)
        box.orientation = android.widget.LinearLayout.VERTICAL
        box.setPadding((20 * d).toInt(), (8 * d).toInt(), (20 * d).toInt(), 0)
        val pass = EditText(this)
        pass.hint = getString(R.string.del_acc_pass_hint)
        pass.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        box.addView(pass)
        val wipe = android.widget.CheckBox(this)
        wipe.text = getString(R.string.del_acc_wipe)
        box.addView(wipe)

        val dlg = Ui.AccentBuilder(this)
            .setTitle(R.string.del_acc_title)
            .setMessage(R.string.del_acc_msg)
            .setView(box)
            .setPositiveButton(R.string.confirm, null)
            .setNegativeButton(R.string.cancel, null)
            .show()
        dlg.getButton(android.app.AlertDialog.BUTTON_POSITIVE)
            ?.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.danger))
        dlg.getButton(android.app.AlertDialog.BUTTON_POSITIVE)?.setOnClickListener {
            val p = pass.text.toString()
            if (p.isBlank()) {
                Toast.makeText(this, R.string.del_acc_need_pass, Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            if (busy) return@setOnClickListener
            busy = true
            Toast.makeText(this, R.string.del_acc_working, Toast.LENGTH_SHORT).show()
            val erase = wipe.isChecked
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) { Api.deleteAccount(p, erase) }
                    try { dlg.dismiss() } catch (e: Throwable) { }
                    Toast.makeText(this@SettingsActivity, R.string.del_acc_done, Toast.LENGTH_LONG).show()
                    Store.logout()
                    Realtime.stop()
                    NotifyService.stop(this@SettingsActivity)
                    val i = Intent(this@SettingsActivity, LoginActivity::class.java)
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    startActivity(i)
                    finish()
                } catch (e: Throwable) {
                    busy = false
                    Toast.makeText(
                        this@SettingsActivity,
                        e.message ?: getString(R.string.err_unknown),
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val i = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(i)
        finish()
        if (Ui.animationsEnabled) {
            overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
        } else {
            overridePendingTransition(0, 0)
        }
    }

    private fun springRows() {
        val root = findViewById<View>(R.id.settings_scroll) ?: return
        springWalk(root)
    }

    private fun springWalk(v: View) {
        if (v is android.view.ViewGroup) {
            for (i in 0 until v.childCount) springWalk(v.getChildAt(i))
        }
        if (!v.isClickable) return
        if (v is android.widget.ScrollView || v is androidx.recyclerview.widget.RecyclerView) return
        if (v is android.widget.Switch || v is androidx.appcompat.widget.SwitchCompat) return
        Ui.press(v)
    }

    override fun onResume() {
        super.onResume()
        loadMe()
        addUpdateRow()
        addPhoneRow()
        addQrRow14024()
        addDeviceRow()
        addDeleteRow()
        springRows()
    }

    private fun addUpdateRow() {
        try {
            val info = AppUpdateManager.availableUpdate ?: return
            val anchor = findViewById<View>(R.id.row_privacy) ?: return
            val parent = anchor.parent as? android.view.ViewGroup ?: return
            val existing = parent.findViewWithTag<View>("update_row")
            if (existing != null) return

            val d = resources.displayMetrics.density
            fun px(n: Float) = (n * d).toInt()

            val row = android.widget.LinearLayout(this).apply {
                tag = "update_row"
                orientation = android.widget.LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                layoutDirection = View.LAYOUT_DIRECTION_LOCALE
                setPadding(px(16f), px(14f), px(16f), px(14f))
                val out = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
                if (out.resourceId != 0) setBackgroundResource(out.resourceId)
                isClickable = true
                setOnClickListener {
                    AppUpdateManager.startDownloadAndInstall(this@SettingsActivity, info, lifecycleScope)
                }
            }

            val icon = ImageView(this).apply {
                setImageResource(R.drawable.ic_download)
                setColorFilter(Ui.accent(this@SettingsActivity))
                val lp = android.widget.LinearLayout.LayoutParams(px(22f), px(22f)).apply {
                    marginEnd = px(14f)
                }
                layoutParams = lp
            }
            row.addView(icon)

            val textBox = android.widget.LinearLayout(this).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                layoutParams = android.widget.LinearLayout.LayoutParams(0, android.widget.LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            val title = TextView(this).apply {
                text = getString(R.string.settings_update_available) + " (${info.version})"
                textSize = 15.5f
                setTextColor(Ui.accent(this@SettingsActivity))
                setTypeface(typeface, android.graphics.Typeface.BOLD)
            }
            textBox.addView(title)

            val sub = TextView(this).apply {
                text = getString(R.string.settings_update_sub)
                textSize = 12.5f
                setTextColor(androidx.core.content.ContextCompat.getColor(this@SettingsActivity, R.color.sub))
            }
            textBox.addView(sub)
            row.addView(textBox)

            val div = View(this).apply {
                tag = "update_div"
                setBackgroundColor(androidx.core.content.ContextCompat.getColor(this@SettingsActivity, R.color.divider))
                val lp = android.widget.LinearLayout.LayoutParams(-1, px(0.5f).coerceAtLeast(1))
                lp.marginStart = px(54f)
                layoutParams = lp
            }

            val idx = parent.indexOfChild(anchor)
            parent.addView(div, idx)
            parent.addView(row, idx)
        } catch (_: Throwable) {}
    }

    /* ---- "This device": the accounts kept here, and the app-lock scope ----
       Both are device-scoped rather than account-scoped, and both were only
       reachable on the web client before. Built in code and shown as a dialog
       so it needs no layout file of its own. */
    private fun addDeviceRow() {
        try {
            val anchor = findViewById<View>(R.id.row_privacy) ?: return
            val parent = anchor.parent as? android.view.ViewGroup ?: return
            val existing = parent.findViewWithTag<View>("device_row")
            if (existing != null) { refreshDeviceRow(existing); return }
            val d = resources.displayMetrics.density
            val row = android.widget.LinearLayout(this).apply {
                tag = "device_row"
                orientation = android.widget.LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                layoutDirection = View.LAYOUT_DIRECTION_LOCALE
                setPadding((16 * d).toInt(), (14 * d).toInt(), (16 * d).toInt(), (14 * d).toInt())
                val out = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
                if (out.resourceId != 0) setBackgroundResource(out.resourceId)
                isClickable = true
                setOnClickListener { showDeviceSheet() }
            }

            val icon = android.widget.ImageView(this).apply {
                tag = "accent"
                setImageResource(R.drawable.ic_group)
                contentDescription = getString(R.string.nui_accounts)
                val lp = android.widget.LinearLayout.LayoutParams((22 * d).toInt(), (22 * d).toInt())
                lp.marginEnd = (14 * d).toInt()
                layoutParams = lp
            }
            row.addView(icon)

            val textBox = android.widget.LinearLayout(this).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                layoutParams = android.widget.LinearLayout.LayoutParams(0, android.widget.LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            val title = TextView(this).apply {
                text = getString(R.string.nui_accounts)
                textSize = 15.5f
                setTextColor(Accent.col(this@SettingsActivity, R.color.text))
            }
            textBox.addView(title)

            val sub = TextView(this).apply {
                tag = "device_sub"
                textSize = 12.5f
                setTextColor(androidx.core.content.ContextCompat.getColor(this@SettingsActivity, R.color.sub))
                val lp = android.widget.LinearLayout.LayoutParams(-1, -2)
                lp.topMargin = (2 * d).toInt()
                layoutParams = lp
            }
            textBox.addView(sub)
            row.addView(textBox)

            val div = View(this).apply {
                tag = "device_div"
                setBackgroundColor(androidx.core.content.ContextCompat.getColor(this@SettingsActivity, R.color.divider))
                val lp = android.widget.LinearLayout.LayoutParams(-1, (0.5f * d).coerceAtLeast(1f).toInt())
                lp.marginStart = (54 * d).toInt()
                layoutParams = lp
            }

            try { Ui.press(row) } catch (e: Throwable) { }
            try { Ui.paintAccent(row) } catch (e: Throwable) { }
            val idx = parent.indexOfChild(anchor)
            parent.addView(div, idx + 1)
            parent.addView(row, idx + 1)
            refreshDeviceRow(row)
        } catch (e: Throwable) { }
    }

    private fun refreshDeviceRow(row: View?) {
        val sub = row?.findViewWithTag<TextView>("device_sub") ?: return
        sub.text = getString(R.string.nui_accounts_count,
            Ui.number(Accounts.count(this).toString()), Ui.number(Accounts.MAX.toString()))
    }

    private fun showDeviceSheet() {
        Accounts.remember(this)
        val d = resources.displayMetrics.density
        fun px(n: Int) = (n * d).toInt()
        val wrap = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            setPadding(px(20), px(4), px(20), px(12))
        }
        val note = TextView(this).apply {
            setText(R.string.nui_accounts_note)
            textSize = 14f
            setTextColor(Accent.col(this@SettingsActivity, R.color.sub))
            setPadding(0, px(4), 0, px(12))
        }
        wrap.addView(note)
        val list = android.widget.LinearLayout(this).apply { orientation = android.widget.LinearLayout.VERTICAL }
        val scroll = android.widget.ScrollView(this).apply { addView(list); isFillViewport = false }
        wrap.addView(scroll, android.widget.LinearLayout.LayoutParams(-1,
            (resources.displayMetrics.heightPixels * 0.48f).toInt()))
        val dialog = Ui.AccentBuilder(this).setIcon(androidx.core.content.ContextCompat.getDrawable(this,R.drawable.ic_group)?.mutate()?.apply{setTint(Ui.accent(this@SettingsActivity))}).setTitle(R.string.nui_accounts)
            .setView(wrap).setNegativeButton(R.string.close, null).create()
        for (acc in Accounts.rows(this)) {
            val active = Accounts.isActive(this, acc)
            val outer = android.widget.LinearLayout(this).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setPadding(px(12), px(12), px(12), px(8))
                Ui.surface(this, R.drawable.card_bg)
            }
            val row = android.widget.LinearLayout(this).apply {
                gravity = android.view.Gravity.CENTER_VERTICAL
                minimumHeight = px(56)
                isClickable = true; isFocusable = true
            }
            val avatar = TextView(this).apply {
                text = Accounts.label(acc).take(1).uppercase(Ui.locale(this@SettingsActivity))
                gravity = android.view.Gravity.CENTER
                textSize = 20f
                Ui.avatarPaint(this, acc.optString("id"))
            }
            row.addView(avatar, android.widget.LinearLayout.LayoutParams(px(44), px(44)))
            val labels = android.widget.LinearLayout(this).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setPadding(px(12), 0, px(8), 0)
            }
            labels.addView(TextView(this).apply {
                text = Accounts.label(acc); textSize = 16f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setTextColor(Accent.col(this@SettingsActivity, R.color.text))
            })
            labels.addView(TextView(this).apply {
                text = listOf(acc.optString("username").takeIf { it.isNotBlank() }?.let { "@" + it },
                    Accounts.serverLabel(acc).ifBlank { getString(R.string.nui_unknown_server) }).filterNotNull().joinToString(" · ")
                textSize = 14f
                setTextColor(Accent.col(this@SettingsActivity, R.color.sub))
            })
            row.addView(labels, android.widget.LinearLayout.LayoutParams(0, -2, 1f))
            if (active) row.addView(TextView(this).apply {
                text = "✓"; textSize = 20f; setTextColor(Ui.accent(this@SettingsActivity))
                contentDescription = getString(R.string.nui_account_active)
            })
            row.contentDescription = Accounts.label(acc) + ", " + getString(
                if (active) R.string.nui_account_active else R.string.nui_account_switch)
            row.setOnClickListener {
                dialog.dismiss()
                if (!active) Accounts.switchTo(this, acc.optString("id"), acc.optString("server"))
            }
            outer.addView(row)
            val remove = TextView(this).apply {
                setText(R.string.nui_account_remove); textSize = 14f
                setTextColor(Accent.col(this@SettingsActivity, R.color.danger))
                minimumHeight = px(48); gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(px(56), 0, 0, 0)
                isFocusable = true
                setOnClickListener {
                    dialog.dismiss()
                    askRemoveAccount(acc.optString("id"), acc.optString("server"), Accounts.label(acc))
                }
            }
            outer.addView(remove)
            list.addView(outer, android.widget.LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = px(8) })
        }
        val add = TextView(this).apply {
            setText(if (Accounts.canAdd(this@SettingsActivity)) R.string.nui_account_add else R.string.nui_account_limit)
            textSize = 15f; minimumHeight = px(52); gravity = android.view.Gravity.CENTER_VERTICAL
            setTextColor(Ui.accent(this@SettingsActivity)); isEnabled = Accounts.canAdd(this@SettingsActivity)
            setOnClickListener { dialog.dismiss(); Accounts.beginAdd(this@SettingsActivity) }
        }
        wrap.addView(add)
        val lock = TextView(this).apply {
            text = getString(R.string.applock_title) + "\n" + getString(R.string.nui_account_lock_note)
            textSize = 14f; minimumHeight = px(56); gravity = android.view.Gravity.CENTER_VERTICAL
            setTextColor(Accent.col(this@SettingsActivity, R.color.text))
            setOnClickListener {
                dialog.dismiss()
                startActivity(Intent(this@SettingsActivity, PrivacyActivity::class.java).putExtra("page", "applock"))
            }
        }
        wrap.addView(lock)
        dialog.show()
        Ui.paintAccent(wrap)
        Ui.readable(wrap)
    }

    private fun askRemoveAccount(id: String, server: String, label: String) {
        Ui.AccentBuilder(this)
            .setMessage(getString(R.string.nui_account_remove_confirm, label))
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.nui_account_remove) { _, _ ->
                Accounts.remove(this, id, server)
                addDeviceRow()
            }.show()
    }

    private fun addQrRow14024() {
        val anchor=findViewById<View>(R.id.row_username)?:return
        val parent=anchor.parent as? android.view.ViewGroup?:return
        if(parent.findViewWithTag<View>("profile_qr_14024")!=null)return
        val d=resources.displayMetrics.density
        val row=android.widget.LinearLayout(this).apply{
            tag="profile_qr_14024";orientation=android.widget.LinearLayout.HORIZONTAL;gravity=android.view.Gravity.CENTER_VERTICAL
            setPadding((16*d).toInt(),(14*d).toInt(),(16*d).toInt(),(14*d).toInt());minimumHeight=(64*d).toInt();isFocusable=true;isClickable=true
            val selectable=android.util.TypedValue();theme.resolveAttribute(android.R.attr.selectableItemBackground,selectable,true)
            if(selectable.resourceId!=0)setBackgroundResource(selectable.resourceId)
        }
        row.addView(android.widget.ImageView(this).apply{tag="accent";setImageResource(R.drawable.ic_qr_code_14025);setColorFilter(Ui.accent(this@SettingsActivity));importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},android.widget.LinearLayout.LayoutParams((22*d).toInt(),(22*d).toInt()))
        val textBox=android.widget.LinearLayout(this).apply{orientation=android.widget.LinearLayout.VERTICAL}
        textBox.addView(TextView(this).apply{setText(R.string.nqr_title);textSize=15.5f;setTextColor(Accent.col(this@SettingsActivity,R.color.text))})
        textBox.addView(TextView(this).apply{setText(R.string.nqr_row_note);textSize=12.5f;setTextColor(Accent.col(this@SettingsActivity,R.color.sub))})
        row.addView(textBox,android.widget.LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=(16*d).toInt()})
        row.setOnClickListener{showProfileQr14024()};parent.addView(row,parent.indexOfChild(anchor)+1);Ui.press(row)
    }

    private fun showProfileQr14024() {
        val density = resources.displayMetrics.density
        fun px(value: Int) = (value * density).toInt()
        val username = Store.userHandle.orEmpty().trim().removePrefix("@")
        val server = Store.server
        var profile = username.isNotBlank()
        var ink = Qr14024.darkAccent(Ui.accent(this))
        var size = 384
        var payload = ""
        val column = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            setPadding(px(20), px(8), px(20), px(16))
        }
        val image = android.widget.ImageView(this).apply {
            contentDescription = getString(R.string.nqr_accessibility)
            scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            setBackgroundColor(android.graphics.Color.WHITE)
            setTag(R.id.tag_accent_skip, true)
            imageTintList = null
        }
        val imageSide = minOf(resources.displayMetrics.widthPixels - px(80), px(300)).coerceAtLeast(px(100))
        column.addView(image, android.widget.LinearLayout.LayoutParams(-1, imageSide))
        val error = TextView(this).apply {
            textSize = 14f; visibility = View.GONE
            setTextColor(Accent.col(this@SettingsActivity, R.color.danger))
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setPadding(0, px(12), 0, px(8))
        }
        column.addView(error)
        val link = TextView(this).apply {
            textSize = 14f; textDirection = View.TEXT_DIRECTION_LTR
            setTextColor(Accent.col(this@SettingsActivity, R.color.text))
            setTextIsSelectable(true)
            setPadding(0, px(12), 0, px(8))
        }
        column.addView(link)
        val mode = TextView(this)
        val color = TextView(this)
        val dimensions = TextView(this)
        for (control in listOf(mode, color, dimensions)) {
            control.textSize = 15f
            control.minimumHeight = px(48)
            control.gravity = android.view.Gravity.CENTER_VERTICAL
            control.setTextColor(Ui.accent(this))
            control.isFocusable = true
            column.addView(control)
        }
        column.addView(TextView(this).apply {
            setText(R.string.nqr_note); textSize = 14f
            setTextColor(Accent.col(this@SettingsActivity, R.color.sub))
            setPadding(0, px(12), 0, 0)
        })
        val scroll = android.widget.ScrollView(this).apply { addView(column) }
        val dialog = Ui.AccentBuilder(this).setIcon(androidx.core.content.ContextCompat.getDrawable(this,R.drawable.ic_qr_code_14025)?.mutate()?.apply{setTint(Ui.accent(this@SettingsActivity))}).setTitle(R.string.nqr_title).setView(scroll)
            .setPositiveButton(R.string.nqr_copy, null)
            .setNeutralButton(R.string.nqr_share, null)
            .setNegativeButton(R.string.close, null).create()
        fun renderQr() {
            image.setImageDrawable(null)
            image.visibility = View.GONE
            error.visibility = View.GONE
            payload = ""
            link.text = ""
            mode.text = getString(R.string.nqr_target, getString(if (profile) R.string.nqr_profile else R.string.nqr_server))
            color.text = getString(R.string.nqr_ink, String.format(java.util.Locale.ROOT, "#%06X", ink and 0x00ffffff))
            dimensions.text = getString(R.string.nqr_size, Ui.number(size.toString()))
            try {
                payload = Qr14024.shareUrl(server, if (profile) username else null)
                link.text = payload
                val bitmap = Qr14024.bitmap(payload, size, ink)
                image.setImageDrawable(android.graphics.drawable.BitmapDrawable(resources, bitmap).apply {
                    isFilterBitmap = false
                    setAntiAlias(false)
                })
                image.visibility = View.VISIBLE
            } catch (failure: Qr14024.Failure) {
                error.setText(when (failure.reason) {
                    Qr14024.Reason.TOO_LONG -> R.string.nqr_too_long
                    Qr14024.Reason.NON_ASCII -> R.string.nqr_non_ascii
                    Qr14024.Reason.INVALID_COLOR -> R.string.nqr_dark_ink
                    Qr14024.Reason.INVALID_URL -> R.string.nqr_invalid_url
                })
                error.visibility = View.VISIBLE
            } catch (_: Exception) {
                error.setText(R.string.nqr_failed)
                error.visibility = View.VISIBLE
            }
            dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE)?.isEnabled = payload.isNotBlank()
            dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL)?.isEnabled = payload.isNotBlank()
        }
        mode.setOnClickListener {
            val labels = if (username.isBlank()) arrayOf(getString(R.string.nqr_server))
                else arrayOf(getString(R.string.nqr_profile), getString(R.string.nqr_server))
            Ui.AccentBuilder(this).setTitle(R.string.nqr_choose_target)
                .setSingleChoiceItems(labels, if (profile || username.isBlank()) 0 else 1) { picker, choice ->
                    profile = username.isNotBlank() && choice == 0
                    picker.dismiss(); renderQr()
                }.setNegativeButton(R.string.cancel, null).show()
        }
        color.setOnClickListener {
            val input = EditText(this).apply {
                setSingleLine(true)
                setText(String.format(java.util.Locale.ROOT, "#%06X", ink and 0x00ffffff))
                hint = getString(R.string.nqr_hex_hint)
                inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                filters = arrayOf(android.text.InputFilter.LengthFilter(7))
                textDirection = View.TEXT_DIRECTION_LTR
            }
            val box = android.widget.LinearLayout(this).apply {
                orientation = android.widget.LinearLayout.VERTICAL
                setPadding(px(20), px(8), px(20), 0)
                addView(input)
            }
            val picker = Ui.AccentBuilder(this).setTitle(R.string.nqr_choose_ink)
                .setMessage(R.string.nqr_dark_ink).setView(box)
                .setPositiveButton(R.string.confirm, null).setNegativeButton(R.string.cancel, null).show()
            picker.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener colorConfirm@ {
                val value = input.text.toString().trim().removePrefix("#")
                if (!Regex("^[0-9a-fA-F]{6}$").matches(value)) {
                    input.error = getString(R.string.nqr_hex_hint)
                    return@colorConfirm
                }
                val candidate = android.graphics.Color.parseColor("#" + value)
                if (!Qr14024.isDarkInk(candidate)) {
                    input.error = getString(R.string.nqr_dark_ink)
                    return@colorConfirm
                }
                ink = candidate
                picker.dismiss(); renderQr()
            }
        }
        dimensions.setOnClickListener {
            val sizes = intArrayOf(256, 384, 512)
            val labels = sizes.map { Ui.number(it.toString()) + " px" }.toTypedArray()
            Ui.AccentBuilder(this).setTitle(R.string.nqr_choose_size)
                .setSingleChoiceItems(labels, sizes.indexOf(size)) { picker, choice ->
                    size = sizes[choice]; picker.dismiss(); renderQr()
                }.setNegativeButton(R.string.cancel, null).show()
        }
        dialog.show()
        scroll.layoutParams = scroll.layoutParams.apply { height = (resources.displayMetrics.heightPixels * 0.62f).toInt() }
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (payload.isBlank()) return@setOnClickListener
            val clipboard = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText(getString(R.string.nqr_title), payload))
            Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show()
        }
        dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            if (payload.isBlank()) return@setOnClickListener
            val share = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, payload)
            }
            try { startActivity(Intent.createChooser(share, getString(R.string.nqr_share))) }
            catch (_: android.content.ActivityNotFoundException) { Toast.makeText(this, R.string.nqr_failed, Toast.LENGTH_SHORT).show() }
        }
        renderQr()
    }

    private fun addPhoneRow() {
        val anchor = findViewById<View>(R.id.row_privacy) ?: return
        val parent = anchor.parent as? android.view.ViewGroup ?: return
        var rowView = parent.findViewById<View>(R.id.rp_root)
        if (rowView == null) {
            rowView = layoutInflater.inflate(R.layout.row_phone, parent, false)
            parent.addView(rowView, parent.indexOfChild(anchor) + 1)
            rowView.setOnClickListener {
                val i = Intent(this, PrivacyActivity::class.java)
                i.putExtra("page", "phone")
                startActivity(i)
            }
            Ui.press(rowView)
        }
        val sub = rowView.findViewById<TextView>(R.id.rp_sub) ?: return
        val has = Store.phone.isNotBlank()
        sub.text = if (has) Ui.number(Store.phone) else getString(R.string.phone_nudge_sub)
        sub.setTextColor(
            androidx.core.content.ContextCompat.getColor(
                this, if (has) R.color.sub else R.color.danger
            )
        )
    }

    private fun crashRow() {
        val row = findViewById<View>(R.id.row_about) ?: return
        if (!Crash.has(this)) return
        row.setOnLongClickListener {
            val text = Crash.read(this)
            if (text.isEmpty()) {
                false
            } else {
                Crash.guard("crash-dialog") { crashDialog(text) }
                true
            }
        }
    }

    private fun crashDialog(text: String) {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.crash_report)
            .setMessage(text)
            .setPositiveButton(R.string.copy_text) { _, _ ->
                try {
                    val cm = getSystemService(CLIPBOARD_SERVICE)
                        as android.content.ClipboardManager
                    cm.setPrimaryClip(
                        android.content.ClipData.newPlainText("crash", text)
                    )
                    Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show()
                } catch (e: Throwable) {
                }
            }
            .setNeutralButton(R.string.crash_clear) { _, _ -> Crash.clear(this) }
            .setNegativeButton(R.string.close, null)
            .show()
    }

    private fun openPrefs(page: String) {
        val i = Intent(this, PrefsActivity::class.java)
        i.putExtra("page", page)
        startActivity(i)
    }

    private fun appVersion(): String {
        return try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        } catch (e: Exception) {
            ""
        }
    }

    private fun loadMe() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.me() }
                val u = res.optJSONObject("user") ?: return@launch
                Store.saveUser(u)
                addAdminRow()
                myId = u.optString("id")
                val name = u.optString("name", "")
                val username = u.optString("username", "")
                val bio = u.optString("bio", "")

                nameView.text = name
                nameValue.text = name
                bioValue.text = bio
                usernameView.text = if (username.isBlank()) "" else "@" + username
                usernameValue.text = if (username.isBlank()) "\u2014" else "@" + username
                val initial = if (name.isNotEmpty()) name.substring(0, 1) else "?"
                Ui.avatarPaint(avatarView, myId)
                avatarView.text = initial
                Media.avatarInto(avatarView, u.optString("avatar", ""), initial)
                myPhotos.clear()
                val parr = u.optJSONArray("photos")
                if (parr != null) {
                    for (i in 0 until parr.length()) {
                        val url = parr.optJSONObject(i)?.optString("url", "") ?: ""
                        if (url.isNotBlank()) myPhotos.add(url)
                    }
                }
                val myName = u.optString("name", "")
                avatarView.setOnClickListener {
                    if (myPhotos.isEmpty()) {
                        picker.launch("image/*")
                    } else {
                        val intent = Intent(this@SettingsActivity, ViewerActivity::class.java)
                        intent.putExtra("urls", myPhotos.toTypedArray())
                        intent.putExtra("authors", Array(myPhotos.size) { myName })
                        intent.putExtra("index", 0)
                        startActivity(intent)
                    }
                }
                presenceView.text = getString(
                    if (Realtime.isConnected()) R.string.presence_online else R.string.conn_offline
                )
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun openSaved() {
        lifecycleScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { Api.savedChat() }
                val i = Intent(this@SettingsActivity, ChatActivity::class.java)
                i.putExtra("chatId", d.optString("id"))
                i.putExtra("title", d.optString("title", getString(R.string.saved_messages)))
                startActivity(i)
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun saveProfile(name: String?, bio: String?) {
        if (name != null && name.isEmpty()) return
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.profile(name, bio, null) }
                Toast.makeText(this@SettingsActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                loadMe()
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun saveUsername(value: String) {
        if (value.isEmpty()) return
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setUsername(value) }
                Toast.makeText(this@SettingsActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                loadMe()
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun uploadAvatar(uri: Uri) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { it.readBytes() }
                }
                if (bytes == null || bytes.isEmpty()) {
                    busy = false
                    return@launch
                }
                val up = withContext(Dispatchers.IO) { Api.upload(bytes, "avatar.jpg", null) }
                val url = up.optString("url", "")
                if (url.isNotBlank()) {
                    withContext(Dispatchers.IO) { Api.profile(null, null, url) }
                    Toast.makeText(this@SettingsActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                    loadMe()
                }
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            } finally {
                busy = false
            }
        }
    }

    private fun prompt(titleRes: Int, initial: String, onOk: (String) -> Unit) {
        val d = resources.displayMetrics.density
        fun px(n: Float) = (n * d).toInt()
        val input = EditText(this).apply {
            setText(initial)
            setSingleLine(true)
            textSize = 15.5f
            setTextColor(Accent.col(this@SettingsActivity, R.color.text))
            setHintTextColor(Accent.col(this@SettingsActivity, R.color.sub))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 14f * d
                setColor(Accent.col(this@SettingsActivity, R.color.panel2))
                setStroke(px(1f), Accent.col(this@SettingsActivity, R.color.divider))
            }
            setPadding(px(14f), px(12f), px(14f), px(12f))
        }
        val box = FrameLayout(this).apply {
            setPadding(px(20f), px(12f), px(20f), px(4f))
            addView(input)
        }
        Ui.AccentBuilder(this)
            .setTitle(titleRes)
            .setView(box)
            .setPositiveButton(R.string.confirm) { _, _ -> onOk(input.text.toString().trim()) }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------- join by invite link (phase 11) ----------

    private fun askJoin() {
        val d = resources.displayMetrics.density
        val boxx = android.widget.LinearLayout(this)
        boxx.orientation = android.widget.LinearLayout.VERTICAL
        boxx.layoutDirection = View.LAYOUT_DIRECTION_RTL
        boxx.setPadding((18 * d).toInt(), (18 * d).toInt(), (18 * d).toInt(), (4 * d).toInt())
        val field = android.widget.EditText(this)
        field.hint = getString(R.string.join_hint)
        field.setSingleLine(true)
        Ui.surface(field, R.drawable.search_bg)
        field.setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (10 * d).toInt())
        field.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.text))
        field.setHintTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
        field.textSize = 15f
        boxx.addView(field)
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(getString(R.string.join_label))
            .setView(boxx)
            .setPositiveButton(getString(R.string.join_do)) { _, _ ->
                doJoin(field.text.toString().trim())
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun doJoin(key: String) {
        if (key.isEmpty()) return
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.joinByKey(key) }
                Toast.makeText(this@SettingsActivity, getString(R.string.joined_ok), Toast.LENGTH_SHORT).show()
                val id = res.optString("id", "")
                if (id.isNotEmpty()) {
                    val i = Intent(this@SettingsActivity, ChatActivity::class.java)
                    i.putExtra("chatId", id)
                    i.putExtra("title", res.optString("title", ""))
                    startActivity(i)
                }
            } catch (e: Exception) {
                Toast.makeText(this@SettingsActivity, e.message ?: "", Toast.LENGTH_LONG).show()
            }
        }
    }

    // ---------- JSON backup (phase 11) ----------

    private fun makeBackup() {
        Toast.makeText(this, getString(R.string.backup_working), Toast.LENGTH_SHORT).show()
        lifecycleScope.launch {
            try {
                val json = withContext(Dispatchers.IO) { Api.exportBackup() }
                val text = json.toString(2)
                val name = "messenger-backup-" + System.currentTimeMillis() + ".json"
                val where = withContext(Dispatchers.IO) { writeBackup(name, text) }
                Ui.AccentBuilder(this@SettingsActivity, R.style.AppDialog)
                    .setTitle(getString(R.string.backup_saved))
                    .setMessage(where)
                    .setPositiveButton(android.R.string.ok, null)
                    .show()
            } catch (e: Exception) {
                Toast.makeText(
                    this@SettingsActivity,
                    e.message ?: getString(R.string.backup_failed),
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    /** Saves into the public Downloads folder on Android 10+, app storage below that. */
    private fun writeBackup(name: String, text: String): String {
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            try {
                val values = android.content.ContentValues()
                values.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name)
                values.put(android.provider.MediaStore.Downloads.MIME_TYPE, "application/json")
                val uri = contentResolver.insert(
                    android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values
                )
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(text.toByteArray(Charsets.UTF_8))
                    }
                    return "Download/" + name
                }
            } catch (e: Exception) {
            }
        }
        val dir = getExternalFilesDir(null) ?: filesDir
        val file = java.io.File(dir, name)
        file.writeText(text, Charsets.UTF_8)
        return file.absolutePath
    }


    /**
     * The recovery phrase used to be buried at the bottom of the privacy page.
     * It now sits in the main settings list, with a live "not written down" hint.
     */
    private fun addRecoveryRow() {
        val anchor = findViewById<View>(R.id.row_privacy) ?: return
        val parent = anchor.parent as? android.view.ViewGroup ?: return
        if (parent.findViewById<View>(R.id.rr_root) != null) return
        val rowView = layoutInflater.inflate(R.layout.row_recovery, parent, false)
        parent.addView(rowView, parent.indexOfChild(anchor) + 1)
        rowView.setOnClickListener {
            startActivity(Intent(this, RecoveryActivity::class.java))
        }
        val sub = rowView.findViewById<TextView>(R.id.rr_sub)
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.recoveryState() }
                val has = res.optBoolean("hasPhrase", false)
                val ok = res.optBoolean("saved", false)
                sub.setText(
                    if (!has) R.string.recovery_none
                    else if (ok) R.string.recovery_saved
                    else R.string.recovery_not_saved
                )
                if (!has || !ok) {
                    sub.setTextColor(
                        androidx.core.content.ContextCompat.getColor(
                            this@SettingsActivity, R.color.danger
                        )
                    )
                }
            } catch (e: Exception) {
                // offline: the static hint stays
            }
        }
    }

    private fun addAdminRow() {
        val anchor = findViewById<View>(R.id.row_privacy) ?: return
        val parent = anchor.parent as? android.view.ViewGroup ?: return
        val existing = parent.findViewById<View>(R.id.ad_root)
        if (!Store.superAdmin) {
            if (existing != null) parent.removeView(existing)
            return
        }
        val rowView = existing ?: layoutInflater.inflate(R.layout.row_admin, parent, false).also {
            parent.addView(it, parent.indexOfChild(anchor))
            it.setOnClickListener {
                startActivity(Intent(this, AdminActivity::class.java))
            }
            Ui.press(it)
            Ui.paintAccent(it)
        }
        val badge = rowView.findViewById<TextView>(R.id.ad_badge)
        if (Store.openReports > 0) {
            badge.text = Presence.faNum(Store.openReports.toString())
            badge.setTextColor(android.graphics.Color.WHITE)
            badge.background = androidx.core.content.ContextCompat.getDrawable(this, R.drawable.pill_accent)
            badge.visibility = View.VISIBLE
        } else {
            badge.text = getString(R.string.admin_badge_super)
            badge.visibility = View.VISIBLE
        }
    }
}
