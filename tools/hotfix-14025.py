from pathlib import Path
import re,json
R=Path(__file__).resolve().parents[1];N=R/'native/app/src/main/java/ir/local/messenger'
# Web uploads must use exactly the same authenticated device as the subsequent secret send.
p=R/'public/app.js';s=p.read_text();old='''async function uploadFile (file, name) {
  const res = await fetch(API_BASE + '/api/v1/upload?name=' + encodeURIComponent(name || file.name || 'file'), {
    method: 'POST', headers: { Authorization: 'Bearer ' + S.token }, body: file,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'آپلود ناموفق بود')
  return data
}''';new='''async function uploadFile (file, name) {
  // UPLOAD_DEVICE_14025: never upload under one identity and send under another.
  const token=S.token, dev=deviceId(), base=API_BASE
  const res = await fetch(base + '/api/v1/upload?name=' + encodeURIComponent(name || file.name || 'file'), {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'X-Device-Id':dev }, body: file,
  })
  const data = await res.json().catch(() => ({}))
  if(S.token!==token||deviceId()!==dev||API_BASE!==base)throw new Error('Upload account changed; select the file again.')
  if (!res.ok) throw new Error(data.error || 'آپلود ناموفق بود')
  return data
}'''
assert old in s,'Core uploader differs';p.write_text(s.replace(old,new,1))
p=R/'public/tg11.js';s=p.read_text();s=s.replace("    const tok = (window.S && window.S.token) || ''\n", "    const tok = (window.S && window.S.token) || ''\n    // UPLOAD_DEVICE_14025: progress uploads obey the same session/device contract.\n    const dev=typeof W.deviceId==='function'?W.deviceId():W.localStorage.getItem('deviceId')||''\n    const sameAccount=()=>((W.S&&W.S.token)||'')===tok&&((has('API_BASE')?W.API_BASE:'')||'')===base&&(typeof W.deviceId==='function'?W.deviceId():W.localStorage.getItem('deviceId')||'')===dev\n",1)
s=s.replace("      xhr.setRequestHeader('Authorization', 'Bearer ' + tok)","      xhr.setRequestHeader('Authorization', 'Bearer ' + tok)\n      xhr.setRequestHeader('X-Device-Id',dev)",1)
s=s.replace("      xhr.upload.onprogress = (e) => {","      xhr.upload.onprogress = (e) => {\n        if(!sameAccount()){xhr.abort();return}",1)
s=s.replace("      xhr.onload = () => {\n        let d = {}","      xhr.onload = () => {\n        if(!sameAccount()){reject(new Error('Upload account changed; select the file again.'));return}\n        let d = {}",1);p.write_text(s)
# Device ownership authorization remains intact on Node and Worker. No adopting old/unowned uploads.
# Native uploads already carried the device header; capture their entire identity before any I/O.
p=N/'Api.kt';s=p.read_text()
for signature,next_signature in [('    fun upload(', '    fun uploadStream('),('    fun uploadStream(', '    private fun finishUpload(')]:
 a=s.index(signature);b=s.index(next_signature,a+10);part=s[a:b]
 part=part.replace('''        val safe = URLEncoder.encode(name, "UTF-8")''','''        val uploadOwner=Store.lockIdentity;val uploadBase=base();val uploadToken=Store.token;val uploadDevice=Store.deviceId
        val safe = URLEncoder.encode(name, "UTF-8")''',1)
 part=part.replace('URL(base() + "/api/upload?name=" + safe)','URL(uploadBase + "/api/upload?name=" + safe)',1)
 part=part.replace('Store.token?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }','uploadToken?.let { conn.setRequestProperty("Authorization", "Bearer " + it) }',1)
 part=part.replace('conn.setRequestProperty("X-Device-Id", Store.deviceId)','conn.setRequestProperty("X-Device-Id", uploadDevice)',1)
 part=part.replace('''        return finishUpload(conn)''','''        val result=finishUpload(conn)
        check(Store.lockIdentity==uploadOwner&&Store.token==uploadToken&&Store.deviceId==uploadDevice&&base()==uploadBase){"Upload account changed; select the file again."}
        return result''',1)
 s=s[:a]+part+s[b:]
p.write_text(s)
# Accounts and QR rows use the identical horizontal 22dp-icon + 16dp-gap pattern as neighboring settings.
p=N/'SettingsActivity.kt';s=p.read_text();s=s.replace('''            row.orientation = android.widget.LinearLayout.VERTICAL
            row.setPadding((16 * d).toInt(), (13 * d).toInt(), (16 * d).toInt(), (13 * d).toInt())''','''            row.orientation = android.widget.LinearLayout.HORIZONTAL
            row.gravity=android.view.Gravity.CENTER_VERTICAL
            row.minimumHeight=(64*d).toInt();row.isFocusable=true
            row.setPadding((16 * d).toInt(), (14 * d).toInt(), (16 * d).toInt(), (14 * d).toInt())
            row.addView(android.widget.ImageView(this).apply{tag="accent";setImageResource(R.drawable.ic_group);setColorFilter(Ui.accent(this@SettingsActivity));importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},android.widget.LinearLayout.LayoutParams((22*d).toInt(),(22*d).toInt()))
            val textBox=android.widget.LinearLayout(this).apply{orientation=android.widget.LinearLayout.VERTICAL}
            row.addView(textBox,android.widget.LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=(16*d).toInt()})''',1)
