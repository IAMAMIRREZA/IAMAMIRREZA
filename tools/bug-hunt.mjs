/* Bug hunt for the round after 12.58:
 *   - poll voting on the web app
 *   - the floating "pending sync" pill
 *   - layout after resizing the window
 *   - how long the screen stays blank on first load
 * ASCII output only.
 */
import http from 'node:http'
import { launch, newPage, goto, sleep } from './cdp.mjs'

const HOST = process.env.SYNC_HOST || '127.0.0.1'
const PORT = Number(process.env.SYNC_PORT || 3221)
const BASE = 'http://' + HOST + ':' + PORT + '/'
const DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
const log = s => console.log(s)
const pass = [], fail = []
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name)
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
}

function req (method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const r = http.request({ host: HOST, port: PORT, path, method,
      headers: Object.assign({ 'content-type': 'application/json' },
        data ? { 'content-length': Buffer.byteLength(data) } : {},
        token ? { authorization: 'Bearer ' + token } : {}) },
      res => {
        let s = ''
        res.on('data', c => { s += c })
        res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(s || '{}') }) } catch (e) { resolve({ status: res.statusCode, body: s }) } })
      })
    r.on('error', reject)
    if (data) r.write(data)
    r.end()
  })
}

async function waitFor (page, expr, budgetMs = 15000) {
  const t = Date.now()
  while (Date.now() - t < budgetMs) {
    let ok = false
    try { ok = await page.evaluate('return !!(' + expr + ')') } catch (e) {}
    if (ok) return Date.now() - t
    await sleep(50)
  }
  return -1
}

