'use strict'
const fs = require('fs')
const path = require('path')

const SRC = path.join(__dirname, '..', '..', 'public')
const DST = path.join(__dirname, '..', 'www')

function copyDir (src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name)
    const d = path.join(dst, entry.name)
    if (entry.isDirectory()) copyDir(s, d)
    else fs.copyFileSync(s, d)
  }
}

if (!fs.existsSync(SRC)) {
  console.error('پوشهٔ public پیدا نشد:', SRC)
  process.exit(1)
}

const cfgPath = path.join(DST, 'server-config.js')
const keepCfg = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : null

copyDir(SRC, DST)

try { fs.unlinkSync(path.join(DST, 'sw.js')) } catch {}

const idx = path.join(DST, 'index.html')
let html = fs.readFileSync(idx, 'utf8')
html = html.replace(/\s*<script>[\s\S]*?serviceWorker[\s\S]*?<\/script>/, '')
if (!html.includes('server-config.js')) {
  html = html.replace('<script src="app.js">', '<script src="server-config.js"></script>\n<script src="app.js">')
}
fs.writeFileSync(idx, html)

if (keepCfg !== null) fs.writeFileSync(cfgPath, keepCfg)
else if (!fs.existsSync(cfgPath)) {
  fs.writeFileSync(cfgPath, "window.MESSENGER_SERVER = ''\nwindow.MESSENGER_FORCE_SERVER_PROMPT = true\n")
}

console.log('✔ کلاینت وب داخل mobile/www کپی شد')
