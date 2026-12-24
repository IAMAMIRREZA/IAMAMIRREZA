/* =====================================================================
   stories.js  -  Telegram-Style Stories (Web & Mobile Web)
   Compact top-bar avatar integration, expand on click with spring animation,
   accurate story age timestamps, pause on reply typing, and viewers sheet.
   ===================================================================== */
(function (W, D) {
  'use strict'

  let state = {
    myStories: [],
    userStories: [],
    currentGroupIndex: 0,
    currentStoryIndex: 0,
    viewerEl: null,
    progressTimer: null,
    progressPaused: false,
    progressStartTime: 0,
    progressElapsed: 0,
    currentDuration: 5000,
    playbackSpeed: 1.0,
    expanded: false,
    disabled: false
  }

  // Transform only the live card and backdrop: no cloned media, no layout per frame.
  function motionAllowed () {
    try { if (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) return false } catch (_) {}
    return !D.documentElement.classList.contains('lite-mode') && !(D.body && (D.body.classList.contains('no-anim') || D.body.classList.contains('power-saving')))
  }
  function originRect (anchor) {
    if (!anchor || !anchor.isConnected) return null
    const r = anchor.getBoundingClientRect()
    return r.width > 1 && r.height > 1 ? { left:r.left, top:r.top, width:r.width, height:r.height } : null
  }
  function morph (overlay, card, anchor, closing, onDone) {
    const finish = () => { if (onDone) onDone() }
    if (!motionAllowed() || !card || !card.animate || !overlay.animate) { finish(); return }
    const currentTransform = closing ? getComputedStyle(card).transform : null
    const currentOpacity = closing ? getComputedStyle(card).opacity : null
    const currentOverlayOpacity = closing ? getComputedStyle(overlay).opacity : null
    if (overlay.__morphAnimations) overlay.__morphAnimations.forEach(a => { try { a.cancel() } catch (_) {} })
    const to = card.getBoundingClientRect()
    if (!to.width || !to.height) { finish(); return }
    // External entry points may have no anchor; still use a subtle centered morph.
    const from = originRect(anchor) || overlay.__origin || {left:to.left + to.width*.04, top:to.top + to.height*.04, width:to.width*.92, height:to.height*.92}
    const dx = from.left + from.width/2 - (to.left + to.width/2)
    const dy = from.top + from.height/2 - (to.top + to.height/2)
    const sx = Math.max(.02, Math.min(1, from.width/to.width))
    const sy = Math.max(.02, Math.min(1, from.height/to.height))
    const small = { transform:`translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})`, opacity: .72, borderRadius: '42px' }
    const large = { transform:'translate3d(0,0,0) scale(1)', opacity:1, borderRadius:getComputedStyle(card).borderRadius }
    const start = closing && currentTransform && currentTransform !== 'none' ? { transform:currentTransform, opacity:currentOpacity, borderRadius:getComputedStyle(card).borderRadius } : large
    const duration = closing ? 220 : 340
    const ca = card.animate(closing ? [start,small] : [small,large], { duration, easing: closing ? 'cubic-bezier(.4,0,.8,.4)' : 'cubic-bezier(.16,1,.3,1)', fill:'both' })
    const ba = overlay.animate(closing ? [{opacity:currentOverlayOpacity || 1},{opacity:0}] : [{opacity:0},{opacity:1}], { duration, easing:'ease-out', fill:'both' })
    overlay.__morphAnimations = [ca,ba]
    let done = false
    const end = () => { if (done) return; done = true; if (!closing) { ca.cancel(); ba.cancel() } finish() }
    ca.onfinish = end
    setTimeout(end, duration + 100)
  }

  function tr (fa, en) {
    const isEn = W.I18N && W.I18N.lang() === 'en'
    return isEn ? en : fa
  }

  function absUrl (url) {
    if (!url) return ''
    if (/^(https?:|blob:|data:)/i.test(url)) return url
    const base = typeof W.API_BASE === 'string' ? W.API_BASE : ''
    return base + url
  }

  function storyTimeAgo (ts) {
    if (!ts) return ''
    const diff = Math.max(0, Date.now() - ts)
    const mins = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)
    const isEn = W.I18N && W.I18N.lang() === 'en'
    if (mins < 1) return isEn ? 'just now' : 'همین حالا'
    if (mins < 60) return isEn ? `${mins}m ago` : `${W.faNum ? W.faNum(mins) : mins} دقیقه پیش`
    if (hours < 24) return isEn ? `${hours}h ago` : `${W.faNum ? W.faNum(hours) : hours} ساعت پیش`
    return isEn ? `${days}d ago` : `${W.faNum ? W.faNum(days) : days} روز پیش`
  }

  async function loadStories () {
    if (!W.S || !W.S.token) return
    try {
      const res = await W.api('stories')
      if (res && res.disabled) {
        state.disabled = true
        const tray = D.getElementById('stories-tray')
        if (tray) tray.remove()
        const headerBtn = D.getElementById('header-stories-btn')
        if (headerBtn) headerBtn.remove()
        return
      }
      state.disabled = false
      state.myStories = res.myStories || []
      state.userStories = res.userStories || []
      try {
        localStorage.setItem('cached_stories', JSON.stringify({ myStories: state.myStories, userStories: state.userStories }))
      } catch (_) {}
      renderStoriesUI()
    } catch (_) {}
  }

  function renderStoriesUI () {
    if (state.disabled) return
    const sidebar = D.getElementById('sidebar')
    if (!sidebar) return

    // 1. Mini stories preview button in side-head (like Telegram top bar)
    const sideHead = sidebar.querySelector('.side-head')
    if (sideHead) {
      let btn = D.getElementById('header-stories-btn')
      if (!btn) {
        btn = D.createElement('button')
        btn.id = 'header-stories-btn'
        btn.type = 'button'
        btn.className = 'header-stories-btn'
        const menuBtn = D.getElementById('menu-btn')
        if (menuBtn && menuBtn.nextSibling) {
          sideHead.insertBefore(btn, menuBtn.nextSibling)
        } else {
          sideHead.appendChild(btn)
        }
      }

      btn.innerHTML = ''
      const miniStack = D.createElement('div')
      miniStack.className = 'stories-mini-stack'

      const displayList = []
      const me = W.S.me || {}
      if (state.myStories.length) {
        displayList.push({ name: me.name || '', avatar: me.avatar || '', unread: false })
      }
      state.userStories.slice(0, 3).forEach(g => {
        displayList.push({ name: g.user.name || '', avatar: g.user.avatar || '', unread: g.hasUnread })
      })
      if (!displayList.length) {
        displayList.push({ name: me.name || '', avatar: me.avatar || '', unread: false })
      }

      displayList.slice(0, 3).forEach((item, idx) => {
        const dot = D.createElement('div')
        dot.className = 'stories-mini-dot ' + (item.unread ? 'unread' : 'viewed')
        dot.style.zIndex = 3 - idx
        if (item.avatar) {
          const img = D.createElement('img')
          img.src = absUrl(item.avatar)
          dot.appendChild(img)
        } else {
          dot.textContent = (item.name || 'A').trim().slice(0, 1).toUpperCase()
        }
        miniStack.appendChild(dot)
      })

      btn.appendChild(miniStack)
      btn.onclick = (e) => {
        e.stopPropagation()
        toggleExpand()
      }
    }

    // 2. Expandable stories tray (ABOVE folders, collapsed to 0px by default)
    let tray = D.getElementById('stories-tray')
    if (!tray) {
      tray = D.createElement('div')
      tray.id = 'stories-tray'
      tray.className = 'stories-tray'
      const folders = D.getElementById('folders')
      if (folders && folders.parentNode === sidebar) {
        sidebar.insertBefore(tray, folders)
      } else {
        const list = D.getElementById('chat-list')
        sidebar.insertBefore(tray, list)
      }
    }

    tray.innerHTML = ''
    tray.classList.toggle('expanded', state.expanded)

    const carousel = D.createElement('div')
    carousel.className = 'stories-carousel'

    const scrollWrap = D.createElement('div')
    scrollWrap.className = 'stories-scroll'

    // My Story circle
    const myWrap = D.createElement('div')
    myWrap.className = 'story-thumb-wrap my-story'
    const myRing = D.createElement('div')
    myRing.className = 'story-ring ' + (state.myStories.length ? 'has-story' : 'no-story')

    const myAv = D.createElement('div')
    myAv.className = 'story-av'
    const me = W.S.me || {}
    const initial = (me.name || 'A').trim().slice(0, 1).toUpperCase()
    if (me.avatar) {
      const img = D.createElement('img')
      img.src = absUrl(me.avatar)
      myAv.appendChild(img)
    } else {
      myAv.textContent = initial
    }

    const addBadge = D.createElement('div')
    addBadge.className = 'story-add-badge'
    addBadge.innerHTML = '+'
    addBadge.title = tr('افزودن استوری تازه', 'Add another story')
    addBadge.onclick = (e) => {
      e.stopPropagation()
      openPublisher(addBadge)
    }

    myRing.append(myAv, addBadge)

    const myLabel = D.createElement('div')
    myLabel.className = 'story-label'
    myLabel.textContent = tr('استوری شما', 'My Story')

    myWrap.append(myRing, myLabel)
    myWrap.onclick = (e) => {
      e.stopPropagation()
      if (state.myStories.length) {
        openViewer([{
          user: { id: me.id, name: me.name || '', avatar: me.avatar || '' },
          stories: state.myStories
        }], 0, 0, myRing)
      } else {
        openPublisher(myRing)
      }
    }
    scrollWrap.appendChild(myWrap)

    // Contacts' Stories
    state.userStories.forEach((group, gIdx) => {
      const u = group.user || {}
      const wrap = D.createElement('div')
      wrap.className = 'story-thumb-wrap'

      const ring = D.createElement('div')
      ring.className = 'story-ring ' + (group.hasUnread ? 'unread' : 'viewed')

      const av = D.createElement('div')
      av.className = 'story-av'
      const init = (u.name || 'U').trim().slice(0, 1).toUpperCase()
      if (u.avatar) {
        const img = D.createElement('img')
        img.src = absUrl(u.avatar)
        av.appendChild(img)
      } else {
        av.textContent = init
      }
      ring.appendChild(av)

      const label = D.createElement('div')
      label.className = 'story-label'
      label.textContent = u.name || 'کاربر'

      wrap.append(ring, label)
      wrap.onclick = (e) => {
        e.stopPropagation()
        openViewer(state.userStories, gIdx, 0, ring)
      }

      wrap.oncontextmenu = (e) => {
        e.preventDefault()
        showHideMenu(e.clientX, e.clientY, u)
      }

      scrollWrap.appendChild(wrap)
    })

    carousel.appendChild(scrollWrap)
    tray.appendChild(carousel)
  }

  let trayMotion = null
  let traySiblings = []
  let trayGeneration = 0
  function toggleExpand () {
    const tray = D.getElementById('stories-tray')
    const anchor = D.getElementById('header-stories-btn')
    if (!tray) return
    const generation = ++trayGeneration
    // Capture the visible positions before canceling an interrupted transition.
    const siblings = Array.from(tray.parentElement.children).filter(n => {
      if (n === tray || !(tray.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) return false
      const css = getComputedStyle(n), r = n.getBoundingClientRect()
      return css.position !== 'absolute' && css.position !== 'fixed' && r.width && r.height
    })
    const before = siblings.map(n => n.getBoundingClientRect())
    if (trayMotion) { trayMotion.cancel(); trayMotion = null }
    traySiblings.forEach(a => a.cancel()); traySiblings = []
    state.expanded = !state.expanded
    if (anchor) anchor.setAttribute('aria-expanded', state.expanded ? 'true' : 'false')
    if (!motionAllowed() || !anchor || !tray.animate) { tray.classList.toggle('expanded', state.expanded); return }
    // Compute both layouts synchronously, then keep the open layout during closing.
    tray.classList.add('expanded')
    const target = tray.getBoundingClientRect(), source = anchor.getBoundingClientRect()
    tray.classList.remove('expanded')
    const collapsed = siblings.map(n => n.getBoundingClientRect())
    tray.classList.add('expanded')
    const expanded = siblings.map(n => n.getBoundingClientRect())
    if (!target.width || !target.height || !source.width || !source.height) { tray.classList.toggle('expanded', state.expanded); return }
    const dx = source.left + source.width / 2 - (target.left + target.width / 2)
    const dy = source.top + source.height / 2 - (target.top + target.height / 2)
    const sx = Math.min(1, source.width / target.width), sy = Math.min(1, source.height / target.height)
    const small = { transform: `translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})`, opacity: .35, borderRadius: '28px' }
    const large = { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, borderRadius: getComputedStyle(tray).borderRadius }
    const opts = {duration: state.expanded ? 300 : 210, easing:'cubic-bezier(.2,.8,.2,1)', fill:'both'}
    siblings.forEach((n, i) => {
      const from = before[i].top - expanded[i].top
      const to = state.expanded ? 0 : collapsed[i].top - expanded[i].top
      if (Math.abs(from - to) > .5) traySiblings.push(n.animate([{transform:`translate3d(0,${from}px,0)`},{transform:`translate3d(0,${to}px,0)`}], opts))
    })
    trayMotion = tray.animate(state.expanded ? [small, large] : [large, small], opts)
    trayMotion.onfinish = () => {
      if (generation !== trayGeneration) return
      if (!state.expanded) tray.classList.remove('expanded')
      trayMotion.cancel(); trayMotion = null
      traySiblings.forEach(a => a.cancel()); traySiblings = []
    }
  }

  function showHideMenu (x, y, u) {
    if (typeof W.showMenu === 'function') {
      W.showMenu(x, y, [
        {
          icon: 'lock',
          label: tr('پنهان کردن استوری‌های این مخاطب', 'Hide stories from this user'),
          fn: async () => {
            try {
              await W.api('stories/hide', { userId: u.id, hide: true })
              W.toast(tr('استوری‌های مخاطب پنهان شد', 'Stories hidden'))
              loadStories()
            } catch (e) { W.toast(e.message) }
          }
        }
      ])
    }
  }

  function openPublisher (anchor) {
    const ov = D.createElement('div')
    ov.className = 'story-pub-overlay'

    ov.innerHTML = `
      <div class="story-pub-card">
        <div class="story-pub-head">
          <button type="button" class="sp-btn-close">✕</button>
          <div class="sp-title">${tr('استوری تازه', 'New Story')}</div>
          <button type="button" class="sp-btn-next">${tr('ارسال >', 'NEXT >')}</button>
        </div>
        <div class="story-pub-preview">
          <input type="file" accept="image/*,video/*" class="sp-file-input hidden">
          <div class="sp-placeholder">
            <span class="sp-ph-icon">📸</span>
            <span>${tr('انتخاب عکس یا ویدیو', 'Choose photo or video')}</span>
          </div>
          <img class="sp-img-preview hidden" />
          <video class="sp-vid-preview hidden" playsinline loop></video>
        </div>
        <div class="story-pub-bottom">
          <input type="text" class="sp-caption-input" placeholder="${tr('افزودن توضیح…', 'Add a caption…')}">
        </div>
      </div>
    `

    ov.__origin = originRect(anchor)
    D.body.appendChild(ov)
    morph(ov, ov.querySelector('.story-pub-card'), anchor, false)
    let publisherClosing = false
    let previewUrl = null
    const closePublisher = () => {
      if (publisherClosing) return
      publisherClosing = true
      try { const v = ov.querySelector('video'); if (v) v.pause() } catch (_) {}
      morph(ov, ov.querySelector('.story-pub-card'), anchor, true, () => { if (previewUrl) URL.revokeObjectURL(previewUrl); ov.remove() })
    }

    const fileInp = ov.querySelector('.sp-file-input')
    const ph = ov.querySelector('.sp-placeholder')
    const imgPrev = ov.querySelector('.sp-img-preview')
    const vidPrev = ov.querySelector('.sp-vid-preview')
    const capInp = ov.querySelector('.sp-caption-input')
    const btnNext = ov.querySelector('.sp-btn-next')
    const btnClose = ov.querySelector('.sp-btn-close')

    let selectedFile = null
    let selectedKind = 'image'

    btnClose.onclick = closePublisher
    ph.onclick = () => fileInp.click()

    fileInp.onchange = () => {
      const file = fileInp.files[0]
      if (!file) return
      selectedFile = file
      selectedKind = file.type.startsWith('video/') ? 'video' : 'image'
      ph.classList.add('hidden')
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      const url = previewUrl = URL.createObjectURL(file)
      if (selectedKind === 'video') {
        imgPrev.classList.add('hidden')
        vidPrev.src = url
        vidPrev.classList.remove('hidden')
        vidPrev.play().catch(() => {})
      } else {
        vidPrev.classList.add('hidden')
        imgPrev.src = url
        imgPrev.classList.remove('hidden')
      }
    }

    btnNext.onclick = async () => {
      if (!selectedFile) {
        W.toast(tr('لطفاً یک تصویر یا ویدیو انتخاب کنید', 'Please select a photo or video'))
        return
      }
      btnNext.disabled = true
      btnNext.textContent = tr('در حال ارسال…', 'Posting…')
      try {
        const up = await W.uploadFile(selectedFile)
        await W.api('stories', {
          media: {
            url: up.url,
            kind: selectedKind,
            size: selectedFile.size
          },
          caption: capInp.value.trim(),
          duration: selectedKind === 'video' ? 15 : 5
        })
        W.toast(tr('استوری منتشر شد', 'Story posted!'))
        closePublisher()
        loadStories()
      } catch (e) {
        W.toast(e.message)
        btnNext.disabled = false
        btnNext.textContent = tr('ارسال >', 'NEXT >')
      }
    }
  }

  function openViewer (groups, groupIdx, storyIdx, anchor) {
    if (!groups || !groups.length) return
    state.currentGroupIndex = groupIdx
    state.currentStoryIndex = storyIdx
    state.playbackSpeed = 1.0

    if (state.viewerEl) closeViewer(true)

    const ov = D.createElement('div')
    ov.className = 'story-viewer-overlay'
    ov.__origin = originRect(anchor)
    ov.__anchor = anchor || null
    state.viewerEl = ov
    D.body.appendChild(ov)

    renderStoryViewerContent(groups)
    morph(ov, ov.querySelector('.story-card'), anchor, false)

    const onKey = (e) => {
      if (e.key === 'Escape') closeViewer()
      else if (e.key === 'ArrowRight' || e.key === ' ') nextStory(groups)
      else if (e.key === 'ArrowLeft') prevStory(groups)
    }
    D.addEventListener('keydown', onKey)
    ov.__cleanup = () => D.removeEventListener('keydown', onKey)
  }

  function closeViewer (immediate) {
    cancelProgress()
    state.progressPaused = false
    const ov = state.viewerEl
    state.viewerEl = null
    if (!ov) return
    if (ov.__cleanup) ov.__cleanup()
    if (ov.__cardCleanup) ov.__cardCleanup()
    const vid = ov.querySelector('video')
    try { if (vid) vid.pause() } catch (_) {}
    const remove = () => {
      try { if (vid) vid.src = ''; ov.remove() } catch (_) {}
    }
    if (immediate) { if (ov.__morphAnimations) ov.__morphAnimations.forEach(a => a.cancel()); remove(); return }
    ov.style.pointerEvents = 'none'
    morph(ov, ov.querySelector('.story-card'), ov.__anchor, true, remove)
  }

  function renderStoryViewerContent (groups, transitionDir) {
    const ov = state.viewerEl
    if (!ov) return

    const group = groups[state.currentGroupIndex]
    if (!group || !group.stories || !group.stories.length) {
      closeViewer()
      return
    }

    const story = group.stories[state.currentStoryIndex]
    if (!story) {
      closeViewer()
      return
    }

    // Mark viewed
    if (!story.isViewed) {
      story.isViewed = true
      W.api('stories/view', { storyId: story.id }).catch(() => {})
    }

    const isMine = story.userId === (W.S && W.S.me && W.S.me.id)
    const isVideo = story.media && story.media.kind === 'video'
    const durationMs = (story.duration || (isVideo ? 15 : 5)) * 1000

    cancelProgress()
    if (ov.__cardCleanup) ov.__cardCleanup()
    ov.innerHTML = ''
    const card = D.createElement('div')
    card.className = 'story-card'
    if (transitionDir === 'left') card.classList.add('story-enter-left')
    else if (transitionDir === 'right') card.classList.add('story-enter-right')

    // 1. Progress Segments
    const segsWrap = D.createElement('div')
    segsWrap.className = 'story-segs-wrap'
    const segBars = []
    group.stories.forEach((_, sI) => {
      const seg = D.createElement('div')
      seg.className = 'story-seg'
      const bar = D.createElement('div')
      bar.className = 'story-seg-fill'
      bar.style.transform = sI < state.currentStoryIndex ? 'scaleX(1)' : 'scaleX(0)'
      if (sI === state.currentStoryIndex) bar.dataset.active = '1'
      seg.appendChild(bar)
      segsWrap.appendChild(seg)
      segBars.push(bar)
    })
    card.appendChild(segsWrap)

    // 2. Top Bar
    const topBar = D.createElement('div')
    topBar.className = 'story-top-bar'
    const authorWrap = D.createElement('div')
    authorWrap.className = 'story-author-wrap'
    const av = D.createElement('div')
    av.className = 'story-author-av'
    if (story.userAvatar) {
      const im = D.createElement('img')
      im.src = absUrl(story.userAvatar)
      av.appendChild(im)
    } else {
      av.textContent = (story.userName || 'U').trim().slice(0, 1).toUpperCase()
    }

    const nameBox = D.createElement('div')
    nameBox.className = 'story-name-box'
    const nameTxt = D.createElement('div')
    nameTxt.className = 'story-name-txt'
    nameTxt.textContent = story.userName || 'کاربر'

    // Story age (NOT last seen)
    const timeTxt = D.createElement('div')
    timeTxt.className = 'story-time-txt'
    timeTxt.textContent = storyTimeAgo(story.createdAt)
    nameBox.append(nameTxt, timeTxt)
    authorWrap.append(av, nameBox)

    const acts = D.createElement('div')
    acts.className = 'story-top-acts'

    if (isMine) {
      const addBtn = D.createElement('button')
      addBtn.className = 'story-icon-btn'
      addBtn.innerHTML = '+'
      addBtn.title = tr('افزودن استوری دیگر', 'Add another story')
      addBtn.onclick = (e) => {
        e.stopPropagation()
        closeViewer()
        openPublisher(addBtn)
      }
      acts.appendChild(addBtn)

      const delBtn = D.createElement('button')
      delBtn.className = 'story-icon-btn story-del-btn'
      delBtn.innerHTML = '🗑'
      delBtn.style.color = '#ff3b30'
      delBtn.title = tr('حذف استوری', 'Delete story')
      delBtn.onclick = (e) => {
        e.stopPropagation()
        deleteStoryWeb(story, groups)
      }
      acts.appendChild(delBtn)
    }

    if (isVideo) {
      const spdBtn = D.createElement('button')
      spdBtn.className = 'story-icon-btn story-spd-btn'
      spdBtn.textContent = state.playbackSpeed + 'x'
      spdBtn.onclick = (e) => {
        e.stopPropagation()
        cycleSpeed(card.querySelector('video'), spdBtn)
      }
      acts.appendChild(spdBtn)
    }

    const closeBtn = D.createElement('button')
    closeBtn.className = 'story-icon-btn'
    closeBtn.innerHTML = '✕'
    closeBtn.onclick = (e) => { e.stopPropagation(); closeViewer() }
    acts.appendChild(closeBtn)

    topBar.append(authorWrap, acts)
    card.appendChild(topBar)

    // 3. Media Surface
    const mediaWrap = D.createElement('div')
    mediaWrap.className = 'story-media-wrap'

    let mediaEl = null
    if (isVideo) {
      mediaEl = D.createElement('video')
      mediaEl.src = absUrl(story.media.url)
      mediaEl.playsInline = true
      mediaEl.autoplay = true
      mediaEl.playbackRate = state.playbackSpeed
      mediaEl.className = 'story-media'
    } else {
      mediaEl = D.createElement('img')
      mediaEl.src = absUrl(story.media && story.media.url)
      mediaEl.className = 'story-media'
    }
    mediaWrap.appendChild(mediaEl)
    card.appendChild(mediaWrap)

    // 4. Caption & Bottom controls
    if (story.caption) {
      const cap = D.createElement('div')
      cap.className = 'story-caption'
      cap.textContent = story.caption
      card.appendChild(cap)
    }

    const botBar = D.createElement('div')
    botBar.className = 'story-bot-bar'

    if (isMine) {
      // Author View: Show Viewers & Likes Count Button
      const viewBtn = D.createElement('button')
      viewBtn.className = 'story-views-pill'
      viewBtn.innerHTML = `👁 ${story.viewsCount || 0}   ❤️ ${story.likesCount || 0}`
      viewBtn.onclick = (e) => {
        e.stopPropagation()
        openViewersSheet(story)
      }
      botBar.appendChild(viewBtn)
    } else {
      // Peer View: Reply & Like Button
      const replyInp = D.createElement('input')
      replyInp.className = 'story-reply-inp'
      replyInp.placeholder = tr('پاسخ به استوری…', 'Reply to story…')
      replyInp.onclick = e => e.stopPropagation()

      const sendBtn = D.createElement('button')
      sendBtn.type = 'button'
      sendBtn.className = 'story-send-btn'
      sendBtn.innerHTML = '➤'
      sendBtn.style.display = 'none'

      const doSend = async () => {
        const text = replyInp.value.trim()
        if (!text) return
        replyInp.value = ''
        sendBtn.style.display = 'none'
        resumeProgress(mediaEl)
        try {
          const chatRes = await W.api('chats', { peerId: story.userId })
          if (chatRes && chatRes.id) {
            await W.api('messages', {
              chatId: chatRes.id,
              text: text,
              storyReply: {
                storyId: story.id,
                userId: story.userId,
                userName: story.userName || '',
                mediaUrl: (story.media && story.media.url) || '',
                mediaKind: (story.media && story.media.kind) || 'image',
                caption: story.caption || ''
              }
            })
            W.toast(tr('پاسخ ارسال شد', 'Reply sent'))
          }
        } catch (_) {}
      }

      replyInp.oninput = () => {
        sendBtn.style.display = replyInp.value.trim() ? 'flex' : 'none'
      }

      sendBtn.onclick = (e) => {
        e.stopPropagation()
        doSend()
      }

      // Handle iOS Safari Keyboard with visualViewport
      const handleVp = () => {
        if (!window.visualViewport) return
        const vp = window.visualViewport
        const offset = window.innerHeight - vp.height - vp.offsetTop
        botBar.style.transform = offset > 10 ? `translateY(-${offset}px)` : ''
      }

      replyInp.onfocus = () => {
        pauseProgress(mediaEl)
        if (window.visualViewport) {
          window.visualViewport.addEventListener('resize', handleVp)
          window.visualViewport.addEventListener('scroll', handleVp)
          handleVp()
        }
      }
      replyInp.onblur = () => {
        if (!replyInp.value.trim()) resumeProgress(mediaEl)
        if (window.visualViewport) {
          window.visualViewport.removeEventListener('resize', handleVp)
          window.visualViewport.removeEventListener('scroll', handleVp)
        }
        botBar.style.transform = ''
      }
      replyInp.onkeydown = async (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          doSend()
        }
      }

      const likeBtn = D.createElement('button')
      likeBtn.className = 'story-like-btn ' + (story.isLiked ? 'liked' : '')
      likeBtn.innerHTML = story.isLiked ? '❤️' : '🤍'
      likeBtn.onclick = async (e) => {
        e.stopPropagation()
        story.isLiked = !story.isLiked
        story.likesCount = (story.likesCount || 0) + (story.isLiked ? 1 : -1)
        likeBtn.classList.toggle('liked', story.isLiked)
        likeBtn.innerHTML = story.isLiked ? '❤️' : '🤍'
        if (story.isLiked && typeof W.burstReactionEffect === 'function') {
          W.burstReactionEffect(likeBtn, '❤️', false)
        }
        try {
          await W.api('stories/like', { storyId: story.id })
        } catch (_) {}
      }

      botBar.append(replyInp, sendBtn, likeBtn)
    }

    card.appendChild(botBar)
    ov.appendChild(card)

    attachViewerInteractions(card, groups, durationMs, segBars[state.currentStoryIndex], mediaEl)
    const activeBar = segBars[state.currentStoryIndex]
    let started = false
    const begin = () => {
      if (started || state.viewerEl !== ov || !card.isConnected) return
      started = true
      startProgress(durationMs, activeBar, () => nextStory(groups))
    }
    if (isVideo) mediaEl.onloadeddata = begin
    else { mediaEl.onload = begin; mediaEl.onerror = begin }
    const fallback = setTimeout(begin, isVideo ? 1000 : 1200)
    ov.__cardCleanup = () => {
      clearTimeout(fallback)
      if (card.__storyCleanup) card.__storyCleanup()
      if (mediaEl) { mediaEl.onload = null; mediaEl.onerror = null; mediaEl.onloadeddata = null }
      try { if (isVideo && mediaEl) mediaEl.pause() } catch (_) {}
    }
  }

  async function deleteStoryWeb (story, groups) {
    pauseProgress()
    const isEn = W.I18N && W.I18N.lang() === 'en'
    if (!confirm(isEn ? 'Are you sure you want to delete this story?' : 'آیا از حذف این استوری اطمینان دارید؟')) {
      resumeProgress()
      return
    }
    try {
      await W.api('stories?storyId=' + encodeURIComponent(story.id), undefined, 'DELETE')
      W.toast(isEn ? 'Story deleted' : 'استوری حذف شد')
      state.myStories = state.myStories.filter(s => s.id !== story.id)
      const curGroup = groups[state.currentGroupIndex]
      if (curGroup && curGroup.stories) {
        curGroup.stories = curGroup.stories.filter(s => s.id !== story.id)
        if (!curGroup.stories.length) {
          groups.splice(state.currentGroupIndex, 1)
          if (!groups.length) {
            closeViewer()
            loadStories()
            return
          }
          if (state.currentGroupIndex >= groups.length) state.currentGroupIndex = groups.length - 1
          state.currentStoryIndex = 0
        } else {
          if (state.currentStoryIndex >= curGroup.stories.length) state.currentStoryIndex = curGroup.stories.length - 1
        }
        renderStoryViewerContent(groups)
      } else {
        closeViewer()
      }
      loadStories()
    } catch (e) {
      W.toast(e.message)
      resumeProgress()
    }
  }

  async function openViewersSheet (story) {
    pauseProgress()
    let viewers = []
    try {
      const res = await W.api('stories/viewers?storyId=' + encodeURIComponent(story.id))
      viewers = res.viewers || []
    } catch (_) {}

    const sheet = D.createElement('div')
    sheet.className = 'story-viewers-sheet'

    sheet.innerHTML = `
      <div class="sv-sheet-grab"></div>
      <div class="sv-sheet-head">
        <span>${tr('بازدیدکنندگان', 'Viewers')} (${viewers.length})</span>
        <button type="button" class="sv-sheet-close">✕</button>
      </div>
      <div class="sv-sheet-list">
        ${!viewers.length ? `<div class="sv-sheet-empty">${tr('هنوز کسی استوری را ندیده است', 'No views yet')}</div>` : ''}
      </div>
      <div class="sv-sheet-foot">
        <button type="button" class="sv-sheet-del-btn">${tr('🗑 حذف استوری', '🗑 Delete Story')}</button>
      </div>
    `

    const listEl = sheet.querySelector('.sv-sheet-list')
    viewers.forEach(v => {
      const u = v.user || {}
      const row = D.createElement('div')
      row.className = 'sv-viewer-row'
      row.innerHTML = `
        <div class="sv-viewer-av">${u.avatar ? `<img src="${absUrl(u.avatar)}">` : (u.name || 'U').slice(0, 1)}</div>
        <div class="sv-viewer-name">${u.name || 'کاربر'}</div>
        ${v.liked ? '<span class="sv-viewer-like">❤️</span>' : ''}
      `
      listEl.appendChild(row)
    })

    sheet.querySelector('.sv-sheet-del-btn').onclick = (e) => {
      e.stopPropagation()
      sheet.remove()
      deleteStoryWeb(story, [ { user: W.S.me, stories: state.myStories } ])
    }

    const ov = state.viewerEl
    if (ov) ov.appendChild(sheet)

    sheet.querySelector('.sv-sheet-close').onclick = (e) => {
      e.stopPropagation()
      sheet.remove()
      resumeProgress()
    }
  }

  function cycleSpeed (videoEl, btn) {
    const speeds = [1.0, 1.5, 2.0, 0.5]
    let idx = speeds.indexOf(state.playbackSpeed)
    idx = (idx + 1) % speeds.length
    if (!state.progressPaused && state.progressStartTime) {
      state.progressElapsed += (Date.now() - state.progressStartTime) * state.playbackSpeed
      state.progressStartTime = Date.now()
    }
    state.playbackSpeed = speeds[idx]
    if (videoEl) videoEl.playbackRate = state.playbackSpeed
    btn.textContent = state.playbackSpeed + 'x'
  }

  function cancelProgress () {
    if (state.progressTimer != null) {
      if (W.cancelAnimationFrame) W.cancelAnimationFrame(state.progressTimer)
      else clearTimeout(state.progressTimer)
      state.progressTimer = null
    }
  }
  function scheduleProgress (step) {
    state.progressTimer = W.requestAnimationFrame ? W.requestAnimationFrame(step) : setTimeout(step, 40)
  }
  function startProgress (duration, barEl, onComplete) {
    cancelProgress()
    state.currentDuration = duration
    state.progressStartTime = Date.now()
    state.progressElapsed = 0
    state.progressPaused = false

    const step = () => {
      if (state.progressPaused) return
      const now = Date.now()
      const total = state.progressElapsed + (now - state.progressStartTime) * state.playbackSpeed
      const pct = Math.min(100, (total / duration) * 100)
      if (barEl) barEl.style.transform = 'scaleX(' + (pct / 100) + ')'
      if (total >= duration) {
        state.progressTimer = null
        if (barEl) barEl.style.transform = 'scaleX(1)'
        onComplete()
      } else {
        scheduleProgress(step)
      }
    }
    step()
  }

  function pauseProgress (videoEl) {
    if (state.progressPaused) return
    state.progressPaused = true
    cancelProgress()
    state.progressElapsed += (Date.now() - state.progressStartTime) * state.playbackSpeed
    if (videoEl && videoEl.pause) videoEl.pause()
    if (state.viewerEl) state.viewerEl.classList.add('holding')
  }

  function resumeProgress (videoEl) {
    if (!state.progressPaused) return
    state.progressPaused = false
    state.progressStartTime = Date.now()
    if (videoEl && videoEl.play) videoEl.play().catch(() => {})
    if (state.viewerEl) state.viewerEl.classList.remove('holding')

    const barEl = state.viewerEl?.querySelector('.story-seg-fill[data-active="1"]')
    const step = () => {
      if (state.progressPaused) return
      const now = Date.now()
      const total = state.progressElapsed + (now - state.progressStartTime) * state.playbackSpeed
      const pct = Math.min(100, (total / state.currentDuration) * 100)
      if (barEl) barEl.style.transform = 'scaleX(' + (pct / 100) + ')'
      if (total >= state.currentDuration) {
        state.progressTimer = null
        if (barEl) barEl.style.transform = 'scaleX(1)'
        nextStory(window.__storyGroups)
      } else {
        scheduleProgress(step)
      }
    }
    step()
  }

  function nextStory (groups) {
    const group = groups[state.currentGroupIndex]
    if (state.currentStoryIndex < (group.stories.length - 1)) {
      state.currentStoryIndex++
      renderStoryViewerContent(groups, 'right')
    } else if (state.currentGroupIndex < (groups.length - 1)) {
      state.currentGroupIndex++
      state.currentStoryIndex = 0
      renderStoryViewerContent(groups, 'right')
    } else {
      closeViewer()
    }
  }

  function prevStory (groups) {
    if (state.currentStoryIndex > 0) {
      state.currentStoryIndex--
      renderStoryViewerContent(groups, 'left')
    } else if (state.currentGroupIndex > 0) {
      state.currentGroupIndex--
      const prevGroup = groups[state.currentGroupIndex]
      state.currentStoryIndex = Math.max(0, prevGroup.stories.length - 1)
      renderStoryViewerContent(groups, 'left')
    }
  }

  function attachViewerInteractions (card, groups, durationMs, barEl, mediaEl) {
    window.__storyGroups = groups
    let startX = 0
    let startY = 0
    let curX = 0
    let curY = 0
    let isDragging = false
    let holdTimer = null
    let isHolding = false

    const down = (x, y) => {
      startX = x
      startY = y
      curX = x
      curY = y
      isDragging = true
      isHolding = false
      holdTimer = setTimeout(() => {
        if (!isDragging) return
        isHolding = true
        pauseProgress(mediaEl)
      }, 220)
    }

    const move = (x, y) => {
      if (!isDragging) return
      curX = x
      curY = y
      const dx = curX - startX
      const dy = curY - startY
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        clearTimeout(holdTimer)
      }
      if (dy > 0 && !isHolding) {
        const scale = Math.max(0.65, 1 - (dy / 800) * 0.35)
        card.style.transform = `translateY(${dy * 0.75}px) scale(${scale})`
      }
    }

    const up = () => {
      if (!isDragging) return
      isDragging = false
      clearTimeout(holdTimer)

      if (isHolding) {
        isHolding = false
        resumeProgress(mediaEl)
        return
      }

      const dx = curX - startX
      const dy = curY - startY

      // Swipe Down to dismiss (Instagram style)
      if (dy > 65) {
        closeViewer()
        return
      } else if (dy > 0) {
        card.style.transition = 'transform 0.22s cubic-bezier(0.2, 0.9, 0.3, 1)'
        card.style.transform = ''
        setTimeout(() => { card.style.transition = '' }, 220)
      }

      // Horizontal swipe
      if (dx < -60) {
        nextStory(groups)
        return
      }
      if (dx > 60) {
        prevStory(groups)
        return
      }

      // Tap navigation (Left 35% prev, Right 65% next)
      if (Math.abs(dx) < 18 && Math.abs(dy) < 18) {
        const rect = card.getBoundingClientRect()
        const relX = curX - rect.left
        if (relX < rect.width * 0.35) {
          prevStory(groups)
        } else {
          nextStory(groups)
        }
      }
    }

    card.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); return false }
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); return false })

    card.onmousedown = (e) => {
      if (e.target.closest('.story-bot-bar') || e.target.closest('.story-top-bar') || e.target.closest('.story-viewers-sheet')) return
      down(e.clientX, e.clientY)
    }
    const onMouseMove = (e) => { if (isDragging) move(e.clientX, e.clientY) }
    const onMouseUp = () => { if (isDragging) up() }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    card.__storyCleanup = () => {
      clearTimeout(holdTimer); isDragging = false
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }

    let pinchStartDist = 0
    let pinchScale = 1
    let isPinching = false

    card.addEventListener('touchstart', (e) => {
      if (e.target.closest('.story-bot-bar') || e.target.closest('.story-top-bar') || e.target.closest('.story-viewers-sheet')) return
      if (e.touches.length >= 2) {
        isPinching = true
        isDragging = false
        clearTimeout(holdTimer)
        pauseProgress(mediaEl)
        pinchStartDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
        return
      }
      const t = e.touches[0]
      if (t) down(t.clientX, t.clientY)
    }, { passive: true })

    card.addEventListener('touchmove', (e) => {
      if (e.touches.length >= 2 && isPinching) {
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
        if (pinchStartDist > 0) {
          pinchScale = Math.min(3.5, Math.max(1, dist / pinchStartDist))
          if (mediaEl) mediaEl.style.transform = `scale(${pinchScale})`
        }
        return
      }
      if (isPinching) return
      const t = e.touches[0]
      if (t) move(t.clientX, t.clientY)
      if (isDragging) clearTimeout(holdTimer)
    }, { passive: true })

    card.addEventListener('touchend', (e) => {
      if (isPinching) {
        if (e.touches.length < 2) {
          isPinching = false
          if (mediaEl) {
            mediaEl.style.transition = 'transform 0.2s ease'
            mediaEl.style.transform = 'scale(1)'
            setTimeout(() => { if (mediaEl) mediaEl.style.transition = '' }, 200)
          }
          pinchScale = 1
          resumeProgress(mediaEl)
        }
        return
      }
      if (e.target.closest('.story-bot-bar') || e.target.closest('.story-top-bar') || e.target.closest('.story-viewers-sheet')) return
      up()
    })
    card.addEventListener('touchcancel', () => {
      if (isPinching) {
        isPinching = false
        if (mediaEl) mediaEl.style.transform = 'scale(1)'
        resumeProgress(mediaEl)
      }
      clearTimeout(holdTimer)
      isDragging = false
      if (isHolding) { isHolding = false; resumeProgress(mediaEl) }
    })
  }

  // Export module
  W.Stories = {
    load: loadStories,
    render: renderStoriesUI,
    openViewer: openViewer,
    openPublisher: openPublisher,
    toggleExpand: toggleExpand
  }

  function setupScrollListener () {
    const chatList = D.getElementById('chat-list')
    if (chatList && !chatList.__storiesInit) {
      chatList.__storiesInit = true
      chatList.addEventListener('scroll', () => {
        if (chatList.scrollTop > 8 && state.expanded) {
          state.expanded = false
          const tray = D.getElementById('stories-tray')
          if (tray) tray.classList.remove('expanded')
        }
      }, { passive: true })
    }
  }

  try {
    const cached = localStorage.getItem('cached_stories')
    if (cached) {
      const c = JSON.parse(cached)
      state.myStories = c.myStories || []
      state.userStories = c.userStories || []
      renderStoriesUI()
    }
  } catch (_) {}

  // Run immediately if DOM is ready
  if (D.readyState === 'complete' || D.readyState === 'interactive') {
    setTimeout(() => {
      loadStories()
      setupScrollListener()
    }, 100)
  }
  D.addEventListener('DOMContentLoaded', () => {
    loadStories()
    setupScrollListener()
  })
  window.addEventListener('load', () => {
    loadStories()
    setupScrollListener()
  })
  window.addEventListener('mrx-app-ready', () => {
    loadStories()
    setupScrollListener()
  })
  setInterval(loadStories, 60000)
})(window, document)
