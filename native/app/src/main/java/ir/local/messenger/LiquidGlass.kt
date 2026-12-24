package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Outline
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.util.AttributeSet
import android.view.FrameMetrics
import android.view.View
import android.view.ViewParent
import android.view.ViewTreeObserver
import android.view.Window
import android.widget.FrameLayout
import androidx.annotation.RequiresApi
import java.lang.ref.WeakReference
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Liquid Glass for the native app (v14.0.89), written from zero.
 *
 * Glass is the navigation layer that floats over the content (chat header,
 * composer, round buttons, bars, the tab bar, panels). The content itself -
 * bubbles, list rows, settings cards - stays solid, as Apple's guidelines ask.
 *
 * Every glass surface is a [Glass.Material]. What it draws depends on the tier:
 *
 *   LITE      a translucent film of the theme colour + rim light (any Android)
 *   BALANCED  + the real content behind it, blurred and saturated (Android 12+)
 *   HIGH      + lensing: the backdrop bends at the bezel like a convex glass
 *               edge (AGSL RuntimeShader, Android 13+)
 *   MAX       + chromatic dispersion on the rim, magnifying small controls,
 *               panels lens too, and the rim light follows the tilt of the phone
 *
 * The backdrop comes from a [GlassSource]: the container of the content that
 * scrolls under the glass (chat wallpaper + messages, the chat list). It
 * records its children into a RenderNode once per frame; every glass host
 * draws that same display list through its own blur/lens RenderEffect, so the
 * content is never rendered to a bitmap and nothing runs on the UI thread
 * beyond a few display-list commands. «auto» watches dropped frames while the
 * backdrop moves and steps down a tier on weak devices.
 */
object LiquidGlass {

    const val AUTO = 0
    const val LITE = 1
    const val BALANCED = 2
    const val HIGH = 3
    const val MAX = 4

    /* ------------------------------------------------------------ tiers */

    private var tierCache = -1

    /** effective tier; 0 when the glass look is off */
    fun tier(): Int {
        val c = tierCache
        if (c >= 0) return c
        val t = compute()
        tierCache = t
        return t
    }

    fun invalidate() {
        tierCache = -1
        light.sync()
        // Rebuild already-registered backdrops when settings change.
        sources.forEach { it.get()?.touchHosts(true) }
    }

    private fun compute(): Int {
        if (!Store.glassMode) return 0
        if (NativeSettingsData.powerSavingEnabled) return LITE
        val pick = Store.lqQuality
        var t = if (pick == AUTO) auto() else pick
        if (t >= HIGH && Build.VERSION.SDK_INT < 33) t = BALANCED
        if (t >= BALANCED && Build.VERSION.SDK_INT < 31) t = LITE
        return t.coerceIn(LITE, MAX)
    }

    /** what «auto» picks on this phone */
    fun auto(): Int {
        val base = when {
            Build.VERSION.SDK_INT >= 33 && App.tier >= App.TIER_HIGH -> HIGH
            Build.VERSION.SDK_INT >= 31 && App.tier >= App.TIER_MID -> BALANCED
            else -> LITE
        }
        val cap = Store.lqAutoCap
        return if (cap in LITE until base) cap else base
    }

    /** the backdrop is live (blurred content behind the glass) */
    fun live(): Boolean = tier() >= BALANCED

    fun lensing(): Boolean = tier() >= HIGH

    fun isMax(): Boolean = tier() >= MAX

    fun supportsBlur(): Boolean = Build.VERSION.SDK_INT >= 31

    fun supportsLens(): Boolean = Build.VERSION.SDK_INT >= 33

    /* ---------------------------------------------------------- sources */

    private val sources = ArrayList<WeakReference<GlassSource>>(2)

    internal fun addSource(s: GlassSource) {
        var i = sources.size - 1
        while (i >= 0) {
            val x = sources[i].get()
            if (x == null) sources.removeAt(i) else if (x === s) return
            i--
        }
        sources.add(WeakReference(s))
    }

