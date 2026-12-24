package ir.local.messenger

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import android.widget.Toast
import java.io.File
import java.util.UUID

/** External players receive only a narrowly scoped private copy, never an authenticated URL. */
object ExternalMedia {
    fun open(activity: Activity, url: String, kind: String,
             secret: Boolean, once: Boolean, ttlSeconds: Int) {
        if (secret || once || ttlSeconds > 0) {
            Toast.makeText(activity, R.string.secret_no_save, Toast.LENGTH_SHORT).show(); return
        }
        val app = activity.applicationContext
        val scope = MediaSettings.scope()
        Media.run {
            var shared: File? = null
            var mime = "application/octet-stream"
            try {
                val cached = Media.fileFor(app, url) ?: throw java.io.IOException()
                val lease = MediaCache.pin(cached)
                try {
                    val format = MediaFormats.detect(cached, kind) ?: throw java.io.IOException()
                    mime = format.mime
                    val dir = File(app.cacheDir, "external-media").apply { mkdirs() }
                    dir.listFiles()?.filter { it.isFile && System.currentTimeMillis() - it.lastModified() > 86_400_000L }?.forEach { it.delete() }
                    val copy = File(dir, UUID.randomUUID().toString() + "." + format.extension)
                    try { cached.inputStream().use { i -> copy.outputStream().use { o -> i.copyTo(o, 64 * 1024) } }; shared = copy }
                    catch (e: Exception) { copy.delete(); throw e }
                } finally { lease.close() }
            } catch (_: Exception) { }
            Media.onMain {
                if (activity.isFinishing || activity.isDestroyed || scope != MediaSettings.scope()) { shared?.delete(); return@onMain }
                val file = shared
                if (file == null) { Toast.makeText(activity, R.string.viewer_load_failed, Toast.LENGTH_SHORT).show(); return@onMain }
                try {
                    val uri = FileProvider.getUriForFile(activity, activity.packageName + ".media-files", file)
                    val open = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    open.clipData = ClipData.newRawUri("Media", uri)
                    val chooser = Intent.createChooser(open, NativeMediaText.text(activity, "Open with", "باز کردن با"))
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    chooser.clipData = open.clipData
                    activity.startActivity(chooser)
                } catch (_: Exception) {
                    file.delete()
                    Toast.makeText(activity, R.string.viewer_save_failed, Toast.LENGTH_SHORT).show()
                }
            }
        }
    }
}
