/* How slow is the first load on a phone, really?
 * Measures: cold load -> login screen, login -> chat list, warm reload -> chat list.
 * Also counts every network request the page makes. ASCII output only.
 */
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const log = s => console.log(s)
const pass = [], fail = []
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name)
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
}

async function waitFor (page, expr, budgetMs = 15000, step = 50) {
  const t = Date.now()
  while (Date.now() - t < budgetMs) {
    let ok = false
    try { ok = await page.evaluate('return !!(' + expr + ')') } catch (e) {}
    if (ok) return Date.now() - t
    await sleep(step)
  }
  return -1
}

async function main () {
  const browser = await launch(9230)
  const page = await newPage(browser, { width: 390, height: 844, userAgent: IOS })
  await page.send('Network.setCacheDisabled', { cacheDisabled: true })

  log('=== 1) cold load on a phone (empty cache) ===')
  const t0 = Date.now()
  page.loaded = false
  await page.send('Page.navigate', { url: URL })
  const toLogin = await waitFor(page, "document.querySelector('#a3 .a3-btn')", 20000)
  const coldMs = Date.now() - t0
  log('  login screen ready after: ' + toLogin + 'ms   (total ' + coldMs + 'ms)')
  log('  network requests so far: ' + page.requests.length)
  const js = page.requests.filter(r => /\.js(\?|$)/.test(r)).length
  const css = page.requests.filter(r => /\.css(\?|$)/.test(r)).length
  log('  of which js: ' + js + '   css: ' + css)
  const failed = page.requests.filter(r => /^(4|5)\d\d /.test(r) && !/\/api\/v1\/me/.test(r))
  failed.slice(0, 8).forEach(r => log('  BAD ' + r.slice(0, 120)))
  check('login screen appears fast', toLogin > -1 && toLogin < 4000, toLogin + 'ms')
  check('nothing fails to load', failed.length === 0, failed.length + ' bad response(s)')

  log('\n=== 2) register -> chat list ===')
  const tag = Math.floor(Math.random() * 100000)
  await page.evaluate("document.querySelectorAll('#a3 .a3-seg button')[1].click(); return 1")
  await sleep(400)
  const tReg = Date.now()
  await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input'), vis = []
    for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
    vis[0].value = 'Boot Perf'; vis[1].value = 'bp${tag}'; vis[2].value = 'pass1234'
    for (var i = 0; i < vis.length; i++) vis[i].dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#a3 .a3-btn').click(); return 1
  `)
  const toList = await waitFor(page, "document.querySelectorAll('.chat-item').length > 0", 20000)
  log('  chat list visible after: ' + toList + 'ms   (since submit ' + (Date.now() - tReg) + 'ms)')
  check('chat list arrives quickly after login', toList > -1 && toList < 5000, toList + 'ms')

  log('\n=== 3) warm reload (this is what users feel every day) ===')
  await page.send('Network.setCacheDisabled', { cacheDisabled: false })
  await sleep(1500)
  page.requests.length = 0
  const t2 = Date.now()
  page.loaded = false
  await page.send('Page.navigate', { url: URL })
  const warm = await waitFor(page, "document.querySelectorAll('.chat-item').length > 0", 20000)
  log('  chats on screen after reload: ' + warm + 'ms   (total ' + (Date.now() - t2) + 'ms)')
  log('  requests during warm start: ' + page.requests.length)
  const apiCalls = page.requests.filter(r => /\/api\//.test(r))
  log('  api calls during warm start: ' + apiCalls.length)
  apiCalls.slice(0, 10).forEach(r => log('    ' + r.replace(/^\d+ https?:\/\/[^/]+/, '')))
  check('warm start is snappy', warm > -1 && warm < 2500, warm + 'ms')
  check('warm start does not re-fetch everything', apiCalls.length <= 6, apiCalls.length + ' api calls')

  log('\n=== 4) how heavy is the script payload? ===')
  const heavy = await page.evaluate(`
    var e = performance.getEntriesByType('resource'), tot = 0, n = 0, slow = []
    for (var i = 0; i < e.length; i++) {
      var s = e[i].transferSize || 0
      tot += s; n++
      if (e[i].duration > 120) slow.push(Math.round(e[i].duration) + 'ms ' + e[i].name.split('/').pop())
    }
    return JSON.stringify({ kb: Math.round(tot / 1024), n: n, slow: slow.slice(0, 8) })
  `)
  const h = JSON.parse(heavy)
  log('  transferred: ' + h.kb + 'KB over ' + h.n + ' resources')
  if (h.slow.length) { log('  slowest resources:'); h.slow.forEach(s => log('    ' + s)) }

  log('\n=== 5) errors ===')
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
