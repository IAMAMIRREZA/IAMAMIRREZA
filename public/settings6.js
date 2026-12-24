/*
 * ---------------------------------------------------------------
 * ----------------------------------------------------------------
 */
(function () {
  if (window.SETTINGS6) return
  const W = window
  const D = document
  const $$ = id => D.getElementById(id)
  const avatarEl = (u, cls) => (typeof W.avatarEl === 'function' ? W.avatarEl(u, cls) : D.createElement('div'))
  const icon = (name, sz) => (typeof W.icon === 'function' ? W.icon(name, sz) : '')
  const S = W.S || { me: {} }
  const SET = W.SET || (W.SET = Object.assign(
    { theme: localStorage.getItem('theme') === 'light' ? 'light' : 'dark', fontSize: 15, sound: true },
    JSON.parse(localStorage.getItem('settings') || '{}')
  ))
  const saveSet = typeof W.saveSet === 'function' ? W.saveSet : function () {
    try { localStorage.setItem('settings', JSON.stringify(SET)) } catch (_) {}
  }

  const DEF = {
    sendOnEnter: true,
    preview: true,
    sendSound: false,
    numbers: 'auto',
    wallpaper: '',
    accent: '',
    accentTheme: '',
    bubble: 'round',
    animations: true,
    compact: false,
    autoDownload: true,
    lastSeen: true,
    imgQuality: 'compress'
  }
  for (const k in DEF) if (SET[k] === undefined) SET[k] = DEF[k]
  saveSet()

  const ACCENTS = ['', '#5288c1', '#3390ec', '#2ea6ff', '#4fae4e', '#d09306', '#cc5049', '#8e5bd6', '#e0679a']
  const PAPERS = [
    { id: '', label: 'پیش‌فرض' },
    { id: 'night', label: 'شب تلگرام' },
    { id: 'cosmos', label: 'کیهانی' },
    { id: 'emerald', label: 'زمردی' },
    { id: 'sunset', label: 'غروب صحرا' },
    { id: 'oceanic', label: 'اقیانوسی' },
    { id: 'neon', label: 'نئون بنفش' },
    { id: 'aurora', label: 'شفق قطبی' },
    { id: 'black', label: 'مشکی عمیق' },
    { id: 'gray', label: 'خاکستری سنگی' },
    { id: 'light', label: 'کاغذ روشن' },
    { id: 'cream', label: 'کرم ملایم' },
    { id: 'sapphire', label: 'یاقوت کبود' },
    { id: 'cyberpunk', label: 'سایبرپانک' },
    { id: 'forest', label: 'سبز جنگل' }
  ]

  function hexRgb (hex) {
    const h = String(hex).replace('#', '')
    const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h
    return [parseInt(f.slice(0, 2), 16) || 0, parseInt(f.slice(2, 4), 16) || 0, parseInt(f.slice(4, 6), 16) || 0]
  }
  function withAlpha (hex, a) { const [r, g, b] = hexRgb(hex); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')' }
  function lighten (hex, pct) {
    const [r, g, b] = hexRgb(hex)
    const f = v => Math.max(0, Math.min(255, Math.round(v + (255 - v) * (pct / 100))))
    return '#' + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, '0')).join('')
  }
  window.LOOK = { hexRgb, withAlpha, lighten }
  window.SETTINGS6 = { render: render }

  function accentLive () {
    if (!SET.accent) return false
    const th = themeId()
    if (!th) return true
    return (SET.accentTheme || '') === th
  }
  window.accentLive = accentLive

  function applyFont () {
    const f = SET.fontChoice || 'iransans'
    const map = {
      iransans: "var(--font-family-iransans)",
      vazirmatn: "var(--font-family-vazirmatn)",
      bnazanin: "var(--font-family-bnazanin)"
    }
    const val = map[f] || map.iransans
    if (D.documentElement && D.documentElement.style) D.documentElement.style.setProperty('--font-ui', val)
    if (D.body && D.body.style) D.body.style.fontFamily = val
  }
  window.applyFont = applyFont

  function applyLook () {
    applyFont()
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    D.body.classList.toggle('no-anim', SET.animations === false || SET.powerSaving === true || reduced)
    D.body.classList.toggle('power-saving', SET.powerSaving === true)
    if (window.Web14024) Web14024.applyPower()
    D.body.classList.toggle('bubble-flat', SET.bubble === 'flat')
    D.body.classList.toggle('compact', !!SET.compact)
    const targets = [D.documentElement, D.body]
    const useAccent = accentLive()
    const themed = !!themeId()
    for (const root of targets) {
      if (!root || !root.style) continue
      if (useAccent) {
        root.style.setProperty('--accent', SET.accent)
        root.style.setProperty('--accent-2', lighten(SET.accent, 14))
        root.style.setProperty('--accent-soft', withAlpha(SET.accent, .16))
        root.style.setProperty('--accent-dim', withAlpha(SET.accent, .38))
        root.style.setProperty('--out-bubble', SET.accent)
      } else if (!themed) {
        for (const v of ['--accent', '--accent-2', '--accent-soft', '--accent-dim', '--out-bubble']) root.style.removeProperty(v)
      } else {
        root.style.removeProperty('--out-bubble')
      }
    }
    const meta = D.querySelector('meta[name="theme-color"]')
    if (meta && !(themed && !useAccent)) {
      meta.setAttribute('content', (useAccent && SET.accent) || (D.body.classList.contains('light') ? '#ffffff' : '#17212b'))
    }
    if (SET.theme === 'system' && !themed) {
      const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      D.body.classList.toggle('light', !dark)
    }
    const m = $$('messages')
    if (m) {
      if (typeof window.applyChatWallpaper === 'function') {
        window.applyChatWallpaper(window.S && window.S.active)
      } else {
        const wp = (window.S && window.S.active && SET['chat_paper_' + window.S.active]) || SET.wallpaper
        if (!wp) { m.style.backgroundColor = ''; m.style.backgroundImage = ''; m.style.backgroundSize = '' }
        else if (wp[0] === '#') { m.style.backgroundColor = wp; m.style.backgroundImage = 'none' }
        else { m.style.backgroundImage = 'url("' + (typeof abs === 'function' ? abs(wp) : wp) + '")'; m.style.backgroundSize = 'cover' }
      }
    }
  }
  window.applyLook = applyLook
  const _applySettings = window.applySettings
  window.applySettings = function () { _applySettings(); applyLook() }
  if (window.matchMedia) {
    try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (SET.theme === 'system') applySettings() }) } catch (e) {}
  }

  function row (ic, label, sub, endEl, fn, danger) {
    const el = D.createElement('div')
    el.className = 'set-row' + (danger ? ' danger' : '')
    if (ic) { const i = D.createElement('span'); i.className = 'sr-icon'; i.innerHTML = icon(ic, 22); el.appendChild(i) }
    else { const i = D.createElement('span'); i.className = 'sr-icon'; el.appendChild(i) }
    const main = D.createElement('div'); main.className = 'sr-main'
    const t = D.createElement('div'); t.textContent = (W.I18N && typeof W.I18N.t === 'function') ? W.I18N.t(label) : label; main.appendChild(t)
    if (sub) { const s = D.createElement('div'); s.className = 'sr-sub'; s.textContent = (W.I18N && typeof W.I18N.t === 'function') ? W.I18N.t(sub) : sub; main.appendChild(s) }
    el.appendChild(main)
    if (endEl) { const e2 = D.createElement('div'); e2.className = 'sr-end'; if (typeof endEl === 'string') e2.textContent = endEl; else e2.appendChild(endEl); el.appendChild(e2) }
    if (fn) el.onclick = fn
    return el
  }
  function header (text) {
    const h = D.createElement('div'); h.className = 'set-head'; h.textContent = (W.I18N && typeof W.I18N.t === 'function') ? W.I18N.t(text) : text; return h
  }
  function block () { const d = D.createElement('div'); d.className = 'set-block'; return d }
  function sw (val, fn) { return switchEl(!!val, fn) }

  const stack = []
  function titleEl () { return D.querySelector('.settings-head .name') }
  /* v14.0.88: sub-page moves are announced so the WebK style can slide them */
  function navEvt (phase, dir) {
    try { W.dispatchEvent(new CustomEvent('settings6-nav', { detail: { phase: phase, dir: dir } })) } catch (_) {}
  }
  function openPage (title, builder) {
    const sub = stack.length > 0 && !$$('settings').classList.contains('hidden')
    if (sub) navEvt('before', 1)
    stack.push({ title, builder })
    render()
    if (sub) navEvt('after', 1)
  }
  function back () {
    stack.pop()
    if (!stack.length) { $$('settings').classList.add('hidden'); titleEl().textContent = 'تنظیمات'; return }
    navEvt('before', -1)
    render()
    navEvt('after', -1)
  }
  function render () {
    const cur = stack[stack.length - 1]
    if (!cur) return
    const b = $$('settings-body')
    if (!b) return
    b.innerHTML = ''
    b.classList.remove('server-admin-page')
    try {
      if (b.dataset) b.dataset.page = (cur.builder && cur.builder.name) || 'custom'
      else b.setAttribute('data-page', (cur.builder && cur.builder.name) || 'custom')
    } catch (_) {}
    const t = titleEl()
    if (t) t.textContent = (W.I18N && typeof W.I18N.t === 'function') ? W.I18N.t(cur.title) : cur.title
    if (typeof cur.builder === 'function') cur.builder(b, window.SETTINGS6 && window.SETTINGS6.ui)
    if (stack.length === 1) addSearch(b)
    b.scrollTop = 0
  }

  function addSearch (b) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    const box = D.createElement('div'); box.className = 'set-search'
    const ic = D.createElement('span'); ic.className = 'ss-ic'; ic.innerHTML = icon('search', 18)
    const inp = D.createElement('input'); inp.placeholder = isEn ? 'Search settings' : 'جستجو در تنظیمات'
    box.append(ic, inp)
    const first = b.querySelector('.set-profile') || b.firstChild
    if (first && first.nextSibling) b.insertBefore(box, first.nextSibling)
    else b.appendChild(box)
    const none = D.createElement('div'); none.className = 'set-nores hidden'; none.textContent = isEn ? 'No results found' : 'چیزی پیدا نشد'
    b.appendChild(none)
    inp.oninput = () => {
      const q = inp.value.trim().toLowerCase()
      let hits = 0
      b.querySelectorAll('.set-block').forEach(bl => {
        let vis = 0
        bl.querySelectorAll('.set-row').forEach(r => {
          const ok = !q || r.textContent.toLowerCase().indexOf(q) !== -1
          r.classList.toggle('dim', !ok)
          if (ok) vis++
        })
        hits += vis
        bl.classList.toggle('hidden', q && !vis)
        const h = bl.previousElementSibling
        if (h && h.classList.contains('set-head')) h.classList.toggle('hidden', !!q && !vis)
      })
      none.classList.toggle('hidden', !q || hits > 0)
    }
  }
  window.settingsBack = back

  function tr6 (fa, en) {
    try {
      const isEn = W.I18N && typeof W.I18N.lang === 'function' && W.I18N.lang() === 'en'
      if (isEn && en) return en
      return (W.I18N && W.I18N.t(fa)) || (isEn && en) || fa
    } catch (e) { return en || fa }
  }

  function main (b) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    if (titleEl()) titleEl().textContent = isEn ? 'Settings' : 'تنظیمات'
    const prof = D.createElement('div'); prof.className = 'set-profile'
    const wrap = D.createElement('div'); wrap.className = 'set-avatar-wrap'
    wrap.appendChild(avatarEl(S.me, 'lg'))
    const cam = D.createElement('div'); cam.className = 'cam'; cam.innerHTML = icon('camera', 16)
    wrap.appendChild(cam); wrap.title = tr6('تغییر عکس پروفایل', 'Change profile photo')
    wrap.onclick = () => { S.avatarTarget = null; $$('avatar-input').click() }
    const nm = D.createElement('div'); nm.className = 'name'; nm.textContent = S.me.name
    const un = D.createElement('div'); un.className = 'sub'; un.dir = 'ltr'; un.textContent = '@' + S.me.username
    prof.append(wrap, nm, un)
    if (window.Web14024) { const qr = D.createElement('button'); qr.type = 'button'; qr.className = 'btn w14-profile-qr'; qr.textContent = 'QR'; qr.setAttribute('aria-label', 'QR'); qr.onclick = () => Web14024.profileQR(S.me); prof.appendChild(qr) }
    b.appendChild(prof)

    const acc = block()
    acc.appendChild(row('user', tr6('نام نمایشی', 'Display name'), null, S.me.name, () => openPage(tr6('ویرایش پروفایل', 'Edit Profile'), profilePage)))
    acc.appendChild(row('link', tr6('شناسهٔ کاربری', 'Username'), tr6('آدرس عمومی شما برای پیدا شدن', 'Your public address so people can find you'), S.me.username ? '@' + S.me.username : tr6('تعیین نشده', 'Not set'), () => openPage(tr6('شناسهٔ کاربری', 'Username'), usernamePage)))
    const phRow = row('phone', tr6('شمارهٔ تلفن', 'Phone number'),
      S.me.phone ? tr6('دوستانتان می‌توانند با شماره پیدایتان کنند', 'Your friends can find you by your phone number') : tr6('ثبت نشده — بهتر است ثبتش کنید تا دوستانتان پیدایتان کنند', 'Not set — add it so your friends can find you'),
      S.me.phone || tr6('ثبت نشده', 'Not set'),
      () => openPage(tr6('ویرایش پروفایل', 'Edit Profile'), profilePage))
    if (!S.me.phone) phRow.classList.add('set-row-warn')
    acc.appendChild(phRow)
    acc.appendChild(row('bookmark', tr6('برچسب‌ها', 'Stickers'), tr6('بسته‌های نصب‌شده و ساخت بستهٔ تازه', 'Installed packs & create new pack'), null, () => { window.STICKERS7 && STICKERS7.manager() }))
    acc.appendChild(row('info', tr6('درباره', 'About'), null, S.me.bio || tr6('تنظیم نشده', 'Not set'), () => openPage(tr6('ویرایش پروفایل', 'Edit Profile'), profilePage)))
    b.append(header(tr6('حساب کاربری', 'Account')), acc)

    const s1 = block()
    s1.appendChild(row('bell', tr6('اعلان‌ها و صداها', 'Notifications and sounds'), null, null, () => openPage(tr6('اعلان‌ها و صداها', 'Notifications and sounds'), notifPage)))
    s1.appendChild(row('user', tr6('حریم خصوصی و امنیت', 'Privacy and security'), null, null, () => openPage(tr6('حریم خصوصی و امنیت', 'Privacy and security'), privacyPage)))
    s1.appendChild(row('archive', tr6('داده و حافظه', 'Data and storage'), null, null, () => openPage(tr6('داده و حافظه', 'Data and storage'), dataPage)))
    s1.appendChild(row('moon', tr6('ظاهر و گفتگوها', 'Appearance and chats'), null, null, () => openPage(tr6('ظاهر و گفتگوها', 'Appearance and chats'), lookPage)))
    s1.appendChild(row('folder', tr6('پوشه‌های گفتگو', 'Chat folders'), null, null, () => { window.TG6 && TG6.foldersModal() }))
    s1.appendChild(row('user', tr6('حساب‌ها', 'Accounts'), tr6('تا سه حساب روی این دستگاه', 'Up to 3 accounts on this device'),
      String(((window.ACCOUNTS && ACCOUNTS.list()) || []).length || 1),
      () => { window.ACCOUNTS && ACCOUNTS.open() }))
    s1.appendChild(row('device', tr6('دستگاه‌ها', 'Devices'), null, null, () => { window.TG6 && TG6.sessionsModal() }))
    const uiLangLabel = (() => {
      try { return (window.I18N && I18N.lang() === 'en') ? 'English' : 'فارسی' } catch (e) { return 'فارسی' }
    })()
    s1.appendChild(row('textsize', tr6('زبان و اعداد', 'Language and numbers'), null, uiLangLabel, () => openPage(tr6('زبان و اعداد', 'Language and numbers'), langPage)))
    b.append(header(tr6('تنظیمات', 'Settings')), s1)

    const s2 = block()
    s2.appendChild(row('bookmark', tr6('پیام‌های ذخیره‌شده', 'Saved messages'), tr6('یادداشت‌های شخصی شما', 'Your personal notes'), null, async () => {
      closeSettings()
      const saved = [...S.chats.values()].find(c => c.type === 'saved')
      if (saved) { openChat(saved.id); return }
      try { const d = await api('saved', {}); S.chats.set(d.id, d); renderChatList(); openChat(d.id) } catch (e) { toast(e.message) }
    }))
    s2.appendChild(row('link', tr6('پیوستن با لینک دعوت', 'Join with invite link'), null, null, () => { closeSettings(); window.joinByIdModal && window.joinByIdModal() }))
    if (S.me && S.me.superAdmin) {
      const repCount = Number(S.openReports || 0)
      const extra = repCount > 0 ? String(repCount) : null
      s2.appendChild(row('gear', isEn ? 'Server Management' : 'مدیریت سرور', isEn ? 'Registration, cleanup and backups' : 'ثبت‌نام، پاک‌سازی و پشتیبان', extra,
        () => openPage(isEn ? 'Server Management' : 'مدیریت سرور', adminPage)))
    }
    s2.appendChild(row('gear', tr6('سرور و اتصال', 'Server and connection'), null, null, () => openPage(tr6('سرور و اتصال', 'Server and connection'), serverPage)))
    s2.appendChild(row('search', tr6('کلیدهای میانبر', 'Keyboard shortcuts'), null, null, () => openPage(tr6('کلیدهای میانبر', 'Keyboard shortcuts'), shortcutsPage)))
    s2.appendChild(row('star2', tr6('معرفی ویژگی‌ها', 'Feature tour'), tr6('اسلایدهای انیمیشنی معرفی برنامه', 'Animated feature tour slides'), null, () => { closeSettings(); window.INTRO7 && INTRO7.show(true) }))
    s2.appendChild(row('info', tr6('دربارهٔ برنامه', 'About this app'), null, null, () => openPage(tr6('دربارهٔ برنامه', 'About this app'), aboutPage)))
    b.append(header(tr6('بیشتر', 'More')), s2)

    const s3 = block()
    s3.appendChild(row('logout', tr6('خروج از حساب', 'Log out'), null, null, () => confirmModal(tr6('از حساب خارج می‌شوید؟', 'Log out of this account?'), tr6('خروج', 'Log Out'), logout), true))
    b.append(s3)

    const f = D.createElement('div'); f.className = 'set-foot'
    const verStr = S.version ? (isEn ? S.version : faNum(S.version)) : ''
    f.textContent = isEn ? ('Messenger ' + verStr + ' — dependency-free, built for local networks') : ('پیام‌رسان ' + verStr + ' — بدون وابستگی، مناسب شبکهٔ محلی')
    b.appendChild(f)
  }

  function closeSettings () { stack.length = 0; $$('settings').classList.add('hidden'); titleEl().textContent = 'تنظیمات' }

  function profilePage (b) {
    const f1 = D.createElement('div'); f1.className = 'set-field'
    f1.innerHTML = '<label>نام نمایشی</label>'
    const nameInp = D.createElement('input'); nameInp.value = S.me.name; nameInp.maxLength = 64
    f1.appendChild(nameInp)
    const f2 = D.createElement('div'); f2.className = 'set-field'
    f2.innerHTML = '<label>درباره (بیو)</label>'
    const bioInp = D.createElement('input'); bioInp.value = S.me.bio || ''; bioInp.maxLength = 140
    bioInp.placeholder = 'چند کلمه دربارهٔ خودتان'
    f2.appendChild(bioInp)
    const hint = D.createElement('div'); hint.className = 'set-hint'
    hint.textContent = 'هر آنچه اینجا بنویسید در نمایهٔ شما برای دیگران دیده می‌شود.'
    const save = async () => {
      const name = nameInp.value.trim(); const bio = bioInp.value.trim()
      if (name === S.me.name && bio === (S.me.bio || '')) return
      try {
        const { user } = await api('profile', { name: name || S.me.name, bio })
        S.me = user; toast('پروفایل ذخیره شد')
      } catch (e) { toast(e.message) }
    }
    nameInp.onblur = save; bioInp.onblur = save
    const pic = block()
    const photos = Array.isArray(S.me.photos) ? S.me.photos : (S.me.avatar ? [{ id: S.me.avatar, url: S.me.avatar }] : [])
    if (photos.length) {
      const strip = D.createElement('div'); strip.className = 'ph-strip'
      photos.forEach((ph, i) => {
        const cell = D.createElement('div'); cell.className = 'ph-cell' + (i === 0 ? ' main' : '')
        const im = D.createElement('img'); im.src = ph.url; im.alt = ''
        cell.appendChild(im)
        if (i === 0) { const tag = D.createElement('span'); tag.className = 'ph-tag'; tag.textContent = 'اصلی'; cell.appendChild(tag) }
        const del = D.createElement('button'); del.className = 'ph-del'; del.type = 'button'; del.title = 'حذف'; del.textContent = '×'
        del.onclick = async ev => {
          ev.stopPropagation()
          try { const { user } = await api('profile/photo/remove', { photoId: ph.id }); S.me = user; toast('عکس حذف شد'); render() } catch (e) { toast(e.message) }
        }
        cell.appendChild(del)
        if (i !== 0) cell.onclick = async () => {
          try { const { user } = await api('profile/photo/main', { photoId: ph.id }); S.me = user; toast('عکس اصلی تغییر کرد'); render() } catch (e) { toast(e.message) }
        }
        strip.appendChild(cell)
      })
      pic.appendChild(strip)
      const note = D.createElement('div'); note.className = 'set-hint'
      note.textContent = 'برای انتخاب عکس اصلی روی آن بزنید. حداکثر ۸ عکس.'
      pic.appendChild(note)
    }
    pic.appendChild(row('camera', 'افزودن عکس پروفایل', photos.length ? photos.length + ' عکس از ۸' : 'هنوز عکسی ندارید', null, () => { S.avatarTarget = null; $$('avatar-input').click() }))

    const phBox = block()
    if (!S.me.phone) {
      const warn = D.createElement('div'); warn.className = 'set-warn'
      warn.textContent = 'شماره‌ای ثبت نکرده‌اید. با ثبتِ شماره، کسانی که شما را در دفترچهٔ تلفن خود دارند می‌توانند پیدایتان کنند و بازیابیِ حساب هم آسان‌تر می‌شود. شماره هرگز به دیگران نشان داده نمی‌شود.'
      phBox.appendChild(warn)
    }
    const phField = D.createElement('div'); phField.className = 'set-field'
    phField.innerHTML = '<label>شمارهٔ تلفن (اختیاری)</label>'
    let ph = null
    if (window.PHONE7) {
      ph = PHONE7.field(phField, {
        value: S.me.phone ? String(S.me.phone).replace(/^\+\d{1,4}/, '') : '',
        country: S.me.phoneCountry || ''
      })
    }
    const phBtn = D.createElement('button'); phBtn.className = 'btn'; phBtn.type = 'button'
    phBtn.style.margin = '8px 0 0'
    phBtn.textContent = S.me.phone ? 'ذخیرهٔ شماره' : 'افزودن شماره'
    phBtn.onclick = async () => {
      if (!ph) return
      const r = ph.paint()
      if (!r.ok) return
      try {
        const { user } = await api('profile', r.empty
          ? { phone: '' }
          : { phone: r.e164, phoneCountry: r.country })
        S.me = user
        toast(r.empty ? 'شماره حذف شد' : 'شماره ذخیره شد')
        render()
      } catch (e) { toast(e.message) }
    }
    phField.appendChild(phBtn)
    const phHint = D.createElement('div'); phHint.className = 'set-hint'
    phHint.textContent = 'هیچ کد تأییدی فرستاده نمی‌شود. شمارهٔ شما هرگز به دیگران نشان داده نمی‌شود؛ فقط کسانی که آن را در دفترچهٔ تلفن خود دارند می‌توانند شما را پیدا کنند.'
    const phSw = sw(S.me.phoneDiscoverable !== false, async on => {
      try {
        const { user } = await api('profile', { phoneDiscoverable: on })
        S.me = user
      } catch (e) { toast(e.message) }
    })
    phBox.append(phField, phHint)
    phBox.appendChild(row('user', 'پیدا شدن با شمارهٔ تلفن', 'اگر خاموش باشد، شمارهٔ شما در جستجوی مخاطبین دیده نمی‌شود', phSw, () => phSw.click()))

    b.append(f1, f2, hint, pic, header('شمارهٔ تلفن'), phBox)
  }

  function promptIslandAudience (isEn) {
    if (typeof showModal !== 'function') return
    showModal(m => {
      const h = D.createElement('h3')
      h.textContent = isEn ? 'Dynamic Island Audience' : 'مخاطبان جزیره پویا'
      const opts = [
        { v: 'all', label: isEn ? 'All chats (default)' : 'همهٔ گفتگوها (پیش‌فرض)' },
        { v: 'contacts', label: isEn ? 'My contacts only' : 'فقط مخاطبان من' },
        { v: 'selected', label: isEn ? 'Selected chats only' : 'فقط گفتگوهای انتخاب‌شده' }
      ]
      const cur = SET.dynamicIslandAudience || 'all'
      opts.forEach(o => {
        const r = D.createElement('div')
        r.style.padding = '12px 6px'
        r.style.cursor = 'pointer'
        r.style.display = 'flex'
        r.style.alignItems = 'center'
        r.style.justifyContent = 'space-between'
        r.style.borderBottom = '1px solid var(--border)'
        r.textContent = o.label
        if (cur === o.v) {
          const tick = D.createElement('span')
          tick.className = 'set-tick on'
          r.appendChild(tick)
        }
        r.onclick = () => {
          SET.dynamicIslandAudience = o.v
          saveSet()
          closeModal()
          render()
          toast(isEn ? 'Saved' : 'ذخیره شد')
        }
        m.appendChild(r)
      })
      const acts = D.createElement('div')
      acts.className = 'row-actions'
      const cancel = D.createElement('button')
      cancel.type = 'button'
      cancel.textContent = isEn ? 'Cancel' : 'انصراف'
      cancel.onclick = closeModal
      acts.appendChild(cancel)
      m.appendChild(acts)
    })
  }

  /* ---------- Notifications ---------- */
  function notifPage (b) {
    const g = block()
    const s1 = sw(SET.sound, on => { SET.sound = on; saveSet(); if (on) beep() })
    g.appendChild(row('bell', 'صدای اعلان', 'پخش صدا هنگام دریافت پیام', s1, () => s1.click()))
    const s2 = sw(SET.notif !== false, async on => {
      if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        const p = await Notification.requestPermission()
        if (p !== 'granted') { toast('اجازهٔ اعلان داده نشد'); s2.classList.remove('on'); return }
      }
      SET.notif = on; saveSet()
      if (on && window.showNotif) window.showNotif('پیام‌رسان', { body: 'اعلان‌ها روشن شد', icon: './icon-192.png' })
    })
    g.appendChild(row('info', 'اعلان روی دسکتاپ', 'وقتی صفحه در پس‌زمینه است', s2, () => s2.click()))
    const s3 = sw(SET.preview, on => { SET.preview = on; saveSet() })
    g.appendChild(row('smile', 'نمایش متن پیام در اعلان', 'در غیر این صورت فقط «پیام جدید»', s3, () => s3.click()))
    const s4 = sw(SET.sendSound, on => { SET.sendSound = on; saveSet(); if (on) beep() })
    g.appendChild(row('send', 'صدای ارسال پیام', null, s4, () => s4.click()))
    const isEn = W.I18N && W.I18N.lang() === 'en'
    const sIsland = sw(!!SET.dynamicIsland, on => { SET.dynamicIsland = on; saveSet() })
    g.appendChild(row('star', isEn ? 'Dynamic Island' : 'جزیره پویا (Dynamic Island)', isEn ? 'Live notification capsule on top of screen' : 'نمایش اعلان‌های زنده بالای صفحه با انیمیشن نرم', sIsland, () => sIsland.click()))
    const sGlass = sw(!!SET.dynamicIslandGlass, on => { SET.dynamicIslandGlass = on; saveSet() })
    g.appendChild(row('star2', isEn ? 'Liquid Glass Mode' : 'حالت شیشه‌ای مایع (Liquid Glass)', isEn ? 'Frosted translucent capsule instead of solid black' : 'کپسول شیشه‌ای مات به‌جای مشکی یکدست', sGlass, () => sGlass.click()))
    const sHalo = sw(!!SET.dynamicIslandHalo, on => { SET.dynamicIslandHalo = on; saveSet() })
    g.appendChild(row('sun', isEn ? 'Subtle Ambient Glow' : 'هاله نوری ملایم جزیره پویا', isEn ? 'Soft background ambient light around capsule' : 'نور ملایم محیطی پیرامون کپسول اعلان', sHalo, () => sHalo.click()))
    const sIslandGrp = sw(!!SET.dynamicIslandGroups, on => { SET.dynamicIslandGroups = on; saveSet() })
    g.appendChild(row('users', isEn ? 'Dynamic Island for Groups' : 'جزیره پویا برای گروه‌ها و کانال‌ها', isEn ? 'Disabled by default for groups' : 'پیش‌فرض فقط برای چت‌های شخصی فعال است', sIslandGrp, () => sIslandGrp.click()))
    const audVal = SET.dynamicIslandAudience || 'all'
    const audLabel = audVal === 'contacts' ? (isEn ? 'Contacts only' : 'فقط مخاطبان من') : (audVal === 'selected' ? (isEn ? 'Selected chats' : 'گفتگوهای انتخاب‌شده') : (isEn ? 'All chats' : 'همهٔ گفتگوها'))
    g.appendChild(row('user', isEn ? 'Island Notification Filter' : 'مخاطبان جزیره پویا', audLabel, null, () => {
      promptIslandAudience(isEn)
    }))
    b.append(header(isEn ? 'Notifications' : 'اعلان‌ها'), g)

    const muted = [...S.chats.values()].filter(c => c.muted)
    const g2 = block()
    if (!muted.length) g2.appendChild(row('bellOff', 'گفتگوی بی‌صدا ندارید', null, null, null))
    muted.forEach(c => {
      g2.appendChild(row('bellOff', c.title, 'بی‌صدا', 'روشن‌کردن', async () => {
        try { await api('pref', { chatId: c.id, muted: false }); c.muted = false; renderChatList(); render() } catch (e) { toast(e.message) }
      }))
    })
    b.append(header('گفتگوهای بی‌صدا'), g2)
  }

  /* ---------- Privacy ---------- */
  function usernamePage (b) {
    const f = D.createElement('div'); f.className = 'set-field'
    f.appendChild(Object.assign(D.createElement('label'), { textContent: 'شناسهٔ کاربری' }))
    const wrap = D.createElement('div'); wrap.className = 'uname-wrap'
    const at = D.createElement('span'); at.className = 'uname-at'; at.textContent = '@'
    const inp = D.createElement('input')
    inp.value = S.me.username || ''
    inp.maxLength = 32
    inp.placeholder = 'my_username'
    inp.autocomplete = 'off'
    inp.spellcheck = false
    wrap.append(at, inp)
    f.appendChild(wrap)
    const stat = D.createElement('div'); stat.className = 'uname-stat'
    const btn = D.createElement('button'); btn.className = 'btn'; btn.textContent = 'ذخیرهٔ شناسه'; btn.disabled = true
    const hint = D.createElement('div'); hint.className = 'set-hint'
    hint.textContent = '۵ تا ۳۲ نویسه، فقط حروف انگلیسی، عدد و خط زیر. دیگران می‌توانند شما را با همین شناسه در جستجو پیدا کنند.'
    let timer = null
    const check = () => {
      const v = inp.value.trim().replace(/^@/, '')
      inp.value = v
      if (v === (S.me.username || '')) { stat.textContent = 'شناسهٔ کنونی شما'; stat.className = 'uname-stat'; btn.disabled = true; return }
      if (!/^[a-zA-Z0-9_]{5,32}$/.test(v)) {
        stat.textContent = 'قالب نادرست است'
        stat.className = 'uname-stat bad'
        btn.disabled = true
        return
      }
      stat.textContent = 'در حال بررسی…'
      stat.className = 'uname-stat'
      clearTimeout(timer)
      timer = setTimeout(async () => {
        try {
          const d = await api('username?q=' + encodeURIComponent(v))
          if (inp.value.trim() !== v) return
          if (d.available) { stat.textContent = 'آزاد است — می‌توانید ذخیره کنید'; stat.className = 'uname-stat ok'; btn.disabled = false } else { stat.textContent = d.reason === 'format' ? 'قالب نادرست است' : 'این شناسه گرفته شده است'; stat.className = 'uname-stat bad'; btn.disabled = true }
        } catch (e) { stat.textContent = e.message; stat.className = 'uname-stat bad' }
      }, 350)
    }
    inp.oninput = check
    btn.onclick = async () => {
      btn.disabled = true
      try {
        const d = await api('username', { username: inp.value.trim() })
        S.me = d.user
        toast('شناسه ذخیره شد')
        stat.textContent = 'شناسهٔ کنونی شما'
        stat.className = 'uname-stat ok'
      } catch (e) { toast(e.message); btn.disabled = false }
    }
    const card = D.createElement('div')
    card.className = 'set-card'
    card.append(f, stat)
    const bar = D.createElement('div')
    bar.className = 'set-actions'
    bar.appendChild(btn)
    b.append(header('شناسهٔ کاربری'), card, bar, hint)
    check()
  }

  function passwordPage (b) {
    const mk = (label, ph) => {
      const f = D.createElement('div'); f.className = 'set-field'
      const l = D.createElement('label'); l.textContent = label; f.appendChild(l)
      const i = D.createElement('input'); i.type = 'password'; i.placeholder = ph || ''; i.autocomplete = 'off'
      f.appendChild(i)
      return { f, i }
    }
    const a = mk('گذرواژهٔ فعلی')
    const b1 = mk('گذرواژهٔ تازه', 'دست‌کم ۸ نویسه')
    const c1 = mk('تکرار گذرواژهٔ تازه')
    const btn = D.createElement('button'); btn.className = 'btn'; btn.textContent = 'تغییر گذرواژه'
    btn.onclick = async () => {
      if (b1.i.value !== c1.i.value) { toast('تکرار گذرواژه یکسان نیست'); return }
      if (b1.i.value.length < 8) { toast('گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد'); return }
      btn.disabled = true
      try {
        const d = await api('password', { current: a.i.value, next: b1.i.value })
        if (d.token) { S.token = d.token; localStorage.setItem('token', d.token) }
        a.i.value = b1.i.value = c1.i.value = ''
        toast('گذرواژه عوض شد')
      } catch (e) { toast(e.message) }
      btn.disabled = false
    }
    const hint = D.createElement('div'); hint.className = 'set-hint'
    hint.textContent = 'گذرواژه با الگوریتم scrypt و نمک یکتا ذخیره می‌شود و هرگز به صورت متن ساده نگه‌داری نمی‌شود.'
    b.append(header('تغییر گذرواژه'), a.f, b1.f, c1.f, btn, hint)
  }

  function getPrivacyTopics () {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    return [
      { key: 'lastSeen', icon: 'clock', label: isEn ? 'Last Seen & Online' : 'آخرین بازدید و آنلاین', note: isEn ? 'Who can see your last seen and online status' : 'چه کسانی می‌توانند زمان آخرین بازدید و وضعیت آنلاین شما را ببینند' },
      { key: 'seeStories', icon: 'star', label: isEn ? 'My Stories' : 'استوری‌های من', note: isEn ? 'Who can see your stories' : 'چه کسانی می‌توانند استوری‌های شما را ببینند' },
      { key: 'callsFrom', icon: 'phone', label: isEn ? 'Voice & Video Calls' : 'تماس با من', note: isEn ? 'Who can call you' : 'چه کسانی می‌توانند به شما زنگ بزنند' },
      { key: 'voiceMessages', icon: 'mic', label: isEn ? 'Voice & Video Messages' : 'پیام‌های صوتی و تصویری', note: isEn ? 'Who can send you voice and video messages in private chats' : 'چه کسانی می‌توانند در گفتگوی خصوصی برای شما پیام صوتی یا ویدیویی بفرستند' },
      { key: 'groupAdd', icon: 'users', label: isEn ? 'Group & Channel Invites' : 'افزودن من به گروه‌ها', note: isEn ? 'Who can add you to groups and channels' : 'چه کسانی می‌توانند شما را به گروه یا کانال اضافه کنند' },
      { key: 'forwardLink', icon: 'forward', label: isEn ? 'Forwarded Messages Link' : 'پیوند نام در بازنشر', note: isEn ? 'Who can link to your account when forwarding your messages' : 'وقتی پیامتان بازنشر می‌شود، نامتان به پروفایل وصل باشد' },
      { key: 'seePhoto', icon: 'image', label: isEn ? 'Profile Photo' : 'عکس پروفایل من', note: isEn ? 'Who can see your profile photos' : 'چه کسانی عکس شما را می‌بینند' },
      { key: 'seePhone', icon: 'hash', label: isEn ? 'Phone Number' : 'شمارهٔ تلفن من', note: isEn ? 'Who can see your phone number' : 'چه کسانی شمارهٔ شما را می‌بینند' },
      { key: 'seeBio', icon: 'info', label: isEn ? 'Bio' : 'دربارهٔ من', note: isEn ? 'Who can see your bio' : 'چه کسانی متن دربارهٔ شما را می‌بینند' }
    ]
  }

  function getPrivacyChoices () {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    return [
      { v: 'everyone', label: isEn ? 'Everybody' : 'همه' },
      { v: 'contacts', label: isEn ? 'My Contacts' : 'مخاطبان من' },
      { v: 'close_friends', label: isEn ? 'Close Friends' : 'دوستان نزدیک (Close Friends)' },
      { v: 'nobody', label: isEn ? 'Nobody' : 'هیچ‌کس' }
    ]
  }

  /* Cached so each row can show its current value without one request per row. */
  let PRIV = null

  function privacyLabel (v) {
    const choices = getPrivacyChoices()
    const hit = choices.filter(c => c.v === v)[0]
    return hit ? hit.label : choices[0].label
  }

  function privacyValue (key) {
    if (!PRIV) return (key === 'seePhone' ? 'contacts' : 'everyone')
    return PRIV[key] || (PRIV.privacy && PRIV.privacy[key]) || (key === 'seePhone' ? 'contacts' : 'everyone')
  }

  async function loadPrivacy () {
    try {
      const res = await api('privacy')
      PRIV = Object.assign({}, res.privacy || {}, res)
    } catch (e) { PRIV = PRIV || {} }
    return PRIV
  }

  function promptManageExceptions (topic, title, exKey, isEn, onUpdate) {
    if (typeof showModal !== 'function') return
    showModal(m => {
      const h = D.createElement('h3')
      h.textContent = title + ': ' + topic.label
      const note = D.createElement('p')
      note.className = 'set-hint'
      note.textContent = isEn ? 'Add specific user by username (@username) or ID:' : 'افزودن کاربر خاص با شناسه یا نام کاربری (@username):'
      const input = D.createElement('input')
      input.type = 'text'
      input.placeholder = isEn ? 'Username or ID' : 'نام کاربری یا شناسه'
      input.className = 'text-input'
      input.style.width = '100%'
      input.style.boxSizing = 'border-box'
      input.style.margin = '10px 0'

      const listDiv = D.createElement('div')
      listDiv.style.maxHeight = '180px'
      listDiv.style.overflowY = 'auto'
      listDiv.style.margin = '8px 0'

      function getCur () {
        if (!PRIV) return []
        const list = PRIV[exKey] || (PRIV.privacy && PRIV.privacy[exKey])
        return Array.isArray(list) ? list : []
      }

      function renderList () {
        listDiv.textContent = ''
        const cur = getCur()
        if (!cur.length) {
          const empty = D.createElement('div')
          empty.className = 'set-hint'
          empty.textContent = isEn ? 'No exceptions added yet.' : 'هنوز هیچ کاربری اضافه نشده است.'
          listDiv.appendChild(empty)
          return
        }
        cur.forEach(uid => {
          const r = D.createElement('div')
          r.style.display = 'flex'
          r.style.alignItems = 'center'
          r.style.justifyContent = 'space-between'
          r.style.padding = '6px 0'
          r.style.borderBottom = '1px solid var(--border)'
          const nameSpan = D.createElement('span')
          nameSpan.textContent = uid
          const delBtn = D.createElement('button')
          delBtn.type = 'button'
          delBtn.className = 'icon-btn'
          delBtn.textContent = '✕'
          delBtn.onclick = async () => {
            const next = cur.filter(x => x !== uid)
            const body = {}
            body[exKey] = next
            await api('privacy', body)
            PRIV = Object.assign({}, PRIV || {}, body)
            renderList()
            if (onUpdate) onUpdate()
            toast(isEn ? 'Removed' : 'حذف شد')
          }
          r.append(nameSpan, delBtn)
          listDiv.appendChild(r)
        })
      }
      renderList()

      const acts = D.createElement('div')
      acts.className = 'row-actions'
      const closeBtn = D.createElement('button')
      closeBtn.type = 'button'
      closeBtn.textContent = isEn ? 'Close' : 'بستن'
      closeBtn.onclick = closeModal

      const addBtn = D.createElement('button')
      addBtn.type = 'button'
      addBtn.className = 'btn'
      addBtn.textContent = isEn ? 'Add' : 'افزودن'
      addBtn.onclick = async () => {
        const val = input.value.trim().replace(/^@/, '')
        if (!val) return
        const cur = getCur()
        if (cur.includes(val)) { toast(isEn ? 'Already added' : 'قبلاً اضافه شده'); return }
        const next = [...cur, val]
        const body = {}
        body[exKey] = next
        try {
          await api('privacy', body)
          PRIV = Object.assign({}, PRIV || {}, body)
          input.value = ''
          renderList()
          if (onUpdate) onUpdate()
          toast(isEn ? 'Added' : 'افزوده شد')
        } catch (e) { toast(e.message) }
      }
      acts.append(closeBtn, addBtn)
      m.append(h, note, input, listDiv, acts)
    })
  }

  /* One topic, its choices shown as rounded rows with a checkmark. */
  function privacyTopicPage (topic) {
    return b => {
      const isEn = W.I18N && W.I18N.lang() === 'en'
      b.appendChild(header(topic.label))
      const g = block()
      const marks = {}
      const choices = getPrivacyChoices().filter(c => topic.key === 'seeStories' || c.v !== 'close_friends')
      choices.forEach(c => {
        const tick = D.createElement('span')
        tick.className = 'set-tick' + (privacyValue(topic.key) === c.v ? ' on' : '')
        marks[c.v] = tick
        g.appendChild(row(null, c.label, null, tick, async () => {
          Object.keys(marks).forEach(k => marks[k].classList.toggle('on', k === c.v))
          try {
            const body = {}
            body[topic.key] = c.v
            const res = await api('privacy', body)
            PRIV = Object.assign({}, PRIV || {}, res.privacy || {}, res, body)
            toast(isEn ? 'Saved' : 'ذخیره شد')
            updateExRow()
          } catch (e) { toast(e.message) }
        }))
      })
      b.appendChild(g)
      const note = D.createElement('div')
      note.className = 'set-hint'
      note.textContent = topic.note
      b.appendChild(note)

      b.appendChild(header(isEn ? 'Exceptions' : 'استثناها (کاربران خاص)'))
      const gEx = block()
      b.appendChild(gEx)
      const exKey = topic.key + 'Except'

      function updateExRow () {
        gEx.textContent = ''
        const curVal = privacyValue(topic.key)
        const curList = (PRIV && Array.isArray(PRIV[exKey])) ? PRIV[exKey] : []
        const exTitle = curVal === 'nobody' ? (isEn ? 'Always Allow' : 'همیشه مجاز') : (isEn ? 'Never Allow' : 'هرگز مجاز نیست')
        const exCount = curList.length ? (isEn ? `${curList.length} users` : `${curList.length} کاربر`) : (isEn ? 'Add Users' : 'افزودن کاربر')
        gEx.appendChild(row('user', exTitle, exCount, null, () => {
          promptManageExceptions(topic, exTitle, exKey, isEn, updateExRow)
        }))
      }
      updateExRow()
    }
  }

  function privacyRulesPage (b) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    b.appendChild(header(isEn ? 'Who Can See What' : 'چه کسی چه چیزی را می‌بینند'))
    const g = block()
    b.appendChild(g)
    const draw = () => {
      g.textContent = ''
      const topics = getPrivacyTopics()
      topics.forEach(t => {
        g.appendChild(row(t.icon, t.label, privacyLabel(privacyValue(t.key)), null,
          () => openPage(t.label, privacyTopicPage(t))))
      })
    }
    draw()
    loadPrivacy().then(draw)
    const note = D.createElement('div')
    note.className = 'set-hint'
    note.textContent = isEn
      ? '"My Contacts" includes people you have active private conversations with.'
      : '«مخاطبان من» کسانی هستند که با آنها گفتگوی خصوصی دارید.'
    b.appendChild(note)
  }

  /* Deleting the account. The password is checked by the server; this page
     only makes sure the choice is deliberate. */
  function deleteAccountPage (b) {
    b.appendChild(header('حذف حساب'))

    const warn = D.createElement('div')
    warn.className = 'set-danger-note'
    warn.textContent = 'با حذف حساب، نام و عکس و شمارهٔ شما پاک می‌شود، از همهٔ گروه‌ها خارج می‌شوید و نامتان برای دیگران به «Deleted Account» تغییر می‌کند. این کار برگشت‌پذیر نیست.'
    b.appendChild(warn)

    const f = D.createElement('div'); f.className = 'set-field'
    f.appendChild(Object.assign(D.createElement('label'), { textContent: 'گذرواژهٔ کنونی را برای تأیید وارد کنید' }))
    const pass = D.createElement('input')
    pass.type = 'password'
    pass.autocomplete = 'current-password'
    f.appendChild(pass)
    const card = D.createElement('div')
    card.className = 'set-card'
    card.appendChild(f)
    b.appendChild(card)

    const g = block()
    const wipe = sw(false, () => {})
    g.appendChild(row('eraser', 'پیام‌های من هم پاک شود', 'هر چه فرستاده‌اید از همهٔ گفتگوها برداشته می‌شود', wipe, () => wipe.click()))
    b.appendChild(g)

    const stat = D.createElement('div'); stat.className = 'uname-stat'
    b.appendChild(stat)

    const btn = D.createElement('button')
    btn.className = 'btn danger'
    btn.textContent = 'حذف همیشگیِ حساب'
    btn.onclick = () => {
      if (!pass.value) {
        stat.textContent = 'گذرواژه را وارد کنید'
        stat.className = 'uname-stat bad'
        return
      }
      confirmModal('مطمئنید حسابتان برای همیشه حذف شود؟', 'حذف حساب', async () => {
        btn.disabled = true
        stat.textContent = 'در حال حذف…'
        stat.className = 'uname-stat'
        try {
          await api('account/delete', { password: pass.value, wipeMessages: wipe.classList.contains('on') })
          if(window.ACCOUNTS && S.me){ACCOUNTS.remove(S.me.id);return}
          try { localStorage.removeItem('token');localStorage.removeItem('lastUser') } catch (e) {}
          if (window.VAULT && typeof VAULT.wipe === 'function') { try { VAULT.wipe() } catch (e) {} }
          location.reload()
        } catch (e) {
          btn.disabled = false
          stat.textContent = e.message
          stat.className = 'uname-stat bad'
        }
      })
    }
    const bar = D.createElement('div')
    bar.className = 'set-actions'
    bar.appendChild(btn)
    b.appendChild(bar)
  }

  function privacyPage (b) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    const g = block()
    g.appendChild(row('key', isEn ? 'Change Password' : 'تغییر گذرواژه', isEn ? 'Your account login password' : 'رمز ورود حساب شما', null, () => openPage(isEn ? 'Change Password' : 'تغییر گذرواژه', passwordPage)))
    if (window.AppLock) {
      const AL = window.AppLock
      const alSt = AL.state()
      g.appendChild(row('lock', isEn ? 'App Lock' : 'قفل برنامه',
        alSt.on ? (alSt.bio ? (isEn ? 'On — Biometric' : 'روشن — اثر انگشت یا چهره') : (isEn ? 'On — Passcode' : 'روشن — رمز قفل')) : (isEn ? 'Off' : 'خاموش'),
        null, () => openPage(isEn ? 'App Lock' : 'قفل برنامه', b2 => {
          AL.buildPage(b2, { row, header, block, sw, openPage, render })
        })))
    }
    if (window.ChatLock) {
      const nLocked = window.ChatLock.count()
      g.appendChild(row('lock', isEn ? 'Chat Lock' : 'قفل گفتگوها',
        nLocked ? (isEn ? nLocked + ' locked — kept in a hidden folder' : faNum(nLocked) + ' گفتگوی قفل — در پوشهٔ پنهان') : (isEn ? 'Lock single chats with a code' : 'قفل جداگانه برای هر گفتگو با رمز'),
        null, () => window.ChatLock.openSettings()))
    }
    g.appendChild(row('users', isEn ? 'Who Can See What' : 'چه کسی چه چیزی را می‌بیند', isEn ? 'Last seen, stories, calls, voice, photos, and bio' : 'آخرین بازدید، استوری، تماس، پیام صوتی، عکس و شماره', null,
      () => openPage(isEn ? 'Privacy' : 'حریم خصوصی', privacyRulesPage)))
    g.appendChild(row('user', isEn ? 'Blocked Users' : 'کاربران مسدودشده', null, null, () => { window.TG6 && TG6.blockedModal() }))
    g.appendChild(row('device', isEn ? 'Active Sessions' : 'نشست‌های فعال', isEn ? 'Log out from other devices' : 'خروج از دستگاه‌های دیگر', null, () => { window.TG6 && TG6.sessionsModal() }))
    const s1 = sw(SET.lastSeen, on => { SET.lastSeen = on; saveSet(); D.body.classList.toggle('hide-lastseen', !on) })
    g.appendChild(row('clock', isEn ? 'Show My Last Seen' : 'نمایش آخرین بازدید من', isEn ? 'Hide last seen status when turned off' : 'اگر خاموش باشد، وضعیت شما پنهان می‌شود', s1, () => s1.click()))
    b.append(header(isEn ? 'Privacy' : 'حریم خصوصی'), g)

    const g2 = block()
    g2.appendChild(row('eraser', isEn ? 'Clear All Drafts' : 'پاک‌کردن همهٔ پیش‌نویس‌ها', null, null, () => confirmModal(isEn ? 'Clear all drafts on this device?' : 'همهٔ پیش‌نویس‌های این دستگاه پاک شوند؟', isEn ? 'Clear' : 'پاک‌کردن', () => {
      for (const k of Object.keys(DRAFTS)) delete DRAFTS[k]
      localStorage.setItem('drafts', '{}')
      renderChatList(); toast(isEn ? 'Drafts cleared' : 'پیش‌نویس‌ها پاک شد')
    }), true))
    g2.appendChild(row('logout', isEn ? 'Log Out' : 'خروج از این دستگاه', null, null, () => confirmModal(isEn ? 'Are you sure you want to log out?' : 'از حساب خارج می‌شوید؟', isEn ? 'Log out' : 'خروج', logout), true))
    g2.appendChild(row('trash', isEn ? 'Delete Account' : 'حذف حساب', isEn ? 'Permanently delete account and data' : 'حساب و اطلاعات شخصی برای همیشه پاک می‌شود', null,
      () => openPage(isEn ? 'Delete Account' : 'حذف حساب', deleteAccountPage), true))
    b.append(header(isEn ? 'Security' : 'امنیت'), g2)
  }

  /* Server administration. Everything destructive counts first, so the
     operator sees the size of the damage before committing to it. */
  function adminPage (b) {
    window.ServerAdmin.render(b)
  }

  function dataPage (b) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    if (window.Web14024) Web14024.storageSettings(b)
    /* Export already existed; restoring one was the missing half. The server
       files the transcript into its own chat so nothing live is overwritten. */
    const imp = block()
    const impIn = D.createElement('input')
    impIn.type = 'file'; impIn.accept = 'application/json'; impIn.style.display = 'none'
    impIn.onchange = async () => {
      const file = impIn.files && impIn.files[0]
      if (!file) return
      try {
        const backup = JSON.parse(await file.text())
        const d = await api('import', { backup }, 'POST')
        toast((isEn ? 'Restored' : 'انجام شد') + ' — ' + d.messages + (isEn ? ' messages' : ' پیام'))
      } catch (e) { toast(e.message) }
    }
    imp.appendChild(impIn)
    if (window.V88 && typeof window.V88.backup === 'function') {
      imp.appendChild(row('shield', isEn ? 'Create Encrypted Backup' : 'ساخت پشتیبان رمزدار', isEn ? 'Chats and this device’s settings, locked with a password' : 'گفتگوها و تنظیمات این دستگاه، قفل‌شده با گذرواژه', null,
        () => { window.V88.backup().then(B => B.createFlow()).catch(e => toast(e.message)) }))
      imp.appendChild(row('archive', isEn ? 'Restore Encrypted Backup' : 'بازگردانی پشتیبان رمزدار', isEn ? 'A .mbak file made on any device' : 'فایل ‎.mbak‎ ساخته‌شده روی هر دستگاه', null,
        () => window.V88.restoreFromFile(false)))
    }
    imp.appendChild(row('archive', isEn ? 'Restore from Backup' : 'بازگردانی از پشتیبان', isEn ? 'Choose a previously exported JSON file' : 'فایل JSON که قبلاً گرفته‌اید', null, () => impIn.click()))
    b.append(header(isEn ? 'Backup' : 'پشتیبان'), imp)

    const g = block()
    const s1 = sw(SET.autoDownload, on => { SET.autoDownload = on; saveSet(); D.body.classList.toggle('no-autoload', !on) })
    g.appendChild(row('download', 'بارگذاری خودکار رسانه', 'خاموش‌کردن برای شبکه‌های کند', s1, () => s1.click()))
    b.append(header('دانلود'), g)

    const gq = block()
    ;[['compress', 'فشرده', 'بزرگ‌ترین ضلع تا ۱۲۸۰ پیکسل — حجمِ کم‌تر، ارسالِ سریع‌تر'],
      ['hd', 'اصل — HD', 'بایتِ اصلی، بی هیچ کاهشی'],
      ['file', 'فایل', 'عکس به‌عنوان سند می‌رود و در گفت‌وگو باز نمی‌شود']
    ].forEach(([id, label, sub]) => {
      const dot = D.createElement('span'); dot.className = 'radio' + (SET.imgQuality === id ? ' on' : '')
      gq.appendChild(row('image', label, sub, dot, () => { SET.imgQuality = id; saveSet(); render() }))
    })
    b.append(header('کیفیت ارسال عکس'), gq)

    const g2 = block()
    let bytes = 0
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); bytes += (localStorage.getItem(k) || '').length }
    const vOn = !(window.VAULT && VAULT.isOff())
    const sv = sw(vOn, on => {
      if (!window.VAULT) return
      VAULT.setOff(!on)
      toast(on ? 'گفتگوها روی این دستگاه ذخیره می‌شوند' : 'ذخیرهٔ محلی خاموش شد و حافظه پاک شد')
      if (on) setTimeout(() => location.reload(), 700)
    })
    g2.appendChild(row(
      'save', 'ذخیرهٔ گفتگوها روی این دستگاه',
      'باز شدنِ آنی و کارکرد آفلاین. روی رایانهٔ مشترک خاموش کنید.',
      sv, () => sv.click()
    ))
    g2.appendChild(row('archive', 'حجم دادهٔ محلی', null, faNum((bytes / 1024).toFixed(1)) + ' کیلوبایت'))
    g2.appendChild(row('trash', 'پاک‌کردن گفتگوهای ذخیره‌شده', 'فقط نسخهٔ این دستگاه پاک می‌شود؛ روی سرور دست نمی‌خورد', null, () => confirmModal('گفتگوهای ذخیره‌شده روی این دستگاه پاک شوند؟', 'پاک‌کردن', async () => {
      if (window.VAULT) await VAULT.wipe()
      toast('پاک شد'); setTimeout(() => location.reload(), 600)
    }), true))
    g2.appendChild(row('eraser', 'پاک‌کردن حافظهٔ پنهان', 'کش برنامه پاک و صفحه بازنشانی می‌شود', null, () => confirmModal('حافظهٔ پنهان پاک شود؟', 'پاک‌کردن', async () => {
      try { if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))) } } catch (e) {}
      toast('پاک شد'); setTimeout(() => location.reload(), 600)
    })))
    b.append(header('حافظه'), g2)

    const g3 = block()
    g3.appendChild(row('download', 'گرفتن نسخهٔ پشتیبان', 'همهٔ گفتگوها و پیام‌های شما در یک فایل JSON', null, async () => {
      try {
        const base = (typeof API_BASE === 'string' ? API_BASE : '') || ''
        const r = await fetch(base + '/api/export', { headers: { authorization: 'Bearer ' + S.token } })
        if (!r.ok) throw new Error('دریافت نسخهٔ پشتیبان ناموفق بود')
        const blob = await r.blob()
        const u = URL.createObjectURL(blob)
        const a2 = D.createElement('a')
        a2.href = u
        a2.download = 'messenger-backup-' + new Date().toISOString().slice(0, 10) + '.json'
        a2.click()
        setTimeout(() => URL.revokeObjectURL(u), 4000)
        toast('فایل پشتیبان ساخته شد')
      } catch (e) { toast(e.message) }
    }))
    b.append(header('پشتیبان‌گیری'), g3)
  }

  function themeId () {
    try { return (window.THEMES7 && THEMES7.current()) || '' } catch (e) { return '' }
  }

  let lookCategory = 'interface'
  function lookPage (b) {
    const isEnglish = W.I18N && W.I18N.lang() === 'en'
    const categories = [
      ['interface', 'رابط و شیشه', 'Interface & glass'], ['colors', 'پوسته و رنگ', 'Themes & color'],
      ['wallpaper', 'پس‌زمینه', 'Wallpaper'], ['chats', 'گفتگوها', 'Chats'], ['advanced', 'پیشرفته', 'Advanced']
    ]
    const tabs = D.createElement('div'); tabs.className = 'look-tabs'; tabs.setAttribute('role', 'tablist')
    const panels = {}, buttons = {}
    categories.forEach(([id, fa, en]) => {
      const btn = D.createElement('button'); btn.type = 'button'; btn.className = 'look-tab'; btn.textContent = isEnglish ? en : fa
      btn.setAttribute('role', 'tab'); btn.id = 'look-tab-' + id; btn.setAttribute('aria-controls', 'look-panel-' + id)
      const panel = D.createElement('section'); panel.className = 'look-panel'; panel.id = 'look-panel-' + id
      panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', btn.id)
      panels[id] = panel; buttons[id] = btn; tabs.appendChild(btn)
      btn.onclick = () => selectCategory(id)
    })
    const indicator = D.createElement('span'); indicator.className = 'look-tab-indicator'; indicator.setAttribute('aria-hidden', 'true'); tabs.prepend(indicator)
    function motionAllowed () {
      return !(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) && !D.body.classList.contains('no-anim') && !D.body.classList.contains('power-saving') && !D.body.classList.contains('lite-mode') && !W.__liteMode
    }
    let current = null
    function positionIndicator(btn, animate) {
      const before = indicator.getBoundingClientRect()
      indicator.getAnimations().forEach(a => a.cancel())
      indicator.style.left = btn.offsetLeft + 'px'; indicator.style.top = btn.offsetTop + 'px'
      indicator.style.width = btn.offsetWidth + 'px'; indicator.style.height = btn.offsetHeight + 'px'
      const after = indicator.getBoundingClientRect()
      if (animate && motionAllowed() && before.width && after.width && indicator.animate) {
        indicator.animate([{ transformOrigin: 'left center', transform: 'translateX(' + (before.left - after.left) + 'px) scaleX(' + (before.width / after.width) + ')' }, { transformOrigin: 'left center', transform: 'none' }], { duration: 270, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
    }
    function selectCategory(id) {
      const previous = current
      lookCategory = id; current = id
      categories.forEach(([key]) => { panels[key].hidden = key !== id; buttons[key].setAttribute('aria-selected', key === id ? 'true' : 'false'); buttons[key].tabIndex = key === id ? 0 : -1 })
      positionIndicator(buttons[id], !!previous && previous !== id)
      if (previous && previous !== id && motionAllowed() && panels[id].animate) {
        const dir = categories.findIndex(x => x[0] === id) > categories.findIndex(x => x[0] === previous) ? 1 : -1
        panels[id].animate([{ opacity: 0, transform: 'translate3d(' + (dir * 10) + 'px,0,0) scale(.992)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
      if (previous && buttons[id].scrollIntoView) buttons[id].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: motionAllowed() ? 'smooth' : 'auto' })
    }
    tabs.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      const i = categories.findIndex(x => x[0] === lookCategory), dir = e.key === 'ArrowRight' ? 1 : -1
      const id = categories[(i + dir + categories.length) % categories.length][0]
      selectCategory(id); buttons[id].focus(); e.preventDefault()
    })
    b.appendChild(tabs); categories.forEach(([id]) => b.appendChild(panels[id])); selectCategory(lookCategory)
    requestAnimationFrame(() => { if (tabs.isConnected) positionIndicator(buttons[current], false) })

    /* v14.0.88: Telegram Web / Liquid Glass / Classic */
    if (window.WebK && typeof window.WebK.section === 'function') {
      try { window.WebK.section(panels.interface, window.SETTINGS6.ui) } catch (e) {}
    }
    const pv = D.createElement('div'); pv.className = 'set-preview'
    const a = D.createElement('div'); a.className = 'pv-msg in'; a.textContent = isEnglish ? 'Hi! This is a sample message.' : 'سلام! این یک پیام نمونه است.'
    const c = D.createElement('div'); c.className = 'pv-msg out'; c.textContent = isEnglish ? 'See the size and colour right here 👌' : 'اندازه و رنگ را همین‌جا ببین 👌'
    pv.append(a, c)
    panels.chats.appendChild(pv)

    /* v14.0.89: Liquid Glass (style + quality) lives in the «طرح رابط کاربری» section above */

    const g = block()
    const themes = [['dark', 'شب'], ['light', 'روز'], ['system', 'خودکار (سیستم)']]
    themes.forEach(([id, label]) => {
      const dot = D.createElement('span'); dot.className = 'radio' + ((SET.theme === id && !themeId()) ? ' on' : '')
      g.appendChild(row(id === 'light' ? 'sun' : 'moon', label, null, dot, () => {
        if (window.THEMES7) THEMES7.clear()
        SET.theme = id; saveSet(); applySettings(); render()
      }))
    })
    panels.colors.append(header('پوسته'), g)

    if (window.THEMES7) {
      const grid = D.createElement('div')
      grid.className = 'thm-grid'
      const thmName = t => {
        try { return (window.I18N && I18N.lang() === 'en' && t.en) ? t.en : t.fa } catch (e) { return t.fa }
      }
      THEMES7.list.forEach(t => {
        const card = D.createElement('button')
        card.type = 'button'
        card.className = 'thm-card' + (themeId() === t.id ? ' on' : '')
        card.title = thmName(t)
        card.innerHTML =
          '<span class="thm-pv" style="background:' + t.bg + '">' +
            '<i class="thm-side" style="background:' + t.panel + '"></i>' +
            '<i class="thm-in" style="background:' + t.inBub + '"></i>' +
            '<i class="thm-out" style="background:' + t.outBub + '"></i>' +
            '<i class="thm-dot" style="background:' + t.accent + '"></i>' +
          '</span>' +
          '<span class="thm-name"></span>'
        card.querySelector('.thm-name').textContent = thmName(t)
        card.onclick = () => {
          THEMES7.apply(t.id)
          SET.theme = t.dark ? 'dark' : 'light'
          saveSet()
          render()
        }
        grid.appendChild(card)
      })
      const clr = block()
      clr.appendChild(row('eraser', 'بازگشت به پوستهٔ پیش‌فرض', null, null, () => {
        THEMES7.clear(); applySettings(); render()
      }))
      panels.colors.append(header('پوسته‌های رنگی'), grid, clr)
    }


    const pal = D.createElement('div'); pal.className = 'set-palette'
    ACCENTS.forEach(col => {
      const s = D.createElement('button'); s.type = 'button'
      s.className = 'swatch' + ((accentLive() ? (SET.accent || '') === col : col === '') ? ' on' : '') + (col ? '' : ' auto')
      if (col) s.style.background = col
      s.title = col || tr6('پیش‌فرض', 'Default')
      s.onclick = () => { SET.accent = col; SET.accentTheme = col ? themeId() : ''; saveSet(); applyLook(); render() }
      pal.appendChild(s)
    })
    panels.colors.append(header('رنگ تأکید'), pal)

    const pap = D.createElement('div'); pap.className = 'set-palette'
    PAPERS.forEach(p => {
      const s = D.createElement('button'); s.type = 'button'
      s.className = 'swatch' + ((SET.wallpaper || '') === p.id ? ' on' : '') + (p.id ? '' : ' auto')
      if (p.id) {
        if (p.id.startsWith('#')) s.style.background = p.id
        else if (window.WP_PRESETS && WP_PRESETS[p.id]) {
          const pr = WP_PRESETS[p.id]
          s.style.background = typeof pr === 'string' ? pr : (pr.dark || pr.light)
        } else {
          s.style.background = '#2c3e50'
        }
      }
      s.title = (W.I18N && W.I18N.t) ? W.I18N.t(p.label) : p.label
      s.onclick = () => { SET.wallpaper = p.id; saveSet(); applyLook(); render() }
      pap.appendChild(s)
    })
    const upl = block()
    upl.appendChild(row('image', 'انتخاب تصویر برای پس‌زمینه', null, null, () => {
      const inp = D.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'
      inp.onchange = async () => {
        const file = inp.files[0]; if (!file) return
        try { const up = await uploadFile(file); SET.wallpaper = up.url; saveSet(); applyLook(); toast('پس‌زمینه تنظیم شد'); render() } catch (e) { toast(e.message) }
      }
      inp.click()
    }))
    panels.wallpaper.append(header('پس‌زمینهٔ گفتگو'), pap, upl)

    const g2 = block()
    const range = D.createElement('input')
    range.type = 'range'; range.min = '12'; range.max = '22'; range.value = SET.fontSize
    range.onclick = e => e.stopPropagation()
    range.oninput = () => { SET.fontSize = Number(range.value); saveSet(); applySettings(); pv.style.setProperty('--msg-fs', SET.fontSize + 'px') }
    g2.appendChild(row('textsize', 'اندازهٔ متن پیام‌ها', null, range))
    const sB = sw(SET.bubble === 'round', on => { SET.bubble = on ? 'round' : 'flat'; saveSet(); applyLook() })
    g2.appendChild(row('smile', 'گوشه‌های گرد حباب‌ها', null, sB, () => sB.click()))
    const sC = sw(SET.compact, on => { SET.compact = on; saveSet(); applyLook() })
    g2.appendChild(row('readall', 'چیدمان فشرده', 'فاصلهٔ کمتر بین پیام‌ها', sC, () => sC.click()))
    const isEn = W.I18N && W.I18N.lang() === 'en'
    const sA = sw(SET.animations, on => { SET.animations = on; saveSet(); applyLook() })
    g2.appendChild(row('play', isEn ? 'Animations' : 'انیمیشن‌ها', null, sA, () => sA.click()))
    const sSuggest = sw(!!SET.smartEmojiSuggest, on => { SET.smartEmojiSuggest = on; saveSet(); })
    g2.appendChild(row('smile', isEn ? 'Smart emoji suggestions' : 'پیشنهاد هوشمند ایموجی', isEn ? 'Suggest matching emoji for typed words at start of message' : 'نمایش خودکار ایموجی هنگام نوشتن کلمات کوتاه در ابتدای پیام', sSuggest, () => sSuggest.click()))

    // Font selection
    const fBlock = block()
    const fontList = [
      ['iransans', isEn ? 'IRANSans (Default)' : 'ایران‌سنس (پیش‌فرض)'],
      ['vazirmatn', isEn ? 'Vazirmatn' : 'وزیرمتن'],
      ['bnazanin', isEn ? 'B Nazanin' : 'بی‌نازنین']
    ]
    const curFont = SET.fontChoice || 'iransans'
    fontList.forEach(([fid, flabel]) => {
      const dot = D.createElement('span')
      dot.className = 'radio' + (curFont === fid ? ' on' : '')
      fBlock.appendChild(row('textsize', flabel, null, dot, () => {
        SET.fontChoice = fid
        saveSet()
        applyFont()
        render()
      }))
    })
    panels.chats.append(header(isEn ? 'App Font' : 'فونت برنامه'), fBlock)

    // Quick Reaction selection
    const rBlock = block()
    const curQR = SET.quickReaction || '❤️'
    rBlock.appendChild(row('smile', isEn ? 'Quick Reaction (Double-Tap)' : 'واکنش سریع (دابل‌تپ)', isEn ? 'Double click message to send' : 'ایموجی واکنش هنگام دوبار کلیک روی پیام', curQR, () => {
      const emojis = ['❤️', '👍', '🔥', '😂', '😮', '😢', '🎉', '👏']
      if (typeof showModal === 'function') {
        showModal(m => {
          m.className = 'modal'
          m.style.maxWidth = '320px'
          m.style.textAlign = 'center'
          const h = D.createElement('h3')
          h.textContent = isEn ? 'Quick Reaction' : 'واکنش سریع'
          m.appendChild(h)
          const p = D.createElement('div')
          p.className = 'set-palette'
          p.style.justifyContent = 'center'
          p.style.gap = '10px'
          p.style.margin = '14px 0'
          emojis.forEach(em => {
            const btn = D.createElement('button')
            btn.type = 'button'
            btn.className = 'swatch' + (curQR === em ? ' on' : '')
            btn.style.fontSize = '22px'
            btn.style.display = 'flex'
            btn.style.alignItems = 'center'
            btn.style.justifyContent = 'center'
            btn.textContent = em
            btn.onclick = () => {
              SET.quickReaction = em
              saveSet()
              closeModal()
              render()
            }
            p.appendChild(btn)
          })
          m.appendChild(p)
        })
      }
    }))
    panels.chats.append(header(isEn ? 'Quick Reaction' : 'واکنش سریع'), rBlock)

    const sAnimEm = sw(SET.animatedEmojis !== false, on => { SET.animatedEmojis = on; saveSet(); if (S.active) renderMessages() })
    g2.appendChild(row('smile', isEn ? 'Animated Emojis' : 'ایموجی‌های متحرک', isEn ? 'Play animations for standalone emojis in messages' : 'پخش انیمیشن برای ایموجی‌های تکی در پیام‌ها', sAnimEm, () => sAnimEm.click()))
    /* v14.0.87: افکت‌های پیام (iMessage). خاموش یعنی پیامِ تازه بی‌صدا و بی‌حرکت
       می‌نشیند و افکت فقط با لمسِ خودِ حباب پخش می‌شود؛ هیچ افکتی حذف نمی‌شود. */
    const FX = W.iMessageFx
    if (FX && typeof FX.setAutoplay === 'function') {
      const sFx = sw(typeof FX.autoplay === 'function' ? FX.autoplay() : true, on => { FX.setAutoplay(on) })
      g2.appendChild(row('star', isEn ? 'Auto-play message effects' : 'پخش خودکار افکت‌های پیام',
        isEn ? 'When off, effects play only when you tap the bubble' : 'اگر خاموش باشد، افکت فقط با لمسِ حباب پخش می‌شود',
        sFx, () => sFx.click()))
    }
    const sE = sw(SET.sendOnEnter, on => { SET.sendOnEnter = on; saveSet() })
    g2.appendChild(row('send', 'ارسال با کلید Enter', 'در غیر این صورت Enter خط جدید می‌سازد', sE, () => sE.click()))
    let autoOn = true
    try { autoOn = localStorage.getItem('autoToasts') !== '0' } catch (e) {}
    const sT = sw(autoOn, on => {
      try { localStorage.setItem('autoToasts', on ? '1' : '0') } catch (e) {}
      if (!on) toast('از این پس فقط با کلیکِ خودتان نشان داده می‌شوند')
    })
    g2.appendChild(row('info', 'پیام‌های کوتاهِ پایین صفحه',
      'خبرهای گذرا را خودکار نشان بده؛ اگر خاموش باشد فقط با کلیک دیده می‌شوند',
      sT, () => sT.click()))
    panels.chats.append(header('گفتگوها'), g2)
    /* v14.0.88: tapbacks, keyword effects, link cards, translation */
    if (window.V88 && typeof window.V88.lookSection === 'function') {
      try { window.V88.lookSection(panels.advanced, window.SETTINGS6.ui) } catch (e) {}
    }

    if (typeof window.cuBuild === 'function') {
      const adv = D.createElement('div'); adv.className = 'set-block cu-host'
      panels.advanced.append(header('شخصی‌سازی پیشرفته'), adv)
      try { window.cuBuild(adv) } catch (e) {}
    }

    const extLook = block()
    extLook.classList.add('set-ext-look')
    panels.advanced.append(header(isEn ? 'More settings' : 'تنظیمات بیشتر'), extLook)
  }

  function langPage (b) {
    const g = block()
    ;[['auto', 'خودکار (بر پایهٔ زبان)'], ['fa', 'اعداد فارسی (۱۲۳)'], ['en', 'اعداد انگلیسی (123)']].forEach(([id, label]) => {
      const dot = D.createElement('span'); dot.className = 'radio' + (SET.numbers === id ? ' on' : '')
      g.appendChild(row('textsize', label, null, dot, () => {
        SET.numbers = id; saveSet(); renderChatList()
        if (S.active) renderMessages()
        render()
      }))
    })
    b.append(header('نمایش اعداد'), g)
    const g2 = block()
    const pick = (() => {
      try { return window.I18N && I18N.pick ? I18N.pick() : (I18N.lang() === 'en' ? 'en' : 'fa') } catch (e) { return 'fa' }
    })()
    const sysName = (() => {
      try { return (window.I18N && I18N.system && I18N.system() === 'en') ? 'English' : 'فارسی' } catch (e) { return 'فارسی' }
    })()
    ;[['', 'خودکار (زبان دستگاه: ' + sysName + ')'], ['fa', 'فارسی'], ['en', 'English']].forEach(([id, label]) => {
      const dot = D.createElement('span'); dot.className = 'radio' + (pick === id ? ' on' : '')
      g2.appendChild(row('textsize', label, null, dot, () => {
        if (!window.I18N) { toast('در دسترس نیست'); return }
        if (pick === id) return
        I18N.setLang(id === '' ? 'system' : id)
        render()
      }))
    })
    b.append(header('زبان رابط'), g2)
  }

  function serverPage (b) {
    const f = D.createElement('div'); f.className = 'set-field'
    f.innerHTML = '<label>آدرس سرور (برای اپ موبایل یا دستگاه دیگر)</label>'
    const inp = D.createElement('input'); inp.dir = 'ltr'
    inp.value = localStorage.getItem('serverBase') || location.origin
    inp.placeholder = 'http://192.168.1.10:3000'
    f.appendChild(inp)
    const btn = D.createElement('button'); btn.className = 'btn'; btn.textContent = 'ذخیره و اتصال دوباره'
    btn.style.margin = '10px 20px'
    btn.onclick = () => { setServerBase(inp.value.trim()); toast('ذخیره شد'); setTimeout(() => location.reload(), 500) }
    const g = block()
    g.appendChild(row('device', 'شناسهٔ این دستگاه', null, (localStorage.getItem('deviceId') || '—').slice(0, 10)))
    g.appendChild(row('info', 'وضعیت اتصال', null, navigator.onLine ? 'برخط' : 'برون‌خط'))
    const hint = D.createElement('div'); hint.className = 'set-hint'
    hint.textContent = 'برای اتصال گوشی‌ها در شبکهٔ داخلی، آی‌پی محلی رایانهٔ سرور را با پورت وارد کنید.'
    b.append(f, btn, g, hint)
  }

  function shortcutsPage (b) {
    const list = [
      ['Ctrl + K', 'جستجوی سراسری'],
      ['Ctrl + F', 'جستجو در همین گفتگو'],
      ['Enter', 'ارسال پیام (قابل تغییر در بخش ظاهر)'],
      ['Shift + Enter', 'خط جدید'],
      ['↑', 'ویرایش آخرین پیام خودتان'],
      ['Esc', 'بستن پنجره یا لغو پاسخ'],
      ['Ctrl + ↓', 'رفتن به آخرین پیام']
    ]
    const g = block()
    list.forEach(([k, d]) => {
      const kbd = D.createElement('span'); kbd.className = 'kbd'; kbd.textContent = k
      g.appendChild(row(null, d, null, kbd))
    })
    b.append(header('کلیدهای میانبر صفحه‌کلید'), g)
  }

  function aboutPage (b) {
    const g = block()
    const ver = (S.version ? faNum(S.version) : '—')
    const api2 = (S.apiVersion ? faNum(S.apiVersion) : '—')
    g.appendChild(row('info', 'نسخهٔ برنامه', null, ver))
    g.appendChild(row('gear', 'نسخهٔ API', null, api2))
    g.appendChild(row('device', 'حالت اجرا', null, 'کاملاً محلی / آفلاین'))
    const hint = D.createElement('div'); hint.className = 'set-hint'
    hint.textContent = 'این پیام‌رسان بدون هیچ وابستگی بیرونی و تنها با Node.js اجرا می‌شود؛ همهٔ داده‌ها روی سرور خودتان می‌ماند.'
    b.append(header('دربارهٔ برنامه'), g, hint)
  }

  window.buildSettings = function () {
    if (!stack.length) stack.push({ title: 'تنظیمات', builder: main })
    render()
  }
  window.openSettings = function () {
    stack.length = 0
    stack.push({ title: 'تنظیمات', builder: main })
    render()
    $$('settings').classList.remove('hidden')
  }
  window.SETTINGS6.open = window.openSettings
  /* v14.0.88: shared builders for pages added by other files (v88.js, chatlock.js, webk.js) */
  window.SETTINGS6.openPage = openPage
  window.SETTINGS6.back = back
  window.SETTINGS6.ui = { row: row, header: header, block: block, sw: sw, render: render, openPage: openPage }
  function openProfilePage () {
    stack.length = 0
    stack.push({ title: 'تنظیمات', builder: main })
    stack.push({ title: 'ویرایش پروفایل', builder: profilePage })
    render()
    $$('settings').classList.remove('hidden')
  }
  window.SETTINGS6.openProfile = openProfilePage

  function phoneNudge () {
    try {
      if (sessionStorage.getItem('phNudge')) return
      sessionStorage.setItem('phNudge', '1')
      const until = Number(localStorage.getItem('phNudgeSnooze') || 0)
      if (until && Date.now() < until) return
      const snooze = () => {
        try { localStorage.setItem('phNudgeSnooze', String(Date.now() + 7 * 24 * 3600 * 1000)) } catch (e) {}
      }
      setTimeout(() => {
        if (!S || !S.me || S.me.phone) return
        const main2 = $$('main')
        const chatOpen = !!(S.active) || D.body.classList.contains('chat-open') ||
          !!(main2 && main2.classList.contains('chat-open'))
        if (chatOpen) return
        if (!window.TG11 || !TG11.modal) {
          snooze()
          toast('شماره‌ای ثبت نکرده‌اید — از تنظیمات می‌توانید شماره‌تان را اضافه کنید')
          return
        }
        TG11.modal('شمارهٔ تلفن‌تان را ثبت کنید', (b, close) => {
          const n = D.createElement('div'); n.className = 'sec-note'
          n.textContent = 'با ثبتِ شماره، کسانی که شما را در دفترچهٔ تلفن خود دارند می‌توانند پیدایتان کنند. شماره هرگز به دیگران نشان داده نمی‌شود و هیچ کد تأییدی هم فرستاده نمی‌شود.'
          b.appendChild(n)
          const acts = D.createElement('div'); acts.className = 'sec-acts'
          const later = D.createElement('button'); later.className = 'sec-btn ghost'; later.type = 'button'
          later.textContent = 'بعداً'
          later.onclick = () => { snooze(); close() }
          const go = D.createElement('button'); go.className = 'sec-btn primary'; go.type = 'button'
          go.textContent = 'ثبت شماره'
          go.onclick = () => { snooze(); close(); openProfilePage() }
          acts.append(later, go)
          b.appendChild(acts)
        })
      }, 4200)
    } catch (e) {}
  }
  const phTimer = typeof W.setInterval === 'function' ? W.setInterval(() => {
    try {
      if (typeof localStorage === 'undefined' || !localStorage.getItem('token')) return
      if (typeof S === 'undefined' || !S || !S.me) return
      if (typeof W.clearInterval === 'function') W.clearInterval(phTimer)
      phoneNudge()
    } catch (_) {}
  }, 900) : null

  const closeBtn = $$('settings-close')
  if (closeBtn) closeBtn.onclick = () => back()

  if (D.body) {
    D.body.classList.toggle('hide-lastseen', SET.lastSeen === false)
    D.body.classList.toggle('no-autoload', SET.autoDownload === false)
    applyLook()
  } else {
    D.addEventListener('DOMContentLoaded', () => {
      if (D.body) {
        D.body.classList.toggle('hide-lastseen', SET.lastSeen === false)
        D.body.classList.toggle('no-autoload', SET.autoDownload === false)
        applyLook()
      }
    })
  }
})()
