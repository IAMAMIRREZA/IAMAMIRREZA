package ir.local.messenger

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

object VideoTool {

    class Info(val width: Int, val height: Int, val durationMs: Long, val hasAudio: Boolean)

    fun probe(path: String): Info? {
        val ex = MediaExtractor()
        return try {
            ex.setDataSource(path)
            var w = 0
            var h = 0
            var dur = 0L
            var audio = false
            for (i in 0 until ex.trackCount) {
                val f = ex.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("video/")) {
                    w = f.getInteger(MediaFormat.KEY_WIDTH)
                    h = f.getInteger(MediaFormat.KEY_HEIGHT)
                    val rot = if (f.containsKey(MediaFormat.KEY_ROTATION)) f.getInteger(MediaFormat.KEY_ROTATION) else 0
                    if (rot == 90 || rot == 270) { val t = w; w = h; h = t }
                    if (f.containsKey(MediaFormat.KEY_DURATION)) dur = f.getLong(MediaFormat.KEY_DURATION) / 1000L
                } else if (mime.startsWith("audio/")) {
                    audio = true
                }
            }
            if (w <= 0 || h <= 0) null else Info(w, h, dur, audio)
        } catch (e: Throwable) {
            null
        } finally {
            try { ex.release() } catch (e: Throwable) { }
        }
    }

    fun trim(
        src: String,
        out: File,
        startMs: Long,
        endMs: Long,
        dropAudio: Boolean,
        onProgress: ((Float) -> Unit)? = null
    ): Boolean {
        val ex = MediaExtractor()
        var muxer: MediaMuxer? = null
        try {
            ex.setDataSource(src)
            muxer = MediaMuxer(out.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)

            val map = HashMap<Int, Int>()
            var maxBuf = 256 * 1024
            var rotation = 0
            for (i in 0 until ex.trackCount) {
                val f = ex.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: continue
                val video = mime.startsWith("video/")
                val audio = mime.startsWith("audio/")
                if (!video && !audio) continue
                if (audio && dropAudio) continue
                if (f.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
                    val n = f.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE)
                    if (n > maxBuf) maxBuf = n
                }
                if (video && f.containsKey(MediaFormat.KEY_ROTATION)) {
                    rotation = f.getInteger(MediaFormat.KEY_ROTATION)
                }
                ex.selectTrack(i)
                map[i] = muxer.addTrack(f)
            }
            if (map.isEmpty()) return false
            if (rotation != 0) muxer.setOrientationHint(rotation)
            muxer.start()

            val buf = ByteBuffer.allocate(maxBuf)
            val info = MediaCodec.BufferInfo()
            val fromUs = startMs * 1000L
            val toUs = endMs * 1000L
            val span = (toUs - fromUs).coerceAtLeast(1L)
            ex.seekTo(fromUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            var base = -1L
            while (true) {
                val track = ex.sampleTrackIndex
                if (track < 0) break
                val outTrack = map[track]
                val time = ex.sampleTime
                if (time > toUs) break
                if (outTrack != null && time >= 0) {
                    buf.clear()
                    val size = ex.readSampleData(buf, 0)
                    if (size > 0) {
                        if (base < 0) base = time
                        info.offset = 0
                        info.size = size
                        info.presentationTimeUs = (time - base).coerceAtLeast(0L)
                        info.flags = ex.sampleFlags
                        muxer.writeSampleData(outTrack, buf, info)
                        onProgress?.invoke(((time - fromUs).toFloat() / span).coerceIn(0f, 1f))
                    }
                }
                if (!ex.advance()) break
            }
            return true
        } catch (e: Throwable) {
            return false
        } finally {
            try { muxer?.stop() } catch (e: Throwable) { }
            try { muxer?.release() } catch (e: Throwable) { }
            try { ex.release() } catch (e: Throwable) { }
        }
    }
}
