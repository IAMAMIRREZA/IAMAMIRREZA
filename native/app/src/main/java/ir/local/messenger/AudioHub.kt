package ir.local.messenger

import android.app.Activity
import android.graphics.drawable.GradientDrawable
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat

object AudioHub {

    // Compatibility properties deliberately reject players until their onPrepared callback.
    var mp: MediaPlayer? = null
        set(value) { if (value == null || PreparedPlayers.isPrepared(value)) field = value }

    var voice: MediaPlayer? = null
        set(value) { if (value == null || PreparedPlayers.isPrepared(value)) field = value }

    fun markPrepared(player: MediaPlayer): Boolean = PreparedPlayers.markPrepared(player)
    fun isPrepared(player: MediaPlayer?): Boolean = PreparedPlayers.isPrepared(player)

    fun release(player: MediaPlayer?) {
        if (mp === player) mp = null
        if (voice === player) voice = null
        PreparedPlayers.release(player)
        if (mp == null && voice == null) { title = ""; sub = ""; chatId = "" }
        paintAll()
    }

    var title: String = ""
    var sub: String = ""
    var chatId: String = ""
    var chatTitle: String = ""
    var kind: String = "music"

    var seq: Int = 0

    var onOpen: ((String) -> Unit)? = null

    private val ui = Handler(Looper.getMainLooper())
    private val bars = HashMap<String, View>()
    private val anchors = HashMap<String, View>()
    private var ticking = false
    private var shown = false

    private fun safePlaying(p: MediaPlayer): Boolean = PreparedPlayers.isPlaying(p)

    fun current(): MediaPlayer? {
        val v = voice?.takeIf { PreparedPlayers.isPrepared(it) }
        val m = mp?.takeIf { PreparedPlayers.isPrepared(it) }
        if (v != null && safePlaying(v)) return v
        if (m != null && safePlaying(m)) return m
        return v ?: m
    }

    fun isPlaying(): Boolean {
        val p = current() ?: return false
        return safePlaying(p)
    }

    fun active(): Boolean = current() != null && title.isNotBlank()

    var onSpace: (() -> Unit)? = null

    private val inlineHosts = HashMap<String, ViewGroup>()

    fun barSpace(a: Activity): Int {
        if (!active()) return 0
        if (inlineHosts.containsKey(keyOf(a))) return 0
        val d = a.resources.displayMetrics.density
        return (50 * d).toInt()
    }

