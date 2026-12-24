from pathlib import Path
R=Path(__file__).resolve().parents[1];N=R/'native/app/src/main/java/ir/local/messenger'
p=R/'native/app/src/main/AndroidManifest.xml';s=p.read_text()
if '.media-files' not in s:s=s.replace('</application>','''    <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.media-files" android:exported="false" android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/native_media_paths" />
        </provider>
    </application>''',1)
p.write_text(s)
p=N/'Api.kt';s=p.read_text();s=s.replace('''        val conn = urlOf(path).openConnection() as HttpURLConnection''','''        val owner = Store.lockIdentity
        val auth = Store.token
        val device = Store.deviceId
        val wireBody = SecretMedia14024.prepare(path, body)
        check(owner == Store.lockIdentity) { "Account changed" }
        val conn = urlOf(path).openConnection() as HttpURLConnection''',1)
s=s.replace('''        Store.token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        conn.setRequestProperty("X-Device-Id", Store.deviceId)''','''        auth?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        conn.setRequestProperty("X-Device-Id", device)''',1)
s=s.replace('''        if (body != null) {
            conn.doOutput = true
            val out: OutputStream = conn.outputStream
            out.write(body.toString().toByteArray(Charsets.UTF_8))
            out.flush()
            out.close()
        }''','''        if (wireBody != null) {
            conn.doOutput = true
            NetworkMeter.output(Store.app, conn.outputStream, "api").use { out ->
                out.write(wireBody.toString().toByteArray(Charsets.UTF_8));out.flush()
            }
        }''',1)
s=s.replace('BufferedReader(InputStreamReader(stream, Charsets.UTF_8))','BufferedReader(InputStreamReader(NetworkMeter.input(Store.app,stream,"api"), Charsets.UTF_8))')
s=s.replace('        val out = conn.outputStream','        val out = NetworkMeter.output(Store.app,conn.outputStream,"upload")',1)
s=s.replace('            conn.outputStream.use { out ->','            NetworkMeter.output(Store.app,conn.outputStream,"upload").use { out ->',1)
s=s.replace('''        if (u.isNullOrBlank()) return null''','''        if (u.isNullOrBlank() || u.startsWith("secret://")) return null''',1)
s=s.replace('''        val json = try {''','''        check(owner == Store.lockIdentity) { "Account changed" }
        val json = try {''',1)
p.write_text(s)
p=N/'Media.kt';s=p.read_text().replace('''        MediaHttp.fileFor(ctx, url, chatId)''','''        if(url.startsWith("secret://"))SecretMedia14024.fileFor(ctx,url) else MediaHttp.fileFor(ctx, url, chatId)''',1)
s=s.replace('''        MediaCache.drop(ctx, url)''','''        if(url.startsWith("secret://"))SecretMedia14024.forget(ctx,url)
        MediaCache.drop(ctx, url)''',1)
s=s.replace('''        url.isNotBlank() && MediaCache.peek(ctx, url, false) != null''','''        if(url.startsWith("secret://"))SecretMedia14024.cached(ctx,url)!=null else url.isNotBlank() && MediaCache.peek(ctx, url, false) != null''',1)
s=s.replace('''        if (url.isBlank()) null else MediaCache.peek(ctx, url)?.absolutePath''','''        if(url.startsWith("secret://"))SecretMedia14024.cached(ctx,url)?.absolutePath else if (url.isBlank()) null else MediaCache.peek(ctx, url)?.absolutePath''',1)
p.write_text(s)
p=N/'E2E.kt';s=p.read_text().replace('    fun sealText(ctx:', '    @Synchronized fun sealText(ctx:',1).replace('    fun openText(ctx:','    @Synchronized fun openText(ctx:',1).replace('    fun reveal(ctx:','    @Synchronized fun reveal(ctx:',1)
s=s.replace('''    private fun cached(ctx: Context, env: String): String?''','''    fun forgetPlain(ctx:Context,env:String){sp(ctx).edit().remove(plainKey(env)).apply()}

    private fun cached(ctx: Context, env: String): String?''',1);p.write_text(s)
p=N/'ChatActivity.kt';s=p.read_text()
s=s.replace('''                    chatRow = c''','''                    chatRow = c
                    SecretMedia14024.register(c)
                    if(isSecret)titleView.text="🔒 "+chatTitleText.removePrefix("🔒 ")''',1)
s=s.replace('''        val md = o.optJSONObject("media")''','''        val decrypted = E2E.reveal(this,chatId,peerId,authorId,o.optString("text",""))
        val decoded = if(isSecret)SecretMedia14024.unpack(this,chatId,decrypted) else Pair(decrypted,null)
        val md = decoded.second ?: if(isSecret && E2E.isPair(decrypted)) null else o.optJSONObject("media")''',1)
