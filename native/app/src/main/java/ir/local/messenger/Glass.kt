package ir.local.messenger

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.Window
import android.view.WindowManager
import androidx.core.content.ContextCompat

object Glass {


    /**
     * v14.0.89: Liquid Glass, rebuilt. Only the navigation layer is glass
     * (bars, the composer, round buttons, pills, menus, sheets, the tab bar);
     * bubbles, list rows and settings cards are content and stay solid.
     */
    class Spec(
        /** colour of the film */
        val fill: Int,
        /** film alpha when nothing live shows through (lite tier, old phones) */
        val aDark: Float,
        val aLite: Float,
        /** may show the live, blurred content behind it (Android 12+) */
        val live: Boolean = true,
        /** big surface: thicker frost, lensing only on «max» */
        val panel: Boolean = false,
        /** tinted primary action (send, new chat) */
        val accent: Boolean = false,
        /** lens magnification of small round controls on «max» */
        val mag: Float = 0f,
        /** strength of the light under the finger */
        val liK: Float = 0.5f,
        val spotR: Float = 0f,
        /** always a dark film (white glyph on it in both themes) */
        val dark: Boolean = false
    )

    private val CARD = Spec(R.color.card, 0.80f, 0.84f, panel = true, liK = 0.55f)
    private val PANEL = Spec(R.color.panel, 0.84f, 0.88f, panel = true, liK = 0.5f)
    private val MODAL = Spec(R.color.panel, 0.88f, 0.91f, panel = true, liK = 0f)
    private val NAV = Spec(R.color.panel, 0.80f, 0.85f, liK = 0f)
    private val NAV_LIT = Spec(R.color.panel, 0.80f, 0.85f, liK = 1.8f, spotR = 0.85f)
    private val NAV_TAP = Spec(R.color.panel, 0.84f, 0.88f, liK = 0.45f)
    private val ROUND = Spec(R.color.panel2, 0.84f, 0.88f, liK = 0.45f, mag = 0.06f)
    private val JUMP = Spec(R.color.over_media, 0.84f, 0.80f, liK = 0.55f, mag = 0.06f, dark = true)
    private val INPUT = Spec(R.color.panel2, 0.76f, 0.82f, live = false, liK = 0f)
    private val INPUT_TAP = Spec(R.color.panel2, 0.76f, 0.82f, liK = 0.45f)
    private val COMPOSER = Spec(R.color.panel2, 0.80f, 0.85f, liK = 0f)
    private val P_PANEL = Spec(R.color.panel2, 0.86f, 0.90f, panel = true, liK = 0f)
    private val PILL = Spec(R.color.panel2, 0.74f, 0.80f, liK = 0.6f)
    private val DAY = Spec(R.color.panel2, 0.72f, 0.80f, liK = 0f)
    private val MEDIA = Spec(R.color.panel3, 0.76f, 0.82f, live = false, liK = 0.4f)
    private val CONN = Spec(R.color.conn_bg, 0.78f, 0.84f, liK = 0f)
    private val ACT = Spec(R.color.accent, 0.94f, 0.95f, accent = true, mag = 0.06f, liK = 0.8f)
    private val ACT_CHIP = Spec(R.color.accent, 0.92f, 0.94f, accent = true, liK = 0.7f)
    private val SOFT = Spec(R.color.accent_soft, 0.82f, 0.86f, liK = 0.7f)
    private val SOFT_ROUND = Spec(R.color.accent_soft, 0.80f, 0.85f, liK = 0.8f)
    private val OVER = Spec(R.color.over_media, 0.52f, 0.46f, live = false, liK = 0.55f, spotR = 0.70f)
    private val KEY = Spec(R.color.panel2, 0.72f, 0.80f, live = false, liK = 0.85f)
    private val KEY_GHOST = Spec(R.color.panel2, 0.42f, 0.52f, live = false, liK = 0.85f)

