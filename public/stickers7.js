/*
 * ============================================================
 * ============================================================
 */
(function () {
  'use strict'
  const D = document
  const STK = { packs: [], recent: [], loaded: false, loading: null }

  const ic = (n, s) => (typeof icon === 'function' ? icon(n, s || 20) : '')
  const say = m => { if (typeof toast === 'function') toast(m) }
  const src = u => (typeof abs === 'function' ? abs(u) : u)

  /* v14.0.88: «ساخت برچسب از عکس» — the smart cut-out lives in stickercut.js (lazy) */
  const T = (fa, en) => { try { return window.I18N && I18N.lang && I18N.lang() === 'en' ? en : fa } catch (e) { return fa } }
  const canMake = () => !!(window.V88 && typeof V88.pickStickerPhoto === 'function')
  const makeSticker = opts => { if (canMake()) V88.pickStickerPhoto(opts || {}); else say(T('این بخش آماده نیست', 'Not available')) }
  function makeRow (opts) {
    const b = el('button', 'stk-make-row')
    b.type = 'button'
    const i = el('span', 'smr-ic'); i.innerHTML = ic('scissors', 20)
    const t = el('span', 'smr-tx')
    t.append(el('div', 'smr-t', T('ساخت برچسب از عکس', 'Make a sticker from a photo')),
      el('div', 'smr-s', T('سوژه با برش هوشمند روی همین دستگاه جدا می‌شود', 'The subject is cut out on this device')))
    b.append(i, t)
    b.onclick = e => { e.stopPropagation(); closeModal(); makeSticker(opts) }
    return b
  }

  const editable = pk => (pk && pk.canEdit !== undefined ? !!pk.canEdit : !!(pk && pk.mine))
  const asAdmin = pk => editable(pk) && !(pk && pk.mine)

  function el (tag, cls, txt) {
    const e = D.createElement(tag)
    if (cls) e.className = cls
    if (txt != null) e.textContent = txt
    return e
  }

  async function load (force) {
    if (STK.loaded && !force) return STK
    if (STK.loading) return STK.loading
    STK.loading = (async () => {
      try {
        const d = await api('stickers')
        STK.packs = d.packs || []
        STK.recent = d.recent || []
        STK.loaded = true
      } catch (e) { STK.packs = []; STK.recent = [] }
      STK.loading = null
      return STK
    })()
    return STK.loading
  }

  async function loadAll () {
    try {
      const d = await api('stickers?all=1')
      return d.packs || []
    } catch (e) { say(e.message); return [] }
  }

  /* ---------- Sending ---------- */
  async function send (item, packId) {
    if (!S.active) { say('ابتدا یک گفتگو را باز کنید'); return }
    try {
      await sendMessage({
        text: '',
        media: { url: item.url, kind: 'sticker', name: item.emoji || 'برچسب', size: 0, emoji: item.emoji || '', packId: packId || item.packId || '' },
      })
      STK.recent = [{ url: item.url, emoji: item.emoji || '', packId: packId || item.packId || '' }]
        .concat(STK.recent.filter(s => s.url !== item.url)).slice(0, 40)
      api('stickers/recent', { sticker: { url: item.url, emoji: item.emoji || '', packId: packId || '' } }).catch(() => {})
    } catch (e) { say(e.message) }
  }

  function tabs () {
    const out = [['stk:recent', 'برچسب‌های اخیر', 'bookmark']]
    for (const pk of STK.packs) out.push(['stk:' + pk.id, pk.title, 'bookmark', pk.icon || null])
    out.push(['stk:manage', 'مدیریت برچسب‌ها', 'gear'])
    return out
  }

  function renderGrid (grid, tab) {
    grid.innerHTML = ''
    grid.classList.add('stickers')
    if (tab === 'stk:manage') {
      const box = el('div', 'ep-empty')
      const b = el('button', 'btn small', 'بازکردن مدیریت برچسب‌ها')
      b.type = 'button'
      b.onclick = e => { e.stopPropagation(); manager() }
      box.textContent = 'بسته بسازید، برچسب بیفزایید یا بسته‌های دیگران را نصب کنید.'
      box.appendChild(D.createElement('br'))
      box.appendChild(b)
      if (canMake()) {
        const mk = el('button', 'btn small', T('ساخت برچسب از عکس', 'Make a sticker from a photo'))
        mk.type = 'button'
        mk.style.marginInlineStart = '6px'
        mk.onclick = e => { e.stopPropagation(); const p = $('emoji-panel'); if (p) p.classList.add('hidden'); makeSticker() }
        box.appendChild(mk)
      }
      grid.appendChild(box)
      return
    }
    let list = []
    let packId = ''
    if (tab === 'stk:recent') {
      list = STK.recent
    } else {
      packId = tab.slice(4)
      const pk = STK.packs.find(x => x.id === packId)
      list = pk ? pk.items : []
    }
    const frag = D.createDocumentFragment()
    if (tab === 'stk:recent' && canMake()) {
      const mk = el('button', 'stk-item stk-make')
      mk.type = 'button'
      mk.title = T('ساخت برچسب از عکس', 'Make a sticker from a photo')
      mk.innerHTML = ic('scissors', 24) + '<span>' + T('ساخت برچسب', 'New sticker') + '</span>'
      mk.onclick = e => { e.stopPropagation(); const p = $('emoji-panel'); if (p) p.classList.add('hidden'); makeSticker() }
      frag.appendChild(mk)
    }
    if (!list.length) {
      const e0 = el('div', 'ep-empty', tab === 'stk:recent' ? 'هنوز برچسبی نفرستاده‌اید' : 'این بسته خالی است')
      grid.appendChild(frag)
      grid.appendChild(e0)
      return
    }
    for (const it of list) {
      const b = el('button', 'stk-item')
      b.type = 'button'
      b.title = it.emoji || ''
      const img = D.createElement('img')
      img.src = src(it.url); img.alt = it.emoji || 'برچسب'; img.loading = 'lazy'
      b.appendChild(img)
      b.onclick = e => {
        e.stopPropagation()
        send(it, packId)
        const p = $('emoji-panel')
        if (p) p.classList.add('hidden')
      }
      frag.appendChild(b)
    }
    grid.appendChild(frag)
  }

  function manager () {
    closeModal()
    showModal(m => {
      const h = el('h3', null, 'برچسب‌ها')
      const tabsRow = el('div', 'stk-tabs')
      const bodyBox = el('div', 'stk-body')
      const mk = (label, fn) => {
        const b = el('button', 'stk-tab', label); b.type = 'button'
        b.onclick = () => {
          tabsRow.querySelectorAll('.stk-tab').forEach(x => x.classList.remove('on'))
          b.classList.add('on')
          bodyBox.innerHTML = ''
          fn(bodyBox)
        }
        return b
      }
      const t1 = mk('بسته‌های من', myPacksView)
      const t2 = mk('کاوش و نصب', browseView)
      const t3 = mk('ساخت بسته', createView)
      tabsRow.append(t1, t2, t3)
      m.append(h, tabsRow, bodyBox)
      t1.click()
    }, 'stk-modal')
  }

  function packRow (pk, box, opts) {
    const row = el('div', 'stk-row')
    const th = el('div', 'stk-thumb')
    if (pk.icon) {
      const im = D.createElement('img'); im.src = src(pk.icon); im.alt = ''
      th.appendChild(im)
    } else th.innerHTML = ic('bookmark', 20)
    const info = el('div', 'stk-info')
    info.appendChild(el('div', 'stk-title', pk.title))
    const subTxt = (typeof faNum === 'function' ? faNum(pk.count) : pk.count) + ' برچسب · @' + pk.slug +
      (pk.mine ? ' · ساختهٔ شما' : ' · ' + pk.authorName) + (asAdmin(pk) ? ' · سوپرادمین' : '')
    info.appendChild(el('div', 'stk-sub', subTxt))
    const acts = el('div', 'stk-acts')
    for (const a of (opts.actions || [])) {
      const b = el('button', 'icon-btn' + (a.danger ? ' danger' : ''))
      b.type = 'button'; b.title = a.label; b.innerHTML = ic(a.icon, 18)
      b.onclick = () => a.fn(pk, box)
      acts.appendChild(b)
    }
    row.append(th, info, acts)
    if (opts.onClick) { info.style.cursor = 'pointer'; info.onclick = () => opts.onClick(pk) }
    return row
  }

  async function myPacksView (box) {
    box.innerHTML = ''
    box.appendChild(el('div', 'stk-loading', 'در حال بارگذاری…'))
    await load(true)
    box.innerHTML = ''
    if (canMake()) box.appendChild(makeRow())
    if (!STK.packs.length) {
      box.appendChild(el('div', 'stk-empty', 'هنوز بسته‌ای ندارید. از زبانهٔ «ساخت بسته» شروع کنید.'))
      return
    }
    for (const pk of STK.packs) {
      const actions = [{ icon: 'eye', label: 'بازکردن', fn: p2 => packEditor(p2) }]
      const killPack = p2 => confirmModal(
        asAdmin(p2)
          ? 'بستهٔ «' + p2.title + '» ساختهٔ ' + (p2.authorName || 'کاربر دیگری') + ' است و برای همه حذف می‌شود. مطمئنید؟'
          : 'بستهٔ «' + p2.title + '» حذف شود؟',
        'حذف',
        async () => {
          try { await api('stickers/delete', { packId: p2.id }); say('حذف شد'); await load(true); manager() } catch (e) { say(e.message) }
        }
      )
      if (editable(pk)) {
        actions.push({ icon: 'trash', label: 'حذف بسته', danger: true, fn: killPack })
      } else {
        actions.push({ icon: 'trash', label: 'حذف از فهرست من', fn: async p2 => {
          try { await api('stickers/install', { packId: p2.id, install: false }); await load(true); myPacksView(box); say('حذف شد') } catch (e) { say(e.message) }
        } })
      }
      box.appendChild(packRow(pk, box, { actions, onClick: p2 => packEditor(p2) }))
    }
  }

  async function browseView (box) {
    box.innerHTML = ''
    const searchWrap = el('div', 'stk-search')
    const si = el('span', 'ep-sic'); si.innerHTML = ic('search', 15)
    const inp = D.createElement('input'); inp.type = 'text'; inp.placeholder = 'جستجوی نام بسته یا @شناسه'
    searchWrap.append(si, inp)
    const list = el('div', 'stk-list')
    box.append(searchWrap, list)
    const all = await loadAll()
    const draw = () => {
      const q = inp.value.trim().replace(/^@/, '').toLowerCase()
      list.innerHTML = ''
      const found = all.filter(pk => !q || pk.title.toLowerCase().includes(q) || pk.slug.toLowerCase().includes(q))
      if (!found.length) { list.appendChild(el('div', 'stk-empty', 'بسته‌ای پیدا نشد')); return }
      for (const pk of found) {
        const installed = STK.packs.some(x => x.id === pk.id)
        const actions = [{
          icon: installed ? 'check' : 'download',
          label: installed ? 'نصب‌شده' : 'نصب بسته',
          fn: async p2 => {
            try {
              await api('stickers/install', { packId: p2.id, install: !installed })
              await load(true)
              say(installed ? 'حذف شد' : 'نصب شد')
              draw()
            } catch (e) { say(e.message) }
          },
        }]
        if (asAdmin(pk)) {
          actions.push({
            icon: 'trash', label: 'حذف بسته (سوپرادمین)', danger: true,
            fn: p2 => confirmModal(
              'بستهٔ «' + p2.title + '» ساختهٔ ' + (p2.authorName || 'کاربر دیگری') + ' است و برای همه حذف می‌شود. مطمئنید؟',
              'حذف',
              async () => {
                try { await api('stickers/delete', { packId: p2.id }); say('حذف شد'); await load(true); manager() } catch (e) { say(e.message) }
              }
            )
          })
        }
        list.appendChild(packRow(pk, list, { onClick: p2 => packEditor(p2), actions }))
      }
    }
    inp.oninput = draw
    draw()
  }

  function createView (box) {
    box.innerHTML = ''
    const f1 = el('div', 'set-field'); f1.appendChild(el('label', null, 'نام بسته'))
    const t = D.createElement('input'); t.maxLength = 48; t.placeholder = 'مثلاً برچسب‌های تیم ما'
    f1.appendChild(t)
    const f2 = el('div', 'set-field'); f2.appendChild(el('label', null, 'شناسهٔ بسته (انگلیسی)'))
    const sl = D.createElement('input'); sl.maxLength = 32; sl.placeholder = 'team_pack'
    f2.appendChild(sl)
    const pubWrap = el('label', 'stk-check')
    const pub = D.createElement('input'); pub.type = 'checkbox'; pub.checked = true
    pubWrap.append(pub, el('span', null, 'همهٔ کاربران این سرور بتوانند نصب کنند'))
    const btn = el('button', 'btn', 'ساخت بسته'); btn.type = 'button'
    const hint = el('div', 'set-hint', 'پس از ساخت، تصویرها را افزوده و برای هرکدام یک ایموجی تعیین کنید. پیشنهاد: PNG یا WebP با پس‌زمینهٔ شفاف و اندازهٔ ۵۱۲ پیکسل.')
    btn.onclick = async () => {
      if (!t.value.trim()) { say('نام بسته را بنویسید'); return }
      btn.disabled = true
      try {
        const d = await api('stickers/pack', { title: t.value.trim(), slug: sl.value.trim(), public: pub.checked })
        await load(true)
        say('بسته ساخته شد')
        packEditor(d.pack)
      } catch (e) { say(e.message); btn.disabled = false }
    }
    box.append(f1, f2, pubWrap, btn, hint)
  }

  function packEditor (pack) {
    closeModal()
    showModal(m => {
      let pk = pack
      const h = el('h3', null, pk.title)
      const sub = el('div', 'stk-sub', '@' + pk.slug + ' · ' + (pk.mine ? 'ساختهٔ شما' : pk.authorName) +
        (asAdmin(pk) ? ' · سوپرادمین' : ''))
      const grid = el('div', 'stk-edit-grid')
      const acts = el('div', 'row-actions')

      const draw = () => {
        grid.innerHTML = ''
        if (!pk.items.length) grid.appendChild(el('div', 'stk-empty', 'هنوز برچسبی ندارد'))
        for (const it of pk.items) {
          const cell = el('div', 'stk-cell')
          const img = D.createElement('img'); img.src = src(it.url); img.alt = it.emoji || ''
          cell.appendChild(img)
          if (it.emoji) cell.appendChild(el('span', 'stk-cell-emoji', it.emoji))
          cell.onclick = () => { send(it, pk.id); closeModal() }
          if (editable(pk)) {
            const del = el('button', 'stk-cell-del'); del.type = 'button'; del.innerHTML = ic('close', 12); del.title = 'حذف'
            del.onclick = async e => {
              e.stopPropagation()
              try { const d = await api('stickers/remove', { packId: pk.id, itemId: it.id }); pk = d.pack; await load(true); draw() } catch (e2) { say(e2.message) }
            }
            cell.appendChild(del)
          }
          grid.appendChild(cell)
        }
      }

      if (editable(pk)) {
        const file = D.createElement('input')
        file.type = 'file'; file.accept = 'image/*'; file.multiple = true; file.style.display = 'none'
        file.onchange = async () => {
          const files = [...file.files]
          file.value = ''
          if (!files.length) return
          for (const f of files) {
            try {
              say('در حال آماده‌سازی برچسب…')
              const blob = await toSticker(f)
              const up = await uploadFile(blob, 'sticker.png')
              const emo = await askEmoji()
              const d = await api('stickers/add', { packId: pk.id, url: up.url, emoji: emo })
              pk = d.pack
              await load(true)
              draw()
            } catch (e) { say(e.message || 'افزودن برچسب ناموفق بود') }
          }
        }
        const add = el('button', 'btn', 'افزودن برچسب از تصویر'); add.type = 'button'
        add.onclick = () => file.click()
        acts.append(file, add)
        if (canMake()) {
          const cut = el('button', 'btn', T('برش هوشمند از عکس', 'Smart cut from photo')); cut.type = 'button'
          cut.onclick = () => {
            const id = pk.id
            closeModal()
            makeSticker({
              packId: id,
              packTitle: pk.title,
              onAdded: async () => { await load(true); const p2 = STK.packs.find(x => x.id === id); if (p2) packEditor(p2) }
            })
          }
          acts.appendChild(cut)
        }
        const kill = el('button', 'btn danger', 'حذف بسته'); kill.type = 'button'
        kill.onclick = () => confirmModal(
          asAdmin(pk)
            ? 'بستهٔ «' + pk.title + '» ساختهٔ ' + (pk.authorName || 'کاربر دیگری') + ' است و برای همه حذف می‌شود. مطمئنید؟'
            : 'بستهٔ «' + pk.title + '» حذف شود؟',
          'حذف',
          async () => {
            try { await api('stickers/delete', { packId: pk.id }); say('حذف شد'); await load(true); manager() } catch (e) { say(e.message) }
          }
        )
        acts.appendChild(kill)
      } else {
        const installed = STK.packs.some(x => x.id === pk.id)
        const b = el('button', 'btn', installed ? 'حذف از فهرست من' : 'نصب بسته'); b.type = 'button'
        b.onclick = async () => {
          try { await api('stickers/install', { packId: pk.id, install: !installed }); await load(true); say('انجام شد'); closeModal() } catch (e) { say(e.message) }
        }
        acts.appendChild(b)
      }
      const back = el('button', null, 'بازگشت'); back.type = 'button'; back.onclick = () => manager()
      acts.appendChild(back)

      m.append(h, sub, grid, acts)
      draw()
    }, 'stk-modal')
  }

  function askEmoji () {
    return new Promise(resolve => {
      const cats = window.EMOJI_CATS || []
      const quick = (cats[0] && cats[0].list ? cats[0].list.slice(0, 64) : ['⭐'])
      showModal(m => {
        m.appendChild(el('h3', null, 'ایموجی مرتبط با این برچسب'))
        const g = el('div', 'ep-grid')
        g.style.maxHeight = '220px'
        for (const ch of quick) {
          const b = el('button', 'ep-item', ch); b.type = 'button'
          b.onclick = () => { closeModal(); resolve(ch) }
          g.appendChild(b)
        }
        const skip = el('button', null, 'بدون ایموجی'); skip.type = 'button'
        skip.onclick = () => { closeModal(); resolve('⭐') }
        const acts = el('div', 'row-actions'); acts.appendChild(skip)
        m.append(g, acts)
      }, 'stk-modal')
    })
  }

  function toSticker (file) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      const u = URL.createObjectURL(file)
      img.onload = () => {
        try {
          const size = 512
          const cv = D.createElement('canvas'); cv.width = size; cv.height = size
          const cx = cv.getContext('2d')
          const r = Math.min(size / img.width, size / img.height)
          const w = Math.round(img.width * r); const hgt = Math.round(img.height * r)
          cx.imageSmoothingQuality = 'high'
          cx.drawImage(img, (size - w) / 2, (size - hgt) / 2, w, hgt)
          URL.revokeObjectURL(u)
          cv.toBlob(b => { b ? resolve(b) : reject(new Error('تبدیل تصویر ناموفق بود')) }, 'image/png')
        } catch (e) { reject(e) }
      }
      img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('خواندن تصویر ناموفق بود')) }
      img.src = u
    })
  }

  window.STICKERS7 = { load, tabs, renderGrid, manager, send, state: STK, packEditor }
})()
