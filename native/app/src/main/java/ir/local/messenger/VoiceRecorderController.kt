package ir.local.messenger

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import androidx.core.content.ContextCompat
import java.io.File
import java.util.UUID

/** Explicit foreground recorder. No automatic permission request or background capture. */
class VoiceRecorderController(private val context: Context) {
    enum class State { IDLE, RECORDING, PAUSED }
    data class Recording(val file: File, val durationMs: Long, val amplitudes: FloatArray)
    var state = State.IDLE
        private set
    private var recorder: MediaRecorder? = null
    private var file: File? = null
    private var accumulated = 0L
    private var began = 0L
    private val levels = ArrayList<Float>()
    val canPause: Boolean get() = Build.VERSION.SDK_INT >= 24
    val durationMs: Long get() = accumulated + if (state == State.RECORDING) SystemClock.elapsedRealtime() - began else 0L

    /** MIC by default; an explicitly selected input device may be supplied on Android 6+. */
    fun start(device: AudioDeviceInfo? = null): Boolean {
        if (state != State.IDLE || ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return false
        val out = File(context.cacheDir, "voice_" + UUID.randomUUID() + ".m4a")
        file = out
        return try {
            @Suppress("DEPRECATION") val rec = MediaRecorder()
            recorder = rec // own it before any operation can fail
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            if (Build.VERSION.SDK_INT >= 28 && device != null && device.isSource) rec.setPreferredDevice(device)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioEncodingBitRate(64_000)
            rec.setAudioSamplingRate(44_100)
            rec.setOutputFile(out.absolutePath)
            rec.prepare(); rec.start()
            accumulated = 0L; began = SystemClock.elapsedRealtime(); levels.clear(); state = State.RECORDING
            true
        } catch (_: Exception) { cancel(); false }
    }
    fun selectDevice(device:AudioDeviceInfo?):Boolean {
        if(Build.VERSION.SDK_INT<28)return device==null
        return try{recorder?.setPreferredDevice(device)?:true}catch(_:Exception){false}
    }
    fun sampleAmplitude(): Float {
        if (state != State.RECORDING) return 0f
        val value = try { ((recorder?.maxAmplitude ?: 0) / 32767f).coerceIn(0f, 1f) } catch (_: Exception) { 0f }
        if (levels.size < 6000) levels.add(value)
        return value
    }
    fun pause(): Boolean {
        if (!canPause || state != State.RECORDING) return false
        return try {
            recorder?.pause() ?: return false
            accumulated += SystemClock.elapsedRealtime() - began; state = State.PAUSED; true
        } catch (_: Exception) { false }
    }
    fun resume(): Boolean {
        if (!canPause || state != State.PAUSED) return false
        return try { recorder?.resume() ?: return false; began = SystemClock.elapsedRealtime(); state = State.RECORDING; true }
        catch (_: Exception) { false }
    }
    fun stop(): Recording? {
        if (state == State.IDLE) return null
        val duration = durationMs
        val rec = recorder; val out = file
        recorder = null; file = null; state = State.IDLE
        var ok = rec != null
        try { rec?.stop() } catch (_: Exception) { ok = false }
        finally { try { rec?.release() } catch (_: Exception) { } }
        if (!ok || duration < 1000L || out == null || !out.isFile || out.length() < 16L) { out?.delete(); return null }
        return Recording(out, duration, levels.toFloatArray())
    }
    fun cancel() {
        val rec = recorder; recorder = null
        try { rec?.release() } catch (_: Exception) { }
        file?.delete(); file = null; state = State.IDLE; accumulated = 0L; levels.clear()
    }
}
