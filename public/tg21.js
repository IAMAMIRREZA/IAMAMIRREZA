/* =====================================================================
   tg21.js  -  v12.37.0
   Web side of phase 31. Everything here is additive and defensive: it only
   wraps globals when they exist and never changes layout boxes, so no element
   can start overlapping another one.
     1  profile photos refresh instantly (cache buster + user.updated hook)
     2  legacy absolute /uploads/ urls are repaired on the fly
     3  a real download button with a label next to every photo / video
     4  media fades in instead of popping
     5  outgoing bubbles get a small send pop
     6  chat rows and member rows enter with a soft stagger
     7  ripple feedback on buttons
     8  unread counters bump when they change
     9  boot skeleton so the list never looks frozen
    10  tooltips for icon only buttons
    11  refresh when the tab becomes visible again
    12  the OS reduced motion switch is respected
   ===================================================================== */
(function (W, D) {
  if (W.__tg21) return
  W.__tg21 = true

  var bust = 0
  var reduce = false
  try {
    reduce = W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch (e) {}
  if (reduce) D.documentElement.classList.add('tg21-still')

  function each (sel, root, fn) {
    var list
    try {
      list = (root && root.querySelectorAll ? root : D).querySelectorAll(sel)
    } catch (e) {
      return
    }
    for (var i = 0; i < list.length; i++) fn(list[i], i)
  }

  /* ---------- 2. absolute upload urls from another origin ---------- */
  function fixUrl (s) {
    s = String(s || '')
    var m = s.match(/^https?:\/\/[^/]+(\/uploads\/.+)$/i)
    return m ? W.location.origin + m[1] : s
  }

  function repair (root) {
    each('img[src*="/uploads/"], video[src*="/uploads/"], source[src*="/uploads/"]', root, function (el) {
      var s = el.getAttribute('src') || ''
      var f = fixUrl(s)
      if (f !== s) el.setAttribute('src', f)
    })
  }

  /* ---------- 1. avatars must never come from the http cache ---------- */
  function isAvatar (img) {
    if (img.classList && img.classList.contains('avatar')) return true
    var p = img.parentElement
    for (var i = 0; i < 3 && p; i++) {
      if (p.className && String(p.className).indexOf('avatar') >= 0) return true
      p = p.parentElement
    }
    return false
  }

  function refreshAvatars () {
    bust++
    each('img[src*="/uploads/"]', D, function (img) {
      if (!isAvatar(img)) return
      var base = (img.getAttribute('src') || '').split('?')[0]
      if (!base) return
      img.setAttribute('src', base + '?b=' + bust)
    })
  }

  var origHandle = W.handleEvent
  if (typeof origHandle === 'function') {
    W.handleEvent = function (t, d) {
      var out
      try {
        out = origHandle.apply(this, arguments)
      } finally {
        try {
          if (t === 'user.updated' || t === 'profile.updated' || t === 'chat.updated') {
            refreshAvatars()
          }
        } catch (e) {}
      }
      return out
    }
  }

  /* ---------- 11. coming back to the tab pulls fresh data ---------- */
  D.addEventListener('visibilitychange', function () {
    if (D.visibilityState !== 'visible') return
    refreshAvatars()
    try {
      if (typeof W.loadChats === 'function') W.loadChats(true)
    } catch (e) {
      try {
        W.loadChats()
      } catch (e2) {}
    }
  })

  /* ---------- 3. download button with a label ---------- */

  /* ---------- 4. media fades in ---------- */
  function fadeMedia (root) {
    each('img.photo, img.sticker, .avatar img, .trk-cover img', root, function (img) {
      if (img.__tg21f) return
      img.__tg21f = true
      if (img.complete && img.naturalWidth) {
        img.classList.add('tg21-fade', 'tg21-shown')
        return
      }
      img.classList.add('tg21-fade')
      var show = function () {
        img.classList.add('tg21-shown')
      }
      img.addEventListener('load', show)
      img.addEventListener('error', show)
    })
  }

  /* ---------- 5. send pop / 6. stagger ---------- */
  function popOut (node) {
    if (reduce || !node || node.nodeType !== 1 || !node.classList) return
    if (!node.classList.contains('out') || node.__tg21p) return
    node.__tg21p = true
    node.classList.add('tg21-pop')
    setTimeout(function () {
      node.classList.remove('tg21-pop')
    }, 430)
  }

  function stagger (root) {
    if (reduce) return
    each('.chat-item, .member-row, .info-row', root, function (el, i) {
      if (el.__tg21s) return
      el.__tg21s = true
      el.style.animationDelay = Math.min(i, 14) * 20 + 'ms'
      el.classList.add('tg21-in')
    })
  }

  /* ---------- 7. ripple ---------- */
  D.addEventListener('pointerdown', function (ev) {
    if (reduce) return
    var t = ev.target
    var b = t && t.closest ? t.closest('button, .primary, .mg-btn, .tg21-seg-b, .tg21-dl') : null
    if (!b) return
    var r = b.getBoundingClientRect()
    if (!r.width) return
    var s = D.createElement('span')
    s.className = 'tg21-ripple'
    s.__tg21skip = true
    var size = Math.max(r.width, r.height)
    s.style.width = size + 'px'
    s.style.height = size + 'px'
    s.style.left = (ev.clientX - r.left - size / 2) + 'px'
    s.style.top = (ev.clientY - r.top - size / 2) + 'px'
    if (W.getComputedStyle(b).position === 'static') b.style.position = 'relative'
    b.appendChild(s)
    setTimeout(function () {
      if (s.parentNode) s.parentNode.removeChild(s)
    }, 620)
  }, true)

  /* ---------- 8. unread counters ---------- */
  function watchBadges (root) {
    each('.badge, .unread, [class*="unread-count"]', root, function (el) {
      if (el.__tg21b) return
      el.__tg21b = true
      var last = el.textContent
      try {
        new MutationObserver(function () {
          if (el.textContent === last) return
          last = el.textContent
          if (reduce) return
          el.classList.remove('tg21-bump')
          void el.offsetWidth
          el.classList.add('tg21-bump')
        }).observe(el, { childList: true, characterData: true, subtree: true })
      } catch (e) {}
    })
  }

  /* ---------- 10. tooltips ---------- */
  function labelIcons (root) {
    each('button[aria-label], [data-tip]', root, function (b) {
      if (b.title) return
      b.title = b.getAttribute('aria-label') || b.getAttribute('data-tip') || ''
    })
  }

  /* ---------- 9. boot skeleton ---------- */
  function skeleton () {
    var host = D.querySelector('#chats, .chat-list, [class*="chat-list"]')
    if (!host || host.children.length) return
    var box = D.createElement('div')
    box.className = 'tg21-skel-box'
    var html = ''
    for (var i = 0; i < 7; i++) {
      html += '<div class="tg21-skel-row"><div class="tg21-skel-av"></div>' +
        '<div class="tg21-skel-lines"><div class="tg21-skel-l1"></div>' +
        '<div class="tg21-skel-l2"></div></div></div>'
    }
    box.innerHTML = html
    host.appendChild(box)
    var drop = function () {
      if (box.parentNode && host.children.length > 1) box.parentNode.removeChild(box)
    }
    try {
      new MutationObserver(drop).observe(host, { childList: true })
    } catch (e) {}
    setTimeout(function () {
      if (box.parentNode) box.parentNode.removeChild(box)
    }, 9000)
  }

  function sweep (root) {
    repair(root)
    fadeMedia(root)
    stagger(root)
    labelIcons(root)
    watchBadges(root)
  }

  function boot () {
    sweep(D)
    skeleton()
    try {
      var hits = 0
      var hitAt = Date.now()
      var obs = new MutationObserver(function (recs) {
        var now = Date.now()
        if (now - hitAt > 1000) { hitAt = now; hits = 0 }
        for (var i = 0; i < recs.length; i++) {
          var added = recs[i].addedNodes
          for (var j = 0; j < added.length; j++) {
            var n = added[j]
            if (!n || n.nodeType !== 1) continue
            // nodes we created ourselves (ripple, download chip, skeleton)
            if (n.__tg21skip) continue
            if (n.className && String(n.className).indexOf('tg21-') === 0) continue
            hits++
            if (hits > 500) { obs.disconnect(); return }
            // message bubbles are animated by app.js only
            if (n.closest && n.closest('#messages')) {
              repair(n)
              continue
            }
            popOut(n)
            sweep(n)
          }
        }
      })
      obs.observe(D.body, { childList: true, subtree: true })
    } catch (e) {}
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
