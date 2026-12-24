/* node tools/media-crypt-parity.js */
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const MC = require(path.join(__dirname, '..', 'media-crypt.js'))

const SECRET = 'parity-secret-' + 'b'.repeat(30)
let bad = 0
const check = (label, ok) => { if (!ok) bad += 1; console.log((ok ? 'ok  ' : 'FAIL') + '  ' + label) }

const src = fs.readFileSync(path.join(__dirname, '..', 'worker', 'src', 'index.js'), 'utf8')
const NEEDED = ['mcKey', 'mcIsEncrypted', 'mcCounter', 'mcEncrypt', 'mcPlan', 'mcDecrypt']
let code = 'const enc = new TextEncoder();\n' +
  'async function secretOf () { return SECRET }\n' +
  'const MC_MAGIC = new Uint8Array([0x4d,0x52,0x58,0x31]);\n' +
  'const MC_HEADER = 24, MC_IV_AT = 8, MC_BLOCK = 16;\n'
for (const fn of NEEDED) {
  const re = new RegExp('(?:^|\\n)((?:async )?function ' + fn + ' \\([\\s\\S]*?\\n\\})', 'm')
  const m = re.exec(src)
  if (!m) { console.log('FAIL  could not extract ' + fn + ' from the worker'); process.exit(1) }
  code += m[1] + '\n'
}
code += 'globalThis.W = { mcEncrypt, mcDecrypt, mcPlan, mcIsEncrypted, MC_HEADER };\n'

const ctx = { crypto: globalThis.crypto, TextEncoder, Uint8Array, Math, SECRET, console }
ctx.globalThis = ctx
vm.createContext(ctx)
vm.runInContext(code, ctx)
const W = ctx.W

;(async () => {
  const plain = Buffer.from(require('crypto').randomBytes(3333))

  {
    const enc1 = MC.encryptBuffer(SECRET, plain)
    const head = new Uint8Array(enc1.subarray(0, MC.HEADER))
    check('worker sees node header as encrypted', W.mcIsEncrypted(head))
    const plan = W.mcPlan(head, 0)
    const out = await W.mcDecrypt(null, plan, new Uint8Array(enc1.subarray(plan.fileStart)), plain.length)
    check('worker decrypts node output', Buffer.from(out).equals(plain))
    const a = 137, b = 2500
    const p2 = W.mcPlan(head, a)
    const slice = new Uint8Array(enc1.subarray(p2.fileStart, MC.HEADER + b + 1))
    const o2 = await W.mcDecrypt(null, p2, slice, b - a + 1)
    check('worker decrypts node range 137-2500', Buffer.from(o2).equals(plain.subarray(a, b + 1)))
  }

  {
    const enc2 = Buffer.from(await W.mcEncrypt(null, plain))
    check('node sees worker header as encrypted', MC.isEncrypted(enc2.subarray(0, MC.HEADER)))
    const d = MC.decipherAt(SECRET, enc2.subarray(0, MC.HEADER), 0)
    const out = Buffer.concat([d.decipher.update(enc2.subarray(d.fileStart)), d.decipher.final()]).subarray(d.skip)
    check('node decrypts worker output', out.equals(plain))
    const a = 15, b = 17
    const d2 = MC.decipherAt(SECRET, enc2.subarray(0, MC.HEADER), a)
    const o2 = Buffer.concat([
      d2.decipher.update(enc2.subarray(d2.fileStart, MC.HEADER + b + 1)), d2.decipher.final()
    ]).subarray(d2.skip)
    check('node decrypts worker range 15-17', o2.equals(plain.subarray(a, b + 1)))
  }

  {
    const a = MC.encryptBuffer(SECRET, plain)
    const b = Buffer.from(await W.mcEncrypt(null, plain))
    check('same header size', MC.HEADER === W.MC_HEADER)
    check('same total length', a.length === b.length)
    check('same magic bytes', a.subarray(0, 4).equals(b.subarray(0, 4)))
    check('same version byte', a[4] === b[4])
  }

  console.log(bad ? bad + ' parity check(s) failed' : 'node and worker media crypto are interchangeable')
  process.exit(bad ? 1 : 0)
})()
