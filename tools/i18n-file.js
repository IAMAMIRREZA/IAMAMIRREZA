/* node tools/i18n-file.js vedit7.js */
const fs = require('fs')
const path = require('path')

const target = process.argv[2]
if (!target) { console.log('usage: node tools/i18n-file.js <file.js>'); process.exit(1) }

const dict = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')
const keys = new Set()
const kre = new RegExp("^\\s*'((?:\\\\.|[^'\\\\])*)':", 'gm')
let m
while ((m = kre.exec(dict))) keys.add(m[1].replace(/\\'/g, "'"))

const src = fs.readFileSync(path.join(__dirname, '..', 'public', target), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

const FA = /[؀-ۿ]/
const lre = new RegExp("(['\"`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1", 'g')
const miss = new Set()
while ((m = lre.exec(src))) {
  const v = m[2].trim()
  if (v && FA.test(v) && !keys.has(v)) miss.add(v)
}
console.log('missing in', target + ':', miss.size)
for (const v of miss) console.log('  ' + v)