    internal fun removeSource(s: GlassSource) {
        var i = sources.size - 1
        while (i >= 0) {
            val x = sources[i].get()
            if (x == null || x === s) sources.removeAt(i)
            i--
        }
    }

    private fun inside(v: View, s: View): Boolean {
        if (v === s) return true
        var p: ViewParent? = v.parent
        while (p != null) {
            if (p === s) return true
            p = p.parent
        }
        return false
    }

    /** the content a host floats over: same window, and the host must not be
     *  part of that content (drawing it into itself would be a cycle) */
    internal fun sourceFor(host: View): GlassSource? {
        if (!live() || !host.isAttachedToWindow) return null
        val root = host.rootView
        for (i in sources.indices.reversed()) {
            val s = sources[i].get() ?: continue
            if (!s.isAttachedToWindow || s.rootView !== root) continue
            if (s.width <= 0 || s.height <= 0 || s.visibility != View.VISIBLE) continue
            if (inside(host, s) || inside(s, host)) continue
            return s
        }
        return null
    }

    /** called by [Glass.Material.draw]; true when the live backdrop was drawn */
    fun drawBackdrop(m: Glass.Material, host: View, canvas: Canvas): Boolean {
        if (Build.VERSION.SDK_INT < 31 || !canvas.isHardwareAccelerated) return false
        val src = sourceFor(host) ?: return false
        return try {
            Lq31.backdrop(m, host, src, canvas)
        } catch (e: Throwable) {
            false
        }
    }

    /* ----------------------------------------------------------- light */

    /** direction toward the light, in screen space (y grows downward) */
    @Volatile var lx = -0.42f
    @Volatile var ly = -0.91f
    /** bumps whenever the light moved, so materials rebuild their rim */
    @Volatile var lightGen = 0

    internal val light = Light()

    internal class Light : SensorEventListener {
        private var sm: SensorManager? = null
        private var on = false
        private var resumed = 0
        private var lastT = 0L
        private var fx = 0f
        private var fy = 0f

        fun resumed(a: Activity) {
            resumed++
            sync(a)
        }

        fun paused() {
            if (resumed > 0) resumed--
            sync()
        }

        fun sync(a: Context? = null) {
            val want = resumed > 0 && Store.lqLight && isMax() && App.animationsEnabled
            if (want == on) return
            try {
                if (want) {
                    val ctx = a ?: App.instanceOrNull ?: return
                    val m = sm ?: (ctx.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager)
                    sm = m
                    val s = m?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
                    on = m.registerListener(this, s, SensorManager.SENSOR_DELAY_UI)
                } else {
                    sm?.unregisterListener(this)
                    on = false
                    if (lx != -0.42f || ly != -0.91f) { lx = -0.42f; ly = -0.91f; lightGen++; touchAll() }
                }
            } catch (e: Throwable) {
                on = false
            }
        }

        override fun onSensorChanged(e: SensorEvent?) {
            if (e == null || e.values.size < 2) return
            val now = SystemClock.uptimeMillis()
            if (now - lastT < 40L) return
            lastT = now
            /* gravity tells where "up" is; the light hangs above, a bit to
               the left, and slides around the rim as the phone tilts */
            fx += (e.values[0] - fx) * 0.25f
            fy += (e.values[1] - fy) * 0.25f
            val g = 9.81f
            val k = (sqrt(fx * fx + fy * fy) / g).coerceIn(0f, 1f)
            var tx = -0.42f * (1f - k) + (fx / g - 0.30f) * k
            var ty = -0.91f * (1f - k) + (-fy / g) * k
            val l = sqrt(tx * tx + ty * ty)
            if (l < 0.05f) return
            tx /= l
            ty /= l
            if (abs(tx - lx) + abs(ty - ly) < 0.035f) return
            lx = tx
            ly = ty
            lightGen++
            touchAll()
        }

