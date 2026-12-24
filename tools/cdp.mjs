/* Minimal Chrome DevTools Protocol client.
 * No Playwright, no internet: local Chromium + Node's built-in WebSocket.
 */
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'

const CHROME = '/usr/local/bin/chromium'

export function sleep (ms) { return new Promise(r => setTimeout(r, ms)) }

export async function launch (port = 9222) {
  const dir = '/tmp/cdp-' + port
  try { rmSync(dir, { recursive: true, force: true }) } catch (e) {}
  const proc = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--remote-allow-origins=*',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--user-data-dir=' + dir,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] })

  let ws = ''
  for (let i = 0; i < 60; i++) {
    await sleep(250)
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/version')
      const j = await r.json()
      if (j.webSocketDebuggerUrl) { ws = j.webSocketDebuggerUrl; break }
    } catch (e) {}
  }
  if (!ws) { proc.kill('SIGKILL'); throw new Error('chromium did not expose a debugging socket') }
  return { proc, ws, port }
}

export class Session {
  constructor (socket) {
    this.socket = socket
    this.id = 0
    this.pending = new Map()
    this.sessionId = null
    this.console = []
    this.errors = []
    this.requests = []
    this.loaded = false
    socket.addEventListener('message', ev => this.onMessage(ev))
  }

  onMessage (ev) {
    let m
    try { m = JSON.parse(ev.data) } catch (e) { return }
    if (m.id && this.pending.has(m.id)) {
      const { resolve, reject } = this.pending.get(m.id)
      this.pending.delete(m.id)
      if (m.error) reject(new Error(JSON.stringify(m.error)))
      else resolve(m.result)
      return
    }
    const p = m.params || {}
    if (m.method === 'Runtime.consoleAPICalled') {
      this.console.push(p.type + ': ' + (p.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' '))
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails || {}
      this.errors.push((d.text || '') + ' ' + ((d.exception && d.exception.description) || '') + ' @' + (d.url || '') + ':' + (d.lineNumber || 0))
    } else if (m.method === 'Log.entryAdded') {
      const e = p.entry || {}
      if (e.level === 'error') this.errors.push('log: ' + e.text + ' @' + (e.url || ''))
    } else if (m.method === 'Page.loadEventFired') {
      this.loaded = true
    } else if (m.method === 'Network.responseReceived') {
      const r = p.response || {}
      this.requests.push(r.status + ' ' + r.url)
    }
  }

  send (method, params = {}, useSession = true) {
    const id = ++this.id
    const msg = { id, method, params }
    if (useSession && this.sessionId) msg.sessionId = this.sessionId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify(msg))
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout: ' + method)) }
      }, 10000)
    })
  }

  async evaluate (expression) {
    const r = await this.send('Runtime.evaluate', {
      expression: '(function(){' + expression + '})()',
      returnByValue: true,
      awaitPromise: true
    })
    if (r.exceptionDetails) {
      throw new Error('eval failed: ' + (r.exceptionDetails.text || '') + ' ' +
        ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ''))
    }
    return r.result ? r.result.value : undefined
  }

  async tap (x, y, holdMs = 70) {
    try {
      await this.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, radiusX: 14, radiusY: 14, force: 1, id: 1 }]
      })
      await sleep(holdMs)
      await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      return true
    } catch (e) {
      this.errors.push('tap failed at ' + x + ',' + y + ': ' + (e && e.message ? e.message : e))
      return false
    }
  }
}

export async function newPage (browser, opts = {}) {
  const bsock = new WebSocket(browser.ws)
  await new Promise((res, rej) => {
    bsock.addEventListener('open', res)
    bsock.addEventListener('error', () => rej(new Error('browser socket failed')))
  })
  const b = new Session(bsock)
  const created = await b.send('Target.createTarget', { url: 'about:blank' }, false)
  const attached = await b.send('Target.attachToTarget', { targetId: created.targetId, flatten: true }, false)
  b.sessionId = attached.sessionId

  await b.send('Page.enable')
  await b.send('Runtime.enable')
  await b.send('Log.enable')
  await b.send('Network.enable')
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: opts.width || 390,
    height: opts.height || 844,
    deviceScaleFactor: 3,
    mobile: true
  })
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  try { await b.send('Page.bringToFront') } catch (e) {}
  try { await b.send('Input.setIgnoreInputEvents', { ignore: false }) } catch (e) {}
  try { await b.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' }) } catch (e) {}
  if (opts.userAgent) {
    await b.send('Emulation.setUserAgentOverride', { userAgent: opts.userAgent })
  }
  return b
}

export async function goto (page, url, waitMs = 1800) {
  page.loaded = false
  await page.send('Page.navigate', { url })
  for (let i = 0; i < 60 && !page.loaded; i++) await sleep(100)
  await sleep(waitMs)
}
