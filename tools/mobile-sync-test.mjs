/* Mobile web app: can you actually chat, and how long does sync really take?
 * A second user sends real messages; we measure when they appear in the UI.
 * ASCII output only.
 */
import http from 'node:http'
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const HOST = '127.0.0.1', PORT = 3221
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const log = s => console.log(s)
const pass = [], fail = []
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name)
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
}

function req (method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const headers = { 'content-type': 'application/json' }
    if (data) headers['content-length'] = Buffer.byteLength(data)
    if (token) headers.authorization = 'Bearer ' + token
    const r = http.request({ host: HOST, port: PORT, path, method, headers }, res => {
      let buf = ''
      res.on('data', c => { buf += c })
      res.on('end', () => {
        let j = null
        try { j = JSON.parse(buf) } catch (e) { j = { raw: buf.slice(0, 120) } }
        resolve({ status: res.statusCode, body: j })
      })
    })
    r.on('error', reject)
    if (data) r.write(data)
    r.end()
  })
}

async function main () {
  const browser = await launch(9229)
  const page = await newPage(browser, { width: 390, height: 844, userAgent: IOS })
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true })
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await page.send('Page.bringToFront')
  await page.send('Input.setIgnoreInputEvents', { ignore: false })
  await goto(page, URL, 2500)

  const tag = Math.floor(Math.random() * 100000)
  const meName = 'mw' + tag, peerName = 'pw' + tag

  log('=== 1) register on the phone ===')
  await page.evaluate("document.querySelectorAll('#a3 .a3-seg button')[1].click(); return 1")
  await sleep(400)
  await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input'), vis = []
    for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
    vis[0].value = 'Mobile User'; vis[1].value = '${meName}'; vis[2].value = 'pass1234'
    for (var i = 0; i < vis.length; i++) vis[i].dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#a3 .a3-btn').click(); return 1
  `)
  for (let i = 0; i < 40; i++) {
    await sleep(250)
    if (await page.evaluate('return !!localStorage.getItem("token")')) break
  }
  check('registered on the phone', await page.evaluate('return !!localStorage.getItem("token")'))
  await sleep(3000)

  log('\n=== 2) the peer opens a chat and says hello ===')
  const peer = await req('POST', '/api/v1/register', { username: peerName, password: 'pass1234', name: 'Peer User' })
  const pt = peer.body.token
  const chat = await req('POST', '/api/v1/chats', { username: meName }, pt)
  const chatId = chat.body && chat.body.id
  check('peer created the chat', !!chatId, chatId || JSON.stringify(chat.body).slice(0, 120))
  await req('POST', '/api/v1/messages', { chatId, text: 'hello from peer' }, pt)

  let appeared = 0
  const t0 = Date.now()
  for (let i = 0; i < 80; i++) {
    const n = await page.evaluate("return document.querySelectorAll('.chat-item').length")
    if (n >= 3) { appeared = Date.now() - t0; break }
    await sleep(100)
  }
  log('  new chat showed up in the list after: ' + (appeared || '>8000') + 'ms')
  check('a new chat arrives without a refresh', appeared > 0 && appeared < 6000, appeared + 'ms')

  log('\n=== 3) open the chat by touch and check the message box ===')
  const box = await page.evaluate(`
    var items = document.querySelectorAll('.chat-item')
    for (var i = 0; i < items.length; i++) {
      if ((items[i].textContent || '').indexOf('Peer User') >= 0) { items[i].click(); return 'opened peer chat' }
    }
    items[0].click(); return 'opened first chat'
  `)
  log('  ' + box)
  await sleep(1500)

  const reach = await page.evaluate(`
    var inp = document.getElementById('input')
    if (!inp) return 'NO INPUT'
    var r = inp.getBoundingClientRect()
    if (r.width < 10 || r.height < 5) return 'INPUT HAS NO SIZE ' + Math.round(r.width) + 'x' + Math.round(r.height)
    var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    var ok = hit === inp || inp.contains(hit)
    return ok ? 'REACHABLE' : ('COVERED BY ' + hit.tagName + '.' + hit.className)
  `)
  log('  message box: ' + reach)
  check('the message box is usable inside a chat', reach === 'REACHABLE', reach)

  log('\n=== 4) type and send with a real touch ===')
  const r = JSON.parse(await page.evaluate(`
    var i = document.getElementById('input').getBoundingClientRect()
    return JSON.stringify({ x: i.left + i.width / 2, y: i.top + i.height / 2 })
  `))
  await page.tap(r.x, r.y)
  await sleep(400)
  const focused = await page.evaluate("return document.activeElement && document.activeElement.id")
  check('tapping the box focuses it', focused === 'input', 'focus=' + focused)

  await page.evaluate(`
    var i = document.getElementById('input')
    i.value = 'salam az mobile'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    return 1
  `)
  await sleep(300)
  const sendBox = await page.evaluate(`
    var s = document.getElementById('send')
    var cs = getComputedStyle(s), r = s.getBoundingClientRect()
    return JSON.stringify({ display: cs.display, x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.round(r.width) })
  `)
  const sb = JSON.parse(sendBox)
  log('  send button: ' + sendBox)
  check('the send button appears when you type', sb.display !== 'none' && sb.w > 10, sb.display)

  const tSend = Date.now()
  if (sb.w > 10) await page.tap(sb.x, sb.y)
  let sentMs = 0
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate("return document.body.innerText.indexOf('salam az mobile') >= 0")
    if (ok) { sentMs = Date.now() - tSend; break }
    await sleep(100)
  }
  log('  my message appeared after: ' + (sentMs || '>6000') + 'ms')
  check('sending by touch works', sentMs > 0, sentMs + 'ms')

  log('\n=== 5) incoming sync speed (the real complaint) ===')
  const deltas = []
  for (let i = 0; i < 6; i++) {
    const text = 'sync-probe-' + i
    const t = Date.now()
    await req('POST', '/api/v1/messages', { chatId, text }, pt)
    let got = 0
    for (let k = 0; k < 100; k++) {
      const ok = await page.evaluate("return document.body.innerText.indexOf('" + text + "') >= 0")
      if (ok) { got = Date.now() - t; break }
      await sleep(50)
    }
    deltas.push(got || 5000)
    log('  #' + i + ': ' + (got ? got + 'ms' : 'NEVER ARRIVED'))
    await sleep(200)
  }
  const good = deltas.filter(d => d < 5000)
  const avg = good.length ? Math.round(good.reduce((a, b) => a + b, 0) / good.length) : -1
  log('  average arrival: ' + avg + 'ms   lost: ' + (deltas.length - good.length) + '/' + deltas.length)
  check('incoming messages arrive live', good.length === deltas.length, (deltas.length - good.length) + ' lost')
  check('incoming sync feels instant', avg >= 0 && avg < 1500, avg + 'ms')

  log('\n=== 6) errors ===')
  const IGNORE = [/icon\.svg/, /401/, /\/api\/v1\/me/]
  const errs = page.errors.filter(e => !IGNORE.some(x => x.test(e)))
  errs.slice(0, 6).forEach(e => log('  ' + e.slice(0, 160)))
  check('no javascript errors', errs.length === 0, errs.length + ' error(s)')

  log('\n================ RESULT ================')
  log('PASS: ' + pass.length + '   FAIL: ' + fail.length)
  fail.forEach(f => log('  FAIL ' + f))
  browser.proc.kill('SIGKILL')
  process.exit(fail.length ? 1 : 0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
