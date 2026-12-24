/*
 * ============================================================
 *
 * ============================================================
 */
(function () {
  'use strict'

  const D = document
  const W = window
  const LS = W.localStorage
  const $ = (id) => D.getElementById(id)
  const icon = (n, s) => (typeof W.icon === 'function' ? W.icon(n, s || 20) : '')
  const toast = (t) => { if (typeof W.toast === 'function') W.toast(t) }
  const modal = (t, b, o) => (W.TG11 && W.TG11.modal ? W.TG11.modal(t, b, o) : null)

  /*
   * ============================================================
   * ============================================================
   */

  /* 1f1e6-1f1e8.png · 1f469_200d_1f4bb.png */
  function keyFromName (name) {
    let s = String(name || '').split('/').pop().split('\\').pop()
    s = s.replace(/\.[a-z0-9]+$/i, '')
    s = s.replace(/^(emoji|apple|ios)[-_]?/i, '')
    const parts = s.split(/[-_\s.]+/).filter(Boolean)
    const cps = []
    for (const p of parts) {
      const m = /^u?\+?([0-9a-f]{2,6})$/i.exec(p)
      if (!m) return null
      const cp = parseInt(m[1], 16)
      if (!isFinite(cp) || cp <= 0 || cp > 0x10ffff) return null
      if (cp === 0xfe0f || cp === 0xfe0e) continue
      cps.push(cp)
    }
    if (!cps.length) return null
    try { return String.fromCodePoint.apply(String, cps) } catch (e) { return null }
  }

  async function uploadPack (files, onProgress) {
    const jobs = []
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      if (!/^image\//.test(f.type || '') && !/\.(png|webp|gif|jpg|jpeg|svg)$/i.test(f.name || '')) continue
      if (f.size > 400 * 1024) continue
      const key = keyFromName(f.webkitRelativePath || f.name)
      if (!key) continue
      jobs.push({ key, file: f })
    }
    if (!jobs.length) throw new Error('هیچ فایلی با نام‌گذاری کد یونیکد پیدا نشد')

    const map = {}
    let done = 0
    const CONC = 6
    let idx = 0

    async function worker () {
      while (idx < jobs.length) {
        const j = jobs[idx++]
        try {
          const r = await W.uploadFile(j.file, 'e' + j.key.codePointAt(0).toString(16))
          if (r && r.url) map[j.key] = r.url
        } catch (e) {  }
        done++
        if (onProgress) onProgress(done, jobs.length)
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONC, jobs.length) }, worker))

    if (!Object.keys(map).length) throw new Error('آپلود هیچ تصویری موفق نبود')
    return map
  }

  function packModal () {
    modal('بستهٔ ایموجی', (body, close) => {
      const note = D.createElement('div')
      note.className = 'sec-note'
      note.innerHTML =
        'می‌توانید هر مجموعه ایموجی دلخواه (مثل ست اپل) را وارد کنید. ' +
        'پوشه‌ای از تصاویر انتخاب کنید که نام هر فایل، کد یونیکد آن ایموجی باشد — ' +
        'مثل <code>1f600.png</code> یا <code>1f1ee-1f1f7.png</code>. ' +
        'بسته روی سرور ذخیره می‌شود، پس همهٔ دستگاه‌ها همان ایموجی‌ها را می‌بینند.'
      body.appendChild(note)

      const cur = D.createElement('div')
      cur.className = 'sec-note ok'
      cur.style.display = 'none'
      body.appendChild(cur)

      function showCurrent () {
        W.api('emojipack').then((r) => {
          if (r && r.pack && r.pack.count) {
            cur.style.display = ''
            cur.textContent = 'بستهٔ نصب‌شده: ' + r.pack.name + ' — ' + r.pack.count + ' ایموجی'
            delBtn.style.display = ''
          } else {
            cur.style.display = 'none'
            delBtn.style.display = 'none'
          }
        }).catch(() => {})
      }

      const pick = D.createElement('input')
      pick.type = 'file'
      pick.accept = 'image/*'
      pick.multiple = true
      try { pick.webkitdirectory = true } catch (e) {}
      pick.style.display = 'none'
      body.appendChild(pick)

      const pickFiles = D.createElement('input')
      pickFiles.type = 'file'
      pickFiles.accept = 'image/*'
      pickFiles.multiple = true
      pickFiles.style.display = 'none'
      body.appendChild(pickFiles)

      const bar = D.createElement('div')
      bar.className = 'sec-note'
      bar.style.display = 'none'
      body.appendChild(bar)

      async function handle (files) {
        if (!files || !files.length) return
        bar.style.display = ''
        bar.className = 'sec-note'
        bar.textContent = 'در حال آماده‌سازی…'
        try {
          const map = await uploadPack(files, (d, t) => {
            bar.textContent = 'در حال بارگذاری ' + d + ' از ' + t + '…'
          })
          const name = 'بستهٔ سفارشی'
          const r = await W.api('emojipack', { name, map })
          bar.className = 'sec-note ok'
          bar.textContent = 'انجام شد — ' + (r.pack ? r.pack.count : 0) + ' ایموجی نصب شد'
          if (W.EMOJIIMG) W.EMOJIIMG.applyPack(r.pack)
          toast('بستهٔ ایموجی نصب شد')
          showCurrent()
        } catch (e) {
          bar.className = 'sec-note err'
          bar.textContent = e.message || 'خطا در نصب بسته'
        }
      }

      pick.onchange = () => handle(pick.files)
      pickFiles.onchange = () => handle(pickFiles.files)

      const acts = D.createElement('div')
      acts.className = 'sec-acts'

      const bFolder = D.createElement('button')
      bFolder.className = 'sec-btn primary'
      bFolder.type = 'button'
      bFolder.textContent = 'انتخاب پوشهٔ ایموجی'
      bFolder.onclick = () => pick.click()

      const bFiles = D.createElement('button')
      bFiles.className = 'sec-btn'
      bFiles.type = 'button'
      bFiles.textContent = 'انتخاب چند فایل'
      bFiles.onclick = () => pickFiles.click()

      const delBtn = D.createElement('button')
      delBtn.className = 'sec-btn danger'
      delBtn.type = 'button'
      delBtn.textContent = 'حذف بسته'
      delBtn.style.display = 'none'
      delBtn.onclick = () => {
        W.api('emojipack', {}, 'DELETE').then(() => {
          toast('بسته حذف شد؛ ایموجی پیش‌فرض برگشت')
          if (W.EMOJIIMG) W.EMOJIIMG.applyPack(null)
          showCurrent()
          bar.style.display = 'none'
        }).catch((e) => toast(e.message || 'حذف نشد'))
      }

      acts.append(bFolder, bFiles, delBtn)
      body.appendChild(acts)
      showCurrent()
    }, { wide: true })
  }

  /*
   * ============================================================
   * ============================================================
   */
  const SIZE_KEY = 'emojiSize.v13'
  function applySize () {
    const v = Number(LS.getItem(SIZE_KEY) || 128) / 100
    D.documentElement.style.setProperty('--emoji-scale', v)
  }

  /*
   * ============================================================
   * ============================================================
   */
  const ASCII_KEY = 'asciiEmoji.v13'
  const ASCII = [
    [':)', '🙂'], [':-)', '🙂'], [':(', '🙁'], [':-(', '🙁'],
    [':D', '😀'], [':-D', '😀'], [';)', '😉'], [';-)', '😉'],
    [':P', '😛'], [':-P', '😛'], [':o', '😮'], [':O', '😮'],
    [":'(", '😢'], ['<3', '❤️'], [':|', '😐'], ['8)', '😎']
  ]
  function initAscii () {
    const inp = $('input')
    if (!inp || inp.__ascii13) return
    inp.__ascii13 = true
    inp.addEventListener('input', () => {
      if (LS.getItem(ASCII_KEY) === '0') return
      const v = inp.value
      if (!v) return
      for (const [a, e] of ASCII) {
        if (v.endsWith(a + ' ')) {
          inp.value = v.slice(0, -(a.length + 1)) + e + ' '
          return
        }
      }
    })
  }

  /*
   * ============================================================
   * ============================================================
   */
  async function exportChat () {
    const S = W.S
    if (!S || !S.current) return toast('اول یک گفتگو باز کنید')
    try {
      const r = await W.api('messages?chatId=' + encodeURIComponent(S.current) + '&limit=200')
      const msgs = (r && r.messages) || []
      if (!msgs.length) return toast('پیامی برای خروجی نیست')
      const nameOf = (id) => {
        const u = (S.users || []).find((x) => x.id === id)
        return (u && (u.name || u.username)) || 'کاربر'
      }
      const lines = msgs.map((m) => {
        const t = new Date(m.at || m.ts || Date.now()).toLocaleString('fa-IR')
        return '[' + t + '] ' + nameOf(m.from) + ': ' + (m.text || '(رسانه)')
      })
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
      const a = D.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'chat-' + S.current + '.txt'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      toast('خروجی گرفته شد')
    } catch (e) { toast(e.message || 'خروجی نگرفت') }
  }

  /*
   * ============================================================
   * ============================================================
   */
  function tt (s) {
    try { return (W.I18N && W.I18N.t) ? W.I18N.t(s) : s } catch (e) { return s }
  }
  function pct (n) {
    try {
      var en = W.I18N && W.I18N.lang() === 'en'
      return (en ? 'now ' : 'اکنون ') + (W.faNum ? W.faNum(n) : n) + (W.pctSign ? W.pctSign() : '%')
    } catch (e) { return String(n) + '%' }
  }

  function row (cls, ic, title, sub) {
    const r = D.createElement('div')
    r.className = 'set-row ' + cls
    r.innerHTML = '<span class="sr-icon">' + icon(ic, 20) + '</span>' +
      '<span class="sr-main"><span class="sr-title">' + tt(title) + '</span>' +
      '<span class="sr-sub">' + tt(sub) + '</span></span>' +
      '<span class="sr-end"></span>'
    return r
  }

  function injectSettings () {
    const s = $('settings')
    if (!s || s.classList.contains('hidden')) return
    const bodyEl = D.getElementById('settings-body')
    const target = bodyEl && bodyEl.querySelector('.set-ext-look')
    if (!target) return

    if (!bodyEl.querySelector('.emoji-pack-row')) {
      const r = row('emoji-pack-row', 'image', 'بستهٔ ایموجی', 'وارد کردن ست دلخواه، مثلاً ایموجی اپل')
      r.onclick = packModal
      target.appendChild(r)
    }

    if (!bodyEl.querySelector('.emoji-size-row')) {
      const cur = Number(LS.getItem(SIZE_KEY) || 128)
      const r = row('emoji-size-row', 'smile', 'اندازهٔ ایموجی', pct(cur))
      const sl = D.createElement('input')
      sl.type = 'range'; sl.min = '100'; sl.max = '220'; sl.step = '4'
      sl.value = String(cur)
      sl.className = 'e-size-slider'
      sl.onclick = (e) => e.stopPropagation()
      sl.oninput = () => {
        LS.setItem(SIZE_KEY, sl.value)
        applySize()
        const sub = r.querySelector('.sr-sub')
        if (sub) sub.textContent = pct(sl.value)
      }
      r.querySelector('.sr-end').appendChild(sl)
      target.appendChild(r)
    }

    if (!bodyEl.querySelector('.ascii-row')) {
      const on = LS.getItem(ASCII_KEY) !== '0'
      const r = row('ascii-row', 'pencil', 'تبدیل خودکار شکلک', 'مثلاً «:)» به ایموجی تبدیل شود')
      const sw = D.createElement('span')
      sw.className = 'sw-mini' + (on ? ' on' : '')
      r.querySelector('.sr-end').appendChild(sw)
      r.onclick = () => {
        const now = LS.getItem(ASCII_KEY) === '0'
        LS.setItem(ASCII_KEY, now ? '1' : '0')
        sw.classList.toggle('on', now)
      }
      target.appendChild(r)
    }

    if (!bodyEl.querySelector('.export-row')) {
      const r = row('export-row', 'download', 'خروجی گفتگوی باز', 'ذخیره به‌صورت فایل متنی')
      r.onclick = exportChat
      target.appendChild(r)
    }
  }

  /* ---------- Boot ---------- */
  function boot () {
    applySize()
    initAscii()
    injectSettings()
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => setTimeout(boot, 700))
  else setTimeout(boot, 700)
  setInterval(() => { initAscii(); injectSettings() }, 2500)

  W.TG13 = { packModal, exportChat, applySize, keyFromName }
})()
