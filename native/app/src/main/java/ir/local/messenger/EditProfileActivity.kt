package ir.local.messenger

import android.content.Intent
import android.graphics.PorterDuff
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** edit profile screen (full page, telegram style) */
class EditProfileActivity : AppCompatActivity() {

    private lateinit var avatarView: TextView
    private lateinit var nameInput: EditText
    private lateinit var bioInput: EditText
    private lateinit var removeRow: View
    private lateinit var photosBox: LinearLayout
    private lateinit var photosScroll: View
    private lateinit var photoNote: TextView

    /** id to url, newest first; index 0 is the main photo */
    private val photos = ArrayList<Pair<String, String>>()

    private var myId = ""
    private var busy = false

    private val picker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val i = Intent(this, PhotoEditorActivity::class.java)
            i.putExtra(PhotoEditorActivity.EXTRA_URI, uri.toString())
            i.putExtra(PhotoEditorActivity.EXTRA_SQUARE, true)
            photoEditor.launch(i)
        }
    }

    private val photoEditor = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val edited = res.data?.getStringExtra(PhotoEditorActivity.EXTRA_URI)
        if (res.resultCode == RESULT_OK && edited != null) uploadAvatar(Uri.parse(edited))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_edit_profile)

        avatarView = findViewById(R.id.e_avatar)
        nameInput = findViewById(R.id.e_name)
        bioInput = findViewById(R.id.e_bio)
        removeRow = findViewById(R.id.e_remove_photo)
        photosBox = findViewById(R.id.e_photos)
        photosScroll = findViewById(R.id.e_photos_scroll)
        photoNote = findViewById(R.id.e_photo_note)

        findViewById<View>(R.id.e_back).setOnClickListener { finish() }
        findViewById<View>(R.id.e_save).setOnClickListener { save() }
        findViewById<View>(R.id.e_photo).setOnClickListener { picker.launch("image/*") }
        avatarView.setOnClickListener { if (photos.isEmpty()) picker.launch("image/*") else openViewer(0) }
        removeRow.setOnClickListener { confirmRemovePhoto() }

        loadMe()
    }

    private fun initialOf(name: String): String =
        if (name.isNotEmpty()) name.substring(0, 1) else "?"

    private fun paintAvatar(name: String) {
        Ui.avatarPaint(avatarView, myId)
        avatarView.text = initialOf(name)
    }

    private fun loadMe() {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.me() }
                val u = res.optJSONObject("user") ?: return@launch
                myId = u.optString("id")
                val name = u.optString("name", "")
                val bio = u.optString("bio", "")
                val avatar = u.optString("avatar", "")
                nameInput.setText(name)
                bioInput.setText(bio)
                paintAvatar(name)
                Media.avatarInto(avatarView, avatar, initialOf(name))
                photos.clear()
                val arr = u.optJSONArray("photos")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        val ph = arr.optJSONObject(i) ?: continue
                        val url = ph.optString("url", "")
                        if (url.isNotBlank()) photos.add(Pair(ph.optString("id", url), url))
                    }
                } else if (avatar.isNotBlank()) {
                    photos.add(Pair(avatar, avatar))
                }
                paintPhotos()
            } catch (e: Exception) {
                toast(e.message ?: "")
            }
        }
    }

    private fun save() {
        if (busy) return
        val name = nameInput.text.toString().trim()
        if (name.isEmpty()) {
            nameInput.error = getString(R.string.your_name)
            return
        }
        val bio = bioInput.text.toString().trim()
        busy = true
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.profile(name, bio, null) }
                Store.userName = name
                toast(getString(R.string.saved_ok))
                finish()
            } catch (e: Exception) {
                toast(e.message ?: "")
            } finally {
                busy = false
            }
        }
    }

    private fun paintPhotos() {
        photosBox.removeAllViews()
        val dp = resources.displayMetrics.density
        for (idx in photos.indices) {
            val cell = ImageView(this)
            val lp = LinearLayout.LayoutParams((64 * dp).toInt(), (64 * dp).toInt())
            lp.setMargins((4 * dp).toInt(), 0, (4 * dp).toInt(), 0)
            cell.layoutParams = lp
            cell.scaleType = ImageView.ScaleType.CENTER_CROP
            Ui.surface(cell, R.drawable.card_bg)
            cell.contentDescription = getString(R.string.photos_title)
            Media.into(cell, photos[idx].second, 220, true)
            cell.setOnClickListener { photoActions(idx) }
            photosBox.addView(cell)
        }
        val any = photos.isNotEmpty()
        photosScroll.visibility = if (any) View.VISIBLE else View.GONE
        photoNote.text =
            if (any) getString(R.string.photos_count, photos.size.toString())
            else getString(R.string.no_photo_yet)
        removeRow.visibility = if (any) View.VISIBLE else View.GONE
    }

    private fun photoActions(idx: Int) {
        val ph = photos.getOrNull(idx) ?: return
        val labels = if (idx == 0)
            arrayOf(getString(R.string.photo_view), getString(R.string.remove_photo))
        else
            arrayOf(
                getString(R.string.photo_view),
                getString(R.string.photo_set_main),
                getString(R.string.remove_photo)
            )
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(getString(R.string.photo_actions))
            .setItems(labels) { _, which ->
                val label = labels[which]
                when (label) {
                    getString(R.string.photo_view) -> openViewer(idx)
                    getString(R.string.photo_set_main) -> setMain(ph.first)
                    else -> removePhoto(ph.first)
                }
            }
            .show()
    }

    private fun openViewer(idx: Int) {
        if (photos.isEmpty()) return
        val name = nameInput.text.toString()
        val intent = Intent(this, ViewerActivity::class.java)
        intent.putExtra("urls", photos.map { it.second }.toTypedArray())
        intent.putExtra("authors", Array(photos.size) { name })
        intent.putExtra("index", idx)
        startActivity(intent)
    }

    private fun setMain(photoId: String) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.profilePhotoMain(photoId) }
                applyUser(res)
                toast(getString(R.string.photo_main_set))
            } catch (e: Exception) {
                toast(e.message ?: "")
            } finally {
                busy = false
            }
        }
    }

    private fun confirmRemovePhoto() {
        val main = photos.firstOrNull() ?: return
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setMessage(getString(R.string.remove_photo))
            .setPositiveButton(getString(R.string.remove_photo)) { _, _ -> removePhoto(main.first) }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun removePhoto(photoId: String) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { Api.profilePhotoRemove(photoId) }
                applyUser(res)
                toast(getString(R.string.photo_removed))
            } catch (e: Exception) {
                toast(e.message ?: "")
            } finally {
                busy = false
            }
        }
    }

    /** Rebuilds the strip and the big avatar from a {user:...} response. */
    private fun applyUser(res: org.json.JSONObject) {
        val u = res.optJSONObject("user") ?: return
        photos.clear()
        val arr = u.optJSONArray("photos")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val ph = arr.optJSONObject(i) ?: continue
                val url = ph.optString("url", "")
                if (url.isNotBlank()) photos.add(Pair(ph.optString("id", url), url))
            }
        }
        val name = nameInput.text.toString()
        paintAvatar(name)
        Media.avatarInto(avatarView, u.optString("avatar", ""), initialOf(name))
        paintPhotos()
    }

    private fun uploadAvatar(uri: Uri) {
        if (busy) return
        busy = true
        lifecycleScope.launch {
            try {
                val bytes = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { it.readBytes() }
                } ?: throw Exception(getString(R.string.viewer_load_failed))
                val up = withContext(Dispatchers.IO) { Api.upload(bytes, "avatar.jpg", null) }
                val url = up.optString("url", "")
                if (url.isBlank()) throw Exception(getString(R.string.viewer_load_failed))
                val res = withContext(Dispatchers.IO) { Api.profilePhotoAdd(url) }
                applyUser(res)
                toast(getString(R.string.photo_added))
            } catch (e: Exception) {
                toast(e.message ?: "")
            } finally {
                busy = false
            }
        }
    }

    private fun toast(msg: String) {
        if (msg.isNotBlank()) Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }
}
