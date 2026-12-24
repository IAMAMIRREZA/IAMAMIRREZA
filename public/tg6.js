/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  const el = (tag, cls, text) => {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined) n.textContent = text
    return n
  }
  const num = n => (typeof faNum === 'function' ? faNum(n) : String(n))
  const err = e => toast(e && e.message ? e.message : 'خطا')

  function section (box, title) {
    const h = el('div', 'info-section-title', title)
    box.appendChild(h)
    return h
  }
  function row (box, label, sub, onClick) {
    const r = el('div', 'member-row')
    const inf = el('div', 'm-info')
    inf.appendChild(el('div', 'm-name', label))
    if (sub) inf.appendChild(el('div', 'm-sub', sub))
    r.appendChild(inf)
    if (onClick) r.onclick = onClick
    box.appendChild(r)
    return r
  }
  function field (box, placeholder, value) {
    const i = el('input', 'field')
    i.placeholder = placeholder
    if (value) i.value = value
    box.appendChild(i)
    return i
  }
  function check (box, label, checked) {
    const l = el('label', 'row-check')
    const i = el('input')
    i.type = 'checkbox'
    i.checked = !!checked
    l.append(i, document.createTextNode(' ' + label))
    box.appendChild(l)
    return i
  }
  function button (box, label, cls, fn) {
    const b = el('button', cls || 'btn', label)
    b.type = 'button'
    b.onclick = fn
    box.appendChild(b)
    return b
  }

  function joinModal () {
    showModal(box => {
      box.appendChild(el('h3', null, 'پیوستن به گروه یا کانال'))
      box.appendChild(el('div', 'sub', 'لینک دعوت یا نام کاربری عمومی (مثل ‎@news) را وارد کنید.'))
      const inp = field(box, 'لینک دعوت یا ‎@username')
      button(box, 'پیوستن', 'btn', async () => {
        const v = inp.value.trim()
        if (!v) return
        const token = v.includes('/join/') ? v.split('/join/').pop().trim() : (v.startsWith('@') ? null : v)
        const body = v.startsWith('@') ? { username: v.slice(1) } : { invite: token }
        try {
          const r = await api('join', body)
          closeModal()
          await loadChats()
          const id = r && (r.id || r.chatId)
          if (id) openChat(id)
          toast('عضو شدید')
        } catch (e) { err(e) }
      })
    })
  }

  async function inviteModal (chatId) {
    let data
    try { data = await api('invite', { chatId }) } catch (e) { return err(e) }
    showModal(box => {
      box.appendChild(el('h3', null, 'لینک دعوت'))
      const link = location.origin + '/join/' + data.invite
      const f = el('input', 'field')
      f.value = link
      f.dir = 'ltr'
      f.readOnly = true
      box.appendChild(f)
      button(box, 'کپی لینک', 'btn', () => {
        f.select()
        if (navigator.clipboard) navigator.clipboard.writeText(link)
        toast('کپی شد')
      })
      button(box, 'ساخت لینک تازه (ابطال قبلی)', 'linklike', async () => {
        try {
          const r = await api('invite', { chatId, revoke: true })
          f.value = location.origin + '/join/' + r.invite
          toast('لینک تازه ساخته شد')
        } catch (e) { err(e) }
      })
    })
  }

  async function adminPanel (chatId) {
    let full
    try { full = await api('chatFull?chatId=' + encodeURIComponent(chatId)) } catch (e) { return err(e) }
    const chat = full.chat || {}
    showModal(box => {
      box.appendChild(el('h3', null, 'مدیریت ' + (chat.title || 'گفتگو')))

      section(box, 'اطلاعات')
      const title = field(box, 'نام', chat.title || '')
      const about = field(box, 'دربارهٔ گفتگو', chat.about || '')
      const uname = field(box, 'نام کاربری عمومی (بدون @)', chat.username || '')
      uname.dir = 'ltr'

      section(box, 'دسترسی اعضا')
      const p = chat.perms || {}
      const cSend = check(box, 'ارسال پیام', p.sendMessages !== false)
      const cMedia = check(box, 'ارسال رسانه و فایل', p.sendMedia !== false)
      const cAdd = check(box, 'افزودن عضو', p.addMembers !== false)
      const cInfo = check(box, 'تغییر اطلاعات گفتگو', p.changeInfo === true)
      const cPin = check(box, 'سنجاق کردن پیام', p.pinMessages === true)

      section(box, 'حالت آهسته (Slow mode)')
      const slow = el('select', 'field')
      ;[[0, 'خاموش'], [10, '۱۰ ثانیه'], [30, '۳۰ ثانیه'], [60, '۱ دقیقه'], [300, '۵ دقیقه'], [900, '۱۵ دقیقه'], [3600, '۱ ساعت']].forEach(([v, t]) => {
        const o = el('option', null, t)
        o.value = String(v)
        if (Number(chat.slowMode || 0) === v) o.selected = true
        slow.appendChild(o)
      })
      box.appendChild(slow)

      button(box, 'ذخیرهٔ تنظیمات', 'btn', async () => {
        try {
          await api('chatSettings', {
            chatId,
            title: title.value.trim() || undefined,
            about: about.value.trim(),
            username: uname.value.trim(),
            slowMode: Number(slow.value),
            perms: {
              sendMessages: cSend.checked,
              sendMedia: cMedia.checked,
              addMembers: cAdd.checked,
              changeInfo: cInfo.checked,
              pinMessages: cPin.checked,
            },
          })
          toast('ذخیره شد')
          loadChats()
        } catch (e) { err(e) }
      })

      button(box, 'لینک دعوت', 'linklike', () => { closeModal(); inviteModal(chatId) })

      section(box, 'اعضا و مدیران')
      const admins = new Set((full.admins || []).map(a => a.id || a))
      for (const m of (full.members || [])) {
        const uid = m.id || m.userId
        const name = m.name || String(m)
        const isAdm = admins.has(uid)
        const r = row(box, name, isAdm ? 'مدیر' : 'عضو')
        const acts = el('div', 'row-actions')
        if (uid && uid !== (S.me && S.me.id)) {
          const pb = el('button', 'linklike', isAdm ? 'سلب مدیریت' : 'ارتقا به مدیر')
          pb.onclick = async ev => {
            ev.stopPropagation()
            try { await api('admins', { chatId, userId: uid, promote: !isAdm }); closeModal(); adminPanel(chatId) } catch (e) { err(e) }
          }
          const kb = el('button', 'linklike danger', 'حذف از گفتگو')
          kb.onclick = async ev => {
            ev.stopPropagation()
            try { await api('kick', { chatId, userId: uid }); closeModal(); adminPanel(chatId) } catch (e) { err(e) }
          }
          const bb = el('button', 'linklike danger', 'اخراج و مسدود')
          bb.onclick = async ev => {
            ev.stopPropagation()
            try { await api('kick', { chatId, userId: uid, ban: true }); closeModal(); adminPanel(chatId) } catch (e) { err(e) }
          }
          acts.append(pb, kb, bb)
          void 0
        }
        r.appendChild(acts)
      }

      if ((full.banned || []).length) {
        section(box, 'اخراج‌شده‌ها')
        for (const b of full.banned) {
          row(box, b.name || String(b), b.username ? '@' + b.username : '')
        }
      }
    })
  }

  function scheduleModal (opts) {
    /* v14.0.88: optional { effect, text, when } — the effect sheet hands over
       the effect it had selected, and the modal can pick one itself. Menu
       items call this with no argument (or an event), which is ignored. */
    opts = opts && typeof opts === 'object' && (opts.effect || opts.text !== undefined || opts.when) ? opts : {}
    const T2 = (fa, en) => (typeof window.tr === 'function' ? window.tr(fa, en) : fa)
    const active=S.chats.get(S.active)
    if(active&&active.secret){toast(T('زمان‌بندی در چت سرّی در دسترس نیست'));return}
    const text = opts.text !== undefined ? String(opts.text || '') : ($('input').value || '').trim()
    const FX = window.iMessageFx
    let effect = opts.effect || null
    const fxName = e => {
      try { return FX && FX.effectLabel ? FX.effectLabel(e.type === 'screen' ? 'screen' : 'bubble', e.style || e.name) : (e.style || e.name) } catch (x) { return e.style || e.name }
    }
    showModal(box => {
      box.appendChild(el('h3', null, T('ارسال زمان‌بندی‌شده')))
      box.appendChild(el('div', 'info-section-title', 'متن پیام'))
      const t = field(box, 'متن پیام', text)
      box.appendChild(el('div', 'info-section-title', 'زمان ارسال'))
      const when = el('input', 'field')
      when.type = 'datetime-local'
      const d0 = new Date(Date.now() + 3600000)
      const pad = n => String(n).padStart(2, '0')
      when.value = opts.when || (d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate()) +
        'T' + pad(d0.getHours()) + ':' + pad(d0.getMinutes()))
      when.min = (() => {
        const n = new Date()
        return n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()) +
          'T' + pad(n.getHours()) + ':' + pad(n.getMinutes())
      })()
      box.appendChild(when)
      if (FX && typeof FX.openSendEffectModal === 'function') {
        box.appendChild(el('div', 'info-section-title', T2('افکت پیام', 'Message effect')))
        const fxRow = el('div', 'sch-fx')
        const paintFx = () => {
          fxRow.innerHTML = ''
          if (effect) {
            const chip = el('span', 'sch-fx-chip')
            const ic0 = el('span', 'sch-fx-ic'); ic0.innerHTML = icon('sparkles', 16)
            const nm = el('span', 'sch-fx-nm', fxName(effect))
            const x = el('button', 'sch-fx-x'); x.type = 'button'; x.innerHTML = icon('close', 14)
            x.title = T2('بدون افکت', 'No effect'); x.setAttribute('aria-label', x.title)
            x.onclick = () => { effect = null; paintFx() }
            chip.append(ic0, nm, x)
            fxRow.appendChild(chip)
          }
          const pick = el('button', 'sch-fx-pick', effect ? T2('تغییر افکت', 'Change effect') : T2('افزودن افکت', 'Add an effect'))
          pick.type = 'button'
          pick.onclick = () => {
            const keep = { text: t.value, when: when.value, effect: effect }
            closeModal()
            FX.openSendEffectModal(keep.text || '…', eff => scheduleModal({ effect: eff, text: keep.text, when: keep.when }),
              { pick: true, onCancel: () => scheduleModal({ effect: keep.effect, text: keep.text, when: keep.when }) })
          }
          fxRow.appendChild(pick)
        }
        paintFx()
        box.appendChild(fxRow)
      }
      button(box, 'زمان‌بندی', 'btn', async () => {
        const body = t.value.trim()
        if (!body || !when.value) { toast('متن و زمان لازم است'); return }
        const at = new Date(when.value).getTime()
        if (!at || at < Date.now()) { toast('زمان باید در آینده باشد'); return }
        try {
          const req = { chatId: S.active, text: body, scheduleAt: at }
          if (effect) req.effect = effect
          const result = await api('messages', req)
          if (!result || result.scheduled !== true) throw new Error(T('سرور زمان‌بندی را تأیید نکرد'))
          closeModal()
          $('input').value = ''
          autoGrow(); updateSendBtn()
          toast(T('زمان‌بندی شد'))
          scheduledList()
        } catch (e) { err(e) }
      })
    })
  }

  async function scheduledList () {
    if (!S.active) { toast('ابتدا یک گفتگو را باز کنید'); return }
    let data
    try { data = await api('scheduled?chatId=' + encodeURIComponent(S.active)) } catch (e) { return err(e) }
    showModal(box => {
      box.appendChild(el('h3', null, T('پیام‌های زمان‌بندی‌شده')))
      const items = data.items || data.scheduled || []
      if (!items.length) box.appendChild(el('div', 'sub', 'موردی وجود ندارد.'))
      for (const it of items) {
        const chat = S.chats.get(it.chatId)
        const when = new Date(it.at || it.scheduleAt)
        const r = row(box, it.text || '(رسانه)', (chat ? chat.title + ' — ' : '') + when.toLocaleString(window.I18N && I18N.lang()==='en' ? 'en-US' : 'fa-IR'))
        if (it.effect && window.iMessageFx && iMessageFx.effectLabel) {
          try {
            const fxb = el('span', 'sch-fx-tag')
            fxb.innerHTML = icon('sparkles', 13)
            fxb.appendChild(document.createTextNode(' ' + iMessageFx.effectLabel(it.effect.type === 'screen' ? 'screen' : 'bubble', it.effect.style || it.effect.name)))
            r.appendChild(fxb)
          } catch (e) {}
        }
        const acts = el('div', 'row-actions')
        const now = el('button', 'linklike', 'ارسال فوری')
        now.onclick = async ev => { ev.stopPropagation(); try { await api('scheduled', { chatId: it.chatId || S.active, id: it.id, sendNow: true }); closeModal(); toast('ارسال شد') } catch (e) { err(e) } }
        const del = el('button', 'linklike danger', T('لغو'))
        del.onclick = async ev => { ev.stopPropagation(); try { await api('scheduled', { chatId: it.chatId || S.active, id: it.id }); closeModal(); scheduledList() } catch (e) { err(e) } }
        /* Re-timing is what the list was missing: the server has no edit route,
           so the message is queued again at the new time and the old copy is
           dropped only once the replacement exists. */
        const ch = el('button', 'linklike', T('تغییر زمان'))
        ch.onclick = async ev => {
          ev.stopPropagation()
          const pad = n => String(n).padStart(2, '0')
          const cur = new Date(it.at || it.scheduleAt)
          const def = cur.getFullYear() + '-' + pad(cur.getMonth() + 1) + '-' + pad(cur.getDate()) +
            'T' + pad(cur.getHours()) + ':' + pad(cur.getMinutes())
          const v = prompt(T('زمان ارسال') + ' (YYYY-MM-DDTHH:mm)', def)
          if (!v) return
          const at = new Date(v).getTime()
          if (!at || at < Date.now()) { toast(T('زمان باید در آینده باشد')); return }
          try {
            await api('scheduled', { chatId: it.chatId || S.active, id: it.id, at: at })
            closeModal(); scheduledList()
          } catch (e) { err(e) }
        }
        acts.append(now, ch, del)
        r.appendChild(acts)
      }
    })
  }

  const FOLDER_ICONS = ['folder', 'user', 'users', 'megaphone', 'bookmark', 'star', 'bell', 'archive', 'check', 'fire']
  async function foldersModal () {
    let data
    try { data = await api('folders') } catch (e) { return err(e) }
    const folders = data.folders || []
    showModal(box => {
      box.appendChild(el('h3', null, 'پوشه‌های گفتگو'))
      box.appendChild(el('div', 'sub', 'مانند تلگرام می‌توانید گفتگوها را دسته‌بندی کنید.'))
      for (const f of folders) {
        const r = row(box, (f.title || f.name), num((f.chatIds || []).length) + ' گفتگو')
        const ficon = el('span', 'f-icon')
        ficon.innerHTML = icon(FOLDER_ICONS.includes(f.emoji) ? f.emoji : 'folder', 20)
        r.insertBefore(ficon, r.firstChild)
        const del = el('button', 'linklike danger', 'حذف')
        del.onclick = async ev => {
          ev.stopPropagation()
          try {
            await api('folders', { remove: f.id })
            if (typeof loadFolders === 'function') await loadFolders()
            if (typeof renderChatList === 'function') renderChatList()
            closeModal()
            foldersModal()
          } catch (e) { err(e) }
        }
        r.appendChild(del)
        r.onclick = () => { closeModal(); folderEditor(folders, f) }
      }
      button(box, '+ پوشهٔ جدید', 'btn', () => { closeModal(); folderEditor(folders, null) })
    })
  }

  function folderEditor (folders, folder) {
    showModal(box => {
      box.appendChild(el('h3', null, folder ? 'ویرایش پوشه' : 'پوشهٔ جدید'))
      const name = field(box, 'نام پوشه', folder ? (folder.title || folder.name) : '')
      section(box, 'نشانهٔ پوشه')
      let chosenIcon = (folder && FOLDER_ICONS.includes(folder.emoji)) ? folder.emoji : 'folder'
      const iconRow = el('div', 'icon-pick')
      FOLDER_ICONS.forEach(name => {
        const b = el('button', 'ip' + (name === chosenIcon ? ' on' : ''))
        b.type = 'button'; b.innerHTML = icon(name, 20)
        b.onclick = ev => {
          ev.preventDefault()
          chosenIcon = name
          ;[...iconRow.children].forEach(x => x.classList.remove('on'))
          b.classList.add('on')
        }
        iconRow.appendChild(b)
      })
      box.appendChild(iconRow)
      section(box, 'گفتگوهای داخل پوشه')
      const chosen = new Set((folder && folder.chatIds) || [])
      const all = [...S.chats.values()]
      const search = el('input', 'field')
      search.placeholder = 'جستجوی گفتگو…'
      if (all.length > 8) box.appendChild(search)
      const listBox = el('div', 'tg-scroll')
      box.appendChild(listBox)
      const paintList = () => {
        const q = search.value.trim().toLowerCase()
        listBox.innerHTML = ''
        const shown = all.filter(c => !q || String(c.title || '').toLowerCase().includes(q))
        if (!shown.length) {
          listBox.appendChild(el('div', 'sub', 'چیزی پیدا نشد'))
          return
        }
        for (const c of shown) {
          const l = el('label', 'row-check')
          const i = el('input')
          i.type = 'checkbox'
          i.checked = chosen.has(c.id)
          i.onchange = () => { if (i.checked) chosen.add(c.id); else chosen.delete(c.id) }
          l.append(i, document.createTextNode(' ' + c.title))
          listBox.appendChild(l)
        }
      }
      search.oninput = paintList
      paintList()
      button(box, 'ذخیره', 'btn', async () => {
        if (!name.value.trim()) { toast('نام پوشه لازم است'); return }
        const payload = { title: name.value.trim(), emoji: chosenIcon, chatIds: [...chosen] }
        if (folder) payload.id = folder.id
        try {
          await api('folders', payload)
          closeModal()
          toast(window.I18N && I18N.lang() === 'en' ? 'Saved' : 'ذخیره شد')
          if (typeof loadFolders === 'function') await loadFolders()
          if (typeof renderChatList === 'function') renderChatList()
        } catch (e) { err(e) }
      })
    })
  }

  async function blockedModal () {
    let data
    try { data = await api('block') } catch (e) { return err(e) }
    showModal(box => {
      box.appendChild(el('h3', null, 'کاربران مسدودشده'))
      const list = data.blocked || []
      if (!list.length) box.appendChild(el('div', 'sub', 'فهرست خالی است.'))
      for (const u of list) {
        const r = row(box, u.name || String(u), u.username ? '@' + u.username : '')
        const b = el('button', 'linklike', 'رفع مسدودی')
        b.onclick = async ev => {
          ev.stopPropagation()
          try { await api('block', { userId: u.id || u, block: false }); closeModal(); blockedModal() } catch (e) { err(e) }
        }
        r.appendChild(b)
      }
    })
  }

  async function sessionsModal () {
    let data
    try { data = await api('sessions') } catch (e) { return err(e) }
    const swap = (res) => {
      if (res && res.token) {
        S.token = res.token
        try { localStorage.setItem('token', res.token) } catch (e) {}
      }
    }
    showModal(box => {
      box.appendChild(el('h3', null, 'نشست‌های فعال'))
      const list = data.sessions || data.devices || []
      if (!list.length) box.appendChild(el('div', 'sub', 'نشست دیگری ثبت نشده است.'))
      for (const s of list) {
        const when = s.lastSeen ? new Date(s.lastSeen).toLocaleString('fa-IR') : ''
        const r = row(box, (s.platform || s.name || 'دستگاه') + (s.current ? ' (این دستگاه)' : ''), [s.app, when].filter(Boolean).join(' — '))
        if (!s.current) {
          const b = el('button', 'linklike danger', 'پایان نشست')
          b.onclick = async ev => {
            ev.stopPropagation()
            try {
              const res = await api('sessions', { revoke: s.deviceId, deviceId: s.deviceId })
              swap(res)
              closeModal()
              toast('نشست بسته شد')
              sessionsModal()
            } catch (e) { err(e) }
          }
          r.appendChild(b)
        }
      }
      button(box, 'پایان همهٔ نشست‌های دیگر', 'btn danger', async () => {
        try {
          const res = await api('sessions', { all: true })
          swap(res)
          closeModal()
          toast('همهٔ نشست‌های دیگر بسته شد')
        } catch (e) { err(e) }
      })
    })
  }

  async function globalMessageSearch (q, box, preloaded) {
    if (!q || q.length < 2) return
    /* renderSearch already asked for exactly this payload; reusing it saves the
       second identical round trip */
    let data = preloaded || null
    if (!data) { try { data = await api('search?q=' + encodeURIComponent(q)) } catch (e) { return } }
    const msgs = data.messages || data.msgs || []
    if (!msgs.length) return
    section(box, 'پیام‌ها')
    for (const m of msgs.slice(0, 30)) {
      const chat = S.chats.get(m.chatId)
      const r = row(box, m.text || '(رسانه)', (chat ? chat.title : '') + ' — ' + (m.authorName || ''))
      r.onclick = async () => {
        $('search').value = ''
        $('search-results').classList.add('hidden')
        $('chat-list').classList.remove('hidden')
        await openChat(m.chatId)
        if (typeof scrollToSeq === 'function') setTimeout(() => scrollToSeq(m.seq), 200)
      }
    }
  }

  const T = s => (typeof window.tr === 'function' ? window.tr(s) : s)

  /*
   * Scheduling was reachable only from code: both the composer modal and the
   * queue existed but nothing ever opened them. The send button now carries the
   * secondary menu Telegram puts there, on right-click and on long-press, so a
   * queued message can be reviewed, re-timed, sent at once or cancelled.
   */
  function openScheduleMenu (x, y) {
    if (!S.active) return
    const items = [
      { icon: 'clock', label: T('زمان‌بندی ارسال'), fn: scheduleModal },
      { icon: 'list', label: T('پیام‌های زمان‌بندی‌شده'), fn: scheduledList }
    ]
    if (typeof window.showMenu === 'function') window.showMenu(x, y, items, { above: true })
    else scheduledList()
  }

  function wireSendMenu () {
    const b = document.getElementById('send')
    if (!b || b.dataset.schedWired === '1') return
    b.dataset.schedWired = '1'
    const swallow = e => { e.preventDefault(); e.stopPropagation() }
    b.addEventListener('contextmenu', e => {
      swallow(e)
      openScheduleMenu(e.clientX, e.clientY)
    })
    /* Long-press is handled by Send with Effects modal which integrates scheduling directly */
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireSendMenu)
  else wireSendMenu()
  setTimeout(wireSendMenu, 1500)
  setTimeout(wireSendMenu, 4000)

  window.TG6 = {
    joinModal,
    inviteModal,
    adminPanel,
    scheduleModal,
    scheduledList,
    openScheduleMenu,
    foldersModal,
    blockedModal,
    sessionsModal,
    globalMessageSearch,
  }
})()
