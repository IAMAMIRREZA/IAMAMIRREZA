package ir.local.messenger

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.util.UUID

object MediaExports {
    data class Saved(val uri: Uri, val inGallery: Boolean)
    /** Worker-thread, streaming original bytes, with pending-row rollback on every failure. */
    fun saveOriginal(context: Context, source: File, kind: String): Saved? {
        val format = MediaFormats.detect(source, kind) ?: return null
        if (!source.isFile || source.length() <= 0) return null
        val folder = when {
            format.mime.startsWith("video/") -> Environment.DIRECTORY_MOVIES
            format.mime.startsWith("audio/") -> Environment.DIRECTORY_MUSIC
            else -> Environment.DIRECTORY_PICTURES
        }
        val name = "messenger_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().take(8) + "." + format.extension
        if (Build.VERSION.SDK_INT < 29) {
            // No broad storage permission. These copies remain app-specific on older Android.
            val parent = context.getExternalFilesDir(folder) ?: return null
            val out = File(File(parent, "Messenger").apply { mkdirs() }, name)
            return try { source.inputStream().use { i -> out.outputStream().use { o -> i.copyTo(o, 64 * 1024) } }; Saved(Uri.fromFile(out), false) }
            catch (_: Exception) { out.delete(); null }
        }
        val collection = when {
            format.mime.startsWith("video/") -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            format.mime.startsWith("audio/") -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        }
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, format.mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/Messenger")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        var uri: Uri? = null
        return try {
            val inserted = context.contentResolver.insert(collection, values) ?: return null
            uri = inserted
            val output = context.contentResolver.openOutputStream(inserted) ?: throw java.io.IOException("Cannot open destination")
            output.use { o -> source.inputStream().use { i -> i.copyTo(o, 64 * 1024) }; o.flush() }
            if (context.contentResolver.update(inserted, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null) <= 0)
                throw java.io.IOException("Cannot publish media")
            Saved(inserted, true)
        } catch (_: Exception) {
            uri?.let { try { context.contentResolver.delete(it, null, null) } catch (_: Exception) { } }
            null
        }
    }
}
