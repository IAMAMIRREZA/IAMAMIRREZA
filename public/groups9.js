/*
 * ============================================================
 * Group and channel administration
 *
 * Replaces the flat promote/demote panel with the model the server
 * now understands: administrators holding an explicit set of rights
 * and a custom title, a removed list that remembers who closed the
 * door and lets an administrator open it again, individual
 * restrictions with an expiry, several invite links side by side, a
 * join-request queue, and a history of recent moderation actions.
 * ============================================================
 */
(function () {
  'use strict'

  var W = window
  var D = document

  var GROUP_EN = {"ویرایش پیام دیگران": "Edit others’ messages", "حذف پیام دیگران": "Delete others’ messages", "حذف و محدود کردن اعضا": "Remove and restrict members", "افزودن عضو و ساخت لینک": "Add members and create links", "مدیریت تماس گروهی": "Manage group calls", "افزودن مدیر جدید": "Add administrators", "ارسال ناشناس": "Post anonymously", "ارسال عکس، فیلم و فایل": "Send photos, videos and files", "ارسال پیام صوتی و ویدیویی": "Send voice and video messages", "ارسال استیکر و گیف": "Send stickers and GIFs", "ارسال نظرسنجی": "Send polls", "پیش‌نمایش پیوند": "Embed links", "مدیر شد": "Promoted to admin", "از مدیریت برداشته شد": "Removed as admin", "حذف و مسدود شد": "Removed and banned", "محدود شد": "Restricted", "به گفتگو افزوده شد": "Added to chat", "محدودیت برداشته شد": "Restriction removed", "لینک باطل شد": "Link revoked", "لینک پاک شد": "Link deleted", "لینک ویرایش شد": "Link edited", "درخواست پذیرفته شد": "Request accepted", "درخواست رد شد": "Request declined", "همیشه": "Forever", "۱ روز": "1 day", "۱ هفته": "1 week", "۱ ماه": "1 month", "حذف‌شده‌ها": "Removed", "درخواست‌ها": "Requests", "لینک‌های دعوت": "Invite links", "اقدامات اخیر": "Recent actions", "سازنده": "Creator", "محدود شده": "Restricted", "مورد": "permissions", "فهرست اعضای این کانال خصوصی است": "This channel’s member list is private", "عضوی نیست": "No members", "ویرایش اختیارات": "Edit permissions", "محدود کردن": "Restrict", "همهٔ اختیارات": "All permissions", "هنوز مدیری جز سازنده نیست": "No admins other than the creator", "اختیار": "permission", "سلب شد": "Removed", "هر مدیر فقط می‌تواند اختیاراتی را واگذار کند که خودش دارد.": "Admins can only grant permissions they hold.", "اختیارات": "Permissions", "عنوان دلخواه": "Custom title", "مثلاً مدیر فنی": "e.g. Technical admin", "این عنوان جای واژهٔ «مدیر» کنار نام او نشان داده می‌شود.": "This title appears next to their name instead of Admin.", "ذخیرهٔ اختیارات": "Save permissions", "این کاربر می‌تواند": "This member can", "مدت محدودیت": "Restriction duration", "پس از این مدت محدودیت خودبه‌خود برداشته می‌شود": "The restriction expires after this time", "اعمال محدودیت": "Apply restriction", "اعمال شد": "Applied", "برداشتن محدودیت": "Remove restriction", "برداشته شد": "Removed", "دلیل (اختیاری، فقط مدیران می‌بینند)": "Reason (optional, visible to admins only)", "حذف و مسدود کردن": "Remove and ban", "فقط حذف، بی‌مسدودی": "Remove without banning", "کسی که مسدود شود به فهرست حذف‌شده‌ها می‌رود و تا وقتی مدیری او را برنگرداند نمی‌تواند با لینک برگردد.": "Banned members cannot rejoin until an admin unbans them.", "کسی حذف نشده است": "No removed members", "به‌دست": "by", "رفع شد": "Unbanned", "بازگرداندن به گفتگو": "Add back to chat", "«رفع مسدودی» تنها اجازهٔ برگشت می‌دهد؛ «بازگرداندن» او را همین حالا عضو می‌کند.": "Unban allows rejoining; Add back adds the member now.", "درخواست‌های عضویت": "Join requests", "درخواستی در انتظار نیست": "No pending requests", "اگر روی یک لینک دعوت «تأیید مدیر» را روشن کنید، تازه‌واردها اینجا می‌آیند.": "Requests appear here when an invite link requires admin approval.", "پذیرش": "Accept", "پذیرفته شد": "Accepted", "رد": "Decline", "رد شد": "Declined", "ساخت لینک تازه": "Create invite link", "نام لینک (برای خودتان)": "Link name (only for you)", "سقف تعداد عضو": "Member limit", "بی‌نهایت": "Unlimited", "۱ نفر": "1 person", "۱۰ نفر": "10 people", "۵۰ نفر": "50 people", "۱۰۰ نفر": "100 people", "مدت اعتبار": "Expiry", "بی‌پایان": "Never", "تأیید مدیر پیش از عضویت": "Require admin approval", "ساختن لینک": "Create link", "ساخته شد": "Created", "لینک‌ها": "Links", "لینک اصلی": "Primary link", "باطل": "Revoked", "منقضی": "Expired", "با تأیید": "Approval required", "تا": "until", "ساختهٔ": "Created by", "باطل کردن": "Revoke", "پاک کردن": "Delete", "هر عضو به‌طور پیش‌فرض می‌تواند": "Members can by default", "حالت آهسته": "Slow mode", "کمینهٔ فاصلهٔ میان دو پیام هر عضو": "Minimum interval between messages per member", "محدودیت یک عضو مشخص بر این تنظیم پیش‌فرض مقدم است.": "Individual restrictions override these defaults.", "هنوز اقدامی ثبت نشده": "No actions yet"}
  function T (s) { try { if (loc() === 'en-GB' && GROUP_EN[s]) return GROUP_EN[s]; return typeof W.tr === 'function' ? W.tr(s) : s } catch (e) { return s } }
  function num (n) { try { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) } catch (e) { return String(n) } }
  function say (m) { try { if (typeof W.toast === 'function') W.toast(m) } catch (e) {} }
  function oops (e) { say(e && e.message ? e.message : T('\u062e\u0637\u0627')) }
  function ico (n, s) { try { return typeof W.icon === 'function' ? W.icon(n, s || 18) : '' } catch (e) { return '' } }
  function me () { try { return (W.S && W.S.me && W.S.me.id) || '' } catch (e) { return '' } }
  function isSuper () { try { return !!(W.S && W.S.me && W.S.me.superAdmin) } catch (e) { return false } }
  function call (path, body) { return body === undefined ? W.api(path) : W.api(path, body) }

  function loc () {
    try {
      var l = W.I18N && W.I18N.lang
      if (typeof l === 'function') l = l()
      return String(l || 'fa') === 'en' ? 'en-GB' : 'fa-IR'
    } catch (e) { return 'fa-IR' }
  }

  function el (tag, cls, text) {
    var n = D.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined && text !== null) n.textContent = text
    return n
  }

  /* `only` pins a right to one kind of chat; everything else applies to both. */
  var ADMIN_RIGHTS = [
    { key: 'changeInfo', label: 'تغییر اطلاعات گفتگو' },
    { key: 'postMessages', label: 'ارسال پیام', only: 'channel' },
    { key: 'editMessages', label: 'ویرایش پیام دیگران', only: 'channel' },
    { key: 'deleteMessages', label: 'حذف پیام دیگران' },
    { key: 'banUsers', label: 'حذف و محدود کردن اعضا' },
    { key: 'inviteUsers', label: 'افزودن عضو و ساخت لینک' },
    { key: 'pinMessages', label: 'سنجاق کردن پیام' },
    { key: 'manageCall', label: 'مدیریت تماس گروهی' },
    { key: 'addAdmins', label: 'افزودن مدیر جدید' },
    { key: 'anonymous', label: 'ارسال ناشناس' }
  ]

  var MEMBER_RIGHTS = [
    { key: 'sendMessages', label: 'ارسال پیام' },
    { key: 'sendMedia', label: 'ارسال عکس، فیلم و فایل' },
    { key: 'sendVoice', label: 'ارسال پیام صوتی و ویدیویی' },
    { key: 'sendStickers', label: 'ارسال استیکر و گیف' },
    { key: 'sendPolls', label: 'ارسال نظرسنجی' },
    { key: 'embedLinks', label: 'پیش‌نمایش پیوند' },
    { key: 'addMembers', label: 'افزودن عضو' },
    { key: 'pinMessages', label: 'سنجاق کردن پیام' },
    { key: 'changeInfo', label: 'تغییر اطلاعات گفتگو' }
  ]

  var ACTIONS = {
    'admin.promote': 'مدیر شد',
    'admin.demote': 'از مدیریت برداشته شد',
    'member.ban': 'حذف و مسدود شد',
    'member.kick': 'حذف شد',
    'member.unban': 'رفع مسدودی شد',
    'member.restrict': 'محدود شد',
    'member.add': 'به گفتگو افزوده شد',
    'member.unrestrict': 'محدودیت برداشته شد',
    'link.create': 'لینک تازه ساخته شد',
    'link.revoke': 'لینک باطل شد',
    'link.delete': 'لینک پاک شد',
    'link.edit': 'لینک ویرایش شد',
    'request.approve': 'درخواست پذیرفته شد',
    'request.decline': 'درخواست رد شد'
  }

  var SPANS = [
    { s: 0, label: 'همیشه' },
    { s: 3600, label: '۱ ساعت' },
    { s: 86400, label: '۱ روز' },
    { s: 604800, label: '۱ هفته' },
    { s: 2592000, label: '۱ ماه' }
  ]

  var SLOW = [
    { s: 0, label: 'خاموش' },
    { s: 10, label: '۱۰ ثانیه' },
    { s: 30, label: '۳۰ ثانیه' },
    { s: 60, label: '۱ دقیقه' },
    { s: 300, label: '۵ دقیقه' },
    { s: 900, label: '۱۵ دقیقه' },
    { s: 3600, label: '۱ ساعت' }
  ]

  /* ---------------------------------------------------------------- *
   * Building blocks
   * ---------------------------------------------------------------- */

  function findChat (id) {
    var pools
    try { pools = [W.S && W.S.chats, W.S && W.S.dialogs, W.S && W.S.list] } catch (e) { pools = [] }
    for (var i = 0; i < pools.length; i++) {
      var p = pools[i]
      if (p && typeof p.get === 'function') { var found = p.get(id); if (found) return found }
      if (!p || !p.length) continue
      for (var j = 0; j < p.length; j++) if (p[j] && p[j].id === id) return p[j]
    }
    return null
  }

  function stamp (ts) {
    if (!ts) return ''
    try {
      return new Date(ts).toLocaleString(loc(), {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      })
    } catch (e) { return String(ts) }
  }

  function sheet (title) {
    var back = el('div', 'gm-back')
    var card = el('div', 'gm-card')
    var head = el('div', 'gm-head')
    var h = el('div', 'gm-title', title)
    var x = el('button', 'gm-x')
    x.type = 'button'
    x.innerHTML = ico('close', 18)
    x.setAttribute('aria-label', T('بستن'))
    head.append(h, x)
    var tabs = el('div', 'gm-tabs')
    var body = el('div', 'gm-body')
    card.append(head, tabs, body)
    back.appendChild(card)
    D.body.appendChild(back)
    requestAnimationFrame(function () { back.classList.add('on') })

    function close () {
      back.classList.remove('on')
      D.removeEventListener('keydown', esc)
      setTimeout(function () { back.remove() }, 220)
    }
    function esc (e) { if (e.key === 'Escape') close() }

    x.onclick = close
    back.onclick = function (e) { if (e.target === back) close() }
    D.addEventListener('keydown', esc)
    try { if (W.LiquidGlass) W.LiquidGlass.sync() } catch (e) {}
    return { back: back, card: card, tabs: tabs, body: body, close: close, head: h }
  }

  function section (host, label) { host.appendChild(el('div', 'gm-sec', T(label))) }
  function hint (host, label) { host.appendChild(el('div', 'gm-hint', T(label))) }
  function blank (host, label) { host.appendChild(el('div', 'gm-empty', T(label))) }

  function toggle (host, label, on, off) {
    var row = el('label', 'gm-tg' + (off ? ' off' : ''))
    var box = D.createElement('input')
    box.type = 'checkbox'
    box.checked = !!on
    if (off) box.disabled = true
    row.append(box, el('span', 'gm-tg-t', T(label)))
    host.appendChild(row)
    return box
  }

  function field (host, label, value) {
    host.appendChild(el('div', 'gm-lb', T(label)))
    var i = D.createElement('input')
    i.className = 'gm-in'
    i.type = 'text'
    i.value = value == null ? '' : String(value)
    host.appendChild(i)
    return i
  }

  function picker (host, label, list, chosen) {
    host.appendChild(el('div', 'gm-lb', T(label)))
    var s = D.createElement('select')
    s.className = 'gm-in'
    list.forEach(function (o) {
      var n = el('option', null, T(o.label))
      n.value = String(o.s)
      if (Number(chosen || 0) === o.s) n.selected = true
      s.appendChild(n)
    })
    host.appendChild(s)
    return s
  }

  function avatar (u) {
    try { if (typeof W.avatarEl === 'function') return W.avatarEl(u, 'gm-ava') } catch (e) {}
    return el('div', 'gm-ava', ((u && u.name) || '?').slice(0, 1))
  }

  function person (host, u, sub) {
    var r = el('div', 'gm-row')
    r.appendChild(avatar(u))
    var inf = el('div', 'gm-inf')
    inf.appendChild(el('div', 'gm-name', (u && u.name) || (u && u.id) || '?'))
    if (sub) inf.appendChild(el('div', 'gm-sub', sub))
    r.appendChild(inf)
    var acts = el('div', 'gm-acts')
    r.appendChild(acts)
    host.appendChild(r)
    return { row: r, acts: acts }
  }

  /* A toast alone was not enough: when the panel is scrolled the message
     appears somewhere the person is not looking, which is why a rejected
     unban read as a button that simply did nothing. */
  function showWhy (btn, e) {
    var msg = (e && e.message) || T('خطا')
    var host = (btn.closest && btn.closest('.gm-row')) || btn.parentNode
    if (!host) return
    var old = host.querySelector('.gm-why')
    if (old && old.parentNode) old.parentNode.removeChild(old)
    var n = el('div', 'gm-why', msg)
    host.appendChild(n)
    setTimeout(function () {
      try { if (n.parentNode) n.parentNode.removeChild(n) } catch (err) {}
    }, 6000)
  }

  function act (host, label, kind, fn) {
    var b = el('button', 'gm-b' + (kind ? ' ' + kind : ''), T(label))
    b.type = 'button'
    b.onclick = function (ev) {
      ev.stopPropagation()
      b.disabled = true
      b.classList.add('busy')
      Promise.resolve()
        .then(function () { return fn() })
        .catch(function (e) { oops(e); showWhy(b, e) })
        .then(function () { b.disabled = false; b.classList.remove('busy') })
    }
    host.appendChild(b)
    return b
  }

  /* ---------------------------------------------------------------- *
   * Panel
   * ---------------------------------------------------------------- */

  function open (chatId) {
    var chat = findChat(chatId) || { id: chatId, title: '', type: 'group' }
    var sh = sheet(T('مدیریت') + ' \u00b7 ' + (chat.title || T('گفتگو')))
    var st = { id: chatId, chat: chat, tab: 'members', info: null, busy: false }

    function boss () {
      return isSuper() || chat.isCreator === true || (chat.creatorId && chat.creatorId === me()) ||
        (st.info && st.info.creatorId === me())
    }

    function mine () {
      if (boss()) {
        var all = {}
        ADMIN_RIGHTS.forEach(function (r) { all[r.key] = true })
        return all
      }
      var saved = st.info && st.info.rights && st.info.rights[me()]
      if (saved) return saved
      if (chat.myRights && typeof chat.myRights === 'object') return chat.myRights
      if (chat.isAdmin || chat.myRights === true || (st.info && (st.info.admins || []).indexOf(me()) >= 0)) {
        var legacy = {}; ADMIN_RIGHTS.forEach(function(r){legacy[r.key] = r.key !== 'addAdmins' && r.key !== 'anonymous'}); return legacy
      }
      return null
    }

    function can (right) { var m = mine(); return !!(m && m[right]) }

    function reload () {
      return call('members?chatId=' + encodeURIComponent(chatId)).then(function (r) {
        st.info = r
        return r
      })
    }

    function paintTabs () {
      sh.tabs.textContent = ''
      var list = [{ k: 'members', label: 'اعضا' }, { k: 'admins', label: 'مدیران' }]
      if (can('banUsers')) list.push({ k: 'removed', label: 'حذف‌شده‌ها', n: st.info && st.info.removedCount })
      if (can('inviteUsers')) {
        list.push({ k: 'requests', label: 'درخواست‌ها', n: st.info && st.info.requestCount })
        list.push({ k: 'links', label: 'لینک‌های دعوت' })
      }
      if (can('changeInfo')) list.push({ k: 'perms', label: 'دسترسی اعضا' })
      list.push({ k: 'log', label: 'اقدامات اخیر' })
      if (!list.some(function (t) { return t.k === st.tab })) st.tab = 'members'
      list.forEach(function (t) {
        var b = el('button', 'gm-tab' + (st.tab === t.k ? ' on' : ''), T(t.label))
        b.type = 'button'
        if (t.n) b.appendChild(el('span', 'gm-badge', num(t.n)))
        b.onclick = function () {
          var previous = sh.tabs.querySelector('.gm-tab.on')
          var from = previous && previous.getBoundingClientRect()
          st.tab = t.k; paint()
          if (from && W.morphTabSelection) W.morphTabSelection(sh.tabs, from, sh.tabs.querySelector('.gm-tab.on'))
        }
        sh.tabs.appendChild(b)
      })
    }

    function paint () {
      paintTabs()
      sh.body.textContent = ''
      sh.body.appendChild(el('div', 'gm-load', T('در حال بارگذاری…')))
      var draw = VIEWS[st.tab] || VIEWS.members
      Promise.resolve()
        .then(function () { return draw() })
        .catch(function (e) {
          sh.body.textContent = ''
          blank(sh.body, (e && e.message) || 'خطا')
        })
        .then(function () {
          try { if (W.LiquidGlass) W.LiquidGlass.sync() } catch (e) {}
        })
    }

    function after (msg) {
      if (msg) say(T(msg))
      try { if (typeof W.loadChats === 'function') W.loadChats() } catch (e) {}
      return reload().then(paint)
    }

    function roleOf (id) {
      var info = st.info || {}
      if (info.creatorId === id) return T('سازنده')
      if ((info.admins || []).indexOf(id) >= 0) {
        var title = (info.titles || {})[id]
        return title ? T('مدیر') + ' \u00b7 ' + title : T('مدیر')
      }
      var res = (info.restricted || {})[id]
      if (res) {
        if (res.until && res.until <= Date.now()) return T('عضو')
        var own = res.rights || res
        var gone = MEMBER_RIGHTS.filter(function (r) { return own[r.key] === false }).length
        return T('محدود شده') + (gone ? ' \u00b7 ' + num(gone) + ' ' + T('مورد') : '')
      }
      return T('عضو')
    }

    /* ------------------------------ members ------------------------------ */
    function viewMembers () {
      return reload().then(function (r) {
        sh.body.textContent = ''
        if (r.membersHidden) return blank(sh.body, 'فهرست اعضای این کانال خصوصی است')
        var list = (r.members || []).slice()
        list.sort(function (a, b) {
          var ra = r.creatorId === a.id ? 0 : (r.admins || []).indexOf(a.id) >= 0 ? 1 : 2
          var rb = r.creatorId === b.id ? 0 : (r.admins || []).indexOf(b.id) >= 0 ? 1 : 2
          return ra - rb
        })
        section(sh.body, T('اعضا') + ' \u00b7 ' + num(r.count || list.length))
        if (!list.length) return blank(sh.body, 'عضوی نیست')

        var sBox = el('div', 'gm-search-wrap')
        var sInp = el('input', 'gm-search-input')
        sInp.placeholder = T('جستجوی اعضا...')
        sBox.appendChild(sInp)
        sh.body.appendChild(sBox)

        var listBox = el('div', 'gm-members-list')
        sh.body.appendChild(listBox)

        function renderFiltered (q) {
          listBox.textContent = ''
          var needle = (q || '').trim().toLowerCase()
          var filtered = !needle ? list : list.filter(function (u) {
            var name = (u.name || '').toLowerCase()
            var uname = (u.username || '').toLowerCase()
            return name.indexOf(needle) >= 0 || uname.indexOf(needle) >= 0
          })
          if (!filtered.length) {
            blank(listBox, T('کاربری پیدا نشد'))
            return
          }
          filtered.forEach(function (u) {
            var p = person(listBox, u, roleOf(u.id) + (u.username ? ' · @' + u.username : ''))
            if (u.id === me() || u.id === r.creatorId) return
            if (can('addAdmins')) {
              var already = (r.admins || []).indexOf(u.id) >= 0
              act(p.acts, already ? 'ویرایش اختیارات' : 'ارتقا به مدیر', '', function () { editAdmin(u) })
            }
            if (can('banUsers')) {
              if ((r.admins || []).indexOf(u.id) < 0) act(p.acts, 'محدود کردن', '', function () { editRestriction(u) })
              act(p.acts, 'حذف', 'danger', function () { removeMember(u) })
            }
          })
        }
        sInp.oninput = function () { renderFiltered(sInp.value) }
        renderFiltered('')
      })
    }

    /* ------------------------------ admins ------------------------------- */
    function viewAdmins () {
      return reload().then(function (r) {
        sh.body.textContent = ''
        var byId = {}
        ;(r.members || []).forEach(function (u) { byId[u.id] = u })
        section(sh.body, 'مدیران')
        if (r.creatorId) {
          person(sh.body, byId[r.creatorId] || { id: r.creatorId, name: r.creatorId },
            T('سازنده') + ' \u00b7 ' + T('همهٔ اختیارات'))
        }
        var admins = (r.admins || []).filter(function (id) { return id !== r.creatorId })
        if (!admins.length) hint(sh.body, 'هنوز مدیری جز سازنده نیست')
        admins.forEach(function (id) {
          var u = byId[id] || { id: id, name: id }
          var held = (r.rights || {})[id]
          var applicable = ADMIN_RIGHTS.filter(function(x){return !x.only || x.only === (chat.type || 'group')})
          var n = applicable.filter(function(x){return held ? held[x.key] === true : x.key !== 'addAdmins' && x.key !== 'anonymous'}).length
          var title = (r.titles || {})[id]
          var p = person(sh.body, u, (title ? title + ' \u00b7 ' : '') + num(n) + ' ' + T('اختیار'))
          if (can('addAdmins')) {
            act(p.acts, 'ویرایش', '', function () { editAdmin(u) })
            act(p.acts, 'سلب مدیریت', 'danger', function () {
              return call('admins', { chatId: chatId, userId: id, promote: false })
                .then(function () { return after('سلب شد') })
            })
          }
        })
        hint(sh.body, 'هر مدیر فقط می‌تواند اختیاراتی را واگذار کند که خودش دارد.')
      })
    }

    function editAdmin (u) {
      var r = st.info || {}
      var held = (r.rights || {})[u.id] || null
      var already = (r.admins || []).indexOf(u.id) >= 0
      sh.body.textContent = ''
      var back = el('button', 'gm-back-b', '\u2190 ' + T('بازگشت'))
      back.type = 'button'
      back.onclick = paint
      sh.body.appendChild(back)
      person(sh.body, u, u.username ? '@' + u.username : '')
      section(sh.body, 'اختیارات')
      var kind = chat.type || 'group'
      var boxes = {}
      ADMIN_RIGHTS.forEach(function (right) {
        if (right.only && right.only !== kind) return
        var on = held ? !!held[right.key] : (right.key !== 'addAdmins' && right.key !== 'anonymous')
        var locked = !can(right.key)
        boxes[right.key] = toggle(sh.body, right.label, on, locked)
      })
      section(sh.body, 'عنوان دلخواه')
      var title = field(sh.body, 'مثلاً مدیر فنی', (r.titles || {})[u.id] || '')
      title.maxLength = 16
      hint(sh.body, 'این عنوان جای واژهٔ «مدیر» کنار نام او نشان داده می‌شود.')
      var bar = el('div', 'gm-bar')
      sh.body.appendChild(bar)
      act(bar, already ? 'ذخیرهٔ اختیارات' : 'ارتقا به مدیر', 'primary', function () {
        var want = {}
        Object.keys(boxes).forEach(function (k) { want[k] = !!boxes[k].checked })
        return call('admins', { chatId: chatId, userId: u.id, rights: want, title: title.value.trim() })
          .then(function () { return after('ذخیره شد') })
      })
      if (already) {
        act(bar, 'سلب مدیریت', 'danger', function () {
          return call('admins', { chatId: chatId, userId: u.id, promote: false })
            .then(function () { return after('سلب شد') })
        })
      }
    }

    function editRestriction (u) {
      var res = ((st.info || {}).restricted || {})[u.id] || null
      sh.body.textContent = ''
      var back = el('button', 'gm-back-b', '\u2190 ' + T('بازگشت'))
      back.type = 'button'
      back.onclick = paint
      sh.body.appendChild(back)
      person(sh.body, u, u.username ? '@' + u.username : '')
      section(sh.body, 'این کاربر می‌تواند')
      var boxes = {}
      MEMBER_RIGHTS.forEach(function (right) {
        boxes[right.key] = toggle(sh.body, right.label, res ? (res.rights || res)[right.key] !== false : true)
      })
      section(sh.body, 'مدت محدودیت')
      var remaining = res && res.until ? Math.max(1, Math.ceil((res.until - Date.now()) / 1000)) : 0
      var initialSpan = remaining ? (SPANS.slice(1).find(function (x) { return x.s >= remaining }) || SPANS[SPANS.length - 1]).s : 0
      var span = picker(sh.body, 'پس از این مدت محدودیت خودبه‌خود برداشته می‌شود', SPANS, initialSpan)
      var bar = el('div', 'gm-bar')
      sh.body.appendChild(bar)
      act(bar, 'اعمال محدودیت', 'primary', function () {
        var want = {}
        MEMBER_RIGHTS.forEach(function (right) { want[right.key] = !!boxes[right.key].checked })
        var secs = Number(span.value) || 0
        return call('restrict', {
          chatId: chatId,
          userId: u.id,
          rights: want,
          until: res && res.until && secs === initialSpan ? res.until : (secs ? Date.now() + secs * 1000 : 0)
        }).then(function () { return after('اعمال شد') })
      })
      if (res) {
        act(bar, 'برداشتن محدودیت', '', function () {
          return call('restrict', { chatId: chatId, userId: u.id, clear: true })
            .then(function () { return after('برداشته شد') })
        })
      }
    }

    function removeMember (u) {
      sh.body.textContent = ''
      var back = el('button', 'gm-back-b', '\u2190 ' + T('بازگشت'))
      back.type = 'button'
      back.onclick = paint
      sh.body.appendChild(back)
      person(sh.body, u, u.username ? '@' + u.username : '')
      section(sh.body, 'حذف از گفتگو')
      var why = field(sh.body, 'دلیل (اختیاری، فقط مدیران می‌بینند)', '')
      var bar = el('div', 'gm-bar')
      sh.body.appendChild(bar)
      act(bar, 'حذف و مسدود کردن', 'danger', function () {
        return call('kick', { chatId: chatId, userId: u.id, ban: true, reason: why.value.trim() })
          .then(function () { return after('حذف شد') })
      })
      act(bar, 'فقط حذف، بی‌مسدودی', '', function () {
        return call('kick', { chatId: chatId, userId: u.id, ban: false, reason: why.value.trim() })
          .then(function () { return after('حذف شد') })
      })
      hint(sh.body, 'کسی که مسدود شود به فهرست حذف‌شده‌ها می‌رود و تا وقتی مدیری او را برنگرداند نمی‌تواند با لینک برگردد.')
    }

    /* ------------------------------ removed ------------------------------ */
    function viewRemoved () {
      return call('banned?chatId=' + encodeURIComponent(chatId)).then(function (r) {
        sh.body.textContent = ''
        section(sh.body, T('حذف‌شده‌ها') + ' \u00b7 ' + num(r.count || 0))
        if (!(r.removed || []).length) {
          blank(sh.body, 'کسی حذف نشده است')
          return
        }
        r.removed.forEach(function (row) {
          var sub = (row.byName ? T('به‌دست') + ' ' + row.byName : '') +
            (row.at ? ' \u00b7 ' + stamp(row.at) : '') +
            (row.reason ? ' \u00b7 ' + row.reason : '')
          var p = person(sh.body, row.user, sub)
          act(p.acts, 'رفع مسدودی', '', function () {
            return call('unban', { chatId: chatId, userId: row.user.id })
              .then(function () { return after('رفع شد') })
          })
          act(p.acts, 'بازگرداندن به گفتگو', 'primary', function () {
            return call('unban', { chatId: chatId, userId: row.user.id, invite: true })
              .then(function () { return after('برگشت') })
          })
        })
        hint(sh.body, '«رفع مسدودی» تنها اجازهٔ برگشت می‌دهد؛ «بازگرداندن» او را همین حالا عضو می‌کند.')
      })
    }

    /* ------------------------------ requests ----------------------------- */
    function viewRequests () {
      return call('requests?chatId=' + encodeURIComponent(chatId)).then(function (r) {
        sh.body.textContent = ''
        section(sh.body, T('درخواست‌های عضویت') + ' \u00b7 ' + num(r.count || 0))
        if (!(r.requests || []).length) {
          blank(sh.body, 'درخواستی در انتظار نیست')
          hint(sh.body, 'اگر روی یک لینک دعوت «تأیید مدیر» را روشن کنید، تازه‌واردها اینجا می‌آیند.')
          return
        }
        r.requests.forEach(function (row) {
          var p = person(sh.body, row.user, stamp(row.at))
          act(p.acts, 'پذیرش', 'primary', function () {
            return call('requests', { chatId: chatId, userId: row.user.id, approve: true })
              .then(function () { return after('پذیرفته شد') })
          })
          act(p.acts, 'رد', 'danger', function () {
            return call('requests', { chatId: chatId, userId: row.user.id, approve: false })
              .then(function () { return after('رد شد') })
          })
        })
      })
    }

    /* -------------------------------- links ------------------------------ */
    function viewLinks () {
      return call('links?chatId=' + encodeURIComponent(chatId)).then(function (r) {
        sh.body.textContent = ''
        section(sh.body, 'ساخت لینک تازه')
        var name = field(sh.body, 'نام لینک (برای خودتان)', '')
        name.maxLength = 32
        var cap = picker(sh.body, 'سقف تعداد عضو', [
          { s: 0, label: 'بی‌نهایت' }, { s: 1, label: '۱ نفر' }, { s: 10, label: '۱۰ نفر' },
          { s: 50, label: '۵۰ نفر' }, { s: 100, label: '۱۰۰ نفر' }
        ], 0)
        var life = picker(sh.body, 'مدت اعتبار', [
          { s: 0, label: 'بی‌پایان' }, { s: 3600, label: '۱ ساعت' }, { s: 86400, label: '۱ روز' },
          { s: 604800, label: '۱ هفته' }
        ], 0)
        var ask = toggle(sh.body, 'تأیید مدیر پیش از عضویت', false)
        var bar = el('div', 'gm-bar')
        sh.body.appendChild(bar)
        act(bar, 'ساختن لینک', 'primary', function () {
          var secs = Number(life.value) || 0
          return call('links', {
            chatId: chatId,
            action: 'create',
            name: name.value.trim(),
            limit: Number(cap.value) || 0,
            expires: secs ? Date.now() + secs * 1000 : 0,
            approval: !!ask.checked
          }).then(function () { say(T('ساخته شد')); paint() })
        })

        section(sh.body, T('لینک‌ها') + ' \u00b7 ' + num((r.links || []).length))
        ;(r.links || []).forEach(function (l) {
          var card = el('div', 'gm-link' + (l.usable ? '' : ' dead'))
          var top = el('div', 'gm-link-t', l.name || (l.primary ? T('لینک اصلی') : T('لینک دعوت')))
          if (l.primary) top.appendChild(el('span', 'gm-badge', T('اصلی')))
          if (!l.usable) top.appendChild(el('span', 'gm-badge dead', T(l.revoked ? 'باطل' : 'منقضی')))
          if (l.approval) top.appendChild(el('span', 'gm-badge', T('با تأیید')))
          card.appendChild(top)
          var addr = el('div', 'gm-link-u', location.origin + l.link)
          addr.dir = 'ltr'
          card.appendChild(addr)
          var meta = []
          meta.push(num(l.used || 0) + (l.limit ? ' / ' + num(l.limit) : '') + ' ' + T('عضو'))
          if (l.expires) meta.push(T('تا') + ' ' + stamp(l.expires))
          if (l.byName) meta.push(T('ساختهٔ') + ' ' + l.byName)
          card.appendChild(el('div', 'gm-link-m', meta.join(' \u00b7 ')))
          var acts = el('div', 'gm-acts')
          card.appendChild(acts)
          act(acts, 'رونوشت', '', function () {
            var full = location.origin + l.link
            try {
              if (navigator.clipboard) return navigator.clipboard.writeText(full).then(function () { say(T('رونوشت شد')) })
            } catch (e) {}
            say(full)
          })
          if (!l.revoked) {
            act(acts, 'باطل کردن', 'danger', function () {
              return call('links', { chatId: chatId, action: 'revoke', code: l.code })
                .then(function () { say(T('باطل شد')); paint() })
            })
          }
          if (!l.primary) {
            act(acts, 'پاک کردن', 'danger', function () {
              return call('links', { chatId: chatId, action: 'delete', code: l.code })
                .then(function () { say(T('پاک شد')); paint() })
            })
          }
          sh.body.appendChild(card)
        })
      })
    }

    /* -------------------------------- perms ------------------------------ */
    function viewPerms () {
      return reload().then(function (r) {
        sh.body.textContent = ''
        var p = r.perms || {}
        section(sh.body, 'هر عضو به‌طور پیش‌فرض می‌تواند')
        var boxes = {}
        MEMBER_RIGHTS.forEach(function (right) {
          var on = right.key === 'changeInfo' || right.key === 'pinMessages'
            ? p[right.key] === true
            : p[right.key] !== false
          boxes[right.key] = toggle(sh.body, right.label, on)
        })
        section(sh.body, 'حالت آهسته')
        var slow = picker(sh.body, 'کمینهٔ فاصلهٔ میان دو پیام هر عضو', SLOW, chat.slowMode || 0)
        var bar = el('div', 'gm-bar')
        sh.body.appendChild(bar)
        act(bar, 'ذخیرهٔ تنظیمات', 'primary', function () {
          var want = {}
          MEMBER_RIGHTS.forEach(function (right) { want[right.key] = !!boxes[right.key].checked })
          return call('chatSettings', { chatId: chatId, perms: want, slowMode: Number(slow.value) || 0 })
            .then(function () { return after('ذخیره شد') })
        })
        hint(sh.body, 'محدودیت یک عضو مشخص بر این تنظیم پیش‌فرض مقدم است.')
      })
    }

    /* --------------------------------- log ------------------------------- */
    function viewLog () {
      return call('actions?chatId=' + encodeURIComponent(chatId) + '&limit=150').then(function (r) {
        sh.body.textContent = ''
        section(sh.body, T('اقدامات اخیر') + ' \u00b7 ' + num(r.count || 0))
        if (!(r.actions || []).length) {
          blank(sh.body, 'هنوز اقدامی ثبت نشده')
          return
        }
        r.actions.forEach(function (a) {
          var line = el('div', 'gm-log')
          var what = T(ACTIONS[a.kind] || a.kind)
          var who = a.targetName || ''
          line.appendChild(el('div', 'gm-log-t', (who ? who + ' \u2014 ' : '') + what))
          var sub = (a.byName ? T('به‌دست') + ' ' + a.byName : '') + ' \u00b7 ' + stamp(a.at)
          if (a.meta && a.meta.reason) sub += ' \u00b7 ' + a.meta.reason
          line.appendChild(el('div', 'gm-log-s', sub))
          sh.body.appendChild(line)
        })
      })
    }

    var VIEWS = {
      members: viewMembers,
      admins: viewAdmins,
      removed: viewRemoved,
      requests: viewRequests,
      links: viewLinks,
      perms: viewPerms,
      log: viewLog
    }

    reload().then(paint).catch(function (e) {
      sh.body.textContent = ''
      blank(sh.body, (e && e.message) || 'خطا')
    })
    return sh
  }

  /* The old panel stays reachable under its own name for anything that still
     calls it, but every entry point in the app now lands here instead. */
  W.GROUPS9 = { open: open }
  W.openGroupAdmin = open
  try {
    W.TG6 = W.TG6 || {}
    if (typeof W.TG6.adminPanel === 'function') W.TG6.legacyAdminPanel = W.TG6.adminPanel
    W.TG6.adminPanel = open
  } catch (e) {}
})()