a=s.index('    private fun addDeviceRow()');b=s.index('    private fun refreshDeviceRow',a)
part=s[a:b].replace('row.addView(title)','textBox.addView(title)').replace('row.addView(sub)','textBox.addView(sub)');s=s[:a]+part+s[b:]
a=s.index('    private fun addQrRow14024()');b=s.index('    private fun showProfileQr14024()',a)
s=s[:a]+'''    private fun addQrRow14024() {
        val anchor=findViewById<View>(R.id.row_username)?:return
        val parent=anchor.parent as? android.view.ViewGroup?:return
        if(parent.findViewWithTag<View>("profile_qr_14024")!=null)return
        val d=resources.displayMetrics.density
        val row=android.widget.LinearLayout(this).apply{
            tag="profile_qr_14024";orientation=android.widget.LinearLayout.HORIZONTAL;gravity=android.view.Gravity.CENTER_VERTICAL
            setPadding((16*d).toInt(),(14*d).toInt(),(16*d).toInt(),(14*d).toInt());minimumHeight=(64*d).toInt();isFocusable=true;isClickable=true
            val selectable=android.util.TypedValue();theme.resolveAttribute(android.R.attr.selectableItemBackground,selectable,true)
            if(selectable.resourceId!=0)setBackgroundResource(selectable.resourceId)
        }
        row.addView(android.widget.ImageView(this).apply{tag="accent";setImageResource(R.drawable.ic_qr_code_14025);setColorFilter(Ui.accent(this@SettingsActivity));importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},android.widget.LinearLayout.LayoutParams((22*d).toInt(),(22*d).toInt()))
        val textBox=android.widget.LinearLayout(this).apply{orientation=android.widget.LinearLayout.VERTICAL}
        textBox.addView(TextView(this).apply{setText(R.string.nqr_title);textSize=15.5f;setTextColor(Accent.col(this@SettingsActivity,R.color.text))})
        textBox.addView(TextView(this).apply{setText(R.string.nqr_row_note);textSize=12.5f;setTextColor(Accent.col(this@SettingsActivity,R.color.sub))})
        row.addView(textBox,android.widget.LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=(16*d).toInt()})
        row.setOnClickListener{showProfileQr14024()};parent.addView(row,parent.indexOfChild(anchor)+1);Ui.press(row)
    }

'''+s[b:]
s=s.replace('''Ui.AccentBuilder(this).setTitle(R.string.nui_accounts)
''','''Ui.AccentBuilder(this).setIcon(androidx.core.content.ContextCompat.getDrawable(this,R.drawable.ic_group)?.mutate()?.apply{setTint(Ui.accent(this@SettingsActivity))}).setTitle(R.string.nui_accounts)
''',1)
s=s.replace('''Ui.AccentBuilder(this).setTitle(R.string.nqr_title).setView(scroll)''','''Ui.AccentBuilder(this).setIcon(androidx.core.content.ContextCompat.getDrawable(this,R.drawable.ic_qr_code_14025)?.mutate()?.apply{setTint(Ui.accent(this@SettingsActivity))}).setTitle(R.string.nqr_title).setView(scroll)''',1);p.write_text(s)
# Real vector controls, not emoji/text buttons. 44dp touch areas inside a 52dp toolbar.
p=N/'ChatActivity.kt';s=p.read_text().replace('private var recordPauseButton:android.widget.Button?=null','private var recordPauseButton:android.widget.ImageButton?=null',1)
a=s.index('            if(recBar.findViewWithTag<View>("record-pause-14024")');b=s.index('            recLocked = false',a)
s=s[:a]+'''            if(recBar.findViewWithTag<View>("record-pause-14024")==null){
                val d=resources.displayMetrics.density;val touch=(44*d).toInt();val inset=(10*d).toInt()
                fun control(icon:Int,label:Int,tagName:String)=android.widget.ImageButton(this).apply{
                    tag=tagName;setImageResource(icon);setPadding(inset,inset,inset,inset);scaleType=android.widget.ImageView.ScaleType.CENTER_INSIDE
                    setColorFilter(Ui.accent(this@ChatActivity));contentDescription=getString(label);isFocusable=true
                    val v=android.util.TypedValue();theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless,v,true)
                    if(v.resourceId!=0)setBackgroundResource(v.resourceId) else setBackgroundColor(android.graphics.Color.TRANSPARENT)
                    androidx.appcompat.widget.TooltipCompat.setTooltipText(this,getString(label));Ui.press(this)
                }
                recordPauseButton=control(R.drawable.ic_pause,R.string.rec_pause_recording_14025,"record-pause-14024").apply{
                    visibility=if(voiceRecorder.canPause)View.VISIBLE else View.GONE
                    setOnClickListener{
                        val wasPaused=voiceRecorder.state==VoiceRecorderController.State.PAUSED
                        if(if(wasPaused)voiceRecorder.resume() else voiceRecorder.pause()){
                            setImageResource(if(wasPaused)R.drawable.ic_pause else R.drawable.ic_play)
                            val label=getString(if(wasPaused)R.string.rec_pause_recording_14025 else R.string.rec_resume_recording_14025)
                            contentDescription=label;androidx.appcompat.widget.TooltipCompat.setTooltipText(this,label)
                            if(wasPaused)recPingStart() else recPingStop()
                        }
                    }
                }
                val cancelAt=recBar.indexOfChild(findViewById<View>(R.id.rec_cancel)).coerceAtLeast(0)
                recBar.addView(recordPauseButton,cancelAt,LinearLayout.LayoutParams(touch,touch))
                val micChoice=control(R.drawable.ic_mic_input_14025,R.string.rec_input_14025,"record-input-14025").apply{
                    visibility=if(android.os.Build.VERSION.SDK_INT>=28)View.VISIBLE else View.GONE
                    setOnClickListener{chooseRecordingMic()}
                }
                recBar.addView(micChoice,cancelAt+1,LinearLayout.LayoutParams(touch,touch))
            }
            recordPauseButton?.apply{setImageResource(R.drawable.ic_pause);setColorFilter(Ui.accent(this@ChatActivity));contentDescription=getString(R.string.rec_pause_recording_14025);androidx.appcompat.widget.TooltipCompat.setTooltipText(this,contentDescription)}
            recBar.findViewWithTag<android.widget.ImageButton>("record-input-14025")?.setColorFilter(Ui.accent(this))
'''+s[b:]
# Rare music streaming fallback must not forward credentials to third-party origins.
s=s.replace('''                        val headers = HashMap<String,String>()
                        Store.token?.let { headers["Authorization"] = "Bearer " + it }
                        headers["X-Device-Id"] = Store.deviceId''','''                        val headers = MediaHttp.headers(src)''',1)
