(function (W, D) {
  'use strict'

  var KEY = 'uiTheme'

  var THEMES = [
    {
      id: 'night', fa: 'شبِ تلگرام', en: 'Telegram Night', dark: true,
      bg: '#0e1621', panel: '#17212b', panel2: '#242f3d',
      inBub: '#182533', outBub: '#2b5278',
      text: '#f5f5f5', sub: '#708499', accent: '#5288c1', border: '#101921'
    },
    {
      id: 'day', fa: 'روز', en: 'Day', dark: false,
      bg: '#e7ebf0', panel: '#ffffff', panel2: '#f1f4f7',
      inBub: '#ffffff', outBub: '#e3fee0',
      text: '#0b0f14', sub: '#707579', accent: '#3390ec', border: '#dfe4e8'
    },
    {
      id: 'indigo', fa: 'نیلی', en: 'Indigo', dark: true,
      bg: '#0d1020', panel: '#161a2e', panel2: '#20264180',
      inBub: '#1b2140', outBub: '#3b3f8f',
      text: '#eceefb', sub: '#8b90b8', accent: '#7c83ff', border: '#0a0d1a'
    },
    {
      id: 'forest', fa: 'جنگل', en: 'Forest', dark: true,
      bg: '#0c1512', panel: '#12211c', panel2: '#1b2f28',
      inBub: '#16261f', outBub: '#2f6b4f',
      text: '#eaf4ee', sub: '#7d9b8c', accent: '#3fae74', border: '#0a120f'
    },
    {
      id: 'ember', fa: 'شفق', en: 'Ember', dark: true,
      bg: '#141010', panel: '#201817', panel2: '#2e2220',
      inBub: '#241b19', outBub: '#8a4326',
      text: '#f7eee9', sub: '#a89189', accent: '#ef7d45', border: '#120e0d'
    },
    {
      id: 'orchid', fa: 'ارغوان', en: 'Orchid', dark: true,
      bg: '#120d18', panel: '#1c1426', panel2: '#291c37',
      inBub: '#221830', outBub: '#6c3b8f',
      text: '#f3ecf9', sub: '#a38fb5', accent: '#c063e8', border: '#0f0a14'
    },
    {
      id: 'midnight', fa: 'نیمه‌شب', en: 'Midnight', dark: true,
      bg: '#000000', panel: '#0b0b0d', panel2: '#17181c',
      inBub: '#131417', outBub: '#0f5f66',
      text: '#f2f4f6', sub: '#7e8590', accent: '#2ad3c6', border: '#000000'
    },
    {
      id: 'paper', fa: 'کاغذ', en: 'Paper', dark: false,
      bg: '#efe7da', panel: '#fdf8f0', panel2: '#f4ece0',
      inBub: '#fffdf8', outBub: '#d8ecd2',
      text: '#221c14', sub: '#6d6459', accent: '#b3762f', border: '#e2d6c4'
    },
    {
      id: 'lagoon', fa: 'مرجانی', en: 'Lagoon', dark: false,
      bg: '#e3eff2', panel: '#ffffff', panel2: '#eef6f8',
      inBub: '#ffffff', outBub: '#cdeef0',
      text: '#0c1a1e', sub: '#5c7a82', accent: '#0f8f9e', border: '#d5e6ea'
    },
    {
      id: 'slate', fa: 'سنگی', en: 'Slate', dark: false,
      bg: '#eaecef', panel: '#fbfcfd', panel2: '#f1f3f6',
      inBub: '#ffffff', outBub: '#dde5ef',
      text: '#12161c', sub: '#65707e', accent: '#4a6fa5', border: '#dde1e7'
    },
    {
      id: 'vice', fa: 'وایس سیتی', en: 'Vice City', dark: true,
      bg: '#150a2b', panel: '#1e0f38', panel2: '#2c1550',
      inBub: '#271447', outBub: '#b02a7d',
      text: '#fdf0ff', sub: '#c4a3e8', accent: '#ff2e88', border: '#3a1a5e'
    }
  ]

  var BY_ID = {}
  for (var i = 0; i < THEMES.length; i++) BY_ID[THEMES[i].id] = THEMES[i]


  function rgb (hex) {
    var h = String(hex).replace('#', '')
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2)
    return [
      parseInt(h.slice(0, 2), 16) || 0,
      parseInt(h.slice(2, 4), 16) || 0,
      parseInt(h.slice(4, 6), 16) || 0
    ]
  }
  function hex (arr) {
    return '#' + arr.map(function (v) {
      var n = Math.max(0, Math.min(255, Math.round(v)))
      return (n < 16 ? '0' : '') + n.toString(16)
    }).join('')
  }
  function rgba (c, a) { var p = rgb(c); return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')' }

  function lum (c) {
    var p = rgb(c).map(function (v) {
      var s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
  }
  function ratio (a, b) {
    var la = lum(a), lb = lum(b)
    var hi = Math.max(la, lb), lo = Math.min(la, lb)
    return (hi + 0.05) / (lo + 0.05)
  }
  function mix (a, b, t) {
    var x = rgb(a), y = rgb(b)
    return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
  }

  function fix (fg, bg, need) {
    if (ratio(fg, bg) >= need) return fg
    var toward = lum(bg) > 0.4 ? '#000000' : '#ffffff'
    for (var t = 0.06; t <= 1.001; t += 0.06) {
      var c = mix(fg, toward, t)
      if (ratio(c, bg) >= need) return c
    }
    return toward
  }


  function current () {
    try {
      var v = W.localStorage.getItem(KEY)
      return BY_ID[v] ? v : ''
    } catch (e) { return '' }
  }

  function apply (id) {
    var t = BY_ID[id]
    if (!t) { clear(); return }

    var text = fix(t.text, t.bg, 4.5)
    var textOnPanel = fix(text, t.panel, 4.5)
    if (ratio(textOnPanel, t.bg) >= 4.5) text = textOnPanel
    var sub = fix(t.sub, t.panel, 3)
    var onOut = fix('#ffffff', t.outBub, 4.5)
    var onIn = fix(text, t.inBub, 4.5)
    var accent = t.accent
    var accentOnPanel = fix(accent, t.panel, 3)

    var vars = {
      '--bg': t.bg,
      '--panel': t.panel,
      '--panel-2': t.panel2,
      '--panel-3': mix(t.panel, t.bg, 0.4),
      '--bubble-in': t.inBub,
      '--bubble-out': t.outBub,
      '--text': text,
      '--sub': sub,
      '--accent': accent,
      '--accent-2': accentOnPanel,
      '--accent-soft': rgba(accent, t.dark ? 0.18 : 0.14),
      '--accent-dim': rgba(accent, 0.38),
      '--border': t.border,
      '--online': '#4dcd5e',
      '--danger': t.dark ? '#e56458' : '#d64a3d',
      '--shadow': t.dark ? '0 4px 24px rgba(0,0,0,.45)' : '0 4px 24px rgba(0,0,0,.13)',
      '--on-in': onIn,
      '--on-out': onOut
    }

    var roots = [D.documentElement, D.body]
    for (var r = 0; r < roots.length; r++) {
      if (!roots[r]) continue
      for (var k in vars) {
        if (Object.prototype.hasOwnProperty.call(vars, k)) roots[r].style.setProperty(k, vars[k])
      }
    }

    if (D.body) {
      D.body.classList.toggle('light', !t.dark)
      D.body.classList.add('themed')
      D.body.setAttribute('data-theme', t.id)
    }
    var meta = D.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', t.panel)
    try { W.localStorage.setItem(KEY, t.id) } catch (e) {}
    try { W.dispatchEvent(new Event('theme-changed')) } catch (e) {}
  }

  function clear () {
    var keys = ['--bg', '--panel', '--panel-2', '--panel-3', '--bubble-in', '--bubble-out',
      '--text', '--sub', '--accent', '--accent-2', '--accent-soft', '--accent-dim',
      '--border', '--online', '--danger', '--shadow', '--on-in', '--on-out']
    var roots = [D.documentElement, D.body]
    for (var r = 0; r < roots.length; r++) {
      if (!roots[r]) continue
      for (var i2 = 0; i2 < keys.length; i2++) roots[r].style.removeProperty(keys[i2])
    }
    if (D.body) {
      D.body.classList.remove('themed')
      D.body.removeAttribute('data-theme')
    }
    try { W.localStorage.removeItem(KEY) } catch (e) {}
    try { if (typeof W.applyLook === 'function') W.applyLook() } catch (e) {}
  }

  function boot () {
    var id = current()
    if (id) apply(id)
  }


  function audit () {
    return THEMES.map(function (t) {
      var text = fix(t.text, t.bg, 4.5)
      return {
        id: t.id,
        textOnBg: +ratio(text, t.bg).toFixed(2),
        textOnPanel: +ratio(fix(text, t.panel, 4.5), t.panel).toFixed(2),
        subOnPanel: +ratio(fix(t.sub, t.panel, 3), t.panel).toFixed(2),
        onIn: +ratio(fix(text, t.inBub, 4.5), t.inBub).toFixed(2),
        onOut: +ratio(fix('#ffffff', t.outBub, 4.5), t.outBub).toFixed(2)
      }
    })
  }

  W.THEMES7 = {
    list: THEMES,
    apply: apply,
    clear: clear,
    current: current,
    audit: audit,
    ratio: ratio
  }

  if (D.body) boot()
  else D.addEventListener('DOMContentLoaded', boot)
})(window, document)
