/* node tools/i18n-plain.js [file.js] */
const fs = require('fs')
const path = require('path')

const only = process.argv[2] || ''

const lits = fs.readFileSync(path.join(__dirname, 'fa-literals.txt'), 'utf8')
  .split('\n').map(l => l.split('\t')).filter(p => p.length >= 3)
  .filter(p => !only || p[1].split(',').includes(only))

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')
const keys = new Set()
const kre = new RegExp("^\\s*'((?:\\\\.|[^'\\\\])*)':", 'gm')
let k
while ((k = kre.exec(src))) {
  const key = k[1].replace(/\\'/g, "'")
  keys.add(key)
  const t = key.trim()
  if (t) keys.add(t)
}

const LETTERS = /[آ-ی]/
const rows = lits.filter(p => {
  const v = p[2]
  if (keys.has(v)) return false
  if (/[<>]/.test(v)) return false
  if (v.indexOf('${') >= 0) return false
  if (!LETTERS.test(v)) return false
  return true
})

console.log('plain untranslated:', rows.length)
for (const p of rows) console.log(p[1] + '\t' + p[2])
