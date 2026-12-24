package ir.local.messenger

import android.content.Intent
import android.graphics.PorterDuff
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class EditChatActivity : AppCompatActivity() {

    private var chatId = ""
    private var chatType = "group"
    private var initialTitle = ""
    private var initialAbout = ""
    private var username = ""
    private var avatarUrl = ""
    private var busy = false

    private lateinit var avatarView: TextView
    private lateinit var nameField: EditText
    private lateinit var aboutField: EditText
    private lateinit var linkValue: TextView
    private lateinit var membersValue: TextView

    private var permsCard: View? = null
    private var permSend: androidx.appcompat.widget.SwitchCompat? = null
    private var permMedia: androidx.appcompat.widget.SwitchCompat? = null
    private var permAdd: androidx.appcompat.widget.SwitchCompat? = null
    private var permInfo: androidx.appcompat.widget.SwitchCompat? = null
    private var permPin: androidx.appcompat.widget.SwitchCompat? = null

    private var slowCard: View? = null
    private var slowSpinner: android.widget.Spinner? = null
    private val slowValues = intArrayOf(0, 10, 30, 60, 300, 900, 3600)
    private val slowLabels = arrayOf("Off", "10 seconds", "30 seconds", "1 minute", "5 minutes", "15 minutes", "1 hour")
    private var currentSlowMode = 0

    private val picker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val i = Intent(this, PhotoEditorActivity::class.java)
            i.putExtra(PhotoEditorActivity.EXTRA_URI, uri.toString())
            i.putExtra(PhotoEditorActivity.EXTRA_SQUARE, true)
            cropper.launch(i)
        }
    }

    private val cropper = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val edited = res.data?.getStringExtra(PhotoEditorActivity.EXTRA_URI)
        if (res.resultCode == RESULT_OK && edited != null) uploadAvatar(Uri.parse(edited))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_edit_chat)
        findViewById<android.view.View>(android.R.id.content).post { Ui.paintAccent(findViewById(android.R.id.content)) }

        chatId = intent.getStringExtra("chatId") ?: run { finish(); return }
        chatType = intent.getStringExtra("type") ?: "group"
        initialTitle = intent.getStringExtra("title") ?: ""
        initialAbout = intent.getStringExtra("about") ?: ""
        username = intent.getStringExtra("username") ?: ""

        avatarView = findViewById(R.id.ec_avatar)
        nameField = findViewById(R.id.ec_name)
        aboutField = findViewById(R.id.ec_about)
        linkValue = findViewById(R.id.ec_link_value)
        membersValue = findViewById(R.id.ec_members_value)

        permsCard = findViewById(R.id.ec_perms_card)
        permSend = findViewById(R.id.ec_perm_send)
        permMedia = findViewById(R.id.ec_perm_media)
        permAdd = findViewById(R.id.ec_perm_add)
        permInfo = findViewById(R.id.ec_perm_info)
        permPin = findViewById(R.id.ec_perm_pin)

        slowCard = findViewById(R.id.ec_slow_card)
        slowSpinner = findViewById(R.id.ec_slow_spinner)
        slowSpinner?.adapter = android.widget.ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, slowLabels)

        if (chatType == "channel") {
            permsCard?.visibility = View.GONE
            slowCard?.visibility = View.GONE
        }

        findViewById<View>(R.id.ec_back).setOnClickListener { finish() }
        findViewById<View>(R.id.ec_done).setOnClickListener { save() }
        findViewById<View>(R.id.ec_photo_btn).setOnClickListener { picker.launch("image/*") }
        avatarView.setOnClickListener { picker.launch("image/*") }
        findViewById<View>(R.id.ec_link_row).setOnClickListener { editLink() }
        findViewById<View>(R.id.ec_members_row).setOnClickListener {
            val i = Intent(this, MembersActivity::class.java)
            i.putExtra("chatId", chatId)
            i.putExtra("chatType", chatType)
            startActivity(i)
        }
        findViewById<View>(R.id.ec_delete_row).setOnClickListener { confirmLeave() }
        findViewById<TextView>(R.id.ec_delete_label).setText(
            if (chatType == "channel") R.string.leave_channel else R.string.edit_chat_delete
        )

        nameField.setText(initialTitle)
        aboutField.setText(initialAbout)
        paintAvatar()
        paintLink()
        load()
    }

    private fun paintAvatar() {
        val t = nameField.text.toString().ifBlank { initialTitle }
        avatarView.text = if (t.isNotBlank()) t.substring(0, 1) else "?"
        Ui.avatarPaint(avatarView, chatId)
        if (avatarUrl.isNotBlank()) Media.avatarInto(avatarView, avatarUrl, avatarView.text.toString())
    }

    private fun paintLink() {
        linkValue.text = if (username.isBlank()) "\u2014" else "@" + username
    }

    private fun load() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.chatFull(chatId) }
                val chat = res.optJSONObject("chat") ?: res
                initialTitle = chat.optString("title", initialTitle)
                initialAbout = chat.optString("about", initialAbout)
                username = chat.optString("username", username)
                avatarUrl = chat.optString("avatar", "")
                if (nameField.text.isNullOrBlank()) nameField.setText(initialTitle)
                if (aboutField.text.isNullOrBlank()) aboutField.setText(initialAbout)
                val count = chat.optJSONArray("members")?.length() ?: 0
                if (count > 0) membersValue.text = Presence.faNum(count.toString())

                val perms = res.optJSONObject("perms") ?: chat.optJSONObject("perms")
                permSend?.isChecked = perms?.optBoolean("sendMessages", true) ?: true
                permMedia?.isChecked = perms?.optBoolean("sendMedia", true) ?: true
                permAdd?.isChecked = perms?.optBoolean("addMembers", true) ?: true
                permInfo?.isChecked = perms?.optBoolean("changeInfo", false) ?: false
                permPin?.isChecked = perms?.optBoolean("pinMessages", false) ?: false

                currentSlowMode = chat.optInt("slowMode", 0)
                val slowIdx = slowValues.indexOf(currentSlowMode).coerceAtLeast(0)
                slowSpinner?.setSelection(slowIdx)

                paintAvatar()
                paintLink()
            } catch (e: Exception) {
            }
        }
    }

    private fun editLink() {
        val input = EditText(this)
        input.setText(username)
        input.setSingleLine(true)
        val pad = (16 * resources.displayMetrics.density).toInt()
        val box = android.widget.FrameLayout(this)
        box.setPadding(pad, pad / 2, pad, 0)
        box.addView(input)
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.edit_chat_link)
            .setView(box)
            .setPositiveButton(R.string.confirm) { _, _ ->
                val v = input.text.toString().trim().removePrefix("@")
                run("link") { Api.chatSettings(chatId, null, v) }
                username = v
                paintLink()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun confirmLeave() {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(if (chatType == "channel") R.string.leave_channel else R.string.edit_chat_delete)
            .setPositiveButton(R.string.confirm) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.leave(chatId) }
                        val i = Intent(this@EditChatActivity, MainActivity::class.java)
                        i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        startActivity(i)
                        finish()
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun uploadAvatar(uri: Uri) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { it.readBytes() }
                } ?: throw Exception(getString(R.string.media_load_failed))
                val up = withContext(Dispatchers.IO) { Api.upload(bytes, "chat.jpg", null) }
                val url = up.optString("url", "")
                if (url.isNotBlank()) {
                    withContext(Dispatchers.IO) { Api.updateChat(chatId, null, url) }
                    avatarUrl = url
                    paintAvatar()
                    toast(getString(R.string.saved_ok))
                }
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                busy = false
            }
        }
    }

    private fun save() {
        val name = nameField.text.toString().trim()
        val about = aboutField.text.toString().trim()
        if (name.isEmpty()) {
            toast(getString(R.string.empty_group_name))
            return
        }
        val permsObj = if (chatType != "channel") {
            org.json.JSONObject().apply {
                put("sendMessages", permSend?.isChecked ?: true)
                put("sendMedia", permMedia?.isChecked ?: true)
                put("addMembers", permAdd?.isChecked ?: true)
                put("changeInfo", permInfo?.isChecked ?: false)
                put("pinMessages", permPin?.isChecked ?: false)
            }
        } else null
        val chosenSlowMode = if (chatType != "channel") {
            val sel = slowSpinner?.selectedItemPosition ?: 0
            slowValues.getOrElse(sel) { 0 }
        } else null

        lifecycleScope.launch {
            try {
                if (name != initialTitle) withContext(Dispatchers.IO) { Api.updateChat(chatId, name, null) }
                withContext(Dispatchers.IO) {
                    Api.chatSettings(
                        chatId = chatId,
                        about = about,
                        username = null,
                        perms = permsObj,
                        slowMode = chosenSlowMode
                    )
                }
                initialTitle = name
                initialAbout = about
                toast(getString(R.string.edit_chat_saved))
                finish()
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    private fun run(tag: String, block: () -> Unit) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { block() }
                toast(getString(R.string.saved_ok))
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    private fun toast(t: String?) {
        Toast.makeText(this, t ?: "", Toast.LENGTH_SHORT).show()
    }
}