    fun attachInline(a: Activity, host: ViewGroup?) {
        if (host == null) return
        val k = keyOf(a)
        val old = bars[k]
        if (old != null && old.parent === host) {
            inlineHosts[k] = host
            paintAll()
            startTick()
            return
        }
        if (old != null) (old.parent as? ViewGroup)?.removeView(old)
        val d = a.resources.displayMetrics.density
        val bar = build(a, true)
        bar.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, (46 * d).toInt()
        )
        host.removeAllViews()
        host.addView(bar)
        bars[k] = bar
        inlineHosts[k] = host
        anchors.remove(k)
        paintAll()
        startTick()
    }

    fun set(
        player: MediaPlayer?, t: String, s: String, cid: String, ct: String, k: String,
        sq: Int = 0
    ): Boolean {
        if (player != null && !PreparedPlayers.isPrepared(player)) return false
        if (k == "voice") voice = player else mp = player
        seq = sq
        title = t
        sub = s
        chatId = cid
        chatTitle = ct
        kind = k
        paintAll()
        startTick()
        return true
    }

    fun toggle() {
        val p = current() ?: return
        try {
            if (safePlaying(p)) PreparedPlayers.pause(p) else PreparedPlayers.start(p)
        } catch (e: Exception) {
        }
        paintAll()
    }

    fun clear(k: String) {
        if (k == "voice") voice = null else mp = null
        if (mp == null && voice == null) {
            title = ""
            sub = ""
        }
        paintAll()
    }

    fun stopAll() {
        val list = listOf(mp, voice)
        mp = null
        voice = null
        for (p in list.distinct()) PreparedPlayers.release(p)
        title = ""
        sub = ""
        chatId = ""
        paintAll()
    }

    private fun keyOf(a: Activity): String =
        a.javaClass.name + "@" + System.identityHashCode(a)

    fun attach(a: Activity, anchor: View?) {
        val root = a.findViewById<View>(android.R.id.content) as? FrameLayout ?: return
        val k = keyOf(a)
        val old = bars[k]
        if (old != null && old.parent != null) {
            if (anchor != null) {
                anchors[k] = anchor
                syncPos(a, old, anchor)
            }
            old.bringToFront()
            paintAll()
            startTick()
            return
        }
        val d = a.resources.displayMetrics.density
        val bar = build(a)
        val lp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, (40 * d).toInt()
        )
        lp.gravity = Gravity.TOP
        lp.leftMargin = (8 * d).toInt()
        lp.rightMargin = (8 * d).toInt()
        bar.layoutParams = lp
        root.addView(bar)
        bars[k] = bar
        bar.bringToFront()
        if (anchor != null) {
            anchors[k] = anchor
            syncPos(a, bar, anchor)
            anchor.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
                syncPos(a, bar, anchor)
            }
        }
        paintAll()
        startTick()
    }

    private fun syncPos(a: Activity, bar: View, anchor: View) {
        val d = a.resources.displayMetrics.density
        val apply = Runnable {
            val p = bar.layoutParams as? FrameLayout.LayoutParams
            if (p != null) {
                var top = anchor.bottom
                val safe = Ui.topInset + (54 * d).toInt()
                if (top <= 0) top = safe
                if (top < Ui.topInset) top = Ui.topInset
                val want = top + (8 * d).toInt()
                if (p.topMargin != want) {
                    p.topMargin = want
                    bar.layoutParams = p
                }
            }
            bar.bringToFront()
        }
        apply.run()
        anchor.post(apply)
    }

    fun detach(a: Activity) {
        inlineHosts.remove(keyOf(a))
        anchors.remove(keyOf(a))
        val bar = bars.remove(keyOf(a)) ?: return
        val parent = bar.parent as? ViewGroup
        parent?.removeView(bar)
    }

    private fun build(a: Activity, inline: Boolean = false): View {
        val d = a.resources.displayMetrics.density
        val row = LinearLayout(a)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding((6 * d).toInt(), 0, (6 * d).toInt(), 0)
        if (inline) {
            row.background = null
            row.elevation = 0f
        } else {
            val bg = GradientDrawable()
            val base = androidx.core.content.ContextCompat.getColor(a, R.color.panel)
            bg.setColor((base and 0x00FFFFFF) or 0xF2000000.toInt())
            bg.cornerRadius = 18 * d
            bg.setStroke(
                Math.max(1, (0.8f * d).toInt()),
                (Ui.accent(a) and 0x00FFFFFF) or 0x40000000
            )
            row.background = bg
            row.elevation = 6 * d
        }
        row.visibility = View.GONE
        row.isClickable = true

        val play = ImageButton(a)
        play.tag = "np-play"
        play.setImageResource(R.drawable.ic_pause)
        play.background = null
        Ui.accentGlyph(play, Ui.accent(a))
        Ui.press(play)
        play.layoutParams = LinearLayout.LayoutParams((30 * d).toInt(), (30 * d).toInt())
        play.setOnClickListener { toggle() }
        row.addView(play)

        val texts = LinearLayout(a)
        texts.orientation = LinearLayout.VERTICAL
        val tlp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        tlp.leftMargin = (8 * d).toInt()
        tlp.rightMargin = (8 * d).toInt()
        texts.layoutParams = tlp

        val t = TextView(a)
        t.tag = "np-title"
        t.textSize = 12.5f
        t.maxLines = 1
        t.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.text))
        texts.addView(t)

        val s = TextView(a)
        s.tag = "np-sub"
        s.textSize = 10.5f
        s.maxLines = 1
        s.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.sub))
        texts.addView(s)

        val prog = android.widget.ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal)
        prog.tag = "np-prog"
        prog.max = 1000
        prog.progressTintList = android.content.res.ColorStateList.valueOf(Ui.accent(a))
        prog.progressBackgroundTintList = android.content.res.ColorStateList.valueOf(
            (Ui.accent(a) and 0x00FFFFFF) or 0x33000000
        )
        val prlp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, (2.5f * d).toInt()
        )
        prlp.topMargin = (3 * d).toInt()
        prog.layoutParams = prlp
        texts.addView(prog)

        row.addView(texts)

        val close = ImageButton(a)
        close.setImageResource(R.drawable.ic_close)
        close.background = null
        close.setColorFilter(androidx.core.content.ContextCompat.getColor(a, R.color.sub))
        close.layoutParams = LinearLayout.LayoutParams((32 * d).toInt(), (32 * d).toInt())
        close.setOnClickListener { stopAll() }
        row.addView(close)

        Ui.press(row)
        row.setOnClickListener { openSheet(a) }
        row.setOnLongClickListener {
            val cb = onOpen
            if (cb != null) cb(chatId)
            true
        }
        return row
    }

    fun openSheet(a: Activity) {
        if (!active()) return
        val d = a.resources.displayMetrics.density
        val tone = Ui.accent(a)
        val dlg = Ui.Sheet(a)

        val box = LinearLayout(a)
        box.orientation = LinearLayout.VERTICAL
        box.setPadding((20 * d).toInt(), (14 * d).toInt(), (20 * d).toInt(), (22 * d).toInt())
        Ui.surface(box, R.drawable.pill_head)

        val grip = View(a)
        val glp = LinearLayout.LayoutParams((38 * d).toInt(), (4 * d).toInt())
        glp.gravity = Gravity.CENTER_HORIZONTAL
        glp.bottomMargin = (14 * d).toInt()
        grip.layoutParams = glp
        val gbg = GradientDrawable()
        gbg.cornerRadius = 3 * d
        gbg.setColor(0x33808080)
        grip.background = gbg
        box.addView(grip)

        val fullH = (a.resources.displayMetrics.heightPixels * 0.92f).toInt()
        val expanded = booleanArrayOf(false)
        val startY = floatArrayOf(0f)
        val setExpanded = { on: Boolean ->
            expanded[0] = on
            box.minimumHeight = if (on) fullH else 0
            val cover = box.findViewWithTag<View>("pl-art")
            if (cover != null) {
                val clp = cover.layoutParams
                if (clp != null) {
                    clp.width = ((if (on) 150 else 76) * d).toInt()
                    clp.height = clp.width
                    cover.layoutParams = clp
                }
            }
            box.requestLayout()
        }
        grip.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> { startY[0] = ev.rawY; true }
                android.view.MotionEvent.ACTION_UP -> {
                    val dy = ev.rawY - startY[0]
                    if (dy < -40f) setExpanded(true)
                    else if (dy > 40f) { if (expanded[0]) setExpanded(false) else dlg.dismiss() }
                    v.performClick()
                    true
                }
                else -> true
            }
        }
        grip.setOnClickListener { setExpanded(!expanded[0]) }

        val art = ImageButton(a)
        art.tag = "pl-art"
        art.setImageResource(R.drawable.ic_music)
        art.setColorFilter(tone)
        art.isClickable = false
        val alp = LinearLayout.LayoutParams((76 * d).toInt(), (76 * d).toInt())
        alp.gravity = Gravity.CENTER_HORIZONTAL
        alp.bottomMargin = (12 * d).toInt()
        art.layoutParams = alp
        art.setPadding((20 * d).toInt(), (20 * d).toInt(), (20 * d).toInt(), (20 * d).toInt())
        val abg = GradientDrawable()
        abg.cornerRadius = 22 * d
        abg.setColor((tone and 0x00FFFFFF) or (0x22 shl 24))
        art.background = abg
        box.addView(art)

        val t = TextView(a)
        t.text = title
        t.textSize = 16.5f
        t.gravity = Gravity.CENTER
        t.maxLines = 1
        t.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.text))
        box.addView(t)

        val s = TextView(a)
        s.text = sub
        s.textSize = 12.5f
        s.gravity = Gravity.CENTER
        s.maxLines = 1
        s.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.sub))
        box.addView(s)

        val bar = android.widget.SeekBar(a)
        bar.max = 1000
        bar.progressTintList = android.content.res.ColorStateList.valueOf(tone)
        bar.thumbTintList = android.content.res.ColorStateList.valueOf(tone)
        val blp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        )
        blp.topMargin = (12 * d).toInt()
        bar.layoutParams = blp
        box.addView(bar)

        val times = LinearLayout(a)
        times.orientation = LinearLayout.HORIZONTAL
        val leftT = TextView(a)
        leftT.textSize = 11.5f
        leftT.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.sub))
        val spacer = View(a)
        spacer.layoutParams = LinearLayout.LayoutParams(0, 1, 1f)
        val rightT = TextView(a)
        rightT.textSize = 11.5f
        rightT.setTextColor(androidx.core.content.ContextCompat.getColor(a, R.color.sub))
        times.addView(leftT)
        times.addView(spacer)
        times.addView(rightT)
        box.addView(times)

        val ctrls = LinearLayout(a)
        ctrls.orientation = LinearLayout.HORIZONTAL
        ctrls.gravity = Gravity.CENTER
        val clp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        )
        clp.topMargin = (10 * d).toInt()
        ctrls.layoutParams = clp

        val back = ImageButton(a)
        back.setImageResource(R.drawable.ic_back)
        back.background = null
        back.setColorFilter(tone)
        back.layoutParams = LinearLayout.LayoutParams((46 * d).toInt(), (46 * d).toInt())
        Ui.press(back)
        ctrls.addView(back)

        val play = ImageButton(a)
        play.setImageResource(if (isPlaying()) R.drawable.ic_pause else R.drawable.ic_play)
        Ui.accentCircleIcon(play, tone)
        val plp = LinearLayout.LayoutParams((58 * d).toInt(), (58 * d).toInt())
        plp.leftMargin = (18 * d).toInt()
        plp.rightMargin = (18 * d).toInt()
        play.layoutParams = plp
        Ui.press(play)
        ctrls.addView(play)

        val fwd = ImageButton(a)
        fwd.setImageResource(R.drawable.ic_back)
        fwd.background = null
        fwd.rotation = 180f
        fwd.setColorFilter(tone)
        fwd.layoutParams = LinearLayout.LayoutParams((46 * d).toInt(), (46 * d).toInt())
        Ui.press(fwd)
        ctrls.addView(fwd)

        val speedBtn = TextView(a).apply {
            textSize = 12.5f
            text = "1×"
            gravity = Gravity.CENTER
            setTextColor(tone)
            val slp = LinearLayout.LayoutParams((40 * d).toInt(), (32 * d).toInt()).apply {
                leftMargin = (10 * d).toInt()
            }
            layoutParams = slp
            background = GradientDrawable().apply {
                cornerRadius = 12f * d
                setColor((tone and 0x00FFFFFF) or 0x22000000)
            }
            Ui.press(this)
        }
        val speedController = PlaybackSpeedController(a, { current() }) { label ->
            speedBtn.text = label
        }
        speedBtn.setOnClickListener {
            speedController.menu(speedBtn)
        }
        ctrls.addView(speedBtn)

        box.addView(ctrls)

        val goChat = TextView(a)
        goChat.text = a.getString(R.string.open_chat_action)
        goChat.textSize = 14f
        goChat.gravity = Gravity.CENTER
        goChat.setTextColor(tone)
        val glp2 = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        )
        glp2.topMargin = (14 * d).toInt()
        goChat.setPadding(0, (10 * d).toInt(), 0, (10 * d).toInt())
        goChat.layoutParams = glp2
        Ui.press(goChat)
        box.addView(goChat)

        var dragging = false
        val paint = object : Runnable {
            override fun run() {
                if (!dlg.isShowing) return
                val p = current()
                if (p != null) {
                    try {
                        val pos = PreparedPlayers.position(p)
                        val dur = PreparedPlayers.duration(p)
                        if (dur > 0 && !dragging) bar.progress = (1000L * pos / dur).toInt()
                        leftT.text = clock(pos / 1000)
                        rightT.text = clock(if (dur > 0) dur / 1000 else 0)
                    } catch (e: Exception) {
                    }
                }
                play.setImageResource(if (isPlaying()) R.drawable.ic_pause else R.drawable.ic_play)
                t.text = title
                s.text = sub
                ui.postDelayed(this, 400L)
            }
        }

        bar.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: android.widget.SeekBar, v: Int, fromUser: Boolean) {}
            override fun onStartTrackingTouch(sb: android.widget.SeekBar) { dragging = true }
            override fun onStopTrackingTouch(sb: android.widget.SeekBar) {
                dragging = false
                val p = current() ?: return
                try {
                    val dur = PreparedPlayers.duration(p)
                    if (dur > 0) PreparedPlayers.seek(p, (dur.toLong() * sb.progress / 1000L).toInt())
                } catch (e: Exception) {
                }
            }
        })

        play.setOnClickListener {
            Ui.pop(play)
            toggle()
            play.setImageResource(if (isPlaying()) R.drawable.ic_pause else R.drawable.ic_play)
        }
        back.setOnClickListener { step(-15000) }
        fwd.setOnClickListener { step(15000) }
        goChat.setOnClickListener {
            dlg.dismiss()
            val cb = onOpen
            if (cb != null) cb(chatId)
        }

        Ui.paintAccent(box)
        Glass.force(box)
        dlg.setContentView(box)
        val w = dlg.window
        if (w != null) {
            w.setLayout(
                android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                android.view.ViewGroup.LayoutParams.WRAP_CONTENT
            )
            w.setGravity(Gravity.BOTTOM)
            Glass.blurWindow(w)
        }

        // Telegram-style Chat Playlist section
        if (chatId.isNotBlank()) {
            val plContainer = LinearLayout(a).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = (16 * d).toInt()
                }
            }
            val plHead = TextView(a).apply {
                text = if (Ui.locale(a).language == "en") "Playlist in this chat" else "آهنگ‌های این گفتگو"
                textSize = 13.5f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setTextColor(Ui.accent(a))
                setPadding(0, 0, 0, (6 * d).toInt())
            }
            plContainer.addView(plHead)

            val plScroll = android.widget.ScrollView(a).apply {
                val maxH = (160 * d).toInt()
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, maxH)
                isFillViewport = true
            }
            val plItems = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL }
            plScroll.addView(plItems)
            plContainer.addView(plScroll)

            val cached = Cache.loadMessages(a, chatId)
            if (cached != null) {
                for (i in cached.length() - 1 downTo 0) {
                    val msg = cached.optJSONObject(i) ?: continue
                    val md = msg.optJSONObject("media") ?: continue
                    val mk = md.optString("kind", "")
                    if (mk == "audio" || (mk == "file" && md.optString("name", "").matches(Regex("(?i).*\\.(mp3|m4a|aac|wav|ogg|flac)")))) {
                        val trackName = md.optString("name", "Audio Track")
                        val trackRow = LinearLayout(a).apply {
                            orientation = LinearLayout.HORIZONTAL
                            gravity = Gravity.CENTER_VERTICAL
                            setPadding(0, (6 * d).toInt(), 0, (6 * d).toInt())
                            val ico = ImageView(a).apply {
                                setImageResource(R.drawable.ic_music)
                                setColorFilter(if (trackName == title) Ui.accent(a) else ContextCompat.getColor(a, R.color.sub))
                                val size = (18 * d).toInt()
                                layoutParams = LinearLayout.LayoutParams(size, size).apply { marginEnd = (10 * d).toInt() }
                            }
                            addView(ico)
                            val nameTv = TextView(a).apply {
                                text = trackName
                                textSize = 13f
                                maxLines = 1
                                ellipsize = android.text.TextUtils.TruncateAt.END
                                setTextColor(if (trackName == title) Ui.accent(a) else ContextCompat.getColor(a, R.color.text))
                                layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
                            }
                            addView(nameTv)
                            isClickable = true
                            Ui.press(this)
                            setOnClickListener {
                                dlg.dismiss()
                                val cb = onOpen
                                if (cb != null) cb(chatId)
                            }
                        }
                        plItems.addView(trackRow)
                    }
                }
            }
            if (plItems.childCount > 0) {
                box.addView(plContainer)
            }
        }
        dlg.setOnDismissListener { ui.removeCallbacks(paint) }
        dlg.show()
        ui.post(paint)
        if (App.animationsEnabled) {
            art.scaleX = 0.82f
            art.scaleY = 0.82f
            art.animate().scaleX(1f).scaleY(1f).setDuration(320L)
                .setInterpolator(android.view.animation.OvershootInterpolator(1.6f)).start()
            Ui.slideIn(t, 1)
            Ui.slideIn(s, 2)
            Ui.slideIn(bar, 3)
            Ui.slideIn(ctrls, 4)
            Ui.slideIn(goChat, 5)
        }
    }

    private fun step(ms: Int) {
        val p = current() ?: return
        try {
            val dur = PreparedPlayers.duration(p)
            var to = PreparedPlayers.position(p) + ms
            if (to < 0) to = 0
            if (dur > 0 && to > dur - 200) to = dur - 200
            PreparedPlayers.seek(p, to.coerceAtLeast(0))
            paintAll()
        } catch (e: Exception) {
        }
    }

    private fun clock(sec: Int): String {
        val s = if (sec < 0) 0 else sec
        val mm = s / 60
        val ss = s % 60
        return mm.toString() + ":" + (if (ss < 10) "0" else "") + ss.toString()
    }

    private fun subLine(): String {
        val p = current() ?: return sub
        return try {
            val pos = PreparedPlayers.position(p) / 1000
            val dur = PreparedPlayers.duration(p) / 1000
            if (dur > 0) {
                val time = clock(pos) + " / " + clock(dur)
                if (sub.isNotBlank()) time + " \u00b7 " + sub else time
            } else {
                sub
            }
        } catch (e: Exception) {
            sub
        }
    }

    fun paintAll() {
        val on = active()
        val playing = isPlaying()
        val line = if (on) subLine() else ""
        if (on != shown) {
            shown = on
            val space = onSpace
            if (space != null) ui.post { space() }
        }
        for (bar in bars.values) {
            val was = bar.visibility
            bar.visibility = if (on) View.VISIBLE else View.GONE
            if (!on) continue
            if (was != View.VISIBLE) {
                bar.alpha = 0f
                bar.translationY = -12f * bar.resources.displayMetrics.density
                bar.animate().alpha(1f).translationY(0f).setDuration(260L)
                    .setInterpolator(android.view.animation.DecelerateInterpolator(1.6f)).start()
            }
            val row = bar as? ViewGroup ?: continue
            val t = row.findViewWithTag<TextView>("np-title")
            if (t != null) t.text = title
            val s = row.findViewWithTag<TextView>("np-sub")
            if (s != null) s.text = line
            val p = row.findViewWithTag<ImageButton>("np-play")
            if (p != null) p.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
            val pr = row.findViewWithTag<android.widget.ProgressBar>("np-prog")
            if (pr != null) {
                try {
                    val cur = current()
                    val dur = PreparedPlayers.duration(cur)
                    val pos = PreparedPlayers.position(cur)
                    pr.progress = if (dur > 0) (1000L * pos / dur).toInt() else 0
                } catch (e: Exception) {
                }
            }
        }
    }

    private fun startTick() {
        if (ticking || !active() || bars.isEmpty()) return
        ticking = true
        ui.postDelayed(object : Runnable {
            override fun run() {
                paintAll()
                if (active() && bars.isNotEmpty()) {
                    ui.postDelayed(this, 500L)
                } else {
                    ticking = false
                }
            }
        }, 500L)
    }
}
