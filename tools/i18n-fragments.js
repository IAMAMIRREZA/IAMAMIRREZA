/* node tools/i18n-fragments.js */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')
const ctx = {
  document: {
    readyState: 'complete',
    addEventListener () {},
    documentElement: { setAttribute () {}, classList: { toggle () {} } },
    body: { classList: { toggle () {} } },
    createTreeWalker () { return { nextNode () { return null } } }
  },
  localStorage: { getItem: () => null, setItem () {}, removeItem () {} },
  navigator: { languages: ['fa-IR'], language: 'fa-IR' },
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
const added = Object.keys(dict).filter(k => k.length < 8 && fragment(k))

console.log('short fragment keys now swept:', added.length)
for (const k of added) console.log('  ' + JSON.stringify(k) + '  ->  ' + JSON.stringify(dict[k]))

const risky = added.filter(k => k.replace(/[\s«»·]/g, '').length <= 2)
if (risky.length) {
  console.log('RISKY (too generic):')
  for (const k of risky) console.log('  ' + JSON.stringify(k))
  process.exit(1)
}
console.log('no over-generic fragments')
