/*
 * ============================================================
 *
 * ============================================================
 */
'use strict'
const crypto = require('crypto')

const MAGIC = Buffer.from('MRX1', 'ascii')
const HEADER = 24          /* 4 magic + 1 version + 3 reserved + 16 iv */
const IV_AT = 8
const BLOCK = 16

function keyFrom (secret) {
  return crypto.createHash('sha256').update('media:' + String(secret || '')).digest()
}

function isEncrypted (head) {
  return !!head && head.length >= HEADER && head.subarray(0, 4).equals(MAGIC)
}

function counterAt (iv, n) {
  const c = Buffer.from(iv)
  let add = n
  for (let i = BLOCK - 1; i >= 0 && add > 0; i--) {
    const v = c[i] + (add % 256)
    c[i] = v & 0xff
    add = Math.floor(add / 256) + (v > 0xff ? 1 : 0)
  }
  return c
}

function encryptStream (secret) {
  const iv = crypto.randomBytes(BLOCK)
  const head = Buffer.alloc(HEADER)
  MAGIC.copy(head, 0)
  head[4] = 1
  iv.copy(head, IV_AT)
  return { header: head, cipher: crypto.createCipheriv('aes-256-ctr', keyFrom(secret), iv) }
}

function encryptBuffer (secret, buf) {
  const e = encryptStream(secret)
  return Buffer.concat([e.header, e.cipher.update(buf), e.cipher.final()])
}

function decipherAt (secret, header, plainStart) {
  const iv = header.subarray(IV_AT, IV_AT + BLOCK)
  const block = Math.floor(plainStart / BLOCK)
  return {
    decipher: crypto.createDecipheriv('aes-256-ctr', keyFrom(secret), counterAt(iv, block)),
    skip: plainStart - block * BLOCK,
    fileStart: HEADER + block * BLOCK
  }
}

module.exports = { MAGIC, HEADER, isEncrypted, encryptStream, encryptBuffer, decipherAt, keyFrom }