s=s.replace('''text = E2E.reveal(this, chatId, peerId, authorId, o.optString("text", "")),''','''text = decoded.first,''',1)
s=s.replace('''    private fun sendPicked(uri: Uri, caption: String, spoiler: Boolean = false, qual: String = "hd") {''','''    private fun sendPicked(uri: Uri, caption: String, spoiler: Boolean = false, qual: String = "hd") {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}''',1)
s=s.replace('''    private fun showAttachSheet() {''','''    private fun showAttachSheet() {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}''',1)
s=s.replace('''    private fun send() {''','''    private fun send() {
        if(!chatMetaLoaded||(isSecret&&!secretReady)){toast(getString(R.string.secret_pending_14024));return}''',1)
s=s.replace('''Api.upload(''','''uploadForChat(''').replace('''Api.uploadStream(''','''uploadStreamForChat(''')
pos=s.index('    private fun sendPicked(')
s=s[:pos]+'''    private fun uploadForChat(bytes:ByteArray,name:String,progress:((Int)->Unit)?=null):JSONObject =
        if(isSecret)SecretMedia14024.upload(this,chatId,bytes.inputStream(),name,progress) else Api.upload(bytes,name,progress)
    private fun uploadStreamForChat(input:java.io.InputStream,total:Long,name:String,progress:((Int)->Unit)?=null):JSONObject =
        if(isSecret)SecretMedia14024.upload(this,chatId,input,name,progress) else Api.uploadStream(input,total,name,progress)

'''+s[pos:]
s=s.replace('''Cache.saveMessages(this@ChatActivity, chatId, arr)''','''Cache.saveMessages(this@ChatActivity, chatId, arr, allowCache = !isSecret && chatMetaLoaded)''')
s=s.replace('''    private fun purgeSecretLocal() {
''','''    private fun purgeSecretLocal() {
        SecretMedia14024.purge(this,chatId)
        val encryptedRows=Cache.loadMessages(this,chatId)
        if(encryptedRows!=null)for(i in 0 until encryptedRows.length())E2E.forgetPlain(this,encryptedRows.optJSONObject(i)?.optString("text")?:"")
''',1)
s=s.replace('''                val nm = parse(m)''','''                val nm = parse(m)
                if(chatMetaLoaded&&!nm.deleted)nm.mediaUrl?.let {url ->
                    IncomingMediaSaver.consider(applicationContext,chatId,nm.seq.toString(),url,nm.mediaKind,incoming=!nm.out,secret=isSecret,once=nm.mediaOnce,ttlSeconds=nm.mediaTtl)
                }''',1)
s=s.replace('''    private fun handlePicked(uri: Uri) {''','''    private fun handlePicked(uri: Uri) {
        if(MediaFormats.animationCandidate(this,uri)){pendingKind="gif";confirmSendMedia(uri,false);return}''',1)
s=s.replace('''if (!isVideo) setNeutralButton(getString(R.string.edit_photo))''','''if (!isVideo && !MediaFormats.animationCandidate(this,uri)) setNeutralButton(getString(R.string.edit_photo))''',1)
# One recorder owner; pause/resume and device choice never run a second MediaRecorder.
s=s.replace('''    private var secretReady = false''','''    private val voiceRecorder by lazy {VoiceRecorderController(applicationContext)}
    private var recordPauseButton:android.widget.Button?=null
    private var recordingMic:android.media.AudioDeviceInfo?=null
    private var secretReady = false''',1)
a=s.index('''            val out = File(cacheDir, "voice_"''',s.index('    private fun startRecording('));b=s.index('''            recording = true''',a)
s=s[:a]+'''            if(!chatMetaLoaded||(isSecret&&!secretReady))return
            if(!voiceRecorder.start(recordingMic)){toast(getString(R.string.voice_no_permission));return}
            recStart=System.currentTimeMillis()
'''+s[b:]
s=s.replace('''                    val sec = ((System.currentTimeMillis() - recStart) / 1000L).toInt()''','''                    voiceRecorder.sampleAmplitude()
                    val sec = (voiceRecorder.durationMs / 1000L).toInt()''',1)
s=s.replace('''            recTime.text = "0:00"''','''            recTime.text = "0:00"
            if(recBar.findViewWithTag<View>("record-pause-14024")==null){
                recordPauseButton=android.widget.Button(this).apply {
                    tag="record-pause-14024";text="Ⅱ";contentDescription=NativeMediaText.text(this@ChatActivity,"Pause / resume recording","توقف موقت / ادامه ضبط")
                    isEnabled=voiceRecorder.canPause
                    setOnClickListener {
                        val paused=voiceRecorder.state==VoiceRecorderController.State.PAUSED
                        if(if(paused)voiceRecorder.resume() else voiceRecorder.pause()){
                            text=if(paused)"Ⅱ" else "▶";if(paused)recPingStart() else recPingStop()
                        }
                    }
                }
                val px=(48*resources.displayMetrics.density).toInt()
                recBar.addView(recordPauseButton,LinearLayout.LayoutParams(px,px))
                val micChoice=android.widget.Button(this).apply{
                    text="🎙";contentDescription=NativeMediaText.text(this@ChatActivity,"Microphone input","ورودی میکروفن");setOnClickListener{chooseRecordingMic()}
                }
                recBar.addView(micChoice,LinearLayout.LayoutParams(px,px))
            }
            recordPauseButton?.text="Ⅱ"''',1)
