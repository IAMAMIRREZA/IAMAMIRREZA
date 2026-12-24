package ir.local.messenger

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.text.InputType
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ImageView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileOutputStream
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Lightweight photo editor: crop with a draggable frame, rotate, mirror.
 * Pure framework code so it also runs on old, low RAM phones.
 */
class PhotoEditorActivity : AppCompatActivity() {

    private lateinit var stage: FrameLayout
    private lateinit var imageView: ImageView
    private lateinit var ratioLabel: TextView
    private var overlay: CropOverlay? = null

    private var source: Bitmap? = null
    private var working: Bitmap? = null
    private var rotation = 0
    private var mirrored = false
    private var ratioIndex = 0
    private var ratios = floatArrayOf(0f, 1f, 0.8f, 1.7777778f)

    // ---- pen and text layers (parity with the web editor) ----
    private class Stroke(val color: Int, val sizeDp: Float, val mode: Int) {
        val pts = ArrayList<PointF>()
    }

    private class TextItem(var text: String, val color: Int, var sizeSp: Float, val outline: Boolean) {
        var x = 0f
        var y = 0f
    }

    private val strokes = ArrayList<Stroke>()
    private val texts = ArrayList<TextItem>()
    private var paintLayer: PaintLayer? = null
    private var tool = TOOL_CROP
    private var penColor = 0xFFFF3B30.toInt()
    private var penSizeDp = 6f
    private var penMode = 0
    private lateinit var palette: LinearLayout
    private lateinit var tabCrop: View
    private lateinit var tabDraw: View
    private lateinit var tabText: View
    private var tabFilter: View? = null
    private var tabAdjust: View? = null
    private var filtersScroll: View? = null
    private var filtersBox: LinearLayout? = null
    private var adjustBox: View? = null

    private var selectedFilter = 0
    private var brightnessVal = 0f
    private var contrastVal = 1f
    private var saturationVal = 1f

    private val filterNames = arrayOf(
        "Normal", "Warm", "Cool", "Vivid", "B&W", "Sepia", "Vintage", "Neon", "Dramatic"
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_photo_editor)

        stage = findViewById(R.id.pe_stage)
        imageView = findViewById(R.id.pe_image)
        ratioLabel = findViewById(R.id.pe_ratio)

        val raw = intent.getStringExtra(EXTRA_URI)
        if (raw == null) { finish(); return }
        val square = intent.getBooleanExtra(EXTRA_SQUARE, false)
        if (square) ratioIndex = 1

