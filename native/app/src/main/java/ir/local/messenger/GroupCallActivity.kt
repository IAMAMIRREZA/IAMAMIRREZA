package ir.local.messenger

import android.Manifest
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max

/**
 * Group call for groups and channels ("voice chat").
 *
 * Same transport as the one-to-one call: raw PCM, 16 kHz mono, pushed to
 * /api/voice/push on the room's callId and pulled back from /api/voice/pull,
 * which skips the caller's own lane. The roster, mute state, raised hands and
 * every moderation verb go through /api/gcall, so the web clients and this
 * screen always see the same room.
 */
class GroupCallActivity : AppCompatActivity(), Realtime.Listener {

    private var chatId = ""
    private var chatTitle = ""
    private var callId = ""
    private var video = false
    private var boss = false
    private var startedBy = ""
    private var startedAt = 0L

    private var joined = false
    private var ended = false
    private var active = false
    private var muted = false
    private var hand = false
    private var speaker = true

    private var recorder: AudioRecord? = null
    private var track: AudioTrack? = null
    private var upThread: Thread? = null
    private var downThread: Thread? = null

    private val ui = Handler(Looper.getMainLooper())
    private var ticker: Runnable? = null
    private var poller: Runnable? = null

    private val names = HashMap<String, String>()
    private var parts = JSONArray()

