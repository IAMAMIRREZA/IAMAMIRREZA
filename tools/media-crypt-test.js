/* node tools/media-crypt-test.js */
const crypto = require('crypto')
const path = require('path')
const MC = require(path.join(__dirname, '..', 'media-crypt.js'))

const SECRET = 'test-secret-' + 'a'.repeat(40)
let bad = 0

function check (label, ok) {
  if (!ok) bad += 1
  console.log((ok ? 'ok  ' : 'FAIL') + '  ' + label)
}

const plain = crypto.randomBytes(5003)
const enc = MC.encryptBuffer(SECRET, plain)

check('header magic', MC.isEncrypted(enc.subarray(0, MC.HEADER)))
check('ciphertext length = header + plain', enc.length === MC.HEADER + plain.length)
check('ciphertext differs from plaintext', !enc.subarray(MC.HEADER).equals(plain))
check('raw file is not detected as encrypted', !MC.isEncrypted(plain.subarray(0, MC.HEADER)))

{
  const d = MC.decipherAt(SECRET, enc.subarray(0, MC.HEADER), 0)
  const out = Buffer.concat([d.decipher.update(enc.subarray(d.fileStart)), d.decipher.final()]).subarray(d.skip)
  check('full read round-trips', out.equals(plain))
}

const RANGES = [
  [0, 0], [0, 15], [0, 16], [1, 1], [1, 15], [15, 16], [15, 17],
  [16, 31], [17, 4000], [137, 2500], [4096, 5002], [5002, 5002],
  [4999, 5002], [2048, 2048]
]
for (const [a, b] of RANGES) {
  const d = MC.decipherAt(SECRET, enc.subarray(0, MC.HEADER), a)
  const slice = enc.subarray(d.fileStart, MC.HEADER + b + 1)
  const out = Buffer.concat([d.decipher.update(slice), d.decipher.final()]).subarray(d.skip)
  check('range ' + a + '-' + b, out.equals(plain.subarray(a, b + 1)))
}

{
  const d = MC.decipherAt('other-secret', enc.subarray(0, MC.HEADER), 0)
  const out = Buffer.concat([d.decipher.update(enc.subarray(d.fileStart)), d.decipher.final()]).subarray(d.skip)
  check('wrong key does not decrypt', !out.equals(plain))
}

{
  const a = MC.encryptBuffer(SECRET, plain)
  const b = MC.encryptBuffer(SECRET, plain)
  check('iv is random per file', !a.subarray(0, MC.HEADER).equals(b.subarray(0, MC.HEADER)))
}

{
  const e0 = MC.encryptBuffer(SECRET, Buffer.alloc(0))
  const d = MC.decipherAt(SECRET, e0.subarray(0, MC.HEADER), 0)
  const out = Buffer.concat([d.decipher.update(e0.subarray(d.fileStart)), d.decipher.final()]).subarray(d.skip)
  check('empty file round-trips', out.length === 0)
}

console.log(bad ? bad + ' media-crypt check(s) failed' : 'all media-crypt checks pass')
process.exit(bad ? 1 : 0)
