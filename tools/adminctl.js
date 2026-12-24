#!/usr/bin/env node
'use strict'
/**
 * Offline account tool.
 *
 * Passwords are kept as salted scrypt digests, so an existing password cannot
 * be read back by anyone. This tool sets a new one instead, and grants or
 * removes the super admin role, straight in the database file. Stop the server
 * first so the two do not write over each other.
 *
 *   node tools/adminctl.js list
 *   node tools/adminctl.js passwd iamamir 'new-password'
 *   node tools/adminctl.js super iamamirrz
 *   node tools/adminctl.js unsuper someone
 *   node tools/adminctl.js unban someone
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const root = path.resolve(__dirname, '..')
const file = process.env.DB_FILE || path.join(root, 'data.json')

const hashPass = (password, salt) =>
  crypto.scryptSync(String(password), salt, 32).toString('hex')

function load () {
  if (!fs.existsSync(file)) {
    console.error('No database at ' + file + ' -- start the server once first.')
    process.exit(1)
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function save (db) {
  const backup = file + '.bak'
  try { fs.copyFileSync(file, backup) } catch (e) { }
  fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8')
  console.log('Saved. The previous file is kept as ' + path.basename(backup) + '.')
}

function find (db, name) {
  const want = String(name || '').trim().toLowerCase().replace(/^@/, '')
  const hit = (db.users || []).find(u => String(u.username || '').toLowerCase() === want)
  if (!hit) {
    console.error('No account called "' + name + '". Run "list" to see them all.')
    process.exit(1)
  }
  return hit
}

const cmd = (process.argv[2] || 'list').toLowerCase()
const arg1 = process.argv[3]
const arg2 = process.argv[4]
const db = load()

if (cmd === 'list') {
  const rows = (db.users || []).map(u => ({
    username: u.username,
    name: u.name,
    role: u.superAdmin ? 'super admin' : 'member',
    banned: !!u.banned,
    scheme: String(u.passHash || '').length === 64 ? 'scrypt' : 'legacy'
  }))
  console.log('Database: ' + file)
  console.table(rows)
  console.log('A "legacy" account is accepted on sign-in and upgraded automatically.')
} else if (cmd === 'passwd') {
  if (!arg1 || !arg2) {
    console.error("Usage: node tools/adminctl.js passwd <username> '<new password>'")
    process.exit(1)
  }
  if (String(arg2).length < 8) {
    console.error('Pick at least 8 characters.')
    process.exit(1)
  }
  const u = find(db, arg1)
  u.salt = crypto.randomBytes(16).toString('hex')
  u.passHash = hashPass(arg2, u.salt)
  u.passChangedAt = Date.now()
  u.tokenVersion = (u.tokenVersion || 0) + 1
  save(db)
  console.log('The password for "' + u.username + '" was replaced. Every old session is signed out.')
} else if (cmd === 'super' || cmd === 'unsuper') {
  if (!arg1) {
    console.error('Usage: node tools/adminctl.js ' + cmd + ' <username>')
    process.exit(1)
  }
  const u = find(db, arg1)
  u.superAdmin = cmd === 'super'
  save(db)
  console.log('"' + u.username + '" is now ' + (u.superAdmin ? 'a super admin' : 'an ordinary member') + '.')
} else if (cmd === 'unban') {
  const u = find(db, arg1)
  u.banned = false
  u.banReason = null
  u.bannedAt = null
  save(db)
  console.log('"' + u.username + '" can sign in again.')
} else {
  console.log('Commands: list | passwd <user> <password> | super <user> | unsuper <user> | unban <user>')
}