    private val SPECS: Map<Int, Spec> = mapOf(
        R.drawable.login_card to CARD,
        R.drawable.loader_card to PANEL,
        R.drawable.pop_card to PANEL,
        R.drawable.pop_pill to PANEL,
        R.drawable.dialog_bg to MODAL,
        R.drawable.sheet_bg to MODAL,
        R.drawable.pill_bar to NAV_TAP,
        R.drawable.pill_head to NAV_TAP,
        R.drawable.pill_glass_head to NAV,
        R.drawable.pill_sel to NAV_TAP,
        R.drawable.tab_bar_bg to NAV_LIT,
        R.drawable.composer_bg to COMPOSER,
        R.drawable.reply_bar_bg to COMPOSER,
        R.drawable.channel_pill_bg to COMPOSER,
        R.drawable.composer_circle_bg to ROUND,
        R.drawable.btn_jump_bottom to JUMP,
        R.drawable.field_bg to INPUT,
        R.drawable.input_bg to INPUT,
        R.drawable.search_bg to INPUT_TAP,
        R.drawable.pill_glass to INPUT_TAP,
        R.drawable.pill_glass_soft to INPUT_TAP,
        R.drawable.chip_off to PILL,
        R.drawable.seg_off to PILL,
        R.drawable.reaction_chip to PILL,
        R.drawable.swipe_pill to PILL,
        R.drawable.rec_dot_bg to PILL,
        R.drawable.day_pill to DAY,
        R.drawable.unread_pill to SOFT,
        R.drawable.media_bg to MEDIA,
        R.drawable.pill_soft to CONN,
        R.drawable.fab_bg to ACT,
        R.drawable.send_circle to ACT,
        R.drawable.btn_bg to ACT,
        R.drawable.btn_accent to ACT,
        R.drawable.chip_on to ACT_CHIP,
        R.drawable.seg_on to ACT_CHIP,
        R.drawable.btn_soft to SOFT,
        R.drawable.btn_tonal to SOFT,
        R.drawable.pill_accent to SOFT,
        R.drawable.grabber to SOFT,
        R.drawable.btn_danger to SOFT,
        R.drawable.tab_pill to SOFT_ROUND,
        R.drawable.circle_action to SOFT_ROUND,
        R.drawable.reaction_chip_on to SOFT_ROUND,
        R.drawable.al_bio_bg to SOFT_ROUND,
        R.drawable.file_circle to SOFT_ROUND,
        R.drawable.circle_danger to SOFT_ROUND,
        R.drawable.al_key_bg to KEY,
        R.drawable.al_key_ghost to KEY_GHOST,
        R.drawable.play_bg to OVER
        /* bubble_*, poll_row_*, quote_bg, card_bg and cell_bg are content:
           they keep their solid fill (Apple: no glass on content) */
    )


    private class Deco(
        val gen: Int,
        val source: Drawable,
        val applied: Drawable,
        val fill: Int = 0
    )

    private var byState: HashMap<Drawable.ConstantState, Spec> = HashMap()
    private var stateGen = -1

    private var onCache = -1

    private var everOn = false
    private var genCache = -1

    private fun gen(ctx: Context): Int {
        if (genCache >= 0) return genCache
        val night = if (dark(ctx)) 1 else 0
        var g = Store.themePick
        g = g * 31 + Store.accentPick
        g = g * 31 + App.tier
        g = g * 31 + night
        g = g * 31 + LiquidGlass.tier()
        g = g * 31 + Store.glassOpacity
        g = g * 31 + Store.lqBlur
        g = g and 0x7FFFFFFF
        genCache = g
        return g
    }

    fun enabled(): Boolean {
        if (onCache < 0) onCache = if (Store.glassMode) 1 else 0
        if (onCache == 1) everOn = true
        return onCache == 1
    }

    fun invalidate() {
        onCache = -1
        genCache = -1
        LiquidGlass.invalidate()
    }

    private fun dark(ctx: Context): Boolean {
        val th = Palette.active()
        if (th != null) return th.dark
        val mode = ctx.resources.configuration.uiMode and
            android.content.res.Configuration.UI_MODE_NIGHT_MASK
        return mode == android.content.res.Configuration.UI_MODE_NIGHT_YES
    }

    private const val SPOT_RING = 0x14233A

    private fun dp(ctx: Context, v: Float): Float =
        v * ctx.resources.displayMetrics.density

    private fun a(color: Int, alpha: Float): Int {
        val k = (alpha.coerceIn(0f, 1f) * 255f + 0.5f).toInt()
        return (color and 0x00FFFFFF) or (k shl 24)
    }

    private fun shapeOf(rd: RippleDrawable): GradientDrawable? {
        val mask = try {
            rd.findDrawableByLayerId(android.R.id.mask)
        } catch (e: Throwable) {
            null
        }
        for (i in 0 until rd.numberOfLayers) {
            val d = try {
                rd.getDrawable(i)
            } catch (e: Throwable) {
                null
            } ?: continue
            if (d === mask) continue
            if (d is GradientDrawable) return d
        }
        return null
    }

    private fun spec(ctx: Context, d: Drawable): Spec? {
        val key = d.constantState ?: return null
        val g = gen(ctx)
        if (g != stateGen) {
            byState = HashMap()
            stateGen = g
            for ((id, sp) in SPECS) {
                val st = try {
                    ContextCompat.getDrawable(ctx, id)?.constantState
                } catch (e: Throwable) {
                    null
                }
                if (st != null) byState[st] = sp
            }
        }
        return byState[key]
    }


    private val ROOT_COLORS = intArrayOf(
        R.color.bg, R.color.chat_bg, R.color.panel2, R.color.panel
    )

