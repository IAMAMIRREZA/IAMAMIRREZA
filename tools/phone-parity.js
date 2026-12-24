/*
 * (`native/.../Phone.kt`).
 *
 * node tools/phone-parity.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const js = fs.readFileSync(path.join(ROOT, 'public', 'phone7.js'), 'utf8')
const kt = fs.readFileSync(
  path.join(ROOT, 'native', 'app', 'src', 'main', 'java', 'ir', 'local', 'messenger', 'Phone.kt'),
  'utf8'
)

const web = []
const wre = /\['(\w\w)',\s*'([^']+)',\s*'([^']+)',\s*'(\d+)',\s*\[([\d,\s]+)\]\]/g
let m
while ((m = wre.exec(js))) web.push({ iso: m[1], fa: m[2], en: m[3], dial: m[4], len: m[5].replace(/\s/g, '') })

const app = []
const are = /Country\("(\w\w)",\s*"([^"]*)",\s*"([^"]*)",\s*"(\d+)",\s*intArrayOf\(([\d,\s]+)\)\)/g
while ((m = are.exec(kt))) app.push({ iso: m[1], fa: m[2], en: m[3], dial: m[4], len: m[5].replace(/\s/g, '') })

let bad = 0
const say = (s) => { console.log(s); bad += 1 }

console.log('web:', web.length, ' android:', app.length)
const byIso = new Map(app.map(r => [r.iso, r]))
for (const w of web) {
  const a = byIso.get(w.iso)
  if (!a) { say('missing in android: ' + w.iso); continue }
  if (a.dial !== w.dial) say('dial differs for ' + w.iso + ': web +' + w.dial + ' vs app +' + a.dial)
  if (a.len !== w.len) say('lengths differ for ' + w.iso + ': web [' + w.len + '] vs app [' + a.len + ']')
  if (a.fa !== w.fa) say('Persian name differs for ' + w.iso)
  if (a.en !== w.en) say('English name differs for ' + w.iso)
}
for (const a of app) if (!web.some(w => w.iso === a.iso)) say('extra in android: ' + a.iso)

if (web.length && app.length && web[0].iso !== app[0].iso) {
  say('first country differs: web ' + web[0].iso + ' vs app ' + app[0].iso)
}

console.log(bad ? bad + ' difference(s)' : 'country tables match')
process.exit(bad ? 1 : 0)
