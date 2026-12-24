from pathlib import Path
import zipfile
R=Path(__file__).resolve().parents[1];N=R/'native/app/src/main/java/ir/local/messenger'
with zipfile.ZipFile('/data/native-qr.zip') as z:
 for n in z.namelist():
  if n.endswith('/'):continue
  rel=n[4:] if n.startswith('app/') else n;p=(R/rel).resolve()
  if not p.is_relative_to(R.resolve()):raise ValueError(n)
  p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(z.read(n))
# MediaRecorder input routing is API28+, unlike AudioRecord routing (API23).
p=N/'VoiceRecorderController.kt';s=p.read_text().replace('Build.VERSION.SDK_INT >= 23 && device','Build.VERSION.SDK_INT >= 28 && device').replace('Build.VERSION.SDK_INT<23)return device==null','Build.VERSION.SDK_INT<28)return device==null');p.write_text(s)
p=N/'ChatActivity.kt';s=p.read_text().replace('''if(android.os.Build.VERSION.SDK_INT<23)return
        val manager''','''if(android.os.Build.VERSION.SDK_INT<28){toast(NativeMediaText.text(this,"Microphone selection requires Android 9 or newer","انتخاب میکروفن به اندروید ۹ یا جدیدتر نیاز دارد"));return}
        val manager''',1)
s=s.replace('''        val edited: Boolean = false,''','''        val edited: Boolean = false,
        val editedAt: Long = 0L,
        val fwdAvatar: String = "",''',1)
s=s.replace('''            edited = o.optLong("editedAt", 0L) > 0L,''','''            edited = o.optLong("editedAt", 0L) > 0L,
            editedAt = o.optLong("editedAt",0L),
            fwdAvatar = o.optJSONObject("fwdFrom")?.optString("avatar","")?:"",''',1)
s=s.replace('''            holder.editedView.visibility = if (m.edited && !m.deleted) View.VISIBLE else View.GONE''','''            holder.editedView.visibility = if (m.edited && !m.deleted) View.VISIBLE else View.GONE
            if(m.edited)holder.editedView.text=NativeMediaText.text(this@ChatActivity,"edited","ویرایش")+(if(m.editedAt>0L)" · "+java.text.SimpleDateFormat("HH:mm",java.util.Locale.getDefault()).format(java.util.Date(m.editedAt)) else "")''',1)
s=s.replace('''    private fun applyEdit(seq: Int, text: String) {''','''    private fun applyEdit(seq: Int, text: String, at:Long=System.currentTimeMillis()) {''',1)
s=s.replace('''messages[i] = messages[i].copy(text = text, edited = true)''','''val plain=E2E.reveal(this,chatId,peerId,messages[i].authorId,text)
        messages[i] = messages[i].copy(text = SecretMedia14024.unpack(this,chatId,plain).first, edited = true,editedAt=at)''',1)
s=s.replace('''"msg.edited" -> applyEdit(data.optInt("seq", 0), data.optString("text", ""))''','''"msg.edited" -> applyEdit(data.optInt("seq", 0), data.optString("text", ""),data.optLong("editedAt",System.currentTimeMillis()))''',1)
s=s.replace('''            messages.removeAt(i)
            adapter.notifyItemRemoved(i)
        }
    }

    override fun onConnectionChange''','''            if(!data.optBoolean("hard")&&seqs.size<=4)UiExtras14024.dust(this,list.findViewHolderForAdapterPosition(i)?.itemView)
            messages.removeAt(i)
            adapter.notifyItemRemoved(i)
        }
    }

    override fun onConnectionChange''',1)
s=s.replace('''    override fun onEvent(type: String, data: JSONObject) {''','''    override fun onEvent(type: String, data: JSONObject) {
        if(type=="announce"){runOnUiThread{UiExtras14024.notice(this,data)};return}''',1)
