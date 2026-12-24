package ir.local.messenger

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Full page account recovery. Same visual language as the login screen (hero
 * logo, card, accent button), so the flow never drops the user into a bare
 * dialog any more. The 12 words can be typed, pasted, or imported from the
 * recovery .txt file the app hands out when the phrase is created.
 */
class RecoverActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_SERVER = "server"
        const val EXTRA_USER = "user"
    }

    private lateinit var card: View
    private lateinit var serverInput: EditText
    private lateinit var userInput: EditText
    private lateinit var wordsInput: EditText
    private lateinit var passInput: EditText
    private lateinit var countView: TextView
    private lateinit var errorView: TextView
    private lateinit var submitBtn: Button
    private lateinit var fileBtn: TextView
    private lateinit var backBtn: TextView
    private var busy = false

    private val pickFile =
        registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
            if (uri != null) importFile(uri)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_recover)

        /* The mark is excluded from the accent sweep, so a light palette can no
           longer flatten it into a white square. */
        findViewById<android.widget.ImageView>(R.id.rc_logo)?.let { mark ->
            mark.setTag(R.id.tag_accent_skip, true)
            mark.imageTintList = null
            mark.clearColorFilter()
        }
        val root = findViewById<View>(R.id.rc_root)
        Ui.edgeToEdge(this, root)
        Ui.paintAccent(root)
        Ui.insetPad(root, bottom = true)

        card = findViewById(R.id.rc_card)
        serverInput = findViewById(R.id.rc_server)
        userInput = findViewById(R.id.rc_user)
        wordsInput = findViewById(R.id.rc_words)
        passInput = findViewById(R.id.rc_pass)
        countView = findViewById(R.id.rc_count)
        errorView = findViewById(R.id.rc_error)
        submitBtn = findViewById(R.id.rc_submit)
        fileBtn = findViewById(R.id.rc_file)
        backBtn = findViewById(R.id.rc_back)

        val fromLogin = intent.getStringExtra(EXTRA_SERVER) ?: ""
        serverInput.setText(if (fromLogin.isNotBlank()) fromLogin else Store.server)
        userInput.setText(intent.getStringExtra(EXTRA_USER) ?: "")
        countView.text = getString(R.string.recover_count, 0)

        Ui.press(submitBtn, fileBtn, backBtn)
        Ui.tintBg(submitBtn, Ui.accent(this))

        wordsInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(e: android.text.Editable?) {
                val n = words(e?.toString() ?: "").size
                countView.text = getString(R.string.recover_count, n)
                countView.setTextColor(
                    if (n == 12) Ui.accent(this@RecoverActivity)
                    else ContextCompat.getColor(this@RecoverActivity, R.color.sub)
                )
                if (n == 12) Ui.pop(countView)
                if (errorView.visibility == View.VISIBLE) errorView.visibility = View.GONE
            }
        })

        fileBtn.setOnClickListener {
            try {
                pickFile.launch("*/*")
            } catch (e: Exception) {
                showError(getString(R.string.recover_file_bad))
            }
        }
        submitBtn.setOnClickListener { submit() }
        backBtn.setOnClickListener { finish() }

        /* soft staged entrance, same timing as the login screen */
        Ui.rise(findViewById(R.id.rc_logo_wrap), 0L)
        Ui.rise(findViewById(R.id.rc_title), 60L)
        Ui.rise(findViewById(R.id.rc_sub), 100L)
        Ui.rise(card, 150L)
        Ui.rise(backBtn, 220L)
    }

    override fun finish() {
        super.finish()
        if (App.animationsEnabled) overridePendingTransition(R.anim.nav_in_rev, R.anim.nav_out_rev)
    }

    /** Splits any pasted or imported text into clean recovery words. */
    private fun words(raw: String): List<String> =
        raw.split(Regex("[\\s\u060C,]+"))
            .map { it.trim().trim('.', ')', '(', '-', ':', '\u061B') }
            .filter { it.isNotBlank() && it.length >= 2 && !it.all { ch -> ch.isDigit() } }

    private fun importFile(uri: Uri) {
        try {
            val text = contentResolver.openInputStream(uri)?.use { input ->
                String(input.readBytes(), Charsets.UTF_8)
            } ?: ""
            if (text.isBlank()) return showError(getString(R.string.recover_file_bad))

            /* a username written as @name inside the file is picked up too */
            val at = Regex("@([A-Za-z0-9_]{3,32})").find(text)
            if (at != null && userInput.text.toString().isBlank()) {
                userInput.setText(at.groupValues[1])
            }

            /* prefer a line that holds exactly the 12 words */
            var chosen: List<String> = emptyList()
            for (line in text.split("\n")) {
                val w = words(line)
                if (w.size == 12) {
                    chosen = w
                    break
                }
            }
            if (chosen.isEmpty()) {
                val all = words(text.replace("\n", " ")).filter { !it.contains("@") }
                if (all.size >= 12) chosen = all.subList(all.size - 12, all.size)
            }
            if (chosen.size != 12) return showError(getString(R.string.recover_file_bad))

            wordsInput.setText(chosen.joinToString(" "))
            wordsInput.setSelection(wordsInput.text.length)
            errorView.visibility = View.GONE
            Ui.pop(fileBtn)
            Toast.makeText(this, getString(R.string.recover_file_ok), Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            showError(getString(R.string.recover_file_bad))
        }
    }

    private fun normalizeServer(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://" + s
        val bare = s.removePrefix("http://").removePrefix("https://").trimEnd('/')
        val rHost = bare.substringBefore("/").substringBefore(":")
        val rLocal = Regex("^\\d{1,3}(\\.\\d{1,3}){3}$").matches(rHost) ||
            rHost == "localhost" || rHost.endsWith(".local") || !rHost.contains(".")
        if (!Regex(":\\d+").containsMatchIn(bare) && rLocal) s = s.trimEnd('/') + ":3000"
        return s.trimEnd('/')
    }

    private fun submit() {
        if (busy) return
        val server = normalizeServer(serverInput.text.toString())
        if (server.isEmpty()) {
            Ui.shake(serverInput)
            return showError(getString(R.string.server_needed))
        }
        Store.server = server
        val username = userInput.text.toString().trim().trimStart('@')
        val list = words(wordsInput.text.toString())
        val pass = passInput.text.toString()
        if (username.isBlank()) {
            Ui.shake(userInput)
            return showError(getString(R.string.recover_bad_input))
        }
        if (list.size < 12) {
            Ui.shake(wordsInput)
            return showError(getString(R.string.recover_bad_input))
        }
        if (pass.length < 4) {
            Ui.shake(passInput)
            return showError(getString(R.string.recover_short_pass))
        }
        setBusy(true)
        val phrase = list.joinToString(" ")
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.recover(username, phrase, pass) }
                Store.saveSession(res)
                Store.pts = 0L
                val fresh = phraseOf(res)
                startActivity(Intent(this@RecoverActivity, MainActivity::class.java))
                if (fresh.isNotBlank()) {
                    val gate = Intent(this@RecoverActivity, RecoveryActivity::class.java)
                    gate.putExtra(RecoveryActivity.EXTRA_WORDS, fresh)
                    gate.putExtra(RecoveryActivity.EXTRA_FIRST, true)
                    startActivity(gate)
                }
                finishAffinity()
            } catch (e: Api.ApiError) {
                setBusy(false)
                Ui.shake(card)
                showError(e.message ?: getString(R.string.recover_failed))
            } catch (e: Exception) {
                setBusy(false)
                Ui.shake(card)
                showError(e.message ?: getString(R.string.recover_failed))
            }
        }
    }

    private fun phraseOf(o: JSONObject): String {
        val direct = o.optString("phrase", "")
        if (direct.isNotBlank()) return direct
        val rec = o.optJSONObject("recovery")
        if (rec != null) {
            val p = rec.optString("phrase", "")
            if (p.isNotBlank()) return p
        }
        val arr = o.optJSONArray("words") ?: return ""
        val sb = StringBuilder()
        for (i in 0 until arr.length()) {
            if (i > 0) sb.append(' ')
            sb.append(arr.optString(i))
        }
        return sb.toString().trim()
    }

    private fun setBusy(b: Boolean) {
        busy = b
        submitBtn.isEnabled = !b
        submitBtn.alpha = if (b) 0.6f else 1f
        if (b) Ui.pulse(submitBtn) else Ui.stopPulse(submitBtn)
    }

    private fun showError(msg: String) {
        errorView.text = msg
        if (errorView.visibility != View.VISIBLE) {
            errorView.visibility = View.VISIBLE
            Ui.rise(errorView, 0L)
        }
    }
}
