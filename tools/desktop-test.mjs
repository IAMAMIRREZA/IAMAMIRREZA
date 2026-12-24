/* Desktop harness: connection state machine, music player, speed.
 * ASCII output only.
 */
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
const log = s => console.log(s)
const pass = [], fail = []
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name)
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
}
const pill = page => page.evaluate(`
  var p = document.getElementById('conn-pill')
  if (!p) return 'NO PILL'
  var cs = getComputedStyle(p)
  var shown = p.classList.contains('on') && parseFloat(cs.opacity) > 0.05
  return (shown ? 'SHOWING' : 'hidden') + '|' + p.querySelector('.cp-tx').textContent + '|op=' + (+cs.opacity).toFixed(2)
`)

async function main () {
  const browser = await launch(9225)
  const page = await newPage(browser, { width: 1280, height: 820, userAgent: DESKTOP })
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false })

  log('=== 1) boot speed ===')
  const t0 = Date.now()
  await goto(page, URL, 800)
  let ready = false
  for (let i = 0; i < 60; i++) {
    ready = await page.evaluate("return document.querySelectorAll('#a3 .a3-seg button').length >= 2")
    if (ready) break
    await sleep(150)
  }
  const bootMs = Date.now() - t0
  log('  login screen interactive after: ' + bootMs + 'ms')
  check('login screen ready quickly', ready && bootMs < 8000, bootMs + 'ms')

  const uname = 'dsk' + Math.floor(Math.random() * 100000)
  await page.evaluate("document.querySelectorAll('#a3 .a3-seg button')[1].click(); return 1")
  await sleep(400)
  const tLogin = Date.now()
  await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input'), vis = []
    for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
    vis[0].value = 'Desk User'; vis[1].value = '${uname}'; vis[2].value = 'pass1234'
    for (var i = 0; i < vis.length; i++) vis[i].dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#a3 .a3-btn').click(); return 1
  `)
  for (let i = 0; i < 40; i++) {
    await sleep(250)
    if (await page.evaluate('return !!localStorage.getItem("token")')) break
  }
  const loginMs = Date.now() - tLogin
  log('  login round trip: ' + loginMs + 'ms')
  check('login completes fast', loginMs < 6000, loginMs + 'ms')
  await sleep(3000)

  log('\n=== 2) idle: nothing should be on screen ===')
  const idle = await pill(page)
  log('  pill: ' + idle)
  check('no indicator while everything is fine', idle.indexOf('SHOWING') < 0, idle)
  const banners = await page.evaluate("return document.querySelectorAll('.net-banner').length")
  check('only one network indicator exists', banners === 0, 'extra banners=' + banners)

  log('\n=== 3) a brief hiccup must not flash the indicator ===')
  await page.evaluate("window.__conn.set('connecting'); return 1")
  await sleep(700)
  const early = await pill(page)
  log('  0.7s after a hiccup: ' + early)
  check('short hiccups stay invisible', early.indexOf('SHOWING') < 0, early)
  await page.evaluate("window.__conn.set('ok'); return 1")
  await sleep(300)
  check('state returns to ok', await page.evaluate("return window.__conn.state()") === 'ok')

  log('\n=== 4) a real outage must clear itself (the reported bug) ===')
  await page.evaluate("window.__conn.set('connecting'); return 1")
  await sleep(2600)
  const during = await pill(page)
  log('  2.6s in: ' + during)
  check('a real outage does show the indicator', during.indexOf('SHOWING') >= 0, during)

  let cleared = ''
  for (let i = 0; i < 16; i++) {
    await sleep(1000)
    const st = await pill(page)
    if (st.indexOf('SHOWING') < 0) { cleared = 'cleared after about ' + (i + 3) + 's'; break }
  }
  log('  ' + (cleared || 'STILL SHOWING after 18s'))
  check('indicator clears itself once the server answers', !!cleared, cleared || 'stuck forever')
  check('state healed back to ok', await page.evaluate("return window.__conn.state()") === 'ok')

  log('\n=== 5) a broken media file must not touch the indicator ===')
  await page.evaluate("fetch('/uploads/definitely-missing-file.mp3').catch(function () {}); return 1")
  await sleep(3000)
  const afterMedia = await pill(page)
  log('  after a failed media request: ' + afterMedia)
  check('a failed media file does not say connecting', afterMedia.indexOf('SHOWING') < 0, afterMedia)

  log('\n=== 6) music player tab ===')
  const err = await page.evaluate(`
    window.__perr = ''
    try { openPlayer({ url: '/uploads/x.mp3', name: 'Test Track.mp3', size: 123456 }) }
    catch (e) { window.__perr = String(e && e.message ? e.message : e) }
    return window.__perr
  `)
  await sleep(500) /* fades in over 160ms - do not measure mid-animation */
  const p = JSON.parse(await page.evaluate(`
    var w = document.querySelector('.pl-wrap')
    if (!w) return JSON.stringify({ exists: false })
    var cs = getComputedStyle(w), r = w.getBoundingClientRect()
    var sh = w.querySelector('.pl-sheet')
    var sr = sh ? sh.getBoundingClientRect() : null
    return JSON.stringify({
      exists: true,
      visible: parseFloat(cs.opacity) > 0.9 && cs.display !== 'none' && r.width > 50,
      sheet: sh ? Math.round(sr.width) + 'x' + Math.round(sr.height) : 'missing',
      rows: w.querySelectorAll('.pl-row').length,
      hasTitle: !!(w.querySelector('.pl-title') || {}).textContent
    })
  `))
  log('  player: ' + JSON.stringify(p) + ' err=' + (err || 'none'))
  check('openPlayer throws no exception', !err, err || 'clean')
  check('player tab opens and is visible', p.exists && p.visible, p.sheet)
  check('player lists the track', p.rows > 0 && p.hasTitle, 'rows=' + p.rows)

  await sleep(2000)
  const finalPill = await pill(page)
  log('  pill after playing a broken track: ' + finalPill)
  check('playing a broken track leaves the connection alone', finalPill.indexOf('SHOWING') < 0, finalPill)

  log('\n=== 7) warm start: reopening the app with a saved session ===')
  await page.evaluate(`
    window.__boot = { calls: [], firstPaint: 0 }
    return 1
  `)
  const tReload = Date.now()
  await goto(page, URL, 300)
  /* count the control requests the app makes while starting */
  await page.evaluate(`
    if (!window.__bootProbe) {
      window.__bootProbe = true
      window.__calls = []
      var of = window.fetch
      window.fetch = function (i) {
        var u = typeof i === 'string' ? i : (i && i.url) || ''
        if (u.indexOf('/api/') >= 0) window.__calls.push(u.split('?')[0].split('/api/v1/')[1] || u)
        return of.apply(this, arguments)
      }
    }
    return 1
  `)
  let listAt = 0
  for (let i = 0; i < 60; i++) {
    const n = await page.evaluate("return document.querySelectorAll('.chat-item').length + (document.getElementById('a3') ? 0 : 1000)")
    if (n >= 1000) { listAt = Date.now() - tReload; break }
    await sleep(100)
  }
  log('  app usable again after: ' + (listAt || '>6000') + 'ms')
  check('warm start is fast', listAt > 0 && listAt < 4000, listAt + 'ms')
  const calls = await page.evaluate("return JSON.stringify(window.__calls || [])")
  log('  startup api calls: ' + calls)
  const parsed = JSON.parse(calls)
  check('startup does not ask for the same thing twice',
    parsed.filter(c => c === 'chats').length <= 1, 'chats calls=' + parsed.filter(c => c === 'chats').length)
  const loggedIn = await page.evaluate("return !document.getElementById('a3')")
  check('saved session still works after reload', loggedIn)

  log('\n=== 8) errors ===')
  const IGNORE = [/\/api\/v1\/me/, /401/, /uploads\//, /x\.mp3/, /missing-file/]
  const errs = page.errors.filter(e => !IGNORE.some(r => r.test(e)))
  errs.slice(0, 6).forEach(e => log('  ' + e.slice(0, 160)))
  check('no unexpected javascript errors', errs.length === 0, errs.length + ' error(s)')

  log('\n================ RESULT ================')
  log('PASS: ' + pass.length + '   FAIL: ' + fail.length)
  fail.forEach(f => log('  FAIL ' + f))
  browser.proc.kill('SIGKILL')
  process.exit(fail.length ? 1 : 0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
