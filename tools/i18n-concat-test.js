/* node tools/i18n-concat-test.js */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')

const store = { uiLang: 'en' }
const ctx = {
  document: {
    readyState: 'complete',
    addEventListener () {},
    documentElement: { setAttribute () {}, classList: { toggle () {} } },
    body: { classList: { toggle () {} } },
    createTreeWalker () { return { nextNode () { return null } } }
  },
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem (k, v) { store[k] = v },
    removeItem (k) { delete store[k] }
  },
  navigator: { languages: ['en-US'], language: 'en-US' },
  setTimeout () {},
  requestAnimationFrame () {},
  MutationObserver: function () { this.observe = function () {} },
  NodeFilter: { SHOW_TEXT: 4, FILTER_REJECT: 2, FILTER_ACCEPT: 1 }
}
ctx.window = ctx
vm.createContext(ctx)
vm.runInContext(src, ctx)

const dict = ctx.I18N.dict
const fragment = k => /[«»·]/.test(k) || /^\s|\s$/.test(k)
const keys = Object.keys(dict).filter(k => k.length >= 8 || fragment(k))
  .sort((a, b) => b.length - a.length)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const re = new RegExp(keys.map(esc).join('|'), 'g')
const sweep = s => s.replace(re, m => dict[m] || m)
const FA = /[؀-ۿ]/

const CASES = [
  'بستهٔ «Classic» ساختهٔ امیررضا است و برای همه حذف می‌شود. مطمئنید؟',
  'بستهٔ «Classic» ساختهٔ کاربر دیگری است و برای همه حذف می‌شود. مطمئنید؟',
  'بستهٔ «Classic» حذف شود؟',
  '12 برچسب · @classic · ساختهٔ شما',
  '12 برچسب · @classic · Amir · سوپرادمین',
  'دانلود عکس',
  'دانلود گیف',
  'گفتگو با «امیر» برای هر دو نفر پاک شود؟ این کار بازگشت‌پذیر نیست.',
  'خودکار (زبان دستگاه: فارسی)'
]

let bad = 0
for (const c of CASES) {
  const out = sweep(c)
  const ui = out.replace(/امیررضا|امیر|فارسی/g, '')
  const ok = !FA.test(ui)
  if (!ok) bad += 1
  console.log((ok ? 'ok  ' : 'FAIL') + '  ' + out)
}
console.log(bad ? bad + ' concatenated sentence(s) still Persian' : 'all concatenated sentences translated')
process.exit(bad ? 1 : 0)