async function main () {
  const tag = Math.floor(Math.random() * 100000)
  const uname = 'bh' + tag

  log('=== setup: an account and a poll, straight through the api ===')
  const reg = await req('POST', '/api/register', { username: uname, name: 'Bug Hunt', password: 'pass1234' })
  const token = reg.body.token
  log('  register status ' + reg.status + ', token ' + (token ? 'yes' : 'NO'))
  const sync = await req('GET', '/api/sync', null, token)
  const chats = sync.body.chats || []
  const chatId = (chats[0] || {}).id
  log('  chats: ' + chats.length + ', using ' + chatId)
  const made = await req('POST', '/api/messages', {
    chatId: chatId,
    poll: { question: 'poll probe ' + tag, options: ['one', 'two', 'three'] }
  }, token)
  const seq = (made.body.message || made.body).seq
  log('  poll created, seq ' + seq + ' (status ' + made.status + ')')
  check('the api can create a poll', !!seq, 'seq ' + seq)

  const browser = await launch(Number(process.env.CDP_PORT || 9233))
  const page = await newPage(browser, { width: 1280, height: 820, userAgent: DESK })

  log('\n=== 1) how long is the screen blank on first load ===')
  const t0 = Date.now()
  await goto(page, BASE, 1200)
  const painted = await waitFor(page, "(document.body.innerText || '').trim().length > 0", 20000)
  const fcp = await page.evaluate(`
    var e = performance.getEntriesByType('paint')
    var f = 0
    for (var i = 0; i < e.length; i++) if (e[i].name === 'first-contentful-paint') f = Math.round(e[i].startTime)
    return String(f)
  `)
  log('  first contentful paint: ' + fcp + 'ms, first readable text after: ' + painted + 'ms (wall ' + (Date.now() - t0) + 'ms)')
  check('something is on screen within 1.5s', Number(fcp) > 0 && Number(fcp) < 1500, fcp + 'ms')

  log('\n=== 2) sign in and open the chat with the poll ===')
  await page.evaluate("localStorage.setItem('token', '" + token + "'); return 1")
  await goto(page, BASE, 2500)
  const listed = await waitFor(page, "document.querySelectorAll('.chat-item').length > 0", 20000)
  check('chat list loads with a stored session', listed > -1, listed + 'ms')
  await page.evaluate("document.querySelectorAll('.chat-item')[0].click(); return 1")
  const pollUp = await waitFor(page, "document.querySelectorAll('.po-opt, .poll-opt, .poll .po-body').length > 0", 20000)
  const pollInfo = await page.evaluate(`
    var box = document.querySelector('.poll')
    var rows = document.querySelectorAll('.poll .po-body')
    return JSON.stringify({ hasPoll: !!box, rows: rows.length,
      rowClass: rows[0] ? rows[0].parentNode.className : '' })
  `)
  log('  poll in the page: ' + pollInfo + ' (after ' + pollUp + 'ms)')
  check('the poll renders in the chat', JSON.parse(pollInfo).rows > 0, pollInfo)

  log('\n=== 3) vote by actually clicking the option ===')
  const before = await req('GET', '/api/messages?chatId=' + encodeURIComponent(chatId) + '&limit=50', null, token)
  const findPoll = b => ((b.messages || []).find(m => m.seq === seq) || {}).poll || {}
  log('  votes before: ' + (findPoll(before.body).total || 0))
  const clicked = await page.evaluate(`
    var polls = document.querySelectorAll('.poll')
    if (!polls.length) return 'no rows'
    var mine = polls[polls.length - 1]
    mine.scrollIntoView({ block: 'center' })
    var rows = mine.querySelectorAll('.po-body')
    if (!rows.length) return 'no rows'
    var row = rows[0].parentNode
    var r = row.getBoundingClientRect()
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    var chain = [], n = top
    while (n && chain.length < 5) { chain.push(n.tagName + '.' + (n.className || '')); n = n.parentNode }
    row.click()
    return JSON.stringify({ topElement: chain[0], chain: chain, rect: Math.round(r.width) + 'x' + Math.round(r.height) })
  `)
  log('  click target: ' + clicked)
  await sleep(1500)
  const after = await req('GET', '/api/messages?chatId=' + encodeURIComponent(chatId) + '&limit=50', null, token)
  const total = findPoll(after.body).total || 0
  log('  votes after: ' + total)
  check('clicking a poll option records the vote', total > 0, total + ' vote(s)')
  const pollDiag = await page.evaluate(`
    var ps = document.querySelectorAll('.poll')
    var mine = ps[ps.length - 1]
    if (!mine) return JSON.stringify({ found: false })
    return JSON.stringify({ found: true,
      q: (mine.querySelector('.poll-q') || {}).textContent || '',
      optClasses: [].map.call(mine.querySelectorAll('.poll-opt'), function (o) { return o.className }),
      pcts: [].map.call(mine.querySelectorAll('.po-pct'), function (o) { return o.textContent }) })
  `)
  log('  last poll after voting: ' + pollDiag)
  const uiPct = await page.evaluate("var ps = document.querySelectorAll('.poll'); var mine = ps[ps.length - 1]; var p = mine ? mine.querySelector('.po-pct') : null; return p ? p.textContent : ''")
  check('the poll shows the result after voting', String(uiPct).trim().length > 0, 'percent text: "' + uiPct + '"')

  log('\n=== 4) the floating "pending sync" pill ===')
  await waitFor(page, "typeof window.tg20Pending === 'function'", 20000)
  const pill = await page.evaluate(`
    localStorage.setItem('tg20.outbox', JSON.stringify([{ id: 'probe1', t: 'pref', d: {}, at: Date.now() }]))
    window.tg20Pending()
    var e = document.querySelector('.tg20-pending')
    if (!e) return JSON.stringify({ found: false })
    var s = getComputedStyle(e), r = e.getBoundingClientRect()
    return JSON.stringify({ found: true, position: s.position, bottom: s.bottom, zIndex: s.zIndex,
      bg: s.backgroundColor, radius: s.borderRadius,
      rect: Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height),
      insideViewport: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 })
  `)
  const pillDiag = await page.evaluate("return JSON.stringify({ paint: typeof window.tg20Pending, flush: typeof window.tg20Flush, outbox: localStorage.getItem('tg20.outbox'), nodes: document.querySelectorAll('.tg20-pending').length })")
  log('  pill diagnostics: ' + pillDiag)
  log('  pill: ' + pill)
  const pj = JSON.parse(pill)
  check('the pending pill is anchored, not floating loose', pj.found && pj.position === 'fixed', pill)
  check('the pending pill actually looks like a pill', pj.found && pj.radius && pj.radius !== '0px' && pj.bg !== 'rgba(0, 0, 0, 0)', pill)
  await page.evaluate("localStorage.removeItem('tg20.outbox'); return 1")

  log('\n=== 5) resizing the window ===')
  await goto(page, BASE, 2500)
  await waitFor(page, "document.querySelectorAll('.chat-item').length > 0", 20000)
  const metrics = async () => JSON.parse(await page.evaluate(`
    var side = document.querySelector('#sidebar'), pane = document.querySelector('.chat-pane, #chat-pane')
    var comp = document.querySelector('#composer')
    var sr = side ? side.getBoundingClientRect() : null
    var pr = pane ? pane.getBoundingClientRect() : null
    var cr = comp ? comp.getBoundingClientRect() : null
    return JSON.stringify({
      w: window.innerWidth,
      narrow: document.body.className.indexOf('narrow') > -1,
      sidebar: sr ? Math.round(sr.width) : -1,
      pane: pr ? Math.round(pr.width) : -1,
      overflowRight: pr ? Math.round(pr.right - window.innerWidth) : 0,
      composerWithin: cr ? Math.round(cr.right) <= window.innerWidth + 1 : true
    })
  `))
  const wide1 = await metrics()
  log('  at 1280: ' + JSON.stringify(wide1))
  await page.send('Emulation.setDeviceMetricsOverride', { width: 600, height: 820, deviceScaleFactor: 1, mobile: false })
  await sleep(900)
  const small = await metrics()
  log('  at 600:  ' + JSON.stringify(small))
  check('narrow layout switches on when the window shrinks', small.narrow, JSON.stringify(small))
  check('nothing overflows to the right when narrow', small.overflowRight <= 1 && small.composerWithin, JSON.stringify(small))
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false })
  await sleep(900)
  const wide2 = await metrics()
  log('  back at 1280: ' + JSON.stringify(wide2))
  check('wide layout comes back after resizing back', !wide2.narrow, JSON.stringify(wide2))
  check('the sidebar returns to its old width', Math.abs(wide2.sidebar - wide1.sidebar) <= 2,
    'was ' + wide1.sidebar + ', now ' + wide2.sidebar)

  log('\n=== 6) errors ===')
  const IGNORE = [/icon\.svg/, /401/, /\/api\/v1\/me/, /uploads\//]
  const errs = page.errors.filter(e => !IGNORE.some(x => x.test(e)))
  errs.slice(0, 10).forEach(e => log('  ' + e.slice(0, 170)))
  check('no javascript errors', errs.length === 0, errs.length + ' error(s)')

  log('\n================ RESULT ================')
  log('PASS: ' + pass.length + '   FAIL: ' + fail.length)
  fail.forEach(f => log('  FAIL ' + f))
  browser.proc.kill('SIGKILL')
  process.exit(0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
