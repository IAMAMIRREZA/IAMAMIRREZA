package ir.local.messenger

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Handler
import android.os.Looper

/** Owns preparation and cancellation. Only ready players are published to callers. */
class SafeMediaPlayer {
    private val ui = Handler(Looper.getMainLooper())
    private var generation = 0
    private var player: MediaPlayer? = null
    private var lease: AutoCloseable? = null
    private var timeout: Runnable? = null
    val ready: MediaPlayer? get() = player?.takeIf { PreparedPlayers.isPrepared(it) }
    fun cancel() {
        check(Looper.myLooper() == Looper.getMainLooper())
        generation++; cleanup()
    }
    private fun cleanup() {
        timeout?.let { ui.removeCallbacks(it) }; timeout = null
        val old = player; player = null
        if (old != null) AudioHub.release(old)
        try { lease?.close() } catch (_: Exception) { }; lease = null
    }
    fun play(context: Context, raw: String, speech: Boolean = false, chatId: String? = null,
             onReady: (MediaPlayer) -> Unit, onCompletion: () -> Unit,
             onFailure: (Int, Int) -> Unit) {
        check(Looper.myLooper() == Looper.getMainLooper())
        cancel()
        val token = generation
        val app = context.applicationContext
        val account = MediaSettings.scope()
        fun valid() = token == generation && account == MediaSettings.scope()
        fun attempt(number: Int) {
            Media.run {
                if (!valid()) return@run
                if (number > 0) Media.drop(app, raw)
                val local = Media.fileFor(app, raw, chatId)
                val full = if (local == null) MediaHttp.absolute(raw) else null
                val hold = local?.let { MediaCache.pin(it) }
                Media.onMain {
                    if (!valid()) { hold?.close(); return@onMain }
                    if (local == null && full == null) { hold?.close(); onFailure(1, 0); return@onMain }
                    cleanup(); lease = hold
                    val p = MediaPlayer(); player = p
                    PreparedPlayers.preparing(p)
                    fun fail(what: Int, extra: Int) {
                        if (!valid() || player !== p) return
                        cleanup()
                        if (number == 0 && local != null) attempt(1) else onFailure(what, extra)
                    }
                    try {
                        p.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(if (speech) AudioAttributes.CONTENT_TYPE_SPEECH else AudioAttributes.CONTENT_TYPE_MUSIC).build())
                        p.setOnErrorListener { _, what, extra -> fail(what, extra); true }
                        p.setOnCompletionListener { if (valid() && player === p && PreparedPlayers.isPrepared(p)) onCompletion() }
                        p.setOnPreparedListener {
                            if (!valid() || player !== p || !PreparedPlayers.markPrepared(p)) PreparedPlayers.release(p)
                            else {
                                timeout?.let { ui.removeCallbacks(it) }; timeout = null
                                try { onReady(p) } catch (_: Exception) { fail(1, 0) }
                            }
                        }
                        if (local != null) p.setDataSource(local.absolutePath)
                        else p.setDataSource(app, Uri.parse(full!!), MediaHttp.headers(full))
                        p.prepareAsync()
                        timeout = Runnable { fail(MediaPlayer.MEDIA_ERROR_TIMED_OUT, 0) }.also { ui.postDelayed(it, 30_000L) }
                    } catch (_: Exception) { fail(1, 0) }
                }
            }
        }
        attempt(0)
    }
}
