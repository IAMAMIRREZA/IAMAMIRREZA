package ir.local.messenger

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.drawable.GradientDrawable
import android.hardware.Camera
import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class CreateStoryActivity : AppCompatActivity(), SurfaceHolder.Callback {

    private lateinit var surface: SurfaceView
    private lateinit var previewImage: ImageView
    private lateinit var drawCanvas: StoryDrawCanvasView
    private lateinit var previewVideo: VideoView
    private lateinit var captureBar: LinearLayout
    private lateinit var editBar: LinearLayout
    private lateinit var captionInput: EditText
    private lateinit var btnSend: Button
    private lateinit var btnFlip: ImageButton
    private lateinit var btnFlash: ImageButton
    private lateinit var btnBrush: ImageButton
    private lateinit var btnUndo: ImageButton
    private lateinit var paletteBar: LinearLayout
    private lateinit var modePhoto: TextView
    private lateinit var modeVideo: TextView
    private lateinit var shutterInner: View
    private lateinit var btnCloseFriends: TextView

    private var camera: Camera? = null
    private var surfaceHolder: SurfaceHolder? = null
    private var isFront = true
    private var flashMode = 0 // 0 = off, 1 = on, 2 = auto
    private var isVideoMode = false
    private var isCloseFriendsOnly = false

    private var activeBitmap: Bitmap? = null
    private var capturedBytes: ByteArray? = null
    private var capturedKind = "image"
    private var isBusy = false

    private var scaleDetector: ScaleGestureDetector? = null
    private var currentScale = 1.0f
    private var lastTouchX = 0f
    private var lastTouchY = 0f
    private var isDragging = false

    private val galleryPicker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            handlePickedUri(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN)
        setContentView(R.layout.activity_create_story)

        surface = findViewById(R.id.cs_surface)
        previewImage = findViewById(R.id.cs_preview_image)
        drawCanvas = findViewById(R.id.cs_draw_canvas)
        previewVideo = findViewById(R.id.cs_preview_video)
        captureBar = findViewById(R.id.cs_capture_bar)
        editBar = findViewById(R.id.cs_edit_bar)
        captionInput = findViewById(R.id.cs_caption_input)
        btnSend = findViewById(R.id.cs_btn_send)
        btnFlip = findViewById(R.id.cs_btn_flip)
        btnFlash = findViewById(R.id.cs_btn_flash)
        btnBrush = findViewById(R.id.cs_btn_brush)
        btnUndo = findViewById(R.id.cs_btn_undo)
        paletteBar = findViewById(R.id.cs_palette_bar)
        modePhoto = findViewById(R.id.cs_mode_photo)
        modeVideo = findViewById(R.id.cs_mode_video)
        shutterInner = findViewById(R.id.cs_shutter_inner)
        btnCloseFriends = findViewById(R.id.cs_btn_close_friends)

        previewImage.scaleType = ImageView.ScaleType.FIT_CENTER

        btnBrush.setOnClickListener {
            val active = !drawCanvas.isDrawingActive
            drawCanvas.isDrawingActive = active
            btnBrush.setColorFilter(if (active) Ui.accent(this) else Color.WHITE)
            paletteBar.visibility = if (active) View.VISIBLE else View.GONE
            btnUndo.visibility = if (active && drawCanvas.hasStrokes()) View.VISIBLE else View.GONE
        }

        btnUndo.setOnClickListener {
            drawCanvas.undo()
            btnUndo.visibility = if (drawCanvas.hasStrokes()) View.VISIBLE else View.GONE
        }

        fun setupColor(viewId: Int, color: Int) {
            findViewById<View>(viewId).apply {
                val d = resources.displayMetrics.density
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(color)
                    if (color == Color.BLACK) setStroke((1.5f * d).toInt(), Color.WHITE)
                }
                setOnClickListener {
                    drawCanvas.activeColor = color
                    Ui.pop(this)
                }
            }
        }
        setupColor(R.id.cs_color_white, Color.WHITE)
        setupColor(R.id.cs_color_yellow, Color.parseColor("#FFD600"))
        setupColor(R.id.cs_color_pink, Color.parseColor("#FF2D55"))
        setupColor(R.id.cs_color_blue, Color.parseColor("#007AFF"))
        setupColor(R.id.cs_color_green, Color.parseColor("#34C759"))
        setupColor(R.id.cs_color_black, Color.BLACK)

        val isEn = Ui.locale(this).language == "en"
        modePhoto.text = if (isEn) "Photo" else "عکس"
        modeVideo.text = if (isEn) "Video" else "ویدیو"
        btnSend.text = if (isEn) "Send to Story >" else "ارسال استوری >"
        captionInput.hint = if (isEn) "Add a caption…" else "افزودن توضیح (کپشن)…"

        surfaceHolder = surface.holder
        surfaceHolder?.addCallback(this)

        setupGestures()

        findViewById<View>(R.id.cs_btn_back).setOnClickListener {
            if (editBar.visibility == View.VISIBLE) {
                resetToCamera()
            } else {
                finish()
            }
        }

        btnFlash.setOnClickListener {
            cycleFlash()
        }

        findViewById<View>(R.id.cs_btn_gallery).setOnClickListener {
            galleryPicker.launch("image/*")
        }

        btnFlip.setOnClickListener {
            btnFlip.animate().rotationBy(180f).setDuration(260L).start()
            flipCamera()
        }

        modePhoto.setOnClickListener {
            if (isVideoMode) {
                isVideoMode = false
                modePhoto.setTextColor(Color.WHITE)
                modePhoto.setBackgroundResource(R.drawable.pill_accent)
                modeVideo.setTextColor(Color.parseColor("#B3FFFFFF"))
                modeVideo.background = null
                shutterInner.setBackgroundResource(R.drawable.shutter_inner)
            }
        }

        modeVideo.setOnClickListener {
            if (!isVideoMode) {
                isVideoMode = true
                modeVideo.setTextColor(Color.WHITE)
                modeVideo.setBackgroundResource(R.drawable.pill_accent)
                modePhoto.setTextColor(Color.parseColor("#B3FFFFFF"))
                modePhoto.background = null
                val d = resources.displayMetrics.density
                val redCircle = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#FF2D55"))
                }
                shutterInner.background = redCircle
            }
        }

        val shutterBtn = findViewById<FrameLayout>(R.id.cs_btn_shutter)
        shutterBtn.setOnTouchListener { _, ev ->
            when (ev.action) {
                MotionEvent.ACTION_DOWN -> {
                    shutterInner.animate().scaleX(0.82f).scaleY(0.82f).setDuration(120L).start()
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    shutterInner.animate().scaleX(1.0f).scaleY(1.0f).setDuration(140L).start()
                    if (ev.action == MotionEvent.ACTION_UP) {
                        takePhoto()
                    }
                }
            }
            true
        }

        btnCloseFriends.setOnClickListener {
            isCloseFriendsOnly = !isCloseFriendsOnly
            val d = resources.displayMetrics.density
            if (isCloseFriendsOnly) {
                val greenPill = GradientDrawable().apply {
                    cornerRadius = 18f * d
                    setColor(Color.parseColor("#34C759"))
                }
                btnCloseFriends.background = greenPill
                btnCloseFriends.setTextColor(Color.WHITE)
            } else {
                btnCloseFriends.setBackgroundResource(R.drawable.pill_glass_head)
                btnCloseFriends.setTextColor(Color.parseColor("#34C759"))
            }
        }
        btnCloseFriends.setOnLongClickListener {
            CloseFriendsManager.show(this)
            true
        }

        btnSend.setOnClickListener {
            publishStory()
        }

        checkCameraPermission()
    }

    private fun setupGestures() {
        scaleDetector = ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                currentScale *= detector.scaleFactor
                currentScale = currentScale.coerceIn(0.6f, 4.0f)
                previewImage.scaleX = currentScale
                previewImage.scaleY = currentScale
                return true
            }
        })

        previewImage.setOnTouchListener { _, event ->
            if (editBar.visibility != View.VISIBLE || capturedKind == "video") return@setOnTouchListener false
            scaleDetector?.onTouchEvent(event)

            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    lastTouchX = event.rawX
                    lastTouchY = event.rawY
                    isDragging = true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (isDragging && !scaleDetector!!.isInProgress) {
                        val dx = event.rawX - lastTouchX
                        val dy = event.rawY - lastTouchY
                        previewImage.translationX += dx
                        previewImage.translationY += dy
                        lastTouchX = event.rawX
                        lastTouchY = event.rawY
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    isDragging = false
                }
            }
            true
        }
    }

    private fun cycleFlash() {
        flashMode = (flashMode + 1) % 3
        val c = camera ?: return
        try {
            val params = c.parameters
            when (flashMode) {
                0 -> {
                    btnFlash.setImageResource(R.drawable.ic_flash_off)
                    params.flashMode = Camera.Parameters.FLASH_MODE_OFF
                }
                1 -> {
                    btnFlash.setImageResource(R.drawable.ic_flash_on)
                    params.flashMode = Camera.Parameters.FLASH_MODE_ON
                }
                2 -> {
                    btnFlash.setImageResource(R.drawable.ic_flash_on)
                    params.flashMode = Camera.Parameters.FLASH_MODE_AUTO
                }
            }
            c.parameters = params
        } catch (_: Exception) {}
    }

    private fun checkCameraPermission() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), 101)
        }
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        openCamera()
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {}

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        releaseCamera()
    }

    private fun openCamera() {
        releaseCamera()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return
        try {
            val count = Camera.getNumberOfCameras()
            var targetId = 0
            val info = Camera.CameraInfo()
            for (i in 0 until count) {
                Camera.getCameraInfo(i, info)
                if (isFront && info.facing == Camera.CameraInfo.CAMERA_FACING_FRONT) {
                    targetId = i
                    break
                } else if (!isFront && info.facing == Camera.CameraInfo.CAMERA_FACING_BACK) {
                    targetId = i
                    break
                }
            }
            val c = Camera.open(targetId)
            c.setDisplayOrientation(90)
            c.setPreviewDisplay(surfaceHolder)
            c.startPreview()
            camera = c
        } catch (_: Exception) {}
    }

    private fun releaseCamera() {
        try {
            camera?.stopPreview()
            camera?.release()
        } catch (_: Exception) {}
        camera = null
    }

    private fun flipCamera() {
        isFront = !isFront
        openCamera()
    }

    private fun takePhoto() {
        val c = camera ?: return
        try {
            c.takePicture(null, null) { data, _ ->
                processCapturedBytes(data)
            }
        } catch (_: Exception) {}
    }

    private fun processCapturedBytes(raw: ByteArray) {
        lifecycleScope.launch(Dispatchers.Default) {
            try {
                val original = BitmapFactory.decodeByteArray(raw, 0, raw.size)
                val m = Matrix()
                m.postRotate(if (isFront) 270f else 90f)
                if (isFront) m.postScale(-1f, 1f)
                val rotated = Bitmap.createBitmap(original, 0, 0, original.width, original.height, m, true)
                withContext(Dispatchers.Main) {
                    showPreview(rotated)
                }
            } catch (_: Exception) {}
        }
    }

    private fun handlePickedUri(uri: Uri) {
        val mime = contentResolver.getType(uri) ?: ""
        val isVid = mime.startsWith("video/")
        capturedKind = if (isVid) "video" else "image"

        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val rawBytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@launch
                if (rawBytes.isEmpty()) return@launch

                if (isVid) {
                    capturedBytes = rawBytes
                    withContext(Dispatchers.Main) {
                        releaseCamera()
                        surface.visibility = View.GONE
                        previewImage.visibility = View.GONE
                        previewVideo.visibility = View.VISIBLE
                        previewVideo.setVideoURI(uri)
                        previewVideo.setOnPreparedListener { it.isLooping = true; previewVideo.start() }
                        switchToEditBar()
                    }
                } else {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@launch
                    var sample = 1
                    val longest = maxOf(bounds.outWidth, bounds.outHeight)
                    while (longest / (sample * 2) >= 1920) sample *= 2
                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = sample
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                    }
                    var decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts) ?: return@launch

                    val exif = try {
                        android.media.ExifInterface(java.io.ByteArrayInputStream(rawBytes))
                    } catch (_: Throwable) { null }
                    val orient = exif?.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, android.media.ExifInterface.ORIENTATION_NORMAL)
                        ?: android.media.ExifInterface.ORIENTATION_NORMAL
                    val rot = when (orient) {
                        android.media.ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                        android.media.ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                        android.media.ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                        else -> 0f
                    }
                    if (rot != 0f) {
                        val m = Matrix().apply { postRotate(rot) }
                        val rotated = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true)
                        if (rotated !== decoded) {
                            decoded.recycle()
                            decoded = rotated
                        }
                    }

                    withContext(Dispatchers.Main) {
                        showPreview(decoded)
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun showPreview(bmp: Bitmap) {
        releaseCamera()
        activeBitmap = bmp
        capturedKind = "image"
        surface.visibility = View.GONE
        previewVideo.visibility = View.GONE
        previewImage.setImageBitmap(bmp)
        previewImage.visibility = View.VISIBLE
        currentScale = 1.0f
        previewImage.scaleX = 1.0f
        previewImage.scaleY = 1.0f
        previewImage.translationX = 0f
        previewImage.translationY = 0f

        switchToEditBar()
    }

    private fun switchToEditBar() {
        captureBar.visibility = View.GONE
        btnFlip.visibility = View.GONE
        btnFlash.visibility = View.GONE
        editBar.visibility = View.VISIBLE
        if (capturedKind == "image") {
            btnBrush.visibility = View.VISIBLE
            drawCanvas.visibility = View.VISIBLE
        }
    }

    private fun resetToCamera() {
        activeBitmap = null
        capturedBytes = null
        surface.visibility = View.VISIBLE
        previewImage.visibility = View.GONE
        previewVideo.visibility = View.GONE
        drawCanvas.clear()
        drawCanvas.isDrawingActive = false
        drawCanvas.visibility = View.GONE
        btnBrush.visibility = View.GONE
        btnBrush.setColorFilter(Color.WHITE)
        btnUndo.visibility = View.GONE
        paletteBar.visibility = View.GONE
        try { previewVideo.stopPlayback() } catch (_: Exception) {}
        captureBar.visibility = View.VISIBLE
        btnFlip.visibility = View.VISIBLE
        btnFlash.visibility = View.VISIBLE
        editBar.visibility = View.GONE
        captionInput.text.clear()
        openCamera()
    }

    private fun publishStory() {
        if (isBusy) return
        isBusy = true
        btnSend.isEnabled = false
        val isEn = Ui.locale(this).language == "en"
        btnSend.text = if (isEn) "Posting…" else "در حال ارسال…"

        lifecycleScope.launch(Dispatchers.Default) {
            try {
                val finalBytes: ByteArray = if (capturedKind == "video") {
                    capturedBytes ?: throw Exception("No video bytes")
                } else {
                    val bmp = activeBitmap ?: throw Exception("No image")
                    val vw = if (previewImage.width > 0) previewImage.width else 1080
                    val vh = if (previewImage.height > 0) previewImage.height else 1920

                    val targetW = 1080
                    val targetH = 1920
                    val outBmp = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                    val canvas = Canvas(outBmp)
                    canvas.drawColor(Color.BLACK)

                    val bw = bmp.width.toFloat()
                    val bh = bmp.height.toFloat()
                    val baseScale = maxOf(targetW / bw, targetH / bh) * currentScale
                    val m = Matrix().apply {
                        postScale(baseScale, baseScale)
                        val dx = (targetW - bw * baseScale) / 2f + (previewImage.translationX * (targetW.toFloat() / vw))
                        val dy = (targetH - bh * baseScale) / 2f + (previewImage.translationY * (targetH.toFloat() / vh))
                        postTranslate(dx, dy)
                    }
                    canvas.drawBitmap(bmp, m, null)

                    if (drawCanvas.hasStrokes() && drawCanvas.width > 0 && drawCanvas.height > 0) {
                        val sx = targetW.toFloat() / drawCanvas.width
                        val sy = targetH.toFloat() / drawCanvas.height
                        drawCanvas.renderTo(canvas, sx, sy)
                    }

                    val bos = java.io.ByteArrayOutputStream()
                    outBmp.compress(Bitmap.CompressFormat.JPEG, 78, bos)
                    val b = bos.toByteArray()
                    outBmp.recycle()
                    b
                }

                val fileName = if (capturedKind == "video") "story.mp4" else "story.jpg"
                val up = Api.upload(finalBytes, fileName) { pct ->
                    lifecycleScope.launch(Dispatchers.Main) {
                        btnSend.text = if (isEn) "Uploading ($pct%)" else "در حال ارسال (${Presence.faNum(pct.toString())}٪)"
                    }
                }
                val url = up.optString("url")
                if (url.isNotBlank()) {
                    val mediaObj = JSONObject().apply {
                        put("url", url)
                        put("kind", capturedKind)
                        put("size", finalBytes.size)
                        if (isCloseFriendsOnly) put("privacy", "close_friends")
                    }
                    Api.postStory(mediaObj, captionInput.text.toString().trim(), if (capturedKind == "video") 15 else 5)
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@CreateStoryActivity, if (isEn) "Story published!" else "استوری با موفقیت ارسال شد!", Toast.LENGTH_SHORT).show()
                        finish()
                    }
                } else {
                    throw Exception("Upload failed")
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    Toast.makeText(this@CreateStoryActivity, e.message ?: "Failed", Toast.LENGTH_SHORT).show()
                    isBusy = false
                    btnSend.isEnabled = true
                    btnSend.text = if (isEn) "Send to Story >" else "ارسال استوری >"
                }
            }
        }
    }
}
