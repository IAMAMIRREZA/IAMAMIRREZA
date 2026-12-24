package ir.local.messenger

import android.media.MediaPlayer
import android.os.Build
import java.util.WeakHashMap

/** No platform query can discover preparation safely. Only onPrepared may mark READY. */
object PreparedPlayers {
    private enum class State { PREPARING, READY, CLOSED }
    private val states = WeakHashMap<MediaPlayer, State>()

    @Synchronized fun preparing(player: MediaPlayer) { states[player] = State.PREPARING }
    @Synchronized fun markPrepared(player: MediaPlayer): Boolean {
        if (states[player] == State.CLOSED) return false
        states[player] = State.READY
        return true
    }
    @Synchronized fun isPrepared(player: MediaPlayer?): Boolean =
        player != null && states[player] == State.READY

    fun isPlaying(player: MediaPlayer?): Boolean =
        if (!isPrepared(player)) false else try { player!!.isPlaying } catch (_: Exception) { false }
    fun duration(player: MediaPlayer?): Int =
        if (!isPrepared(player)) 0 else try { player!!.duration.coerceAtLeast(0) } catch (_: Exception) { 0 }
    fun position(player: MediaPlayer?): Int =
        if (!isPrepared(player)) 0 else try { player!!.currentPosition.coerceAtLeast(0) } catch (_: Exception) { 0 }
    fun start(player: MediaPlayer?): Boolean = control(player) { it.start() }
    fun pause(player: MediaPlayer?): Boolean = control(player) { it.pause() }
    fun seek(player: MediaPlayer?, ms: Int): Boolean {
        if (!isPrepared(player)) return false
        val duration = duration(player)
        return control(player) { it.seekTo(ms.coerceIn(0, duration.coerceAtLeast(0))) }
    }
    fun speed(player: MediaPlayer?, value: Float): Boolean {
        if (Build.VERSION.SDK_INT < 23 || !isPrepared(player) || !value.isFinite()) return false
        val wasPlaying = isPlaying(player)
        return control(player) {
            it.playbackParams = it.playbackParams.setSpeed(value.coerceIn(0.25f, 10f)).setPitch(1f)
            // Setting nonzero PlaybackParams may implicitly start a paused/prepared player.
            if (!wasPlaying) it.pause()
        }
    }
    private inline fun control(player: MediaPlayer?, action: (MediaPlayer) -> Unit): Boolean {
        if (!isPrepared(player)) return false
        return try { action(player!!); true } catch (_: Exception) { false }
    }
    @Synchronized fun invalidate(player: MediaPlayer?) { if (player != null) states[player] = State.CLOSED }

    fun release(player: MediaPlayer?) {
        if (player == null) return
        synchronized(this) {
            if (states[player] == State.CLOSED) return
            states[player] = State.CLOSED
        }
        // release is valid during preparation; stop/reset are not needed and can emit -38.
        try { player.setOnPreparedListener(null) } catch (_: Exception) { }
        try { player.setOnCompletionListener(null) } catch (_: Exception) { }
        try { player.setOnErrorListener(null) } catch (_: Exception) { }
        try { player.release() } catch (_: Exception) { }
    }
}
