package ir.local.messenger

import android.Manifest
import android.app.Dialog
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.view.DragEvent
import android.view.Window
import java.net.URLEncoder
import android.widget.PopupWindow
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Bundle
import android.provider.OpenableColumns
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TableLayout
import android.widget.TableRow
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.ItemTouchHelper
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import android.graphics.PorterDuff

class ChatActivity : AppCompatActivity(), Realtime.Listener, Rotates {

    private lateinit var chatId: String
    private lateinit var list: RecyclerView
    private lateinit var input: EditText
    private lateinit var sendBtn: ImageButton
    private lateinit var attachBtn: ImageButton
    private lateinit var titleView: TextView
    private lateinit var statusView: TextView
    private lateinit var uploadBox: LinearLayout
    private lateinit var uploadBar: ProgressBar
    private lateinit var uploadPercent: TextView

    private val messages = ArrayList<Msg>()
    private val adapter = MsgAdapter()
    private lateinit var layoutManager: LinearLayoutManager

    private var loadingOlder = false
    private var hasMore = true
    private var uploading = false
    private var pendingKind = "file"
    /** Set while the next picked photo should be sent as a one-time view. */
    private var onceArmed = false
    private var onceTtl = 0
    private val spoilerOpen = HashSet<Int>()
    private var replyToSeq = 0
    private var editingSeq = 0
    private var pinnedSeq = 0
    private val pinnedSeqs = ArrayList<Int>()
    private var pinIdx = 0
    private var chatType = "private"

    /** End-to-end dialog: text goes out sealed and comes back through `E2E`. */
    private var isSecret = false

    /** False while the peer has published no bundle: the composer waits. */
    private val voiceRecorder by lazy {VoiceRecorderController(applicationContext)}
    private var recordPauseButton:android.widget.ImageButton?=null
    private var recordingMic:android.media.AudioDeviceInfo?=null
    private var secretReady = false
    private var chatMetaLoaded = false
    private val secretRefresh = Runnable {if(!isFinishing&&!isDestroyed)loadChatMeta()}

    /** Peer already in my contacts - drives the "add to contacts" bar. */
    private var peerIsContact = true
    private var chatTitleText = ""
    private var canPin = true

    private var canSend = true
    private var canSendVoice = true
    private var jumpUnreadCount = 0
    private var jumpShown = false

    /** v14.0.89: one place that shows/hides the jump-to-bottom button.
     *  INVISIBLE instead of GONE: the button floats in a FrameLayout, so
     *  hiding it must not trigger a layout pass of the chat screen. */
    private fun showJump(want: Boolean) {
        jumpShown = want
        val b = findViewById<View>(R.id.jump_bottom_btn) ?: return
        b.animate().cancel()
        if (want) {
            if (b.visibility != View.VISIBLE) {
                b.alpha = 0f
                b.scaleX = 0.5f
                b.scaleY = 0.5f
                b.visibility = View.VISIBLE
            }
            if (App.animationsEnabled) {
                b.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(180L)
                    .setInterpolator(android.view.animation.OvershootInterpolator(1.4f)).start()
            } else {
                b.alpha = 1f; b.scaleX = 1f; b.scaleY = 1f
            }
        } else {
            jumpUnreadCount = 0
            findViewById<View>(R.id.jump_unread_badge)?.visibility = View.GONE
            if (App.animationsEnabled && b.visibility == View.VISIBLE) {
                b.animate().alpha(0f).scaleX(0.5f).scaleY(0.5f).setDuration(160L)
                    .setInterpolator(android.view.animation.AccelerateInterpolator())
                    .withEndAction { if (!jumpShown) b.visibility = View.INVISIBLE }.start()
            } else {
                b.alpha = 0f
                b.visibility = View.INVISIBLE
            }
        }
    }

    /** re-binds only the rows on screen (payload lets the adapter skip work) */
    private fun rebindVisible(payload: Any?) {
        if (!::layoutManager.isInitialized) return
        val first = layoutManager.findFirstVisibleItemPosition()
        val last = layoutManager.findLastVisibleItemPosition()
        if (first >= 0 && last >= first) {
            adapter.notifyItemRangeChanged(first, last - first + 1, payload)
        } else {
            adapter.notifyDataSetChanged()
        }
    }

    /** v14.0.89: messages translated on request (seq -> translation) */
    private val translated = HashMap<Int, String>()

    /** The dialog row as the server sent it, for the rights checks below. */
    private var chatRow: org.json.JSONObject? = null
    private var pendingJumpSeq = 0
    private var player: MediaPlayer?
        get() = AudioHub.voice
        set(v) {
            AudioHub.voice = v
        }
    private var playingSeq = 0
    private val uiHandler = Handler(Looper.getMainLooper())
    private var recorder: MediaRecorder? = null
    private var recFile: File? = null
    private var recStart = 0L
    private var recording = false
    private var recCancelled = false
    private var lastTypingSent = 0L
    private var typingUntil = 0L
    private val recHandler = Handler(Looper.getMainLooper())

    private lateinit var pinBar: LinearLayout
    private lateinit var pinDivider: View
    private lateinit var pinText: TextView
    private lateinit var replyBar: LinearLayout
    private lateinit var replyBarIcon: ImageView
    private lateinit var replyBarTitle: TextView
    private lateinit var replyBarText: TextView
    private lateinit var stickerBtn: ImageButton
    private lateinit var emojiBtn: ImageButton
    private lateinit var headAvatar: TextView
    private var peerId = ""
    private var peerOnline = false
    private var peerLastSeen = 0L
    private var memberCount = 0
    private var onlineCount = 0
    private lateinit var emojiPanel: LinearLayout
    private lateinit var panelGrid: RecyclerView
    private lateinit var panelEmpty: TextView
    private lateinit var panelTabEmoji: TextView
    private lateinit var panelTabStickers: TextView
    private val panelStickers = ArrayList<StickerItem>()
    private var panelStickersLoaded = false

    // ---------- phase 13: emoji / sticker sync with the web client ----------
    private lateinit var panelCats: View
    private lateinit var panelCatBox: LinearLayout
    private lateinit var emojiSearchBox: View
    private lateinit var emojiSearchInput: EditText
    private lateinit var emojiSearchClear: ImageView
    private var emojiSearchQuery = ""
    private val panelRecent = ArrayList<StickerItem>()
    private val panelPacks = ArrayList<StickerPack>()
    private var emojiTab = 0
    private var stickerTab = 0

    private val timeFmt = SimpleDateFormat("HH:mm", Locale("fa"))

    private val maxUpload = 512L * 1024L * 1024L

    // ---------- phase 12: search, selection, mentions ----------
    private lateinit var selBar: LinearLayout
    private lateinit var selCount: TextView
    private lateinit var searchBar: LinearLayout
    private lateinit var csInput: EditText
    private lateinit var csCount: TextView
    private lateinit var mentionBar: LinearLayout
    private lateinit var mentionLabel: TextView
    private lateinit var reactionBar: LinearLayout
    private lateinit var reactionBarIcon: TextView
    private lateinit var reactionBarLabel: TextView
    private var pendingReactionSeq = 0
    private var selecting = false
    private val selected = LinkedHashSet<Int>()
    private val searchHits = ArrayList<Int>()
    private var searchIndex = -1
    private var searchJob: Job? = null
    private var pendingQuery = ""
    private val searchRunner = Runnable { runSearch(pendingQuery) }
    private val mentionSeqs = ArrayList<Int>()
    private var mentionCursor = -1
    private var myUsername = ""
    private var flashSeq = 0

    // ---------- Telegram style forward bar & options ----------
    private lateinit var forwardBar: View
    private lateinit var fwdBarTitle: TextView
    private lateinit var fwdBarSub: TextView
    private lateinit var fwdBarClose: View
    private var pendingFwdFromChatId = ""
    private var pendingFwdSeqs = ArrayList<Int>()
    private var pendingFwdAuthor = ""
    private var pendingFwdText = ""
    private var pendingFwdKind = ""
    private var fwdHideSender = false
    private var fwdHideCaption = false

    private lateinit var mentionPop: RecyclerView
    private val mentionPick = ArrayList<MentionUser>()
    private var mentionCache: List<MentionUser> = emptyList()
    private var mentionCacheAt = 0L
    private var mentionAt = -1
    private var mentionJob: Job? = null
    private var mentionApplying = false

    data class MentionUser(
        val id: String,
        val name: String,
        val username: String,
        val avatar: String
    )

    data class Msg(
        val seq: Int,
        val authorId: String,
        val author: String,
        val text: String,
        val at: Long,
        val out: Boolean,
        val mediaUrl: String? = null,
        val mediaKind: String = "",
        val mediaName: String = "",
        val mediaSize: Long = 0L,
        val mediaW: Int = 0,
        val mediaH: Int = 0,
        val replyTo: Int = 0,
        val fwdName: String = "",
        val edited: Boolean = false,
        val editedAt: Long = 0L,
        val fwdAvatar: String = "",
        val fwdUserId: String = "",
        val deleted: Boolean = false,
        val stickerEmoji: String = "",
        val duration: Int = 0,
        val blur: String = "",
        val mediaSpoiler: Boolean = false,
        val mediaOnce: Boolean = false,
        val mediaTtl: Int = 0,
        var poll: JSONObject? = null,
        var reactions: JSONObject? = null,
        val service: String = "",
        val svc: List<String> = emptyList(),
        val mediaItems: JSONArray? = null,
        var pending: Boolean = false,
        val rawMedia: JSONObject? = null,
        val storyReply: JSONObject? = null,
        val wallpaperOffer: JSONObject? = null,
        var commentCount: Int = 0,
        val threadPostSeq: Int = 0,
        val discussionChatId: String = "",
        val effect: JSONObject? = null,
        var stickers: JSONArray? = null,
        val tempId: String = "",
        val authorBadge: String = "",
        /** v14.0.89: link preview card from the server (`msg.preview`) */
        var preview: JSONObject? = null
    )

    private val photoEditor = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val edited = res.data?.getStringExtra(PhotoEditorActivity.EXTRA_URI)
        if (res.resultCode == RESULT_OK && edited != null) confirmSendImage(Uri.parse(edited))
    }

    private val videoEditor = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val out = res.data?.getStringExtra(VideoEditorActivity.EXTRA_URI)
        if (res.resultCode == RESULT_OK && out != null) {
            pendingKind = res.data?.getStringExtra(VideoEditorActivity.EXTRA_KIND) ?: "video"
            sendPicked(
                Uri.parse(out),
                res.data?.getStringExtra(VideoEditorActivity.EXTRA_CAPTION) ?: "",
                res.data?.getBooleanExtra(VideoEditorActivity.EXTRA_SPOILER, false) ?: false
            )
        }
    }

    private val wallpaperGalleryPicker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val localPath = ChatWallpaperController.saveGalleryUriLocally(this, uri, "wp_$chatId")
            if (localPath != null) {
                ChatWallpaperController.openWallpaperPreview(this, lifecycleScope, chatId, chatTitleText, localPath) {
                    applyWallpaper()
                }
            }
        }
    }

    private val multiPicker = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris: List<Uri> ->
        if (uris.isEmpty()) return@registerForActivityResult
        if (uris.size == 1) {
            handlePicked(uris[0])
        } else {
            handleAlbumPicked(uris.take(10))
        }
    }

    private val fwdAvatarCache = HashMap<String, android.graphics.drawable.Drawable>()

    private val videoNote = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val uri = res.data?.data
        if (res.resultCode == RESULT_OK && uri != null) sendVideoNote(uri)
        else if (res.resultCode == RESULT_OK) toast(getString(R.string.videonote_failed))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_chat)
        Ui.edgeToEdge(this, findViewById(R.id.chat_root))
        findViewById<GlassSource>(R.id.glass_src)?.let { s ->
            s.underlay = findViewById(R.id.chat_root)
            s.underlayColor = Accent.col(this, R.color.chat_bg)
        }
        /* v14.0.89: learn what the server offers (translate) for the message menu */
        Thread {
            try {
                Api.features()
            } catch (e: Throwable) {
            }
        }.start()
        /* the whole bar stack floats over the messages: only a top margin is
           added so the capsule keeps its compact height under the notch */
        Ui.insetTop(findViewById(R.id.chat_top))
        /* A long press on the header opens management, for whoever holds the
           rights to use it. */
        findViewById<View>(R.id.chat_top)?.setOnLongClickListener {
            if ((chatType == "group" || chatType == "channel") && isChatAdmin()) {
                it.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                GroupAdmin.open(this, chatId, chatType)
                true
            } else {
                false
            }
        }
        Ui.insetPad(findViewById(R.id.chat_bottom), bottom = true, ime = true)
        syncChatPadding()
        Ui.paintAccent(findViewById(R.id.chat_root))
        Ui.reglass(findViewById(R.id.chat_bottom))
        Ui.press(
            findViewById(R.id.attach_btn),
            findViewById(R.id.emoji_btn),
            findViewById(R.id.sticker_btn),
            findViewById(R.id.mic_btn),
            findViewById(R.id.back_btn),
            findViewById(R.id.chat_call_btn),
            findViewById(R.id.chat_more_btn),
            findViewById(R.id.head_avatar)
        )
        if (Store.accentPick > 0) {
            Ui.tintBg(findViewById(R.id.send_btn), Ui.accent(this))
            Ui.tintBg(findViewById(R.id.mic_btn), Ui.accent(this))
        }
        findViewById<ImageButton>(R.id.mic_btn)?.setColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN)
        setupBackSwipe()

        chatId = intent.getStringExtra("chatId") ?: run { finish(); return }
        if (ChatLock.hidden(this, chatId)) {
            /* v14.0.89: a locked chat opens only through its password */
            val back = Intent(this, MainActivity::class.java)
            back.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            back.putExtra("lockedExtras", Bundle(intent.extras ?: Bundle()))
            startActivity(back)
            finish()
            return
        }
        if (android.os.Build.VERSION.SDK_INT >= 33 && ChatLock.isLocked(this, chatId)) {
            try { setRecentsScreenshotEnabled(false) } catch (e: Throwable) { }
        }
        chatType = intent.getStringExtra("chatType") ?: "private"
        isSecret = intent.getBooleanExtra("isSecret", false)
        val passedPeer = intent.getStringExtra("peerId") ?: ""
        if (passedPeer.isNotBlank()) peerId = passedPeer

        // Synchronous cache prime in onCreate to prevent composer flicker
        val cachedChats = try { Cache.loadChats(applicationContext) } catch (_: Exception) { null }
        if (cachedChats != null) {
            for (i in 0 until cachedChats.length()) {
                val c = cachedChats.optJSONObject(i) ?: continue
                if (c.optString("id") == chatId) {
                    chatType = c.optString("type", chatType)
                    if (peerId.isBlank()) peerId = c.optJSONObject("peer")?.optString("id", "") ?: ""
                    chatRow = c
                    break
                }
            }
        }
        if (chatType == "channel" && (chatRow?.optBoolean("isAdmin", false) != true)) {
            findViewById<View>(R.id.composer_box)?.visibility = View.GONE
            findViewById<View>(R.id.channel_bar)?.visibility = View.VISIBLE
        }

        if (!isSecret) {
            secretReady = true
            chatMetaLoaded = true
        }
        applyWallpaper()
        Store.setReactionSeen(chatId)
        pendingJumpSeq = intent.getIntExtra("jumpSeq", 0)
        val fwdSeq = intent.getIntExtra("forwardSeq", 0)
        if (fwdSeq > 0) uiHandler.postDelayed({ pickForwardTargets(listOf(fwdSeq)) }, 900L)

        findViewById<View>(R.id.back_btn).setOnLongClickListener {
            val choices=ShareUi14024.recent(this).filter{it.optString("id")!=chatId}.take(8)
            if(choices.isNotEmpty())Ui.AccentBuilder(this).setTitle(NativeMediaText.text(this,"Recent chats","گفتگوهای اخیر"))
                .setItems(choices.map{it.optString("title").ifBlank{it.optJSONObject("peer")?.optString("name")?:"Chat"}}.toTypedArray()){_,i->
                    startActivity(Intent(this,ChatActivity::class.java).putExtra("chatId",choices[i].getString("id")).putExtra("title",choices[i].optString("title")));finish()
                }.show()
            true
        }
        titleView = findViewById(R.id.title_view)
        statusView = findViewById(R.id.status_view)
        list = findViewById(R.id.msg_list)
        input = findViewById(R.id.input)
        sendBtn = findViewById(R.id.send_btn)
        attachBtn = findViewById(R.id.attach_btn)
        uploadBox = findViewById(R.id.upload_box)
        uploadBar = findViewById(R.id.upload_bar)
        uploadPercent = findViewById(R.id.upload_percent)
        pinBar = findViewById(R.id.pin_bar)
        pinDivider = findViewById(R.id.pin_divider)
        pinText = findViewById(R.id.pin_text)
        replyBar = findViewById(R.id.reply_bar)
        replyBarIcon = findViewById(R.id.reply_bar_icon)
        replyBarTitle = findViewById(R.id.reply_bar_title)
        replyBarText = findViewById(R.id.reply_bar_text)
        stickerBtn = findViewById(R.id.sticker_btn)
        emojiBtn = findViewById(R.id.emoji_btn)

        val suggestBar = findViewById<LinearLayout>(R.id.emoji_suggest_bar)

        fun checkEmojiSuggest(textStr: String) {
            if (suggestBar == null) return
            if (!Store.smartEmojiSuggest) {
                suggestBar.visibility = View.GONE
                return
            }
            val t = textStr.trim()
            if (t.length !in 2..16 || t.contains('\n') || t.contains(' ')) {
                suggestBar.visibility = View.GONE
                return
            }
            val matches = EmojiSearch.search(t, Emoji.categories()).take(4)
            if (matches.isEmpty()) {
                suggestBar.visibility = View.GONE
                return
            }
            suggestBar.removeAllViews()
            val dp = resources.displayMetrics.density
            for (em in matches) {
                val chip = TextView(this@ChatActivity).apply {
                    textSize = 21f
                    setPadding((8 * dp).toInt(), (4 * dp).toInt(), (8 * dp).toInt(), (4 * dp).toInt())
                    Emoji.applyInto(this, em)
                    isClickable = true
                    isFocusable = true
                    setOnClickListener {
                        input.setText(em + " ")
                        input.setSelection(input.text.length)
                        suggestBar.visibility = View.GONE
                    }
                }
                suggestBar.addView(chip)
            }
            suggestBar.visibility = View.VISIBLE
        }

        input.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(s: android.text.Editable?) {
                syncInputAlignment()
                updateSendVisibility(animated = true)
                checkEmojiSuggest(s?.toString() ?: "")
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
        })

        input.setOnLongClickListener { v ->
            val s = input.selectionStart
            val e = input.selectionEnd
            val textToDrag = if (s in 0..e && s != e) {
                input.text.subSequence(s, e).toString().trim()
            } else {
                input.text.toString().trim()
            }
            if (textToDrag.isNotBlank() && textToDrag.length <= 40) {
                val clipData = android.content.ClipData.newPlainText("text", textToDrag)
                val shadow = View.DragShadowBuilder(v)
                v.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                if (android.os.Build.VERSION.SDK_INT >= 24) {
                    v.startDragAndDrop(clipData, shadow, null, 0)
                } else {
                    @Suppress("DEPRECATION")
                    v.startDrag(clipData, shadow, null, 0)
                }
                true
            } else {
                false
            }
        }

        syncInputAlignment()
        updateSendVisibility(animated = false)
        emojiPanel = findViewById(R.id.emoji_panel)
        panelGrid = findViewById(R.id.panel_grid)
        panelEmpty = findViewById(R.id.panel_empty)
        panelTabEmoji = findViewById(R.id.panel_tab_emoji)
        panelTabStickers = findViewById(R.id.panel_tab_stickers)
        panelCats = findViewById(R.id.panel_cats)
        panelCatBox = findViewById(R.id.panel_cat_box)
        emojiSearchBox = findViewById(R.id.emoji_search_box)
        emojiSearchInput = findViewById(R.id.emoji_search_input)
        emojiSearchClear = findViewById(R.id.emoji_search_clear)

        emojiSearchClear.setOnClickListener {
            emojiSearchInput.setText("")
        }

        emojiSearchInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(s: android.text.Editable?) {
                val q = s?.toString()?.trim() ?: ""
                emojiSearchQuery = q
                emojiSearchClear.visibility = if (q.isNotEmpty()) View.VISIBLE else View.GONE
                if (q.isNotEmpty()) {
                    panelCats.visibility = View.GONE
                    filterEmojiGrid(q)
                } else {
                    panelCats.visibility = View.VISIBLE
                    showEmojiTab(emojiTab)
                }
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
        })
        // same two files the web client uses: /emoji-map.json and /emoji.js
        Emoji.ensure(this) {
            if (isPanelOpen() && panelGrid.adapter is EmojiAdapter) showPanelEmoji()
            rebindVisible("emoji")
        }
        Emoji.setReadyListener {
            if (!isFinishing && !isDestroyed) {
                /* v14.0.89: only the rows on screen are re-spanned. A full
                   notifyDataSetChanged() here landed in the middle of the
                   first scroll and rebuilt every ViewHolder (a visible hitch) */
                rebindVisible("emoji")
                if (isPanelOpen() && panelGrid.adapter is EmojiAdapter) panelGrid.adapter?.notifyDataSetChanged()
            }
        }

        forwardBar = findViewById(R.id.forward_bar)
        fwdBarTitle = findViewById(R.id.fwd_bar_title)
        fwdBarSub = findViewById(R.id.fwd_bar_sub)
        fwdBarClose = findViewById(R.id.fwd_bar_close)

        fwdBarClose.setOnClickListener { clearForwardState() }
        forwardBar.setOnClickListener { showForwardOptionsSheet() }

        initIncomingForward()

        val chatTitle = intent.getStringExtra("title") ?: ""
        titleView.text = chatTitle
        val isPeerAdmin = (chatRow?.optJSONObject("peer")?.optBoolean("superAdmin", false) == true) ||
            (chatRow?.optJSONObject("peer")?.optString("username") == "iamamir") ||
            (chatRow?.optJSONObject("peer")?.optString("id") == "iamamir") ||
            peerId == "iamamir" || peerId == "sysbot"
        val chatVerified = chatId == "public" || chatId == "sysbot" || isPeerAdmin ||
            (chatRow?.optBoolean("verified", false) == true)
        if (chatVerified) {
            val d = resources.displayMetrics.density
            val dVer = ContextCompat.getDrawable(this, R.drawable.ic_verified)?.apply {
                val s = (16 * d).toInt()
                setBounds(0, 0, s, s)
            }
            titleView.setCompoundDrawablesRelative(null, null, dVer, null)
            titleView.compoundDrawablePadding = (5 * d).toInt()
        }

        headAvatar = findViewById(R.id.head_avatar)
        headAvatar.text = if (chatTitle.isNotEmpty()) chatTitle.substring(0, 1) else "?"
        Ui.avatarPaint(headAvatar, chatId)
        findViewById<View>(R.id.back_btn).setOnClickListener { finish() }

        val openProfile = View.OnClickListener {
            val pi = Intent(this, ProfileActivity::class.java)
            pi.putExtra("chatId", chatId)
            pi.putExtra("title", chatTitle)
            if (Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled && it.width > 0 && it.height > 0) {
                val options = android.app.ActivityOptions.makeScaleUpAnimation(it, 0, 0, it.width, it.height)
                startActivity(pi, options.toBundle())
            } else startActivity(pi)
        }
        titleView.setOnClickListener(openProfile)
        val copyPeerUsername = {
            val peerUname = chatRow?.optJSONObject("peer")?.optString("username", "") ?: ""
            if (peerUname.isNotBlank()) {
                val clip = getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                clip?.setPrimaryClip(android.content.ClipData.newPlainText("username", "@$peerUname"))
                val isEn = Ui.locale(this).language == "en"
                toast(if (isEn) "Username copied to clipboard" else "نام کاربری کپی شد")
                true
            } else {
                openSearch()
                true
            }
        }
        titleView.setOnLongClickListener { if (chatType == "private") copyPeerUsername() else { openSearch(); true } }
        statusView.setOnLongClickListener { if (chatType == "private") copyPeerUsername() else false }
        headAvatar.setOnClickListener(openProfile)

        layoutManager = LinearLayoutManager(this).apply { stackFromEnd = true }
        attachReplySwipe()
        findViewById<ImageButton>(R.id.chat_call_btn).setOnClickListener { placeCall(false) }
        findViewById<View>(R.id.gcall_bar).setOnClickListener { placeCall(false) }
        findViewById<View>(R.id.contact_bar_add)?.setOnClickListener { addPeerContact() }
        findViewById<View>(R.id.contact_bar_close)?.setOnClickListener {
            /* dismissed for good, so the bar never nags twice in one chat */
            Store.dismissContactBar(chatId)
            findViewById<View>(R.id.contact_bar)?.visibility = View.GONE
        }
        list.layoutManager = layoutManager
        list.adapter = adapter
        BounceOverScroll.attach(list, 32f, 0.28f)
        fixedSize(list)
        list.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 10 else 35)
        if (!App.animationsEnabled) list.itemAnimator = null
        val pool = if (App.tier == App.TIER_LOW) 14 else 35
        list.recycledViewPool.setMaxRecycledViews(0, pool)
        list.recycledViewPool.setMaxRecycledViews(1, pool)
        (list.itemAnimator as? androidx.recyclerview.widget.SimpleItemAnimator)?.let { an ->
            an.supportsChangeAnimations = false
            an.addDuration = 220L
            an.moveDuration = 240L
            an.removeDuration = 160L
            an.changeDuration = 0L
        }

        val jumpBtn = findViewById<View>(R.id.jump_bottom_btn)
        val jumpBadge = findViewById<TextView>(R.id.jump_unread_badge)
        jumpBtn?.setOnClickListener {
            jumpUnreadCount = 0
            jumpBadge?.visibility = View.GONE
            scrollToBottom()
        }

        val scrollHeaderToTop = {
            if (messages.isNotEmpty()) {
                val first = layoutManager.findFirstVisibleItemPosition()
                if (first > 15) list.scrollToPosition(15)
                list.smoothScrollToPosition(0)
            }
        }
        findViewById<View>(R.id.chat_top)?.setOnClickListener { scrollHeaderToTop() }
        findViewById<View>(R.id.chat_head)?.setOnClickListener { scrollHeaderToTop() }
        findViewById<View>(R.id.top_card)?.setOnClickListener { scrollHeaderToTop() }

        layoutManager.initialPrefetchItemCount = if (App.tier == App.TIER_LOW) 3 else 6
        list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
                ReactionAnimationEngine.invalidateActive()
                /* v14.0.89: older pages are fetched well before the top is
                   reached, so a fast fling through photos never stalls */
                if (dy < 0 && !loadingOlder && hasMore) {
                    if (layoutManager.findFirstVisibleItemPosition() <= 15) loadOlder()
                }
                val lastPos = layoutManager.findLastVisibleItemPosition()
                val total = adapter.itemCount
                val farFromBottom = total > 3 && lastPos >= 0 && lastPos < total - 2
                /* nothing at all happens in ordinary frames: the old code
                   restarted the hide animation on every scroll frame and
                   toggled GONE/VISIBLE, which re-laid out the whole screen */
                if (farFromBottom == jumpShown) return
                showJump(farFromBottom)
            }
        })

        var sendPressJob: kotlinx.coroutines.Job? = null
        var sendLongFired = false
        var downX = 0f
        var downY = 0f
        val touchSlop = android.view.ViewConfiguration.get(this).scaledTouchSlop

        sendBtn.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    sendLongFired = false
                    downX = ev.rawX
                    downY = ev.rawY
                    v.animate().scaleX(0.92f).scaleY(0.92f).setDuration(70L).start()
                    sendPressJob?.cancel()
                    sendPressJob = lifecycleScope.launch {
                        delay(380L)
                        if (isActive) {
                            sendLongFired = true
                            v.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                            v.animate().scaleX(1f).scaleY(1f).setDuration(160L).start()
                            val text = input.text.toString().trim()
                            if (text.isNotBlank() && !isSecret) {
                                showSendWithEffectDialog(text)
                            } else {
                                askSchedule()
                            }
                        }
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dist = Math.hypot((ev.rawX - downX).toDouble(), (ev.rawY - downY).toDouble())
                    if (dist > touchSlop * 2) {
                        sendPressJob?.cancel()
                        sendPressJob = null
                        v.animate().scaleX(1f).scaleY(1f).setDuration(160L).start()
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    v.animate().scaleX(1f).scaleY(1f).setDuration(160L).start()
                    sendPressJob?.cancel()
                    sendPressJob = null
                    if (!sendLongFired) {
                        send()
                    }
                    true
                }
                MotionEvent.ACTION_CANCEL -> {
                    v.animate().scaleX(1f).scaleY(1f).setDuration(160L).start()
                    sendPressJob?.cancel()
                    sendPressJob = null
                    true
                }
                else -> false
            }
        }
        attachBtn.setOnClickListener { showAttachSheet() }
        stickerBtn.setOnClickListener { togglePanel(true) }
        emojiBtn.setOnClickListener { togglePanel(false) }
        panelTabEmoji.setOnClickListener { showPanelEmoji() }
        panelTabStickers.setOnClickListener { showPanelStickers() }
        findViewById<View>(R.id.panel_close).setOnClickListener { hidePanel() }
        findViewById<View>(R.id.panel_back).setOnClickListener {
            try {
                val editable = input.text ?: return@setOnClickListener
                val start = input.selectionStart
                val end = input.selectionEnd
                if (start != end && start >= 0 && end >= 0) {
                    val s = minOf(start, end).coerceIn(0, editable.length)
                    val e = maxOf(start, end).coerceIn(0, editable.length)
                    if (s < e) {
                        editable.delete(s, e)
                        input.setSelection(s)
                    }
                } else if (start > 0 && start <= editable.length) {
                    var cur = start
                    val cp = Character.codePointBefore(editable, cur)
                    cur -= Character.charCount(cp)
                    while (cur > 0) {
                        val prevCp = Character.codePointBefore(editable, cur)
                        if (prevCp == 0x200D || prevCp == 0xFE0F || (prevCp in 0x1F3FB..0x1F3FF)) {
                            cur -= Character.charCount(prevCp)
                            if (cur > 0) {
                                val partCp = Character.codePointBefore(editable, cur)
                                cur -= Character.charCount(partCp)
                            }
                        } else break
                    }
                    val delFrom = cur.coerceAtLeast(0)
                    editable.delete(delFrom, start)
                    input.setSelection(delFrom)
                }
            } catch (e: Throwable) {
                Crash.note("panel_back", e)
            }
        }
        input.setOnClickListener { if (isPanelOpen()) hidePanel() }
        findViewById<View>(R.id.reply_close).setOnClickListener { clearComposerState() }
        findViewById<View>(R.id.upload_cancel).setOnClickListener {
            UploadCoordinator.cancel(chatId, this)
            uploadBox.visibility = View.GONE
        }
        findViewById<View>(R.id.pin_close).setOnClickListener { unpinCurrent() }
        pinBar.setOnClickListener {
            if (pinnedSeqs.isNotEmpty()) {
                if (pinIdx >= pinnedSeqs.size) pinIdx = 0
                jumpTo(pinnedSeqs[pinIdx])
                pinIdx = (pinIdx + 1) % pinnedSeqs.size
                paintPinBar()
            }
        }
        pinBar.setOnLongClickListener {
            showPinnedList()
            true
        }
        selBar = findViewById(R.id.sel_bar)
        selCount = findViewById(R.id.sel_count)
        searchBar = findViewById(R.id.csearch_bar)
        csInput = findViewById(R.id.cs_input)
        csCount = findViewById(R.id.cs_count)
        mentionBar = findViewById(R.id.mention_bar)
        mentionLabel = findViewById(R.id.mention_label)
        reactionBar = findViewById(R.id.reaction_bar)
        reactionBarIcon = findViewById(R.id.reaction_bar_icon)
        reactionBarLabel = findViewById(R.id.reaction_bar_label)
        reactionBar.setOnClickListener {
            if (pendingReactionSeq > 0) {
                gotoSeq(pendingReactionSeq)
                pendingReactionSeq = 0
                reactionBar.visibility = View.GONE
            }
        }

        findViewById<View>(R.id.chat_more_btn)?.setOnClickListener { showTopMoreMenu() }
        findViewById<View>(R.id.cs_close).setOnClickListener { closeSearch() }
        findViewById<View>(R.id.cs_calendar)?.setOnClickListener { pickSearchDate() }
        findViewById<View>(R.id.cs_prev).setOnClickListener { stepSearch(1) }
        findViewById<View>(R.id.cs_next).setOnClickListener { stepSearch(-1) }
        csInput.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                pendingQuery = s?.toString() ?: ""
                uiHandler.removeCallbacks(searchRunner)
                uiHandler.postDelayed(searchRunner, 330L)
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
        })

        findViewById<View>(R.id.sel_close).setOnClickListener { exitSelection() }
        findViewById<View>(R.id.sel_copy).setOnClickListener { copySelected() }
        findViewById<View>(R.id.sel_forward).setOnClickListener { forwardSelected() }
        findViewById<View>(R.id.sel_delete).setOnClickListener { deleteSelected() }

        mentionBar.setOnClickListener { nextMention() }
        mentionBar.setOnLongClickListener {
            clearMentions()
            true
        }
        mentionPop = findViewById(R.id.mention_pop)
        setupMentionPicker()

        fetchMyUsername()
        setupVoiceButton()
        setupTypingSignal()
        EmojiInput.attach(input)
        FormatBar.attach(input)

        chatTitleText = chatTitle
        loadChatMeta()
        loadMessages()
        Realtime.addListener(this)
        Realtime.start()
    }

    /* msg_list is match_parent inside glass_src, so new items never resize
       it; lint cannot see through the GlassSource wrapper and flags it */
    @android.annotation.SuppressLint("InvalidSetHasFixedSize")
    private fun fixedSize(rv: RecyclerView) {
        rv.setHasFixedSize(true)
    }

    private var lockAsking = false

    /** v14.0.89: back from the background - a locked chat asks again */
    private fun relockCheck() {
        if (lockAsking || !ChatLock.hidden(this, chatId)) return
        val root = findViewById<View>(R.id.chat_root) ?: return
        lockAsking = true
        root.visibility = View.INVISIBLE
        root.post {
            ChatLock.ask(this, {
                lockAsking = false
                root.visibility = View.VISIBLE
            }, {
                lockAsking = false
                finish()
            })
        }
    }

    override fun onResume() {
        super.onResume()
        relockCheck()
        ShareUi14024.visit(this,chatId)
        applyWallpaper()
        TimedMedia.flush(this)
        for (i in messages.indices.reversed()) {
            val m = messages[i]
            if (Store.timedBurned(chatId, m.seq)) {
                TimedMedia.expire(this, chatId, m.seq, m.mediaUrl)
                messages.removeAt(i)
                adapter.notifyItemRemoved(i)
            }
        }
        Store.activeChatId = chatId
        Notifier.clear(this, chatId)
        UploadCoordinator.onProgressChanged = { cid, pct ->
            if (cid == chatId) {
                runOnUiThread {
                    if (pct < 100) {
                        uploadBox.visibility = View.VISIBLE
                        uploadBar.progress = pct
                        uploadPercent.text = Presence.faNum(pct.toString()) + "%"
                    } else {
                        uploadBar.progress = 100
                        uploadPercent.text = Presence.faNum("100") + "%"
                        uploadBox.postDelayed({
                            uploadBox.animate().alpha(0f).setDuration(220L).withEndAction {
                                uploadBox.visibility = View.GONE
                                uploadBox.alpha = 1f
                                uploadBar.progress = 0
                            }.start()
                        }, 260L)
                    }
                }
            }
        }
        if (UploadCoordinator.isUploading(chatId)) {
            val p = UploadCoordinator.currentProgress(chatId)
            uploadBox.visibility = View.VISIBLE
            uploadBar.progress = p
            uploadPercent.text = Presence.faNum(p.toString()) + "%"
        }
        paintCallBtn()
        Realtime.watchNetwork(applicationContext)
        Realtime.wake()
        AudioHub.attachInline(this, findViewById(R.id.np_host))
        AudioHub.onSpace = { syncTopCard() }
        syncTopCard()
        AudioHub.onOpen = { cid ->
            if (cid == chatId) {
                if (AudioHub.kind == "voice") {
                    val i = indexOfSeq(if (AudioHub.seq > 0) AudioHub.seq else playingSeq)
                    if (i >= 0) list.smoothScrollToPosition(i)
                } else {
                    val cur = musicList.getOrNull(musicIdx)
                        ?: messages.lastOrNull { !it.deleted && isMusicMsg(it) && it.seq == AudioHub.seq }
                        ?: messages.lastOrNull { !it.deleted && isMusicMsg(it) }
                    if (cur != null) showPlayer(cur)
                    else toast(getString(R.string.media_load_failed))
                }
            } else if (cid.isNotBlank()) {
                val i = Intent(this, ChatActivity::class.java)
                i.putExtra("chatId", cid)
                i.putExtra("title", AudioHub.chatTitle)
                startActivity(i)
                overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus:Boolean){super.onWindowFocusChanged(hasFocus);if(hasFocus)UiExtras14024.notice(this)}

    override fun onPause() {
        ReactionAnimationEngine.dismissScreenEffect()
        if(recording)finishRecording(false)
        persistRead()
        super.onPause()
        if (Store.activeChatId == chatId) Store.activeChatId = ""
        gifReleaseAll()
    }

    @Deprecated("Kept for compatibility with API 21 devices")
    override fun onBackPressed() {
        if (ReactionAnimationEngine.dismissScreenEffect()) {
            return
        }
        if (selecting) {
            exitSelection()
            return
        }
        if (searchBar.visibility == View.VISIBLE) {
            closeSearch()
            return
        }
        if (isPanelOpen()) {
            hidePanel()
            return
        }
        @Suppress("DEPRECATION")
        super.onBackPressed()
    }

    override fun finish() {
        super.finish()
        overridePendingTransition(R.anim.push_in_rev, R.anim.push_out_rev)
    }

    override fun onDestroy() {
        ReactionAnimationEngine.dismissScreenEffect()
        if (Store.activeChatId == chatId) Store.activeChatId = ""
        sensorListener?.let { sensorManager?.unregisterListener(it) }
        sensorListener = null
        uiHandler.removeCallbacks(secretRefresh)
        voiceTicker.removeCallbacksAndMessages(null)
        PreparedPlayers.release(voicePreparing);voicePreparing=null
        voiceRecorder.cancel()
        if (recording) finishRecording(false)
        gifReleaseAll()
        Emoji.setReadyListener(null)
        musicTicker.removeCallbacksAndMessages(null)
        AudioHub.detach(this)
        musicDialog?.let { d -> try { d.dismiss() } catch (e: Exception) {} }
        musicDialog = null
        Realtime.removeListener(this)
        super.onDestroy()
    }

    // ---------- Attachments ----------

    private fun showAttachSheet() {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}
        if (uploading) {
            Toast.makeText(this, R.string.upload_busy, Toast.LENGTH_SHORT).show()
            return
        }
        val dialog = Dialog(this)
        val view = LayoutInflater.from(this).inflate(R.layout.sheet_attach, null)
        Ui.reglass(view)
        dialog.setContentView(view)
        Ui.paintAccent(view)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }

        view.findViewById<View>(R.id.sheet_photo).setOnClickListener {
            dialog.dismiss(); onceArmed = false; pendingKind = "image"; launchPicker("image/*")
        }
        view.findViewById<View>(R.id.sheet_once)?.setOnClickListener {
            dialog.dismiss()
            askTimedLength()
        }
        view.findViewById<View>(R.id.sheet_video).setOnClickListener {
            dialog.dismiss(); pendingKind = "video"; launchPicker("video/*")
        }
        view.findViewById<View>(R.id.sheet_video_edit).setOnClickListener {
            dialog.dismiss(); pendingKind = "videoedit"; launchPicker("video/*")
        }
        view.findViewById<View>(R.id.sheet_file).setOnClickListener {
            dialog.dismiss(); pendingKind = "file"; launchPicker("*/*")
        }
        view.findViewById<View>(R.id.sheet_poll_row).setOnClickListener {
            dialog.dismiss(); showPollComposer()
        }
        view.findViewById<View>(R.id.sheet_gif).setOnClickListener {
            dialog.dismiss(); showGifSheet()
        }
        view.findViewById<View>(R.id.sheet_rich_text)?.setOnClickListener {
            dialog.dismiss(); showRichTextToolsSheet()
        }
        view.findViewById<View>(R.id.sheet_cancel).setOnClickListener { dialog.dismiss() }

        dialog.show()
        Glass.blurWindow(dialog.window)
    }

    private fun showRichTextToolsSheet() {
        val isEn = Ui.locale(this).language == "en"
        val tools = listOf(
            Triple(if (isEn) "Insert Table" else "درج جدول", if (isEn) "Interactive multi-column table builder" else "ساخت جدول دو یا چندستونه دلخواه", "TABLE_BUILDER"),
            Triple(if (isEn) "Large Heading (#)" else "تیتر بزرگ (#)", if (isEn) "Main section title" else "تیتر اصلی و بزرگ", "# "),
            Triple(if (isEn) "Medium Heading (##)" else "تیتر متوسط (##)", if (isEn) "Sub-section title" else "زیرعنوان و تیتر بخش", "## "),
            Triple(if (isEn) "Quote Block (>)" else "بخش نقل‌قول (>)", if (isEn) "Highlighted quote line" else "نقل‌قول و یادداشت رنگی", "> "),
            Triple(if (isEn) "Bullet List (•)" else "فهرست نشانه‌دار (•)", if (isEn) "Bulleted items" else "فهرست با نشانه‌های گلوله‌ای", "• "),
            Triple(if (isEn) "Hyperlink ([Text](URL))" else "پیوند اینترنتی ([متن](آدرس))", if (isEn) "Clickable web link" else "ساخت لینک قابل کلیک", if (isEn) "[Link text](https://example.com)" else "[متن لینک](https://example.com)")
        )

        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(16f), px(12f), px(16f), px(20f))
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Accent.col(this@ChatActivity, R.color.panel))
                cornerRadii = floatArrayOf(20f * d, 20f * d, 20f * d, 20f * d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Color.parseColor("#44FFFFFF"))
            }
        }
        root.addView(grab)

        val head = TextView(this).apply {
            text = if (isEn) "Rich Text & Table Tools" else "قالب‌بندی و ابزار متن و جدول"
            textSize = 16f
            setTextColor(Accent.col(this@ChatActivity, R.color.text))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 0, 0, px(12f))
        }
        root.addView(head)

        for (item in tools) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(px(12f), px(10f), px(12f), px(10f))
                background = android.graphics.drawable.GradientDrawable().apply {
                    cornerRadius = 10f * d
                    setColor(Accent.col(this@ChatActivity, R.color.panel2))
                }
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = px(8f) }
                layoutParams = lp
                Ui.press(this)
                setOnClickListener {
                    dialog.dismiss()
                    if (item.third == "TABLE_BUILDER") {
                        showTableBuilderDialog()
                        return@setOnClickListener
                    }
                    val text = input.text ?: return@setOnClickListener
                    val s = input.selectionStart.coerceAtLeast(0)
                    val e = input.selectionEnd.coerceAtLeast(0)
                    val minS = minOf(s, e)
                    val maxE = maxOf(s, e)
                    text.replace(minS, maxE, item.third)
                    input.setSelection(minS + item.third.length)
                    input.requestFocus()
                }
            }

            val tTitle = TextView(this).apply {
                text = item.first
                textSize = 14f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setTextColor(Accent.col(this@ChatActivity, R.color.text))
            }
            val tDesc = TextView(this).apply {
                text = item.second
                textSize = 12f
                setTextColor(Accent.col(this@ChatActivity, R.color.sub))
                val lpD = LinearLayout.LayoutParams(-2, -2).apply { topMargin = px(2f) }
                layoutParams = lpD
            }
            row.addView(tTitle)
            row.addView(tDesc)
            root.addView(row)
        }

        dialog.setContentView(root)
        dialog.show()
    }

    private fun showTableBuilderDialog() {
        val isEn = Ui.locale(this).language == "en"
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        var cols = 2
        var rows = 2

        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(18f), px(14f), px(18f), px(20f))
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Accent.col(this@ChatActivity, R.color.panel))
                cornerRadii = floatArrayOf(20f * d, 20f * d, 20f * d, 20f * d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Color.parseColor("#44FFFFFF"))
            }
        }
        root.addView(grab)

        val head = TextView(this).apply {
            text = if (isEn) "Table Builder" else "ساخت و درج جدول"
            textSize = 16f
            setTextColor(Accent.col(this@ChatActivity, R.color.text))
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 0, 0, px(12f))
        }
        root.addView(head)

        fun makeStepper(title: String, initial: Int, onValChange: (Int) -> Unit): View {
            var v = initial
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, px(4f), 0, px(4f))
            }
            val label = TextView(this).apply {
                text = title
                textSize = 14f
                setTextColor(Accent.col(this@ChatActivity, R.color.text))
                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
            }
            row.addView(label)

            val minus = TextView(this).apply {
                text = "−"
                textSize = 18f
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                background = android.graphics.drawable.GradientDrawable().apply {
                    shape = android.graphics.drawable.GradientDrawable.OVAL
                    setColor(Accent.col(this@ChatActivity, R.color.panel2))
                }
                layoutParams = LinearLayout.LayoutParams(px(32f), px(32f))
                Ui.press(this)
            }
            val countTv = TextView(this).apply {
                text = v.toString()
                textSize = 15f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setTextColor(Ui.accent(this@ChatActivity))
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(px(34f), -2)
            }
            val plus = TextView(this).apply {
                text = "+"
                textSize = 18f
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                background = android.graphics.drawable.GradientDrawable().apply {
                    shape = android.graphics.drawable.GradientDrawable.OVAL
                    setColor(Accent.col(this@ChatActivity, R.color.panel2))
                }
                layoutParams = LinearLayout.LayoutParams(px(32f), px(32f))
                Ui.press(this)
            }
            minus.setOnClickListener {
                if (v > 1) { v--; countTv.text = v.toString(); onValChange(v) }
            }
            plus.setOnClickListener {
                if (v < 5) { v++; countTv.text = v.toString(); onValChange(v) }
            }
            row.addView(minus)
            row.addView(countTv)
            row.addView(plus)
            return row
        }

        val tableScroll = android.widget.ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(-1, px(240f)).apply {
                topMargin = px(6f)
                bottomMargin = px(6f)
            }
        }
        val gridBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        tableScroll.addView(gridBox)

        val colInputs = ArrayList<EditText>()
        val cellInputs = ArrayList<ArrayList<EditText>>()

        fun updateGridInputs() {
            gridBox.removeAllViews()
            colInputs.clear()
            cellInputs.clear()

            val titlesHint = TextView(this).apply {
                text = if (isEn) "Column Titles:" else "عناوین ستون‌ها:"
                textSize = 13f
                setTextColor(Accent.col(this@ChatActivity, R.color.sub))
                setPadding(0, px(4f), 0, px(4f))
            }
            gridBox.addView(titlesHint)

            val headRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = px(8f) }
            }
            for (i in 1..cols) {
                val et = EditText(this).apply {
                    setHint(if (isEn) "Col $i" else "ستون $i")
                    setText(if (isEn) "Header $i" else "ستون $i")
                    textSize = 13f
                    setTextColor(Accent.col(this@ChatActivity, R.color.text))
                    background = android.graphics.drawable.GradientDrawable().apply {
                        cornerRadius = 8f * d
                        setColor(Accent.col(this@ChatActivity, R.color.panel2))
                        setStroke(px(1f), Color.parseColor("#22FFFFFF"))
                    }
                    setPadding(px(8f), px(7f), px(8f), px(7f))
                    layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply {
                        if (i < cols) marginEnd = px(6f)
                    }
                    setSingleLine(true)
                }
                colInputs.add(et)
                headRow.addView(et)
            }
            gridBox.addView(headRow)

            val rowsHint = TextView(this).apply {
                text = if (isEn) "Row Contents:" else "محتوای سطرها:"
                textSize = 13f
                setTextColor(Accent.col(this@ChatActivity, R.color.sub))
                setPadding(0, px(4f), 0, px(4f))
            }
            gridBox.addView(rowsHint)

            for (r in 1..rows) {
                val rowCells = ArrayList<EditText>()
                val rRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = px(6f) }
                }
                for (c in 1..cols) {
                    val et = EditText(this).apply {
                        setHint(if (isEn) "$r,$c" else "$r،$c")
                        textSize = 13f
                        setTextColor(Accent.col(this@ChatActivity, R.color.text))
                        background = android.graphics.drawable.GradientDrawable().apply {
                            cornerRadius = 8f * d
                            setColor(Accent.col(this@ChatActivity, R.color.panel2))
                            setStroke(px(1f), Color.parseColor("#22FFFFFF"))
                        }
                        setPadding(px(8f), px(7f), px(8f), px(7f))
                        layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply {
                            if (c < cols) marginEnd = px(6f)
                        }
                        setSingleLine(true)
                    }
                    rowCells.add(et)
                    rRow.addView(et)
                }
                cellInputs.add(rowCells)
                gridBox.addView(rRow)
            }
        }

        root.addView(makeStepper(if (isEn) "Columns" else "تعداد ستون‌ها", cols) { c -> cols = c; updateGridInputs() })
        root.addView(makeStepper(if (isEn) "Rows" else "تعداد سطرها", rows) { r -> rows = r; updateGridInputs() })
        updateGridInputs()
        root.addView(tableScroll)

        val btnInsert = TextView(this).apply {
            text = if (isEn) "Insert Table" else "درج جدول"
            textSize = 15f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 20f * d
                setColor(Color.parseColor("#3390EC"))
            }
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                px(44f)
            ).apply { topMargin = px(10f) }
            layoutParams = lp
            Ui.press(this)
            setOnClickListener {
                dialog.dismiss()
                val colTitles = colInputs.mapIndexed { idx, et ->
                    et.text.toString().trim().ifBlank { if (isEn) "Col ${idx + 1}" else "ستون ${idx + 1}" }
                }
                val sb = StringBuilder()
                sb.append("\n| ").append(colTitles.joinToString(" | ")).append(" |\n")
                sb.append("|").append(colTitles.map { "---" }.joinToString("|")).append("|\n")
                for (r in 0 until rows) {
                    val cells = (0 until cols).map { c ->
                        val et = cellInputs.getOrNull(r)?.getOrNull(c)
                        val v = et?.text?.toString()?.trim() ?: ""
                        if (v.isBlank()) (if (isEn) "-" else "—") else v
                    }
                    sb.append("| ").append(cells.joinToString(" | ")).append(" |\n")
                }
                val text = input.text ?: return@setOnClickListener
                val s = input.selectionStart.coerceAtLeast(0)
                val e = input.selectionEnd.coerceAtLeast(0)
                val minS = minOf(s, e)
                val maxE = maxOf(s, e)
                val tblStr = sb.toString()
                text.replace(minS, maxE, tblStr)
                input.setSelection(minS + tblStr.length)
                input.requestFocus()
            }
        }
        root.addView(btnInsert)

        dialog.setContentView(root)
        dialog.show()
    }

    /* ============================================================ */
    private class GifItem(
        val url: String, val width: Int, val height: Int, val title: String
    )

    private var gifDialog: Dialog? = null

    private fun showGifSheet() {
        val dialog = Dialog(this)
        val view = LayoutInflater.from(this).inflate(R.layout.sheet_gifs, null)
        Ui.reglass(view)
        dialog.setContentView(view)
        Ui.paintAccent(view)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }
        gifDialog = dialog

        val grid = view.findViewById<RecyclerView>(R.id.gif_grid)
        val empty = view.findViewById<TextView>(R.id.gif_empty)
        val items = ArrayList<GifItem>()
        val adapter = GifAdapter(items) { dialog.dismiss() }
        grid.layoutManager = androidx.recyclerview.widget.StaggeredGridLayoutManager(
            2, androidx.recyclerview.widget.StaggeredGridLayoutManager.VERTICAL
        )
        grid.adapter = adapter

        fun reload() {
            lifecycleScope.launch {
                try {
                    val arr = withContext(Dispatchers.IO) { Api.gifs() }
                    items.clear()
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val u = o.optString("url", "")
                        if (u.isBlank()) continue
                        items.add(GifItem(u, o.optInt("width", 0), o.optInt("height", 0), o.optString("title", "")))
                    }
                    adapter.notifyDataSetChanged()
                    empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
                } catch (e: Exception) {
                    empty.visibility = View.VISIBLE
                }
            }
        }
        adapter.onChanged = { reload() }
        reload()

        view.findViewById<View>(R.id.gif_add).setOnClickListener {
            pendingKind = "gif"
            launchPicker("*/*")
        }
        dialog.setOnDismissListener { gifDialog = null }
        dialog.show()
        Glass.blurWindow(dialog.window)
    }

    private inner class GifAdapter(
        val items: List<GifItem>,
        val onSent: () -> Unit
    ) : RecyclerView.Adapter<GifAdapter.VH>() {

        var onChanged: (() -> Unit)? = null

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            val img: ImageView = v.findViewById(R.id.gif_img)
            val del: ImageView = v.findViewById(R.id.gif_del)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH =
            VH(LayoutInflater.from(parent.context).inflate(R.layout.item_gif, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val g = items[position]
            val colW = (holder.itemView.resources.displayMetrics.widthPixels / 2) -
                (16 * holder.itemView.resources.displayMetrics.density).toInt()
            val h = if (g.width > 0 && g.height > 0) {
                (colW.toFloat() * g.height / g.width).toInt()
            } else (colW * 0.72f).toInt()
            holder.img.layoutParams = holder.img.layoutParams.apply { height = h }

            Media.anyGifInto(holder.img, g.url, colW * 2, true)

            holder.itemView.setOnClickListener {
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            Api.sendGif(chatId, g.url, g.width, g.height, g.title,
                                if (replyToSeq > 0) replyToSeq else null)
                        }
                        clearComposerState()
                        onSent()
                        loadMessages()
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            holder.del.setOnClickListener {
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.removeGif(g.url) }
                        toast(getString(R.string.gif_removed))
                        onChanged?.invoke()
                    } catch (e: Exception) {
                    }
                }
            }
        }
    }

    private fun launchPicker(mime: String) {
        try {
            multiPicker.launch(mime)
        } catch (e: Exception) {
            Toast.makeText(this, R.string.picker_failed, Toast.LENGTH_SHORT).show()
        }
    }

    private fun displayName(uri: Uri): String {
        var name = uri.lastPathSegment?.takeIf { it.isNotBlank() } ?: "file"
        try {
            contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && c.moveToFirst()) {
                    val v = c.getString(idx)
                    if (!v.isNullOrBlank()) name = v
                }
            }
        } catch (e: Exception) {
        }
        return name
    }

    private fun fileSize(uri: Uri): Long {
        try {
            contentResolver.query(uri, null, null, null, null)?.use { c ->
                val idx = c.getColumnIndex(OpenableColumns.SIZE)
                if (idx >= 0 && c.moveToFirst() && !c.isNull(idx)) {
                    val v = c.getLong(idx)
                    if (v > 0L) return v
                }
            }
        } catch (e: Exception) {
        }
        try {
            contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                val v = pfd.statSize
                if (v > 0L) return v
            }
        } catch (e: Exception) {
        }
        return 0L
    }

    private fun handlePicked(uri: Uri) {
        if(MediaFormats.animationCandidate(this,uri)){pendingKind="gif";confirmSendMedia(uri,false);return}
        if (pendingKind == "gif") {
            val mime = contentResolver.getType(uri) ?: ""
            val name = displayName(uri).lowercase(Locale.US)
            val gifish = mime == "image/gif" || name.endsWith(".gif") ||
                mime.startsWith("video/") || name.endsWith(".mp4") || name.endsWith(".webm") ||
                mime == "image/webp" || name.endsWith(".webp")
            if (!gifish) pendingKind = "image"
        }
        if (pendingKind == "image") {
            confirmSendMedia(uri, false)
            return
        }
        if (pendingKind == "video") {
            confirmSendMedia(uri, true)
            return
        }
        if (pendingKind == "videoedit") {
            val i = Intent(this, VideoEditorActivity::class.java)
            i.putExtra(VideoEditorActivity.EXTRA_URI, uri.toString())
            videoEditor.launch(i)
            return
        }
        sendPicked(uri, input.text.toString().trim())
    }

    private fun handleAlbumPicked(uris: List<Uri>) {
        if (!chatMetaLoaded || (isSecret && !secretReady)) {
            toast(getString(R.string.secret_pending_14024))
            return
        }
        val isEn = Ui.locale(this).language == "en"
        val count = uris.size
        val title = if (isEn) "Send $count media items as album" else "ارسال ${Presence.faNum(count.toString())} تصویر به‌صورت آلبوم"

        val d = resources.displayMetrics.density
        fun px(n: Float) = (n * d).toInt()

        val cap = EditText(this).apply {
            hint = if (isEn) "Add a caption…" else "افزودن توضیح…"
            textSize = 15f
            setTextColor(Accent.col(this@ChatActivity, R.color.text))
            setHintTextColor(Accent.col(this@ChatActivity, R.color.sub))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 12f * d
                setColor(Accent.col(this@ChatActivity, R.color.panel2))
                setStroke(px(1f), Accent.col(this@ChatActivity, R.color.divider))
            }
            setPadding(px(14f), px(10f), px(14f), px(10f))
        }

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(18f), px(8f), px(18f), px(4f))
            addView(cap)
        }

        Ui.AccentBuilder(this)
            .setTitle(title)
            .setView(box)
            .setPositiveButton(R.string.send) { _, _ ->
                val text = cap.text.toString().trim()
                sendAlbum(uris, text)
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun sendAlbum(uris: List<Uri>, caption: String) {
        uploadBox.visibility = View.VISIBLE
        uploadBar.progress = 0
        uploadPercent.text = "0%"
        UploadCoordinator.uploadAlbum(this, chatId, uris, caption, isSecret)
    }

    private fun clearAlbumInBox(holder: MsgAdapter.VH, currentSeq: Int = -1) {
        val box = holder.mediaBox as? ViewGroup ?: return
        val existing = box.findViewWithTag<View>("album_grid")
        if (existing != null) {
            val tagSeq = existing.getTag(R.id.tag_album_seq) as? Int ?: -1
            if (tagSeq != currentSeq || currentSeq == -1) {
                box.removeView(existing)
                holder.mediaImage.visibility = View.VISIBLE
            }
        }
    }

    private fun renderAlbumInBox(holder: MsgAdapter.VH, m: Msg) {
        val box = holder.mediaBox as? FrameLayout ?: return
        val existing = box.findViewWithTag<View>("album_grid")
        if (existing != null && (existing.getTag(R.id.tag_album_seq) as? Int) == m.seq) {
            holder.mediaImage.visibility = View.GONE
            return
        }
        clearAlbumInBox(holder, m.seq)
        holder.mediaImage.visibility = View.GONE
        box.background = null

        val items = m.mediaItems ?: return
        val count = items.length().coerceAtMost(10)
        if (count <= 0) return

        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val urls = ArrayList<String>()
        val names = ArrayList<String>()
        for (i in 0 until count) {
            val itm = items.optJSONObject(i) ?: continue
            val u = itm.optString("url", "")
            if (u.isNotBlank()) {
                urls.add(u)
                names.add(itm.optString("name", m.author))
            }
        }
        if (urls.isEmpty()) return

        val cols = when {
            urls.size == 1 -> 1
            urls.size in 2..4 -> 2
            else -> 3
        }
        val rows = (urls.size + cols - 1) / cols
        val rowH = when {
            urls.size <= 2 -> px(180f)
            urls.size <= 4 -> px(130f)
            else -> px(95f)
        }
        val totalH = rows * rowH + (rows - 1) * px(3f)

        box.layoutParams = box.layoutParams.apply {
            width = px(280f)
            height = totalH
        }

        val grid = LinearLayout(this).apply {
            tag = "album_grid"
            setTag(R.id.tag_album_seq, m.seq)
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }

        for (r in 0 until rows) {
            val rowLayout = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, rowH).apply {
                    if (r > 0) topMargin = px(3f)
                }
            }
            val startIdx = r * cols
            val endIdx = minOf(startIdx + cols, urls.size)
            for (idx in startIdx until endIdx) {
                val iv = ImageView(this).apply {
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                        if (idx > startIdx) marginStart = px(3f)
                    }
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    clipToOutline = true
                    outlineProvider = roundOutline
                    setBackgroundColor(android.graphics.Color.parseColor("#33000000"))
                    Media.into(this, urls[idx], 480, force = true)
                    isClickable = true
                    setOnClickListener {
                        val intent = Intent(this@ChatActivity, ViewerActivity::class.java)
                        intent.putExtra("urls", urls.toTypedArray())
                        intent.putExtra("authors", names.toTypedArray())
                        intent.putExtra("index", idx)
                        val opts = androidx.core.app.ActivityOptionsCompat.makeScaleUpAnimation(
                            this, 0, 0, this.width, this.height
                        )
                        startActivity(intent, opts.toBundle())
                    }
                    setOnLongClickListener {
                        showMsgPop(m, holder.bubble)
                        true
                    }
                }
                rowLayout.addView(iv)
            }
            grid.addView(rowLayout)
        }
        box.addView(grid)
    }

    /** Photo preview with an optional caption, so pictures are no longer fired off blindly. */
    private fun confirmSendImage(uri: Uri) = confirmSendMedia(uri, false)

    private fun confirmSendMedia(uri: Uri, isVideo: Boolean) {
        val d = resources.displayMetrics.density
        val box = android.widget.LinearLayout(this)
        box.orientation = android.widget.LinearLayout.VERTICAL
        box.layoutDirection = View.LAYOUT_DIRECTION_RTL
        box.setPadding((18 * d).toInt(), (18 * d).toInt(), (18 * d).toInt(), (6 * d).toInt())

        val img = android.widget.ImageView(this)
        val ilp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT, (215 * d).toInt()
        )
        img.layoutParams = ilp
        img.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
        Ui.surface(img, R.drawable.card_bg)
        img.clipToOutline = true
        val preview = if (isVideo) videoFrame(uri) else try {
            val opts = BitmapFactory.Options()
            opts.inSampleSize = 4
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        } catch (e: Exception) {
            null
        }
        if (preview != null) img.setImageBitmap(preview)
        box.addView(img)

        val cap = android.widget.EditText(this)
        val clp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        clp.topMargin = (14 * d).toInt()
        cap.layoutParams = clp
        cap.hint = getString(R.string.caption_hint)
        cap.setText(input.text.toString())
        cap.setSingleLine(false)
        cap.maxLines = 3
        Ui.surface(cap, R.drawable.search_bg)
        cap.setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (10 * d).toInt())
        cap.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.text))
        cap.setHintTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
        cap.textSize = 15f
        EmojiInput.attach(cap)
        box.addView(cap)

        val spo = android.widget.CheckBox(this)
        val slp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        slp.topMargin = (10 * d).toInt()
        spo.layoutParams = slp
        spo.text = getString(R.string.send_spoiler)
        spo.textSize = 14f
        spo.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.text))
        Ui.tintSwitch(spo)

        val sizeText = Media.humanSize(fileSize(uri))
        val qhead = android.widget.TextView(this)
        val hlp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        hlp.topMargin = (12 * d).toInt()
        qhead.layoutParams = hlp
        qhead.text = getString(R.string.qual_head)
        qhead.textSize = 12f
        qhead.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.sub))
        box.addView(qhead)
        val quals = android.widget.RadioGroup(this)
        val qlp = android.widget.LinearLayout.LayoutParams(
            android.widget.LinearLayout.LayoutParams.MATCH_PARENT,
            android.widget.LinearLayout.LayoutParams.WRAP_CONTENT
        )
        qlp.topMargin = (2 * d).toInt()
        quals.layoutParams = qlp
        quals.orientation = android.widget.LinearLayout.VERTICAL
        val qIds = HashMap<Int, String>()
        val qOpts = if (isVideo)
            listOf("hd" to getString(R.string.qual_video), "file" to getString(R.string.qual_file))
        else listOf(
            "compress" to getString(R.string.qual_compress),
            "hd" to getString(R.string.qual_hd),
            "file" to getString(R.string.qual_file)
        )
        var qseq = 0x71A0
        for ((qid, qlabel) in qOpts) {
            val rb = android.widget.RadioButton(this)
            rb.id = qseq++
            rb.text = if (qid == "compress") qlabel
                else getString(R.string.qual_size_fmt, qlabel, sizeText)
            rb.textSize = 14f
            rb.setTextColor(androidx.core.content.ContextCompat.getColor(this, R.color.text))
            Ui.tintSwitch(rb)
            quals.addView(rb)
            qIds[rb.id] = qid
        }
        quals.check(quals.getChildAt(0).id)
        if (!isVideo) {
            val want = Store.imgQuality
            if (want != "file") {
                for ((rid, qv) in qIds) if (qv == want) { quals.check(rid); break }
            }
        }
        box.addView(quals)
        quals.setOnCheckedChangeListener { _, checked ->
            val doc = qIds[checked] == "file"
            spo.isEnabled = !doc
            if (doc) spo.isChecked = false
        }
        box.addView(spo)

        Ui.AccentBuilder(this, R.style.AppDialog)
            .setView(box)
            .setPositiveButton(getString(if (isVideo) R.string.send_video else R.string.send_photo)) { _, _ ->
                val q = qIds[quals.checkedRadioButtonId] ?: "hd"
                if (!isVideo && q != "file") Store.imgQuality = q
                sendPicked(uri, cap.text.toString().trim(), spo.isChecked, q)
            }
            .apply {
                if (!isVideo && !MediaFormats.animationCandidate(this@ChatActivity,uri)) setNeutralButton(getString(R.string.edit_photo)) { _, _ -> openPhotoEditor(uri, false) }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun videoFrame(uri: Uri): android.graphics.Bitmap? {
        val mmr = android.media.MediaMetadataRetriever()
        return try {
            contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                mmr.setDataSource(pfd.fileDescriptor)
            }
            mmr.frameAtTime
        } catch (e: Throwable) {
            null
        } finally {
            try { mmr.release() } catch (e: Throwable) {}
        }
    }

    private fun openPhotoEditor(uri: Uri, square: Boolean) {
        val i = Intent(this, PhotoEditorActivity::class.java)
        i.putExtra(PhotoEditorActivity.EXTRA_URI, uri.toString())
        i.putExtra(PhotoEditorActivity.EXTRA_SQUARE, square)
        photoEditor.launch(i)
    }

    private fun uploadForChat(bytes:ByteArray,name:String,progress:((Int)->Unit)?=null):JSONObject =
        if(isSecret)SecretMedia14024.upload(this,chatId,bytes.inputStream(),name,progress) else Api.upload(bytes,name,progress)
    private fun uploadStreamForChat(input:java.io.InputStream,total:Long,name:String,progress:((Int)->Unit)?=null):JSONObject =
        if(isSecret)SecretMedia14024.upload(this,chatId,input,name,progress) else Api.uploadStream(input,total,name,progress)

    private fun sendPicked(uri: Uri, caption: String, spoiler: Boolean = false, qual: String = "compress") {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}
        val kind = if (qual == "file") "file" else pendingKind
        uploadBox.visibility = View.VISIBLE
        uploadBar.progress = 0
        uploadPercent.text = Presence.faNum("0") + "%"
        UploadCoordinator.uploadMedia(this, chatId, uri, caption, kind, spoiler, qual, isSecret)
        input.setText("")
    }

    private fun openViewer(target: Msg, src: View? = null) {
        Ui.flushHint(this)
        val urls = ArrayList<String>()
        val kinds = ArrayList<String>()
        val caps = ArrayList<String>()
        val authors = ArrayList<String>()
        val times = ArrayList<Long>()
        var idx = 0
        for (m in messages) {
            if (m.deleted || Store.timedBurned(chatId, m.seq)) continue
            if (target.mediaOnce && m.seq != target.seq) continue
            if (!target.mediaOnce && m.mediaOnce) continue
            val kind = m.mediaKind
            val isMedia = kind == "image" || kind == "photo" || kind == "gif" || kind == "video" || kind == "videonote"
            if (!isMedia) continue
            if (m.seq != target.seq && m.mediaSpoiler && !spoilerOpen.contains(m.seq)) continue
            val u = m.mediaUrl
            if (!u.isNullOrBlank()) {
                if (m.seq == target.seq) idx = urls.size
                urls.add(u)
                kinds.add(kind)
                caps.add(m.text)
                authors.add(if (m.out) (Store.userName ?: "") else m.author)
                times.add(m.at)
            } else if (m.mediaItems != null) {
                val itms = m.mediaItems
                for (j in 0 until itms.length()) {
                    val itm = itms.optJSONObject(j) ?: continue
                    val iu = itm.optString("url", "")
                    if (iu.isNotBlank()) {
                        if (m.seq == target.seq && urls.isEmpty()) idx = urls.size
                        urls.add(iu)
                        kinds.add(itm.optString("kind", "image"))
                        caps.add(m.text)
                        authors.add(if (m.out) (Store.userName ?: "") else m.author)
                        times.add(m.at)
                    }
                }
            }
        }
        if (urls.isEmpty()) {
            val u = target.mediaUrl
            if (!u.isNullOrBlank()) {
                urls.add(u)
                kinds.add(target.mediaKind)
                caps.add(target.text)
                authors.add(if (target.out) (Store.userName ?: "") else target.author)
                times.add(target.at)
                idx = 0
            }
        }
        if (urls.isEmpty()) return
        val intent = Intent(this, ViewerActivity::class.java).putExtra("secret", isSecret)
        intent.putExtra("once", target.mediaOnce)
        intent.putExtra("ttl", target.mediaTtl)
        /* The viewer needs to know which picture in which chat it is showing,
           so the countdown of a timed picture can be remembered rather than
           restarted, and whose picture it is: the sender may look at their own
           picture as often as they like without destroying it. */
        intent.putExtra("chatId", chatId)
        intent.putExtra("seq", target.seq)
        intent.putExtra("mine", target.out)
        intent.putExtra("urls", urls.toTypedArray())
        intent.putExtra("kinds", kinds.toTypedArray())
        intent.putExtra("caps", caps.toTypedArray())
        intent.putExtra("authors", authors.toTypedArray())
        intent.putExtra("times", times.toLongArray())
        intent.putExtra("index", idx)
        var opts: android.os.Bundle? = null
        if (src != null && src.width > 0 && src.height > 0 && App.animationsEnabled) {
            opts = try {
                android.app.ActivityOptions
                    .makeScaleUpAnimation(src, 0, 0, src.width, src.height).toBundle()
            } catch (e: Exception) {
                null
            }
        }
        if (opts != null) {
            startActivity(intent, opts)
        } else {
            startActivity(intent)
            overridePendingTransition(R.anim.fade_in, 0)
        }
    }

    private fun openExternally(url: String, kind: String, name: String = "") {
        val full = Api.abs(url) ?: return
        val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
        val byExt = if (ext.isNotBlank())
            android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) else null
        val mime = byExt ?: when (kind) {
            "video", "videonote" -> "video/*"
            "audio", "voice" -> "audio/*"
            else -> "*/*"
        }
        val withName = if (name.isBlank()) full
        else full + (if (full.contains('?')) "&" else "?") + "name=" +
            java.net.URLEncoder.encode(name, "UTF-8")
        try {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(withName), mime)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Toast.makeText(this, R.string.no_app_to_open, Toast.LENGTH_SHORT).show()
        }
    }


    private fun parse(o: JSONObject): Msg {
        val gone = o.optBoolean("burned", false) || Store.timedBurned(chatId, o.optInt("seq", 0))
        val authorId = o.optString("authorId", "")
        val decrypted = E2E.reveal(this,chatId,peerId,authorId,o.optString("text",""))
        val decoded = if(isSecret)SecretMedia14024.unpack(this,chatId,decrypted) else Pair(decrypted,null)
        val md = decoded.second ?: if(isSecret && E2E.isPair(decrypted)) null else o.optJSONObject("media")
        var mUrl: String? = null
        if (md != null) {
            val u = md.optString("url", "")
            if (u.isNotBlank()) mUrl = u
        }
        return Msg(
            seq = o.optInt("seq", 0),
            authorId = authorId,
            author = o.optString("authorName", ""),
            /* Sealed envelopes are opened here once and cached, so every
               later redraw shows the text instead of base64. */
            text = decoded.first,
            at = if (o.optLong("at", 0L) > 0L) o.optLong("at", 0L) else o.optLong("sentAt", 0L),
            out = authorId == Store.userId,
            mediaUrl = if (gone) null else mUrl,
            mediaKind = md?.optString("kind", "file") ?: "",
            mediaName = md?.optString("name", "") ?: "",
            mediaSize = md?.optLong("size", 0L) ?: 0L,
            mediaW = md?.optInt("width", 0) ?: 0,
            mediaH = md?.optInt("height", 0) ?: 0,
            replyTo = o.optInt("replyTo", 0),
            fwdName = run {
                if (!o.has("fwdFrom") || o.isNull("fwdFrom")) return@run ""
                val fObj = o.optJSONObject("fwdFrom")
                var nm = fObj?.optString("name", "") ?: ""
                if (nm == "null") nm = ""
                if (nm.isBlank() && fObj != null) {
                    val uid = fObj.optString("userId", "")
                    if (uid.isNotBlank() && uid != "null") {
                        val cachedChats = Cache.loadChats(this@ChatActivity)
                        for (i in 0 until (cachedChats?.length() ?: 0)) {
                            val cObj = cachedChats?.optJSONObject(i) ?: continue
                            val peer = cObj.optJSONObject("peer")
                            if (peer?.optString("id") == uid) {
                                nm = peer.optString("name", "")
                                break
                            }
                        }
                    }
                    if (nm.isBlank()) nm = fObj.optString("title", "")
                    if (nm == "null") nm = ""
                }
                if (nm.isBlank() && o.has("fwdFrom") && !o.isNull("fwdFrom")) {
                    val rawStr = o.optString("fwdFrom", "").trim()
                    if (rawStr.isNotBlank() && rawStr != "null" && !rawStr.startsWith("{")) {
                        nm = rawStr
                    }
                }
                if (nm == "null") "" else nm
            },
            edited = o.optLong("editedAt", 0L) > 0L,
            editedAt = o.optLong("editedAt",0L),
            fwdAvatar = run {
                if (!o.has("fwdFrom") || o.isNull("fwdFrom")) return@run ""
                val fObj = o.optJSONObject("fwdFrom")
                var av = fObj?.optString("avatar", "") ?: ""
                if (av == "null") av = ""
                if (av.isBlank() && fObj != null) {
                    val uid = fObj.optString("userId", "")
                    if (uid.isNotBlank() && uid != "null") {
                        val cachedChats = Cache.loadChats(this@ChatActivity)
                        for (i in 0 until (cachedChats?.length() ?: 0)) {
                            val cObj = cachedChats?.optJSONObject(i) ?: continue
                            val peer = cObj.optJSONObject("peer")
                            if (peer?.optString("id") == uid) {
                                av = peer.optString("avatar", "")
                                break
                            }
                        }
                    }
                }
                if (av == "null") "" else av
            },
            fwdUserId = run {
                if (!o.has("fwdFrom") || o.isNull("fwdFrom")) ""
                else {
                    val uid = o.optJSONObject("fwdFrom")?.optString("userId", "") ?: ""
                    if (uid == "null") "" else uid
                }
            },
            deleted = o.optBoolean("deleted", false) || gone,
            stickerEmoji = md?.optString("emoji", "") ?: "",
            blur = md?.optString("blur", "") ?: "",
            mediaSpoiler = md?.optBoolean("spoiler", false) ?: false,
            mediaOnce = md?.optBoolean("once", false) ?: false,
            mediaTtl = md?.optInt("ttl", 0) ?: 0,
            duration = md?.optInt("duration", 0) ?: 0,
            poll = o.optJSONObject("poll"),
            reactions = o.optJSONObject("reactions"),
            service = o.optString("service", ""),
            svc = strList(o.optJSONArray("svc")),
            mediaItems = md?.optJSONArray("items"),
            rawMedia = md,
            storyReply = o.optJSONObject("storyReply"),
            wallpaperOffer = o.optJSONObject("wallpaperOffer"),
            commentCount = o.optInt("commentCount", 0),
            threadPostSeq = o.optInt("threadPostSeq", 0),
            discussionChatId = o.optString("discussionChatId", ""),
            effect = o.optJSONObject("effect") ?: o.optJSONObject("nx")?.optJSONObject("effect"),
            stickers = o.optJSONArray("stickers") ?: o.optJSONObject("nx")?.optJSONArray("stickers"),
            authorBadge = o.optString("authorBadge", ""),
            preview = if (o.isNull("preview")) null else o.optJSONObject("preview")
        )
    }

    private fun strList(a: org.json.JSONArray?): List<String> {
        if (a == null || a.length() == 0) return emptyList()
        val out = ArrayList<String>(a.length())
        for (i in 0 until a.length()) {
            val v = a.optString(i, "")
            if (v.isNotBlank()) out.add(v)
        }
        return out
    }

    private fun ingest(arr: org.json.JSONArray?, into: MutableList<Msg>) {
        if (arr == null) return
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            if (o.optBoolean("deleted", false) || o.optBoolean("burned", false) || Store.timedBurned(chatId, o.optInt("seq", 0))) continue
            into.add(parse(o))
        }
    }

    private var chatLoaderRunnable: Runnable? = null
    private fun armChatHud() {
        disarmChatHud()
        val r = Runnable {
            if (!isFinishing && !isDestroyed && messages.isEmpty()) {
                LoadingHud.show(this@ChatActivity, getString(R.string.loading))
            }
        }
        chatLoaderRunnable = r
        uiHandler.postDelayed(r, 320L)
    }

    private fun disarmChatHud() {
        chatLoaderRunnable?.let { uiHandler.removeCallbacks(it) }
        chatLoaderRunnable = null
        LoadingHud.dismiss()
    }

    private var loadingMessages = false
    private fun loadMessages() {
        if(!chatMetaLoaded || (isSecret&&!secretReady))return
        if (loadingMessages) return
        loadingMessages = true
        if (messages.isEmpty()) {
            armChatHud()
            lifecycleScope.launch(Dispatchers.IO) {
                val warm = try { Cache.loadMessages(applicationContext, chatId) } catch (_: Exception) { null }
                if (warm != null && warm.length() > 0) {
                    val warmList = ArrayList<Msg>()
                    ingest(warm, warmList)
                    withContext(Dispatchers.Main) {
                        if (messages.isEmpty() && !isFinishing && !isDestroyed) {
                            messages.addAll(warmList)
                            adapter.notifyDataSetChanged()
                            scrollToBottom()
                            paintPinBar()
                            disarmChatHud()
                        }
                    }
                }
            }
        }
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.messages(chatId, 60) }
                val arr = res.optJSONArray("messages")
                if (arr != null) {
                    val (fresh, pending) = withContext(Dispatchers.IO) {
                        Cache.saveMessages(this@ChatActivity, chatId, arr, allowCache = !isSecret)
                        val f = ArrayList<Msg>()
                        ingest(arr, f)
                        val p = PendingMessageManager.pendingFor(applicationContext, chatId)
                        Pair(f, p)
                    }
                    fresh.addAll(pending)
                    hasMore = res.optBoolean("hasMore", false)

                    val isSame = messages.isNotEmpty() &&
                        messages.size == fresh.size &&
                        messages.firstOrNull()?.seq == fresh.firstOrNull()?.seq &&
                        messages.lastOrNull()?.seq == fresh.lastOrNull()?.seq &&
                        messages.lastOrNull()?.editedAt == fresh.lastOrNull()?.editedAt

                    if (!isSame) {
                        val wasAtBottom = (layoutManager.findLastVisibleItemPosition() >= messages.size - 2) || messages.isEmpty()
                        messages.clear()
                        messages.addAll(fresh)
                        adapter.notifyDataSetChanged()
                        if (wasAtBottom) scrollToBottom()
                    }
                    hideChatLoader()
                    disarmChatHud()
                    scanMentions()
                    val jump = pendingJumpSeq
                    if (jump > 0) {
                        pendingJumpSeq = 0
                        val idx = indexOfSeq(jump)
                        if (idx >= 0) list.scrollToPosition(idx)
                    }
                    paintPinBar()
                    markRead()
                }
            } catch (e: Exception) {
                hideChatLoader()
                disarmChatHud()
                val cachedList = withContext(Dispatchers.IO) {
                    try {
                        val cached = Cache.loadMessages(applicationContext, chatId)
                        val list = ArrayList<Msg>()
                        if (cached != null && cached.length() > 0) {
                            ingest(cached, list)
                        }
                        list.addAll(PendingMessageManager.pendingFor(applicationContext, chatId))
                        list
                    } catch (_: Exception) { null }
                }
                if (cachedList != null && cachedList.isNotEmpty() && messages.isEmpty()) {
                    messages.addAll(cachedList)
                    adapter.notifyDataSetChanged()
                    scrollToBottom()
                }
                statusView.text = getString(R.string.offline_cached)
            } finally {
                loadingMessages = false
            }
        }
    }


    private var loaderShown = false
    private val loaderRunner = Runnable {
        if (isFinishing || isDestroyed) return@Runnable
        if (!messages.isEmpty()) return@Runnable
        val box = findViewById<View>(R.id.chat_loader) ?: return@Runnable
        loaderShown = true
        box.alpha = 0f
        box.scaleX = 1f
        box.scaleY = 1f
        box.visibility = View.VISIBLE
        box.animate().alpha(1f)
            .setDuration(if (App.animationsEnabled) 180L else 0L)
            .start()
    }

    private fun armChatLoader() {
        uiHandler.removeCallbacks(loaderRunner)
        uiHandler.postDelayed(loaderRunner, 260L)
    }

    private fun hideChatLoader() {
        uiHandler.removeCallbacks(loaderRunner)
        if (!loaderShown) return
        loaderShown = false
        val box = findViewById<View>(R.id.chat_loader) ?: return
        box.animate().alpha(0f)
            .setDuration(if (App.animationsEnabled) 140L else 0L)
            .withEndAction { box.visibility = View.GONE }.start()
    }

    private fun loadOlder() {
        if (messages.isEmpty()) return
        loadingOlder = true
        val oldest = messages.first().seq
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.messages(chatId, 40, oldest) }
                val older = ArrayList<Msg>()
                ingest(res.optJSONArray("messages"), older)
                hasMore = res.optBoolean("hasMore", false)
                if (older.isNotEmpty()) {
                    messages.addAll(0, older)
                    trimIfNeeded()
                    adapter.notifyItemRangeInserted(0, older.size)
                }
            } catch (e: Exception) {
                val cached = Cache.loadMessages(this@ChatActivity, chatId)
                if (cached != null && cached.length() > 0) {
                    val fromDisk = ArrayList<Msg>()
                    for (i in 0 until cached.length()) {
                        val o = cached.optJSONObject(i) ?: continue
                        if (o.optBoolean("deleted", false) || o.optBoolean("burned", false) || Store.timedBurned(chatId, o.optInt("seq", 0))) continue
                        val parsed = parse(o)
                        if (parsed.seq < oldest) fromDisk.add(parsed)
                    }
                    if (fromDisk.isNotEmpty()) {
                        messages.addAll(0, fromDisk)
                        adapter.notifyItemRangeInserted(0, fromDisk.size)
                        statusView.text = getString(R.string.offline_cached)
                    }
                }
            } finally {
                loadingOlder = false
            }
        }
    }

    private fun trimIfNeeded() {
        val cap = App.messageCap
        while (messages.size > cap) messages.removeAt(messages.size - 1)
    }

    private fun send() {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}
        if (recording && recLocked) {
            finishRecording(true)
            return
        }

        if (pendingFwdSeqs.isNotEmpty() && pendingFwdFromChatId.isNotBlank()) {
            val fromCid = pendingFwdFromChatId
            val seqs = ArrayList(pendingFwdSeqs)
            val dropAuthor = fwdHideSender
            val dropCap = fwdHideCaption
            val extraText = input.text.toString().trim()
            input.setText("")
            clearForwardState()
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        Api.forwardWithOptions(fromCid, seqs, listOf(chatId), dropAuthor, dropCap)
                        if (extraText.isNotBlank()) Api.send(chatId, extraText)
                    }
                    toast(getString(R.string.sent_ok))
                    uiHandler.post { scrollToBottom() }
                } catch (e: Exception) {
                    toast(e.message)
                }
            }
            return
        }

        val text = input.text.toString().trim()
        if (text.isBlank()) return
        val editSeq = editingSeq
        val replySeq = replyToSeq
        preEditText = ""
        clearComposerState()
        input.setText("")
        if (editSeq > 0) {
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) { Api.editMessage(chatId, editSeq, text) }
                    applyEdit(editSeq, text)
                } catch (e: Exception) {
                    input.setText(text)
                    statusView.text = getString(R.string.send_failed)
                }
            }
            return
        }
        val optimistic = PendingMessageManager.enqueue(
            applicationContext,
            chatId,
            text,
            replySeq,
            isSecret,
            peerId
        ) { success, seq, tId ->
            runOnUiThread {
                val idx = messages.indexOfFirst {
                    (tId.isNotBlank() && it.tempId == tId) || (it.text == text && it.pending && it.out)
                }
                if (idx >= 0) {
                    if (success) {
                        val real = messages[idx].copy(seq = if (seq > 0) seq else messages[idx].seq)
                        real.pending = false
                        messages[idx] = real
                        adapter.notifyItemChanged(idx)
                    } else {
                        messages[idx].pending = true
                        adapter.notifyItemChanged(idx)
                    }
                }
            }
        }
        messages.add(optimistic)
        adapter.notifyItemInserted(messages.size - 1)
        scrollToBottom()
    }

    private fun showSendWithEffectDialog(text: String) {
        val d = resources.displayMetrics.density
        val dialog = Dialog(this)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#E60A0F16"))
        }

        val fxContainer = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }
        root.addView(fxContainer)

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding((20 * d).toInt(), (36 * d).toInt(), (20 * d).toInt(), (36 * d).toInt())
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        }

        val enMode = Ui.locale(this).language == "en"

        // Title
        val titleTv = TextView(this).apply {
            this.text = if (enMode) "Send with effect" else "ارسال با افکت"
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }
        content.addView(titleTv)

        // Tabs (Bubble / Screen)
        val tabBox = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            background = GradientDrawable().apply {
                cornerRadius = 24 * d
                setColor(Color.parseColor("#33FFFFFF"))
            }
            setPadding((3 * d).toInt(), (3 * d).toInt(), (3 * d).toInt(), (3 * d).toInt())
            layoutParams = LinearLayout.LayoutParams((220 * d).toInt(), (44 * d).toInt()).apply {
                topMargin = (16 * d).toInt()
                bottomMargin = (20 * d).toInt()
            }
        }

        val tabBubble = TextView(this).apply {
            this.text = if (enMode) "Bubble" else "حباب"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setTextColor(Color.BLACK)
            background = GradientDrawable().apply {
                cornerRadius = 20 * d
                setColor(Color.WHITE)
            }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
        }

        val tabScreen = TextView(this).apply {
            this.text = if (enMode) "Screen" else "صفحه"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setTextColor(Color.parseColor("#A0FFFFFF"))
            background = null
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f)
        }
        tabBox.addView(tabBubble)
        tabBox.addView(tabScreen)
        content.addView(tabBox)

        // Screen effect name banner
        val screenTitleTv = TextView(this).apply {
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = (14 * d).toInt()
            }
        }
        content.addView(screenTitleTv)

        // Center preview container
        val centerFrame = FrameLayout(this).apply {
            clipChildren = false
            clipToPadding = false
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
            setPadding((12 * d).toInt(), 0, (12 * d).toInt(), (14 * d).toInt())
        }

        val bubbleEffects = MessageEffects.bubbles
        var selectedBubbleIdx = 0

        val previewBubble = TextView(this).apply {
            this.text = text
            textSize = Store.textSize.toFloat().coerceAtLeast(15f)
            setTextColor(Color.WHITE)
            background = ContextCompat.getDrawable(this@ChatActivity, R.drawable.bubble_out)
            setPadding((16 * d).toInt(), (10 * d).toInt(), (16 * d).toInt(), (10 * d).toInt())
            maxWidth = (resources.displayMetrics.widthPixels * 0.56f).toInt()
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT).apply {
                gravity = Gravity.BOTTOM or Gravity.END
                bottomMargin = (28 * d).toInt()
                marginEnd = (20 * d).toInt()
            }
        }
        Emoji.applyInto(previewBubble, text)
        centerFrame.addView(previewBubble)

        // Floating label for selected bubble effect
        val activeBubbleLabel = TextView(this).apply {
            this.text = if (enMode) bubbleEffects[selectedBubbleIdx].en else bubbleEffects[selectedBubbleIdx].fa
            textSize = 12.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER_VERTICAL or Gravity.END
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, (36 * d).toInt()).apply {
                gravity = Gravity.TOP or Gravity.END
                marginEnd = (72 * d).toInt()
                topMargin = (8 * d).toInt()
            }
        }
        centerFrame.addView(activeBubbleLabel)

        // All eleven choices remain visible at once; each cell has a real label
        // and a >=44dp target instead of unlabeled dots in a clipped sidebar.
        val bubbleGrid = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val bubbleButtons = ArrayList<TextView>()
        for (rowItems in bubbleEffects.withIndex().toList().chunked(4)) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            rowItems.forEach { (idx, effect) ->
                val button = TextView(this).apply {
                    this.text = if (enMode) effect.en else effect.fa
                    textSize = 10.5f
                    gravity = Gravity.CENTER
                    maxLines = 2
                    setPadding((3*d).toInt(), 0, (3*d).toInt(), 0)
                    contentDescription = text
                    layoutParams = LinearLayout.LayoutParams(0, (48*d).toInt(), 1f).apply {
                        setMargins((2*d).toInt(), (2*d).toInt(), (2*d).toInt(), (2*d).toInt())
                    }
                }
                bubbleButtons.add(button); row.addView(button)
                button.setOnClickListener {
                    selectedBubbleIdx = idx
                    bubbleButtons.forEachIndexed { i, item ->
                        val on = i == idx
                        item.setTextColor(if (on) Color.BLACK else Color.WHITE)
                        item.background = GradientDrawable().apply {
                            cornerRadius = 14*d
                            setColor(if (on) Color.WHITE else Color.parseColor("#44FFFFFF"))
                        }
                    }
                    activeBubbleLabel.text = if (enMode) effect.en else effect.fa
                    if (effect.id == "invisible") previewBubble.alpha = if (previewBubble.alpha < .5f) 1f else .08f
                    else { previewBubble.alpha = 1f; ReactionAnimationEngine.playBubbleEffect(previewBubble, effect.id) }
                }
            }
            // Empty cells keep all rows aligned.
            repeat(4 - rowItems.size) { row.addView(View(this), LinearLayout.LayoutParams(0, (48*d).toInt(), 1f)) }
            bubbleGrid.addView(row)
        }
        bubbleButtons.forEachIndexed { i, item ->
            item.setTextColor(if (i == 0) Color.BLACK else Color.WHITE)
            item.background = GradientDrawable().apply { cornerRadius = 14*d; setColor(if (i == 0) Color.WHITE else Color.parseColor("#44FFFFFF")) }
        }
        content.addView(centerFrame)
        content.addView(bubbleGrid)

        // Screen Effects List
        val screenEffects = MessageEffects.screens
        var selectedScreenIdx = 0

        // Screen navigation dots
        val screenDotsLayout = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = (16 * d).toInt()
            }
        }
        val sDotViews = ArrayList<View>()
        for (i in screenEffects.indices) {
            val sDot = View(this).apply {
                layoutParams = LinearLayout.LayoutParams((8 * d).toInt(), (8 * d).toInt()).apply {
                    marginEnd = (6 * d).toInt()
                }
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(if (i == 0) Color.WHITE else Color.parseColor("#55FFFFFF"))
                }
            }
            sDotViews.add(sDot)
            screenDotsLayout.addView(sDot)
        }
        content.addView(screenDotsLayout)

        val navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            visibility = View.GONE
        }
        val previous = TextView(this).apply {
            this.text = "‹"; textSize = 26f; gravity = Gravity.CENTER
            setTextColor(Color.WHITE); contentDescription = getString(R.string.fx_previous)
            layoutParams = LinearLayout.LayoutParams((48*d).toInt(), (48*d).toInt())
        }
        val pageLabel = TextView(this).apply {
            textSize = 13f; gravity = Gravity.CENTER; setTextColor(Color.WHITE)
            layoutParams = LinearLayout.LayoutParams((72*d).toInt(), (48*d).toInt())
        }
        val next = TextView(this).apply {
            this.text = "›"; textSize = 26f; gravity = Gravity.CENTER
            setTextColor(Color.WHITE); contentDescription = getString(R.string.fx_next)
            layoutParams = LinearLayout.LayoutParams((48*d).toInt(), (48*d).toInt())
        }
        navigation.addView(previous); navigation.addView(pageLabel); navigation.addView(next)
        content.addView(navigation)
        var currentMode = "bubble"

        fun showScreenEffect(index: Int) {
            selectedScreenIdx = (index + screenEffects.size) % screenEffects.size
            for ((i, dot) in sDotViews.withIndex())
                (dot.background as? GradientDrawable)?.setColor(if (i == selectedScreenIdx) Color.WHITE else Color.parseColor("#55FFFFFF"))
            val effect = screenEffects[selectedScreenIdx]
            screenTitleTv.text = if (enMode) effect.en else effect.fa
            pageLabel.text = Ui.number((selectedScreenIdx + 1).toString()) + " / " + Ui.number(screenEffects.size.toString())
            ReactionAnimationEngine.playScreenEffect(this@ChatActivity, effect.id, previewBubble, text, targetContainer = fxContainer)
        }
        previous.setOnClickListener { showScreenEffect(selectedScreenIdx - 1) }
        next.setOnClickListener { showScreenEffect(selectedScreenIdx + 1) }

        fun switchMode(mode: String) {
            currentMode = mode
            if (mode == "bubble") {
                tabBubble.setTextColor(Color.BLACK)
                tabBubble.background = GradientDrawable().apply { cornerRadius = 20 * d; setColor(Color.WHITE) }
                tabScreen.setTextColor(Color.parseColor("#A0FFFFFF"))
                tabScreen.background = null
                bubbleGrid.visibility = View.VISIBLE
                activeBubbleLabel.visibility = View.VISIBLE
                screenTitleTv.visibility = View.GONE
                screenDotsLayout.visibility = View.GONE
                navigation.visibility = View.GONE
                val lp = previewBubble.layoutParams as FrameLayout.LayoutParams
                lp.marginEnd = (20 * d).toInt()
                previewBubble.layoutParams = lp
                ReactionAnimationEngine.dismissScreenEffect()
                ReactionAnimationEngine.playBubbleEffect(previewBubble, bubbleEffects[selectedBubbleIdx].id)
            } else {
                tabScreen.setTextColor(Color.BLACK)
                tabScreen.background = GradientDrawable().apply { cornerRadius = 20 * d; setColor(Color.WHITE) }
                tabBubble.setTextColor(Color.parseColor("#A0FFFFFF"))
                tabBubble.background = null
                bubbleGrid.visibility = View.GONE
                activeBubbleLabel.visibility = View.GONE
                screenTitleTv.visibility = View.VISIBLE
                screenDotsLayout.visibility = View.GONE
                navigation.visibility = View.VISIBLE
                val lp = previewBubble.layoutParams as FrameLayout.LayoutParams
                lp.marginEnd = (20 * d).toInt()
                previewBubble.layoutParams = lp
                NativeBubbleEffects.stop(previewBubble)
                showScreenEffect(selectedScreenIdx)
            }
        }

        tabBubble.setOnClickListener { switchMode("bubble") }
        tabScreen.setOnClickListener { switchMode("screen") }

        // Swipe listener on center frame for screen effects
        var startX = 0f
        centerFrame.setOnTouchListener { _, ev ->
            if (currentMode != "screen") return@setOnTouchListener false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> { startX = ev.x; true }
                MotionEvent.ACTION_UP -> {
                    val dx = ev.x - startX
                    if (Math.abs(dx) > 50 * d) {
                        showScreenEffect(selectedScreenIdx + if (dx < 0) 1 else -1)
                    }
                    true
                }
                else -> true
            }
        }

        // Bottom Action buttons
        val bottomActions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, (12 * d).toInt(), 0, 0)
        }

        val btnSchedule = TextView(this).apply {
            this.text = if (enMode) "Schedule" else "زمان‌بندی"
            textSize = 13.5f
            setTextColor(Color.WHITE)
            setPadding((16 * d).toInt(), (10 * d).toInt(), (16 * d).toInt(), (10 * d).toInt())
            background = GradientDrawable().apply {
                cornerRadius = 18 * d
                setColor(Color.parseColor("#33FFFFFF"))
            }
            setOnClickListener {
                dialog.dismiss()
                /* v14.0.89: the chosen effect travels with the scheduled message */
                askSchedule(if (currentMode == "bubble") MessageEffects.wire("bubble", bubbleEffects[selectedBubbleIdx])
                            else MessageEffects.wire("screen", screenEffects[selectedScreenIdx]))
            }
        }
        bottomActions.addView(btnSchedule, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = (18 * d).toInt()
        })

        val btnSend = ImageButton(this).apply {
            layoutParams = LinearLayout.LayoutParams((48 * d).toInt(), (48 * d).toInt())
            setImageResource(R.drawable.ic_send)
            setColorFilter(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Ui.accent(this@ChatActivity))
            }
            setPadding((12 * d).toInt(), (12 * d).toInt(), (12 * d).toInt(), (12 * d).toInt())
            setOnClickListener {
                dialog.dismiss()
                input.setText("")
                val effObj = if (currentMode == "bubble") MessageEffects.wire("bubble", bubbleEffects[selectedBubbleIdx])
                             else MessageEffects.wire("screen", screenEffects[selectedScreenIdx])
                val rSeq = replyToSeq
                clearComposerState()
                val optimistic = PendingMessageManager.enqueue(
                    applicationContext,
                    chatId,
                    text,
                    rSeq,
                    isSecret,
                    peerId,
                    effect = effObj
                ) { success, seq, tId ->
                    runOnUiThread {
                        val idx = messages.indexOfFirst {
                            (tId.isNotBlank() && it.tempId == tId) || (it.text == text && it.pending && it.out)
                        }
                        if (idx >= 0 && success) {
                            val real = messages[idx].copy(seq = if (seq > 0) seq else messages[idx].seq)
                            real.pending = false
                            if (playedEffects.contains(effectKey(messages[idx])) && real.seq > 0) {
                                playedEffects.add(effectKey(real))
                                Store.markEffectSeen(chatId, real.seq)
                            }
                            messages[idx] = real
                            adapter.notifyItemChanged(idx)
                        }
                    }
                }
                messages.add(optimistic)
                adapter.notifyItemInserted(messages.size - 1)
                scrollToBottom()
            }
        }
        bottomActions.addView(btnSend)

        val btnClose = ImageButton(this).apply {
            layoutParams = LinearLayout.LayoutParams((44 * d).toInt(), (44 * d).toInt()).apply {
                marginStart = (18 * d).toInt()
            }
            setImageResource(R.drawable.ic_close)
            setColorFilter(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#44FFFFFF"))
            }
            setPadding((10 * d).toInt(), (10 * d).toInt(), (10 * d).toInt(), (10 * d).toInt())
            setOnClickListener { dialog.dismiss() }
        }
        bottomActions.addView(btnClose)

        content.addView(bottomActions)
        root.addView(content)
        dialog.setOnDismissListener {
            NativeBubbleEffects.stop(previewBubble)
            ReactionAnimationEngine.dismissScreenEffect()
        }
        dialog.setContentView(root)
        dialog.window?.let { w ->
            w.setBackgroundDrawableResource(android.R.color.transparent)
            w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        }
        dialog.show()
        previewBubble.post { if (dialog.isShowing) ReactionAnimationEngine.playBubbleEffect(previewBubble, bubbleEffects[selectedBubbleIdx].id) }
    }

    private var slowModeJob: kotlinx.coroutines.Job? = null

    private fun startSlowModeCountdown(seconds: Int) {
        if (seconds <= 0 || isChatAdmin()) return
        slowModeJob?.cancel()
        slowModeJob = lifecycleScope.launch {
            var left = seconds
            val origHint = getString(R.string.message_hint)
            sendBtn.isEnabled = false
            sendBtn.alpha = 0.45f
            while (left > 0 && isActive) {
                input.hint = getString(R.string.slow_mode_wait, Presence.faNum(left.toString()))
                delay(1000L)
                left--
            }
            input.hint = origHint
            sendBtn.isEnabled = true
            sendBtn.alpha = 1f
        }
    }

    private fun markRead() {
        val last = messages.lastOrNull() ?: return
        reactionBar.visibility = View.GONE
        pendingReactionSeq = 0
        if (mentionSeqs.isNotEmpty()) clearMentions()
        else Store.setMentionSeen(chatId, last.seq)
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.read(chatId, last.seq) }
            } catch (e: Exception) {
                Outbox.add("read", JSONObject().apply {
                    put("chatId", chatId)
                    put("maxSeq", last.seq)
                })
                Store.setLastRead(chatId, last.seq)
            }
        }
    }

    private fun scrollToBottom() {
        if (messages.isNotEmpty()) list.scrollToPosition(messages.size - 1)
    }

    override fun onEvent(type: String, data: JSONObject) {
        if(type=="announce"){runOnUiThread{UiExtras14024.notice(this,data)};return}
        if (type == "stickers.updated") {
            runOnUiThread { loadPanelStickers(true) }
            return
        }
        if (type == "msg.sticker") {
            val cid = data.optString("chatId")
            val seq = data.optInt("seq")
            val stks = data.optJSONArray("stickers")
            if (cid == chatId && seq > 0 && stks != null) {
                runOnUiThread {
                    val idx = messages.indexOfFirst { it.seq == seq }
                    if (idx >= 0) {
                        messages[idx].stickers = stks
                        adapter.notifyItemChanged(idx)
                    }
                }
            }
            return
        }
        if (type == "post.comment") {
            val cid = data.optString("chatId")
            val postSeq = data.optInt("postSeq")
            val count = data.optInt("commentCount")
            if (cid == chatId && postSeq > 0) {
                runOnUiThread {
                    val idx = messages.indexOfFirst { it.seq == postSeq }
                    if (idx >= 0) {
                        messages[idx].commentCount = count
                        adapter.notifyItemChanged(idx)
                    }
                }
            }
            return
        }
        if (type == "presence") {
            val who = data.optString("userId", data.optString("id", ""))
            if (who.isNotEmpty() && who == peerId) {
                peerOnline = data.optBoolean("online", false)
                val seen = data.optLong("lastSeen", 0L)
                if (seen > 0L) peerLastSeen = seen else if (!peerOnline) peerLastSeen = System.currentTimeMillis()
                runOnUiThread { paintPresence() }
            }
            return
        }
        if (data.optString("chatId") != chatId) return
        if(type=="chat.left"){runOnUiThread{purgeSecretLocal();finish()};return}
        if(type=="chat.updated"||type=="chat.created"){runOnUiThread{loadChatMeta()};return}
        /* a group voice chat started, filled up or ended: repaint the bar */
        if (type == "gcall") {
            runOnUiThread { paintCallBtn() }
            return
        }
        if (type == "typing") {
            val fromId = data.optString("userId", "")
            if (fromId.isNotEmpty() && fromId == Store.userId) return
            val kind = data.optString("kind", "typing")
            val name = data.optString("name", "")
            val em = data.optString("emoji", "❤️")
            runOnUiThread {
                if (kind == "effect") {
                    ReactionAnimationEngine.burstEffect(this@ChatActivity, list, em, isLarge = true)
                }
                showTyping(name, kind)
            }
            return
        }
        when (type) {
            "msg.removed" -> {
                val seqs=data.optJSONArray("seqs")?:org.json.JSONArray().put(data.optInt("seq",0))
                val gone=HashSet<Int>()
                for(i in 0 until seqs.length()){val sq=seqs.optInt(i);gone.add(sq);Store.markTimedBurned(chatId,sq);messages.find{it.seq==sq}?.mediaUrl?.let{Media.forget(this,it)}}
                val old=Cache.loadMessages(this,chatId);val keep=org.json.JSONArray()
                if(old!=null)for(i in 0 until old.length()){val o=old.optJSONObject(i)?:continue;if(!gone.contains(o.optInt("seq")))keep.put(o)}
                Cache.saveMessages(this,chatId,keep);applyDeleted(JSONObject(data.toString()).put("seqs",seqs))
            }
            "msg.burned" -> {
                val seq = data.optInt("seq", 0)
                Store.markTimedBurned(chatId, seq)
                val i = indexOfSeq(seq)
                if (i >= 0) {
                    val m = messages[i]
                    m.mediaUrl?.let { Media.forget(this, it) }
                    messages.removeAt(i)
                    adapter.notifyItemRemoved(i)
                }
            }
            "msg.new" -> {
                val m = data.optJSONObject("message") ?: return
                if (m.optBoolean("deleted", false) || m.optBoolean("burned", false) || Store.timedBurned(chatId,m.optInt("seq",0))) return
                val tId = m.optString("tempId").ifBlank { m.optString("clientId") }
                if (tId.isNotBlank()) {
                    PendingMessageManager.remove(applicationContext, chatId, tId)
                }
                val nm = parse(m)
                if(chatMetaLoaded&&!nm.deleted)nm.mediaUrl?.let {url ->
                    IncomingMediaSaver.consider(applicationContext,chatId,nm.seq.toString(),url,nm.mediaKind,incoming=!nm.out,secret=isSecret,once=nm.mediaOnce,ttlSeconds=nm.mediaTtl)
                }
                val bySeq = if (nm.seq > 0) indexOfSeq(nm.seq) else -1
                if (bySeq >= 0) {
                    messages[bySeq] = nm
                    adapter.notifyItemChanged(bySeq)
                    markRead()
                    return
                }
                var slot = -1
                if (nm.out) {
                    for (i in messages.indices.reversed()) {
                        val old = messages[i]
                        if (old.pending && old.out && ((tId.isNotBlank() && old.tempId == tId) || old.text == nm.text)) { slot = i; break }
                    }
                }
                if (slot >= 0) {
                    messages[slot] = nm
                    adapter.notifyItemChanged(slot)
                } else {
                    messages.add(nm)
                    adapter.notifyItemInserted(messages.size - 1)
                    val lastPos = layoutManager.findLastVisibleItemPosition()
                    val isNearBottom = (messages.size - 2 - lastPos) <= 2
                    if (isNearBottom || nm.out) {
                        scrollToBottom()
                    } else {
                        jumpUnreadCount++
                        val jumpBadge = findViewById<TextView>(R.id.jump_unread_badge)
                        if (!jumpShown) showJump(true)
                        jumpBadge?.visibility = View.VISIBLE
                        jumpBadge?.text = Presence.faNum(if (jumpUnreadCount > 99) "99+" else jumpUnreadCount.toString())
                    }
                }
                markRead()
                scanMentions()
            }
            "msg.edited" -> applyEdit(data.optInt("seq", 0), data.optString("text", ""),data.optLong("editedAt",System.currentTimeMillis()))
            "msg.react" -> applyReactions(data.optInt("seq", 0), data.optJSONObject("reactions"))
            "msg.preview" -> {
                val i = indexOfSeq(data.optInt("seq", 0))
                if (i >= 0) {
                    messages[i].preview = if (data.isNull("preview")) null else data.optJSONObject("preview")
                    adapter.notifyItemChanged(i)
                }
            }
            "msg.deleted" -> applyDeleted(data)
            "msg.read" -> applyRead(data)
            "poll.update" -> {
                val sq = data.optInt("seq", 0)
                val i = indexOfSeq(sq)
                if (i >= 0) {
                    messages[i].poll = data.optJSONObject("poll")
                    adapter.notifyItemChanged(i)
                }
            }
            "chat.pin" -> {
                setPinned(data.optJSONArray("pinned"), data.optInt("seq", 0))
            }
            "mention" -> {
                val sq = data.optInt("seq", 0)
                if (sq > 0 && sq > Store.mentionSeen(chatId) && !mentionSeqs.contains(sq)) {
                    mentionSeqs.add(sq)
                    mentionSeqs.sort()
                    mentionCue()
                }
                paintMentionBar()
            }
            "msg.edit", "msg.delete" -> loadMessages()
        }
    }

    private fun indexOfSeq(seq: Int): Int {
        for (i in messages.indices) if (messages[i].seq == seq) return i
        return -1
    }

    private var readUpTo = 0

    private fun applyRead(data: JSONObject) {
        val who = data.optString("userId", "")
        if (who.isNotBlank() && who == Store.userId) return
        val upTo = data.optInt("maxSeq", 0)
        if (upTo <= readUpTo) return
        readUpTo = upTo
        for (i in messages.indices) {
            val m = messages[i]
            if (m.out && m.seq in 1..readUpTo) adapter.notifyItemChanged(i)
        }
    }

    private fun applyEdit(seq: Int, text: String, at:Long=System.currentTimeMillis()) {
        val i = indexOfSeq(seq)
        if (i < 0) return
        val plain=E2E.reveal(this,chatId,peerId,messages[i].authorId,text)
        messages[i] = messages[i].copy(text = SecretMedia14024.unpack(this,chatId,plain).first, edited = true,editedAt=at)
        adapter.notifyItemChanged(i)
        if (pinnedSeqs.contains(seq)) paintPinBar()
    }

    private fun applyReactions(seq: Int, reactions: JSONObject?) {
        val i = indexOfSeq(seq)
        if (i < 0) return
        val oldRx = messages[i].reactions
        messages[i].reactions = reactions
        adapter.notifyItemChanged(i)

        if (reactions != null) {
            val keys = reactions.keys()
            var addedEmoji: String? = null
            while (keys.hasNext()) {
                val k = keys.next()
                val newArr = reactions.optJSONArray(k) ?: org.json.JSONArray()
                val oldArr = oldRx?.optJSONArray(k) ?: org.json.JSONArray()
                if (newArr.length() > oldArr.length()) {
                    addedEmoji = k
                    break
                }
            }
            if (addedEmoji != null) {
                runOnUiThread {
                    val vh = list.findViewHolderForAdapterPosition(i) as? MsgAdapter.VH
                    val anchor: View = vh?.bubble ?: list
                    ReactionAnimationEngine.burstEffect(this@ChatActivity, anchor, addedEmoji, isLarge = false)
                    if (messages[i].out) {
                        pendingReactionSeq = seq
                        Emoji.applyInto(reactionBarIcon, addedEmoji)
                        val isEn = Ui.locale(this@ChatActivity).language == "en"
                        reactionBarLabel.text = if (isEn) "New reaction to your message" else "واکنش تازه به پیام شما"
                        reactionBar.visibility = View.VISIBLE
                    }
                }
            }
        }
    }

    private fun applyDeleted(data: JSONObject) {
        val arr = data.optJSONArray("seqs")
        val seqs = ArrayList<Int>()
        if (arr != null) {
            for (i in 0 until arr.length()) seqs.add(arr.optInt(i, 0))
        } else {
            seqs.add(data.optInt("seq", 0))
        }
        for (sq in seqs) {
            val i = indexOfSeq(sq)
            if (i < 0) continue
            if(!data.optBoolean("hard")&&seqs.size<=4)UiExtras14024.dust(this,list.findViewHolderForAdapterPosition(i)?.itemView)
            messages.removeAt(i)
            adapter.notifyItemRemoved(i)
        }
    }

    override fun onConnectionChange(connected: Boolean) {
        runOnUiThread {
            if (connected) paintPresence() else statusView.text = getString(R.string.connecting)
        }
    }


    // ---------- phase 4 actions ----------

    private fun toast(t: String?) {
        if (!t.isNullOrBlank()) Toast.makeText(this, t, Toast.LENGTH_SHORT).show()
    }

    private fun initIncomingForward() {
        val fwdSeq = intent.getIntExtra("forwardSeq", 0)
        val fwdSeqsArr = intent.getIntArrayExtra("forwardSeqs")
        val fromCid = intent.getStringExtra("forwardFromChatId") ?: ""
        val author = intent.getStringExtra("forwardAuthor") ?: ""
        val text = intent.getStringExtra("forwardText") ?: ""
        val kind = intent.getStringExtra("forwardKind") ?: ""

        val list = if (fwdSeqsArr != null && fwdSeqsArr.isNotEmpty()) fwdSeqsArr.toList()
                   else if (fwdSeq > 0) listOf(fwdSeq)
                   else emptyList()

        if (list.isNotEmpty() && fromCid.isNotBlank()) {
            pendingFwdFromChatId = fromCid
            pendingFwdSeqs = ArrayList(list)
            pendingFwdAuthor = author
            pendingFwdText = text
            pendingFwdKind = kind
            paintForwardBar()
        }
    }

    private fun paintForwardBar() {
        if (pendingFwdSeqs.isEmpty()) {
            forwardBar.visibility = View.GONE
            return
        }
        val isEn = Ui.locale(this).language == "en"
        val count = pendingFwdSeqs.size
        val typeLabel = when (pendingFwdKind) {
            "video" -> if (isEn) "Forward video" else "هدایت ویدیو"
            "image" -> if (isEn) "Forward photo" else "هدایت عکس"
            "voice" -> if (isEn) "Forward voice" else "هدایت صدا"
            else -> if (count > 1) {
                if (isEn) "Forward $count messages" else "هدایت $count پیام"
            } else {
                if (isEn) "Forward message" else "هدایت پیام"
            }
        }
        fwdBarTitle.text = typeLabel
        val sub = if (fwdHideSender) {
            if (isEn) "Sender name hidden" else "نام فرستنده پنهان است"
        } else {
            if (pendingFwdAuthor.isNotBlank()) {
                (if (isEn) "From " else "از ") + pendingFwdAuthor
            } else ""
        }
        fwdBarSub.text = sub
        forwardBar.visibility = View.VISIBLE
    }

    private fun clearForwardState() {
        pendingFwdSeqs.clear()
        pendingFwdFromChatId = ""
        pendingFwdAuthor = ""
        pendingFwdText = ""
        fwdHideSender = false
        fwdHideCaption = false
        forwardBar.visibility = View.GONE
    }

    private fun showForwardOptionsSheet() {
        if (pendingFwdSeqs.isEmpty()) return
        val isEn = Ui.locale(this).language == "en"
        val dialog = Ui.Sheet(this)
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(20f), px(16f), px(20f), px(24f))
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Accent.col(this@ChatActivity, R.color.panel))
                cornerRadii = floatArrayOf(24f*d, 24f*d, 24f*d, 24f*d, 0f, 0f, 0f, 0f)
            }
        }

        val grab = View(this).apply {
            val lp = LinearLayout.LayoutParams(px(36f), px(4f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = px(12f)
            }
            layoutParams = lp
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 2f * d
                setColor(Accent.col(this@ChatActivity, R.color.sub))
            }
        }
        root.addView(grab)

        val title = TextView(this).apply {
            text = if (isEn) "Forward message" else "هدایت پیام"
            textSize = 18f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Accent.col(this@ChatActivity, R.color.text))
        }
        root.addView(title)

        val subtitle = TextView(this).apply {
            val peerName = chatTitleText.removePrefix("🔒 ")
            text = if (isEn) "$peerName will see that it was forwarded" else "$peerName متوجه هدایت پیام خواهد شد"
            textSize = 13f
            setTextColor(Accent.col(this@ChatActivity, R.color.sub))
            setPadding(0, px(2f), 0, px(16f))
        }
        root.addView(subtitle)

        fun actionRow(label: String, iconRes: Int, isDanger: Boolean = false, onClick: () -> Unit) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(px(12f), px(12f), px(12f), px(12f))
                isClickable = true
                val out = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
                if (out.resourceId != 0) setBackgroundResource(out.resourceId)
                setOnClickListener {
                    onClick()
                }
            }
            val ic = ImageView(this).apply {
                setImageResource(iconRes)
                val color = if (isDanger) Accent.col(this@ChatActivity, R.color.danger) else Accent.col(this@ChatActivity, R.color.text)
                setColorFilter(color)
                val lp = LinearLayout.LayoutParams(px(22f), px(22f)).apply { marginEnd = px(16f) }
                layoutParams = lp
            }
            row.addView(ic)
            val tv = TextView(this).apply {
                text = label
                textSize = 15f
                setTextColor(if (isDanger) Accent.col(this@ChatActivity, R.color.danger) else Accent.col(this@ChatActivity, R.color.text))
            }
            row.addView(tv)
            root.addView(row)
        }

        val senderLabel = if (fwdHideSender) {
            if (isEn) "Show Sender Name" else "نمایش نام فرستنده"
        } else {
            if (isEn) "Hide Sender Name" else "پنهان کردن نام فرستنده"
        }
        actionRow(senderLabel, R.drawable.ic_user) {
            fwdHideSender = !fwdHideSender
            paintForwardBar()
            dialog.dismiss()
        }

        if (pendingFwdText.isNotBlank()) {
            val capLabel = if (fwdHideCaption) {
                if (isEn) "Show Caption" else "نمایش توضیح متن"
            } else {
                if (isEn) "Hide Caption" else "پنهان کردن توضیح متن"
            }
            actionRow(capLabel, R.drawable.ic_edit) {
                fwdHideCaption = !fwdHideCaption
                paintForwardBar()
                dialog.dismiss()
            }
        }

        actionRow(if (isEn) "Change Recipient" else "انتخاب گیرندهٔ دیگر", R.drawable.ic_forward) {
            dialog.dismiss()
            pickForwardTargets(pendingFwdSeqs)
        }

        actionRow(if (isEn) "Do Not Forward" else "انصراف از هدایت", R.drawable.ic_trash, isDanger = true) {
            dialog.dismiss()
            clearForwardState()
        }

        dialog.setContentView(root)
        Glass.blurWindow(dialog.window)
        dialog.show()
    }

    private fun previewOf(m: Msg): String {
        if (m.deleted) return getString(R.string.deleted_message)
        if (m.text.isNotBlank()) return Markup.plain(this, Notice.localize(this, m.text))
        if (m.mediaKind == "sticker") {
            return if (m.stickerEmoji.isNotBlank()) m.stickerEmoji else getString(R.string.sticker_label)
        }
        if (m.mediaUrl != null) {
            if (m.mediaKind == "gif") return getString(R.string.media_gif)
            return if (m.mediaName.isNotBlank()) m.mediaName else getString(R.string.media_file)
        }
        return ""
    }

    private var preEditText = ""

    private fun clearComposerState() {
        if (editingSeq != 0) {
            input.setText(preEditText)
            input.setSelection(input.text.length)
            preEditText = ""
        }
        replyToSeq = 0
        editingSeq = 0
        replyBar.visibility = View.GONE
        sendBtn.setImageResource(R.drawable.ic_send)
        updateSendVisibility()
    }

    private fun startReply(m: Msg) {
        replyToSeq = m.seq
        editingSeq = 0
        sendBtn.setImageResource(R.drawable.ic_send)
        replyBarIcon.setImageResource(R.drawable.ic_reply)
        replyBarTitle.text = if (m.author.isNotBlank()) m.author else getString(R.string.reply_to_label)
        Emoji.applyInto(replyBarText, previewOf(m))
        replyBar.visibility = View.VISIBLE
        input.requestFocus()
        updateSendVisibility()
    }

    private fun syncInputAlignment() {
        val raw = input.text?.toString() ?: ""
        var isRtl = Ui.locale(this).language == "fa"
        for (i in 0 until raw.length) {
            val d = Character.getDirectionality(raw[i])
            if (d == Character.DIRECTIONALITY_RIGHT_TO_LEFT || d == Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC) {
                isRtl = true
                break
            } else if (d == Character.DIRECTIONALITY_LEFT_TO_RIGHT) {
                isRtl = false
                break
            }
        }
        input.gravity = if (isRtl) (Gravity.CENTER_VERTICAL or Gravity.RIGHT) else (Gravity.CENTER_VERTICAL or Gravity.LEFT)
        input.textDirection = if (isRtl) View.TEXT_DIRECTION_RTL else View.TEXT_DIRECTION_LTR
    }

    private fun startEdit(m: Msg) {
        editingSeq = m.seq
        replyToSeq = 0
        preEditText = input.text?.toString() ?: ""
        replyBarIcon.setImageResource(R.drawable.ic_edit)
        replyBarTitle.text = getString(R.string.editing_label)
        Emoji.applyInto(replyBarText, m.text)
        replyBar.visibility = View.VISIBLE
        input.setText(m.text)
        syncInputAlignment()
        input.setSelection(input.text.length)
        input.requestFocus()
        sendBtn.setImageResource(R.drawable.ic_check)
        updateSendVisibility()
    }

    /** Keeps the pinned-message list of this chat in sync with the server. */
    private fun setPinned(arr: JSONArray?, fallback: Int) {
        pinnedSeqs.clear()
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val sq = arr.optInt(i, 0)
                if (sq > 0 && !pinnedSeqs.contains(sq)) pinnedSeqs.add(sq)
            }
        }
        if (pinnedSeqs.isEmpty() && fallback > 0) pinnedSeqs.add(fallback)
        pinnedSeqs.sort()
        if (pinIdx >= pinnedSeqs.size) pinIdx = 0
        pinnedSeq = if (pinnedSeqs.isEmpty()) 0 else pinnedSeqs[pinIdx]
        paintPinBar()
        syncTopCard()
    }

    private fun syncTopCard() {
        val card = findViewById<View>(R.id.top_card) ?: return
        val host = findViewById<View>(R.id.np_host)
        val div = findViewById<View>(R.id.top_card_div)
        val pin = findViewById<View>(R.id.pin_bar)
        val music = AudioHub.active()
        val pinOn = pin != null && pin.visibility == View.VISIBLE
        host?.visibility = if (music) View.VISIBLE else View.GONE
        div?.visibility = if (music && pinOn) View.VISIBLE else View.GONE
        val show = music || pinOn
        if (show && card.visibility != View.VISIBLE) {
            card.visibility = View.VISIBLE
            if (App.animationsEnabled) {
                card.alpha = 0f
                card.translationY = -10f * resources.displayMetrics.density
                card.animate().alpha(1f).translationY(0f).setDuration(240L)
                    .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
            }
        } else if (!show && card.visibility == View.VISIBLE) {
            card.visibility = View.GONE
        }
        findViewById<View>(R.id.chat_top)?.let { top ->
            top.requestLayout()
            top.post { top.requestLayout() }
        }
    }

    private fun previewOfSeq(seq: Int): String {
        val i = indexOfSeq(seq)
        return if (i >= 0) previewOf(messages[i]) else getString(R.string.pinned_message)
    }

    private fun showPinnedList() {
        if (pinnedSeqs.isEmpty()) return
        val d = resources.displayMetrics.density
        fun px(v: Float): Int = (v * d).toInt()
        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.layoutDirection = View.LAYOUT_DIRECTION_RTL
        Ui.surface(root, R.drawable.sheet_bg)
        root.setPadding(0, px(9f), 0, px(6f))

        val grab = View(this)
        val glp = LinearLayout.LayoutParams(px(38f), px(4f))
        glp.gravity = Gravity.CENTER_HORIZONTAL
        glp.bottomMargin = px(8f)
        grab.layoutParams = glp
        Ui.surface(grab, R.drawable.reaction_chip)
        root.addView(grab)

        val head = TextView(this)
        head.text = getString(R.string.pinned_list_title) + "  " +
            Presence.faNum(pinnedSeqs.size.toString())
        head.textSize = 15.5f
        head.setTypeface(null, android.graphics.Typeface.BOLD)
        head.setTextColor(ContextCompat.getColor(this, R.color.text))
        head.setPadding(px(16f), px(2f), px(16f), px(8f))
        root.addView(head)

        val list = LinearLayout(this)
        list.orientation = LinearLayout.VERTICAL
        list.layoutDirection = View.LAYOUT_DIRECTION_RTL

        val sel = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, sel, true)

        for (i in pinnedSeqs.indices) {
            val seq = pinnedSeqs[i]
            val row = LinearLayout(this)
            row.orientation = LinearLayout.HORIZONTAL
            row.layoutDirection = View.LAYOUT_DIRECTION_RTL
            row.gravity = Gravity.CENTER_VERTICAL
            row.setPadding(px(16f), px(10f), px(12f), px(10f))
            Ui.surface(row, sel.resourceId)

            val bar = View(this)
            val blp = LinearLayout.LayoutParams(px(3f), px(34f))
            blp.marginEnd = px(10f)
            bar.layoutParams = blp
            Ui.surface(bar, R.drawable.reply_line)
            row.addView(bar)

            val col = LinearLayout(this)
            col.orientation = LinearLayout.VERTICAL
            col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)

            val t1 = TextView(this)
            t1.text = getString(
                R.string.pin_count,
                Presence.faNum((i + 1).toString()),
                Presence.faNum(pinnedSeqs.size.toString())
            )
            t1.textSize = 12f
            t1.setTypeface(null, android.graphics.Typeface.BOLD)
            t1.setTextColor(Ui.accent(this))
            col.addView(t1)

            val t2 = TextView(this)
            Emoji.applyInto(t2, previewOfSeq(seq))
            t2.textSize = 14f
            t2.maxLines = 2
            t2.ellipsize = android.text.TextUtils.TruncateAt.END
            t2.setTextColor(ContextCompat.getColor(this, R.color.text))
            col.addView(t2)
            row.addView(col)

            if (canPin) {
                val un = ImageButton(this)
                val ulp = LinearLayout.LayoutParams(px(36f), px(36f))
                un.layoutParams = ulp
                un.setImageResource(R.drawable.ic_close)
                un.setPadding(px(9f), px(9f), px(9f), px(9f))
                un.setColorFilter(ContextCompat.getColor(this, R.color.sub))
                val bg = android.util.TypedValue()
                theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, bg, true)
                Ui.surface(un, bg.resourceId)
                un.contentDescription = getString(R.string.unpin_message)
                un.setOnClickListener {
                    dialog.dismiss()
                    pinIdx = i
                    paintPinBar()
                    unpinCurrent()
                }
                row.addView(un)
            }

            row.setOnClickListener {
                dialog.dismiss()
                pinIdx = i
                jumpTo(seq)
                paintPinBar()
            }
            list.addView(row)

            if (i < pinnedSeqs.size - 1) {
                val div = View(this)
                val dlp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, px(0.5f))
                )
                dlp.marginStart = px(29f)
                div.layoutParams = dlp
                div.setBackgroundColor(ContextCompat.getColor(this, R.color.divider))
                list.addView(div)
            }
        }

        val scroll = android.widget.ScrollView(this)
        scroll.isVerticalScrollBarEnabled = false
        val slp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        scroll.layoutParams = slp
        val maxH = (resources.displayMetrics.heightPixels * 0.6f).toInt()
        scroll.addView(list)
        root.addView(scroll)
        root.post {
            if (scroll.height > maxH) {
                val lp2 = scroll.layoutParams
                lp2.height = maxH
                scroll.layoutParams = lp2
            }
        }

        dialog.setContentView(root)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.WRAP_CONTENT
            )
            win.setGravity(Gravity.BOTTOM)
        }
        dialog.show()
    }

    private fun paintPinBar() {
        if (pinnedSeqs.isEmpty()) {
            pinnedSeq = 0
            pinBar.visibility = View.GONE
            pinDivider.visibility = View.GONE
            return
        }
        if (pinIdx >= pinnedSeqs.size) pinIdx = 0
        val seq = pinnedSeqs[pinIdx]
        pinnedSeq = seq
        pinBar.visibility = View.VISIBLE
        pinDivider.visibility = View.VISIBLE
        val body = previewOfSeq(seq)
        val pinTitle = pinBar.findViewById<TextView>(R.id.pin_title)
        if (pinnedSeqs.size > 1) {
            pinTitle?.text = getString(R.string.pinned_message) + " · " + getString(
                R.string.pin_count,
                Presence.faNum((pinIdx + 1).toString()),
                Presence.faNum(pinnedSeqs.size.toString())
            )
        } else {
            pinTitle?.setText(R.string.pinned_message)
        }
        Emoji.applyInto(pinText, body)
    }

    private fun loadChatMeta() {
        lifecycleScope.launch(Dispatchers.IO) {
            val cached = try { Cache.loadChats(applicationContext) } catch (_: Exception) { null }
            if (cached != null) {
                for (i in 0 until cached.length()) {
                    val c = cached.optJSONObject(i) ?: continue
                    if (c.optString("id") == chatId && !c.optBoolean("secret")) {
                        withContext(Dispatchers.Main) {
                            if (!isFinishing && !isDestroyed) {
                                chatRow = c
                                chatType = c.optString("type", chatType)
                                peerId = c.optJSONObject("peer")?.optString("id", peerId) ?: peerId
                                isSecret = false
                                secretReady = true
                                chatMetaLoaded = true
                                val isCh = chatType == "channel"
                                val isAdm = c.optBoolean("isAdmin", false)
                                canSend = c.optBoolean("canSend", !isCh || isAdm)
                                canSendVoice = c.optBoolean("canSendVoice", !isCh || isAdm)
                                canPin = c.optBoolean("canPin", chatType == "private" || isAdm)
                                paintComposerLock()
                                paintCallBtn()
                                setPinned(c.optJSONArray("pinned"), c.optInt("pinnedSeq", 0))
                                SecretMedia14024.register(c)
                            }
                        }
                        break
                    }
                }
            }
            try {
                val arr = withContext(Dispatchers.IO) { Api.chats() }
                for (i in 0 until arr.length()) {
                    val c = arr.optJSONObject(i) ?: continue
                    if (c.optString("id") != chatId) continue
                    withContext(Dispatchers.Main) {
                        if (!isFinishing && !isDestroyed) {
                            chatType = c.optString("type", "private")
                            isSecret = c.optBoolean("secret", false)
                            chatRow = c
                            SecretMedia14024.register(c)
                            if (isSecret) titleView.text = "🔒 " + chatTitleText.removePrefix("🔒 ")
                            val firstMeta = !chatMetaLoaded
                            val wasReady = secretReady
                            chatMetaLoaded = true
                            applySecretGuards()
                            val isCh = chatType == "channel"
                            val isAdm = c.optBoolean("isAdmin", false)
                            canSend = c.optBoolean("canSend", !isCh || isAdm)
                            canSendVoice = c.optBoolean("canSendVoice", !isCh || isAdm)
                            canPin = c.optBoolean("canPin", chatType == "private" || isAdm)
                            paintComposerLock()
                            paintCallBtn()
                            setPinned(c.optJSONArray("pinned"), c.optInt("pinnedSeq", 0))
                            canPin = c.optBoolean(
                                "canPin",
                                chatType == "private" || c.optBoolean("isAdmin", false)
                            )
                            val pr = c.optInt("peerRead", 0)
                            val gr = c.optInt("groupRead", 0)
                            val seen = if (chatType == "private") pr else gr
                            if (seen > readUpTo) {
                                readUpTo = seen
                                adapter.notifyDataSetChanged()
                            }
                            val peer = c.optJSONObject("peer")
                            peerId = peer?.optString("id", "") ?: ""
                            peerOnline = peer?.optBoolean("online", false) ?: false
                            peerLastSeen = peer?.optLong("lastSeen", 0L) ?: 0L
                            memberCount = c.optInt("memberCount", 0)
                            onlineCount = c.optInt("onlineCount", 0)
                            paintPresence()
                            val photo = c.optString("avatar", "")
                            val initial =
                                if (chatTitleText.isNotEmpty()) chatTitleText.substring(0, 1) else "?"
                            /* The same two identities the dialog list special-cases:
                               their picture is an SVG this decoder cannot read, so the
                               mark is painted directly instead of fetched. */
                            val headMark = when {
                                chatId == "saved" || chatType == "saved" -> "🔖"
                                chatId == "sysbot" || peerId == "sysbot" -> "📣"
                                else -> null
                            }
                            if (headMark != null) {
                                headAvatar.tag = null
                                headAvatar.text = headMark
                            } else {
                                Media.avatarInto(headAvatar, photo, initial)
                            }
                            /* both need the peer id, so they run after it is known */
                            checkSecretReady()
                            if((!isSecret||secretReady)&&(firstMeta||!wasReady))loadMessages()
                            refreshContactBar()
                        }
                    }
                    break
                }
                withContext(Dispatchers.Main) { paintPinBar() }
            } catch (_: Exception) {}
        }
    }

    /**
     * A secret dialog is usable the moment both bundles are up. We publish
     * ours, look for theirs, and keep looking while it is missing - the same
     * "waiting for the other side" state the web client shows.
     */
    private fun checkSecretReady() {
        secretReady = !isSecret || chatRow?.optString("secretState")=="active"
        uiHandler.removeCallbacks(secretRefresh)
        paintComposerLock()
        if(isSecret&&!secretReady&&chatRow?.optString("secretState")=="pending")uiHandler.postDelayed(secretRefresh,8000L)
    }
    private fun acceptSecretHere() {
        if(chatRow?.optBoolean("secretCanAccept",false)!=true)return
        Ui.AccentBuilder(this).setTitle(R.string.secret_accept_14024).setMessage(R.string.secret_accept_info_14024)
            .setNegativeButton(R.string.cancel,null).setPositiveButton(R.string.secret_accept_14024){_,_-> lifecycleScope.launch {
                try {withContext(Dispatchers.IO){E2E.publish(this@ChatActivity,true);Api.acceptSecret(chatId)};loadChatMeta()}
                catch(e:Exception){toast(e.message)}
            }}.show()
    }
    private fun purgeSecretLocal() {
        SecretMedia14024.purge(this,chatId)
        val encryptedRows=Cache.loadMessages(this,chatId)
        if(encryptedRows!=null)for(i in 0 until encryptedRows.length())E2E.forgetPlain(this,encryptedRows.optJSONObject(i)?.optString("text")?:"")
        for(m in messages)m.mediaUrl?.let{Media.forget(this,it)}
        Cache.saveMessages(this,chatId,org.json.JSONArray())
        Store.userId?.let{E2E.dropSess(this,it,chatId)}
        messages.clear();input.setText("");adapter.notifyDataSetChanged()
    }

    /**
     * Telegram shows a strip over the composer when the other side is not in
     * your contacts. One tap adds them, and from then on they show up in the
     * contact list - which is what the group and channel pickers read.
     */
    private fun refreshContactBar() {
        val bar = findViewById<View>(R.id.contact_bar) ?: return
        if (chatType != "private" || peerId.isBlank() || Store.contactBarDismissed(chatId)) {
            bar.visibility = View.GONE
            return
        }
        lifecycleScope.launch {
            val has = try {
                withContext(Dispatchers.IO) {
                    val list = Api.contacts()
                    (0 until list.length()).any { list.optJSONObject(it)?.optString("id") == peerId }
                }
            } catch (e: Exception) { true }
            if (isFinishing || isDestroyed) return@launch
            peerIsContact = has
            bar.visibility = if (has) View.GONE else View.VISIBLE
        }
    }

    private fun addPeerContact() {
        val target = peerId
        if (target.isBlank()) return
        val add = findViewById<View>(R.id.contact_bar_add)
        add?.isEnabled = false
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.setContact(target, true) }
                peerIsContact = true
                findViewById<View>(R.id.contact_bar)?.visibility = View.GONE
                Toast.makeText(
                    this@ChatActivity, getString(R.string.contact_added_ok), Toast.LENGTH_SHORT
                ).show()
            } catch (e: Exception) {
                Toast.makeText(this@ChatActivity, e.message ?: "", Toast.LENGTH_SHORT).show()
            }
            add?.isEnabled = true
        }
    }

    /*
     * Scheduling from the send button, the way the desktop client offers it: a
     * long press asks for a date and time and hands the message to the server,
     * which dispatches it when due. The same menu lists what is already queued,
     * so a message can be sent early or cancelled.
     */
    private fun askSchedule(effect: JSONObject? = null) {
        if (isSecret) { toast(getString(R.string.final_secret_schedule)); return }
        val body = input.text?.toString()?.trim() ?: ""
        val first = if (body.isEmpty()) getString(R.string.final_schedule_empty) else getString(R.string.final_schedule_this)
        Ui.AccentBuilder(this)
            .setTitle(getString(R.string.final_schedule_title))
            .setItems(arrayOf(first, getString(R.string.final_scheduled_list))) { _, w ->
                if (w == 0) {
                    if (body.isEmpty()) toast(getString(R.string.final_write_first)) else pickScheduleTime(body, null, effect)
                } else {
                    showScheduledList()
                }
            }
            .show()
    }

    private fun pickScheduleTime(body: String, scheduleId: String? = null, effect: JSONObject? = null) {
        val cal = java.util.Calendar.getInstance()
        android.app.DatePickerDialog(
            this,
            { _, y, mo, d ->
                cal.set(java.util.Calendar.YEAR, y)
                cal.set(java.util.Calendar.MONTH, mo)
                cal.set(java.util.Calendar.DAY_OF_MONTH, d)
                android.app.TimePickerDialog(
                    this,
                    { _, h, mi ->
                        cal.set(java.util.Calendar.HOUR_OF_DAY, h)
                        cal.set(java.util.Calendar.MINUTE, mi)
                        cal.set(java.util.Calendar.SECOND, 0)
                        val at = cal.timeInMillis
                        if (at <= System.currentTimeMillis()) {
                            toast(getString(R.string.final_future))
                        } else {
                            Thread {
                                try {
                                    if (scheduleId == null) Api.sendScheduled(chatId, body, at, null, effect) else Api.scheduledEdit(chatId, scheduleId, at)
                                    runOnUiThread {
                                        if (scheduleId == null) input.setText("")
                                        toast(getString(R.string.final_scheduled))
                                        showScheduledList()
                                    }
                                } catch (e: Throwable) {
                                    runOnUiThread { toast(e.message ?: getString(R.string.final_schedule_failed)) }
                                }
                            }.start()
                        }
                    },
                    cal.get(java.util.Calendar.HOUR_OF_DAY),
                    cal.get(java.util.Calendar.MINUTE),
                    true
                ).show()
            },
            cal.get(java.util.Calendar.YEAR),
            cal.get(java.util.Calendar.MONTH),
            cal.get(java.util.Calendar.DAY_OF_MONTH)
        ).show()
    }

    private fun showScheduledList() {
        Thread {
            try {
                val arr = Api.scheduled(chatId)
                val labels = ArrayList<String>()
                val ids = ArrayList<String>()
                val fmt = java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.getDefault())
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val at = if (o.has("at")) o.optLong("at", 0L) else o.optLong("scheduleAt", 0L)
                    val txt = o.optString("text", "")
                    val head = if (txt.isEmpty()) getString(R.string.final_media) else txt
                    labels.add(head + " — " + fmt.format(java.util.Date(at)))
                    ids.add(o.optString("id", ""))
                }
                runOnUiThread {
                    if (labels.isEmpty()) {
                        toast(getString(R.string.final_queue_empty))
                    } else {
                        Ui.AccentBuilder(this)
                            .setTitle(getString(R.string.final_scheduled_list))
                            .setItems(labels.toTypedArray()) { _, w -> scheduledActions(ids[w], labels[w]) }
                            .show()
                    }
                }
            } catch (e: Throwable) {
                runOnUiThread { toast(e.message ?: getString(R.string.final_queue_failed)) }
            }
        }.start()
    }

    private fun scheduledActions(id: String, label: String) {
        if (id.isEmpty()) return
        Ui.AccentBuilder(this)
            .setTitle(label)
            .setItems(arrayOf(getString(R.string.final_send_now), getString(R.string.final_reschedule), getString(R.string.final_cancel_schedule))) { _, w ->
                if (w == 1) { pickScheduleTime("", id); return@setItems }
                Thread {
                    try {
                        if (w == 0) Api.scheduledSendNow(chatId, id) else Api.scheduledCancel(chatId, id)
                        runOnUiThread { toast(if (w == 0) getString(R.string.final_sent) else getString(R.string.final_cancelled)) }
                    } catch (e: Throwable) {
                        runOnUiThread { toast(e.message ?: getString(R.string.final_failed)) }
                    }
                }.start()
            }
            .show()
    }

    private fun paintComposerLock() {
        val box = findViewById<View>(R.id.composer_box) ?: return
        val note = findViewById<TextView>(R.id.channel_locked)
        note?.gravity = Gravity.CENTER
        note?.textAlignment = View.TEXT_ALIGNMENT_CENTER
        note?.minimumHeight = (52 * resources.displayMetrics.density).toInt()
        val line = findViewById<View>(R.id.composer_line)
        /* A secret dialog with no peer bundle yet cannot seal anything, so
           we say so in Telegram's words instead of failing on send. */
        val waiting = isSecret && !secretReady

        val who = Store.userId
        val row = chatRow

        /* A block in either direction closes the conversation outright.
           Letting the member type and only refusing the send call was the
           wrong shape: there should be no text box at all. */
        val sealed = Rights.blockClosed(row)
        val mayTalk = row == null || Rights.canSend(row, who, "text")
        val locked = !canSend || waiting || sealed || !mayTalk

        /* Say why, instead of showing a dead box. */
        val why = if (waiting) null else Rights.note(row, who, "text")
        if (why != null) note?.text = why
        else note?.setText(if(waiting) {
            if(row?.optBoolean("secretCanAccept",false)==true)R.string.secret_accept_14024
            else if(row?.optString("secretState")=="pending")R.string.secret_pending_14024
            else R.string.secret_legacy_14024
        } else R.string.channel_locked)
        note?.setOnClickListener{if(waiting)acceptSecretHere()}
        note?.setOnLongClickListener {
            if(!isSecret)false else {
                Ui.AccentBuilder(this).setTitle(R.string.secret_revoke_14024).setMessage(R.string.secret_revoke_info_14024)
                    .setNegativeButton(R.string.cancel,null).setPositiveButton(R.string.delete_for_all){_,_-> lifecycleScope.launch {
                        try{withContext(Dispatchers.IO){Api.revokeSecret(chatId)};purgeSecretLocal();finish()}catch(e:Exception){toast(e.message)}
                    }}.show();true
            }
        }

        box.visibility = if (locked) View.GONE else View.VISIBLE
        val channelBar = findViewById<View>(R.id.channel_bar)
        val isChannelLocked = locked && chatType == "channel"

        if (isChannelLocked && channelBar != null) {
            note?.visibility = View.GONE
            channelBar.visibility = View.VISIBLE
            line?.visibility = View.GONE

            val isEn = Ui.locale(this).language == "en"
            val isMuted = chatRow?.optBoolean("muted", false) == true
            val muteText = channelBar.findViewById<TextView>(R.id.channel_mute_text)
            val muteIcon = channelBar.findViewById<ImageView>(R.id.channel_mute_icon)
            val muteBtn = channelBar.findViewById<View>(R.id.channel_mute_btn)
            val discussBtn = channelBar.findViewById<View>(R.id.channel_discuss_btn)
            val searchBtn = channelBar.findViewById<View>(R.id.channel_search_btn)

            muteText?.text = if (isMuted) (if (isEn) "Unmute" else "صدا دار") else (if (isEn) "Mute" else "بی‌صدا")
            muteIcon?.setImageResource(if (isMuted) R.drawable.ic_bell else R.drawable.ic_bell_off)

            muteBtn?.setOnClickListener {
                muteBtn.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                val currentMuted = chatRow?.optBoolean("muted", false) == true
                val next = !currentMuted
                chatRow?.put("muted", next)
                muteText?.text = if (next) (if (isEn) "Unmute" else "صدا دار") else (if (isEn) "Mute" else "بی‌صدا")
                muteIcon?.setImageResource(if (next) R.drawable.ic_bell else R.drawable.ic_bell_off)
                toast(if (next) (if (isEn) "Notifications muted" else "اعلان‌های کانال بی‌صدا شد") else (if (isEn) "Notifications unmuted" else "صدای اعلان‌های کانال وصل شد"))
                lifecycleScope.launch(Dispatchers.IO) {
                    try { Api.pref(chatId, muted = next) } catch (_: Exception) {}
                }
            }

            val rawLinked = chatRow?.optString("linkedChatId", "")?.trim() ?: ""
            val linkedId = if (rawLinked == "null" || rawLinked.isBlank()) "" else rawLinked
            if (linkedId.isNotBlank()) {
                discussBtn?.visibility = View.VISIBLE
                discussBtn?.alpha = 1f
                discussBtn?.isEnabled = true
                discussBtn?.setOnClickListener {
                    val isEn = Ui.locale(this).language == "en"
                    val groupTitle = chatRow?.optString("linkedChatTitle", "")?.takeIf { it.isNotBlank() && it != "null" }
                        ?: ((titleView.text.toString().trim()) + " " + (if (isEn) "Discussion" else "بحث و گفتگو"))
                    val i = Intent(this, ChatActivity::class.java).apply {
                        putExtra("chatId", linkedId)
                        putExtra("title", groupTitle)
                        putExtra("chatType", "group")
                        putExtra("isSecret", false)
                        putExtra("peerId", "")
                    }
                    startActivity(i)
                }
            } else {
                discussBtn?.visibility = View.GONE
                if (chatType == "channel") {
                    lifecycleScope.launch(Dispatchers.IO) {
                        try {
                            val linkRes = Api.call("channels/link?chatId=" + java.net.URLEncoder.encode(chatId, "UTF-8"), null, "GET")
                            val gid = linkRes.optString("linkedChatId", "").trim()
                            val gTitle = linkRes.optJSONObject("group")?.optString("title", "") ?: ""
                            if (gid.isNotBlank() && gid != "null") {
                                withContext(Dispatchers.Main) {
                                    chatRow?.put("linkedChatId", gid)
                                    if (gTitle.isNotBlank()) chatRow?.put("linkedChatTitle", gTitle)
                                    paintComposerLock()
                                }
                            }
                        } catch (_: Exception) {}
                    }
                }
            }

            searchBtn?.setOnClickListener {
                searchBar.visibility = View.VISIBLE
                csInput.requestFocus()
                val imm = getSystemService(INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
                imm?.showSoftInput(csInput, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
            }
        } else {
            channelBar?.visibility = View.GONE
            note?.visibility = if (locked) View.VISIBLE else View.GONE
            line?.visibility = View.VISIBLE
        }

        if (locked) {
            findViewById<View>(R.id.rec_bar)?.visibility = View.GONE
        } else {
            /* Withdrawn rights hide the control itself rather than leaving
               something to tap that the server will refuse. */
            val mayMedia = row == null || Rights.canSend(row, who, "image")
            val mayVoice = row == null || Rights.canSend(row, who, "voice")
            findViewById<View>(R.id.attach_btn)?.visibility =
                if (mayMedia) View.VISIBLE else View.GONE
            findViewById<View>(R.id.mic_btn)?.visibility =
                if (mayVoice) View.VISIBLE else View.GONE
        }

        /* Presence is part of the seal: somebody who blocked this account
           must not keep leaking a last-seen time. */
        if (sealed) {
            findViewById<TextView>(R.id.status_view)?.visibility = View.GONE
        }
    }

    private fun unpinCurrent() {        val seq = pinnedSeq
        if (seq <= 0) return
        if (!canPin) {
            pinnedSeq = 0
            paintPinBar()
            return
        }
        togglePin(seq)
    }

    private fun togglePin(seq: Int) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.pin(chatId, seq) }
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    private fun jumpTo(seq: Int) {
        if (seq <= 0) return
        val i = indexOfSeq(seq)
        if (i >= 0) list.smoothScrollToPosition(i) else toast(getString(R.string.jump_to_message))
    }

    private var readLoaded = false
    private var lastReadSeq = 0
    private var unreadFrom = 0

    private fun ensureRead() {
        if (!readLoaded) {
            readLoaded = true
            lastReadSeq = Store.lastRead(chatId)
        }
    }

    private fun unreadMark(): Int {
        ensureRead()
        if (unreadFrom != 0) return unreadFrom
        if (lastReadSeq <= 0 || messages.isEmpty()) return 0
        for (mm in messages) {
            if (!mm.out && mm.seq > lastReadSeq) {
                unreadFrom = mm.seq
                return unreadFrom
            }
        }
        unreadFrom = -1
        return -1
    }

    private fun persistRead() {
        ensureRead()
        var mx = lastReadSeq
        for (mm in messages) if (mm.seq > mx) mx = mm.seq
        if (mx > lastReadSeq) Store.setLastRead(chatId, mx)
    }

    private fun dayStamp(at: Long): Long {
        val c = java.util.Calendar.getInstance()
        c.timeInMillis = at
        c.set(java.util.Calendar.HOUR_OF_DAY, 0)
        c.set(java.util.Calendar.MINUTE, 0)
        c.set(java.util.Calendar.SECOND, 0)
        c.set(java.util.Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    private fun jalali(gy: Int, gm: Int, gd: Int): IntArray {
        val gdm = intArrayOf(0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334)
        val gy2 = if (gm > 2) gy + 1 else gy
        var days = 355666 + (365 * gy) + ((gy2 + 3) / 4) - ((gy2 + 99) / 100) +
            ((gy2 + 399) / 400) + gd + gdm[gm - 1]
        var jy = -1595 + (33 * (days / 12053))
        days %= 12053
        jy += 4 * (days / 1461)
        days %= 1461
        if (days > 365) {
            jy += (days - 1) / 365
            days = (days - 1) % 365
        }
        return if (days < 186) intArrayOf(jy, 1 + days / 31, 1 + days % 31)
        else intArrayOf(jy, 7 + (days - 186) / 30, 1 + (days - 186) % 30)
    }

    private fun dayLabel(at: Long): String {
        val today = dayStamp(System.currentTimeMillis())
        val diff = (today - dayStamp(at)) / 86400000L
        if (diff == 0L) return getString(R.string.day_today)
        if (diff == 1L) return getString(R.string.day_yesterday)
        val c = java.util.Calendar.getInstance()
        c.timeInMillis = at
        val j = jalali(
            c.get(java.util.Calendar.YEAR),
            c.get(java.util.Calendar.MONTH) + 1,
            c.get(java.util.Calendar.DAY_OF_MONTH)
        )
        val names = arrayOf("فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند")
        val base = Presence.faNum(j[2].toString()) + " " + names[j[1] - 1]
        return if (diff > 300L) base + " " + Presence.faNum(j[0].toString()) else base
    }

    private fun showReactionPicker(seq: Int) {
        val d = resources.displayMetrics.density
        val scroll = android.widget.ScrollView(this)
        val grid = android.widget.GridLayout(this)
        grid.columnCount = 8
        val pad = (10 * d).toInt()
        grid.setPadding(pad, pad, pad, pad)
        val list = ArrayList<String>()
        for (e in Emoji.recent()) if (!list.contains(e)) list.add(e)
        for (cat in Emoji.categories()) {
            for (e in cat.list) {
                if (list.size >= 176) break
                if (!list.contains(e)) list.add(e)
            }
        }
        val dlg = Ui.AccentBuilder(this)
            .setTitle(R.string.react_pick)
            .setView(scroll)
            .create()
        val cell = (38 * d).toInt()
        for (e in list) {
            val tv = TextView(this)
            tv.textSize = 21f
            tv.gravity = Gravity.CENTER
            val lp = android.widget.GridLayout.LayoutParams()
            lp.width = cell
            lp.height = cell
            tv.layoutParams = lp
            Emoji.applyInto(tv, e)
            tv.setOnClickListener {
                Emoji.pushRecent(e)
                dlg.dismiss()
                val i = indexOfSeq(seq)
                val anchor: View = if (i >= 0) {
                    (this@ChatActivity.list.findViewHolderForAdapterPosition(i) as? MsgAdapter.VH)?.bubble ?: this@ChatActivity.list
                } else this@ChatActivity.list
                ReactionAnimationEngine.burstEffect(this@ChatActivity, anchor, e, isLarge = true)
                toggleReaction(seq, e)
            }
            grid.addView(tv)
        }
        scroll.addView(grid)
        dlg.show()
    }

    private fun toggleReaction(seq: Int, emoji: String) {
        val i = indexOfSeq(seq)
        if (i >= 0) {
            val m = messages[i]
            val me = Store.userId ?: ""
            val rx = if (m.reactions != null) JSONObject(m.reactions.toString()) else JSONObject()
            val arr = rx.optJSONArray(emoji) ?: JSONArray()
            val list = (0 until arr.length()).map { arr.optString(it) }.toMutableList()
            val isAdding = !list.contains(me)
            if (isAdding) {
                /* one reaction per person: a new one replaces my previous one */
                val keys = ArrayList<String>()
                val it0 = rx.keys()
                while (it0.hasNext()) keys.add(it0.next())
                for (k in keys) {
                    if (k == emoji) continue
                    val a0 = rx.optJSONArray(k) ?: continue
                    val kept = JSONArray()
                    for (j in 0 until a0.length()) {
                        val u = a0.optString(j)
                        if (u != me) kept.put(u)
                    }
                    if (kept.length() == 0) rx.remove(k) else rx.put(k, kept)
                }
            }
            if (list.contains(me)) {
                list.remove(me)
            } else {
                list.add(me)
            }
            if (list.isEmpty()) {
                rx.remove(emoji)
            } else {
                rx.put(emoji, JSONArray(list))
            }
            m.reactions = rx
            adapter.notifyItemChanged(i)

            if (isAdding) {
                val vh = this@ChatActivity.list.findViewHolderForAdapterPosition(i) as? MsgAdapter.VH
                val anchor: View = vh?.bubble ?: this@ChatActivity.list
                ReactionAnimationEngine.burstEffect(this@ChatActivity, anchor, emoji, isLarge = false)
            }
        }

        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.react(chatId, seq, emoji) }
                applyReactions(seq, res.optJSONObject("reactions"))
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                Outbox.add("react", JSONObject().apply {
                    put("chatId", chatId)
                    put("seq", seq)
                    put("emoji", emoji)
                    put("replace", true)
                })
            }
        }
    }

    private fun copyText(t: String) {
        try {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("message", t))
            toast(getString(R.string.copied))
        } catch (e: Exception) {
        }
    }

    private fun showTextSelectSheet(t: String) {
        if (t.isBlank()) return
        val d = resources.displayMetrics.density
        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            Ui.surface(this, R.drawable.sheet_bg)
            setPadding((18 * d).toInt(), (14 * d).toInt(), (18 * d).toInt(), (20 * d).toInt())
        }

        val grab = View(this).apply {
            val glp = LinearLayout.LayoutParams((40 * d).toInt(), (4 * d).toInt()).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = (14 * d).toInt()
            }
            layoutParams = glp
            background = GradientDrawable().apply {
                cornerRadius = 2 * d
                setColor(ContextCompat.getColor(this@ChatActivity, R.color.divider))
            }
        }
        root.addView(grab)

        val isEn = Ui.locale(this).language == "en"
        val head = TextView(this).apply {
            text = if (isEn) "Select text" else "انتخاب متن"
            textSize = 16.5f
            setTypeface(null, Typeface.BOLD)
            setTextColor(ContextCompat.getColor(this@ChatActivity, R.color.text))
            setPadding(0, 0, 0, (10 * d).toInt())
        }
        root.addView(head)

        val scroll = android.widget.ScrollView(this).apply {
            val maxH = (resources.displayMetrics.heightPixels * 0.45f).toInt()
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, maxH)
            isVerticalScrollBarEnabled = true
        }

        val tv = EditText(this).apply {
            setText(t)
            textSize = 15f
            setTextColor(ContextCompat.getColor(this@ChatActivity, R.color.text))
            setBackgroundColor(Color.TRANSPARENT)
            isFocusable = true
            isFocusableInTouchMode = true
            isCursorVisible = true
            setTextIsSelectable(true)
            keyListener = null
            setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (10 * d).toInt())
            background = GradientDrawable().apply {
                cornerRadius = 10 * d
                setColor(ContextCompat.getColor(this@ChatActivity, R.color.panel2))
            }
            Emoji.attachTo(this)
        }
        scroll.addView(tv)
        root.addView(scroll)

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END
            val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = (12 * d).toInt()
            }
            layoutParams = lp
        }

        val copyAllBtn = TextView(this).apply {
            text = if (isEn) "Copy all" else "کپی همه"
            textSize = 14f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Ui.accent(this@ChatActivity))
            setPadding((14 * d).toInt(), (8 * d).toInt(), (14 * d).toInt(), (8 * d).toInt())
            setOnClickListener {
                dialog.dismiss()
                copyText(t)
            }
        }
        btnRow.addView(copyAllBtn)
        root.addView(btnRow)

        dialog.setContentView(root)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }
        dialog.show()
    }

    private fun confirmDelete(m: Msg) {
        val labels = ArrayList<String>()
        val forAll = ArrayList<Boolean>()
        if (m.out || chatType == "private" || isSecret || Rights.canDeleteAny(chatRow, Store.userId)) {
            labels.add(getString(R.string.delete_for_all))
            forAll.add(true)
        }
        labels.add(getString(R.string.delete_for_me))
        forAll.add(false)
        Ui.AccentBuilder(this)
            .setTitle(R.string.delete_message)
            .setItems(labels.toTypedArray()) { _, which ->
                val all = forAll[which]
                applyDeleted(JSONObject().put("seq", m.seq))
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            Api.deleteMessages(chatId, listOf(m.seq), all)
                        }
                    } catch (e: Api.ApiError) {
                        toast(e.message)
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private class FwdTarget(
        val id: String,
        val title: String,
        val type: String,
        val avatar: String,
        val saved: Boolean,
    )

    private fun showTopMoreMenu() {
        val anchor = findViewById<View>(R.id.chat_more_btn) ?: findViewById(R.id.chat_head)
        anchor.animate().rotation(90f).setDuration(160).withEndAction {
            anchor.animate().rotation(0f).setDuration(160).start()
        }.start()
        val popupView = layoutInflater.inflate(R.layout.popup_chat_menu, null)
        val popup = PopupWindow(
            popupView,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            true
        ).apply {
            elevation = 16f * resources.displayMetrics.density
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        }

        // 1. Mute / Unmute
        val isMuted = chatRow?.optBoolean("muted", false) ?: false
        val muteTitle = popupView.findViewById<TextView>(R.id.pop_menu_mute_title)
        val muteIcon = popupView.findViewById<ImageView>(R.id.pop_menu_mute_icon)
        val isEn = Ui.locale(this).language == "en"
        muteTitle.text = if (isMuted) (if (isEn) "Unmute" else "صدادار کردن") else (if (isEn) "Mute" else "بی‌صدا کردن")
        muteIcon.setImageResource(if (isMuted) R.drawable.ic_bell else R.drawable.ic_bell_off)
        popupView.findViewById<View>(R.id.pop_menu_mute).setOnClickListener {
            popup.dismiss()
            val next = !isMuted
            chatRow?.put("muted", next)
            toast(if (next) (if (isEn) "Notifications muted" else "اعلان‌ها بی‌صدا شد") else (if (isEn) "Notifications unmuted" else "اعلان‌ها باصدا شد"))
            lifecycleScope.launch(Dispatchers.IO) {
                try {
                    Api.pref(chatId, muted = next)
                } catch (e: Exception) {
                    chatRow?.put("muted", !next)
                    withContext(Dispatchers.Main) { toast(e.message) }
                }
            }
        }

        // 2. Video Call
        val isPrivate = chatType == "private"
        val videoRow = popupView.findViewById<View>(R.id.pop_menu_video)
        videoRow.visibility = if (isPrivate) View.VISIBLE else View.GONE
        videoRow.setOnClickListener {
            popup.dismiss()
            placeCall(true)
        }

        // 3. Search
        popupView.findViewById<View>(R.id.pop_menu_search).setOnClickListener {
            popup.dismiss()
            openSearch()
        }

        // 4. Change Wallpaper
        popupView.findViewById<View>(R.id.pop_menu_wallpaper).setOnClickListener {
            popup.dismiss()
            ChatWallpaperController.showThemeSelector(
                this,
                lifecycleScope,
                chatId,
                chatTitleText,
                wallpaperGalleryPicker
            ) {
                applyWallpaper()
            }
        }

        // 5. Clear History
        popupView.findViewById<View>(R.id.pop_menu_clear).setOnClickListener {
            popup.dismiss()
            AlertDialog.Builder(this, R.style.AppDialog)
                .setTitle(if (isEn) "Clear History" else "پاک‌کردن تاریخچه")
                .setMessage(if (isEn) "Are you sure you want to clear history?" else "آیا از پاک‌کردن تاریخچه پیام‌ها اطمینان دارید؟")
                .setPositiveButton(if (isEn) "Clear" else "پاک‌کردن") { _, _ ->
                    lifecycleScope.launch(Dispatchers.IO) {
                        try {
                            Api.clearHistory(chatId)
                            withContext(Dispatchers.Main) {
                                messages.clear()
                                adapter.notifyDataSetChanged()
                            }
                        } catch (_: Exception) {}
                    }
                }
                .setNegativeButton(android.R.string.cancel, null)
                .show()
        }

        // 6. Delete Chat
        popupView.findViewById<View>(R.id.pop_menu_delete).setOnClickListener {
            popup.dismiss()
            AlertDialog.Builder(this, R.style.AppDialog)
                .setTitle(if (isEn) "Delete Chat" else "حذف گفتگو")
                .setMessage(if (isEn) "Are you sure you want to delete this chat?" else "آیا مطمئن هستید که می‌خواهید این گفتگو را حذف کنید؟")
                .setPositiveButton(if (isEn) "Delete" else "حذف") { _, _ ->
                    lifecycleScope.launch {
                        try {
                            withContext(Dispatchers.IO) { Api.leave(chatId, forBoth = false) }
                            finish()
                        } catch (e: Exception) { toast(e.message) }
                    }
                }
                .setNegativeButton(android.R.string.cancel, null)
                .show()
        }

        Ui.paintAccent(popupView)
        popup.showAsDropDown(anchor, 0, (10 * resources.displayMetrics.density).toInt())
    }

    private var sensorManager: android.hardware.SensorManager? = null
    private var gyroSensor: android.hardware.Sensor? = null
    private var sensorListener: android.hardware.SensorEventListener? = null
    private var curShiftX = 0f
    private var curShiftY = 0f

    fun applyWallpaper() {
        val bgView = findViewById<View>(R.id.chat_wallpaper_bg) ?: return
        val paper = Store.getChatWallpaper(chatId) ?: Store.wallpaper
        val blur = Store.getChatWallpaperBlur(chatId)
        val motion = Store.getChatWallpaperMotion(chatId)
        bgView.background = WallpaperManager.drawableFor(this, paper, blur)

        if (motion) {
            bgView.animate().scaleX(1.22f).scaleY(1.22f)
                .setDuration(320L)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
                .start()
            setupWallpaperMotion(bgView)
        } else {
            bgView.animate().scaleX(1.0f).scaleY(1.0f).translationX(0f).translationY(0f)
                .setDuration(240L)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
                .start()
            stopWallpaperMotion(bgView)
        }
    }

    private fun setupWallpaperMotion(target: View) {
        if (sensorManager == null) {
            sensorManager = getSystemService(android.content.Context.SENSOR_SERVICE) as? android.hardware.SensorManager
            gyroSensor = sensorManager?.getDefaultSensor(android.hardware.Sensor.TYPE_ACCELEROMETER)
        }
        if (gyroSensor != null && sensorListener == null) {
            sensorListener = object : android.hardware.SensorEventListener {
                override fun onSensorChanged(event: android.hardware.SensorEvent?) {
                    if (event == null) return
                    val x = event.values[0]
                    val y = event.values[1]
                    val d = resources.displayMetrics.density
                    val maxShift = 22f * d
                    val targetX = (-x * 2.0f * d).coerceIn(-maxShift, maxShift)
                    val targetY = ((y - 5.5f) * 2.0f * d).coerceIn(-maxShift, maxShift)
                    curShiftX += (targetX - curShiftX) * 0.12f
                    curShiftY += (targetY - curShiftY) * 0.12f
                    target.translationX = curShiftX
                    target.translationY = curShiftY
                }
                override fun onAccuracyChanged(sensor: android.hardware.Sensor?, accuracy: Int) {}
            }
            sensorManager?.registerListener(sensorListener, gyroSensor, android.hardware.SensorManager.SENSOR_DELAY_GAME)
        }
    }

    private fun stopWallpaperMotion(target: View) {
        sensorListener?.let { sensorManager?.unregisterListener(it) }
        sensorListener = null
        target.translationX = 0f
        target.translationY = 0f
    }

    private fun pickForwardTargets(seqs: List<Int>) {
        if (seqs.isEmpty()) return
        val (dialog, view) = bottomDialog(R.layout.sheet_forward)
        Ui.reglass(view)
        val box = view.findViewById<LinearLayout>(R.id.fw_box)
        val search = view.findViewById<EditText>(R.id.fw_search)
        val sendBtn = view.findViewById<TextView>(R.id.fw_send)
        val empty = view.findViewById<TextView>(R.id.fw_empty)
        val all = ArrayList<FwdTarget>()
        val picked = LinkedHashSet<String>()
        var busy = false

        fun paintSend() {
            if (picked.isEmpty()) {
                sendBtn.visibility = View.GONE
                return
            }
            sendBtn.visibility = View.VISIBLE
            sendBtn.text = getString(R.string.forward_count, num(picked.size))
        }

        fun subOf(t: FwdTarget): String = when {
            t.saved -> getString(R.string.saved_messages)
            t.type == "group" -> getString(R.string.chat_group)
            t.type == "channel" -> getString(R.string.chat_channel)
            else -> getString(R.string.chat_private)
        }

        fun paint(filter: String) {
            box.removeAllViews()
            val q = filter.trim()
            var shown = 0
            for (t in all) {
                if (q.isNotEmpty() && !t.title.contains(q, true)) continue
                if (ChatLock.hidden(this, t.id)) continue
                shown++
                val rowView = LayoutInflater.from(this).inflate(R.layout.item_forward, box, false)
                val av = rowView.findViewById<TextView>(R.id.f_avatar)
                val tick = rowView.findViewById<ImageView>(R.id.f_check)
                rowView.findViewById<TextView>(R.id.f_name).text = t.title
                rowView.findViewById<TextView>(R.id.f_sub).text = subOf(t)
                Ui.avatarPaint(av, t.id)
                val initial = if (t.title.isNotBlank()) t.title.substring(0, 1) else "?"
                Media.avatarInto(av, if (t.avatar.isBlank()) null else t.avatar, initial)
                tick.visibility = if (picked.contains(t.id)) View.VISIBLE else View.GONE
                rowView.setOnClickListener {
                    if (!picked.remove(t.id)) picked.add(t.id)
                    tick.visibility = if (picked.contains(t.id)) View.VISIBLE else View.GONE
                    paintSend()
                }
                box.addView(rowView)
            }
            empty.visibility = if (shown == 0) View.VISIBLE else View.GONE
        }

        search.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c2: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c2: Int) {}
            override fun afterTextChanged(s: Editable?) { paint(s?.toString() ?: "") }
        })

        sendBtn.setOnClickListener {
            if (busy || picked.isEmpty()) return@setOnClickListener
            if (picked.size == 1) {
                val targetId = picked.first()
                val targetChat = all.firstOrNull { it.id == targetId }
                dialog.dismiss()
                exitSelection()
                val firstMsg = seqs.firstOrNull()?.let { sq -> messages.firstOrNull { it.seq == sq } }
                val i = Intent(this, ChatActivity::class.java).apply {
                    putExtra("chatId", targetId)
                    putExtra("title", targetChat?.title ?: "")
                    putExtra("forwardFromChatId", chatId)
                    putExtra("forwardSeqs", seqs.toIntArray())
                    putExtra("forwardAuthor", firstMsg?.author ?: "")
                    putExtra("forwardText", firstMsg?.text ?: "")
                    putExtra("forwardKind", firstMsg?.mediaKind ?: "")
                }
                startActivity(i)
                return@setOnClickListener
            }
            busy = true
            val targets = ArrayList<String>(picked)
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) { Api.forward(chatId, seqs, targets) }
                    dialog.dismiss()
                    toast(getString(R.string.sent_ok))
                    exitSelection()
                } catch (e: Api.ApiError) {
                    busy = false
                    toast(e.message)
                } catch (e: Exception) {
                    busy = false
                    toast(e.message)
                }
            }
        }

        dialog.show()
        lifecycleScope.launch {
            try {
                val arr = withContext(Dispatchers.IO) { Api.chats() }
                for (i in 0 until arr.length()) {
                    val c2 = arr.optJSONObject(i) ?: continue
                    if (c2.has("canSend") && !c2.optBoolean("canSend", true)) continue
                    val id = c2.optString("id")
                    if (id.isBlank()) continue
                    all.add(
                        FwdTarget(
                            id = id,
                            title = c2.optString("title", getString(R.string.no_name)),
                            type = c2.optString("type", "private"),
                            avatar = c2.optString("avatar", ""),
                            saved = c2.optBoolean("saved", false),
                        )
                    )
                }
                if (all.none { t -> t.saved }) {
                    try {
                        val sv = withContext(Dispatchers.IO) { Api.savedChat() }
                        val sid = sv.optString("id")
                        if (sid.isNotBlank()) {
                            all.add(
                                FwdTarget(
                                    id = sid,
                                    title = getString(R.string.saved_messages),
                                    type = "saved",
                                    avatar = "",
                                    saved = true,
                                )
                            )
                        }
                    } catch (e: Exception) { }
                }
                all.sortBy { if (it.saved) 0 else 1 }
                paint(search.text?.toString() ?: "")
            } catch (e: Exception) {
                empty.visibility = View.VISIBLE
                toast(e.message)
            }
        }
    }

    // ---------- phase 12: multi select ----------

    private fun enterSelection(m: Msg) {
        if (searchBar.visibility == View.VISIBLE) closeSearch()
        selecting = true
        selected.clear()
        selected.add(m.seq)
        selBar.animate().cancel()
        selBar.visibility = View.VISIBLE
        if (!NativeSettingsData.powerSavingEnabled) Glass.decorate(selBar)
        if (Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled) {
            selBar.alpha = 0f
            selBar.scaleX = .96f
            selBar.scaleY = .96f
            selBar.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(240L)
                .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
        } else { selBar.alpha = 1f; selBar.scaleX = 1f; selBar.scaleY = 1f }
        paintSelection()
        adapter.notifyDataSetChanged()
    }

    private fun exitSelection() {
        if (!selecting) return
        selecting = false
        selected.clear()
        selBar.animate().cancel()
        if (Ui.animationsEnabled && !NativeSettingsData.powerSavingEnabled) {
            selBar.animate().alpha(0f).scaleX(.96f).scaleY(.96f).setDuration(180L)
                .withEndAction { if (!selecting) selBar.visibility = View.GONE }.start()
        } else selBar.visibility = View.GONE
        adapter.notifyDataSetChanged()
    }

    private fun toggleSelect(m: Msg) {
        if (!selecting) {
            enterSelection(m)
            return
        }
        if (!selected.remove(m.seq)) selected.add(m.seq)
        if (selected.isEmpty()) {
            exitSelection()
            return
        }
        paintSelection()
        val at = indexOfSeq(m.seq)
        if (at >= 0) adapter.notifyItemChanged(at)
    }

    private fun paintSelection() {
        selCount.text = num(selected.size) + " " + getString(R.string.selected_count)
    }

    private fun selectedSeqs(): List<Int> = selected.sorted()

    private fun forwardSelected() {
        val seqs = selectedSeqs()
        if (seqs.isEmpty()) return
        pickForwardTargets(seqs)
    }

    private fun copySelected() {
        val parts = ArrayList<String>()
        for (sq in selectedSeqs()) {
            val at = indexOfSeq(sq)
            if (at < 0) continue
            val m = messages[at]
            val body = if (m.text.isNotBlank()) m.text else previewOf(m)
            parts.add(if (chatType == "private" || m.author.isBlank()) body else m.author + ": " + body)
        }
        if (parts.isEmpty()) return
        copyText(parts.joinToString("\n"))
        exitSelection()
    }

    private fun deleteSelected() {
        val seqs = selectedSeqs()
        if (seqs.isEmpty()) return
        var allMine = true
        for (sq in seqs) {
            val at = indexOfSeq(sq)
            if (at >= 0 && !messages[at].out) allMine = false
        }
        val labels = ArrayList<String>()
        val forAll = ArrayList<Boolean>()
        if (allMine || chatType == "private" || isSecret || Rights.canDeleteAny(chatRow, Store.userId)) {
            labels.add(getString(R.string.delete_for_all))
            forAll.add(true)
        }
        labels.add(getString(R.string.delete_for_me))
        forAll.add(false)
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.delete_message)
            .setItems(labels.toTypedArray()) { _, which ->
                val all = forAll[which]
                exitSelection()
                applyDeleted(JSONObject().put("seqs", org.json.JSONArray(seqs)))
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.deleteMessages(chatId, seqs, all) }
                    } catch (e: Api.ApiError) {
                        toast(e.message)
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    // ---------- phase 12: in chat search ----------

    private fun openSearch() {
        if (selecting) exitSelection()
        if (isPanelOpen()) hidePanel()
        searchBar.visibility = View.VISIBLE
        searchHits.clear()
        searchIndex = -1
        csCount.text = ""
        csInput.setText("")
        csInput.requestFocus()
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        imm?.showSoftInput(csInput, 0)
    }

    private fun closeSearch() {
        uiHandler.removeCallbacks(searchRunner)
        searchJob?.cancel()
        searchBar.visibility = View.GONE
        searchHits.clear()
        searchIndex = -1
        csCount.text = ""
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        imm?.hideSoftInputFromWindow(csInput.windowToken, 0)
    }

    private fun pickSearchDate() {
        val cal = java.util.Calendar.getInstance()
        val dpd = android.app.DatePickerDialog(
            this,
            { _, year, month, dayOfMonth ->
                val targetCal = java.util.Calendar.getInstance().apply {
                    set(year, month, dayOfMonth, 0, 0, 0)
                    set(java.util.Calendar.MILLISECOND, 0)
                }
                val startDay = targetCal.timeInMillis
                val endDay = startDay + 86400000L
                val hitMsg = messages.firstOrNull { it.at in startDay until endDay }
                if (hitMsg != null) {
                    jumpTo(hitMsg.seq)
                    csCount.text = String.format(java.util.Locale.US, "%d/%02d/%02d", year, month + 1, dayOfMonth)
                } else {
                    toast(getString(R.string.nothing_found))
                }
            },
            cal.get(java.util.Calendar.YEAR),
            cal.get(java.util.Calendar.MONTH),
            cal.get(java.util.Calendar.DAY_OF_MONTH)
        )
        dpd.show()
    }

    private fun runSearch(raw: String) {
        val query = raw.trim()
        searchHits.clear()
        searchIndex = -1
        if (query.length < 2) {
            csCount.text = ""
            return
        }
        csCount.text = getString(R.string.searching)
        searchJob?.cancel()
        searchJob = lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.search(query, chatId) }
                val arr = res.optJSONArray("messages")
                if (arr != null) for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    if (o.optString("chatId") != chatId) continue
                    val sq = o.optInt("seq", 0)
                    if (sq > 0 && !searchHits.contains(sq)) searchHits.add(sq)
                }
                searchHits.sortDescending()
                if (searchHits.isEmpty()) {
                    csCount.text = getString(R.string.search_no_match)
                    return@launch
                }
                searchIndex = 0
                paintSearchCount()
                gotoSeq(searchHits[0])
            } catch (e: Api.ApiError) {
                csCount.text = e.message ?: getString(R.string.search_no_match)
            } catch (e: Exception) {
                csCount.text = getString(R.string.search_no_match)
            }
        }
    }

    private fun paintSearchCount() {
        if (searchHits.isEmpty()) {
            csCount.text = ""
            return
        }
        csCount.text = num(searchIndex + 1) + " " + getString(R.string.search_of) + " " + num(searchHits.size)
    }

    private fun stepSearch(dir: Int) {
        if (searchHits.isEmpty()) return
        var next = searchIndex + dir
        if (next < 0) next = searchHits.size - 1
        if (next >= searchHits.size) next = 0
        searchIndex = next
        paintSearchCount()
        gotoSeq(searchHits[next])
    }

    private fun gotoSeq(seq: Int) {
        if (seq <= 0) return
        val at = indexOfSeq(seq)
        if (at >= 0) {
            list.smoothScrollToPosition(at)
            flash(seq)
            return
        }
        lifecycleScope.launch {
            var tries = 0
            while (tries < 6 && indexOfSeq(seq) < 0 && messages.isNotEmpty()) {
                tries++
                val oldest = messages.first().seq
                val res = try {
                    withContext(Dispatchers.IO) { Api.messages(chatId, 60, oldest) }
                } catch (e: Exception) {
                    null
                } ?: break
                val older = ArrayList<Msg>()
                ingest(res.optJSONArray("messages"), older)
                if (older.isEmpty()) break
                messages.addAll(0, older)
                adapter.notifyItemRangeInserted(0, older.size)
                hasMore = res.optBoolean("hasMore", false)
                if (!hasMore) break
            }
            val idx = indexOfSeq(seq)
            if (idx >= 0) {
                list.scrollToPosition(idx)
                flash(seq)
            } else {
                toast(getString(R.string.jump_to_message))
            }
        }
    }

    private fun flash(seq: Int) {
        flashSeq = seq
        val at = indexOfSeq(seq)
        if (at >= 0) adapter.notifyItemChanged(at)
        uiHandler.postDelayed({
            val was = flashSeq
            flashSeq = 0
            val back = indexOfSeq(was)
            if (back >= 0) adapter.notifyItemChanged(back)
        }, 1500L)
    }

    private fun num(value: Int): String {
        if (!Store.faNumbers) return value.toString()
        val fa = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')
        val sb = StringBuilder()
        for (ch in value.toString()) {
            if (ch in '0'..'9') sb.append(fa[ch - '0']) else sb.append(ch)
        }
        return sb.toString()
    }

    // ---------- phase 12: mentions ----------

    private fun fetchMyUsername() {
        Store.userHandle?.let { if (it.isNotBlank()) myUsername = it }
        lifecycleScope.launch {
            try {
                val me = withContext(Dispatchers.IO) { Api.me() }
                val u = me.optJSONObject("user") ?: me
                myUsername = u.optString("username", "")
                try { Store.saveUser(u) } catch (e: Exception) { }
                scanMentions()
            } catch (e: Exception) {
                scanMentions()
            }
        }
    }

    private fun scanMentions() {
        if (myUsername.isBlank()) return
        val tag = "@" + myUsername
        val floor = maxOf(Store.mentionSeen(chatId), Store.lastRead(chatId), readUpTo)
        var changed = false
        if (mentionSeqs.removeAll { it <= floor }) changed = true
        for (m in messages) {
            if (m.out || m.deleted) continue
            if (m.seq <= floor) continue
            if (!m.text.contains(tag, ignoreCase = true)) continue
            if (mentionSeqs.contains(m.seq)) continue
            mentionSeqs.add(m.seq)
            changed = true
        }
        if (changed) {
            mentionSeqs.sort()
            if (mentionCursor >= mentionSeqs.size) mentionCursor = -1
        }
        paintMentionBar()
    }

    private var mentionCueAt = 0L

    private fun mentionCue() {
        val now = System.currentTimeMillis()
        if (now - mentionCueAt < 3000L) return
        mentionCueAt = now
        if (!Store.notificationsEnabled) return
        try {
            val vb = getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator
            if (vb != null && vb.hasVibrator()) {
                if (android.os.Build.VERSION.SDK_INT >= 26) {
                    vb.vibrate(android.os.VibrationEffect.createOneShot(45L, 120))
                } else {
                    @Suppress("DEPRECATION") vb.vibrate(45L)
                }
            }
        } catch (e: Throwable) { }
        Ui.hint(this, getString(R.string.mention_new))
    }

        private fun clearMentions() {
        val last = mentionSeqs.maxOrNull() ?: messages.lastOrNull()?.seq ?: 0
        if (last > 0) Store.setMentionSeen(chatId, last)
        mentionSeqs.clear()
        mentionCursor = -1
        paintMentionBar()
    }

    private fun paintMentionBar() {
        if (mentionSeqs.isEmpty()) {
            mentionBar.visibility = View.GONE
            return
        }
        mentionBar.visibility = View.VISIBLE
        mentionLabel.text = getString(R.string.mention_new) + " · " + num(mentionSeqs.size) +
            " · " + getString(R.string.mention_clear_hint)
    }

    private fun nextMention() {
        if (mentionSeqs.isEmpty()) return
        mentionCursor++
        if (mentionCursor >= mentionSeqs.size) mentionCursor = 0
        gotoSeq(mentionSeqs[mentionCursor])
    }


    private fun setupMentionPicker() {
        mentionPop.layoutManager = LinearLayoutManager(this)
        mentionPop.adapter = MentionAdp()
        input.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                if (mentionApplying) return
                refreshMentionPop()
            }

            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
        })
    }

    private fun hideMentionPop() {
        mentionJob?.cancel()
        mentionJob = null
        mentionAt = -1
        if (mentionPick.isNotEmpty()) {
            mentionPick.clear()
            mentionPop.adapter?.notifyDataSetChanged()
        }
        mentionPop.visibility = View.GONE
    }

    private fun mentionToken(text: CharSequence, caret: Int): Pair<Int, String>? {
        if (caret <= 0 || caret > text.length) return null
        var i = caret - 1
        while (i >= 0) {
            val ch = text[i]
            if (ch == '@') break
            if (!(ch.isLetterOrDigit() || ch == '_')) return null
            if (caret - i > 33) return null
            i--
        }
        if (i < 0) return null
        if (i > 0) {
            val b = text[i - 1]
            val ok = b.isWhitespace() || b == '(' || b == '،' || b == ',' || b == ':'
            if (!ok) return null
        }
        return Pair(i, text.subSequence(i + 1, caret).toString().lowercase(Locale.ROOT))
    }

    private fun refreshMentionPop() {
        if (chatType == "saved") { hideMentionPop(); return }
        val tok = mentionToken(input.text ?: "", input.selectionStart)
        if (tok == null) { hideMentionPop(); return }
        mentionAt = tok.first
        val fresh = System.currentTimeMillis() - mentionCacheAt < 60_000L
        if (fresh) { paintMentionPop(tok.second); return }
        if (mentionJob?.isActive == true) return
        mentionJob = lifecycleScope.launch {
            val out = ArrayList<MentionUser>()
            try {
                val res = withContext(Dispatchers.IO) { Api.members(chatId) }
                val arr = res.optJSONArray("members") ?: JSONArray()
                val me = Store.userId ?: ""
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val un = o.optString("username", "")
                    if (un.isBlank()) continue
                    if (o.optString("id") == me) continue
                    out.add(
                        MentionUser(
                            o.optString("id"),
                            o.optString("name", un),
                            un,
                            o.optString("avatar", "")
                        )
                    )
                }
            } catch (e: Exception) {
            }
            mentionCache = out
            mentionCacheAt = if (out.isEmpty()) 0L else System.currentTimeMillis()
            val again = mentionToken(input.text ?: "", input.selectionStart)
            if (again == null) {
                hideMentionPop()
                return@launch
            }
            mentionAt = again.first
            paintMentionPop(again.second)
        }
    }

    private fun paintMentionPop(q: String) {
        val hit = mentionCache.filter {
            q.isEmpty() ||
                it.username.lowercase(Locale.ROOT).startsWith(q) ||
                it.name.lowercase(Locale.ROOT).contains(q)
        }.take(5)
        mentionPick.clear()
        mentionPick.addAll(hit)
        mentionPop.adapter?.notifyDataSetChanged()
        mentionPop.visibility = if (mentionPick.isEmpty()) View.GONE else View.VISIBLE
        if (mentionPick.isNotEmpty()) mentionPop.scrollToPosition(0)
    }

    private fun applyMention(u: MentionUser) {
        val ed = input.text
        if (ed == null || mentionAt < 0 || mentionAt > ed.length) {
            hideMentionPop()
            return
        }
        val end = minOf(maxOf(input.selectionStart, mentionAt), ed.length)
        val text = "@" + u.username + " "
        mentionApplying = true
        try {
            ed.replace(mentionAt, end, text)
            input.setSelection(minOf(mentionAt + text.length, input.text?.length ?: 0))
        } catch (e: Exception) {
        } finally {
            mentionApplying = false
        }
        hideMentionPop()
        input.requestFocus()
    }

    inner class MentionAdp : RecyclerView.Adapter<MentionAdp.VH>() {

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            val avatar: TextView = v.findViewById(R.id.mn_avatar)
            val name: TextView = v.findViewById(R.id.mn_name)
            val user: TextView = v.findViewById(R.id.mn_user)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_mention, parent, false)
            Ui.paintAccent(v)
            return VH(v)
        }

        override fun getItemCount(): Int = mentionPick.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val u = mentionPick[position]
            val initial = if (u.name.isNotEmpty()) u.name.substring(0, 1) else "?"
            Ui.avatarPaint(holder.avatar, u.id)
            holder.avatar.text = initial
            Media.avatarInto(holder.avatar, u.avatar, initial)
            Emoji.applyInto(holder.name, u.name)
            holder.user.text = "@" + u.username
            holder.itemView.setOnClickListener { applyMention(u) }
        }
    }

    // ---------- phase 12: swipe to reply ----------

    private fun attachSwipeToReply() {
        val callback = object : ItemTouchHelper.SimpleCallback(
            0, ItemTouchHelper.START or ItemTouchHelper.END
        ) {
            override fun onMove(
                rv: RecyclerView,
                vh: RecyclerView.ViewHolder,
                target: RecyclerView.ViewHolder
            ): Boolean = false

            override fun getMovementFlags(rv: RecyclerView, vh: RecyclerView.ViewHolder): Int {
                if (selecting) return 0
                val pos = vh.bindingAdapterPosition
                if (pos < 0 || pos >= messages.size) return 0
                if (messages[pos].deleted) return 0
                return super.getMovementFlags(rv, vh)
            }

            override fun getSwipeThreshold(vh: RecyclerView.ViewHolder): Float = 0.3f

            override fun getSwipeEscapeVelocity(defaultValue: Float): Float = defaultValue * 8f

            override fun getSwipeVelocityThreshold(defaultValue: Float): Float = defaultValue * 3f

            override fun onChildDraw(
                c: Canvas,
                rv: RecyclerView,
                vh: RecyclerView.ViewHolder,
                dX: Float,
                dY: Float,
                actionState: Int,
                isCurrentlyActive: Boolean
            ) {
                val max = 88f * rv.resources.displayMetrics.density
                val capped = if (dX > max) max else if (dX < -max) -max else dX
                super.onChildDraw(c, rv, vh, capped, dY, actionState, isCurrentlyActive)
            }

            override fun onSwiped(vh: RecyclerView.ViewHolder, direction: Int) {
                val pos = vh.bindingAdapterPosition
                if (pos < 0 || pos >= messages.size) return
                val m = messages[pos]
                adapter.notifyItemChanged(pos)
                if (!m.deleted) startReply(m)
            }
        }
        ItemTouchHelper(callback).attachToRecyclerView(list)
    }

    // ---------- telegram style interactive back swipe ----------
    private var swipeActive = false
    private var swipeStartX = 0f
    private var swipeStartY = 0f
    private var swipeTracking = false

    private fun setupBackSwipe() {
    }

    /** keeps the message list clear of the floating capsule stack */
    private fun syncChatPadding() {
        val top = findViewById<View>(R.id.chat_top) ?: return
        val bottom = findViewById<View>(R.id.chat_bottom) ?: return
        val d = resources.displayMetrics.density
        val update = {
            val wantTop = top.height + (2 * d).toInt()
            val wantBottom = bottom.height + (4 * d).toInt()
            if ((list.paddingTop != wantTop || list.paddingBottom != wantBottom) && wantTop > 0 && wantBottom > 0) {
                list.setPadding(list.paddingLeft, wantTop, list.paddingRight, wantBottom)
            }
            val jump = findViewById<View>(R.id.jump_bottom_btn)
            (jump?.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                val wantMargin = bottom.height + (10 * d).toInt()
                if (lp.bottomMargin != wantMargin && wantMargin > 0) {
                    lp.bottomMargin = wantMargin
                    jump.layoutParams = lp
                }
            }
        }
        top.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> update() }
        bottom.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> update() }
    }

    private var swipeScrim: View? = null
    private var swipeStartT = 0L

    private fun swipeBegin(root: View) {
        val d = resources.displayMetrics.density
        val content = findViewById<android.widget.FrameLayout>(android.R.id.content)
        if (swipeScrim == null && content != null) {
            val dim = View(this)
            dim.setBackgroundColor(0x3D000000)
            content.addView(
                dim, 0,
                android.widget.FrameLayout.LayoutParams(
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
            swipeScrim = dim
        }
        swipeScrim?.alpha = 1f
        root.elevation = 20f * d
    }

    private fun swipeEnd(root: View) {
        root.elevation = 0f
        val dim = swipeScrim ?: return
        (dim.parent as? ViewGroup)?.removeView(dim)
        swipeScrim = null
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (Store.swipeBack && !selecting && !recording && !isPanelOpen()) {
            val root = findViewById<View>(R.id.chat_root)
            val d = resources.displayMetrics.density
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    swipeStartX = ev.x
                    swipeStartY = ev.y
                    swipeStartT = System.currentTimeMillis()
                    swipeTracking = ev.x < 44f * d
                    swipeActive = false
                }
                MotionEvent.ACTION_MOVE -> if (swipeTracking && root != null) {
                    val dx = ev.x - swipeStartX
                    val dy = Math.abs(ev.y - swipeStartY)
                    if (!swipeActive && dx > 14f * d && dy < dx) {
                        swipeActive = true
                        swipeBegin(root)
                    }
                    if (swipeActive) {
                        val w = if (root.width > 0) root.width.toFloat() else 1f
                        val shift = if (dx < 0f) 0f else dx
                        val p = (shift / w).coerceIn(0f, 1f)
                        root.translationX = shift
                        if (Store.liveSwipeScale) {
                            val scale = 1f - 0.035f * p
                            root.scaleX = scale
                            root.scaleY = scale
                            swipeScrim?.alpha = 0.45f * (1f - p)
                        }
                        val ok = super.dispatchTouchEvent(cancelOf(ev))
                        return ok || true
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (swipeActive && root != null) {
                    val dx = ev.x - swipeStartX
                    val ms = System.currentTimeMillis() - swipeStartT
                    swipeActive = false
                    swipeTracking = false
                    val fling = ms < 260L && dx > 70f * d
                    if (dx > root.width * 0.35f || fling) {
                        val out = if (App.animationsEnabled) 190L else 0L
                        swipeScrim?.animate()?.alpha(0f)?.setDuration(out)?.start()
                        val anim = root.animate().translationX(root.width.toFloat())
                            .setDuration(out)
                            .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
                        if (Store.liveSwipeScale) anim.scaleX(0.965f).scaleY(0.965f)
                        anim.withEndAction {
                            swipeEnd(root)
                            finish()
                            overridePendingTransition(0, 0)
                        }.start()
                    } else {
                        val ms2 = if (App.animationsEnabled) 220L else 0L
                        swipeScrim?.animate()?.alpha(0.45f)?.setDuration(ms2)?.start()
                        val anim = root.animate().translationX(0f)
                            .setDuration(ms2)
                            .setInterpolator(if (Store.liveSwipeScale) android.view.animation.OvershootInterpolator(1.15f) else android.view.animation.DecelerateInterpolator(1.6f))
                        if (Store.liveSwipeScale) anim.scaleX(1f).scaleY(1f)
                        anim.withEndAction { swipeEnd(root) }
                            .start()
                    }
                    return true
                }
            }
        }
        return super.dispatchTouchEvent(ev)
    }

    private fun cancelOf(ev: MotionEvent): MotionEvent {
        val copy = MotionEvent.obtain(ev)
        copy.action = MotionEvent.ACTION_CANCEL
        return copy
    }

    private fun bottomDialog(layoutRes: Int): Pair<Dialog, View> {
        // SheetDialog is non floating so sheets really span the screen width
        val dialog = Ui.Sheet(this)
        val view = LayoutInflater.from(this).inflate(layoutRes, null)
        dialog.setContentView(view)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }
        return Pair(dialog, view)
    }

    private fun translateMsg(m: Msg) {
        val seq = m.seq
        if (translated.containsKey(seq)) {
            translated.remove(seq)
            val at = indexOfSeq(seq)
            if (at >= 0) adapter.notifyItemChanged(at)
            return
        }
        val src = m.text.trim()
        if (src.isBlank()) return
        val to = Ui.locale(this).language.ifBlank { "fa" }
        toast(getString(R.string.translate_busy))
        lifecycleScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { Api.translate(src, to) }
                val out = r.optString("text", "").trim()
                if (out.isBlank()) {
                    toast(getString(R.string.translate_failed))
                    return@launch
                }
                translated[seq] = out
                val at = indexOfSeq(seq)
                if (at >= 0) adapter.notifyItemChanged(at)
            } catch (e: Api.ApiError) {
                toast(
                    if (e.status == 403) getString(R.string.translate_off)
                    else (e.message ?: getString(R.string.translate_failed))
                )
            } catch (e: Exception) {
                toast(getString(R.string.translate_failed))
            }
        }
    }

    private fun showMsgPop(m: Msg, anchor: View) {
        if (m.deleted) return
        val dialog = Ui.Sheet(this)
        val view = LayoutInflater.from(this).inflate(R.layout.pop_msg, null)
        Ui.reglass(view)
        dialog.setContentView(view)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            win.setGravity(Gravity.TOP)
            win.setDimAmount(0.42f)

        }

        addSeenRow(view, dialog, m)

        if (m.edited || m.editedAt > 0L) {
            val popBox = view.findViewById<LinearLayout>(R.id.pop_menu)
            if (popBox != null) {
                val d = resources.displayMetrics.density
                val editRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding((16 * d).toInt(), (9 * d).toInt(), (16 * d).toInt(), (9 * d).toInt())
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    )
                }
                val editIcon = ImageView(this).apply {
                    layoutParams = LinearLayout.LayoutParams((15 * d).toInt(), (15 * d).toInt())
                    setImageResource(R.drawable.ic_edit)
                    setColorFilter(ContextCompat.getColor(this@ChatActivity, R.color.sub))
                }
                val editLabel = TextView(this).apply {
                    val lp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                    layoutParams = lp
                    textSize = 12.5f
                    setTextColor(ContextCompat.getColor(this@ChatActivity, R.color.sub))
                    val isEn = Ui.locale(this@ChatActivity).language == "en"
                    val timeStr = if (m.editedAt > 0L) " " + seenTime(m.editedAt) else ""
                    text = (if (isEn) "Edited" else "ویرایش‌شده") + timeStr
                    textAlignment = View.TEXT_ALIGNMENT_VIEW_START
                }
                val isEn = Ui.locale(this@ChatActivity).language == "en"
                if (isEn) {
                    editRow.addView(editIcon)
                    (editLabel.layoutParams as LinearLayout.LayoutParams).marginStart = (8 * d).toInt()
                    editRow.addView(editLabel)
                } else {
                    editRow.addView(editLabel)
                    (editIcon.layoutParams as LinearLayout.LayoutParams).marginStart = (8 * d).toInt()
                    editRow.addView(editIcon)
                }

                val editSep = View(this).apply {
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, (0.7f * d).toInt())
                    ).apply { marginStart = (16 * d).toInt() }
                    setBackgroundColor(ContextCompat.getColor(this@ChatActivity, R.color.divider))
                }
                popBox.addView(editRow, 0)
                popBox.addView(editSep, 1)
            }
        }

        val rowCopy = view.findViewById<View>(R.id.pop_copy)
        val rowSelectText = view.findViewById<View>(R.id.pop_select_text)
        if (!mayLeaveDevice()) {
            rowCopy.visibility = View.GONE
            rowSelectText?.visibility = View.GONE
            view.findViewById<View>(R.id.pop_forward).visibility = View.GONE
        }
        val rowEdit = view.findViewById<View>(R.id.pop_edit)
        val rowPin = view.findViewById<View>(R.id.pop_pin)
        val hasText = m.text.isNotBlank()
        /* v14.0.89: translate (never in secret chats; only when the server offers it) */
        val rowTranslate = view.findViewById<View>(R.id.pop_translate)
        if (rowTranslate != null) {
            val canTr = hasText && !m.deleted && !isSecret && m.seq > 0 &&
                Api.knownFeatures().contains("translate")
            rowTranslate.visibility = if (canTr) View.VISIBLE else View.GONE
            if (translated.containsKey(m.seq)) {
                view.findViewById<TextView>(R.id.pop_translate_label)?.setText(R.string.translate_show_original)
            }
            rowTranslate.setOnClickListener {
                dialog.dismiss()
                translateMsg(m)
            }
        }
        rowCopy.visibility = if (hasText) View.VISIBLE else View.GONE
        rowSelectText?.visibility = if (hasText) View.VISIBLE else View.GONE
        rowEdit.visibility = if (m.out && hasText) View.VISIBLE else View.GONE
        rowPin.visibility = if (canPin) View.VISIBLE else View.GONE

        val rowSaveGif = view.findViewById<View>(R.id.pop_save_gif)
        val isGif = m.mediaKind == "gif" && !m.mediaUrl.isNullOrBlank()
        rowSaveGif.visibility = if (isGif) View.VISIBLE else View.GONE
        view.findViewById<View>(R.id.pop_save_gif_div).visibility =
            if (isGif) View.VISIBLE else View.GONE
        if (isGif) {
            rowSaveGif.setOnClickListener {
                dialog.dismiss()
                val u = m.mediaUrl ?: return@setOnClickListener
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.addGif(u, m.mediaW, m.mediaH, m.mediaName) }
                        toast(getString(R.string.gif_added))
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
        }

        val dens = resources.displayMetrics.density
        val screenH = resources.displayMetrics.heightPixels
        val wrap = view.findViewById<View>(R.id.pop_wrap)
        val loc = IntArray(2)
        anchor.getLocationOnScreen(loc)
        view.measure(
            android.view.View.MeasureSpec.makeMeasureSpec(resources.displayMetrics.widthPixels, android.view.View.MeasureSpec.AT_MOST),
            android.view.View.MeasureSpec.makeMeasureSpec(0, android.view.View.MeasureSpec.UNSPECIFIED)
        )
        val menuH = if (wrap.measuredHeight > 0) wrap.measuredHeight else (352 * dens).toInt()
        var top = loc[1] + anchor.height + (8 * dens).toInt()
        if (top + menuH > screenH) top = loc[1] - menuH - (8 * dens).toInt()
        if (top < (28 * dens).toInt()) top = (28 * dens).toInt()
        val lp = wrap.layoutParams as android.widget.FrameLayout.LayoutParams
        lp.topMargin = top
        lp.gravity = if (m.out) Gravity.END else Gravity.START
        wrap.layoutParams = lp
        wrap.alpha = 0f
        wrap.scaleX = 0.88f
        wrap.scaleY = 0.88f
        wrap.pivotY = 0f
        wrap.post {
            wrap.animate().alpha(1f).scaleX(1f).scaleY(1f)
                .setDuration(if (App.animationsEnabled) 170L else 0L).start()
        }
        view.findViewById<View>(R.id.pop_root).setOnClickListener { dialog.dismiss() }

        val quickIds = intArrayOf(R.id.pop_q0, R.id.pop_q1, R.id.pop_q2, R.id.pop_q3, R.id.pop_q4, R.id.pop_q5)
        for (qid in quickIds) {
            val cell = view.findViewById<TextView>(qid)
            val em = cell.text.toString()
            Emoji.applyInto(cell, em)
            cell.setOnClickListener {
                dialog.dismiss()
                ReactionAnimationEngine.burstEffect(this@ChatActivity, anchor, em, isLarge = true)
                toggleReaction(m.seq, em)
            }
            cell.setOnLongClickListener {
                dialog.dismiss()
                showReactionPicker(m.seq)
                true
            }
        }
        view.findViewById<View>(R.id.pop_more).setOnClickListener {
            dialog.dismiss()
            showReactionPicker(m.seq)
        }

        val pinned = pinnedSeqs.contains(m.seq)
        view.findViewById<TextView>(R.id.pop_pin_label)
            .setText(if (pinned) R.string.unpin_message else R.string.pin_message)
        view.findViewById<ImageView>(R.id.pop_pin_icon)
            .setImageResource(if (pinned) R.drawable.ic_unpin else R.drawable.ic_pin)

        val tint = Accent.col(this, R.color.icon_tint)
        for (iid in intArrayOf(R.id.pop_reply_icon, R.id.pop_copy_icon, R.id.pop_translate_icon, R.id.pop_select_text_icon, R.id.pop_edit_icon,
                R.id.pop_forward_icon, R.id.pop_pin_icon, R.id.pop_select_icon)) {
            view.findViewById<ImageView>(iid)?.setColorFilter(tint)
        }
        view.findViewById<ImageView>(R.id.pop_delete_icon)
            .setColorFilter(ContextCompat.getColor(this, R.color.danger))

        view.findViewById<View>(R.id.pop_reply).setOnClickListener { dialog.dismiss(); startReply(m) }
        rowCopy.setOnClickListener { dialog.dismiss(); copyText(m.text) }
        rowSelectText?.setOnClickListener { dialog.dismiss(); showTextSelectSheet(m.text) }
        rowEdit.setOnClickListener { dialog.dismiss(); startEdit(m) }
        view.findViewById<View>(R.id.pop_forward).setOnClickListener {
            dialog.dismiss()
            if (!mayLeaveDevice()) {
                Ui.hint(this, getString(R.string.secret_no_forward))
                return@setOnClickListener
            }
            pickForwardTargets(listOf(m.seq))
        }
        view.findViewById<View>(R.id.pop_select).setOnClickListener { dialog.dismiss(); enterSelection(m) }
        rowPin.setOnClickListener { dialog.dismiss(); togglePin(m.seq) }
        val rowReport = view.findViewById<View>(R.id.pop_report)
        val divReport = view.findViewById<View>(R.id.pop_report_div)
        val canReport = !m.out && !m.deleted && m.seq > 0 && !isSecret
        rowReport.visibility = if (canReport) View.VISIBLE else View.GONE
        divReport.visibility = if (canReport) View.VISIBLE else View.GONE
        view.findViewById<ImageView>(R.id.pop_report_icon)
            ?.setColorFilter(ContextCompat.getColor(this, R.color.danger))
        rowReport.setOnClickListener {
            dialog.dismiss()
            showReportDialog(m)
        }

        view.findViewById<View>(R.id.pop_delete).setOnClickListener { dialog.dismiss(); confirmDelete(m) }

        dialog.show()
    }

    private fun showReportDialog(m: Msg) {
        val reasons = arrayOf(
            getString(R.string.report_reason_spam) to "spam",
            getString(R.string.report_reason_violence) to "violence",
            getString(R.string.report_reason_explicit) to "explicit",
            getString(R.string.report_reason_fake) to "fake",
            getString(R.string.report_reason_other) to "other"
        )
        val labels = reasons.map { it.first }.toTypedArray()
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle(R.string.report_reason_prompt)
            .setItems(labels) { _, which ->
                val reasonKey = reasons[which].second
                lifecycleScope.launch {
                    try {
                        val res = withContext(Dispatchers.IO) {
                            Api.reportMessage(chatId, m.seq, reasonKey)
                        }
                        toast(getString(if (res.optBoolean("duplicate", false)) R.string.report_already else R.string.report_sent))
                    } catch (e: Exception) {
                        toast(e.message)
                    }
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showMsgMenu(m: Msg) {
        if (m.deleted) return
        val pair = bottomDialog(R.layout.sheet_msg)
        Ui.reglass(pair.second)
        val dialog = pair.first
        val view = pair.second

        val quickIds = intArrayOf(R.id.quick_0, R.id.quick_1, R.id.quick_2, R.id.quick_3, R.id.quick_4, R.id.quick_5)
        for (qid in quickIds) {
            val cell = view.findViewById<TextView>(qid)
            val rawChar = cell.text.toString()
            Emoji.applyInto(cell, rawChar)
            cell.setOnClickListener {
                dialog.dismiss()
                toggleReaction(m.seq, rawChar)
            }
            cell.setOnLongClickListener {
                dialog.dismiss()
                showReactionPicker(m.seq)
                true
            }
        }
        view.findViewById<TextView>(R.id.quick_more).setOnClickListener {
            dialog.dismiss()
            showReactionPicker(m.seq)
        }

        val rowReply = view.findViewById<View>(R.id.menu_reply)
        val rowCopy = view.findViewById<View>(R.id.menu_copy)
        val rowEdit = view.findViewById<View>(R.id.menu_edit)
        val rowForward = view.findViewById<View>(R.id.menu_forward)
        val rowPin = view.findViewById<View>(R.id.menu_pin)
        val rowDelete = view.findViewById<View>(R.id.menu_delete)
        val rowSelect = view.findViewById<View>(R.id.menu_select)

        rowCopy.visibility = if (m.text.isNotBlank()) View.VISIBLE else View.GONE
        rowEdit.visibility = if (m.out && m.text.isNotBlank()) View.VISIBLE else View.GONE
        rowPin.visibility = if (canPin) View.VISIBLE else View.GONE

        val pinned = pinnedSeqs.contains(m.seq)
        view.findViewById<TextView>(R.id.menu_pin_label)
            .setText(if (pinned) R.string.unpin_message else R.string.pin_message)
        view.findViewById<ImageView>(R.id.menu_pin_icon)
            .setImageResource(if (pinned) R.drawable.ic_unpin else R.drawable.ic_pin)

        rowReply.setOnClickListener { dialog.dismiss(); startReply(m) }
        rowCopy.setOnClickListener { dialog.dismiss(); copyText(m.text) }
        rowEdit.setOnClickListener { dialog.dismiss(); startEdit(m) }
        rowForward.setOnClickListener { dialog.dismiss(); pickForwardTargets(listOf(m.seq)) }
        rowSelect.setOnClickListener { dialog.dismiss(); enterSelection(m) }
        rowPin.setOnClickListener { dialog.dismiss(); togglePin(m.seq) }
        rowDelete.setOnClickListener { dialog.dismiss(); confirmDelete(m) }

        val rowEditInfo = view.findViewById<View>(R.id.menu_edit_info)
        val textEditInfo = view.findViewById<TextView>(R.id.menu_edit_info_text)
        if (rowEditInfo != null && textEditInfo != null) {
            if (m.edited && m.editedAt > 0L) {
                val isEn = Ui.locale(this).language != "fa"
                val editTimeStr = seenTime(m.editedAt)
                textEditInfo.text = if (isEn) "Edited $editTimeStr" else "ویرایش شده در $editTimeStr"
                rowEditInfo.visibility = View.VISIBLE
            } else {
                rowEditInfo.visibility = View.GONE
            }
        }
        val rowSaveGif = view.findViewById<View>(R.id.menu_save_gif)
        if (isSecret) {
            rowCopy.visibility = View.GONE
            rowForward.visibility = View.GONE
            rowSaveGif?.visibility = View.GONE
        }
        if (rowSaveGif != null) {
            val isGif = m.mediaKind == "gif" && !m.mediaUrl.isNullOrBlank()
            rowSaveGif.visibility = if (isGif) View.VISIBLE else View.GONE
            if (isGif) {
                rowSaveGif.setOnClickListener {
                    dialog.dismiss()
                    val u = m.mediaUrl ?: return@setOnClickListener
                    lifecycleScope.launch {
                        try {
                            withContext(Dispatchers.IO) {
                                Api.addGif(u, 0, 0, m.mediaName)
                            }
                            toast(getString(R.string.gif_added))
                        } catch (e: Exception) {
                            toast(e.message)
                        }
                    }
                }
            }
        }
        view.findViewById<View>(R.id.menu_cancel).setOnClickListener { dialog.dismiss() }

        addSeenRow(view, dialog, m)
        dialog.show()
    }


    private fun seenTime(at: Long): String {
        if (at <= 0L) return ""
        val now = System.currentTimeMillis()
        val d = Date(at)
        val timePart = timeFmt.format(d)
        val calNow = java.util.Calendar.getInstance()
        val calAt = java.util.Calendar.getInstance().apply { time = d }

        val sameDay = calNow.get(java.util.Calendar.YEAR) == calAt.get(java.util.Calendar.YEAR) &&
                      calNow.get(java.util.Calendar.DAY_OF_YEAR) == calAt.get(java.util.Calendar.DAY_OF_YEAR)

        if (sameDay) return timePart

        calNow.add(java.util.Calendar.DAY_OF_YEAR, -1)
        val yesterday = calNow.get(java.util.Calendar.YEAR) == calAt.get(java.util.Calendar.YEAR) &&
                        calNow.get(java.util.Calendar.DAY_OF_YEAR) == calAt.get(java.util.Calendar.DAY_OF_YEAR)

        val isEn = Ui.locale(this).language == "en"
        val datePart = if (isEn) {
            SimpleDateFormat("d MMM", Locale.ENGLISH).format(d)
        } else {
            dayLabel(at)
        }
        return if (isEn) "$datePart at $timePart" else "$datePart ساعت $timePart"
    }

    private fun jstr(o: JSONObject, k: String): String? {
        val v = o.optString(k, "")
        return if (v.isBlank() || v == "null") null else v
    }

    private fun seenAvatarView(url: String?, name: String, sizeDp: Int): TextView {
        val d = resources.displayMetrics.density
        val tv = TextView(this)
        val bg = android.graphics.drawable.GradientDrawable()
        bg.shape = android.graphics.drawable.GradientDrawable.OVAL
        bg.setColor(Ui.accent(this))
        bg.setStroke((2 * d).toInt(), ContextCompat.getColor(this, R.color.panel))
        tv.background = bg
        tv.gravity = Gravity.CENTER
        tv.setTextColor(ContextCompat.getColor(this, R.color.on_accent))
        tv.textSize = if (sizeDp >= 34) 13f else 10.5f
        tv.clipToOutline = true
        val initial = if (name.isNotBlank()) name.trim().substring(0, 1) else getString(R.string.unknown_initial)
        tv.text = initial
        val px = (sizeDp * d).toInt()
        tv.layoutParams = LinearLayout.LayoutParams(px, px)
        if (url != null) {
            try { Media.avatarInto(tv, url, initial) } catch (e: Exception) { }
        }
        return tv
    }

    private fun addSeenRow(root: View, dialog: Dialog, m: Msg) {
        val hasReactions = m.reactions != null && m.reactions!!.length() > 0
        if ((!m.out && !hasReactions) || m.deleted || chatType == "saved") return
        val popBox = root.findViewById<LinearLayout>(R.id.pop_menu)
        val box = popBox ?: (root as? LinearLayout) ?: return
        val popStyle = popBox != null
        var at = 0
        if (!popStyle) {
            val firstRow = root.findViewById<View>(R.id.menu_reply)
            if (firstRow != null) {
                val idx = box.indexOfChild(firstRow)
                if (idx >= 0) at = idx
            }
        }
        val d = resources.displayMetrics.density
        val padH = if (popStyle) 16 else 18

        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding((padH * d).toInt(), 0, (padH * d).toInt(), 0)
        row.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            ((if (popStyle) 46 else 52) * d).toInt())
        val attr = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, attr, true)
        Ui.surface(row, attr.resourceId)

        val icon = ImageView(this)
        icon.layoutParams = LinearLayout.LayoutParams(
            ((if (popStyle) 20 else 22) * d).toInt(),
            ((if (popStyle) 20 else 22) * d).toInt())
        icon.setImageResource(if (hasReactions && !m.out) R.drawable.ic_heart else R.drawable.ic_check2)
        icon.setColorFilter(Ui.accent(this))
        icon.layoutParams = LinearLayout.LayoutParams(
            ((if (popStyle) 20 else 22) * d).toInt(),
            ((if (popStyle) 20 else 22) * d).toInt())
        icon.setImageResource(R.drawable.ic_check2)
        icon.setColorFilter(Ui.accent(this))

        val label = TextView(this)
        val lp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        label.layoutParams = lp
        label.textSize = 15.5f
        label.maxLines = 1
        label.setTextColor(ContextCompat.getColor(this, R.color.text))
        label.text = getString(R.string.seen_loading)

        val strip = LinearLayout(this)
        strip.orientation = LinearLayout.HORIZONTAL
        strip.gravity = Gravity.CENTER_VERTICAL
        strip.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)

        if (popStyle) {
            label.textAlignment = View.TEXT_ALIGNMENT_VIEW_START
            row.addView(label)
            row.addView(strip)
            (icon.layoutParams as LinearLayout.LayoutParams).marginStart = (10 * d).toInt()
            row.addView(icon)
        } else {
            lp.marginStart = (16 * d).toInt()
            row.addView(icon)
            row.addView(label)
            row.addView(strip)
        }

        val sep = View(this)
        val sepLp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, (0.7f * d).toInt()))
        if (popStyle) sepLp.marginStart = (16 * d).toInt()
        sep.layoutParams = sepLp
        sep.setBackgroundColor(ContextCompat.getColor(this, R.color.divider))

        box.addView(row, at)
        box.addView(sep, at + 1)

        row.alpha = 0f
        row.animate().alpha(1f).setStartDelay(60L).setDuration(220L).start()
        row.setOnClickListener { dialog.dismiss(); showSeenSheet(m) }

        val groupChat = chatType != "private" && chatType != "saved"
        lifecycleScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { Api.readers(chatId, m.seq) }
                val arr = r.optJSONArray("readers") ?: JSONArray()
                val total = r.optInt("total", 0)
                /* A public channel must not hand out the names of everyone who
                   read a post: the server withholds them and reports a plain
                   view count instead, which is all this row shows. */
                if (r.optBoolean("namesHidden", false)) {
                    label.text = getString(
                        R.string.seen_views, Presence.faNum(r.optInt("views", total).toString())
                    )
                    strip.removeAllViews()
                    strip.visibility = View.GONE
                    return@launch
                }
                if (groupChat) {
                    label.text =
                        if (arr.length() == 0) getString(R.string.seen_none)
                        else getString(R.string.seen_by) + "  " +
                            getString(R.string.seen_count, arr.length(), Math.max(total, arr.length()))
                    strip.removeAllViews()
                    var i = 0
                    while (i < arr.length() && i < 3) {
                        val u = arr.optJSONObject(i) ?: break
                        val av = seenAvatarView(jstr(u, "avatar"), u.optString("name", ""), 24)
                        val alp = av.layoutParams as LinearLayout.LayoutParams
                        if (i > 0) alp.marginStart = (-9 * d).toInt()
                        av.layoutParams = alp
                        av.alpha = 0f
                        av.scaleX = 0.6f
                        av.scaleY = 0.6f
                        strip.addView(av)
                        av.animate().alpha(1f).scaleX(1f).scaleY(1f)
                            .setStartDelay(90L + i * 55L).setDuration(260L)
                            .setInterpolator(android.view.animation.OvershootInterpolator(2.2f)).start()
                        i++
                    }
                } else {
                    val u = arr.optJSONObject(0)
                    val at = u?.optLong("at", 0L) ?: 0L
                    label.text =
                        if (u == null) getString(R.string.seen_none_pv)
                        else if (at > 0L) getString(R.string.seen_read_at, seenTime(at))
                        else getString(R.string.seen_by)
                    icon.setImageResource(if (u == null) R.drawable.ic_check else R.drawable.ic_check2)
                }
            } catch (e: Exception) {
                label.text = getString(if (groupChat) R.string.seen_none else R.string.seen_none_pv)
            }
        }
    }

    private fun showSeenSheet(m: Msg) {
        val d = resources.displayMetrics.density
        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.layoutDirection = View.LAYOUT_DIRECTION_LOCALE
        Ui.surface(root, R.drawable.sheet_bg)
        root.setPadding(0, (10 * d).toInt(), 0, (12 * d).toInt())

        val grab = View(this)
        val glp = LinearLayout.LayoutParams((40 * d).toInt(), (4 * d).toInt())
        glp.gravity = Gravity.CENTER_HORIZONTAL
        glp.bottomMargin = (10 * d).toInt()
        grab.layoutParams = glp
        val gb = android.graphics.drawable.GradientDrawable()
        gb.cornerRadius = 3 * d
        gb.setColor(ContextCompat.getColor(this, R.color.divider))
        grab.background = gb
        root.addView(grab)

        val head = TextView(this)
        head.text = getString(R.string.seen_title)
        head.textSize = 16f
        head.setTextColor(ContextCompat.getColor(this, R.color.text))
        head.setPadding((18 * d).toInt(), 0, (18 * d).toInt(), (8 * d).toInt())
        head.typeface = android.graphics.Typeface.DEFAULT_BOLD
        root.addView(head)

        val info = TextView(this)
        info.textSize = 12.5f
        info.setTextColor(ContextCompat.getColor(this, R.color.sub))
        info.setPadding((18 * d).toInt(), 0, (18 * d).toInt(), (8 * d).toInt())
        info.visibility = View.GONE
        root.addView(info)

        val scroll = android.widget.ScrollView(this)
        scroll.isVerticalScrollBarEnabled = false
        val list = LinearLayout(this)
        list.orientation = LinearLayout.VERTICAL
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        val loading = TextView(this)
        loading.text = getString(R.string.seen_loading)
        loading.textSize = 14f
        loading.gravity = Gravity.CENTER
        loading.setTextColor(ContextCompat.getColor(this, R.color.sub))
        loading.setPadding(0, (22 * d).toInt(), 0, (22 * d).toInt())
        list.addView(loading)

        dialog.setContentView(root)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }
        dialog.show()

        val groupChat = chatType != "private" && chatType != "saved"
        lifecycleScope.launch {
            val r = try { withContext(Dispatchers.IO) { Api.readers(chatId, m.seq) } } catch (e: Exception) { null }
            list.removeAllViews()
            if (r == null) {
                list.addView(seenEmpty(getString(R.string.seen_none)))
                return@launch
            }
            val arr = r.optJSONArray("readers") ?: JSONArray()
            if (r.optBoolean("namesHidden", false)) {
                /* Channel: the count is public, the names are nobody's business. */
                head.text = getString(
                    R.string.seen_views, Presence.faNum(r.optInt("views", 0).toString())
                )
                list.addView(seenEmpty(getString(R.string.seen_hidden_channel)))
                return@launch
            }
            val sentAt = if (r.optLong("sentAt", 0L) > 0L) r.optLong("sentAt", 0L) else m.at
            val editedAt = if (r.optLong("editedAt", 0L) > 0L) r.optLong("editedAt", 0L) else m.editedAt
            val bits = ArrayList<String>()
            if (sentAt > 0L) bits.add(getString(R.string.seen_sent_at, seenTime(sentAt)))
            if (editedAt > 0L) bits.add(getString(R.string.seen_edited_at, seenTime(editedAt)))
            if (bits.isNotEmpty()) {
                info.text = bits.joinToString("   ·   ")
                info.visibility = View.VISIBLE
            }
            if (arr.length() == 0) {
                list.addView(seenEmpty(getString(if (groupChat) R.string.seen_none else R.string.seen_none_pv)))
                return@launch
            }
            head.text = getString(R.string.seen_title) + "  ·  " +
                getString(R.string.seen_count, arr.length(),
                    Math.max(r.optInt("total", arr.length()), arr.length()))
            var i = 0
            while (i < arr.length()) {
                val u = arr.optJSONObject(i)
                if (u != null) {
                    val rowV = seenPersonRow(u, groupChat)
                    list.addView(rowV)
                    rowV.alpha = 0f
                    rowV.translationY = 10f * d
                    rowV.animate().alpha(1f).translationY(0f)
                        .setStartDelay(i * 32L).setDuration(230L).start()
                }
                i++
            }
            val maxH = (resources.displayMetrics.heightPixels * 0.55f).toInt()
            scroll.layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                Math.min(maxH, (arr.length() * 58 * d).toInt() + (8 * d).toInt()))
            scroll.requestLayout()
        }
    }

    private fun seenEmpty(text: String): View {
        val d = resources.displayMetrics.density
        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.gravity = Gravity.CENTER
        box.setPadding(0, (26 * d).toInt(), 0, (30 * d).toInt())
        val ic = ImageView(this)
        ic.layoutParams = LinearLayout.LayoutParams((34 * d).toInt(), (34 * d).toInt())
        ic.setImageResource(R.drawable.ic_clock)
        ic.setColorFilter(ContextCompat.getColor(this, R.color.sub))
        ic.alpha = 0.65f
        box.addView(ic)
        val tv = TextView(this)
        tv.text = text
        tv.textSize = 14.5f
        tv.gravity = Gravity.CENTER
        tv.setTextColor(ContextCompat.getColor(this, R.color.sub))
        tv.setPadding(0, (10 * d).toInt(), 0, 0)
        box.addView(tv)
        return box
    }

    private fun seenPersonRow(u: JSONObject, group: Boolean): View {
        val d = resources.displayMetrics.density
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding((18 * d).toInt(), (7 * d).toInt(), (18 * d).toInt(), (7 * d).toInt())
        row.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)

        val name = u.optString("name", "")
        row.addView(seenAvatarView(jstr(u, "avatar"), name, 38))

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        val clp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        clp.marginStart = (12 * d).toInt()
        clp.marginEnd = (10 * d).toInt()
        col.layoutParams = clp

        val topLine = LinearLayout(this)
        topLine.orientation = LinearLayout.HORIZONTAL
        topLine.gravity = Gravity.CENTER_VERTICAL
        val nameTv = TextView(this)
        nameTv.text = name
        nameTv.textSize = 15f
        nameTv.maxLines = 1
        nameTv.ellipsize = android.text.TextUtils.TruncateAt.END
        nameTv.setTextColor(ContextCompat.getColor(this, R.color.text))
        topLine.addView(nameTv)
        val tag = u.optString("title", "")
        val isAdm = u.optBoolean("admin", false)
        if (group && (tag.isNotBlank() && tag != "null" || isAdm)) {
            val txt = if (tag.isNotBlank() && tag != "null") tag else getString(R.string.admin_tag)
            topLine.addView(adminChip(txt))
        }
        col.addView(topLine)

        val at = u.optLong("at", 0L)
        val sub = TextView(this)
        sub.text = if (at > 0L) getString(R.string.seen_at, seenTime(at)) else ""
        sub.textSize = 12.5f
        sub.setTextColor(ContextCompat.getColor(this, R.color.sub))
        sub.visibility = if (at > 0L) View.VISIBLE else View.GONE
        col.addView(sub)
        row.addView(col)

        val react = u.optString("reaction", "")
        if (react.isNotBlank() && react != "null") {
            val rv = TextView(this)
            Emoji.applyInto(rv, react)
            rv.textSize = 19f
            rv.gravity = Gravity.CENTER
            rv.layoutParams = LinearLayout.LayoutParams((30 * d).toInt(), (30 * d).toInt())
            row.addView(rv)
            rv.scaleX = 0.4f
            rv.scaleY = 0.4f
            rv.animate().scaleX(1f).scaleY(1f).setStartDelay(140L).setDuration(300L)
                .setInterpolator(android.view.animation.OvershootInterpolator(3f)).start()
        }
        return row
    }

    private fun adminChip(text: String): TextView {
        val d = resources.displayMetrics.density
        val tv = TextView(this)
        tv.text = text
        tv.textSize = 10f
        tv.maxLines = 1
        tv.ellipsize = android.text.TextUtils.TruncateAt.END
        tv.maxWidth = (92 * d).toInt()
        tv.setPadding((6 * d).toInt(), (1.5f * d).toInt(), (6 * d).toInt(), (1.5f * d).toInt())
        tv.setTextColor(Ui.accent(this))
        val bg = android.graphics.drawable.GradientDrawable()
        bg.cornerRadius = 7 * d
        bg.setColor((Ui.accent(this) and 0x00FFFFFF) or 0x22000000)
        bg.setStroke(Math.max(1, (0.8f * d).toInt()), (Ui.accent(this) and 0x00FFFFFF) or 0x66000000)
        tv.background = bg
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
        lp.marginStart = (6 * d).toInt()
        tv.layoutParams = lp
        return tv
    }

    private fun openDiscussionSheet(m: Msg) {
        val d = resources.displayMetrics.density
        val dialog = Ui.Sheet(this)
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.layoutDirection = View.LAYOUT_DIRECTION_LOCALE
        Ui.surface(root, R.drawable.sheet_bg)
        root.setPadding(0, (10 * d).toInt(), 0, (10 * d).toInt())

        val grab = View(this)
        val glp = LinearLayout.LayoutParams((40 * d).toInt(), (4 * d).toInt())
        glp.gravity = Gravity.CENTER_HORIZONTAL
        glp.bottomMargin = (10 * d).toInt()
        grab.layoutParams = glp
        val gb = android.graphics.drawable.GradientDrawable()
        gb.cornerRadius = 3 * d
        gb.setColor(ContextCompat.getColor(this, R.color.divider))
        grab.background = gb
        root.addView(grab)

        // Header
        val headBox = LinearLayout(this)
        headBox.orientation = LinearLayout.HORIZONTAL
        headBox.gravity = Gravity.CENTER_VERTICAL
        headBox.setPadding((18 * d).toInt(), 0, (18 * d).toInt(), (8 * d).toInt())

        val titleTv = TextView(this)
        val isEn = Ui.locale(this).language == "en"
        titleTv.text = if (isEn) "Discussion & Comments" else "بحث و گفتگو"
        titleTv.textSize = 16f
        titleTv.setTypeface(null, android.graphics.Typeface.BOLD)
        titleTv.setTextColor(ContextCompat.getColor(this, R.color.text))
        headBox.addView(titleTv, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

        val closeBtn = ImageView(this)
        closeBtn.setImageResource(R.drawable.ic_close)
        closeBtn.setColorFilter(ContextCompat.getColor(this, R.color.sub))
        closeBtn.setPadding((6 * d).toInt(), (6 * d).toInt(), (6 * d).toInt(), (6 * d).toInt())
        val selBg = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, selBg, true)
        closeBtn.setBackgroundResource(selBg.resourceId)
        closeBtn.setOnClickListener { dialog.dismiss() }
        headBox.addView(closeBtn, LinearLayout.LayoutParams((32 * d).toInt(), (32 * d).toInt()))
        root.addView(headBox)

        // Pinned Channel Post Preview
        val pinBox = LinearLayout(this)
        pinBox.orientation = LinearLayout.HORIZONTAL
        pinBox.gravity = Gravity.CENTER_VERTICAL
        pinBox.setPadding((18 * d).toInt(), (6 * d).toInt(), (18 * d).toInt(), (8 * d).toInt())
        val pinBg = android.graphics.drawable.GradientDrawable()
        pinBg.cornerRadius = 10 * d
        pinBg.setColor((Ui.accent(this) and 0x00FFFFFF) or 0x14000000)
        pinBox.background = pinBg

        val pinLine = View(this)
        val plp = LinearLayout.LayoutParams((3 * d).toInt(), (32 * d).toInt())
        plp.marginEnd = (10 * d).toInt()
        pinLine.layoutParams = plp
        pinLine.background = ContextCompat.getDrawable(this, R.drawable.reply_line)
        pinBox.addView(pinLine)

        val pinTextCol = LinearLayout(this)
        pinTextCol.orientation = LinearLayout.VERTICAL
        val pinTitle = TextView(this)
        pinTitle.text = if (titleView.text.isNotBlank()) titleView.text else (if (isEn) "Channel Post" else "پست کانال")
        pinTitle.textSize = 12.5f
        pinTitle.setTypeface(null, android.graphics.Typeface.BOLD)
        pinTitle.setTextColor(Ui.accent(this))
        pinTextCol.addView(pinTitle)

        val pinText = TextView(this)
        val preview = if (m.text.isNotBlank()) m.text else if (m.mediaUrl != null) "[فایل]" else "پست کانال"
        Emoji.applyInto(pinText, preview)
        pinText.textSize = 13f
        pinText.maxLines = 1
        pinText.ellipsize = android.text.TextUtils.TruncateAt.END
        pinText.setTextColor(ContextCompat.getColor(this, R.color.text))
        pinTextCol.addView(pinText)
        pinBox.addView(pinTextCol, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(pinBox, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = (14 * d).toInt()
            marginStart = (14 * d).toInt()
        })

        // Scrollable list of comments
        val scroll = android.widget.ScrollView(this)
        scroll.isVerticalScrollBarEnabled = false
        val commentsBox = LinearLayout(this)
        commentsBox.orientation = LinearLayout.VERTICAL
        commentsBox.setPadding((14 * d).toInt(), (10 * d).toInt(), (14 * d).toInt(), (10 * d).toInt())
        scroll.addView(commentsBox)

        val maxH = (resources.displayMetrics.heightPixels * 0.45f).toInt()
        val scrollLp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply {
            height = maxH
        }
        root.addView(scroll, scrollLp)

        val emptyTv = TextView(this)
        emptyTv.text = if (isEn) "Loading comments..." else "در حال بارگذاری دیدگاه‌ها…"
        emptyTv.textSize = 14f
        emptyTv.gravity = Gravity.CENTER
        emptyTv.setTextColor(ContextCompat.getColor(this, R.color.sub))
        emptyTv.setPadding(0, (26 * d).toInt(), 0, (26 * d).toInt())
        commentsBox.addView(emptyTv)

        // Comment Input Composer
        val compRow = LinearLayout(this)
        compRow.orientation = LinearLayout.HORIZONTAL
        compRow.gravity = Gravity.CENTER_VERTICAL
        compRow.setPadding((12 * d).toInt(), (6 * d).toInt(), (12 * d).toInt(), (6 * d).toInt())
        compRow.background = ContextCompat.getDrawable(this, R.drawable.composer_bg)

        val compInput = EditText(this)
        compInput.hint = if (isEn) "Write a comment..." else "دیدگاه خود را بنویسید…"
        compInput.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        compInput.setTextColor(ContextCompat.getColor(this, R.color.text))
        compInput.textSize = 14f
        compInput.background = null
        compInput.maxLines = 3
        Emoji.attachTo(compInput)

        val sheetEmojiPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (220 * d).toInt())
            visibility = View.GONE
        }
        val sheetEmojiGrid = RecyclerView(this).apply {
            layoutManager = GridLayoutManager(this@ChatActivity, emojiSpans())
            setPadding((6 * d).toInt(), (8 * d).toInt(), (6 * d).toInt(), (10 * d).toInt())
            clipToPadding = false
            adapter = EmojiAdapter(Emoji.allEmoji().ifEmpty { emojiList }) { picked ->
                val curText = compInput.text?.toString() ?: ""
                val start = compInput.selectionStart.coerceIn(0, curText.length)
                val end = compInput.selectionEnd.coerceIn(0, curText.length)
                val s = if (start <= end) start else end
                val e = if (start <= end) end else start
                compInput.text?.replace(s, e, picked)
                Emoji.pushRecent(picked)
            }
        }
        sheetEmojiPanel.addView(sheetEmojiGrid, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT))

        val compEmojiBtn = ImageButton(this).apply {
            setImageResource(R.drawable.ic_emoji)
            setColorFilter(ContextCompat.getColor(this@ChatActivity, R.color.sub), PorterDuff.Mode.SRC_IN)
            background = null
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            setPadding((6 * d).toInt(), (6 * d).toInt(), (6 * d).toInt(), (6 * d).toInt())
            setOnClickListener {
                val imm = getSystemService(INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager
                if (sheetEmojiPanel.visibility == View.VISIBLE) {
                    sheetEmojiPanel.visibility = View.GONE
                    compInput.requestFocus()
                    imm?.showSoftInput(compInput, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
                } else {
                    imm?.hideSoftInputFromWindow(compInput.windowToken, 0)
                    sheetEmojiPanel.visibility = View.VISIBLE
                }
            }
        }
        compInput.setOnFocusChangeListener { _, hasFocus ->
            if (hasFocus) {
                sheetEmojiPanel.visibility = View.GONE
                scroll.postDelayed({ scroll.fullScroll(View.FOCUS_DOWN) }, 150)
            }
        }
        compInput.setOnClickListener {
            sheetEmojiPanel.visibility = View.GONE
            scroll.postDelayed({ scroll.fullScroll(View.FOCUS_DOWN) }, 150)
        }

        compRow.addView(compEmojiBtn, LinearLayout.LayoutParams((36 * d).toInt(), (36 * d).toInt()))
        compRow.addView(compInput, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
            marginStart = (8 * d).toInt()
            marginEnd = (8 * d).toInt()
        })

        val sendBtn = ImageButton(this).apply {
            val sendDrawable = ContextCompat.getDrawable(this@ChatActivity, R.drawable.ic_send)?.mutate()
            sendDrawable?.setTint(Color.WHITE)
            setImageDrawable(sendDrawable)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Ui.accent(this@ChatActivity))
            }
            setPadding((10 * d).toInt(), (10 * d).toInt(), (10 * d).toInt(), (10 * d).toInt())
        }
        compRow.addView(sendBtn, LinearLayout.LayoutParams((40 * d).toInt(), (40 * d).toInt()))
        root.addView(compRow, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply {
            marginEnd = (10 * d).toInt()
            marginStart = (10 * d).toInt()
            topMargin = (6 * d).toInt()
        })
        root.addView(sheetEmojiPanel)

        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime()).bottom
            val sysBar = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars()).bottom
            val bottomInset = Math.max(ime, sysBar)
            root.setPadding(0, (10 * d).toInt(), 0, bottomInset + (8 * d).toInt())
            if (ime > 0) {
                (scroll.layoutParams as? LinearLayout.LayoutParams)?.let { lp ->
                    lp.height = 0
                    lp.weight = 1f
                    scroll.layoutParams = lp
                }
                scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
            } else {
                (scroll.layoutParams as? LinearLayout.LayoutParams)?.let { lp ->
                    lp.height = maxH
                    lp.weight = 0f
                    scroll.layoutParams = lp
                }
            }
            insets
        }

        dialog.setContentView(root)
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            win.setGravity(Gravity.BOTTOM)
            win.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
        dialog.show()

        fun appendCommentView(authorName: String, textStr: String, atTime: Long, isOut: Boolean) {
            val cRow = LinearLayout(this)
            cRow.orientation = LinearLayout.VERTICAL
            val bubble = LinearLayout(this)
            bubble.orientation = LinearLayout.VERTICAL
            bubble.setPadding((12 * d).toInt(), (8 * d).toInt(), (12 * d).toInt(), (8 * d).toInt())
            Ui.surface(bubble, if (isOut) R.drawable.bubble_out else R.drawable.bubble_in)

            val aTv = TextView(this)
            aTv.text = authorName
            aTv.textSize = 12.5f
            aTv.setTypeface(null, android.graphics.Typeface.BOLD)
            aTv.setTextColor(if (isOut) ContextCompat.getColor(this, R.color.text_out) else Ui.accent(this))
            bubble.addView(aTv)

            val tTv = TextView(this)
            Emoji.applyInto(tTv, textStr)
            tTv.textSize = 14f
            tTv.setTextColor(ContextCompat.getColor(this, if (isOut) R.color.text_out else R.color.text_in))
            tTv.setPadding(0, (2 * d).toInt(), 0, 0)
            bubble.addView(tTv)

            val tmTv = TextView(this)
            tmTv.text = if (atTime > 0) timeFmt.format(Date(atTime)) else ""
            tmTv.textSize = 10.5f
            tmTv.gravity = Gravity.END
            tmTv.setTextColor(ContextCompat.getColor(this, if (isOut) R.color.time_out else R.color.time_in))
            bubble.addView(tmTv)

            val blp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            blp.gravity = if (isOut) Gravity.END else Gravity.START
            blp.topMargin = (4 * d).toInt()
            cRow.addView(bubble, blp)
            commentsBox.addView(cRow)
        }

        // Fetch comments
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) {
                    Api.call("comments?chatId=" + URLEncoder.encode(chatId, "UTF-8") + "&postSeq=" + m.seq, null, "GET")
                }
                commentsBox.removeAllViews()
                val cArr = res.optJSONArray("comments")
                if (cArr != null && cArr.length() > 0) {
                    for (ci in 0 until cArr.length()) {
                        val cObj = cArr.optJSONObject(ci) ?: continue
                        val cAuthor = cObj.optString("authorName").ifBlank { cObj.optString("author") }
                        val cText = cObj.optString("text")
                        val cAt = cObj.optLong("sentAt", 0L)
                        val cOut = cObj.optString("authorId") == Store.userId
                        appendCommentView(cAuthor, cText, cAt, cOut)
                    }
                    scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
                } else {
                    emptyTv.text = if (isEn) "No comments yet. Be the first to comment!" else "هنوز دیدگاهی ثبت نشده است. اولین نفری باشید که نظر می‌دهد!"
                    commentsBox.addView(emptyTv)
                }
            } catch (err: Exception) {
                emptyTv.text = err.message ?: "خطا در دریافت دیدگاه‌ها"
            }
        }

        sendBtn.setOnClickListener {
            val txt = compInput.text.toString().trim()
            if (txt.isBlank()) return@setOnClickListener
            compInput.setText("")
            val myName = Store.userName ?: "من"
            val now = System.currentTimeMillis()
            appendCommentView(myName, txt, now, true)
            scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }

            lifecycleScope.launch {
                try {
                    val pData = JSONObject().apply {
                        put("chatId", chatId)
                        put("postSeq", m.seq)
                        put("text", txt)
                    }
                    val postRes = withContext(Dispatchers.IO) {
                        Api.call("comments", pData, "POST")
                    }
                    val newCount = postRes.optInt("commentCount", m.commentCount + 1)
                    m.commentCount = newCount
                    adapter.notifyDataSetChanged()
                } catch (e: Exception) {
                    toast(e.message ?: "خطا در ارسال دیدگاه")
                }
            }
        }
    }

    // ---------- stickers and emoji ----------

    private val emojiList = listOf(
        "\ud83d\ude00",
        "\ud83d\ude03",
        "\ud83d\ude04",
        "\ud83d\ude01",
        "\ud83d\ude06",
        "\ud83d\ude05",
        "\ud83d\ude02",
        "\ud83d\ude42",
        "\ud83d\ude09",
        "\ud83d\ude0a",
        "\ud83d\ude0d",
        "\ud83d\ude18",
        "\ud83d\ude17",
        "\ud83d\ude1a",
        "\ud83d\ude0b",
        "\ud83d\ude1b",
        "\ud83d\ude1c",
        "\ud83e\udd2a",
        "\ud83e\udd28",
        "\ud83d\ude10",
        "\ud83d\ude11",
        "\ud83d\ude36",
        "\ud83d\ude0f",
        "\ud83d\ude12",
        "\ud83d\ude44",
        "\ud83d\ude2c",
        "\ud83e\udd25",
        "\ud83d\ude14",
        "\ud83d\ude2a",
        "\ud83d\ude34",
        "\ud83d\ude37",
        "\ud83e\udd12",
        "\ud83e\udd15",
        "\ud83e\udd22",
        "\ud83e\udd27",
        "\ud83e\udd75",
        "\ud83e\udd76",
        "\ud83e\udd74",
        "\ud83d\ude35",
        "\ud83e\udd2f",
        "\ud83e\udd20",
        "\ud83e\udd73",
        "\ud83d\ude0e",
        "\ud83e\udd13",
        "\ud83e\uddd0",
        "\ud83d\ude15",
        "\ud83d\ude1f",
        "\ud83d\ude41",
        "\ud83d\ude2e",
        "\ud83d\ude2f",
        "\ud83d\ude32",
        "\ud83d\ude33",
        "\ud83e\udd7a",
        "\ud83d\ude26",
        "\ud83d\ude27",
        "\ud83d\ude28",
        "\ud83d\ude30",
        "\ud83d\ude25",
        "\ud83d\ude22",
        "\ud83d\ude2d",
        "\ud83d\ude31",
        "\ud83d\ude16",
        "\ud83d\ude23",
        "\ud83d\ude1e",
        "\ud83d\ude13",
        "\ud83d\ude29",
        "\ud83d\ude2b",
        "\ud83d\ude24",
        "\ud83d\ude21",
        "\ud83d\ude20",
        "\ud83e\udd2c",
        "\ud83d\ude08",
        "\ud83d\udc7f",
        "\ud83d\udc80",
        "\ud83d\udca9",
        "\ud83e\udd21",
        "\ud83d\udc79",
        "\ud83d\udc7b",
        "\ud83d\udc7d",
        "\ud83e\udd16",
        "\ud83d\ude3a",
        "\ud83d\ude38",
        "\ud83d\ude39",
        "\ud83d\ude3b",
        "\ud83d\udc4d",
        "\ud83d\udc4e",
        "\ud83d\udc4c",
        "\u270c\ufe0f",
        "\ud83e\udd1e",
        "\ud83e\udd18",
        "\ud83d\udc4a",
        "\u270a",
        "\ud83d\udc4f",
        "\ud83d\ude4c",
        "\ud83d\udc50",
        "\ud83e\udd1d",
        "\ud83d\ude4f",
        "\u270d\ufe0f",
        "\ud83d\udcaa",
        "\ud83d\udc40",
        "\u2764\ufe0f",
        "\ud83e\udde1",
        "\ud83d\udc9b",
        "\ud83d\udc9a",
        "\ud83d\udc99",
        "\ud83d\udc9c",
        "\ud83d\udda4",
        "\ud83d\udc94",
        "\ud83d\udc95",
        "\ud83d\udc9e",
        "\ud83d\udd25",
        "\u2b50",
        "\ud83c\udf1f",
        "\u2728",
        "\ud83c\udf89",
        "\ud83c\udf8a",
        "\ud83c\udf81",
        "\ud83c\udf82",
        "\ud83c\udf39",
        "\ud83c\udf37",
        "\ud83c\udf3b",
        "\ud83c\udf40",
        "\u2600\ufe0f",
        "\ud83c\udf19",
        "\u2601\ufe0f",
        "\u2744\ufe0f",
        "\ud83c\udf55",
        "\ud83c\udf54",
        "\ud83c\udf5f",
        "\ud83c\udf2d",
        "\ud83c\udf69",
        "\u2615",
        "\ud83c\udf7a",
        "\ud83c\udf4e",
        "\ud83c\udf4c",
        "\ud83c\udf49",
        "\u26bd",
        "\ud83c\udfc0",
        "\ud83c\udfae",
        "\ud83c\udfb5",
        "\ud83c\udfa7",
        "\ud83d\udcf7",
        "\ud83d\udcf1",
        "\ud83d\udcbb",
        "\ud83d\ude97",
        "\u2708\ufe0f",
        "\ud83d\ude80",
        "\ud83c\udfe0",
        "\u23f0",
        "\u2705",
        "\u274c",
        "\u2757",
        "\u2753",
        "\ud83d\udcaf",
        "\ud83d\udd1e",
        "\ud83d\udeab"
    )

    data class StickerItem(val url: String, val emoji: String, val packId: String)

    data class StickerPack(
        val id: String,
        val title: String,
        val items: List<StickerItem>
    )

    // ---------- phase 7: inline emoji / sticker panel ----------

    private fun isPanelOpen(): Boolean = emojiPanel.visibility == View.VISIBLE

    override fun onRotate() {
        try {
            if (isPanelOpen()) {
                if (panelGrid.adapter is StickerAdapter) {
                    panelGrid.layoutManager = GridLayoutManager(this, stickerSpans())
                } else {
                    panelGrid.layoutManager = GridLayoutManager(this, emojiSpans())
                }
            }
            adapter.notifyDataSetChanged()
        } catch (e: Throwable) {
        }
    }

    /**
     * Opens the panel docked under the composer, the way Telegram does it, so
     * the conversation and the text being typed stay visible while picking.
     */
    private fun togglePanel(stickersTab: Boolean) {
        val wantStickers = stickersTab
        if (isPanelOpen()) {
            val showingStickers = panelGrid.adapter is StickerAdapter
            if (showingStickers == wantStickers) {
                hidePanel()
                return
            }
            if (wantStickers) showPanelStickers() else showPanelEmoji()
            return
        }

        val imm = getSystemService(android.content.Context.INPUT_METHOD_SERVICE)
            as android.view.inputmethod.InputMethodManager
        imm.hideSoftInputFromWindow(input.windowToken, 0)

        emojiPanel.visibility = View.VISIBLE
        if (App.animationsEnabled) {
            emojiPanel.alpha = 0f
            emojiPanel.translationY = 40f
            emojiPanel.animate().alpha(1f).translationY(0f).setDuration(170L).start()
        }
        if (wantStickers) showPanelStickers() else showPanelEmoji()
        loadPanelStickers()
        scrollToBottom()
    }

    private fun hidePanel() {
        if (!isPanelOpen()) return
        emojiPanel.visibility = View.GONE
        emojiPanel.alpha = 1f
        emojiPanel.translationY = 0f
    }

    private fun showPanelEmoji() {
        panelTabEmoji.setTextColor(Ui.accent(this))
        panelTabStickers.setTextColor(ContextCompat.getColor(this, R.color.sub))
        panelEmpty.visibility = View.GONE
        emojiSearchBox.visibility = View.VISIBLE
        panelGrid.layoutManager = GridLayoutManager(this, emojiSpans())
        setupEmojiGridSwipe()
        if (emojiSearchQuery.isNotEmpty()) {
            panelCats.visibility = View.GONE
            filterEmojiGrid(emojiSearchQuery)
        } else {
            panelCats.visibility = View.VISIBLE
            buildEmojiChips()
            showEmojiTab(emojiTab)
        }
    }

    private fun filterEmojiGrid(query: String) {
        val q = query.trim()
        val allCats = Emoji.categories()
        val results = EmojiSearch.search(q, allCats)
        panelEmpty.visibility = if (results.isEmpty()) View.VISIBLE else View.GONE
        if (results.isEmpty()) {
            panelEmpty.text = getString(R.string.search_no_match)
        }
        panelGrid.adapter = EmojiAdapter(results) { e ->
            val pos = input.selectionStart.coerceAtLeast(0)
            input.text.insert(pos, e)
            Emoji.pushRecent(e)
        }
    }

    private fun emojiSpans(): Int {
        val dp = resources.displayMetrics.widthPixels / resources.displayMetrics.density
        val cell = if (App.tier == App.TIER_LOW) 52f else 46f
        return (dp / cell).toInt().coerceIn(7, 16)
    }

    private fun stickerSpans(): Int {
        val dp = resources.displayMetrics.widthPixels / resources.displayMetrics.density
        return (dp / 92f).toInt().coerceIn(4, 9)
    }

    /** tab titles come from the very same EMOJI_CATS the web panel is built from */
    private fun emojiTabs(): List<Pair<String, List<String>>> {
        val out = ArrayList<Pair<String, List<String>>>()
        val rec = Emoji.recent()
        if (rec.isNotEmpty()) out.add(Pair(getString(R.string.emoji_recent), rec))
        val cats = Emoji.categories()
        if (cats.isEmpty()) {
            val all = Emoji.allEmoji()
            out.add(Pair(getString(R.string.emoji_title), if (all.isNotEmpty()) all else emojiList))
        } else {
            for (c in cats) out.add(Pair(emojiCatName(c), c.list))
        }
        return out
    }

    private fun emojiCatName(c: Emoji.Cat): String {
        val id = when (c.key) {
            "smileys" -> R.string.emoji_cat_smileys
            "animals" -> R.string.emoji_cat_animals
            "food" -> R.string.emoji_cat_food
            "activity" -> R.string.emoji_cat_activity
            "travel" -> R.string.emoji_cat_travel
            "objects" -> R.string.emoji_cat_objects
            "symbols" -> R.string.emoji_cat_symbols
            "flags" -> R.string.emoji_cat_flags
            else -> 0
        }
        if (id != 0) return getString(id)
        return if (c.fa.isNotBlank()) c.fa else c.key
    }

    private fun buildEmojiChips() {
        val tabs = emojiTabs()
        if (emojiTab >= tabs.size) emojiTab = 0
        panelCats.visibility = View.VISIBLE
        panelCatBox.removeAllViews()
        for (i in tabs.indices) {
            panelCatBox.addView(chip(tabs[i].first, i == emojiTab) { showEmojiTab(i) })
        }
    }

    private var emojiSwipeHooked = false
    private fun setupEmojiGridSwipe() {
        if (emojiSwipeHooked) return
        emojiSwipeHooked = true
        var startX = 0f
        var startY = 0f
        val touchSlop = android.view.ViewConfiguration.get(this).scaledTouchSlop * 2.5f

        panelGrid.setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    startX = ev.x
                    startY = ev.y
                    false
                }
                android.view.MotionEvent.ACTION_UP -> {
                    val dx = ev.x - startX
                    val dy = ev.y - startY
                    if (Math.abs(dx) > touchSlop && Math.abs(dx) > Math.abs(dy) * 1.5f && emojiSearchQuery.isEmpty()) {
                        val tabs = emojiTabs()
                        if (tabs.size > 1) {
                            val isRtl = Ui.locale(this).language == "fa"
                            val next = if (dx < 0) {
                                if (isRtl) (emojiTab - 1).coerceAtLeast(0) else (emojiTab + 1).coerceAtMost(tabs.size - 1)
                            } else {
                                if (isRtl) (emojiTab + 1).coerceAtMost(tabs.size - 1) else (emojiTab - 1).coerceAtLeast(0)
                            }
                            if (next != emojiTab) {
                                panelGrid.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                                showEmojiTab(next)
                                return@setOnTouchListener true
                            }
                        }
                    }
                    false
                }
                else -> false
            }
        }
    }

    private fun showEmojiTab(index: Int) {
        val tabs = emojiTabs()
        if (tabs.isEmpty()) return
        emojiTab = if (index in tabs.indices) index else 0
        paintChips(emojiTab)
        panelEmpty.visibility = View.GONE
        panelGrid.adapter = EmojiAdapter(tabs[emojiTab].second) { e ->
            val pos = input.selectionStart.coerceAtLeast(0)
            input.text.insert(pos, e)
            Emoji.pushRecent(e)
        }
    }

    /** one chip factory for both emoji categories and sticker packs */
    private fun chip(label: String, selected: Boolean, onClick: () -> Unit): TextView {
        val dens = resources.displayMetrics.density
        val tv = TextView(this)
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.marginEnd = (4 * dens).toInt()
        tv.layoutParams = lp
        tv.text = label
        tv.textSize = 12.5f
        tv.setPadding((11 * dens).toInt(), (5 * dens).toInt(), (11 * dens).toInt(), (5 * dens).toInt())
        tv.maxLines = 1
        Ui.surface(tv,
            if (selected) R.drawable.search_bg else 0
        )
        tv.setTextColor(
            (if (selected) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub))
        )
        tv.setOnClickListener { onClick() }
        return tv
    }

    private fun paintChips(selectedIndex: Int) {
        for (i in 0 until panelCatBox.childCount) {
            val v = panelCatBox.getChildAt(i)
            if (v !is TextView) continue
            val on = i == selectedIndex
            Ui.surface(v, if (on) R.drawable.search_bg else 0)
            v.setTextColor((if (on) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub)))
        }
    }

    private fun showPanelStickers() {
        panelTabStickers.setTextColor(Ui.accent(this))
        panelTabEmoji.setTextColor(ContextCompat.getColor(this, R.color.sub))
        emojiSearchBox.visibility = View.GONE
        panelCats.visibility = View.VISIBLE
        panelGrid.layoutManager = GridLayoutManager(this, stickerSpans())
        buildStickerChips()
        showStickerTab(stickerTab)
        loadPanelStickers()
    }

    private fun stickerTabs(): List<Pair<String, List<StickerItem>>> {
        val out = ArrayList<Pair<String, List<StickerItem>>>()
        if (panelRecent.isNotEmpty()) out.add(Pair(getString(R.string.sticker_tab_recent), ArrayList(panelRecent)))
        for (pk in panelPacks) if (pk.items.isNotEmpty()) out.add(Pair(pk.title, pk.items))
        return out
    }

    private fun buildStickerChips() {
        val tabs = stickerTabs()
        if (stickerTab >= tabs.size) stickerTab = 0
        panelCats.visibility = if (tabs.size > 1) View.VISIBLE else View.GONE
        panelCatBox.removeAllViews()
        for (i in tabs.indices) {
            panelCatBox.addView(chip(tabs[i].first, i == stickerTab) { showStickerTab(i) })
        }
    }

    private fun showStickerTab(index: Int) {
        val tabs = stickerTabs()
        stickerTab = if (index in tabs.indices) index else 0
        paintChips(stickerTab)
        panelStickers.clear()
        if (tabs.isNotEmpty()) panelStickers.addAll(tabs[stickerTab].second)
        panelGrid.adapter = StickerAdapter(panelStickers) { st ->
            hidePanel()
            sendSticker(st)
        }
        panelEmpty.visibility = if (panelStickers.isEmpty()) View.VISIBLE else View.GONE
    }

    /**
     * Reads exactly what the web sticker panel reads: GET /api/stickers ->
     * { packs, installed, recent }. Packs keep their server order so the tab
     * order is identical on both clients.
     */
    private fun loadPanelStickers(force: Boolean = false) {
        if (panelStickersLoaded && !force) return
        panelStickersLoaded = true
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.stickers() }
                panelRecent.clear()
                val recent = res.optJSONArray("recent")
                val seenRecent = HashSet<String>()
                if (recent != null) for (i in 0 until recent.length()) {
                    val o = recent.optJSONObject(i) ?: continue
                    val u = o.optString("url", "")
                    if (u.isBlank() || !seenRecent.add(u)) continue
                    panelRecent.add(StickerItem(u, o.optString("emoji", ""), o.optString("packId", "")))
                }
                panelPacks.clear()
                val packs = res.optJSONArray("packs")
                if (packs != null) for (i in 0 until packs.length()) {
                    val pk = packs.optJSONObject(i) ?: continue
                    val pid = pk.optString("id", "")
                    val title = pk.optString("title", getString(R.string.stickers_title))
                    val items = ArrayList<StickerItem>()
                    val arr = pk.optJSONArray("items")
                    if (arr != null) for (j in 0 until arr.length()) {
                        val it = arr.optJSONObject(j)
                        val u = it?.optString("url", "") ?: arr.optString(j, "")
                        if (u.isBlank()) continue
                        items.add(StickerItem(u, it?.optString("emoji", "") ?: "", pid))
                    }
                    panelPacks.add(StickerPack(pid, title, items))
                }
                if (isPanelOpen() && panelGrid.adapter is StickerAdapter) {
                    buildStickerChips()
                    showStickerTab(stickerTab)
                }
            } catch (e: Exception) {
                panelStickersLoaded = false
            }
        }
    }

    private fun sendSticker(st: StickerItem) {
        val replySeq = replyToSeq
        clearComposerState()
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    Api.sendSticker(chatId, st.url, st.emoji, st.packId, if (replySeq > 0) replySeq else null)
                }
                withContext(Dispatchers.IO) {
                    try {
                        Api.stickerRecent(st.url, st.emoji, st.packId)
                    } catch (e: Exception) {
                    }
                }
                panelRecent.removeAll { it.url == st.url }
                panelRecent.add(0, st)
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    inner class EmojiAdapter(
        private val items: List<String>,
        private val onPick: (String) -> Unit
    ) : RecyclerView.Adapter<EmojiAdapter.EVH>() {

        inner class EVH(v: View) : RecyclerView.ViewHolder(v) {
            val cell: TextView = v.findViewById(R.id.emoji_cell)
            val img: ImageView = v.findViewById(R.id.emoji_img)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): EVH =
            EVH(LayoutInflater.from(parent.context).inflate(R.layout.item_emoji, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(holder: EVH, position: Int) {
            val e = items[position]
            val px = (30 * holder.itemView.resources.displayMetrics.density).toInt()
            Emoji.intoCell(holder.img, holder.cell, e, px)
            holder.itemView.setOnClickListener { onPick(e) }
            holder.itemView.setOnLongClickListener { v ->
                v.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                val item = ClipData.Item(e)
                val dragData = ClipData(e, arrayOf(ClipDescription.MIMETYPE_TEXT_PLAIN), item)
                val shadow = View.DragShadowBuilder(v)
                if (android.os.Build.VERSION.SDK_INT >= 24) v.startDragAndDrop(dragData, shadow, e, 0)
                else @Suppress("DEPRECATION") v.startDrag(dragData, shadow, e, 0)
                true
            }
        }
    }

    inner class StickerAdapter(
        private val items: List<StickerItem>,
        private val onPick: (StickerItem) -> Unit
    ) : RecyclerView.Adapter<StickerAdapter.SVH>() {

        inner class SVH(v: View) : RecyclerView.ViewHolder(v) {
            val image: ImageView = v.findViewById(R.id.sticker_image)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): SVH =
            SVH(LayoutInflater.from(parent.context).inflate(R.layout.item_sticker, parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(holder: SVH, position: Int) {
            val st = items[position]
            Media.into(holder.image, st.url, 240, true)
            holder.itemView.setOnClickListener { onPick(st) }
        }
    }

    // ---------- phase 5: polls and quiz ----------

    private fun showPollComposer() {
        val pair = bottomDialog(R.layout.sheet_poll)
        Ui.reglass(pair.second)
        val dialog = pair.first
        val view = pair.second

        val head = view.findViewById<TextView>(R.id.poll_head)
        val qField = view.findViewById<EditText>(R.id.poll_q)
        val anon = view.findViewById<CheckBox>(R.id.poll_anon)
        val multi = view.findViewById<CheckBox>(R.id.poll_multi)
        val quiz = view.findViewById<CheckBox>(R.id.poll_quiz)
        val quizHint = view.findViewById<TextView>(R.id.poll_quiz_hint)
        val expl = view.findViewById<EditText>(R.id.poll_expl)

        val optIds = intArrayOf(
            R.id.opt_0, R.id.opt_1, R.id.opt_2, R.id.opt_3, R.id.opt_4,
            R.id.opt_5, R.id.opt_6, R.id.opt_7, R.id.opt_8, R.id.opt_9
        )
        val rowIds = intArrayOf(
            R.id.opt_row_0, R.id.opt_row_1, R.id.opt_row_2, R.id.opt_row_3, R.id.opt_row_4,
            R.id.opt_row_5, R.id.opt_row_6, R.id.opt_row_7, R.id.opt_row_8, R.id.opt_row_9
        )
        val markIds = intArrayOf(
            R.id.opt_mark_0, R.id.opt_mark_1, R.id.opt_mark_2, R.id.opt_mark_3, R.id.opt_mark_4,
            R.id.opt_mark_5, R.id.opt_mark_6, R.id.opt_mark_7, R.id.opt_mark_8, R.id.opt_mark_9
        )

        var visibleCount = 3
        var answerIndex = -1

        fun paintMarks() {
            for (i in markIds.indices) {
                val mark = view.findViewById<ImageView>(markIds[i])
                mark.visibility = if (quiz.isChecked) View.VISIBLE else View.GONE
                mark.alpha = if (i == answerIndex) 1f else 0.3f
            }
            quizHint.visibility = if (quiz.isChecked) View.VISIBLE else View.GONE
            expl.visibility = if (quiz.isChecked) View.VISIBLE else View.GONE
            head.setText(if (quiz.isChecked) R.string.quiz_title else R.string.poll_title)
            if (quiz.isChecked && multi.isChecked) multi.isChecked = false
        }

        for (i in rowIds.indices) {
            val idx = i
            view.findViewById<View>(rowIds[i]).setOnClickListener {
                if (quiz.isChecked) {
                    answerIndex = idx
                    paintMarks()
                }
            }
            view.findViewById<ImageView>(markIds[i]).setOnClickListener {
                if (quiz.isChecked) {
                    answerIndex = idx
                    paintMarks()
                }
            }
        }

        quiz.setOnCheckedChangeListener { _, _ -> paintMarks() }
        paintMarks()

        view.findViewById<View>(R.id.poll_add).setOnClickListener {
            if (visibleCount >= rowIds.size) return@setOnClickListener
            view.findViewById<View>(rowIds[visibleCount]).visibility = View.VISIBLE
            visibleCount++
        }

        view.findViewById<View>(R.id.poll_cancel).setOnClickListener { dialog.dismiss() }

        view.findViewById<View>(R.id.poll_send).setOnClickListener {
            val question = qField.text.toString().trim()
            val options = ArrayList<String>()
            for (i in 0 until visibleCount) {
                val t = view.findViewById<EditText>(optIds[i]).text.toString().trim()
                if (t.isNotEmpty()) options.add(t)
            }
            if (question.isBlank() || options.size < 2) {
                toast(getString(R.string.poll_need_more))
                return@setOnClickListener
            }
            val isQuiz = quiz.isChecked
            if (isQuiz && (answerIndex < 0 || answerIndex >= options.size)) {
                toast(getString(R.string.poll_quiz_hint))
                return@setOnClickListener
            }
            val replySeq = replyToSeq
            dialog.dismiss()
            clearComposerState()
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        Api.sendPoll(
                            chatId = chatId,
                            question = question,
                            options = options,
                            multiple = multi.isChecked,
                            quizAnswer = if (isQuiz) answerIndex else null,
                            explanation = if (isQuiz) expl.text.toString().trim() else null,
                            anonymous = anon.isChecked,
                            replyTo = if (replySeq > 0) replySeq else null
                        )
                    }
                } catch (e: Api.ApiError) {
                    toast(e.message)
                } catch (e: Exception) {
                    toast(e.message)
                }
            }
        }

        dialog.show()
    }

    private fun sendVote(seq: Int, choices: List<Int>) {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.pollVote(chatId, seq, choices) }
                val i = indexOfSeq(seq)
                if (i >= 0) {
                    messages[i].poll = res.optJSONObject("poll")
                    adapter.notifyItemChanged(i)
                }
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    private fun closePoll(seq: Int) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.pollClose(chatId, seq) }
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            }
        }
    }

    // ---------- phase 5: voice recording ----------

    private fun hasMicPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private val MIC_HOLD_MS = 260L
    private var micDownAt = 0L
    private var micTapCandidate = false
    private var micHoldRunnable: Runnable = Runnable {}

    private var recLocked = false
    private var micDownY = 0f
    private val LOCK_DY = 56f

    private var replyArmed = false
    private val replyIconPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)

    /** Telegram-style swipe-to-reply: a reply glyph springs in, then the row snaps back. */
    private fun attachReplySwipe() {
        val cb = object : androidx.recyclerview.widget.ItemTouchHelper.SimpleCallback(
            0,
            androidx.recyclerview.widget.ItemTouchHelper.LEFT
        ) {
            override fun onMove(
                rv: RecyclerView,
                vh: RecyclerView.ViewHolder,
                target: RecyclerView.ViewHolder
            ): Boolean = false

            override fun getSwipeThreshold(vh: RecyclerView.ViewHolder): Float = 10f

            override fun getSwipeEscapeVelocity(defaultValue: Float): Float = Float.MAX_VALUE

            override fun onChildDraw(
                c: android.graphics.Canvas,
                rv: RecyclerView,
                vh: RecyclerView.ViewHolder,
                dX: Float,
                dY: Float,
                actionState: Int,
                isCurrentlyActive: Boolean
            ) {
                if (actionState != androidx.recyclerview.widget.ItemTouchHelper.ACTION_STATE_SWIPE) {
                    super.onChildDraw(c, rv, vh, dX, dY, actionState, isCurrentlyActive)
                    return
                }
                val item = vh.itemView
                val d = resources.displayMetrics.density
                val trigger = 62f * d
                val abs = Math.abs(dX)
                val damped = if (abs <= trigger) abs else trigger + (abs - trigger) * 0.22f
                val tx = (if (dX < 0f) -1f else 1f) * Math.min(damped, trigger + 22f * d)
                val raw = Math.min(1.15f, abs / trigger)
                val cy = (item.top + item.bottom) / 2f
                val cx = if (tx > 0f) item.left + Math.max(26f * d, abs / 2f)
                else item.right - Math.max(26f * d, abs / 2f)
                val spring = if (raw >= 1f) 1f + (raw - 1f) * 0.5f else 0.35f + 0.65f * raw
                val r = 17f * d * spring
                replyIconPaint.color = ContextCompat.getColor(this@ChatActivity, R.color.panel2)
                replyIconPaint.alpha = (235 * Math.min(1f, raw * 1.4f)).toInt()
                c.drawCircle(cx, cy, r, replyIconPaint)
                val glyph = ContextCompat.getDrawable(this@ChatActivity, R.drawable.ic_reply)
                if (glyph != null) {
                    glyph.mutate()
                    glyph.setColorFilter(
                        (if (raw >= 1f) Ui.accent(this@ChatActivity) else ContextCompat.getColor(this@ChatActivity, R.color.sub)),
                        android.graphics.PorterDuff.Mode.SRC_IN
                    )
                    val h = 10f * d * spring
                    glyph.setBounds(
                        (cx - h).toInt(), (cy - h).toInt(), (cx + h).toInt(), (cy + h).toInt()
                    )
                    glyph.alpha = (255 * Math.min(1f, raw * 1.5f)).toInt()
                    glyph.draw(c)
                }
                if (raw >= 1f && !replyArmed && isCurrentlyActive) {
                    replyArmed = true
                    val pos = vh.bindingAdapterPosition
                    if (pos >= 0 && pos < messages.size) {
                        item.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                        startReply(messages[pos])
                    }
                }
                if (abs < 4f * d) replyArmed = false
                super.onChildDraw(c, rv, vh, tx, dY, actionState, isCurrentlyActive)
            }

            override fun clearView(rv: RecyclerView, vh: RecyclerView.ViewHolder) {
                super.clearView(rv, vh)
                replyArmed = false
                vh.itemView.animate().cancel()
                vh.itemView.translationX = 0f
                vh.itemView.translationY = 0f
            }

            override fun onSwiped(vh: RecyclerView.ViewHolder, direction: Int) {
                vh.itemView.animate().cancel()
                vh.itemView.translationX = 0f
                val pos = vh.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION && pos < messages.size) {
                    adapter.notifyItemChanged(pos)
                }
            }
        }
        androidx.recyclerview.widget.ItemTouchHelper(cb).attachToRecyclerView(list)
    }

    /** turns @username / t.me links inside a message blue and clickable */
    private fun linkifyIds(tv: TextView) {
        val raw = tv.text ?: return
        val sp = android.text.SpannableString(raw)
        val re = java.util.regex.Pattern.compile("@([A-Za-z0-9_]{3,32})")
        val mm = re.matcher(sp)
        var found = false
        while (mm.find()) {
            val uname = mm.group(1) ?: continue
            found = true
            sp.setSpan(object : android.text.style.ClickableSpan() {
                override fun onClick(widget: View) { openByUsername(uname) }
                override fun updateDrawState(ds: android.text.TextPaint) {
                    // pick a link colour that survives on top of the bubble colour
                    val base = tv.currentTextColor
                    val lum = 0.299f * android.graphics.Color.red(base) +
                        0.587f * android.graphics.Color.green(base) +
                        0.114f * android.graphics.Color.blue(base)
                    val light = lum > 140f
                    ds.color = Accent.col(
                        this@ChatActivity,
                        if (light) R.color.white else R.color.accent2
                    )
                    ds.isUnderlineText = true
                    ds.isFakeBoldText = true
                }
            }, mm.start(), mm.end(), android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        if (found) {
            tv.text = sp
            tv.movementMethod = android.text.method.LinkMovementMethod.getInstance()
            tv.highlightColor = 0
        }
    }

    private fun openByUsername(uname: String) {
        val cached = Cache.loadChats(this@ChatActivity)
        if (cached != null) {
            for (i in 0 until cached.length()) {
                val c = cached.optJSONObject(i) ?: continue
                val u = c.optJSONObject("peer")?.optString("username", "") ?: c.optString("username", "")
                if (u.equals(uname, true)) {
                    val cid = c.optString("id")
                    if (cid.isNotBlank()) {
                        val i = Intent(this@ChatActivity, ChatActivity::class.java)
                        i.putExtra("chatId", cid)
                        i.putExtra("title", c.optString("title", uname))
                        startActivity(i)
                        overridePendingTransition(R.anim.push_in, R.anim.push_out)
                        return
                    }
                }
            }
        }

        var job: kotlinx.coroutines.Job? = null
        val hudHandler = android.os.Handler(android.os.Looper.getMainLooper())
        val showHudRunnable = Runnable {
            if (!isFinishing && !isDestroyed) {
                LoadingHud.show(this@ChatActivity, getString(R.string.loading)) {
                    job?.cancel()
                }
            }
        }
        hudHandler.postDelayed(showHudRunnable, 280L)

        job = lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.search(uname) }
                val users = res.optJSONArray("users")
                val chats = res.optJSONArray("chats")
                var hit: JSONObject? = null
                if (users != null) {
                    for (i in 0 until users.length()) {
                        val u = users.optJSONObject(i) ?: continue
                        if (u.optString("username", "").equals(uname, true)) { hit = u; break }
                    }
                }
                if (hit != null) {
                    val d = withContext(Dispatchers.IO) { Api.privateChat(hit.optString("id")) }
                    val i = Intent(this@ChatActivity, ChatActivity::class.java)
                    i.putExtra("chatId", d.optString("id"))
                    i.putExtra("title", d.optString("title", hit.optString("name", uname)))
                    startActivity(i)
                    overridePendingTransition(R.anim.push_in, R.anim.push_out)
                    return@launch
                }
                if (chats != null) {
                    for (i2 in 0 until chats.length()) {
                        val c = chats.optJSONObject(i2) ?: continue
                        if (c.optString("username", "").equals(uname, true)) {
                            val i = Intent(this@ChatActivity, ChatActivity::class.java)
                            i.putExtra("chatId", c.optString("id"))
                            i.putExtra("title", c.optString("title", uname))
                            startActivity(i)
                            overridePendingTransition(R.anim.push_in, R.anim.push_out)
                            return@launch
                        }
                    }
                }
                val joined = withContext(Dispatchers.IO) { Api.joinByKey(uname) }
                val cid = joined.optString("id")
                if (cid.isNotBlank()) {
                    val i = Intent(this@ChatActivity, ChatActivity::class.java)
                    i.putExtra("chatId", cid)
                    i.putExtra("title", joined.optString("title", uname))
                    startActivity(i)
                    overridePendingTransition(R.anim.push_in, R.anim.push_out)
                    return@launch
                }
                toast(getString(R.string.no_result))
            } catch (e: Exception) {
                if (e !is kotlinx.coroutines.CancellationException) {
                    toast(e.message)
                }
            } finally {
                hudHandler.removeCallbacks(showHudRunnable)
                LoadingHud.dismiss()
            }
        }
    }

    /** perfect circle clip for round video messages */
    private val ovalOutline = object : android.view.ViewOutlineProvider() {
        override fun getOutline(v: View, outline: android.graphics.Outline) {
            outline.setOval(0, 0, v.width, v.height)
        }
    }

    private val roundOutline = object : android.view.ViewOutlineProvider() {
        override fun getOutline(v: View, outline: android.graphics.Outline) {
            val r = 16f * v.resources.displayMetrics.density
            outline.setRoundRect(0, 0, v.width, v.height, r)
        }
    }

    /** native circular playback, exactly like a Telegram round video message */

    private val vnPlayers = LinkedHashMap<View, android.media.MediaPlayer>()
    private val vnViews = HashMap<View, View>()

    private fun vnDetach(box: View) {
        val p = vnPlayers.remove(box)
        if (p != null) {
            try {
                p.stop()
            } catch (e: Exception) {
            }
            try {
                p.release()
            } catch (e: Exception) {
            }
        }
        val t = vnViews.remove(box)
        if (t != null) (t.parent as? ViewGroup)?.removeView(t)
    }

    private fun vnReleaseAll() {
        val keys = ArrayList(vnPlayers.keys)
        for (k in keys) vnDetach(k)
    }


    private fun mediaFrame(m: Msg, dens: Float): IntArray {
        val maxW = (240 * dens).toInt()
        val maxH = (320 * dens).toInt()
        val w = m.mediaW
        val h = m.mediaH
        if (w <= 0 || h <= 0) return intArrayOf(maxW, (180 * dens).toInt())
        var fw = maxW
        var fh = (maxW.toFloat() * h / w).toInt()
        if (fh > maxH) {
            fh = maxH
            fw = (maxH.toFloat() * w / h).toInt()
            if (fw > maxW) fw = maxW
        }
        val minSide = (90 * dens).toInt()
        return intArrayOf(if (fw < minSide) minSide else fw, if (fh < minSide) minSide else fh)
    }

    private val gifPlayers = LinkedHashMap<View, android.media.MediaPlayer>()
    private val gifViews = HashMap<View, View>()

    private fun gifDetach(box: View) {
        val p = gifPlayers.remove(box)
        if (p != null) {
            try { p.stop() } catch (e: Exception) { }
            try { p.release() } catch (e: Exception) { }
        }
        val t = gifViews.remove(box)
        if (t != null) (t.parent as? ViewGroup)?.removeView(t)
    }

    private fun gifReleaseAll() {
        val keys = ArrayList(gifPlayers.keys)
        for (k in keys) gifDetach(k)
    }

    private fun gifAttach(box: View, cover: ImageView, path: String) {
        val holderBox = box as? ViewGroup ?: return
        gifDetach(box)
        if (gifPlayers.size >= 4) {
            val oldest = gifPlayers.keys.firstOrNull()
            if (oldest != null) gifDetach(oldest)
        }
        val tex = android.view.TextureView(this)
        tex.layoutParams = android.widget.FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        )
        holderBox.addView(tex, 1)
        gifViews[box] = tex
        tex.surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                try {
                    val mp = android.media.MediaPlayer()
                    mp.setSurface(android.view.Surface(st))
                    mp.setDataSource(path)
                    mp.isLooping = true
                    mp.setVolume(0f, 0f)
                    mp.setOnPreparedListener { pl ->
                        try { pl.start() } catch (e: Exception) { }
                        cover.animate().alpha(0f).setDuration(160L).start()
                    }
                    mp.setOnErrorListener { _, _, _ ->
                        cover.alpha = 1f
                        true
                    }
                    mp.prepareAsync()
                    gifPlayers[box] = mp
                } catch (e: Exception) {
                }
            }

            override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) {}

            override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean {
                val p = gifPlayers.remove(box)
                try { p?.release() } catch (e: Exception) { }
                return true
            }

            override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) {}
        }
    }

    private fun bindGif(holder: MsgAdapter.VH, url: String, px: Int, force: Boolean) {
        if (!Media.isVideoGif(url)) {
            gifDetach(holder.mediaBox)
            Media.gifInto(holder.mediaImage, url, px, force)
            return
        }
        Media.frameInto(holder.mediaImage, url, px, force)
        val path = Media.pathIfCached(this, url)
        if (path != null) {
            gifAttach(holder.mediaBox, holder.mediaImage, path)
            return
        }
        gifDetach(holder.mediaBox)
        val stamp = Media.frameKey(url, px)
        Media.warm(this, url) {
            if (holder.mediaImage.tag != stamp) return@warm
            val ready = Media.pathIfCached(this, url) ?: return@warm
            Media.frameInto(holder.mediaImage, url, px, true)
            gifAttach(holder.mediaBox, holder.mediaImage, ready)
        }
    }

    private fun vnAttach(box: View, image: ImageView, path: String, side: Int) {
        val holderBox = box as? ViewGroup ?: return
        vnDetach(box)
        if (vnPlayers.size >= 4) {
            val oldest = vnPlayers.keys.firstOrNull()
            if (oldest != null) vnDetach(oldest)
        }
        val tex = android.view.TextureView(this)
        val lp = android.widget.FrameLayout.LayoutParams(side, side)
        lp.gravity = android.view.Gravity.CENTER
        tex.layoutParams = lp
        tex.outlineProvider = ovalOutline
        tex.clipToOutline = true
        holderBox.addView(tex)
        vnViews[box] = tex
        tex.surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                try {
                    val mp = android.media.MediaPlayer()
                    mp.setSurface(android.view.Surface(st))
                    mp.setDataSource(path)
                    mp.isLooping = true
                    mp.setVolume(0f, 0f)
                    mp.setOnPreparedListener { pl ->
                        try {
                            pl.start()
                        } catch (e: Exception) {
                        }
                        image.animate().alpha(0f).setDuration(200L).start()
                    }
                    mp.setOnErrorListener { _, _, _ ->
                        image.alpha = 1f
                        true
                    }
                    mp.prepareAsync()
                    vnPlayers[box] = mp
                } catch (e: Exception) {
                }
            }

            override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) {}

            override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean {
                val p = vnPlayers.remove(box)
                try {
                    p?.release()
                } catch (e: Exception) {
                }
                return true
            }

            override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) {}
        }
    }

    private fun vnTap(box: View, m: Msg) {
        val p = vnPlayers[box]
        if (p == null) {
            playVideoNote(m)
            return
        }
        try {
            if (p.isPlaying) {
                p.pause()
            } else {
                p.setVolume(1f, 1f)
                p.start()
            }
        } catch (e: Exception) {
        }
        Ui.pop(box)
    }

    private fun openPeer(userId: String, name: String) {
        if(userId.isNotBlank())ShareUi14024.contact(this,JSONObject().put("id",userId).put("name",name))
    }

    private fun playVideoNote(m: ChatActivity.Msg) {
        val url = m.mediaUrl ?: return
        val full = Api.abs(url) ?: return
        val dlg = android.app.Dialog(this, R.style.ViewerTheme)
        dlg.setContentView(R.layout.dialog_videonote)
        val view = dlg.findViewById<android.view.TextureView>(R.id.vn_view)
        view.clipToOutline = true
        view.outlineProvider = ovalOutline
        var player: android.media.MediaPlayer? = null
        view.surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(st: android.graphics.SurfaceTexture, w: Int, h: Int) {
                try {
                    val p = android.media.MediaPlayer()
                    player = p
                    p.setDataSource(this@ChatActivity, android.net.Uri.parse(full))
                    p.setSurface(android.view.Surface(st))
                    p.isLooping = true
                    p.setOnPreparedListener { it.start() }
                    p.setOnErrorListener { bad, what, _ ->
                        if (what != -38) Ui.hint(this@ChatActivity, getString(R.string.media_load_failed))
                        bad.reset()
                        true
                    }
                    p.prepareAsync()
                } catch (e: Exception) {
                    toast(getString(R.string.media_load_failed))
                }
            }

            override fun onSurfaceTextureSizeChanged(st: android.graphics.SurfaceTexture, w: Int, h: Int) { }

            override fun onSurfaceTextureDestroyed(st: android.graphics.SurfaceTexture): Boolean {
                try { player?.release() } catch (e: Exception) { }
                player = null
                return true
            }

            override fun onSurfaceTextureUpdated(st: android.graphics.SurfaceTexture) { }
        }
        dlg.setOnDismissListener {
            try { player?.release() } catch (e: Exception) { }
            player = null
        }
        dlg.findViewById<View>(R.id.vn_wrap).setOnClickListener { dlg.dismiss() }
        dlg.show()
        if (App.animationsEnabled) {
            view.scaleX = 0.86f
            view.scaleY = 0.86f
            view.animate().scaleX(1f).scaleY(1f).setDuration(220L)
                .setInterpolator(android.view.animation.OvershootInterpolator(1.6f)).start()
        }
    }

    private fun paintCallBtn() {
        val b = findViewById<ImageButton>(R.id.chat_call_btn) ?: return
        val group = chatType == "group" || chatType == "channel"
        val privateOk = chatType == "private" && peerId.isNotBlank()
        b.visibility = if (privateOk || group) View.VISIBLE else View.GONE
        if (group) refreshGroupCall()
    }

    /**
     * One entry point for every call this screen can place: a private chat gets
     * the one-to-one call, a group or channel gets the shared voice chat.
     */
    /**
     * Applies the secret-chat guarantees to this screen.
     *
     * FLAG_SECURE asks the compositor to exclude this window from screenshots,
     * screen recordings and the recents thumbnail. Because it is enforced below
     * the app, it also holds when another app takes the capture. It is set as
     * soon as the dialog is known to be secret and cleared again otherwise, so
     * the flag never leaks into an ordinary conversation on a recycled screen.
     *
     * No in-app measure can stop a device whose kernel is already compromised,
     * which is exactly why the guarantees are layered: the window is excluded
     * from capture, the text cannot be selected or copied, forwarding and
     * saving are removed, and one-time media is destroyed on the server.
     */
    private fun isChatAdmin(): Boolean {
        val cr = chatRow ?: return Store.superAdmin
        val creator = cr.optString("creatorId", "").ifBlank { cr.optString("ownerId", "") }
        val isCreator = (creator.isNotBlank() && creator == Store.userId) || cr.optBoolean("isCreator", false)
        return isCreator || cr.optBoolean("isAdmin", false) || Store.superAdmin
    }

    private fun applySecretGuards() {
        try {
            if (isSecret) {
                window.setFlags(
                    WindowManager.LayoutParams.FLAG_SECURE,
                    WindowManager.LayoutParams.FLAG_SECURE
                )
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        } catch (e: Exception) { }
    }

    /** True when this message may leave the device by copy, forward or save. */
    private fun mayLeaveDevice(): Boolean = !isSecret

    private fun placeCall(wantVideo: Boolean) {
        if (CallActivity.inCall || GroupCallActivity.inGroupCall) return
        val title = findViewById<TextView>(R.id.title_view).text?.toString() ?: ""
        if (chatType == "group" || chatType == "channel") {
            GroupCallActivity.open(this, chatId, title, wantVideo)
            return
        }
        if (chatType == "private" && peerId.isNotBlank()) {
            CallActivity.startOutgoing(this, chatId, title, peerId, wantVideo)
        }
    }

    private var callPulse: Runnable? = null

    /** Keeps a gentle pulse running on the "call in progress" strip. */
    private fun startCallPulse(bar: View) {
        if (callPulse != null) return
        val dot = findViewById<View>(R.id.gcall_bar_join) ?: bar
        val step = object : Runnable {
            private var up = true
            override fun run() {
                up = !up
                dot.animate()
                    .alpha(if (up) 1f else 0.45f)
                    .setDuration(620L)
                    .start()
                uiHandler.postDelayed(this, 660L)
            }
        }
        callPulse = step
        uiHandler.postDelayed(step, 200L)
    }

    private fun stopCallPulse() {
        callPulse?.let { uiHandler.removeCallbacks(it) }
        callPulse = null
        findViewById<View>(R.id.gcall_bar_join)?.alpha = 1f
    }

    /** Shows the "call in progress" bar when the group has a live voice chat. */
    private fun refreshGroupCall() {
        val bar = findViewById<View>(R.id.gcall_bar) ?: return
        if (GroupCallActivity.inGroupCall) {
            bar.visibility = View.GONE
            return
        }
        val chat = chatId
        val t = Thread {
            var live = false
            var n = 0
            try {
                val call = Api.gcallGet(chat).optJSONObject("call")
                if (call != null) {
                    live = true
                    n = call.optJSONArray("parts")?.length() ?: 0
                }
            } catch (e: Exception) {
            }
            val on = live
            val count = n
            runOnUiThread {
                if (isFinishing) return@runOnUiThread
                val wasVisible = bar.visibility == View.VISIBLE
                bar.visibility = if (on) View.VISIBLE else View.GONE
                if (on) {
                    findViewById<TextView>(R.id.gcall_bar_text)?.text =
                        if (count > 0) getString(R.string.gcall_count, Presence.faNum(count.toString()))
                        else getString(R.string.gcall_live)
                    /* The strip slides in once rather than on every poll, and
                       then breathes so a live call stays noticeable without
                       repainting the list underneath. */
                    if (!wasVisible) {
                        bar.alpha = 0f
                        bar.translationY = -bar.height.toFloat().coerceAtLeast(24f)
                        bar.animate()
                            .alpha(1f)
                            .translationY(0f)
                            .setDuration(260L)
                            .setInterpolator(android.view.animation.DecelerateInterpolator(1.6f))
                            .start()
                    }
                    startCallPulse(bar)
                } else {
                    stopCallPulse()
                }
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun setupVoiceButton() {
        val micBtn = findViewById<ImageButton>(R.id.mic_btn)
        val recBar = findViewById<LinearLayout>(R.id.rec_bar)
        val recTime = findViewById<TextView>(R.id.rec_time)
        paintMicIcon()

        micBtn.setOnTouchListener { v, ev ->
            when (ev.action) {
                MotionEvent.ACTION_DOWN -> {
                    if (recLocked) return@setOnTouchListener true
                    if (!canSendVoice) {
                        val isEn = Ui.locale(this).language == "en"
                        toast(if (isEn) "This user has restricted voice messages" else "این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است")
                        return@setOnTouchListener true
                    }
                    val needCam = videoMode && !hasCameraPermission()
                    if (!hasMicPermission() || needCam) {
                        val want = ArrayList<String>()
                        if (!hasMicPermission()) want.add(Manifest.permission.RECORD_AUDIO)
                        if (needCam) want.add(Manifest.permission.CAMERA)
                        ActivityCompat.requestPermissions(this, want.toTypedArray(), 77)
                    } else {
                        v.isPressed = true
                        micDownAt = System.currentTimeMillis()
                        micDownY = ev.rawY
                        micTapCandidate = true
                        vnByHold = false
                        recHandler.removeCallbacks(micHoldRunnable)
                        micHoldRunnable = Runnable {
                            micTapCandidate = false
                            if (!uploading) {
                                if (videoMode) {
                                    vnByHold = true
                                    startVideoNote()
                                } else {
                                    startRecording(recBar, recTime)
                                }
                            }
                        }
                        recHandler.postDelayed(micHoldRunnable, MIC_HOLD_MS)
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dyUp = micDownY - ev.rawY
                    if (recording && !recLocked && dyUp > LOCK_DY * resources.displayMetrics.density) {
                        lockRecording()
                    }
                    if (recording && !recLocked && ev.x < -90f) {
                        recCancelled = true
                        finishRecording(false)
                    }
                    if (vnByHold && vnOverlay != null && ev.x < -90f) {
                        vnByHold = false
                        vnClose(false)
                        toast(getString(R.string.videonote_cancelled))
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.isPressed = false
                    recHandler.removeCallbacks(micHoldRunnable)
                    val quick = micTapCandidate &&
                        System.currentTimeMillis() - micDownAt < MIC_HOLD_MS
                    micTapCandidate = false
                    if (recording) {
                        if (recLocked) return@setOnTouchListener true
                        finishRecording(ev.action == MotionEvent.ACTION_UP && !recCancelled)
                    } else if (vnByHold && vnOverlay != null) {
                        vnByHold = false
                        val ok = ev.action == MotionEvent.ACTION_UP &&
                            vnRecorder != null &&
                            System.currentTimeMillis() - vnStart >= 1000L
                        if (ok) vnClose(true)
                        else {
                            vnClose(false)
                            toast(getString(R.string.videonote_hold_hint))
                        }
                    } else if (quick && ev.action == MotionEvent.ACTION_UP) {
                        /* a tap never records: it only swaps the composer button
                           between voice and video note. Recording always needs a hold. */
                        toggleVoiceMode()
                    }
                    true
                }
                else -> false
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 78) {
            val okAll = grantResults.isNotEmpty() && grantResults.all { g -> g == PackageManager.PERMISSION_GRANTED }
            if (okAll) showVideoNoteRecorder() else toast(getString(R.string.videonote_failed))
        }
        if (requestCode == 77) {
            val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (!ok) toast(getString(R.string.voice_no_permission))
        }
    }

    private fun startRecording(recBar: LinearLayout, recTime: TextView) {
        if (recording || uploading) return
        if (!canSendVoice) {
            val isEn = Ui.locale(this).language == "en"
            toast(if (isEn) "This user has restricted voice messages" else "این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است")
            return
        }
        try {
            if(!chatMetaLoaded||(isSecret&&!secretReady))return
            if(!voiceRecorder.start(recordingMic)){toast(getString(R.string.voice_no_permission));return}
            recStart=System.currentTimeMillis()
            recording = true
            recCancelled = false
            recBar.visibility = View.VISIBLE
            recTime.text = "0:00"
            if(recBar.findViewWithTag<View>("record-pause-14024")==null){
                val d=resources.displayMetrics.density;val touch=(44*d).toInt();val inset=(10*d).toInt()
                fun control(icon:Int,label:Int,tagName:String)=android.widget.ImageButton(this).apply{
                    tag=tagName;setImageResource(icon);setPadding(inset,inset,inset,inset);scaleType=android.widget.ImageView.ScaleType.CENTER_INSIDE
                    setColorFilter(Ui.accent(this@ChatActivity));contentDescription=getString(label);isFocusable=true
                    val v=android.util.TypedValue();theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless,v,true)
                    if(v.resourceId!=0)setBackgroundResource(v.resourceId) else setBackgroundColor(android.graphics.Color.TRANSPARENT)
                    androidx.appcompat.widget.TooltipCompat.setTooltipText(this,getString(label));Ui.press(this)
                }
                recordPauseButton=control(R.drawable.ic_pause,R.string.rec_pause_recording_14025,"record-pause-14024").apply{
                    visibility=if(voiceRecorder.canPause)View.VISIBLE else View.GONE
                    setOnClickListener{
                        val wasPaused=voiceRecorder.state==VoiceRecorderController.State.PAUSED
                        if(if(wasPaused)voiceRecorder.resume() else voiceRecorder.pause()){
                            setImageResource(if(wasPaused)R.drawable.ic_pause else R.drawable.ic_play)
                            val label=getString(if(wasPaused)R.string.rec_pause_recording_14025 else R.string.rec_resume_recording_14025)
                            contentDescription=label;androidx.appcompat.widget.TooltipCompat.setTooltipText(this,label)
                            if(wasPaused)recPingStart() else recPingStop()
                        }
                    }
                }
                val cancelAt=recBar.indexOfChild(findViewById<View>(R.id.rec_cancel)).coerceAtLeast(0)
                recBar.addView(recordPauseButton,cancelAt,LinearLayout.LayoutParams(touch,touch))
                val micChoice=control(R.drawable.ic_mic_input_14025,R.string.rec_input_14025,"record-input-14025").apply{
                    visibility=if(android.os.Build.VERSION.SDK_INT>=28)View.VISIBLE else View.GONE
                    setOnClickListener{chooseRecordingMic()}
                }
                recBar.addView(micChoice,cancelAt+1,LinearLayout.LayoutParams(touch,touch))
            }
            recordPauseButton?.apply{setImageResource(R.drawable.ic_pause);setColorFilter(Ui.accent(this@ChatActivity));contentDescription=getString(R.string.rec_pause_recording_14025);androidx.appcompat.widget.TooltipCompat.setTooltipText(this,contentDescription)}
            recBar.findViewWithTag<android.widget.ImageButton>("record-input-14025")?.setColorFilter(Ui.accent(this))
            recLocked = false
            paintRecBar()
            recPingStart()
            val ticker = object : Runnable {
                override fun run() {
                    if (!recording) return
                    voiceRecorder.sampleAmplitude()
                    val sec = (voiceRecorder.durationMs / 1000L).toInt()
                    recTime.text = clockOf(sec)
                    if (sec >= 300) {
                        finishRecording(true)
                        return
                    }
                    recHandler.postDelayed(this, 500L)
                }
            }
            recHandler.postDelayed(ticker, 500L)
        } catch (e: Exception) {
            recording = false
            recorder = null
            toast(e.message)
        }
    }

    private fun finishRecording(send: Boolean) {
        if (!recording) return
        recording = false
        recLocked = false
        recPingStop()
        recHandler.removeCallbacksAndMessages(null)
        findViewById<LinearLayout>(R.id.rec_bar).visibility = View.GONE
        paintMicIcon()
        updateSendVisibility()

        val captured=voiceRecorder.stop()
        val ok=captured!=null
        val file=captured?.file
        val seconds=((captured?.durationMs?:0L)/1000L).toInt()

        if (!send || !ok || file == null) {
            file?.delete()
            return
        }
        if (seconds < 1) {
            file.delete()
            toast(getString(R.string.voice_too_short))
            return
        }

        VoiceReview14024.show(this,file,captured?.durationMs?:seconds*1000L){out,duration->uploadReviewedVoice(out,duration)}
    }

    private fun uploadReviewedVoice(file:File,seconds:Int) {
        val replySeq = replyToSeq
        clearComposerState()
        uploading = true
        uploadBox.visibility = View.VISIBLE
        uploadBar.progress = 0

        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) { file.readBytes() }
                val up = withContext(Dispatchers.IO) {
                    uploadForChat(bytes, "voice.m4a") { pct ->
                        runOnUiThread { uploadBar.progress = pct }
                    }
                }
                withContext(Dispatchers.IO) {
                    Api.sendVoice(
                        chatId,
                        up.optString("url"),
                        seconds,
                        bytes.size.toLong(),
                        if (replySeq > 0) replySeq else null
                    )
                }
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                uploading = false
                uploadBox.visibility = View.GONE
                paintPresence()
                file.delete()
            }
        }
    }

    private fun chooseRecordingMic(){
        if(android.os.Build.VERSION.SDK_INT<28){toast(NativeMediaText.text(this,"Microphone selection requires Android 9 or newer","انتخاب میکروفن به اندروید ۹ یا جدیدتر نیاز دارد"));return}
        val manager=getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
        val devices=manager.getDevices(android.media.AudioManager.GET_DEVICES_INPUTS).filter{it.isSource}
        val labels=arrayOf(NativeMediaText.text(this,"Default microphone","میکروفن پیش‌فرض"))+devices.map{it.productName.toString()}.toTypedArray()
        Ui.AccentBuilder(this).setTitle(NativeMediaText.text(this,"Microphone input","ورودی میکروفن"))
            .setItems(labels){_,i->val device=if(i==0)null else devices[i-1]
                if(voiceRecorder.selectDevice(device))recordingMic=device
                else toast(NativeMediaText.text(this,"This input cannot be selected now","این ورودی اکنون قابل انتخاب نیست"))
            }.show()
    }

    // ---------- phase 5: typing signal ----------

    private fun setupTypingSignal() {
        input.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                val now = System.currentTimeMillis()
                if (s.isNullOrEmpty() || now - lastTypingSent < 3000L) return
                lastTypingSent = now
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.typing(chatId) }
                    } catch (e: Exception) {
                    }
                }
            }

            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, d: Int) {}
        })
    }

    private fun paintPresence() {
        if (System.currentTimeMillis() < typingUntil) return
        statusView.animate().cancel()
        statusView.alpha = 1f
        statusView.setTextColor(ContextCompat.getColor(this, R.color.sub))
        if (!Realtime.isConnected()) {
            statusView.text = getString(R.string.connecting)
            return
        }
        statusView.text = when {
            chatType == "saved" -> ""
            chatType == "private" -> Presence.text(this, peerOnline, peerLastSeen)
            memberCount > 0 -> Presence.groupText(this, memberCount, onlineCount)
            else -> ""
        }
    }

    private fun showTyping(name: String, kind: String = "typing") {
        val hot = kind == "voice" || kind == "video"
        typingUntil = System.currentTimeMillis() + (if (hot) 7000L else 4000L)
        val verb = getString(
            when (kind) {
                "voice" -> R.string.act_voice
                "video" -> R.string.act_video
                "photo" -> R.string.act_photo
                "file" -> R.string.act_file
                "effect" -> R.string.act_effect
                else -> R.string.typing_label
            }
        )
        statusView.text = if (name.isBlank()) verb else "$name $verb"
        statusView.setTextColor(
            ContextCompat.getColor(this, if (hot) R.color.danger else R.color.accent)
        )
        statusView.animate().cancel()
        if (hot && App.animationsEnabled) {
            statusView.alpha = 1f
            val pulse = object : Runnable {
                override fun run() {
                    if (System.currentTimeMillis() >= typingUntil) { statusView.alpha = 1f; return }
                    statusView.animate().alpha(0.45f).setDuration(700L).withEndAction {
                        statusView.animate().alpha(1f).setDuration(700L)
                            .withEndAction { uiHandler.post(this) }.start()
                    }.start()
                }
            }
            uiHandler.post(pulse)
        } else {
            statusView.alpha = 1f
        }
        uiHandler.postDelayed({
            if (System.currentTimeMillis() >= typingUntil) {
                statusView.animate().cancel()
                statusView.alpha = 1f
                paintPresence()
            }
        }, if (hot) 7200L else 4200L)
    }

    // ---------- phase 5: voice playback ----------

    private fun stopVoice() {
        voiceFetchSeq = 0
        voiceGeneration++
        voiceTicker.removeCallbacksAndMessages(null)
        PreparedPlayers.release(voicePreparing)
        voicePreparing = null
        PreparedPlayers.release(player)
        player = null
        playingSeq = 0
        AudioHub.clear("voice")
    }

    // ---------- phase 20: telegram-style music player ----------

    private var musicPlayer: MediaPlayer?
        get() = AudioHub.mp
        set(v) {
            AudioHub.mp = v
        }
    private var musicList: List<Msg> = emptyList()
    private var musicIdx = -1
    private var musicShuffle = false
    private var musicRepeat = false
    private var musicDialog: Dialog? = null
    private var musicSeekBar: android.widget.SeekBar? = null
    private var musicPosView: TextView? = null
    private var musicDurView: TextView? = null
    private var musicPlayBtn: ImageButton? = null
    private var musicShuffleBtn: ImageButton? = null
    private var musicRepeatBtn: ImageButton? = null
    private var musicTitleView: TextView? = null
    private var musicSubView: TextView? = null
    private var musicListBox: LinearLayout? = null
    private var musicDragging = false
    private val musicTicker = Handler(Looper.getMainLooper())

    private fun trackName(m: Msg): String {
        val n = m.mediaName.trim()
        val clean = if (n.isNotBlank()) n.substringBeforeLast('.') else ""
        return if (clean.isNotBlank()) clean else getString(R.string.player_unknown)
    }

    private val musicExt = Regex("\\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|wma|mid|amr)(\\?|$)")

    /** mp3 and other audio files must open in the in-app player, not an external app */
    private fun isMusicMsg(m: Msg): Boolean {
        val u = m.mediaUrl
        if (u.isNullOrBlank()) return false
        if (m.mediaKind == "audio") return true
        if (m.mediaKind == "voice" || m.mediaKind == "video" || m.mediaKind == "videonote") return false
        if (m.mediaKind == "image" || m.mediaKind == "sticker" || m.mediaKind == "gif") return false
        val name = (m.mediaName + " " + u).lowercase(Locale.US)
        return musicExt.containsMatchIn(name)
    }

    private fun trackMeta(m: Msg): String {
        val dur = if (m.duration > 0) clockOf(m.duration) else ""
        val size = Media.humanSize(m.mediaSize)
        return if (dur.isNotBlank()) dur + " · " + size else size
    }

    private fun showPlayer(start: Msg) {
        val all = messages.filter { !it.deleted && isMusicMsg(it) }
        musicList = if (all.isEmpty()) listOf(start) else all
        val pair = bottomDialog(R.layout.sheet_player)
        Ui.reglass(pair.second)
        val dlg = pair.first
        val v = pair.second
        Glass.blurWindow(dlg.window)
        musicDialog = dlg
        musicSeekBar = v.findViewById(R.id.pl_seek)
        musicPosView = v.findViewById(R.id.pl_pos)
        musicDurView = v.findViewById(R.id.pl_dur)
        musicPlayBtn = v.findViewById(R.id.pl_play)
        musicShuffleBtn = v.findViewById(R.id.pl_shuffle)
        musicRepeatBtn = v.findViewById(R.id.pl_repeat)
        musicTitleView = v.findViewById(R.id.pl_title)
        musicSubView = v.findViewById(R.id.pl_sub)
        musicListBox = v.findViewById(R.id.pl_list)

        val scroll = v.findViewById<View>(R.id.pl_scroll)
        val maxH = (resources.displayMetrics.heightPixels * 0.44f).toInt()
        scroll.post {
            if (scroll.height > maxH) {
                val lp = scroll.layoutParams
                lp.height = maxH
                scroll.layoutParams = lp
            }
        }

        musicPlayBtn?.setOnClickListener { musicToggle() }
        v.findViewById<View>(R.id.pl_next).setOnClickListener { musicStep(1, false) }
        v.findViewById<View>(R.id.pl_prev).setOnClickListener { musicStep(-1, false) }
        musicShuffleBtn?.setOnClickListener { musicShuffle = !musicShuffle; paintPlayer() }
        musicRepeatBtn?.setOnClickListener { musicRepeat = !musicRepeat; paintPlayer() }
        v.findViewById<View>(R.id.pl_share).setOnClickListener {
            val cur = musicList.getOrNull(musicIdx)
            if (cur != null) {
                dlg.dismiss()
                pickForwardTargets(listOf(cur.seq))
            }
        }
        musicSeekBar?.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: android.widget.SeekBar, value: Int, fromUser: Boolean) {}
            override fun onStartTrackingTouch(sb: android.widget.SeekBar) { musicDragging = true }
            override fun onStopTrackingTouch(sb: android.widget.SeekBar) {
                musicDragging = false
                val mp = musicPlayer
                if (mp != null) {
                    try {
                        val total = mp.duration
                        if (total > 0) mp.seekTo(total * sb.progress / 1000)
                    } catch (e: Exception) {
                    }
                }
            }
        })
        dlg.setOnDismissListener {
            musicDialog = null
            musicSeekBar = null
            musicListBox = null
        }
        dlg.show()

        val idx = musicList.indexOfFirst { it.seq == start.seq }
        val target = if (idx >= 0) idx else 0
        buildTrackRows()
        if (musicIdx == target && musicPlayer != null) {
            paintPlayer()
            musicTick()
        } else {
            musicPlay(target)
        }
    }

    private fun buildTrackRows() {
        val box = musicListBox ?: return
        box.removeAllViews()
        val inflater = LayoutInflater.from(this)
        for (i in musicList.indices) {
            val m = musicList[i]
            val row = inflater.inflate(R.layout.item_track, box, false)
            val icon = row.findViewById<ImageView>(R.id.tr_play)
            val active = i == musicIdx
            val playing = active && (musicPlayer?.isPlaying ?: false)
            icon.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
            icon.background?.mutate()?.setColorFilter(
                Ui.accent(this), android.graphics.PorterDuff.Mode.SRC_IN
            )
            Ui.accentGlyph(icon, Ui.onColor(Ui.accent(this)))
            val name = row.findViewById<TextView>(R.id.tr_name)
            name.text = trackName(m)
            name.setTextColor(
                (if (active) Ui.accent(this) else ContextCompat.getColor(this, R.color.text))
            )
            row.findViewById<TextView>(R.id.tr_meta).text = trackMeta(m)
            val pos = i
            row.setOnClickListener {
                if (pos == musicIdx) musicToggle() else musicPlay(pos)
            }
            box.addView(row)
        }
    }

    private fun musicStopPlayer() {
        musicTicker.removeCallbacksAndMessages(null)
        val mp = musicPlayer
        musicPlayer = null
        try {
            mp?.stop()
        } catch (e: Exception) {
        }
        try {
            mp?.release()
        } catch (e: Exception) {
        }
    }

    private var musicToken = 0
    private var musicLoading = false
    private var musicHealed = ""

    private fun musicPlay(i: Int) {
        if (i < 0 || i >= musicList.size) return
        stopVoice()
        musicStopPlayer()
        musicIdx = i
        val m = musicList[i]
        val raw = m.mediaUrl
        if (raw.isNullOrBlank()) {
            toast(getString(R.string.media_load_failed))
            return
        }
        val token = ++musicToken
        musicLoading = true
        paintPlayer()
        // streaming straight from the LAN server was unreliable on real phones,
        // so the track is cached to disk first and played from there
        Thread {
            val local = try {
                Media.fileFor(this, raw)
            } catch (e: Exception) {
                null
            }
            val src = if (local != null && local.exists() && local.length() > 0) {
                local.absolutePath
            } else {
                Api.abs(raw)
            }
            val fromDisk = local != null && src == local.absolutePath
            uiHandler.post {
                if (token != musicToken) return@post
                musicLoading = false
                if (src == null) {
                    toast(getString(R.string.media_load_failed))
                    paintPlayer()
                    return@post
                }
                try {
                    val mp = MediaPlayer()
                    mp.setAudioStreamType(android.media.AudioManager.STREAM_MUSIC)
                    if (src.startsWith("http")) {
                        val headers = MediaHttp.headers(src)
                        mp.setDataSource(this@ChatActivity, Uri.parse(src), headers)
                    } else mp.setDataSource(src)
                    PreparedPlayers.preparing(mp)
                    mp.setOnPreparedListener { ready ->
                        if (token != musicToken || isFinishing || isDestroyed) { PreparedPlayers.release(ready); return@setOnPreparedListener }
                        AudioHub.markPrepared(ready)
                        try {
                            ready.start()
                        } catch (e: Exception) {
                        }
                        /* the hub must only see a prepared player, otherwise its
                           isPlaying() probe throws error(-38) on real devices */
                        musicPlayer = ready
                        AudioHub.set(
                            ready, trackName(m), trackMeta(m), chatId,
                            titleView.text.toString(), "music", m.seq
                        )
                        paintPlayer()
                        musicTick()
                    }
                    mp.setOnCompletionListener { musicStep(1, true) }
                    mp.setOnErrorListener { bad, what, extra ->
                        if (fromDisk && musicHealed != raw) {
                            musicHealed = raw
                            Media.drop(this@ChatActivity, raw)
                            try { bad.reset() } catch (e: Exception) { }
                            musicPlay(i)
                            return@setOnErrorListener true
                        }
                        if (what != -38) {
                            Ui.hint(
                                this@ChatActivity,
                                getString(R.string.media_load_failed) + " (" + what + "/" + extra + ")"
                            )
                        }
                        try {
                            bad.reset()
                        } catch (e: Exception) {
                        }
                        true
                    }
                    mp.prepareAsync()
                } catch (e: Exception) {
                    toast(e.message)
                }
                paintPlayer()
            }
        }.start()
    }

    private fun musicToggle() {
        val mp = musicPlayer
        if (mp == null) {
            musicPlay(if (musicIdx >= 0) musicIdx else 0)
            return
        }
        try {
            if (mp.isPlaying) {
                mp.pause()
                musicTicker.removeCallbacksAndMessages(null)
            } else {
                mp.start()
                musicTick()
            }
        } catch (e: Exception) {
        }
        paintPlayer()
    }

    private fun musicStep(delta: Int, auto: Boolean) {
        if (musicList.isEmpty()) return
        if (auto && musicRepeat) {
            musicPlay(musicIdx)
            return
        }
        val next = when {
            musicShuffle && musicList.size > 1 -> {
                var r = musicIdx
                while (r == musicIdx) r = (Math.random() * musicList.size).toInt()
                r
            }
            else -> musicIdx + delta
        }
        if (next < 0) {
            musicPlay(0)
            return
        }
        if (next >= musicList.size) {
            if (auto) {
                musicStopPlayer()
                paintPlayer()
            } else {
                musicPlay(0)
            }
            return
        }
        musicPlay(next)
    }

    private fun musicTick() {
        musicTicker.removeCallbacksAndMessages(null)
        val r = object : Runnable {
            override fun run() {
                val mp = musicPlayer ?: return
                try {
                    val total = mp.duration
                    val pos = mp.currentPosition
                    if (!musicDragging && total > 0) {
                        musicSeekBar?.progress = (pos.toLong() * 1000L / total).toInt()
                    }
                    musicPosView?.text = Presence.faNum(clockOf(pos / 1000))
                    musicDurView?.text = Presence.faNum(clockOf(total / 1000))
                } catch (e: Exception) {
                }
                if (musicDialog != null) musicTicker.postDelayed(this, 500L)
            }
        }
        musicTicker.post(r)
    }

    private fun paintPlayer() {
        val m = musicList.getOrNull(musicIdx)
        musicTitleView?.text = if (m != null) trackName(m) else getString(R.string.player_title)
        musicSubView?.text = if (m != null) (if (m.author.isNotBlank()) m.author else trackMeta(m)) else ""
        val playing = musicPlayer?.isPlaying ?: false
        musicPlayBtn?.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        val on = Ui.accent(this)
        val off = ContextCompat.getColor(this, R.color.sub)
        Ui.accentGlyph(musicShuffleBtn, if (musicShuffle) on else off)
        Ui.accentGlyph(musicRepeatBtn, if (musicRepeat) on else off)
        Ui.accentCircleIcon(musicPlayBtn, on)
        buildTrackRows()
    }

    private var videoMode = false

    private fun paintMicIcon() {
        val micBtn = findViewById<ImageButton>(R.id.mic_btn)
        micBtn.setImageResource(if (videoMode) R.drawable.ic_camera else R.drawable.ic_mic)
        micBtn.setColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN)
        micBtn.contentDescription = getString(
            if (videoMode) R.string.videonote_mode_video else R.string.videonote_mode_voice
        )
    }

    private fun lockRecording() {
        if (!recording || recLocked) return
        recLocked = true
        paintRecBar()
        updateSendVisibility()
        try {
            findViewById<View>(R.id.rec_bar)
                .performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
        } catch (e: Exception) {
        }
    }

    private fun paintRecBar() {
        val hint = findViewById<TextView>(R.id.rec_hint) ?: return
        hint.setText(
            if (recLocked) R.string.voice_locked_hint else R.string.voice_lock_hint
        )
        val cancel = findViewById<View>(R.id.rec_cancel)
        if (cancel != null) {
            cancel.visibility = if (recLocked) View.VISIBLE else View.GONE
            cancel.setOnClickListener {
                recCancelled = true
                finishRecording(false)
                toast(getString(R.string.videonote_cancelled))
            }
        }
    }

    private var isSendMode: Boolean? = null

    private fun updateSendVisibility(animated: Boolean = true) {
        val mic = findViewById<ImageButton>(R.id.mic_btn) ?: return
        val snd = findViewById<ImageButton>(R.id.send_btn) ?: return
        val text = input.text?.toString()?.trim() ?: ""
        val wantSend = text.isNotEmpty() || editingSeq != 0 || (recording && recLocked)

        if (isSendMode == wantSend && ((wantSend && snd.visibility == View.VISIBLE) || (!wantSend && mic.visibility == View.VISIBLE))) return
        isSendMode = wantSend

        if (wantSend) {
            if (animated && App.animationsEnabled) {
                mic.animate().scaleX(0f).scaleY(0f).alpha(0f).setDuration(140L)
                    .withEndAction { mic.visibility = View.GONE }.start()
                snd.visibility = View.VISIBLE
                snd.scaleX = 0f
                snd.scaleY = 0f
                snd.alpha = 0f
                snd.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(170L)
                    .setInterpolator(android.view.animation.OvershootInterpolator(1.35f)).start()
            } else {
                mic.visibility = View.GONE
                snd.visibility = View.VISIBLE
                snd.scaleX = 1f; snd.scaleY = 1f; snd.alpha = 1f
            }
            emojiBtn.setImageResource(R.drawable.ic_emoji)
        } else {
            if (animated && App.animationsEnabled) {
                snd.animate().scaleX(0f).scaleY(0f).alpha(0f).setDuration(140L)
                    .withEndAction { snd.visibility = View.GONE }.start()
                mic.visibility = View.VISIBLE
                mic.scaleX = 0f
                mic.scaleY = 0f
                mic.alpha = 0f
                mic.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(170L)
                    .setInterpolator(android.view.animation.OvershootInterpolator(1.35f)).start()
            } else {
                snd.visibility = View.GONE
                mic.visibility = View.VISIBLE
                mic.scaleX = 1f; mic.scaleY = 1f; mic.alpha = 1f
            }
            emojiBtn.setImageResource(R.drawable.ic_sticker)
        }
    }

    private var recPing: Runnable? = null

    private fun recPingStart() {
        recPingStop()
        val r = object : Runnable {
            override fun run() {
                if (!recording) return
                lifecycleScope.launch {
                    try { withContext(Dispatchers.IO) { Api.typing(chatId, "voice") } } catch (e: Exception) { }
                }
                recHandler.postDelayed(this, 1800L)
            }
        }
        recPing = r
        recHandler.post(r)
    }

    private fun recPingStop() {
        val r = recPing ?: return
        recHandler.removeCallbacks(r)
        recPing = null
    }

    private fun toggleVoiceMode() {
        videoMode = !videoMode
        paintMicIcon()
        toast(getString(if (videoMode) R.string.videonote_mode_video else R.string.videonote_mode_voice))
    }

    private fun hasCameraPermission(): Boolean =
        androidx.core.content.ContextCompat.checkSelfPermission(
            this, Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED

    private fun startVideoNote() {
        if (uploading || recording) return
        if (!canSendVoice) {
            val isEn = Ui.locale(this).language == "en"
            toast(if (isEn) "This user has restricted voice and video messages" else "این کاربر ارسال پیام صوتی و تصویری را در تنظیمات حریم خصوصی محدود کرده است")
            return
        }
        if (!hasCameraPermission() || !hasMicPermission()) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO),
                78
            )
            return
        }
        showVideoNoteRecorder()
    }

    // ---------- round video note recorder (in-app camera) ----------
    private var vnCamera: android.hardware.Camera? = null
    private var vnRecorder: android.media.MediaRecorder? = null
    private var vnFile: java.io.File? = null
    private var vnStart = 0L
    private var vnTimer: TextView? = null
    private var vnTick: Runnable? = null
    private var vnArmed = false
    private var vnFront = true
    private var vnCamId = 0
    private var vnPreview: View? = null

    private var vnByHold = false
    private var vnOverlay: View? = null
    private var vnCircleSize = 0
    private var vnHolder: android.view.SurfaceHolder? = null
    private var vnWantFront = true
    private var vnFlipBtn: ImageButton? = null

    private fun showVideoNoteRecorder() {
        if (uploading || recording) return
        if (vnOverlay != null) return
        val dm = resources.displayMetrics
        val d = dm.density
        val size = (Math.min(dm.widthPixels, dm.heightPixels) * 0.76f).toInt()
        vnCircleSize = size
        val root = FrameLayout(this)
        root.setBackgroundColor(0xE6000000.toInt())
        root.isClickable = true
        val circle = FrameLayout(this)
        val clp = FrameLayout.LayoutParams(size, size)
        clp.gravity = android.view.Gravity.CENTER
        circle.layoutParams = clp
        circle.outlineProvider = object : android.view.ViewOutlineProvider() {
            override fun getOutline(view: View, outline: android.graphics.Outline) {
                outline.setOval(0, 0, view.width, view.height)
            }
        }
        circle.clipToOutline = true
        val sv = android.view.SurfaceView(this)
        sv.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        )
        circle.addView(sv)
        vnPreview = sv
        root.addView(circle)
        val timer = TextView(this)
        timer.text = "0:00"
        timer.textSize = 18f
        timer.setTextColor(0xFFFFFFFF.toInt())
        val tlp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT
        )
        tlp.gravity = android.view.Gravity.CENTER_HORIZONTAL or android.view.Gravity.TOP
        tlp.topMargin = (dm.heightPixels - size) / 2 - (46 * d).toInt()
        timer.layoutParams = tlp
        root.addView(timer)
        vnTimer = timer
        val musicControl=android.widget.Button(this).apply {
            text=NativeMediaText.text(this@ChatActivity,"Music ⏯","موسیقی ⏯")
            contentDescription=NativeMediaText.text(this@ChatActivity,"Pause or resume the current music track","توقف یا ادامه آهنگ در حال پخش")
            isEnabled=AudioHub.kind=="music"&&AudioHub.current()!=null
            setOnClickListener{val p=AudioHub.current();if(AudioHub.kind=="music"){if(PreparedPlayers.isPlaying(p))PreparedPlayers.pause(p) else PreparedPlayers.start(p)}}
        }
        root.addView(musicControl,FrameLayout.LayoutParams(-2,(48*d).toInt(),android.view.Gravity.TOP or android.view.Gravity.END).apply{topMargin=(36*d).toInt();rightMargin=(12*d).toInt()})

        val flip = ImageButton(this)
        flip.setImageResource(R.drawable.ic_flip)
        flip.setColorFilter(0xFFFFFFFF.toInt())
        flip.contentDescription = getString(R.string.videonote_flip)
        val fbg = android.graphics.drawable.GradientDrawable()
        fbg.shape = android.graphics.drawable.GradientDrawable.OVAL
        fbg.setColor(0x59FFFFFF)
        flip.background = fbg
        flip.setPadding((11 * d).toInt(), (11 * d).toInt(), (11 * d).toInt(), (11 * d).toInt())
        val flp = FrameLayout.LayoutParams((46 * d).toInt(), (46 * d).toInt())
        flp.gravity = android.view.Gravity.CENTER_HORIZONTAL or android.view.Gravity.BOTTOM
        flp.bottomMargin = (108 * d).toInt()
        flip.layoutParams = flp
        flip.visibility = if (vnCameraCount() > 1) View.VISIBLE else View.GONE
        flip.setOnTouchListener { v, ev ->
            if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
                v.isPressed = true
                vnFlipCamera()
                true
            } else {
                if (ev.actionMasked == MotionEvent.ACTION_UP ||
                    ev.actionMasked == MotionEvent.ACTION_CANCEL
                ) v.isPressed = false
                true
            }
        }
        root.addView(flip)
        vnFlipBtn = flip

        val hint = TextView(this)
        hint.text = getString(
            if (vnByHold) R.string.videonote_hold_release else R.string.videonote_tap_stop
        )
        hint.textSize = 13.5f
        hint.setTextColor(0xCCFFFFFF.toInt())
        val hlp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT
        )
        hlp.gravity = android.view.Gravity.CENTER_HORIZONTAL or android.view.Gravity.BOTTOM
        hlp.bottomMargin = (56 * d).toInt()
        hint.layoutParams = hlp
        root.addView(hint)

        val host = findViewById<FrameLayout>(R.id.chat_root)
        host.addView(
            root,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        vnOverlay = root
        vnArmed = false
        root.setOnClickListener { if (vnArmed && !vnByHold) vnClose(true) }
        uiHandler.postDelayed({ vnArmed = true }, 900L)
        if (App.animationsEnabled) {
            root.alpha = 0f
            root.animate().alpha(1f).setDuration(160L).start()
            circle.scaleX = 0.86f
            circle.scaleY = 0.86f
            circle.animate().scaleX(1f).scaleY(1f).setDuration(240L)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f)).start()
        }
        sv.holder.addCallback(object : android.view.SurfaceHolder.Callback {
            override fun surfaceCreated(holder: android.view.SurfaceHolder) {
                vnHolder = holder
                vnOpenCamera(holder)
            }
            override fun surfaceChanged(h: android.view.SurfaceHolder, f: Int, w: Int, hh: Int) {
                vnHolder = h
            }
            override fun surfaceDestroyed(holder: android.view.SurfaceHolder) {
                vnHolder = null
            }
        })
    }

    private fun vnCameraCount(): Int =
        try { android.hardware.Camera.getNumberOfCameras() } catch (e: Throwable) { 0 }

    private fun vnFlipCamera() {
        if (vnCameraCount() < 2) {
            toast(getString(R.string.videonote_no_camera))
            return
        }
        val holder = vnHolder ?: return
        vnWantFront = !vnWantFront
        vnReleaseCapture(true)
        vnPreview?.let { p ->
            if (App.animationsEnabled) {
                p.animate().alpha(0.25f).setDuration(90L).withEndAction {
                    p.animate().alpha(1f).setDuration(160L).start()
                }.start()
            }
        }
        vnOpenCamera(holder)
    }

    private fun vnReleaseCapture(dropFile: Boolean) {
        val tick = vnTick
        if (tick != null) uiHandler.removeCallbacks(tick)
        vnTick = null
        try { vnRecorder?.setOnInfoListener(null) } catch (e: Exception) { }
        try { vnRecorder?.setOnErrorListener(null) } catch (e: Exception) { }
        try { vnRecorder?.stop() } catch (e: Exception) { }
        try { vnRecorder?.reset() } catch (e: Exception) { }
        try { vnRecorder?.release() } catch (e: Exception) { }
        vnRecorder = null
        try { vnCamera?.stopPreview() } catch (e: Exception) { }
        try { vnCamera?.release() } catch (e: Exception) { }
        vnCamera = null
        if (dropFile) {
            val f = vnFile
            vnFile = null
            if (f != null) try { f.delete() } catch (e: Exception) { }
            vnTimer?.text = "0:00"
        }
    }

    private fun vnPickCamera(): android.hardware.Camera? {
        val info = android.hardware.Camera.CameraInfo()
        val n = android.hardware.Camera.getNumberOfCameras()
        val ids = ArrayList<Int>()
        for (i in 0 until n) {
            try {
                android.hardware.Camera.getCameraInfo(i, info)
                val isFront = info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT
                if (isFront == vnWantFront) ids.add(0, i) else ids.add(i)
            } catch (e: Exception) {
                ids.add(i)
            }
        }
        for (id in ids) {
            try {
                val c = android.hardware.Camera.open(id) ?: continue
                try {
                    android.hardware.Camera.getCameraInfo(id, info)
                    vnFront = info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT
                } catch (e: Exception) {
                    vnFront = vnWantFront
                }
                vnCamId = id
                return c
            } catch (e: Exception) {
            }
        }
        return null
    }

    private fun vnProfile(): android.media.CamcorderProfile? {
        return try {
            val wanted = if (App.tier == App.TIER_LOW) android.media.CamcorderProfile.QUALITY_LOW
            else android.media.CamcorderProfile.QUALITY_480P
            when {
                android.media.CamcorderProfile.hasProfile(vnCamId, wanted) ->
                    android.media.CamcorderProfile.get(vnCamId, wanted)
                android.media.CamcorderProfile.hasProfile(vnCamId, android.media.CamcorderProfile.QUALITY_LOW) ->
                    android.media.CamcorderProfile.get(vnCamId, android.media.CamcorderProfile.QUALITY_LOW)
                else -> null
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun vnCameraDisplayOrientation(camId: Int): Int {
        val info = android.hardware.Camera.CameraInfo()
        try {
            android.hardware.Camera.getCameraInfo(camId, info)
        } catch (_: Exception) {
            return 90
        }
        val rotation = windowManager.defaultDisplay.rotation
        var degrees = 0
        when (rotation) {
            android.view.Surface.ROTATION_0 -> degrees = 0
            android.view.Surface.ROTATION_90 -> degrees = 90
            android.view.Surface.ROTATION_180 -> degrees = 180
            android.view.Surface.ROTATION_270 -> degrees = 270
        }
        return if (info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT) {
            val result = (info.orientation + degrees) % 360
            (360 - result) % 360
        } else {
            (info.orientation - degrees + 360) % 360
        }
    }

    private fun vnOpenCamera(holder: android.view.SurfaceHolder) {
        if (vnCamera != null) return
        val cam = vnPickCamera()
        if (cam == null) {
            toast(getString(R.string.videonote_no_camera))
            vnClose(false)
            return
        }
        val profile = vnProfile()
        var bw = profile?.videoFrameWidth ?: 640
        var bh = profile?.videoFrameHeight ?: 480
        try {
            val params = cam.parameters
            val sizes = params.supportedPreviewSizes
            if (sizes != null && sizes.isNotEmpty()) {
                var best = sizes[0]
                var bestDiff = Int.MAX_VALUE
                for (sz in sizes) {
                    val diff = Math.abs(sz.width - bw) + Math.abs(sz.height - bh)
                    if (diff < bestDiff) {
                        bestDiff = diff
                        best = sz
                    }
                }
                params.setPreviewSize(best.width, best.height)
                bw = best.width
                bh = best.height
                try {
                    cam.parameters = params
                } catch (e: Exception) {
                }
            }
            val orientation = vnCameraDisplayOrientation(vnCamId)
            cam.setDisplayOrientation(orientation)
            vnPreview?.scaleX = 1f
            vnPreview?.scaleY = 1f

            val isPortrait = orientation == 90 || orientation == 270
            val frameW = if (isPortrait) bh.toFloat() else bw.toFloat()
            val frameH = if (isPortrait) bw.toFloat() else bh.toFloat()
            val targetSize = (if (vnCircleSize > 0) vnCircleSize else 300).toFloat()
            val scale = Math.max(targetSize / frameW, targetSize / frameH)
            val viewW = (frameW * scale).toInt()
            val viewH = (frameH * scale).toInt()
            vnPreview?.layoutParams = FrameLayout.LayoutParams(viewW, viewH).apply {
                gravity = android.view.Gravity.CENTER
            }

            cam.setPreviewDisplay(holder)
            cam.startPreview()
            vnCamera = cam
        } catch (e: Exception) {
            try {
                cam.release()
            } catch (e2: Exception) {
            }
            toast(getString(R.string.videonote_failed))
            vnClose(false)
            return
        }
        vnStartRecorder(cam, bw, bh)
    }

    private fun vnStartRecorder(cam: android.hardware.Camera, w: Int, h: Int) {
        try {
            cam.unlock()
            val file = java.io.File(cacheDir, "vn_" + System.currentTimeMillis() + ".mp4")
            val profile = vnProfile()
            val r = android.media.MediaRecorder()
            r.setCamera(cam)
            r.setAudioSource(android.media.MediaRecorder.AudioSource.CAMCORDER)
            r.setVideoSource(android.media.MediaRecorder.VideoSource.CAMERA)
            if (profile != null) {
                r.setOutputFormat(profile.fileFormat)
                r.setVideoSize(profile.videoFrameWidth, profile.videoFrameHeight)
                r.setVideoFrameRate(if (App.tier == App.TIER_LOW) 18 else profile.videoFrameRate)
                r.setVideoEncodingBitRate(if (App.tier == App.TIER_LOW) 800000 else 1400000)
                r.setAudioEncodingBitRate(profile.audioBitRate)
                r.setAudioSamplingRate(profile.audioSampleRate)
                r.setVideoEncoder(profile.videoCodec)
                r.setAudioEncoder(profile.audioCodec)
            } else {
                r.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4)
                r.setVideoSize(w, h)
                r.setVideoFrameRate(if (App.tier == App.TIER_LOW) 18 else 24)
                r.setVideoEncodingBitRate(if (App.tier == App.TIER_LOW) 800000 else 1400000)
                r.setAudioEncodingBitRate(64000)
                r.setAudioSamplingRate(44100)
                r.setVideoEncoder(android.media.MediaRecorder.VideoEncoder.H264)
                r.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC)
            }
            r.setOrientationHint(if (vnFront) 270 else 90)
            r.setMaxDuration(60000)
            r.setOutputFile(file.absolutePath)
            r.setOnInfoListener { _, what, _ ->
                if (what == android.media.MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
                    vnClose(true)
                }
            }
            r.setOnErrorListener { _, _, _ ->
                toast(getString(R.string.videonote_failed))
                vnClose(false)
            }
            r.prepare()
            r.start()
            vnRecorder = r
            vnFile = file
            vnStart = System.currentTimeMillis()
            val tick = object : Runnable {
                override fun run() {
                    val t = vnTimer ?: return
                    val sec = ((System.currentTimeMillis() - vnStart) / 1000L).toInt()
                    t.text = Presence.faNum(clockOf(sec))
                    uiHandler.postDelayed(this, 500L)
                }
            }
            vnTick = tick
            uiHandler.postDelayed(tick, 500L)
        } catch (e: Exception) {
            try {
                cam.lock()
            } catch (e2: Exception) {
            }
            toast(getString(R.string.videonote_failed))
            vnClose(false)
        }
    }

    private fun vnClose(send: Boolean) {
        val tick = vnTick
        if (tick != null) uiHandler.removeCallbacks(tick)
        vnTick = null
        vnTimer = null
        vnFlipBtn = null
        vnByHold = false
        val secs = ((System.currentTimeMillis() - vnStart) / 1000L).toInt()
        try { vnRecorder?.setOnInfoListener(null) } catch (e: Exception) { }
        try { vnRecorder?.setOnErrorListener(null) } catch (e: Exception) { }
        try { vnRecorder?.stop() } catch (e: Exception) { }
        try { vnRecorder?.reset() } catch (e: Exception) { }
        try { vnRecorder?.release() } catch (e: Exception) { }
        vnRecorder = null
        try { vnCamera?.stopPreview() } catch (e: Exception) { }
        try { vnCamera?.release() } catch (e: Exception) { }
        vnCamera = null
        vnHolder = null
        vnPreview = null
        val ov = vnOverlay
        vnOverlay = null
        if (ov != null) {
            val host = ov.parent as? ViewGroup
            if (host != null) {
                if (App.animationsEnabled) {
                    ov.animate().alpha(0f).setDuration(140L)
                        .withEndAction { try { host.removeView(ov) } catch (e: Exception) { } }
                        .start()
                } else {
                    try { host.removeView(ov) } catch (e: Exception) { }
                }
            }
        }
        val file = vnFile
        vnFile = null
        if (send && file != null && file.exists() && file.length() > 1024L && secs >= 1) {
            sendVideoNote(android.net.Uri.fromFile(file))
        } else if (file != null) {
            try { file.delete() } catch (e: Exception) { }
            if (send) toast(getString(R.string.videonote_failed))
        }
    }

    private fun sendVideoNote(uri: Uri) {
        if (uploading) return
        val replySeq = replyToSeq
        clearComposerState()
        uploading = true
        uploadBox.visibility = View.VISIBLE
        uploadBar.progress = 0
        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { stream -> stream.readBytes() }
                } ?: throw Exception(getString(R.string.videonote_failed))
                if (bytes.size > maxUpload) throw Exception(getString(R.string.file_too_big))
                val up = withContext(Dispatchers.IO) {
                    uploadForChat(bytes, "videonote.mp4") { pct ->
                        runOnUiThread {
                            uploadBar.progress = pct
                            uploadPercent.text = Presence.faNum(pct.toString()) + getString(R.string.percent_sign)
                        }
                    }
                }
                val media = JSONObject().apply {
                    put("url", up.optString("url"))
                    put("kind", "videonote")
                    put("name", "videonote.mp4")
                    put("size", bytes.size)
                }
                withContext(Dispatchers.IO) { Api.sendMedia(chatId, "", media, replySeq) }
            } catch (e: Api.ApiError) {
                toast(e.message)
            } catch (e: Exception) {
                toast(e.message)
            } finally {
                uploading = false
                uploadBox.visibility = View.GONE
                paintPresence()
            }
        }
    }

    private fun clockOf(sec: Int): String {
        val s = if (sec < 0) 0 else sec
        return (s / 60).toString() + ":" + String.format(Locale.US, "%02d", s % 60)
    }

    private fun toggleVoice(m: Msg) {
        if (playingSeq == m.seq) {
            stopVoice()
            adapter.notifyItemChanged(indexOfSeq(m.seq))
            return
        }
        stopVoice()
        val raw = m.mediaUrl
        if (raw.isNullOrBlank()) return
        playVoice(m, raw, false)
    }


    /**
     * Asks how long a timed picture may be looked at before choosing it.
     * Zero seconds means the picture closes as soon as it has been opened.
     */
    private fun askTimedLength() {
        val choices = intArrayOf(0, 3, 5, 10, 30, -1)
        val labels = arrayOf(
            getString(R.string.once_no_timer),
            getString(R.string.once_seconds, Presence.faNum("3")),
            getString(R.string.once_seconds, Presence.faNum("5")),
            getString(R.string.once_seconds, Presence.faNum("10")),
            getString(R.string.once_seconds, Presence.faNum("30")),
            getString(R.string.once_custom)
        )
        /* Ui.tintDialog only accepts the AppCompat dialog, and the rest of the
           app builds every dialog that way, so this one follows suit. */
        val b = androidx.appcompat.app.AlertDialog.Builder(this)
        b.setTitle(getString(R.string.once_timer_title))
        b.setItems(labels) { _, which ->
            val pick = choices[which]
            if (pick >= 0) {
                armTimed(pick)
            } else {
                val input = android.widget.EditText(this)
                input.inputType = android.text.InputType.TYPE_CLASS_NUMBER
                input.hint = getString(R.string.once_timer_msg)
                val d2 = androidx.appcompat.app.AlertDialog.Builder(this)
                    .setTitle(getString(R.string.once_timer_title))
                    .setView(input)
                    .setPositiveButton(android.R.string.ok) { _, _ ->
                        val sec = input.text.toString().trim().toIntOrNull() ?: 0
                        armTimed(sec.coerceIn(0, 600))
                    }
                    .setNegativeButton(android.R.string.cancel, null)
                    .create()
                d2.show()
                Ui.tintDialog(d2)
            }
        }
        val d = b.create()
        d.show()
        Ui.tintDialog(d)
    }

    private fun armTimed(seconds: Int) {
        onceArmed = true
        onceTtl = seconds
        pendingKind = "image"
        Ui.hint(
            this,
            if (seconds > 0) getString(R.string.once_armed_for, Presence.faNum(seconds.toString()))
            else getString(R.string.once_hint)
        )
        launchPicker("image/*")
    }

    /**
     * Reports whether a downloaded clip begins with bytes a decoder knows.
     * Noise here means the server holds the file but no longer has the key it
     * was encrypted with, which is worth saying plainly.
     */
    private fun voiceLooksReadable(path: String): Boolean {
        if (path.startsWith("http")) return true
        return try {
            val f = java.io.File(path)
            if (!f.exists() || f.length() < 12L) return false
            val head = ByteArray(12)
            java.io.FileInputStream(f).use { it.read(head) }
            val ascii = String(head, Charsets.ISO_8859_1)
            val tag = if (head.size >= 8) String(head, 4, 4, Charsets.ISO_8859_1) else ""
            tag == "ftyp" || tag == "free" || tag == "moov" || tag == "mdat" ||
                ascii.startsWith("OggS") || ascii.startsWith("RIFF") ||
                ascii.startsWith("ID3") || ascii.startsWith("#!AMR") ||
                ascii.startsWith("fLaC") ||
                (head[0].toInt() and 0xFF) == 0xFF && (head[1].toInt() and 0xE0) == 0xE0 ||
                (head[0].toInt() and 0xFF) == 0x1A
        } catch (e: Exception) {
            false
        }
    }

    private var voiceFetchSeq = 0
    private var voiceGeneration = 0
    private var voicePreparing: MediaPlayer? = null
    private val voiceTicker = android.os.Handler(android.os.Looper.getMainLooper())
    private val voiceHealed = HashSet<String>()

    /**
     * Downloads a voice clip with the session token and then plays it locally.
     *
     * MediaPlayer issues its own request when handed a URL, and that request
     * carries none of the app's headers, so a protected server refuses it and
     * the clip never loads. Fetching through [Media.fileFor] reuses the
     * authenticated download path and also leaves the clip cached for replays.
     */
    private fun fetchVoiceThenPlay(m: Msg, raw: String, force: Boolean) {
        val seq = m.seq
        voiceFetchSeq = seq
        val generation = voiceGeneration
        val account = Store.lockIdentity
        val t = Thread {
            if (force) {
                try { Media.drop(this, raw) } catch (e: Exception) { }
            }
            val f = try { Media.fileFor(this, raw) } catch (e: Exception) { null }
            val local = if (f != null && f.exists() && f.length() > 0) f.absolutePath else null
            /* A clip that will not download is still worth streaming: the
               player is handed the address together with the session header,
               which is what the download path was providing. */
            val stream = if (local == null) Api.abs(raw) else null
            runOnUiThread {
                if (isFinishing || isDestroyed || voiceFetchSeq != seq || generation != voiceGeneration || account != Store.lockIdentity) return@runOnUiThread
                if (local == null && stream == null) {
                    Ui.hint(this, getString(R.string.media_load_failed))
                    return@runOnUiThread
                }
                playVoiceFrom(m, raw, local ?: stream!!)
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun playVoice(m: Msg, raw: String, forceNetwork: Boolean) {
        val cachedPath = if (forceNetwork) null else Media.pathIfCached(this, raw)
        if (cachedPath == null) {
            fetchVoiceThenPlay(m, raw, forceNetwork)
            return
        }
        playVoiceFrom(m, raw, cachedPath)
    }

    private fun playVoiceFrom(m: Msg, raw: String, url: String) {
        val generation = ++voiceGeneration
        val account = Store.lockIdentity
        val mp = MediaPlayer()
        voicePreparing = mp
        PreparedPlayers.preparing(mp)
        try {
            mp.setAudioAttributes(android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build())
            mp.setOnErrorListener { failed, what, extra ->
                if (generation != voiceGeneration) {
                    PreparedPlayers.release(failed)
                    true
                } else {
                    stopVoice()
                    if (voiceHealed.add(raw)) {
                        Ui.hint(this, getString(R.string.media_retry))
                        fetchVoiceThenPlay(m, raw, true)
                    } else {
                        // A decoder failure is not proof of a lost encryption key.
                        Ui.hint(this, getString(R.string.media_load_failed) + " (" + what + "/" + extra + ")")
                    }
                    true
                }
            }
            mp.setOnCompletionListener {
                val done = playingSeq
                stopVoice()
                val i = indexOfSeq(done)
                if (i >= 0) adapter.notifyItemChanged(i)
            }
            mp.setOnPreparedListener { ready ->
                if (generation != voiceGeneration || account != Store.lockIdentity || isFinishing || isDestroyed) {
                    PreparedPlayers.release(ready)
                } else {
                    try {
                        AudioHub.markPrepared(ready)
                        voicePreparing = null
                        player = ready
                        playingSeq = m.seq
                        AudioHub.set(ready, getString(R.string.media_voice), titleView.text.toString(), chatId, titleView.text.toString(), "voice", m.seq)
                        if (!PreparedPlayers.start(ready)) throw IllegalStateException(getString(R.string.media_load_failed))
                        tickVoice()
                        val i = indexOfSeq(m.seq)
                        if (i >= 0) adapter.notifyItemChanged(i)
                    } catch (e: Exception) { stopVoice(); toast(getString(R.string.media_load_failed)) }
                }
            }
            if (url.startsWith("http")) {
                val headers = MediaHttp.headers(url)
                mp.setDataSource(this, Uri.parse(url), headers)
            } else mp.setDataSource(url)
            mp.prepareAsync()
        } catch (e: Exception) {
            stopVoice()
            toast(getString(R.string.media_load_failed))
        }
    }

    private fun tickVoice() {
        // Never cancel the shared handler: it also owns expiry, typing and secret-state work.
        voiceTicker.removeCallbacksAndMessages(null)
        val task = object : Runnable {
            override fun run() {
                if (!PreparedPlayers.isPrepared(player) || playingSeq == 0 || isFinishing || isDestroyed) return
                val i = indexOfSeq(playingSeq)
                if (i >= 0) adapter.notifyItemChanged(i)
                voiceTicker.postDelayed(this, if (App.tier == App.TIER_LOW) 700L else 350L)
            }
        }
        voiceTicker.postDelayed(task,350L)
    }

    inner class MsgAdapter : RecyclerView.Adapter<MsgAdapter.VH>() {

        private val TYPE_IN = 0
        private val TYPE_OUT = 1

        init {
            setHasStableIds(true)
        }

        override fun getItemId(position: Int): Long {
            if (position in messages.indices) {
                val m = messages[position]
                if (m.seq > 0) return m.seq.toLong()
                if (m.at > 0) return m.at
            }
            return position.toLong()
        }

        override fun onViewRecycled(holder: VH) {
            super.onViewRecycled(holder)
            ReactionAnimationEngine.stopAnimation(holder.text)
            NativeBubbleEffects.stop(holder.bubble)
            vnDetach(holder.mediaBox)
            gifDetach(holder.mediaBox)
            holder.itemView.animate().cancel()
            holder.itemView.translationX = 0f
            holder.itemView.translationY = 0f
            holder.itemView.alpha = 1f
        }

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            val text: TextView = v.findViewById(R.id.text)
            val time: TextView = v.findViewById(R.id.time)
            val author: TextView? = v.findViewById(R.id.author)
            val mediaBox: View = v.findViewById(R.id.media_box)
            val mediaImage: ImageView = v.findViewById(R.id.media_image)
            val mediaPlay: ImageView = v.findViewById(R.id.media_play)
            val fileBox: View = v.findViewById(R.id.file_box)
            val fileIcon: ImageView = v.findViewById(R.id.file_icon)
            val fileName: TextView = v.findViewById(R.id.file_name)
            val fileMeta: TextView = v.findViewById(R.id.file_meta)
            val fwdLabel: TextView = v.findViewById(R.id.fwd_label)
            val storyReplyBox: View? = v.findViewById(R.id.story_reply_box)
            val storyReplyThumb: ImageView? = v.findViewById(R.id.story_reply_thumb)
            val storyReplyTitle: TextView? = v.findViewById(R.id.story_reply_title)
            val storyReplyCaption: TextView? = v.findViewById(R.id.story_reply_caption)
            val wallpaperCardBox: View? = v.findViewById(R.id.wallpaper_card_box)
            val wallpaperCardTitle: TextView? = v.findViewById(R.id.wallpaper_card_title)
            val wallpaperCardThumbWrap: FrameLayout? = v.findViewById(R.id.wallpaper_card_thumb_wrap)
            val wallpaperCardThumb: ImageView? = v.findViewById(R.id.wallpaper_card_thumb)
            val wallpaperCardAction: TextView? = v.findViewById(R.id.wallpaper_card_action)
            val tableBox: HorizontalScrollView? = v.findViewById(R.id.table_box)
            val tableLayout: TableLayout? = v.findViewById(R.id.table_layout)
            val replyBox: View = v.findViewById(R.id.reply_box)
            val replyName: TextView = v.findViewById(R.id.reply_name)
            val replyText: TextView = v.findViewById(R.id.reply_text)
            val editedView: TextView = v.findViewById(R.id.edited_view)
            val reactionsRow: LinearLayout = v.findViewById(R.id.reactions_row)
            val commentsStrip: View? = v.findViewById(R.id.comments_strip)
            val commentsCountText: TextView? = v.findViewById(R.id.comments_count_text)
            val bubble: View = v.findViewById(R.id.bubble)
            val daySep: TextView = v.findViewById(R.id.day_sep)
            val unreadSep: TextView = v.findViewById(R.id.unread_sep)
            val serviceSep: TextView = v.findViewById(R.id.service_sep)
            val msgRow: View = v.findViewById(R.id.msg_row)
            val pollBox: LinearLayout = v.findViewById(R.id.poll_box)
            val pollQuestion: TextView = v.findViewById(R.id.poll_question)
            val pollKind: TextView = v.findViewById(R.id.poll_kind)
            val pollOptions: LinearLayout = v.findViewById(R.id.poll_options)
            val pollTotal: TextView = v.findViewById(R.id.poll_total)
            val pollAction: TextView = v.findViewById(R.id.poll_action)
            val voiceBox: LinearLayout = v.findViewById(R.id.voice_box)
            val voicePlay: ImageView = v.findViewById(R.id.voice_play)
            val voiceBar: WaveView = v.findViewById(R.id.voice_bar)
            val voiceTime: TextView = v.findViewById(R.id.voice_time)
            val tick: ImageView? = v.findViewById(R.id.tick)
            val quickShare=ImageButton(v.context).apply {
                setImageResource(R.drawable.ic_quick_share_14024);setColorFilter(Ui.accent(v.context))
                contentDescription=NativeMediaText.text(v.context,"Forward; hold for quick share","هدایت؛ برای اشتراک سریع نگه دارید")
                val d=v.resources.displayMetrics.density;val pad=(6*d).toInt();setPadding(pad,pad,pad,pad)
                background=android.graphics.drawable.GradientDrawable().apply{shape=android.graphics.drawable.GradientDrawable.OVAL;setColor(Accent.col(v.context,R.color.panel2))}
                visibility=View.GONE
            }
            init {
                val d=v.resources.displayMetrics.density;val row=msgRow as? LinearLayout
                row?.addView(quickShare,if(tick!=null)0 else row.childCount,LinearLayout.LayoutParams((28*d).toInt(),(28*d).toInt()).apply{gravity=Gravity.BOTTOM;setMargins((3*d).toInt(),0,(3*d).toInt(),(3*d).toInt())})
                Ui.press(quickShare)
            }
        }

        override fun getItemViewType(position: Int) =
            if (messages[position].out) TYPE_OUT else TYPE_IN

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val layout = if (viewType == TYPE_OUT) R.layout.item_msg_out else R.layout.item_msg_in
            val vh = VH(LayoutInflater.from(parent.context).inflate(layout, parent, false))
            vh.mediaBox.clipToOutline = true
            Ui.paintAccent(vh.itemView)
            return vh
        }

        override fun getItemCount() = messages.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            holder.text.animate().cancel()
            val dens = holder.itemView.resources.displayMetrics.density
            if (holder.itemView.translationX != 0f) {
                holder.itemView.animate().cancel()
                holder.itemView.translationX = 0f
            }
            val body = Store.textSize.toFloat()
            holder.text.textSize = body
            holder.time.textSize = if (body - 4.5f < 9f) 9f else body - 4.5f
            val padV = ((if (Store.compactMode) 1.5f else 3.5f) * dens).toInt()
            if (holder.itemView.paddingTop != padV || holder.itemView.paddingBottom != padV) {
                holder.itemView.setPadding(holder.itemView.paddingLeft, padV, holder.itemView.paddingRight, padV)
            }
            val m = messages[position]
            val outgoing = getItemViewType(position) == TYPE_OUT
            val canShare=!isSecret&&!m.deleted&&!m.pending&&m.seq>0&&!m.mediaOnce&&m.mediaTtl<=0&&m.service.isBlank()
            holder.quickShare.visibility=if(canShare&&!selecting)View.VISIBLE else View.GONE
            (holder.bubble as? BubbleLayout)?.shareSpacePx=if(canShare&&!selecting)(34*dens).toInt() else 0
            holder.quickShare.setColorFilter(Ui.accent(this@ChatActivity))
            holder.quickShare.setOnClickListener{if(canShare&&mayLeaveDevice())pickForwardTargets(listOf(m.seq))}
            holder.quickShare.setOnLongClickListener{
                if(canShare&&!selecting)ShareUi14024.quickShare(this@ChatActivity,chatId,m.seq,m.text,isSecret,m.mediaOnce||m.mediaTtl>0){pickForwardTargets(listOf(m.seq))}
                true
            }
            /* Round video notes, stickers, and up to 4 emojis are "bare": no bubble background, like desktop. */
            val isStandaloneEmoji = !m.deleted && m.mediaUrl == null && m.poll == null && m.fwdName.isBlank() && m.replyTo == 0 && ReactionAnimationEngine.isStandaloneEmoji(m.text)
            val bareShape = !m.deleted && (m.mediaKind == "videonote" || m.mediaKind == "sticker" || isStandaloneEmoji)
            if (bareShape) {
                Ui.surface(holder.bubble, 0)
                holder.bubble.background = null
                holder.bubble.setPadding(0, 0, 0, 0)
                holder.bubble.elevation = 0f
            } else {
                Ui.surface(holder.bubble,
                    when (Store.bubbleStyle) {
                        1 -> if (outgoing) R.drawable.bubble_out_flat else R.drawable.bubble_in_flat
                        2 -> if (outgoing) R.drawable.bubble_out_sharp else R.drawable.bubble_in_sharp
                        else -> if (outgoing) R.drawable.bubble_out else R.drawable.bubble_in
                    }
                )
                if (outgoing) {
                    val ctx = holder.bubble.context
                    if (Store.monoBubble) {
                        Ui.tintBg(holder.bubble, androidx.core.content.ContextCompat.getColor(ctx, R.color.panel3))
                    } else if (Store.accentPick > 0) {
                        Ui.tintBg(holder.bubble, Ui.accent(ctx))
                    }
                }
            }

            holder.time.text = if (m.at > 0) timeFmt.format(Date(m.at)) else ""
            holder.editedView.visibility = if (m.edited && !m.deleted) View.VISIBLE else View.GONE
            if (m.edited) {
                val isEn = Ui.locale(this@ChatActivity).language != "fa"
                holder.editedView.text = if (isEn) "edited" else "ویرایش شده"
            }
            holder.tick?.let { tk ->
                if (!outgoing || m.deleted) {
                    tk.visibility = View.GONE
                } else {
                    tk.visibility = View.VISIBLE
                    tk.setImageResource(
                        when {
                            m.pending -> R.drawable.ic_clock
                            m.seq in 1..readUpTo -> R.drawable.ic_check2
                            else -> R.drawable.ic_check
                        }
                    )
                }
            }

            vnDetach(holder.mediaBox)
            gifDetach(holder.mediaBox)
            holder.mediaImage.alpha = 1f
            val mbd = resources.displayMetrics.density
            val mblp = holder.mediaBox.layoutParams
            if (m.mediaKind == "videonote") {
                val vSide = ((if (App.tier == App.TIER_LOW) 190 else 216) * mbd).toInt()
                mblp.width = vSide
                mblp.height = vSide
                holder.mediaBox.background = null
                holder.mediaBox.outlineProvider = ovalOutline
                holder.mediaBox.clipToOutline = true
                holder.bubble.background = null
                holder.bubble.setPadding(0, 0, 0, 0)
                holder.bubble.elevation = 0f
                val vurl = m.mediaUrl
                if (!m.deleted && !vurl.isNullOrBlank()) {
                    val ready = Media.isCached(this@ChatActivity, vurl)
                    val path = if (ready) Media.pathIfCached(this@ChatActivity, vurl)
                    else if (Store.autoDownload) Api.abs(vurl) else null
                    if (path != null) vnAttach(holder.mediaBox, holder.mediaImage, path, vSide)
                }
            } else {
                val box = mediaFrame(m, mbd)
                val maxMedia=(minOf(resources.getDimensionPixelSize(R.dimen.bubble_max),resources.displayMetrics.widthPixels-(20*mbd).toInt()-(if(canShare)(52*mbd).toInt() else 0))-holder.bubble.paddingLeft-holder.bubble.paddingRight).coerceAtLeast((140*mbd).toInt())
                val fit=minOf(1f,maxMedia.toFloat()/box[0].coerceAtLeast(1))
                mblp.width = (box[0]*fit).toInt()
                mblp.height = (box[1]*fit).toInt()
                Ui.surface(holder.mediaBox, R.drawable.media_bg)
                holder.mediaBox.outlineProvider = roundOutline
                holder.mediaBox.clipToOutline = true
                if (holder.bubble.background == null && !bareShape) {
                    Ui.surface(holder.bubble,
                        if (m.out) R.drawable.bubble_out else R.drawable.bubble_in
                    )
                    holder.bubble.setPadding(
                        (12 * mbd).toInt(), (7 * mbd).toInt(), (12 * mbd).toInt(), (7 * mbd).toInt()
                    )
                    holder.bubble.elevation = if (m.out) 0f else mbd
                }
            }
            holder.mediaBox.layoutParams = mblp

            val peerId = m.authorId
            val peerName = m.author
            holder.author?.setOnClickListener {
                if (selecting) toggleSelect(m)
                else if (!m.out && peerId.isNotBlank() && chatType != "channel") openPeer(peerId, peerName)
            }

            var lastMsgClickTime = 0L
            var singleClickRunnable: Runnable? = null
            val handleBubbleClick = View.OnClickListener {
                if (selecting) {
                    toggleSelect(m)
                    return@OnClickListener
                }
                val eff = m.effect
                if (eff != null) {
                    val effType = eff.optString("type")
                    val effName = MessageEffects.id(eff)
                    if (effType == "bubble") {
                        if (effName == "invisible") {
                            val key = effectKey(m)
                            val reveal = holder.text.alpha < 0.5f
                            if (reveal) revealedEffects.add(key) else revealedEffects.remove(key)
                            holder.text.animate().alpha(if (reveal) 1f else 0.08f).setDuration(240L).start()
                        } else {
                            ReactionAnimationEngine.playBubbleEffect(holder.bubble, effName)
                        }
                    } else if (effType == "screen") {
                        ReactionAnimationEngine.playScreenEffect(this@ChatActivity, effName, holder.bubble, m.text)
                    }
                    return@OnClickListener
                }
                val now = System.currentTimeMillis()
                if (now - lastMsgClickTime < 320L && !m.deleted && m.seq > 0) {
                    singleClickRunnable?.let { r -> holder.bubble.removeCallbacks(r) }
                    singleClickRunnable = null
                    lastMsgClickTime = 0L
                    val qRx = Store.quickReaction
                    holder.bubble.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                    ReactionAnimationEngine.burstEffect(this@ChatActivity, holder.bubble, qRx, isLarge = true)
                    toggleReaction(m.seq, qRx)
                    return@OnClickListener
                }
                lastMsgClickTime = now
                singleClickRunnable?.let { r -> holder.bubble.removeCallbacks(r) }
                val r = Runnable {
                    singleClickRunnable = null
                    if (!isFinishing && !isDestroyed) {
                        showMsgPop(m, holder.bubble)
                    }
                }
                singleClickRunnable = r
                holder.bubble.postDelayed(r, 270L)
            }

            val svcRow = m.service.isNotBlank()
            holder.itemView.setOnLongClickListener {
                if (svcRow) return@setOnLongClickListener false
                if (selecting) toggleSelect(m) else showMsgPop(m, holder.bubble)
                true
            }
            if (svcRow) {
                holder.itemView.setOnClickListener(null)
                holder.itemView.isClickable = false
                holder.bubble.setOnClickListener(null)
                holder.bubble.isClickable = false
            } else if (selecting) {
                holder.itemView.setOnClickListener { toggleSelect(m) }
                holder.bubble.setOnClickListener { toggleSelect(m) }
            } else {
                holder.itemView.setOnClickListener(handleBubbleClick)
                holder.bubble.setOnClickListener(handleBubbleClick)
                holder.bubble.setOnLongClickListener {
                    if (selecting) toggleSelect(m) else showMsgPop(m, holder.bubble)
                    true
                }
            }
            val marked = (selecting && selected.contains(m.seq)) || m.seq == flashSeq
            holder.itemView.setBackgroundColor(
                if (marked) Accent.col(this@ChatActivity, R.color.accent_soft) else 0
            )

            if (isStandaloneEmoji) {
                Ui.surface(holder.bubble, 0)
                holder.bubble.background = null
                holder.bubble.elevation = 0f
                holder.bubble.setPadding(0, 0, 0, 0)
                holder.text.visibility = View.VISIBLE
                holder.text.alpha = 1f
                val count = ReactionAnimationEngine.emojiCount(m.text)
                holder.text.textSize = when (count) {
                    1 -> 48f
                    2 -> 40f
                    3 -> 34f
                    else -> 28f
                }
                Emoji.applyInto(holder.text, m.text)
                ReactionAnimationEngine.animateStandalone(holder.text, m.text)

                val handleEmojiClick = View.OnClickListener {
                    if (selecting) {
                        toggleSelect(m)
                    } else {
                        ReactionAnimationEngine.animateStandalone(holder.text, m.text)
                        ReactionAnimationEngine.burstEffect(this@ChatActivity, holder.text, m.text.trim(), isLarge = true)
                        try {
                            if (chatId.isNotBlank()) lifecycleScope.launch(Dispatchers.IO) {
                                try { Api.typing(chatId, "effect") } catch (_: Exception) {}
                            }
                        } catch (_: Exception) {}
                    }
                }
                holder.text.setOnClickListener(handleEmojiClick)
                holder.bubble.setOnClickListener(handleEmojiClick)
                holder.text.setOnLongClickListener {
                    if (selecting) toggleSelect(m) else showMsgPop(m, holder.bubble)
                    true
                }
                holder.bubble.setOnLongClickListener {
                    if (selecting) toggleSelect(m) else showMsgPop(m, holder.bubble)
                    true
                }
            } else {
                ReactionAnimationEngine.stopAnimation(holder.text)
                holder.text.setOnClickListener(handleBubbleClick)
                holder.text.setOnLongClickListener {
                    if (selecting) toggleSelect(m) else showMsgPop(m, holder.bubble)
                    true
                }
                holder.text.textSize = body
                val sr = m.storyReply
                val isStoryReply = sr != null || m.text.startsWith("[Story Reply]:")
                val cleanText = if (m.text.startsWith("[Story Reply]:")) m.text.removePrefix("[Story Reply]:").trim() else m.text
                if (m.deleted) {
                    holder.tableBox?.visibility = View.GONE
                    holder.text.visibility = View.VISIBLE
                    holder.text.text = getString(R.string.deleted_message)
                    holder.text.alpha = 0.6f
                } else {
                    val textAfterTable = bindTable(holder, cleanText)
                    if (textAfterTable.isBlank()) {
                        holder.text.visibility = View.GONE
                        holder.text.alpha = 1f
                    } else {
                        holder.text.visibility = View.VISIBLE
                        holder.text.alpha = 1f
                        /* Service notices arrive pre-rendered in Persian from the
                           server, so they are re-composed from string resources and
                           follow the app language like every other label. */
                        Markup.applyInto(
                            holder.text,
                            translated[m.seq] ?: Notice.localize(this@ChatActivity, textAfterTable)
                        ) { uname -> openByUsername(uname) }
                    }
                }
            }

            if (m.fwdName.isNotBlank() && !m.deleted) {
                holder.fwdLabel.visibility = View.VISIBLE
                val d = resources.displayMetrics.density
                val side = (22 * d).toInt()
                val initial = m.fwdName.trim().take(1).uppercase()
                val initialIcon = fwdAvatarCache.getOrPut(initial) {
                    val fallbackBmp = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888)
                    val canvas = android.graphics.Canvas(fallbackBmp)
                    val pCircle = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                        color = Accent.col(this@ChatActivity, R.color.panel2)
                    }
                    canvas.drawCircle(side / 2f, side / 2f, side / 2f, pCircle)
                    val pText = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                        color = Ui.accent(this@ChatActivity)
                        textSize = 12f * d
                        typeface = android.graphics.Typeface.DEFAULT_BOLD
                        textAlign = android.graphics.Paint.Align.CENTER
                    }
                    val yPos = (side / 2f - (pText.descent() + pText.ascent()) / 2f)
                    canvas.drawText(initial, side / 2f, yPos, pText)
                    androidx.core.graphics.drawable.RoundedBitmapDrawableFactory.create(resources, fallbackBmp).apply {
                        isCircular = true
                        setBounds(0, 0, side, side)
                    }
                }
                holder.fwdLabel.compoundDrawablePadding = (8 * d).toInt()
                holder.fwdLabel.setCompoundDrawablesRelative(initialIcon, null, null, null)

                holder.fwdLabel.text = getString(R.string.forwarded_from) + " " + m.fwdName
                holder.fwdLabel.tag = m.fwdAvatar
                holder.fwdLabel.setOnClickListener {
                    if (selecting) toggleSelect(m)
                    else if (m.fwdUserId.isNotBlank()) ShareUi14024.contact(this@ChatActivity, JSONObject().put("id", m.fwdUserId).put("name", m.fwdName).put("avatar", m.fwdAvatar))
                }
                if (m.fwdAvatar.isNotBlank()) Media.run {
                    val image = Media.loadFull(this@ChatActivity, m.fwdAvatar, 96)
                    if (image != null) runOnUiThread {
                        if (holder.fwdLabel.tag == m.fwdAvatar) {
                            val small = android.graphics.Bitmap.createScaledBitmap(image, side, side, true)
                            val icon = androidx.core.graphics.drawable.RoundedBitmapDrawableFactory.create(resources, small).apply {
                                isCircular = true
                                setBounds(0, 0, side, side)
                            }
                            holder.fwdLabel.compoundDrawablePadding = (8 * d).toInt()
                            holder.fwdLabel.setCompoundDrawablesRelative(icon, null, null, null)
                        }
                    }
                }
            } else {
                holder.fwdLabel.visibility = View.GONE
            }

            val wo = m.wallpaperOffer
            if (wo != null && !m.deleted && holder.wallpaperCardBox != null) {
                holder.wallpaperCardBox.visibility = View.VISIBLE
                holder.text.visibility = View.GONE
                val isEn = Ui.locale(this@ChatActivity).language == "en"
                val wpId = wo.optString("wallpaperId")
                val isBlur = wo.optBoolean("blur", false)
                val isMotion = wo.optBoolean("motion", false)
                val authorTitle = if (outgoing) {
                    if (isEn) "You set a new wallpaper for this chat" else "شما پس‌زمینه جدیدی برای این گفتگو تنظیم کردید"
                } else {
                    if (isEn) "${m.author} set a new wallpaper for this chat" else "${m.author} پس‌زمینه جدیدی برای این گفتگو تنظیم کرد"
                }
                holder.wallpaperCardTitle?.text = authorTitle
                holder.wallpaperCardTitle?.setTextColor(Color.WHITE)
                holder.wallpaperCardAction?.apply {
                    text = if (isEn) "VIEW WALLPAPER" else "مشاهده پس‌زمینه"
                    setTextColor(Color.WHITE)
                    typeface = android.graphics.Typeface.DEFAULT_BOLD
                    background = ContextCompat.getDrawable(this@ChatActivity, R.drawable.pill_blue_btn)
                }

                val isRemoteImage = wpId.startsWith("http://") || wpId.startsWith("https://") || wpId.startsWith("/uploads/") || wpId.startsWith("uploads/")
                if (isRemoteImage && holder.wallpaperCardThumb != null) {
                    Media.into(holder.wallpaperCardThumb, wpId, 240)
                } else {
                    val thumbDrawable = WallpaperManager.drawableFor(this@ChatActivity, wpId, isBlur)
                    holder.wallpaperCardThumb?.setImageDrawable(thumbDrawable)
                }
                val d = resources.displayMetrics.density
                holder.wallpaperCardThumbWrap?.outlineProvider = object : android.view.ViewOutlineProvider() {
                    override fun getOutline(view: View, outline: android.graphics.Outline) {
                        outline.setOval(0, 0, view.width, view.height)
                    }
                }
                holder.wallpaperCardThumbWrap?.clipToOutline = true
                holder.wallpaperCardThumbWrap?.foreground = android.graphics.drawable.GradientDrawable().apply {
                    shape = android.graphics.drawable.GradientDrawable.OVAL
                    setStroke((2 * d).toInt(), Color.parseColor("#88FFFFFF"))
                }

                val openPreviewAction = View.OnClickListener {
                    ChatWallpaperController.openWallpaperPreview(
                        this@ChatActivity,
                        lifecycleScope,
                        chatId,
                        chatTitleText,
                        wpId
                    ) {
                        applyWallpaper()
                    }
                }
                holder.wallpaperCardAction?.setOnClickListener(openPreviewAction)
                holder.wallpaperCardBox.setOnClickListener(openPreviewAction)
            } else {
                holder.wallpaperCardBox?.visibility = View.GONE
            }

            val sr = m.storyReply
            val isStoryReplyMsg = sr != null || m.text.startsWith("[Story Reply]:")
            if (isStoryReplyMsg && !m.deleted) {
                holder.storyReplyBox?.visibility = View.VISIBLE
                val isEn = Ui.locale(this@ChatActivity).language == "en"
                val uName = sr?.optString("userName")?.ifBlank { sr?.optString("userId") } ?: m.author
                holder.storyReplyTitle?.text = (if (isEn) "Story" else "استوری") + if (uName.isNotBlank()) " · $uName" else ""
                val cap = sr?.optString("caption")?.ifBlank { if (isEn) "Story Reply" else "پاسخ به استوری" } ?: (if (isEn) "Story Reply" else "پاسخ به استوری")
                holder.storyReplyCaption?.text = cap
                val thumbUrl = sr?.optString("mediaUrl") ?: ""
                if (thumbUrl.isNotBlank() && holder.storyReplyThumb != null) {
                    holder.storyReplyThumb.visibility = View.VISIBLE
                    Media.into(holder.storyReplyThumb, thumbUrl, 96)
                } else {
                    holder.storyReplyThumb?.visibility = View.GONE
                }
                holder.storyReplyBox?.setOnClickListener {
                    StoryViewerActivity.launch(this@ChatActivity, 0, 0, it)
                }
            } else {
                holder.storyReplyBox?.visibility = View.GONE
            }

            if (m.replyTo > 0 && !m.deleted) {
                holder.replyBox.visibility = View.VISIBLE
                val ri = indexOfSeq(m.replyTo)
                if (ri >= 0) {
                    val src = messages[ri]
                    holder.replyName.text =
                        if (src.author.isNotBlank()) src.author else getString(R.string.reply_to_label)
                    Emoji.applyInto(holder.replyText, previewOf(src))
                } else {
                    holder.replyName.text = getString(R.string.reply_to_label)
                    holder.replyText.text = ""
                }
                val target = m.replyTo
                holder.replyBox.setOnClickListener { jumpTo(target) }
            } else {
                holder.replyBox.visibility = View.GONE
            }

            bindPoll(holder, m)
            /* v14.0.89: link preview card under the text */
            val lp = m.preview
            if (lp != null && !m.deleted && !isSecret && m.mediaUrl.isNullOrBlank() &&
                m.poll == null && holder.text.visibility == View.VISIBLE
            ) {
                LinkCard.bind(holder.bubble as? ViewGroup, holder.text, lp, outgoing)
            } else {
                LinkCard.hide(holder.bubble as? ViewGroup)
            }
            val trSeq = m.seq
            TranslateNote.bind(
                holder.bubble as? ViewGroup, holder.text,
                !m.deleted && translated.containsKey(trSeq) && holder.text.visibility == View.VISIBLE
            ) {
                translated.remove(trSeq)
                val at = indexOfSeq(trSeq)
                if (at >= 0) notifyItemChanged(at)
            }
            bindReactions(holder, m)
            bindComments(holder, m)
            bindStickersAndEffects(holder, m)
            bindDividers(holder, m)
            bindShape(holder, m)

            holder.author?.let {
                if (!m.out && m.author.isNotBlank() && chatType == "group") {
                    it.visibility = View.VISIBLE
                    val role=chatRow?.optJSONObject("titles")?.optString(m.authorId,"")?:""
                    val badgeText = if (m.authorBadge.isNotBlank()) " " + m.authorBadge else ""
                    val authorDisplay = m.author + badgeText + (if(role.isNotBlank())" · "+role else "")
                    Emoji.applyInto(it, authorDisplay)
                    it.setTextColor(Ui.accent(this@ChatActivity))
                    val isAuthorVerified = m.authorId == "sysbot" || m.authorId == "iamamir" || m.author == "iamamir"
                    if (isAuthorVerified) {
                        val dVer = ContextCompat.getDrawable(this@ChatActivity, R.drawable.ic_verified)?.apply {
                            val s = (13 * mbd).toInt()
                            setBounds(0, 0, s, s)
                        }
                        it.setCompoundDrawablesRelative(null, null, dVer, null)
                        it.compoundDrawablePadding = (4 * mbd).toInt()
                    } else {
                        it.setCompoundDrawablesRelative(null, null, null, null)
                    }
                } else {
                    it.visibility = View.GONE
                }
            }

            clearAlbumInBox(holder)
            val isAlbum = !m.deleted && (m.mediaKind == "album" || (m.mediaItems != null && m.mediaItems.length() > 0))
            if (isAlbum) {
                holder.fileBox.visibility = View.GONE
                holder.mediaBox.visibility = View.VISIBLE
                holder.mediaPlay.visibility = View.GONE
                renderAlbumInBox(holder, m)
                return
            }

            val url = if (m.deleted) null else m.mediaUrl
            if (url == null) {
                holder.mediaBox.visibility = View.GONE
                holder.fileBox.visibility = View.GONE
                holder.voiceBox.visibility = View.GONE
                gifBadge(holder, false)
                return
            }
            if (m.mediaKind != "voice") holder.voiceBox.visibility = View.GONE

            when (m.mediaKind) {
                "story_share" -> {
                    holder.fileBox.visibility = View.GONE
                    holder.mediaBox.visibility = View.VISIBLE
                    holder.mediaPlay.visibility = View.GONE
                    gifBadge(holder, false)
                    holder.mediaImage.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                    holder.mediaImage.layoutParams = holder.mediaImage.layoutParams.apply {
                        width = ViewGroup.LayoutParams.MATCH_PARENT
                        height = (220 * dens).toInt()
                    }
                    val px = 480
                    Media.into(holder.mediaImage, url, px, true)
                    holder.mediaBox.setOnClickListener {
                        if (selecting) {
                            toggleSelect(m)
                        } else {
                            val rawMed = m.rawMedia
                            val sId = rawMed?.optString("storyId") ?: ""
                            val uId = rawMed?.optString("storyUserId") ?: m.authorId
                            val uName = rawMed?.optString("storyUserName") ?: m.author
                            val uAvatar = rawMed?.optString("storyUserAvatar") ?: ""
                            val sItem = StoryItem(
                                id = sId.ifBlank { "story_" + m.seq },
                                userId = uId,
                                userName = uName,
                                userAvatar = uAvatar,
                                mediaUrl = url,
                                mediaKind = if (url.endsWith(".mp4")) "video" else "image",
                                caption = m.text,
                                duration = 5,
                                createdAt = m.at,
                                expiresAt = m.at + 86400000L,
                                viewsCount = 0,
                                isViewed = true,
                                likesCount = 0,
                                isLiked = false
                            )
                            val group = UserStoryGroup(
                                userId = uId,
                                userName = uName,
                                userAvatar = uAvatar,
                                stories = mutableListOf(sItem),
                                hasUnread = false
                            )
                            StoryViewerActivity.activeGroups = listOf(group)
                            StoryViewerActivity.launch(this@ChatActivity, 0, 0, it)
                        }
                    }
                }
                "image", "sticker", "gif" -> {
                    holder.fileBox.visibility = View.GONE
                    holder.mediaBox.visibility = View.VISIBLE
                    holder.mediaPlay.visibility = View.GONE
                    gifBadge(holder, m.mediaKind == "gif")
                    holder.mediaImage.scaleType =
                        if (m.mediaW > 0 && m.mediaH > 0) android.widget.ImageView.ScaleType.FIT_CENTER
                        else android.widget.ImageView.ScaleType.CENTER_CROP
                    holder.mediaImage.layoutParams = holder.mediaImage.layoutParams.apply {
                        width = ViewGroup.LayoutParams.MATCH_PARENT
                        height = ViewGroup.LayoutParams.MATCH_PARENT
                    }
                    holder.mediaImage.clipToOutline = false
                    holder.mediaImage.outlineProvider = null
                    val px = if (App.tier == App.TIER_LOW) 480 else 720
                    val cached = Media.isCached(this@ChatActivity, url)
                    if (!Store.autoDownload && !cached && m.mediaKind != "sticker") {
                        val cover = Media.blurCover(m.blur, 24)
                        if (cover != null) {
                            holder.mediaImage.background = null
                            holder.mediaImage.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                            holder.mediaImage.setImageBitmap(cover)
                        } else {
                            holder.mediaImage.setImageDrawable(null)
                            Ui.surface(holder.mediaImage, R.drawable.media_bg)
                        }
                        holder.mediaPlay.visibility = View.VISIBLE
                        holder.mediaPlay.setImageResource(R.drawable.ic_download)
                        holder.mediaPlay.alpha = 0.92f
                        val hint = mediaHint(holder, true)
                        if (hint != null) hint.text = hintFor(m)
                        holder.mediaBox.setOnClickListener {
                            if (selecting) {
                                toggleSelect(m)
                            } else {
                                holder.mediaPlay.visibility = View.GONE
                                holder.mediaImage.background = null
                                mediaHint(holder, false)
                                if (m.mediaKind == "gif") bindGif(holder, url, px, true)
                                else Media.into(holder.mediaImage, url, px, true)
                            }
                        }
                    } else {
                        mediaHint(holder, false)
                        holder.mediaImage.background = null
                        if (m.mediaKind == "gif") bindGif(holder, url, px, false)
                        else Media.into(holder.mediaImage, url, px)
                        holder.mediaBox.setOnClickListener {
                            if (selecting) toggleSelect(m)
                            else if (m.mediaKind != "sticker") openViewer(m, holder.mediaImage)
                        }
                    }
                }
                "video", "videonote" -> {
                    val round = m.mediaKind == "videonote"
                    holder.fileBox.visibility = View.GONE
                    holder.mediaBox.visibility = View.VISIBLE
                    gifBadge(holder, false)
                    holder.mediaPlay.visibility = if (round) View.GONE else View.VISIBLE
                    holder.mediaPlay.setImageResource(R.drawable.ic_play)
                    if (!round) holder.mediaImage.setImageBitmap(null)
                    val side = (if (App.tier == App.TIER_LOW) 190 else 216) * resources.displayMetrics.density
                    val lp = holder.mediaImage.layoutParams
                    if (round) {
                        lp.width = side.toInt()
                        lp.height = side.toInt()
                        holder.mediaImage.layoutParams = lp
                        holder.mediaImage.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                        holder.mediaImage.clipToOutline = true
                        holder.mediaImage.outlineProvider = ovalOutline
                    } else {
                        lp.width = ViewGroup.LayoutParams.MATCH_PARENT
                        lp.height = ViewGroup.LayoutParams.MATCH_PARENT
                        holder.mediaImage.layoutParams = lp
                        holder.mediaImage.scaleType =
                            if (m.mediaW > 0 && m.mediaH > 0) android.widget.ImageView.ScaleType.FIT_CENTER
                            else android.widget.ImageView.ScaleType.CENTER_CROP
                        holder.mediaImage.clipToOutline = false
                        holder.mediaImage.outlineProvider = null
                    }
                    val vCached = Media.isCached(this@ChatActivity, url)
                    if (!Store.autoDownload && !vCached) {
                        val cover = Media.blurCover(m.blur, if (round) 20 else 24)
                        if (cover != null) {
                            holder.mediaImage.background = null
                            holder.mediaImage.setImageBitmap(cover)
                        } else {
                            holder.mediaImage.setImageBitmap(null)
                            Ui.surface(holder.mediaImage, R.drawable.media_bg)
                        }
                        holder.mediaPlay.visibility = View.VISIBLE
                        holder.mediaPlay.setImageResource(R.drawable.ic_download)
                        holder.mediaPlay.alpha = 0.92f
                        val vHint = mediaHint(holder, true)
                        if (vHint != null) vHint.text = hintFor(m)
                        holder.mediaBox.setOnClickListener {
                            if (selecting) {
                                toggleSelect(m)
                            } else {
                                mediaHint(holder, false)
                                holder.mediaImage.background = null
                                holder.mediaPlay.setImageResource(R.drawable.ic_play)
                                Media.frameInto(holder.mediaImage, url, if (round) 320 else 480, true)
                                if (round) playVideoNote(m) else openViewer(m, holder.mediaImage)
                            }
                        }
                    } else {
                        mediaHint(holder, false)
                        holder.mediaImage.background = null
                        Media.frameInto(holder.mediaImage, url, if (round) 320 else 480)
                        holder.mediaBox.setOnClickListener {
                            if (selecting) toggleSelect(m)
                            else if (round) vnTap(holder.mediaBox, m)
                            else openViewer(m, holder.mediaImage)
                        }
                    }
                }
                "voice" -> {
                    holder.mediaBox.visibility = View.GONE
                    holder.fileBox.visibility = View.GONE
                    gifBadge(holder, false)
                    bindVoice(holder, m)
                }
                else -> {
                    holder.mediaBox.visibility = View.GONE
                    holder.fileBox.visibility = View.VISIBLE
                    gifBadge(holder, false)
                    val isMusic = isMusicMsg(m)
                    val isAudio = isMusic || m.mediaKind == "voice"
                    val cached = Media.isCached(this@ChatActivity, url)
                    holder.fileIcon.setImageResource(
                        if (!cached && !Store.autoDownload) R.drawable.ic_download
                        else if (isMusic) R.drawable.ic_music
                        else if (isAudio) R.drawable.ic_mic
                        else R.drawable.ic_file
                    )
                    holder.fileName.text = if (m.mediaName.isNotBlank()) m.mediaName
                    else getString(if (isAudio) R.string.media_voice else R.string.media_file)
                    holder.fileMeta.text =
                        if (!cached && !Store.autoDownload) (Media.humanSize(m.mediaSize) + " · " + (if (Ui.locale(this@ChatActivity).language == "en") "Download" else "دریافت"))
                        else if (isMusic) trackMeta(m)
                        else Media.humanSize(m.mediaSize)
                    holder.fileBox.setOnClickListener {
                        if (selecting) toggleSelect(m)
                        else if (!cached && !Store.autoDownload) {
                            holder.fileIcon.animate().rotationBy(360f).setDuration(500).start()
                            Media.warm(this@ChatActivity, url) {
                                runOnUiThread { adapter.notifyItemChanged(holder.bindingAdapterPosition) }
                            }
                        }
                        else if (isMusic) showPlayer(m)
                        else openExternally(url, m.mediaKind, m.mediaName)
                    }
                }
            }
            spoilerCover(holder, m)
        }

        private fun spoilerCover(holder: VH, m: Msg): Boolean {
            val box = holder.mediaBox as? FrameLayout ?: return false
            var ov = box.findViewWithTag<View>("spo-cover") as? FrameLayout
            /* A timed picture is covered exactly like a spoiler until it is
               opened: blurred in the conversation, clear only inside the
               viewer while its clock runs. The sender's own copy stays plain,
               since hiding a picture from the person who sent it is pointless. */
            val timed = m.mediaOnce && !m.out && !Store.timedBurned(chatId, m.seq)
            val want = (m.mediaSpoiler || timed) && !m.deleted && !spoilerOpen.contains(m.seq) &&
                (m.mediaKind == "image" || m.mediaKind == "gif" || m.mediaKind == "video")
            if (!want) {
                if (ov != null) ov.visibility = View.GONE
                return false
            }
            val d = resources.displayMetrics.density
            if (ov == null) {
                val nv = FrameLayout(this@ChatActivity)
                nv.tag = "spo-cover"
                nv.layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                val back = android.widget.ImageView(this@ChatActivity)
                back.tag = "spo-back"
                back.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                back.layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                nv.addView(back)
                val lab = TextView(this@ChatActivity)
                lab.tag = "spo-lab"
                lab.text = getString(R.string.spoiler_reveal)
                lab.textSize = 12f
                lab.setTextColor(0xFFFFFFFF.toInt())
                Ui.surface(lab, R.drawable.day_pill)
                lab.setPadding((10 * d).toInt(), (4 * d).toInt(), (10 * d).toInt(), (4 * d).toInt())
                lab.setTag(R.id.tag_accent_skip, true)
                val llp = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT
                )
                llp.gravity = android.view.Gravity.CENTER
                lab.layoutParams = llp
                nv.addView(lab)
                box.addView(nv)
                ov = nv
            }
            ov.findViewWithTag<TextView>("spo-lab")?.text =
                if (timed) getString(R.string.once_hint) else getString(R.string.spoiler_reveal)
            val back = ov.findViewWithTag<android.widget.ImageView>("spo-back")
            if (back != null) {
                val cover = Media.blurCover(m.blur, if (timed) 20 else 12)
                if (cover != null) {
                    back.setImageBitmap(cover)
                    back.background = null
                } else {
                    back.setImageDrawable(null)
                    Ui.surface(back, R.drawable.media_bg)
                }
            }
            ov.visibility = View.VISIBLE
            ov.bringToFront()
            box.setOnClickListener {
                if (selecting) {
                    toggleSelect(m)
                } else if (timed) {
                    /* The cover is left in place: a timed picture is only ever
                       shown full screen, where its countdown lives. */
                    openViewer(m, box)
                } else {
                    spoilerOpen.add(m.seq)
                    val pos = holder.bindingAdapterPosition
                    if (pos != RecyclerView.NO_POSITION) notifyItemChanged(pos)
                }
            }
            return true
        }

        private fun mediaHint(holder: VH, show: Boolean): TextView? {
            val box = holder.mediaBox as? FrameLayout ?: return null
            var tv: TextView? = box.findViewWithTag<TextView>("dl-hint")
            if (!show) {
                if (tv != null) tv.visibility = View.GONE
                return null
            }
            if (tv == null) {
                val d = resources.displayMetrics.density
                val nv = TextView(this@ChatActivity)
                nv.tag = "dl-hint"
                nv.textSize = 12f
                nv.setTextColor(0xFFFFFFFF.toInt())
                nv.setShadowLayer(4f, 0f, 1f, 0xB3000000.toInt())
                val lp = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT
                )
                lp.gravity = android.view.Gravity.CENTER_HORIZONTAL or android.view.Gravity.BOTTOM
                lp.bottomMargin = (10 * d).toInt()
                nv.layoutParams = lp
                box.addView(nv)
                tv = nv
            }
            tv.visibility = View.VISIBLE
            return tv
        }

        private fun gifBadge(holder: VH, show: Boolean): TextView? {
            val box = holder.mediaBox as? FrameLayout ?: return null
            var tv: TextView? = box.findViewWithTag<TextView>("gif-badge")
            if (!show) {
                if (tv != null) tv.visibility = View.GONE
                return null
            }
            if (tv == null) {
                val d = resources.displayMetrics.density
                val nv = TextView(this@ChatActivity)
                nv.tag = "gif-badge"
                nv.text = "GIF"
                nv.textSize = 10f
                nv.setTypeface(nv.typeface, android.graphics.Typeface.BOLD)
                nv.setTextColor(0xFFFFFFFF.toInt())
                Ui.surface(nv, R.drawable.day_pill)
                nv.setPadding((6 * d).toInt(), (2 * d).toInt(), (6 * d).toInt(), (2 * d).toInt())
                nv.setTag(R.id.tag_accent_skip, true)
                val lp = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT
                )
                lp.gravity = android.view.Gravity.TOP or android.view.Gravity.START
                lp.topMargin = (6 * d).toInt()
                lp.marginStart = (6 * d).toInt()
                nv.layoutParams = lp
                box.addView(nv)
                tv = nv
            }
            tv.visibility = View.VISIBLE
            tv.bringToFront()
            return tv
        }

        private fun hintFor(m: Msg): String {
            val label = when (m.mediaKind) {
                "image" -> getString(R.string.media_photo)
                "video", "videonote" -> getString(R.string.media_video)
                "gif" -> "GIF"
                else -> getString(R.string.media_file)
            }
            return if (m.mediaSize > 0L) label + " · " + Media.humanSize(m.mediaSize) else label
        }

        private fun bindTable(holder: VH, text: String): String {
            if (!text.contains("|")) {
                holder.tableBox?.visibility = View.GONE
                return text
            }
            val tblBox = holder.tableBox ?: return text
            val tblLayout = holder.tableLayout ?: return text
            tblLayout.removeAllViews()

            val lines = text.split("\n")
            val tableLines = ArrayList<String>()
            val nonTableLines = ArrayList<String>()
            var inTable = false

            for (rawLine in lines) {
                val line = rawLine.trim()
                if (line.startsWith("|") && line.endsWith("|")) {
                    tableLines.add(line)
                    inTable = true
                } else if (line.isEmpty() && inTable) {
                    // skip empty lines between rows
                } else {
                    inTable = false
                    nonTableLines.add(rawLine)
                }
            }

            if (tableLines.size < 2) {
                tblBox.visibility = View.GONE
                return text
            }

            val d = holder.itemView.resources.displayMetrics.density
            fun px(v: Float) = (v * d).toInt()

            tblBox.visibility = View.VISIBLE
            tblBox.background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 10f * d
                setStroke(px(1f), Color.parseColor("#33FFFFFF"))
                setColor(Color.parseColor("#15000000"))
            }

            var isHeader = true
            for (tLine in tableLines) {
                if (tLine.matches(Regex("^\\|[-:\\s|]+\\|$"))) {
                    isHeader = false
                    continue
                }
                val rawCells = tLine.split("|")
                if (rawCells.size < 3) continue
                val cells = rawCells.subList(1, rawCells.size - 1).map { it.trim() }

                val row = TableRow(holder.itemView.context).apply {
                    setPadding(px(4f), px(3f), px(4f), px(3f))
                    if (isHeader) {
                        background = android.graphics.drawable.GradientDrawable().apply {
                            cornerRadius = 6f * d
                            setColor(Accent.col(context, R.color.panel2))
                        }
                    }
                }

                for (cellText in cells) {
                    val tv = TextView(holder.itemView.context).apply {
                        setPadding(px(8f), px(6f), px(8f), px(6f))
                        textSize = 13.5f
                        if (isHeader) {
                            setTypeface(typeface, android.graphics.Typeface.BOLD)
                            setTextColor(Ui.accent(context))
                        } else {
                            setTextColor(ContextCompat.getColor(context, R.color.text))
                        }
                        gravity = Gravity.CENTER_VERTICAL or Gravity.START
                        Emoji.applyInto(this, cellText)
                    }
                    row.addView(tv)
                }
                tblLayout.addView(row)
                isHeader = false
            }

            return nonTableLines.joinToString("\n").trim()
        }

        private fun bindVoice(holder: VH, m: Msg) {
            holder.voiceBox.visibility = View.VISIBLE
            val active = playingSeq == m.seq
            holder.voicePlay.setImageResource(if (active) R.drawable.ic_pause else R.drawable.ic_play)
            val total = if (m.duration > 0) m.duration else 0
            var pos = 0
            if (active) {
                val p = player
                if (p != null) {
                    try {
                        pos = p.currentPosition / 1000
                    } catch (e: Exception) {
                    }
                }
            }
            holder.voiceBar.seed = m.seq
            holder.voiceBar.doneColor = (if (m.out) ContextCompat.getColor(this@ChatActivity, R.color.on_accent) else Ui.accent(this@ChatActivity))
            holder.voiceBar.restColor = Accent.col(
                this@ChatActivity, if (m.out) R.color.time_out else R.color.divider
            )
            holder.voiceBar.progress = if (total > 0) (pos * 100 / total).coerceIn(0, 100) else 0
            holder.voiceTime.text = if (active) clockOf(pos) + " / " + clockOf(total) else clockOf(total)
            holder.voicePlay.setOnClickListener {
                Ui.pop(holder.voicePlay)
                toggleVoice(m)
            }
        }

        private fun bindPoll(holder: VH, m: Msg) {
            val poll = if (m.deleted) null else m.poll
            if (poll == null) {
                holder.pollBox.visibility = View.GONE
                return
            }
            holder.pollBox.visibility = View.VISIBLE
            holder.pollQuestion.text = poll.optString("question", "")

            val quiz = poll.optBoolean("quiz", false)
            val closed = poll.optBoolean("closed", false)
            val multiple = poll.optBoolean("multiple", false)
            val anonymous = poll.optBoolean("anonymous", true)
            val total = poll.optInt("total", 0)
            val counts = poll.optJSONArray("counts")
            val options = poll.optJSONArray("options")
            val my = poll.optJSONArray("my")
            val answer = if (poll.has("quizAnswer")) poll.optInt("quizAnswer", -1) else -1

            val mine = ArrayList<Int>()
            if (my != null) for (i in 0 until my.length()) mine.add(my.optInt(i, -1))

            val kindLabel = StringBuilder()
            kindLabel.append(getString(if (quiz) R.string.quiz_title else R.string.poll_title))
            kindLabel.append(" \u00b7 ")
            kindLabel.append(getString(if (anonymous) R.string.poll_anonymous_note else R.string.poll_public_note))
            if (closed) {
                kindLabel.append(" \u00b7 ")
                kindLabel.append(getString(R.string.poll_closed))
            }
            holder.pollKind.text = kindLabel.toString()

            val showResults = closed || mine.isNotEmpty()

            // Bubble aware palette: an outgoing bubble is solid accent, so the
            // option labels and bars must be white instead of the dark theme text.
            val mainColor = ContextCompat.getColor(
                this@ChatActivity, if (m.out) R.color.text_out else R.color.text
            )
            val softColor = Accent.col(
                this@ChatActivity, if (m.out) R.color.time_out else R.color.sub
            )
            val pickColor = if (m.out) mainColor else
                Ui.accent(this@ChatActivity)
            val barRes = if (m.out) R.drawable.poll_bar_out else R.drawable.poll_bar
            holder.pollKind.setTextColor(softColor)
            holder.pollTotal.setTextColor(softColor)
            holder.pollAction.setTextColor(pickColor)
            val dp = resources.displayMetrics.density

            holder.pollOptions.removeAllViews()
            if (options != null) for (i in 0 until options.length()) {
                val label = options.optString(i, "")
                val count = counts?.optInt(i, 0) ?: 0
                val pct = if (total > 0) count * 100 / total else 0
                val chosen = mine.contains(i)

                val row = LinearLayout(this@ChatActivity)
                row.orientation = LinearLayout.VERTICAL
                val pad = (7 * dp).toInt()
                row.setPadding(pad, pad, pad, pad)
                val rowLp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                rowLp.bottomMargin = (2 * dp).toInt()
                row.layoutParams = rowLp

                val head = TextView(this@ChatActivity)
                var t = label
                if (chosen) t = "\u2713 " + t
                if (quiz && showResults && answer >= 0) {
                    if (i == answer) t = t + "  \u2714"
                    else if (chosen) t = t + "  \u2718"
                }
                if (showResults) t = t + "   " + pct + "\u066a"
                head.text = t
                head.textSize = 14.5f
                head.setTextColor(if (chosen) pickColor else mainColor)
                head.layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                row.addView(head)

                if (showResults) {
                    val bar = ProgressBar(
                        this@ChatActivity, null,
                        android.R.attr.progressBarStyleHorizontal
                    )
                    bar.max = 100
                    bar.progress = pct
                    bar.isIndeterminate = false
                    bar.progressDrawable = Accent.drawable(this@ChatActivity, barRes)
                    val lp = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, (4 * dp).toInt()
                    )
                    lp.topMargin = (6 * dp).toInt()
                    bar.layoutParams = lp
                    row.addView(bar)
                }

                if (!closed) {
                    row.isClickable = true
                    Ui.surface(row,
                        if (m.out) R.drawable.poll_row_out else R.drawable.poll_row_in
                    )
                    row.setOnClickListener {
                        if (multiple) {
                            val next = ArrayList<Int>(mine)
                            if (next.contains(i)) next.remove(Integer.valueOf(i)) else next.add(i)
                            sendVote(m.seq, next)
                        } else {
                            sendVote(m.seq, listOf(i))
                        }
                    }
                }
                holder.pollOptions.addView(row)
            }

            holder.pollTotal.text =
                if (total > 0) total.toString() + " " + getString(R.string.poll_votes)
                else getString(R.string.poll_no_votes)

            val explanation = poll.optString("explanation", "")
            if (quiz && showResults && explanation.isNotBlank()) {
                holder.pollTotal.text = holder.pollTotal.text.toString() + "\n" + explanation
            }

            val canClose = !closed && (m.out || canPin)
            val canRetract = !closed && mine.isNotEmpty() && !quiz
            when {
                canRetract -> {
                    holder.pollAction.visibility = View.VISIBLE
                    holder.pollAction.setText(R.string.poll_retract)
                    holder.pollAction.setOnClickListener { sendVote(m.seq, ArrayList()) }
                }
                canClose -> {
                    holder.pollAction.visibility = View.VISIBLE
                    holder.pollAction.setText(R.string.poll_close_action)
                    holder.pollAction.setOnClickListener { closePoll(m.seq) }
                }
                else -> holder.pollAction.visibility = View.GONE
            }
        }

        private val svcKinds = setOf("join", "add", "kick", "leave")

        private fun isSvcChip(m: Msg): Boolean {
            if (m.service !in svcKinds) return false
            return m.text.length <= 160 && !m.text.contains('\n')
        }

        private fun svcSentence(m: Msg): String {
            val a = m.svc.getOrNull(0) ?: m.author
            val b = m.svc.getOrNull(1)
            return when (m.service) {
                "leave" -> getString(R.string.svc_left, a)
                "kick" -> if (b != null) getString(R.string.svc_kicked2, a, b)
                    else getString(R.string.svc_kicked, a)
                "add" -> if (b != null) getString(R.string.svc_added2, a, b)
                    else getString(R.string.svc_added, a)
                else -> getString(R.string.svc_joined, a)
            }
        }

        private fun bindDividers(holder: VH, m: Msg) {
            val svc = isSvcChip(m)
            holder.serviceSep.visibility = if (svc) View.VISIBLE else View.GONE
            holder.msgRow.visibility = if (svc) View.GONE else View.VISIBLE
            if (svc) holder.serviceSep.text = svcSentence(m)
            val i = indexOfSeq(m.seq)
            val prev = if (i > 0) messages[i - 1] else null
            val label = dayLabel(m.at)
            if (m.at <= 0L) {
                holder.daySep.visibility = View.GONE
            } else if (prev == null || prev.at <= 0L || dayLabel(prev.at) != label) {
                holder.daySep.visibility = View.VISIBLE
                holder.daySep.text = label
            } else {
                holder.daySep.visibility = View.GONE
            }
            val mark = unreadMark()
            holder.unreadSep.visibility =
                if (!svc && mark > 0 && m.seq == mark && !m.out) View.VISIBLE else View.GONE
        }

        private fun bindShape(holder: VH, m: Msg) {
            val d = holder.itemView.resources.displayMetrics.density
            val sticker = !m.deleted && m.mediaKind == "sticker"
            val vnote = !m.deleted && m.mediaKind == "videonote"
            val isEmoji = !m.deleted && m.mediaUrl == null && m.poll == null && m.fwdName.isBlank() && m.replyTo == 0 && ReactionAnimationEngine.isStandaloneEmoji(m.text)
            if (sticker || vnote || isEmoji) {
                Ui.surface(holder.bubble, 0)
                holder.bubble.background = null
                holder.bubble.setPadding(0, 0, 0, 0)
                holder.bubble.elevation = 0f
            } else {
                Ui.surface(holder.bubble,
                    if (m.out) R.drawable.bubble_out else R.drawable.bubble_in
                )
                val ph = (12 * d).toInt()
                val pv = (7 * d).toInt()
                holder.bubble.setPadding(ph, pv, ph, pv)
                holder.bubble.elevation = d
            }
            val hasReply = m.replyTo > 0
            holder.bubble.minimumWidth = when {
                m.poll != null -> (280 * d).toInt()
                hasReply -> (170 * d).toInt()
                isEmoji -> 0
                else -> (76 * d).toInt()
            }

            val box = holder.mediaBox
            val lp = box.layoutParams
            if (sticker) {
                Ui.surface(box, 0)
                lp.width = (170 * d).toInt()
                lp.height = (170 * d).toInt()
                holder.mediaImage.scaleType = ImageView.ScaleType.FIT_CENTER
                holder.mediaImage.setPadding(0, 0, 0, 0)
            } else if (vnote) {
                /* real Telegram-style round video: only the circle is visible */
                Ui.surface(box, 0)
                box.background = null
                val vSide = ((if (App.tier == App.TIER_LOW) 190 else 216) * d).toInt()
                lp.width = vSide
                lp.height = vSide
                box.outlineProvider = ovalOutline
                box.clipToOutline = true
                holder.mediaImage.scaleType = ImageView.ScaleType.CENTER_CROP
                holder.mediaImage.setPadding(0, 0, 0, 0)
                holder.mediaImage.clipToOutline = true
                holder.mediaImage.outlineProvider = ovalOutline
            } else {
                Ui.surface(box, R.drawable.media_bg)
                lp.width = (240 * d).toInt()
                lp.height = (180 * d).toInt()
                holder.mediaImage.scaleType = ImageView.ScaleType.CENTER_CROP
            }
            box.layoutParams = lp
        }

        private fun bindReactions(holder: VH, m: Msg) {
            val row = holder.reactionsRow
            row.removeAllViews()
            val rx = m.reactions
            if (rx == null || rx.length() == 0 || m.deleted) {
                row.visibility = View.GONE
                return
            }
            row.visibility = View.VISIBLE
            row.removeAllViews()
            row.orientation = LinearLayout.VERTICAL
            var line: LinearLayout? = null
            var inLine = 0
            fun addChip(chipView: View) {
                var cur = line
                if (cur == null || inLine >= 4) {
                    val fresh = LinearLayout(this@ChatActivity)
                    fresh.orientation = LinearLayout.HORIZONTAL
                    val llp = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT
                    )
                    llp.topMargin = 6
                    fresh.layoutParams = llp
                    row.addView(fresh)
                    line = fresh
                    inLine = 0
                    cur = fresh
                }
                cur.addView(chipView)
                inLine++
            }
            val me = Store.userId ?: ""
            val keys = rx.keys()
            while (keys.hasNext()) {
                val emoji = keys.next()
                val arr = rx.optJSONArray(emoji) ?: continue
                if (arr.length() == 0) continue
                var mine = false
                for (i in 0 until arr.length()) {
                    if (arr.optString(i, "") == me) mine = true
                }
                val chip = TextView(this@ChatActivity)
                Emoji.applyInto(chip, emoji + "  " + arr.length())
                chip.textSize = 12.5f
                chip.setTextColor(
                    (if (mine) Ui.accent(this@ChatActivity) else ContextCompat.getColor(this@ChatActivity, R.color.sub))
                )
                Ui.surface(chip, if (mine) R.drawable.reaction_chip_on else R.drawable.reaction_chip)
                chip.setPadding(18, 8, 18, 8)
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                lp.marginEnd = 8
                chip.layoutParams = lp
                chip.setOnClickListener {
                    ReactionAnimationEngine.popChip(chip)
                    ReactionAnimationEngine.burstEffect(this@ChatActivity, chip, emoji, isLarge = false)
                    toggleReaction(m.seq, emoji)
                }
                chip.setOnLongClickListener {
                    chip.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                    showSeenSheet(m)
                    true
                }
                addChip(chip)
            }
            if (row.childCount == 0) {
                row.visibility = View.GONE
            } else {
                val plus = TextView(this@ChatActivity)
                plus.text = "+"
                plus.textSize = 13f
                plus.setTextColor(ContextCompat.getColor(this@ChatActivity, R.color.sub))
                Ui.surface(plus, R.drawable.reaction_chip)
                plus.setPadding(20, 8, 20, 8)
                val lp2 = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                lp2.marginEnd = 8
                plus.layoutParams = lp2
                plus.setOnClickListener { showReactionPicker(m.seq) }
                addChip(plus)
            }
        }

        private fun bindComments(holder: VH, m: Msg) {
            val strip = holder.commentsStrip ?: return
            val countTv = holder.commentsCountText ?: return

            val isChannel = chatType == "channel"
            val hasLinked = chatRow?.optString("linkedChatId", "")?.isNotBlank() == true
            val showComments = isChannel && !m.deleted && (hasLinked || m.commentCount > 0 || m.discussionChatId.isNotBlank())

            if (!showComments) {
                strip.visibility = View.GONE
                holder.bubble.minimumWidth = 0
                return
            }

            val d = resources.displayMetrics.density
            holder.bubble.minimumWidth = (190 * d).toInt()
            strip.visibility = View.VISIBLE
            val count = m.commentCount
            val isEn = Ui.locale(this@ChatActivity).language == "en"
            countTv.text = if (count > 0) {
                Presence.faNum(count.toString()) + " " + (if (isEn) (if (count == 1) "Comment" else "Comments") else "دیدگاه")
            } else {
                if (isEn) "Leave a comment" else "ارسال دیدگاه"
            }

            strip.setOnClickListener {
                openDiscussionSheet(m)
            }
        }

        private fun maxStickersFor(text: String): Int {
            val t = text.trim()
            val lines = t.count { it == '\n' } + 1
            val len = t.length
            return when {
                lines >= 5 || len >= 180 -> 20
                lines >= 3 || len >= 80 -> 15
                lines >= 2 || len >= 35 -> 10
                else -> 5
            }
        }

        private fun bindStickersAndEffects(holder: VH, m: Msg) {
            val d = resources.displayMetrics.density

            // Only placed-sticker hit areas intercept long press; ordinary message
            // long presses continue to open the reply/copy menu.
            (holder.bubble as? BubbleLayout)?.stickers = m.stickers
            (holder.itemView as? MessageTouchLayout)?.apply {
                cancelPendingStickerGesture()
                stickerBubble = holder.bubble as? BubbleLayout
                stickerSeq = m.seq
                stickerGesturesEnabled = !m.deleted && !selecting && m.seq > 0
            }

            // Bubble Drag & Drop Target for Emoji Stickers - covers full row width
            val dropTarget = holder.itemView
            dropTarget.setOnDragListener { v, ev ->
                when (ev.action) {
                    DragEvent.ACTION_DRAG_STARTED -> true
                    DragEvent.ACTION_DRAG_ENTERED -> {
                        holder.bubble.animate().scaleX(1.04f).scaleY(1.04f).setDuration(150L).start()
                        true
                    }
                    DragEvent.ACTION_DRAG_EXITED, DragEvent.ACTION_DRAG_ENDED -> {
                        holder.bubble.animate().scaleX(1f).scaleY(1f).setDuration(150L).start()
                        true
                    }
                    DragEvent.ACTION_DROP -> {
                        holder.bubble.animate().scaleX(1f).scaleY(1f).setDuration(150L).start()
                        val rawData = ev.clipData?.getItemAt(0)?.text?.toString() ?: ""
                        if (rawData.isNotBlank() && m.seq > 0) {
                            var moveId = ""
                            var emoji = rawData
                            if (rawData.startsWith("{") && rawData.contains("isStickerMove")) {
                                try {
                                    val pObj = JSONObject(rawData)
                                    moveId = if (pObj.optInt("seq", m.seq) == m.seq) pObj.optString("id", "") else ""
                                    emoji = pObj.optString("emoji", "")
                                } catch (_: Exception) {}
                            }
                            if (emoji.isBlank()) return@setOnDragListener false

                            val locBubble = IntArray(2)
                            holder.bubble.getLocationOnScreen(locBubble)
                            val locItem = IntArray(2)
                            v.getLocationOnScreen(locItem)
                            val bLeftInItem = (locBubble[0] - locItem[0]).toFloat()
                            val bTopInItem = (locBubble[1] - locItem[1]).toFloat()

                            val bw = holder.bubble.width.toFloat().coerceAtLeast(1f)
                            val bh = holder.bubble.height.toFloat().coerceAtLeast(1f)
                            val dropX = ev.x - bLeftInItem
                            val dropY = ev.y - bTopInItem
                            val relX = (dropX / bw).coerceIn(-0.85f, 1.85f)
                            val relY = (dropY / bh).coerceIn(-0.65f, 1.65f)
                            val rot = (Math.random() * 26 - 13).toInt()

                            holder.bubble.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                            ReactionAnimationEngine.burstEffect(this@ChatActivity, holder.bubble, emoji, isLarge = false)

                            val curStickers = m.stickers ?: JSONArray()
                            val previousStickers = JSONArray(curStickers.toString())
                            val finalStickers = JSONArray()
                            val stickerId = if (moveId.isNotBlank()) moveId else "stk_" + java.util.UUID.randomUUID().toString().replace("-", "").take(24)
                            if (moveId.isNotBlank()) {
                                // Reposition existing sticker
                                for (si in 0 until curStickers.length()) {
                                    val stObj = curStickers.optJSONObject(si) ?: continue
                                    if (stObj.optString("id") == moveId) {
                                        stObj.put("x", relX)
                                        stObj.put("y", relY)
                                        stObj.put("rot", rot)
                                        finalStickers.put(stObj)
                                    } else {
                                        finalStickers.put(stObj)
                                    }
                                }
                            } else {
                                // Add new sticker with dynamic limit
                                val maxSt = maxStickersFor(m.text)
                                val startIdx = if (curStickers.length() >= maxSt) (curStickers.length() - maxSt + 1) else 0
                                for (si in startIdx until curStickers.length()) {
                                    finalStickers.put(curStickers.get(si))
                                }
                                val newStObj = JSONObject().apply {
                                    put("id", stickerId)
                                    put("emoji", emoji)
                                    put("x", relX)
                                    put("y", relY)
                                    put("rot", rot)
                                    put("scale", 1.0)
                                }
                                finalStickers.put(newStObj)
                            }

                            m.stickers = finalStickers
                            (holder.bubble as? BubbleLayout)?.stickers = finalStickers

                            lifecycleScope.launch {
                                try {
                                    val postObj = JSONObject().apply {
                                        put("chatId", chatId)
                                        put("seq", m.seq)
                                        put("id", stickerId)
                                        put("emoji", emoji)
                                        put("x", relX)
                                        put("y", relY)
                                        put("rot", rot)
                                        put("scale", 1.0)
                                    }
                                    val result = withContext(Dispatchers.IO) { Api.call("messages/sticker", postObj, "POST") }
                                    if (m.stickers === finalStickers) {
                                        result.optJSONArray("stickers")?.let { m.stickers = it }
                                        val index = indexOfSeq(m.seq)
                                        if (index >= 0) adapter.notifyItemChanged(index)
                                    }
                                } catch (e: Exception) {
                                    if (m.stickers === finalStickers) {
                                        m.stickers = previousStickers
                                        val index = indexOfSeq(m.seq)
                                        if (index >= 0) adapter.notifyItemChanged(index)
                                    }
                                    toast(e.message ?: getString(R.string.final_failed))
                                }
                            }
                            true
                        } else false
                    }
                    else -> true
                }
            }

            // Bubble Effects State & Auto-play
            val eff = m.effect
            val effType = eff?.optString("type") ?: ""
            val effName = if (eff != null) MessageEffects.id(eff) else ""

            if (effType == "bubble" && effName == "invisible") {
                holder.text.alpha = if (revealedEffects.contains(effectKey(m))) 1f else 0.08f
            } else {
                holder.text.alpha = 1f
            }

            checkAndAutoPlay(m, holder)
        }
    }

    private val playedEffects = HashSet<String>()
    private val pendingEffects = HashSet<String>()
    private val revealedEffects = HashSet<String>()
    private fun effectKey(m: Msg): String = if (m.seq > 0) "seq_${m.seq}" else "at_${m.at}"

    private fun checkAndAutoPlay(m: Msg, holder: MsgAdapter.VH) {
        val eff = m.effect ?: return
        val key = effectKey(m)
        if (playedEffects.contains(key) || pendingEffects.contains(key)) return
        if (m.seq > 0 && Store.isEffectSeen(chatId, m.seq)) return
        if (m.tempId.isNotBlank() && Store.wasTempEffectSeen(chatId, m.tempId)) {
            if (m.seq > 0) Store.markEffectSeen(chatId, m.seq)
            return
        }
        if (!(m.pending || !m.out || (System.currentTimeMillis() - m.at < 30000L))) return
        if (!App.animationsEnabled || !Store.fxAutoplay || NativeSettingsData.powerSavingEnabled) return
        val effType = eff.optString("type")
        val effName = MessageEffects.id(eff) // known styles first, classic fallback for unknown styles
        if (effType != "screen" && (effType != "bubble" || effName == "invisible")) return
        pendingEffects.add(key)
        holder.bubble.postDelayed({
            pendingEffects.remove(key)
            val pos = holder.bindingAdapterPosition
            if (isFinishing || isDestroyed || !holder.itemView.isAttachedToWindow ||
                pos == RecyclerView.NO_POSITION || pos !in messages.indices || effectKey(messages[pos]) != key ||
                !App.animationsEnabled || !Store.fxAutoplay || NativeSettingsData.powerSavingEnabled || playedEffects.contains(key)) return@postDelayed
            playedEffects.add(key)
            if (m.tempId.isNotBlank()) Store.markTempEffectSeen(chatId, m.tempId)
            if (m.seq > 0) Store.markEffectSeen(chatId, m.seq)
            if (effType == "screen") {
                ReactionAnimationEngine.playScreenEffect(this@ChatActivity, effName, holder.bubble, m.text)
            } else {
                ReactionAnimationEngine.playBubbleEffect(holder.bubble, effName)
            }
        }, 220L)
    }
}
