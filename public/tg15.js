/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'

  var D = document
  var W = window

  function icon (n, s) { return typeof W.icon === 'function' ? W.icon(n, s || 20) : '' }
  function toast (t) { if (typeof W.toast === 'function') W.toast(t) }
  function modal (t, b, o) { return W.TG11 && W.TG11.modal ? W.TG11.modal(t, b, o) : null }
  function abs (u) { return typeof W.abs === 'function' ? W.abs(u) : u }
  function relTime (t) { return typeof W.relTime === 'function' ? W.relTime(t) : '' }
  function faNum (n) { return typeof W.faNum === 'function' ? W.faNum(n) : String(n) }

  /* ---------- Profile card ---------- */
  function bigAvatar (u) {
    var el = D.createElement('div')
    el.className = 'prof-av'
    if (u.avatar) {
      var im = D.createElement('img')
      im.src = abs(u.avatar)
      im.alt = ''
      el.appendChild(im)
    } else {
      el.textContent = (u.name || u.username || '?').trim().charAt(0)
      var colors = ['#e17076', '#7bc862', '#65aadd', '#a695e7', '#ee7aae', '#efc06a']
      var h = 0
      var id = String(u.id || u.name || '')
      for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
      el.style.background = colors[h % colors.length]
    }
    return el
  }

  function photoViewer (photos, index, who) {
    var i = index || 0
    var ov = D.createElement('div')
    ov.className = 'pv-overlay'
    var img = D.createElement('img')
    img.className = 'pv-img'
    var cap = D.createElement('div')
    cap.className = 'pv-cap'
    var closeBtn = D.createElement('button')
    closeBtn.className = 'pv-close'
    closeBtn.type = 'button'
    closeBtn.textContent = '×'
    var prev = D.createElement('button'); prev.className = 'pv-nav prev'; prev.type = 'button'; prev.textContent = '‹'
    var next = D.createElement('button'); next.className = 'pv-nav next'; next.type = 'button'; next.textContent = '›'
    function paint () {
      if (i < 0) i = photos.length - 1
      if (i >= photos.length) i = 0
      img.src = abs(photos[i].url)
      cap.textContent = who + (photos.length > 1 ? ' — ' + faNum(i + 1) + ' از ' + faNum(photos.length) : '')
      prev.style.display = next.style.display = photos.length > 1 ? '' : 'none'
    }
    function done () {
      ov.remove()
      D.removeEventListener('keydown', onKey)
    }
    function onKey (e) {
      if (e.key === 'Escape') done()
      else if (e.key === 'ArrowRight') { i--; paint() }
      else if (e.key === 'ArrowLeft') { i++; paint() }
    }
    prev.onclick = function (e) { e.stopPropagation(); i--; paint() }
    next.onclick = function (e) { e.stopPropagation(); i++; paint() }
    closeBtn.onclick = done
    ov.onclick = function (e) { if (e.target === ov) done() }
    var sx = 0
    ov.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX }, { passive: true })
    ov.addEventListener('touchend', function (e) {
      var dx = e.changedTouches[0].clientX - sx
      if (Math.abs(dx) > 50) { i += dx > 0 ? -1 : 1; paint() }
    }, { passive: true })
    D.addEventListener('keydown', onKey)
    ov.append(closeBtn, prev, img, next, cap)
    D.body.appendChild(ov)
    paint()
  }

  function faNum (n) {
    return String(n).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.charAt(+d) })
  }

  function openProfile (userId, fallbackName) {
    var S = W.S
    if (!S) return
    if (S.me && userId === S.me.id) { if (typeof W.openSettings === 'function') W.openSettings(); return }

    findUser(userId).then(function (u) {
      if (!u) u = { id: userId, name: fallbackName || 'کاربر', username: null, bio: '', online: false }
      modal('پروفایل', function (body, close) {
        var head = D.createElement('div')
        head.className = 'prof-head'
        var gallery = (u.photos && u.photos.length) ? u.photos : (u.avatar ? [{ id: u.avatar, url: u.avatar }] : [])
        var av = bigAvatar(u)
        if (gallery.length) { av.classList.add('tap'); av.onclick = function () { photoViewer(gallery, 0, u.name || '') } }
        head.appendChild(av)
        if (gallery.length > 1) {
          var thumbs = D.createElement('div')
          thumbs.className = 'prof-thumbs'
          gallery.forEach(function (ph, i) {
            var c = D.createElement('div')
            c.className = 'prof-thumb'
            var im = D.createElement('img'); im.src = abs(ph.url); im.alt = ''
            c.appendChild(im)
            c.onclick = function () { photoViewer(gallery, i, u.name || '') }
            thumbs.appendChild(c)
          })
          head.appendChild(thumbs)
        }

        var nm = D.createElement('div')
        nm.className = 'prof-name'
        var pv = peerInfo(userId)
        var alias = (pv && pv.alias) || aliasOf(userId)
        nm.textContent = alias || u.name || u.username || 'کاربر'
        head.appendChild(nm)

        var st = D.createElement('div')
        st.className = 'prof-status' + (u.online ? ' on' : '')
        st.textContent = u.online ? 'آنلاین' : (u.lastSeen ? relTime(u.lastSeen) : 'آخرین بازدید نامشخص')
        head.appendChild(st)
        body.appendChild(head)

        if (alias) body.appendChild(infoLine('user', 'نام اصلی', u.name || u.username || ''))
        if (u.username) body.appendChild(infoLine('user', 'نام کاربری', '@' + u.username))
        if (pv && pv.phone) {
          var pr = infoLine('phone', 'شمارهٔ تلفن', pv.phone)
          var pvEl = pr.querySelector('.prof-v')
          if (pvEl) { pvEl.dir = 'ltr'; pvEl.style.textAlign = 'start' }
          body.appendChild(pr)
        }
        if (u.bio) body.appendChild(infoLine('info', 'درباره', u.bio))
        if (u.superAdmin) body.appendChild(infoLine('admin', 'دسترسی', 'سوپرادمین'))

        var acts = D.createElement('div')
        acts.className = 'sec-acts'

        var msg = D.createElement('button')
        msg.className = 'sec-btn primary'
        msg.innerHTML = icon('send', 16) + ' ارسال پیام'
        msg.onclick = function () {
          close()
          if (typeof W.openUserChat === 'function') W.openUserChat(u)
        }
        acts.appendChild(msg)

        if (u.username) {
          var cp = D.createElement('button')
          cp.className = 'sec-btn ghost'
          cp.innerHTML = icon('copy', 16) + ' کپی نام کاربری'
          cp.onclick = function () {
            try { navigator.clipboard.writeText('@' + u.username) } catch (e) {}
            toast('نام کاربری کپی شد')
          }
          acts.appendChild(cp)
        }
        if (typeof W.renameContactModal === 'function') {
          var rn = D.createElement('button')
          rn.className = 'sec-btn ghost'
          rn.innerHTML = icon('pencil', 16) + (alias ? ' تغییر نام مخاطب' : ' نام دلخواه برای مخاطب')
          rn.onclick = function () {
            close()
            W.renameContactModal({
              id: userId,
              name: alias || u.name || '',
              alias: alias || '',
              realName: (pv && pv.realName) || u.name || ''
            })
          }
          acts.appendChild(rn)
        }
        var pch = privateChatOf(userId)
        var bBtn = D.createElement('button')
        var isBlk = !!(pch && pch.blocked)
        bBtn.className = 'sec-btn ' + (isBlk ? 'ghost' : 'danger')
        bBtn.innerHTML = icon('lock', 16) + (isBlk ? ' رفع مسدودی' : ' مسدود کردن کاربر')
        bBtn.onclick = function () {
          W.api('block', { userId: userId, block: !isBlk }).then(function () {
            if (pch) pch.blocked = !isBlk
            if (typeof W.renderChatList === 'function') W.renderChatList()
            if (pch && W.S && W.S.active === pch.id && typeof W.composerVisibility === 'function') {
              W.composerVisibility(pch)
            }
            toast(isBlk ? 'رفع مسدودی شد' : 'کاربر مسدود شد')
            close()
          }).catch(function (e) { toast(e.message || '') })
        }
        acts.appendChild(bBtn)
        body.appendChild(acts)
      })
    })
  }

  function infoLine (ic, k, v) {
    var r = D.createElement('div')
    r.className = 'prof-row'
    r.innerHTML = '<span class="prof-ic">' + icon(ic, 18) + '</span>' +
      '<span class="prof-rmain"><span class="prof-k">' + k + '</span>' +
      '<span class="prof-v"></span></span>'
    r.querySelector('.prof-v').textContent = v
    return r
  }

  var memCache = {}

  function aliasOf (userId) {
    try {
      var m = W.S && W.S.contactNames
      var v = m && m[userId]
      return typeof v === 'string' ? v : ''
    } catch (e) { return '' }
  }

  function privateChatOf (userId) {
    try {
      var S = W.S
      if (!S || !S.chats || !S.chats.forEach) return null
      var found = null
      S.chats.forEach(function (ch) {
        if (found) return
        if (ch && ch.type === 'private' && ch.peer && ch.peer.id === userId) found = ch
      })
      return found
    } catch (e) { return null }
  }

  function peerInfo (userId) {
    var ch = privateChatOf(userId)
    return (ch && ch.peer) || null
  }

  function findUser (userId) {
    var S = W.S
    var chatId = S && S.active
    if (!chatId) return Promise.resolve(null)
    var cached = memCache[chatId]
    if (cached) {
      var hit = cached.filter(function (x) { return x.id === userId })[0]
      if (hit) return Promise.resolve(hit)
    }
    return W.api('chatFull?chatId=' + encodeURIComponent(chatId)).then(function (r) {
      var mem = (r && r.members) || []
      memCache[chatId] = mem
      setTimeout(function () { delete memCache[chatId] }, 30000)
      return mem.filter(function (x) { return x.id === userId })[0] || null
    }).catch(function () { return null })
  }

  function bindAvatars () {
    var box = D.getElementById('messages')
    if (!box || box.__tg15) return
    box.__tg15 = true
    box.addEventListener('click', function (e) {
      var av = e.target.closest ? e.target.closest('.g-avatar, .author') : null
      if (!av || !box.contains(av)) return
      var msg = av.closest('.msg')
      if (!msg) return
      e.stopPropagation()
      e.preventDefault()
      var seq = Number(msg.dataset.seq || 0)
      var S = W.S
      var list = (S.msgs && S.msgs.get(S.active)) || []
      var m = list.filter(function (x) { return x.seq === seq })[0]
      if (!m) return
      openProfile(m.authorId, m.authorName)
    }, true)
  }

  function showReaders (seq) {
    var S = W.S
    if (!S || !S.active) return
    W.api('readers?chatId=' + encodeURIComponent(S.active) + '&seq=' + seq).then(function (r) {
      var rd = (r && r.readers) || []
      /* A channel hands out a view count only: naming the readers would expose
           the subscriber list to anyone who opened a message. */
      if (r && r.namesHidden) {
        modal('خوانده‌شده توسط', function (body) {
          var n0 = D.createElement('div')
          n0.className = 'sec-note'
          n0.textContent = faNum((r && r.views) || 0) + ' ' +
            ((typeof W.tr === 'function') ? W.tr('بازدید') : 'بازدید')
          body.appendChild(n0)
          var n1 = D.createElement('div')
          n1.className = 'sec-note'
          n1.textContent = 'در کانال فهرست بینندگان نمایش داده نمی‌شود'
          body.appendChild(n1)
        })
        return
      }
      modal('خوانده‌شده توسط', function (body) {
        var n = D.createElement('div')
        n.className = 'sec-note'
        n.textContent = rd.length
          ? faNum(rd.length) + ' نفر از ' + faNum(r.total || 0) + ' عضو خوانده‌اند'
          : 'هنوز کسی این پیام را نخوانده است'
        body.appendChild(n)
        rd.forEach(function (u) {
          var row = D.createElement('div')
          row.className = 'rd-row'
          var a = bigAvatar(u)
          a.classList.add('sm')
          row.appendChild(a)
          var nm = D.createElement('div')
          nm.className = 'rd-name'
          nm.textContent = u.name || u.username || 'کاربر'
          row.appendChild(nm)
          if (u.online) {
            var dot = D.createElement('span')
            dot.className = 'rd-dot'
            row.appendChild(dot)
          }
          row.onclick = function () { openProfile(u.id, u.name) }
          body.appendChild(row)
        })
      })
    }).catch(function (e) { toast((e && e.message) || 'دریافت نشد') })
  }

  function patchMsgMenu () {
    if (W.__tg15Menu || typeof W.showMenu !== 'function') return
    W.__tg15Menu = true
    var orig = W.showMenu
    W.showMenu = function (x, y, items, opts) {
      try {
        var S = W.S
        var c = S && S.chats && S.chats.get(S.active)
        var isGroup = c && c.type !== 'private' && c.type !== 'saved'
        var hasReply = items && items.some && items.some(function (i) { return i && i.label === 'پاسخ' })
        if (isGroup && hasReply && W.__tg15Seq) {
          var seq = W.__tg15Seq
          items = items.concat([{ icon: 'readall', label: 'خوانده‌شده توسط', fn: function () { showReaders(seq) } }])
        }
      } catch (e) {}
      return orig(x, y, items, opts)
    }

    D.addEventListener('click', function (e) {
      var m = e.target.closest ? e.target.closest('.msg') : null
      W.__tg15Seq = m ? Number(m.dataset.seq || 0) : 0
    }, true)
    D.addEventListener('contextmenu', function (e) {
      var m = e.target.closest ? e.target.closest('.msg') : null
      W.__tg15Seq = m ? Number(m.dataset.seq || 0) : 0
    }, true)
  }

  function boot () {
    bindAvatars()
    patchMsgMenu()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 700) })
  else setTimeout(boot, 700)
  setInterval(bindAvatars, 2500)

  W.TG15 = { openProfile: openProfile, showReaders: showReaders, photoViewer: photoViewer }
})()
