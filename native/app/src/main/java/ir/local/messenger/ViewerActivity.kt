package ir.local.messenger

import android.app.PictureInPictureParams
import android.content.ContentValues
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Rational
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.PagerSnapHelper
import androidx.recyclerview.widget.RecyclerView
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Full screen media viewer in the Telegram spirit.
 *
 * Horizontal paging between every photo and video of the conversation,
 * pinch and double tap zoom, drag down to dismiss with a fading backdrop,
 * chrome that fades on tap, and an in-app video player with its own
 * seek bar. Built only on platform views so it still runs smoothly on
 * old low memory phones.
 */
class ViewerActivity : AppCompatActivity() {

    data class Item(
        val url: String,
        val kind: String,
        val caption: String,
        val author: String,
        val at: Long
    )

    private val items = ArrayList<Item>()
    private var index = 0

    private lateinit var pager: RecyclerView
    private lateinit var dim: View
    private lateinit var topBar: View
    private lateinit var bottomBar: View
    private lateinit var titleView: TextView
    private lateinit var subView: TextView
    private lateinit var captionView: TextView
    private lateinit var counterView: TextView
    private lateinit var adapter: PagerAdapter

    private var chromeVisible = true
    private var closing = false
    private var resumed = false
    private var enteringPip = false
    private var dateScrub: SeekBar? = null
    private val holders = LinkedHashSet<PageVH>()
    private fun restricted(): Boolean = intent.getBooleanExtra("secret", false) ||
        intent.getBooleanExtra("once", false) || intent.getIntExtra("ttl", 0) > 0
    private fun currentHolder(): PageVH? = if (::pager.isInitialized)
        pager.findViewHolderForAdapterPosition(index) as? PageVH else null
    private fun videoItem(item: Item?): Boolean = item != null &&
        (item.kind == "video" || item.kind == "videonote" || (item.kind == "gif" && Media.isVideoGif(item.url)))
    private val uiHandler = Handler(Looper.getMainLooper())
    private val timeFmt = SimpleDateFormat("HH:mm", Locale.US)
    private val dateFmt = SimpleDateFormat("yyyy/MM/dd", Locale.US)

    /* ------------------------------------------------------------------
       Picture in picture.

       Media from a secret chat, and a one-time photo, stay put: a corner
       window outlives the guard that keeps such media on screen only while
       it is being looked at, and the system draws its own thumbnail of it.
       ------------------------------------------------------------------ */

