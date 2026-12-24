package ir.local.messenger

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.AlertDialog
import android.app.Dialog
import android.Manifest
import android.content.pm.PackageManager
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.Calendar

class MainActivity : AppCompatActivity(), Realtime.Listener {

    private lateinit var list: RecyclerView
    private lateinit var refresh: SwipeRefreshLayout
    private lateinit var titleView: TextView
    private lateinit var connBar: TextView
    private var netOk = true
    private var callsBadge: TextView? = null
    private var callsIcon: ImageView? = null
    private var callLogDialog: Dialog? = null
    private var noticeDialog: Dialog? = null
    private var callsLoading = false
    private var noticesLoading = false
    private lateinit var emptyView: TextView
    private lateinit var filterRow: LinearLayout
    private lateinit var searchInput: EditText
    private lateinit var storiesRecycler: RecyclerView
    private lateinit var storiesAdapter: StoriesBarAdapter
    private lateinit var storiesTrayContainer: View
    private lateinit var storiesMiniBtn: LinearLayout
    private lateinit var storiesMiniStack: FrameLayout
    private var storiesExpanded = false
    private var storyMorphGeneration = 0

    private val typingMap = HashMap<String, Pair<String, Long>>()

    /* telegram style bulk selection driven by the pencil button */
    private var selectMode = false
    private val picked = HashSet<String>()

    private val all = ArrayList<Chat>()
    private val shown = ArrayList<Chat>()
    private val adapter = ChatAdapter()

    // "all" | "unread" | "groups" | "channels" | "archived" | "folder:<id>"
    private var filterKey = "all"
    private val folders = ArrayList<Folder>()
    private val chipKeys = ArrayList<String>()
    private var query = ""
    private val chips = ArrayList<TextView>()

    data class Chat(
        val id: String,
        val title: String,
        val type: String,
        val unread: Int,
        val lastText: String,
        val lastAt: Long,
        val online: Boolean,
        val avatar: String = "",
        val archived: Boolean = false,
        val muted: Boolean = false,
        val pinnedChat: Boolean = false,
        val peerId: String = "",
        /* both backends serve this flag on every dialog; the list only ever
           reads it to paint the lock */
        val secret: Boolean = false,
        val verified: Boolean = false
    )

    data class Folder(val id: String, val title: String, val chatIds: ArrayList<String>)

    private fun lastAtOf(c: JSONObject): Long {
        val last = c.optJSONObject("last")
        if (last != null) {
            val s = last.optLong("sentAt", 0L)
            if (s > 0L) return s
            val a = last.optLong("at", 0L)
            if (a > 0L) return a
        }
        val top = c.optLong("lastAt", 0L)
        if (top > 0L) return top
        return c.optLong("sortKey", 0L)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!Store.isLoggedIn) {
            startActivity(Intent(this, LoginActivity::class.java))
            finish()
            return
        }
        setContentView(R.layout.activity_main)
        findViewById<GlassSource>(R.id.main_src)?.let { s ->
            s.underlay = findViewById(R.id.main_root)
            s.underlayColor = Accent.col(this, R.color.bg)
        }
        Crash.guard("main-chrome") {
            Ui.edgeToEdge(this, findViewById(R.id.main_root))
            Ui.insetTop(findViewById(R.id.head_box))
            Ui.insetTop(findViewById(R.id.main_sel_bar))
            Ui.paintAccent(findViewById(R.id.main_root))
            Ui.press(
                findViewById(R.id.fab),
                findViewById(R.id.settings_btn),
                findViewById(R.id.search_btn)
            )
            Ui.insetMargin(findViewById(R.id.tab_bar))
            Ui.insetMargin(findViewById(R.id.fab))
        }

        titleView = findViewById(R.id.title_view)
        connBar = findViewById(R.id.conn_bar)
        emptyView = findViewById(R.id.empty_view)
        refresh = findViewById(R.id.refresh)
        list = findViewById(R.id.chat_list)
        BounceOverScroll.attach(list, 32f, 0.28f)
        filterRow = findViewById(R.id.filter_row)
        addCallsButton()
        searchInput = findViewById(R.id.search_input)

        storiesMiniBtn = findViewById<LinearLayout>(R.id.main_stories_mini_btn)
        storiesMiniStack = findViewById<FrameLayout>(R.id.main_stories_mini_stack)
        storiesTrayContainer = findViewById(R.id.stories_tray_container)
        storiesRecycler = findViewById<RecyclerView>(R.id.stories_recycler)
        storiesRecycler.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        storiesAdapter = StoriesBarAdapter(this, lifecycleScope)
        storiesRecycler.adapter = storiesAdapter

        storiesMiniBtn.setOnClickListener {
            toggleStoriesTray(!storiesExpanded)
        }

