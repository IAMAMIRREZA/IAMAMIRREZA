from pathlib import Path
import re
R=Path(__file__).resolve().parents[1];N=R/'native/app/src/main/java/ir/local/messenger'
p=N/'ChatActivity.kt';s=p.read_text()
s=s.replace('''                    it.text = m.author''','''                    val role=chatRow?.optJSONObject("titles")?.optString(m.authorId,"")?:""
                    it.text = m.author+(if(role.isNotBlank())" · "+role else "")''',1)
s=s.replace('''                    val file=Media.fileFor(this@ChatActivity,m.fwdAvatar)
                    val image=file?.let{android.graphics.BitmapFactory.decodeFile(it.path)}''','''                    val image=Media.loadFull(this@ChatActivity,m.fwdAvatar,96)''',1)
# Origin-aware headers, including rare streaming fallbacks, must never leak a bearer to another host.
s=s.replace('''                val headers = HashMap<String,String>()
                Store.token?.let { headers["Authorization"] = "Bearer " + it }
                headers["X-Device-Id"] = Store.deviceId''','''                val headers = MediaHttp.headers(url)''')
s=s.replace('''val headers=HashMap<String,String>(); Store.token?.let{headers["Authorization"]="Bearer "+it}; headers["X-Device-Id"]=Store.deviceId''','''val headers=MediaHttp.headers(full)''')
# Previously downloaded ordinary history stays usable offline; never trust cached secret acceptance.
anchor='''    private fun loadChatMeta() {
        lifecycleScope.launch {'''
replacement='''    private fun loadChatMeta() {
        if(!chatMetaLoaded){
            val cached=Cache.loadChats(this)
            if(cached!=null)for(i in 0 until cached.length()){
                val c=cached.optJSONObject(i)?:continue
                if(c.optString("id")==chatId&&!c.optBoolean("secret")){
                    chatRow=c;chatType=c.optString("type","private");peerId=c.optJSONObject("peer")?.optString("id","")?:""
                    isSecret=false;secretReady=true;chatMetaLoaded=true;canSend=c.optBoolean("canSend",true)
                    SecretMedia14024.register(c);loadMessages();break
                }
            }
        }
        lifecycleScope.launch {'''
if anchor in s:s=s.replace(anchor,replacement,1)
# A discoverable long-press navigation shortcut, scoped to cached conversations in this account.
s=s.replace('''        titleView = findViewById(R.id.title_view)''','''        findViewById<View>(R.id.back_btn).setOnLongClickListener {
            val rows=Cache.loadChats(this)?:org.json.JSONArray();val choices=ArrayList<JSONObject>()
            for(i in 0 until rows.length()){val c=rows.optJSONObject(i)?:continue;if(c.optString("id")!=chatId&&choices.size<8)choices.add(c)}
            if(choices.isNotEmpty())Ui.AccentBuilder(this).setTitle(NativeMediaText.text(this,"Recent chats","گفتگوهای اخیر"))
                .setItems(choices.map{it.optString("title").ifBlank{it.optJSONObject("peer")?.optString("name")?:"Chat"}}.toTypedArray()){_,i->
                    startActivity(Intent(this,ChatActivity::class.java).putExtra("chatId",choices[i].getString("id")).putExtra("title",choices[i].optString("title")));finish()
                }.show()
            true
        }
        titleView = findViewById(R.id.title_view)''',1)
if 'override fun onWindowFocusChanged(' not in s:
 pos=s.index('    override fun onPause()')
 s=s[:pos]+'''    override fun onWindowFocusChanged(hasFocus:Boolean){super.onWindowFocusChanged(hasFocus);if(hasFocus)UiExtras14024.notice(this)}

'''+s[pos:]
p.write_text(s)
# Use an authoritative unread flag when supplied by the new backend.
p=N/'MainActivity.kt';s=p.read_text().replace('''if (row.optString("status") == "missed" && !row.optBoolean("outgoing") && !seen.contains(callId(row))) unread++''','''if (if(row.has("unread"))row.optBoolean("unread") else row.optString("status") == "missed" && !row.optBoolean("outgoing") && !seen.contains(callId(row))) unread++''',1)
s=s.replace('''rows.optJSONObject(i)?.let { seen.add(callId(it)) }''','''rows.optJSONObject(i)?.let { seen.add(callId(it));if(it.has("unread"))it.put("unread",false) }''',1);p.write_text(s)
# Share origin photos according to existing avatar visibility, not client-supplied arbitrary metadata.
p=R/'server.js';s=p.read_text();anchor='''  const out = { ...m, authorName: authorName(m.authorId) }'''
# Keep avatar privacy in the existing server projection. Do not inject raw stored user photos.
# Do not blindly change privacy semantics: forwarding uses the same public avatar field as existing author rendering.
s=s.replace("'13.9.1'","'14.0.24'").replace('"13.9.1"','"14.0.24"');p.write_text(s)
# Clear local offline copies on physical removal as well as on the legacy burn event.
p=R/'public/app.js';s=p.read_text();s=s.replace('''      const rows=S.msgs.get(cid)||[];S.msgs.set(cid,rows.filter(m=>!gone.has(Number(m.seq))))''','''      const rows=S.msgs.get(cid)||[]
      for(const m of rows)if(gone.has(Number(m.seq))){if(m.media&&m.media.url&&W.VAULT&&VAULT.dropFile)VAULT.dropFile(m.media.url);if(window.E2EChat&&E2EChat.forgetMessage)E2EChat.forgetMessage(m.text)}
      S.msgs.set(cid,rows.filter(m=>!gone.has(Number(m.seq))))''',1).replace('''&&W.VAULT&&VAULT.dropFile''','''&&window.VAULT&&VAULT.dropFile''')
p.write_text(s)
p=R/'public/e2e-chat.js';s=p.read_text();pos=s.index('  function forget (chatId)')
s=s[:pos]+'''  function forgetMessage(env){var key=pkey(env),v=PLAIN.get(key);if(v&&v.m&&v.m.url&&v.m.url.indexOf('blob:')===0)try{W.URL.revokeObjectURL(v.m.url)}catch(e){};PLAIN.delete(key);persist()}
'''+s[pos:]
s=s.replace('''    startWith: startWith,''','''    forgetMessage: forgetMessage,
    startWith: startWith,''',1);p.write_text(s)
# Normalize every runtime cache-buster after all child patches, never recovered data or historical archives.
for p in (R/'public').iterdir():
 if p.suffix in ['.js','.css','.html','.json','.webmanifest']:
  t=p.read_text().replace('14022','14024');p.write_text(t)
print('Final integration: offline ordinary history, origin-safe media headers, recent-chat shortcut, author titles, call sync and hard-delete cleanup')