s=s.replace('''        vnTimer = timer''','''        vnTimer = timer
        val musicControl=android.widget.Button(this).apply {
            text=NativeMediaText.text(this@ChatActivity,"Music ⏯","موسیقی ⏯")
            contentDescription=NativeMediaText.text(this@ChatActivity,"Pause or resume the current music track","توقف یا ادامه آهنگ در حال پخش")
            isEnabled=AudioHub.kind=="music"&&AudioHub.current()!=null
            setOnClickListener{val p=AudioHub.current();if(AudioHub.kind=="music"){if(PreparedPlayers.isPlaying(p))PreparedPlayers.pause(p) else PreparedPlayers.start(p)}}
        }
        root.addView(musicControl,FrameLayout.LayoutParams(-2,(48*d).toInt(),android.view.Gravity.TOP or android.view.Gravity.END).apply{topMargin=(36*d).toInt();rightMargin=(12*d).toInt()})''',1)
# Author role titles and forwarded avatar are additive: they do not replace the author's readable name.
s=s.replace('''            holder.author?.let {''','''            holder.author?.let {''',1)
s=s.replace('''                holder.fwdLabel.text = getString(R.string.forwarded_from) + " " + m.fwdName''','''                holder.fwdLabel.text = getString(R.string.forwarded_from) + " " + m.fwdName
                holder.fwdLabel.setCompoundDrawablesRelative(null,null,null,null)
                holder.fwdLabel.tag=m.fwdAvatar
                if(m.fwdAvatar.isNotBlank())Media.run {
                    val file=Media.fileFor(this@ChatActivity,m.fwdAvatar)
                    val image=file?.let{android.graphics.BitmapFactory.decodeFile(it.path)}
                    if(image!=null)runOnUiThread{if(holder.fwdLabel.tag==m.fwdAvatar){
                        val side=(24*resources.displayMetrics.density).toInt()
                        val small=android.graphics.Bitmap.createScaledBitmap(image,side,side,true)
                        val icon=androidx.core.graphics.drawable.RoundedBitmapDrawableFactory.create(resources,small).apply{isCircular=true;setBounds(0,0,side,side)}
                        holder.fwdLabel.compoundDrawablePadding=(6*resources.displayMetrics.density).toInt();holder.fwdLabel.setCompoundDrawablesRelative(icon,null,null,null)
                    }}
                }''',1)
p.write_text(s)
# Cached plaintext belongs to its secret chat and is actually purged when it is revoked.
p=N/'E2E.kt';s=p.read_text().replace('''private fun putPlain(ctx: Context, env: String, text: String)''','''private fun putPlain(ctx: Context, env: String, text: String, chatId:String)''',1)
s=s.replace('''putPlain(ctx, env, text)''','''putPlain(ctx, env, text,chatId)''').replace('''putPlain(ctx, text, t)''','''putPlain(ctx, text, t,chatId)''')
s=s.replace('''        val e = p.edit().putString(k, text)''','''        val groupKey="pc:"+Store.lockIdentity+":"+chatId
        val group=HashSet(p.getStringSet(groupKey,emptySet())?:emptySet());group.add(k)
        val e = p.edit().putString(k, text).putStringSet(groupKey,group)''',1)
s=s.replace('''        sp(ctx).edit().remove(sessKey(me, chatId)).apply()''','''        val p=sp(ctx);val groupKey="pc:"+Store.lockIdentity+":"+chatId
        val editor=p.edit().remove(sessKey(me,chatId)).remove(groupKey)
        for(key in p.getStringSet(groupKey,emptySet())?:emptySet())editor.remove(key)
        editor.apply()''',1);p.write_text(s)
# Shared-media grid pinch adjusts real layout from 2 to 6 columns while preserving item open gestures.
p=N/'ProfileActivity.kt';s=p.read_text().replace('''    private var mediaTab = 0''','''    private var mediaTab = 0
    private var mediaColumns = 3''',1)
