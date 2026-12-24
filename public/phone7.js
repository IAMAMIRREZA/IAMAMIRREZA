/*
 * =====================================================================
 *
 * =====================================================================
 */
(function (W, D) {
  'use strict'
  if (W.__phone7) return
  W.__phone7 = true

  var T = function (s) { try { return (W.I18N && W.I18N.t(s)) || s } catch (e) { return s } }
  var fa = function (v) { try { return W.faNum ? W.faNum(v) : String(v) } catch (e) { return String(v) } }

  var COUNTRIES = [
    ['IR', 'ایران', 'Iran', '98', [10]],
    ['AF', 'افغانستان', 'Afghanistan', '93', [9]],
    ['AE', 'امارات متحدهٔ عربی', 'United Arab Emirates', '971', [9]],
    ['DE', 'آلمان', 'Germany', '49', [10, 11]],
    ['US', 'ایالات متحدهٔ آمریکا', 'United States', '1', [10]],
    ['IT', 'ایتالیا', 'Italy', '39', [9, 10]],
    ['AU', 'استرالیا', 'Australia', '61', [9]],
    ['ES', 'اسپانیا', 'Spain', '34', [9]],
    ['GB', 'انگلستان', 'United Kingdom', '44', [10]],
    ['ID', 'اندونزی', 'Indonesia', '62', [9, 10, 11]],
    ['BR', 'برزیل', 'Brazil', '55', [10, 11]],
    ['BD', 'بنگلادش', 'Bangladesh', '880', [10]],
    ['PK', 'پاکستان', 'Pakistan', '92', [10]],
    ['TR', 'ترکیه', 'Turkey', '90', [10]],
    ['JP', 'ژاپن', 'Japan', '81', [10]],
    ['SE', 'سوئد', 'Sweden', '46', [9]],
    ['CH', 'سوئیس', 'Switzerland', '41', [9]],
    ['SA', 'عربستان سعودی', 'Saudi Arabia', '966', [9]],
    ['IQ', 'عراق', 'Iraq', '964', [10]],
    ['FR', 'فرانسه', 'France', '33', [9]],
    ['QA', 'قطر', 'Qatar', '974', [8]],
    ['CA', 'کانادا', 'Canada', '1', [10]],
    ['KW', 'کویت', 'Kuwait', '965', [8]],
    ['MY', 'مالزی', 'Malaysia', '60', [9, 10]],
    ['EG', 'مصر', 'Egypt', '20', [10]],
    ['NL', 'هلند', 'Netherlands', '31', [9]],
    ['IN', 'هند', 'India', '91', [10]],
    ['CN', 'چین', 'China', '86', [11]],
    ['RU', 'روسیه', 'Russia', '7', [10]],
    ['KR', 'کرهٔ جنوبی', 'South Korea', '82', [9, 10]],
    ['OM', 'عمان', 'Oman', '968', [8]],
    ['AZ', 'آذربایجان', 'Azerbaijan', '994', [9]],
    ['AM', 'ارمنستان', 'Armenia', '374', [8]],
    ['GE', 'گرجستان', 'Georgia', '995', [9]],
    ['TM', 'ترکمنستان', 'Turkmenistan', '993', [8]],
    ['TJ', 'تاجیکستان', 'Tajikistan', '992', [9]],
    ['UZ', 'ازبکستان', 'Uzbekistan', '998', [9]],
    ['KZ', 'قزاقستان', 'Kazakhstan', '7', [10]],
    ['SY', 'سوریه', 'Syria', '963', [9]],
    ['LB', 'لبنان', 'Lebanon', '961', [7, 8]],
    ['JO', 'اردن', 'Jordan', '962', [9]],
    ['BH', 'بحرین', 'Bahrain', '973', [8]],
    ['AT', 'اتریش', 'Austria', '43', [10, 11]],
    ['BE', 'بلژیک', 'Belgium', '32', [9]],
    ['DK', 'دانمارک', 'Denmark', '45', [8]],
    ['FI', 'فنلاند', 'Finland', '358', [9, 10]],
    ['NO', 'نروژ', 'Norway', '47', [8]],
    ['PL', 'لهستان', 'Poland', '48', [9]],
    ['PT', 'پرتغال', 'Portugal', '351', [9]],
    ['GR', 'یونان', 'Greece', '30', [10]],
    ['UA', 'اوکراین', 'Ukraine', '380', [9]],
    ['ZA', 'آفریقای جنوبی', 'South Africa', '27', [9]],
    ['NG', 'نیجریه', 'Nigeria', '234', [10]],
    ['MX', 'مکزیک', 'Mexico', '52', [10]],
    ['AR', 'آرژانتین', 'Argentina', '54', [10]],
    ['TH', 'تایلند', 'Thailand', '66', [9]],
    ['VN', 'ویتنام', 'Vietnam', '84', [9, 10]],
    ['PH', 'فیلیپین', 'Philippines', '63', [10]],
    ['SG', 'سنگاپور', 'Singapore', '65', [8]],
    ['NZ', 'نیوزیلند', 'New Zealand', '64', [8, 9]],
    ['IE', 'ایرلند', 'Ireland', '353', [9]]
  ]

  function label (c) {
    var en = false
    try { en = W.I18N && W.I18N.lang() === 'en' } catch (e) {}
    return en ? c[2] : c[1]
  }

  function latinDigits (s) {
    return String(s || '')
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
  }

  function digitsOnly (s) { return latinDigits(s).replace(/\D+/g, '') }

  function guessCountry () {
    try {
      var tags = (W.navigator && (W.navigator.languages || [W.navigator.language])) || []
      for (var i = 0; i < tags.length; i++) {
        var m = /-([A-Z]{2})\b/.exec(String(tags[i] || '').toUpperCase())
        if (!m) continue
        for (var j = 0; j < COUNTRIES.length; j++) if (COUNTRIES[j][0] === m[1]) return COUNTRIES[j]
      }
      if (/^fa/i.test(String(tags[0] || ''))) return COUNTRIES[0]
    } catch (e) {}
    return COUNTRIES[0]
  }

  function normalize (country, raw) {
    var c = country || COUNTRIES[0]
    var d = digitsOnly(raw)
    if (!d) return { ok: false, why: 'شماره را وارد کنید' }
    if (d.indexOf('00' + c[3]) === 0) d = d.slice(2 + c[3].length)
    else if (d.indexOf(c[3]) === 0 && d.length > c[3].length) {
      var rest = d.slice(c[3].length)
      if (c[4].indexOf(rest.replace(/^0+/, '').length) >= 0) d = rest
    }
    d = d.replace(/^0+/, '')
    if (!d) return { ok: false, why: 'شماره را وارد کنید' }
    if (c[4].indexOf(d.length) < 0) {
      var want = c[4].map(function (n) { return fa(n) }).join(' یا ')
      return { ok: false, why: 'طول شماره برای ' + label(c) + ' باید ' + want + ' رقم باشد' }
    }
    return { ok: true, e164: '+' + c[3] + d, national: d, country: c[0] }
  }

  async function hash (e164) {
    var bytes = new TextEncoder().encode(String(e164 || ''))
    var buf = await crypto.subtle.digest('SHA-256', bytes)
    var arr = new Uint8Array(buf)
    var out = ''
    for (var i = 0; i < arr.length; i++) out += arr[i].toString(16).padStart(2, '0')
    return out
  }

  function field (host, opts) {
    opts = opts || {}
    var box = D.createElement('div')
    box.className = 'ph-field'

    var row = D.createElement('div')
    row.className = 'ph-row'
    var sel = D.createElement('select')
    sel.className = 'ph-cc'
    var start = opts.country
      ? (COUNTRIES.filter(function (c) { return c[0] === opts.country })[0] || guessCountry())
      : guessCountry()
    COUNTRIES.forEach(function (c) {
      var o = D.createElement('option')
      o.value = c[0]
      o.textContent = label(c) + '  +' + c[3]
      if (c[0] === start[0]) o.selected = true
      sel.appendChild(o)
    })
    var inp = D.createElement('input')
    inp.type = 'tel'
    inp.className = 'ph-num'
    inp.dir = 'ltr'
    inp.autocomplete = 'tel-national'
    inp.placeholder = T('شمارهٔ تلفن')
    if (opts.value) inp.value = opts.value
    row.append(sel, inp)

    var err = D.createElement('div')
    err.className = 'ph-err'
    box.append(row, err)
    if (host && host.appendChild) host.appendChild(box)

    function current () {
      var id = sel.value
      for (var i = 0; i < COUNTRIES.length; i++) if (COUNTRIES[i][0] === id) return COUNTRIES[i]
      return COUNTRIES[0]
    }
    function read () {
      var raw = inp.value.trim()
      if (!raw) return { ok: true, empty: true, e164: '' }
      return normalize(current(), raw)
    }
    function paint () {
      var r = read()
      err.textContent = r.ok ? '' : T(r.why)
      box.classList.toggle('bad', !r.ok)
      return r
    }
    inp.addEventListener('input', function () {
      var d = digitsOnly(inp.value)
      if (d !== inp.value) inp.value = d
      if (err.textContent) paint()
      if (opts.onChange) opts.onChange(read())
    })
    inp.addEventListener('blur', paint)
    sel.addEventListener('change', function () {
      if (err.textContent) paint()
      if (opts.onChange) opts.onChange(read())
    })

    return { el: box, read: read, paint: paint, input: inp, select: sel, country: current }
  }

  W.PHONE7 = {
    countries: COUNTRIES,
    label: label,
    guess: guessCountry,
    normalize: normalize,
    digitsOnly: digitsOnly,
    hash: hash,
    field: field
  }
})(window, document)
