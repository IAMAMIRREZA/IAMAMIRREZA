package ir.local.messenger

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.abs

/** Keyframes and durations follow the web registry; only the drawing primitives are native. */
object NativeBubbleEffects {
    private data class Frame(val at: Float, val sx: Float = 1f, val sy: Float = sx,
                             val x: Float = 0f, val y: Float = 0f, val r: Float = 0f,
                             val ry: Float = 0f, val alpha: Float = 1f)
    private fun f(at: Float, sx: Float = 1f, sy: Float = sx, x: Float = 0f, y: Float = 0f,
                  r: Float = 0f, ry: Float = 0f, alpha: Float = 1f) = Frame(at,sx,sy,x,y,r,ry,alpha)
    private fun frames(id: String): Pair<Long, List<Frame>> = when (id) {
        "slam" -> 880L to listOf(f(0f,2.5f,y=-34f,r=-5f,alpha=0f),f(.42f,.92f,r=1.2f),f(.64f,1.035f,r=-.4f),f(.82f,.995f),f(1f))
        "loud" -> 1250L to listOf(f(0f,.35f,alpha=0f),f(.2f,1.42f),f(.28f,1.42f,r=-3.4f),f(.36f,1.42f,r=3.2f),f(.44f,1.41f,r=-2.6f),f(.52f,1.4f,r=1.8f),f(.6f,1.38f,r=-.8f),f(.86f),f(1f))
        "gentle" -> 1750L to listOf(f(0f,.38f,alpha=0f),f(.3f,.55f),f(1f))
        "jelly" -> 1050L to listOf(f(0f,.4f,alpha=0f),f(.24f,1.17f,.85f),f(.4f,.89f,1.11f),f(.56f,1.06f,.95f),f(.72f,.97f,1.03f),f(.86f,1.01f,.99f),f(1f))
        "pop" -> 720L to listOf(f(0f,.15f,alpha=0f),f(.4f,1.24f),f(.62f,.93f),f(.8f,1.03f),f(1f))
        "float" -> 2100L to listOf(f(0f,.92f,y=48f,alpha=0f),f(.34f,1.02f,y=-12f,r=-.5f),f(.55f,y=5f,r=.6f),f(.76f,y=-3f,r=-.3f),f(1f))
        "shake" -> 980L to listOf(f(0f,.7f,alpha=0f),f(.14f,1.06f),f(.23f,1.04f,x=-10f,r=-2.2f),f(.32f,1.04f,x=10f,r=2.2f),f(.41f,1.03f,x=-8f,r=-1.6f),f(.5f,1.02f,x=8f,r=1.6f),f(.61f,1.01f,x=-5f,r=-.8f),f(.73f,x=4f,r=.5f),f(.86f,x=-1.5f),f(1f))
        "glow" -> 2600L to listOf(f(0f,.86f,alpha=0f),f(.4f,1.04f),f(1f),f(1f))
        "flip" -> 1150L to listOf(f(0f,.8f,ry=-100f,alpha=0f),f(.48f,1.03f,ry=18f),f(.7f,ry=-7f),f(.86f,ry=2f),f(1f))
        "shimmer" -> 2400L to listOf(f(0f,.92f,alpha=0f),f(1f))
        else -> 520L to listOf(f(0f,.94f,alpha=0f),f(1f))
    }
    private class Shine(private val mode: String, private val density: Float): Drawable() {
        var t = 0f
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        override fun draw(canvas: Canvas) {
            val w=bounds.width().toFloat(); val h=bounds.height().toFloat()
            if (w<=0f || h<=0f) return
            if (mode == "glow") {
                paint.style=Paint.Style.STROKE; paint.strokeWidth=2f*density
                paint.color=Color.argb((100f*(1f-t)*(0.5f+0.5f*kotlin.math.sin(t*18f))).toInt().coerceIn(0,255),110,210,255)
                canvas.drawRoundRect(2f*density,2f*density,w-2f*density,h-2f*density,14f*density,14f*density,paint)
            } else {
                val x=(t*2.5f%1f)*w*1.8f-w*.4f
                paint.style=Paint.Style.FILL; paint.color=Color.argb((70f*(1f-t)).toInt().coerceIn(0,255),255,255,255)
                canvas.save(); canvas.clipRect(0f,0f,w,h); canvas.skew(-.25f,0f);canvas.drawRect(x,0f,x+12f*density,h,paint);canvas.restore()
            }
        }
        override fun setAlpha(alpha: Int) {} 
        override fun setColorFilter(colorFilter: android.graphics.ColorFilter?) {}
        @Deprecated("Deprecated in Android") override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
    }
    // Per-segment CSS easing, matching imessage-fx.js (linear where omitted).
    private fun easing(id: String, segment: Int): android.animation.TimeInterpolator {
        fun bez(a: Float,b: Float,c: Float,d: Float) = android.view.animation.PathInterpolator(a,b,c,d)
        return when (id) {
            "slam" -> when(segment) { 0 -> bez(.55f,0f,.85f,.35f); 1 -> bez(.2f,.8f,.3f,1f); 2 -> bez(.42f,0f,.58f,1f); 3 -> bez(0f,0f,.58f,1f); else -> LinearInterpolator() }
            "loud" -> when(segment) { 0 -> bez(.2f,.9f,.3f,1.3f); 6 -> bez(.3f,1.35f,.5f,1f); else -> LinearInterpolator() }
            "gentle" -> if(segment == 0) bez(.3f,.1f,.3f,1f) else bez(.16f,1f,.3f,1f)
            "jelly" -> if(segment == 0) bez(.3f,1.5f,.6f,1f) else bez(.42f,0f,.58f,1f)
            "pop" -> if(segment == 0) bez(.3f,1.6f,.5f,1f) else bez(.42f,0f,.58f,1f)
            "float" -> if(segment == 0) bez(.2f,.8f,.3f,1f) else bez(.42f,0f,.58f,1f)
            "shake" -> if(segment == 0) bez(0f,0f,.58f,1f) else LinearInterpolator()
            "glow" -> if(segment == 0) bez(.2f,.9f,.3f,1.2f) else bez(0f,0f,.58f,1f)
            "flip" -> if(segment == 0) bez(.2f,.75f,.3f,1.1f) else bez(.42f,0f,.58f,1f)
            else -> bez(.2f,.8f,.3f,1f)
        }
    }
    fun stop(v: View) {
        (v.getTag(R.id.tag_message_fx) as? ValueAnimator)?.cancel()
        v.setTag(R.id.tag_message_fx,null)
        v.animate().cancel(); v.scaleX=1f;v.scaleY=1f;v.translationX=0f;v.translationY=0f;v.rotation=0f;v.rotationY=0f;v.alpha=1f
    }
    fun play(v: View, id: String) {
        stop(v)
        if (!App.animationsEnabled || NativeSettingsData.powerSavingEnabled) return
        val (duration, points) = frames(id)
        val originalPivotX = v.pivotX; val originalPivotY = v.pivotY
        val loc = IntArray(2); v.getLocationOnScreen(loc)
        v.pivotX = if (loc[0] + v.width / 2 > v.resources.displayMetrics.widthPixels / 2) v.width.toFloat() else 0f
        v.pivotY = v.height.toFloat()
        val curves = (0 until points.size - 1).map { easing(id, it) }
        val d=v.resources.displayMetrics.density
        val overlay = if (id=="glow" || id=="shimmer") Shine(id,d) else null
        overlay?.setBounds(0,0,v.width,v.height)
        if (overlay != null) v.overlay.add(overlay)
        val a=ValueAnimator.ofFloat(0f,1f).apply {
            this.duration=duration; interpolator=LinearInterpolator()
            addUpdateListener { animator ->
                val t=animator.animatedValue as Float
                val motionDuration = when (id) { "glow" -> 700f; "shimmer" -> 520f; else -> duration.toFloat() }
                val motionT = (t * duration / motionDuration).coerceAtMost(1f)
                var i=1; while(i<points.lastIndex && motionT>points[i].at) i++
                val x=points[i-1]; val y=points[i]
                val raw=((motionT-x.at)/(y.at-x.at)).coerceIn(0f,1f)
                val k=curves[i-1].getInterpolation(raw)
                fun lerp(a:Float,b:Float)=a+(b-a)*k
                v.scaleX=lerp(x.sx,y.sx);v.scaleY=lerp(x.sy,y.sy)
                v.translationX=lerp(x.x,y.x)*d;v.translationY=lerp(x.y,y.y)*d
                v.rotation=lerp(x.r,y.r);v.rotationY=lerp(x.ry,y.ry);v.alpha=lerp(x.alpha,y.alpha).coerceIn(0f,1f)
                if (overlay!=null) { overlay.t=t;overlay.invalidateSelf() }
            }
            addListener(object: AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    if (overlay!=null) v.overlay.remove(overlay)
                    if (v.getTag(R.id.tag_message_fx) === animation) {
                        v.setTag(R.id.tag_message_fx,null)
                        v.scaleX=1f;v.scaleY=1f;v.translationX=0f;v.translationY=0f;v.rotation=0f;v.rotationY=0f;v.alpha=1f
                        v.pivotX=originalPivotX;v.pivotY=originalPivotY
                    }
                }
            })
        }
        v.setTag(R.id.tag_message_fx,a);a.start()
    }
}