    private fun rootish(ctx: Context, raw: Int): Boolean {
        for (c in ROOT_COLORS) {
            if (raw == ContextCompat.getColor(ctx, c)) return true
            if (raw == Accent.col(ctx, c)) return true
        }
        return false
    }

    private fun isRoot(v: View): Boolean {
        val id = v.id
        if (id == android.R.id.content || id == R.id.main_root || id == R.id.chat_root) return true
        val p = v.parent as? View ?: return false
        return p.id == android.R.id.content
    }

    private val PANEL_IDS = intArrayOf(
        R.id.reply_bar, R.id.upload_box, R.id.rec_bar,
        R.id.channel_locked, R.id.composer_box, R.id.emoji_panel,
        /* Second pass: the contact suggestion strip and the message action
           popup are plain panel-coloured containers, so the ColorDrawable
           branch skipped them. */
        R.id.contact_bar,
        /* Third pass: sheet and popup containers. */
        R.id.pop_menu, R.id.pop_wrap, R.id.tab_bar, R.id.tab_row, R.id.quick_row,
        R.id.c_head, R.id.mb_head, R.id.ec_head, R.id.p_header_box
    )

    private fun panelish(v: View): Boolean {
        if (v.getTag(R.id.tag_glass_force) != null) return true
        val id = v.id
        if (id == View.NO_ID) return false
        for (p in PANEL_IDS) if (p == id) return true
        return false
    }

    private fun panelSpec(ctx: Context, raw: Int, id: Int): Spec? {
        val sp = when (raw) {
            ContextCompat.getColor(ctx, R.color.panel), Accent.col(ctx, R.color.panel) -> PANEL
            ContextCompat.getColor(ctx, R.color.panel2), Accent.col(ctx, R.color.panel2) -> COMPOSER
            ContextCompat.getColor(ctx, R.color.card), Accent.col(ctx, R.color.card) -> PANEL
            else -> null
        } ?: return null
        /* the emoji/sticker panel is a big sheet: thick frost, no lens */
        return if (id == R.id.emoji_panel) P_PANEL else sp
    }

    fun decorate(v: View) {
        if (!enabled()) {
            if (everOn) restore(v)
            return
        }
        val bg = v.background ?: return
        if (v.getTag(R.id.tag_accent_skip) != null &&
            v.getTag(R.id.tag_glass_force) == null
        ) return
        val ctx = v.context ?: return
        val g = gen(ctx)
        val old = v.getTag(R.id.tag_glass) as? Deco
        val mine = old != null && old.applied === bg
        if (mine && old!!.gen == g) return
        val same = old != null && !mine &&
            bg.constantState != null && bg.constantState === old.source.constantState
        if (same && old!!.gen == g) {
            v.background = old.applied
            return
        }
        val src = if (mine) old!!.source else bg
        val keep = if (mine || same) old!!.fill else 0
        try {
            if (src is GradientDrawable) {
                val sp = spec(ctx, src) ?: return
                val made = build(ctx, src, sp, keep) ?: return
                v.background = made
                v.setTag(R.id.tag_glass, Deco(g, src, made, keep))
                return
            }
            if (src is RippleDrawable) {
                val sp = spec(ctx, src) ?: return
                val shape = shapeOf(src) ?: return
                val made = build(ctx, shape, sp, keep) ?: return
                v.background = made
                v.setTag(R.id.tag_glass, Deco(g, src, made, keep))
                return
            }
            if (src is ColorDrawable) {
                val raw = src.color
                if (isRoot(v)) {
                    if (!rootish(ctx, raw)) return
                    val env = Env(ctx, Accent.of(ctx, raw), dark(ctx))
                    v.background = env
                    v.setTag(R.id.tag_glass, Deco(g, src, env))
                    return
                }
                if (!panelish(v)) return
                val sp = panelSpec(ctx, raw, v.id) ?: return
                val shape = GradientDrawable()
                shape.shape = GradientDrawable.RECTANGLE
                shape.setColor(raw)
                val made = build(ctx, shape, sp, keep) ?: return
                v.background = made
                v.setTag(R.id.tag_glass, Deco(g, src, made, keep))
            }
        } catch (e: Throwable) {
        }
    }

    private fun restore(v: View) {
        val old = v.getTag(R.id.tag_glass) as? Deco ?: return
        if (v.background === old.applied) v.background = old.source
        v.setTag(R.id.tag_glass, null)
    }

    fun force(v: View?) {
        if (v == null) return
        v.setTag(R.id.tag_glass_force, true)
        decorate(v)
    }

    fun spot(v: View?, nx: Float, ny: Float, level: Float): Boolean {
        val m = v?.background as? Material ?: return false
        return try {
            m.spot(nx, ny, level)
            true
        } catch (e: Throwable) {
            false
        }
    }

