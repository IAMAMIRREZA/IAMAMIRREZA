package ir.local.messenger

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.VideoView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

class VideoEditorActivity : AppCompatActivity() {

    private lateinit var video: VideoView
    private lateinit var playBtn: ImageView
    private lateinit var track: TrimTrack
    private lateinit var tFrom: TextView
    private lateinit var tLen: TextView
    private lateinit var tTo: TextView
    private lateinit var sizeLine: TextView
    private lateinit var hintLine: TextView
    private lateinit var caption: EditText
    private lateinit var sendBtn: TextView
    private lateinit var progress: ProgressBar

    private var srcUri: Uri? = null
    private var srcPath: String? = null
    private var info: VideoTool.Info? = null

    private var startMs = 0L
    private var endMs = 0L
    private var durMs = 0L
    private var height = 0
    private var mute = false
    private var asGif = false
    private var spoiler = false
    private var busy = false
    private var previewPrepared = false
    private var foreground = false

    private val qualityBtns = ArrayList<Pair<Int, TextView>>()
    private lateinit var muteBtn: TextView
    private lateinit var gifBtn: TextView

    private val ui = android.os.Handler(android.os.Looper.getMainLooper())
    private val cursor = object : Runnable {
        override fun run() {
            if (!previewPrepared || !foreground) return
            try {
                if (video.isPlaying) {
                    val pos = video.currentPosition.toLong()
                    track.cursor = if (durMs > 0) pos.toFloat() / durMs else 0f
                    if (pos >= endMs - 40) {
                        video.pause()
                        video.seekTo(startMs.toInt())
                        syncPlayIcon()
                    }
                }
            } catch (e: Throwable) { }
            ui.postDelayed(this, 90L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uri = intent.getStringExtra(EXTRA_URI)?.let { Uri.parse(it) }
        if (uri == null) { finish(); return }
        srcUri = uri

        setContentView(buildUi())
        Ui.edgeToEdge(this, findViewById(android.R.id.content))
        Ui.paintAccent(findViewById(android.R.id.content))

        lifecycleScope.launch {
            val path = withContext(Dispatchers.IO) { cacheCopy(uri) }
            if (path == null) {
                toast(getString(R.string.vedit_read_failed))
                finish()
                return@launch
            }
            srcPath = path
            val probe = withContext(Dispatchers.IO) { VideoTool.probe(path) }
            if (probe == null) {
                toast(getString(R.string.vedit_read_failed))
                finish()
                return@launch
            }
            info = probe
            durMs = probe.durationMs
            endMs = durMs
            track.total = durMs
            track.startMs = 0L
            track.endMs = durMs
            previewPrepared = false
            video.setVideoPath(path)
            paintTimes()
            paintSize()
            ui.post(cursor)
        }
    }

    override fun onResume() {
        super.onResume(); foreground = true
        if (previewPrepared) { ui.removeCallbacks(cursor); ui.post(cursor) }
    }

    override fun onPause() {
        foreground = false; ui.removeCallbacks(cursor)
        if (previewPrepared) try { video.pause() } catch (_: Exception) { }
        super.onPause()
    }

    override fun onDestroy() {
        previewPrepared = false
        ui.removeCallbacksAndMessages(null)
        if (::video.isInitialized) {
            video.setOnPreparedListener(null); video.setOnErrorListener(null)
            try { video.suspend() } catch (_: Exception) { }
        }
        super.onDestroy()
    }


    private fun buildUi(): View {
        val d = resources.displayMetrics.density
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))

        val head = LinearLayout(this)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        head.setPadding((14 * d).toInt(), (10 * d).toInt(), (14 * d).toInt(), (10 * d).toInt())
        val back = ImageView(this)
        back.setImageResource(R.drawable.ic_close)
        back.imageTintList = android.content.res.ColorStateList.valueOf(
            ContextCompat.getColor(this, R.color.text)
        )
        back.layoutParams = LinearLayout.LayoutParams((30 * d).toInt(), (30 * d).toInt())
        back.setPadding((5 * d).toInt(), (5 * d).toInt(), (5 * d).toInt(), (5 * d).toInt())
        Ui.press(back)
        back.setOnClickListener { if (!busy) finish() }
        val title = TextView(this)
        title.text = getString(R.string.vedit_title)
        title.textSize = 16f
        title.setTypeface(title.typeface, android.graphics.Typeface.BOLD)
        title.setTextColor(ContextCompat.getColor(this, R.color.text))
        val tlp = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        tlp.marginStart = (12 * d).toInt()
        title.layoutParams = tlp
        head.addView(back)
        head.addView(title)
        root.addView(head)
        Ui.insetPad(head, top = true)

        val stage = FrameLayout(this)
        stage.setBackgroundColor(0xFF000000.toInt())
        val slp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        )
        stage.layoutParams = slp
        video = VideoView(this)
        val vlp = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        )
        vlp.gravity = Gravity.CENTER
        video.layoutParams = vlp
        video.setOnPreparedListener { mp ->
            previewPrepared = true
            mp.isLooping = false
            video.seekTo(startMs.toInt())
            ui.removeCallbacks(cursor)
            if (foreground) ui.post(cursor)
        }
        video.setOnErrorListener { _, _, _ ->
            previewPrepared = false
            ui.removeCallbacks(cursor)
            try { video.suspend() } catch (_: Exception) { }
            toast(getString(R.string.vedit_read_failed))
            true
        }
        stage.addView(video)
        playBtn = ImageView(this)
        playBtn.setImageResource(R.drawable.ic_play)
        Ui.surface(playBtn, R.drawable.play_bg)
        playBtn.imageTintList = android.content.res.ColorStateList.valueOf(0xFFFFFFFF.toInt())
        val plp = FrameLayout.LayoutParams((62 * d).toInt(), (62 * d).toInt())
        plp.gravity = Gravity.CENTER
        playBtn.layoutParams = plp
        playBtn.setPadding((17 * d).toInt(), (17 * d).toInt(), (17 * d).toInt(), (17 * d).toInt())
        playBtn.setOnClickListener { togglePlay() }
        stage.addView(playBtn)
        root.addView(stage)

        val panel = LinearLayout(this)
        panel.orientation = LinearLayout.VERTICAL
        panel.setPadding((14 * d).toInt(), (10 * d).toInt(), (14 * d).toInt(), (12 * d).toInt())
        panel.setBackgroundColor(ContextCompat.getColor(this, R.color.panel))
        root.addView(panel)
        Ui.insetPad(panel, bottom = true)
        buildPanel(panel, d)
        return root
    }

    private fun buildPanel(panel: LinearLayout, d: Float) {
        track = TrimTrack(this)
        val trlp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, (44 * d).toInt()
        )
        track.layoutParams = trlp
        track.onChange = { s, e ->
            startMs = s
            endMs = e
            paintTimes()
            paintSize()
            if (previewPrepared) try { video.seekTo(s.toInt()) } catch (_: Exception) { }
        }
        panel.addView(track)

        val times = LinearLayout(this)
        times.orientation = LinearLayout.HORIZONTAL
        times.layoutDirection = View.LAYOUT_DIRECTION_LTR
        times.setPadding(0, (5 * d).toInt(), 0, (5 * d).toInt())
        tFrom = smallText()
        tLen = smallText()
        tTo = smallText()
        tLen.gravity = Gravity.CENTER
        tLen.setTextColor(Ui.accent(this))
        tLen.setTypeface(tLen.typeface, android.graphics.Typeface.BOLD)
        tLen.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        times.addView(tFrom)
        times.addView(tLen)
        times.addView(tTo)
        panel.addView(times)

        val qLab = smallText()
        qLab.text = getString(R.string.vedit_quality)
        panel.addView(qLab)

        val qRow = flowRow(d)
        for (h in intArrayOf(0, 720, 480, 360)) {
            val label = if (h == 0) getString(R.string.vedit_quality_original)
            else Presence.faNum(h.toString()) + "p"
            val chip = chip(label, d)
            chip.setOnClickListener {
                height = h
                for (p in qualityBtns) paintChip(p.second, p.first == h)
                paintSize()
            }
            qRow.addView(chip)
            qualityBtns.add(Pair(h, chip))
        }
        paintChip(qualityBtns[0].second, true)
        panel.addView(qRow)

        val oRow = flowRow(d)
        muteBtn = chip(getString(R.string.vedit_mute), d)
        muteBtn.setOnClickListener {
            mute = !mute
            paintChip(muteBtn, mute)
        }
        gifBtn = chip(getString(R.string.vedit_to_gif), d)
        gifBtn.setOnClickListener {
            asGif = !asGif
            paintChip(gifBtn, asGif)
            paintChip(muteBtn, asGif || mute)
            muteBtn.isEnabled = !asGif
            muteBtn.alpha = if (asGif) 0.5f else 1f
            if (asGif && endMs - startMs > GIF_MAX_MS) {
                endMs = (startMs + GIF_MAX_MS).coerceAtMost(durMs)
                track.endMs = endMs
                paintTimes()
            }
            hintLine.text = if (asGif) getString(R.string.vedit_gif_note) else ""
            paintSize()
        }
        oRow.addView(muteBtn)
        oRow.addView(gifBtn)
        val spoBtn = chip(getString(R.string.send_spoiler), d)
        spoBtn.setOnClickListener {
            spoiler = !spoiler
            paintChip(spoBtn, spoiler)
        }
        oRow.addView(spoBtn)
        panel.addView(oRow)

        hintLine = smallText()
        panel.addView(hintLine)
        sizeLine = smallText()
        panel.addView(sizeLine)

        caption = EditText(this)
        caption.hint = getString(R.string.caption_hint)
        caption.setSingleLine(false)
        caption.maxLines = 3
        Ui.surface(caption, R.drawable.search_bg)
        caption.setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (10 * d).toInt())
        caption.setTextColor(ContextCompat.getColor(this, R.color.text))
        caption.setHintTextColor(ContextCompat.getColor(this, R.color.sub))
        caption.textSize = 15f
        val clp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        )
        clp.topMargin = (10 * d).toInt()
        caption.layoutParams = clp
        EmojiInput.attach(caption)
        panel.addView(caption)

        val foot = LinearLayout(this)
        foot.orientation = LinearLayout.HORIZONTAL
        foot.gravity = Gravity.CENTER_VERTICAL
        val flp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        )
        flp.topMargin = (12 * d).toInt()
        foot.layoutParams = flp
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        progress.max = 100
        progress.progress = 0
        progress.visibility = View.INVISIBLE
        val prlp = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        prlp.marginEnd = (12 * d).toInt()
        progress.layoutParams = prlp
        foot.addView(progress)
        sendBtn = chip(getString(R.string.send), d)
        paintChip(sendBtn, true)
        sendBtn.setOnClickListener { process() }
        foot.addView(sendBtn)
        panel.addView(foot)
    }

    private fun smallText(): TextView {
        val t = TextView(this)
        t.textSize = 12.5f
        t.setTextColor(ContextCompat.getColor(this, R.color.sub))
        return t
    }

    private fun flowRow(d: Float): LinearLayout {
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        val lp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (6 * d).toInt()
        row.layoutParams = lp
        return row
    }

    private fun chip(label: String, d: Float): TextView {
        val t = TextView(this)
        t.text = label
        t.textSize = 12.5f
        t.gravity = Gravity.CENTER
        t.setPadding((14 * d).toInt(), (7 * d).toInt(), (14 * d).toInt(), (7 * d).toInt())
        val lp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
        )
        lp.marginEnd = (6 * d).toInt()
        t.layoutParams = lp
        Ui.press(t)
        paintChip(t, false)
        return t
    }

    private fun paintChip(t: TextView, on: Boolean) {
        Ui.surface(t, if (on) R.drawable.pill_accent else R.drawable.pill_soft)
        t.setTextColor(
            if (on) ContextCompat.getColor(this, R.color.on_accent)
            else ContextCompat.getColor(this, R.color.text)
        )
        if (on) Ui.tintBg(t, Ui.accent(this))
    }

    /* ---------- State ---------- */

    private fun togglePlay() {
        if (!previewPrepared || busy) return
        try {
            if (video.isPlaying) video.pause()
            else {
                val pos = video.currentPosition.toLong()
                if (pos < startMs || pos >= endMs) video.seekTo(startMs.toInt())
                video.start()
            }
        } catch (e: Throwable) { }
        syncPlayIcon()
    }

    private fun syncPlayIcon() {
        val playing = previewPrepared && try { video.isPlaying } catch (_: Exception) { false }
        playBtn.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
        playBtn.alpha = if (playing) 0f else 1f
    }

    private fun clock(ms: Long): String {
        val s = (ms / 1000L).coerceAtLeast(0L)
        return Presence.faNum((s / 60).toString() + ":" + String.format("%02d", s % 60))
    }

    private fun paintTimes() {
        tFrom.text = clock(startMs)
        tTo.text = clock(endMs)
        tLen.text = clock(endMs - startMs)
    }

    private fun paintSize() {
        val i = info ?: return
        var w = i.width
        var h = i.height
        if (height > 0 && h > height) {
            h = height
            w = Math.round(i.width.toFloat() * h / i.height)
        }
        w -= w % 2
        h -= h % 2
        val secs = ((endMs - startMs) / 1000f).coerceAtLeast(0.1f)
        val bytes = (VideoTranscoder.bitrateFor(w, h) * secs / 8f).toLong()
        sizeLine.text = Presence.faNum(w.toString()) + "×" + Presence.faNum(h.toString()) +
            "  ·  " + Media.humanSize(bytes) + "  " + getString(R.string.vedit_approx)
    }


    private fun process() {
        if (busy) return
        val path = srcPath ?: return
        busy = true
        sendBtn.text = getString(R.string.vedit_working)
        sendBtn.alpha = 0.7f
        progress.visibility = View.VISIBLE
        progress.progress = 0
        if (previewPrepared) try { video.pause() } catch (_: Exception) { }

        val from = startMs
        val to = if (asGif) (startMs + GIF_MAX_MS).coerceAtMost(endMs) else endMs
        val drop = asGif || mute
        val wantH = height
        val i = info

        lifecycleScope.launch {
            val out = File(cacheDir, "vedit_" + System.currentTimeMillis() + ".mp4")
            val ok = withContext(Dispatchers.IO) {
                val needScale = wantH > 0 && i != null && i.height > wantH
                if (needScale) {
                    VideoTranscoder.setAudioSource(path, drop)
                    VideoTranscoder.transcode(path, out, from, to, wantH, drop) { p ->
                        runOnUiThread { progress.progress = (p * 100).toInt() }
                    }
                } else {
                    VideoTool.trim(path, out, from, to, drop) { p ->
                        runOnUiThread { progress.progress = (p * 100).toInt() }
                    }
                }
            }
            if (!ok || !out.exists() || out.length() <= 0L) {
                busy = false
                sendBtn.text = getString(R.string.send)
                sendBtn.alpha = 1f
                progress.visibility = View.INVISIBLE
                toast(getString(R.string.vedit_failed))
                return@launch
            }
            val data = Intent()
            data.putExtra(EXTRA_URI, Uri.fromFile(out).toString())
            data.putExtra(EXTRA_KIND, if (asGif) "gif" else "video")
            data.putExtra(EXTRA_CAPTION, caption.text.toString().trim())
            data.putExtra(EXTRA_SPOILER, spoiler)
            setResult(RESULT_OK, data)
            finish()
        }
    }

    private fun cacheCopy(uri: Uri): String? {
        if ("file" == uri.scheme) return uri.path
        return try {
            val f = File(cacheDir, "vsrc_" + System.currentTimeMillis() + ".mp4")
            contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(f).use { o ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        o.write(buf, 0, n)
                    }
                }
            } ?: return null
            f.absolutePath
        } catch (e: Throwable) {
            null
        }
    }

    private fun toast(msg: String) {
        android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_SHORT).show()
    }

    companion object {
        const val EXTRA_URI = "uri"
        const val EXTRA_KIND = "kind"
        const val EXTRA_CAPTION = "caption"
        const val EXTRA_SPOILER = "spoiler"
        const val GIF_MAX_MS = 15_000L
    }
}
