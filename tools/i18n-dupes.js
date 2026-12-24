const fs = require('fs')
const path = require('path')

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8')
const re = new RegExp("^\\s*'((?:\\\\.|[^'\\\\])*)':", 'gm')
const seen = new Map()
let m
while ((m = re.exec(src))) {
  const k = m[1]
  seen.set(k, (seen.get(k) || 0) + 1)
}
const dup = [...seen].filter(p => p[1] > 1)
console.log('keys:', seen.size, 'duplicated:', dup.length)
for (const [k, n] of dup) console.log(n + '\t' + k)