        override fun onAccuracyChanged(s: Sensor?, a: Int) {}
    }

    private fun touchAll() {
        for (r in sources) r.get()?.touchHosts(false)
    }

    /* -------------------------------------------------------- watchdog */

    private var fmThread: HandlerThread? = null

    private fun fmHandler(): Handler? {
        if (Build.VERSION.SDK_INT < 24) return null
        var t = fmThread
        if (t == null) {
            t = HandlerThread("lq-frames")
            t.start()
            fmThread = t
        }
        return Handler(t.looper)
    }

    internal fun activityOf(c: Context?): Activity? {
        var x = c
        var n = 0
        while (x != null && n < 8) {
            if (x is Activity) return x
            x = (x as? ContextWrapper)?.baseContext
            n++
        }
        return null
    }

    /** «auto» only: counts the frames that miss their deadline while the
     *  backdrop is moving; a phone that keeps missing them steps down a tier
     *  (remembered, and reset whenever the user picks a quality) */
    internal class Watch(private val src: GlassSource, private val win: Window) {
        private var frames = 0
        private var bad = 0
        private var seenGen = -1
        private val start = SystemClock.uptimeMillis()
        private var budgetNs = 16_666_667L
        private val main = Handler(Looper.getMainLooper())
        @Volatile var stopped = false
        private var listener: Any? = null

        fun begin() {
            if (Build.VERSION.SDK_INT < 24) return
            try {
                val rate = try {
                    @Suppress("DEPRECATION")
                    win.windowManager.defaultDisplay.refreshRate
                } catch (e: Throwable) {
                    60f
                }
                budgetNs = (1_000_000_000.0 / rate.coerceIn(30f, 144f)).toLong()
                val h = fmHandler() ?: return
                val l = Window.OnFrameMetricsAvailableListener { _, fm, _ -> onFrame(fm) }
                win.addOnFrameMetricsAvailableListener(l, h)
                listener = l
            } catch (e: Throwable) {
            }
        }

        fun end() {
            stopped = true
            if (Build.VERSION.SDK_INT < 24) return
            val l = listener as? Window.OnFrameMetricsAvailableListener ?: return
            try {
                win.removeOnFrameMetricsAvailableListener(l)
            } catch (e: Throwable) {
            }
            listener = null
        }

        @RequiresApi(24)
        private fun onFrame(fm: FrameMetrics) {
            if (stopped) return
            if (Store.lqQuality != AUTO || !live()) return
            if (SystemClock.uptimeMillis() - start < 2500L) return
            if (fm.getMetric(FrameMetrics.FIRST_DRAW_FRAME) == 1L) return
            val g = src.gen
            if (g == seenGen) return
            seenGen = g
            frames++
            if (fm.getMetric(FrameMetrics.TOTAL_DURATION) > budgetNs * 3 / 2) bad++
            if (frames < 240) return
            val slow = bad * 100 / frames
            frames = 0
            bad = 0
            if (slow < 28) return
            val now = tier()
            if (now <= LITE) return
            main.post { stepDown(now) }
        }
    }

    private fun stepDown(from: Int) {
        if (Store.lqQuality != AUTO || tier() != from) return
        Store.lqAutoCap = from - 1
        invalidate()
        Glass.invalidate()
        for (r in sources) {
            val s = r.get() ?: continue
            try {
                Ui.reglass(s.rootView)
                s.touchHosts(true)
            } catch (e: Throwable) {
            }
        }
    }

    /* ----------------------------------------------------------- shader */

