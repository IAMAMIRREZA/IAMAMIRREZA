package ir.local.messenger

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.io.File
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class PrefsActivity : AppCompatActivity() {

    private lateinit var box: LinearLayout
    private var page = ""
    private var buildGeneration = 0
    private var cacheBusy = false
    private var lookCategory = 0

    private val generalGalleryPicker = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val localPath = ChatWallpaperController.saveGalleryUriLocally(this, uri, "gen_wallpaper")
            if (localPath != null) {
                ChatWallpaperController.openWallpaperPreview(this, lifecycleScope, "", "General", localPath) {
                    recreate()
                }
            }
        }
    }

    private val dp: Float get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_prefs)
        NativeSettingsData.initialize(this)

        box = findViewById(R.id.pf_box)
        page = intent.getStringExtra("page") ?: "look"
        lookCategory = savedInstanceState?.getInt("lookCategory", 0) ?: 0

        findViewById<View>(R.id.pf_back).setOnClickListener { finish() }
        findViewById<TextView>(R.id.pf_title).setText(titleRes())

        build()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putInt("lookCategory", lookCategory)
        super.onSaveInstanceState(outState)
    }

    private fun titleRes(): Int = when (page) {
        "notif" -> R.string.sec_notifications
        "data" -> R.string.sec_data
        "lang" -> R.string.sec_language
        "about" -> R.string.sec_about
        "server" -> R.string.server_row_label
        else -> R.string.sec_appearance
    }

    private fun build() {
        buildGeneration++
        box.removeAllViews()
        findViewById<LinearLayout>(R.id.pf_tabs).removeAllViews()
        findViewById<View>(R.id.pf_tabs_scroll).visibility = View.GONE
        when (page) {
            "notif" -> buildNotif()
            "data" -> buildData()
            "lang" -> buildLang()
            "about" -> buildAbout()
            "server" -> buildServer()
            else -> buildLook()
        }
        springWalk(box)
        Ui.paintAccent(box)
        Ui.readable(box)
    }

    private fun springWalk(v: View) {
        if (v is android.view.ViewGroup) {
            for (i in 0 until v.childCount) springWalk(v.getChildAt(i))
        }
        if (!v.isClickable) return
        if (v is android.widget.ScrollView || v is android.widget.HorizontalScrollView) return
        if (v is androidx.recyclerview.widget.RecyclerView) return
        if (v is android.widget.Switch || v is androidx.appcompat.widget.SwitchCompat) return
        if (v is android.widget.SeekBar) return
        Ui.press(v)
    }

    // ---------------- building blocks ----------------

    private fun card(): LinearLayout {
        val card = LinearLayout(this)
        card.orientation = LinearLayout.VERTICAL
        Ui.surface(card, R.drawable.card_bg)
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = (12 * dp).toInt()
        lp.marginStart = (10 * dp).toInt()
        lp.marginEnd = (10 * dp).toInt()
        card.layoutParams = lp
        box.addView(card)
        return card
    }

    private fun header(textRes: Int) {
        val tv = TextView(this)
        tv.setText(textRes)
        tv.setTextColor(Ui.accent(this))
        tv.textSize = 13f
        tv.setPadding((16 * dp).toInt(), (16 * dp).toInt(), (16 * dp).toInt(), (2 * dp).toInt())
        box.addView(tv)
    }

    private fun divider(parent: LinearLayout) {
        val v = View(this)
        val lp = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (0.5f * dp).toInt().coerceAtLeast(1))
        lp.marginStart = (16 * dp).toInt()
        v.layoutParams = lp
        v.setBackgroundColor(ContextCompat.getColor(this, R.color.divider))
        parent.addView(v)
    }

    private fun rowBase(parent: LinearLayout): LinearLayout {
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        row.setPadding((16 * dp).toInt(), (14 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        Ui.surface(row, outValue())
        parent.addView(row)
        return row
    }

    private fun outValue(): Int {
        val out = android.util.TypedValue()
        theme.resolveAttribute(android.R.attr.selectableItemBackground, out, true)
        return out.resourceId
    }

    private fun labelBox(row: LinearLayout, title: String, sub: String?): TextView {
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        val t = TextView(this)
        t.text = title
        t.setTextColor(ContextCompat.getColor(this, R.color.text))
        t.textSize = 15.5f
        col.addView(t)
        if (!sub.isNullOrBlank()) {
            val s = TextView(this)
            s.text = sub
            s.setTextColor(ContextCompat.getColor(this, R.color.sub))
            s.textSize = 14f
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = (2 * dp).toInt()
            s.layoutParams = lp
            col.addView(s)
        }
        row.addView(col)
        return t
    }

    private fun toggle(
        parent: LinearLayout,
        title: Int,
        sub: Int?,
        value: Boolean,
        badge: String? = null,
        onChange: (Boolean) -> Unit
    ) {
        val row = rowBase(parent)
        val label = labelBox(row, getString(title), if (sub == null) null else getString(sub))
        if (badge != null) Ui.badgeAfter(label, badge)
        val sw = Switch(this)
        sw.isChecked = value
        Ui.tintSwitch(sw)
        sw.isClickable = false
        sw.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        row.contentDescription = getString(title)
        row.addView(sw)
        row.setOnClickListener {
            sw.isChecked = !sw.isChecked
            Ui.tintSwitch(sw)
            Ui.swell(sw)
            onChange(sw.isChecked)
        }
        Ui.press(row)
    }

    private fun valueRow(parent: LinearLayout, title: String, value: String, sub: String? = null, danger: Boolean = false, onClick: (() -> Unit)? = null) {
        val row = rowBase(parent)
        val t = labelBox(row, title, sub)
        if (danger) t.setTextColor(ContextCompat.getColor(this, R.color.danger))
        if (value.isNotEmpty()) {
            val v = TextView(this)
            Emoji.applyInto(v, value)
            v.setTextColor(ContextCompat.getColor(this, R.color.sub))
            v.textSize = 16f
            v.maxWidth = (132 * dp).toInt()
            v.setPadding((8 * dp).toInt(), 0, 0, 0)
            v.gravity = Gravity.END
            row.addView(v)
        }
        if (onClick != null) {
            row.setOnClickListener { onClick() }
            Ui.press(row)
        } else {
            row.isClickable = false
        }
    }

    private fun choice(
        parent: LinearLayout,
        title: Int,
        selected: Boolean,
        sub: String? = null,
        onPick: () -> Unit
    ) {
        val row = rowBase(parent)
        labelBox(row, getString(title), sub)
        val dot = TextView(this)
        dot.text = if (selected) "\u2713" else ""
        dot.setTextColor(Ui.accent(this))
        dot.textSize = 17f
        row.addView(dot)
        row.setOnClickListener { onPick() }
        Ui.press(row)
    }

    // ---------------- pages ----------------

    private fun buildNotif() {
        val c = card()
        toggle(c, R.string.notif_master_label, null, Store.notificationsEnabled) { v ->
            Store.notificationsEnabled = v
        }
        divider(c)
        toggle(c, R.string.notif_sound_label, null, Store.notifSound) { v -> Store.notifSound = v }
        divider(c)
        toggle(c, R.string.notif_preview_label, R.string.notif_preview_sub, Store.notifPreview) { v ->
            Store.notifPreview = v
        }

        val cb = card()
        toggle(cb, R.string.notif_bg_label, R.string.notif_bg_sub, Store.backgroundDelivery) { v ->
            Store.backgroundDelivery = v
            if (v) {
                NotifyService.start(this)
                Battery.prompt(this)
            } else {
                NotifyService.stop(this)
            }
        }
        divider(cb)
        valueRow(cb, getString(R.string.battery_title), batteryState(), getString(R.string.battery_manual)) {
            Battery.prompt(this, force = true)
        }
        divider(cb)
        valueRow(cb, getString(R.string.notif_test), "", null) {
            if (!Notifier.enabled(this)) {
                Toast.makeText(this, R.string.notif_test_blocked, Toast.LENGTH_LONG).show()
            } else {
                Notifier.ensureChannel(this)
                Notifier.notifyMessage(
                    this, "__test__", getString(R.string.app_name),
                    "", getString(R.string.notif_test_sent)
                )
                Toast.makeText(this, R.string.notif_test_sent, Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun batteryState(): String =
        getString(if (Battery.unrestricted(this)) R.string.battery_ok else R.string.battery_limited)

    private fun buildLook() {
        val root = box
        val tabRow = findViewById<LinearLayout>(R.id.pf_tabs)
        val scroll = findViewById<android.widget.HorizontalScrollView>(R.id.pf_tabs_scroll)
        scroll.visibility = View.VISIBLE
        val names = intArrayOf(R.string.look_interface, R.string.look_colors, R.string.look_wallpaper, R.string.look_chats, R.string.look_advanced)
        val panels = Array(names.size) { LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; root.addView(this) } }
        val tabs = ArrayList<TextView>()
        fun select(index: Int, animate: Boolean) {
            val previous = lookCategory
            lookCategory = index
            panels.forEachIndexed { i, panel ->
                panel.animate().cancel()
                panel.visibility = if (i == index) View.VISIBLE else View.GONE
                panel.alpha = 1f; panel.translationX = 0f
            }
            tabs.forEachIndexed { i, tab ->
                val selected = i == index
                tab.isSelected = selected
                tab.setTextColor(if (selected) Color.WHITE else ContextCompat.getColor(this, R.color.text))
                tab.background = GradientDrawable().apply { cornerRadius = 32 * dp; setColor(if (selected) Ui.accent(this@PrefsActivity) else Color.TRANSPARENT) }
                tab.contentDescription = getString(names[i])
            }
            if (animate && previous != index && Ui.animationsEnabled && (android.os.Build.VERSION.SDK_INT < 26 || android.animation.ValueAnimator.areAnimatorsEnabled())) {
                panels[index].alpha = 0f
                panels[index].translationX = (if (index > previous) 10 else -10) * dp
                panels[index].animate().alpha(1f).translationX(0f).setDuration(220L).setInterpolator(android.view.animation.DecelerateInterpolator()).start()
            }
            if (animate) {
                findViewById<android.widget.ScrollView>(R.id.pf_scroll).scrollTo(0, 0)
                scroll.smoothScrollTo((tabs[index].left - (scroll.width - tabs[index].width) / 2).coerceAtLeast(0), 0)
            }
        }
        names.forEachIndexed { i, label ->
            val tab = TextView(this).apply {
                setText(label); textSize = 14f; gravity = Gravity.CENTER
                setPadding((15 * dp).toInt(), (10 * dp).toInt(), (15 * dp).toInt(), (10 * dp).toInt())
                minimumHeight = (44 * dp).toInt()
                setOnClickListener { select(i, true) }
            }
            tabRow.addView(tab); tabs.add(tab)
        }
        box = panels[0]
        header(R.string.glass_head)
        val cg = card()
        toggle(cg, R.string.glass_label, R.string.glass_sub, Store.glassMode) { v ->
            Store.glassMode = v
            Store.lqAutoCap = 0
            Glass.invalidate()
            Ui.invalidateAccent()
            recreate()
        }
        if (Store.glassMode) {
            divider(cg)
            toggle(cg, R.string.lq_light, R.string.lq_light_sub, Store.lqLight) { v ->
                Store.lqLight = v
                LiquidGlass.invalidate()
            }
            divider(cg)
            glassOpacityRow(cg)
            divider(cg)
            glassBlurRow(cg)

            header(R.string.lq_quality)
            glassQuality(card())
        }

        box = panels[1]
        header(R.string.theme_mode)
        themeRow()

        box = panels[2]
        header(R.string.wallpaper_label)
        paperRow()

        val cPattern = card()
        val isEn = Ui.locale(this).language == "en"
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((16 * dp).toInt(), (10 * dp).toInt(), (16 * dp).toInt(), (10 * dp).toInt())
        }
        val patternLabel = TextView(this).apply {
            val pct = (Store.wallpaperPatternScale * 100).toInt()
            text = (if (isEn) "Pattern Size: " else "اندازه طرح‌های پس‌زمینه: ") + Ui.number(pct.toString()) + "%"
            setTextColor(ContextCompat.getColor(this@PrefsActivity, R.color.text))
            textSize = 14.5f
        }
        val patternSeek = SeekBar(this).apply {
            max = 140
            progress = ((Store.wallpaperPatternScale - 0.6f) / 1.4f * 140).toInt().coerceIn(0, 140)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, prog: Int, fromUser: Boolean) {
                    val sc = 0.6f + (prog / 140f) * 1.4f
                    Store.wallpaperPatternScale = sc
                    val pct = (sc * 100).toInt()
                    patternLabel.text = (if (isEn) "Pattern Size: " else "اندازه طرح‌های پس‌زمینه: ") + Ui.number(pct.toString()) + "%"
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {}
            })
        }
        wrap.addView(patternLabel)
        wrap.addView(patternSeek)
        cPattern.addView(wrap)

        box = panels[3]
        previewCard()
        header(R.string.text_size_label)
        val c2 = card()
        sizeRow(c2)
        divider(c2)
        toggle(c2, R.string.compact_label, R.string.compact_sub, Store.compactMode) { v -> Store.compactMode = v }
        divider(c2)
        toggle(c2, R.string.anim_label, R.string.anim_sub, Store.animationsPref) { v -> Store.animationsPref = v }
        divider(c2)
        toggle(c2, R.string.lq_fx_autoplay, R.string.lq_fx_autoplay_sub, Store.fxAutoplay) { v -> Store.fxAutoplay = v }
        divider(c2)
        toggle(c2, R.string.setting_anim_emojis_title, R.string.setting_anim_emojis_sub, Store.animatedEmojis) { v -> Store.animatedEmojis = v }
        divider(c2)
        toggle(c2, R.string.smart_emoji_suggest_title, R.string.smart_emoji_suggest_sub, Store.smartEmojiSuggest) { v -> Store.smartEmojiSuggest = v }
        divider(c2)
        toggle(c2, R.string.dynamic_island_title, R.string.dynamic_island_sub, Store.dynamicIslandEnabled) { v ->
            Store.dynamicIslandEnabled = v
            recreate()
        }
        if (Store.dynamicIslandEnabled) {
            divider(c2)
            toggle(c2, R.string.dynamic_island_glass_title, R.string.dynamic_island_glass_sub, Store.dynamicIslandGlass) { v ->
                Store.dynamicIslandGlass = v
            }
            divider(c2)
            toggle(c2, R.string.dynamic_island_halo_title, R.string.dynamic_island_halo_sub, Store.dynamicIslandHalo) { v ->
                Store.dynamicIslandHalo = v
            }
            divider(c2)
            toggle(c2, R.string.dynamic_island_groups_title, R.string.dynamic_island_groups_sub, Store.dynamicIslandGroups) { v ->
                Store.dynamicIslandGroups = v
            }
            val audOptions = intArrayOf(
                R.string.dynamic_island_aud_all,
                R.string.dynamic_island_aud_contacts,
                R.string.dynamic_island_aud_selected
            )
            for (i in audOptions.indices) {
                divider(c2)
                choice(c2, audOptions[i], Store.dynamicIslandAudience == i) {
                    Store.dynamicIslandAudience = i
                    if (i == 2) pickIslandSelectedChats()
                    else recreate()
                }
            }
            val islandPositions = intArrayOf(
                R.string.dynamic_island_pos_top,
                R.string.dynamic_island_pos_notch,
                R.string.dynamic_island_pos_deep
            )
            for (i in islandPositions.indices) {
                divider(c2)
                choice(c2, islandPositions[i], Store.dynamicIslandPosition == i) {
                    Store.dynamicIslandPosition = i
                    recreate()
                }
            }
        }
        divider(c2)
        toggle(c2, R.string.emoji_style, R.string.emoji_style_sub, Store.emojiApple) { v ->
            Store.emojiApple = v
            if (v) Emoji.ensure(this@PrefsActivity)
        }
        divider(c2)
        toggle(
            c2, R.string.emoji_set_label, R.string.emoji_set_sub,
            Store.emojiSet == 1
        ) { v ->
            Store.emojiSet = if (v) 1 else 0
            Emoji.clearBitmaps()
            Emoji.ensure(this@PrefsActivity)
            Toast.makeText(
                this@PrefsActivity,
                getString(if (v) R.string.emoji_set_apple_on else R.string.emoji_set_local_on),
                Toast.LENGTH_SHORT
            ).show()
        }
        divider(c2)
        val preloadRow = rowBase(c2)
        val pBox = labelBox(preloadRow, getString(R.string.preload_apple_emojis), getString(R.string.preload_apple_emojis_sub))
        val pBar = android.widget.ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            visibility = View.GONE
            layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (4 * dp).toInt()).apply {
                topMargin = (6 * dp).toInt()
            }
        }
        (pBox.parent as? LinearLayout)?.addView(pBar)

        val pStatus = TextView(this).apply {
            text = ""
            textSize = 12.5f
            setTextColor(Ui.accent(this@PrefsActivity))
            visibility = View.GONE
            setPadding((8 * dp).toInt(), 0, 0, 0)
            gravity = Gravity.END
        }
        preloadRow.addView(pStatus)

        preloadRow.setOnClickListener {
            pBar.visibility = View.VISIBLE
            pStatus.visibility = View.VISIBLE
            pStatus.text = "0%"
            Toast.makeText(this@PrefsActivity, getString(R.string.preload_apple_emojis_start), Toast.LENGTH_SHORT).show()
            Emoji.preloadAll(this@PrefsActivity, onProgress = { loaded, total ->
                if (total > 0) {
                    val pct = (loaded * 100 / total).coerceIn(0, 100)
                    pBar.progress = pct
                    pStatus.text = "$pct%"
                }
            }, onDone = { count ->
                pBar.progress = 100
                pStatus.text = "100%"
                Toast.makeText(
                    this@PrefsActivity,
                    getString(R.string.preload_apple_emojis_done, Presence.faNum(count.toString())),
                    Toast.LENGTH_LONG
                ).show()
            })
        }
        Ui.press(preloadRow)

        header(R.string.bubble_shape)
        val c3 = card()
        val shapes = intArrayOf(R.string.shape_round, R.string.shape_normal, R.string.shape_sharp)
        for (i in shapes.indices) {
            if (i > 0) divider(c3)
            choice(c3, shapes[i], Store.bubbleStyle == i) {
                Store.bubbleStyle = i
                build()
            }
        }

        header(R.string.list_density)
        val c4 = card()
        val dens = intArrayOf(R.string.density_dense, R.string.density_normal, R.string.density_roomy)
        for (i in dens.indices) {
            if (i > 0) divider(c4)
            choice(c4, dens[i], Store.listDensity == i) {
                Store.listDensity = i
                build()
            }
        }

        box = panels[1]
        header(R.string.accent_label)
        val ca = card()
        accentRow(ca)
        divider(ca)
        toggle(ca, R.string.mono_bubble, R.string.mono_bubble_sub, Store.monoBubble) { v ->
            Store.monoBubble = v
            build()
        }

        header(R.string.theme_palette)
        val cp = card()
        themeRow(cp)
        divider(cp)
        choice(cp, R.string.theme_palette_none, Store.themePick == 0) {
            Store.themePick = 0
            Ui.invalidateAccent()
            recreate()
        }

        box = panels[4]
        header(R.string.device_tier)
        val ct = card()
        val tiers = intArrayOf(R.string.tier_auto, R.string.tier_low, R.string.tier_mid, R.string.tier_high)
        for (i in tiers.indices) {
            if (i > 0) divider(ct)
            choice(ct, tiers[i], Store.tierOverride == i) {
                App.applyTier(i)
                build()
            }
        }
        val hint = TextView(this)
        hint.text = getString(R.string.device_tier_sub, tierName(App.detected))
        hint.setTextColor(ContextCompat.getColor(this, R.color.sub))
        hint.textSize = 12.5f
        hint.setPadding((16 * dp).toInt(), (6 * dp).toInt(), (16 * dp).toInt(), (2 * dp).toInt())
        box.addView(hint)

        header(R.string.more_look)
        val c5 = card()
        toggle(c5, R.string.square_avatars, null, Store.squareAvatars) { v -> Store.squareAvatars = v }
        divider(c5)
        toggle(c5, R.string.fullscreen_chat, R.string.fullscreen_chat_sub, Store.fullScreenChat) { v ->
            Store.fullScreenChat = v
        }
        divider(c5)
        toggle(c5, R.string.swipe_back_label, R.string.swipe_back_sub, Store.swipeBack) { v ->
            Store.swipeBack = v
        }
        divider(c5)
        toggle(c5, R.string.toasts_label, R.string.toasts_sub, Store.autoToasts) { v ->
            Store.autoToasts = v
            if (!v) Toast.makeText(this, getString(R.string.toast_tap_hint), Toast.LENGTH_SHORT).show()
        }
        box = root
        select(lookCategory.coerceIn(0, names.lastIndex), false)
    }

    private fun themeRow(parent: LinearLayout) {
        val scroll = android.widget.HorizontalScrollView(this)
        scroll.isHorizontalScrollBarEnabled = false
        scroll.setPadding((14 * dp).toInt(), 0, (14 * dp).toInt(), 0)
        scroll.clipToPadding = true
        scroll.overScrollMode = View.OVER_SCROLL_NEVER
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.setPadding(0, (12 * dp).toInt(), 0, (12 * dp).toInt())

        for (i in Palette.list.indices) {
            val th = Palette.list[i]
            val pick = i + 1
            val col = LinearLayout(this)
            col.orientation = LinearLayout.VERTICAL
            col.gravity = Gravity.CENTER_HORIZONTAL
            val clp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            clp.marginEnd = (10 * dp).toInt()
            col.layoutParams = clp

            val isDark = Ui.isNight(this)
            val tc = th.colors(isDark)

            val card = android.widget.FrameLayout(this)
            val w = (64 * dp).toInt()
            val h = (46 * dp).toInt()
            card.layoutParams = LinearLayout.LayoutParams(w, h)
            val back = android.graphics.drawable.GradientDrawable()
            back.shape = android.graphics.drawable.GradientDrawable.RECTANGLE
            back.cornerRadius = 10 * dp
            back.setColor(tc.bg)
            if (Store.themePick == pick) {
                back.setStroke((2 * dp).toInt(), Ui.accent(this))
            } else {
                back.setStroke((1 * dp).toInt(), ContextCompat.getColor(this, R.color.stroke))
            }
            card.background = back
            card.clipToOutline = true

            fun chip(cw: Int, ch: Int, color: Int, gravity: Int, mx: Int, my: Int, radius: Float): View {
                val v = View(this)
                val lp = android.widget.FrameLayout.LayoutParams(cw, ch, gravity)
                lp.leftMargin = mx; lp.rightMargin = mx
                lp.topMargin = my; lp.bottomMargin = my
                v.layoutParams = lp
                val g = android.graphics.drawable.GradientDrawable()
                g.shape = android.graphics.drawable.GradientDrawable.RECTANGLE
                g.cornerRadius = radius
                g.setColor(color)
                v.background = g
                v.setTag(R.id.tag_accent_skip, true)
                return v
            }

            card.addView(chip((18 * dp).toInt(), h, tc.panel, Gravity.START, 0, 0, 0f))
            card.addView(chip((26 * dp).toInt(), (8 * dp).toInt(), tc.inBub,
                Gravity.START or Gravity.TOP, (22 * dp).toInt(), (8 * dp).toInt(), 4 * dp))
            card.addView(chip((30 * dp).toInt(), (8 * dp).toInt(), tc.outBub,
                Gravity.END or Gravity.TOP, (5 * dp).toInt(), (22 * dp).toInt(), 4 * dp))
            val dot = android.graphics.drawable.GradientDrawable()
            dot.shape = android.graphics.drawable.GradientDrawable.OVAL
            dot.setColor(tc.accent)
            val dv = View(this)
            val dlp = android.widget.FrameLayout.LayoutParams(
                (10 * dp).toInt(), (10 * dp).toInt(), Gravity.START or Gravity.BOTTOM
            )
            dlp.leftMargin = (4 * dp).toInt(); dlp.bottomMargin = (5 * dp).toInt()
            dv.layoutParams = dlp
            dv.background = dot
            dv.setTag(R.id.tag_accent_skip, true)
            card.addView(dv)
            card.setTag(R.id.tag_accent_skip, true)

            val name = TextView(this)
            name.text = th.label
            name.textSize = 11.5f
            name.gravity = Gravity.CENTER
            name.setPadding(0, (5 * dp).toInt(), 0, 0)
            name.setTextColor(
                if (Store.themePick == pick) Ui.accent(this)
                else ContextCompat.getColor(this, R.color.sub)
            )

            col.addView(card)
            col.addView(name)
            col.setOnClickListener {
                Store.themePick = pick
                Store.themeMode = if (th.dark) 2 else 1
                App.applyTheme(Store.themeMode)
                Ui.invalidateAccent()
                Ui.pop(card)
                col.postDelayed({ recreate() }, 160L)
            }
            row.addView(col)
        }
        scroll.addView(row)
        parent.addView(scroll)
    }

    /** horizontal palette of accent colours */
    private fun accentRow(parent: LinearLayout) {
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.CENTER_VERTICAL
        row.setPadding((14 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
        for (i in 0 until Ui.accentCount) {
            val dot = TextView(this)
            val size = (44 * dp).toInt()
            val lp = LinearLayout.LayoutParams(size, size)
            lp.marginEnd = (10 * dp).toInt()
            dot.layoutParams = lp
            val bg = android.graphics.drawable.GradientDrawable()
            bg.shape = android.graphics.drawable.GradientDrawable.OVAL
            bg.setColor(Ui.accentAt(this, i))
            if (Store.accentPick == i) {
                bg.setStroke((2 * dp).toInt(), ContextCompat.getColor(this, R.color.text))
            }
            dot.background = bg
            dot.setTag(R.id.tag_accent_skip, true)
            dot.gravity = Gravity.CENTER
            dot.text = if (Store.accentPick == i) "✓" else ""
            dot.setTextColor(ContextCompat.getColor(this, R.color.white))
            dot.textSize = 15f
            dot.setOnClickListener {
                Store.accentPick = i
                Ui.invalidateAccent()
                Ui.pop(dot)
                dot.postDelayed({ recreate() }, 160L)
            }
            row.addView(dot)
        }
        val scroll = android.widget.HorizontalScrollView(this)
        scroll.isHorizontalScrollBarEnabled = false
        scroll.addView(row)
        parent.addView(scroll)
    }

    private fun tierName(t: Int): String = getString(
        when (t) {
            App.TIER_LOW -> R.string.tier_low
            App.TIER_HIGH -> R.string.tier_high
            else -> R.string.tier_mid
        }
    )

    /** small live sample of the chat bubbles, like the web look page */
    private fun previewCard() {
        header(R.string.look_preview)
        val c = card()
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        wrap.setPadding((14 * dp).toInt(), (14 * dp).toInt(), (14 * dp).toInt(), (14 * dp).toInt())
        val paper = Store.wallpaper
        if (paper.isNotBlank()) {
            try {
                wrap.setBackgroundColor(android.graphics.Color.parseColor(paper))
            } catch (e: Exception) {
                wrap.setBackgroundColor(ContextCompat.getColor(this, R.color.chat_bg))
            }
        } else {
            wrap.setBackgroundColor(ContextCompat.getColor(this, R.color.chat_bg))
        }
        c.addView(wrap)
        wrap.addView(bubble(getString(R.string.look_preview_in), false))
        wrap.addView(bubble(getString(R.string.look_preview_out), true))
    }

    private fun bubble(text: String, out: Boolean): TextView {
        val t = TextView(this)
        t.text = text
        t.tag = "chat_text_sample"
        t.textSize = Store.textSize.toFloat()
        t.setTextColor(ContextCompat.getColor(this, if (out) R.color.on_accent else R.color.text))
        Ui.surface(t, if (out) R.drawable.bubble_out else R.drawable.bubble_in)
        val pad = if (Store.compactMode) 8 else 11
        t.setPadding((13 * dp).toInt(), (pad * dp).toInt(), (13 * dp).toInt(), (pad * dp).toInt())
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.gravity = if (out) Gravity.END else Gravity.START
        lp.topMargin = (5 * dp).toInt()
        t.layoutParams = lp
        return t
    }

    /** three tappable theme cards instead of plain radio rows */
    private fun themeRow() {
        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.setMargins((12 * dp).toInt(), 0, (12 * dp).toInt(), (6 * dp).toInt())
        row.layoutParams = lp
        box.addView(row)

        val modes = listOf(
            Triple(0, R.string.theme_system, R.color.panel2),
            Triple(1, R.string.theme_light, R.color.white),
            Triple(2, R.string.theme_dark, R.color.bubble_in)
        )
        for ((mode, label, swatch) in modes) {
            val cell = LinearLayout(this)
            cell.orientation = LinearLayout.VERTICAL
            cell.gravity = Gravity.CENTER
            val clp = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            clp.setMargins((4 * dp).toInt(), 0, (4 * dp).toInt(), 0)
            cell.layoutParams = clp
            cell.setPadding(0, (10 * dp).toInt(), 0, (10 * dp).toInt())
            val on = Store.themeMode == mode
            val accent = Ui.accent(this)
            Ui.surface(cell, R.drawable.card_bg)
            if (on) Ui.tintBg(cell, (accent and 0x00FFFFFF) or (0x24 shl 24))
            val chip = android.widget.ImageView(this)
            val slp = LinearLayout.LayoutParams((46 * dp).toInt(), (34 * dp).toInt())
            chip.layoutParams = slp
            Ui.surface(chip, R.drawable.pill_glass)
            chip.background.mutate().setColorFilter(
                ContextCompat.getColor(this, swatch), android.graphics.PorterDuff.Mode.SRC_IN
            )
            chip.setPadding((7 * dp).toInt(), (7 * dp).toInt(), (7 * dp).toInt(), (7 * dp).toInt())
            chip.setImageResource(
                when (mode) {
                    1 -> R.drawable.ic_theme_light
                    2 -> R.drawable.ic_theme_dark
                    else -> R.drawable.ic_theme_auto
                }
            )
            chip.setColorFilter(
                when (mode) {
                    1 -> 0xFFF0A62B.toInt()
                    2 -> 0xFFE7ECF3.toInt()
                    else -> accent
                }
            )
            cell.addView(chip)
            if (on) Ui.pop(chip)
            val tv = TextView(this)
            tv.setText(label)
            tv.textSize = 12.5f
            tv.setTypeface(
                tv.typeface,
                if (on) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL
            )
            tv.setTextColor(if (on) accent else ContextCompat.getColor(this, R.color.sub))
            val tlp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            tlp.topMargin = (6 * dp).toInt()
            tv.layoutParams = tlp
            cell.addView(tv)
            cell.setOnClickListener { pickTheme(mode) }
            row.addView(cell)
        }
    }

    /** wallpaper swatches with authentic gradients and preview */
    private fun paperRow() {
        val scroll = android.widget.HorizontalScrollView(this)
        scroll.isHorizontalScrollBarEnabled = false
        val slp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        slp.setMargins((12 * dp).toInt(), 0, (12 * dp).toInt(), (4 * dp).toInt())
        scroll.layoutParams = slp
        box.addView(scroll)

        val row = LinearLayout(this)
        row.orientation = LinearLayout.HORIZONTAL
        scroll.addView(row)

        // Add Gallery Custom Wallpaper Card
        val galleryCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding((6 * dp).toInt(), (6 * dp).toInt(), (6 * dp).toInt(), (6 * dp).toInt())
            val frame = FrameLayout(this@PrefsActivity).apply {
                layoutParams = LinearLayout.LayoutParams((58 * dp).toInt(), (80 * dp).toInt())
                background = GradientDrawable().apply {
                    cornerRadius = 12 * dp
                    setColor(ContextCompat.getColor(this@PrefsActivity, R.color.panel2))
                    setStroke((1 * dp).toInt(), Color.parseColor("#44FFFFFF"))
                }
                val icon = ImageView(this@PrefsActivity).apply {
                    setImageResource(R.drawable.ic_gallery)
                    setColorFilter(Ui.accent(this@PrefsActivity))
                    val pad = (18 * dp).toInt()
                    setPadding(pad, pad, pad, pad)
                }
                addView(icon)
            }
            addView(frame)
            val tv = TextView(this@PrefsActivity).apply {
                text = if (Ui.locale(this@PrefsActivity).language == "en") "Gallery" else "گالری"
                textSize = 11.5f
                setTextColor(Ui.accent(this@PrefsActivity))
                val tlp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = (6 * dp).toInt()
                }
                layoutParams = tlp
            }
            addView(tv)
            Ui.press(this)
            setOnClickListener {
                generalGalleryPicker.launch("image/*")
            }
        }
        row.addView(galleryCard)

        for (item in WallpaperManager.list) {
            val cell = LinearLayout(this)
            cell.orientation = LinearLayout.VERTICAL
            cell.gravity = Gravity.CENTER
            cell.setPadding((6 * dp).toInt(), (6 * dp).toInt(), (6 * dp).toInt(), (6 * dp).toInt())

            val card = android.widget.FrameLayout(this)
            val w = (58 * dp).toInt()
            val h = (80 * dp).toInt()
            card.layoutParams = LinearLayout.LayoutParams(w, h)

            val isSelected = Store.wallpaper == item.id
            val bgDrawable = WallpaperManager.drawableFor(this, item.id, false)
            card.background = bgDrawable
            card.clipToOutline = true
            card.outlineProvider = object : android.view.ViewOutlineProvider() {
                override fun getOutline(view: View, outline: android.graphics.Outline) {
                    outline.setRoundRect(0, 0, view.width, view.height, 12 * dp)
                }
            }
            card.setTag(R.id.tag_accent_skip, true)

            // Outline stroke
            val strokeView = View(this)
            strokeView.layoutParams = android.widget.FrameLayout.LayoutParams(w, h)
            strokeView.background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 12 * dp
                if (isSelected) {
                    setStroke((2.5f * dp).toInt(), Ui.accent(this@PrefsActivity))
                } else {
                    setStroke((1 * dp).toInt(), android.graphics.Color.parseColor("#33FFFFFF"))
                }
            }
            strokeView.setTag(R.id.tag_accent_skip, true)
            card.addView(strokeView)

            if (isSelected) {
                val check = android.widget.ImageView(this).apply {
                    setImageResource(R.drawable.ic_verified)
                    setColorFilter(Ui.accent(this@PrefsActivity))
                    layoutParams = android.widget.FrameLayout.LayoutParams((18 * dp).toInt(), (18 * dp).toInt(), Gravity.CENTER)
                    setTag(R.id.tag_accent_skip, true)
                }
                card.addView(check)
            }

            cell.addView(card)

            val tv = TextView(this)
            tv.setText(item.labelRes)
            tv.textSize = 11.5f
            tv.maxLines = 1
            tv.setTextColor(
                if (isSelected) Ui.accent(this) else ContextCompat.getColor(this, R.color.sub)
            )
            val tlp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            tlp.topMargin = (6 * dp).toInt()
            tv.layoutParams = tlp
            cell.addView(tv)

            cell.setOnClickListener {
                ChatWallpaperController.openWallpaperPreview(this@PrefsActivity, lifecycleScope, "", "General", item.id) {
                    recreate()
                }
            }
            row.addView(cell)
        }

        // Add blur and motion parallax toggles
        val cBlur = card()
        toggle(cBlur, R.string.paper_blur, R.string.paper_blur_sub, Store.wallpaperBlur) { on ->
            Store.wallpaperBlur = on
            recreate()
        }
        divider(cBlur)
        toggle(
            cBlur,
            R.string.paper_motion,
            R.string.paper_motion_sub,
            Store.wallpaperMotion
        ) { on ->
            Store.wallpaperMotion = on
            recreate()
        }

        // Font Switcher
        header(R.string.font_title)
        val cFont = card()
        val fontChoices = listOf(
            Pair("iransans", getString(R.string.font_iransans)),
            Pair("vazirmatn", getString(R.string.font_vazirmatn)),
            Pair("bnazanin", getString(R.string.font_bnazanin))
        )
        fontChoices.forEachIndexed { idx, pair ->
            if (idx > 0) divider(cFont)
            val selected = Store.fontChoice == pair.first
            valueRow(cFont, pair.second, if (selected) "✓" else "", null, false) {
                Store.fontChoice = pair.first
                recreate()
            }
        }

        // Quick Reaction Setting
        header(R.string.quick_reaction_title)
        val cReact = card()
        val currentRx = Store.quickReaction
        valueRow(cReact, getString(R.string.quick_reaction_sub), currentRx, null, false) {
            val emojis = arrayOf(
                "❤️", "👍", "👎", "🔥", "🥰", "👏",
                "😁", "🤔", "🤯", "😱", "🤬", "😢",
                "🎉", "🤩", "🤮", "💩", "🙏", "👌",
                "🕊️", "🤡", "🥱", "🥴", "😍", "🐳",
                "❤️‍🔥", "🌚", "🌭", "💯", "🤣", "⚡", "🍌", "🏆"
            )
            val d = resources.displayMetrics.density
            val scroll = android.widget.ScrollView(this@PrefsActivity)
            val grid = android.widget.GridLayout(this@PrefsActivity)
            grid.columnCount = 6
            val pad = (12 * d).toInt()
            grid.setPadding(pad, pad, pad, pad)
            val cell = (46 * d).toInt()

            val dlg = Ui.AccentBuilder(this@PrefsActivity)
                .setTitle(R.string.quick_reaction_title)
                .setView(scroll)
                .create()

            for (em in emojis) {
                val tv = TextView(this@PrefsActivity)
                tv.textSize = 24f
                tv.gravity = Gravity.CENTER
                val lp = android.widget.GridLayout.LayoutParams()
                lp.width = cell
                lp.height = cell
                tv.layoutParams = lp
                if (em == currentRx) {
                    val bg = android.graphics.drawable.GradientDrawable()
                    bg.cornerRadius = 14 * d
                    bg.setColor((Ui.accent(this@PrefsActivity) and 0x00FFFFFF) or 0x2A000000)
                    bg.setStroke((1.5f * d).toInt(), Ui.accent(this@PrefsActivity))
                    tv.background = bg
                } else {
                    val attr = android.util.TypedValue()
                    theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, attr, true)
                    tv.setBackgroundResource(attr.resourceId)
                }
                Emoji.applyInto(tv, em)
                tv.setOnClickListener {
                    tv.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
                    Store.quickReaction = em
                    dlg.dismiss()
                    recreate()
                }
                grid.addView(tv)
            }
            scroll.addView(grid)
            dlg.show()
        }
        divider(cReact)
        toggle(cReact, R.string.swipe_scale_title, R.string.swipe_scale_sub, Store.liveSwipeScale) {
            Store.liveSwipeScale = it
        }
    }

    private fun sizeRow(parent: LinearLayout) {
        val wrap = LinearLayout(this)
        wrap.orientation = LinearLayout.VERTICAL
        wrap.setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
        parent.addView(wrap)

        val label = TextView(this)
        label.text = getString(R.string.text_size_label) + "  " + Ui.number(Store.textSize.toString())
        label.setTextColor(ContextCompat.getColor(this, R.color.text))
        label.textSize = 15.5f
        wrap.addView(label)

        val sample = TextView(this)
        sample.setText(R.string.message_hint)
        sample.setTextColor(ContextCompat.getColor(this, R.color.sub))
        sample.textSize = Store.textSize.toFloat()
        wrap.addView(sample)

        val bar = SeekBar(this)
        bar.max = 13
        bar.progress = (Store.textSize - 13).coerceIn(0, 13)
        bar.contentDescription = getString(R.string.text_size_label)
        wrap.addView(bar)
        bar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                if (!fromUser) return
                val size = 13 + progress
                Store.textSize = size
                label.text = getString(R.string.text_size_label) + "  " + Ui.number(size.toString())
                sample.textSize = size.toFloat()
                updateChatSamples(box, size.toFloat())
            }

            override fun onStartTrackingTouch(sb: SeekBar?) {}
            override fun onStopTrackingTouch(sb: SeekBar?) {}
        })
    }

    /** v14.0.89: Liquid Glass quality (auto / max / high / balanced / lite) */
    private fun glassQuality(parent: LinearLayout) {
        val opts = intArrayOf(
            LiquidGlass.AUTO, LiquidGlass.MAX, LiquidGlass.HIGH,
            LiquidGlass.BALANCED, LiquidGlass.LITE
        )
        val names = intArrayOf(
            R.string.lq_q_auto, R.string.lq_q_max, R.string.lq_q_high,
            R.string.lq_q_balanced, R.string.lq_q_lite
        )
        val subs = intArrayOf(
            R.string.lq_q_auto_sub, R.string.lq_q_max_sub, R.string.lq_q_high_sub,
            R.string.lq_q_balanced_sub, R.string.lq_q_lite_sub
        )
        val pick = Store.lqQuality
        for (i in opts.indices) {
            if (i > 0) divider(parent)
            val q = opts[i]
            choice(parent, names[i], pick == q, getString(subs[i])) {
                if (Store.lqQuality != q) {
                    Store.lqQuality = q
                    Store.lqAutoCap = 0
                    Glass.invalidate()
                    Ui.invalidateAccent()
                    recreate()
                }
            }
        }
        divider(parent)
        val now = LiquidGlass.tier()
        val nameOf = { t: Int ->
            when (t) {
                LiquidGlass.MAX -> getString(R.string.lq_q_max)
                LiquidGlass.HIGH -> getString(R.string.lq_q_high)
                LiquidGlass.BALANCED -> getString(R.string.lq_q_balanced)
                else -> getString(R.string.lq_q_lite)
            }
        }
        val sb = StringBuilder(getString(R.string.lq_now, nameOf(now)))
        if (pick == LiquidGlass.AUTO && Store.lqAutoCap in LiquidGlass.LITE..LiquidGlass.HIGH &&
            now == Store.lqAutoCap
        ) sb.append(' ').append(getString(R.string.lq_capped))
        val why = when {
            NativeSettingsData.powerSavingEnabled -> getString(R.string.lq_saver)
            !LiquidGlass.supportsBlur() -> getString(R.string.lq_need31)
            !LiquidGlass.supportsLens() -> getString(R.string.lq_need33)
            else -> null
        }
        if (why != null) sb.append('\n').append(why)
        val tv = TextView(this)
        tv.text = sb.toString()
        tv.setTextColor(ContextCompat.getColor(this, R.color.sub))
        tv.textSize = 13.5f
        tv.setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (14 * dp).toInt())
        parent.addView(tv)
    }

    private fun glassBlurRow(parent: LinearLayout) {
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
        }
        val label = TextView(this).apply {
            setTextColor(ContextCompat.getColor(this@PrefsActivity, R.color.text))
            textSize = 15f
            text = getString(R.string.lq_blur_value, Ui.number(Store.lqBlur.toString()))
        }
        val bar = SeekBar(this).apply {
            max = 160
            progress = Store.lqBlur
            contentDescription = getString(R.string.lq_blur_label)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    Store.lqBlur = progress
                    label.text = getString(R.string.lq_blur_value, Ui.number(progress.toString()))
                    Glass.invalidate()
                    Ui.invalidateAccent()
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) { recreate() }
            })
        }
        wrap.addView(label)
        wrap.addView(bar)
        parent.addView(wrap)
    }

    private fun glassOpacityRow(parent: LinearLayout) {
        val isEn = Ui.locale(this).language == "en"
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
        }
        parent.addView(wrap)

        val label = TextView(this).apply {
            text = (if (isEn) "Glass Opacity: " else "شفافیت و پوشش گلس: ") + Ui.number(Store.glassOpacity.toString()) + "%"
            setTextColor(ContextCompat.getColor(this@PrefsActivity, R.color.text))
            textSize = 15f
        }
        wrap.addView(label)

        val bar = SeekBar(this).apply {
            max = 50 // 50 to 100%
            progress = (Store.glassOpacity - 50).coerceIn(0, 50)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (!fromUser) return
                    val op = 50 + progress
                    Store.glassOpacity = op
                    label.text = (if (isEn) "Glass Opacity: " else "شفافیت و پوشش گلس: ") + Ui.number(op.toString()) + "%"
                    Glass.invalidate()
                    Ui.invalidateAccent()
                }
                override fun onStartTrackingTouch(sb: SeekBar?) {}
                override fun onStopTrackingTouch(sb: SeekBar?) {
                    recreate()
                }
            })
        }
        wrap.addView(bar)
    }

    private fun updateChatSamples(view: View, size: Float) {
        if (view is TextView && view.tag == "chat_text_sample") view.textSize = size
        if (view is android.view.ViewGroup) for (i in 0 until view.childCount) updateChatSamples(view.getChildAt(i), size)
    }

    private fun pickIslandSelectedChats() {
        lifecycleScope.launch {
            val list = withContext(Dispatchers.IO) {
                try {
                    val arr = Cache.loadChats(this@PrefsActivity) ?: org.json.JSONArray()
                    val out = ArrayList<Pair<String, String>>()
                    for (i in 0 until arr.length()) {
                        val c = arr.optJSONObject(i) ?: continue
                        out.add(c.optString("id") to (c.optString("title").ifBlank { "گفتگو" }))
                    }
                    out
                } catch (_: Exception) { emptyList() }
            }
            if (list.isEmpty()) {
                recreate()
                return@launch
            }
            val cur = Store.dynamicIslandSelectedChats.toMutableSet()
            val checked = BooleanArray(list.size) { i -> cur.contains(list[i].first) }
            val titles = list.map { it.second }.toTypedArray()
            AlertDialog.Builder(this@PrefsActivity, R.style.AppDialog)
                .setTitle(R.string.dynamic_island_aud_selected)
                .setMultiChoiceItems(titles, checked) { _, which, isChecked ->
                    val id = list[which].first
                    if (isChecked) cur.add(id) else cur.remove(id)
                }
                .setPositiveButton(R.string.save) { _, _ ->
                    Store.dynamicIslandSelectedChats = cur
                    recreate()
                }
                .setNegativeButton(android.R.string.cancel) { _, _ -> recreate() }
                .show()
        }
    }

    private fun pickTheme(mode: Int) {
        if (Store.themeMode == mode) return
        Store.themeMode = mode
        App.applyTheme(mode)
        recreate()
    }

    private fun intSetting(parent: LinearLayout, title: Int, key: String, default: Int,
                           choices: IntArray, label: (Int) -> String, note: Int? = null) {
        val prefs = NativeSettingsData.media(this)
        valueRow(parent, getString(title), label(prefs.getInt(key, default)), note?.let { getString(it) }) {
            val current = prefs.getInt(key, default)
            Ui.AccentBuilder(this).setTitle(title)
                .setSingleChoiceItems(choices.map(label).toTypedArray(), choices.indexOf(current)) { dialog, index ->
                    prefs.edit().putInt(key, choices[index]).apply()
                    dialog.dismiss()
                    build()
                }.setNegativeButton(R.string.cancel, null).show()
        }
    }

    private fun bytes(n: Long): String = Ui.number(android.text.format.Formatter.formatFileSize(this, n))
    private fun days(n: Int): String = if (n <= 0) getString(R.string.ga_never) else getString(R.string.nui_days, Ui.number(n.toString()))

    private fun buildData() {
        val generation = buildGeneration
        val prefs = NativeSettingsData.media(this)
        header(R.string.nui_power_saving)
        val power = card()
        toggle(power, R.string.nui_power_saving, R.string.nui_power_saving_note, NativeSettingsData.powerSavingEnabled) { on ->
            NativeSettingsData.setPowerSaving(this, on)
            Ui.invalidateAccent()
            recreate()
        }

        header(R.string.nui_downloads)
        val downloads = card()
        toggle(downloads, R.string.autodl_label, R.string.autodl_sub, Store.autoDownload) { Store.autoDownload = it }
        divider(downloads)
        toggle(downloads, R.string.nui_auto_save, R.string.nui_auto_save_note, prefs.getBoolean("autoSaveIncoming", false)) {
            prefs.edit().putBoolean("autoSaveIncoming", it).apply()
        }
        divider(downloads)
        toggle(downloads, R.string.nui_wifi_only, null, prefs.getBoolean("autoSaveWifiOnly", true)) {
            prefs.edit().putBoolean("autoSaveWifiOnly", it).apply()
        }
        divider(downloads)
        val mb: (Int) -> String = { value -> if (value <= 0) getString(R.string.media_cap_unlimited) else bytes(value * 1024L * 1024L) }
        intSetting(downloads, R.string.nui_auto_save_max, "autoSaveMaxMb", 64, intArrayOf(8, 16, 32, 64, 128, 256), mb)

        header(R.string.nui_storage_details)
        val usage = card()
        valueRow(usage, getString(R.string.nui_storage_details), getString(R.string.ga_loading))
        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) { NativeSettingsData.storage(applicationContext) }
                if (generation != buildGeneration) return@launch
                usage.removeAllViews()
                valueRow(usage, getString(R.string.cache_size_label), bytes(result.total))
                divider(usage)
                valueRow(usage, getString(R.string.nui_cached_media), bytes(result.media))
                divider(usage)
                valueRow(usage, getString(R.string.nui_cached_messages), bytes(result.messages))
                divider(usage)
                valueRow(usage, getString(R.string.nui_temporary_cache), bytes(result.temporary), getString(R.string.nui_temporary_note))
                divider(usage)
                valueRow(usage, getString(R.string.nui_storage_free), bytes(result.available))
                divider(usage)
                valueRow(usage, getString(R.string.nui_cache_by_chat), Ui.number(result.chats.size.toString()), getString(R.string.nui_chat_cache_note)) {
                    showChatCaches(result.chats)
                }
                Ui.paintAccent(usage)
                Ui.readable(usage)
            } catch (_: Exception) {
                if (generation == buildGeneration) {
                    usage.removeAllViews()
                    valueRow(usage, getString(R.string.nui_load_error), "") { build() }
                }
            }
        }

        header(R.string.nui_cache_limits)
        val limits = card()
        val caps = intArrayOf(256, 512, 1024, 2048, 0)
        valueRow(limits, getString(R.string.media_cap_label), mb(Store.mediaCapMb), getString(R.string.media_cap_sub)) {
            Ui.AccentBuilder(this).setTitle(R.string.media_cap_label)
                .setSingleChoiceItems(caps.map(mb).toTypedArray(), caps.indexOf(Store.mediaCapMb)) { dialog, which ->
                    Store.mediaCapMb = caps[which]; dialog.dismiss(); build()
                }.setNegativeButton(R.string.cancel, null).show()
        }
        divider(limits)
        intSetting(limits, R.string.nui_chat_cache_cap, "chatCacheCapMb", 128, intArrayOf(32, 64, 128, 256, 512), mb)
        divider(limits)
        intSetting(limits, R.string.nui_message_cache_cap, "messageCacheCapMb", 32, intArrayOf(8, 16, 32, 64, 128), mb)
        divider(limits)
        intSetting(limits, R.string.nui_message_cache_rows, "messageCacheRowsPerChat", 400, intArrayOf(100, 200, 400, 800, 1600), { Ui.number(it.toString()) })
        divider(limits)
        intSetting(limits, R.string.nui_media_retention, "cacheTtlDays", 30, intArrayOf(1, 7, 30, 90, 0), { days(it) })
        divider(limits)
        intSetting(limits, R.string.nui_history_retention, "messageCacheTtlDays", 30, intArrayOf(1, 7, 30, 90, 0), { days(it) }, R.string.nui_retention_note)

        header(R.string.nui_retention_by_type)
        val types = card()
        val options = intArrayOf(-1, 1, 7, 30, 90)
        val historyLabel: (Int) -> String = { if (it < 0) getString(R.string.nui_use_global) else days(it) }
        for ((index, type) in listOf("private" to R.string.nui_private_chats, "group" to R.string.nui_groups, "channel" to R.string.nui_channels).withIndex()) {
            if (index > 0) divider(types)
            intSetting(types, type.second, "historyDays." + type.first, -1, options, historyLabel, R.string.nui_type_retention_note)
        }
        val clear = card()
        valueRow(clear, getString(R.string.clear_cache_label), "", getString(R.string.nui_clear_cache_safe)) {
            Ui.AccentBuilder(this).setMessage(R.string.nui_clear_cache_safe)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.clear_cache_label) { _, _ ->
                    runCacheChange { Cache.clear(applicationContext); Media.clearStore(applicationContext) }
                }.show()
        }

        header(R.string.nui_network_usage)
        val traffic = NativeSettingsData.traffic(this)
        val network = card()
        if (traffic.supported) {
            valueRow(network, getString(R.string.nui_received), bytes(traffic.received))
            divider(network)
            valueRow(network, getString(R.string.nui_sent), bytes(traffic.sent))
            divider(network)
            val date = java.text.SimpleDateFormat("d MMM yyyy · HH:mm", Ui.locale(this)).format(java.util.Date(traffic.since))
            valueRow(network, getString(R.string.nui_network_since, Ui.number(date)), "", getString(R.string.nui_network_note))
            divider(network)
            valueRow(network, getString(R.string.nui_network_reset), "") {
                Ui.AccentBuilder(this).setMessage(R.string.nui_network_reset_confirm)
                    .setNegativeButton(R.string.cancel, null)
                    .setPositiveButton(R.string.confirm) { _, _ -> NativeSettingsData.traffic(this, true); build() }.show()
            }
        } else valueRow(network, getString(R.string.nui_network_unavailable), "")
    }

    private fun showChatCaches(chats: List<NativeSettingsData.ChatCache>) {
        if (chats.isEmpty()) {
            Ui.AccentBuilder(this).setMessage(R.string.nui_no_chat_cache).setPositiveButton(R.string.close, null).show()
            return
        }
        val labels = chats.map { row -> row.title.ifBlank { getString(R.string.nui_untitled) } + "\n" +
            bytes(row.bytes) + " · " + getString(R.string.nui_cached_message_count, Ui.number(row.messageCount.toString())) }.toTypedArray()
        Ui.AccentBuilder(this).setTitle(R.string.nui_cache_by_chat).setItems(labels) { _, index ->
            val row = chats[index]
            val include = android.widget.CheckBox(this).apply {
                setText(R.string.nui_clear_chat_attachments); textSize = 14f
                setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), (8 * dp).toInt())
            }
            Ui.AccentBuilder(this).setTitle(row.title.ifBlank { getString(R.string.nui_untitled) })
                .setMessage(R.string.nui_clear_chat_note).setView(include)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.clear_cache_label) { _, _ ->
                    val attachments = include.isChecked
                    runCacheChange { NativeSettingsData.clearChat(applicationContext, row.id, attachments) }
                }.show()
        }.setNegativeButton(R.string.close, null).show()
    }

    private fun runCacheChange(action: () -> Unit) {
        if (cacheBusy) return
        cacheBusy = true
        val scope = Notice.scope()
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { if (Notice.scope() == scope) action() }
                Toast.makeText(this@PrefsActivity, R.string.cache_cleared, Toast.LENGTH_SHORT).show()
                build()
            } catch (_: Exception) {
                Toast.makeText(this@PrefsActivity, R.string.nui_load_error, Toast.LENGTH_LONG).show()
            } finally { cacheBusy = false }
        }
    }

    private fun langLabel(): String = when (Store.lang) {
        "en" -> getString(R.string.lang_en)
        "fa" -> getString(R.string.lang_fa)
        else -> getString(R.string.lang_system)
    }

    private fun pickLanguage() {
        val tags = arrayOf("", "fa", "en")
        val names = arrayOf(getString(R.string.lang_system), getString(R.string.lang_fa), getString(R.string.lang_en))
        val current = tags.indexOf(Store.lang).let { if (it < 0) 0 else it }
        Ui.AccentBuilder(this, R.style.AppDialog)
            .setTitle(R.string.lang_ui_label)
            .setSingleChoiceItems(names, current) { d, which ->
                d.dismiss()
                if (tags[which] != Store.lang) {
                    Store.lang = tags[which]
                    App.applyLang(Store.lang)
                    recreate()
                }
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun buildLang() {
        val c = card()
        toggle(c, R.string.numbers_label, R.string.numbers_sub, Store.faNumbers) { v -> Store.faNumbers = v }
        divider(c)
        valueRow(c, getString(R.string.lang_ui_label), langLabel()) { pickLanguage() }
    }

    private fun buildServer() {
        val c = card()
        valueRow(c, getString(R.string.server_label), Store.server)
        divider(c)
        valueRow(
            c,
            getString(R.string.conn_state_label),
            getString(if (Realtime.isConnected()) R.string.conn_online else R.string.conn_offline)
        )
        divider(c)
        valueRow(c, getString(R.string.about_mode_label), getString(R.string.about_mode_value))
    }

    private fun buildAbout() {
        val c = card()
        valueRow(c, getString(R.string.about_version_label), Ui.number(appVersion()))
        divider(c)
        valueRow(c, getString(R.string.about_api_label), Ui.number("1"))
        divider(c)
        valueRow(c, getString(R.string.about_mode_label), getString(R.string.about_mode_value))
        divider(c)
        valueRow(
            c,
            getString(R.string.about_device_label),
            getString(
                when (App.tier) {
                    App.TIER_LOW -> R.string.tier_low
                    App.TIER_HIGH -> R.string.tier_high
                    else -> R.string.tier_mid
                }
            )
        )
    }

    private fun appVersion(): String {
        return try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        } catch (e: Exception) {
            ""
        }
    }
}