a=s.index('''        val rec = recorder''',s.index('    private fun finishRecording('));b=s.index('''        if (!send || !ok || file == null)''',a)
s=s[:a]+'''        val captured=voiceRecorder.stop()
        val ok=captured!=null
        val file=captured?.file
        val seconds=((captured?.durationMs?:0L)/1000L).toInt()

'''+s[b:]
a=s.index('''        val replySeq = replyToSeq''',s.index('    private fun finishRecording('));b=s.index('''    // ---------- phase 5: typing signal ----------''',a)
body=s[a:b];end=body.rfind('\n    }');upload=body[:end]
s=s[:a]+'''        VoiceReview14024.show(this,file,captured?.durationMs?:seconds*1000L){out,duration->uploadReviewedVoice(out,duration)}
    }

    private fun uploadReviewedVoice(file:File,seconds:Int) {
'''+upload+'''\n    }

    private fun chooseRecordingMic(){
        if(android.os.Build.VERSION.SDK_INT<23)return
        val manager=getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
        val devices=manager.getDevices(android.media.AudioManager.GET_DEVICES_INPUT).filter{it.isSource}
        val labels=arrayOf(NativeMediaText.text(this,"Default microphone","میکروفن پیش‌فرض"))+devices.map{it.productName.toString()}.toTypedArray()
        Ui.AccentBuilder(this).setTitle(NativeMediaText.text(this,"Microphone input","ورودی میکروفن"))
            .setItems(labels){_,i->val device=if(i==0)null else devices[i-1]
                if(voiceRecorder.selectDevice(device))recordingMic=device
                else toast(NativeMediaText.text(this,"This input cannot be selected now","این ورودی اکنون قابل انتخاب نیست"))
            }.show()
    }

'''+s[b:]
s=s.replace('''    override fun onPause() {
''','''    override fun onPause() {
        if(recording)finishRecording(false)
''',1)
s=s.replace('''        PreparedPlayers.release(voicePreparing);voicePreparing=null''','''        PreparedPlayers.release(voicePreparing);voicePreparing=null
        voiceRecorder.cancel()''',1)
p.write_text(s)
p=N/'VoiceRecorderController.kt';s=p.read_text().replace('''    fun sampleAmplitude(): Float {''','''    fun selectDevice(device:AudioDeviceInfo?):Boolean {
        if(Build.VERSION.SDK_INT<23)return device==null
        return try{recorder?.setPreferredDevice(device)?:true}catch(_:Exception){false}
    }
    fun sampleAmplitude(): Float {''',1);p.write_text(s)
# Make storage UI use actual current account-scoped cache paths, not the retired v1 directory.
p=N/'NativeSettingsData.kt';s=p.read_text();a=s.index('''        val safe = chatId.map''');b=s.index('\n    }',a)
s=s[:a]+'''        return File(File(ctx.filesDir,"cache-v2/"+MediaSettings.scope()),"chat_"+MediaSettings.digest(chatId)+".json")'''+s[b:]
s=s.replace('''size(File(ctx.filesDir, "cache-v1"))''','''Cache.bytes(ctx)''').replace('''size(file), n''','''Cache.chatBytes(ctx,id)+MediaCache.chatBytes(ctx,id), n''')
s=s.replace('''        if (includeAttachments) {''','''        if (includeAttachments) {
            MediaCache.clearChat(ctx,chatId)''',1)
p.write_text(s)
# Server read receipts for missed calls; keep old local fallback for older servers.
p=N/'MainActivity.kt';s=p.read_text().replace('''    private fun markCallLogViewed(rows: org.json.JSONArray) {''','''    private fun markCallLogViewed(rows: org.json.JSONArray) {
        lifecycleScope.launch {try{withContext(Dispatchers.IO){Api.callsRead()}}catch(_:Exception){}}''',1)
s=s.replace('''    override fun onEvent(type: String, data: JSONObject) {''','''    override fun onEvent(type: String, data: JSONObject) {
        if(type=="call.logged"||type=="calls.read"){runOnUiThread{refreshCallBadge()};return}''',1)
p.write_text(s)
print('Wired recorder/review, encrypted attachments, actual cache policies, autosave, traffic streams and external player provider')