    /* The lens profile is the same one the web build uses: a convex squircle
       bezel y = (1-(1-u)^4)^(1/4), one refraction (n = 1.5) of a straight
       ray, normalised so the strongest bend - at the very rim - is 1. Rays
       bend toward the centre, so every pixel samples a bit further inside
       and the effect never reads outside the glass. */
    internal const val AGSL = """
uniform shader content;
uniform float2 uSize;
uniform float2 uOff;
uniform float uRadius;
uniform float uBezel;
uniform float uDisp;
uniform float uMag;
uniform float uChroma;
uniform float uSat;
uniform float uBright;

float sdRR(float2 p, float2 b, float r) {
    float2 q = abs(p) - b + float2(r, r);
    return length(max(q, float2(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - r;
}

float bend(float u) {
    float x = clamp(u, 0.004, 0.996);
    float a = 1.0 - x;
    float a4 = a * a * a * a;
    float df = a * a * a * pow(1.0 - a4, -0.75);
    float th = atan(df * 0.85);
    return tan(th - asin(sin(th) / 1.5)) / 1.118;
}

half3 tone(half3 c) {
    half l = dot(c, half3(0.2126, 0.7152, 0.0722));
    half3 s = mix(half3(l, l, l), c, half(uSat)) * half(uBright);
    return clamp(s, half3(0.0, 0.0, 0.0), half3(1.0, 1.0, 1.0));
}

half4 main(float2 xy) {
    float2 hs = uSize * 0.5;
    float2 p = xy - uOff - hs;
    float d = sdRR(p, hs, uRadius);
    float t = -d;
    if (t < -2.0) {
        half4 o = content.eval(xy);
        return half4(tone(o.rgb), o.a);
    }
    float2 off = float2(0.0, 0.0);
    float rim = 0.0;
    if (t > 0.0 && t < uBezel) {
        float e = 0.5;
        float2 g = float2(
            sdRR(p + float2(e, 0.0), hs, uRadius) - sdRR(p - float2(e, 0.0), hs, uRadius),
            sdRR(p + float2(0.0, e), hs, uRadius) - sdRR(p - float2(0.0, e), hs, uRadius));
        float gl = length(g);
        if (gl > 0.00001) {
            off = -(g / gl) * bend(t / uBezel) * uDisp;
        }
        rim = 1.0 - t / uBezel;
    }
    if (uMag > 0.0 && t > 0.0) {
        off -= (p / hs) * uMag;
    }
    if (uChroma > 0.0 && rim > 0.0) {
        float k = uChroma * rim;
        half4 cg = content.eval(xy + off);
        half cr = content.eval(xy + off * (1.0 + k)).r;
        half cb = content.eval(xy + off * (1.0 - k)).b;
        return half4(tone(half3(cr, cg.g, cb)), cg.a);
    }
    half4 c = content.eval(xy + off);
    return half4(tone(c.rgb), c.a);
}
"""
}

/**
 * The content that scrolls under the glass. Use it in XML instead of the
 * FrameLayout that holds the wallpaper and the list.
 *
 * While at least one live glass host shows through it, the children are
 * recorded into one RenderNode that is drawn here and, blurred, inside every
 * host. Any invalidation below (scroll, images, animations) re-renders the
 * hosts' backdrops in the same frame.
 */
