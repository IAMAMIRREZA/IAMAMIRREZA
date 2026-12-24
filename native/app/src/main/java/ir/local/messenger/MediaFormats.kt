package ir.local.messenger

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.InputStream

/** Sniffs originals, never guesses JPEG from a decoded animated frame. */
object MediaFormats {
    data class Format(val mime: String, val extension: String)
    private fun header(input: InputStream, size: Int = 64): ByteArray {
        val b = ByteArray(size)
        var off = 0
        while (off < b.size) { val n = input.read(b, off, b.size - off); if (n <= 0) break; off += n }
        return b.copyOf(off)
    }
    fun animationCandidate(context: Context, uri: Uri): Boolean = try {
        val mime = context.contentResolver.getType(uri)?.lowercase().orEmpty()
        val bytes = context.contentResolver.openInputStream(uri)?.use { header(it, 256 * 1024) } ?: ByteArray(0)
        val h = String(bytes, Charsets.ISO_8859_1)
        mime in setOf("image/gif", "image/webp", "image/apng") || h.startsWith("GIF87a") ||
            h.startsWith("GIF89a") || (h.startsWith("RIFF") && h.substring(8.coerceAtMost(h.length)).startsWith("WEBP")) ||
            (h.startsWith("\u0089PNG") && h.contains("acTL"))
    } catch (_: Exception) { false }
    fun detect(file: File, kind: String = "image"): Format? = try {
        val b = file.inputStream().use { header(it) }
        val h = String(b, Charsets.ISO_8859_1)
        when {
            h.startsWith("GIF87a") || h.startsWith("GIF89a") -> Format("image/gif", "gif")
            h.startsWith("\u0089PNG") -> Format("image/png", "png")
            b.size >= 3 && (b[0].toInt() and 255) == 255 && (b[1].toInt() and 255) == 216 && (b[2].toInt() and 255) == 255 -> Format("image/jpeg", "jpg")
            h.startsWith("RIFF") && h.drop(8).startsWith("WEBP") -> Format("image/webp", "webp")
            h.startsWith("RIFF") && h.drop(8).startsWith("WAVE") -> Format("audio/wav", "wav")
            h.drop(4).startsWith("ftyp") -> if (kind in setOf("voice", "audio", "music")) Format("audio/mp4", "m4a") else Format("video/mp4", "mp4")
            h.startsWith("OggS") -> Format("audio/ogg", "ogg")
            h.startsWith("fLaC") -> Format("audio/flac", "flac")
            h.startsWith("#!AMR") -> Format("audio/amr", "amr")
            h.startsWith("ID3") -> Format("audio/mpeg", "mp3")
            b.size >= 2 && (b[0].toInt() and 255) == 255 && (b[1].toInt() and 224) == 224 -> Format("audio/mpeg", "mp3")
            b.size >= 4 && (b[0].toInt() and 255) == 26 && (b[1].toInt() and 255) == 69 && (b[2].toInt() and 255) == 223 && (b[3].toInt() and 255) == 163 -> Format("video/webm", "webm")
            else -> null
        }
    } catch (_: Exception) { null }
}

internal object NativeMediaText {
    fun text(context: Context, english: String, persian: String): String {
        @Suppress("DEPRECATION") val lang = context.resources.configuration.locale?.language
        return if (lang == "fa") persian else english
    }
}
