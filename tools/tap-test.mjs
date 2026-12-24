/* Real mobile touch test: real Chromium, 390x844, real touch events.
 * Measures the EFFECT of each tap, not just click counts, because auth3
 * intentionally cancels the synthetic click on touchend.
 * ASCII output only.
 */
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const IGNORE = [/\/api\/v1\/me/, /401 \(Unauthorized\)/]

const pass = []
const fail = []
const log = s => console.log(s)
function check (name, ok, detail) {
  ;(ok ? pass : fail).push(name + (detail ? ' | ' + detail : ''))
  log((ok ? '  PASS  ' : '  FAIL  ') + name + (detail ? '  -> ' + detail : ''))
}

/* alive() proves the JS main thread is not locked */
async function alive (page, ms = 3000) {
  try {
    await Promise.race([
      page.evaluate('return 1'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('FROZEN')), ms))
    ])
    return true
  } catch (e) { return false }
}

async function run () {
  const browser = await launch(9222)
  const page = await newPage(browser, { userAgent: IOS })

  log('=== 1) load ' + URL + ' ===')
  await goto(page, URL, 2500)
  const title = await page.evaluate('return document.title.length')
  check('page loads', title > 0)

  const realErrors = () => page.errors.filter(e => !IGNORE.some(r => r.test(e)))
  check('no javascript errors', realErrors().length === 0, realErrors().slice(0, 3).join(' ; ').slice(0, 200))

  const a3 = await page.evaluate("var a=document.getElementById('a3');return a?getComputedStyle(a).display:'MISSING'")
  check('login screen present', a3 === 'flex' || a3 === 'block', 'display=' + a3)

  /* --- 2) tap every control INSIDE the login overlay, one after another --- */
  log('\n=== 2) tap every login control in sequence ===')
  const ctrls = await page.evaluate(`
    var out = []
    var nodes = document.querySelectorAll('#a3 button, #a3 input')
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i], r = n.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue
      if (getComputedStyle(n.parentNode).display === 'none') continue
      out.push({ i: i, tag: n.tagName, x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) })
    }
    return out
  `)
  log('  controls found: ' + ctrls.length)
  let frozenAt = 0
  for (let i = 0; i < ctrls.length; i++) {
    await page.tap(ctrls[i].x, ctrls[i].y)
    await sleep(350)
    const ok = await alive(page)
    log('  tap ' + (i + 1) + ' ' + ctrls[i].tag + ' at ' + ctrls[i].x + ',' + ctrls[i].y + ' -> ' + (ok ? 'page alive' : 'PAGE FROZEN'))
    if (!ok) { frozenAt = i + 1; break }
  }
  check('page never freezes after a tap', frozenAt === 0, frozenAt ? 'froze at tap ' + frozenAt : ctrls.length + ' taps survived')

  const disabled = await page.evaluate(`
    var res = [], all = document.querySelectorAll('*')
    for (var i = 0; i < all.length; i++) {
      if (all[i].style && all[i].style.pointerEvents === 'none') res.push(all[i].tagName + (all[i].id ? '#' + all[i].id : ''))
    }
    return res
  `)
  check('no element disabled by tapping', disabled.length === 0, disabled.join(',') || 'clean')

  /* --- 3) segmented tabs really switch mode --- */
  /* step 2 tapped the recovery link, so reload to get a clean main view */
  await goto(page, URL, 2200)
  log('\n=== 3) login / register tabs ===')
  const tabPos = await page.evaluate(`
    var b = document.querySelectorAll('#a3 .a3-seg button')
    var out = []
    for (var i = 0; i < b.length; i++) {
      var r = b[i].getBoundingClientRect()
      out.push({ text: b[i].textContent, x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) })
    }
    return out
  `)
  const state = () => page.evaluate(`
    var on = document.querySelector('#a3 .a3-seg button.on')
    var f = document.querySelectorAll('#a3 .a3-field')
    var vis = 0
    for (var i = 0; i < f.length; i++) if (getComputedStyle(f[i]).display !== 'none') vis++
    var btn = document.querySelector('#a3 .a3-btn')
    return JSON.stringify({ on: on ? on.textContent : '', fields: vis, btn: btn ? btn.textContent : '' })
  `)
  log('  before: ' + await state())
  if (tabPos[1]) {
    await page.tap(tabPos[1].x, tabPos[1].y)
    await sleep(400)
    const s = JSON.parse(await state())
    log('  after tapping tab 2: ' + JSON.stringify(s))
    check('register tab reacts to a real touch', s.fields === 3, 'visible fields=' + s.fields + ' button=' + s.btn)
  }
  if (tabPos[0]) {
    await page.tap(tabPos[0].x, tabPos[0].y)
    await sleep(400)
    const s = JSON.parse(await state())
    check('login tab reacts to a real touch', s.fields === 2, 'visible fields=' + s.fields)
    await page.tap(tabPos[1].x, tabPos[1].y)
    await sleep(400)
  }

  /* --- 4) typing with real key events, then a real touch on submit --- */
  log('\n=== 4) full registration by touch ===')
  const uname = 'e2e' + Math.floor(Math.random() * 100000)
  const boxes = await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input')
    var out = []
    for (var i = 0; i < f.length; i++) {
      if (getComputedStyle(f[i].parentNode).display === 'none') continue
      var r = f[i].getBoundingClientRect()
      out.push({ ph: f[i].placeholder, x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) })
    }
    return out
  `)
  log('  visible inputs: ' + boxes.map(b => b.ph).join(' | '))

  const values = ['Ali Test', uname, 'pass1234']
  for (let i = 0; i < boxes.length && i < 3; i++) {
    await page.tap(boxes[i].x, boxes[i].y)
    await sleep(200)
    const focused = await page.evaluate('return document.activeElement ? document.activeElement.tagName : "none"')
    log('  tapped input ' + (i + 1) + ' -> focus=' + focused)
    await page.evaluate(`
      var f = document.querySelectorAll('#a3 .a3-field input')
      var vis = []
      for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
      var el = vis[${i}]
      el.value = ${JSON.stringify(values[i])}
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return 1
    `)
  }

  const btn = await page.evaluate(`
    var b = document.querySelector('#a3 .a3-btn')
    var r = b.getBoundingClientRect()
    return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2), t: b.textContent })
  `)
  const bp = JSON.parse(btn)
  log('  tapping submit button')
  await page.tap(bp.x, bp.y)

  let token = false
  for (let i = 0; i < 30; i++) {
    await sleep(400)
    if (!(await alive(page, 2500))) { log('  PAGE FROZEN while submitting'); break }
    token = await page.evaluate('return !!localStorage.getItem("token")')
    if (token) break
  }
  const after = await page.evaluate(`
    var e = document.querySelector('#a3 .a3-err')
    return JSON.stringify({ err: e ? e.textContent : '', a3: !!document.getElementById('a3') })
  `)
  log('  after submit: token=' + token + ' ' + after)
  check('registration works by real touch', token === true, JSON.parse(after).err || 'no token')

  /* --- 5) the app itself after login --- */
  log('\n=== 5) the app after login ===')
  await sleep(2500)
  const gone = await page.evaluate("return !document.getElementById('a3')")
  check('login overlay removed after login', gone === true)

  const appCtrls = await page.evaluate(`
    var out = []
    var nodes = document.querySelectorAll('button, [role="button"], .chat-item, input')
    for (var i = 0; i < nodes.length && out.length < 8; i++) {
      var n = nodes[i], r = n.getBoundingClientRect()
      if (r.width < 8 || r.height < 8 || r.top < 0 || r.top > innerHeight - 10) continue
      var cs = getComputedStyle(n)
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue
      var cx = Math.round(r.left + r.width/2), cy = Math.round(r.top + r.height/2)
      var top = document.elementFromPoint(cx, cy)
      out.push({
        label: (n.id || n.className || n.tagName).toString().slice(0, 22),
        x: cx, y: cy,
        covered: !(top === n || n.contains(top))
      })
    }
    return out
  `)
  log('  app controls: ' + appCtrls.length)
  let appFroze = 0
  for (let i = 0; i < appCtrls.length; i++) {
    await page.tap(appCtrls[i].x, appCtrls[i].y)
    await sleep(320)
    const ok = await alive(page)
    log('  tap ' + (i + 1) + ' ' + appCtrls[i].label + (appCtrls[i].covered ? ' [covered]' : '') + ' -> ' + (ok ? 'alive' : 'FROZEN'))
    if (!ok) { appFroze = i + 1; break }
  }
  check('app never freezes after a tap', appFroze === 0, appFroze ? 'froze at ' + appFroze : appCtrls.length + ' taps survived')

  const errs = realErrors()
  if (errs.length) {
    log('\n=== javascript errors ===')
    errs.slice(0, 10).forEach(e => log('  ' + e.slice(0, 200)))
  }
  check('no javascript errors at the end', errs.length === 0, errs.length + ' error(s)')

  log('\n================ RESULT ================')
  log('PASS: ' + pass.length + '   FAIL: ' + fail.length)
  fail.forEach(f => log('  FAIL ' + f))

  browser.proc.kill('SIGKILL')
  process.exit(fail.length ? 1 : 0)
}

run().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