p.write_text(s)
p=R/'native/app/src/main/res/layout/activity_chat.xml';s=p.read_text();a=s.index('android:id="@+id/rec_bar"');b=s.index('</LinearLayout>',a)
part=s[a:b].replace('android:layout_height="40dp"','android:layout_height="52dp"',1).replace('android:paddingHorizontal="14dp"','android:paddingHorizontal="10dp"',1).replace('android:layout_width="34dp"','android:layout_width="44dp"').replace('android:layout_height="34dp"','android:layout_height="44dp"').replace('android:padding="8dp"','android:padding="10dp"');p.write_text(s[:a]+part+s[b:])
res=R/'native/app/src/main/res'
(res/'drawable/ic_qr_code_14025.xml').write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
<path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="2" android:pathData="M3,3h6v6H3zM15,3h6v6h-6zM3,15h6v6H3z" />
<path android:fillColor="#FFFFFFFF" android:pathData="M5,5h2v2H5zM17,5h2v2h-2zM5,17h2v2H5zM12,12h3v3h-3zM18,12h3v3h-3zM15,15h3v3h-3zM12,18h3v3h-3zM18,18h3v3h-3z" />
</vector>
''')
(res/'drawable/ic_mic_input_14025.xml').write_text('''<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
<path android:fillColor="#FFFFFFFF" android:pathData="M9,14c1.66,0 3,-1.34 3,-3V5c0,-1.66 -1.34,-3 -3,-3S6,3.34 6,5v6c0,1.66 1.34,3 3,3zM14,11h-2c0,1.66 -1.34,3 -3,3s-3,-1.34 -3,-3H4c0,2.76 1.79,5.08 4,5.8V21h2v-4.2c2.21,-0.72 4,-3.04 4,-5.8zM16,6h2V3h2v3h2v2h-6zM16,14h2v-3h2v3h2v2h-6zM18,8h2v2h-2zM18,16h2v5h-2z" />
</vector>
''')
for lang,labels in [('values',['مکث ضبط','ادامه ضبط','انتخاب ورودی میکروفن']),('values-en',['Pause recording','Resume recording','Microphone input'])]:
 (res/lang/'strings_hotfix_14025.xml').write_text('<resources>\n'+''.join(f'    <string name="{key}">{value}</string>\n' for key,value in zip(['rec_pause_recording_14025','rec_resume_recording_14025','rec_input_14025'],labels))+'</resources>\n')
# A failed stale upload must be selected again, never silently adopted by another device/account.
p=N/'Errs.kt';s=p.read_text().replace('''        if (s.isEmpty()) return ""''','''        if (s.isEmpty()) return ""
        if(s=="UPLOAD_OWNERSHIP_REQUIRED")return if(isEn())"This upload could not be verified. Select the original file and send it again." else "مالکیت این بارگذاری تأیید نشد. فایل اصلی را دوباره انتخاب و ارسال کنید."''',1);p.write_text(s)
print('Applied upload device headers, account-scope guards, settings icons and correctly sized vector recording controls. Server ownership checks unchanged.')
