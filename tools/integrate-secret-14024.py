from pathlib import Path
from xml.sax.saxutils import escape
R=Path(__file__).resolve().parents[1]
# This integration script is a one-time migration from checkpoint02 + owned UI patches.
p=R/'public/e2e-core.js';s=p.read_text().replace('function peerBundle (peerId) {','function peerBundle (peerId, chatId) {').replace('fetcher([peerId])','fetcher([peerId], chatId)').replace('return peerBundle(peerId).then(function (peer) {','return peerBundle(peerId, chatId).then(function (peer) {');p.write_text(s)
p=R/'public/e2e-chat.js';s=p.read_text().replace('E.setFetcher(function (ids) {','E.setFetcher(function (ids, cid) {').replace("return W.api('keys?ids=' + encodeURIComponent(ids.join(','))).then", "var ctx=cid&&secretOf(cid)\n      return W.api('keys?ids=' + encodeURIComponent(ids.join(',')) + (ctx&&ctx.type==='private'?'&chatId='+encodeURIComponent(cid):'')).then",1)
a=s.index('  var PEERK = new Map()');b=s.index('\n\n  function membersOf',a)
s=s[:a]+'''  var WAIT=new Map(),waitTimer=null
  var WAITMSG='در انتظار تأیید مخاطب روی دستگاه انتخابی'
  function label(fa,en){return D.documentElement.lang==='en'?en:fa}
  function pending(c){return c&&c.secret&&c.type==='private'&&c.secretState!=='active'?(peerIdOf(c)||'pending'):''}
  function tick(){if(waitTimer||!WAIT.size)return;waitTimer=W.setInterval(function(){
    if(!WAIT.size){W.clearInterval(waitTimer);waitTimer=null;return}
    if(!D.hidden)WAIT.forEach(function(pid,cid){settle(cid,pid)})
  },8000)}
  function hold(c){if(c&&pending(c)){WAIT.set(c.id,peerIdOf(c));tick();try{W.composerVisibility(c)}catch(e){}}}
  function settle(cid,pid){return W.api('chats').then(function(r){
    var c=((r&&r.chats)||[]).find(function(x){return x.id===cid})
    if(!c){WAIT.delete(cid);return false}
    var was=pending(chat(cid));S().chats.set(cid,c)
    if(!pending(c)){WAIT.delete(cid);if(was&&S().active===cid){S().msgs.delete(cid);W.openChat(cid)}}
    try{W.renderChatList();if(S().active===cid)W.composerVisibility(c)}catch(e){}
    return !pending(c)
  }).catch(function(){return false})}
  function onPeerOnline(uid){WAIT.forEach(function(pid,cid){if(pid===uid)settle(cid,pid)})}
  function acceptSecret(c){if(!c||!c.secretCanAccept)return;W.showModal(function(m){
    var h=D.createElement('h3'),p=D.createElement('p'),row=D.createElement('div'),ok=D.createElement('button'),no=D.createElement('button')
    h.textContent=label('چت سرّی روی این دستگاه','Secret chat on this device')
    p.textContent=label('این گفتگو فقط روی این دستگاه و دستگاه درخواست‌کننده در دسترس خواهد بود.','This conversation will be available only on this device and the device that sent the invitation.')
    row.className='row-actions';ok.className='primary';ok.type=no.type='button';ok.textContent=label('تأیید روی این دستگاه','Accept on this device');no.textContent=label('انصراف','Cancel');no.onclick=W.closeModal
    ok.onclick=function(){ok.disabled=true;publish(true).then(function(){return W.api('chats/'+encodeURIComponent(c.id)+'/secret/accept',{})}).then(function(){W.closeModal();return settle(c.id,peerIdOf(c))}).catch(function(e){ok.disabled=false;toast(e.message)})}
    row.append(no,ok);m.append(h,p,row)
  })}
  function installLock(){var orig=W.composerVisibility;if(typeof orig!=='function')return;W.composerVisibility=function(c){
    orig.apply(null,arguments);if(!c||!c.secret||c.type!=='private')return
    var bar=D.getElementById('ch-locked'),comp=D.getElementById('composer');if(!bar||!comp)return
    if(!pending(c)){WAIT.delete(c.id);return}
    comp.classList.add('hidden');bar.classList.remove('hidden','ch-unblock');bar.style.textAlign='center'
    var legacy=c.secretState!=='pending'
    bar.textContent=legacy?label('این چت قدیمی اتصال تأییدشده به دستگاه ندارد؛ آن را حذف و دوباره شروع کنید.','This legacy chat has no verified device binding. Delete it and start a new secret chat.'):
      c.secretCanAccept?label('برای تأیید چت سرّی روی این دستگاه بزنید','Tap to accept this secret chat on this device'):label(WAITMSG,'Waiting for the recipient to accept on their device')
    bar.onclick=c.secretCanAccept?function(){acceptSecret(c)}:null;bar.setAttribute('role',c.secretCanAccept?'button':'status');bar.tabIndex=c.secretCanAccept?0:-1
    bar.onkeydown=function(e){if(c.secretCanAccept&&(e.key==='Enter'||e.key===' ')){e.preventDefault();acceptSecret(c)}}
    if(!legacy){WAIT.set(c.id,peerIdOf(c));tick()}
  }}
  function startWith(pid){if(!pid)return;if(!E||!E.ok()){toast(tr('رمزنگاری در این مرورگر ممکن نیست'));return}
    publish(true).then(function(){return W.api('chats',{peerId:pid,secret:true})}).then(function(d){
      var c=d.chat||d;if(!c.id)throw new Error('Invalid secret chat response');W.S.chats.set(c.id,c);W.renderChatList();W.openChat(c.id);hold(c)
    }).catch(function(e){toast(e.message)})
  }
''' +s[b:]
s=s.replace("        add('lock', tr('گروه سرّی'), function () { W.groupModal('group', true) })",'').replace("        add('lock', tr('کانال سرّی'), function () { W.groupModal('channel', true) })",'')
s=s.replace("headers: { Range: 'bytes=0-' },","headers: { Range: 'bytes=0-', Authorization:'Bearer '+((W.S&&W.S.token)||localStorage.getItem('token')||''), 'X-Device-Id':localStorage.getItem('deviceId')||'' },",1)
s=s.replace("        if (t === 'keys.rotated' && d && d.chatId) {","        if(t==='chat.left'&&d&&d.chatId){forget(d.chatId);WAIT.delete(d.chatId)}\n        if (t === 'keys.rotated' && d && d.chatId) {",1)
s=s.replace('    startWith: startWith,','    startWith: startWith,\n    acceptSecret: acceptSecret,')
p.write_text(s)
# Do not restore old cached messages or query history for an unaccepted/quarantined secret.
p=R/'public/app.js';s=p.read_text();anchor="  $('input').value = DRAFTS[id] || ''"
s=s.replace(anchor,"""  if(c.secret && c.type==='private' && c.secretState!=='active') {
    S.msgs.delete(id);S.hasMore.set(id,false);$('input').value='';$('messages').innerHTML='';chatSpin(false);return
  }
"""+anchor,1)
# Hard expiration removes rows from memory and account-scoped persisted history.
anchor="    if (t === 'call.logged')"
pos=s.find(anchor)
if pos!=-1:s=s[:pos]+"""    if(t==='msg.removed') {
      const gone=new Set((d.seqs||[d.seq]).map(Number));const cid=d.chatId
      const rows=S.msgs.get(cid)||[];S.msgs.set(cid,rows.filter(m=>!gone.has(Number(m.seq))))
      vaultSaveMsgs(cid);if(S.active===cid)renderMessages();renderChatList();return
    }
"""+s[pos:]
p.write_text(s)
N=R/'native/app/src/main/java/ir/local/messenger'
p=N/'E2E.kt';s=p.read_text().replace('private fun peerBundle(peerId: String): JSONObject {','private fun peerBundle(peerId: String, chatId: String? = null): JSONObject {').replace('val r = Api.call("keys?ids=" + java.net.URLEncoder.encode(peerId, "UTF-8"))','val r = Api.call("keys?ids=" + java.net.URLEncoder.encode(peerId, "UTF-8") + (if(chatId.isNullOrBlank()) "" else "&chatId="+java.net.URLEncoder.encode(chatId,"UTF-8")))').replace('startAsInitiator(ctx, me, chatId, peerId, peerBundle(peerId))','startAsInitiator(ctx, me, chatId, peerId, peerBundle(peerId,chatId))');p.write_text(s)
p=N/'Api.kt';s=p.read_text();pos=s.index('    /** Creates (or reuses) the secret dialog');s=s[:pos]+'''    fun acceptSecret(chatId:String):JSONObject=call("chats/"+URLEncoder.encode(chatId,"UTF-8")+"/secret/accept",JSONObject())
    fun revokeSecret(chatId:String):JSONObject=call("chats/"+URLEncoder.encode(chatId,"UTF-8")+"/secret/revoke",JSONObject())
    fun callsRead():JSONObject=call("calls/read",JSONObject())

'''+s[pos:];s=s.replace('Store.token?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }','Store.token?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }\n        conn.setRequestProperty("X-Device-Id", Store.deviceId)');p.write_text(s)
p=N/'ChatActivity.kt';s=p.read_text().replace('    private var secretReady = true','''    private var secretReady = false
    private var chatMetaLoaded = false
    private val secretRefresh = Runnable {if(!isFinishing&&!isDestroyed)loadChatMeta()}''',1)
