package ir.local.messenger

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.PorterDuff
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import kotlin.math.max

/**
 * Voice call inside the local network, with no WebRTC and no extra library.
 * Signalling reuses the same /api/call route the web client uses.
 * Audio is raw PCM, 16 kHz mono, in 100 ms pieces, pushed to /api/voice/push
 * and pulled from /api/voice/pull. The relay lives in memory only.
 */
class CallActivity : AppCompatActivity(), Realtime.Listener {

    private var chatId = ""
    private var callId = ""
    private var peerName = ""
    private var peerId = ""
    private var incoming = false
    private var video = false

    /* video call: legacy Camera preview -> JPEG -> relay lane "#v" */
    private var vidOn = false
    private var camOn = false
    private var wantFront = true
    private var camFront = true
    private var currentCamId = 0
    private var camW = 352
    private var camH = 288
    private var cam: android.hardware.Camera? = null
    private var localHolder: android.view.SurfaceHolder? = null
    private var vidUpThread: Thread? = null
    private var vidDownThread: Thread? = null
    @Volatile private var lastFrame: ByteArray? = null

    private var active = false
    private var ended = false
    private var muted = false
    private var speaker = false
    private var startedAt = 0L

    private var recorder: AudioRecord? = null
    private var track: AudioTrack? = null
    private var upThread: Thread? = null
    private var downThread: Thread? = null

    private val ui = Handler(Looper.getMainLooper())
    private var ticker: Runnable? = null

