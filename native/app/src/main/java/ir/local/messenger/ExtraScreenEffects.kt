package ir.local.messenger

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** Native canvas scenes for the additional web effect identifiers.
 * Geometry and particle seeds are reused between frames to avoid per-frame allocations.
 */
class ExtraScreenEffects(ctx: Context, private val name: String, text: String) {
    private val d = ctx.resources.displayMetrics.density
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()
    private val rect = RectF()
    private val colors = intArrayOf(0xffef5777.toInt(),0xfffeca57.toInt(),0xff48dbfb.toInt(),0xff1dd1a1.toInt(),0xffa29bfe.toInt(),0xffff9ff3.toInt())
    private val count = if (App.tier == App.TIER_HIGH) 64 else 36
    private val seeds = FloatArray(count * 4) { i -> (((i * 731 + 319) % 997) / 997f) }
    private val appContext = ctx.applicationContext
    private var emoji: Bitmap? = null
    private var emojiRetry = 0L
    private val emojiCode: String? = if (name == "emojirain") {
        var found: Int? = null
        var index = 0
        while (index < text.length && found == null) {
            val cp = Character.codePointAt(text, index)
            if (cp in 0x1f300..0x1faff) found = cp
            index += Character.charCount(cp)
        }
        val value = found?.let { String(Character.toChars(it)) } ?: "😂"
        Emoji.codeOf(value) ?: Emoji.codeOf("😂")
    } else null
    private fun color(c: Int, alpha: Int) { paint.color = c; paint.alpha = alpha.coerceIn(0,255) }
    fun draw(c: Canvas, progress: Float, w: Float, h: Float, cx: Float, cy: Float) {
        if (w<=0f || h<=0f) return
        val t = progress.coerceIn(0f,1f)
        if (emoji == null && emojiCode != null && android.os.SystemClock.uptimeMillis() >= emojiRetry) {
            emojiRetry = android.os.SystemClock.uptimeMillis() + 250L
            emoji = Emoji.bitmap(appContext, emojiCode, (32*d).toInt())
        }
        val fade = (minOf(t/.12f,1f,(1f-t)/.18f).coerceIn(0f,1f)*230).toInt()
        paint.shader=null;paint.style=Paint.Style.FILL
        when(name) {
            "snow", "petals", "bubbles", "emojirain" -> {
                for(i in 0 until count) {
                    val x0=seeds[i*4];val phase=seeds[i*4+1];val size=seeds[i*4+2];val shift=seeds[i*4+3]
                    val up=name=="bubbles"
                    val p=(phase+t*(if(up)1.3f else 1.1f))%1.18f
                    val x=(x0*w + sin((t*4f+shift*6f).toDouble()).toFloat()*18f*d)
                    val y=if(up) h*(1.1f-p) else h*(p-.08f)
                    val radius=(3f+size*8f)*d
                    when(name) {
                        "snow" -> { color(Color.WHITE,fade); c.drawCircle(x,y,radius*.55f,paint) }
                        "petals" -> { color(if(i%2==0) 0xffffb7ce.toInt() else 0xffffe2ed.toInt(),fade);c.save();c.rotate(t*220f+i*19,x,y);rect.set(x-radius,y-radius*.45f,x+radius,y+radius*.45f);c.drawOval(rect,paint);c.restore() }
                        "bubbles" -> { paint.style=Paint.Style.STROKE;paint.strokeWidth=1.5f*d;color(0xffc6efff.toInt(),fade);c.drawCircle(x,y,radius,paint);paint.style=Paint.Style.FILL;color(Color.WHITE,fade/2);c.drawCircle(x-radius*.3f,y-radius*.3f,radius*.18f,paint) }
                        else -> { val b=emoji; if(b!=null) { val r=(10f+size*12f)*d;rect.set(x-r,y-r,x+r,y+r);color(Color.WHITE,fade);c.drawBitmap(b,null as Rect?,rect,paint) } else { color(colors[i%colors.size],fade);c.drawCircle(x,y,radius,paint) } }
                    }
                }
            }
            "sparkles" -> {
                for(i in 0 until count) {
                    val x=seeds[i*4]*w; val y=seeds[i*4+1]*h
                    val pulse=(.4f+.6f*kotlin.math.abs(sin((t*10+i).toDouble()).toFloat()))
                    val r=(3f+seeds[i*4+2]*11f)*d*pulse
                    color(if(i%3==0) 0xffffd87a.toInt() else Color.WHITE,fade)
                    path.reset();path.moveTo(x,y-r);path.lineTo(x+r*.2f,y-r*.2f);path.lineTo(x+r,y);path.lineTo(x+r*.2f,y+r*.2f);path.lineTo(x,y+r);path.lineTo(x-r*.2f,y+r*.2f);path.lineTo(x-r,y);path.lineTo(x-r*.2f,y-r*.2f);path.close();c.drawPath(path,paint)
                }
            }
            "shockwave" -> {
                paint.style=Paint.Style.STROKE
                for(i in 0..3) { val p=(t*1.4f-i*.15f).coerceIn(0f,1f);if(p<=0f)continue
                    paint.strokeWidth=(7f-5f*p)*d;color(if(i%2==0) Color.WHITE else 0xff80dfff.toInt(),(fade*(1f-p)).toInt());c.drawCircle(cx,cy,p*maxOf(w,h)*.9f,paint) }
            }
            "warp" -> {
                paint.style=Paint.Style.STROKE;paint.strokeCap=Paint.Cap.ROUND
                for(i in 0 until count) { val angle=seeds[i*4]*2f*PI; val p=(seeds[i*4+1]+t*1.8f)%1f
                    val r=p*p*maxOf(w,h);val len=(4f+p*100f)*d
                    val dx=cos(angle).toFloat();val dy=sin(angle).toFloat();paint.strokeWidth=(.7f+p*2f)*d;color(Color.WHITE,(fade*p).toInt());c.drawLine(cx+dx*r,cy+dy*r,cx+dx*(r+len),cy+dy*(r+len),paint) }
            }
            "rainbow" -> {
                paint.style=Paint.Style.STROKE;paint.strokeWidth=12f*d
                val radius=(.1f+.7f*t)*maxOf(w,h)
                for(i in colors.indices) { color(colors[i],fade);c.drawCircle(cx,cy,(radius+i*12f*d).coerceAtLeast(1f),paint) }
            }
            "disco" -> {
                color(0xff120624.toInt(),fade/2);c.drawRect(0f,0f,w,h,paint)
                paint.style=Paint.Style.STROKE;paint.strokeWidth=3f*d
                for(i in 0 until 12) { val angle=(-PI/2)+i*PI/12+sin((t*6+i).toDouble())*.25;val len=maxOf(w,h)*1.5f;color(colors[i%colors.size],fade);c.drawLine(cx,cy,cx+cos(angle).toFloat()*len,cy+sin(angle).toFloat()*len,paint) }
                paint.style=Paint.Style.FILL
                for(i in 0 until 25) { color(colors[i%colors.size],fade/2);c.drawCircle(seeds[i*4%seeds.size]*w,(seeds[(i*4+1)%seeds.size]*h+t*h*.2f)%h,3f*d,paint) }
            }
        }
        paint.style=Paint.Style.FILL;paint.strokeCap=Paint.Cap.BUTT;paint.alpha=255
    }
}
