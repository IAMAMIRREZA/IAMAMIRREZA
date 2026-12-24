package ir.local.messenger

import android.app.Dialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.Window
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Account-scoped contact and forwarding sheets. Merely opening a card creates no chat. */
object ShareUi14024 {
    private fun text(ctx:Context,en:String,fa:String)=NativeMediaText.text(ctx,en,fa)
    private fun visits(ctx:Context)=ctx.getSharedPreferences("messenger.recent.v1."+Notice.scope(),Context.MODE_PRIVATE)
    fun visit(ctx:Context,chatId:String){if(chatId.isNotBlank())visits(ctx).edit().putLong(chatId,System.currentTimeMillis()).apply()}
    fun recent(ctx:Context):List<JSONObject> {
        val rows=Cache.loadChats(ctx)?:return emptyList();val prefs=visits(ctx)
        return (0 until rows.length()).mapNotNull{rows.optJSONObject(it)}.filter{!ChatLock.hidden(ctx,it.optString("id"))}.sortedByDescending{
            maxOf(prefs.getLong(it.optString("id"),0L),it.optJSONObject("last")?.optLong("at",0L)?:0L)
        }
    }
    private class Sheet(val dialog:Dialog,val body:LinearLayout,val actions:LinearLayout)
    private fun sheet(a:AppCompatActivity,title:String):Sheet {
        val d=a.resources.displayMetrics.density
        fun px(v:Int)=(v*d).toInt()
        val dialog=Dialog(a);dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val root=LinearLayout(a).apply{
            orientation=LinearLayout.VERTICAL;setPadding(px(20),px(12),px(20),px(20))
            background=GradientDrawable().apply{setColor(Accent.col(a,R.color.panel));cornerRadius=24*d}
        }
        val handle=View(a).apply{background=GradientDrawable().apply{setColor(Accent.col(a,R.color.sub));cornerRadius=3*d}}
        root.addView(handle,LinearLayout.LayoutParams(px(36),px(4)).apply{gravity=Gravity.CENTER_HORIZONTAL;bottomMargin=px(18)})
        root.addView(TextView(a).apply{text=title;textSize=20f;setTypeface(typeface,Typeface.BOLD);setTextColor(Accent.col(a,R.color.text));setPadding(0,0,0,px(14))})
        val body=LinearLayout(a).apply{orientation=LinearLayout.VERTICAL}
        val scroll=ScrollView(a).apply{isFillViewport=false;addView(body)}
        root.addView(scroll,LinearLayout.LayoutParams(-1,-2))
        val actions=LinearLayout(a).apply{orientation=LinearLayout.VERTICAL;setPadding(0,px(10),0,0)}
        root.addView(actions)
        dialog.setContentView(root);dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setGravity(Gravity.BOTTOM)
        if(a.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE !=0)dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        dialog.setOnShowListener{dialog.window?.setLayout(-1,-2);root.post{
            val max=(a.resources.displayMetrics.heightPixels*.6f).toInt()
            if(scroll.height>max)scroll.layoutParams=scroll.layoutParams.apply{height=max}
        }}
        a.lifecycle.addObserver(object:DefaultLifecycleObserver{override fun onStop(owner:LifecycleOwner){dialog.dismiss();a.lifecycle.removeObserver(this)}})
        return Sheet(dialog,body,actions)
    }
    private fun button(a:AppCompatActivity,box:LinearLayout,label:String,isPrimary:Boolean=false,action:()->Unit):TextView {
        val d=a.resources.displayMetrics.density
        fun px(v:Int)=(v*d).toInt()
        val tv=TextView(a).apply {
            text=label
            textSize=15f
            setTypeface(typeface, Typeface.BOLD)
            gravity=Gravity.CENTER
            minHeight=px(46)
            isClickable=true
            isFocusable=true
            setPadding(px(16), px(10), px(16), px(10))
            if (isPrimary) {
                setTextColor(android.graphics.Color.WHITE)
                background=GradientDrawable().apply {
                    cornerRadius=14f*d
                    setColor(Ui.accent(a))
                }
            } else {
                setTextColor(Ui.accent(a))
                background=GradientDrawable().apply {
                    cornerRadius=14f*d
                    setColor(Accent.col(a, R.color.panel2))
                    setStroke(px(1), Accent.col(a, R.color.divider))
                }
            }
            Ui.press(this)
            setOnClickListener { action() }
        }
        val lp=LinearLayout.LayoutParams(-1,-2).apply {
            bottomMargin=px(8)
        }
        box.addView(tv,lp)
        return tv
    }
    fun contact(a:AppCompatActivity,known:JSONObject) {
        val userId=known.optString("id");if(userId.isBlank())return
        val scope=Notice.scope();val user=JSONObject(known.toString())
        // Enrich only from already-authorized cached peer metadata. Never read raw server user records.
        for(chat in recent(a)){
            val peer=chat.optJSONObject("peer")?:continue
            if(peer.optString("id")==userId)for(k in listOf("name","username","avatar","phone","bio")){
                val value=peer.optString(k);if(value.isNotBlank()&&value!="null")user.put(k,value)
            }
        }
        val sh=sheet(a,text(a,"Contact card","کارت مخاطب"));val d=a.resources.displayMetrics.density
        val hero=LinearLayout(a).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;setPadding(0,0,0,(16*d).toInt())}
        val name=user.optString("name").ifBlank{text(a,"Contact","مخاطب")}
        val avatar=TextView(a).apply{gravity=Gravity.CENTER;textSize=26f;setTextColor(Ui.accent(a));background=GradientDrawable().apply{shape=GradientDrawable.OVAL;setColor(Accent.col(a,R.color.panel2))}}
        hero.addView(avatar,LinearLayout.LayoutParams((68*d).toInt(),(68*d).toInt()))
        Media.avatarInto(avatar,user.optString("avatar"),name.take(1))
        val labels=LinearLayout(a).apply{orientation=LinearLayout.VERTICAL;setPadding((14*d).toInt(),0,0,0)}
        labels.addView(TextView(a).apply{text=name;textSize=21f;setTypeface(typeface,Typeface.BOLD);setTextColor(Accent.col(a,R.color.text))})
        val username=user.optString("username").removePrefix("@")
        for(value in listOf(if(username.isBlank())"" else "@$username",user.optString("phone")))if(value.isNotBlank()&&value!="null"){
            labels.addView(TextView(a).apply{text=value;textSize=15f;setTextColor(Accent.col(a,R.color.sub));setTextIsSelectable(true)})
        }
        hero.addView(labels,LinearLayout.LayoutParams(0,-2,1f));sh.body.addView(hero)
        val bio=user.optString("bio");if(bio.isNotBlank()&&bio!="null")sh.body.addView(TextView(a).apply{text=bio;textSize=15f;maxLines=6;setTextColor(Accent.col(a,R.color.sub))})
        var busy=false
        button(a,sh.actions,text(a,"Message","پیام دادن"),true){
            if(!busy&&scope==Notice.scope()){busy=true;a.lifecycleScope.launch{
                try{
                    val result=withContext(Dispatchers.IO){check(scope==Notice.scope());Api.privateChat(userId)}
                    if(scope==Notice.scope()&&!a.isFinishing){val chat=result.optJSONObject("chat")?:result;sh.dialog.dismiss();a.startActivity(Intent(a,ChatActivity::class.java).putExtra("chatId",chat.getString("id")).putExtra("title",chat.optString("title",name)))}
                }catch(e:Exception){if(!a.isFinishing)Toast.makeText(a,e.message,Toast.LENGTH_SHORT).show()}
                finally{busy=false}
            }}
        }
        if(userId!=Store.userId)button(a,sh.actions,text(a,"Add to contacts","افزودن به مخاطبان"),false){
            if(!busy&&scope==Notice.scope()){busy=true;a.lifecycleScope.launch{
                try{withContext(Dispatchers.IO){check(scope==Notice.scope());Api.setContact(userId,true)};if(scope==Notice.scope())Toast.makeText(a,text(a,"Contact saved","مخاطب ذخیره شد"),Toast.LENGTH_SHORT).show()}
                catch(e:Exception){if(!a.isFinishing)Toast.makeText(a,e.message,Toast.LENGTH_SHORT).show()}finally{busy=false}
            }}
        }
        if(username.isNotBlank()){
            val link=(Api.abs("/")?:Store.server).trimEnd('/')+"/#user="+java.net.URLEncoder.encode(username,"UTF-8")
            button(a,sh.actions,text(a,"Share profile","اشتراک پروفایل"),false){
                if(scope==Notice.scope())a.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,link),text(a,"Share profile","اشتراک پروفایل")))
            }
            button(a,sh.actions,text(a,"Copy username","رونوشت نام کاربری"),false){
                (a.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Username","@$username"))
                Toast.makeText(a,text(a,"Copied","رونوشت شد"),Toast.LENGTH_SHORT).show()
            }
        }
        sh.dialog.show()
    }
    fun quickShare(a:AppCompatActivity,chatId:String,seq:Int,preview:String,secret:Boolean,timed:Boolean,onMore:()->Unit) {
        if(secret||timed||seq<=0)return
        val scope=Notice.scope()
        val d=a.resources.displayMetrics.density
        fun px(v:Int)=(v*d).toInt()

        val dialog=Dialog(a)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)

        val root=LinearLayout(a).apply {
            orientation=LinearLayout.HORIZONTAL
            gravity=Gravity.CENTER_VERTICAL
            setPadding(px(10),px(8),px(10),px(8))
            background=GradientDrawable().apply {
                setColor(Accent.col(a, R.color.panel))
                cornerRadius=28f*d
                setStroke(px(1), Accent.col(a, R.color.divider))
            }
            elevation=12f*d
            layoutDirection=View.LAYOUT_DIRECTION_LOCALE
        }

        var sending=false
        fun forwardTo(targetId:String, targetName:String) {
            if(!sending&&scope==Notice.scope()) {
                sending=true
                root.animate().scaleX(0.85f).scaleY(0.85f).alpha(0f).setDuration(160).withEndAction {
                    dialog.dismiss()
                }.start()
                a.lifecycleScope.launch {
                    try {
                        withContext(Dispatchers.IO) {
                            check(scope==Notice.scope())
                            Api.forward(chatId, listOf(seq), listOf(targetId))
                        }
                        if(scope==Notice.scope()) Toast.makeText(a, text(a, "Forwarded to $targetName", "به $targetName هدایت شد"), Toast.LENGTH_SHORT).show()
                    } catch(e:Exception) {
                        if(!a.isFinishing) Toast.makeText(a, e.message ?: "", Toast.LENGTH_SHORT).show()
                    } finally {
                        sending=false
                    }
                }
            }
        }

        val allChats = Cache.loadChats(a) ?: org.json.JSONArray()
        var savedChatId: String? = null
        for (i in 0 until allChats.length()) {
            val c = allChats.optJSONObject(i) ?: continue
            if (c.optString("type") == "saved") {
                savedChatId = c.optString("id")
                break
            }
        }

        if (!savedChatId.isNullOrBlank() && savedChatId != chatId) {
            val savedView = android.widget.FrameLayout(a).apply {
                val size = px(44)
                layoutParams = LinearLayout.LayoutParams(size, size).apply { marginEnd = px(8) }
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Ui.accent(a))
                }
                val icon = android.widget.ImageView(a).apply {
                    setImageResource(R.drawable.ic_bookmark)
                    setColorFilter(android.graphics.Color.WHITE)
                    setPadding(px(10), px(10), px(10), px(10))
                }
                addView(icon, android.widget.FrameLayout.LayoutParams(-1, -1))
                isClickable = true
                setOnClickListener { forwardTo(savedChatId, text(a, "Saved Messages", "پیام‌های ذخیره‌شده")) }
                Ui.press(this)
            }
            root.addView(savedView)
        }

        val targets = recent(a).filter {
            val tid = it.optString("id")
            tid != chatId && tid != savedChatId && !it.optBoolean("secret") && it.optBoolean("canSend", true)
        }.take(4)

        for (c in targets) {
            val tid = c.optString("id")
            val title = c.optString("title").ifBlank { c.optJSONObject("peer")?.optString("name") ?: text(a, "Chat", "گفتگو") }
            val avatarUrl = c.optString("avatar").ifBlank { c.optJSONObject("peer")?.optString("avatar") ?: "" }
            val initial = title.trim().take(1).ifBlank { "?" }

            val itemBox = android.widget.FrameLayout(a).apply {
                val size = px(44)
                layoutParams = LinearLayout.LayoutParams(size, size).apply { marginEnd = px(8) }
                val tv = TextView(a).apply {
                    text = initial
                    textSize = 17f
                    gravity = Gravity.CENTER
                    setTextColor(android.graphics.Color.WHITE)
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(Accent.col(a, R.color.panel2))
                    }
                }
                addView(tv, android.widget.FrameLayout.LayoutParams(-1, -1))
                if (avatarUrl.isNotBlank()) {
                    Media.avatarInto(tv, avatarUrl, initial)
                } else {
                    Ui.avatarPaint(tv, tid)
                }
                isClickable = true
                setOnClickListener { forwardTo(tid, title) }
                Ui.press(this)
            }
            root.addView(itemBox)
        }

        val moreBtn = android.widget.FrameLayout(a).apply {
            val size = px(44)
            layoutParams = LinearLayout.LayoutParams(size, size)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Accent.col(a, R.color.panel2))
                setStroke(px(1), Accent.col(a, R.color.divider))
            }
            val icon = android.widget.ImageView(a).apply {
                setImageResource(R.drawable.ic_more)
                setColorFilter(Accent.col(a, R.color.sub))
                setPadding(px(10), px(10), px(10), px(10))
            }
            addView(icon, android.widget.FrameLayout.LayoutParams(-1, -1))
            isClickable = true
            setOnClickListener {
                dialog.dismiss()
                onMore()
            }
            Ui.press(this)
        }
        root.addView(moreBtn)

        dialog.setContentView(root)
        dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
        dialog.window?.setGravity(Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
        dialog.window?.attributes?.y = px(80)
        dialog.window?.attributes?.windowAnimations = android.R.style.Animation_Dialog

        root.scaleX = 0.7f
        root.scaleY = 0.7f
        root.alpha = 0f
        dialog.setOnShowListener {
            root.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(220).setInterpolator(android.view.animation.OvershootInterpolator(1.2f)).start()
        }

        dialog.show()
    }
}
