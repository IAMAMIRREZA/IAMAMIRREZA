/* harness: runs the real Worker code against an in-memory SQLite that mimics D1,
   so register/login failures show their true error instead of a blind 500. */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import worker from './src/index.js'

const db = new DatabaseSync(':memory:')
db.exec(fs.readFileSync('./schema.sql', 'utf8'))

/* reproduce the damage the 12.45 build left on the live database */
if (process.env.LEGACY !== '0') {
  try {
    db.exec('CREATE UNIQUE INDEX users_name_ci ON users (lower(name))')
    console.log('[setup] legacy unique index on lower(name) created')
  } catch (e) { console.log('[setup] index failed:', e.message) }
}

function prepare (sql) {
  let params = []
  const api = {
    bind (...a) { params = a; return api },
    async first () {
      const r = db.prepare(sql).get(...params)
      return r === undefined ? null : r
    },
    async run () {
      const r = db.prepare(sql).run(...params)
      return { success: true, meta: { changes: r.changes, last_row_id: r.lastInsertRowid } }
    },
    async all () {
      return { results: db.prepare(sql).all(...params), success: true }
    }
  }
  return api
}

const env = {
  DB: {
    prepare,
    async batch (list) {
      const out = []
      for (const s of list) out.push(await (s.all ? s.all() : s.run()))
      return out
    }
  },
  TOKEN_SECRET: 'test-secret',
  APP_VERSION: '12.50.0'
}

const ctx = { waitUntil () {}, passThroughOnException () {} }

async function call (path, body) {
  const req = new Request('https://test.local' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  let res, text
  try {
    res = await worker.fetch(req, env, ctx)
    text = await res.text()
  } catch (e) {
    console.log('THROWN  ' + path + '  ->  ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e))
    return null
  }
  console.log(String(res.status).padEnd(4) + path + '  ' + text.slice(0, 240))
  try { return JSON.parse(text) } catch (e) { return null }
}

console.log('--- register / login matrix ---')
await call('/api/v1/register', { username: 'ali90', password: 'pass1234', name: 'علی' })
await call('/api/v1/register', { username: 'sara90', password: 'pass1234', name: 'علی' })
await call('/api/v1/register', { username: 'ali90', password: 'pass1234', name: 'دیگری' })
await call('/api/v1/register', { name: 'nativeonly', pass: 'pass1234' })
await call('/api/v1/register', { name: 'nativeonly', pass: 'pass1234' })
await call('/api/v1/login', { username: 'ali90', password: 'pass1234' })
await call('/api/v1/login', { username: 'علی', password: 'pass1234' })
await call('/api/v1/login', { name: 'nativeonly', pass: 'pass1234' })
await call('/api/v1/login', { username: 'ali90', password: 'wrong' })
await call('/api/v1/login', { username: 'ghost', password: 'x' })

console.log('--- GET /api/dbcheck ---')
{
  const res = await worker.fetch(new Request('https://test.local/api/dbcheck'), env, ctx)
  console.log(res.status, (await res.text()).slice(0, 700))
}

console.log('--- indexes left on users ---')
console.log(db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='users'").all())
console.log('--- rows ---')
console.log(db.prepare('SELECT id, name, username FROM users').all())