        findViewById<View>(R.id.head_box)?.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            syncListPadding()
        }

        list.layoutManager = LinearLayoutManager(this)
        list.adapter = adapter
        list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: RecyclerView, dx: Int, dy: Int) {
                if (dy > 12 && storiesExpanded) {
                    toggleStoriesTray(false)
                }
            }
        })
        var touchStartY = 0f
        val closeStoriesOnUpDrag = View.OnTouchListener { _, ev ->
            if (storiesExpanded) {
                when (ev.actionMasked) {
                    android.view.MotionEvent.ACTION_DOWN -> touchStartY = ev.rawY
                    android.view.MotionEvent.ACTION_MOVE -> {
                        val dy = touchStartY - ev.rawY
                        if (dy > 14 * resources.displayMetrics.density) {
                            toggleStoriesTray(false)
                        }
                    }
                }
            }
            false
        }
        list.setOnTouchListener(closeStoriesOnUpDrag)
        emptyView.setOnTouchListener(closeStoriesOnUpDrag)

        // iOS-style tap top header to scroll to top
        val headBox = findViewById<View>(R.id.head_box)
        headBox?.setOnClickListener {
            if ((list.adapter?.itemCount ?: 0) > 0) {
                val lm = list.layoutManager as? LinearLayoutManager
                val first = lm?.findFirstVisibleItemPosition() ?: 0
                if (first > 12) {
                    list.scrollToPosition(12)
                }
                list.smoothScrollToPosition(0)
            }
        }

        attachSwipe()
        list.setItemViewCacheSize(if (App.tier == App.TIER_LOW) 4 else 12)
        if (!Ui.animationsEnabled) list.itemAnimator = null
        list.recycledViewPool.setMaxRecycledViews(0, if (App.tier == App.TIER_LOW) 12 else 28)
        (list.itemAnimator as? androidx.recyclerview.widget.SimpleItemAnimator)?.let { an ->
            an.supportsChangeAnimations = false
            an.addDuration = 200L
            an.moveDuration = 240L
            an.removeDuration = 150L
            an.changeDuration = 0L
        }

        refresh.setOnRefreshListener { loadChats() }
        headBox?.post { syncRefreshOffset() }
        titleView.text = getString(R.string.chats)

        Emoji.ensure(this) { adapter.notifyDataSetChanged() }

        buildChips()
        setupSearch()
        setupTabs()
        findViewById<View>(R.id.head_box).addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            syncListPadding()
        }
        findViewById<View>(R.id.head_box).post { syncListPadding() }

        if (Store.accentPick > 0) Ui.tintBg(findViewById(R.id.fab), Ui.accent(this))
        findViewById<View>(R.id.fab).setOnClickListener {
            showNewSheet()
        }

        loadChats()
        Crash.guard("notif-channel") { Notifier.ensureChannel(this) }
        Crash.guard("notif-perm") { askNotificationPermission() }
        Realtime.addListener(this)
        Crash.guard("realtime-start") { Realtime.start() }
        Crash.guard("notify-start") { NotifyService.start(this) }

        registerThisDevice()
        AppUpdateManager.check(this, lifecycleScope)
        openLockedFrom(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openLockedFrom(intent)
    }

    /** v14.0.89: a locked chat was asked for (notification, link...) - password first */
    private fun openLockedFrom(i: Intent?) {
        val extras = i?.getBundleExtra("lockedExtras") ?: return
        i.removeExtra("lockedExtras")
        findViewById<View>(R.id.main_root)?.post {
            if (isFinishing) return@post
            ChatLock.ask(this, {
                startActivity(Intent(this, ChatActivity::class.java).putExtras(extras))
            })
        }
    }

    override fun onResume() {
        super.onResume()
        if (filterKey == "locked" && !ChatLock.revealed) {
            filterKey = "all"
            paintChips()
            applyFilter()
        }
        TimedMedia.flush(this)
        /* File whoever is signed in against this device, so a second or third
           account can be switched back to later. Purely local. */
        try { Accounts.remember(this) } catch (e: Throwable) { }
        resumedNow = true
        callsIcon?.setColorFilter(Ui.accent(this))
        refreshCallBadge()
        findViewById<View>(R.id.main_root)?.post { showNextNotice() }
        if (mentionChats.isNotEmpty()) {
            val gone = mentionChats.filter { cid ->
                val row = all.firstOrNull { it.id == cid }
                row == null || Store.mentionSeen(cid) > 0 && row.unread <= 0
            }
            if (gone.isNotEmpty()) {
                mentionChats.removeAll(gone.toSet())
                adapter.notifyDataSetChanged()
            }
        }
        if (reactionChats.isNotEmpty()) {
            val gone = reactionChats.keys.filter { cid ->
                Store.reactionSeen(cid) > 0L
            }
            if (gone.isNotEmpty()) {
                for (g in gone) reactionChats.remove(g)
                adapter.notifyDataSetChanged()
            }
        }
        loadChats(silent = true)
        NotifyService.start(this)
        Realtime.watchNetwork(applicationContext)
        Realtime.wake()
        UploadCoordinator.onProgressChanged = { cid, pct ->
            runOnUiThread {
                val idx = shown.indexOfFirst { it.id == cid }
                if (idx >= 0) {
                    adapter.notifyItemChanged(idx)
                }
            }
        }
        UploadCoordinator.onUploadSuccess = { cid ->
            runOnUiThread {
                val idx = shown.indexOfFirst { it.id == cid }
                if (idx >= 0) {
                    val vh = list.findViewHolderForAdapterPosition(idx) as? ChatAdapter.VH
                    vh?.uploadRing?.finishSuccess {
                        adapter.notifyItemChanged(idx)
                    } ?: adapter.notifyItemChanged(idx)
                }
            }
        }
        val now = System.currentTimeMillis()
        PendingMessageManager.flushAll(this)
        if (all.isEmpty() || now - lastLoadAt > 3000L) loadChats(all.isNotEmpty())
        loadStories()
        Outbox.flush { okDone ->
            if (okDone && Outbox.isEmpty()) loadChats(true)
        }
        if (!NativeSettingsData.powerSavingEnabled) Prefetch.run(this)
        val retentionScope = Notice.scope()
        lifecycleScope.launch(Dispatchers.IO) {
            if (Notice.scope() == retentionScope) NativeSettingsData.applyHistoryRetention(applicationContext)
        }
        phoneNudge()
        forcePasswordChange()
        publishE2EKeys()
        ensureHandle()
        syncAppLock()
        AudioHub.attach(this, findViewById(R.id.head_box))
        AudioHub.onSpace = { syncListPadding() }
        hookFab()
        AudioHub.onOpen = { cid ->
            if (cid.isNotBlank()) {
                val i = Intent(this, ChatActivity::class.java)
                i.putExtra("chatId", cid)
                i.putExtra("title", AudioHub.chatTitle)
                startActivity(i)
                overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
            }
        }
        findViewById<View>(R.id.main_root)?.let {
            it.removeCallbacks(beatRun)
            it.postDelayed(beatRun, 15000L)
        }
    }

    override fun onPause() {
        resumedNow = false
        noticeDialog?.dismiss()
        noticeDialog = null
        findViewById<View>(R.id.main_root)?.let {
            it.removeCallbacks(beatRun)
            it.removeCallbacks(syncRun)
        }
        UndoBar.flush()
        super.onPause()
    }

    override fun onDestroy() {
        UndoBar.dismiss()
        callLogDialog?.dismiss()
        noticeDialog?.dismiss()
        AudioHub.detach(this)
        Realtime.removeListener(this)
        super.onDestroy()
    }


    private fun buildChips() {
        val baseMap = LinkedHashMap<String, String>()
        baseMap["all"] = getString(R.string.filter_all)
        baseMap["unread"] = getString(R.string.filter_unread)
        baseMap["private"] = getString(R.string.filter_private)
        baseMap["groups"] = getString(R.string.filter_groups)
        baseMap["channels"] = getString(R.string.filter_channels)
        for (f in folders) {
            baseMap["folder:" + f.id] = f.title
        }
        if (all.any { it.archived }) {
            baseMap["archived"] = getString(R.string.filter_archived)
        }
        // v14.0.89: locked chats live behind their own password-gated tab
        if (ChatLock.any(this)) {
            baseMap["locked"] = "\uD83D\uDD12 " + getString(R.string.filter_locked)
        }

        // Apply saved custom drag & drop tab order
        val savedOrder = Store.tabOrder.split(",").filter { it.isNotBlank() }
        val keys = ArrayList<String>()
        for (k in savedOrder) {
            if (baseMap.containsKey(k)) keys.add(k)
        }
        for (k in baseMap.keys) {
            if (!keys.contains(k)) keys.add(k)
        }

        if (!keys.contains(filterKey)) filterKey = "all"

        filterRow.removeAllViews()
        chips.clear()
        chipKeys.clear()
        chipKeys.addAll(keys)

        val d = resources.displayMetrics.density
        keys.forEachIndexed { index, k ->
            val label = baseMap[k] ?: k
            val chip = TextView(this)
            chip.text = label
            chip.textSize = 14f
            chip.maxLines = 1
            chip.gravity = Gravity.CENTER
            chip.setPadding((14 * d).toInt(), (7 * d).toInt(), (14 * d).toInt(), (7 * d).toInt())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.marginEnd = (8 * d).toInt()
            chip.layoutParams = lp
            chip.tag = index

            chip.setOnClickListener {
                val key = chipKeys[index]
                val open = {
                    filterKey = key
                    paintChips()
                    applyFilter()
                    setChipsHidden(false)
                }
                if (key == "locked" && !ChatLock.revealed) ChatLock.ask(this, { open() })
                else open()
            }

            // Drag and drop to reorder tabs
            chip.setOnLongClickListener { v ->
                v.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                val state = index
                val shadow = View.DragShadowBuilder(v)
                if (android.os.Build.VERSION.SDK_INT >= 24) v.startDragAndDrop(null, shadow, state, 0)
                else @Suppress("DEPRECATION") v.startDrag(null, shadow, state, 0)
                true
            }

            chip.setOnDragListener { targetView, event ->
                when (event.action) {
                    android.view.DragEvent.ACTION_DROP -> {
                        val fromIdx = event.localState as? Int ?: return@setOnDragListener false
                        val toIdx = targetView.tag as? Int ?: return@setOnDragListener false
                        if (fromIdx != toIdx && fromIdx in chipKeys.indices && toIdx in chipKeys.indices) {
                            val movedKey = chipKeys.removeAt(fromIdx)
                            chipKeys.add(toIdx, movedKey)
                            Store.tabOrder = chipKeys.joinToString(",")
                            buildChips()
                        }
                        true
                    }
                    else -> true
                }
            }

            chips.add(chip)
            filterRow.addView(chip)
        }
        paintChips()
    }

    private var lastChipKey = ""
    private var chipsPainted = false

    private fun paintChips() {
        val changed = chipsPainted && lastChipKey != filterKey
        chipsPainted = true
        lastChipKey = filterKey
        val accentNow = Ui.accent(this)
        chips.forEachIndexed { i, chip ->
            val on = i < chipKeys.size && chipKeys[i] == filterKey
            if (on) {
                Ui.surface(chip, R.drawable.seg_on)
                Ui.tintBg(chip, accentNow)
                chip.setTextColor(ContextCompat.getColor(this, R.color.on_accent))
                if (changed) Ui.pop(chip)
            } else {
                Ui.surface(chip, R.drawable.seg_off)
                chip.setTextColor(ContextCompat.getColor(this, R.color.sub))
            }
        }
    }

    // ---------- Search ----------

    private fun openGlobalSearch(preset: String) {
        val i = Intent(this, SearchActivity::class.java)
        if (preset.isNotBlank()) i.putExtra("q", preset)
        startActivity(i)
        overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
    }

    private fun setupSearch() {
        /* Calls sit one hold away from the Chats tab, the same place a phone
           app keeps them, rather than behind another top-level screen. */
        findViewById<View>(R.id.tab_chats)?.setOnLongClickListener {
            showCallLog()
            true
        }
        findViewById<View>(R.id.search_btn).setOnLongClickListener {
            openGlobalSearch(query)
            true
        }
        findViewById<View>(R.id.empty_view).setOnClickListener {
            if (query.isNotBlank()) openGlobalSearch(query)
        }
        findViewById<View>(R.id.search_btn).setOnClickListener {
            if (searchInput.visibility == View.VISIBLE) {
                searchInput.setText("")
                query = ""
                searchInput.visibility = View.GONE
                applyFilter()
            }
            openGlobalSearch("")
        }
        searchInput.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) {
                query = s?.toString()?.trim() ?: ""
                applyFilter()
            }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
    }


    private fun setupTabs() {
        TabBar.attach(this, TabBar.CHATS) { list.smoothScrollToPosition(0) }
        findViewById<View>(R.id.settings_btn).setOnClickListener { toggleSelect(null) }
    }

    /** keep the chat list clear of the floating header, whatever its height is */
    private var lastLoadAt = 0L
    private var fabHooked = false

    /*
     * ============================================================
     *
     * ============================================================
     */

    private var loadGen = 0
    private var resumedNow = false

    private val syncRun = Runnable { loadChats(true) }

    private fun scheduleSync(delay: Long = 700L) {
        val root = findViewById<View>(R.id.main_root) ?: return
        root.removeCallbacks(syncRun)
        root.postDelayed(syncRun, delay)
    }

    private val beatRun = object : Runnable {
        override fun run() {
            if (!resumedNow) return
            if (System.currentTimeMillis() - lastLoadAt > 40000L) loadChats(true)
            findViewById<View>(R.id.main_root)?.postDelayed(this, 15000L)
        }
    }

    private fun hookFab() {
        if (fabHooked) return
        val fab = findViewById<View>(R.id.fab) ?: return
        fabHooked = true
        var fabVisible = true
        list.addOnScrollListener(object : androidx.recyclerview.widget.RecyclerView.OnScrollListener() {
            override fun onScrolled(rv: androidx.recyclerview.widget.RecyclerView, dx: Int, dy: Int) {
                if (!rv.canScrollVertically(-1)) {
                    setChipsHidden(false)
                } else if (dy > 12) {
                    setChipsHidden(true)
                } else if (dy < -12) {
                    setChipsHidden(false)
                }

                if (!Ui.animationsEnabled) return
                if (dy > 14 && fabVisible) {
                    fabVisible = false
                    fab.animate().scaleX(0.2f).scaleY(0.2f).alpha(0f).setDuration(160L)
                        .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                } else if (dy < -14 && !fabVisible) {
                    fabVisible = true
                    fab.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(220L)
                        .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
                }
            }
        })
    }

    private var chipsHidden = false

    private fun setChipsHidden(hide: Boolean) {
        if (chipsHidden == hide) return
        val sc = findViewById<View>(R.id.filter_scroll) ?: return
        if (picked.isNotEmpty()) return
        chipsHidden = hide
        sc.animate().cancel()
        if (!Ui.animationsEnabled) {
            sc.visibility = if (hide) View.GONE else View.VISIBLE
            sc.alpha = 1f; sc.translationY = 0f; sc.scaleY = 1f
            return
        }
        if (hide) {
            val h = sc.height.toFloat().takeIf { it > 0f } ?: (44f * resources.displayMetrics.density)
            sc.animate()
                .alpha(0f)
                .translationY(-h * 0.7f)
                .scaleY(0.75f)
                .setDuration(160L)
                .setInterpolator(android.view.animation.DecelerateInterpolator())
                .withEndAction {
                    if (chipsHidden) sc.visibility = View.GONE
                }
                .start()
        } else {
            if (sc.visibility != View.VISIBLE) {
                val h = sc.height.toFloat().takeIf { it > 0f } ?: (44f * resources.displayMetrics.density)
                sc.alpha = 0f
                sc.translationY = -h * 0.5f
                sc.scaleY = 0.8f
                sc.visibility = View.VISIBLE
            }
            sc.animate()
                .alpha(1f)
                .translationY(0f)
                .scaleY(1f)
                .setDuration(220L)
                .setInterpolator(android.view.animation.DecelerateInterpolator())
                .start()
        }
    }

    private fun syncListPadding() {
        val head = findViewById<View>(R.id.head_box) ?: return
        val d = resources.displayMetrics.density
        val headEnd = if (head.bottom > 0) head.bottom else head.height
        val top = headEnd + (16 * d).toInt() + AudioHub.barSpace(this)
        val bottom = (92 * d).toInt() + Ui.bottomInset
        if (list.paddingTop != top || list.paddingBottom != bottom) {
            list.setPadding(list.paddingLeft, top, list.paddingRight, bottom)
        }
        syncRefreshOffset()
    }

    private var refreshOffsetStart = Int.MIN_VALUE
    private var refreshOffsetEnd = Int.MIN_VALUE

    private fun syncRefreshOffset() {
        val head = findViewById<View>(R.id.head_box) ?: return
        val d = resources.displayMetrics.density
        val h = if (head.bottom > 0) head.bottom else head.height
        if (h <= 0) return
        val start = h - (24 * d).toInt()
        val end = h + (32 * d).toInt()
        if (start == refreshOffsetStart && end == refreshOffsetEnd) return
        try {
            refresh.setProgressViewOffset(false, start, end)
            refreshOffsetStart = start
            refreshOffsetEnd = end
        } catch (e: Exception) {
        }
    }

    /* The call log was already built here, but nothing opened it on mobile
       while the desktop client has had a calls menu all along. It now hangs
       off the chat-list header beside search, where Telegram keeps it. */
    private fun addCallsButton() {
        val search = findViewById<View>(R.id.search_btn) ?: return
        val bar = search.parent as? ViewGroup ?: return
        if (bar.findViewWithTag<View>("calls_btn") != null) return
        val dp = resources.displayMetrics.density
        val button = android.widget.FrameLayout(this).apply {
            tag = "calls_btn"
            isClickable = true; isFocusable = true
            contentDescription = getString(R.string.calls_title)
            setOnClickListener { showCallLog() }
        }
        val icon = ImageView(this).apply {
            tag = "accent"
            setImageResource(R.drawable.ic_phone)
            setColorFilter(Ui.accent(this@MainActivity))
            scaleType = ImageView.ScaleType.FIT_CENTER
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            val pad = (11 * dp).toInt()
            setPadding(pad, pad, pad, pad)
        }
        button.addView(icon, android.widget.FrameLayout.LayoutParams(-1, -1))
        callsIcon = icon
        callsBadge = TextView(this).apply {
            gravity = Gravity.CENTER
            textSize = 12f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Color.WHITE)
            minimumWidth = (20 * dp).toInt()
            minimumHeight = (20 * dp).toInt()
            setPadding((4 * dp).toInt(), 0, (4 * dp).toInt(), 0)
            background = android.graphics.drawable.GradientDrawable().apply {
                setColor(Accent.col(this@MainActivity, R.color.danger)); cornerRadius = 10 * dp
            }
            setTag(R.id.tag_accent_skip, true)
            visibility = View.GONE
        }
        button.addView(callsBadge, android.widget.FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.END))
        bar.addView(button, bar.indexOfChild(search), ViewGroup.LayoutParams((48 * dp).toInt(), (48 * dp).toInt()))
        Ui.press(button)
    }

    private fun callPrefs() = getSharedPreferences("messenger.calls.v1." + Notice.scope(), MODE_PRIVATE)

    private fun callId(row: JSONObject): String = row.optString("id").ifBlank {
        row.optString("callId") + ":" + row.optString("chatId") + ":" + row.optLong("at")
    }

    private fun paintCallBadge(rows: org.json.JSONArray) {
        val seen = callPrefs().getStringSet("viewed", emptySet()) ?: emptySet()
        var unread = 0
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            if (if(row.has("unread"))row.optBoolean("unread") else row.optString("status") == "missed" && !row.optBoolean("outgoing") && !seen.contains(callId(row))) unread++
        }
        callsBadge?.text = Ui.number(if (unread > 99) "99+" else unread.toString())
        callsBadge?.visibility = if (unread > 0) View.VISIBLE else View.GONE
        findViewById<View>(R.id.main_root)?.findViewWithTag<View>("calls_btn")?.contentDescription =
            if (unread > 0) getString(R.string.nui_calls_badge, Ui.number(unread.toString())) else getString(R.string.calls_title)
    }

    private fun markCallLogViewed(rows: org.json.JSONArray) {
        lifecycleScope.launch {try{withContext(Dispatchers.IO){Api.callsRead()}}catch(_:Exception){}}
        val seen = HashSet(callPrefs().getStringSet("viewed", emptySet()) ?: emptySet())
        for (i in 0 until rows.length()) rows.optJSONObject(i)?.let { seen.add(callId(it));if(it.has("unread"))it.put("unread",false) }
        callPrefs().edit().putStringSet("viewed", seen).apply()
        paintCallBadge(rows)
    }

    private fun refreshCallBadge() {
        if (callsLoading || !Store.isLoggedIn) return
        callsLoading = true
        val scope = Notice.scope()
        lifecycleScope.launch {
            try {
                val rows = withContext(Dispatchers.IO) { Api.calls(200).optJSONArray("calls") }
                if (rows != null && Notice.scope() == scope) paintCallBadge(rows)
            } catch (_: Exception) {
                // A failed refresh must not clear an unread badge.
            } finally { callsLoading = false }
        }
    }

    private fun showSettings() {
        startActivity(Intent(this, SettingsActivity::class.java))
        overridePendingTransition(R.anim.tab_in, R.anim.tab_out)
    }

    private fun showNewSheet() {
        val dialog = Dialog(this)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val view = LayoutInflater.from(this).inflate(R.layout.sheet_new, null)
        Ui.reglass(view)
        dialog.setContentView(view)
        Ui.paintAccent(view)
        val w = dialog.window
        if (w != null) {
            w.setBackgroundDrawableResource(android.R.color.transparent)
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            w.setGravity(Gravity.BOTTOM)
        }
        view.findViewById<View>(R.id.new_group_row).setOnClickListener {
            dialog.dismiss()
            openCreate("group")
        }
        view.findViewById<View>(R.id.new_channel_row).setOnClickListener {
            dialog.dismiss()
            openCreate("channel")
        }
        view.findViewById<View>(R.id.new_contact_row).setOnClickListener {
            dialog.dismiss()
            startActivity(Intent(this, ContactsActivity::class.java))
        }
        view.findViewById<View>(R.id.new_cancel).setOnClickListener { dialog.dismiss() }
        dialog.show()
        Glass.blurWindow(dialog.window)
    }

    private fun openCreate(kind: String) {
        val i = Intent(this, NewGroupActivity::class.java)
        i.putExtra("kind", kind)
        startActivity(i)
    }


    private val mutedIds = HashSet<String>()

    private val mentionChats = HashSet<String>()
    private val reactionChats = HashMap<String, String>()

    private fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) {
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) notifDeniedDialog()
            askBattery()
            return
        }
        val granted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            askBattery()
            return
        }
        ActivityCompat.requestPermissions(
            this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 88
        )
    }

    private fun notifDeniedDialog() {
        if (Store.notifPromptSeen) return
        if (isFinishing || isDestroyed) return
        Store.notifPromptSeen = true
        Crash.guard("notif-dialog") {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.notif_perm_title)
            .setMessage(getString(R.string.notif_perm_body))
            .setPositiveButton(R.string.notif_perm_open) { _, _ -> openNotifSettings() }
            .setNegativeButton(R.string.notif_perm_later, null)
            .show()
        }
    }

    private fun openNotifSettings() {
        try {
            val i = Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            i.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName)
            startActivity(i)
            return
        } catch (e: Exception) { }
        try {
            val i = Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            i.data = android.net.Uri.fromParts("package", packageName, null)
            startActivity(i)
        } catch (e: Exception) { }
    }

    private fun askBattery() {
        if (!Store.backgroundDelivery) return
        if (Store.batteryAsked) return
        window.decorView.postDelayed({
            if (!isFinishing && !isDestroyed) Battery.prompt(this)
        }, 1400L)
    }

    private var phoneNudgeDone = false

    /**
     * Uploads our end-to-end key bundle once per launch. Without a bundle in
     * the directory nobody can open a secret chat with this phone: the other
     * side just sits on "waiting for your contact". It is a single GET when
     * everything is already in place, so running it on every start is cheap.
     */
    private var keysDone = false

    private fun publishE2EKeys() {
        if (keysDone) return
        if (!Store.isLoggedIn) return
        if (Store.userId.isNullOrBlank()) return
        keysDone = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { E2E.publish(this@MainActivity) }
            } catch (e: Exception) {
                keysDone = false
            }
        }
    }

    private fun phoneNudge() {
        if (phoneNudgeDone) return
        if (!Store.isLoggedIn) return
        if (Store.userId.isNullOrBlank()) return
        if (Store.phone.isNotBlank()) { phoneNudgeDone = true; return }
        val now = System.currentTimeMillis()
        if (now < Store.phoneNudgeSnooze) return
        phoneNudgeDone = true
        if (isFinishing || isDestroyed) return
        try {
            Ui.AccentBuilder(this@MainActivity, R.style.AppDialog)
                .setTitle(R.string.phone_nudge_title)
                .setMessage(getString(R.string.phone_nudge_body))
                .setPositiveButton(R.string.phone_nudge_go) { _, _ ->
                    val i = Intent(this@MainActivity, PrivacyActivity::class.java)
                    i.putExtra("page", "phone")
                    startActivity(i)
                }
                .setNegativeButton(R.string.phone_nudge_later) { _, _ ->
                    Store.phoneNudgeSnooze =
                        System.currentTimeMillis() + 7L * 24 * 3600 * 1000
                }
                .show()
        } catch (e: Throwable) {
        }
    }

    private var passNudgeDone = false

    /* An account handed out by an administrator carries a password the
       administrator knows. The server marks it, and this asks its owner for a
       password of their own at the first sign-in on the phone. The mark is
       dropped by the server as soon as the change goes through. */
    private fun forcePasswordChange() {
        if (passNudgeDone) return
        if (!Store.isLoggedIn) return
        if (!Store.mustChangePassword) return
        passNudgeDone = true
        if (isFinishing || isDestroyed) return
        askForcedPassword()
    }

    private fun askForcedPassword() {
        val d = (resources.displayMetrics.density)
        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.setPadding((20 * d).toInt(), (8 * d).toInt(), (20 * d).toInt(), 0)
        val note = TextView(this)
        note.text = getString(R.string.force_pass_body)
        note.textSize = 13.5f
        note.setTextColor(ContextCompat.getColor(this, R.color.sub))
        box.addView(note)
        val cur = EditText(this)
        cur.hint = getString(R.string.force_pass_cur)
        cur.setSingleLine(true)
        cur.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        box.addView(cur)
        val n1 = EditText(this)
        n1.hint = getString(R.string.force_pass_new)
        n1.setSingleLine(true)
        n1.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        box.addView(n1)
        val n2 = EditText(this)
        n2.hint = getString(R.string.force_pass_rep)
        n2.setSingleLine(true)
        n2.inputType = android.text.InputType.TYPE_CLASS_TEXT or
            android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        box.addView(n2)
        val dlg = try {
            Ui.AccentBuilder(this, R.style.AppDialog)
                .setTitle(R.string.force_pass_title)
                .setView(box)
                .setPositiveButton(R.string.force_pass_go, null)
                .setCancelable(false)
                .show()
        } catch (e: Throwable) {
            return
        }
        dlg.getButton(AlertDialog.BUTTON_POSITIVE)?.setOnClickListener {
            val a = cur.text.toString()
            val b = n1.text.toString()
            val c = n2.text.toString()
            if (b.length < 8) {
                Toast.makeText(this, R.string.force_pass_short, Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            if (b != c) {
                Toast.makeText(this, R.string.force_pass_mismatch, Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            lifecycleScope.launch {
                try {
                    withContext(Dispatchers.IO) { Api.changePassword(a, b) }
                    Toast.makeText(
                        this@MainActivity, R.string.force_pass_done, Toast.LENGTH_SHORT
                    ).show()
                    dlg.dismiss()
                } catch (e: Exception) {
                    Toast.makeText(
                        this@MainActivity, e.message ?: getString(R.string.err_unknown),
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private var handleFixDone = false

    private fun ensureHandle() {
        if (handleFixDone) return
        if (!Store.isLoggedIn) return
        if (!Store.userHandle.isNullOrBlank()) { handleFixDone = true; return }
        handleFixDone = true
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.me() }
                Store.saveUser(res.optJSONObject("user") ?: res)
            } catch (e: Exception) {
            }
        }
    }

    private var lockSyncDone = false

    private fun syncAppLock() {
        if (lockSyncDone) return
        if (!Store.isLoggedIn) return
        lockSyncDone = true
        lifecycleScope.launch {
            try {
                val lock = withContext(Dispatchers.IO) { Api.appLock() }
                Store.applyServerLock(lock)
            } catch (e: Exception) {
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 88) return
        val ok = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        Crash.guard("perm-result") {
            if (!ok) notifDeniedDialog()
            askBattery()
        }
    }

    /**
     * Disk copy first, always. The saved list is painted before any network work
     * starts, so opening the app is instant whether the server answers or not.
     */
    private var primed = false

    private fun primeFromCache() {
        if (primed || all.isNotEmpty()) return
        primed = true
        lifecycleScope.launch {
            val cached = withContext(Dispatchers.IO) { Cache.loadChats(this@MainActivity) }
            if (all.isNotEmpty() || cached == null || cached.length() == 0) return@launch
            val fromDisk = ArrayList<Chat>(cached.length())
            for (i in 0 until cached.length()) {
                val c = cached.optJSONObject(i) ?: continue
                val peer = c.optJSONObject("peer")
                val last = c.optJSONObject("last")
                fromDisk.add(
                    Chat(
                        id = c.optString("id"),
                        title = c.optString("title", getString(R.string.nui_untitled)),
                        type = c.optString("type", "private"),
                        unread = c.optInt("unread", 0),
                        lastText = previewOf(this@MainActivity, last),
                        lastAt = lastAtOf(c),
                        online = peer?.optBoolean("online", false) ?: false,
                        avatar = c.optString("avatar", ""),
                        archived = c.optBoolean("archived", false),
                        pinnedChat = c.optBoolean("pinnedChat", false),
                        peerId = peer?.optString("id", "") ?: "",
                        muted = c.optBoolean("muted", false),
                        secret = c.optBoolean("secret", false)
                    )
                )
            }
            if (all.isNotEmpty()) return@launch
            all.clear()
            all.addAll(fromDisk)
            buildChips()
            applyFilter()
        }
    }

    private fun setSkeletonVisible(visible: Boolean) {
        val sk = findViewById<View>(R.id.chat_skeleton_container) ?: return
        sk.visibility = if (visible && all.isEmpty()) View.VISIBLE else View.GONE
    }

    private fun loadChats(silent: Boolean = false) {
        lastLoadAt = System.currentTimeMillis()
        primeFromCache()
        if (all.isEmpty() && !silent) {
            setSkeletonVisible(true)
        }
        val gen = ++loadGen
        val root = findViewById<View>(R.id.main_root)
        root?.removeCallbacks(syncRun)
        lifecycleScope.launch {
            try {
                val syncRes = withContext(Dispatchers.IO) { Api.sync() }
                if (gen != loadGen) return@launch
                setSkeletonVisible(false)
                val u = syncRes.optJSONObject("user")
                if (u != null) Store.saveUser(u)
                val lock = syncRes.optJSONObject("appLock")
                if (lock != null) Store.applyServerLock(lock)
                Store.openReports = syncRes.optInt("openReports", 0)
                val arr = syncRes.optJSONArray("chats") ?: org.json.JSONArray()
                Cache.saveChats(this@MainActivity, arr)
                recoverPendingNotices(arr)
                mutedIds.clear()
                val fresh = ArrayList<Chat>(arr.length())
                for (i in 0 until arr.length()) {
                    val c: org.json.JSONObject = arr.optJSONObject(i) ?: continue
                    if (c.optBoolean("muted", false)) mutedIds.add(c.optString("id"))
                    val peer = c.optJSONObject("peer")
                    val last = c.optJSONObject("last")
                    val isPeerAdmin = peer?.optBoolean("superAdmin", false) == true ||
                        peer?.optString("username") == "iamamir" ||
                        peer?.optString("id") == "iamamir"
                    val isVer = c.optString("id") == "public" || c.optString("id") == "sysbot" ||
                        peer?.optString("id") == "sysbot" || isPeerAdmin ||
                        c.optBoolean("verified", false)

                    fresh.add(
                        Chat(
                            id = c.optString("id"),
                            title = c.optString("title", getString(R.string.nui_untitled)),
                            type = c.optString("type", "private"),
                            unread = c.optInt("unread", 0),
                            lastText = previewOf(this@MainActivity, last),
                            lastAt = lastAtOf(c),
                            online = peer?.optBoolean("online", false) ?: false,
                            avatar = c.optString("avatar", ""),
                            archived = c.optBoolean("archived", false),
                            pinnedChat = c.optBoolean("pinnedChat", false),
                            peerId = c.optJSONObject("peer")?.optString("id", "") ?: "",
                            muted = c.optBoolean("muted", false),
                            secret = c.optBoolean("secret", false),
                            verified = isVer
                        )
                    )
                }
                all.clear()
                all.addAll(fresh)
                loadStories()
                // folders are a separate endpoint; a failure here must not hide the chats
                try {
                    val farr = withContext(Dispatchers.IO) { Api.folders() }
                    folders.clear()
                    for (i in 0 until farr.length()) {
                        val o = farr.optJSONObject(i) ?: continue
                        val ids = ArrayList<String>()
                        val idsArr = o.optJSONArray("chatIds")
                        if (idsArr != null) for (j in 0 until idsArr.length()) ids.add(idsArr.optString(j))
                        folders.add(Folder(o.optString("id"), o.optString("title", ""), ids))
                    }
                } catch (e: Exception) {
                }
                buildChips()
                applyFilter()
                if (!NativeSettingsData.powerSavingEnabled) Prefetch.run(this@MainActivity)
            } catch (e: Exception) {
                if (gen != loadGen) return@launch
                if (silent && all.isNotEmpty()) return@launch
                val cached = Cache.loadChats(this@MainActivity)
                if (cached != null && cached.length() > 0) {
                    val fromDisk = ArrayList<Chat>(cached.length())
                    for (i in 0 until cached.length()) {
                        val c = cached.optJSONObject(i) ?: continue
                        val peer = c.optJSONObject("peer")
                        val last = c.optJSONObject("last")
                        fromDisk.add(
                            Chat(
                                id = c.optString("id"),
                                title = c.optString("title", getString(R.string.nui_untitled)),
                                type = c.optString("type", "private"),
                                unread = c.optInt("unread", 0),
                                lastText = previewOf(this@MainActivity, last),
                                lastAt = lastAtOf(c),
                                online = peer?.optBoolean("online", false) ?: false,
                                avatar = c.optString("avatar", ""),
                            archived = c.optBoolean("archived", false),
                            pinnedChat = c.optBoolean("pinnedChat", false),
                            peerId = c.optJSONObject("peer")?.optString("id", "") ?: "",
                            muted = c.optBoolean("muted", false),
                            secret = c.optBoolean("secret", false)
                            )
                        )
                    }
                    all.clear()
                    all.addAll(fromDisk)
                    applyFilter()
                    statusHint(getString(R.string.offline_cached))
                } else {
                    val detail = when (e) {
                        is Api.ApiError -> e.message ?: "(${e.status})"
                        else -> e.message ?: e.javaClass.simpleName
                    }
                    emptyView.text = getString(R.string.nui_chats_load_error)
                    emptyView.visibility = View.VISIBLE
                    /* \u06f1\u06f2\u066b\u06f6\u06f6 \u2014 \u0646\u0635\u0628\u0650 \u062a\u0627\u0632\u0647 \u0628\u0627 \u062d\u0633\u0627\u0628\u0650 \u0627\u0632 \u067e\u06cc\u0634 \u0633\u0627\u062e\u062a\u0647: \u0646\u0647 \u06a9\u0634\u06cc \u0631\u0648\u06cc \u062f\u06cc\u0633\u06a9
                       \u0647\u0633\u062a \u0648 \u0646\u0647 \u06af\u0641\u062a\u06af\u0648\u06cc\u06cc \u062f\u0631 \u062d\u0627\u0641\u0638\u0647\u060c \u067e\u0633 \u0627\u06af\u0631 \u0647\u0645\u06cc\u0646 \u06cc\u06a9 \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0634\u06a9\u0633\u062a
                       \u0628\u062e\u0648\u0631\u062f \u0635\u0641\u062d\u0647 \u062a\u0627 \u0627\u0628\u062f \u062e\u0627\u0644\u06cc \u0645\u06cc\u200c\u0645\u0627\u0646\u062f \u0648 \u06a9\u0627\u0631\u0628\u0631 \u0645\u062c\u0628\u0648\u0631 \u0645\u06cc\u200c\u0634\u0648\u062f \u0627\u0632
                       \u0645\u062e\u0627\u0637\u0628\u06cc\u0646 \u06cc\u06a9 \u06af\u0641\u062a\u06af\u0648 \u0628\u0627\u0632 \u06a9\u0646\u062f. \u062a\u0644\u0627\u0634\u0650 \u062e\u0648\u062f\u06a9\u0627\u0631 \u0628\u0627 \u0639\u0642\u0628\u200c\u0646\u0634\u06cc\u0646\u06cc
                       \u062a\u062f\u0631\u06cc\u062c\u06cc (\u06f2\u060c \u06f4\u060c \u06f8\u060c \u06f1\u06f6 \u062b\u0627\u0646\u06cc\u0647) \u0627\u06cc\u0646 \u062d\u0627\u0644\u062a \u0631\u0627 \u0645\u06cc\u200c\u0628\u0646\u062f\u062f. */
                    if (all.isEmpty()) retrySoon()
                }
            } finally {
                refresh.isRefreshing = false
            }
        }
    }

    /** \u0634\u0645\u0627\u0631\u0646\u062f\u0647\u0654 \u062a\u0644\u0627\u0634\u0650 \u062f\u0648\u0628\u0627\u0631\u0647\u0654 \u0641\u0647\u0631\u0633\u062a \u0648\u0642\u062a\u06cc \u0647\u06cc\u0686 \u062f\u0627\u062f\u0647\u200c\u0627\u06cc \u0646\u062f\u0627\u0631\u06cc\u0645 */
    private var coldTries = 0
    private val coldRun = Runnable {
        if (all.isEmpty() && resumedNow) {
            Realtime.wake()
            loadChats(true)
        }
    }

    private fun parseStoriesJson(res: JSONObject) {
        val myArr = res.optJSONArray("myStories") ?: org.json.JSONArray()
        val myItems = ArrayList<StoryItem>()
        for (i in 0 until myArr.length()) {
            val o = myArr.optJSONObject(i) ?: continue
            myItems.add(StoryItem.fromJson(o))
        }

        val uArr = res.optJSONArray("userStories") ?: org.json.JSONArray()
        val uGroups = ArrayList<UserStoryGroup>()
        for (i in 0 until uArr.length()) {
            val o = uArr.optJSONObject(i) ?: continue
            val u = o.optJSONObject("user")
            val sArr = o.optJSONArray("stories") ?: org.json.JSONArray()
            val sItems = ArrayList<StoryItem>()
            for (j in 0 until sArr.length()) {
                val so = sArr.optJSONObject(j) ?: continue
                sItems.add(StoryItem.fromJson(so))
            }
            if (sItems.isNotEmpty()) {
                uGroups.add(
                    UserStoryGroup(
                        userId = u?.optString("id", "") ?: "",
                        userName = u?.optString("name", "") ?: "",
                        userAvatar = u?.optString("avatar", "") ?: "",
                        stories = sItems,
                        hasUnread = o.optBoolean("hasUnread", false)
                    )
                )
            }
        }

        if (res.optBoolean("disabled", false)) {
            storiesMiniBtn.visibility = View.GONE
            storiesTrayContainer.visibility = View.GONE
            return
        }
        storiesAdapter.myStories.clear()
        storiesAdapter.myStories.addAll(myItems)
        storiesAdapter.userGroups.clear()
        storiesAdapter.userGroups.addAll(uGroups)
        storiesAdapter.notifyDataSetChanged()

        val d = resources.displayMetrics.density
        storiesMiniStack.removeAllViews()
        val display = ArrayList<Pair<String, Boolean>>()
        if (myItems.isNotEmpty()) {
            display.add(Pair(Store.userAvatar ?: (Store.userName ?: "Me").take(1), false))
        }
        for (g in uGroups.take(3)) {
            display.add(Pair(g.userAvatar.ifBlank { g.userName.take(1) }, g.hasUnread))
        }
        if (display.isEmpty()) {
            display.add(Pair(Store.userAvatar ?: (Store.userName ?: "Me").take(1), false))
        }

        for (idx in display.indices.take(3)) {
            val item = display[idx]
            val ring = FrameLayout(this@MainActivity).apply {
                val s = (26 * d).toInt()
                val lp = FrameLayout.LayoutParams(s, s).apply {
                    setMargins((idx * 16 * d).toInt(), 0, 0, 0)
                }
                layoutParams = lp
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    if (item.second) {
                        setColor(Color.parseColor("#E040FB"))
                        setStroke((1.5f * d).toInt(), Color.parseColor("#FF1493"))
                    } else {
                        setColor(Ui.accent(this@MainActivity))
                        setStroke((1.5f * d).toInt(), Accent.col(this@MainActivity, R.color.panel))
                    }
                }
            }
            val tv = TextView(this@MainActivity).apply {
                val s = (22 * d).toInt()
                layoutParams = FrameLayout.LayoutParams(s, s, Gravity.CENTER)
                setTextColor(Color.WHITE)
                textSize = 10f
                gravity = Gravity.CENTER
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Ui.accent(this@MainActivity))
                }
                text = item.first.take(1).uppercase()
                if (item.first.startsWith("http") || item.first.startsWith("/")) {
                    Media.avatarInto(this, item.first, item.first.take(1))
                }
            }
            ring.addView(tv)
            storiesMiniStack.addView(ring)
        }

        storiesMiniBtn.visibility = if (storiesExpanded) View.INVISIBLE else View.VISIBLE
        storiesTrayContainer.visibility = if (storiesExpanded) View.VISIBLE else View.GONE
    }

    private fun loadStories() {
        if (!Store.isLoggedIn) return
        Store.cachedStories?.let { cached ->
            try {
                parseStoriesJson(JSONObject(cached))
            } catch (_: Exception) {}
        }
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val res = Api.getStories()
                Store.cachedStories = res.toString()
                withContext(Dispatchers.Main) {
                    parseStoriesJson(res)
                }
            } catch (_: Exception) {}
        }
    }

    private fun toggleStoriesTray(expand: Boolean) {
        if (storiesExpanded == expand) return
        storiesExpanded = expand
        val generation = ++storyMorphGeneration
        storiesTrayContainer.animate().cancel()
        storiesMiniBtn.animate().cancel()
        val animate = Ui.animationsEnabled && (android.os.Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled())
        fun reset() {
            storiesTrayContainer.alpha = 1f
            storiesTrayContainer.scaleX = 1f; storiesTrayContainer.scaleY = 1f
            storiesTrayContainer.translationX = 0f; storiesTrayContainer.translationY = 0f
            storiesMiniBtn.alpha = 1f
        }
        if (expand) {
            loadStories()
            storiesTrayContainer.visibility = View.VISIBLE
            storiesMiniBtn.visibility = View.INVISIBLE
            storiesTrayContainer.layoutParams = storiesTrayContainer.layoutParams.apply { height = ViewGroup.LayoutParams.WRAP_CONTENT }
            if (!animate) { reset(); syncListPadding(); return }
            storiesTrayContainer.alpha = 0f
            storiesTrayContainer.post {
                if (generation != storyMorphGeneration || !storiesExpanded || storiesTrayContainer.width == 0 || storiesTrayContainer.height == 0) return@post
                val from = IntArray(2); val to = IntArray(2)
                storiesMiniBtn.getLocationInWindow(from); storiesTrayContainer.getLocationInWindow(to)
                storiesTrayContainer.pivotX = 0f; storiesTrayContainer.pivotY = 0f
                storiesTrayContainer.translationX = (from[0] - to[0]).toFloat()
                storiesTrayContainer.translationY = (from[1] - to[1]).toFloat()
                storiesTrayContainer.scaleX = (storiesMiniBtn.width.toFloat() / storiesTrayContainer.width).coerceIn(0.05f, 1f)
                storiesTrayContainer.scaleY = (storiesMiniBtn.height.toFloat() / storiesTrayContainer.height).coerceIn(0.05f, 1f)
                storiesTrayContainer.animate().alpha(1f).scaleX(1f).scaleY(1f).translationX(0f).translationY(0f)
                    .setDuration(270L).setInterpolator(DecelerateInterpolator(1.7f)).start()
                syncListPadding()
            }
        } else {
            if (!animate || storiesTrayContainer.width == 0 || storiesTrayContainer.height == 0) {
                storiesTrayContainer.visibility = View.GONE; storiesMiniBtn.visibility = View.VISIBLE
                reset(); syncListPadding(); return
            }
            val from = IntArray(2); val to = IntArray(2)
            storiesTrayContainer.getLocationInWindow(from); storiesMiniBtn.getLocationInWindow(to)
            storiesTrayContainer.pivotX = 0f; storiesTrayContainer.pivotY = 0f
            storiesTrayContainer.animate().alpha(0f)
                .scaleX((storiesMiniBtn.width.toFloat() / storiesTrayContainer.width).coerceIn(0.05f, 1f))
                .scaleY((storiesMiniBtn.height.toFloat() / storiesTrayContainer.height).coerceIn(0.05f, 1f))
                .translationX((to[0] - from[0]).toFloat()).translationY((to[1] - from[1]).toFloat())
                .setDuration(210L).setInterpolator(DecelerateInterpolator(1.5f)).withEndAction {
                    if (generation == storyMorphGeneration && !storiesExpanded) {
                        storiesTrayContainer.visibility = View.GONE; storiesMiniBtn.visibility = View.VISIBLE
                        reset(); syncListPadding()
                    }
                }.start()
        }
    }

    private fun retrySoon() {
        if (coldTries >= 5) return
        coldTries += 1
        val wait = 2000L * (1L shl (coldTries - 1))   // \u06f2\u060c \u06f4\u060c \u06f8\u060c \u06f1\u06f6\u060c \u06f3\u06f2 \u062b\u0627\u0646\u06cc\u0647
        val root = findViewById<View>(R.id.main_root) ?: return
        root.removeCallbacks(coldRun)
        root.postDelayed(coldRun, wait)
    }

    private fun pendingApplied(): List<Chat> {
        val q = try { Outbox.pending("pref") } catch (e: Exception) { emptyList<JSONObject>() }
        if (q.isEmpty()) return all
        val map = HashMap<String, JSONObject>()
        for (d in q) {
            val id = d.optString("chatId")
            if (id.isEmpty()) continue
            val cur = map[id]
            if (cur == null) {
                val cp = JSONObject()
                val ks = d.keys()
                while (ks.hasNext()) { val k = ks.next(); cp.put(k, d.get(k)) }
                map[id] = cp
            } else {
                val ks = d.keys()
                while (ks.hasNext()) { val k = ks.next(); cur.put(k, d.get(k)) }
            }
        }
        if (map.isEmpty()) return all
        return all.map { c ->
            val d = map[c.id]
            if (d == null) c else c.copy(
                pinnedChat = if (d.has("pinned")) d.optBoolean("pinned", c.pinnedChat) else c.pinnedChat,
                muted = if (d.has("muted")) d.optBoolean("muted", c.muted) else c.muted,
                archived = if (d.has("archived")) d.optBoolean("archived", c.archived) else c.archived,
                unread = if (d.has("read") && d.optBoolean("read", false)) 0 else c.unread
            )
        }
    }

    private fun applyFilter() {
        val before = ArrayList(shown)
        shown.clear()
        val archiveMode = filterKey == "archived"
        if (filterKey == "locked" && (!ChatLock.revealed || !ChatLock.any(this))) {
            filterKey = "all"
            paintChips()
        }
        val lockedMode = filterKey == "locked"
        val anyLocked = ChatLock.any(this)
        for (c in pendingApplied()) {
            val locked = anyLocked && ChatLock.isLocked(this, c.id)
            if (lockedMode) {
                if (!locked) continue
            } else {
                if (locked) continue
                if (c.archived != archiveMode) continue
            }
            val passFilter = when {
                filterKey == "unread" -> c.unread > 0
                filterKey == "private" -> c.type == "private"
                filterKey == "groups" -> c.type == "group"
                filterKey == "channels" -> c.type == "channel"
                filterKey.startsWith("folder:") -> {
                    val fid = filterKey.substring(7)
                    folders.firstOrNull { it.id == fid }?.chatIds?.contains(c.id) == true
                }
                else -> true
            }
            val passQuery = query.isEmpty() || c.title.contains(query, ignoreCase = true)
            if (passFilter && passQuery) shown.add(c)
        }
        // Telegram order: pinned chats first, then the newest activity
        val ordered = shown.sortedWith(
            compareByDescending<Chat> { it.pinnedChat }.thenByDescending { it.lastAt }
        )
        shown.clear()
        shown.addAll(ordered)
        val diff = androidx.recyclerview.widget.DiffUtil.calculateDiff(
            object : androidx.recyclerview.widget.DiffUtil.Callback() {
                override fun getOldListSize() = before.size
                override fun getNewListSize() = shown.size
                override fun areItemsTheSame(o: Int, n: Int) = before[o].id == shown[n].id
                override fun areContentsTheSame(o: Int, n: Int) = before[o] == shown[n]
            },
            true
        )
        diff.dispatchUpdatesTo(adapter)
        if (all.isNotEmpty()) setSkeletonVisible(false)
        emptyView.visibility = if (shown.isEmpty() && all.isNotEmpty()) View.VISIBLE else View.GONE
        list.post {
            for (i in 0 until list.childCount) {
                val v = list.getChildAt(i) ?: continue
                if (v.alpha < 1f) { v.animate().cancel(); v.alpha = 1f }
            }
        }
    }

    /**
     * Telegram shows "connecting..." right under the title, so the app never
     * looks frozen while the LAN link is down. Same idea here.
     */
    override fun onConnectionChange(connected: Boolean) {
        runOnUiThread {
            val cameBack = connected && !netOk
            if (cameBack && resumedNow) loadChats(true)
            if (netOk == connected && connBar.visibility != View.VISIBLE) return@runOnUiThread
            netOk = connected
            connBar.removeCallbacks(showConnRun)
            if (connected) {
                if (connBar.visibility == View.VISIBLE) {
                    stopConnAnim()
                    connBar.text = getString(R.string.connected_now)
                    connBar.postDelayed({
                        if (netOk) connBar.visibility = View.GONE
                    }, 900L)
                }
            } else {
                /* Cached chats keep showing. The pill only appears when the link
                   is still down after a grace period, so a slow Wi-Fi handshake
                   never throws the whole app into "offline" like before. */
                connBar.removeCallbacks(showConnRun)
                connBar.postDelayed(showConnRun, 2200L)
            }
        }
    }

    // ---------- animated "connecting" pill (Telegram style) ----------

    private val showConnRun = Runnable {
        if (!netOk) {
            startConnAnim()
            connBar.visibility = View.VISIBLE
            if (Ui.animationsEnabled) {
                connBar.alpha = 0f
                connBar.translationY = -6f
                connBar.animate().alpha(1f).translationY(0f).setDuration(220L)
                    .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
            } else {
                connBar.alpha = 1f
            }
        }
    }

    private var connTick: Runnable? = null
    private var connStep = 0

    private fun startConnAnim() {
        stopConnAnim()
        connStep = 0
        val base = getString(R.string.connecting)
        val run = object : Runnable {
            override fun run() {
                connStep = (connStep + 1) % 4
                val dots = when (connStep) {
                    1 -> "."
                    2 -> ".."
                    3 -> "..."
                    else -> ""
                }
                connBar.text = base + dots
                if (Ui.animationsEnabled && connStep == 0) {
                    connBar.animate().cancel()
                    connBar.scaleX = 0.965f
                    connBar.scaleY = 0.965f
                    connBar.animate().scaleX(1f).scaleY(1f).setDuration(420L).start()
                }
                connBar.postDelayed(this, 420L)
            }
        }
        connTick = run
        connBar.text = base
        connBar.post(run)
    }

    private fun stopConnAnim() {
        val r = connTick ?: return
        connBar.removeCallbacks(r)
        connTick = null
        connBar.animate().cancel()
        connBar.scaleX = 1f
        connBar.scaleY = 1f
    }

    // ---------- chat actions: archive, mute, folders, invite link ----------

    // ---------- telegram style bulk selection ----------
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (selectMode) {
            endSelect()
            return
        }
        super.onBackPressed()
    }

    private fun toggleSelect(c: Chat?) {
        if (selectMode && c == null) {
            endSelect()
            return
        }
        if (!selectMode) {
            selectMode = true
            picked.clear()
            val bar = findViewById<View>(R.id.main_sel_bar)
            bar.visibility = View.VISIBLE
            bar.alpha = 0f
            bar.translationY = -18f * resources.displayMetrics.density
            bar.animate().alpha(1f).translationY(0f).setDuration(200L).start()
            bar.bringToFront()
            headPill()?.let { pill ->
                pill.animate().alpha(0f).scaleX(0.96f).scaleY(0.96f)
                    .setDuration(160L).withEndAction { pill.visibility = View.INVISIBLE }.start()
            }
            wireSelectBar()
            adapter.notifyDataSetChanged()
        }
        if (c != null) togglePick(c) else paintSelect()
    }

    private fun endSelect() {
        if (!selectMode) return
        selectMode = false
        picked.clear()
        val bar = findViewById<View>(R.id.main_sel_bar)
        bar.animate().alpha(0f).translationY(-18f * resources.displayMetrics.density)
            .setDuration(160L).withEndAction { bar.visibility = View.GONE }.start()
        headPill()?.let { pill ->
            pill.visibility = View.VISIBLE
            pill.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(220L)
                .setInterpolator(android.view.animation.OvershootInterpolator(1.6f)).start()
        }
        adapter.notifyDataSetChanged()
    }

    private fun togglePick(c: Chat) {
        if (!picked.remove(c.id)) picked.add(c.id)
        if (picked.isEmpty()) {
            endSelect()
            return
        }
        paintSelect()
        val i = shown.indexOfFirst { it.id == c.id }
        if (i >= 0) adapter.notifyItemChanged(i)
    }

    private fun headPill(): View? {
        val box = findViewById<ViewGroup>(R.id.head_box) ?: return null
        return if (box.childCount > 0) box.getChildAt(0) else null
    }

    private fun paintSelect() {
        val count = findViewById<TextView>(R.id.ms_count)
        count.text = Ui.number(picked.size.toString()) + " " + getString(R.string.selected_chats)
        Ui.pop(count)
    }

    private fun wireSelectBar() {
        findViewById<View>(R.id.ms_close).setOnClickListener { endSelect() }
        findViewById<View>(R.id.ms_read).setOnClickListener { bulkRead() }
        findViewById<View>(R.id.ms_mute).setOnClickListener { bulkPref("mute") }
        findViewById<View>(R.id.ms_pin).setOnClickListener { bulkPref("pin") }
        findViewById<View>(R.id.ms_delete).setOnClickListener { bulkDelete() }
        Ui.press(
            findViewById(R.id.ms_close), findViewById(R.id.ms_read),
            findViewById(R.id.ms_mute), findViewById(R.id.ms_pin),
            findViewById(R.id.ms_delete)
        )
    }

    private fun chosen(): List<Chat> = all.filter { picked.contains(it.id) }

    private fun bulkRead() {
        val items = chosen()
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    for (c in items) Api.read(c.id, 999999)
                }
            } catch (e: Exception) {
                for (c in items) {
                    Outbox.add("read", JSONObject().apply {
                        put("chatId", c.id)
                        put("maxSeq", 999999)
                    })
                }
            }
            endSelect()
            loadChats()
        }
    }

    private fun bulkPref(kind: String) {
        val items = chosen()
        val on = if (kind == "mute") items.any { !it.muted } else items.any { !it.pinnedChat }
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    for (c in items) {
                        if (kind == "mute") Api.pref(c.id, muted = on)
                        else Api.pref(c.id, pinned = on)
                    }
                }
            } catch (e: Exception) {
                for (c in items) {
                    Outbox.add("pref", JSONObject().apply {
                        put("chatId", c.id)
                        if (kind == "mute") put("muted", on) else put("pinned", on)
                    })
                }
                statusHint(getString(R.string.offline_queued))
            }
            endSelect()
            loadChats()
        }
    }

    private fun bulkDelete() {
        val items = chosen()
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.chat_delete)
            .setMessage(Ui.number(items.size.toString()) + " " + getString(R.string.selected_chats))
            .setPositiveButton(R.string.chat_delete) { _, _ ->
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            for (c in items) if (c.id != "public") Api.leave(c.id)
                        }
                    } catch (e: Exception) {
                        statusHint(e.message ?: "")
                    }
                    endSelect()
                    loadChats()
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun showChatMenu(c: Chat) {
        val labels = ArrayList<String>()
        val actions = ArrayList<() -> Unit>()

        labels.add(getString(if (c.pinnedChat) R.string.pin_chat_undo else R.string.pin_chat_do))
        actions.add { setPinnedChat(c, !c.pinnedChat) }

        labels.add(getString(if (c.archived) R.string.archive_undo else R.string.archive_do))
        actions.add { setArchived(c, !c.archived) }

        labels.add(getString(if (c.muted) R.string.unmute_do else R.string.mute_do))
        actions.add { setMuted(c, !c.muted) }

        labels.add(getString(R.string.folder_add_to))
        actions.add { pickFolder(c) }

        if (c.type == "group" || c.type == "channel") {
            labels.add(getString(R.string.invite_label))
            actions.add { showInvite(c, false) }
        }

        if (c.type == "private" && c.peerId.isNotBlank()) {
            labels.add(getString(R.string.block_do))
            actions.add { confirmBlock(c) }
            labels.add(getString(R.string.delete_and_block))
            actions.add { confirmDeleteChat(c, true) }
        }

        if (c.id != "public") {
            labels.add(ChatLock.menuLabel(this, c.id))
            actions.add {
                ChatLock.toggle(this, c.id) {
                    buildChips()
                    applyFilter()
                }
            }
            labels.add(getString(R.string.chat_delete))
            actions.add { confirmDeleteChat(c, false) }
        }

        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(c.title)
            .setItems(labels.toTypedArray()) { _, which -> actions[which]() }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun setArchived(c: Chat, value: Boolean) {
        UndoBar.show(
            this,
            getString(if (value) R.string.undo_archived else R.string.undo_unarchived),
            preview = { patchLocal(c.id) { it.copy(archived = value) } },
            commit = { pushArchived(c.id, value) },
            revert = { patchLocal(c.id) { it.copy(archived = !value) } }
        )
    }

    private fun pushArchived(chatId: String, value: Boolean) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.pref(chatId, archived = value) }
            } catch (e: Exception) {
                patchLocal(chatId) { it.copy(archived = !value) }
                queuePref(chatId) { put("archived", value) }
            }
        }
    }

    private fun patchLocal(chatId: String, edit: (Chat) -> Chat) {
        val i = all.indexOfFirst { it.id == chatId }
        if (i < 0) return
        all[i] = edit(all[i])
        applyFilter()
    }

    private fun queuePref(chatId: String, build: JSONObject.() -> Unit) {
        val d = JSONObject().apply { put("chatId", chatId) }.apply(build)
        Outbox.add("pref", d)
        statusHint(getString(R.string.offline_queued))
        applyFilter()
    }

    private fun setMuted(c: Chat, value: Boolean) {
        if (value) mutedIds.add(c.id) else mutedIds.remove(c.id)
        patchLocal(c.id) { it.copy(muted = value) }
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.pref(c.id, muted = value) }
            } catch (e: Exception) {
                queuePref(c.id) { put("muted", value) }
            }
        }
    }

    private fun setPinnedChat(c: Chat, value: Boolean) {
        UndoBar.show(
            this,
            getString(if (value) R.string.undo_pinned else R.string.undo_unpinned),
            preview = { patchLocal(c.id) { it.copy(pinnedChat = value) } },
            commit = { pushPinned(c.id, value) },
            revert = { patchLocal(c.id) { it.copy(pinnedChat = !value) } }
        )
    }

    private fun pushPinned(chatId: String, value: Boolean) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.pref(chatId, pinned = value) }
            } catch (e: Exception) {
                patchLocal(chatId) { it.copy(pinnedChat = !value) }
                queuePref(chatId) { put("pinned", value) }
            }
        }
    }

    private fun confirmBlock(c: Chat) {
        if (c.peerId.isBlank()) return
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(getString(R.string.block_q, c.title))
            .setPositiveButton(getString(R.string.block_do)) { _, _ -> doBlock(c) }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun doBlock(c: Chat) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.blockUser(c.peerId, true) }
                statusHint(getString(R.string.blocked_ok))
            } catch (e: Exception) {
                statusHint(e.message ?: "")
            }
        }
    }

    private fun confirmDeleteChat(c: Chat, alsoBlock: Boolean) {
        val label = if (alsoBlock) getString(R.string.delete_and_block) else getString(R.string.chat_delete)
        val b = Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(getString(R.string.chat_delete_q, c.title))
            .setPositiveButton(label) { _, _ -> doDeleteChat(c, alsoBlock, false) }
            .setNegativeButton(android.R.string.cancel, null)
        if (!alsoBlock && c.type == "private") {
            b.setNeutralButton(getString(R.string.delete_for_both)) { _, _ ->
                confirmDeleteBoth(c)
            }
        }
        b.show()
    }

    private fun confirmDeleteBoth(c: Chat) {
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(getString(R.string.delete_for_both_q, c.title))
            .setPositiveButton(getString(R.string.delete_for_both)) { _, _ ->
                doDeleteChat(c, false, true)
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun doDeleteChat(c: Chat, alsoBlock: Boolean, forBoth: Boolean = false) {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    if (alsoBlock && c.peerId.isNotBlank()) Api.blockUser(c.peerId, true)
                    Api.leave(c.id, forBoth)
                }
                statusHint(getString(R.string.chat_deleted_ok))
                loadChats()
            } catch (e: Exception) {
                statusHint(e.message ?: "")
            }
        }
    }

    /** Swipe start-to-end pins the chat, end-to-start archives it. */
    private val swipeFill = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val swipeLabelPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val swipeChip = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    private val swipeRect = android.graphics.RectF()

    private fun isRtlUi(): Boolean =
        resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL

    private fun drawSwipeHint(c: android.graphics.Canvas, item: View, tx: Float, chat: Chat?) {
        if (tx == 0f) return
        val d = resources.displayMetrics.density
        val archive = if (isRtlUi()) tx > 0f else tx < 0f
        val pinned = chat?.pinnedChat == true
        val archived = chat?.archived == true

        val abs = Math.abs(tx)
        val reach = Math.max(1f, item.width * 0.42f)
        val raw = Math.min(1.25f, abs / reach)
        val armed = abs >= item.width * 0.22f

        val base = if (archive) Accent.col(this, R.color.accent2) else Accent.col(this, R.color.accent)
        swipeFill.color = base
        swipeFill.alpha = (255 * (0.55f + 0.45f * Math.min(1f, raw))).toInt()

        val padY = 3f * d
        val top = item.top + padY
        val bottom = item.bottom - padY
        val left = if (tx > 0f) item.left.toFloat() else item.right - abs
        val right = if (tx > 0f) item.left + abs else item.right.toFloat()
        swipeRect.set(left, top, right, bottom)
        val r = 14f * d
        c.drawRoundRect(swipeRect, r, r, swipeFill)

        val iconRes = if (archive) {
            if (archived) R.drawable.ic_chats else R.drawable.ic_archive
        } else {
            if (pinned) R.drawable.ic_unpin else R.drawable.ic_pin
        }
        val label = getString(
            if (archive) {
                if (archived) R.string.archive_undo else R.string.archive_do
            } else {
                if (pinned) R.string.pin_chat_undo else R.string.pin_chat_do
            }
        )

        val on = ContextCompat.getColor(this, R.color.on_accent)
        val cy = (top + bottom) / 2f
        val chipR = (17f * d) * (if (armed) 1.12f else 0.86f + 0.14f * Math.min(1f, raw))
        val edge = 22f * d
        val cx = if (tx > 0f) item.left + edge + chipR else item.right - edge - chipR
        val fade = Math.min(1f, raw * 1.8f)

        swipeChip.color = on
        swipeChip.alpha = (255 * 0.22f * fade).toInt()
        c.drawCircle(cx, cy, chipR, swipeChip)

        val icon = ContextCompat.getDrawable(this, iconRes)
        if (icon != null) {
            icon.mutate()
            icon.setColorFilter(on, android.graphics.PorterDuff.Mode.SRC_IN)
            val half = chipR * 0.62f
            icon.setBounds(
                (cx - half).toInt(), (cy - half).toInt(),
                (cx + half).toInt(), (cy + half).toInt()
            )
            icon.alpha = (255 * fade).toInt()
            icon.draw(c)
        }

        swipeLabelPaint.color = on
        swipeLabelPaint.alpha = (255 * Math.min(1f, Math.max(0f, (raw - 0.35f) * 2.2f))).toInt()
        swipeLabelPaint.textSize = 12.5f * d
        swipeLabelPaint.isFakeBoldText = true
        swipeLabelPaint.textAlign =
            if (tx > 0f) android.graphics.Paint.Align.LEFT else android.graphics.Paint.Align.RIGHT
        val gap = chipR + 12f * d
        val lx = if (tx > 0f) cx + gap else cx - gap
        c.drawText(label, lx, cy + 4.5f * d, swipeLabelPaint)
    }

    private var swipeArmed = false

    private var swipePendingId: String? = null
    private var swipePendingArchive = false

    /** Swipe start-to-end pins the chat, end-to-start archives it. */
    private fun attachSwipe() {
        val cb = object : androidx.recyclerview.widget.ItemTouchHelper.SimpleCallback(
            0,
            androidx.recyclerview.widget.ItemTouchHelper.START or
                androidx.recyclerview.widget.ItemTouchHelper.END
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
                val w = Math.max(1, item.width).toFloat()
                val abs = Math.abs(dX)
                val soft = w * 0.30f
                val damped = if (abs <= soft) abs else soft + (abs - soft) * 0.32f
                val limit = w * 0.55f
                val tx = (if (dX < 0f) -1f else 1f) * Math.min(damped, limit)
                val pos = vh.bindingAdapterPosition
                val chat = if (pos >= 0 && pos < shown.size) shown[pos] else null
                drawSwipeHint(c, item, tx, chat)

                val trigger = w * 0.22f
                if (abs >= trigger && isCurrentlyActive && chat != null) {
                    if (!swipeArmed) {
                        swipeArmed = true
                        item.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                    }
                    swipePendingId = chat.id
                    swipePendingArchive = dX < 0f
                } else if (abs < trigger && isCurrentlyActive) {
                    if (swipeArmed) swipeArmed = false
                    swipePendingId = null
                }

                super.onChildDraw(c, rv, vh, tx, dY, actionState, isCurrentlyActive)
            }

            override fun onSwiped(vh: RecyclerView.ViewHolder, direction: Int) {
                swipeArmed = false
                swipePendingId = null
                vh.itemView.animate().cancel()
                vh.itemView.translationX = 0f
                val pos = vh.bindingAdapterPosition
                if (pos >= 0 && pos < shown.size) adapter.notifyItemChanged(pos)
            }

            override fun clearView(rv: RecyclerView, vh: RecyclerView.ViewHolder) {
                super.clearView(rv, vh)
                swipeArmed = false
                val item = vh.itemView
                item.animate().cancel()
                item.translationX = 0f
                item.translationY = 0f
                item.alpha = 1f
                item.scaleX = 1f
                item.scaleY = 1f

                val id = swipePendingId
                swipePendingId = null
                if (id == null) return
                val archive = swipePendingArchive
                rv.post {
                    val target = all.firstOrNull { it.id == id } ?: return@post
                    if (archive) setArchived(target, !target.archived)
                    else setPinnedChat(target, !target.pinnedChat)
                }
            }
        }
        androidx.recyclerview.widget.ItemTouchHelper(cb).attachToRecyclerView(list)
    }

    private fun pickFolder(c: Chat) {
        if (folders.isEmpty()) {
            statusHint(getString(R.string.folders_empty))
            startActivity(Intent(this, FoldersActivity::class.java))
            return
        }
        val names = folders.map { f ->
            if (f.chatIds.contains(c.id)) f.title + "  ✓" else f.title
        }.toTypedArray()
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(getString(R.string.folder_add_to))
            .setItems(names) { _, which ->
                val f = folders[which]
                val ids = ArrayList<String>(f.chatIds)
                if (ids.contains(c.id)) ids.remove(c.id) else ids.add(c.id)
                lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) { Api.saveFolder(f.id, f.title, ids) }
                        statusHint(getString(R.string.folder_saved))
                        loadChats()
                    } catch (e: Exception) {
                        statusHint(e.message ?: "")
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun showInvite(c: Chat, revoke: Boolean) {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.inviteLink(c.id, revoke) }
                val path = res.optString("link", "")
                val link = Store.server.trimEnd('/') + path
                if (revoke) statusHint(getString(R.string.invite_new_ok))
                Ui.AccentBuilder(this@MainActivity, R.style.AppDialog)
                    .setTitle(getString(R.string.invite_label))
                    .setMessage(link)
                    .setPositiveButton(getString(R.string.invite_copy)) { _, _ ->
                        val cm = getSystemService(android.content.Context.CLIPBOARD_SERVICE)
                            as android.content.ClipboardManager
                        cm.setPrimaryClip(android.content.ClipData.newPlainText("invite", link))
                        statusHint(getString(R.string.invite_copied))
                    }
                    .setNeutralButton(getString(R.string.invite_revoke)) { _, _ -> showInvite(c, true) }
                    .setNegativeButton(android.R.string.cancel, null)
                    .show()
            } catch (e: Exception) {
                statusHint(e.message ?: "")
            }
        }
    }

    private fun statusHint(text: String) {
        if (text.isBlank()) return
        android.widget.Toast.makeText(this, text, android.widget.Toast.LENGTH_SHORT).show()
    }

    private fun notifyIfNeeded(data: JSONObject) {
        val chatId = data.optString("chatId")
        if (chatId.isBlank() || chatId == Store.activeChatId) return
        if (mutedIds.contains(chatId)) return
        val msg = data.optJSONObject("message") ?: return
        if (msg.optBoolean("silent", false)) return
        if (msg.optString("service", "").isNotBlank()) return
        val authorId = msg.optString("authorId")
        if (authorId.isNotBlank() && authorId == Store.userId) return
        val title = all.firstOrNull { it.id == chatId }?.title ?: getString(R.string.notif_new_message)
        val body = previewOf(this@MainActivity, msg)
        Notifier.notifyMessage(
            this, chatId, title, msg.optString("authorName", ""), body,
            msg.optInt("seq", 0)
        )
    }

    private fun mentionIfNeeded(data: JSONObject) {
        val chatId = data.optString("chatId")
        if (chatId.isBlank() || chatId == Store.activeChatId) return
        val seq = data.optInt("seq", 0)
        if (seq > 0 && seq <= Store.mentionSeen(chatId)) return
        val from = data.optJSONObject("from")
        val who = from?.optString("name", "")?.takeIf { it.isNotBlank() }
            ?: from?.optString("username", "")?.takeIf { it.isNotBlank() }
            ?: getString(R.string.mention_someone)
        val title = all.firstOrNull { it.id == chatId }?.title ?: getString(R.string.notif_new_message)
        Notifier.notifyMention(
            this, chatId, title, who, Markup.plain(this, data.optString("text", "")), seq
        )
    }

    override fun onEvent(type: String, data: JSONObject) {
        if(type=="call.logged"||type=="calls.read"){runOnUiThread{refreshCallBadge()};return}
        if (type == "msg.new") {
            val message = data.optJSONObject("message")
            val nx = message?.optJSONObject("nx")
            if (message?.optString("authorId") == "sysbot" && nx?.optString("kind") == "announce") showAnnounce(nx)
        }
        if (type == "msg.new" && !NotifyService.alive) notifyIfNeeded(data)
        if (type == "mention" && !NotifyService.alive) mentionIfNeeded(data)
        if (type == "mention") {
            val cid = data.optString("chatId")
            val sq = data.optInt("seq", 0)
            if (cid.isNotBlank() && cid != Store.activeChatId && sq > Store.mentionSeen(cid)) {
                if (mentionChats.add(cid)) adapter.notifyDataSetChanged()
            }
        }
        if (type == "msg.react") {
            val cid = data.optString("chatId")
            val reactions = data.optJSONObject("reactions")
            val keys = reactions?.keys()
            var lastEm = "❤️"
            var count = 0
            if (keys != null) {
                while (keys.hasNext()) {
                    val k = keys.next()
                    val arr = reactions.optJSONArray(k)
                    if (arr != null && arr.length() > 0) {
                        lastEm = k
                        count += arr.length()
                    }
                }
            }
            if (cid.isNotBlank() && cid != Store.activeChatId && count > 0) {
                reactionChats[cid] = lastEm
                runOnUiThread { adapter.notifyDataSetChanged() }
            }
        }
        if (type == "typing") {
            val fromId = data.optString("userId", "")
            if (fromId.isNotEmpty() && fromId == Store.userId) return
            val cid = data.optString("chatId", "")
            if (cid.isNotBlank()) {
                val kind = data.optString("kind", "typing")
                val isEn = Ui.locale(this@MainActivity).language == "en"
                val hint = when (kind) {
                    "photo" -> if (isEn) "sending a photo…" else "در حال ارسال عکس…"
                    "video" -> if (isEn) "sending a video…" else "در حال ارسال ویدیو…"
                    "voice" -> if (isEn) "recording audio…" else "در حال ضبط صدا…"
                    "file" -> if (isEn) "sending a file…" else "در حال ارسال فایل…"
                    else -> if (isEn) "typing…" else "در حال نوشتن…"
                }
                typingMap[cid] = Pair(hint, System.currentTimeMillis() + 4500L)
                runOnUiThread { adapter.notifyDataSetChanged() }
            }
        }
        if (type == "story.new") {
            runOnUiThread { loadStories() }
        }
        if (type == "contact.joined") {
            val name = data.optString("name", "")
            val isEn = Ui.locale(this@MainActivity).language == "en"
            val text = if (isEn) "$name joined Messenger" else "«$name» به پیام‌رسان پیوست"
            runOnUiThread {
                Ui.hint(this@MainActivity, text)
            }
        }
        when (type) {
            "msg.new" -> { applyNewLocal(data); scheduleSync() }
            "msg.read" -> { applyReadLocal(data); scheduleSync(1200L) }
            "msg.edited" -> {
                val cid = data.optString("chatId")
                val text = data.optString("text")
                if (cid.isNotBlank()) {
                    val idx = all.indexOfFirst { it.id == cid }
                    if (idx >= 0 && text.isNotBlank()) {
                        all[idx] = all[idx].copy(lastText = Markup.plain(this@MainActivity, Notice.localize(this@MainActivity, text)))
                        applyFilter()
                    }
                }
                scheduleSync(300L)
            }
            "msg.deleted", "msg.removed" -> scheduleSync(100L)
            "sync.online" -> loadChats(true)
            "presence" -> { applyPresenceLocal(data); scheduleSync(2500L) }
            "typing" -> {  }
            "chat.created", "chat.updated", "chat.pref", "chat.left",
            "chat.cleared", "user.updated", "folders.changed", "folders.updated" -> scheduleSync(300L)
            "announce" -> showAnnounce(data)
            "call.logged" -> refreshCallBadge()
            "chat.admins", "chat.restricted", "chat.titles" -> scheduleSync(300L)
            "account.logout", "account.banned" -> scheduleSync(300L)
        }
    }

    private fun applyNewLocal(d: JSONObject) {
        val chatId = d.optString("chatId")
        if (chatId.isBlank()) return
        val msg = d.optJSONObject("message") ?: return
        val i = all.indexOfFirst { it.id == chatId }
        if (i < 0) { loadChats(true); return }
        val cur = all[i]
        val mine = msg.optString("authorId") == (Store.userId ?: "")
        val at = msg.optLong("sentAt", System.currentTimeMillis())
        val seen = chatId == Store.activeChatId
        all[i] = cur.copy(
            lastText = previewOf(this@MainActivity, msg),
            lastAt = if (at > 0) at else cur.lastAt,
            unread = if (mine || seen) cur.unread else cur.unread + 1
        )
        applyFilter()
    }

    private fun applyReadLocal(d: JSONObject) {
        val chatId = d.optString("chatId")
        if (chatId.isBlank()) return
        if (d.optString("userId") != (Store.userId ?: "")) return
        val i = all.indexOfFirst { it.id == chatId }
        if (i < 0 || all[i].unread == 0) return
        all[i] = all[i].copy(unread = 0)
        applyFilter()
    }

    private fun applyPresenceLocal(d: JSONObject) {
        val uid = d.optString("userId")
        if (uid.isBlank()) return
        val online = d.optBoolean("online", false)
        var touched = false
        for (i in all.indices) {
            val c = all[i]
            if (c.type == "private" && c.peerId == uid && c.online != online) {
                all[i] = c.copy(online = online)
                touched = true
            }
        }
        if (touched) applyFilter()
    }


    private fun shortTime(ts: Long): String {
        if (ts <= 0L) return ""
        val now = Calendar.getInstance()
        val then = Calendar.getInstance()
        then.timeInMillis = ts
        val sameDay = now.get(Calendar.YEAR) == then.get(Calendar.YEAR) &&
            now.get(Calendar.DAY_OF_YEAR) == then.get(Calendar.DAY_OF_YEAR)
        if (sameDay) {
            val h = then.get(Calendar.HOUR_OF_DAY)
            val m = then.get(Calendar.MINUTE)
            return String.format("%02d:%02d", h, m)
        }
        val days = (now.timeInMillis - ts) / 86400000L
        if (days < 7) {
            /* \u06f1\u06f2\u066b\u06f6\u06f8 \u2014 \u0646\u0627\u0645\u0650 \u0631\u0648\u0632 \u0627\u0632 \u062e\u0648\u062f\u0650 \u0633\u06cc\u0633\u062a\u0645 \u0645\u06cc\u200c\u0622\u06cc\u062f\u060c \u0646\u0647 \u0627\u0632 \u0622\u0631\u0627\u06cc\u0647\u0654 \u0641\u0627\u0631\u0633\u06cc\u0650
               \u0633\u062e\u062a\u200c\u06a9\u062f\u0634\u062f\u0647. \u0628\u0627\u06af\u06cc \u06a9\u0647 \u06a9\u0627\u0631\u0628\u0631 \u062f\u06cc\u062f: \u00ab\u0631\u0648\u06cc \u0632\u0628\u0627\u0646 \u0627\u0646\u06af\u0644\u06cc\u0633\u06cc \u0631\u0648\u0632\u0647\u0627 \u0631\u0627
               \u0641\u0627\u0631\u0633\u06cc \u0645\u06cc\u200c\u0646\u0648\u06cc\u0633\u062f \u2014 \u0645\u062b\u0644\u0627\u064b \u067e\u0646\u062c\u0634\u0646\u0628\u0647\u00bb. SimpleDateFormat \u0628\u0627
               locale\u0650 \u0641\u0639\u0627\u0644\u0650 \u0628\u0631\u0646\u0627\u0645\u0647 (\u06a9\u0647 AppCompatDelegate \u062a\u0646\u0638\u06cc\u0645\u0634 \u0645\u06cc\u200c\u06a9\u0646\u062f)
               \u062e\u0648\u062f\u0634 \u00abThu\u00bb \u06cc\u0627 \u00ab\u067e\u0646\u062c\u0634\u0646\u0628\u0647\u00bb \u0645\u06cc\u200c\u062f\u0647\u062f. */
            return try {
                java.text.SimpleDateFormat("EEE", uiLocale()).format(java.util.Date(ts))
            } catch (e: Exception) {
                java.text.SimpleDateFormat("EEE").format(java.util.Date(ts))
            }
        }
        return String.format("%02d/%02d", then.get(Calendar.MONTH) + 1, then.get(Calendar.DAY_OF_MONTH))
    }

    /**
     * \u0632\u0628\u0627\u0646\u0650 \u0641\u0639\u0627\u0644\u0650 \u0631\u0627\u0628\u0637.
     *
     * \u06f1\u06f2\u066b\u06f6\u06f8 \u2014 \u0627\u0632 AppCompatDelegate \u062e\u0648\u0627\u0646\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f \u0646\u0647 Locale.getDefault():
     * \u06a9\u0627\u0631\u0628\u0631 \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f \u0632\u0628\u0627\u0646\u0650 \u0628\u0631\u0646\u0627\u0645\u0647 \u0631\u0627 \u062c\u062f\u0627 \u0627\u0632 \u0632\u0628\u0627\u0646\u0650 \u06af\u0648\u0634\u06cc \u0639\u0648\u0636 \u06a9\u0646\u062f (Store.lang)
     * \u0648 \u0647\u0645\u0627\u0646 \u0627\u0646\u062a\u062e\u0627\u0628 \u0628\u0627\u06cc\u062f \u062f\u0631 \u062a\u0627\u0631\u06cc\u062e \u0648 \u0631\u0648\u0632 \u0647\u0645 \u062f\u06cc\u062f\u0647 \u0634\u0648\u062f.
     */
    private fun uiLocale(): java.util.Locale {
        try {
            val list = androidx.appcompat.app.AppCompatDelegate.getApplicationLocales()
            val l = list.get(0)
            if (l != null) return l
        } catch (e: Throwable) { }
        val tag = Store.lang
        if (tag.isNotBlank()) {
            try { return java.util.Locale.forLanguageTag(tag) } catch (e: Exception) { }
        }
        return java.util.Locale.getDefault()
    }

    /**
     * Full-screen announcement from a workspace administrator.
     *
     * Broadcasts used to be posted into the public channel, where they were buried
     * under ordinary traffic. They now arrive as a dedicated realtime event, take
     * over the screen exactly once, and remain in the service mailbox afterwards.
     */
    /** Formats a call length as m:ss; empty when the call was never answered. */
    private fun callDurationText(sec: Int): String {
        if (sec <= 0) return ""
        val m = sec / 60
        val r = sec % 60
        return m.toString() + ":" + (if (r < 10) "0" else "") + r
    }

    /**
     * Call history.
     *
     * The rows come from the server rather than being rebuilt locally, so the
     * same list appears on every device and survives a reinstall. Each row
     * carries the direction, whether the call was answered, and how long it
     * lasted. Reached by holding the Chats tab.
     */
    private fun showCallLog() {
        if (callLogDialog?.isShowing == true) return
        val density = resources.displayMetrics.density
        fun px(n: Int) = (n * density).toInt()
        val dlg = Dialog(this)
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(px(12), px(12), px(12), px(12))
            Ui.surface(this, R.drawable.sheet_bg)
        }
        val title = TextView(this).apply {
            setText(R.string.calls_title); textSize = 20f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Accent.col(this@MainActivity, R.color.text))
            setPadding(px(4), px(8), px(4), px(16))
        }
        card.addView(title)
        val rowsBox = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val scroll = android.widget.ScrollView(this).apply { addView(rowsBox) }
        card.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        val note = TextView(this).apply {
            setText(R.string.peek_loading); textSize = 14f; gravity = Gravity.CENTER
            setTextColor(Accent.col(this@MainActivity, R.color.sub)); setPadding(px(12), px(32), px(12), px(32))
        }
        rowsBox.addView(note)
        val close = TextView(this).apply {
            setText(R.string.close); textSize = 16f; gravity = Gravity.CENTER; minimumHeight = px(48)
            setTextColor(Ui.accent(this@MainActivity)); setOnClickListener { dlg.dismiss() }
        }
        card.addView(close)
        dlg.setContentView(card)
        callLogDialog = dlg
        dlg.setOnDismissListener { callLogDialog = null }
        dlg.show()
        Glass.blurWindow(dlg.window)
        dlg.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dlg.window?.setLayout(-1, (resources.displayMetrics.heightPixels * 0.78f).toInt())
        dlg.window?.setGravity(Gravity.BOTTOM)
        Ui.insetPad(card, bottom = true)
        val scope = Notice.scope()
        lifecycleScope.launch {
            try {
                val rows = withContext(Dispatchers.IO) { Api.calls(200).optJSONArray("calls") ?: org.json.JSONArray() }
                if (!dlg.isShowing || Notice.scope() != scope) return@launch
                rowsBox.removeAllViews()
                if (rows.length() == 0) {
                    note.setText(R.string.calls_empty); rowsBox.addView(note)
                }
                for (i in 0 until rows.length()) {
                    val c = rows.optJSONObject(i) ?: continue
                    val missed = c.optString("status") == "missed" && !c.optBoolean("outgoing")
                    val row = LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                        minimumHeight = px(76); setPadding(px(4), px(10), px(4), px(10))
                    }
                    val icon = ImageView(this@MainActivity).apply {
                        setImageResource(R.drawable.ic_phone)
                        setColorFilter(if (missed) Accent.col(this@MainActivity, R.color.danger) else Ui.accent(this@MainActivity))
                        setPadding(px(8), px(8), px(8), px(8))
                        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                    }
                    row.addView(icon, LinearLayout.LayoutParams(px(44), px(44)))
                    val labels = LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL; setPadding(px(8), 0, px(4), 0)
                    }
                    val name = TextView(this@MainActivity).apply {
                        text = c.optString("title").ifBlank { getString(if (c.optString("kind") == "group") R.string.call_group_kind else R.string.nui_untitled) }
                        textSize = 16f; setTypeface(typeface, android.graphics.Typeface.BOLD)
                        setTextColor(Accent.col(this@MainActivity, if (missed) R.color.danger else R.color.text))
                    }
                    labels.addView(name)
                    val status = when (c.optString("status")) {
                        "missed" -> getString(R.string.call_missed)
                        "declined" -> getString(R.string.call_declined)
                        else -> getString(if (c.optBoolean("outgoing")) R.string.call_outgoing else R.string.call_log_incoming)
                    }
                    val bits = arrayListOf(status,
                        getString(if (c.optBoolean("video")) R.string.call_log_video else R.string.call_voice))
                    callDurationText(c.optInt("duration")).takeIf { it.isNotBlank() }?.let { bits.add(Ui.number(it)) }
                    val at = c.optLong("at")
                    if (at > 0) bits.add(Ui.number(java.text.SimpleDateFormat("d MMM · HH:mm", Ui.locale(this@MainActivity)).format(java.util.Date(at))))
                    labels.addView(TextView(this@MainActivity).apply {
                        text = bits.joinToString(" · "); textSize = 14f
                        setTextColor(Accent.col(this@MainActivity, R.color.sub))
                    })
                    row.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
                    val cid = c.optString("chatId")
                    if (cid.isNotBlank()) row.setOnClickListener {
                        dlg.dismiss()
                        startActivity(Intent(this@MainActivity, ChatActivity::class.java)
                            .putExtra("chatId", cid).putExtra("title", name.text.toString()))
                    }
                    rowsBox.addView(row)
                }
                // Only successfully rendered history counts as viewed.
                markCallLogViewed(rows)
                Ui.readable(card)
            } catch (_: Exception) {
                if (dlg.isShowing && Notice.scope() == scope) {
                    note.text = getString(R.string.nui_load_error) + "\n" + getString(R.string.nui_retry)
                    note.setOnClickListener { dlg.dismiss(); showCallLog() }
                }
            }
        }
    }

    private fun showAnnounce(data: JSONObject) {
        Notice.enqueue(this, data)
        showNextNotice()
    }

    /** Recover unread structured broadcasts from the service mailbox without reading it. */
    private fun recoverPendingNotices(chats: org.json.JSONArray) {
        if (noticesLoading) return
        val sources = (0 until chats.length()).mapNotNull { chats.optJSONObject(it) }.filter {
            (it.optBoolean("system") || it.optJSONObject("peer")?.optString("id") == "sysbot") && it.optInt("unread") > 0
        }
        if (sources.isEmpty()) return
        noticesLoading = true
        val scope = Notice.scope()
        lifecycleScope.launch {
            try {
                val found = withContext(Dispatchers.IO) {
                    val out = ArrayList<JSONObject>()
                    for (chat in sources) {
                        var before: Int? = null
                        val readSeq = chat.optInt("readSeq", 0)
                        for (page in 0 until 5) {
                            val arr = Api.messages(chat.optString("id"), 100, before).optJSONArray("messages") ?: break
                            if (arr.length() == 0) break
                            var earliest = Int.MAX_VALUE
                            for (i in 0 until arr.length()) {
                                val message = arr.optJSONObject(i) ?: continue
                                val seq = message.optInt("seq")
                                if (seq > 0) earliest = minOf(earliest, seq)
                                if (seq <= readSeq) continue
                                val nx = message.optJSONObject("nx") ?: continue
                                if (message.optString("authorId") == "sysbot" && nx.optString("kind") == "announce") out.add(nx)
                            }
                            if (earliest <= readSeq || earliest == Int.MAX_VALUE || arr.length() < 100 || earliest == before) break
                            before = earliest
                        }
                    }
                    out
                }
                if (Notice.scope() == scope) {
                    for (nx in found.sortedBy { it.optLong("at") }) Notice.enqueue(this@MainActivity, nx)
                    showNextNotice()
                }
            } catch (_: Exception) {
                // Keep locally pending notices; next chat refresh retries recovery.
            } finally { noticesLoading = false }
        }
    }

    private fun showNextNotice() {
        if (!resumedNow || isFinishing || noticeDialog?.isShowing == true || !Store.isLoggedIn) return
        if (Store.lockOn && !AppLock.unlocked) return
        val pending = Notice.pending(this)
        val data = pending.firstOrNull() ?: return
        val density = resources.displayMetrics.density
        fun px(n: Int) = (n * density).toInt()

        val dialog = Dialog(this)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        dialog.setCancelable(false)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#B3000000"))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            val padH = px(22)
            val padV = px(24)
            setPadding(padH, padV, padH, padV)
            val gd = GradientDrawable().apply {
                cornerRadius = 24 * density
                setColor(ContextCompat.getColor(this@MainActivity, R.color.card))
                setStroke(px(1.5f.toInt()), Color.parseColor("#33FFFFFF"))
            }
            background = gd
            elevation = 16 * density
        }

        val cardLp = FrameLayout.LayoutParams(
            (resources.displayMetrics.widthPixels * 0.88f).toInt().coerceAtMost(px(420)),
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            gravity = Gravity.CENTER
            marginEnd = px(20)
            marginStart = px(20)
        }
        root.addView(card, cardLp)

        // 1. Animated glowing alert icon badge
        val iconRing = FrameLayout(this).apply {
            val sz = px(58)
            layoutParams = LinearLayout.LayoutParams(sz, sz).apply {
                bottomMargin = px(14)
            }
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                colors = intArrayOf(Ui.accent(this@MainActivity), Color.parseColor("#FF5722"))
                gradientType = GradientDrawable.LINEAR_GRADIENT
                orientation = GradientDrawable.Orientation.TL_BR
            }
            val ic = ImageView(this@MainActivity).apply {
                setImageResource(R.drawable.ic_notification)
                setColorFilter(Color.WHITE)
                val pad = px(15)
                setPadding(pad, pad, pad, pad)
                layoutParams = FrameLayout.LayoutParams(-1, -1)
            }
            addView(ic)

            // Pulse animation
            val pulse = ValueAnimator.ofFloat(0.95f, 1.08f).apply {
                duration = 900L
                repeatMode = ValueAnimator.REVERSE
                repeatCount = ValueAnimator.INFINITE
                addUpdateListener {
                    val s = it.animatedValue as Float
                    scaleX = s
                    scaleY = s
                }
            }
            pulse.start()
        }
        card.addView(iconRing)

        // 2. Alert category pill
        val isEn = Ui.locale(this).language == "en"
        val pill = TextView(this).apply {
            text = if (isEn) "OFFICIAL NOTICE" else "اعلان رسمی"
            textSize = 11.5f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setTextColor(Ui.accent(this@MainActivity))
            setPadding(px(10), px(4), px(10), px(4))
            background = GradientDrawable().apply {
                cornerRadius = 99 * density
                setColor((Ui.accent(this@MainActivity) and 0x00FFFFFF) or 0x22000000)
            }
            val lp = LinearLayout.LayoutParams(-2, -2).apply {
                bottomMargin = px(10)
            }
            layoutParams = lp
        }
        card.addView(pill)

        // 3. Notice Title
        val titleText = data.optString("title").ifBlank { getString(R.string.announce_title) }
        val titleTv = TextView(this).apply {
            textSize = 19f
            setTypeface(null, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            setTextColor(ContextCompat.getColor(this@MainActivity, R.color.text))
            setPadding(0, 0, 0, px(12))
        }
        Emoji.applyInto(titleTv, titleText)
        card.addView(titleTv)

        // 4. Body in scroll view
        val rawBody = data.optString("body").ifBlank { data.optString("text") }
        val bodyTv = TextView(this).apply {
            textSize = Store.textSize.coerceIn(14, 18).toFloat()
            setLineSpacing(px(4).toFloat(), 1.22f)
            setTextColor(ContextCompat.getColor(this@MainActivity, R.color.text))
            setTextIsSelectable(true)
            gravity = if (isEn) Gravity.START else Gravity.START
        }
        Emoji.applyInto(bodyTv, rawBody)
        val maxScrollH = (resources.displayMetrics.heightPixels * 0.42f).toInt()
        val scroll = android.widget.ScrollView(this).apply {
            isVerticalScrollBarEnabled = true
            addView(bodyTv)
        }
        card.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f).apply {
            height = maxScrollH.coerceAtMost(px(260))
        })

        if (pending.size > 1) {
            card.addView(TextView(this).apply {
                text = getString(R.string.nui_notice_count, Ui.number(pending.size.toString()))
                textSize = 12.5f
                setTextColor(ContextCompat.getColor(this@MainActivity, R.color.sub))
                setPadding(0, px(10), 0, 0)
            })
        }

        // 5. Button
        val ok = TextView(this).apply {
            text = getString(R.string.announce_ok)
            textSize = 15f
            setTypeface(null, android.graphics.Typeface.BOLD)
            gravity = Gravity.CENTER
            minimumHeight = px(48)
            setPadding(px(24), px(10), px(24), px(10))
            background = GradientDrawable().apply {
                cornerRadius = 16 * density
                setColor(Ui.accent(this@MainActivity))
            }
            setTextColor(Color.WHITE)
            setOnClickListener {
                val nId = Notice.idOf(data)
                Notice.acknowledge(this@MainActivity, nId)
                lifecycleScope.launch(Dispatchers.IO) {
                    try {
                        val uid = Store.userId ?: ""
                        if (uid.isNotBlank()) Api.read("sys_$uid", 999999)
                        Api.read("sysbot", 999999)
                    } catch (_: Exception) {}
                }
                dialog.dismiss()
                noticeDialog = null
                showNextNotice()
            }
        }
        card.addView(ok, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, -2).apply {
            topMargin = px(18)
        })

        // Spring entrance animation
        card.scaleX = 0.82f
        card.scaleY = 0.82f
        card.alpha = 0f
        card.animate()
            .scaleX(1f).scaleY(1f).alpha(1f)
            .setDuration(280L)
            .setInterpolator(android.view.animation.OvershootInterpolator(1.8f))
            .start()

        dialog.setContentView(root)
        noticeDialog = dialog
        dialog.show()
        dialog.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                win.addFlags(android.view.WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                win.attributes = win.attributes.apply {
                    blurBehindRadius = (20 * density).toInt()
                }
            }
        }
    }

    /**
     * Read-only preview of a conversation, opened by long-pressing its avatar.
     *
     * The chat deliberately stays unread. This path only issues the GET that lists
     * messages and never touches the read endpoint, so the other side does not receive
     * a read receipt (delivery acknowledgement is a separate concern). Selection remains on the row itself.
     */
    private fun showPeek(c: Chat) {
        if (c.secret) { statusHint(getString(R.string.nui_peek_secret)); return }
        val density = resources.displayMetrics.density
        fun px(n: Int) = (n * density).toInt()
        val scope = Notice.scope()
        val dialog = Dialog(this)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            Ui.surface(this, R.drawable.card_bg)
        }
        val head = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(px(16), px(16), px(16), px(12))
        }
        val avatar = TextView(this).apply {
            text = c.title.take(1); textSize = 20f; gravity = Gravity.CENTER; Ui.avatarPaint(this, c.id)
        }
        head.addView(avatar, LinearLayout.LayoutParams(px(44), px(44)))
        val labels = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(px(12), 0, 0, 0) }
        labels.addView(TextView(this).apply {
            text = c.title; textSize = 18f; setTypeface(typeface, android.graphics.Typeface.BOLD)
            setTextColor(Accent.col(this@MainActivity, R.color.text)); maxLines = 2
        })
        labels.addView(TextView(this).apply {
            setText(R.string.nui_peek_read_only); textSize = 14f; setTextColor(Ui.accent(this@MainActivity))
        })
        head.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        card.addView(head)
        val status = TextView(this).apply {
            setText(R.string.peek_loading); textSize = 14f; gravity = Gravity.CENTER
            setTextColor(Accent.col(this@MainActivity, R.color.sub)); setPadding(px(16), px(8), px(16), px(8))
        }
        card.addView(status)
        val older = TextView(this).apply {
            setText(R.string.nui_peek_older); textSize = 14f; gravity = Gravity.CENTER; minimumHeight = px(48)
            setTextColor(Ui.accent(this@MainActivity)); visibility = View.GONE
        }
        card.addView(older)
        val messagesBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(px(12), px(12), px(12), px(12))
        }
        val scroll = android.widget.ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(Accent.col(this@MainActivity, R.color.chat_bg))
            addView(messagesBox)
        }
        card.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        card.addView(TextView(this).apply {
            setText(R.string.nui_peek_read_hint); textSize = 14f; gravity = Gravity.CENTER
            setTextColor(Accent.col(this@MainActivity, R.color.sub)); setPadding(px(12), px(8), px(12), 0)
        })
        val foot = LinearLayout(this).apply { setPadding(px(12), px(8), px(12), px(12)) }
        fun button(label: Int, accent: Boolean, action: () -> Unit): TextView = TextView(this).apply {
            setText(label); textSize = 16f; minimumHeight = px(48); gravity = Gravity.CENTER
            setPadding(px(12), px(12), px(12), px(12))
            Ui.surface(this, if (accent) R.drawable.btn_accent else R.drawable.btn_bg)
            setTextColor(if (accent) Ui.onColor(Ui.accent(this@MainActivity)) else Accent.col(this@MainActivity, R.color.text))
            if (accent) Ui.tintBg(this, Ui.accent(this@MainActivity))
            setOnClickListener { action() }
        }
        foot.addView(button(R.string.peek_close, false) { dialog.dismiss() }, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = px(8) })
        foot.addView(button(R.string.peek_open, true) {
            dialog.dismiss()
            startActivity(Intent(this@MainActivity, ChatActivity::class.java).putExtra("chatId", c.id).putExtra("title", c.title))
        }, LinearLayout.LayoutParams(0, -2, 1f))
        card.addView(foot)
        dialog.setContentView(card)
        dialog.show()
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setLayout(-1, (resources.displayMetrics.heightPixels * 0.88f).toInt())
        dialog.window?.setDimAmount(0.58f)
        Ui.insetPad(card, bottom = true)
        Ui.readable(card)
        FontManager.apply(card)
        val messages = java.util.TreeMap<Int, JSONObject>()
        var loading = false
        var hasEarlier = true
        fun render() {
            messagesBox.removeAllViews()
            var previousDay = ""
            for (message in messages.values) {
                if (message.optBoolean("deleted")) continue
                val out = message.optString("authorId") == Store.userId
                val at = message.optLong("sentAt", message.optLong("at", 0L))
                val date = if (at > 0) java.util.Date(at) else null
                val day = if (date != null) java.text.SimpleDateFormat("EEE, d MMM", Ui.locale(this@MainActivity)).format(date) else ""
                if (day.isNotBlank() && day != previousDay) {
                    messagesBox.addView(TextView(this@MainActivity).apply {
                        text = Ui.number(day); textSize = 14f; gravity = Gravity.CENTER
                        setTextColor(Accent.col(this@MainActivity, R.color.sub)); setPadding(0, px(12), 0, px(8))
                    })
                    previousDay = day
                }
                val bubble = LinearLayout(this@MainActivity).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(px(12), px(9), px(12), px(8))
                    Ui.surface(this, if (out) R.drawable.bubble_out else R.drawable.bubble_in)
                }
                val bg = Accent.col(this@MainActivity, if (out) R.color.bubble_out else R.color.bubble_in)
                val ink = Palette.fit(Accent.col(this@MainActivity, if (out) R.color.text_out else R.color.text_in), bg, 4.5)
                val max = (resources.displayMetrics.widthPixels * 0.78f).toInt().coerceAtLeast(px(120))
                fun line(value: String, size: Float, bold: Boolean = false): TextView = TextView(this@MainActivity).apply {
                    text = value; textSize = size; maxWidth = max; setTextColor(ink)
                    if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
                }
                if (!out && c.type != "private") {
                    val author = message.optString("authorName").ifBlank { message.optString("author") }
                    if (author.isNotBlank()) bubble.addView(line(author, 14f, true))
                }
                val reply = messages[message.optInt("replyTo")]
                if (reply != null) bubble.addView(line(previewOf(this@MainActivity, reply), 14f).apply {
                    maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END
                    setPadding(px(8), px(6), px(8), px(6))
                    setBackgroundColor((ink and 0x00ffffff) or 0x15000000)
                    Emoji.applyInto(this, text.toString())
                })
                val media = message.optJSONObject("media")
                val timed = message.optLong("ttl") > 0 || message.optLong("ttlSec") > 0 ||
                    message.optLong("expiresAt") > 0 || (media?.optLong("ttl") ?: 0L) > 0L
                val encrypted = message.has("enc") && !message.isNull("enc") || message.optBoolean("encrypted")
                val rawText = message.optString("text")
                val body = when {
                    message.optBoolean("deleted") -> getString(R.string.deleted_message)
                    encrypted -> getString(R.string.nui_peek_encrypted)
                    timed -> getString(R.string.nui_peek_timed)
                    else -> rawText
                }
                if (media != null && !timed && !encrypted && !message.optBoolean("deleted")) {
                    val kind = media.optString("kind", "file")
                    val url = media.optString("url", "")
                    if (url.isNotBlank()) {
                        when (kind) {
                            "image", "photo", "sticker", "gif" -> {
                                val iv = ImageView(this@MainActivity).apply {
                                    val h = if (kind == "sticker") px(140) else (max * 0.65f).toInt()
                                    val w = if (kind == "sticker") px(140) else max
                                    layoutParams = LinearLayout.LayoutParams(w, h).apply {
                                        topMargin = px(4); bottomMargin = px(4)
                                    }
                                    scaleType = if (kind == "sticker") ImageView.ScaleType.FIT_CENTER else ImageView.ScaleType.CENTER_CROP
                                    clipToOutline = true
                                    outlineProvider = object : android.view.ViewOutlineProvider() {
                                        override fun getOutline(v: View, outline: android.graphics.Outline) {
                                            outline.setRoundRect(0, 0, v.width, v.height, 10f * density)
                                        }
                                    }
                                }
                                Media.into(iv, url, max, true)
                                bubble.addView(iv)
                            }
                            "video", "videonote" -> {
                                val vBox = FrameLayout(this@MainActivity).apply {
                                    val side = if (kind == "videonote") px(150) else (max * 0.65f).toInt()
                                    layoutParams = LinearLayout.LayoutParams(if (kind == "videonote") px(150) else max, side).apply {
                                        topMargin = px(4); bottomMargin = px(4)
                                    }
                                    clipToOutline = true
                                    outlineProvider = object : android.view.ViewOutlineProvider() {
                                        override fun getOutline(v: View, outline: android.graphics.Outline) {
                                            val r = if (kind == "videonote") v.width / 2f else 10f * density
                                            outline.setRoundRect(0, 0, v.width, v.height, r)
                                        }
                                    }
                                }
                                val iv = ImageView(this@MainActivity).apply {
                                    layoutParams = FrameLayout.LayoutParams(-1, -1)
                                    scaleType = ImageView.ScaleType.CENTER_CROP
                                }
                                Media.into(iv, url, max, true)
                                val playIc = ImageView(this@MainActivity).apply {
                                    setImageResource(R.drawable.ic_play)
                                    setColorFilter(android.graphics.Color.WHITE)
                                    val s = px(36)
                                    layoutParams = FrameLayout.LayoutParams(s, s).apply { gravity = Gravity.CENTER }
                                    background = android.graphics.drawable.GradientDrawable().apply {
                                        shape = android.graphics.drawable.GradientDrawable.OVAL
                                        setColor(android.graphics.Color.parseColor("#88000000"))
                                    }
                                    setPadding(px(8), px(8), px(8), px(8))
                                }
                                vBox.addView(iv)
                                vBox.addView(playIc)
                                bubble.addView(vBox)
                            }
                            "voice", "audio" -> {
                                val voiceRow = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.HORIZONTAL
                                    gravity = Gravity.CENTER_VERTICAL
                                    setPadding(px(8), px(6), px(8), px(6))
                                    background = android.graphics.drawable.GradientDrawable().apply {
                                        cornerRadius = 14f * density
                                        setColor(Accent.col(this@MainActivity, R.color.panel2))
                                    }
                                    layoutParams = LinearLayout.LayoutParams(max, -2).apply {
                                        topMargin = px(4); bottomMargin = px(4)
                                    }
                                }
                                val playBtn = ImageView(this@MainActivity).apply {
                                    setImageResource(R.drawable.ic_play)
                                    setColorFilter(Ui.accent(this@MainActivity))
                                    val s = px(32)
                                    layoutParams = LinearLayout.LayoutParams(s, s).apply { marginEnd = px(8) }
                                    setPadding(px(6), px(6), px(6), px(6))
                                }
                                val wave = WaveView(this@MainActivity).apply {
                                    layoutParams = LinearLayout.LayoutParams(0, px(24), 1f)
                                }
                                val dur = TextView(this@MainActivity).apply {
                                    val dSec = media.optInt("duration", 0)
                                    text = if (dSec > 0) String.format("%d:%02d", dSec / 60, dSec % 60) else getString(R.string.media_voice)
                                    textSize = 12f
                                    setTextColor(ink)
                                    setPadding(px(6), 0, 0, 0)
                                }
                                voiceRow.addView(playBtn)
                                voiceRow.addView(wave)
                                voiceRow.addView(dur)
                                bubble.addView(voiceRow)
                            }
                            else -> {
                                val fileRow = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.HORIZONTAL
                                    gravity = Gravity.CENTER_VERTICAL
                                    setPadding(px(8), px(6), px(8), px(6))
                                    background = android.graphics.drawable.GradientDrawable().apply {
                                        cornerRadius = 10f * density
                                        setColor(Accent.col(this@MainActivity, R.color.panel2))
                                    }
                                    layoutParams = LinearLayout.LayoutParams(max, -2).apply { topMargin = px(4); bottomMargin = px(4) }
                                }
                                val ic = ImageView(this@MainActivity).apply {
                                    setImageResource(R.drawable.ic_file)
                                    setColorFilter(Ui.accent(this@MainActivity))
                                    val s = px(28)
                                    layoutParams = LinearLayout.LayoutParams(s, s).apply { marginEnd = px(8) }
                                }
                                val fName = TextView(this@MainActivity).apply {
                                    text = media.optString("name", "File")
                                    maxLines = 1
                                    ellipsize = android.text.TextUtils.TruncateAt.MIDDLE
                                    textSize = 13f
                                    setTextColor(ink)
                                    layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                                }
                                fileRow.addView(ic)
                                fileRow.addView(fName)
                                bubble.addView(fileRow)
                            }
                        }
                    } else {
                        val fileName = media.optString("name", "File")
                        bubble.addView(line(fileName, 14f).apply { maxLines = 2 })
                    }
                }

                // Render Markdown Table in peek preview if present
                val tableLines = ArrayList<String>()
                val nonTableLines = ArrayList<String>()
                var inTable = false
                for (rawLine in body.split("\n")) {
                    val l = rawLine.trim()
                    if (l.startsWith("|") && l.endsWith("|")) {
                        tableLines.add(l)
                        inTable = true
                    } else if (l.isEmpty() && inTable) {
                    } else {
                        inTable = false
                        nonTableLines.add(rawLine)
                    }
                }
                if (tableLines.size >= 2) {
                    val tblScroll = android.widget.HorizontalScrollView(this@MainActivity).apply {
                        layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = px(4); bottomMargin = px(4) }
                        background = android.graphics.drawable.GradientDrawable().apply {
                            cornerRadius = 8f * density
                            setStroke(px(1), android.graphics.Color.parseColor("#33FFFFFF"))
                            setColor(android.graphics.Color.parseColor("#15000000"))
                        }
                    }
                    val tblLayout = android.widget.TableLayout(this@MainActivity).apply {
                        layoutParams = FrameLayout.LayoutParams(-2, -2)
                    }
                    var isH = true
                    for (tLine in tableLines) {
                        if (tLine.matches(Regex("^\\|[-:\\s|]+\\|$"))) { isH = false; continue }
                        val rawCells = tLine.split("|")
                        if (rawCells.size < 3) continue
                        val cells = rawCells.subList(1, rawCells.size - 1).map { it.trim() }
                        val row = android.widget.TableRow(this@MainActivity).apply {
                            setPadding(px(4), px(2), px(4), px(2))
                            if (isH) background = android.graphics.drawable.GradientDrawable().apply {
                                cornerRadius = 4f * density
                                setColor(Accent.col(this@MainActivity, R.color.panel2))
                            }
                        }
                        for (cellText in cells) {
                            val tv = TextView(this@MainActivity).apply {
                                setPadding(px(6), px(4), px(6), px(4))
                                textSize = 12f
                                if (isH) {
                                    setTypeface(typeface, android.graphics.Typeface.BOLD)
                                    setTextColor(Ui.accent(this@MainActivity))
                                } else {
                                    setTextColor(ink)
                                }
                                Emoji.applyInto(this, cellText)
                            }
                            row.addView(tv)
                        }
                        tblLayout.addView(row)
                        isH = false
                    }
                    tblScroll.addView(tblLayout)
                    bubble.addView(tblScroll)
                }

                val textToShow = nonTableLines.joinToString("\n").trim()
                if (textToShow.isNotBlank()) bubble.addView(line(textToShow, Store.textSize.coerceIn(13, 26).toFloat()).apply {
                    setLineSpacing(px(2).toFloat(), 1.08f); setTextIsSelectable(true)
                    Emoji.applyInto(this, textToShow)
                })
                if (date != null) bubble.addView(line(Ui.number(java.text.SimpleDateFormat("HH:mm", Ui.locale(this@MainActivity)).format(date)), 12f).apply {
                    gravity = Gravity.END; setPadding(px(8), px(4), 0, 0)
                })
                val bp = LinearLayout.LayoutParams(-2, -2).apply {
                    gravity = if (out) Gravity.END else Gravity.START
                    topMargin = px(5)
                    if (out) marginStart = px(40) else marginEnd = px(40)
                }
                messagesBox.addView(bubble, bp)
            }
            FontManager.apply(messagesBox)
        }
        fun load(earlier: Boolean) {
            if (loading || !dialog.isShowing) return
            loading = true; older.isEnabled = false
            status.visibility = View.VISIBLE; status.setText(R.string.peek_loading); status.setOnClickListener(null)
            val before = if (earlier && messages.isNotEmpty()) messages.firstKey() else null
            val oldHeight = messagesBox.height
            val oldY = scroll.scrollY
            lifecycleScope.launch {
                try {
                    val arr = withContext(Dispatchers.IO) { Api.messages(c.id, 40, before).optJSONArray("messages") ?: org.json.JSONArray() }
                    if (!dialog.isShowing || Notice.scope() != scope) return@launch
                    var added = 0
                    for (i in 0 until arr.length()) {
                        val message = arr.optJSONObject(i) ?: continue
                        if (message.optBoolean("deleted")) continue
                        val seq = message.optInt("seq")
                        if (seq > 0) { if (!messages.containsKey(seq)) added++; messages[seq] = message }
                    }
                    hasEarlier = arr.length() >= 40 && added > 0
                    render()
                    status.visibility = if (messages.isEmpty()) View.VISIBLE else View.GONE
                    if (messages.isEmpty()) status.setText(R.string.peek_empty)
                    older.visibility = if (hasEarlier) View.VISIBLE else View.GONE
                    scroll.post {
                        if (earlier) scroll.scrollTo(0, oldY + (messagesBox.height - oldHeight).coerceAtLeast(0))
                        else scroll.fullScroll(View.FOCUS_DOWN)
                    }
                } catch (_: Exception) {
                    if (dialog.isShowing) {
                        status.text = getString(R.string.nui_load_error) + "\n" + getString(R.string.nui_retry)
                        status.setOnClickListener { load(earlier) }
                    }
                } finally { loading = false; older.isEnabled = true }
            }
        }
        older.setOnClickListener { if (hasEarlier) load(true) }
        load(false)
    }

    companion object {

        /**
         * \u067e\u06cc\u0634\u200c\u0646\u0645\u0627\u06cc\u0650 \u0622\u062e\u0631\u06cc\u0646 \u067e\u06cc\u0627\u0645 \u062f\u0631 \u0641\u0647\u0631\u0633\u062a.
         *
         * \u06f1\u06f2\u066b\u06f6\u06f8 \u2014 \u0628\u0631\u0686\u0633\u0628\u200c\u0647\u0627 \u0627\u0632 \u0645\u0646\u0627\u0628\u0639 \u062e\u0648\u0627\u0646\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u0646\u062f \u0646\u0647 \u0627\u0632 \u0631\u0634\u062a\u0647\u200c\u0647\u0627\u06cc \u0633\u062e\u062a\u200c\u06a9\u062f\u0634\u062f\u0647.
         * \u0628\u0627\u06af\u06cc \u06a9\u0647 \u06a9\u0627\u0631\u0628\u0631 \u062f\u06cc\u062f: \u00ab\u0631\u0648\u06cc \u0632\u0628\u0627\u0646 \u0627\u0646\u06af\u0644\u06cc\u0633\u06cc \u0627\u0633\u062a\u06cc\u06a9\u0631 \u0631\u0627 \u0645\u06cc\u200c\u0646\u0648\u06cc\u0633\u062f \u0628\u0631\u0686\u0633\u0628\u00bb.
         * \u062d\u0627\u0644\u0627 \u0646\u0633\u062e\u0647\u0654 \u0627\u0635\u0644\u06cc Context \u0645\u06cc\u200c\u06af\u06cc\u0631\u062f\u061b \u0646\u0633\u062e\u0647\u0654 \u0628\u06cc\u200cContext \u0628\u0631\u0627\u06cc \u0633\u0627\u0632\u06af\u0627\u0631\u06cc \u0628\u0627
         * \u0635\u062f\u0627\u06a9\u0646\u0646\u062f\u0647\u200c\u0647\u0627\u06cc \u0642\u062f\u06cc\u0645\u06cc \u0645\u06cc\u200c\u0645\u0627\u0646\u062f \u0648 \u0647\u0645\u0627\u0646 \u0645\u062a\u0646\u0650 \u0641\u0627\u0631\u0633\u06cc \u0631\u0627 \u0645\u06cc\u200c\u062f\u0647\u062f.
         */
        @JvmStatic
        fun previewOf(ctx: android.content.Context?, last: org.json.JSONObject?): String {
            if (last == null) return ""
            val text = last.optString("text", "")
            if (text.isNotBlank()) return Markup.plain(ctx, Notice.localize(ctx, text))
            val media = last.optJSONObject("media") ?: return ""
            val kind = media.optString("kind", "file")
            if (ctx == null) return kind
            return when (kind) {
                "image" -> ctx.getString(R.string.media_photo)
                "video" -> ctx.getString(R.string.media_video)
                "videonote" -> ctx.getString(R.string.media_videonote)
                "voice" -> ctx.getString(R.string.media_voice)
                "audio" -> ctx.getString(R.string.media_audio)
                "gif" -> ctx.getString(R.string.media_gif)
                "story_share" -> if (ctx != null) (if (Ui.locale(ctx).language == "en") "Story" else "استوری") else "استوری"
                "sticker" -> {
                    val e = media.optString("emoji", "")
                    if (e.isNotBlank()) ctx.getString(R.string.media_sticker_emoji, e)
                    else ctx.getString(R.string.media_sticker)
                }
                else -> {
                    val n = media.optString("name", "")
                    if (n.isNotBlank()) n else ctx.getString(R.string.media_file)
                }
            }
        }

        val AVATAR_COLORS = intArrayOf(
            Color.parseColor("#E17076"), Color.parseColor("#7BC862"),
            Color.parseColor("#E5CA77"), Color.parseColor("#65AADD"),
            Color.parseColor("#A695E7"), Color.parseColor("#EE7AAE"),
            Color.parseColor("#6EC9CB")
        )

        fun colorFor(id: String): Int {
            var h = 0
            for (ch in id) h = (h * 31 + ch.code) and 0x7FFFFFFF
            return AVATAR_COLORS[h % AVATAR_COLORS.size]
        }
    }


    inner class ChatAdapter : RecyclerView.Adapter<ChatAdapter.VH>() {

        inner class VH(v: View) : RecyclerView.ViewHolder(v) {
            val avatar: TextView = v.findViewById(R.id.avatar)
            val name: TextView = v.findViewById(R.id.name)
            val last: TextView = v.findViewById(R.id.last)
            val badge: TextView = v.findViewById(R.id.badge)
            val time: TextView = v.findViewById(R.id.time)
            val dot: View = v.findViewById(R.id.online_dot)
            val pinMark: View = v.findViewById(R.id.pin_mark)
            val secretMark: View = v.findViewById(R.id.secret_mark)
            val reactionMark: TextView = v.findViewById(R.id.reaction_mark)
            val mentionMark: View = v.findViewById(R.id.mention_mark)
            val verifiedMark: View? = v.findViewById(R.id.verified_mark)
            val uploadRing: UploadRingView? = v.findViewById(R.id.chat_upload_ring)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_chat, parent, false)
            Ui.paintAccent(v)
            return VH(v)
        }

        override fun getItemCount(): Int = shown.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val vh = holder
            val c = shown[position]
            val isUp = UploadCoordinator.isUploading(c.id)
            vh.uploadRing?.visibility = if (isUp) View.VISIBLE else View.GONE
            val dens = vh.itemView.resources.displayMetrics.density
            vh.itemView.animate().cancel()
            vh.itemView.alpha = 1f
            vh.itemView.translationY = 0f
            val padV = when (Store.listDensity) {
                0 -> (4 * dens).toInt()
                2 -> (13 * dens).toInt()
                else -> (8 * dens).toInt()
            }
            if (vh.itemView.paddingTop != padV || vh.itemView.paddingBottom != padV) {
                vh.itemView.setPadding(vh.itemView.paddingLeft, padV, vh.itemView.paddingRight, padV)
            }
            vh.secretMark.visibility = if (c.secret) View.VISIBLE else View.GONE
            vh.name.setTextColor(
                Accent.col(vh.name.context, if (c.secret) R.color.secret else R.color.text)
            )
            Emoji.applyInto(vh.name, c.title)

            val isVerified = c.id == "public" || c.id == "sysbot" || c.peerId == "sysbot" ||
                c.title == "سرویس پیام‌رسان" || c.title == "Messenger Service" ||
                c.id == "iamamir" || c.peerId == "iamamir"
            vh.name.setCompoundDrawablesRelative(null, null, null, null)
            vh.verifiedMark?.visibility = if (isVerified) View.VISIBLE else View.GONE
            val isUploading = UploadCoordinator.isUploading(c.id)
            val typ = typingMap[c.id]
            if (isUploading) {
                val isEn = Ui.locale(this@MainActivity).language == "en"
                val upKind = UploadCoordinator.currentKind(c.id)
                val verb = when (upKind) {
                    "video" -> if (isEn) "Sending a video…" else "در حال ارسال ویدیو…"
                    "file" -> if (isEn) "Sending a file…" else "در حال ارسال فایل…"
                    "voice" -> if (isEn) "Sending a voice message…" else "در حال ارسال پیام صوتی…"
                    else -> if (isEn) "Sending a photo…" else "در حال ارسال عکس…"
                }
                vh.last.text = verb
                vh.last.setTextColor(Ui.accent(this@MainActivity))
                vh.uploadRing?.visibility = View.VISIBLE
                vh.uploadRing?.startSpin()
            } else if (typ != null && System.currentTimeMillis() < typ.second) {
                vh.last.text = typ.first
                vh.last.setTextColor(Ui.accent(this@MainActivity))
                vh.uploadRing?.visibility = View.GONE
                vh.uploadRing?.stopSpin()
            } else {
                vh.last.setTextColor(ContextCompat.getColor(this@MainActivity, R.color.sub))
                Emoji.applyInto(vh.last, c.lastText)
                vh.uploadRing?.visibility = View.GONE
                vh.uploadRing?.stopSpin()
            }
            vh.time.text = shortTime(c.lastAt)
            val initial = if (c.title.isNotEmpty()) c.title.substring(0, 1) else "?"
            vh.avatar.text = initial
            Ui.avatarPaint(vh.avatar, c.id)
            val mark = when {
                c.id == "saved" || c.type == "saved" -> "🔖"
                c.id == "sysbot" || c.peerId == "sysbot" -> "📣"
                else -> null
            }
            if (mark != null) {
                vh.avatar.tag = null
                vh.avatar.text = mark
            } else {
                Media.avatarInto(vh.avatar, c.avatar, initial)
            }

            vh.dot.visibility = if (c.online && c.type == "private") View.VISIBLE else View.GONE

            if (c.unread > 0) {
                val shownText = vh.badge.text?.toString() ?: ""
                val fresh = c.unread.toString()
                vh.badge.visibility = View.VISIBLE
                vh.badge.text = fresh
                if (shownText.isNotEmpty() && shownText != fresh) Ui.pop(vh.badge)
            } else {
                vh.badge.visibility = View.GONE
            }
            vh.verifiedMark?.visibility = if (c.verified) View.VISIBLE else View.GONE
            vh.pinMark.visibility =
                if (c.pinnedChat && c.unread <= 0) View.VISIBLE else View.GONE
            val rxEm = reactionChats[c.id]
            if (rxEm != null) {
                vh.reactionMark.visibility = View.VISIBLE
                Emoji.applyInto(vh.reactionMark, rxEm)
            } else {
                vh.reactionMark.visibility = View.GONE
            }
            vh.mentionMark.visibility =
                if (mentionChats.contains(c.id)) View.VISIBLE else View.GONE

            val on = selectMode && picked.contains(c.id)
            vh.itemView.setBackgroundColor(
                if (on) (Ui.accent(vh.itemView.context) and 0x22FFFFFF) else 0
            )

            vh.itemView.setOnClickListener {
                if (selectMode) {
                    togglePick(c)
                    return@setOnClickListener
                }
                reactionChats.remove(c.id)
                Store.setReactionSeen(c.id)
                Prefetch.preloadChat(applicationContext, c.id, 60)
                val i = Intent(this@MainActivity, ChatActivity::class.java).apply {
                    putExtra("chatId", c.id)
                    putExtra("title", c.title)
                    putExtra("chatType", c.type)
                    putExtra("isSecret", c.secret)
                    putExtra("peerId", c.peerId)
                }
                startActivity(i)
                overridePendingTransition(R.anim.push_in, R.anim.push_out)
            }

            vh.avatar.setOnLongClickListener {
                vh.avatar.performHapticFeedback(
                    android.view.HapticFeedbackConstants.LONG_PRESS
                )
                showPeek(c)
                true
            }
            holder.itemView.setOnLongClickListener {
                /* long press now selects, exactly like telegram, instead of
                   throwing the old list dialog in the face of the user */
                toggleSelect(c)
                holder.itemView.performHapticFeedback(
                    android.view.HapticFeedbackConstants.LONG_PRESS
                )
                true
            }
        }
    }

    /** Names this phone in the active-sessions list (was wired on web only). */
    private fun registerThisDevice() {
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    Api.registerDevice(android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL)
                }
            } catch (e: Exception) {
                // offline or older server: harmless
            }
        }
    }
}