s=s.replace('    private fun loadMessages() {','    private fun loadMessages() {\n        if(!chatMetaLoaded || (isSecret&&!secretReady))return',1)
s=s.replace('                    chatRow = c','                    chatRow = c\n                    val firstMeta = !chatMetaLoaded\n                    val wasReady = secretReady\n                    chatMetaLoaded = true',1)
s=s.replace('''                    checkSecretReady()
                    refreshContactBar()''','''                    checkSecretReady()
                    if((!isSecret||secretReady)&&(firstMeta||!wasReady))loadMessages()
                    refreshContactBar()''',1)
a=s.index('    private fun checkSecretReady() {');b=s.index('\n    /**',a+15)
s=s[:a]+'''    private fun checkSecretReady() {
        secretReady = !isSecret || chatRow?.optString("secretState")=="active"
        uiHandler.removeCallbacks(secretRefresh)
        paintComposerLock()
        if(isSecret&&!secretReady&&chatRow?.optString("secretState")=="pending")uiHandler.postDelayed(secretRefresh,8000L)
    }
    private fun acceptSecretHere() {
        if(chatRow?.optBoolean("secretCanAccept",false)!=true)return
        Ui.AccentBuilder(this).setTitle(R.string.secret_accept_14024).setMessage(R.string.secret_accept_info_14024)
            .setNegativeButton(R.string.cancel,null).setPositiveButton(R.string.secret_accept_14024){_,_-> lifecycleScope.launch {
                try {withContext(Dispatchers.IO){E2E.publish(this@ChatActivity,true);Api.acceptSecret(chatId)};loadChatMeta()}
                catch(e:Exception){toast(e.message)}
            }}.show()
    }
    private fun purgeSecretLocal() {
        for(m in messages)m.mediaUrl?.let{Media.forget(this,it)}
        Cache.saveMessages(this,chatId,org.json.JSONArray())
        Store.userId?.let{E2E.dropSess(this,it,chatId)}
        messages.clear();input.setText("");adapter.notifyDataSetChanged()
    }
''' +s[b:]
s=s.replace('''        else note?.setText(if (waiting) R.string.secret_wait else R.string.channel_locked)''','''        else note?.setText(if(waiting) {
            if(row?.optBoolean("secretCanAccept",false)==true)R.string.secret_accept_14024
            else if(row?.optString("secretState")=="pending")R.string.secret_pending_14024
            else R.string.secret_legacy_14024
        } else R.string.channel_locked)
        note?.setOnClickListener{if(waiting)acceptSecretHere()}
        note?.setOnLongClickListener {
            if(!isSecret)false else {
                Ui.AccentBuilder(this).setTitle(R.string.secret_revoke_14024).setMessage(R.string.secret_revoke_info_14024)
                    .setNegativeButton(R.string.cancel,null).setPositiveButton(R.string.delete_for_all){_,_-> lifecycleScope.launch {
                        try{withContext(Dispatchers.IO){Api.revokeSecret(chatId)};purgeSecretLocal();finish()}catch(e:Exception){toast(e.message)}
                    }}.show();true
            }
        }''',1)