s=s.replace('''        val grid = android.widget.GridLayout(this)
        grid.columnCount = 3
        val cell = (resources.displayMetrics.widthPixels - dpv(48)) / 3''','''        val grid = object:android.widget.GridLayout(this) {
            var scaling=false;var factor=1f
            val detector=android.view.ScaleGestureDetector(this@ProfileActivity,object:android.view.ScaleGestureDetector.SimpleOnScaleGestureListener(){
                override fun onScale(d:android.view.ScaleGestureDetector):Boolean {
                    factor*=d.scaleFactor
                    val next=when{factor>1.18f->(mediaColumns-1).coerceAtLeast(2);factor<.84f->(mediaColumns+1).coerceAtMost(6);else->mediaColumns}
                    if(next!=mediaColumns){mediaColumns=next;factor=1f;columnCount=next
                        val size=(resources.displayMetrics.widthPixels-dpv(48)-dpv(4)*next)/next
                        for(i in 0 until childCount)getChildAt(i).layoutParams=getChildAt(i).layoutParams.apply{width=size;height=size}
                        requestLayout()
                    };return true
                }
            })
            override fun dispatchTouchEvent(e:android.view.MotionEvent):Boolean {
                detector.onTouchEvent(e);if(e.pointerCount>1)scaling=true
                if(scaling){parent?.requestDisallowInterceptTouchEvent(true);if(e.actionMasked==android.view.MotionEvent.ACTION_UP||e.actionMasked==android.view.MotionEvent.ACTION_CANCEL){scaling=false;parent?.requestDisallowInterceptTouchEvent(false)};return true}
                return super.dispatchTouchEvent(e)
            }
        }
        grid.columnCount = mediaColumns
        val cell = (resources.displayMetrics.widthPixels - dpv(48)-dpv(4)*mediaColumns) / mediaColumns''',1);p.write_text(s)
# Photo annotations: adjustable text size and outline, real pen-width slider; no flattening animated files.
p=N/'PhotoEditorActivity.kt';s=p.read_text().replace('''val sizeSp: Float, val outline: Boolean''','''var sizeSp: Float, val outline: Boolean''',1)
s=s.replace('''        holder.addView(input)
        Ui.AccentBuilder(this)''','''        holder.addView(input)
        val size=android.widget.SeekBar(this).apply{max=68;progress=14;contentDescription=NativeMediaText.text(this@PhotoEditorActivity,"Text size","اندازه متن")}
        val sizeLabel=TextView(this).apply{text="26 sp"}
        val outline=android.widget.CheckBox(this).apply{text=NativeMediaText.text(this@PhotoEditorActivity,"Text outline","دورخط متن");isChecked=true}
        size.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
            override fun onProgressChanged(b:android.widget.SeekBar?,p:Int,u:Boolean){sizeLabel.text="${p+12} sp"}
            override fun onStartTrackingTouch(b:android.widget.SeekBar?){}
            override fun onStopTrackingTouch(b:android.widget.SeekBar?){}
        })
        holder.addView(sizeLabel);holder.addView(size);holder.addView(outline)
        Ui.AccentBuilder(this)''',1).replace('''TextItem(t, penColor, 26f, true)''','''TextItem(t, penColor, (size.progress+12).toFloat(), outline.isChecked)''',1)
p.write_text(s)
# Prefer authoritative call counters; preserve fallback for older server installations.
p=R/'public/upgrades-14024.js';s=p.read_text().replace("missed = (r.calls || []).filter(c => c.status === 'missed' && !c.outgoing && c.at > seen).length", "missed = Number.isFinite(r.unreadMissed)?r.unreadMissed:(r.calls || []).filter(c => c.status === 'missed' && !c.outgoing && c.at > seen).length",1)
s=s.replace('''function markCallsSeen(calls) {''','''function markCallsSeen(calls) { W.api('calls/read',{}).catch(()=>{});''',1);p.write_text(s)
p=R/'public/e2e-chat.js';s=p.read_text().replace('''width: d.w || undefined, height: d.h || undefined, spoiler:''','''duration:Number(d.duration||0), width: d.w || undefined, height: d.h || undefined, spoiler:''',1);p.write_text(s)
print('Integrated offline QR, secret plaintext purge, voice input compatibility, media-grid pinch, text styling, deletion particles, video music controls and call receipts')
