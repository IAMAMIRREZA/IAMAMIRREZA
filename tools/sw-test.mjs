/* The offline cache (service worker) broke registration in 12.57.
 * This reproduces the exact user path: open, let the SW take control,
 * reload, register, reload again -- and checks nothing goes white
 * and the session survives. ASCII output only.
 */
import fs from 'node:fs'
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const log = s => console.log(s)
const pass = [], fail = []
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name)
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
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

async function screenState (page) {
  return await page.evaluate(`
    var txt = (document.body.innerText || '').trim()
    var auth = document.querySelector('#a3 .a3-btn')
    var chats = document.querySelectorAll('.chat-item').length
    var visible = 0, all = document.body.getElementsByTagName('*')
    for (var i = 0; i < all.length; i++) {
      var r = all[i].getBoundingClientRect()
      if (r.width > 0 && r.height > 0) visible++
    }
    return JSON.stringify({
      chars: txt.length, visibleNodes: visible,
      loginShown: !!(auth && auth.getBoundingClientRect().height > 0),
      chats: chats, hasToken: !!localStorage.getItem('token')
    })
  `)
}

async function main () {
  const browser = await launch(Number(process.env.CDP_PORT || 9231))
  const page = await newPage(browser, { width: 390, height: 844, userAgent: IOS })

  log('=== 1) first visit, wait for the offline cache to take control ===')
  await goto(page, URL, 2500)
  const controlled = await waitFor(page, "navigator.serviceWorker && navigator.serviceWorker.controller", 15000)
  log('  service worker controlling the page after: ' + controlled + 'ms')
  check('the offline cache installs', controlled > -1, controlled + 'ms')

  log('\n=== 2) reload while the cache is in charge (this is where it broke) ===')
  await goto(page, URL, 3000)
  let st = JSON.parse(await screenState(page))
  log('  screen: ' + JSON.stringify(st))
  check('the page is not blank after a cached reload', st.visibleNodes > 12 && st.chars > 0,
    st.visibleNodes + ' visible nodes, ' + st.chars + ' chars')
  check('the login screen renders', st.loginShown, JSON.stringify(st))

  log('\n=== 3) create an account ===')
  const tag = Math.floor(Math.random() * 100000)
  const uname = 'sw' + tag
  await page.evaluate("document.querySelectorAll('#a3 .a3-seg button')[1].click(); return 1")
  await sleep(400)
  await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input'), vis = []
    for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
    vis[0].value = 'SW User'; vis[1].value = '${uname}'; vis[2].value = 'pass1234'
    for (var i = 0; i < vis.length; i++) vis[i].dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#a3 .a3-btn').click(); return 1
  `)
  const toList = await waitFor(page, "document.querySelectorAll('.chat-item').length > 0", 20000)
  st = JSON.parse(await screenState(page))
  log('  after register: ' + JSON.stringify(st))
  check('registering does not give a white screen', st.visibleNodes > 12 && toList > -1,
    toList > -1 ? toList + 'ms' : 'NO CHAT LIST, visibleNodes=' + st.visibleNodes)
  check('a token is stored', st.hasToken)

  log('\n=== 4) refresh after registering (must stay logged in) ===')
  await goto(page, URL, 3500)
  st = JSON.parse(await screenState(page))
  log('  after refresh: ' + JSON.stringify(st))
  check('refresh does not throw you back to login', !st.loginShown, JSON.stringify(st))
  check('chats are still there after refresh', st.chats > 0, st.chats + ' chats')

  log('\n=== 5) a second refresh, the way a frustrated user does it ===')
  await goto(page, URL, 3500)
  st = JSON.parse(await screenState(page))
  log('  after second refresh: ' + JSON.stringify(st))
  check('still logged in on a second refresh', !st.loginShown && st.chats > 0, JSON.stringify(st))

  log('\n=== 6) the upgrade path (this is what broke 12.57) ===')
  /* An unversioned file must NEVER be served stale, or an update mixes
     old and new code and the app goes white. */
  const probe = process.cwd() + '/public/__swprobe.js'
  fs.writeFileSync(probe, 'window.__swProbe = "OLD"\n')
  const readProbe = async () => await page.evaluate(`
    return fetch('/__swprobe.js?cachebust=' + 0).then(function (r) { return r.text() })
  `)
  const first = await readProbe()
  log('  before the "deploy": ' + first.trim())
  fs.writeFileSync(probe, 'window.__swProbe = "NEW"\n')
  await sleep(300)
  const second = await readProbe()
  log('  after the "deploy":  ' + second.trim())
  check('an updated file is never served from stale cache', second.indexOf('NEW') > -1, second.trim())

  /* A versioned file may be cached forever - that is the whole point. */
  const vFirst = await page.evaluate("return fetch('/__swprobe.js?v=1').then(function (r) { return r.text() })")
  fs.writeFileSync(probe, 'window.__swProbe = "CHANGED"\n')
  await sleep(300)
  const vSecond = await page.evaluate("return fetch('/__swprobe.js?v=1').then(function (r) { return r.text() })")
  log('  versioned url, first: ' + vFirst.trim() + ' | second: ' + vSecond.trim())
  check('a versioned file is cached (that is the speed win)', vSecond.trim() === vFirst.trim(), vSecond.trim())
  try { fs.unlinkSync(probe) } catch (e) {}

  log('\n=== 7) errors ===')
  const IGNORE = [/icon\.svg/, /401/, /\/api\/v1\/me/]
  const errs = page.errors.filter(e => !IGNORE.some(x => x.test(e)))
  errs.slice(0, 8).forEach(e => log('  ' + e.slice(0, 170)))
  check('no javascript errors', errs.length === 0, errs.length + ' error(s)')

  log('\n================ RESULT ================')
  log('PASS: ' + pass.length + '   FAIL: ' + fail.length)
  fail.forEach(f => log('  FAIL ' + f))
  browser.proc.kill('SIGKILL')
  process.exit(fail.length ? 1 : 0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
