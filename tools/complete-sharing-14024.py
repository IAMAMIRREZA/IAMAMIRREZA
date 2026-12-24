from pathlib import Path
R=Path(__file__).resolve().parents[1];N=R/'native/app/src/main/java/ir/local/messenger'
p=N/'ChatActivity.kt';s=p.read_text()
s=s.replace('''        val fwdAvatar: String = "",''','''        val fwdAvatar: String = "",
        val fwdUserId: String = "",''',1)
s=s.replace('''            fwdAvatar = o.optJSONObject("fwdFrom")?.optString("avatar","")?:"",''','''            fwdAvatar = o.optJSONObject("fwdFrom")?.optString("avatar","")?:"",
            fwdUserId = o.optJSONObject("fwdFrom")?.optString("userId","")?:"",''',1)
a=s.index('    private fun openPeer(userId: String, name: String) {');b=s.index('\n    private fun ',a+12)
s=s[:a]+'''    private fun openPeer(userId: String, name: String) {
        if(userId.isNotBlank())ShareUi14024.contact(this,JSONObject().put("id",userId).put("name",name))
    }
''' +s[b:]
s=s.replace('''        super.onResume()
        applyWallpaper()''','''        super.onResume()
        ShareUi14024.visit(this,chatId)
        applyWallpaper()''',1)
s=s.replace('''            val rows=Cache.loadChats(this)?:org.json.JSONArray();val choices=ArrayList<JSONObject>()
            for(i in 0 until rows.length()){val c=rows.optJSONObject(i)?:continue;if(c.optString("id")!=chatId&&choices.size<8)choices.add(c)}''','''            val choices=ShareUi14024.recent(this).filter{it.optString("id")!=chatId}.take(8)''',1)
s=s.replace('''                holder.fwdLabel.tag=m.fwdAvatar''','''                holder.fwdLabel.tag=m.fwdAvatar
                holder.fwdLabel.setOnClickListener {
                    if(selecting)toggleSelect(m)
                    else if(m.fwdUserId.isNotBlank())ShareUi14024.contact(this@ChatActivity,JSONObject().put("id",m.fwdUserId).put("name",m.fwdName).put("avatar",m.fwdAvatar))
                }''',1)
# Place the share affordance in the message row, not inside the message text or an untouchable overlay.
s=s.replace('''            val tick: ImageView? = v.findViewById(R.id.tick)
        }''','''            val tick: ImageView? = v.findViewById(R.id.tick)
            val quickShare=ImageButton(v.context).apply {
                setImageResource(R.drawable.ic_quick_share_14024);setColorFilter(Ui.accent(v.context))
                contentDescription=NativeMediaText.text(v.context,"Forward; hold for quick share","هدایت؛ برای اشتراک سریع نگه دارید")
                val d=v.resources.displayMetrics.density;val pad=(12*d).toInt();setPadding(pad,pad,pad,pad)
                background=android.graphics.drawable.GradientDrawable().apply{shape=android.graphics.drawable.GradientDrawable.OVAL;setColor(Accent.col(v.context,R.color.panel2))}
                visibility=View.GONE
            }
            init {
                val d=v.resources.displayMetrics.density;val row=msgRow as? LinearLayout
                row?.addView(quickShare,if(tick!=null)0 else row.childCount,LinearLayout.LayoutParams((44*d).toInt(),(44*d).toInt()).apply{gravity=Gravity.BOTTOM;setMargins((4*d).toInt(),0,(4*d).toInt(),(3*d).toInt())})
                Ui.press(quickShare)
            }
        }''',1)
