/* Messenger 14024: explicit feature hooks. No body-wide polling or core wrappers. */
(function (W, D) {
  'use strict'
  const state = () => W.S || (typeof S !== 'undefined' ? S : null)
  const settings = () => typeof SET !== 'undefined' ? SET : (W.SET || {})
  const en = () => !!(W.I18N && W.I18N.lang() === 'en')
  const t = (fa, eng) => en() ? eng : fa
  const node = (tag, cls, text) => { const x = D.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x }
  const ic = (name, size) => W.icon ? W.icon(name, size || 20) : ''
  const say = text => W.toast && W.toast(text)
  const save = () => { if (W.saveSet) W.saveSet(); else localStorage.setItem('settings', JSON.stringify(settings())) }
  const num = n => W.faNum ? W.faNum(n) : String(n)
  const bytes = n => { if (n == null) return '—'; return n < 1024 ? num(n) + ' B' : n < 1048576 ? num((n / 1024).toFixed(1)) + ' KB' : num((n / 1048576).toFixed(1)) + ' MB' }
  const key = name => 'web14024:' + (W.API_BASE || location.origin) + ':' + (state() && state().me ? state().me.id : 'signed-out') + ':' + name
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) || fallback } catch (_) { return fallback } }
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (_) {} }
  const motionOK = () => settings().animations !== false && !settings().powerSaving && !(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches)

  function button(host, label, action, cls) {
    const b = node('button', 'w14-btn ' + (cls || ''), label); b.type = 'button'; b.onclick = action; host.appendChild(b); return b
  }
  function field(host, label, type, value) {
    const wrap = node('label', 'w14-field'); wrap.appendChild(node('span', '', label))
    const x = node(type === 'textarea' ? 'textarea' : 'input'); if (type !== 'textarea') x.type = type; x.value = value == null ? '' : value; x.dir = 'auto'
    wrap.appendChild(x); host.appendChild(wrap); return x
  }
  function select(host, label, options, value, fn) {
    const wrap = node('label', 'w14-field'); wrap.appendChild(node('span', '', label)); const s = node('select')
    options.forEach(([v, label]) => { const o = node('option', '', label); o.value = v; s.appendChild(o) }); s.value = String(value)
    s.onchange = () => fn(s.value); wrap.appendChild(s); host.appendChild(wrap); return s
  }
  function modal(title, cls) {
    const old = D.activeElement, back = node('div', 'w14-back'), card = node('section', 'w14-card ' + (cls || ''))
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', title); card.dir = en() ? 'ltr' : 'rtl'
    const head = node('header', 'w14-head'); head.appendChild(node('h2', '', title)); const close = button(head, '×', () => shut(), 'w14-close'); close.setAttribute('aria-label', t('بستن', 'Close'))
    const body = node('div', 'w14-body'); const foot = node('footer', 'w14-foot'); card.append(head, body, foot); back.appendChild(card); D.body.appendChild(back)
    const cleanups = []; let closed = false
    function shut() { if (closed) return; closed = true; D.removeEventListener('keydown', keys, true); cleanups.forEach(f => { try { f() } catch (_) {} }); back.remove(); if (old && old.isConnected) old.focus() }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut() }
      if (e.key === 'Tab') { const a = [...card.querySelectorAll('button,input,textarea,select,a[href],[tabindex="0"]')].filter(n => !n.disabled && n.offsetParent !== null); const f = a[0], l = a[a.length - 1]; if (!a.length) return; if (e.shiftKey && D.activeElement === f) { e.preventDefault(); l.focus() } else if (!e.shiftKey && D.activeElement === l) { e.preventDefault(); f.focus() } }
    }
    D.addEventListener('keydown', keys, true); back.onclick = e => { if (e.target === back) shut() }; close.focus()
    return { back, card, body, foot, close: shut, cleanup: f => cleanups.push(f) }
  }
  function secret(chat) { return !!(chat && chat.secret) }
  function visitChat(id) { const a = read(key('recent'), []).filter(x => x !== id); a.unshift(id); store(key('recent'), a.slice(0, 30)) }
  function switcher() {
    const s = state(); if (!s || !s.me) return
    const m = modal(t('گفتگوهای اخیر', 'Recent chats'))
    const q = field(m.body, t('جستجوی گفتگو', 'Search chats'), 'search'); q.autocomplete = 'off'
    const list = node('div', 'w14-chat-picker'); m.body.appendChild(list)
    const recent = read(key('recent'), []); const chats = [...s.chats.values()].sort((a, b) => {
      const ia = recent.indexOf(a.id), ib = recent.indexOf(b.id)
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (b.sortKey || 0) - (a.sortKey || 0)
    })
    function paint() {
      list.replaceChildren(); const query = q.value.trim().toLocaleLowerCase()
      const items = chats.filter(c => ((W.chatTitle ? W.chatTitle(c) : c.title) || '').toLocaleLowerCase().includes(query)).slice(0, 30)
      items.forEach(c => { const b = button(list, '', () => { m.close(); W.openChat(c.id) }, 'w14-chat-row'); if (W.chatAvatar) b.appendChild(W.chatAvatar(c, 'sm')); b.appendChild(node('span', 'w14-chat-name', W.chatTitle ? W.chatTitle(c) : c.title)); if (secret(c)) { const i = node('span', 'chat-secret-lock'); i.innerHTML = ic('lock', 15); b.appendChild(i) } if (c.unread) b.appendChild(node('span', 'badge', num(c.unread))) })
      if (!items.length) list.appendChild(node('p', 'w14-hint', t('گفتگویی یافت نشد', 'No chats found')))
    }
    q.oninput = paint; q.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); const b = list.querySelector('button'); if (b) b.focus() } if (e.key === 'Enter') { const b = list.querySelector('button'); if (b) b.click() } }; paint(); q.focus()
  }

  function longPress(el, action) {
    if (!el || el.dataset.w14Hold) return
    el.dataset.w14Hold = '1'; let timer = 0, start = null, held = false
    const cancel = () => { clearTimeout(timer); timer = 0; start = null }
    el.addEventListener('pointerdown', e => { if (e.button !== 0 || e.isPrimary === false) return; held = false; start = { x: e.clientX, y: e.clientY }; timer = setTimeout(() => { held = true; timer = 0; action(e) }, 500) })
    el.addEventListener('pointermove', e => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel() })
    el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel); el.addEventListener('pointerleave', cancel)
    el.addEventListener('click', e => { if (held) { held = false; e.preventDefault(); e.stopImmediatePropagation() } }, true)
    el.addEventListener('contextmenu', e => { if (held) { e.preventDefault(); e.stopPropagation() } })
  }
  function contactCard(u) {
    if (!u) return
    const s = state(), m = modal(t('کارت مخاطب', 'Contact card'), 'w14-contact')
    const hero = node('div', 'w14-contact-hero'); if (W.avatarEl) hero.appendChild(W.avatarEl(u, 'lg'))
    const h3 = node('h3', '', u.name || u.username || t('مخاطب', 'Contact'))
    if (W.isVerifiedAccount && W.isVerifiedAccount(u.id, u.username, u.superAdmin || (u.username && u.username.toLowerCase() === 'iamamir') || u.id === 'public' || u.id === 'sysbot')) {
      if (W.verifiedBadge) h3.appendChild(W.verifiedBadge())
    }
    hero.appendChild(h3)
    if (u.username) hero.appendChild(node('p', '', '@' + u.username)); if (u.phone) hero.appendChild(node('p', 'w14-contact-phone', u.phone)); if (u.bio) hero.appendChild(node('p', 'w14-hint', u.bio)); m.body.appendChild(hero)
    const open = async () => { try { const c = await W.api('chats', { peerId: u.id || '', username: u.username || '' }); s.chats.set(c.id, c); m.close(); W.openChat(c.id) } catch (e) { say(e.message) } }
    if (u.id || u.username) button(m.foot, t('پیام دادن', 'Message'), open, 'primary')
    if (u.id && s && s.me && u.id !== s.me.id && W.setContact) button(m.foot, t('افزودن به مخاطبان', 'Add contact'), async () => { try { await W.setContact(u.id, true); say(t('مخاطب ذخیره شد', 'Contact saved')) } catch (e) { say(e.message) } })
    if (u.username) button(m.foot, 'QR', () => profileQR(u))
  }
  function quickShare(msg, chat) {
    if (secret(chat) || msg.burned || (msg.media && (msg.media.once || msg.media.ttl))) { say(t('این پیام قابل اشتراک‌گذاری نیست', 'This message cannot be shared')); return }
    const m = modal(t('اشتراک‌گذاری سریع', 'Quick share'))
    m.body.appendChild(node('p', 'w14-share-preview', msg.text || (W.previewOf ? W.previewOf(msg) : '')))
    const account=key('recent'), current=state(), recentIds=read(account,[])
    const targets=[...current.chats.values()].filter(c=>c.id!==chat.id&&!secret(c)&&c.canSend!==false).sort((a,b)=>{
      const ai=recentIds.indexOf(a.id),bi=recentIds.indexOf(b.id);return (ai<0?999:ai)-(bi<0?999:bi)||(b.sortKey||0)-(a.sortKey||0)
    }).slice(0,5)
    let sending=false
    targets.forEach(c=>button(m.body,c.title||(c.peer&&c.peer.name)||t('گفتگو','Chat'),async()=>{
      if(sending||key('recent')!==account)return;sending=true
      try{await W.api('forward',{fromChatId:chat.id,seqs:[msg.seq],toChatIds:[c.id]});m.close();say(t('هدایت شد','Forwarded'))}
      catch(e){say(e.message)}finally{sending=false}
    },'w14-quick-target'))
    button(m.foot, t('هدایت به گفتگو', 'Forward to chat'), () => { m.close(); if(!state()||state().active!==chat.id){say(t('گفتگو تغییر کرد؛ دوباره پیام را انتخاب کنید.','The chat changed; select the message again.'));return} W.forwardModal(msg) }, 'primary')
    if (msg.text && navigator.share) button(m.foot, t('اشتراک‌گذاری متن', 'Share text'), async () => { try { await navigator.share({ text: msg.text }); m.close() } catch (e) { if (e.name !== 'AbortError') say(e.message) } })
    if (msg.text && navigator.clipboard) button(m.foot, t('رونوشت متن', 'Copy text'), async () => { try { await navigator.clipboard.writeText(msg.text); m.close(); say(t('رونوشت شد', 'Copied')) } catch (e) { say(e.message) } })
    if (msg.media) m.body.appendChild(node('p', 'w14-hint', t('فایل را از گزینهٔ دانلود ذخیره کنید؛ اشتراک سیستم در همهٔ مرورگرها در دسترس نیست.', 'Save files using Download; system file sharing is not supported in every browser.')))
  }
  function decorateMessage(wrap, msg, chat) {
    if (!msg.pending && !secret(chat) && !(msg.media && (msg.media.once || msg.media.ttl))) {
      const b = button(wrap, '', () => W.forwardModal(msg), 'w14-quick-share'); b.innerHTML = ic('forward', 17); b.title = t('هدایت · برای اشتراک نگه دارید', 'Forward · hold for quick share'); b.setAttribute('aria-label', b.title)
      longPress(b, () => quickShare(msg, chat))
    }
    const a = wrap.querySelector('.g-avatar'); if (a && msg.authorId) { a.tabIndex = 0; a.setAttribute('role', 'button'); a.onclick = e => { e.stopPropagation(); contactCard({ id: msg.authorId, name: msg.authorName, avatar: msg.authorAvatar }) }; a.onkeydown = e => { if (e.key === 'Enter') a.click() } }
  }

  function dust(seqs) {
    if (!motionOK() || D.hidden) return
    const host = D.getElementById('messages'); if (!host) return
    seqs.slice(0, 6).forEach(seq => { const n = host.querySelector('[data-seq="' + Number(seq) + '"] .bubble'); if (!n) return
      const r = n.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return
      const layer = node('div', 'w14-dust'); layer.setAttribute('aria-hidden', 'true'); const col = getComputedStyle(n).backgroundColor
      layer.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + Math.min(240, r.height) + 'px'; D.body.appendChild(layer)
      for (let i = 0; i < 48; i++) { const p = node('i'); p.style.cssText = 'left:' + ((i % 8) * 12.5) + '%;top:' + (Math.floor(i / 8) * 16.5) + '%;background:' + col + ';--dx:' + (24 + (i * 17 % 84)) + 'px;--dy:' + (-14 - (i * 19 % 64)) + 'px;animation-delay:' + (i % 5 * 24) + 'ms'; layer.appendChild(p) }
      setTimeout(() => layer.remove(), 1600)
    })
  }

  // Only completed Resource Timing transferSize values are added. A zero from
  // an opaque cross-origin resource is unknown, not invented download traffic.
  let usageKey = '', usage = null, usageTimer = 0
  function usageState() { const k = key('network'); if (k !== usageKey) { usageKey = k; usage = read(k, { since: Date.now(), received: 0, uploaded: 0, resources: 0, unknown: 0 }) } return usage }
  function persistUsage() { clearTimeout(usageTimer); usageTimer = setTimeout(() => { if (usage) store(usageKey, usage) }, 300) }
  function observeUpload(xhr) {
    const k = key('network'); let last = 0
    xhr.upload.addEventListener('progress', e => { if (key('network') !== k) return; const delta = Math.max(0, e.loaded - last); last = e.loaded; usageState().uploaded += delta; persistUsage() })
  }
  try {
    const po = new PerformanceObserver(list => {
      if (!state() || !state().me) return
      const u = usageState()
      list.getEntries().forEach(e => { if (!/^https?:/.test(e.name)) return; u.resources++; if (e.transferSize > 0) u.received += e.transferSize; else if (!e.decodedBodySize) u.unknown++ }); persistUsage()
    }); po.observe({ type: 'resource', buffered: false })
  } catch (_) {}

  let missed = 0, callPending = false
  function paintCallBadge(item) { const target = item || D.querySelector('.call-log-item'); if (!target) return; let b = target.querySelector('.w14-call-badge'); if (!missed) { if (b) b.remove(); return } if (!b) { b = node('span', 'w14-call-badge'); target.appendChild(b) } b.textContent = num(missed); b.setAttribute('aria-label', t('تماس بی‌پاسخ: ', 'Missed calls: ') + num(missed)) }
  async function refreshCalls() { if (callPending || !state() || !state().me || D.hidden) return; callPending = true; const account = key('callsSeen'); try { const r = await W.api('calls?limit=100'); if (key('callsSeen') !== account) return; const seen = Number(read(account, 0)); missed = Number.isFinite(r.unreadMissed)?r.unreadMissed:(r.calls || []).filter(c => c.status === 'missed' && !c.outgoing && c.at > seen).length; paintCallBadge() } catch (_) {} finally { callPending = false } }
  function markCallsSeen(calls) { W.api('calls/read',{}).catch(()=>{}); const newest = Math.max(0, ...calls.map(c => Number(c.at) || 0)); store(key('callsSeen'), Math.max(newest, Number(read(key('callsSeen'), 0)))); missed = 0; paintCallBadge() }

  function applyPower() {
    const on = !!settings().powerSaving; D.body.classList.toggle('power-saving', on)
    if (on) { D.querySelectorAll('.w14-dust').forEach(n => n.remove()); D.querySelectorAll('.messages video[autoplay],.mv8-strip video').forEach(v => { if(v.autoplay){v.dataset.w14Autoplay='1';v.autoplay=false} v.pause(); v.preload = 'none' }) }
    else D.querySelectorAll('video[data-w14-autoplay]').forEach(v=>{v.autoplay=true;delete v.dataset.w14Autoplay})
  }
  function storageSettings(host) {
    const s = settings(), box = node('section', 'w14-settings'); host.appendChild(box)
    box.appendChild(node('h3', '', t('مصرف، حافظه و ضبط', 'Usage, storage and recording')))
    const power = node('label', 'w14-toggle'); const cb = node('input'); cb.type = 'checkbox'; cb.checked = !!s.powerSaving; power.append(cb, node('span', '', t('صرفه‌جویی انرژی', 'Power saving'))); box.appendChild(power)
    cb.onchange = () => { s.powerSaving = cb.checked; save(); if (W.applySettings) W.applySettings(); applyPower() }
    box.appendChild(node('p', 'w14-hint', t('حرکت‌های تزئینی و پخش خودکار ویدیو متوقف می‌شوند؛ اعلان‌ها و دریافت پیام ادامه دارد.', 'Stops decorative motion and automatic video playback; notifications and message delivery remain enabled.')))
    const policy = s.cachePolicy || (s.cachePolicy = { maxMB: 128, perChatMB: 32, private: 30, group: 7, channel: 3, saved: 0 })
    const persistPolicy = () => { save(); if (W.VAULT && W.VAULT.enforcePolicy) W.VAULT.enforcePolicy().then(refreshSize) }
    select(box, t('سقف کش محلی گفتگوها', 'Conversation cache limit'), [32,64,128,256,512].map(n => [n, num(n) + ' MB']), policy.maxMB, v => { policy.maxMB = Number(v); persistPolicy() })
    select(box, t('سقف هر گفتگو', 'Per-chat limit'), [8,16,32,64,128].map(n => [n, num(n) + ' MB']), policy.perChatMB, v => { policy.perChatMB = Number(v); persistPolicy() })
    const days = [[1,t('۱ روز','1 day')],[3,t('۳ روز','3 days')],[7,t('۱ هفته','1 week')],[30,t('۱ ماه','1 month')],[0,t('تا سقف حافظه','Until cache limit')]]
    ;[['private','گفتگوهای خصوصی','Private chats'],['group','گروه‌ها','Groups'],['channel','کانال‌ها','Channels'],['saved','ذخیره‌شده‌ها','Saved messages']].forEach(([k,fa,eng]) => select(box,t('نگهداری · ','Keep · ')+t(fa,eng),days,policy[k],v=>{policy[k]=Number(v);persistPolicy()}))
    box.appendChild(node('p','w14-hint',t('محدودیت‌ها فقط نسخهٔ آفلاین گفتگو و فایل‌هایی را که داخل برنامه نگه داشته‌اید پاک می‌کنند، نه پیام سرور یا دانلودهای دستگاه. کش پوستهٔ برنامه جداست.','Limits remove only offline transcripts and media explicitly kept in this app, not server messages or device downloads. The app-shell cache is separate.')))
    const size = node('p','w14-hint',t('در حال اندازه‌گیری…','Measuring…')); box.appendChild(size)
    async function refreshSize(){if(!size.isConnected)return; try {const info=W.VAULT&&W.VAULT.cacheStats?await W.VAULT.cacheStats():null; if(info)size.textContent=t('کش مدیریت‌شده: ','Managed cache: ')+bytes(info.bytes)+t(' · گفتگوها: ',' · Chats: ')+num(info.chats);else size.textContent=t('اندازه‌گیری در این مرورگر در دسترس نیست','Measurement is unavailable in this browser')}catch(_){size.textContent=t('اندازه‌گیری ناموفق بود','Measurement failed')}}
    refreshSize()
    if(state()&&state().active)button(box,t('پاک کردن کش همین گفتگو','Clear this chat’s cache'),async()=>{const id=state().active;if(W.VAULT&&W.VAULT.clearChatCache)await W.VAULT.clearChatCache(id);await refreshSize();say(t('فقط کش این دستگاه پاک شد','Only this device’s cache was cleared'))})
    box.appendChild(node('h4','',t('ذخیرهٔ رسانهٔ دریافتی','Saving received media')))
    box.appendChild(node('p','w14-hint',t('مرورگر نمی‌تواند بی‌اجازه عکس و فیلم را خودکار در گالری دستگاه ذخیره کند. از دانلود یا اشتراک سیستم استفاده کنید. رسانهٔ سرّی یا یک‌بارمصرف ذخیره نمی‌شود.','Browsers cannot silently save received photos or videos into the device gallery. Use Download or system sharing. Secret and one-time media cannot be saved.')))
    box.appendChild(node('h4','',t('مصرف شبکهٔ اندازه‌گیری‌شده','Measured network usage')))
    const net=node('div','w14-network');box.appendChild(net)
    function paintNet(){const u=usageState();net.replaceChildren();[['دریافت ثبت‌شده','Measured received',u.received],['آپلود فایل ثبت‌شده','Measured file upload',u.uploaded]].forEach(([fa,eng,v])=>{const r=node('div','w14-stat');r.append(node('span','',t(fa,eng)),node('strong','',bytes(v)));net.appendChild(r)});net.appendChild(node('p','w14-hint',t('از ','Since ')+new Date(u.since).toLocaleString(en()?'en-US':'fa-IR')))}
    paintNet();button(box,t('تازه‌سازی مصرف','Refresh usage'),paintNet);button(box,t('صفر کردن شمارنده','Reset counters'),()=>{usage={since:Date.now(),received:0,uploaded:0,resources:0,unknown:0};usageKey=key('network');store(usageKey,usage);paintNet()})
    box.appendChild(node('p','w14-hint',t('دریافت از Resource Timing و آپلود از رویداد پیشرفت مرورگر اندازه‌گیری می‌شود. درخواست‌های پنهان میان‌دامنه، تماس زنده، SSE باز و بدنهٔ درخواست‌های JSON در این جمع نیستند؛ این آمار مصرف کل اینترنت دستگاه نیست.','Received bytes use Resource Timing; file-upload bytes use browser progress events. Opaque cross-origin requests, live calls, open SSE streams and JSON request bodies are excluded. This is not the device’s total internet usage.')))
    const mic=select(box,t('میکروفون ضبط صدا','Voice-recording microphone'),[['',t('پیش‌فرض دستگاه','Device default')]],s.microphoneId||'',v=>{s.microphoneId=v;save()})
    async function devices(request){let stream;try{if(!navigator.mediaDevices)throw new Error(t('این مرورگر ورودی صدا ندارد','Audio input is unavailable'));if(request)stream=await navigator.mediaDevices.getUserMedia({audio:true});const ds=await navigator.mediaDevices.enumerateDevices();mic.replaceChildren();[['',t('پیش‌فرض دستگاه','Device default')],...ds.filter(d=>d.kind==='audioinput').map((d,i)=>[d.deviceId,d.label||t('میکروفون ','Microphone ')+num(i+1)])].forEach(([v,label])=>{const o=node('option','',label);o.value=v;mic.appendChild(o)});mic.value=s.microphoneId||''}catch(e){if(request)say(e.message)}finally{if(stream)stream.getTracks().forEach(x=>x.stop())}}
    button(box,t('اجازه و تازه‌سازی میکروفون‌ها','Allow and refresh microphones'),()=>devices(true));devices(false)
  }

  function gifEditor(file, done) {
    const s=state(), chat=s&&s.active, account=s&&s.me&&s.me.id, m=modal(t('ویرایش گیف و زیرنویس','GIF and caption editor')),url=URL.createObjectURL(file)
    const img=node('img','w14-media-preview');img.alt=t('پیش‌نمایش گیف متحرک','Animated GIF preview');img.src=url;m.body.appendChild(img);m.cleanup(()=>URL.revokeObjectURL(url))
    const cap=field(m.body,t('زیرنویس','Caption'),'textarea');cap.maxLength=4000
    const label=node('label','w14-toggle'),spo=node('input');spo.type='checkbox';label.append(spo,node('span','',t('مخفی کردن پیش‌نمایش','Hide preview as spoiler')));m.body.appendChild(label)
    m.body.appendChild(node('p','w14-hint',t('انیمیشن اصلی بدون تبدیل یا حذف فریم فرستاده می‌شود. این ویرایشگر زیرنویس و پوشش پیش‌نمایش را تغییر می‌دهد؛ رسم روی فریم‌های گیف پشتیبانی نمی‌شود.','The original animation is sent without conversion or dropped frames. This editor changes captions and spoiler presentation; drawing on GIF frames is not supported.')))
    button(m.foot,t('ارسال گیف','Send GIF'),()=>{if(!state()||state().active!==chat||!state().me||state().me.id!==account){say(t('گفتگو تغییر کرده است','The conversation changed'));return}const text=cap.value.trim(),hidden=spo.checked;m.close();if(done)done(file,text,hidden);else W.uploadSend(file,'gif',text,null,hidden,'hd')},'primary')
  }
  function attachments(files) {
    const s=state(),chat=s.active,account=s.me.id,m=modal(t('پیش‌نمایش پیوست‌ها','Attachment preview'),'w14-attachments'),urls=[]
    const list=node('div','w14-attachment-list');m.body.appendChild(list)
    let items=files.map(file=>({file,kind:W.kindOf(file)}))
    const cap=field(m.body,t('زیرنویس مشترک (فقط پیوست اول)','Shared caption (first attachment only)'),'textarea');cap.maxLength=4000
    function paint(){list.replaceChildren();items.forEach((it,i)=>{const r=node('div','w14-attachment');if(['image','gif','video'].includes(it.kind)){const url=URL.createObjectURL(it.file);urls.push(url);const im=node(it.kind==='video'?'video':'img');im.src=url;if(im.tagName==='VIDEO'){im.preload='metadata';im.muted=true;im.playsInline=true}else im.alt=it.file.name;r.appendChild(im)}const info=node('div','w14-attachment-info');info.append(node('strong','',it.file.name),node('span','w14-hint',bytes(it.file.size)));r.appendChild(info);button(r,t('برداشتن','Remove'),()=>{items.splice(i,1);paint()});list.appendChild(r)});send.disabled=!items.length}
    const send=button(m.foot,t('ارسال پیوست‌ها','Send attachments'),async()=>{if(s.active!==chat||s.me.id!==account){say(t('گفتگو تغییر کرده است','The conversation changed'));return}send.disabled=true;const selected=items.slice(),text=cap.value.trim();m.close();for(let i=0;i<selected.length;i++){if(state().active!==chat||state().me.id!==account){say(t('گفتگو تغییر کرد؛ ارسال بقیه متوقف شد','Conversation changed; remaining attachments were not sent'));break}await W.uploadSend(selected[i].file,selected[i].kind,i===0?text:'',null,false,selected[i].kind==='image'?undefined:'hd')}},'primary')
    m.cleanup(()=>urls.forEach(u=>URL.revokeObjectURL(u)));paint()
  }

  async function jumpDate() {
    const s=state();if(!s||!s.active)return;const chat=s.active,m=modal(t('پرش به تاریخ','Jump to date'))
    const date=field(m.body,t('تاریخ','Date'),'date');const info=node('p','w14-hint',t('در صورت نیاز، تاریخچهٔ قدیمی‌تر بارگذاری می‌شود.','Older history is loaded when needed.'));m.body.appendChild(info)
    let cancelled=false;m.cleanup(()=>{cancelled=true})
    const go=button(m.foot,t('برو','Go'),async()=>{if(!date.value)return;go.disabled=true;const target=new Date(date.value+'T00:00:00').getTime();let tries=0
      try { while(!cancelled&&s.active===chat&&s.hasMore.get(chat)&&tries++<40){const all=W.msgsOf(chat).filter(x=>!x.deleted&&!x.burned);const first=all[0];if(first&&first.sentAt<=target)break;const r=await W.api('messages?chatId='+encodeURIComponent(chat)+'&limit=100'+(first?'&before='+first.seq:''));if(cancelled||s.active!==chat)return;const old=W.msgsOf(chat),seen=new Set(old.map(x=>x.seq)),fresh=(r.messages||[]).filter(x=>!seen.has(x.seq));s.msgs.set(chat,fresh.concat(old).sort((a,b)=>a.seq-b.seq));s.hasMore.set(chat,!!r.hasMore&&fresh.length>0);info.textContent=t('پیام بارگذاری‌شده: ','Messages loaded: ')+num(s.msgs.get(chat).length) }
        if(cancelled||s.active!==chat)return;const live=W.msgsOf(chat).filter(x=>!x.deleted&&!x.burned);const hit=live.find(x=>x.sentAt>=target)||live[live.length-1];if(!hit){info.textContent=t('پیامی یافت نشد','No messages found');go.disabled=false;return}if(tries>40&&live[0]&&live[0].sentAt>target){info.textContent=t('تاریخ هنوز در بازهٔ بارگذاری‌شده نیست؛ دوباره بزنید.','Date is outside loaded history; press Go again to continue.');go.disabled=false;return}m.close();W.renderMessages(false);W.scrollToSeq(hit.seq)
      }catch(e){info.textContent=e.message;go.disabled=false}},'primary')
  }
  function profileQR(user) {
    if(!user||!user.username)return
    const m=modal(t('کد QR مخاطب','Contact QR')),canvas=node('canvas','w14-qr');canvas.setAttribute('role','img');canvas.setAttribute('aria-label',t('کد QR واقعی مخاطب','Contact QR code'));m.body.appendChild(canvas)
    const payload=location.origin+location.pathname+'#user='+encodeURIComponent(user.username)
    const text=node('p','w14-qr-link',payload);m.body.appendChild(text)
    const color=field(m.body,t('رنگ کد (زمینه همیشه سفید)','Code color (background stays white)'),'color','#17212b')
    select(m.body,t('اندازه','Size'),[[256,'256 px'],[384,'384 px'],[512,'512 px']],384,v=>{size=+v;draw()});let size=384
    const hint=node('p','w14-hint',t('تولید کاملاً آفلاین، بدون لوگوی پوشاننده و با حاشیهٔ امن. باز کردن گفتگو به اتصال سرور نیاز دارد.','Generated entirely offline, without covering logos and with a quiet zone. Opening a chat still requires server connectivity.'));m.body.appendChild(hint)
    function draw(){try{if(!W.QR14024)throw new Error(t('رمزگذار QR بارگذاری نشده است','QR encoder is unavailable'));W.QR14024.draw(canvas,payload,{size,color:color.value});hint.classList.remove('error')}catch(e){canvas.width=0;hint.textContent=e.message;hint.classList.add('error')}}
    color.oninput=draw;draw();button(m.foot,t('دانلود QR','Download QR'),()=>{if(!canvas.width)return;canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='contact-qr.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)},'image/png')},'primary')
  }

  function reviewVoice(blob, duration, send) {
    const m=modal(t('بررسی و برش صدا','Review and trim voice message')),url=URL.createObjectURL(blob),a=node('audio','w14-audio');a.src=url;a.controls=true;m.body.appendChild(a);m.cleanup(()=>{a.pause();URL.revokeObjectURL(url)})
    const pair=node('div','w14-pair');m.body.appendChild(pair);const start=field(pair,t('از ثانیه','From second'),'number',0),end=field(pair,t('تا ثانیه','To second'),'number',duration.toFixed(2));[start,end].forEach(x=>{x.min='0';x.step='0.01';x.max=String(duration)})
    const hint=node('p','w14-hint',t('برش داخل مرورگر به WAV تبدیل می‌شود و ممکن است حجیم‌تر شود. نسخهٔ اصلی بدون تبدیل قابل ارسال است.','Browser trimming exports WAV and may increase file size. The original can be sent without conversion.'));m.body.appendChild(hint)
    const original=button(m.foot,t('ارسال صدای اصلی','Send original audio'),()=>{m.close();send(blob,duration)},'primary')
    const trim=button(m.foot,t('برش و ارسال','Trim and send'),async()=>{const from=+start.value,to=+end.value;if(!(from>=0&&to>from&&to<=duration+.1)){hint.textContent=t('بازهٔ برش نامعتبر است','Invalid trim range');return}trim.disabled=original.disabled=true;let ac
      try{ac=new (W.AudioContext||W.webkitAudioContext)();const decoded=await ac.decodeAudioData(await blob.arrayBuffer());const f=Math.floor(from*decoded.sampleRate),z=Math.min(decoded.length,Math.floor(to*decoded.sampleRate));if(z<=f)throw new Error(t('بازهٔ برش خالی است','The trim is empty'));const out=wav(decoded,f,z);m.close();send(out,(z-f)/decoded.sampleRate)}catch(e){hint.textContent=t('مرورگر این ضبط را برای برش باز نمی‌کند؛ صدای اصلی را بفرستید.','This browser cannot decode this recording for trimming; send the original instead.');trim.disabled=original.disabled=false}finally{if(ac)ac.close().catch(()=>{})}})
    if(!(W.AudioContext||W.webkitAudioContext))trim.disabled=true
    a.addEventListener('timeupdate',()=>{if(a.currentTime>+end.value)a.pause()});start.onchange=()=>{a.currentTime=Math.max(0,+start.value||0)}
  }
  function wav(buffer, from, to) {
    const channels=Math.min(2,buffer.numberOfChannels),frames=to-from,size=frames*channels*2,data=new ArrayBuffer(44+size),dv=new DataView(data)
    const str=(at,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(at+i,s.charCodeAt(i))};str(0,'RIFF');dv.setUint32(4,36+size,true);str(8,'WAVE');str(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,channels,true);dv.setUint32(24,buffer.sampleRate,true);dv.setUint32(28,buffer.sampleRate*channels*2,true);dv.setUint16(32,channels*2,true);dv.setUint16(34,16,true);str(36,'data');dv.setUint32(40,size,true)
    const ch=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));let p=44;for(let i=from;i<to;i++)for(let c=0;c<channels;c++){const n=Math.max(-1,Math.min(1,ch[c][i]));dv.setInt16(p,Math.round(n*(n<0?32768:32767)),true);p+=2}return new Blob([data],{type:'audio/wav'})
  }

  async function offlineMedia(md,chatId) {
    const chat=state()&&state().chats.get(chatId)
    if(!chat||chat.secret||md.once||md.ttl)return
    const url=W.VAULT&&await W.VAULT.fileUrl(md.url)
    if(!url){say(t('نسخهٔ آفلاین موجود نیست؛ ابتدا آن را نگه دارید.','No offline copy is available; keep this file first.'));return}
    const m=modal(t('نسخهٔ آفلاین','Offline copy')),flavor=W.mediaFlavor?W.mediaFlavor(md):md.kind
    const tag=flavor==='audio'?'audio':flavor==='video'?'video':flavor==='image'?'img':null
    if(tag){const el=node(tag,'w14-media-preview');el.src=url;if(tag!=='img'){el.controls=true;if(tag==='video')el.playsInline=true;m.cleanup(()=>el.pause())}else el.alt=md.name||'';m.body.appendChild(el)}else{const a=node('a','w14-btn',t('باز کردن فایل','Open file'));a.href=url;a.download=md.name||'file';m.body.appendChild(a)}
    m.cleanup(()=>URL.revokeObjectURL(url))
  }

  W.Web14024={offlineMedia,visitChat,switcher,contactCard,quickShare,decorateMessage,dust,storageSettings,applyPower,gifEditor,attachments,jumpDate,profileQR,reviewVoice,wav,observeUpload,refreshCalls,markCallsSeen,paintCallBadge,motionOK,modal,t}
  const build=D.querySelector('meta[name="app-build"]');if(!D.querySelector('link[data-web14024]')){const css=node('link');css.rel='stylesheet';css.href='upgrades-14024.css?v='+encodeURIComponent(build?build.content:'14024');css.dataset.web14024='1';D.head.appendChild(css)}
  longPress(D.getElementById('chat-head-main'),()=>{if(W.openChatSearch)W.openChatSearch();else{const b=D.getElementById('chat-search-btn');if(b)b.click()}})
  longPress(D.getElementById('back'),switcher)
  if(W.__liteMode)D.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();switcher()}})
  const search=D.getElementById('chat-search');if(search&&!search.querySelector('.w14-date-button')){const b=button(search,'',jumpDate,'w14-date-button');b.innerHTML=ic('clock',19);b.title=t('پرش به تاریخ','Jump to date');b.setAttribute('aria-label',b.title)}
  D.addEventListener('play',e=>{if(settings().powerSaving&&e.target.matches&&e.target.matches('.messages video[autoplay],.mv8-strip video')){if(e.target.autoplay){e.target.dataset.w14Autoplay='1';e.target.autoplay=false}e.target.pause()}},true)
  D.addEventListener('visibilitychange',()=>{if(!D.hidden)refreshCalls()})
  function ready(){if(state()&&state().active)visitChat(state().active);refreshCalls();applyPower();if(W.VAULT&&W.VAULT.enforcePolicy)W.VAULT.enforcePolicy();const match=/^#user=([A-Za-z0-9_]{3,32})$/.exec(location.hash);if(match&&state()&&state().me){history.replaceState(null,'',location.pathname+location.search);contactCard({username:match[1],name:'@'+match[1]})}}
  W.addEventListener('mrx-app-ready',ready);W.addEventListener('hashchange',ready);W.addEventListener('lang-changed',()=>{paintCallBadge()});ready()
})(window,document)
