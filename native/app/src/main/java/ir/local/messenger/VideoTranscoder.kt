package ir.local.messenger

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

object VideoTranscoder {

    private const val TIMEOUT = 10_000L

    fun transcode(
        src: String,
        out: File,
        startMs: Long,
        endMs: Long,
        targetHeight: Int,
        dropAudio: Boolean,
        onProgress: ((Float) -> Unit)? = null
    ): Boolean {
        var extractor: MediaExtractor? = null
        var decoder: MediaCodec? = null
        var encoder: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var bridge: GlBridge? = null

        try {
            extractor = MediaExtractor()
            extractor.setDataSource(src)

            var vTrack = -1
            var aTrack = -1
            var inFormat: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: continue
                if (vTrack < 0 && mime.startsWith("video/")) { vTrack = i; inFormat = f }
                else if (aTrack < 0 && mime.startsWith("audio/")) aTrack = i
            }
            val vf = inFormat ?: return false
            if (vTrack < 0) return false

            var srcW = vf.getInteger(MediaFormat.KEY_WIDTH)
            var srcH = vf.getInteger(MediaFormat.KEY_HEIGHT)
            val rotation = if (vf.containsKey(MediaFormat.KEY_ROTATION)) vf.getInteger(MediaFormat.KEY_ROTATION) else 0

            var outH = targetHeight
            if (outH <= 0 || outH >= srcH) return false
            var outW = Math.round(srcW.toFloat() * outH / srcH)
            outW -= outW % 2
            outH -= outH % 2
            if (outW < 2 || outH < 2) return false

            val encFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, outW, outH)
            encFormat.setInteger(
                MediaFormat.KEY_COLOR_FORMAT,
                MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface
            )
            encFormat.setInteger(MediaFormat.KEY_BIT_RATE, bitrateFor(outW, outH))
            encFormat.setInteger(MediaFormat.KEY_FRAME_RATE, 30)
            encFormat.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)

            encoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            encoder.configure(encFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val encSurface = encoder.createInputSurface()

            bridge = GlBridge(encSurface)
            bridge.setup()

            decoder = MediaCodec.createDecoderByType(vf.getString(MediaFormat.KEY_MIME) ?: "video/avc")
            decoder.configure(vf, bridge.inputSurface, null, 0)

            muxer = MediaMuxer(out.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            if (rotation != 0) muxer.setOrientationHint(rotation)

            decoder.start()
            encoder.start()

            extractor.selectTrack(vTrack)
            val fromUs = startMs * 1000L
            val toUs = endMs * 1000L
            extractor.seekTo(fromUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

            val ok = pump(
                extractor, decoder, encoder, muxer, bridge,
                fromUs, toUs, outW, outH, onProgress
            )
            if (!ok) return false

            if (!dropAudio && aTrack >= 0) copyAudio(src, aTrack, muxer, fromUs, toUs)

            return true
        } catch (e: Throwable) {
            return false
        } finally {
            try { decoder?.stop() } catch (e: Throwable) { }
            try { decoder?.release() } catch (e: Throwable) { }
            try { encoder?.stop() } catch (e: Throwable) { }
            try { encoder?.release() } catch (e: Throwable) { }
            try { bridge?.release() } catch (e: Throwable) { }
            try { muxer?.stop() } catch (e: Throwable) { }
            try { muxer?.release() } catch (e: Throwable) { }
            try { extractor?.release() } catch (e: Throwable) { }
        }
    }

    private var audioOutTrack = -1
    private var audioInFormat: MediaFormat? = null

    fun bitrateFor(w: Int, h: Int): Int {
        val v = Math.round(w.toFloat() * h * 30f * 0.07f)
        return v.coerceIn(400_000, 6_000_000)
    }

    private fun pump(
        ex: MediaExtractor,
        dec: MediaCodec,
        enc: MediaCodec,
        muxer: MediaMuxer,
        bridge: GlBridge,
        fromUs: Long,
        toUs: Long,
        outW: Int,
        outH: Int,
        onProgress: ((Float) -> Unit)?
    ): Boolean {
        val info = MediaCodec.BufferInfo()
        var videoTrack = -1
        var muxing = false
        var inputDone = false
        var decodeDone = false
        var encodeDone = false
        var base = -1L
        val span = (toUs - fromUs).coerceAtLeast(1L)

        while (!encodeDone) {
            if (!inputDone) {
                val idx = dec.dequeueInputBuffer(TIMEOUT)
                if (idx >= 0) {
                    val buf = dec.getInputBuffer(idx)
                    val time = ex.sampleTime
                    val size = if (buf == null) -1 else ex.readSampleData(buf, 0)
                    if (size <= 0 || time < 0 || time > toUs) {
                        dec.queueInputBuffer(idx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        inputDone = true
                    } else {
                        dec.queueInputBuffer(idx, 0, size, time, ex.sampleFlags)
                        ex.advance()
                    }
                }
            }

            if (!decodeDone) {
                val idx = dec.dequeueOutputBuffer(info, TIMEOUT)
                if (idx >= 0) {
                    val render = info.size > 0 && info.presentationTimeUs >= fromUs &&
                        info.presentationTimeUs <= toUs
                    dec.releaseOutputBuffer(idx, render)
                    if (render) {
                        if (bridge.awaitFrame()) {
                            if (base < 0) base = info.presentationTimeUs
                            bridge.draw(outW, outH)
                            bridge.swap((info.presentationTimeUs - base).coerceAtLeast(0L) * 1000L)
                            onProgress?.invoke(
                                ((info.presentationTimeUs - fromUs).toFloat() / span).coerceIn(0f, 1f)
                            )
                        }
                    }
                    if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
                        decodeDone = true
                        enc.signalEndOfInputStream()
                    }
                }
            }

            val outIdx = enc.dequeueOutputBuffer(info, TIMEOUT)
            if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!muxing) {
                    videoTrack = muxer.addTrack(enc.outputFormat)
                    val af = audioInFormat
                    audioOutTrack = if (af != null) muxer.addTrack(af) else -1
                    muxer.start()
                    muxing = true
                }
            } else if (outIdx >= 0) {
                val buf: ByteBuffer? = enc.getOutputBuffer(outIdx)
                val isConfig = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
                if (buf != null && info.size > 0 && muxing && !isConfig) {
                    buf.position(info.offset)
                    buf.limit(info.offset + info.size)
                    muxer.writeSampleData(videoTrack, buf, info)
                }
                enc.releaseOutputBuffer(outIdx, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) encodeDone = true
            }
        }
        return muxing
    }

    private fun copyAudio(
        src: String,
        track: Int,
        muxer: MediaMuxer,
        fromUs: Long,
        toUs: Long
    ) {
        if (audioOutTrack < 0) return
        val ex = MediaExtractor()
        try {
            ex.setDataSource(src)
            ex.selectTrack(track)
            ex.seekTo(fromUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
            val f = ex.getTrackFormat(track)
            val cap = if (f.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE))
                f.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else 128 * 1024
            val buf = ByteBuffer.allocate(if (cap < 16384) 128 * 1024 else cap)
            val info = MediaCodec.BufferInfo()
            var base = -1L
            while (true) {
                val time = ex.sampleTime
                if (time < 0 || time > toUs) break
                buf.clear()
                val size = ex.readSampleData(buf, 0)
                if (size <= 0) break
                if (base < 0) base = time
                info.offset = 0
                info.size = size
                info.presentationTimeUs = (time - base).coerceAtLeast(0L)
                info.flags = ex.sampleFlags
                muxer.writeSampleData(audioOutTrack, buf, info)
                if (!ex.advance()) break
            }
        } catch (e: Throwable) {
        } finally {
            try { ex.release() } catch (e: Throwable) { }
        }
    }

    fun prepareAudio(src: String): MediaFormat? {
        val ex = MediaExtractor()
        return try {
            ex.setDataSource(src)
            var f: MediaFormat? = null
            for (i in 0 until ex.trackCount) {
                val cur = ex.getTrackFormat(i)
                if ((cur.getString(MediaFormat.KEY_MIME) ?: "").startsWith("audio/")) { f = cur; break }
            }
            f
        } catch (e: Throwable) {
            null
        } finally {
            try { ex.release() } catch (e: Throwable) { }
        }
    }

    fun setAudioSource(src: String?, dropAudio: Boolean) {
        audioOutTrack = -1
        audioInFormat = if (src == null || dropAudio) null else prepareAudio(src)
    }
}
