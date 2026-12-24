/* Responsive server-management screen. No generic settings injectors or
 * substring translation; each UI sentence has an explicit FA/EN pair. */
(function(W,D){
  'use strict'
  function en(){return W.I18N&&W.I18N.lang()==='en'}
  function t(fa,english){return en()?english:fa}
  function el(tag,cls,text){var e=D.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
  function msg(host,text,bad){host.textContent=text;host.classList.toggle('is-error',!!bad)}
  function stamp(d){var pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}
  function field(host,id,label,type,hint){var wrap=el('div','admin-field');var lab=el('label','',label);lab.htmlFor=id;var input=el(type==='textarea'?'textarea':'input');input.id=id;input.name=id;if(type!=='textarea')input.type=type;else input.rows=4;input.autocomplete='off';wrap.append(lab,input);if(hint)wrap.appendChild(el('p','admin-hint',hint));host.appendChild(wrap);return input}
  function card(root,title,desc){var c=el('section','admin-card');c.appendChild(el('h3','',title));if(desc)c.appendChild(el('p','admin-hint',desc));root.appendChild(c);return c}
  function status(card){var o=el('div','admin-status');o.setAttribute('role','status');o.setAttribute('aria-live','polite');card.appendChild(o);return o}
  function button(host,label,fn,danger){var b=el('button','btn admin-button'+(danger?' danger':''),label);b.type='button';b.onclick=async function(){if(b.disabled)return;b.disabled=true;b.setAttribute('aria-busy','true');try{await fn(b)}catch(e){var out=host.closest('.admin-card').querySelector('.admin-status');msg(out,(e&&e.message)||t('عملیات ناموفق بود','Operation failed'),true)}finally{b.disabled=false;b.removeAttribute('aria-busy')}};host.appendChild(b);return b}
  function check(host,label,checked){var l=el('label','admin-check');var c=el('input');c.type='checkbox';c.checked=checked;l.append(c,el('span','',label));host.appendChild(l);return c}
  function confirm(title,label,action){return new Promise(resolve=>{W.confirmModal(title,label,async()=>{await action();resolve()})})}
  function totals(r){return t('تحویل‌شده: ','Delivered: ')+Number(r.delivered||0)+(r.queued?t(' · در صف: ',' · Queued: ')+Number(r.queued):'')}
  async function api(path,body){var r=await W.api(path,body,undefined,{timeoutMs:120000});if(r&&r.ok===false)throw new Error(r.error||t('این قابلیت روی سرور پشتیبانی نمی‌شود','This server does not support this operation'));return r}
  function render(host){
    host.classList.add('server-admin-page');host.dataset.page='adminPage'
    var root=el('div','admin-console');host.appendChild(root)
    var intro=el('div','admin-intro');intro.append(el('h2','',t('مدیریت سرور','Server management')),el('p','',t('ثبت‌نام، اعلان‌ها، پاک‌سازی و پشتیبان در یک‌جا.','Registration, notices, cleanup and backups in one place.')));root.appendChild(intro)
    var reg=card(root,t('ثبت‌نام کاربران و امکانات','User registration & features'),t('مدیریت فعال‌سازی ثبت‌نام و امکانات سرور.','Manage registration and server features.'))
    var allow=check(reg,t('اجازهٔ ساخت حساب جدید','Allow self-registration'),false);allow.disabled=true
    var allowSt=check(reg,t('فعال‌سازی استوری در سراسر سرور','Enable Stories system-wide'),true);allowSt.disabled=true
    var rs=status(reg);msg(rs,t('در حال بارگذاری…','Loading…'))
    allow.onchange=async()=>{allow.disabled=true;try{await api('admin/settings',{allowRegister:allow.checked,allowStories:allowSt.checked});msg(rs,t('تنظیم ذخیره شد','Setting saved'))}catch(e){allow.checked=!allow.checked;msg(rs,e.message,true)}finally{allow.disabled=false}}
    allowSt.onchange=async()=>{allowSt.disabled=true;try{await api('admin/settings',{allowRegister:allow.checked,allowStories:allowSt.checked});msg(rs,t('تنظیم ذخیره شد','Setting saved'))}catch(e){allowSt.checked=!allowSt.checked;msg(rs,e.message,true)}finally{allowSt.disabled=false}}

    /* v14.0.88: link previews & translation (server-side helpers) */
    var lpCard=card(root,t('پیش‌نمایش لینک و ترجمه','Link previews & translation'),t('برای کارت پیش‌نمایش، خودِ سرور صفحهٔ لینک را باز می‌کند؛ برای ترجمه، متن پیام از سرور به سرویس ترجمه می‌رود. چت‌های سرّی هرگز شامل نمی‌شوند.','For preview cards the server itself opens the linked page; for translation the message text goes from the server to the translation service. Secret chats are never included.'))
    var lpOn=check(lpCard,t('ساخت کارت پیش‌نمایش لینک','Build link preview cards'),true);lpOn.disabled=true
    var lpLan=check(lpCard,t('پیش‌نمایش نشانی‌های شبکهٔ داخلی (LAN) هم ساخته شود — فقط اگر لازم است','Also preview local-network (LAN) addresses — only if you need it'),false);lpLan.disabled=true
    var trWrap=el('div','admin-field');var trLab=el('label','',t('سرویس ترجمه','Translation service'));trLab.htmlFor='admin-tr-mode'
    var trSel=el('select');trSel.id='admin-tr-mode';trSel.name='admin-tr-mode';trSel.disabled=true
    ;[['google',t('Google Translate (بدون کلید)','Google Translate (no key)')],['libre',t('LibreTranslate (سرور خودتان)','LibreTranslate (self-hosted)')],['off',t('خاموش','Off')]].forEach(function(o){var op=el('option','',o[1]);op.value=o[0];trSel.appendChild(op)})
    trWrap.append(trLab,trSel);lpCard.appendChild(trWrap)
    var trUrl=field(lpCard,'admin-tr-url',t('نشانی LibreTranslate','LibreTranslate URL'),'url',t('مثلاً https://translate.example.com','e.g. https://translate.example.com'))
    var trKey=field(lpCard,'admin-tr-key',t('کلید API (اختیاری)','API key (optional)'),'password')
    var lpSt=status(lpCard);msg(lpSt,t('در حال بارگذاری…','Loading…'))
    var paintTr=function(){var lib=trSel.value==='libre';trUrl.closest('.admin-field').hidden=!lib;trKey.closest('.admin-field').hidden=!lib}
    trSel.onchange=paintTr;paintTr()
    var lpActs=el('div','admin-actions');lpCard.appendChild(lpActs)
    button(lpActs,t('ذخیرهٔ تنظیمات','Save settings'),async()=>{
      if(trSel.value==='libre'&&!/^https?:\/\/\S{3,}$/i.test(trUrl.value.trim())){msg(lpSt,t('نشانی LibreTranslate را درست وارد کنید','Enter a valid LibreTranslate URL'),true);return}
      var body={linkPreviews:lpOn.checked,linkPreviewLan:lpLan.checked,translate:trSel.value,translateUrl:trUrl.value.trim()}
      if(trKey.value)body.translateKey=trKey.value
      await api('admin/settings',body);trKey.value='';msg(lpSt,t('ذخیره شد؛ کاربران با بازکردن دوبارهٔ برنامه تغییر را می‌بینند','Saved — users see the change the next time the app loads'))
    })
    api('admin/settings').then(function(d){if(!lpCard.isConnected)return;var st=(d&&d.settings)||{};lpOn.checked=st.linkPreviews!==false;lpLan.checked=!!st.linkPreviewLan;trSel.value=['google','libre','off'].indexOf(st.translate)>=0?st.translate:'google';trUrl.value=st.translateUrl||'';trKey.placeholder=st.translateKey?t('ذخیره شده؛ برای تغییر، کلید تازه را بنویسید','Saved — type a new key to replace it'):'';lpOn.disabled=lpLan.disabled=trSel.disabled=false;paintTr();msg(lpSt,'')}).catch(function(e){msg(lpSt,e.message,true)})

    var ksCard=card(root,t('نسخه برنامه و به‌روزرسانی اجباری (Killswitch)','App version & Force update (Killswitch)'),t('تنظیم حداقل نسخه مجاز کلاینت‌ها و قطع دسترسی نسخه‌های قدیمی‌تر.','Set minimum client version and block older versions.'))
    var minVer=field(ksCard,'admin-min-ver',t('حداقل شماره نسخه مجاز (مثلاً 14040)','Minimum allowed version code (e.g. 14040)'),'number');minVer.value='14020'
    var forceUpd=check(ksCard,t('قطع فوری دسترسی نسخه‌های قدیمی‌تر (Killswitch فعال)','Immediately block older versions (Killswitch active)'),false)
    var ksStatus=status(ksCard)
    var ksActions=el('div','admin-actions');ksCard.appendChild(ksActions)
    button(ksActions,t('ذخیره تنظیمات نسخه','Save update settings'),async()=>{
      var c=parseInt(minVer.value,10)||14020
      try{
        await api('admin/settings',{minVersionCode:c,forceUpdate:forceUpd.checked})
        msg(ksStatus,t('تنظیمات نسخه با موفقیت ذخیره شد','Version settings saved successfully'))
      }catch(e){msg(ksStatus,e.message,true)}
    })
    var newCard=card(root,t('ساخت کاربر جدید','Create a new user'),t('کاربر در اولین ورود باید رمز موقت را عوض کند.','The user must change their temporary password at first sign-in.'))
    var form=el('form','admin-form');form.onsubmit=e=>e.preventDefault();newCard.appendChild(form)
    var name=field(form,'admin-name',t('نام نمایشی','Display name'),'text');name.required=true;name.maxLength=64;name.autocomplete='off'
    var user=field(form,'admin-username',t('شناسهٔ کاربری','Username'),'text',t('۳ تا ۳۲ حرف انگلیسی، عدد یا زیرخط','3–32 Latin letters, numbers or underscores'));user.dir='ltr';user.pattern='[A-Za-z0-9_]{3,32}';user.required=true
    var pass=field(form,'admin-password',t('رمز موقت','Temporary password'),'password',t('حداقل ۸ نویسه؛ رمز را امن به کاربر برسانید.','At least 8 characters; share it securely with the user.'));pass.required=true;pass.minLength=8;pass.autocomplete='new-password'
    var actions=el('div','admin-actions');form.appendChild(actions);var ns=status(newCard)
    button(actions,t('ساخت حساب','Create account'),async()=>{if(!form.reportValidity())return;var u=user.value.trim().replace(/^@/,'');var d=await api('admin/users/create',{name:name.value.trim(),username:u,password:pass.value});form.reset();msg(ns,t('حساب ساخته شد: @','Account created: @')+u+(d.recoveryPhrase?'\n'+t('عبارت بازیابی؛ در جای امن نگه دارید: ','Recovery phrase; store securely: ')+d.recoveryPhrase:''))})
    var bc=card(root,t('پیام همگانی و اطلاعیه','Broadcast message & notice'),t('پیام در گفتگوی سرویس برای کاربران ذخیره و ارسال می‌شود.','The notice is saved in each service chat, including for offline users.'))
    var title=field(bc,'admin-notice-title',t('عنوان (اختیاری)','Title (optional)'),'text');title.maxLength=200
    var targetLabel=el('label','admin-label');targetLabel.textContent=t('مخاطبان هدف','Target audience');bc.appendChild(targetLabel)
    var targetSel=el('select','admin-select');bc.appendChild(targetSel)
    targetSel.innerHTML=`
      <option value="all">${t('همهٔ کاربران','All users')}</option>
      <option value="week">${t('ثبت‌نام‌های هفته جدید (۷ روز اخیر)','New users this week (past 7 days)')}</option>
      <option value="month">${t('کاربران فعال ماه اخیر (۳۰ روز اخیر)','Active users this month (past 30 days)')}</option>
      <option value="direct">${t('ارسال مستقیم به یک کاربر خاص','Direct message to a specific user')}</option>
    `
    var directWrap=el('div','admin-direct-wrap');directWrap.style.display='none';bc.appendChild(directWrap)
    var directUser=field(directWrap,'admin-direct-user',t('شناسه کاربری یا نام کاربری (@username)','User ID or @username'),'text')
    targetSel.onchange=()=>{ directWrap.style.display=targetSel.value==='direct'?'block':'none' }
    var body=field(bc,'admin-notice-body',t('متن پیام','Message'),'textarea');body.maxLength=4000
    var bs=status(bc),ba=el('div','admin-actions');bc.appendChild(ba)
    async function showDelivery(out,r){msg(out,totals(r));if(r.queued&&r.id){let left=40;let timer=setInterval(async()=>{if(!host.isConnected||host.dataset.page!=='adminPage'||--left<0){clearInterval(timer);return}try{let d=await api('admin/broadcast/status?id='+encodeURIComponent(r.id));msg(out,totals(d));if(!d.queued)clearInterval(timer)}catch(e){clearInterval(timer)}},1500)}}
    button(ba,t('ارسال پیام / اطلاعیه','Send message / notice'),async()=>{
      if(!body.value.trim()){body.focus();msg(bs,t('متن پیام را وارد کنید','Enter a message'),true);return}
      var tgt=targetSel.value
      var uid=tgt==='direct'?directUser.value.trim().replace(/^@/,''):undefined
      if(tgt==='direct'&&!uid){directUser.focus();msg(bs,t('شناسه یا آیدی کاربر را وارد کنید','Enter user ID or username'),true);return}
      var r=await api('admin/broadcast',{text:body.value.trim(),title:title.value.trim(),target:tgt,userId:uid});showDelivery(bs,r);body.value=''
    })
    var pg=card(root,t('پاک‌سازی در بازهٔ زمانی','Cleanup by date range'),t('ابتدا تعداد را بررسی کنید. هشدار به‌تنهایی هیچ پیامی را حذف نمی‌کند.','Preview the count first. Sending a warning does not delete messages.'))
    pg.classList.add('admin-wide')
    var dates=el('div','admin-date-grid');pg.appendChild(dates)
    var from=field(dates,'admin-from',t('از تاریخ','From date'),'date'),to=field(dates,'admin-to',t('تا تاریخ','Through date'),'date')
    var mediaOnly=check(pg,t('فقط رسانه‌ها؛ متن پیام‌ها بماند','Media only; keep message text'),false)
    var deadline=field(pg,'admin-deadline',t('مهلت پشتیبان‌گیری در متن هشدار','Backup deadline shown in warning'),'datetime-local',t('این زمان فقط برای اطلاع‌رسانی است. حذف نهایی را مدیر جداگانه تأیید می‌کند.','This is an advisory deadline, not an automatic deletion schedule. The administrator confirms deletion separately.'));deadline.value=stamp(new Date(Date.now()+3*86400000))
    var ps=status(pg),pa=el('div','admin-actions');pg.appendChild(pa);var preview=null
    function range(){if(!from.value||!to.value)throw new Error(t('هر دو تاریخ را مشخص کنید','Choose both dates'));var a=new Date(from.value+'T00:00:00').getTime(),b=new Date(to.value+'T23:59:59.999').getTime();if(!Number.isFinite(a)||!Number.isFinite(b)||a>b)throw new Error(t('بازهٔ زمانی نامعتبر است','Invalid date range'));return {after:a,before:b,mediaOnly:mediaOnly.checked}}
    function reset(){preview=null;del.disabled=true;msg(ps,'')}
    from.oninput=to.oninput=mediaOnly.onchange=reset
    button(pa,t('بررسی تعداد، بدون حذف','Preview count'),async()=>{var r=range(),d=await api('admin/purge',{...r,dryRun:true});preview=JSON.stringify(r);del.disabled=Number(d.messages||0)===0;msg(ps,Number(d.messages||0)+t(' پیام در ',' messages in ')+Number(d.chats||0)+t(' گفتگو',' chats'))})
    button(pa,t('ارسال هشدار به کاربران','Send cleanup warning'),async()=>{var r=range(),at=new Date(deadline.value).getTime();if(!Number.isFinite(at)||at<=Date.now())throw new Error(t('مهلت باید در آینده باشد','The deadline must be in the future'));var text=t('هشدار پاک‌سازی پیام‌ها از ','Cleanup notice for messages from ')+from.value+t(' تا ',' through ')+to.value+'. '+t('لطفاً تا ','Please export anything you need before ')+new Date(at).toISOString()+'.';var d=await api('admin/purge/warn',{...r,at,text});showDelivery(ps,d)})
    button(pa,t('لغو هشدار فعال','Cancel active warning'),async()=>{await api('admin/purge/cancel',{});msg(ps,t('هشدار فعال لغو شد','Active warning cancelled'))})
    var del=button(pa,t('حذف دائمی موارد بررسی‌شده','Delete previewed items'),async()=>{var r=range();if(preview!==JSON.stringify(r))throw new Error(t('ابتدا تعداد را دوباره بررسی کنید','Preview the count again first'));W.confirmModal(t('این حذف برگشت‌پذیر نیست. ادامه می‌دهید؟','This deletion cannot be undone. Continue?'),t('حذف دائمی','Delete permanently'),async()=>{del.disabled=true;try{var d=await api('admin/purge',{...r,dryRun:false,confirm:'PURGE'});preview=null;msg(ps,Number(d.messages||0)+t(' مورد پاک شد',' items removed'))}catch(e){msg(ps,e.message,true)}finally{del.disabled=true}})},true);del.disabled=true
    var backup=card(root,t('پشتیبان پایگاه داده','Database backup'),t('فایل JSON شامل رکوردهاست، نه بایت رسانه‌های آپلودشده. برای بک‌آپ کامل، uploads یا R2/KV را هم نگه دارید.','The JSON file contains records, not uploaded media bytes. Back up uploads or R2/KV separately for a complete backup.'));backup.classList.add('admin-wide')
    var bk=status(backup),acts=el('div','admin-actions');backup.appendChild(acts)
    button(acts,t('دریافت پشتیبان JSON','Download JSON backup'),async()=>{var d=await api('admin/db-export');var url=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));var a=el('a');a.href=url;a.download='messenger-backup-'+new Date().toISOString().slice(0,10)+'.json';D.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);msg(bk,t('پشتیبان آماده شد','Backup downloaded'))})
    var input=el('input');input.type='file';input.accept='.json,application/json';input.hidden=true;backup.appendChild(input)
    button(acts,t('بازگردانی پشتیبان…','Restore backup…'),async()=>input.click(),true)
    input.onchange=async()=>{var f=input.files&&input.files[0];input.value='';if(!f)return;try{var snap=JSON.parse(await f.text());var db=snap.db||snap;if(!Array.isArray(db.users)||!Array.isArray(db.chats))throw new Error(t('این فایل پشتیبان معتبر نیست','Invalid backup file'));W.confirmModal(t('داده‌های فعلی با این پشتیبان جایگزین می‌شود. مطمئنید؟','This will replace current data with the backup. Are you sure?'),t('بازگردانی','Restore'),async()=>{try{await api('admin/db-import',{db,confirm:'REPLACE'});msg(bk,t('پشتیبان بازگردانی شد؛ صفحه تازه می‌شود','Backup restored; reloading'));setTimeout(()=>location.reload(),1000)}catch(e){msg(bk,e.message,true)}})}catch(e){msg(bk,e.message,true)}}
    api('admin/settings').then(d=>{if(!reg.isConnected)return;allow.checked=!(d.settings&&d.settings.allowRegister===false);allow.disabled=false;allowSt.checked=!(d.settings&&d.settings.allowStories===false);allowSt.disabled=false;if(d.settings){if(d.settings.minVersionCode)minVer.value=d.settings.minVersionCode;forceUpd.checked=!!d.settings.forceUpdate;}msg(rs,t('تنظیمات از سرور خوانده شد','Settings loaded from server'));if(d.purgePlan)msg(ps,t('یک هشدار پاک‌سازی فعال است','A cleanup warning is currently active'))}).catch(e=>msg(rs,e.message,true))
  }
  W.ServerAdmin={render:render}
})(window,document)
