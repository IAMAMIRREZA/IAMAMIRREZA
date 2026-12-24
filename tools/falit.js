const fs = require('fs')
const path = require('path')

const dir = path.join(__dirname, '..', 'public')
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'))
const FA = /[؀-ۿ]/
const LIT = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g

const out = new Map()
for (const f of files) {
  let s = fs.readFileSync(path.join(dir, f), 'utf8')
  s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  for (const line of s.split('\n')) {
    LIT.lastIndex = 0
    let m
    while ((m = LIT.exec(line))) {
      const t = m[2].trim()
      if (!t || !FA.test(t)) continue
      const c = out.get(t) || { n: 0, f: new Set() }
      c.n++
      c.f.add(f)
      out.set(t, c)
    }
  }
}

const arr = [...out.entries()].sort((a, b) => b[1].n - a[1].n)
fs.writeFileSync(
  path.join(__dirname, 'fa-literals.txt'),
  arr.map(([k, v]) => v.n + '\t' + [...v.f].join(',') + '\t' + k).join('\n')
)
console.log('UNIQUE', arr.length)
