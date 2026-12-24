const fs = require('fs')
const path = require('path')
const vm = require('vm')

let idSeq = 0
function mkNode (nodeName, nodeType) {
  return {
    __id: ++idSeq,
    nodeName,
    nodeType,
    nodeValue: null,
    childNodes: [],
    attrs: {},
    classList: { add () {}, remove () {}, toggle () {}, contains: () => false },
    style: {},
    getAttribute (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null },
    setAttribute (k, v) { this.attrs[k] = String(v) },
    removeAttribute (k) { delete this.attrs[k] },
    appendChild (c) { this.childNodes.push(c); c.parentNode = this; return c },
    addEventListener () {},
    removeEventListener () {},
    contains () { return true },
    closest () { return null },
    get firstChild () { return this.childNodes[0] || null },
    set innerHTML (v) { if (v === '') this.childNodes.length = 0 },
    get innerHTML () { return '' }
  }
}
const D = {
  readyState: 'complete',
  documentElement: mkNode('HTML', 1),
  body: mkNode('BODY', 1),
  createElement (t) { return mkNode(t.toUpperCase(), 1) },
  createTextNode (v) { const n = mkNode('#text', 3); n.nodeValue = v; return n },
  createRange () {
    return { setStart () {}, setEnd () {} }
  },
  getElementById () { return null },
  addEventListener () {},
  querySelector () { return null }
}
const W = {
  document: D,
  localStorage: { getItem: () => null, setItem () {}, removeItem () {} },
  getSelection: () => null,
  addEventListener () {},
  requestAnimationFrame (f) { f() },
  setTimeout (f) { return 0 },
  Event: function () {}
}
W.window = W

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'tg24.js'), 'utf8')
const ctx = { window: W, document: D, btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') }
Object.assign(W, ctx)
vm.createContext(W)
vm.runInContext(src, W)

const R = W.RICHINPUT
if (!R) { console.error('FAIL: RICHINPUT not exported'); process.exit(1) }

function host (parts) {
  const h = mkNode('DIV', 1)
  for (const p of parts) {
    if (typeof p === 'string') h.appendChild(D.createTextNode(p))
    else if (p === '\n') h.appendChild(mkNode('BR', 1))
    else if (p && p.emoji) {
      const im = mkNode('IMG', 1)
      im.setAttribute('alt', p.emoji)
      h.appendChild(im)
    }
  }
  return h
}

let fails = 0
function eq (label, got, want) {
  const ok = got === want
  if (!ok) fails++
  console.log((ok ? 'ok   ' : 'FAIL ') + label + '  got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want))
}

eq('read plain', R.read(host(['سلام'])), 'سلام')
eq('read with emoji', R.read(host(['سلام ', { emoji: '😀' }, ' دنیا'])), 'سلام 😀 دنیا')
eq('read with break', R.read(host(['یک', '\n', 'دو'])), 'یک\nدو')
eq('read emoji only', R.read(host([{ emoji: '❤️' }])), '❤️')
eq('read multi-codepoint', R.read(host([{ emoji: '👨‍👩‍👧' }])), '👨‍👩‍👧')

const cases = [
  ['سلام'],
  ['سلام ', { emoji: '😀' }, ' دنیا'],
  ['یک', '\n', 'دو'],
  [{ emoji: '❤️' }, 'x', { emoji: '👍' }],
  [{ emoji: '👨‍👩‍👧' }, '\n', 'پایان']
]
for (let i = 0; i < cases.length; i++) {
  const h = host(cases[i])
  eq('len==read.length #' + i, R._len(h), R.read(h).length)
}

function boundaries (parts) {
  const b = [0]
  let n = 0
  for (const p of parts) {
    if (typeof p === 'string') {
      for (let k = 1; k <= p.length; k++) b.push(n + k)
      n += p.length
    } else if (p === '\n') { n += 1; b.push(n) } else if (p && p.emoji) { n += p.emoji.length; b.push(n) }
  }
  return b
}

for (let i = 0; i < cases.length; i++) {
  const h = host(cases[i])
  const total = R.read(h).length
  const valid = new Set(boundaries(cases[i]))

  let exactBad = 0
  for (const pos of valid) {
    const p = R._pointAt(h, pos)
    if (R._offsetOf(h, p.node, p.off) !== pos) exactBad++
  }
  eq('boundaries exact #' + i, exactBad, 0)

  let clampBad = 0
  for (let pos = 0; pos <= total; pos++) {
    const p = R._pointAt(h, pos)
    const back = R._offsetOf(h, p.node, p.off)
    if (back > pos || back < 0 || !valid.has(back)) clampBad++
  }
  eq('interior clamps back to a boundary #' + i, clampBad, 0)
}

console.log(fails ? 'FAILURES: ' + fails : 'all rich-input checks pass')
process.exit(fails ? 1 : 0)
