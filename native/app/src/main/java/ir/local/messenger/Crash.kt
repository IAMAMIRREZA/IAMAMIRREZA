package ir.local.messenger

import android.content.Context
import java.io.File

object Crash {
    private const val NAME = "crash-last.txt"
    private const val CAP = 48 * 1024

    @Volatile private var installed = false
    @Volatile private var ctxRef: Context? = null

    fun install(ctx: Context) {
        ctxRef = ctx.applicationContext
        if (installed) return
        installed = true
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        try {
            Thread.setDefaultUncaughtExceptionHandler { t, e ->
                try { save("FATAL", t.name, e) } catch (x: Throwable) { }
                try { prev?.uncaughtException(t, e) } catch (x: Throwable) { }
            }
        } catch (e: Throwable) { }
    }

    inline fun guard(tag: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Throwable) {
            note(tag, e)
        }
    }

    fun note(tag: String, e: Throwable) {
        try { save("WARN", tag, e) } catch (x: Throwable) { }
    }

    fun file(ctx: Context): File = File(ctx.filesDir, NAME)

    fun read(ctx: Context): String {
        return try {
            val f = file(ctx)
            if (!f.exists()) "" else f.readText()
        } catch (e: Throwable) { "" }
    }

    fun has(ctx: Context): Boolean {
        return try { file(ctx).length() > 0L } catch (e: Throwable) { false }
    }

    fun clear(ctx: Context) {
        try { file(ctx).delete() } catch (e: Throwable) { }
    }

    private fun save(kind: String, tag: String, e: Throwable) {
        val ctx = ctxRef ?: return
        val sw = java.io.StringWriter()
        val pw = java.io.PrintWriter(sw)
        e.printStackTrace(pw)
        pw.flush()
        val head = StringBuilder()
        head.appendLine("---- " + kind + " " + tag + " ----")
        head.appendLine("time  : " + stamp())
        head.appendLine("app   : " + ver(ctx))
        head.appendLine(
            "device: " + android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL +
                " / API " + android.os.Build.VERSION.SDK_INT
        )
        head.appendLine(sw.toString())
        val f = file(ctx)
        val old = try { if (f.exists()) f.readText() else "" } catch (x: Throwable) { "" }
        var out = head.toString() + old
        if (out.length > CAP) out = out.substring(0, CAP)
        try { f.writeText(out) } catch (x: Throwable) { }
    }

    private fun stamp(): String {
        return try {
            java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.US)
                .format(java.util.Date())
        } catch (e: Throwable) { "?" }
    }

    private fun ver(ctx: Context): String {
        return try {
            val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
            (pi.versionName ?: "?")
        } catch (e: Throwable) { "?" }
    }
}