s=s.replace('''        if (data.optString("chatId") != chatId) return
        /* a group''','''        if (data.optString("chatId") != chatId) return
        if(type=="chat.left"){runOnUiThread{purgeSecretLocal();finish()};return}
        if(type=="chat.updated"||type=="chat.created"){runOnUiThread{loadChatMeta()};return}
        /* a group''',1)
s=s.replace('''            "msg.burned" -> {''','''            "msg.removed" -> {
                val seqs=data.optJSONArray("seqs")?:org.json.JSONArray().put(data.optInt("seq",0))
                val gone=HashSet<Int>()
                for(i in 0 until seqs.length()){val sq=seqs.optInt(i);gone.add(sq);Store.markTimedBurned(chatId,sq);messages.find{it.seq==sq}?.mediaUrl?.let{Media.forget(this,it)}}
                val old=Cache.loadMessages(this,chatId);val keep=org.json.JSONArray()
                if(old!=null)for(i in 0 until old.length()){val o=old.optJSONObject(i)?:continue;if(!gone.contains(o.optInt("seq")))keep.put(o)}
                Cache.saveMessages(this,chatId,keep);applyDeleted(JSONObject(data.toString()).put("seqs",seqs))
            }
            "msg.burned" -> {''',1)
s=s.replace('''        if (Store.activeChatId == chatId) Store.activeChatId = ""
        if (recording) finishRecording(false)''','''        if (Store.activeChatId == chatId) Store.activeChatId = ""
        uiHandler.removeCallbacks(secretRefresh)
        voiceTicker.removeCallbacksAndMessages(null)
        PreparedPlayers.release(voicePreparing);voicePreparing=null
        if (recording) finishRecording(false)''',1)
p.write_text(s)
strings={
'secret_accept_14024':('تأیید چت سرّی روی این دستگاه','Accept secret chat on this device'),
'secret_accept_info_14024':('این گفتگو فقط روی این دستگاه و دستگاه درخواست‌کننده در دسترس خواهد بود.','This chat will be available only on this device and the device that sent the invitation.'),
'secret_pending_14024':('در انتظار تأیید مخاطب روی دستگاه انتخابی','Waiting for the recipient to accept on their device'),
'secret_legacy_14024':('این چت قدیمی اتصال تأییدشده به دستگاه ندارد؛ آن را حذف و دوباره شروع کنید.','This legacy chat has no verified device binding. Delete it and start a new secret chat.'),
'secret_revoke_14024':('حذف چت سرّی','Delete secret chat'),
'secret_revoke_info_14024':('این چت برای هر دو طرف حذف شود؟','Delete this secret chat for both participants?')}
for lang,idx in [('values',0),('values-en',1)]:
 (R/'native/app/src/main/res'/lang/'strings_secret_14024.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'+''.join(f' <string name="{k}">{escape(v[idx])}</string>\n' for k,v in strings.items())+'</resources>\n')
print('Integrated explicit device acceptance in both clients; media integration remains separate')