    private fun pipAllowed(): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        if (restricted()) return false
        return packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    }

    private fun enterPip() {
        val holder = currentHolder() ?: return
        if (!pipAllowed() || !holder.prepared || !PreparedPlayers.isPlaying(holder.player)) return
        holder.speed?.cancelGesture()
        try {
            val player = holder.player
            val w = player?.videoWidth?.coerceAtLeast(1) ?: 16
            val h = player?.videoHeight?.coerceAtLeast(1) ?: 9
            val ratio = (w.toFloat() / h).coerceIn(1f / 2.39f, 2.39f)
            val builder = PictureInPictureParams.Builder().setAspectRatio(Rational((ratio * 1000).toInt(), 1000))
            val rect = android.graphics.Rect()
            if (holder.video.getGlobalVisibleRect(rect)) builder.setSourceRectHint(rect)
            if (Build.VERSION.SDK_INT >= 31) builder.setSeamlessResizeEnabled(true)
            enteringPip = true
            if (!enterPictureInPictureMode(builder.build())) enteringPip = false
            uiHandler.postDelayed({
                enteringPip = false
                if (!resumed && !(Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode)) stopAllVideos()
            }, 750L)
        } catch (_: Exception) { enteringPip = false }
    }

    override fun onPictureInPictureModeChanged(inPip: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(inPip, newConfig)
        enteringPip = false
        topBar.visibility = if (inPip) View.GONE else View.VISIBLE
        bottomBar.visibility = if (inPip) View.GONE else View.VISIBLE
        for (h in holders) {
            h.controls.visibility = if (inPip || h.item?.kind == "gif") View.GONE else View.VISIBLE
            h.playBig.visibility = if (inPip || PreparedPlayers.isPlaying(h.player)) View.GONE else View.VISIBLE
        }
        if (!inPip) { chromeVisible = true; topBar.alpha = 1f; bottomBar.alpha = 1f; paintChrome() }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (pipAllowed() && !closing && !isFinishing && currentIsVideo()) enterPip()
    }

    private fun currentIsVideo(): Boolean = videoItem(items.getOrNull(index))

    /** Compact overflow avoids squeezing the title/save action on narrow screens. */
    private fun setupPip() {
        val save = findViewById<View>(R.id.viewer_save) ?: return
        val row = save.parent as? ViewGroup ?: return
        val d = resources.displayMetrics.density
        val menu = TextView(this).apply {
            text = "⋮"; textSize = 28f; gravity = android.view.Gravity.CENTER
            setTextColor(android.graphics.Color.WHITE)
            contentDescription = NativeMediaText.text(this@ViewerActivity, "Media options", "گزینه‌های رسانه")
        }
        row.addView(menu, row.indexOfChild(save), ViewGroup.LayoutParams((44*d).toInt(), (44*d).toInt()))
        menu.setOnClickListener {
            val popup = android.widget.PopupMenu(this, menu)
            if (currentIsVideo()) popup.menu.add(0, 1, 0, NativeMediaText.text(this, "Playback speed", "سرعت پخش"))
            if (pipAllowed() && currentIsVideo()) popup.menu.add(0, 2, 1, getString(R.string.pip_play))
            if (!restricted()) popup.menu.add(0, 3, 2, NativeMediaText.text(this, "Open in another app", "باز کردن در برنامه دیگر"))
            popup.setOnMenuItemClickListener { option ->
                when (option.itemId) {
                    1 -> currentHolder()?.speed?.menu(menu)
                    2 -> enterPip()
                    3 -> items.getOrNull(index)?.let { item ->
                        stopAllVideos()
                        ExternalMedia.open(this, item.url, item.kind, restricted(), intent.getBooleanExtra("once", false), intent.getIntExtra("ttl", 0))
                    }
                }
                true
            }
            popup.show()
        }
    }

    private fun setupDateScrub() {
        if (items.size < 2 || restricted()) return
        val box = bottomBar as? LinearLayout ?: return
        val label = TextView(this).apply { textSize = 14f; setTextColor(android.graphics.Color.WHITE) }
        val scrub = SeekBar(this).apply {
            max = items.lastIndex; progress = index
            minimumHeight = (44 * resources.displayMetrics.density).toInt()
            contentDescription = NativeMediaText.text(this@ViewerActivity, "Browse media by date", "مرور رسانه با تاریخ")
        }
        fun dateAt(n: Int): String = items.getOrNull(n)?.let { if (it.at > 0L) dateFmt.format(Date(it.at)) else "${n + 1} / ${items.size}" } ?: ""
        label.text = dateAt(index)
        scrub.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar?, n: Int, user: Boolean) { label.text = dateAt(n) }
            override fun onStartTrackingTouch(bar: SeekBar?) { stopAllVideos() }
            override fun onStopTrackingTouch(bar: SeekBar?) {
                index = scrub.progress.coerceIn(0, items.lastIndex)
                pager.scrollToPosition(index); paintChrome()
                pager.post { currentHolder()?.let { adapter.activate(it) } }
            }
        })
        dateScrub = scrub
        box.addView(label); box.addView(scrub)
    }


    private var timedLeft = 0

    /**
     * Shows the seconds left on a timed picture and leaves when they run out.
     *
     * The end of the countdown is written down the first time the picture is
     * opened, so closing and reopening it does not hand out a fresh run of
     * seconds. The sender is a spectator here: their own picture keeps its
     * clock untouched and is never destroyed under their hands.
     */
    private var timedStarted = false
    private fun startTimedCountdown(seconds: Int) {
        if (timedStarted || !intent.getBooleanExtra("once", false)) return
        timedStarted = true
        val mine = intent.getBooleanExtra("mine", false)
        val chat = intent.getStringExtra("chatId") ?: ""
        val seq = intent.getIntExtra("seq", 0)
        if (mine) {
            counterView.text = getString(R.string.once_mine)
            pager.alpha = 1f
            return
        }
        findViewById<View>(R.id.viewer_save)?.visibility = View.GONE
        Thread {
            try {
                val response = Api.openTimedMedia(chat, seq)
                if (response.optBoolean("burned", false)) {
                    TimedMedia.expire(applicationContext, chat, seq, items.getOrNull(index)?.url)
                    runOnUiThread { finish() }
                    return@Thread
                }
                val expiry = response.optLong("expiresAt", 0L)
                if (expiry <= 0L) throw IllegalStateException(getString(R.string.final_timed_failed))
                val serverTime = response.optLong("serverTime", System.currentTimeMillis())
                val endAt = System.currentTimeMillis() + (expiry - serverTime).coerceAtLeast(0L)
                Store.setTimedDeadline(chat, seq, endAt)
                runOnUiThread {
                    if (isFinishing) return@runOnUiThread
                    pager.alpha = 1f
                    val tick = object : Runnable {
                        override fun run() {
                            if (isFinishing) return
                            val leftMs = endAt - System.currentTimeMillis()
                            timedLeft = Math.max(0, Math.ceil(leftMs / 1000.0).toInt())
                            counterView.text = if (seconds > 0) Presence.faNum(timedLeft.toString()) else getString(R.string.once_hint)
                            if (leftMs <= 0L) {
                                TimedMedia.expire(applicationContext, chat, seq, items.getOrNull(index)?.url)
                                finish()
                            } else uiHandler.postDelayed(this, 200L)
                        }
                    }
                    tick.run()
                }
            } catch (_: Exception) {
                runOnUiThread {
                    Toast.makeText(this, R.string.final_timed_failed, Toast.LENGTH_LONG).show()
                    timedStarted = false
                    finish()
                }
            }
        }.start()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_viewer)
        window.setFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        setupPip()
        /* Media opened from a secret chat is excluded from screenshots, screen
           recordings and the recents thumbnail, and the save button is removed,
           so the picture has no route out of the app. */
        if (restricted()) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            )
        }
        /* A timed picture closes itself. The remaining seconds are counted in
           the corner, and when the count reaches zero the copy on the server is
           destroyed as well, so a second look is not possible. */
        val timedFor = intent.getIntExtra("ttl", 0)
        // Start only after the original bitmap or video is ready, not on Activity creation.

        dim = findViewById(R.id.v_dim)
        pager = findViewById(R.id.v_pager)
        if (intent.getBooleanExtra("once", false) && !intent.getBooleanExtra("mine", false)) pager.alpha = 0f
        topBar = findViewById(R.id.v_top)
        bottomBar = findViewById(R.id.v_bottom)
        titleView = findViewById(R.id.v_title)
        subView = findViewById(R.id.v_sub)
        captionView = findViewById(R.id.v_caption)
        counterView = findViewById(R.id.v_counter)

        readItems()
        if (items.isEmpty()) {
            finish()
            return
        }

        adapter = PagerAdapter()
        pager.layoutManager = LinearLayoutManager(this, RecyclerView.HORIZONTAL, false)
        pager.adapter = adapter
        pager.setHasFixedSize(true)
        PagerSnapHelper().attachToRecyclerView(pager)
        pager.scrollToPosition(index)

        pager.addOnScrollListener(object : RecyclerView.OnScrollListener() {
            override fun onScrollStateChanged(rv: RecyclerView, state: Int) {
                if (state != RecyclerView.SCROLL_STATE_IDLE) return
                val lm = rv.layoutManager as? LinearLayoutManager ?: return
                val pos = lm.findFirstCompletelyVisibleItemPosition()
                if (pos >= 0 && pos != index) {
                    stopAllVideos()
                    index = pos
                    paintChrome()
                    currentHolder()?.let { adapter.activate(it) }
                }
            }
        })

        findViewById<ImageButton>(R.id.viewer_close).setOnClickListener { closeWithFade() }
        findViewById<ImageButton>(R.id.viewer_save).setOnClickListener { saveCurrent() }
        if (restricted()) findViewById<ImageButton>(R.id.viewer_save).visibility = View.GONE
        setupDateScrub()
        bottomBar.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
            for (holder in holders) adapter.positionControls(holder)
        }
        paintChrome()
    }

    private fun readItems() {
        val urls = intent.getStringArrayExtra("urls")
        val kinds = intent.getStringArrayExtra("kinds")
        val caps = intent.getStringArrayExtra("caps")
        val authors = intent.getStringArrayExtra("authors")
        val times = intent.getLongArrayExtra("times")

        if (urls != null && urls.isNotEmpty()) {
            for (i in urls.indices) {
                items.add(
                    Item(
                        url = urls[i],
                        kind = kinds?.getOrNull(i) ?: "image",
                        caption = caps?.getOrNull(i) ?: "",
                        author = authors?.getOrNull(i) ?: "",
                        at = times?.getOrNull(i) ?: 0L
                    )
                )
            }
            index = intent.getIntExtra("index", 0).coerceIn(0, items.size - 1)
            return
        }

        val single = intent.getStringExtra("url")
        if (single != null) {
            items.add(
                Item(
                    url = single,
                    kind = intent.getStringExtra("kind") ?: "image",
                    caption = intent.getStringExtra("caption") ?: "",
                    author = intent.getStringExtra("author") ?: "",
                    at = intent.getLongExtra("at", 0L)
                )
            )
            index = 0
        }
    }

    // ---------- chrome ----------

    private fun paintChrome() {
        val item = items.getOrNull(index) ?: return
        titleView.text = item.author
        subView.text = if (item.at > 0L) {
            dateFmt.format(Date(item.at)) + "  " + timeFmt.format(Date(item.at))
        } else {
            ""
        }
        dateScrub?.progress = index
        captionView.visibility = if (item.caption.isBlank()) View.GONE else View.VISIBLE
        captionView.text = item.caption
        if (!intent.getBooleanExtra("once", false)) counterView.text = if (items.size > 1) {
            (index + 1).toString() + " " + getString(R.string.viewer_of) + " " + items.size
        } else {
            ""
        }
    }

    private fun toggleChrome() {
        if (Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode) return
        chromeVisible = !chromeVisible
        val target = if (chromeVisible) 1f else 0f
        val duration = if (App.animationsEnabled) 180L else 0L
        topBar.animate().alpha(target).setDuration(duration).start()
        bottomBar.animate().alpha(target).setDuration(duration).start()
    }

    private fun closeWithFade() {
        if (closing) return
        closing = true
        stopAllVideos()
        finish()
        overridePendingTransition(0, R.anim.fade_out)
    }

    override fun finish() {
        if (timedStarted && intent.getBooleanExtra("once", false) &&
            !intent.getBooleanExtra("mine", false) && intent.getIntExtra("ttl", 0) <= 0) {
            val chat = intent.getStringExtra("chatId") ?: ""
            if (chat.isNotBlank()) TimedMedia.expire(applicationContext, chat, intent.getIntExtra("seq", 0), items.getOrNull(index)?.url)
        }
        super.finish()
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        if (::adapter.isInitialized) currentHolder()?.let { if (it.resumeAfterPause || it.wantPlay) adapter.activate(it) }
    }

    override fun onPause() {
        super.onPause()
        resumed = false
        for (holder in holders) holder.speed?.cancelGesture()
        if (!enteringPip && !(Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode)) stopAllVideos()
    }

    override fun onStop() {
        super.onStop()
        // onStop also runs when the user closes the PiP window; no hidden audio remains.
        stopAllVideos()
    }

    override fun onDestroy() {
        closing = true
        uiHandler.removeCallbacksAndMessages(null)
        for (holder in holders.toList()) if (::adapter.isInitialized) adapter.dispose(holder)
        holders.clear()
        super.onDestroy()
    }

    private fun stopAllVideos() {
        for (holder in holders) {
            holder.speed?.cancelGesture()
            holder.ticker?.let { uiHandler.removeCallbacks(it) }; holder.ticker = null
            if (holder.prepared) {
                if (PreparedPlayers.isPlaying(holder.player)) holder.resumeAfterPause = true
                try { holder.video.pause() } catch (_: Exception) { }
                holder.playBtn.setImageResource(R.drawable.ic_play)
            }
        }
    }

    private fun saveCurrent() {
        if (restricted()) { Toast.makeText(this, R.string.secret_no_save, Toast.LENGTH_SHORT).show(); return }
        val item = items.getOrNull(index) ?: return
        val app = applicationContext
        val scope = MediaSettings.scope()
        Media.run {
            val file = Media.fileFor(app, item.url, intent.getStringExtra("chatId"))
            val saved = file?.let {
                val pin = MediaCache.pin(it)
                try { if (scope == MediaSettings.scope()) MediaExports.saveOriginal(app, it, item.kind) else null }
                finally { pin.close() }
            }
            Media.onMain {
                if (isFinishing || isDestroyed) return@onMain
                val message = when {
                    saved == null -> getString(R.string.viewer_save_failed)
                    !saved.inGallery -> NativeMediaText.text(this, "Original saved in this app’s media folder.", "فایل اصلی در پوشه رسانه این برنامه ذخیره شد.")
                    else -> getString(R.string.viewer_saved)
                }
                Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun clockOf(ms: Int): String {
        val total = if (ms > 0) ms / 1000 else 0
        return (total / 60).toString() + ":" + String.format(Locale.US, "%02d", total % 60)
    }

    // ---------- pager ----------

    inner class PageVH(v: View) : RecyclerView.ViewHolder(v) {
        val image: ZoomImageView = v.findViewById(R.id.p_image)
        val videoBox: View = v.findViewById(R.id.p_video_box)
        val video: VideoView = v.findViewById(R.id.p_video)
        val playBig: ImageView = v.findViewById(R.id.p_play_big)
        val controls: LinearLayout = v.findViewById(R.id.p_controls)
        val playBtn: ImageButton = v.findViewById(R.id.p_play)
        val posView: TextView = v.findViewById(R.id.p_pos)
        val durView: TextView = v.findViewById(R.id.p_dur)
        val speedBtn: TextView = v.findViewById(R.id.p_speed_btn)
        val seek: SeekBar = v.findViewById(R.id.p_seek)
        val progress: ProgressBar = v.findViewById(R.id.p_progress)
        var item: Item? = null
        var generation = 0
        var prepared = false
        var failed = false
        var player: android.media.MediaPlayer? = null
        var ticker: Runnable? = null
        var prepareTimeout: Runnable? = null
        var lease: AutoCloseable? = null
        var speed: PlaybackSpeedController? = null
        var resumeAfterPause = false
        var wantPlay = true
        var dragging = false
    }

    inner class PagerAdapter : RecyclerView.Adapter<PageVH>() {
        override fun getItemCount(): Int = items.size
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): PageVH {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_viewer_page, parent, false)
            v.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            return PageVH(v)
        }
        fun positionControls(holder: PageVH) {
            val d = resources.displayMetrics.density
            holder.controls.setPadding((10*d).toInt(), (8*d).toInt(), (10*d).toInt(), bottomBar.height + (8*d).toInt())
            holder.playBtn.minimumHeight = (44*d).toInt(); holder.playBtn.minimumWidth = (44*d).toInt()
        }
        override fun onBindViewHolder(holder: PageVH, position: Int) {
            dispose(holder)
            holders.add(holder)
            val item = items[position]
            holder.item = item
            holder.wantPlay = true
            holder.image.onSingleTap = { toggleChrome() }
            holder.image.onDismissProgress = { visible -> dim.alpha = visible }
            holder.image.onDismiss = { closeWithFade() }
            holder.image.alpha = 1f
            if (videoItem(item)) bindVideo(holder, item) else bindImage(holder, item)
        }
        override fun onViewAttachedToWindow(holder: PageVH) {
            super.onViewAttachedToWindow(holder)
            if (holder.bindingAdapterPosition == index) activate(holder)
        }
        override fun onViewDetachedFromWindow(holder: PageVH) {
            holder.speed?.cancelGesture()
            if (holder.prepared) try { holder.video.pause() } catch (_: Exception) { }
            holder.ticker?.let { uiHandler.removeCallbacks(it) }; holder.ticker = null
            super.onViewDetachedFromWindow(holder)
        }
        override fun onViewRecycled(holder: PageVH) { dispose(holder); holders.remove(holder); super.onViewRecycled(holder) }
        fun dispose(holder: PageVH) {
            holder.generation++
            holder.speed?.cancelGesture(); holder.speed = null
            holder.ticker?.let { uiHandler.removeCallbacks(it) }; holder.ticker = null
            holder.prepareTimeout?.let { uiHandler.removeCallbacks(it) }; holder.prepareTimeout = null
            // VideoView owns its MediaPlayer. suspend releases without stopPlayback's invalid stop-in-preparing.
            holder.video.setOnPreparedListener(null); holder.video.setOnErrorListener(null); holder.video.setOnCompletionListener(null)
            try { holder.video.suspend() } catch (_: Exception) { }
            PreparedPlayers.invalidate(holder.player)
            holder.player = null; holder.prepared = false; holder.failed = false; holder.resumeAfterPause = false
            try { holder.lease?.close() } catch (_: Exception) { }; holder.lease = null
            (holder.image.drawable as? android.graphics.drawable.Animatable)?.stop()
            holder.image.tag = null; holder.image.setImageDrawable(null)
            holder.item = null
        }
        fun activate(holder: PageVH) {
            if (holder.bindingAdapterPosition != index || !holder.prepared || closing) return
            if (!resumed && !(Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode)) return
            try {
                holder.video.start(); holder.resumeAfterPause = false
                holder.playBig.visibility = View.GONE
                holder.playBtn.setImageResource(R.drawable.ic_pause)
                startTimedCountdown(intent.getIntExtra("ttl", 0))
                startTicker(holder)
            } catch (_: Exception) { }
        }
        private fun bindImage(holder: PageVH, item: Item) {
            holder.videoBox.visibility = View.GONE; holder.image.visibility = View.VISIBLE; holder.progress.visibility = View.VISIBLE
            val generation = holder.generation
            val maxPx = if (App.tier == App.TIER_LOW) 1080 else 2048
            Media.run {
                val file = Media.fileFor(applicationContext, item.url, intent.getStringExtra("chatId"))
                val drawable = if (item.kind == "gif" && file != null) Media.animatedFrom(file) else null
                val bmp = if (drawable == null) Media.loadFull(applicationContext, item.url, maxPx) else null
                Media.onMain {
                    if (closing || isDestroyed || holder.generation != generation || holder.item !== item) return@onMain
                    holder.progress.visibility = View.GONE
                    if (drawable != null) {
                        if (drawable is GifDrawable) holder.image.setLayerType(View.LAYER_TYPE_SOFTWARE, null)
                        holder.image.setImageDrawable(drawable)
                        (drawable as? android.graphics.drawable.Animatable)?.start()
                    } else if (bmp != null) holder.image.setImageBitmap(bmp)
                    else {
                        holder.image.contentDescription = getString(R.string.viewer_load_failed)
                        holder.image.setOnLongClickListener { bindImage(holder, item); true }
                        Toast.makeText(this@ViewerActivity, R.string.viewer_load_failed, Toast.LENGTH_SHORT).show(); return@onMain
                    }
                    holder.image.fit()
                    if (holder.bindingAdapterPosition == index) startTimedCountdown(intent.getIntExtra("ttl", 0))
                }
            }
        }
        private fun bindVideo(holder: PageVH, item: Item) {
            val isGif = item.kind == "gif"
            holder.image.visibility = View.GONE; holder.videoBox.visibility = View.VISIBLE
            holder.progress.visibility = View.VISIBLE
            holder.controls.visibility = if (isGif) View.GONE else View.VISIBLE
            holder.controls.alpha = 1f; holder.posView.text = "0:00"; holder.durView.text = "0:00"; holder.seek.progress = 0
            holder.seek.isEnabled = false; holder.playBtn.isEnabled = false; holder.playBig.visibility = View.GONE
            positionControls(holder)
            val speedButton = holder.speedBtn
            speedButton.visibility = if (isGif) View.GONE else View.VISIBLE
            speedButton.text = "1×"
            Ui.press(speedButton)
            holder.speed = PlaybackSpeedController(this@ViewerActivity, { if (holder.prepared) holder.player else null }) { speedButton.text = it }
            speedButton.setOnClickListener { holder.speed?.menu(speedButton) }
            holder.speed?.attachGesture(holder.video) { toggleChrome() }
            val token = holder.generation
            fun valid() = !closing && !isDestroyed && holder.generation == token && holder.item === item
            fun load(attempt: Int) {
                holder.prepared = false; holder.failed = false
                holder.seek.isEnabled = false; holder.playBtn.isEnabled = false; holder.progress.visibility = View.VISIBLE
                Media.run {
                    if (attempt > 0) Media.drop(applicationContext, item.url)
                    val file = Media.fileFor(applicationContext, item.url, intent.getStringExtra("chatId"))
                    val full = if (file == null) MediaHttp.absolute(item.url) else null
                    val lease = file?.let { MediaCache.pin(it) }
                    Media.onMain {
                        if (!valid()) { lease?.close(); return@onMain }
                        holder.lease?.close(); holder.lease = lease
                        fun failure() {
                            if (!valid()) return
                            holder.speed?.cancelGesture()
                            holder.prepared = false; holder.failed = true
                            holder.ticker?.let { uiHandler.removeCallbacks(it) }; holder.ticker = null
                            holder.prepareTimeout?.let { uiHandler.removeCallbacks(it) }; holder.prepareTimeout = null
                            holder.video.setOnErrorListener(null); holder.video.setOnPreparedListener(null)
                            try { holder.video.suspend() } catch (_: Exception) { }
                            PreparedPlayers.invalidate(holder.player); holder.player = null
                            holder.lease?.close(); holder.lease = null
                            if (attempt == 0 && file != null) { load(1); return }
                            holder.progress.visibility = View.GONE; holder.playBig.visibility = View.VISIBLE; holder.playBtn.isEnabled = true
                            holder.playBig.contentDescription = NativeMediaText.text(this@ViewerActivity, "Retry playback", "تلاش دوباره برای پخش")
                            Toast.makeText(this@ViewerActivity, R.string.viewer_load_failed, Toast.LENGTH_SHORT).show()
                        }
                        if (file == null && full == null) { failure(); return@onMain }
                        holder.video.setOnPreparedListener { mp ->
                            if (!valid()) return@setOnPreparedListener
                            holder.prepareTimeout?.let { uiHandler.removeCallbacks(it) }; holder.prepareTimeout = null
                            if (holder.player !== mp) PreparedPlayers.invalidate(holder.player)
                            holder.player = mp
                            if (!PreparedPlayers.markPrepared(mp)) return@setOnPreparedListener
                            holder.prepared = true; holder.failed = false; holder.progress.visibility = View.GONE
                            mp.isLooping = isGif
                            if (isGif) mp.setVolume(0f, 0f)
                            val duration = PreparedPlayers.duration(mp)
                            holder.seek.max = duration; holder.seek.isEnabled = duration > 0; holder.playBtn.isEnabled = true
                            holder.durView.text = clockOf(duration)
                            holder.speed?.onPrepared()
                            if (holder.bindingAdapterPosition == index) activate(holder)
                            else { holder.video.pause(); holder.playBig.visibility = View.VISIBLE }
                        }
                        holder.video.setOnCompletionListener {
                            if (valid() && holder.prepared) {
                                holder.playBtn.setImageResource(R.drawable.ic_play); holder.playBig.visibility = View.VISIBLE
                                holder.seek.progress = holder.seek.max
                            }
                        }
                        holder.video.setOnErrorListener { _, _, _ -> failure(); true }
                        try {
                            if (file != null) holder.video.setVideoPath(file.absolutePath)
                            else holder.video.setVideoURI(Uri.parse(full!!), MediaHttp.headers(full))
                            holder.prepareTimeout = Runnable { if (valid() && !holder.prepared) failure() }.also { uiHandler.postDelayed(it, 30_000L) }
                        } catch (_: Exception) { failure() }
                    }
                }
            }
            val toggle = View.OnClickListener {
                if (holder.failed) { load(0) }
                else if (holder.prepared) {
                    if (PreparedPlayers.isPlaying(holder.player)) {
                        holder.speed?.cancelGesture(); holder.video.pause()
                        holder.playBtn.setImageResource(R.drawable.ic_play); holder.playBig.visibility = View.VISIBLE
                        holder.resumeAfterPause = false; holder.wantPlay = false
                    } else { holder.wantPlay = true; activate(holder) }
                }
            }
            holder.playBtn.setOnClickListener(toggle); holder.playBig.setOnClickListener(toggle)
            holder.seek.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar?, value: Int, fromUser: Boolean) { if (fromUser) holder.posView.text = clockOf(value) }
                override fun onStartTrackingTouch(bar: SeekBar?) { holder.dragging = true }
                override fun onStopTrackingTouch(bar: SeekBar?) {
                    holder.dragging = false
                    if (holder.prepared) try { holder.video.seekTo(holder.seek.progress.coerceIn(0, PreparedPlayers.duration(holder.player))) } catch (_: Exception) { }
                }
            })
            load(0)
        }
        private fun startTicker(holder: PageVH) {
            holder.ticker?.let { uiHandler.removeCallbacks(it) }
            val token = holder.generation
            val step = if (App.tier == App.TIER_LOW) 700L else 350L
            val runnable = object : Runnable {
                override fun run() {
                    if (closing || holder.generation != token || !holder.prepared || holder.bindingAdapterPosition != index) return
                    if (!holder.dragging) {
                        val pos = PreparedPlayers.position(holder.player)
                        holder.seek.progress = pos; holder.posView.text = clockOf(pos)
                    }
                    if (PreparedPlayers.isPlaying(holder.player)) uiHandler.postDelayed(this, step)
                }
            }
            holder.ticker = runnable
            uiHandler.postDelayed(runnable, step)
        }
    }
}