class GlassSource @JvmOverloads constructor(
    ctx: Context,
    attrs: AttributeSet? = null,
    defStyle: Int = 0
) : FrameLayout(ctx, attrs, defStyle) {

    /** android.graphics.RenderNode on Android 12+ (typed Any for old phones) */
    internal var node: Any? = null
    internal var gen = 0
    private var recording = false
    private val hosts = ArrayList<WeakReference<View>>(6)
    private val tmpA = IntArray(2)
    private val tmpB = IntArray(2)
    private var watch: LiquidGlass.Watch? = null
    private var preOn = false

    /** a view whose background is painted under the content in the backdrop
     *  (the screen's root: its tint and ambient light show in the glass) */
    var underlay: View? = null

    /** opaque colour under everything, so the blur never sees transparency */
    var underlayColor: Int = 0

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        LiquidGlass.addSource(this)
    }

    override fun onDetachedFromWindow() {
        LiquidGlass.removeSource(this)
        stopWatch()
        if (preOn) {
            try {
                viewTreeObserver.removeOnPreDrawListener(pre)
            } catch (e: Throwable) {
            }
            preOn = false
        }
        hosts.clear()
        if (recording) recording = false
        if (Build.VERSION.SDK_INT >= 31) Lq31.drop(this)
        super.onDetachedFromWindow()
    }

    internal fun register(host: View) {
        var i = hosts.size - 1
        var have = false
        while (i >= 0) {
            val h = hosts[i].get()
            if (h == null || !h.isAttachedToWindow) hosts.removeAt(i) else if (h === host) have = true
            i--
        }
        if (!have) hosts.add(WeakReference(host))
        if (!preOn) {
            try {
                viewTreeObserver.addOnPreDrawListener(pre)
                preOn = true
            } catch (e: Throwable) {
            }
        }
        if (!recording) {
            recording = true
            startWatch()
            invalidate()
        }
    }

    /** true once the display list exists (the first frame only asks for it) */
    internal fun ready(): Boolean = recording && node != null

    internal fun drawChildrenInto(c: Canvas) {
        super.dispatchDraw(c)
    }

    internal fun paintUnderlay(c: Canvas) {
        if (underlayColor != 0) c.drawColor(underlayColor or 0xFF000000.toInt())
        val u = underlay ?: return
        val bg = u.background ?: return
        u.getLocationInWindow(tmpA)
        getLocationInWindow(tmpB)
        val s = c.save()
        c.translate((tmpA[0] - tmpB[0]).toFloat(), (tmpA[1] - tmpB[1]).toFloat())
        try {
            bg.draw(c)
        } catch (e: Throwable) {
        }
        c.restoreToCount(s)
    }

    override fun dispatchDraw(canvas: Canvas) {
        if (recording && Build.VERSION.SDK_INT >= 31 && canvas.isHardwareAccelerated &&
            width > 0 && height > 0 && LiquidGlass.live()
        ) {
            val firstFrame = node == null
            val ok = try {
                Lq31.record(this, canvas)
            } catch (e: Throwable) {
                false
            }
            if (ok) {
                gen++
                // Descendant invalidations already refresh hosts. Only request an
                // additional frame when the source first becomes available;
                // otherwise a host redraw can cause a perpetual redraw loop.
                if (firstFrame) touchHosts(false)
                return
            }
        }
        super.dispatchDraw(canvas)
    }

    override fun onDescendantInvalidated(child: View, target: View) {
        super.onDescendantInvalidated(child, target)
        if (recording) {
            gen++
            touchHosts(false)
        }
    }

    /** a backdrop changed: hosts re-record their (tiny) display lists */
    internal fun touchHosts(force: Boolean) {
        var i = hosts.size - 1
        while (i >= 0) {
            val h = hosts[i].get()
            if (h == null || !h.isAttachedToWindow) {
                hosts.removeAt(i)
            } else {
                if (force) (h.background as? Glass.Material)?.forget()
                h.invalidate()
            }
            i--
        }
    }

    /* hosts that move on their own (slide, spring, translation) need their
       backdrop offset refreshed even when the content did not change */
    private val pre = ViewTreeObserver.OnPreDrawListener {
        if (hosts.isNotEmpty() && recording) {
            getLocationInWindow(tmpB)
            var i = hosts.size - 1
            while (i >= 0) {
                val h = hosts[i].get()
                if (h == null || !h.isAttachedToWindow) {
                    hosts.removeAt(i)
                } else if (h.visibility == View.VISIBLE) {
                    val m = h.background as? Glass.Material
                    if (m != null) {
                        h.getLocationInWindow(tmpA)
                        if (m.movedFrom(tmpB[0] - tmpA[0], tmpB[1] - tmpA[1])) h.invalidate()
                    }
                }
                i--
            }
        }
        true
    }

    private fun startWatch() {
        if (watch != null || Build.VERSION.SDK_INT < 24) return
        if (Store.lqQuality != LiquidGlass.AUTO) return
        val a = LiquidGlass.activityOf(context) ?: return
        val w = a.window ?: return
        val x = LiquidGlass.Watch(this, w)
        x.begin()
        watch = x
    }

    private fun stopWatch() {
        watch?.end()
        watch = null
    }
}

