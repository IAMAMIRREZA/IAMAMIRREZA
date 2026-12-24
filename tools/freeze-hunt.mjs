/* Finds the exact JS frame that hangs the page after a touch.
 * Taps, then asks the debugger to pause and prints the live call stack.
 * ASCII output only.
 */
import { launch, newPage, goto, sleep } from './cdp.mjs'

const URL = process.env.TEST_URL || 'http://127.0.0.1:3221/'
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'

function log (s) { console.log(s) }

async function main () {
  const browser = await launch(9223)
  const page = await newPage(browser, { userAgent: IOS })

  const scripts = new Map()
  let pausedInfo = null
  page.socket.addEventListener('message', ev => {
    let m
    try { m = JSON.parse(ev.data) } catch (e) { return }
    if (m.method === 'Debugger.scriptParsed') scripts.set(m.params.scriptId, m.params.url)
    if (m.method === 'Debugger.paused') pausedInfo = m.params
  })

  await page.send('Debugger.enable')
  await goto(page, URL, 2500)
  log('loaded: ' + (await page.evaluate('return document.title')))

  const targets = await page.evaluate(`
    var out = []
    var q = ['.a3-seg > *', '.a3-field input', '.a3-btn', '.a3-link', '#menu-btn', '#new-chat']
    for (var i = 0; i < q.length; i++) {
      var nodes = document.querySelectorAll(q[i])
      for (var j = 0; j < nodes.length; j++) {
        var r = nodes[j].getBoundingClientRect()
        if (r.width < 4 || r.height < 4) continue
        out.push({ sel: q[i] + '[' + j + ']', x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) })
      }
    }
    return out
  `)
  log('targets: ' + JSON.stringify(targets))

  for (const t of targets) {
    log('\n--- tap ' + t.sel + ' at ' + t.x + ',' + t.y + ' ---')
    await page.tap(t.x, t.y)
    await sleep(400)

    let alive = true
    try {
      const r = await Promise.race([
        page.evaluate('return "alive:" + (window.__tapfix ? "tapfix" : "-")'),
        new Promise((_, rej) => setTimeout(() => rej(new Error('EVAL_TIMEOUT')), 3000))
      ])
      log('  page responsive -> ' + r)
    } catch (e) {
      alive = false
      log('  PAGE IS FROZEN after this tap (' + e.message + ')')
    }

    if (!alive) {
      pausedInfo = null
      try { await page.send('Debugger.pause') } catch (e) { log('  pause cmd: ' + e.message) }
      for (let i = 0; i < 40 && !pausedInfo; i++) await sleep(150)
      if (pausedInfo) {
        log('  === LIVE CALL STACK ===')
        ;(pausedInfo.callFrames || []).slice(0, 12).forEach((f, i) => {
          const url = scripts.get(f.location.scriptId) || '?'
          log('   #' + i + ' ' + (f.functionName || '(anonymous)') + '  ' +
            url.replace(/^https?:\/\/[^/]+\//, '') + ':' + (f.location.lineNumber + 1) + ':' + (f.location.columnNumber + 1))
        })
      } else {
        log('  debugger could not pause (renderer fully blocked)')
      }
      break
    }
  }

  browser.proc.kill('SIGKILL')
  process.exit(0)
}

main().catch(e => { console.error('HARNESS ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2) })
