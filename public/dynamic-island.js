/* =====================================================================
   dynamic-island.js  -  Authentic Apple-Style Dynamic Island (Web & Mobile)
   OLED black capsule, spring physics morphing, layered visible cards stack,
   touch swipe gestures, and bilingual support.
   ===================================================================== */
(function (W, D) {
  'use strict'
  let host = null
  let hideTimer = null
  const stack = [] // [{ m, c, id }]

  function getSettings () {
    try {
      return (typeof SET !== 'undefined' ? SET : JSON.parse(localStorage.getItem('settings') || '{}'))
    } catch (_) { return {} }
  }

  function isEnabled () {
    const s = getSettings()
    return !!s.dynamicIsland
  }

  function isEn () {
    try { return !!(W.I18N && W.I18N.lang() === 'en') } catch (_) { return false }
  }

  function activeChatId () {
    return (W.S && W.S.active) ? String(W.S.active) : ''
  }

  function createHost () {
    if (host && host.isConnected) return host
    host = D.createElement('div')
    host.id = 'dynamic-island-host'
    host.className = 'di-host di-hidden'
    D.body.appendChild(host)
    return host
  }

  function render () {
    const h = createHost()
    if (stack.length === 0) {
      dismissAll()
      return
    }

    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }

    h.innerHTML = ''

    // Ambient Halo Aura (Optional user setting)
    if (getSettings().dynamicIslandHalo) {
      const halo = D.createElement('div')
      halo.className = 'di-halo'
      h.appendChild(halo)
    }

    // Stack container (perspective view for physical depth)
    const stackWrap = D.createElement('div')
    stackWrap.className = 'di-stack-wrap'

    // Show visible layered stack: render cards from back to front
    const visibleCount = Math.min(stack.length, 3)
    for (let i = visibleCount - 1; i >= 0; i--) {
      const item = stack[i]
      const card = createCard(item, i, stack.length)
      stackWrap.appendChild(card)
    }

    h.appendChild(stackWrap)

    h.classList.remove('di-hidden', 'di-collapsing')
    void h.offsetWidth
    h.classList.add('di-expanded')

    hideTimer = setTimeout(dismissCurrent, 5500)
  }

  function createCard (item, stackIndex, total) {
    const { m, c } = item
    const pill = D.createElement('div')
    const isGlass = !!getSettings().dynamicIslandGlass
    pill.className = 'di-pill di-card-' + stackIndex + (stackIndex === 0 ? ' di-active' : ' di-stacked') + (isGlass ? ' di-liquid-glass' : '')

    // Inner container for smooth content fade/scale
    const content = D.createElement('div')
    content.className = 'di-content'

    // Avatar
    const avWrap = D.createElement('div')
    avWrap.className = 'di-avatar'
    const authorUser = {
      id: m.authorId,
      name: m.authorName || c.title || (isEn() ? 'User' : 'کاربر'),
      avatar: m.authorAvatar || c.avatar || ''
    }
    if (typeof W.avatarEl === 'function') {
      avWrap.appendChild(W.avatarEl(authorUser, 'di-av-img'))
    } else {
      avWrap.textContent = (m.authorName || c.title || '؟')[0] || '؟'
    }
    content.appendChild(avWrap)

    // Info Text
    const info = D.createElement('div')
    info.className = 'di-info'

    const titleRow = D.createElement('div')
    titleRow.className = 'di-title-row'

    const nameEl = D.createElement('span')
    nameEl.className = 'di-name'
    nameEl.textContent = c.type === 'private'
      ? (c.title || m.authorName || (isEn() ? 'New message' : 'پیام جدید'))
      : (c.title + (m.authorName ? ' · ' + m.authorName : ''))
    titleRow.appendChild(nameEl)

    if (total > 1 && stackIndex === 0) {
      const stackBadge = D.createElement('span')
      stackBadge.className = 'di-badge di-stack-badge'
      stackBadge.textContent = '1 / ' + total
      stackBadge.title = isEn() ? 'Swipe to switch' : 'برای جابجایی بکشید'
      titleRow.appendChild(stackBadge)
    } else if (stackIndex === 0) {
      const badge = D.createElement('span')
      badge.className = 'di-badge'
      badge.textContent = isEn() ? 'now' : 'اکنون'
      titleRow.appendChild(badge)
    }

    const textEl = D.createElement('div')
    textEl.className = 'di-text'
    const previewText = typeof W.previewOf === 'function' ? W.previewOf(m) : (m.text || (isEn() ? 'New media' : 'رسانه جدید'))
    textEl.textContent = previewText

    info.appendChild(titleRow)
    info.appendChild(textEl)
    content.appendChild(info)

    // Close button on top card
    if (stackIndex === 0) {
      const closeBtn = D.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'di-close'
      closeBtn.innerHTML = '×'
      closeBtn.title = isEn() ? 'Dismiss' : 'بستن'
      closeBtn.onclick = (e) => {
        e.stopPropagation()
        dismissCurrent()
      }
      content.appendChild(closeBtn)

      let swiped = false

      // Primary click opens conversation
      pill.onclick = (e) => {
        if (swiped) {
          swiped = false
          return
        }
        if (typeof W.openChat === 'function' && c.id) {
          W.openChat(c.id)
        }
        dismissAll()
      }

      // Hover controls
      pill.onmouseenter = () => { if (hideTimer) clearTimeout(hideTimer) }
      pill.onmouseleave = () => { hideTimer = setTimeout(dismissCurrent, 3500) }

      // Touch gestures: Swipe UP to dismiss, Swipe DOWN to cycle stack
      attachSwipeGestures(pill, () => { swiped = true })
    } else {
      // Clicking a stacked card brings it to the front
      pill.onclick = (e) => {
        e.stopPropagation()
        bringToFront(stackIndex)
      }
    }

    pill.appendChild(content)
    return pill
  }

  function attachSwipeGestures (el, onSwiped) {
    let startY = 0
    let currentY = 0
    let isTracking = false

    el.addEventListener('touchstart', (e) => {
      if (!e.touches || !e.touches[0]) return
      startY = e.touches[0].clientY
      currentY = startY
      isTracking = true
      if (hideTimer) clearTimeout(hideTimer)
    }, { passive: true })

    el.addEventListener('touchmove', (e) => {
      if (!isTracking || !e.touches || !e.touches[0]) return
      currentY = e.touches[0].clientY
      const dy = currentY - startY
      if (Math.abs(dy) > 12 && onSwiped) onSwiped()
      if (dy < 0) {
        // Dragging UP
        el.style.transform = `translateY(${dy}px) scale(${Math.max(0.7, 1 + dy * 0.002)})`
        el.style.opacity = `${Math.max(0.2, 1 + dy * 0.01)}`
      } else if (dy > 0 && stack.length > 1) {
        // Dragging DOWN with stack
        el.style.transform = `translateY(${dy * 0.4}px) scale(0.98)`
      }
    }, { passive: true })

    el.addEventListener('touchend', () => {
      if (!isTracking) return
      isTracking = false
      const dy = currentY - startY
      el.style.transform = ''
      el.style.opacity = ''
      if (dy < -20) {
        if (onSwiped) onSwiped()
        // Swiped UP -> dismiss top notification
        dismissCurrent()
      } else if (dy > 20 && stack.length > 1) {
        if (onSwiped) onSwiped()
        // Swiped DOWN -> cycle stack
        cycleStack()
      } else {
        hideTimer = setTimeout(dismissCurrent, 4000)
      }
    })
  }

  function bringToFront (index) {
    if (index <= 0 || index >= stack.length) return
    const chosen = stack.splice(index, 1)[0]
    stack.unshift(chosen)
    render()
  }

  function cycleStack () {
    if (stack.length <= 1) return
    const first = stack.shift()
    stack.push(first)
    render()
  }

  function dismissCurrent () {
    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
    if (stack.length <= 1) {
      dismissAll()
      return
    }
    const topCard = host ? host.querySelector('.di-pill.di-active') : null
    if (topCard) {
      topCard.classList.add('di-dismissing')
      setTimeout(() => {
        if (stack.length > 0) stack.shift()
        render()
      }, 260)
    } else {
      stack.shift()
      render()
    }
  }

  function dismissAll () {
    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
    stack.length = 0
    if (!host) return
    host.classList.remove('di-expanded')
    host.classList.add('di-collapsing')
    setTimeout(() => {
      if (host && stack.length === 0) {
        host.classList.add('di-hidden')
        host.classList.remove('di-collapsing')
        host.innerHTML = ''
      }
    }, 480)
  }

  function show (m, c) {
    if (!isEnabled() || !m || !c) return

    const s = getSettings()
    const audience = s.dynamicIslandAudience || 'all'
    if (audience === 'contacts') {
      const contactsList = (W.S && Array.isArray(W.S.contacts)) ? W.S.contacts : []
      const isContact = contactsList.some(u => u.id === m.authorId || (c.peer && c.peer.id === u.id))
      if (!isContact && (!c.type || c.type === 'private')) return
    } else if (audience === 'selected') {
      const sel = Array.isArray(s.dynamicIslandSelectedChats) ? s.dynamicIslandSelectedChats : []
      if (!sel.includes(c.id) && !sel.includes(m.authorId)) return
    }

    // Limit to private chats unless user explicitly enabled groups/channels
    const isDirect = !c.type || c.type === 'private'
    if (!isDirect && !s.dynamicIslandGroups) {
      return
    }

    // Never show island if user is actively in this conversation
    const current = activeChatId()
    if (current && (String(c.id) === current || String(m.chatId) === current)) {
      return
    }

    const id = (c.id || '') + ':' + (m.seq || m.id || Date.now())
    if (stack.some(x => x.id === id)) return

    // Coalesce messages from the same chat to prevent spam overload
    const existingIndex = stack.findIndex(x => x.c && x.c.id === c.id)
    if (existingIndex >= 0) {
      const item = stack.splice(existingIndex, 1)[0]
      item.m = m
      item.count = (item.count || 1) + 1
      stack.unshift(item)
    } else {
      stack.unshift({ m, c, id, count: 1 })
      while (stack.length > 3) stack.pop()
    }

    render()
  }

  W.DynamicIsland = {
    show: show,
    dismiss: dismissCurrent,
    dismissAll: dismissAll,
    enabled: isEnabled
  }
})(window, document)
