package ir.local.messenger

import android.app.Activity
import android.app.Dialog
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Button

object UiExtras14024 {
    private val visible=java.util.WeakHashMap<Activity,Dialog>()
    fun dust(activity:Activity,row:View?) {
        if(row==null||row.width==0||row.height==0||NativeSettingsData.powerSavingEnabled)return
        if(android.provider.Settings.Global.getFloat(activity.contentResolver,android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,1f)==0f)return
        try {
            val w=48;val h=(48f*row.height/row.width).toInt().coerceIn(8,48)
            val sample=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888)
            val canvas=Canvas(sample);canvas.scale(w.toFloat()/row.width,h.toFloat()/row.height);row.draw(canvas)
            val at=IntArray(2);row.getLocationInWindow(at)
            val decor=activity.window.decorView as? ViewGroup?:return
            val particles=object:View(activity){
                val paint=Paint(Paint.ANTI_ALIAS_FLAG);var fraction=0f
                override fun onDraw(c:Canvas){
                    val t=fraction
                    val alphaFactor = if (t < 0.65f) 1f else (1f - (t - 0.65f) / 0.35f)
                    for(y in 0 until h step 2)for(x in 0 until w step 2){
                        val color=sample.getPixel(x,y);if(android.graphics.Color.alpha(color)<20)continue
                        paint.color=color;paint.alpha=(alphaFactor*android.graphics.Color.alpha(color)).toInt().coerceIn(0, 255)
                        val jitter=((x*19+y*31)%27)-13
                        val driftX = t * (70 + jitter * 4)
                        val driftY = -t * 55 + jitter * t * 1.5f
                        c.drawCircle(at[0]+x*row.width.toFloat()/w+driftX, at[1]+y*row.height.toFloat()/h+driftY, (2.2f * (1f - t * 0.6f)).coerceAtLeast(0.5f), paint)
                    }
                }
            }
            particles.layout(0,0,decor.width,decor.height);decor.overlay.add(particles)
            android.animation.ValueAnimator.ofFloat(0f,1f).apply {
                duration=1350;addUpdateListener{particles.fraction=it.animatedValue as Float;particles.invalidate()}
                addListener(object:android.animation.AnimatorListenerAdapter(){override fun onAnimationEnd(animation:android.animation.Animator){decor.overlay.remove(particles);sample.recycle()}});start()
            }
        }catch(_:Exception){}
    }
    /** Persist first. Display only a foreground, same-account announcement, never mark it seen implicitly. */
    fun notice(activity:Activity,data:org.json.JSONObject?=null) {
        data?.let{Notice.enqueue(activity,it)}
        if(activity.isFinishing||activity.isDestroyed||!activity.hasWindowFocus()||visible[activity]?.isShowing==true)return
        val item=Notice.pending(activity).firstOrNull()?:return
        val decor=activity.window.decorView
        if(decor.findViewWithTag<View>("notice-14024")!=null)return
        val scope=Notice.scope();val d=activity.resources.displayMetrics.density
        val dialog=Dialog(activity);dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
        val root=LinearLayout(activity).apply {tag="notice-14024";orientation=LinearLayout.VERTICAL;setPadding((24*d).toInt(),(48*d).toInt(),(24*d).toInt(),(32*d).toInt());setBackgroundColor(Accent.col(activity,R.color.bg))}
        val title=TextView(activity).apply{text=item.optString("title").ifBlank{activity.getString(R.string.announce_title)};textSize=24f;setTextColor(Ui.accent(activity))}
        val body=TextView(activity).apply{text=item.optString("body").ifBlank{item.optString("text")};textSize=17f;setTextColor(Accent.col(activity,R.color.text));setPadding(0,(24*d).toInt(),0,(24*d).toInt())}
        val scroll=android.widget.ScrollView(activity);scroll.addView(body)
        val ok=Button(activity).apply{setText(R.string.announce_ok);minHeight=(52*d).toInt();setOnClickListener{if(scope==Notice.scope())Notice.acknowledge(activity,Notice.idOf(item));dialog.dismiss()}}
        root.addView(title);root.addView(scroll,LinearLayout.LayoutParams(-1,0,1f));root.addView(ok)
        visible[activity]=dialog
        dialog.setOnDismissListener{visible.remove(activity)}
        if(activity is androidx.lifecycle.LifecycleOwner)activity.lifecycle.addObserver(object:androidx.lifecycle.DefaultLifecycleObserver{
            override fun onStop(owner:androidx.lifecycle.LifecycleOwner){dialog.dismiss();activity.lifecycle.removeObserver(this)}
        })
        dialog.setContentView(root);dialog.setCancelable(false);dialog.show();dialog.window?.setLayout(-1,-1)
    }
}
