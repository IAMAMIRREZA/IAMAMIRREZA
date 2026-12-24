package ir.local.messenger

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

class LoginActivity : AppCompatActivity() {

    private var registerMode = false
    private var busy = false
    private lateinit var twoStepInput: EditText
    private var recoveryLink: TextView? = null
    private var twoStepToggle: TextView? = null
    private var passwordToggle: android.widget.CheckBox? = null

    private lateinit var serverInput: EditText
    private lateinit var nameInput: EditText
    private lateinit var userInput: EditText
    private lateinit var passInput: EditText
    private lateinit var submitBtn: Button
    private lateinit var toggleBtn: TextView
    private lateinit var testBtn: TextView
    private lateinit var errorView: TextView

    private lateinit var phoneRow: View
    private lateinit var phoneNote: View
    private lateinit var phoneInput: EditText
    private lateinit var phoneCountry: android.widget.Spinner

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Store.isLoggedIn) {
            goMain()
            return
        }

        setContentView(R.layout.activity_login)
        Ui.edgeToEdge(this, findViewById(R.id.login_root))
        Ui.insetPad(findViewById(R.id.login_col), top = true, bottom = true, ime = true)
        registerMode = savedInstanceState?.getBoolean("registerMode", false) ?: false

        /* The mark is excluded from the accent sweep, so a light palette can no
           longer flatten it into a white square. */
        findViewById<android.widget.ImageView>(R.id.logo_img)?.let { mark ->
            mark.setTag(R.id.tag_accent_skip, true)
            mark.imageTintList = null
            mark.clearColorFilter()
        }

        serverInput = findViewById(R.id.server_input)
        nameInput = findViewById(R.id.name_input)
        userInput = findViewById(R.id.user_input)
        passInput = findViewById(R.id.pass_input)
        submitBtn = findViewById(R.id.submit_btn)
        toggleBtn = findViewById(R.id.toggle_btn)
        testBtn = findViewById(R.id.test_btn)
        errorView = findViewById(R.id.error_view)

        phoneRow = findViewById(R.id.phone_row)
        phoneNote = findViewById(R.id.phone_note)
        phoneInput = findViewById(R.id.phone_input)
        phoneCountry = findViewById(R.id.phone_country)
        val names = Phone.LIST.map { it.label() + "  +" + it.dial }
        val ad = android.widget.ArrayAdapter(this, android.R.layout.simple_spinner_item, names)
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        phoneCountry.adapter = ad
        phoneCountry.setSelection(Phone.LIST.indexOf(Phone.guess()).coerceAtLeast(0))

        if (savedInstanceState == null) serverInput.setText(Store.server)
        serverInput.hint = getString(R.string.nui_server_hint)
        serverInput.maxLines = 1
        userInput.maxLines = 1
        userInput.inputType = android.text.InputType.TYPE_CLASS_TEXT
        passInput.maxLines = 1
        passInput.isSaveEnabled = false
        passInput.inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        passInput.transformationMethod = BulletPasswordTransformationMethod()
        passInput.imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_DONE
        passInput.setOnEditorActionListener { _, action, event ->
            if (action == android.view.inputmethod.EditorInfo.IME_ACTION_DONE ||
                event?.keyCode == android.view.KeyEvent.KEYCODE_ENTER && event.action == android.view.KeyEvent.ACTION_UP) {
                submit(); true
            } else false
        }
        errorView.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        addVerificationControls()
        for (field in listOf(serverInput, nameInput, userInput, phoneInput, passInput, twoStepInput)) {
            field.minHeight = (52 * resources.displayMetrics.density).toInt()
            field.layoutParams = field.layoutParams.apply { height = android.view.ViewGroup.LayoutParams.WRAP_CONTENT }
            field.setPadding(field.paddingLeft, (12 * resources.displayMetrics.density).toInt(), field.paddingRight, (12 * resources.displayMetrics.density).toInt())
        }
        paintMode()

        toggleBtn.setOnClickListener {
            if (busy) return@setOnClickListener
            registerMode = !registerMode
            paintMode()
        }

        testBtn.setOnClickListener { testConnection() }
        submitBtn.setOnClickListener { submit() }

        val holder = toggleBtn.parent as? android.view.ViewGroup
        if (holder != null) {
            val link = TextView(this)
            recoveryLink = link
            link.text = getString(R.string.recover_entry)
            link.textSize = 13.5f
            link.gravity = android.view.Gravity.CENTER
            link.setTextColor(Ui.accent(this))
            val d = resources.displayMetrics.density
            link.setPadding(0, (12 * d).toInt(), 0, (4 * d).toInt())
            Ui.press(link)
            link.setOnClickListener {
                if (busy) return@setOnClickListener
                val ri = Intent(this, RecoverActivity::class.java)
                ri.putExtra(RecoverActivity.EXTRA_SERVER, serverInput.text.toString())
                ri.putExtra(RecoverActivity.EXTRA_USER, userInput.text.toString().trim())
                startActivity(ri)
                if (Ui.animationsEnabled) overridePendingTransition(R.anim.nav_in, R.anim.nav_out)
            }
            /* the old compact dialog is still one long press away */
            link.setOnLongClickListener {
                if (busy) return@setOnLongClickListener true
                recoverDialog()
                true
            }
            holder.addView(link, holder.indexOfChild(toggleBtn) + 1)
            if (Ui.animationsEnabled) {
                link.alpha = 0f
                link.animate().alpha(1f).setStartDelay(220L).setDuration(280L).start()
            }
        }
    }

    private fun paintMode() {
        nameInput.visibility = if (registerMode) View.VISIBLE else View.GONE
        phoneRow.visibility = if (registerMode) View.VISIBLE else View.GONE
        phoneNote.visibility = if (registerMode) View.VISIBLE else View.GONE
        twoStepInput.visibility = View.GONE
        twoStepToggle?.visibility = if (registerMode) View.GONE else View.VISIBLE
        twoStepInput.text.clear()
        submitBtn.setText(if (registerMode) R.string.register else R.string.login)
        toggleBtn.setText(if (registerMode) R.string.have_account_login else R.string.no_account_register)
        errorView.visibility = View.GONE
        Ui.readable(findViewById(R.id.login_root))
    }

    private fun addVerificationControls() {
        val parent = passInput.parent as? android.widget.LinearLayout ?: return
        val d = resources.displayMetrics.density
        passwordToggle = android.widget.CheckBox(this).apply {
            setText(R.string.nui_show_password); textSize = 14f
            minimumHeight = (48 * d).toInt()
            isChecked = false
            setOnCheckedChangeListener { _, show ->
                val cursor = passInput.selectionStart
                passInput.transformationMethod = if (show) null else BulletPasswordTransformationMethod()
                passInput.setSelection(cursor.coerceIn(0, passInput.text.length))
            }
        }
        twoStepInput = EditText(this).apply {
            hint = getString(R.string.nui_two_step_hint)
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine(true); isSaveEnabled = false; visibility = View.GONE
            imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_DONE
            setOnEditorActionListener { _, action, _ ->
                if (action == android.view.inputmethod.EditorInfo.IME_ACTION_DONE) { submit(); true } else false
            }
        }
        twoStepToggle = TextView(this).apply {
            setText(R.string.nui_use_two_step); textSize = 14f
            setTextColor(Ui.accent(this@LoginActivity)); minimumHeight = (48 * d).toInt()
            gravity = android.view.Gravity.CENTER_VERTICAL
            setOnClickListener {
                twoStepInput.visibility = if (twoStepInput.visibility == View.VISIBLE) View.GONE else View.VISIBLE
                if (twoStepInput.visibility == View.VISIBLE) twoStepInput.requestFocus() else twoStepInput.text.clear()
            }
        }
        val at = parent.indexOfChild(passInput) + 1
        parent.addView(passwordToggle, at)
        parent.addView(twoStepToggle, at + 1)
        parent.addView(twoStepInput, at + 2, android.widget.LinearLayout.LayoutParams(-1, -2))
        Ui.paintAccent(parent)
    }

    /** Explicit HTTP is respected; public hosts without a scheme default to HTTPS. */
    private fun normalizeServer(raw: String): String {
        val value = raw.trim()
        if (value.isBlank() || value.any { it.isWhitespace() }) return ""
        return try {
            val explicit = value.contains("://")
            var uri = java.net.URI(if (explicit) value else "https://" + value)
            val host = uri.host ?: return ""
            if (uri.userInfo != null || uri.query != null || uri.fragment != null) return ""
            val scheme = uri.scheme.lowercase(java.util.Locale.ROOT)
            if (scheme != "https" && scheme != "http") return ""
            if (uri.port != -1 && uri.port !in 1..65535) return ""
            val local = Regex("^\\d{1,3}(\\.\\d{1,3}){3}$").matches(host) || host.contains(':') ||
                host == "localhost" || host.endsWith(".local", true) || !host.contains('.')
            if (!explicit && local) uri = java.net.URI("http", null, host, if (uri.port < 0) 3000 else uri.port, uri.path, null, null)
            uri.toString().trimEnd('/')
        } catch (_: Exception) { "" }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putBoolean("registerMode", registerMode)
        super.onSaveInstanceState(outState)
    }

    override fun onBackPressed() {
        if (busy) return
        if (Accounts.cancelAdd(this)) { finish(); return }
        super.onBackPressed()
    }

    private fun friendlyError(e: Exception): String = when (e) {
        is UnknownHostException -> getString(R.string.err_host_not_found)
        is ConnectException -> getString(R.string.err_conn_refused)
        is SocketTimeoutException -> getString(R.string.err_conn_timeout)
        else -> getString(R.string.err_conn_failed, e.message ?: getString(R.string.err_unknown))
    }

    private fun testConnection() {
        if (busy) return
        val server = normalizeServer(serverInput.text.toString())
        if (server.isEmpty()) { serverInput.error = getString(R.string.nui_server_invalid); serverInput.requestFocus(); return }

        serverInput.setText(server)
        Store.server = server
        setBusy(true)
        testBtn.text = getString(R.string.checking)
        errorView.visibility = View.GONE

        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.call("health", null, "GET", 8000) }
                val users = res.optInt("users", -1)
                val ver = Ui.number(res.optString("version", "?"))
                showOk(
                    if (users >= 0) getString(R.string.server_ok_users, ver, Ui.number(users.toString()))
                    else getString(R.string.server_ok, ver)
                )
            } catch (e: Api.ApiError) {
                showError(getString(R.string.server_http_error, e.status))
            } catch (e: Exception) {
                showError(friendlyError(e))
            } finally {
                setBusy(false)
                testBtn.text = getString(R.string.test_connection)
            }
        }
    }

    private fun submit() {
        if (busy) return
        val signingUp = registerMode
        val secondPassword = twoStepInput.text.toString().takeIf { twoStepInput.visibility == View.VISIBLE }
        val server = normalizeServer(serverInput.text.toString())
        val username = userInput.text.toString().trim().removePrefix("@")
        val password = passInput.text.toString()
        val name = nameInput.text.toString().trim()

        if (server.isEmpty()) { serverInput.error = getString(R.string.nui_server_invalid); serverInput.requestFocus(); return }
        if (username.isBlank()) { userInput.error = getString(R.string.creds_needed); userInput.requestFocus(); return }
        if (password.isBlank()) { passInput.error = getString(R.string.creds_needed); passInput.requestFocus(); return }
        if (registerMode && name.isBlank()) return showError(getString(R.string.display_name_needed))

        var phoneE164 = ""
        var phoneIso = ""
        if (registerMode) {
            val country = Phone.LIST.getOrNull(phoneCountry.selectedItemPosition) ?: Phone.LIST[0]
            val r = Phone.read(country, phoneInput.text.toString())
            if (!r.ok) return showError(Phone.errorText(this, r))
            if (!r.empty) { phoneE164 = r.e164; phoneIso = r.iso }
        }

        serverInput.setText(server)
        Store.server = server
        setBusy(true)

        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) {
                    if (signingUp) Api.register(name, username, password, phoneE164, phoneIso)
                    else Api.login(username, password, secondPassword)
                }
                Store.saveSession(res)
                Accounts.remember(this@LoginActivity)
                /* Signing in *is* an identity check, so the passcode screen
                   must not stack on top of the handoff. It used to: this
                   activity starts the main screen and finishes in the same
                   frame, the lifecycle callback fired the lock gate against an
                   activity that was already going away, and signing back into
                   an account that had a passcode set crashed on the first
                   launch and behaved on the second. */
                AppLock.unlocked = true
                Store.pts = 0L
                val phrase = phraseOf(res)
                startActivity(Intent(this@LoginActivity, MainActivity::class.java))
                if (phrase.isNotBlank()) {
                    val gate = Intent(this@LoginActivity, RecoveryActivity::class.java)
                    gate.putExtra(RecoveryActivity.EXTRA_WORDS, phrase)
                    gate.putExtra(RecoveryActivity.EXTRA_FIRST, true)
                    startActivity(gate)
                }
                finish()
            } catch (e: Api.ApiError) {
                setBusy(false)
                showError(e.message ?: getString(R.string.err_unknown))
                if (!signingUp && e.status == 403) {
                    val reason = (e.message ?: "").lowercase(java.util.Locale.ROOT)
                    if (reason.contains("two-step") || reason.contains("two step") || reason.contains("دومرحله")) {
                        twoStepInput.visibility = View.VISIBLE
                        twoStepInput.requestFocus()
                    }
                }
            } catch (e: Exception) {
                setBusy(false)
                showError(friendlyError(e))
            }
        }
    }

    private fun recoverDialog() {
        val d = resources.displayMetrics.density
        val pad = (20 * d).toInt()
        val box = android.widget.LinearLayout(this)
        box.orientation = android.widget.LinearLayout.VERTICAL
        box.setPadding(pad, (8 * d).toInt(), pad, 0)

        val user = EditText(this)
        user.hint = getString(R.string.username_hint)
        user.setSingleLine(true)
        user.setText(userInput.text.toString().trim())
        box.addView(user)

        val words = EditText(this)
        words.hint = getString(R.string.recover_words_hint)
        words.minLines = 3
        words.gravity = android.view.Gravity.TOP or android.view.Gravity.START
        box.addView(words)

        val pass = EditText(this)
        pass.hint = getString(R.string.recover_newpass_hint)
        pass.setSingleLine(true)
        pass.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        box.addView(pass)

        val count = TextView(this)
        count.textSize = 12f
        count.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
        count.setPadding(0, (6 * d).toInt(), 0, 0)
        count.text = getString(R.string.recover_count, 0)
        box.addView(count)

        words.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(s: android.text.Editable?) {
                val n = (s?.toString() ?: "").trim().split(Regex("\\s+"))
                    .filter { w -> w.isNotBlank() }.size
                count.text = getString(R.string.recover_count, n)
                count.setTextColor(
                    if (n == 12) Ui.accent(this@LoginActivity)
                    else androidx.core.content.ContextCompat.getColor(this@LoginActivity, R.color.sub)
                )
                if (n == 12) Ui.pop(count)
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })

        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.recover_title)
            .setView(box)
            .setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.recover_do) { _, _ ->
                doRecover(
                    user.text.toString().trim().trimStart('@'),
                    words.text.toString().trim(),
                    pass.text.toString()
                )
            }
            .show()
    }

    private fun doRecover(username: String, phrase: String, newPass: String) {
        if (busy) return
        val server = normalizeServer(serverInput.text.toString())
        if (server.isEmpty()) { serverInput.error = getString(R.string.nui_server_invalid); serverInput.requestFocus(); return }
        Store.server = server
        val n = phrase.split(Regex("\\s+")).filter { w -> w.isNotBlank() }.size
        if (username.isBlank() || n < 12) return showError(getString(R.string.recover_bad_input))
        if (newPass.length < 4) return showError(getString(R.string.recover_short_pass))
        setBusy(true)
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.recover(username, phrase, newPass) }
                Store.saveSession(res)
                Accounts.remember(this@LoginActivity)
                /* Signing in *is* an identity check, so the passcode screen
                   must not stack on top of the handoff. It used to: this
                   activity starts the main screen and finishes in the same
                   frame, the lifecycle callback fired the lock gate against an
                   activity that was already going away, and signing back into
                   an account that had a passcode set crashed on the first
                   launch and behaved on the second. */
                AppLock.unlocked = true
                Store.pts = 0L
                val fresh = phraseOf(res)
                startActivity(Intent(this@LoginActivity, MainActivity::class.java))
                if (fresh.isNotBlank()) {
                    val gate = Intent(this@LoginActivity, RecoveryActivity::class.java)
                    gate.putExtra(RecoveryActivity.EXTRA_WORDS, fresh)
                    gate.putExtra(RecoveryActivity.EXTRA_FIRST, true)
                    startActivity(gate)
                }
                finish()
            } catch (e: Api.ApiError) {
                setBusy(false)
                showError(e.message ?: getString(R.string.recover_failed))
            } catch (e: Exception) {
                setBusy(false)
                showError(friendlyError(e))
            }
        }
    }

    private fun setBusy(b: Boolean) {
        busy = b
        for (view in listOf(serverInput, nameInput, userInput, passInput, phoneInput, phoneCountry,
            toggleBtn, testBtn, twoStepInput, twoStepToggle, passwordToggle, recoveryLink)) view?.isEnabled = !b
        submitBtn.isEnabled = !b
        submitBtn.alpha = if (b) 0.6f else 1f
        submitBtn.text = if (b) getString(R.string.connecting)
        else getString(if (registerMode) R.string.register else R.string.login)
    }

    private fun showError(msg: String) {
        errorView.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.danger))
        errorView.text = msg
        errorView.visibility = View.VISIBLE
        if (Ui.animationsEnabled) {
            val dx = 9f * resources.displayMetrics.density
            errorView.translationX = 0f
            errorView.animate().translationX(dx).setDuration(50L).withEndAction {
                errorView.animate().translationX(-dx).setDuration(60L).withEndAction {
                    errorView.animate().translationX(0f).setDuration(60L).start()
                }.start()
            }.start()
        }
    }

    private fun showOk(msg: String) {
        errorView.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.online))
        errorView.text = msg
        errorView.visibility = View.VISIBLE
    }

    /** The register response carries the 12 recovery words exactly once. */
    private fun phraseOf(res: org.json.JSONObject): String {
        val direct = res.optString("recoveryPhrase", "")
        if (direct.isNotBlank()) return direct.trim()
        val arr = res.optJSONArray("recoveryWords") ?: return ""
        val list = ArrayList<String>()
        var i = 0
        while (i < arr.length()) { list.add(arr.optString(i, "")); i += 1 }
        return list.filter { w -> w.isNotBlank() }.joinToString(" ")
    }

    private fun goMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    class BulletPasswordTransformationMethod : android.text.method.PasswordTransformationMethod() {
        override fun getTransformation(source: CharSequence, view: View): CharSequence {
            return PasswordCharSequence(source)
        }

        private class PasswordCharSequence(private val source: CharSequence) : CharSequence {
            override val length: Int get() = source.length
            override fun get(index: Int): Char = '•'
            override fun subSequence(startIndex: Int, endIndex: Int): CharSequence =
                PasswordCharSequence(source.subSequence(startIndex, endIndex))
        }
    }
}