    fun strip(v: View?) {
        if (v == null) return
        val old = v.getTag(R.id.tag_glass) as? Deco
        if (old != null) {
            if (v.background === old.applied) v.background = old.source
            v.setTag(R.id.tag_glass, null)
        }
        if (v is android.view.ViewGroup) {
            for (i in 0 until v.childCount) strip(v.getChildAt(i))
        }
    }

    fun owns(d: Drawable?): Boolean = d is Material || d is Env

    fun retint(v: View?, color: Int): Boolean {
        if (v == null || !enabled()) return false
        if (Color.alpha(color) < 250) return false
        val old = v.getTag(R.id.tag_glass) as? Deco ?: return false
        if (old.applied !== v.background) return false
        val src = old.source as? GradientDrawable ?: return false
        val rgb = color or 0xFF000000.toInt()
        val ctx = v.context ?: return false
        val g = gen(ctx)
        if (old.fill == rgb && old.gen == g) return true
        return try {
            val sp = spec(ctx, src) ?: return false
            val made = build(ctx, src, sp, rgb) ?: return false
            v.background = made
            v.setTag(R.id.tag_glass, Deco(g, src, made, rgb))
            true
        } catch (e: Throwable) {
            false
        }
    }


    private fun clone(ctx: Context, src: GradientDrawable): GradientDrawable? {
        val st = src.constantState ?: return null
        return try {
            st.newDrawable(ctx.resources).mutate() as? GradientDrawable
        } catch (e: Throwable) {
            null
        }
    }

    /** the outline of a glass shape, read once from its GradientDrawable
     *  (the getters exist from Android 7; older phones keep a plain hairline) */
    internal class Geom(
        val known: Boolean,
        val oval: Boolean,
        val radius: Float,
        val radii: FloatArray?
    )

    private val NO_GEOM = Geom(false, false, 0f, null)

    private fun geomOf(src: GradientDrawable): Geom {
        if (Build.VERSION.SDK_INT < 24) return NO_GEOM
        return try {
            when (src.shape) {
                GradientDrawable.OVAL -> Geom(true, true, 0f, null)
                GradientDrawable.RECTANGLE -> {
                    val rr: FloatArray? = try {
                        src.cornerRadii
                    } catch (e: Throwable) {
                        null
                    }
                    if (rr != null && rr.size >= 8) {
                        var same = true
                        for (i in 1 until 8) if (Math.abs(rr[i] - rr[0]) > 0.5f) same = false
                        if (same) {
                            Geom(true, false, rr[0], null)
                        } else {
                            Geom(true, false, 0f, rr)
                        }
                    } else {
                        Geom(true, false, src.cornerRadius, null)
                    }
                }
                else -> NO_GEOM
            }
        } catch (e: Throwable) {
            NO_GEOM
        }
    }

    private fun build(ctx: Context, src: GradientDrawable, sp: Spec, override: Int = 0): Drawable? {
        val night = sp.dark || dark(ctx)
        val lowTier = App.tier <= App.TIER_LOW
        val d = ctx.resources.displayMetrics.density

        val base = if (override != 0) override else Accent.col(ctx, sp.fill)
        val opaque = base or 0xFF000000.toInt()
        val of = (Store.glassOpacity / 88f).coerceIn(0.55f, 1.25f)

        /* film over nothing (lite tier, phones before Android 12): it has to
           carry the whole look, so it stays fairly opaque */
        var lite = (if (night) sp.aDark else sp.aLite) * of
        if (Build.VERSION.SDK_INT < 31 || lowTier) lite = (lite + 0.11f).coerceAtMost(0.97f)
        lite = lite.coerceIn(0.45f, 0.98f)

        /* film over the live, blurred content: thin, like the web build
           (controls ~30-40 %, big panels ~60 %, tinted actions stay solid-ish) */
        val liveK = when {
            sp.accent -> if (night) 0.80f else 0.84f
            sp.panel -> if (night) 0.56f else 0.64f
            sp.dark -> 0.50f
            else -> if (night) 0.34f else 0.44f
        }
        val live = (liveK * of).coerceIn(0.16f, 0.94f)

        val geom = geomOf(src)
        val tint = clone(ctx, src) ?: return null
        tint.setColor(a(opaque, lite))
        if (geom.known) {
            tint.setStroke(0, Color.TRANSPARENT)
        } else {
            val hair = if (night) a(Color.WHITE, 0.18f) else a(Color.BLACK, 0.10f)
            tint.setStroke(Math.max(1f, dp(ctx, 0.9f)).toInt(), hair)
        }

        /* rim and sheen, after the web material: bright edge toward the
           light, a softer one on the far side, a faint full edge */
        val acc = sp.accent
        val look = Look(
            hi = a(Color.WHITE, if (acc) 0.55f else if (night) 0.50f else 0.96f),
            lo = a(Color.WHITE, if (acc) 0.20f else if (night) 0.15f else 0.60f),
            edge = a(Color.WHITE, if (acc) 0.16f else if (night) 0.10f else 0.40f),
            sheen = a(Color.WHITE, if (acc) 0.18f else if (night) 0.11f else 0.42f),
            hair = if (night || acc) 0 else a(Color.BLACK, 0.075f),
            filmLite = a(opaque, lite),
            filmLive = a(opaque, live)
        )

        val glow = if (lowTier || sp.liK <= 0f) null else clone(ctx, src)
        if (glow != null) {
            glow.setStroke(0, Color.TRANSPARENT)
            glow.gradientType = GradientDrawable.RADIAL_GRADIENT
            glow.setGradientCenter(0.5f, 0.5f)
            glow.colors = if (night) intArrayOf(
                a(Color.WHITE, 1f),
                a(Color.WHITE, 0.34f),
                a(Color.WHITE, 0f),
                a(Color.WHITE, 0f)
            ) else intArrayOf(
                a(Color.WHITE, 0.92f),
                a(Color.WHITE, 0.30f),
                a(SPOT_RING, 0.45f),
                a(SPOT_RING, 0f)
            )
        }
        val litMax = (if (night) 0.16f else 0.20f) * sp.liK

        val mat = Material(
            tint, glow, geom, look, sp.panel, sp.mag, night, sp.live && !lowTier,
            litMax, sp.spotR, d
        )
        val cf = src.colorFilter
        if (cf != null) mat.colorFilter = cf
        return mat
    }

