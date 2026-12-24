const fs = require('fs')
const path = require('path')

const only = process.argv[2] || ''

const lits = fs.readFileSync(path.join(__dirname, 'fa-literals.txt'), 'utf8')
  .split('\n').map(l => l.split('\t')).filter(p => p.length >= 3)
  .filter(p => !only || p[1].split(',').includes(only))

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')
const keys = new Set()
const re = new RegExp("^\\s*'((?:\\\\.|[^'\\\\])*)':", 'gm')
let m
while ((m = re.exec(src))) keys.add(m[1].replace(/\\'/g, "'"))

const miss = lits.filter(p => p[2] && !keys.has(p[2]))
console.log('dict keys:', keys.size)
console.log('missing:', miss.length, 'of', lits.length)
for (const p of miss) console.log(p[1] + '  |  ' + p[2])