    private lateinit var titleView: TextView
    private lateinit var statusView: TextView
    private lateinit var timerView: TextView
    private lateinit var listView: LinearLayout
    private lateinit var emptyView: TextView
    private lateinit var muteBtn: TextView
    private lateinit var handBtn: TextView
    private lateinit var speakerBtn: TextView
    private lateinit var adminRow: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_gcall)

        chatId = intent.getStringExtra(EXTRA_CHAT) ?: ""
        chatTitle = intent.getStringExtra(EXTRA_TITLE) ?: ""
        video = intent.getBooleanExtra(EXTRA_VIDEO, false)
        if (chatId.isBlank()) {
            finish()
            return
        }

        titleView = findViewById(R.id.g_title)
        statusView = findViewById(R.id.g_status)
        timerView = findViewById(R.id.g_timer)
        listView = findViewById(R.id.g_list)
        emptyView = findViewById(R.id.g_empty)
        muteBtn = findViewById(R.id.g_mute)
        handBtn = findViewById(R.id.g_hand)
        speakerBtn = findViewById(R.id.g_speaker)
        adminRow = findViewById(R.id.g_admin_row)

        titleView.text = if (chatTitle.isBlank()) getString(R.string.gcall_title) else chatTitle
        statusView.setText(R.string.call_connecting)

        muteBtn.setOnClickListener { toggleMute() }
        handBtn.setOnClickListener { toggleHand() }
        speakerBtn.setOnClickListener { toggleSpeaker() }
        findViewById<View>(R.id.g_leave).setOnClickListener { leave() }
        findViewById<View>(R.id.g_mute_all).setOnClickListener { muteAll() }
        findViewById<View>(R.id.g_end_all).setOnClickListener { endForAll() }

        Realtime.addListener(this)
        inGroupCall = true
        loadNames()
        join()
        paintButtons()
    }

    /** Member names, so the roster is not a list of raw ids. */
    private fun loadNames() {
        val chat = chatId
        val t = Thread {
            try {
                val res = Api.members(chat)
                val arr = res.optJSONArray("members") ?: return@Thread
                val map = HashMap<String, String>()
                for (i in 0 until arr.length()) {
                    val m = arr.optJSONObject(i) ?: continue
                    val id = m.optString("id", "")
                    if (id.isNotEmpty()) map[id] = m.optString("name", "")
                }
                ui.post {
                    names.putAll(map)
                    if (!ended) renderList()
                }
            } catch (e: Exception) {
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun join() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), MIC_REQ)
            return
        }
        val chat = chatId
        val vid = video
        val t = Thread {
            var res: JSONObject? = null
            var err: String? = null
            try {
                res = Api.gcall(chat, "join", video = vid, pcm = true)
            } catch (e: Exception) {
                err = e.message
            }
            val r = res
            val e2 = err
            ui.post {
                if (ended) return@post
                if (r == null || r.optJSONObject("call") == null) {
                    val msg = if (e2 != null && e2.contains("429")) R.string.gcall_full
                    else R.string.gcall_failed
                    closeWith(msg)
                    return@post
                }
                boss = r.optBoolean("isAdmin", false)
                joined = true
                applyState(r.optJSONObject("call"))
                startAudio()
                startPolling()
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun applyState(call: JSONObject?) {
        if (call == null) {
            closeWith(R.string.gcall_ended)
            return
        }
        callId = call.optString("callId", callId)
        video = call.optBoolean("video", video)
        startedBy = call.optString("startedBy", startedBy)
        val at = call.optLong("startedAt", 0L)
        if (at > 0L) startedAt = at
        parts = call.optJSONArray("parts") ?: JSONArray()
        val me = Store.userId ?: ""
        for (i in 0 until parts.length()) {
            val p = parts.optJSONObject(i) ?: continue
            if (p.optString("userId", "") == me) {
                muted = p.optBoolean("muted", muted)
                hand = p.optBoolean("hand", hand)
            }
        }
        renderList()
        paintButtons()
        if (ticker == null && startedAt > 0L) startTicker()
    }

    private fun nameOf(id: String): String {
        val me = Store.userId ?: ""
        if (id == me) return getString(R.string.gcall_you)
        val n = names[id]
        if (n != null && n.isNotBlank()) return n
        val c = Store.contactName(id)
        return if (c.isNotBlank()) c else id
    }

    private fun renderList() {
        listView.removeAllViews()
        val me = Store.userId ?: ""
        val n = parts.length()
        statusView.text = getString(R.string.gcall_count, Presence.faNum(n.toString()))
        emptyView.visibility = if (n == 0) View.VISIBLE else View.GONE
        adminRow.visibility = if (boss) View.VISIBLE else View.GONE
        val inf = LayoutInflater.from(this)
        for (i in 0 until n) {
            val p = parts.optJSONObject(i) ?: continue
            val id = p.optString("userId", "")
            if (id.isBlank()) continue
            val row = inf.inflate(R.layout.item_gcall, listView, false)
            val nm = nameOf(id)
            val av = row.findViewById<TextView>(R.id.gi_avatar)
            av.text = if (nm.isNotBlank()) nm.substring(0, 1) else "?"
            Ui.avatarPaint(av, id)
            row.findViewById<TextView>(R.id.gi_name).text = nm

            val tags = ArrayList<String>()
            if (id == startedBy) tags.add(getString(R.string.gcall_host))
            if (p.optBoolean("muted", false)) tags.add(getString(R.string.gcall_muted_badge))
            if (p.optBoolean("cam", false)) tags.add(getString(R.string.gcall_cam_badge))
            if (p.optBoolean("hand", false)) tags.add(getString(R.string.gcall_hand_on))
            val sub = row.findViewById<TextView>(R.id.gi_sub)
            sub.text = tags.joinToString(" . ")
            sub.visibility = if (tags.isEmpty()) View.GONE else View.VISIBLE

            val badge = row.findViewById<TextView>(R.id.gi_badge)
            badge.text = when {
                p.optBoolean("hand", false) -> "!"
                p.optBoolean("muted", false) -> "x"
                else -> ""
            }
            badge.setTextColor(
                if (p.optBoolean("muted", false)) ContextCompat.getColor(this, R.color.danger)
                else Ui.accent(this)
            )
            if (boss && id != me) row.setOnClickListener { manage(id, p.optBoolean("muted", false)) }
            listView.addView(row)
        }
    }

    /** Creator and admins get the moderation sheet on any other participant. */
    private fun manage(userId: String, isMuted: Boolean) {
        val labels = arrayOf(
            getString(if (isMuted) R.string.gcall_unmute_user else R.string.gcall_mute_user),
            getString(R.string.gcall_kick)
        )
        AlertDialog.Builder(this)
            .setTitle(nameOf(userId))
            .setItems(labels) { _, which ->
                if (which == 0) verb("mute", userId, muted = !isMuted) else verb("kick", userId)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun muteAll() {
        AlertDialog.Builder(this)
            .setMessage(R.string.gcall_mute_all)
            .setPositiveButton(R.string.confirm) { _, _ -> verb("muteAll") }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun endForAll() {
        AlertDialog.Builder(this)
            .setMessage(R.string.gcall_end_all)
            .setPositiveButton(R.string.confirm) { _, _ -> verb("end") }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /** One background call to /api/gcall, with the fresh roster applied on the way back. */
    private fun verb(kind: String, userId: String? = null, muted: Boolean? = null) {
        val chat = chatId
        val t = Thread {
            var res: JSONObject? = null
            try {
                res = Api.gcall(chat, kind, userId = userId, muted = muted, video = video, pcm = true)
            } catch (e: Exception) {
            }
            val r = res
            ui.post {
                if (ended || r == null) return@post
                if (kind == "end") {
                    closeWith(R.string.gcall_ended)
                    return@post
                }
                if (r.has("call")) applyState(r.optJSONObject("call"))
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun toggleMute() {
        muted = !muted
        paintButtons()
        verb("state", muted = muted)
    }

    private fun toggleHand() {
        hand = !hand
        paintButtons()
        val chat = chatId
        val h = hand
        val t = Thread {
            try {
                Api.gcall(chat, "state", hand = h, video = video, pcm = true)
            } catch (e: Exception) {
            }
        }
        t.isDaemon = true
        t.start()
    }

    private fun toggleSpeaker() {
        speaker = !speaker
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.isSpeakerphoneOn = speaker
        } catch (e: Exception) {
        }
        paintButtons()
    }

    private fun paintButtons() {
        val on = Ui.accent(this)
        val off = ContextCompat.getColor(this, R.color.text)
        muteBtn.setText(if (muted) R.string.call_unmute else R.string.call_mute)
        muteBtn.setTextColor(if (muted) ContextCompat.getColor(this, R.color.danger) else off)
        handBtn.setText(if (hand) R.string.gcall_hand_on else R.string.gcall_hand)
        handBtn.setTextColor(if (hand) on else off)
        speakerBtn.setTextColor(if (speaker) on else off)
    }

    private fun startTicker() {
        val t = object : Runnable {
            override fun run() {
                if (ended) return
                if (startedAt > 0L) {
                    val secs = max(0L, (System.currentTimeMillis() - startedAt) / 1000L).toInt()
                    val mm = secs / 60
                    val ss = secs % 60
                    val plain = (if (mm < 10) "0" else "") + mm + ":" + (if (ss < 10) "0" else "") + ss
                    timerView.text = Presence.faNum(plain)
                }
                ui.postDelayed(this, 1000L)
            }
        }
        ticker = t
        ui.post(t)
    }

    /** The roster also refreshes on a slow timer, in case an event is missed. */
    private fun startPolling() {
        val r = object : Runnable {
            override fun run() {
                if (ended) return
                val chat = chatId
                val t = Thread {
                    var res: JSONObject? = null
                    try {
                        res = Api.gcallGet(chat)
                    } catch (e: Exception) {
                    }
                    val v = res
                    ui.post {
                        if (ended || v == null) return@post
                        if (v.isNull("call")) closeWith(R.string.gcall_ended)
                        else applyState(v.optJSONObject("call"))
                    }
                }
                t.isDaemon = true
                t.start()
                ui.postDelayed(this, 6000L)
            }
        }
        poller = r
        ui.postDelayed(r, 6000L)
    }

    override fun onEvent(type: String, data: JSONObject) {
        if (type != "gcall") return
        val cid = data.optString("chatId", "")
        if (cid.isNotEmpty() && cid != chatId) return
        val me = Store.userId ?: ""
        val from = data.optJSONObject("from")
        if (from != null) {
            val fid = from.optString("id", "")
            if (fid.isNotEmpty()) names[fid] = from.optString("name", "")
        }
        when (data.optString("kind", "")) {
            "ended" -> {
                closeWith(R.string.gcall_ended)
                return
            }
            "kicked" -> {
                closeWith(R.string.gcall_kicked)
                return
            }
            "force" -> {
                val target = data.optString("userId", "")
                val all = data.optBoolean("all", false)
                if (all || target == me) {
                    if (data.optBoolean("muted", false)) {
                        muted = true
                        Toast.makeText(this, getString(R.string.gcall_forced_mute), Toast.LENGTH_SHORT).show()
                    } else {
                        muted = false
                    }
                    paintButtons()
                }
            }
            "leave" -> if (data.optString("userId", "") == me && data.has("by")) {
                closeWith(R.string.gcall_kicked)
                return
            }
        }
        if (data.has("parts")) applyState(data)
    }

    override fun onConnectionChange(connected: Boolean) {
        if (!connected && !ended) statusView.setText(R.string.call_connecting)
    }

    private fun startAudio() {
        if (active || ended) return
        val minRec = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val minPlay = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try {
            AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                max(minRec, CHUNK * 2)
            )
        } catch (e: Exception) {
            null
        }
        val tr = try {
            AudioTrack(
                AudioManager.STREAM_VOICE_CALL,
                RATE,
                AudioFormat.CHANNEL_OUT_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                max(minPlay, CHUNK * 6),
                AudioTrack.MODE_STREAM
            )
        } catch (e: Exception) {
            null
        }
        if (rec == null || tr == null || rec.state != AudioRecord.STATE_INITIALIZED) {
            try { rec?.release() } catch (e: Exception) { }
            try { tr?.release() } catch (e: Exception) { }
            closeWith(R.string.call_failed)
            return
        }
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.mode = AudioManager.MODE_IN_COMMUNICATION
            am.isSpeakerphoneOn = speaker
        } catch (e: Exception) {
        }
        try {
            rec.startRecording()
            tr.play()
        } catch (e: Exception) {
            closeWith(R.string.call_failed)
            return
        }
        recorder = rec
        track = tr
        active = true
        statusView.text = getString(R.string.gcall_count, Presence.faNum(parts.length().toString()))

        val up = Thread { uplink(rec) }
        up.isDaemon = true
        up.start()
        upThread = up

        val down = Thread { downlink(tr) }
        down.isDaemon = true
        down.start()
        downThread = down
    }

    /** Microphone to the room lane. A muted participant simply pushes nothing. */
    private fun uplink(rec: AudioRecord) {
        val buf = ByteArray(CHUNK)
        while (active && !ended) {
            var off = 0
            while (off < CHUNK && active && !ended) {
                val n = try {
                    rec.read(buf, off, CHUNK - off)
                } catch (e: Exception) {
                    -1
                }
                if (n <= 0) break
                off += n
            }
            if (off <= 0) continue
            if (muted || callId.isEmpty()) continue
            val payload = if (off == CHUNK) buf else buf.copyOf(off)
            try {
                Api.voicePush(callId, Base64.encodeToString(payload, Base64.NO_WRAP))
            } catch (e: Exception) {
            }
        }
    }

    /** Everyone else's lanes, played in arrival order. */
    private fun downlink(tr: AudioTrack) {
        var since = 0L
        while (active && !ended) {
            if (callId.isEmpty()) {
                try { Thread.sleep(120) } catch (e: InterruptedException) { break }
                continue
            }
            try {
                val res = Api.voicePull(callId, since)
                since = res.optLong("last", since)
                val arr = res.optJSONArray("chunks")
                if (arr == null || arr.length() == 0) {
                    Thread.sleep(60)
                    continue
                }
                for (i in 0 until arr.length()) {
                    val raw = arr.optString(i, "")
                    if (raw.isEmpty()) continue
                    val bytes = try {
                        Base64.decode(raw, Base64.NO_WRAP)
                    } catch (e: Exception) {
                        null
                    }
                    if (bytes != null && bytes.isNotEmpty()) {
                        try { tr.write(bytes, 0, bytes.size) } catch (e: Exception) { }
                    }
                }
            } catch (e: InterruptedException) {
                break
            } catch (e: Exception) {
                try { Thread.sleep(200) } catch (i: InterruptedException) { break }
            }
        }
    }

    private fun stopAudio() {
        active = false
        val t = ticker
        if (t != null) ui.removeCallbacks(t)
        ticker = null
        val p = poller
        if (p != null) ui.removeCallbacks(p)
        poller = null
        try { upThread?.interrupt() } catch (e: Exception) { }
        try { downThread?.interrupt() } catch (e: Exception) { }
        upThread = null
        downThread = null
        try { recorder?.stop() } catch (e: Exception) { }
        try { recorder?.release() } catch (e: Exception) { }
        recorder = null
        try { track?.stop() } catch (e: Exception) { }
        try { track?.release() } catch (e: Exception) { }
        track = null
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.isSpeakerphoneOn = false
            am.mode = AudioManager.MODE_NORMAL
        } catch (e: Exception) {
        }
    }

    private fun leave() {
        if (ended) {
            finish()
            return
        }
        ended = true
        val chat = chatId
        val was = joined
        val t = Thread {
            try {
                if (was) Api.gcall(chat, "leave")
            } catch (e: Exception) {
            }
        }
        t.isDaemon = true
        t.start()
        stopAudio()
        finish()
    }

    private fun closeWith(msgRes: Int) {
        if (ended) {
            finish()
            return
        }
        ended = true
        stopAudio()
        Toast.makeText(this, getString(msgRes), Toast.LENGTH_SHORT).show()
        finish()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != MIC_REQ) return
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            join()
        } else {
            Toast.makeText(this, getString(R.string.call_mic_needed), Toast.LENGTH_LONG).show()
            leave()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        Realtime.removeListener(this)
        inGroupCall = false
        if (!ended) {
            ended = true
            val chat = chatId
            val was = joined
            val t = Thread {
                try {
                    if (was) Api.gcall(chat, "leave")
                } catch (e: Exception) {
                }
            }
            t.isDaemon = true
            t.start()
        }
        stopAudio()
    }

    override fun onBackPressed() {
        leave()
    }

    companion object {
        const val EXTRA_CHAT = "chatId"
        const val EXTRA_TITLE = "title"
        const val EXTRA_VIDEO = "video"

        private const val RATE = 16000
        private const val CHUNK = 3200
        private const val MIC_REQ = 93

        /** Guards the chat screen against opening two group calls at once. */
        var inGroupCall = false

        fun open(ctx: Context, chatId: String, title: String, video: Boolean = false) {
            val i = Intent(ctx, GroupCallActivity::class.java)
            i.putExtra(EXTRA_CHAT, chatId)
            i.putExtra(EXTRA_TITLE, title)
            i.putExtra(EXTRA_VIDEO, video)
            ctx.startActivity(i)
        }
    }

}
