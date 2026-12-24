/* Measures real end-to-end sync latency and per-request speed.
 * No browser: this isolates the transport itself.
 * ASCII output only.
 */
import http from 'node:http'

const HOST = process.env.SYNC_HOST || '127.0.0.1'
const PORT = Number(process.env.SYNC_PORT || 3221)
const log = s => console.log(s)
const now = () => Number(process.hrtime.bigint() / 1000000n)

function req (method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const headers = { 'content-type': 'application/json' }
    if (data) headers['content-length'] = Buffer.byteLength(data)
    if (token) headers.authorization = 'Bearer ' + token
    const t0 = now()
    const r = http.request({ host: HOST, port: PORT, path, method, headers }, res => {
      let buf = ''
      res.on('data', c => { buf += c })
      res.on('end', () => {
        let j = null
        try { j = JSON.parse(buf) } catch (e) { j = { raw: buf.slice(0, 120) } }
        resolve({ status: res.statusCode, body: j, ms: now() - t0 })
      })
    })
    r.on('error', reject)
    if (data) r.write(data)
    r.end()
  })
}

/* Open an SSE stream and call onEvent for every frame. */
function openStream (token, onEvent) {
  return new Promise((resolve, reject) => {
    const r = http.request({
      host: HOST, port: PORT, method: 'GET',
      path: '/api/v1/events?token=' + encodeURIComponent(token),
      headers: { accept: 'text/event-stream' }
    }, res => {
      let buf = ''
      res.on('data', c => {
        buf += c
        let i
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, i); buf = buf.slice(i + 2)
          const line = frame.split('\n').find(l => l.indexOf('data:') === 0)
          if (!line) continue
          try { onEvent(JSON.parse(line.slice(5).trim()), now()) } catch (e) {}
        }
      })
      resolve({ res, req: r })
    })
    r.on('error', reject)
    r.end()
  })
}

const pct = (arr, p) => {
  const s = arr.slice().sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * p))]
}

async function main () {
  const tag = Math.floor(Math.random() * 100000)
  const A = 'sa' + tag, B = 'sb' + tag

  log('=== 1) account + boot round trips ===')
  const ra = await req('POST', '/api/v1/register', { username: A, password: 'pass1234', name: 'Sync A' })
  const rb = await req('POST', '/api/v1/register', { username: B, password: 'pass1234', name: 'Sync B' })
  if (!ra.body.token || !rb.body.token) { log('  register failed: ' + JSON.stringify(ra.body).slice(0, 200)); process.exit(2) }
  log('  register: ' + ra.ms + 'ms')
  const ta = ra.body.token, tb = rb.body.token

  /* what the app does every single time it starts */
  const t0 = now()
  const me = await req('GET', '/api/v1/me', null, ta)
  const chats = await req('GET', '/api/v1/chats', null, ta)
  const bootMs = now() - t0
  log('  me: ' + me.ms + 'ms   chats: ' + chats.ms + 'ms')
  log('  BOOT (sequential round trips): ' + bootMs + 'ms  over ' + 2 + ' requests')

  const boot = await req('GET', '/api/v1/boot', null, ta)
  const hasBoot = boot.status === 200 && boot.body && boot.body.ok !== false && !boot.body.unsupported
  log('  combined boot endpoint: ' + (hasBoot ? 'present, ' + boot.ms + 'ms' : 'MISSING (app pays for every trip separately)'))

  log('\n=== 2) plain request latency (30 samples) ===')
  const lat = []
  for (let i = 0; i < 30; i++) lat.push((await req('GET', '/api/v1/health', null, ta)).ms)
  log('  health  p50=' + pct(lat, 0.5) + 'ms  p95=' + pct(lat, 0.95) + 'ms  max=' + Math.max(...lat) + 'ms')

  log('\n=== 3) end-to-end sync: A sends -> B receives ===')
  const chat = await req('POST', '/api/v1/chats', { username: B }, ta)
  const chatId = chat.body && (chat.body.id || (chat.body.chat && chat.body.chat.id))
  if (!chatId) { log('  could not create chat: ' + JSON.stringify(chat.body).slice(0, 200)); process.exit(2) }
  log('  chat created in ' + chat.ms + 'ms')

  const inbox = new Map()
  let received = null
  await openStream(tb, (ev, at) => {
    if (ev && ev.t === 'msg.new' && ev.d && ev.d.message) {
      inbox.set(ev.d.message.text, at)
      if (received) received(ev.d.message.text)
    }
  })
  await new Promise(r => setTimeout(r, 600)) /* let the stream settle */

  const deltas = [], sendMs = []
  for (let i = 0; i < 10; i++) {
    const text = 'ping-' + tag + '-' + i
    const waiter = new Promise(res => { received = t => { if (t === text) res() } })
    const sentAt = now()
    const s = await req('POST', '/api/v1/messages', { chatId, text }, ta)
    sendMs.push(s.ms)
    const timed = await Promise.race([waiter.then(() => true), new Promise(r => setTimeout(() => r(false), 5000))])
    if (!timed) { log('  #' + i + ' NEVER ARRIVED within 5s'); deltas.push(5000); continue }
    deltas.push(inbox.get(text) - sentAt)
    await new Promise(r => setTimeout(r, 120))
  }
  log('  send accepted  p50=' + pct(sendMs, 0.5) + 'ms  max=' + Math.max(...sendMs) + 'ms')
  log('  DELIVERY A->B  p50=' + pct(deltas, 0.5) + 'ms  p95=' + pct(deltas, 0.95) + 'ms  max=' + Math.max(...deltas) + 'ms')
  const lost = deltas.filter(d => d >= 5000).length
  log('  lost: ' + lost + '/10')

  log('\n=== 4) history fetch ===')
  const h = await req('GET', '/api/v1/messages?chatId=' + chatId + '&limit=60', null, tb)
  const count = h.body && h.body.messages ? h.body.messages.length : -1
  log('  history of ' + count + ' messages: ' + h.ms + 'ms')

  log('\n================ SUMMARY ================')
  log('boot round trips  : ' + bootMs + 'ms' + (hasBoot ? '' : '  <-- can be one call instead of two'))
  log('request latency   : p50 ' + pct(lat, 0.5) + 'ms')
  log('sync A->B         : p50 ' + pct(deltas, 0.5) + 'ms, max ' + Math.max(...deltas) + 'ms, lost ' + lost)
  process.exit(0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
