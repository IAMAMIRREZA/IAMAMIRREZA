/* Why is there no message box inside a chat on mobile?
 * Opens a chat at phone size and dumps the composer geometry + who is hiding it.
 * ASCII output only.
 */
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const log = s => console.log(s)

async function main () {
  const browser = await launch(9228)
  const page = await newPage(browser, { width: 390, height: 844, userAgent: IOS })
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true })
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await goto(page, URL, 2500)

  const uname = 'cmp' + Math.floor(Math.random() * 100000)
  await page.evaluate("document.querySelectorAll('#a3 .a3-seg button')[1].click(); return 1")
  await sleep(400)
  await page.evaluate(`
    var f = document.querySelectorAll('#a3 .a3-field input'), vis = []
    for (var k = 0; k < f.length; k++) if (getComputedStyle(f[k].parentNode).display !== 'none') vis.push(f[k])
    vis[0].value = 'Composer Probe'; vis[1].value = '${uname}'; vis[2].value = 'pass1234'
    for (var i = 0; i < vis.length; i++) vis[i].dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#a3 .a3-btn').click(); return 1
  `)
  for (let i = 0; i < 40; i++) {
    await sleep(250)
    if (await page.evaluate('return !!localStorage.getItem("token")')) break
  }
  await sleep(2500)

  log('=== state before opening a chat ===')
  log(await page.evaluate(`
    return 'body classes: ' + document.body.className +
      '\\nchat items: ' + document.querySelectorAll('.chat-item').length +
      '\\ncomposer exists: ' + !!document.getElementById('composer') +
      '\\ninput exists: ' + !!document.getElementById('input')
  `))

  log('\n=== opening the first chat ===')
  const opened = await page.evaluate(`
    var it = document.querySelector('.chat-item')
    if (!it) return 'NO CHAT TO OPEN'
    it.click()
    return 'clicked: ' + (it.textContent || '').trim().slice(0, 40)
  `)
  log('  ' + opened)
  await sleep(1500)

  const dump = await page.evaluate(`
    function info (el, label) {
      if (!el) return label + ': MISSING'
      var cs = getComputedStyle(el), r = el.getBoundingClientRect()
      return label + ': display=' + cs.display + ' visibility=' + cs.visibility +
        ' opacity=' + cs.opacity + ' position=' + cs.position +
        ' transform=' + (cs.transform === 'none' ? 'none' : 'SET') +
        ' zIndex=' + cs.zIndex +
        ' rect=' + Math.round(r.width) + 'x' + Math.round(r.height) +
        ' @top=' + Math.round(r.top) + ' left=' + Math.round(r.left) +
        ' classes=[' + el.className + ']'
    }
    var out = []
    out.push('viewport: ' + window.innerWidth + 'x' + window.innerHeight)
    out.push('body classes: ' + document.body.className)
    out.push(info(document.querySelector('.chat-pane'), 'chat-pane'))
    out.push(info(document.getElementById('composer'), 'composer'))
    out.push(info(document.getElementById('input'), 'input'))
    out.push(info(document.getElementById('send'), 'send'))
    out.push(info(document.getElementById('messages'), 'messages'))

    /* walk up from the composer: which ancestor is hiding it? */
    var el = document.getElementById('composer'), chain = []
    while (el && el !== document.documentElement) {
      var cs = getComputedStyle(el), r = el.getBoundingClientRect()
      var bad = []
      if (cs.display === 'none') bad.push('display:none')
      if (cs.visibility === 'hidden') bad.push('visibility:hidden')
      if (parseFloat(cs.opacity) < 0.05) bad.push('opacity:0')
      if (r.height < 2) bad.push('height:0')
      if (r.top > window.innerHeight) bad.push('below the screen (top=' + Math.round(r.top) + ')')
      if (r.bottom < 0) bad.push('above the screen')
      if (cs.overflow === 'hidden' && r.height < 2) bad.push('clipped')
      chain.push('  ' + el.tagName + (el.id ? '#' + el.id : '') + '.' + (el.className || '').toString().split(' ').slice(0, 3).join('.') +
        ' h=' + Math.round(r.height) + ' top=' + Math.round(r.top) +
        (bad.length ? '   <-- ' + bad.join(', ') : ''))
      el = el.parentElement
    }
    out.push('ancestor chain from the composer up:')
    out.push(chain.join('\\n'))

    /* what is actually at the bottom of the screen where the box should be? */
    var pt = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 30)
    out.push('element at the bottom center: ' + (pt ? pt.tagName + '#' + pt.id + '.' + pt.className : 'none'))
    return out.join('\\n')
  `)
  log(dump)

  log('\n=== what is covering the composer? ===')
  log(await page.evaluate(`
    var out = []
    var backs = document.querySelectorAll('.sec-back, .sec-modal, .overlay, .drawer-wrap')
    out.push('overlay-ish elements mounted: ' + backs.length)
    for (var i = 0; i < backs.length; i++) {
      var e = backs[i], cs = getComputedStyle(e), r = e.getBoundingClientRect()
      var title = (e.querySelector && e.querySelector('.sec-title')) ? e.querySelector('.sec-title').textContent : ''
      out.push('  [' + i + '] .' + e.className +
        ' display=' + cs.display + ' visibility=' + cs.visibility + ' opacity=' + cs.opacity +
        ' pointerEvents=' + cs.pointerEvents + ' zIndex=' + cs.zIndex +
        ' rect=' + Math.round(r.width) + 'x' + Math.round(r.height) + ' @top=' + Math.round(r.top) +
        (title ? ' title="' + title + '"' : ''))
    }
    var pt = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 30)
    var chain = []
    while (pt && pt !== document.documentElement) {
      var c2 = getComputedStyle(pt)
      chain.push(pt.tagName + (pt.id ? '#' + pt.id : '') + '.' + (pt.className || '') +
        ' (z=' + c2.zIndex + ' pos=' + c2.position + ' pe=' + c2.pointerEvents + ')')
      pt = pt.parentElement
    }
    out.push('stack under the bottom of the screen:')
    out.push('  ' + chain.join('\\n  '))
    /* can the user actually reach the text box? */
    var inp = document.getElementById('input')
    var r2 = inp.getBoundingClientRect()
    var hit = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2)
    out.push('element at the CENTER OF THE TEXT BOX: ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className : 'none'))
    out.push('reachable: ' + (hit === inp || (inp.contains && inp.contains(hit))))
    return out.join('\\n')
  `))

  log('\n=== css rules that target the composer ===')
  log(await page.evaluate(`
    var hits = []
    for (var i = 0; i < document.styleSheets.length; i++) {
      var ss = document.styleSheets[i], rules
      try { rules = ss.cssRules } catch (e) { continue }
      if (!rules) continue
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j]
        if (r.type === 4) { /* media query */
          for (var k = 0; k < r.cssRules.length; k++) {
            var mr = r.cssRules[k]
            if (mr.selectorText && /composer|#input\\b/.test(mr.selectorText) && /display|visibility|opacity|height|transform|bottom/.test(mr.cssText)) {
              hits.push('@media ' + r.conditionText + ' { ' + mr.selectorText + ' } -> ' + mr.cssText.slice(0, 150) +
                '  [matches now: ' + window.matchMedia(r.conditionText).matches + ']')
            }
          }
        } else if (r.selectorText && /composer|#input\\b/.test(r.selectorText) && /display|visibility|opacity|height|transform|bottom/.test(r.cssText)) {
          hits.push((ss.href ? ss.href.split('/').pop() : 'inline') + ': ' + r.cssText.slice(0, 160))
        }
      }
    }
    return hits.slice(0, 25).join('\\n') || 'no matching rules found'
  `))

  log('\n=== errors ===')
  page.errors.slice(0, 8).forEach(e => log('  ' + e.slice(0, 180)))
  if (!page.errors.length) log('  none')

  browser.proc.kill('SIGKILL')
  process.exit(0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
