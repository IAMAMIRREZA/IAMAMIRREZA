package ir.local.messenger

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.*
import androidx.activity.result.ActivityResultLauncher
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

object ChatWallpaperController {

    fun showThemeSelector(
        activity: Activity,
        scope: CoroutineScope,
        chatId: String,
        chatTitle: String,
        galleryLauncher: ActivityResultLauncher<String>,
        onApplied: () -> Unit
    ) {
        val isEn = Ui.locale(activity).language == "en"
        val d = activity.resources.displayMetrics.density

        val sheet = Ui.Sheet(activity)
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            Ui.surface(this, R.drawable.sheet_bg)
            val padH = (16 * d).toInt()
            val padV = (14 * d).toInt()
            setPadding(padH, padV, padH, (20 * d).toInt())
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        // 1. Header with Close and Title
        val head = RelativeLayout(activity).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (42 * d).toInt()
            )
        }
        val closeBtn = ImageView(activity).apply {
            setImageResource(R.drawable.ic_close)
            setColorFilter(ContextCompat.getColor(activity, R.color.text))
            val pad = (8 * d).toInt()
            setPadding(pad, pad, pad, pad)
            val lp = RelativeLayout.LayoutParams((38 * d).toInt(), (38 * d).toInt()).apply {
                addRule(RelativeLayout.ALIGN_PARENT_START)
                addRule(RelativeLayout.CENTER_VERTICAL)
            }
            layoutParams = lp
            Ui.press(this)
            setOnClickListener { sheet.dismiss() }
        }
        head.addView(closeBtn)

        val titleTv = TextView(activity).apply {
            text = if (isEn) "Select theme" else "انتخاب پوسته و پس‌زمینه"
            textSize = 17f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(ContextCompat.getColor(activity, R.color.text))
            val lp = RelativeLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                addRule(RelativeLayout.CENTER_IN_PARENT)
            }
            layoutParams = lp
        }
        head.addView(titleTv)

        val nightBtn = ImageView(activity).apply {
            setImageResource(R.drawable.ic_moon)
            setColorFilter(ContextCompat.getColor(activity, R.color.accent))
            val pad = (8 * d).toInt()
            setPadding(pad, pad, pad, pad)
            val lp = RelativeLayout.LayoutParams((38 * d).toInt(), (38 * d).toInt()).apply {
                addRule(RelativeLayout.ALIGN_PARENT_END)
                addRule(RelativeLayout.CENTER_VERTICAL)
            }
            layoutParams = lp
            Ui.press(this)
            setOnClickListener {
                val nextMode = if (Store.themeMode == 2) 1 else 2
                Store.themeMode = nextMode
                App.applyTheme(nextMode)
                sheet.dismiss()
                activity.recreate()
            }
        }
        head.addView(nightBtn)
        root.addView(head)

        // 2. Horizontal Swatches of Wallpapers / Themes
        val scroll = HorizontalScrollView(activity).apply {
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (14 * d).toInt()
                bottomMargin = (14 * d).toInt()
            }
            layoutParams = lp
        }
        val row = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
        }

        // 'No Theme' card
        val noThemeCard = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding((4 * d).toInt(), (4 * d).toInt(), (4 * d).toInt(), (4 * d).toInt())
            val frame = FrameLayout(activity).apply {
                layoutParams = LinearLayout.LayoutParams((66 * d).toInt(), (96 * d).toInt())
                background = GradientDrawable().apply {
                    cornerRadius = 14 * d
                    setColor(ContextCompat.getColor(activity, R.color.panel2))
                    setStroke((1.5f * d).toInt(), Color.parseColor("#33FFFFFF"))
                }
                val tv = TextView(activity).apply {
                    text = if (isEn) "No\nTheme" else "بدون\nپوسته"
                    textSize = 13f
                    typeface = android.graphics.Typeface.DEFAULT_BOLD
                    gravity = Gravity.CENTER
                    setTextColor(ContextCompat.getColor(activity, R.color.sub))
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                }
                addView(tv)
            }
            addView(frame)
            Ui.press(this)
            setOnClickListener {
                sheet.dismiss()
                Store.setChatWallpaper(chatId, null)
                onApplied()
            }
        }
        row.addView(noThemeCard)

        // List of wallpaper themes
        val currentWp = Store.getChatWallpaper(chatId) ?: Store.wallpaper
        for (item in WallpaperManager.list) {
            if (item.id.isBlank()) continue
            val card = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding((4 * d).toInt(), (4 * d).toInt(), (4 * d).toInt(), (4 * d).toInt())

                val frame = FrameLayout(activity).apply {
                    layoutParams = LinearLayout.LayoutParams((66 * d).toInt(), (96 * d).toInt())
                    background = WallpaperManager.drawableFor(activity, item.id, false)
                    clipToOutline = true
                    outlineProvider = object : android.view.ViewOutlineProvider() {
                        override fun getOutline(view: View, outline: android.graphics.Outline) {
                            outline.setRoundRect(0, 0, view.width, view.height, 14 * d)
                        }
                    }

                    // Stroke
                    val stroke = View(activity).apply {
                        layoutParams = FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                        background = GradientDrawable().apply {
                            cornerRadius = 14 * d
                            if (currentWp == item.id) {
                                setStroke((2.5f * d).toInt(), Ui.accent(activity))
                            } else {
                                setStroke((1 * d).toInt(), Color.parseColor("#33FFFFFF"))
                            }
                        }
                    }
                    addView(stroke)

                    // Mock message bubble inside thumbnail
                    val mockBub = View(activity).apply {
                        val lp = FrameLayout.LayoutParams((40 * d).toInt(), (12 * d).toInt()).apply {
                            gravity = Gravity.CENTER
                        }
                        layoutParams = lp
                        background = GradientDrawable().apply {
                            cornerRadius = 5 * d
                            setColor(Color.WHITE)
                        }
                    }
                    addView(mockBub)
                }
                addView(frame)

                val label = TextView(activity).apply {
                    setText(item.labelRes)
                    textSize = 11.5f
                    maxLines = 1
                    setTextColor(
                        if (currentWp == item.id) Ui.accent(activity)
                        else ContextCompat.getColor(activity, R.color.sub)
                    )
                    val lp = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply {
                        topMargin = (5 * d).toInt()
                    }
                    layoutParams = lp
                }
                addView(label)

                Ui.press(this)
                setOnClickListener {
                    sheet.dismiss()
                    openWallpaperPreview(activity, scope, chatId, chatTitle, item.id, onApplied)
                }
            }
            row.addView(card)
        }
        scroll.addView(row)
        root.addView(scroll)

        // 2.5 Slider for Vector Pattern Size / Scale
        val patternScaleBox = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val pad = (4 * d).toInt()
            setPadding(pad, (8 * d).toInt(), pad, (6 * d).toInt())
        }
        val scaleLabel = TextView(activity).apply {
            val pct = (Store.wallpaperPatternScale * 100).toInt()
            text = (if (isEn) "Pattern Size: " else "اندازه طرح‌های پس‌زمینه: ") + "$pct%"
            textSize = 13.5f
            setTextColor(ContextCompat.getColor(activity, R.color.text))
        }
        val scaleSeek = SeekBar(activity).apply {
            max = 140
            progress = ((Store.wallpaperPatternScale - 0.6f) / 1.4f * 140).toInt().coerceIn(0, 140)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, prog: Int, fromUser: Boolean) {
                    val sc = 0.6f + (prog / 140f) * 1.4f
                    Store.wallpaperPatternScale = sc
                    val pct = (sc * 100).toInt()
                    scaleLabel.text = (if (isEn) "Pattern Size: " else "اندازه طرح‌های پس‌زمینه: ") + "$pct%"
                    if (fromUser) onApplied()
                }
                override fun onStartTrackingTouch(p0: SeekBar?) {}
                override fun onStopTrackingTouch(p0: SeekBar?) {}
            })
        }
        patternScaleBox.addView(scaleLabel)
        patternScaleBox.addView(scaleSeek)
        root.addView(patternScaleBox)

        // 3. Bottom Button: Choose Wallpaper from Gallery
        val galleryBtn = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (44 * d).toInt()
            ).apply {
                topMargin = (6 * d).toInt()
            }
            layoutParams = lp
            val icon = ImageView(activity).apply {
                setImageResource(R.drawable.ic_gallery)
                setColorFilter(Ui.accent(activity))
                val lpI = LinearLayout.LayoutParams((20 * d).toInt(), (20 * d).toInt()).apply {
                    marginEnd = (8 * d).toInt()
                }
                layoutParams = lpI
            }
            addView(icon)
            val tx = TextView(activity).apply {
                text = if (isEn) "Choose Wallpaper from Gallery" else "انتخاب پس‌زمینه از گالری"
                textSize = 15f
                typeface = android.graphics.Typeface.DEFAULT_BOLD
                setTextColor(Ui.accent(activity))
            }
            addView(tx)
            Ui.press(this)
            setOnClickListener {
                sheet.dismiss()
                galleryLauncher.launch("image/*")
            }
        }
        root.addView(galleryBtn)

        sheet.setContentView(root)
        sheet.window?.let { win ->
            win.setBackgroundDrawableResource(android.R.color.transparent)
            win.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
            win.setGravity(Gravity.BOTTOM)
        }
        sheet.show()
    }

    /**
     * Authentic Telegram-Style Fullscreen Wallpaper Preview (Images 13 & 18).
     */
    fun openWallpaperPreview(
        activity: Activity,
        scope: CoroutineScope,
        chatId: String,
        chatTitle: String,
        wallpaperPathOrId: String,
        onApplied: () -> Unit
    ) {
        val isEn = Ui.locale(activity).language == "en"
        val d = activity.resources.displayMetrics.density

        val dialog = Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
        val root = FrameLayout(activity).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.BLACK)
        }

        var isBlurred = Store.getChatWallpaperBlur(chatId)
        var isMotion = Store.getChatWallpaperMotion(chatId)
        var blurLevel = if (isBlurred) 50 else 0

        var baseBitmap: Bitmap? = if (wallpaperPathOrId.startsWith("/") && !wallpaperPathOrId.startsWith("/uploads/")) {
            val f = File(wallpaperPathOrId)
            if (f.exists()) BitmapFactory.decodeFile(f.absolutePath) else null
        } else null

        // Wallpaper View
        val bgView = View(activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val blurOverlay = View(activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            alpha = if (isBlurred) 0.5f else 0f
        }

        fun updateBackground() {
            val bmp = baseBitmap
            if (bmp != null) {
                bgView.background = BitmapDrawable(activity.resources, bmp)
            } else {
                bgView.background = WallpaperManager.drawableFor(activity, wallpaperPathOrId, false)
            }
        }
        if (isMotion) {
            bgView.scaleX = 1.20f
            bgView.scaleY = 1.20f
            blurOverlay.scaleX = 1.20f
            blurOverlay.scaleY = 1.20f
        }
        updateBackground()
        root.addView(bgView)
        root.addView(blurOverlay)

        // Async load remote wallpaper or pre-blur base bitmap
        scope.launch(Dispatchers.IO) {
            var bmp: Bitmap? = null
            if (wallpaperPathOrId.startsWith("http") || wallpaperPathOrId.startsWith("/uploads/") || wallpaperPathOrId.startsWith("uploads/")) {
                val f = try { Media.fileFor(activity, wallpaperPathOrId) } catch (_: Throwable) { null }
                if (f != null && f.exists()) {
                    bmp = WallpaperManager.decodeSafe(f.absolutePath, 1280)
                }
            } else if (wallpaperPathOrId.startsWith("/")) {
                bmp = WallpaperManager.decodeSafe(wallpaperPathOrId, 1280)
            }
            if (bmp != null) {
                baseBitmap = bmp
                withContext(Dispatchers.Main) { updateBackground() }
                try {
                    val blurred = WallpaperManager.fastBlur(bmp, 16)
                    withContext(Dispatchers.Main) {
                        blurOverlay.background = BitmapDrawable(activity.resources, blurred)
                    }
                } catch (_: Throwable) {}
            } else {
                withContext(Dispatchers.Main) {
                    blurOverlay.background = GradientDrawable().apply {
                        setColor(Color.argb(120, 10, 16, 24))
                    }
                }
            }
        }

        // Soft Scrim Overlay
        val scrim = View(activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#22000000"))
        }
        root.addView(scrim)

        // Content
        val content = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            val padH = (16 * d).toInt()
            setPadding(padH, (38 * d).toInt(), padH, (22 * d).toInt())
        }

        // Top Header
        val topBar = RelativeLayout(activity).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (44 * d).toInt()
            )
        }
        val backBtn = ImageView(activity).apply {
            setImageResource(R.drawable.ic_back)
            setColorFilter(Color.WHITE)
            val pad = (8 * d).toInt()
            setPadding(pad, pad, pad, pad)
            val lp = RelativeLayout.LayoutParams((40 * d).toInt(), (40 * d).toInt()).apply {
                addRule(RelativeLayout.ALIGN_PARENT_START)
                addRule(RelativeLayout.CENTER_VERTICAL)
            }
            layoutParams = lp
            Ui.press(this)
            setOnClickListener { dialog.dismiss() }
        }
        topBar.addView(backBtn)

        val titleTv = TextView(activity).apply {
            text = if (isEn) "Wallpaper" else "پیش‌نمایش پس‌زمینه"
            textSize = 18f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            val lp = RelativeLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                addRule(RelativeLayout.CENTER_IN_PARENT)
            }
            layoutParams = lp
        }
        topBar.addView(titleTv)
        content.addView(topBar)

        // Spacer pushing bubbles to center
        content.addView(View(activity), LinearLayout.LayoutParams(0, 0, 1f))

        // Telegram Mock Bubbles
        val bubbles = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = (28 * d).toInt()
            }
            layoutParams = lp
        }

        fun makeBubble(text: String, isOut: Boolean, extraInfo: Boolean = false): View {
            val wrap = LinearLayout(activity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = if (isOut) Gravity.END else Gravity.START
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = (7 * d).toInt()
                }
                layoutParams = lp
            }
            val bub = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                val padH = (14 * d).toInt()
                val padV = (8 * d).toInt()
                setPadding(padH, padV, padH, padV)
                background = GradientDrawable().apply {
                    cornerRadius = 16 * d
                    setColor(
                        if (isOut) Color.parseColor("#3390EC")
                        else if (extraInfo) Color.parseColor("#AA18222D")
                        else Color.WHITE
                    )
                }
            }
            val tv = TextView(activity).apply {
                setText(text)
                textSize = 15f
                setTextColor(if (isOut || extraInfo) Color.WHITE else Color.BLACK)
            }
            bub.addView(tv)
            wrap.addView(bub)
            return wrap
        }

        bubbles.addView(makeBubble(if (isEn) "$chatTitle will be able to apply this wallpaper" else "$chatTitle هم می‌تواند این پس‌زمینه را اعمال کند", false, true))
        bubbles.addView(makeBubble(if (isEn) "Apply the wallpaper in this chat" else "پس‌زمینه را روی این چت ست کن", false))
        bubbles.addView(makeBubble(if (isEn) "Woo-hoo! Thanks" else "عالیه! ممنون", true))
        content.addView(bubbles)

        // Blur Slider & Motion Toggle Container
        val controlsBox = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = (14 * d).toInt()
            }
            layoutParams = lp
            val padH = (16 * d).toInt()
            val padV = (10 * d).toInt()
            setPadding(padH, padV, padH, padV)
            background = GradientDrawable().apply {
                cornerRadius = 18 * d
                setColor(Color.parseColor("#880E1621"))
                setStroke((1 * d).toInt(), Color.parseColor("#33FFFFFF"))
            }
        }

        val blurHeader = RelativeLayout(activity).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }
        val blurTitle = TextView(activity).apply {
            text = if (isEn) "Blur" else "میزان تاری (Blur)"
            textSize = 13.5f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            val lp = RelativeLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { addRule(RelativeLayout.ALIGN_PARENT_START) }
            layoutParams = lp
        }
        blurHeader.addView(blurTitle)

        val blurPercentTv = TextView(activity).apply {
            val initialPct = if (isBlurred) 50 else 0
            text = "$initialPct%"
            textSize = 13.5f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.parseColor("#3390EC"))
            val lp = RelativeLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { addRule(RelativeLayout.ALIGN_PARENT_END) }
            layoutParams = lp
        }
        blurHeader.addView(blurPercentTv)
        controlsBox.addView(blurHeader)

        val seek = SeekBar(activity).apply {
            max = 100
            progress = if (isBlurred) 50 else 0
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (6 * d).toInt()
                bottomMargin = (8 * d).toInt()
            }
            layoutParams = lp
            thumbTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#3390EC"))
            progressTintList = android.content.res.ColorStateList.valueOf(Color.parseColor("#3390EC"))
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, prog: Int, fromUser: Boolean) {
                    blurPercentTv.text = "$prog%"
                    blurLevel = prog
                    isBlurred = prog > 0
                    blurOverlay.alpha = (prog / 100f).coerceIn(0f, 1f)
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
        }
        controlsBox.addView(seek)

        // Motion Toggle Row
        val motionRow = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                (36 * d).toInt()
            )
            layoutParams = lp
            val padH2 = (14 * d).toInt()
            val padV2 = (4 * d).toInt()
            setPadding(padH2, padV2, padH2, padV2)
            background = GradientDrawable().apply {
                cornerRadius = 16 * d
                setColor(if (isMotion) Color.parseColor("#3390EC") else Color.parseColor("#44000000"))
                setStroke((1 * d).toInt(), Color.parseColor("#44FFFFFF"))
            }
        }
        val motionIcon = ImageView(activity).apply {
            setImageResource(if (isMotion) R.drawable.ic_check_round else R.drawable.ic_radio_off)
            setColorFilter(Color.WHITE)
            val lpI = LinearLayout.LayoutParams((18 * d).toInt(), (18 * d).toInt()).apply {
                marginEnd = (6 * d).toInt()
            }
            layoutParams = lpI
        }
        motionRow.addView(motionIcon)
        val motionTv = TextView(activity).apply {
            text = if (isEn) "Motion" else "حرکت با چرخش گوشی (Motion)"
            textSize = 13f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
        }
        motionRow.addView(motionTv)
        Ui.press(motionRow)
        motionRow.setOnClickListener {
            isMotion = !isMotion
            motionIcon.setImageResource(if (isMotion) R.drawable.ic_check_round else R.drawable.ic_radio_off)
            motionRow.background = GradientDrawable().apply {
                cornerRadius = 16 * d
                setColor(if (isMotion) Color.parseColor("#3390EC") else Color.parseColor("#44000000"))
                setStroke((1 * d).toInt(), Color.parseColor("#44FFFFFF"))
            }
            val targetScale = if (isMotion) 1.20f else 1.0f
            bgView.animate().scaleX(targetScale).scaleY(targetScale)
                .setDuration(320L)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
                .start()
            blurOverlay.animate().scaleX(targetScale).scaleY(targetScale)
                .setDuration(320L)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.8f))
                .start()
        }
        controlsBox.addView(motionRow)
        content.addView(controlsBox)

        // Apply Buttons
        val isGeneral = chatId.isEmpty()
        val btnMe = TextView(activity).apply {
            text = if (isGeneral) (if (isEn) "Set Wallpaper" else "تنظیم پس‌زمینه") else (if (isEn) "Apply for Me" else "اعمال برای من")
            textSize = 15.5f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                cornerRadius = 24 * d
                setColor(Color.parseColor("#CC18222D"))
                setStroke((1 * d).toInt(), Color.parseColor("#44FFFFFF"))
            }
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (48 * d).toInt()
            ).apply {
                bottomMargin = (10 * d).toInt()
            }
            layoutParams = lp
            Ui.press(this)
            setOnClickListener {
                dialog.dismiss()
                showSuccessCard(activity) {
                    if (isGeneral) {
                        Store.wallpaper = wallpaperPathOrId
                        Store.wallpaperBlur = isBlurred
                        Store.wallpaperMotion = isMotion
                    } else {
                        Store.setChatWallpaper(chatId, wallpaperPathOrId)
                        Store.setChatWallpaperBlur(chatId, isBlurred)
                        Store.setChatWallpaperMotion(chatId, isMotion)
                    }
                    onApplied()
                }
            }
        }
        content.addView(btnMe)

        if (!isGeneral) {
            val btnBoth = LinearLayout(activity).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
                background = GradientDrawable().apply {
                    cornerRadius = 24 * d
                    setColor(Color.parseColor("#EE121922"))
                    setStroke((1 * d).toInt(), Color.parseColor("#55FFFFFF"))
                }
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    (48 * d).toInt()
                )
                layoutParams = lp
                val lockIc = ImageView(activity).apply {
                    setImageResource(R.drawable.ic_lock)
                    setColorFilter(Color.WHITE)
                    val lpL = LinearLayout.LayoutParams((16 * d).toInt(), (16 * d).toInt()).apply {
                        marginEnd = (8 * d).toInt()
                    }
                    layoutParams = lpL
                }
                addView(lockIc)
                val tx = TextView(activity).apply {
                    text = if (isEn) "Apply for Me and $chatTitle" else "اعمال برای من و $chatTitle"
                    textSize = 15.5f
                    typeface = android.graphics.Typeface.DEFAULT_BOLD
                    setTextColor(Color.WHITE)
                }
                addView(tx)
                Ui.press(this)
                setOnClickListener {
                    dialog.dismiss()
                    showSuccessCard(activity) {
                        Store.setChatWallpaper(chatId, wallpaperPathOrId)
                        Store.setChatWallpaperBlur(chatId, isBlurred)
                        Store.setChatWallpaperMotion(chatId, isMotion)
                        onApplied()

                        scope.launch(Dispatchers.IO) {
                            try {
                                var shareId = wallpaperPathOrId
                                if (wallpaperPathOrId.startsWith("/")) {
                                    val f = File(wallpaperPathOrId)
                                    if (f.exists()) {
                                        try {
                                            val up = Api.upload(f.readBytes(), f.name)
                                            val u = up.optString("url")
                                            if (u.isNotBlank()) shareId = u
                                        } catch (_: Exception) {}
                                    }
                                }
                                val wo = JSONObject().apply {
                                    put("wallpaperId", shareId)
                                    put("blur", isBlurred)
                                    put("motion", isMotion)
                                }
                                val text = if (isEn) "changed the chat wallpaper" else "تصویر پس‌زمینه گفتگو را تغییر داد"
                                Api.send(chatId, text, wallpaperOffer = wo)
                            } catch (_: Exception) {}
                        }
                    }
                }
            }
            content.addView(btnBoth)
        }

        root.addView(content)
        dialog.setContentView(root)
        dialog.show()
        dialog.window?.let { w ->
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            w.setBackgroundDrawableResource(android.R.color.transparent)
        }
    }

    private fun showSuccessCard(activity: Activity, onDone: () -> Unit) {
        val isEn = Ui.locale(activity).language == "en"
        val d = activity.resources.displayMetrics.density

        val dialog = Dialog(activity, R.style.AppDialog)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)

        val card = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = GradientDrawable().apply {
                cornerRadius = 24 * d
                setColor(Color.parseColor("#EE1C2431"))
                setStroke((1 * d).toInt(), Color.parseColor("#44FFFFFF"))
            }
            val pad = (26 * d).toInt()
            setPadding(pad, pad, pad, pad)
            layoutParams = ViewGroup.LayoutParams((280 * d).toInt(), ViewGroup.LayoutParams.WRAP_CONTENT)
        }

        val circle = ImageView(activity).apply {
            layoutParams = LinearLayout.LayoutParams((72 * d).toInt(), (72 * d).toInt())
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#3390EC"))
            }
            scaleType = ImageView.ScaleType.CENTER_CROP
            setImageResource(R.drawable.ic_check)
            setColorFilter(Color.WHITE)
            val padI = (18 * d).toInt()
            setPadding(padI, padI, padI, padI)
        }
        card.addView(circle)

        val statusText = TextView(activity).apply {
            text = if (isEn) "You set a new wallpaper\nfor this chat" else "پس‌زمینه تازه برای این گفتگو\nتنظیم شد"
            textSize = 15.5f
            typeface = android.graphics.Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (16 * d).toInt()
            }
            layoutParams = lp
        }
        card.addView(statusText)

        dialog.setContentView(card)
        dialog.show()
        onDone()

        card.postDelayed({
            try { dialog.dismiss() } catch (_: Exception) {}
        }, 1100L)
    }

    fun saveGalleryUriLocally(context: Context, uri: Uri, prefix: String): String? {
        return try {
            val file = File(context.filesDir, "${prefix}_${System.currentTimeMillis()}.jpg")
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
            val maxEdge = 1920
            var sample = 1
            while (bounds.outWidth / (sample * 2) >= maxEdge || bounds.outHeight / (sample * 2) >= maxEdge) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.RGB_565
            }
            val bmp = context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, opts)
            }
            if (bmp != null) {
                FileOutputStream(file).use { out ->
                    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
                }
                bmp.recycle()
                file.absolutePath
            } else {
                null
            }
        } catch (e: Throwable) {
            null
        }
    }
}
