const fs = require('fs')
const path = require('path')
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')

const vm = require('vm')
const store = {}
const sandbox = {
  window: {},
  document: {
    readyState: 'complete',
    documentElement: { setAttribute () {} },
    body: { classList: { toggle () {} } },
    addEventListener () {},
    createTreeWalker () { return { nextNode () { return null } } }
  },
  localStorage: {
    getItem: k => store[k] || null,
    setItem: (k, v) => { store[k] = v }
  },
  NodeFilter: { SHOW_TEXT: 4, FILTER_REJECT: 2, FILTER_ACCEPT: 1 },
  MutationObserver: function () { this.observe = function () {} },
  setTimeout () {},
  requestAnimationFrame () {}
}
sandbox.window = sandbox
sandbox.self = sandbox
vm.createContext(sandbox)
vm.runInContext(src, sandbox)

const I = sandbox.I18N
if (!I) { console.error('FAIL: I18N not exported'); process.exit(1) }
console.log('dict entries:', Object.keys(I.dict).length)

sandbox.localStorage.setItem('uiLang', 'en')

const EN = I.dict
const long = Object.keys(EN).filter(k => k.length >= 8).sort((a, b) => b.length - a.length)
const esc = long.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const re = new RegExp(esc.join('|'), 'g')
const sweep = s => (EN[s.trim()] || s.replace(re, m => EN[m] || m))

const cases = [
  'تنظیمات',
  'حالت شب خودکار روشن شد',
  'در حال آپلود…',
  'تماس تصویری ورودی',
  'ویرایش تصویر',
  'گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد',
  'هرزنامه و تبلیغات'
]
let bad = 0
for (const c of cases) {
  const out = sweep(c)
  const translated = out !== c
  if (!translated) bad++
  console.log((translated ? 'ok   ' : 'MISS ') + JSON.stringify(c) + ' -> ' + JSON.stringify(out))
}
console.log(bad ? 'MISSES: ' + bad : 'all cases translated')
process.exit(bad ? 1 : 0)