/** everything that needs Android 12+ lives here, so older phones never load it */
@RequiresApi(31)
internal object Lq31 {

    private val tmpA = IntArray(2)
    private val tmpB = IntArray(2)

    class State {
        val outer = RenderNode("lq-glass")
        val inner = RenderNode("lq-backdrop")
        val outline = Outline()
        var gen = -1
        var dx = Int.MIN_VALUE
        var dy = Int.MIN_VALUE
        var w = -1
        var h = -1
        var key = ""
        var shader: Any? = null
    }

    fun record(src: GlassSource, canvas: Canvas): Boolean {
        var n = src.node as? RenderNode
        if (n == null) {
            n = RenderNode("lq-source")
            src.node = n
        }
        val w = src.width
        val h = src.height
        n.setPosition(0, 0, w, h)
        val rc = n.beginRecording(w, h)
        try {
            src.drawChildrenInto(rc)
        } finally {
            n.endRecording()
        }
        canvas.drawRenderNode(n)
        return true
    }

    fun drop(src: GlassSource) {
        try {
            (src.node as? RenderNode)?.discardDisplayList()
        } catch (e: Throwable) {
        }
        src.node = null
    }

    private fun sigmaToRadius(sigma: Float): Float =
        if (sigma <= 0.5f) 0.5f else (sigma - 0.5f) / 0.57735f

    private fun effect(m: Glass.Material, st: State, w: Int, h: Int, margin: Int, d: Float): RenderEffect {
        val panel = m.panel
        val lens = LiquidGlass.lensing() && Build.VERSION.SDK_INT >= 33 && (!panel || LiquidGlass.isMax())
        /* controls: thin frost, the lens does the rest; panels: thick frost */
        val sigmaDp = (if (panel) 26f else if (lens) 5f else 8f) * Store.lqBlur / 100f
        val blur = if (sigmaDp <= 0f) null else {
            val r = sigmaToRadius(sigmaDp * d)
            RenderEffect.createBlurEffect(r, r, Shader.TileMode.CLAMP)
        }
        val sat = if (m.night) 1.65f else 1.9f
        val br = if (m.night) 0.9f else 1.05f
        if (lens) {
            val e = lensEffect(m, st, w, h, margin, d, sat, br)
            if (e != null) return if (blur != null) RenderEffect.createChainEffect(e, blur) else e
        }
        val cm = ColorMatrix()
        cm.setSaturation(sat)
        val sc = ColorMatrix()
        sc.setScale(br, br, br, 1f)
        cm.postConcat(sc)
        return if (blur != null) RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(cm), blur)
        else RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(cm))
    }

    private fun lensEffect(
        m: Glass.Material, st: State, w: Int, h: Int, margin: Int,
        d: Float, sat: Float, br: Float
    ): RenderEffect? {
        if (Build.VERSION.SDK_INT < 33) return null
        return Lq33.lens(m, st, w, h, margin, d, sat, br)
    }

    fun backdrop(m: Glass.Material, host: View, src: GlassSource, canvas: Canvas): Boolean {
        src.register(host)
        val node = src.node as? RenderNode ?: return false
        if (!node.hasDisplayList()) return false
        val b = m.bounds
        val w = b.width()
        val h = b.height()
        if (w <= 0 || h <= 0) return false
        val st = (m.state as? State) ?: State().also { m.state = it }
        host.getLocationInWindow(tmpA)
        src.getLocationInWindow(tmpB)
        val dx = tmpB[0] - tmpA[0]
        val dy = tmpB[1] - tmpA[1]
        val d = host.resources.displayMetrics.density
        val margin = (if (m.panel) 40f * d else 16f * d).toInt()
        val key = "$w:$h:${LiquidGlass.tier()}:${m.night}:${m.radiusFor(w, h)}:${m.epoch}"
        val fresh = key != st.key
        if (fresh) {
            st.inner.setRenderEffect(effect(m, st, w, h, margin, d))
            st.key = key
        }
        val moved = dx != st.dx || dy != st.dy || w != st.w || h != st.h
        if (moved || fresh || st.gen != src.gen || !st.inner.hasDisplayList()) {
            st.inner.setPosition(b.left - margin, b.top - margin, b.right + margin, b.bottom + margin)
            val rc = st.inner.beginRecording(w + margin * 2, h + margin * 2)
            try {
                rc.translate((dx - b.left + margin).toFloat(), (dy - b.top + margin).toFloat())
                src.paintUnderlay(rc)
                rc.drawRenderNode(node)
            } finally {
                st.inner.endRecording()
            }
            st.gen = src.gen
            st.dx = dx
            st.dy = dy
            st.w = w
            st.h = h
        }
        m.bdDx = dx
        m.bdDy = dy
        val round = m.outlineInto(st.outline)
        st.outer.setPosition(0, 0, host.width.coerceAtLeast(b.right), host.height.coerceAtLeast(b.bottom))
        if (round) {
            st.outer.setOutline(st.outline)
            st.outer.setClipToOutline(true)
        } else {
            st.outer.setClipToOutline(false)
        }
        st.outer.setAlpha(m.alphaF)
        val oc = st.outer.beginRecording()
        try {
            if (!round) oc.clipPath(m.clipPath())
            oc.drawRenderNode(st.inner)
        } finally {
            st.outer.endRecording()
        }
        canvas.drawRenderNode(st.outer)
        return true
    }
}

