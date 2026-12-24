/* node tools/i18n-server.js */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const FILES = ['server.js', 'worker/src/index.js', 'worker/src/routes2.js']
const LETTERS = /[آ-ی]/
const LIT = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g
const HOT = /error|bad\(|throw new Error|json\(res,\s*[45]/

const found = new Set()
for (const f of FILES) {
  let s = fs.readFileSync(path.join(ROOT, f), 'utf8')
  s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  for (const line of s.split('\n')) {
    if (!HOT.test(line)) continue
    LIT.lastIndex = 0
    let m
    while ((m = LIT.exec(line))) {
      const v = m[2].trim()
      if (v && LETTERS.test(v)) found.add(v)
    }
  }
}

const src = fs.readFileSync(path.join(ROOT, 'public', 'i18n.js'), 'utf8')
const keys = new Set()
const kre = new RegExp("^\\s*'((?:\\\\.|[^'\\\\])*)':", 'gm')
let k
while ((k = kre.exec(src))) {
  const key = k[1].replace(/\\'/g, "'")
  keys.add(key)
  const t = key.trim()
  if (t) keys.add(t)
}

const CONSOLE_ONLY = new Set([
  'برچسب پیش‌فرض ساخته نشد:',
  'تعیین سوپرادمین ناموفق:',
  'خواندن data.json ناموفق بود:',
  'ذخیره ناموفق:'
])

const miss = [...found].filter(v => !keys.has(v) && !CONSOLE_ONLY.has(v)).sort()
console.log('server messages without a key:', miss.length, 'of', found.size)
for (const v of miss) console.log(v)
