package ir.local.messenger

import android.graphics.Bitmap
import android.graphics.Color
import java.net.URI
import java.net.URLEncoder
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max

/**
 * Offline QR Model 2, byte mode, versions 1–5, error correction L.
 * Direct port of this project's public/qr-offline-14024.js implementation.
 * One Reed–Solomon block at these versions; all eight masks are scored.
 * Only ASCII payloads are accepted; shareUrl percent-encodes URL components.
 * Four-module white quiet zone, square modules, no logo and no network/WebView.
 */
object Qr14024 {
    const val MAX_URL_BYTES = 106
    enum class Reason { NON_ASCII, TOO_LONG, INVALID_COLOR, INVALID_URL }
    class Failure(val reason: Reason) : IllegalArgumentException(reason.name)

    private val totalWords = intArrayOf(26, 44, 70, 100, 134)
    private val dataWords = intArrayOf(19, 34, 55, 80, 108)
    private val exp = IntArray(512)
    private val log = IntArray(256)

    init {
        var x = 1
        for (i in 0 until 255) {
            exp[i] = x
            log[x] = i
            x = x shl 1
            if ((x and 256) != 0) x = x xor 0x11d
        }
        for (i in 255 until 512) exp[i] = exp[i - 255]
    }

    private fun mul(a: Int, b: Int): Int = if (a == 0 || b == 0) 0 else exp[log[a] + log[b]]

    private fun parity(data: IntArray, count: Int): IntArray {
        var generator = intArrayOf(1)
        for (i in 0 until count) {
            val next = IntArray(generator.size + 1)
            for (j in generator.indices) {
                next[j] = next[j] xor generator[j]
                next[j + 1] = next[j + 1] xor mul(generator[j], exp[i])
            }
            generator = next
        }
        val remainder = IntArray(count)
        for (value in data) {
            val factor = value xor remainder[0]
            for (i in 0 until count - 1) remainder[i] = remainder[i + 1]
            remainder[count - 1] = 0
            for (i in 0 until count) remainder[i] = remainder[i] xor mul(generator[i + 1], factor)
        }
        return remainder
    }

    private fun masked(mask: Int, row: Int, col: Int): Boolean = when (mask) {
        0 -> (row + col) % 2 == 0
        1 -> row % 2 == 0
        2 -> col % 3 == 0
        3 -> (row + col) % 3 == 0
        4 -> (row / 2 + col / 3) % 2 == 0
        5 -> (row * col) % 2 + (row * col) % 3 == 0
        6 -> ((row * col) % 2 + (row * col) % 3) % 2 == 0
        else -> ((row * col) % 3 + (row + col) % 2) % 2 == 0
    }

    private fun format(matrix: Array<IntArray>, mask: Int) {
        val n = matrix.size
        var remainder = (8 or mask) shl 10 // L = binary 01, followed by the 3 mask bits.
        for (i in 14 downTo 10) {
            if (((remainder ushr i) and 1) != 0) remainder = remainder xor (0x537 shl (i - 10))
        }
        val bits = ((((8 or mask) shl 10) or remainder) xor 0x5412)
        for (i in 0 until 15) {
            val value = (bits ushr i) and 1
            when {
                i < 6 -> matrix[i][8] = value
                i < 8 -> matrix[i + 1][8] = value
                else -> matrix[n - 15 + i][8] = value
            }
            when {
                i < 8 -> matrix[8][n - i - 1] = value
                i == 8 -> matrix[8][7] = value
                else -> matrix[8][14 - i] = value
            }
        }
        matrix[n - 8][8] = 1
    }

    private fun penalty(matrix: Array<IntArray>): Int {
        val n = matrix.size
        var score = 0
        var dark = 0
        for (r in 0 until n) for (c in 0 until n) {
            if (matrix[r][c] == 1) dark++
            if (r + 1 < n && c + 1 < n && matrix[r][c] == matrix[r + 1][c] &&
                matrix[r][c] == matrix[r][c + 1] && matrix[r][c] == matrix[r + 1][c + 1]) score += 3
        }
        for (axis in 0..1) for (p in 0 until n) {
            val line = IntArray(n) { q -> if (axis == 1) matrix[q][p] else matrix[p][q] }
            var run = 1
            for (i in 1..n) {
                if (i < n && line[i] == line[i - 1]) run++
                else { if (run >= 5) score += run - 2; run = 1 }
            }
            val text = line.joinToString("")
            for (i in 0..n - 11) {
                val part = text.substring(i, i + 11)
                if (part == "00001011101" || part == "10111010000") score += 40
            }
        }
        return score + floor(abs(dark * 100.0 / (n * n) - 50.0) / 5.0).toInt() * 10
    }