    private lateinit var statusView: TextView
    private lateinit var timerView: TextView
    private lateinit var muteBtn: TextView
    private lateinit var speakerBtn: TextView
    private lateinit var camBtn: TextView
    private lateinit var inRow: View
    private lateinit var activeRow: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_call)

        chatId = intent.getStringExtra(EXTRA_CHAT) ?: ""
        peerName = intent.getStringExtra(EXTRA_NAME) ?: ""
        peerId = intent.getStringExtra(EXTRA_PEER) ?: ""
        incoming = intent.getBooleanExtra(EXTRA_INCOMING, false)
        video = intent.getBooleanExtra(EXTRA_VIDEO, false)
        callId = intent.getStringExtra(EXTRA_CALL_ID) ?: newCallId()
        if (chatId.isBlank()) {
            finish()
            return
        }

        inCall = true
        CallWatch.cancel(this)

        val avatar = findViewById<TextView>(R.id.c_avatar)
        val nameView = findViewById<TextView>(R.id.c_name)
        statusView = findViewById(R.id.c_status)
        timerView = findViewById(R.id.c_timer)
        muteBtn = findViewById(R.id.c_mute)
        speakerBtn = findViewById(R.id.c_speaker)
        inRow = findViewById(R.id.c_in_row)
        activeRow = findViewById(R.id.c_active_row)
        camBtn = findViewById(R.id.c_cam)

        nameView.text = if (peerName.isBlank()) getString(R.string.no_name) else peerName
        avatar.text = if (peerName.isNotBlank()) peerName.substring(0, 1) else "?"
        Ui.avatarPaint(avatar, if (peerId.isNotBlank()) peerId else chatId)

        findViewById<View>(R.id.c_end).setOnClickListener { hangUp() }
        findViewById<View>(R.id.c_reject).setOnClickListener { reject() }
        findViewById<View>(R.id.c_accept).setOnClickListener { accept() }
        muteBtn.setOnClickListener { toggleMute() }
        speakerBtn.setOnClickListener { toggleSpeaker() }
        camBtn.setOnClickListener { toggleCam() }
        findViewById<View>(R.id.c_flip).setOnClickListener { flipCam() }
        findViewById<android.view.SurfaceView>(R.id.c_local).holder
            .addCallback(object : android.view.SurfaceHolder.Callback {
                override fun surfaceCreated(h: android.view.SurfaceHolder) {
                    localHolder = h
                    if (vidOn) openCam()
                }

                override fun surfaceChanged(
                    h: android.view.SurfaceHolder,
                    fmt: Int,
                    w: Int,
                    ht: Int
                ) {
                }

                override fun surfaceDestroyed(h: android.view.SurfaceHolder) {
                    localHolder = null
                    closeCam()
                }
            })
        paintVideoUi()

        Realtime.addListener(this)

        if (incoming) {
            statusView.setText(R.string.call_incoming)
            inRow.visibility = View.VISIBLE
            activeRow.visibility = View.GONE
        } else {
            statusView.setText(R.string.call_dialing)
            inRow.visibility = View.GONE
            activeRow.visibility = View.VISIBLE
            signal("ring")
        }
    }

    private fun signal(kind: String) {
        val id = callId
        val chat = chatId
        val vid = video
        val t = Thread {
            try {
                Api.callSignal(chat, kind, id, "pcm", vid)
            } catch (e: Exception) {
                val err = e.message ?: ""
                if (err.contains("403") || err.contains("CALL_NOT_ALLOWED") || err.contains("حریم خصوصی") || err.contains("CALL_BLOCKED")) {
                    runOnUiThread {
                        if (!isFinishing) {
                            val isEn = Ui.locale(this@CallActivity).language == "en"
                            val msg = if (err.contains("CALL_BLOCKED")) {
                                if (isEn) "Cannot call this user" else "امکان برقراری تماس با این کاربر نیست"
                            } else {
                                if (isEn) "This user has restricted calls in privacy settings" else "این کاربر دریافت تماس را در تنظیمات حریم خصوصی محدود کرده است"
                            }
                            Toast.makeText(this@CallActivity, msg, Toast.LENGTH_LONG).show()
                            hangUp()
                        }
                    }
                }
            }
        }
        t.isDaemon = true
        t.start()
    }

    override fun onEvent(type: String, data: JSONObject) {
        if (type != "call") return
        val id = data.optString("callId", "")
        if (id.isNotEmpty() && callId.isNotEmpty() && id != callId) return
        /* the caller announces a video call on the signalling event itself */
        if (data.optBoolean("video", false) && !video) {
            video = true
            paintVideoUi()
            if (active) startVideo()
        }
        when (data.optString("kind", "")) {
            "answer" -> if (!incoming && !active) startAudio()
            "ring", "offer" -> {  }
            "end" -> closeWith(R.string.call_ended)
            "busy" -> closeWith(R.string.call_busy)
        }
    }

    override fun onConnectionChange(connected: Boolean) {
        if (!connected && !active && !ended) statusView.setText(R.string.call_connecting)
    }

    private fun accept() {
        signal("answer")
        startAudio()
    }

    private fun reject() {
        inCall = false
        signal("busy")
        ended = true
        finish()
    }

    private fun hangUp() {
        inCall = false
        if (ended) {
            finish()
            return
        }
        ended = true
        signal("end")
        val id = callId
        val t = Thread {
            try {
                Api.voiceEnd(id)
            } catch (e: Exception) {
            }
        }
        t.isDaemon = true
        t.start()
        stopAudio()
        finish()
    }

    private fun closeWith(msgRes: Int) {
        inCall = false
        if (ended) return
        ended = true
        stopAudio()
        Toast.makeText(this, getString(msgRes), Toast.LENGTH_SHORT).show()
        finish()
    }

    private fun toggleMute() {
        muted = !muted
        muteBtn.setText(if (muted) R.string.call_unmute else R.string.call_mute)
        muteBtn.setTextColor((if (muted) Ui.accent(this) else ContextCompat.getColor(this, R.color.text)))
    }

    private fun toggleSpeaker() {
        speaker = !speaker
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.isSpeakerphoneOn = speaker
        } catch (e: Exception) {
        }
        speakerBtn.setTextColor((if (speaker) Ui.accent(this) else ContextCompat.getColor(this, R.color.text)))
    }

    private fun startAudio() {
        if (active || ended) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), MIC_REQ)
            return
        }
        statusView.setText(R.string.call_connecting)
        inRow.visibility = View.GONE
        activeRow.visibility = View.VISIBLE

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
                max(minPlay, CHUNK * 4),
                AudioTrack.MODE_STREAM
            )
        } catch (e: Exception) {
            null
        }

        if (rec == null || tr == null || rec.state != AudioRecord.STATE_INITIALIZED) {
            try {
                rec?.release()
            } catch (e: Exception) {
            }
            try {
                tr?.release()
            } catch (e: Exception) {
            }
            closeWith(R.string.call_failed)
            return
        }

        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.mode = AudioManager.MODE_IN_COMMUNICATION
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
        startedAt = System.currentTimeMillis()
        statusView.setText(R.string.call_active)
        startTicker()

        val up = Thread { uplink(rec) }
        up.isDaemon = true
        up.start()
        upThread = up

        val down = Thread { downlink(tr) }
        down.isDaemon = true
        down.start()
        downThread = down

        if (video) startVideo()
    }

    /** Microphone to relay. */
    private fun uplink(rec: AudioRecord) {
        val buf = ByteArray(CHUNK)
        while (active && !ended) {
            var filled = 0
            while (filled < buf.size && active && !ended) {
                val n = try {
                    rec.read(buf, filled, buf.size - filled)
                } catch (e: Exception) {
                    -1
                }
                if (n <= 0) break
                filled += n
            }
            if (filled <= 0) break
            if (muted) continue
            val piece = if (filled == buf.size) buf else buf.copyOf(filled)
            try {
                Api.voicePush(callId, Base64.encodeToString(piece, Base64.NO_WRAP))
            } catch (e: Exception) {
                try {
                    Thread.sleep(120)
                } catch (i: InterruptedException) {
                    break
                }
            }
        }
    }

    /** Relay to speaker. */
    private fun downlink(tr: AudioTrack) {
        var since = 0L
        while (active && !ended) {
            try {
                val res = Api.voicePull(callId, since)
                since = res.optLong("last", since)
                val arr = res.optJSONArray("chunks")
                if (arr == null || arr.length() == 0) {
                    Thread.sleep(70)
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
                        try {
                            tr.write(bytes, 0, bytes.size)
                        } catch (e: Exception) {
                        }
                    }
                }
            } catch (e: InterruptedException) {
                break
            } catch (e: Exception) {
                try {
                    Thread.sleep(250)
                } catch (i: InterruptedException) {
                    break
                }
            }
        }
    }

    private fun startTicker() {
        val t = object : Runnable {
            override fun run() {
                if (!active || ended) return
                val secs = ((System.currentTimeMillis() - startedAt) / 1000L).toInt()
                val mm = secs / 60
                val ss = secs % 60
                val plain = (if (mm < 10) "0" else "") + mm + ":" + (if (ss < 10) "0" else "") + ss
                timerView.text = Presence.faNum(plain)
                ui.postDelayed(this, 1000L)
            }
        }
        ticker = t
        ui.post(t)
    }

    private fun stopAudio() {
        active = false
        stopVideo()
        val t = ticker
        if (t != null) ui.removeCallbacks(t)
        ticker = null
        try {
            upThread?.interrupt()
        } catch (e: Exception) {
        }
        try {
            downThread?.interrupt()
        } catch (e: Exception) {
        }
        upThread = null
        downThread = null
        try {
            recorder?.stop()
        } catch (e: Exception) {
        }
        try {
            recorder?.release()
        } catch (e: Exception) {
        }
        recorder = null
        try {
            track?.stop()
        } catch (e: Exception) {
        }
        try {
            track?.release()
        } catch (e: Exception) {
        }
        track = null
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.isSpeakerphoneOn = false
            am.mode = AudioManager.MODE_NORMAL
        } catch (e: Exception) {
        }
    }

    /* =================================================================
       Video call.

       There is no WebRTC here, so the picture travels the same way the
       sound does: the camera preview (NV21) is rotated, squeezed into a
       small JPEG and pushed to the relay on a lane of its own
       (callId + "#v"), about five frames a second. The other side pulls
       the freshest frame and shows it. The web client speaks the very
       same lane when it falls back to the relay, so a call between the
       app and a browser carries a picture in both directions.
       ================================================================= */

    private fun paintVideoUi() {
        findViewById<View>(R.id.c_video_wrap).visibility = if (video) View.VISIBLE else View.GONE
        findViewById<View>(R.id.c_spacer).visibility = if (video) View.GONE else View.VISIBLE
        findViewById<View>(R.id.c_avatar).visibility = if (video) View.GONE else View.VISIBLE
        findViewById<View>(R.id.c_note).visibility = if (video) View.GONE else View.VISIBLE
        camBtn.visibility = if (video) View.VISIBLE else View.GONE
        camBtn.setText(if (camOn) R.string.call_camera_off else R.string.call_camera)
        camBtn.setTextColor(
            if (camOn) Ui.accent(this) else ContextCompat.getColor(this, R.color.text)
        )
    }

    private fun hasCam(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED

    private fun startVideo() {
        if (!video || vidOn || ended) return
        if (!hasCam()) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), CAM_REQ)
            return
        }
        vidOn = true
        camOn = true
        paintVideoUi()
        openCam()

        val up = Thread { videoUplink() }
        up.isDaemon = true
        up.start()
        vidUpThread = up

        val down = Thread { videoDownlink() }
        down.isDaemon = true
        down.start()
        vidDownThread = down
    }

    private fun stopVideo() {
        vidOn = false
        try { vidUpThread?.interrupt() } catch (e: Exception) { }
        try { vidDownThread?.interrupt() } catch (e: Exception) { }
        vidUpThread = null
        vidDownThread = null
        closeCam()
        lastFrame = null
        val id = callId
        if (id.isNotEmpty()) {
            val t = Thread {
                try { Api.voiceEnd(id + VIDEO_LANE) } catch (e: Exception) { }
            }
            t.isDaemon = true
            t.start()
        }
    }

    private fun pickCam(): android.hardware.Camera? {
        val info = android.hardware.Camera.CameraInfo()
        val n = try { android.hardware.Camera.getNumberOfCameras() } catch (e: Throwable) { 0 }
        val ids = ArrayList<Int>()
        for (i in 0 until n) {
            try {
                android.hardware.Camera.getCameraInfo(i, info)
                val front = info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT
                if (front == wantFront) ids.add(0, i) else ids.add(i)
            } catch (e: Exception) {
                ids.add(i)
            }
        }
        for (id in ids) {
            try {
                val c = android.hardware.Camera.open(id) ?: continue
                currentCamId = id
                camFront = try {
                    android.hardware.Camera.getCameraInfo(id, info)
                    info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT
                } catch (e: Exception) {
                    wantFront
                }
                return c
            } catch (e: Exception) {
            }
        }
        return null
    }

    private fun openCam() {
        if (cam != null || !camOn) return
        val holder = localHolder ?: return
        val c = pickCam()
        if (c == null) {
            Toast.makeText(this, getString(R.string.call_no_camera), Toast.LENGTH_SHORT).show()
            camOn = false
            paintVideoUi()
            return
        }
        try {
            val pr = c.parameters
            val sizes = pr.supportedPreviewSizes
            if (sizes != null && sizes.isNotEmpty()) {
                var best = sizes[0]
                var bestDiff = Int.MAX_VALUE
                for (sz in sizes) {
                    /* the smallest sane frame wins: every frame travels as its own JPEG */
                    val diff = Math.abs(sz.width - 352) + Math.abs(sz.height - 288)
                    if (diff < bestDiff) {
                        bestDiff = diff
                        best = sz
                    }
                }
                pr.setPreviewSize(best.width, best.height)
                camW = best.width
                camH = best.height
                try { c.parameters = pr } catch (e: Exception) { }
            }
            val info = android.hardware.Camera.CameraInfo()
            try { android.hardware.Camera.getCameraInfo(currentCamId, info) } catch (_: Exception) {}
            val rotation = windowManager.defaultDisplay.rotation
            var degrees = 0
            when (rotation) {
                android.view.Surface.ROTATION_0 -> degrees = 0
                android.view.Surface.ROTATION_90 -> degrees = 90
                android.view.Surface.ROTATION_180 -> degrees = 180
                android.view.Surface.ROTATION_270 -> degrees = 270
            }
            val displayDeg = if (info.facing == android.hardware.Camera.CameraInfo.CAMERA_FACING_FRONT) {
                (360 - (info.orientation + degrees) % 360) % 360
            } else {
                (info.orientation - degrees + 360) % 360
            }
            c.setDisplayOrientation(displayDeg)
            findViewById<View>(R.id.c_local).scaleX = 1f
            c.setPreviewDisplay(holder)
            c.setPreviewCallback { data, _ ->
                if (data != null && data.size >= camW * camH) lastFrame = data
            }
            c.startPreview()
            cam = c
        } catch (e: Exception) {
            try { c.release() } catch (e2: Exception) { }
            cam = null
        }
    }

    private fun closeCam() {
        val c = cam ?: return
        cam = null
        try { c.setPreviewCallback(null) } catch (e: Exception) { }
        try { c.stopPreview() } catch (e: Exception) { }
        try { c.release() } catch (e: Exception) { }
    }

    private fun toggleCam() {
        if (!video) return
        camOn = !camOn
        if (camOn) openCam() else closeCam()
        paintVideoUi()
    }

    private fun flipCam() {
        if (!video || !camOn) return
        wantFront = !wantFront
        closeCam()
        openCam()
    }

    /**
     * NV21 rotation instead of a bitmap round trip: at CIF size this is a few
     * hundred thousand byte moves, much cheaper than decode plus matrix plus
     * re-encode, and it keeps the sender upright on both ends.
     */
    private fun rotateNv21(input: ByteArray, w: Int, h: Int, rotation: Int): ByteArray {
        val out = ByteArray(input.size)
        val frame = w * h
        val swap = rotation == 90 || rotation == 270
        val xflip = rotation == 90 || rotation == 180
        val yflip = rotation == 180 || rotation == 270
        val wOut = if (swap) h else w
        val hOut = if (swap) w else h
        for (j in 0 until h) {
            for (i in 0 until w) {
                val yIn = j * w + i
                val uIn = frame + (j shr 1) * w + (i and 1.inv())
                val iS = if (swap) j else i
                val jS = if (swap) i else j
                val iOut = if (xflip) wOut - iS - 1 else iS
                val jOut = if (yflip) hOut - jS - 1 else jS
                val yOut = jOut * wOut + iOut
                val uOut = frame + (jOut shr 1) * wOut + (iOut and 1.inv())
                if (yOut < 0 || yOut >= frame) continue
                if (uOut + 1 >= out.size || uIn + 1 >= input.size) continue
                out[yOut] = input[yIn]
                out[uOut] = input[uIn]
                out[uOut + 1] = input[uIn + 1]
            }
        }
        return out
    }

    private fun videoUplink() {
        while (vidOn && active && !ended) {
            val nv = lastFrame
            if (nv == null || !camOn) {
                try { Thread.sleep(90) } catch (e: InterruptedException) { break }
                continue
            }
            lastFrame = null
            val deg = if (camFront) 270 else 90
            val w = camW
            val h = camH
            val jpg = try {
                val rot = rotateNv21(nv, w, h, deg)
                val bos = java.io.ByteArrayOutputStream()
                android.graphics.YuvImage(rot, android.graphics.ImageFormat.NV21, h, w, null)
                    .compressToJpeg(android.graphics.Rect(0, 0, h, w), JPEG_Q, bos)
                bos.toByteArray()
            } catch (e: Throwable) {
                null
            }
            if (jpg != null && jpg.size in 1 until MAX_FRAME) {
                try {
                    Api.voicePush(callId + VIDEO_LANE, Base64.encodeToString(jpg, Base64.NO_WRAP))
                } catch (e: Exception) {
                }
            }
            try { Thread.sleep(FRAME_MS) } catch (e: InterruptedException) { break }
        }
    }

    private fun videoDownlink() {
        var since = 0L
        while (vidOn && active && !ended) {
            try {
                val res = Api.voicePull(callId + VIDEO_LANE, since)
                since = res.optLong("last", since)
                val arr = res.optJSONArray("chunks")
                if (arr == null || arr.length() == 0) {
                    Thread.sleep(140)
                    continue
                }
                /* only the newest frame matters, anything older is already stale */
                val raw = arr.optString(arr.length() - 1, "")
                if (raw.isNotEmpty()) showFrame(raw)
                Thread.sleep(70)
            } catch (e: InterruptedException) {
                break
            } catch (e: Exception) {
                try { Thread.sleep(250) } catch (i: InterruptedException) { break }
            }
        }
    }

    private fun showFrame(raw: String) {
        val bytes = try { Base64.decode(raw, Base64.NO_WRAP) } catch (e: Exception) { null }
        if (bytes == null || bytes.isEmpty()) return
        val bmp = try {
            android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (e: Throwable) {
            null
        }
        if (bmp == null) return
        ui.post {
            if (!ended) findViewById<android.widget.ImageView>(R.id.c_remote).setImageBitmap(bmp)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == CAM_REQ) {
            if (grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            ) {
                startVideo()
            } else {
                Toast.makeText(this, getString(R.string.call_no_camera), Toast.LENGTH_LONG).show()
                video = false
                paintVideoUi()
            }
            return
        }
        if (requestCode != MIC_REQ) return
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startAudio()
        } else {
            Toast.makeText(this, getString(R.string.call_mic_needed), Toast.LENGTH_LONG).show()
            hangUp()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        Realtime.removeListener(this)
        if (!ended) {
            ended = true
            signal("end")
        }
        stopAudio()
        inCall = false
    }

    override fun onBackPressed() {
        hangUp()
    }

    companion object {
        const val EXTRA_CHAT = "chatId"
        const val EXTRA_NAME = "name"
        const val EXTRA_PEER = "peerId"
        const val EXTRA_INCOMING = "incoming"
        const val EXTRA_CALL_ID = "callId"
        const val EXTRA_VIDEO = "video"

        private const val RATE = 16000
        private const val CHUNK = 3200
        private const val MIC_REQ = 91
        private const val CAM_REQ = 92
        private const val VIDEO_LANE = "#v"
        private const val FRAME_MS = 190L
        private const val JPEG_Q = 42
        private const val MAX_FRAME = 140000

        var inCall = false

        fun newCallId(): String =
            java.lang.Long.toHexString(System.currentTimeMillis()) +
                java.lang.Integer.toHexString((Math.random() * 0xffffff).toInt())

        fun startOutgoing(
            ctx: Context,
            chatId: String,
            name: String,
            peerId: String,
            video: Boolean = false
        ) {
            val i = Intent(ctx, CallActivity::class.java)
            i.putExtra(EXTRA_CHAT, chatId)
            i.putExtra(EXTRA_NAME, name)
            i.putExtra(EXTRA_PEER, peerId)
            i.putExtra(EXTRA_INCOMING, false)
            i.putExtra(EXTRA_VIDEO, video)
            i.putExtra(EXTRA_CALL_ID, newCallId())
            ctx.startActivity(i)
        }

        fun startIncoming(
            ctx: Context,
            chatId: String,
            name: String,
            peerId: String,
            callId: String,
            video: Boolean = false
        ) {
            val i = Intent(ctx, CallActivity::class.java)
            i.putExtra(EXTRA_CHAT, chatId)
            i.putExtra(EXTRA_NAME, name)
            i.putExtra(EXTRA_PEER, peerId)
            i.putExtra(EXTRA_INCOMING, true)
            i.putExtra(EXTRA_VIDEO, video)
            i.putExtra(EXTRA_CALL_ID, callId)
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(i)
        }
    }
}