    internal class Look(
        val hi: Int,
        val lo: Int,
        val edge: Int,
        val sheen: Int,
        val hair: Int,
        val filmLite: Int,
        val filmLive: Int
    )

    /**
     * One glass surface. Draws, bottom to top: the live backdrop (Android 12+,
     * see [LiquidGlass]), the tinted film, a sheen toward the light, the rim
     * (crescents whose thickness follows how much each edge faces the light,
     * like the web build's inset highlights) and the light under the finger.
     */
    class Material internal constructor(
        private val tint: GradientDrawable,
        private val glow: GradientDrawable?,
        private val geom: Geom,
        private val look: Look,
        internal val panel: Boolean,
        internal val mag: Float,
        internal val night: Boolean,
        private val liveOk: Boolean,
        private val litMax: Float,
        private val glowMin: Float,
        private val density: Float
    ) : Drawable() {

        /* live backdrop state, owned by LiquidGlass (an Lq31.State) */
        internal var state: Any? = null
        internal var bdDx = Int.MIN_VALUE
        internal var bdDy = Int.MIN_VALUE
        internal var epoch = 0

        private var lit = 0f
        private var goal = 0f
        private var press = 0f
        private var rest = 0f
        private var alphaMul = 255
        private var filmLive = false

        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val rf = RectF()
        private var shape: Path? = null
        private var hiPath: Path? = null
        private var loPath: Path? = null
        private var edgePath: Path? = null
        private var sheenShader: Shader? = null
        private var builtW = -1
        private var builtH = -1
        private var builtL = Int.MIN_VALUE
        private var builtT = Int.MIN_VALUE
        private var builtLight = -1

        private val tick = object : Runnable {
            override fun run() {
                lit += (goal - lit) * 0.20f
                if (Math.abs(goal - lit) < 0.012f) lit = goal
                invalidateSelf()
                if (lit != goal) scheduleSelf(this, SystemClock.uptimeMillis() + 16L)
            }
        }

        internal val alphaF: Float get() = alphaMul / 255f

        override fun draw(canvas: Canvas) {
            val b = bounds
            if (b.width() <= 0 || b.height() <= 0) return
            var live = false
            if (liveOk && alphaMul > 0 && LiquidGlass.live()) {
                val host = callback as? View
                if (host != null) live = LiquidGlass.drawBackdrop(this, host, canvas)
            }
            if (live != filmLive) {
                filmLive = live
                tint.setColor(if (live) look.filmLive else look.filmLite)
                tint.alpha = alphaMul
            }
            tint.draw(canvas)
            if (geom.known) rim(canvas, b)
            val g = glow
            if (g != null && lit > 0.01f) {
                g.alpha = (litMax * lit * alphaMul).toInt().coerceIn(0, 255)
                g.draw(canvas)
            }
        }

        /* --------------------------------------------------- rim + sheen */

        private fun pathOf(b: android.graphics.Rect, inset: Float): Path {
            val p = Path()
            rf.set(b.left + inset, b.top + inset, b.right - inset, b.bottom - inset)
            if (rf.width() <= 0f || rf.height() <= 0f) return p
            val lim = Math.min(rf.width(), rf.height()) / 2f
            if (geom.oval) {
                p.addOval(rf, Path.Direction.CW)
                return p
            }
            val rr = geom.radii
            if (rr != null && rr.size >= 8) {
                val v = FloatArray(8)
                for (i in 0 until 8) v[i] = (rr[i] - inset).coerceIn(0f, lim)
                p.addRoundRect(rf, v, Path.Direction.CW)
            } else {
                val r = (geom.radius - inset).coerceIn(0f, lim)
                p.addRoundRect(rf, r, r, Path.Direction.CW)
            }
            return p
        }

        /** the part of the shape that is not covered by the shape moved by
         *  (ox, oy): a crescent on the far side of the move */
        private fun crescent(s: Path, ox: Float, oy: Float): Path? {
            return try {
                val moved = Path(s)
                moved.offset(ox, oy)
                val c = Path(s)
                if (!c.op(moved, Path.Op.DIFFERENCE)) null else c
            } catch (e: Throwable) {
                null
            }
        }

        private fun rebuild(b: android.graphics.Rect) {
            val w = b.width()
            val h = b.height()
            val lg = LiquidGlass.lightGen
            if (w == builtW && h == builtH && b.left == builtL && b.top == builtT && lg == builtLight) return
            builtW = w
            builtH = h
            builtL = b.left
            builtT = b.top
            builtLight = lg
            val lx = LiquidGlass.lx
            val ly = LiquidGlass.ly
            val s = pathOf(b, 0f)
            shape = s
            val kHi = 1.35f * density
            val kLo = 1.05f * density
            hiPath = crescent(s, -lx * kHi, -ly * kHi)
            loPath = crescent(s, lx * kLo, ly * kLo)
            edgePath = pathOf(b, 0.3f * density)
            /* the sheen runs along the light in the shape's own proportions,
               so a long pill lights along its whole top edge */
            val cx = b.exactCenterX()
            val cy = b.exactCenterY()
            val hw = w / 2f
            val hh = h / 2f
            val gx = lx / hw
            val gy = ly / hh
            val g2 = gx * gx + gy * gy
            sheenShader = if (g2 > 0f && look.sheen != 0) {
                val t0 = 1.0f / g2
                val t1 = (if (panel) 0.78f else 0.42f) / g2
                LinearGradient(
                    cx + gx * t0, cy + gy * t0, cx + gx * t1, cy + gy * t1,
                    look.sheen, look.sheen and 0x00FFFFFF, Shader.TileMode.CLAMP
                )
            } else null
        }

        private fun fill(c: Canvas, p: Path?, color: Int) {
            if (p == null || color == 0) return
            paint.shader = null
            paint.style = Paint.Style.FILL
            paint.color = color
            paint.alpha = Color.alpha(color) * alphaMul / 255
            c.drawPath(p, paint)
        }

        private fun rim(c: Canvas, b: android.graphics.Rect) {
            rebuild(b)
            val s = shape ?: return
            val sh = sheenShader
            if (sh != null) {
                paint.style = Paint.Style.FILL
                paint.shader = sh
                paint.color = Color.BLACK
                paint.alpha = alphaMul
                c.drawPath(s, paint)
                paint.shader = null
            }
            if (look.hair != 0) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 0.5f * density
                paint.color = look.hair
                paint.alpha = Color.alpha(look.hair) * alphaMul / 255
                edgePath?.let { c.drawPath(it, paint) }
            }
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 0.6f * density
            paint.color = look.edge
            paint.alpha = Color.alpha(look.edge) * alphaMul / 255
            edgePath?.let { c.drawPath(it, paint) }
            fill(c, loPath, look.lo)
            fill(c, hiPath, look.hi)
        }

