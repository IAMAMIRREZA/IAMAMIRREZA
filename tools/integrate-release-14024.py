from pathlib import Path
import re,json
R=Path(__file__).resolve().parents[1]
def edit(f,old,new,required=True):
 p=R/f;s=p.read_text()
 if old not in s:
  if new in s or not required:return
  raise RuntimeError('Missing anchor: '+f+' '+old[:65])
 p.write_text(s.replace(old,new,1))
# Fail closed: unreadable databases and missing encryption keys must never become a new installation.
p=R/'server.js';s=p.read_text()
if 'DATA_SAFETY_14024' not in s:
 s=s.replace("const DATA_FILE = path.join(ROOT, 'data.json')\nconst SECRET_FILE = path.join(ROOT, '.secret')\nconst UPLOAD_DIR = path.join(ROOT, 'uploads')\nif (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR)","""// DATA_SAFETY_14024 — runtime is separate from distributable code.
const DATA_DIR = path.resolve(process.env.MESSENGER_DATA_DIR || ROOT)
const DATA_FILE = path.join(DATA_DIR, 'data.json')
const SECRET_FILE = path.join(DATA_DIR, '.secret')
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const HAD_DATA = fs.existsSync(DATA_FILE)
if (!HAD_DATA && (process.env.MESSENGER_REQUIRE_DATA === '1' || fs.existsSync(SECRET_FILE) || fs.existsSync(UPLOAD_DIR))) throw new Error('Data safety: data.json is missing from existing runtime state. No empty database was created.')
fs.mkdirSync(DATA_DIR, { recursive: true })""")
 old="""try {
  if (fs.existsSync(DATA_FILE)) db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
} catch (e) { console.error('خواندن data.json ناموفق بود:', e.message) }"""
 new="""if (HAD_DATA) {
  try {
    const loaded = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    if (!loaded || !Array.isArray(loaded.users) || !Array.isArray(loaded.chats) || !loaded.messages || typeof loaded.messages !== 'object' || Array.isArray(loaded.messages) || Object.values(loaded.messages).some(v => !Array.isArray(v))) throw new Error('invalid database structure')
    db = loaded
  } catch (e) { throw new Error('Data safety: cannot read data.json. Original data was NOT replaced. '+e.message) }
}
if (HAD_DATA && (db.users.length || db.chats.length || Object.keys(db.messages).length) && !fs.existsSync(SECRET_FILE)) throw new Error('Data safety: original .secret is missing. No replacement key was generated.')
if (fs.existsSync(SECRET_FILE) && fs.readFileSync(SECRET_FILE,'utf8').trim().length < 16) throw new Error('Data safety: invalid .secret; refusing regeneration.')
if (HAD_DATA && fs.existsSync(SECRET_FILE)) {
  const backup=path.join(DATA_DIR,'backups','startup-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid)
  fs.mkdirSync(backup,{recursive:true,mode:0o700})
  for(const name of ['data.json','.secret']) {fs.copyFileSync(path.join(DATA_DIR,name),path.join(backup,name),fs.constants.COPYFILE_EXCL);fs.chmodSync(path.join(backup,name),0o600)}
}
fs.mkdirSync(UPLOAD_DIR,{recursive:true})"""
 if old not in s:raise RuntimeError('Review changed backend loader before integration')
 s=s.replace(old,new,1).replace('fs.writeFileSync(SECRET_FILE, SECRET)',"fs.writeFileSync(SECRET_FILE, SECRET, {flag:'wx',mode:0o600})",1)
 p.write_text(s)