    fun encode(text: String): Array<BooleanArray> {
        if (text.any { it.code !in 0x20..0x7e }) throw Failure(Reason.NON_ASCII)
        if (text.length > MAX_URL_BYTES) throw Failure(Reason.TOO_LONG)
        val index = dataWords.indexOfFirst { text.length * 8 + 12 <= it * 8 }
        if (index < 0) throw Failure(Reason.TOO_LONG)
        val version = index + 1
        val capacity = dataWords[index]
        val bits = ArrayList<Int>(capacity * 8)
        fun add(value: Int, count: Int) {
            for (i in count - 1 downTo 0) bits.add((value ushr i) and 1)
        }
        add(4, 4)
        add(text.length, 8)
        for (char in text) add(char.code, 8)
        repeat(minOf(4, capacity * 8 - bits.size)) { bits.add(0) }
        while (bits.size % 8 != 0) bits.add(0)
        val data = IntArray(capacity)
        val used = bits.size / 8
        for (i in 0 until used) {
            var value = 0
            for (j in 0 until 8) value = (value shl 1) or bits[i * 8 + j]
            data[i] = value
        }
        for (i in used until capacity) data[i] = if ((i - used) % 2 == 0) 0xec else 0x11
        val code = data + parity(data, totalWords[index] - capacity)
        val n = version * 4 + 17
        val base = Array(n) { IntArray(n) { -1 } }
        fun finder(row: Int, col: Int) {
            for (r in -1..7) for (c in -1..7) {
                if (row + r !in 0 until n || col + c !in 0 until n) continue
                val value = (r in 0..6 && (c == 0 || c == 6)) ||
                    (c in 0..6 && (r == 0 || r == 6)) || (r in 2..4 && c in 2..4)
                base[row + r][col + c] = if (value) 1 else 0
            }
        }
        finder(0, 0); finder(n - 7, 0); finder(0, n - 7)
        if (version > 1) {
            val center = n - 7
            for (r in -2..2) for (c in -2..2) base[center + r][center + c] = if (max(abs(r), abs(c)) != 1) 1 else 0
        }
        for (i in 8 until n - 8) {
            if (base[i][6] == -1) base[i][6] = if (i % 2 == 0) 1 else 0
            if (base[6][i] == -1) base[6][i] = if (i % 2 == 0) 1 else 0
        }
        var best: Array<IntArray>? = null
        var bestCost = Int.MAX_VALUE
        for (mask in 0 until 8) {
            val matrix = Array(n) { base[it].copyOf() }
            format(matrix, mask)
            var bit = 0
            var row = n - 1
            var dir = -1
            var col = n - 1
            while (col > 0) {
                if (col == 6) col--
                while (true) {
                    for (c in col downTo col - 1) if (matrix[row][c] == -1) {
                        var value = if (bit < code.size * 8) (code[bit ushr 3] ushr (7 - (bit and 7))) and 1 else 0
                        bit++
                        if (masked(mask, row, c)) value = value xor 1
                        matrix[row][c] = value
                    }
                    row += dir
                    if (row !in 0 until n) { row -= dir; dir = -dir; break }
                }
                col -= 2
            }
            val cost = penalty(matrix)
            if (cost < bestCost) { bestCost = cost; best = matrix }
        }
        val chosen = checkNotNull(best)
        return Array(n) { r -> BooleanArray(n) { c -> chosen[r][c] == 1 } }
    }

    fun isDarkInk(color: Int): Boolean {
        if (Color.alpha(color) != 255) return false
        fun linear(channel: Int): Double {
            val value = channel / 255.0
            return if (value <= 0.04045) value / 12.92 else Math.pow((value + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * linear(Color.red(color)) + 0.7152 * linear(Color.green(color)) +
            0.0722 * linear(Color.blue(color)) <= 0.18
    }

    fun darkAccent(color: Int): Int {
        var ink = color or Color.BLACK
        while (!isDarkInk(ink)) ink = Color.rgb((Color.red(ink) * 0.9).toInt(),
            (Color.green(ink) * 0.9).toInt(), (Color.blue(ink) * 0.9).toInt())
        return ink
    }

    fun bitmap(text: String, requestedSize: Int = 384, color: Int = 0xff17212b.toInt()): Bitmap {
        if (!isDarkInk(color)) throw Failure(Reason.INVALID_COLOR)
        val matrix = encode(text)
        val scale = max(4, requestedSize.coerceIn(128, 1024) / (matrix.size + 8))
        val edge = scale * (matrix.size + 8)
        val pixels = IntArray(edge * edge) { Color.WHITE }
        for (r in matrix.indices) for (c in matrix.indices) if (matrix[r][c]) {
            val left = (c + 4) * scale
            val top = (r + 4) * scale
            for (y in top until top + scale) for (x in left until left + scale) pixels[y * edge + x] = color
        }
        return Bitmap.createBitmap(pixels, edge, edge, Bitmap.Config.ARGB_8888)
    }

    /** Matches the web client's #user= URL convention; payload contains no session token. */
    fun shareUrl(server: String, username: String? = null): String {
        try {
            val uri = URI(server.trim())
            val scheme = uri.scheme?.lowercase(java.util.Locale.ROOT)
            if ((scheme != "http" && scheme != "https") || uri.host.isNullOrBlank() || uri.userInfo != null ||
                uri.query != null || uri.fragment != null ||
                (uri.port != -1 && uri.port !in 1..65535)) throw Failure(Reason.INVALID_URL)
            val path = uri.path.orEmpty().trimEnd('/') + "/"
            val base = URI(scheme, null, uri.host, uri.port, path, null, null).toASCIIString()
            val handle = username.orEmpty().trim().removePrefix("@")
            return if (handle.isBlank()) base else base + "#user=" + URLEncoder.encode(handle, "UTF-8").replace("+", "%20")
        } catch (error: Failure) { throw error }
        catch (_: Exception) { throw Failure(Reason.INVALID_URL) }
    }
}