        /* ------------------------------------------ used by LiquidGlass */

        internal fun radiusFor(w: Int, h: Int): Float {
            val lim = Math.min(w, h) / 2f
            if (geom.oval) return lim
            val rr = geom.radii
            if (rr != null && rr.size >= 8) {
                var m = 0f
                for (x in rr) if (x > m) m = x
                return Math.min(m, lim)
            }
            if (geom.known) return Math.min(geom.radius, lim)
            return Math.min(12f * density, lim)
        }

        /** a clip-capable outline of the shape; false: clip with [clipPath] */
        internal fun outlineInto(o: Outline): Boolean {
            val b = bounds
            val w = b.width()
            val h = b.height()
            if (geom.known) {
                if (geom.oval && Math.abs(w - h) > 1) return false
                if (geom.radii != null) return false
                o.setRoundRect(b, radiusFor(w, h))
                return true
            }
            tint.getOutline(o)
            return o.canClip()
        }

        internal fun clipPath(): Path {
            val b = bounds
            if (shape == null || builtW != b.width() || builtH != b.height() ||
                builtL != b.left || builtT != b.top
            ) rebuild(b)
            return shape ?: pathOf(b, 0f)
        }

        /** the content moved under the glass since the last backdrop */
        internal fun movedFrom(dx: Int, dy: Int): Boolean =
            state != null && (dx != bdDx || dy != bdDy)