# Never overwrite existing Android signing identity or silently generate a replacement.
p=R/'native/build-native-apk.sh';s=p.read_text()
s=s.replace('set -e\n','set -eu\n',1)
s=s.replace('command -v java >/dev/null || { echo "Java 17 نصب نیست"; exit 1; }','command -v java >/dev/null && command -v javac >/dev/null || { echo "A complete JDK 17 is required (java and javac)."; exit 1; }')
s=s.replace('{{https://$GHOST/android/repository/commandlinetools-linux-${CMDLINE_VER}}}_latest.zip','https://$GHOST/android/repository/commandlinetools-linux-${CMDLINE_VER}_latest.zip').replace('{{https://$GRHOST/distributions/gradle-${GRADLE_VER}}}-bin.zip','https://$GRHOST/distributions/gradle-${GRADLE_VER}-bin.zip').replace('curl -L -o','curl -fL --connect-timeout 15 --max-time 600 -o')
a=s.index('KS="$PWD/release.keystore"');b=s.index('# ---------- ساخت ----------',a)
s=s[:a]+'''# Signing credentials are private installation state. Preserve them exactly.
[ -f release.keystore ] && [ -f keystore.properties ] || {
  echo "Original release.keystore and keystore.properties are required. Restore your signing backup; no replacement key was generated."
  exit 1
}

'''+s[b:];p.write_text(s)
p=R/'native/build-native-apk.bat';s=p.read_text();a=s.index('set "KS=%CD%\\release.keystore"');b=s.index('rem ---------- تست',a)
s=s[:a]+'''rem Preserve original signing identity; never rewrite credential properties.
if not exist "release.keystore" (
  echo Original release.keystore is missing. Restore the signing backup.
  exit /b 1
)
if not exist "keystore.properties" (
  echo Original keystore.properties is missing. Restore the signing backup.
  exit /b 1
)

'''+s[b:];s=s.replace('curl -L -o','curl -fL --connect-timeout 15 --max-time 600 -o');p.write_bytes(s.replace('\n','\r\n').encode())
edit('native/app/build.gradle.kts','storeFile = file(keystoreProps.getProperty("storeFile"))','''val configuredStore = file(keystoreProps.getProperty("storeFile", "release.keystore"))
                storeFile = if (configuredStore.exists()) configuredStore else rootProject.file("release.keystore")''')
# Device-bound secret material must not migrate through automatic Android app backup.
edit('native/app/src/main/AndroidManifest.xml','android:allowBackup="true"','android:allowBackup="false"')
# Early login fallback also participates in the same stable device/session binding.
edit('public/auth3.js',"x.setRequestHeader('Content-Type', 'application/json')","""x.setRequestHeader('Content-Type', 'application/json')
    var device=localStorage.getItem('deviceId')
    if(!device){device=(W.crypto&&W.crypto.randomUUID)?W.crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);localStorage.setItem('deviceId',device)}
    x.setRequestHeader('X-Device-Id',device)""")
# Unified shell version; preserve the separate opt-in offline media cache.
for p in (R/'public').iterdir():
 if p.suffix in ['.js','.css','.html','.json','.webmanifest']:
  s=p.read_text();s=s.replace('v=14022','v=14024').replace("BUILD='14022'","BUILD='14024'")
  p.write_text(s)
p=R/'public/sw.js';s=p.read_text();anchor='const SHELL=[\n';extras=''.join('  "./'+f+'?v=14024",\n' for f in ['qr-offline-14024.js','upgrades-14024.js','upgrades-14024.css'])
if './upgrades-14024.js?v=14024' not in s:s=s.replace(anchor,anchor+extras,1)
s=s.replace("n!==CACHE&&n!==EMOJI", "n!==CACHE&&n!==EMOJI&&n!=='messenger-media-local-14024'")
p.write_text(s)
p=R/'package.json';v=json.loads(p.read_text());v['version']='14.0.24';p.write_text(json.dumps(v,indent=2)+'\n')
edit('native/app/build.gradle.kts','versionCode = 13901','versionCode = 14024')
edit('native/app/build.gradle.kts','versionName = "13.9.1"','versionName = "14.0.24"')
for f in ['public/version.json','public/index.html','public/pwa-update.js','public/auth3.js']:
 p=R/f;s=p.read_text().replace('13.9.1','14.0.24').replace("VERSION = '12.59.0'","VERSION = '14.0.24'")
 if p.suffix=='.json':s=s.replace('14022','14024')
 p.write_text(s)
print('Integrated protected startup, signing-preserving builds, stable auth device, unified assets 14024')