s=s.replace('''            val outgoing = getItemViewType(position) == TYPE_OUT''','''            val outgoing = getItemViewType(position) == TYPE_OUT
            val canShare=!isSecret&&!m.deleted&&!m.pending&&m.seq>0&&!m.mediaOnce&&m.mediaTtl<=0&&m.service.isBlank()
            holder.quickShare.visibility=if(canShare&&!selecting)View.VISIBLE else View.GONE
            (holder.bubble as? BubbleLayout)?.shareSpacePx=if(canShare&&!selecting)(52*dens).toInt() else 0
            holder.quickShare.setColorFilter(Ui.accent(this@ChatActivity))
            holder.quickShare.setOnClickListener{if(canShare&&mayLeaveDevice())pickForwardTargets(listOf(m.seq))}
            holder.quickShare.setOnLongClickListener{
                if(canShare&&!selecting)ShareUi14024.quickShare(this@ChatActivity,chatId,m.seq,m.text,isSecret,m.mediaOnce||m.mediaTtl>0){pickForwardTargets(listOf(m.seq))}
                true
            }''',1)
s=s.replace('''                val box = mediaFrame(m, mbd)
                mblp.width = box[0]
                mblp.height = box[1]''','''                val box = mediaFrame(m, mbd)
                val maxMedia=(minOf(resources.getDimensionPixelSize(R.dimen.bubble_max),resources.displayMetrics.widthPixels-(20*mbd).toInt()-(if(canShare)(52*mbd).toInt() else 0))-holder.bubble.paddingLeft-holder.bubble.paddingRight).coerceAtLeast((140*mbd).toInt())
                val fit=minOf(1f,maxMedia.toFloat()/box[0].coerceAtLeast(1))
                mblp.width = (box[0]*fit).toInt()
                mblp.height = (box[1]*fit).toInt()''',1)
p.write_text(s)
p=N/'BubbleLayout.kt';s=p.read_text().replace('''    override fun onMeasure''','''    var shareSpacePx:Int=0
        set(value){if(field!=value){field=value;requestLayout()}}

    override fun onMeasure''',1).replace('''        val cap = resources.getDimensionPixelSize(R.dimen.bubble_max)''','''        val viewport=resources.displayMetrics.widthPixels-(20*resources.displayMetrics.density).toInt()-shareSpacePx
        val cap = minOf(resources.getDimensionPixelSize(R.dimen.bubble_max),viewport.coerceAtLeast(1))''',1);p.write_text(s)
(R/'native/app/src/main/res/drawable/ic_quick_share_14024.xml').write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="20dp" android:height="20dp" android:viewportWidth="24" android:viewportHeight="24" android:autoMirrored="true">
    <path android:fillColor="#FF2783DE" android:pathData="M14,4L22,11L14,18L14,13C7,13 4,16 2,20C2,10 6,7 14,7Z" />
</vector>
''')
# The web quick sheet now includes actual one-tap recent recipients, not only a second forward dialog.
p=R/'public/upgrades-14024.js';s=p.read_text();anchor="    button(m.foot, t('هدایت به گفتگو', 'Forward to chat'),"
pos=s.index(anchor)
s=s[:pos]+'''    const account=key('recent'), current=state(), recentIds=read(account,[])
    const targets=[...current.chats.values()].filter(c=>c.id!==chat.id&&!secret(c)&&c.canSend!==false).sort((a,b)=>{
      const ai=recentIds.indexOf(a.id),bi=recentIds.indexOf(b.id);return (ai<0?999:ai)-(bi<0?999:bi)||(b.sortKey||0)-(a.sortKey||0)
    }).slice(0,5)
    let sending=false
    targets.forEach(c=>button(m.body,c.title||(c.peer&&c.peer.name)||t('گفتگو','Chat'),async()=>{
      if(sending||key('recent')!==account)return;sending=true
      try{await W.api('forward',{fromChatId:chat.id,seqs:[msg.seq],toChatIds:[c.id]});m.close();say(t('هدایت شد','Forwarded'))}
      catch(e){say(e.message)}finally{sending=false}
    },'w14-quick-target'))
''' +s[pos:];p.write_text(s)
p=R/'public/upgrades-14024.css';p.write_text(p.read_text()+'''\n.w14-quick-target{display:block;width:100%;min-height:48px;margin:6px 0;text-align:start;border-radius:12px;padding:10px 14px;color:var(--text);background:var(--panel2);border:1px solid var(--border)}\n''')
print('Native contact card, forwarded identity opening and quick-share arrow/recent recipients added; web quick recipients completed')