        /** rebuild the backdrop effect on the next frame */
        internal fun forget() {
            epoch++
            bdDx = Int.MIN_VALUE
            bdDy = Int.MIN_VALUE
        }

        /* -------------------------------------------------- drawable */

        override fun onBoundsChange(b: android.graphics.Rect) {
            tint.bounds = b
            glow?.bounds = b
            val big = Math.max(b.width(), b.height()).toFloat()
            if (big > 0f) {
                val small = Math.min(b.width(), b.height()).toFloat()
                glow?.gradientRadius =
                    if (glowMin > 0f && small > 0f) small * glowMin else big * 0.32f
            }
        }

        override fun getOutline(outline: Outline) = tint.getOutline(outline)

        override fun getPadding(padding: android.graphics.Rect): Boolean = tint.getPadding(padding)

        override fun getIntrinsicWidth(): Int = tint.intrinsicWidth

        override fun getIntrinsicHeight(): Int = tint.intrinsicHeight

        override fun isStateful(): Boolean = glow != null

        override fun onStateChange(state: IntArray): Boolean {
            if (glow == null) return false
            var pressed = false
            var focused = false
            for (s in state) {
                if (s == android.R.attr.state_pressed) pressed = true
                if (s == android.R.attr.state_focused) focused = true
            }
            press = if (pressed) 1f else if (focused) 0.55f else 0f
            return aim()
        }

        fun spot(nx: Float, ny: Float, level: Float) {
            val g = glow ?: return
            g.setGradientCenter(nx.coerceIn(-0.25f, 1.25f), ny.coerceIn(-0.25f, 1.25f))
            val next = level.coerceIn(0f, 1f)
            if (next == rest) {
                if (lit > 0.01f) invalidateSelf()
                return
            }
            rest = next
            aim()
        }

        private fun aim(): Boolean {
            if (glow == null) return false
            val next = Math.max(press, rest)
            if (next == goal) return false
            goal = next
            if (!App.animationsEnabled) {
                lit = next
                invalidateSelf()
                return true
            }
            unscheduleSelf(tick)
            scheduleSelf(tick, SystemClock.uptimeMillis() + 16L)
            return true
        }

        override fun jumpToCurrentState() {
            unscheduleSelf(tick)
            lit = goal
            invalidateSelf()
        }

        override fun setHotspot(x: Float, y: Float) {
            val g = glow ?: return
            val b = bounds
            if (b.width() <= 0 || b.height() <= 0) return
            g.setGradientCenter(
                ((x - b.left) / b.width()).coerceIn(-0.25f, 1.25f),
                ((y - b.top) / b.height()).coerceIn(-0.25f, 1.25f)
            )
            if (lit > 0.01f) invalidateSelf()
        }

        override fun setAlpha(alpha: Int) {
            if (alphaMul == alpha) return
            alphaMul = alpha
            tint.alpha = alpha
            invalidateSelf()
        }

        override fun getAlpha(): Int = alphaMul

        override fun setColorFilter(cf: ColorFilter?) {
            tint.colorFilter = cf
            invalidateSelf()
        }

        override fun setTintList(list: android.content.res.ColorStateList?) {}

        override fun setTint(tintColor: Int) {}

