package ir.local.messenger

import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** change username screen with live validation */
class UsernameActivity : AppCompatActivity() {

    private lateinit var input: EditText
    private lateinit var status: TextView
    private lateinit var link: TextView

    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_username)

        input = findViewById(R.id.un_input)
        status = findViewById(R.id.un_status)
        link = findViewById(R.id.un_link)

        findViewById<View>(R.id.un_back).setOnClickListener { finish() }
        findViewById<View>(R.id.un_save).setOnClickListener { save() }

        val current = intent.getStringExtra("username") ?: ""
        input.setText(current)
        input.setSelection(input.text.length)

        input.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                paint()
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
        paint()
    }

    private fun value(): String = input.text.toString().trim().removePrefix("@")

    private fun valid(v: String): Boolean {
        if (v.length < 5) return false
        for (ch in v) {
            val ok = (ch in 'a'..'z') || (ch in 'A'..'Z') || (ch in '0'..'9') || ch == '_'
            if (!ok) return false
        }
        return true
    }

    private fun paint() {
        val v = value()
        if (v.isEmpty()) {
            status.text = getString(R.string.username_rule)
            status.setTextColor(ContextCompat.getColor(this, R.color.sub))
            link.visibility = View.GONE
            return
        }
        if (valid(v)) {
            status.text = getString(R.string.username_ok)
            status.setTextColor(ContextCompat.getColor(this, R.color.online))
            link.visibility = View.VISIBLE
            link.text = getString(R.string.username_link) + " " + Store.server + "/@" + v
        } else {
            status.text = getString(R.string.username_bad)
            status.setTextColor(ContextCompat.getColor(this, R.color.danger))
            link.visibility = View.GONE
        }
    }

    private fun save() {
        if (busy) return
        val v = value()
        if (!valid(v)) {
            paint()
            return
        }
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setUsername(v) }
                Toast.makeText(this@UsernameActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                finish()
            } catch (e: Exception) {
                val m = e.message
                if (m != null && m.isNotBlank()) {
                    Toast.makeText(this@UsernameActivity, m, Toast.LENGTH_SHORT).show()
                }
            } finally {
                busy = false
            }
        }
    }
}