        // Never flatten an animated original through BitmapFactory + JPEG export.
        if (MediaFormats.animationCandidate(this, Uri.parse(raw))) {
            Toast.makeText(this, NativeMediaText.text(this,
                "Animated media is kept unchanged. Add a caption in the send preview instead.",
                "رسانه متحرک بدون تغییر می‌ماند. توضیح را در پیش‌نمایش ارسال اضافه کنید."), Toast.LENGTH_LONG).show()
            setResult(RESULT_CANCELED)
            finish()
            return
        }
        source = decode(Uri.parse(raw))
        if (source == null) {
            Toast.makeText(this, getString(R.string.editor_failed), Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val ov = CropOverlay(this)
        overlay = ov
        stage.addView(ov, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        val pl = PaintLayer(this)
        paintLayer = pl
        stage.addView(pl, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        palette = findViewById(R.id.pe_palette)
        tabCrop = findViewById(R.id.pe_tab_crop)
        tabDraw = findViewById(R.id.pe_tab_draw)
        tabText = findViewById(R.id.pe_tab_text)
        tabFilter = findViewById(R.id.pe_tab_filter)
        tabAdjust = findViewById(R.id.pe_tab_adjust)

        filtersScroll = findViewById(R.id.pe_filters_scroll)
        filtersBox = findViewById(R.id.pe_filters_box)
        adjustBox = findViewById(R.id.pe_adjust_box)

        tabCrop.setOnClickListener { setTool(TOOL_CROP) }
        tabDraw.setOnClickListener { setTool(TOOL_DRAW) }
        tabText.setOnClickListener { setTool(TOOL_TEXT) }
        tabFilter?.setOnClickListener { setTool(TOOL_FILTER) }
        tabAdjust?.setOnClickListener { setTool(TOOL_ADJUST) }

        setupFilters()
        setupAdjustments()
        setTool(TOOL_CROP)

        findViewById<View>(R.id.pe_cancel).setOnClickListener { finish() }
        findViewById<View>(R.id.pe_done).setOnClickListener { apply() }
        findViewById<View>(R.id.pe_undo)?.setOnClickListener { undo() }
        findViewById<View>(R.id.pe_redo)?.setOnClickListener { redo() }
        findViewById<View>(R.id.pe_rotate).setOnClickListener {
            dropLayers(); rotation = (rotation + 90) % 360; rebuild()
        }
        findViewById<View>(R.id.pe_flip).setOnClickListener {
            dropLayers(); mirrored = !mirrored; rebuild()
        }
        findViewById<View>(R.id.pe_reset).setOnClickListener {
            dropLayers()
            rotation = 0; mirrored = false; ratioIndex = 0
            selectedFilter = 0; brightnessVal = 0f; contrastVal = 1f; saturationVal = 1f
            setupFilters()
            updateColorFilter()
            rebuild()
        }
        findViewById<View>(R.id.pe_ratio_btn).setOnClickListener {
            ratioIndex = (ratioIndex + 1) % ratios.size
            paintRatioLabel()
            overlay?.setRatio(ratios[ratioIndex])
        }

        rebuild()
    }

    private val undoneStrokes = ArrayList<Stroke>()
    private val undoneTexts = ArrayList<TextItem>()

    private fun undo() {
        if (texts.isNotEmpty()) {
            undoneTexts.add(texts.removeAt(texts.size - 1))
            paintLayer?.invalidate()
            return
        }
        if (strokes.isNotEmpty()) {
            undoneStrokes.add(strokes.removeAt(strokes.size - 1))
            paintLayer?.invalidate()
            return
        }
        Toast.makeText(this, NativeMediaText.text(this, "Nothing to undo", "موردی برای واگرد نیست"), Toast.LENGTH_SHORT).show()
    }

    private fun redo() {
        if (undoneStrokes.isNotEmpty()) {
            strokes.add(undoneStrokes.removeAt(undoneStrokes.size - 1))
            paintLayer?.invalidate()
            return
        }
        if (undoneTexts.isNotEmpty()) {
            texts.add(undoneTexts.removeAt(undoneTexts.size - 1))
            paintLayer?.invalidate()
            return
        }
        Toast.makeText(this, NativeMediaText.text(this, "Nothing to redo", "موردی برای بازانجام نیست"), Toast.LENGTH_SHORT).show()
    }

    private fun buildColorMatrix(): android.graphics.ColorMatrix {
        val cm = android.graphics.ColorMatrix()
        when (selectedFilter) {
            1 -> cm.set(floatArrayOf(
                1.15f, 0f, 0f, 0f, 15f,
                0f, 1.05f, 0f, 0f, 5f,
                0f, 0f, 0.85f, 0f, -10f,
                0f, 0f, 0f, 1f, 0f
            ))
            2 -> cm.set(floatArrayOf(
                0.85f, 0f, 0f, 0f, -5f,
                0f, 1.05f, 0f, 0f, 5f,
                0f, 0f, 1.25f, 0f, 20f,
                0f, 0f, 0f, 1f, 0f
            ))
            3 -> {
                val vCm = android.graphics.ColorMatrix().apply { setSaturation(1.4f) }
                val cScale = 1.15f
                val cOffset = -128f * (cScale - 1f)
                val cMatrix = android.graphics.ColorMatrix(floatArrayOf(
                    cScale, 0f, 0f, 0f, cOffset,
                    0f, cScale, 0f, 0f, cOffset,
                    0f, 0f, cScale, 0f, cOffset,
                    0f, 0f, 0f, 1f, 0f
                ))
                cm.postConcat(vCm)
                cm.postConcat(cMatrix)
            }
            4 -> cm.setSaturation(0f)
            5 -> cm.set(floatArrayOf(
                0.393f, 0.769f, 0.189f, 0f, 0f,
                0.349f, 0.686f, 0.168f, 0f, 0f,
                0.272f, 0.534f, 0.131f, 0f, 0f,
                0f, 0f, 0f, 1f, 0f
            ))
            6 -> cm.set(floatArrayOf(
                0.9f, 0f, 0f, 0f, 20f,
                0f, 0.85f, 0f, 0f, 10f,
                0f, 0f, 0.75f, 0f, 30f,
                0f, 0f, 0f, 1f, 0f
            ))
            7 -> cm.set(floatArrayOf(
                1.3f, 0f, 0f, 0f, 20f,
                0f, 0.9f, 0f, 0f, -15f,
                0f, 0f, 1.4f, 0f, 35f,
                0f, 0f, 0f, 1f, 0f
            ))
            8 -> cm.set(floatArrayOf(
                1.35f, 0f, 0f, 0f, -30f,
                0f, 1.35f, 0f, 0f, -30f,
                0f, 0f, 1.35f, 0f, -30f,
                0f, 0f, 0f, 1f, 0f
            ))
        }

        if (saturationVal != 1f) {
            val satCm = android.graphics.ColorMatrix().apply { setSaturation(saturationVal) }
            cm.postConcat(satCm)
        }
        if (contrastVal != 1f || brightnessVal != 0f) {
            val scale = contrastVal
            val translate = (-128f * (scale - 1f)) + brightnessVal
            val adjCm = android.graphics.ColorMatrix(floatArrayOf(
                scale, 0f, 0f, 0f, translate,
                0f, scale, 0f, 0f, translate,
                0f, 0f, scale, 0f, translate,
                0f, 0f, 0f, 1f, 0f
            ))
            cm.postConcat(adjCm)
        }
        return cm
    }

    private fun updateColorFilter() {
        val cm = buildColorMatrix()
        imageView.colorFilter = android.graphics.ColorMatrixColorFilter(cm)
    }

    private fun setupFilters() {
        val box = filtersBox ?: return
        box.removeAllViews()
        val d = resources.displayMetrics.density
        fun px(v: Float) = (v * d).toInt()

        for (i in filterNames.indices) {
            val btn = TextView(this).apply {
                text = filterNames[i]
                textSize = 13f
                setTextColor(Color.WHITE)
                setPadding(px(14f), px(8f), px(14f), px(8f))
                background = android.graphics.drawable.GradientDrawable().apply {
                    cornerRadius = 16f * d
                    setColor(if (i == selectedFilter) Ui.accent(this@PhotoEditorActivity) else 0x33FFFFFF)
                }
                val lp = LinearLayout.LayoutParams(-2, -2).apply {
                    marginEnd = px(8f)
                }
                layoutParams = lp
                isClickable = true
                setOnClickListener {
                    selectedFilter = i
                    setupFilters()
                    updateColorFilter()
                }
            }
            box.addView(btn)
        }
    }

    private fun setupAdjustments() {
        findViewById<android.widget.SeekBar>(R.id.pe_seek_brightness)?.apply {
            progress = 50
            setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: android.widget.SeekBar?, p: Int, fromUser: Boolean) {
                    brightnessVal = (p - 50) * 1.5f // -75 to +75
                    updateColorFilter()
                }
                override fun onStartTrackingTouch(sb: android.widget.SeekBar?) {}
                override fun onStopTrackingTouch(sb: android.widget.SeekBar?) {}
            })
        }

        findViewById<android.widget.SeekBar>(R.id.pe_seek_contrast)?.apply {
            progress = 50
            setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: android.widget.SeekBar?, p: Int, fromUser: Boolean) {
                    contrastVal = 0.5f + (p / 100f) * 1.2f // 0.5 to 1.7
                    updateColorFilter()
                }
                override fun onStartTrackingTouch(sb: android.widget.SeekBar?) {}
                override fun onStopTrackingTouch(sb: android.widget.SeekBar?) {}
            })
        }

        findViewById<android.widget.SeekBar>(R.id.pe_seek_saturation)?.apply {
            progress = 50
            setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: android.widget.SeekBar?, p: Int, fromUser: Boolean) {
                    saturationVal = (p / 50f) // 0 to 2.0
                    updateColorFilter()
                }
                override fun onStartTrackingTouch(sb: android.widget.SeekBar?) {}
                override fun onStopTrackingTouch(sb: android.widget.SeekBar?) {}
            })
        }
    }

    /** Turning the photo would leave every stroke in the wrong place. */
    private fun dropLayers() {
        if (strokes.isEmpty() && texts.isEmpty()) return
        strokes.clear()
        texts.clear()
        paintLayer?.invalidate()
        Toast.makeText(this, getString(R.string.editor_layers_cleared), Toast.LENGTH_SHORT).show()
    }

    private fun paintTab(iconId: Int, labelId: Int, active: Boolean, on: Int, off: Int) {
        val c = if (active) on else off
        findViewById<android.widget.ImageView>(iconId).setColorFilter(c)
        val lb = findViewById<TextView>(labelId)
        lb.setTextColor(c)
        lb.alpha = if (active) 1f else 0.75f
    }

    private fun setTool(t: Int) {
        tool = t
        val on = Ui.accent(this)
        val off = ContextCompat.getColor(this, R.color.white)
        paintTab(R.id.pe_tab_crop_ic, R.id.pe_tab_crop_tx, t == TOOL_CROP, on, off)
        paintTab(R.id.pe_tab_draw_ic, R.id.pe_tab_draw_tx, t == TOOL_DRAW, on, off)
        paintTab(R.id.pe_tab_text_ic, R.id.pe_tab_text_tx, t == TOOL_TEXT, on, off)
        findViewById<android.widget.ImageView>(R.id.pe_tab_filter_ic)?.setColorFilter(if (t == TOOL_FILTER) on else off)
        findViewById<TextView>(R.id.pe_tab_filter_tx)?.apply {
            setTextColor(if (t == TOOL_FILTER) on else off)
            alpha = if (t == TOOL_FILTER) 1f else 0.75f
        }
        findViewById<android.widget.ImageView>(R.id.pe_tab_adjust_ic)?.setColorFilter(if (t == TOOL_ADJUST) on else off)
        findViewById<TextView>(R.id.pe_tab_adjust_tx)?.apply {
            setTextColor(if (t == TOOL_ADJUST) on else off)
            alpha = if (t == TOOL_ADJUST) 1f else 0.75f
        }

        overlay?.visibility = if (t == TOOL_CROP) View.VISIBLE else View.GONE
        palette.visibility = if (t == TOOL_DRAW || t == TOOL_TEXT) View.VISIBLE else View.GONE
        filtersScroll?.visibility = if (t == TOOL_FILTER) View.VISIBLE else View.GONE
        adjustBox?.visibility = if (t == TOOL_ADJUST) View.VISIBLE else View.GONE

        if (t == TOOL_DRAW || t == TOOL_TEXT) buildPalette()
        paintLayer?.invalidate()
    }

    private fun dp(v: Float): Int = (v * resources.displayMetrics.density).toInt()

    private fun chip(fill: Int, selected: Boolean, onClick: () -> Unit): View {
        val v = View(this)
        val size = dp(26f)
        val lp = LinearLayout.LayoutParams(size, size)
        lp.marginStart = dp(5f)
        lp.marginEnd = dp(5f)
        v.layoutParams = lp
        val d = android.graphics.drawable.GradientDrawable()
        d.shape = android.graphics.drawable.GradientDrawable.OVAL
        d.setColor(fill)
        if (selected) d.setStroke(dp(2.5f), ContextCompat.getColor(this, R.color.white))
        v.background = d
        v.setOnClickListener { onClick() }
        return v
    }

    private fun textButton(label: String, active: Boolean, onClick: () -> Unit): View {
        val t = TextView(this)
        t.text = label
        t.textSize = 13f
        t.setPadding(dp(10f), dp(6f), dp(10f), dp(6f))
        t.setTextColor((if (active) Ui.accent(this) else ContextCompat.getColor(this, R.color.white)))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.marginStart = dp(3f)
        lp.marginEnd = dp(3f)
        t.layoutParams = lp
        t.setOnClickListener { onClick() }
        return t
    }

    private fun buildPalette() {
        palette.removeAllViews()
        if (tool == TOOL_CROP) return
        for (col in PEN_COLORS) {
            palette.addView(chip(col, col == penColor) { penColor = col; buildPalette() })
        }
        if (tool == TOOL_DRAW) {
            val sizes = floatArrayOf(3f, 6f, 12f)
            val names = intArrayOf(R.string.editor_pen_thin, R.string.editor_pen_mid, R.string.editor_pen_thick)
            for (i in sizes.indices) {
                palette.addView(textButton(getString(names[i]), penSizeDp == sizes[i]) {
                    penSizeDp = sizes[i]; buildPalette()
                })
            }
            val modes = intArrayOf(R.string.editor_pen_brush, R.string.editor_pen_marker, R.string.editor_pen_neon)
            for (i in modes.indices) {
                palette.addView(textButton(getString(modes[i]), penMode == i) {
                    penMode = i; buildPalette()
                })
            }
            palette.addView(textButton(getString(R.string.editor_undo), false) {
                if (strokes.isNotEmpty()) { strokes.removeAt(strokes.size - 1); paintLayer?.invalidate() }
            })
        } else {
            palette.addView(textButton(getString(R.string.editor_add_text), true) { askText() })
            palette.addView(textButton(getString(R.string.editor_undo), false) {
                if (texts.isNotEmpty()) { texts.removeAt(texts.size - 1); paintLayer?.invalidate() }
            })
        }
    }

    private fun askText() {
        val input = EditText(this)
        input.setHint(R.string.editor_text_hint)
        input.inputType = InputType.TYPE_CLASS_TEXT
        input.setSingleLine()
        val holder = LinearLayout(this)
        holder.orientation = LinearLayout.VERTICAL
        holder.setPadding(dp(18f), dp(6f), dp(18f), dp(2f))
        holder.addView(input)
        val size=android.widget.SeekBar(this).apply{max=68;progress=14;contentDescription=NativeMediaText.text(this@PhotoEditorActivity,"Text size","اندازه متن")}
        val sizeLabel=TextView(this).apply{text="26 sp"}
        val outline=android.widget.CheckBox(this).apply{text=NativeMediaText.text(this@PhotoEditorActivity,"Text outline","دورخط متن");isChecked=true}
        size.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
            override fun onProgressChanged(b:android.widget.SeekBar?,p:Int,u:Boolean){sizeLabel.text="${p+12} sp"}
            override fun onStartTrackingTouch(b:android.widget.SeekBar?){}
            override fun onStopTrackingTouch(b:android.widget.SeekBar?){}
        })
        holder.addView(sizeLabel);holder.addView(size);holder.addView(outline)
        Ui.AccentBuilder(this)
            .setTitle(R.string.editor_text)
            .setView(holder)
            .setPositiveButton(R.string.editor_add_text) { _, _ ->
                val t = input.text.toString().trim()
                if (t.isEmpty()) {
                    Toast.makeText(this, getString(R.string.editor_text_empty), Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                val item = TextItem(t, penColor, (size.progress+12).toFloat(), outline.isChecked)
                val r = displayRect()
                item.x = if (r.width() > 0f) r.centerX() else (stage.width / 2f)
                item.y = if (r.height() > 0f) r.centerY() else (stage.height / 2f)
                texts.add(item)
                paintLayer?.invalidate()
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    /** Burns pen strokes, text, and color filters into the bitmap, mapped from screen to pixels. */
    private fun composed(): Bitmap? {
        val base = working ?: return null
        val out = try {
            Bitmap.createBitmap(base.width, base.height, Bitmap.Config.ARGB_8888)
        } catch (e: OutOfMemoryError) {
            null
        } ?: return base

        val canvas = Canvas(out)
        val cm = buildColorMatrix()
        val filterPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            colorFilter = android.graphics.ColorMatrixColorFilter(cm)
        }
        canvas.drawBitmap(base, 0f, 0f, filterPaint)

        if (strokes.isEmpty() && texts.isEmpty()) return out
        val disp = displayRect()
        if (disp.width() <= 1f || disp.height() <= 1f) return out
        val scale = out.width / disp.width()
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.style = Paint.Style.STROKE
        p.strokeCap = Paint.Cap.ROUND
        p.strokeJoin = Paint.Join.ROUND
        for (s in strokes) {
            if (s.pts.size < 2) continue
            p.color = s.color
            p.alpha = if (s.mode == 1) 115 else 255
            var w = s.sizeDp * resources.displayMetrics.density * scale
            if (s.mode == 1) w *= 2.2f
            p.strokeWidth = max(1f, w)
            p.clearShadowLayer()
            if (s.mode == 2) p.setShadowLayer(w * 1.6f, 0f, 0f, s.color)
            val path = Path()
            var first = true
            for (pt in s.pts) {
                val bx = (pt.x - disp.left) * scale
                val by = (pt.y - disp.top) * scale
                if (first) { path.moveTo(bx, by); first = false } else path.lineTo(bx, by)
            }
            canvas.drawPath(path, p)
        }
        val tp = Paint(Paint.ANTI_ALIAS_FLAG)
        tp.typeface = Typeface.DEFAULT_BOLD
        tp.textAlign = Paint.Align.CENTER
        for (t in texts) {
            tp.textSize = t.sizeSp * resources.displayMetrics.density * scale
            val bx = (t.x - disp.left) * scale
            val by = (t.y - disp.top) * scale + tp.textSize * 0.35f
            if (t.outline) {
                tp.style = Paint.Style.STROKE
                tp.strokeWidth = tp.textSize * 0.16f
                tp.color = Color.argb(150, 0, 0, 0)
                canvas.drawText(t.text, bx, by, tp)
            }
            tp.style = Paint.Style.FILL
            tp.color = t.color
            canvas.drawText(t.text, bx, by, tp)
        }
        return out
    }

    /** Live preview of pen and text, plus dragging of text items and pinch zoom. */
    private inner class PaintLayer(ctx: android.content.Context) : View(ctx) {
        private val p = Paint(Paint.ANTI_ALIAS_FLAG)
        private val tp = Paint(Paint.ANTI_ALIAS_FLAG)
        private var dragging = -1

        private var zoom = 1f
        private val scaleDetector = android.view.ScaleGestureDetector(ctx, object : android.view.ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: android.view.ScaleGestureDetector): Boolean {
                val next = (zoom * detector.scaleFactor).coerceIn(1.0f, 4.0f)
                if (next != zoom) {
                    zoom = next
                    imageView.scaleX = zoom
                    imageView.scaleY = zoom
                    invalidate()
                }
                return true
            }
        })

        fun resetZoom() {
            zoom = 1f
            imageView.scaleX = 1f
            imageView.scaleY = 1f
            invalidate()
        }

        init {
            p.style = Paint.Style.STROKE
            p.strokeCap = Paint.Cap.ROUND
            p.strokeJoin = Paint.Join.ROUND
            tp.typeface = Typeface.DEFAULT_BOLD
            tp.textAlign = Paint.Align.CENTER
        }

        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (tool == TOOL_CROP) return false
            if (event.pointerCount > 1) {
                scaleDetector.onTouchEvent(event)
                return true
            }

            val cx = width / 2f
            val cy = height / 2f
            val x = (event.x - cx) / zoom + cx
            val y = (event.y - cy) / zoom + cy
            val r = displayRect()
            if (r.width() > 1f && !r.contains(x, y) && event.actionMasked == MotionEvent.ACTION_DOWN) return false
            if (tool == TOOL_DRAW) {
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        val s = Stroke(penColor, penSizeDp, penMode)
                        s.pts.add(PointF(x, y))
                        strokes.add(s)
                        undoneStrokes.clear()
                        invalidate()
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        if (strokes.isNotEmpty()) {
                            strokes[strokes.size - 1].pts.add(PointF(x, y))
                            invalidate()
                        }
                        return true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> return true
                }
                return false
            }
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    dragging = -1
                    val reach = 44f * resources.displayMetrics.density
                    for (i in texts.indices.reversed()) {
                        if (abs(texts[i].x - x) < reach * 2f && abs(texts[i].y - y) < reach) {
                            dragging = i
                            break
                        }
                    }
                    return dragging >= 0
                }
                MotionEvent.ACTION_MOVE -> {
                    if (dragging < 0 || dragging >= texts.size) return false
                    texts[dragging].x = x
                    texts[dragging].y = y
                    invalidate()
                    return true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    dragging = -1
                    return true
                }
            }
            return false
        }

        override fun onDraw(canvas: Canvas) {
            if (zoom > 1f) {
                canvas.save()
                canvas.scale(zoom, zoom, width / 2f, height / 2f)
            }
            for (s in strokes) {
                if (s.pts.size < 2) continue
                p.color = s.color
                p.alpha = if (s.mode == 1) 115 else 255
                var w = s.sizeDp * resources.displayMetrics.density
                if (s.mode == 1) w *= 2.2f
                p.strokeWidth = max(1f, w)
                p.clearShadowLayer()
                if (s.mode == 2) p.setShadowLayer(w * 1.6f, 0f, 0f, s.color)
                val path = Path()
                var first = true
                for (pt in s.pts) {
                    if (first) { path.moveTo(pt.x, pt.y); first = false } else path.lineTo(pt.x, pt.y)
                }
                canvas.drawPath(path, p)
            }
            for (t in texts) {
                tp.textSize = t.sizeSp * resources.displayMetrics.density
                val by = t.y + tp.textSize * 0.35f
                if (t.outline) {
                    tp.style = Paint.Style.STROKE
                    tp.strokeWidth = tp.textSize * 0.16f
                    tp.color = Color.argb(150, 0, 0, 0)
                    canvas.drawText(t.text, t.x, by, tp)
                }
                tp.style = Paint.Style.FILL
                tp.color = t.color
                canvas.drawText(t.text, t.x, by, tp)
            }
            if (zoom > 1f) {
                canvas.restore()
            }
        }
    }

    /** Decodes at a sane size so a 40MP photo cannot blow up a 1GB phone. */
    private fun decode(uri: Uri): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options()
            bounds.inJustDecodeBounds = true
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            var sample = 1
            val biggest = max(bounds.outWidth, bounds.outHeight)
            while (biggest / sample > DECODE_SIDE) sample *= 2
            val opts = BitmapFactory.Options()
            opts.inSampleSize = sample
            opts.inPreferredConfig = Bitmap.Config.RGB_565
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        } catch (e: Exception) {
            null
        } catch (e: OutOfMemoryError) {
            null
        }
    }

    private fun paintRatioLabel() {
        val r = ratios[ratioIndex]
        ratioLabel.text = when {
            r == 0f -> getString(R.string.editor_ratio_free)
            abs(r - 1f) < 0.01f -> "1:1"
            abs(r - 0.8f) < 0.01f -> "4:5"
            else -> "16:9"
        }
    }

    /** Applies rotation and mirroring, then hands the result to the ImageView. */
    private fun rebuild() {
        val src = source ?: return
        val m = Matrix()
        if (mirrored) m.postScale(-1f, 1f)
        if (rotation != 0) m.postRotate(rotation.toFloat())
        val out = if (m.isIdentity) src else {
            try { Bitmap.createBitmap(src, 0, 0, src.width, src.height, m, true) } catch (e: OutOfMemoryError) { src }
        }
        working = out
        imageView.setImageBitmap(out)
        paintRatioLabel()
        imageView.post {
            overlay?.setImageRect(displayRect())
            overlay?.setRatio(ratios[ratioIndex])
        }
    }

    /** Where the bitmap really sits inside the ImageView (fitCenter math). */
    private fun displayRect(): RectF {
        val bmp = working ?: return RectF()
        val vw = imageView.width.toFloat()
        val vh = imageView.height.toFloat()
        if (vw <= 0f || vh <= 0f || bmp.width <= 0 || bmp.height <= 0) return RectF()
        val scale = min(vw / bmp.width, vh / bmp.height)
        val w = bmp.width * scale
        val h = bmp.height * scale
        val left = (vw - w) / 2f
        val top = (vh - h) / 2f
        return RectF(left, top, left + w, top + h)
    }

    private fun apply() {
        val bmp = composed() ?: working ?: return
        val ov = overlay
        val disp = displayRect()
        var out = bmp
        if (ov != null && disp.width() > 1f && disp.height() > 1f) {
            val sel = ov.selection()
            val scale = bmp.width / disp.width()
            var x = ((sel.left - disp.left) * scale).toInt()
            var y = ((sel.top - disp.top) * scale).toInt()
            var w = (sel.width() * scale).toInt()
            var h = (sel.height() * scale).toInt()
            x = x.coerceIn(0, max(0, bmp.width - 1))
            y = y.coerceIn(0, max(0, bmp.height - 1))
            w = w.coerceIn(1, bmp.width - x)
            h = h.coerceIn(1, bmp.height - y)
            if (w != bmp.width || h != bmp.height) {
                out = try { Bitmap.createBitmap(bmp, x, y, w, h) } catch (e: OutOfMemoryError) { bmp }
            }
        }
        val biggest = max(out.width, out.height)
        if (biggest > MAX_SIDE) {
            val k = MAX_SIDE.toFloat() / biggest
            out = try {
                Bitmap.createScaledBitmap(out, (out.width * k).toInt(), (out.height * k).toInt(), true)
            } catch (e: OutOfMemoryError) { out }
        }
        try {
            val f = File(cacheDir, "edit_" + System.currentTimeMillis() + ".jpg")
            FileOutputStream(f).use { out.compress(Bitmap.CompressFormat.JPEG, 90, it) }
            val data = Intent()
            data.putExtra(EXTRA_URI, Uri.fromFile(f).toString())
            setResult(RESULT_OK, data)
            finish()
        } catch (e: Exception) {
            Toast.makeText(this, getString(R.string.editor_failed), Toast.LENGTH_SHORT).show()
        }
    }

    /** Crop frame: drag inside to move, drag a corner to resize. */
    private inner class CropOverlay(ctx: android.content.Context) : View(ctx) {
        private val dim = Paint()
        private val line = Paint()
        private val thin = Paint()
        private val corner = Paint()
        private var img = RectF()
        private var sel = RectF()
        private var ratio = 0f
        private var mode = 0
        private var lastX = 0f
        private var lastY = 0f
        private val touch = 26f * resources.displayMetrics.density
        private val minSide = 56f * resources.displayMetrics.density

        init {
            dim.color = Color.argb(140, 0, 0, 0)
            line.color = ContextCompat.getColor(ctx, R.color.white)
            line.style = Paint.Style.STROKE
            line.strokeWidth = 1.6f * resources.displayMetrics.density
            thin.color = Color.argb(90, 255, 255, 255)
            thin.style = Paint.Style.STROKE
            thin.strokeWidth = 0.8f * resources.displayMetrics.density
            corner.color = Ui.accent(ctx)
            corner.style = Paint.Style.STROKE
            corner.strokeWidth = 3.4f * resources.displayMetrics.density
        }

        fun selection(): RectF = RectF(sel)

        fun setImageRect(r: RectF) {
            img = RectF(r)
            sel = RectF(r)
            applyRatio()
            invalidate()
        }

        fun setRatio(r: Float) {
            ratio = r
            applyRatio()
            invalidate()
        }

        private fun applyRatio() {
            if (ratio <= 0f || img.width() <= 0f) return
            val cx = img.centerX()
            val cy = img.centerY()
            var w = img.width()
            var h = w / ratio
            if (h > img.height()) { h = img.height(); w = h * ratio }
            sel = RectF(cx - w / 2f, cy - h / 2f, cx + w / 2f, cy + h / 2f)
        }

        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (img.width() <= 0f) return false
            val x = event.x
            val y = event.y
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    mode = when {
                        near(x, y, sel.left, sel.top) -> 1
                        near(x, y, sel.right, sel.top) -> 2
                        near(x, y, sel.left, sel.bottom) -> 3
                        near(x, y, sel.right, sel.bottom) -> 4
                        sel.contains(x, y) -> 5
                        else -> 0
                    }
                    lastX = x
                    lastY = y
                    return mode != 0
                }
                MotionEvent.ACTION_MOVE -> {
                    if (mode == 0) return false
                    val dx = x - lastX
                    val dy = y - lastY
                    lastX = x
                    lastY = y
                    if (mode == 5) move(dx, dy) else resize(dx, dy)
                    invalidate()
                    return true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    mode = 0
                    return true
                }
            }
            return false
        }

        private fun near(x: Float, y: Float, cx: Float, cy: Float): Boolean =
            abs(x - cx) <= touch && abs(y - cy) <= touch

        private fun move(dx: Float, dy: Float) {
            var mx = dx
            var my = dy
            if (sel.left + mx < img.left) mx = img.left - sel.left
            if (sel.right + mx > img.right) mx = img.right - sel.right
            if (sel.top + my < img.top) my = img.top - sel.top
            if (sel.bottom + my > img.bottom) my = img.bottom - sel.bottom
            sel.offset(mx, my)
        }

        private fun resize(dx: Float, dy: Float) {
            val r = RectF(sel)
            when (mode) {
                1 -> { r.left += dx; r.top += dy }
                2 -> { r.right += dx; r.top += dy }
                3 -> { r.left += dx; r.bottom += dy }
                else -> { r.right += dx; r.bottom += dy }
            }
            if (ratio > 0f) {
                val w = r.width()
                val h = w / ratio
                when (mode) {
                    1, 2 -> r.top = r.bottom - h
                    else -> r.bottom = r.top + h
                }
            }
            if (r.width() < minSide || r.height() < minSide) return
            if (r.left < img.left || r.top < img.top || r.right > img.right || r.bottom > img.bottom) return
            sel = r
        }

        override fun onDraw(canvas: Canvas) {
            if (sel.width() <= 0f) return
            canvas.drawRect(0f, 0f, width.toFloat(), sel.top, dim)
            canvas.drawRect(0f, sel.bottom, width.toFloat(), height.toFloat(), dim)
            canvas.drawRect(0f, sel.top, sel.left, sel.bottom, dim)
            canvas.drawRect(sel.right, sel.top, width.toFloat(), sel.bottom, dim)
            val tw = sel.width() / 3f
            val th = sel.height() / 3f
            canvas.drawLine(sel.left + tw, sel.top, sel.left + tw, sel.bottom, thin)
            canvas.drawLine(sel.left + tw * 2f, sel.top, sel.left + tw * 2f, sel.bottom, thin)
            canvas.drawLine(sel.left, sel.top + th, sel.right, sel.top + th, thin)
            canvas.drawLine(sel.left, sel.top + th * 2f, sel.right, sel.top + th * 2f, thin)
            canvas.drawRect(sel, line)
            val c = 22f * resources.displayMetrics.density
            canvas.drawLine(sel.left, sel.top, sel.left + c, sel.top, corner)
            canvas.drawLine(sel.left, sel.top, sel.left, sel.top + c, corner)
            canvas.drawLine(sel.right - c, sel.top, sel.right, sel.top, corner)
            canvas.drawLine(sel.right, sel.top, sel.right, sel.top + c, corner)
            canvas.drawLine(sel.left, sel.bottom, sel.left + c, sel.bottom, corner)
            canvas.drawLine(sel.left, sel.bottom - c, sel.left, sel.bottom, corner)
            canvas.drawLine(sel.right - c, sel.bottom, sel.right, sel.bottom, corner)
            canvas.drawLine(sel.right, sel.bottom - c, sel.right, sel.bottom, corner)
        }
    }

    companion object {
        const val EXTRA_URI = "uri"
        const val EXTRA_SQUARE = "square"
        private const val DECODE_SIDE = 2048
        private const val MAX_SIDE = 1600
        private const val TOOL_CROP = 0
        private const val TOOL_DRAW = 1
        private const val TOOL_TEXT = 2
        private const val TOOL_FILTER = 3
        private const val TOOL_ADJUST = 4
        private val PEN_COLORS = intArrayOf(
            0xFFFF3B30.toInt(), 0xFFFF9500.toInt(), 0xFFFFD60A.toInt(), 0xFF34C759.toInt(),
            0xFF2B7FD4.toInt(), 0xFFAF52DE.toInt(), 0xFF000000.toInt(), 0xFFFFFFFF.toInt()
        )
    }
}