        override fun getOpacity(): Int = android.graphics.PixelFormat.TRANSLUCENT
    }


    class Env(ctx: Context, raw: Int, private val night: Boolean) : Drawable() {

        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private val base = raw or 0xFF000000.toInt()
        private val tone = Ui.accent(ctx)
        private val warm = Ui.mixTone(tone, 0.42f)
        private val lean = App.tier <= App.TIER_LOW

        /* the ambient light is also painted under every live glass backdrop,
           so the gradients are made once per size, not once per frame */
        private val shaders = arrayOfNulls<Shader>(3)
        private val cx = FloatArray(3)
        private val cy = FloatArray(3)
        private val rad = FloatArray(3)

        private fun blob(i: Int, x: Float, y: Float, r: Float, alpha: Int, color: Int) {
            cx[i] = x
            cy[i] = y
            rad[i] = r
            shaders[i] = if (r <= 0f) null else RadialGradient(
                x, y, r,
                (color and 0x00FFFFFF) or (alpha shl 24),
                color and 0x00FFFFFF,
                Shader.TileMode.CLAMP
            )
        }

        override fun onBoundsChange(b: android.graphics.Rect) {
            val w = b.width().toFloat()
            val h = b.height().toFloat()
            for (i in 0 until 3) shaders[i] = null
            if (w <= 0f || h <= 0f) return
            blob(0, b.left + w * 0.86f, b.top + h * 0.13f, w * 0.80f, if (night) 0x2C else 0x20, tone)
            blob(1, b.left + w * 0.08f, b.top + h * 0.82f, w * 0.68f, if (night) 0x24 else 0x1A, warm)
            if (!lean) {
                blob(2, b.left + w * 0.46f, b.top + h * 0.47f, w * 0.52f, if (night) 0x16 else 0x12, tone)
            }
        }

        override fun draw(canvas: Canvas) {
            val b = bounds
            if (b.width() <= 0 || b.height() <= 0) return
            paint.shader = null
            paint.color = base
            canvas.drawRect(b, paint)
            for (i in 0 until 3) {
                val sh = shaders[i] ?: continue
                paint.shader = sh
                canvas.drawCircle(cx[i], cy[i], rad[i], paint)
            }
            paint.shader = null
        }

        override fun setAlpha(alpha: Int) {}

        override fun setColorFilter(cf: ColorFilter?) {}

        override fun setTintList(tint: android.content.res.ColorStateList?) {}

        override fun setTint(tintColor: Int) {}

        override fun getOpacity(): Int = android.graphics.PixelFormat.OPAQUE
    }


    fun blurWindow(w: Window?) {
        if (w == null || !enabled()) return
        if (Build.VERSION.SDK_INT < 31 || !LiquidGlass.live()) return
        try {
            val blur = Store.lqBlur / 100f
            w.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
            val lp = w.attributes
            lp.blurBehindRadius = dp(w.context, 26f * blur).toInt()
            w.attributes = lp
            w.setBackgroundBlurRadius(dp(w.context, 34f * blur).toInt())
            w.setDimAmount(0.18f)
        } catch (e: Throwable) {
        }
    }


    fun bloom(host: View?, screenX: Float, screenY: Float, size: Float) {
        if (host == null || !enabled()) return
        if (!App.animationsEnabled) return
        if (App.tier <= App.TIER_LOW) return
        try {
            val root = host.rootView as? android.view.ViewGroup ?: return
            val loc = IntArray(2)
            root.getLocationOnScreen(loc)
            val d = Bloom(dark(host.context), screenX - loc[0], screenY - loc[1], size)
            root.overlay.add(d)
            d.play(root)
        } catch (e: Throwable) {
        }
    }

    private class Bloom(
        private val night: Boolean,
        private val cx: Float,
        private val cy: Float,
        private val max: Float
    ) : Drawable() {
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        private var t = 0f
        private var start = 0L
        private var host: View? = null

        init {
            if (night && Build.VERSION.SDK_INT >= 29) {
                try {
                    paint.blendMode = android.graphics.BlendMode.SCREEN
                } catch (e: Throwable) {
                }
            }
        }

        fun play(v: View) {
            host = v
            start = SystemClock.uptimeMillis()
            v.postOnAnimation(step)
        }

        private val step = object : Runnable {
            override fun run() {
                val v = host ?: return
                val dt = (SystemClock.uptimeMillis() - start).toFloat() / 600f
                t = if (dt < 0f) 0f else if (dt > 1f) 1f else dt
                invalidateSelf()
                if (t >= 1f) {
                    try {
                        (v.rootView as? android.view.ViewGroup)?.overlay?.remove(this@Bloom)
                    } catch (e: Throwable) {
                    }
                    host = null
                } else {
                    v.postOnAnimation(this)
                }
            }
        }

        override fun draw(canvas: Canvas) {
            val k = 1f - t
            val e = 1f - k * k * k
            val r = (0.16f + 0.52f * e) * max
            if (r <= 1f) return
            val fade = if (t < 0.14f) t / 0.14f else 1f - (t - 0.14f) / 0.86f
            var core = ((if (night) 0.34f else 0.82f) * fade * 255f).toInt()
            if (core > 255) core = 255
            if (core <= 0) return
            val mid = (core * 0.42f).toInt()
            paint.shader = RadialGradient(
                cx, cy, r,
                intArrayOf(
                    Color.argb(core, 255, 255, 255),
                    Color.argb(mid, 255, 255, 255),
                    Color.argb(0, 255, 255, 255)
                ),
                floatArrayOf(0f, 0.40f, 0.72f),
                Shader.TileMode.CLAMP
            )
            canvas.drawCircle(cx, cy, r, paint)
        }

        override fun setAlpha(alpha: Int) {}

        override fun setColorFilter(cf: ColorFilter?) {}

        override fun getOpacity(): Int = android.graphics.PixelFormat.TRANSLUCENT
    }
}
