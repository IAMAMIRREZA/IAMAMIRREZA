#!/usr/bin/env node
'use strict'
/**
 * Media key helper.
 *
 * Uploads are stored encrypted with the key in `.secret`. If an installation
 * is moved without that file, the server generates a new key and every older
 * photo, voice clip and document turns into noise -- the client reports that
 * the media failed to load. Older keys listed in `.secret.keys` are tried as
 * well, and this tool manages that list.
 *
 *   node tools/mediakey.js check              # how many files open, and with what
 *   node tools/mediakey.js import <oldsecret> # remember an old key
 *   node tools/mediakey.js import-file <path> # remember the key inside a file
 *   node tools/mediakey.js rekey              # re-encrypt everything with the current key
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const MC = require(path.join(root, 'media-crypt.js'))
const secretFile = path.join(root, '.secret')
const keysFile = path.join(root, '.secret.keys')
const uploads = path.join(root, 'uploads')

function primary () {
  try {
    return fs.readFileSync(secretFile, 'utf8')
  } catch (e) {
    console.error('No .secret next to server.js -- start the server once first.')
    process.exit(1)
  }
}

function extras () {
  try {
    return fs.readFileSync(keysFile, 'utf8')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(s => s && s[0] !== '#')
  } catch (e) {
    return []
  }
}

function looksLikeFile (b) {
  if (!b || b.length < 4) return false
  const hex = b.subarray(0, 12).toString('hex')
  const ascii = b.subarray(0, 12).toString('latin1')
  return hex.startsWith('ffd8ff') ||
    hex.startsWith('89504e470d0a1a0a') ||
    hex.startsWith('1a45dfa3') ||
    hex.startsWith('1f8b') ||
    hex.startsWith('fffb') || hex.startsWith('fff3') || hex.startsWith('fffa') ||
    ascii.startsWith('GIF8') || ascii.startsWith('RIFF') || ascii.startsWith('OggS') ||
    ascii.startsWith('%PDF') || ascii.startsWith('ID3') || ascii.startsWith('Rar!') ||
    ascii.startsWith('7z') || ascii.startsWith('fLaC') || ascii.startsWith('#!AMR') ||
    ascii.startsWith('PK\u0003\u0004') ||
    (b.length > 8 && ['ftyp', 'free', 'moov', 'mdat'].indexOf(b.subarray(4, 8).toString('latin1')) > -1)
}

function headOf (full) {
  const fd = fs.openSync(full, 'r')
  const head = Buffer.alloc(MC.HEADER)
  const n = fs.readSync(fd, head, 0, MC.HEADER, 0)
  fs.closeSync(fd)
  return head.subarray(0, n)
}

function opensWith (full, head, key) {
  try {
    const probe = MC.decipherAt(key, head, 0)
    const fd = fs.openSync(full, 'r')
    const raw = Buffer.alloc(64)
    const n = fs.readSync(fd, raw, 0, 64, probe.fileStart)
    fs.closeSync(fd)
    return looksLikeFile(probe.decipher.update(raw.subarray(0, n)))
  } catch (e) {
    return false
  }
}

function survey () {
  const keys = [primary()].concat(extras())
  const rows = []
  let plain = 0
  let current = 0
  let older = 0
  let broken = 0
  for (const name of fs.readdirSync(uploads)) {
    const full = path.join(uploads, name)
    let st
    try { st = fs.statSync(full) } catch (e) { continue }
    if (!st.isFile()) continue
    const head = headOf(full)
    if (!MC.isEncrypted(head)) { plain++; continue }
    let hit = -1
    for (let i = 0; i < keys.length; i++) {
      if (opensWith(full, head, keys[i])) { hit = i; break }
    }
    if (hit === 0) current++
    else if (hit > 0) older++
    else { broken++; rows.push(name) }
  }
  return { keys, plain, current, older, broken, rows }
}

const cmd = (process.argv[2] || 'check').toLowerCase()

if (cmd === 'check') {
  const s = survey()
  console.log('Keys known         : ' + s.keys.length + ' (1 current' +
    (s.keys.length > 1 ? ', ' + (s.keys.length - 1) + ' older' : '') + ')')
  console.log('Stored unencrypted : ' + s.plain)
  console.log('Opens with current : ' + s.current)
  console.log('Opens with older   : ' + s.older)
  console.log('Cannot be opened   : ' + s.broken)
  if (s.broken) {
    console.log('')
    console.log('These files were encrypted by an installation whose .secret is not here:')
    for (const n of s.rows.slice(0, 12)) console.log('  ' + n)
    if (s.rows.length > 12) console.log('  ... and ' + (s.rows.length - 12) + ' more')
    console.log('')
    console.log('Find the old .secret and run:  node tools/mediakey.js import <its contents>')
  } else {
    console.log('')
    console.log('Every stored file can be served.')
  }
} else if (cmd === 'import' || cmd === 'import-file') {
  let key = process.argv[3] || ''
  if (cmd === 'import-file') {
    try {
      key = fs.readFileSync(key, 'utf8')
    } catch (e) {
      console.error('Cannot read ' + process.argv[3])
      process.exit(1)
    }
  }
  key = String(key).trim()
  if (key.length < 16) {
    console.error('That does not look like a key. Pass the contents of the old .secret file.')
    process.exit(1)
  }
  const have = extras()
  if (key === primary().trim() || have.indexOf(key) > -1) {
    console.log('That key is already known.')
  } else {
    fs.appendFileSync(keysFile, (have.length ? '' : '# Older media keys, one per line.\n') + key + '\n', 'utf8')
    console.log('Remembered. Restart the server, then run "check".')
  }
} else if (cmd === 'rekey') {
  const s = survey()
  const key = s.keys[0]
  let done = 0
  let skipped = 0
  for (const name of fs.readdirSync(uploads)) {
    const full = path.join(uploads, name)
    let st
    try { st = fs.statSync(full) } catch (e) { continue }
    if (!st.isFile()) continue
    const head = headOf(full)
    if (!MC.isEncrypted(head)) { skipped++; continue }
    let hit = null
    for (const k of s.keys) {
      if (opensWith(full, head, k)) { hit = k; break }
    }
    if (!hit || hit === key) { skipped++; continue }
    const probe = MC.decipherAt(hit, head, 0)
    const body = fs.readFileSync(full).subarray(MC.HEADER)
    const plain = Buffer.concat([probe.decipher.update(body), probe.decipher.final()])
    const enc = MC.encryptBuffer(key, plain)
    fs.writeFileSync(full + '.new', enc)
    fs.renameSync(full + '.new', full)
    done++
  }
  console.log('Re-encrypted ' + done + ' file(s) with the current key; ' + skipped + ' needed nothing.')
  console.log('The older keys can now be dropped from .secret.keys.')
} else {
  console.log('Commands: check | import <key> | import-file <path> | rekey')
}