@RequiresApi(33)
internal object Lq33 {
    fun lens(
        m: Glass.Material, st: Lq31.State, w: Int, h: Int, margin: Int,
        d: Float, sat: Float, br: Float
    ): RenderEffect? {
        val sh = (st.shader as? RuntimeShader) ?: try {
            RuntimeShader(LiquidGlass.AGSL).also { st.shader = it }
        } catch (e: Throwable) {
            return null
        }
        val wd = w / d
        val hd = h / d
        val small = min(wd, hd)
        val r = m.radiusFor(w, h).toFloat()
        val rd = r / d
        val bz: Float
        val s: Float
        if (m.panel) {
            bz = (max(rd, 16f) * 0.9f).coerceIn(12f, 26f)
            s = (small * 0.1f).coerceIn(24f, 48f)
        } else {
            bz = (max(min(rd, small / 2f), small * 0.3f) * 0.6f).coerceIn(6f, 16f)
            s = (small * 0.5f).coerceIn(14f, 36f)
        }
        val isMax = LiquidGlass.isMax()
        val boost = if (isMax) 1.25f else 1f
        val mag = if (isMax && m.mag > 0f && small <= 72f) m.mag * s * 0.5f * d else 0f
        return try {
            sh.setFloatUniform("uSize", w.toFloat(), h.toFloat())
            sh.setFloatUniform("uOff", margin.toFloat(), margin.toFloat())
            sh.setFloatUniform("uRadius", r)
            sh.setFloatUniform("uBezel", bz * d)
            sh.setFloatUniform("uDisp", s * 0.5f * d * boost)
            sh.setFloatUniform("uMag", mag)
            sh.setFloatUniform("uChroma", if (isMax) 0.32f else 0f)
            sh.setFloatUniform("uSat", sat)
            sh.setFloatUniform("uBright", br)
            RenderEffect.createRuntimeShaderEffect(sh, "content")
        } catch (e: Throwable) {
            null
        }
    }
}
