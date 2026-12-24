package ir.local.messenger

import android.app.AlertDialog
import android.content.Intent
import android.graphics.PorterDuff
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class ProfileActivity : AppCompatActivity() {

    private val wallpaperLauncher = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri: android.net.Uri? ->
        if (uri != null) {
            val local = ChatWallpaperController.saveGalleryUriLocally(this, uri, "wp_$chatId")
            if (local != null) {
                ChatWallpaperController.openWallpaperPreview(this, lifecycleScope, chatId, chatTitle, local) {}
            }
        }
    }

    private var chatId = ""
    private var chatTitle = ""
    private var chatType = "private"
    private var muted = false
    private var admin = false
    private var creatorId = ""
    private val peerPhotos = ArrayList<String>()

    private lateinit var avatarView: TextView
    private lateinit var titleView: TextView
    private lateinit var subView: TextView
    private lateinit var usernameView: TextView
    private lateinit var aboutView: TextView
    private lateinit var membersBox: LinearLayout
    private lateinit var membersHead: TextView
    private lateinit var addMemberView: TextView
    private lateinit var muteIcon: ImageView
    private lateinit var muteLabel: TextView
    private lateinit var leaveLabel: TextView
    private lateinit var editBtn: ImageView

    private var mediaCard: android.widget.LinearLayout? = null
    private var mediaTabsRow: android.widget.LinearLayout? = null
    private var mediaBody: android.widget.LinearLayout? = null
    private val mediaPhotos = java.util.ArrayList<JSONObject>()
    private val mediaStories = java.util.ArrayList<StoryItem>()
    private val mediaFiles = java.util.ArrayList<JSONObject>()
    private val mediaVoices = java.util.ArrayList<JSONObject>()
    private val mediaLinks = java.util.ArrayList<JSONObject>()
    private var mediaTab = 0
    private var mediaColumns = 3

    private var headerBox: View? = null
    private var collapsedHeader: View? = null
    private var expandedHeader: View? = null
    private var expandedImage: ImageView? = null
    private var expandedTitle: TextView? = null
    private var expandedSub: TextView? = null
    private var expandedDashes: LinearLayout? = null
    private var expandedBack: View? = null
    private var expandedZoom: View? = null
    private var isPhotoExpanded = false
    private var expandedPhotoIndex = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_profile)
        findViewById<android.view.View>(android.R.id.content).post { Ui.paintAccent(findViewById(android.R.id.content)) }

        chatId = intent.getStringExtra("chatId") ?: ""
        chatTitle = intent.getStringExtra("title") ?: ""

        avatarView = findViewById(R.id.p_avatar)
        titleView = findViewById(R.id.p_title)
        subView = findViewById(R.id.p_sub)
        usernameView = findViewById(R.id.p_username)
        aboutView = findViewById(R.id.p_about)
        membersBox = findViewById(R.id.p_members)
        membersHead = findViewById(R.id.p_members_head)
        addMemberView = findViewById(R.id.p_add_member)
        muteIcon = findViewById(R.id.act_mute_icon)
        muteLabel = findViewById(R.id.act_mute_label)
        leaveLabel = findViewById(R.id.act_leave_label)
        editBtn = findViewById(R.id.p_edit)
        val manageBtn = findViewById<ImageView>(R.id.p_manage)
        manageBtn?.setOnClickListener { GroupAdmin.open(this, chatId, chatType) }
        Ui.press(manageBtn)

        titleView.text = chatTitle
        tintActions()
        setupHeaderMorph()
        if (savedInstanceState == null && Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled) {
            val header = findViewById<View>(R.id.p_collapsed_header)
            header.alpha = 0f
            header.scaleX = .97f
            header.scaleY = .97f
            header.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(260L)
                .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
        }

        findViewById<View>(R.id.p_back).setOnClickListener { finish() }
        findViewById<View>(R.id.act_message).setOnClickListener { openChat() }
        findViewById<View>(R.id.act_call).setOnClickListener { placeCall(false) }
        findViewById<View>(R.id.act_video).setOnClickListener { placeCall(true) }
        findViewById<View>(R.id.act_secret).setOnClickListener { openSecretChat() }
        findViewById<View>(R.id.act_contact).setOnClickListener { toggleContact() }
        findViewById<View>(R.id.act_mute).setOnClickListener { toggleMute() }
        findViewById<View>(R.id.act_clear).setOnClickListener {
            confirm(R.string.clear_history) { clearHistory() }
        }
        findViewById<View>(R.id.act_leave).setOnClickListener {
            confirm(if (chatType == "private") R.string.delete_chat else R.string.leave_group) { leave() }
        }
        editBtn.setOnClickListener {
            if (chatType == "private") {
                prompt(R.string.edit, chatTitle) { v -> renameChat(v) }
            } else {
                val i = Intent(this, EditChatActivity::class.java)
                i.putExtra("chatId", chatId)
                i.putExtra("type", chatType)
                i.putExtra("title", chatTitle)
                i.putExtra("about", plain(aboutView.text.toString()))
                i.putExtra("username", plain(usernameView.text.toString()).removePrefix("@"))
                startActivity(i)
            }
        }
        findViewById<View>(R.id.p_username_row).setOnClickListener {
            if (admin && chatType != "private") {
                prompt(R.string.username_label, plain(usernameView.text.toString())) { v -> saveUsername(v) }
            }
        }
        findViewById<View>(R.id.p_about_row).setOnClickListener {
            if (admin && chatType != "private") {
                prompt(R.string.about_label, plain(aboutView.text.toString())) { v -> saveAbout(v) }
            }
        }
        addMemberView.setOnClickListener {
            val i = Intent(this, NewGroupActivity::class.java)
            i.putExtra("addTo", chatId)
            startActivity(i)
        }

        findViewById<View>(R.id.p_wallpaper_row)?.setOnClickListener {
            showWallpaperPicker()
        }

    }

    override fun onResume() {
        super.onResume()
        loadChat()
    }

    private fun plain(s: String): String {
        if (s == "\u2014") return ""
        return s.removePrefix("@")
    }

    /** \u06f1\u06f2\u066b\u06f7\u06f2 \u2014 \u0635\u0641\u062d\u0647\u0654 \u06a9\u0627\u0645\u0644\u0650 \u0641\u0647\u0631\u0633\u062a\u0650 \u0627\u0639\u0636\u0627/\u0645\u0634\u062a\u0631\u06a9\u06cc\u0646 */
    private fun openMembers() {
        val i = Intent(this, MembersActivity::class.java)
        i.putExtra("chatId", chatId)
        i.putExtra("chatType", chatType)
        startActivity(i)
    }

    private fun tintActions() {
        val c = Ui.accent(this)
        findViewById<ImageView>(R.id.act_message_icon).setColorFilter(c)
        findViewById<ImageView>(R.id.act_call_icon).setColorFilter(c)
        findViewById<ImageView>(R.id.act_video_icon).setColorFilter(c)
        findViewById<ImageView>(R.id.act_secret_icon).setColorFilter(c)
        findViewById<ImageView>(R.id.act_contact_icon).setColorFilter(c)
        findViewById<ImageView>(R.id.act_clear_icon).setColorFilter(c)
        muteIcon.setColorFilter(c)
        val d = ContextCompat.getColor(this, R.color.danger)
        findViewById<ImageView>(R.id.act_leave_icon).setColorFilter(d)
        leaveLabel.setTextColor(d)
    }


    private fun loadChat() {
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.chats() }
                var found: JSONObject? = null
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    if (o.optString("id") == chatId) {
                        found = o
                        break
                    }
                }
                val c = found
                if (c != null) bind(c)
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun bind(c: JSONObject) {
        chatType = c.optString("type", "private")
        chatTitle = c.optString("title", chatTitle)
        muted = c.optBoolean("muted", false)
        creatorId = c.optString("creatorId", "").ifBlank { c.optString("ownerId", "") }
        val isOwner = (creatorId.isNotBlank() && creatorId == Store.userId) || (c.optString("ownerId") == Store.userId)
        admin = c.optBoolean("isAdmin", false) || c.optBoolean("isCreator", false) || isOwner || Store.superAdmin
        peerBlocked = c.optBoolean("blocked", false)
        val peer = c.optJSONObject("peer")

        titleView.text = chatTitle
        avatarView.text = if (chatTitle.isNotEmpty()) chatTitle.substring(0, 1) else "?"
        Ui.avatarPaint(avatarView, chatId)

        peerPhotos.clear()
        val arr = peer?.optJSONArray("photos")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val url = arr.optJSONObject(i)?.optString("url", "") ?: ""
                if (url.isNotBlank()) peerPhotos.add(url)
            }
        }
        val single = if (peer != null) peer.optString("avatar", "") else c.optString("avatar", "")
        if (peerPhotos.isEmpty() && single.isNotBlank()) peerPhotos.add(single)
        val initial = if (chatTitle.isNotEmpty()) chatTitle.substring(0, 1) else "?"
        Media.avatarInto(avatarView, peerPhotos.firstOrNull() ?: "", initial)
        avatarView.isClickable = true
        Ui.press(avatarView)
        avatarView.setOnClickListener {
            expandPhoto()
        }

        subView.text = when (chatType) {
            "private" -> {
                if (peer != null) {
                    val online = peer.optBoolean("online", false)
                    val lastSeen = peer.optLong("lastSeen", 0L)
                    Presence.text(this, online, lastSeen)
                } else ""
            }
            "channel" -> getString(R.string.channel_kind)
            "saved" -> getString(R.string.saved_messages)
            else -> getString(R.string.group_kind)
        }

        val uname = if (chatType == "private" && peer != null) peer.optString("username", "") else c.optString("username", "")
        usernameView.text = if (uname.isBlank()) "\u2014" else "@" + uname
        val unameRow = findViewById<View>(R.id.p_username_row)
        if (uname.isNotBlank()) {
            val copyUname = {
                val clip = getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                clip?.setPrimaryClip(android.content.ClipData.newPlainText("username", "@$uname"))
                val isEn = Ui.locale(this).language == "en"
                val msg = if (isEn) "Username copied to clipboard" else "\u0646\u0627\u0645 \u06a9\u0627\u0631\u0628\u0631\u06cc \u06a9\u067e\u06cc \u0634\u062f"
                android.widget.Toast.makeText(this@ProfileActivity, msg, android.widget.Toast.LENGTH_SHORT).show()
            }
            unameRow.isClickable = true
            unameRow.setOnLongClickListener { copyUname(); true }
            if (chatType == "private") {
                unameRow.setOnClickListener { copyUname() }
            } else if (admin && (chatType == "group" || chatType == "channel")) {
                unameRow.setOnClickListener {
                    prompt(R.string.chat_username_edit, uname) { v -> saveUsername(v) }
                }
            }
        } else {
            unameRow.setOnClickListener(null)
            unameRow.setOnLongClickListener(null)
            unameRow.isClickable = false
        }

        val about = if (chatType == "private" && peer != null) peer.optString("bio", "") else c.optString("about", "")
        aboutView.text = if (about.isBlank()) "\u2014" else about

        bindPeerExtras(peer)
        paintActions2()

        muteIcon.setImageResource(if (muted) R.drawable.ic_bell_off else R.drawable.ic_bell)
        muteLabel.setText(if (muted) R.string.unmute else R.string.mute)

        val group = chatType == "group" || chatType == "channel"
        editBtn.visibility = if (admin && group) View.VISIBLE else View.GONE
        findViewById<View>(R.id.p_manage)?.visibility = if (admin && group) View.VISIBLE else View.GONE
        addMemberView.visibility = if (admin && group) View.VISIBLE else View.GONE
        leaveLabel.setText(
            when (chatType) {
                "group" -> R.string.leave_group
                "channel" -> R.string.leave_channel
                else -> R.string.delete_chat
            }
        )

        if (group) {
            val canSeeMembers = chatType != "channel" || admin
            membersHead.visibility = if (canSeeMembers) View.VISIBLE else View.GONE
            if (canSeeMembers) loadMembers() else membersBox.removeAllViews()
            findViewById<View>(R.id.p_members_card)?.visibility =
                if (canSeeMembers) View.VISIBLE else View.GONE
            if (canSeeMembers) {
                membersHead.setOnClickListener { openMembers() }
                Ui.press(membersHead)
            } else {
                membersHead.setOnClickListener(null)
            }
        } else {
            membersHead.visibility = View.GONE
            membersBox.removeAllViews()
            findViewById<View>(R.id.p_members_card)?.visibility = View.GONE
        }

        loadMedia()
    }

    private fun bindPeerExtras(peer: JSONObject?) {
        val phoneRow = findViewById<View>(R.id.p_phone_row)
        val nameRow = findViewById<View>(R.id.p_cname_row)
        val isPrivate = chatType == "private" && peer != null
        if (!isPrivate) {
            phoneRow?.visibility = View.GONE
            nameRow?.visibility = View.GONE
            findViewById<View>(R.id.p_block_row)?.visibility = View.GONE
            return
        }
        val p = peer!!
        val phone = p.optString("phone", "")
        if (phone.isBlank()) {
            phoneRow?.visibility = View.GONE
        } else {
            phoneRow?.visibility = View.VISIBLE
            findViewById<TextView>(R.id.p_phone)?.text = Presence.faNum(phone)
            phoneRow?.setOnClickListener {
                try {
                    val cm = getSystemService(android.content.Context.CLIPBOARD_SERVICE)
                        as android.content.ClipboardManager
                    cm.setPrimaryClip(android.content.ClipData.newPlainText("phone", phone))
                    Toast.makeText(this, getString(R.string.copied), Toast.LENGTH_SHORT).show()
                } catch (e: Exception) {
                }
            }
        }

        peerId = p.optString("id", "")
        peerReal = p.optString("realName", "").ifBlank { p.optString("name", "") }
        peerAlias = p.optString("alias", "").ifBlank { Store.contactName(peerId) }
        if (peerId.isBlank()) {
            nameRow?.visibility = View.GONE
            findViewById<View>(R.id.p_block_row)?.visibility = View.GONE
            return
        }
        Store.setContactName(peerId, peerAlias)
        nameRow?.visibility = View.VISIBLE
        paintNameRow()
        nameRow?.setOnClickListener { askContactName() }

        val blockRow = findViewById<View>(R.id.p_block_row)
        blockRow?.visibility = View.VISIBLE
        paintBlockRow()
        blockRow?.setOnClickListener {
            if (peerBlocked) setBlocked(false)
            else confirmText(getString(R.string.block_q, chatTitle)) { setBlocked(true) }
        }
    }

    private var peerBlocked = false

    private fun paintBlockRow() {
        findViewById<TextView>(R.id.p_block)?.setText(
            if (peerBlocked) R.string.unblock_do else R.string.block_user_row
        )
        findViewById<TextView>(R.id.p_block)?.setTextColor(
            ContextCompat.getColor(this, if (peerBlocked) R.color.text else R.color.danger)
        )
        findViewById<TextView>(R.id.p_block_sub)?.setText(
            if (peerBlocked) R.string.block_row_sub_on else R.string.block_row_sub_off
        )
        findViewById<ImageView>(R.id.p_block_icon)?.setColorFilter(
            ContextCompat.getColor(this, if (peerBlocked) R.color.sub else R.color.danger),
            PorterDuff.Mode.SRC_IN
        )
    }

    private fun setBlocked(on: Boolean) {
        val target = peerId
        if (target.isBlank()) return
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.blockUser(target, on) }
                peerBlocked = on
                paintBlockRow()
                Toast.makeText(
                    this@ProfileActivity,
                    getString(if (on) R.string.blocked_ok else R.string.blocked_done),
                    Toast.LENGTH_SHORT
                ).show()
                loadChat()
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private var peerId = ""
    private var isContact = false
    private var peerAlias = ""
    private var peerReal = ""

    private fun paintNameRow() {
        findViewById<TextView>(R.id.p_cname)?.setText(
            if (peerAlias.isNotBlank()) R.string.contact_name_edit else R.string.contact_name_add
        )
        findViewById<TextView>(R.id.p_cname_sub)?.text =
            if (peerAlias.isNotBlank()) getString(R.string.contact_real_name_is, peerReal)
            else getString(R.string.contact_name_only_you)
    }

    private fun askContactName() {
        val pad = dpv(18)
        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.setPadding(pad, pad / 2, pad, 0)
        val inp = EditText(this)
        inp.setSingleLine(true)
        inp.hint = peerReal
        inp.setText(if (peerAlias.isNotBlank()) peerAlias else peerReal)
        try { inp.setSelection(inp.text.length) } catch (e: Exception) {}
        box.addView(inp)
        val note = TextView(this)
        note.text = getString(R.string.contact_name_note)
        note.textSize = 12.5f
        note.setTextColor(ContextCompat.getColor(this, R.color.sub))
        note.setPadding(0, dpv(10), 0, 0)
        box.addView(note)

        Ui.AccentBuilder(this)
            .setTitle(R.string.contact_name)
            .setView(box)
            .setPositiveButton(R.string.confirm) { _, _ ->
                val typed = inp.text.toString().trim().take(64)
                saveContactName(if (typed == peerReal) "" else typed)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun saveContactName(name: String) {
        val target = peerId
        if (target.isBlank()) return
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.setContactName(target, name) }
                peerAlias = res.optString("name", name)
                val rn = res.optString("realName", "")
                if (rn.isNotBlank()) peerReal = rn
                Store.setContactName(target, peerAlias)
                chatTitle = if (peerAlias.isNotBlank()) peerAlias else peerReal
                if (chatTitle.isNotBlank()) {
                    titleView.text = chatTitle
                    avatarView.text = chatTitle.substring(0, 1)
                }
                paintNameRow()
                Toast.makeText(
                    this@ProfileActivity,
                    getString(
                        if (peerAlias.isNotBlank()) R.string.contact_name_saved
                        else R.string.contact_name_cleared
                    ),
                    Toast.LENGTH_SHORT
                ).show()
                loadChat()
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun dpv(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun mediaUrlOf(m: JSONObject): String {
        val md = m.optJSONObject("media")
        return if (md != null) md.optString("url", "") else m.optString("mediaUrl", "")
    }

    private fun mediaKindOf(m: JSONObject): String {
        val md = m.optJSONObject("media")
        return if (md != null) md.optString("kind", "") else m.optString("mediaKind", "")
    }

    private fun mediaNameOf(m: JSONObject): String {
        val md = m.optJSONObject("media")
        val n = if (md != null) md.optString("name", "") else m.optString("mediaName", "")
        return if (n.isNotBlank()) n else getString(R.string.media_file_item)
    }

    private fun firstLink(text: String): String {
        val i = text.indexOf("http")
        if (i < 0) return text.trim()
        var j = i
        while (j < text.length && !text[j].isWhitespace()) j++
        return text.substring(i, j)
    }

    private fun mediaTabView(label: Int, index: Int): android.widget.TextView {
        val t = android.widget.TextView(this)
        t.setText(label)
        t.textSize = 13f
        t.gravity = android.view.Gravity.CENTER
        t.setPadding(0, dpv(9), 0, dpv(9))
        t.layoutParams = android.widget.LinearLayout.LayoutParams(
            0, android.widget.LinearLayout.LayoutParams.WRAP_CONTENT, 1f
        )
        val tv = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, tv, true)
        Ui.surface(t, tv.resourceId)
        t.setOnClickListener {
            mediaTab = index
            renderMediaTab()
        }
        return t
    }

    private fun ensureMediaCard(): android.widget.LinearLayout {
        val cached = mediaCard
        if (cached != null) return cached
        val anchor = findViewById<View>(R.id.p_members_card)
        val parent = anchor.parent as android.widget.LinearLayout
        val card = android.widget.LinearLayout(this)
        card.orientation = android.widget.LinearLayout.VERTICAL
        card.layoutDirection = View.LAYOUT_DIRECTION_RTL
        Ui.surface(card, R.drawable.card_bg)
        card.setPadding(dpv(10), dpv(8), dpv(10), dpv(10))
        val lp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.setMargins(dpv(10), dpv(4), dpv(10), dpv(10))
        card.layoutParams = lp

        val head = android.widget.TextView(this)
        head.setText(R.string.media_title)
        head.textSize = 13.5f
        head.setTextColor(Ui.accent(this))
        head.setPadding(dpv(4), dpv(2), dpv(4), dpv(4))
        card.addView(head)

        val tabs = android.widget.LinearLayout(this)
        tabs.orientation = android.widget.LinearLayout.HORIZONTAL
        tabs.layoutDirection = View.LAYOUT_DIRECTION_RTL
        tabs.addView(mediaTabView(R.string.media_tab_photos, 0))
        tabs.addView(mediaTabView(R.string.media_tab_stories, 1))
        tabs.addView(mediaTabView(R.string.media_tab_files, 2))
        tabs.addView(mediaTabView(R.string.media_tab_voice, 3))
        tabs.addView(mediaTabView(R.string.media_tab_links, 4))
        card.addView(tabs)

        val line = View(this)
        val llp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, dpv(1) / 2)
        )
        llp.setMargins(0, dpv(2), 0, dpv(4))
        line.layoutParams = llp
        line.setBackgroundColor(androidx.core.content.ContextCompat.getColor(this, R.color.divider))
        card.addView(line)

        val body = android.widget.LinearLayout(this)
        body.orientation = android.widget.LinearLayout.VERTICAL
        body.layoutDirection = View.LAYOUT_DIRECTION_RTL
        card.addView(body)

        parent.addView(card, parent.indexOfChild(anchor))
        mediaCard = card
        mediaTabsRow = tabs
        mediaBody = body
        return card
    }

    private fun loadMedia() {
        val cached = Cache.loadChatFull(this, chatId)
        if (cached != null) {
            populateMedia(cached)
        }
        lifecycleScope.launch {
            val res = try {
                withContext(Dispatchers.IO) { Api.chatFull(chatId) }
            } catch (e: Exception) {
                null
            }
            if (res != null) {
                Cache.saveChatFull(this@ProfileActivity, chatId, res)
                populateMedia(res)
            }
            try {
                val targetUid = if (chatType == "private" && peerId.isNotBlank()) peerId else chatId
                val stRes = withContext(Dispatchers.IO) { Api.getUserStories(targetUid) }
                val arr = stRes.optJSONArray("stories") ?: org.json.JSONArray()
                mediaStories.clear()
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { mediaStories.add(StoryItem.fromJson(it)) }
                }
                if (mediaStories.isNotEmpty()) {
                    ensureMediaCard().visibility = View.VISIBLE
                    if (mediaTab == 1) renderMediaTab()
                }
            } catch (_: Exception) {}
        }
    }

    private fun populateMedia(res: JSONObject) {
        mediaPhotos.clear()
        mediaFiles.clear()
        mediaVoices.clear()
        mediaLinks.clear()
        val arr = res.optJSONArray("media")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                when (mediaKindOf(m)) {
                    "image", "video", "gif" -> mediaPhotos.add(m)
                    "voice", "audio" -> mediaVoices.add(m)
                    "sticker" -> {}
                    else -> mediaFiles.add(m)
                }
            }
        }
        val la = res.optJSONArray("links")
        if (la != null) {
            for (i in 0 until la.length()) {
                val m = la.optJSONObject(i)
                if (m != null) mediaLinks.add(m)
            }
        }
        if (mediaPhotos.isEmpty() && mediaFiles.isEmpty() &&
            mediaVoices.isEmpty() && mediaLinks.isEmpty()
        ) {
            mediaCard?.visibility = View.GONE
            return
        }
        val card = ensureMediaCard()
        card.visibility = View.VISIBLE
        mediaTab = when {
            mediaPhotos.isNotEmpty() -> 0
            mediaFiles.isNotEmpty() -> 1
            mediaVoices.isNotEmpty() -> 2
            else -> 3
        }
        renderMediaTab()
    }

    private fun renderMediaTab() {
        val body = mediaBody ?: return
        val row = mediaTabsRow
        if (row != null) {
            for (i in 0 until row.childCount) {
                val tv = row.getChildAt(i) as? android.widget.TextView
                if (tv != null) {
                    val on = i == mediaTab
                    tv.setTextColor(
                        (if (on) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub))
                    )
                    tv.setTypeface(
                        null,
                        if (on) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL
                    )
                }
            }
        }
        body.removeAllViews()
        if (mediaTab == 1) {
            // Stories Tab
            if (mediaStories.isEmpty()) {
                val t = android.widget.TextView(this)
                t.setText(R.string.media_empty)
                t.textSize = 13f
                t.gravity = android.view.Gravity.CENTER
                t.setPadding(0, dpv(20), 0, dpv(20))
                t.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
                body.addView(t)
                return
            }
            val cols = 3
            val rows = (mediaStories.size + cols - 1) / cols
            val d = resources.displayMetrics.density
            val pad = (4 * d).toInt()
            val totalW = resources.displayMetrics.widthPixels - (32 * d).toInt()
            val colW = (totalW - (cols - 1) * pad) / cols
            val colH = (colW * 16 / 9)

            for (r in 0 until rows) {
                val rowLayout = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, colH).apply {
                        if (r > 0) topMargin = pad
                    }
                }
                for (c in 0 until cols) {
                    val idx = r * cols + c
                    if (idx < mediaStories.size) {
                        val story = mediaStories[idx]
                        val iv = ImageView(this).apply {
                            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                                if (c > 0) marginStart = pad
                            }
                            scaleType = ImageView.ScaleType.CENTER_CROP
                            clipToOutline = true
                            outlineProvider = object : android.view.ViewOutlineProvider() {
                                override fun getOutline(v: View, outline: android.graphics.Outline) {
                                    outline.setRoundRect(0, 0, v.width, v.height, 8f * d)
                                }
                            }
                            setBackgroundColor(android.graphics.Color.parseColor("#33000000"))
                            Media.into(this, story.mediaUrl, 480, force = true)
                            setOnClickListener {
                                val group = UserStoryGroup(
                                    userId = story.userId,
                                    userName = story.userName,
                                    userAvatar = story.userAvatar,
                                    stories = mediaStories,
                                    hasUnread = false
                                )
                                StoryViewerActivity.activeGroups = listOf(group)
                                StoryViewerActivity.launch(this@ProfileActivity, 0, idx, it)
                            }
                        }
                        rowLayout.addView(iv)
                    } else {
                        val spacer = View(this).apply {
                            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                                if (c > 0) marginStart = pad
                            }
                        }
                        rowLayout.addView(spacer)
                    }
                }
                body.addView(rowLayout)
            }
            return
        }

        val list = when (mediaTab) {
            0 -> mediaPhotos
            2 -> mediaFiles
            3 -> mediaVoices
            else -> mediaLinks
        }
        if (list.isEmpty()) {
            val t = android.widget.TextView(this)
            t.setText(R.string.media_empty)
            t.textSize = 13f
            t.gravity = android.view.Gravity.CENTER
            t.setPadding(0, dpv(16), 0, dpv(16))
            t.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
            body.addView(t)
            return
        }
        if (mediaTab == 0) renderPhotoGrid(body) else renderMediaRows(body, list)
    }

    private fun renderPhotoGrid(body: android.widget.LinearLayout) {
        val grid = object:android.widget.GridLayout(this) {
            var scaling=false;var factor=1f
            val detector=android.view.ScaleGestureDetector(this@ProfileActivity,object:android.view.ScaleGestureDetector.SimpleOnScaleGestureListener(){
                override fun onScale(d:android.view.ScaleGestureDetector):Boolean {
                    factor*=d.scaleFactor
                    val next=when{factor>1.18f->(mediaColumns-1).coerceAtLeast(2);factor<.84f->(mediaColumns+1).coerceAtMost(6);else->mediaColumns}
                    if(next!=mediaColumns){mediaColumns=next;factor=1f;columnCount=next
                        val size=(resources.displayMetrics.widthPixels-dpv(48)-dpv(4)*next)/next
                        for(i in 0 until childCount)getChildAt(i).layoutParams=getChildAt(i).layoutParams.apply{width=size;height=size}
                        requestLayout()
                    };return true
                }
            })
            override fun dispatchTouchEvent(e:android.view.MotionEvent):Boolean {
                detector.onTouchEvent(e);if(e.pointerCount>1)scaling=true
                if(scaling){parent?.requestDisallowInterceptTouchEvent(true);if(e.actionMasked==android.view.MotionEvent.ACTION_UP||e.actionMasked==android.view.MotionEvent.ACTION_CANCEL){scaling=false;parent?.requestDisallowInterceptTouchEvent(false)};return true}
                return super.dispatchTouchEvent(e)
            }
        }
        grid.columnCount = mediaColumns
        val cell = (resources.displayMetrics.widthPixels - dpv(48)-dpv(4)*mediaColumns) / mediaColumns
        val urls = java.util.ArrayList<String>()
        val names = java.util.ArrayList<String>()
        for (m in mediaPhotos.reversed()) {
            val u = mediaUrlOf(m)
            if (u.isNotBlank()) {
                urls.add(u)
                names.add(m.optString("author", chatTitle))
            }
        }
        for (i in urls.indices) {
            val iv = android.widget.ImageView(this)
            val lp = android.widget.GridLayout.LayoutParams()
            lp.width = cell
            lp.height = cell
            lp.setMargins(dpv(2), dpv(2), dpv(2), dpv(2))
            iv.layoutParams = lp
            iv.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
            Ui.surface(iv, R.drawable.card_bg)
            Media.into(iv, urls[i], 360, true)
            val idx = i
            iv.isClickable = true
            Ui.press(iv)
            iv.setOnClickListener {
                val go = Intent(this, ViewerActivity::class.java)
                go.putExtra("urls", urls.toTypedArray())
                go.putExtra("authors", names.toTypedArray())
                go.putExtra("index", idx)
                startActivity(go)
            }
            iv.setOnLongClickListener {
                val m = mediaPhotos.reversed().getOrNull(idx)
                if (m != null) {
                    val seq = m.optInt("seq", 0)
                    mediaItemMenu(m, seq)
                    true
                } else false
            }
            grid.addView(iv)
        }
        body.addView(grid)
    }

    private fun renderMediaRows(
        body: android.widget.LinearLayout,
        list: java.util.ArrayList<JSONObject>
    ) {
        val tab = mediaTab
        for (m in list.reversed()) {
            val row = android.widget.LinearLayout(this)
            row.orientation = android.widget.LinearLayout.HORIZONTAL
            row.layoutDirection = View.LAYOUT_DIRECTION_RTL
            row.gravity = android.view.Gravity.CENTER_VERTICAL
            row.setPadding(dpv(4), dpv(9), dpv(4), dpv(9))

            val col = android.widget.LinearLayout(this)
            col.orientation = android.widget.LinearLayout.VERTICAL
            col.layoutParams = android.widget.LinearLayout.LayoutParams(
                0, android.widget.LinearLayout.LayoutParams.WRAP_CONTENT, 1f
            )
            val t1 = android.widget.TextView(this)
            t1.textSize = 14f
            t1.maxLines = 1
            t1.ellipsize = android.text.TextUtils.TruncateAt.END
            val t2 = android.widget.TextView(this)
            t2.textSize = 11.5f
            t2.maxLines = 1
            t2.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))

            val seq = m.optInt("seq", 0)
            if (tab == 3) {
                val link = firstLink(m.optString("text", ""))
                t1.text = link
                t1.setTextColor(Ui.accent(this))
                t2.text = m.optString("author", "")
                val tvb = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackground, tvb, true)
                Ui.surface(row, tvb.resourceId)
                row.setOnClickListener {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(link)))
                    } catch (e: Exception) {
                    }
                }
                row.setOnLongClickListener {
                    mediaItemMenu(m, seq)
                    true
                }
            } else {
                t1.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.text))
                t1.text = if (tab == 2) getString(R.string.media_voice_item) else mediaNameOf(m)
                t2.text = m.optString("author", "")
                val tvb2 = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackground, tvb2, true)
                Ui.surface(row, tvb2.resourceId)
                val seq = m.optInt("seq", 0)
                row.setOnClickListener { openMediaItem(m) }
                row.setOnLongClickListener {
                    mediaItemMenu(m, seq)
                    true
                }
            }
            col.addView(t1)
            col.addView(t2)
            row.addView(col)
            body.addView(row)
        }
    }

    private fun memberChip(text: String): TextView {
        val d = resources.displayMetrics.density
        val tv = TextView(this)
        tv.text = text
        tv.textSize = 10f
        tv.maxLines = 1
        tv.ellipsize = android.text.TextUtils.TruncateAt.END
        tv.maxWidth = (96 * d).toInt()
        tv.setPadding((7 * d).toInt(), (2 * d).toInt(), (7 * d).toInt(), (2 * d).toInt())
        tv.setTextColor(Ui.accent(this))
        val bg = android.graphics.drawable.GradientDrawable()
        bg.cornerRadius = 8 * d
        bg.setColor((Ui.accent(this) and 0x00FFFFFF) or 0x22000000)
        bg.setStroke(Math.max(1, (0.8f * d).toInt()), (Ui.accent(this) and 0x00FFFFFF) or 0x66000000)
        tv.background = bg
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.marginStart = (8 * d).toInt()
        tv.layoutParams = lp
        return tv
    }

    private fun askMemberTitle(userId: String, name: String, current: String) {
        val d = resources.displayMetrics.density
        val input = android.widget.EditText(this)
        input.setText(current)
        input.hint = getString(R.string.member_title_hint)
        input.setSingleLine()
        input.setTextColor(ContextCompat.getColor(this, R.color.text))
        input.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        val box = android.widget.FrameLayout(this)
        box.setPadding((20 * d).toInt(), (8 * d).toInt(), (20 * d).toInt(), 0)
        box.addView(input)
        val dlg = androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle(getString(R.string.member_title) + " · " + name)
            .setView(box)
            .setPositiveButton(android.R.string.ok) { _, _ ->
                val t = input.text.toString().trim()
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.memberTitle(chatId, userId, t) }
                        android.widget.Toast.makeText(
                            this@ProfileActivity,
                            getString(R.string.member_title_saved),
                            android.widget.Toast.LENGTH_SHORT
                        ).show()
                        loadMembers()
                    } catch (e: Exception) {
                        Outbox.add("memberTitle", org.json.JSONObject().apply {
                            put("chatId", chatId)
                            put("userId", userId)
                            put("title", t)
                        })
                        android.widget.Toast.makeText(
                            this@ProfileActivity,
                            getString(R.string.offline_queued),
                            android.widget.Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .create()
        dlg.show()
        Ui.tintDialog(dlg)
        Ui.paintAccent(input)
    }

    private fun loadMembers() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.members(chatId) }
                val arr = res.optJSONArray("members")
                membersBox.removeAllViews()
                if (arr == null) return@launch
                val adminsArr = res.optJSONArray("admins")
                val adminSet = HashSet<String>()
                if (adminsArr != null) {
                    for (k in 0 until adminsArr.length()) {
                        val a2 = adminsArr.optString(k, "")
                        if (a2.isNotBlank()) adminSet.add(a2)
                    }
                }
                val titles = res.optJSONObject("titles")
                membersHead.text = getString(R.string.members_title) + " \u00b7 " + arr.length()
                val inf = LayoutInflater.from(this@ProfileActivity)
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id")
                    val name = o.optString("name")
                    val username = o.optString("username", "")
                    val row = inf.inflate(R.layout.item_user, membersBox, false)
                    val av = row.findViewById<TextView>(R.id.u_avatar)
                    val nm = row.findViewById<TextView>(R.id.u_name)
                    val sb = row.findViewById<TextView>(R.id.u_sub)
                    av.text = if (name.isNotEmpty()) name.substring(0, 1) else "?"
                    Ui.avatarPaint(av, id)
                    nm.text = name
                    sb.text = when {
                        id == creatorId -> getString(R.string.creator_badge)
                        username.isNotBlank() -> "@" + username
                        else -> ""
                    }
                    if (admin && id != creatorId && id != Store.userId) {
                        row.setOnClickListener { memberMenu(id, name) }
                    }
                    val rawTitle = titles?.optString(id, "") ?: ""
                    val cleanTitle = if (rawTitle == "null") "" else rawTitle
                    val isAdm = adminSet.contains(id) || id == creatorId
                    if (cleanTitle.isNotBlank() || isAdm) {
                        val label = when {
                            cleanTitle.isNotBlank() -> cleanTitle
                            id == creatorId -> getString(R.string.owner_tag)
                            else -> getString(R.string.admin_tag)
                        }
                        val holder = row as? LinearLayout
                        if (holder != null) {
                            holder.addView(memberChip(label), Math.max(0, holder.childCount - 1))
                        }
                    }
                    if (admin && id != Store.userId) {
                        row.setOnLongClickListener {
                            askMemberTitle(id, name, cleanTitle)
                            true
                        }
                    }
                    membersBox.addView(row)
                }
            } catch (e: Exception) {
                membersBox.removeAllViews()
            }
        }
    }

    private fun openMediaItem(m: JSONObject) {
        val url = mediaUrlOf(m)
        if (url.isBlank()) {
            Toast.makeText(this, getString(R.string.media_load_failed), Toast.LENGTH_SHORT).show()
            return
        }
        val kind = mediaKindOf(m)
        if (kind == "image" || kind == "gif" || kind == "video" || kind == "videonote") {
            val go = Intent(this, ViewerActivity::class.java)
            go.putExtra("urls", arrayOf(url))
            go.putExtra("authors", arrayOf(m.optString("author", "")))
            go.putExtra("index", 0)
            startActivity(go)
            return
        }
        try {
            startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)))
        } catch (e: Exception) {
            Toast.makeText(this, getString(R.string.media_load_failed), Toast.LENGTH_SHORT).show()
        }
    }

    private fun mediaItemMenu(m: JSONObject, seq: Int) {
        val labels = arrayOf<CharSequence>(
            getString(R.string.media_open),
            getString(R.string.media_goto),
            getString(R.string.media_forward)
        )
        Ui.AccentBuilder(this)
            .setItems(labels) { _, which ->
                when (which) {
                    0 -> openMediaItem(m)
                    1 -> jumpToMessage(seq, false)
                    else -> jumpToMessage(seq, true)
                }
            }
            .show()
    }

    private fun jumpToMessage(seq: Int, forward: Boolean) {
        val i = Intent(this, ChatActivity::class.java)
        i.putExtra("chatId", chatId)
        i.putExtra("title", chatTitle)
        if (seq > 0) i.putExtra("jumpSeq", seq)
        if (forward && seq > 0) i.putExtra("forwardSeq", seq)
        startActivity(i)
        finish()
    }

    private fun openPrivateWith(userId: String, name: String) {
        lifecycleScope.launch {
            try {
                val d = withContext(Dispatchers.IO) { Api.privateChat(userId) }
                val i = Intent(this@ProfileActivity, ChatActivity::class.java)
                i.putExtra("chatId", d.optString("id"))
                i.putExtra("title", d.optString("title", name))
                startActivity(i)
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun showWallpaperPicker() {
        ChatWallpaperController.showThemeSelector(
            this,
            lifecycleScope,
            chatId,
            chatTitle,
            wallpaperLauncher
        ) {}
    }

    private fun memberMenu(userId: String, name: String) {
        val options = arrayOf<CharSequence>(
            getString(R.string.member_pm),
            getString(R.string.make_admin),
            getString(R.string.remove_member)
        )
        Ui.AccentBuilder(this)
            .setTitle(name)
            .setItems(options) { _, which ->
                when (which) {
                    0 -> openPrivateWith(userId, name)
                    1 -> runAction { Api.setAdmin(chatId, userId, true) }
                    else -> runAction { Api.kick(chatId, userId) }
                }
            }
            .show()
    }

    // ---------- Actions ----------

    private fun runAction(block: () -> Unit) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { block() }
                Toast.makeText(this@ProfileActivity, getString(R.string.saved_ok), Toast.LENGTH_SHORT).show()
                loadChat()
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    /**
     * Second action row. A private chat gets voice call / video call / secret
     * chat; a group or channel gets the shared voice chat instead, and the
     * secret tile disappears because groups use their own encrypted flow.
     */
    private fun paintActions2() {
        val row = findViewById<View>(R.id.p_actions2) ?: return
        val group = chatType == "group" || chatType == "channel"
        val privateOk = chatType == "private" && peerId.isNotBlank()
        row.visibility = if (group || privateOk) View.VISIBLE else View.GONE
        /* INVISIBLE, not GONE: a missing tile would let the weights
           re-divide and the two rows would no longer share one grid. */
        val only = if (privateOk) View.VISIBLE else View.INVISIBLE
        findViewById<View>(R.id.act_secret)?.let { it.visibility = only; it.isEnabled = privateOk }
        findViewById<View>(R.id.act_contact)?.let { it.visibility = only; it.isEnabled = privateOk }
        findViewById<TextView>(R.id.act_call_label)
            ?.setText(if (group) R.string.gcall_title else R.string.call_start)
        if (privateOk) refreshContactTile()
    }

    /** The contacts tile follows whether the peer already is one. */
    private fun paintContactTile() {
        findViewById<TextView>(R.id.act_contact_label)
            ?.setText(if (isContact) R.string.remove_contact else R.string.add_contact)
        findViewById<ImageView>(R.id.act_contact_icon)
            ?.setImageResource(if (isContact) R.drawable.ic_user else R.drawable.ic_person_add)
    }

    private fun refreshContactTile() {
        val target = peerId
        if (target.isBlank()) return
        lifecycleScope.launch {
            val has = try {
                withContext(Dispatchers.IO) {
                    val list = Api.contacts()
                    (0 until list.length()).any { list.optJSONObject(it)?.optString("id") == target }
                }
            } catch (e: Exception) { isContact }
            isContact = has
            paintContactTile()
        }
    }

    /** Telegram-style: one tap turns whoever wrote to you into a contact. */
    private fun toggleContact() {
        val target = peerId
        if (target.isBlank()) return
        val tile = findViewById<View>(R.id.act_contact)
        tile?.isEnabled = false
        val want = !isContact
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setContact(target, want) }
                isContact = want
                paintContactTile()
                Toast.makeText(
                    this@ProfileActivity,
                    getString(if (want) R.string.contact_added_ok else R.string.remove_contact),
                    Toast.LENGTH_SHORT
                ).show()
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
            tile?.isEnabled = true
        }
    }

    private fun placeCall(wantVideo: Boolean) {
        if (chatType == "group" || chatType == "channel") {
            GroupCallActivity.open(this, chatId, chatTitle, wantVideo)
            return
        }
        if (peerId.isBlank()) return
        CallActivity.startOutgoing(this, chatId, chatTitle, peerId, wantVideo)
    }

    /**
     * Opens (or creates) the secret dialog with this peer. The dialog is made
     * whatever the peer has published; it just stays locked until their key
     * bundle shows up, like Telegram's "waiting for the other side". The
     * old refusal here was what made the button look completely dead.
     */
    private fun openSecretChat() {
        val target = peerId
        if (target.isBlank()) return
        val tile = findViewById<View>(R.id.act_secret)
        tile?.isEnabled = false
        lifecycleScope.launch {
            var err: String? = null
            var chat: JSONObject? = null
            try {
                withContext(Dispatchers.IO) {
                    /* Publish our own bundle first: the peer arms its half of
                       the session from it, and without it the other side waits
                       forever. The dialog itself is created no matter what the
                       peer has - it simply stays locked until both bundles are
                       up, exactly like the web client does. */
                    E2E.publish(this@ProfileActivity)
                    chat = Api.secretChat(target)
                }
            } catch (e: Exception) {
                err = e.message?.ifBlank { null } ?: getString(R.string.secret_chat_failed)
            }
            tile?.isEnabled = true
            val c = chat
            /* the node server answers with the dialog row, the worker with
               {chatId}: both mean success, so read either shape. */
            val id = (c?.optJSONObject("chat")?.optString("id", "")?.ifBlank { null }
                ?: c?.optString("id", "")?.ifBlank { null }
                ?: c?.optString("chatId", "")) ?: ""
            if (err != null || id.isBlank()) {
                Toast.makeText(
                    this@ProfileActivity,
                    err ?: getString(R.string.secret_chat_failed),
                    Toast.LENGTH_LONG
                ).show()
                return@launch
            }
            Toast.makeText(
                this@ProfileActivity,
                getString(R.string.secret_chat_open), Toast.LENGTH_SHORT
            ).show()
            val i = Intent(this@ProfileActivity, ChatActivity::class.java)
            i.putExtra("chatId", id)
            i.putExtra("title", chatTitle)
            startActivity(i)
            finish()
        }
    }

    private fun openChat() {
        val i = Intent(this, ChatActivity::class.java)
        i.putExtra("chatId", chatId)
        i.putExtra("title", chatTitle)
        startActivity(i)
        finish()
    }

    private fun toggleMute() {
        val next = !muted
        muted = next
        muteIcon.setImageResource(if (muted) R.drawable.ic_bell_off else R.drawable.ic_bell)
        muteLabel.setText(if (muted) R.string.unmute else R.string.mute)
        val isEn = Ui.locale(this).language == "en"
        val msg = if (next) (if (isEn) "Muted" else "بی‌صدا شد") else (if (isEn) "Unmuted" else "صدادار شد")
        Toast.makeText(this@ProfileActivity, msg, Toast.LENGTH_SHORT).show()
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                Api.pref(chatId, next, null)
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    muted = !next
                    muteIcon.setImageResource(if (muted) R.drawable.ic_bell_off else R.drawable.ic_bell)
                    muteLabel.setText(if (muted) R.string.unmute else R.string.mute)
                    Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    private fun clearHistory() {
        runAction { Api.clearHistory(chatId) }
    }

    private fun leave() {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.leave(chatId) }
                val i = Intent(this@ProfileActivity, MainActivity::class.java)
                i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                startActivity(i)
                finish()
            } catch (e: Exception) {
                Toast.makeText(this@ProfileActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun renameChat(value: String) {
        if (value.isEmpty()) return
        runAction { Api.updateChat(chatId, value, null) }
    }

    private fun saveUsername(value: String) {
        runAction { Api.chatSettings(chatId, null, value) }
    }

    private fun saveAbout(value: String) {
        runAction { Api.chatSettings(chatId, value, null) }
    }


    private fun prompt(titleRes: Int, initial: String, onOk: (String) -> Unit) {
        val input = EditText(this)
        input.setText(initial)
        input.setSingleLine(true)
        val pad = (16 * resources.displayMetrics.density).toInt()
        val box = FrameLayout(this)
        box.setPadding(pad, pad / 2, pad, 0)
        box.addView(input)
        Ui.AccentBuilder(this)
            .setTitle(titleRes)
            .setView(box)
            .setPositiveButton(R.string.confirm) { _, _ -> onOk(input.text.toString().trim()) }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun confirm(msgRes: Int, action: () -> Unit) {
        Ui.AccentBuilder(this)
            .setMessage(msgRes)
            .setPositiveButton(R.string.confirm) { _, _ -> action() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun confirmText(msg: String, action: () -> Unit) {
        Ui.AccentBuilder(this)
            .setMessage(msg)
            .setPositiveButton(R.string.confirm) { _, _ -> action() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private var morphAnimator: android.animation.ValueAnimator? = null
    private var collapsedH = 0
    private var outlineLeft = 0f
    private var outlineTop = 0f
    private var outlineRight = 0f
    private var outlineBottom = 0f
    private var outlineRadius = 0f

    private fun setupHeaderMorph() {
        headerBox = findViewById(R.id.p_header_box)
        collapsedHeader = findViewById(R.id.p_collapsed_header)
        expandedHeader = findViewById(R.id.p_expanded_header)
        expandedImage = findViewById(R.id.p_expanded_image)
        expandedTitle = findViewById(R.id.p_expanded_title)
        expandedSub = findViewById(R.id.p_expanded_sub)
        expandedDashes = findViewById(R.id.p_expanded_dashes)
        expandedBack = findViewById(R.id.p_expanded_back)
        expandedZoom = findViewById(R.id.p_expanded_zoom)

        expandedBack?.setOnClickListener { collapsePhoto() }

        val openFull = View.OnClickListener {
            if (peerPhotos.isEmpty()) return@OnClickListener
            val intent = Intent(this, ViewerActivity::class.java)
            intent.putExtra("urls", peerPhotos.toTypedArray())
            intent.putExtra("authors", Array(peerPhotos.size) { chatTitle })
            intent.putExtra("index", expandedPhotoIndex)
            startActivity(intent)
        }
        expandedImage?.setOnClickListener(openFull)
        expandedZoom?.setOnClickListener(openFull)

        expandedHeader?.clipToOutline = true
        expandedHeader?.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(view: View, outline: android.graphics.Outline) {
                outline.setRoundRect(
                    outlineLeft.toInt(),
                    outlineTop.toInt(),
                    outlineRight.toInt(),
                    outlineBottom.toInt(),
                    outlineRadius
                )
            }
        }

        var startY = 0f
        expandedHeader?.setOnTouchListener { _, ev ->
            when (ev.action) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    startY = ev.rawY
                    true
                }
                android.view.MotionEvent.ACTION_UP -> {
                    val dy = ev.rawY - startY
                    if (dy < -60 || dy > 80) {
                        collapsePhoto()
                    } else if (Math.abs(dy) < 20) {
                        openFull.onClick(expandedImage)
                    }
                    true
                }
                else -> false
            }
        }
    }

    private fun expandPhoto() {
        if (peerPhotos.isEmpty()) return
        val box = headerBox ?: return
        val exp = expandedHeader ?: return
        val col = collapsedHeader ?: return
        val img = expandedImage ?: return
        val av = avatarView

        if (isPhotoExpanded || morphAnimator?.isRunning == true) return
        isPhotoExpanded = true
        expandedPhotoIndex = 0

        collapsedH = box.height.coerceAtLeast((160 * resources.displayMetrics.density).toInt())
        val screenW = resources.displayMetrics.widthPixels
        val targetH = screenW

        expandedTitle?.text = chatTitle
        expandedSub?.text = subView.text
        Media.into(img, peerPhotos[expandedPhotoIndex], 1280, force = true)
        buildPhotoDashes()

        val startLoc = IntArray(2)
        val boxLoc = IntArray(2)
        av.getLocationInWindow(startLoc)
        box.getLocationInWindow(boxLoc)

        val startLeft = (startLoc[0] - boxLoc[0]).toFloat().coerceAtLeast((screenW - av.width) / 2f)
        val startTop = (startLoc[1] - boxLoc[1]).toFloat().coerceAtLeast(0f)
        val startRight = startLeft + av.width
        val startBottom = startTop + av.height
        val startRadius = av.width / 2f

        exp.layoutParams = exp.layoutParams.apply { height = targetH }
        exp.visibility = View.VISIBLE
        box.layoutParams = box.layoutParams.apply { height = collapsedH }

        val overlayViews = listOfNotNull(expandedTitle?.parent as? View, expandedBack?.parent as? View)
        overlayViews.forEach { it.alpha = 0f }

        morphAnimator?.cancel()
        morphAnimator = android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 320
            interpolator = android.view.animation.DecelerateInterpolator(1.8f)
            addUpdateListener { va ->
                val f = va.animatedFraction
                val h = (collapsedH + (targetH - collapsedH) * f).toInt()
                box.layoutParams = box.layoutParams.apply { height = h }

                outlineLeft = startLeft * (1f - f)
                outlineTop = startTop * (1f - f)
                outlineRight = startRight + (screenW - startRight) * f
                outlineBottom = startBottom + (targetH - startBottom) * f
                outlineRadius = startRadius * (1f - f)
                exp.invalidateOutline()

                col.alpha = (1f - (f / 0.3f)).coerceIn(0f, 1f)

                val labelAlpha = ((f - 0.5f) / 0.5f).coerceIn(0f, 1f)
                overlayViews.forEach { it.alpha = labelAlpha }
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) {
                    col.visibility = View.GONE
                    col.alpha = 1f
                    box.layoutParams = box.layoutParams.apply { height = targetH }
                    outlineLeft = 0f; outlineTop = 0f
                    outlineRight = screenW.toFloat(); outlineBottom = targetH.toFloat()
                    outlineRadius = 0f
                    exp.invalidateOutline()
                }
            })
            start()
        }
    }

    private fun collapsePhoto() {
        val box = headerBox ?: return
        val exp = expandedHeader ?: return
        val col = collapsedHeader ?: return
        val av = avatarView

        if (!isPhotoExpanded || morphAnimator?.isRunning == true) return
        isPhotoExpanded = false

        val screenW = resources.displayMetrics.widthPixels
        val targetH = screenW

        col.visibility = View.VISIBLE
        col.alpha = 0f

        val startLoc = IntArray(2)
        val boxLoc = IntArray(2)
        av.getLocationInWindow(startLoc)
        box.getLocationInWindow(boxLoc)

        val endLeft = (startLoc[0] - boxLoc[0]).toFloat().coerceAtLeast((screenW - av.width) / 2f)
        val endTop = (startLoc[1] - boxLoc[1]).toFloat().coerceAtLeast(0f)
        val endRight = endLeft + av.width
        val endBottom = endTop + av.height
        val endRadius = av.width / 2f

        val overlayViews = listOfNotNull(expandedTitle?.parent as? View, expandedBack?.parent as? View)

        morphAnimator?.cancel()
        morphAnimator = android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 300
            interpolator = android.view.animation.DecelerateInterpolator(1.8f)
            addUpdateListener { va ->
                val p = va.animatedFraction // 0f (square) -> 1f (circle)
                val h = (targetH - (targetH - collapsedH) * p).toInt()
                box.layoutParams = box.layoutParams.apply { height = h }

                // Shrink and round outline back into avatar circle
                outlineLeft = endLeft * p
                outlineTop = endTop * p
                outlineRight = screenW - (screenW - endRight) * p
                outlineBottom = targetH - (targetH - endBottom) * p
                outlineRadius = endRadius * Math.min(1f, p * 1.4f)
                exp.invalidateOutline()

                // Subtle scale-down zoom-out effect
                exp.scaleX = 1f - 0.12f * p
                exp.scaleY = 1f - 0.12f * p

                // Fade photo labels out quickly in first 30%
                val labelAlpha = (1f - p / 0.3f).coerceIn(0f, 1f)
                overlayViews.forEach { it.alpha = labelAlpha }

                // Fade collapsed header back in as circle forms
                col.alpha = ((p - 0.45f) / 0.55f).coerceIn(0f, 1f)
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: android.animation.Animator) {
                    exp.visibility = View.GONE
                    exp.scaleX = 1f
                    exp.scaleY = 1f
                    box.layoutParams = box.layoutParams.apply { height = android.view.ViewGroup.LayoutParams.WRAP_CONTENT }
                    col.alpha = 1f
                    av.scaleX = 0.9f
                    av.scaleY = 0.9f
                    av.animate().scaleX(1f).scaleY(1f).setDuration(140).start()
                }
            })
            start()
        }
    }

    private fun buildPhotoDashes() {
        val dashes = expandedDashes ?: return
        dashes.removeAllViews()
        if (peerPhotos.size <= 1) return
        val d = resources.displayMetrics.density
        for (i in peerPhotos.indices) {
            val line = View(this).apply {
                val lp = LinearLayout.LayoutParams(0, (2.5f * d).toInt(), 1f).apply {
                    marginEnd = (4 * d).toInt()
                }
                layoutParams = lp
                background = android.graphics.drawable.GradientDrawable().apply {
                    cornerRadius = 2f * d
                    setColor(if (i == expandedPhotoIndex) android.graphics.Color.WHITE else 0x66FFFFFF)
                }
            }
            dashes.addView(line)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (isPhotoExpanded) {
            collapsePhoto()
            return
        }
        super.onBackPressed()
    }
}
