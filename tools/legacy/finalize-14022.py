from pathlib import Path
import sys,re,json,shutil,zipfile,hashlib,subprocess,xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1];VERSION='13.9.1';BUILD='14022'
def apply():
 p=ROOT/'package.json';d=json.loads(p.read_text());d['version']=VERSION;p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
 p=ROOT/'server.js';s=p.read_text();s=re.sub(r"APP_VERSION = '[^']+'",f"APP_VERSION = '{VERSION}'",s);s=s.replace("console.log('  [OK] پیام‌رسان (نسخهٔ ۱۲٫۱) اجرا شد')","console.log('  [OK] Messenger ' + APP_VERSION + ' started')");p.write_text(s)
 p=ROOT/'worker/wrangler.toml';p.write_text(re.sub(r'APP_VERSION = "[^"]+"',f'APP_VERSION = "{VERSION}"',p.read_text()))
 (ROOT/'worker/package.json').write_text(json.dumps({'name':'messenger-worker','version':VERSION,'private':True,'type':'module'},indent=2)+'\n')
 p=ROOT/'native/app/build.gradle.kts';s=re.sub(r'versionCode = \d+','versionCode = 13901',p.read_text());s=re.sub(r'versionName = "[^"]+"',f'versionName = "{VERSION}"',s);p.write_text(s)
 p=ROOT/'public/index.html';s=re.sub(r'\?v=\d+',f'?v={BUILD}',p.read_text());s=re.sub(r'(<meta name="app-build" content=")[^"]+',r'\g<1>'+BUILD,s);s=re.sub(r'(<meta name="app-version" content=")[^"]+',r'\g<1>'+VERSION,s);p.write_text(s)
 p=ROOT/'public/sw.js';s=re.sub(r"const BUILD='[^']+'",f"const BUILD='{BUILD}'",p.read_text());s=re.sub(r'\?v=\d+',f'?v={BUILD}',s);p.write_text(s)
 p=ROOT/'public/boot.js';p.write_text(p.read_text().replace(" : '14021'"," : '14022'"))
 (ROOT/'public/version.json').write_text(json.dumps({'version':VERSION,'build':BUILD})+'\n')
 p=ROOT/'native/build-native-apk.sh';s=p.read_text().replace('OUT=$(find app/build/outputs/apk -name "*.apk" | head -1)','OUT="app/build/outputs/apk/release/app-release.apk"\n[ -f "$OUT" ] || { echo "Signed release APK was not produced."; exit 1; }');p.write_text(s)
 p=ROOT/'native/build-native-apk.bat';s=p.read_bytes().decode().replace('\r\n','\n');s=re.sub(r'for /r "app\\build\\outputs\\apk".*?\n:done\n','''if not exist "app\\build\\outputs\\apk\\release\\app-release.apk" (
  echo Signed release APK was not produced. Check build-log.txt.
  exit /b 1
)
copy /y "app\\build\\outputs\\apk\\release\\app-release.apk" "dist\\messenger-native.apk" >nul
'''.replace('\\','\\\\'),s,flags=re.S);p.write_bytes(s.replace('\n','\r\n').encode())
 p=ROOT/'public/e2e-chat.js';s=p.read_text();s=s.replace('      W.renderMsg = function (m, c, grp) {','      W.renderMsg = function (m, c, grp) {\n        if (m && (m.burned || m.deleted)) return origMsg(m, c, grp)',1);p.write_text(s)
 # The tests bring up their own isolated server; they never touch project data.json.
 p=ROOT/'tools/final-ui-test.mjs';s=p.read_text();s=s.replace("import assert from 'node:assert/strict'","import assert from 'node:assert/strict'\nimport {spawn} from 'node:child_process'\nimport os from 'node:os'\nimport path from 'node:path'\nimport {fileURLToPath} from 'node:url'\nimport sharp from 'sharp'")
 s=s.replace("const admin=await account('qa_admin'),viewer=await account('qa_viewer')","""let server=null
if(!process.env.TEST_URL){
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'messenger-ui-'))
 for(const f of ['server.js','media-crypt.js'])fs.copyFileSync(path.join(root,f),path.join(tmp,f))
 fs.symlinkSync(path.join(root,'public'),path.join(tmp,'public'),'dir')
 const fd=fs.openSync(out+'/server.log','w')
 server=spawn(process.execPath,['server.js'],{cwd:tmp,env:{...process.env,PORT:'3221',SUPER_ADMIN:'qa_admin'},stdio:['ignore',fd,fd]})
 for(let i=0;i<50;i++){try{await api('health');break}catch{await new Promise(r=>setTimeout(r,100))}}
}
await sharp({create:{width:1200,height:800,channels:3,background:'#126879'}}).png().toFile('/data/qa-original.png')
await sharp('/data/qa-original.png').resize(24,16).png().toFile('/data/qa-preview.png')
const admin=await account('qa_admin'),viewer=await account('qa_viewer')""")
 s=s.replace("{width:390,height:844},{width:1280,height:900}","{width:390,height:844},{width:1280,height:900},{width:320,height:740}").replace("waitUntil:'networkidle'","waitUntil:'domcontentloaded'")
 s=s.replace('timeout:60000','timeout:20000').replace('timeout:30000','timeout:15000').replace('finally{await browser.close();','finally{await browser.close();if(server)server.kill();')
 s=s.replace("results.push({name,ok:!!condition,details});","results.push({name,ok:!!condition,details});fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2));")
 p.write_text(s)
 print('Applied final version and packaging fixes',flush=True)
def eligible(p,root):
 rel=p.relative_to(root);parts=rel.parts
 if any(x in {'.git','node_modules','.gradle','build','dist','__pycache__'} for x in parts):return False
 if p.suffix.lower() in {'.apk','.log','.pid'}:return False
 if p.name in {'.secret','data.json','local.properties'}:return False
 if 'uploads' in parts or 'release' in parts:return False
 return True
def zipdir(src,out,prefix):
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for p in sorted(src.rglob('*')):
   if p.is_file():z.write(p,prefix+'/'+str(p.relative_to(src)))
def pack():
 qa=ROOT/'qa';qa.mkdir(exist_ok=True)
 files={'worker-core':'/data/worker-final-result.json','worker-extra':'/data/worker-extra-result.json','node':'/data/node-final-result.json','browser':'/data/ui-qa/results.json'}
 counts={}
 for k,f in files.items():
  data=json.loads(Path(f).read_text())
  rows=data if isinstance(data,list) else data.get('checks',data.get('results',data.get('tests',[])))
  if not rows and isinstance(data,dict) and 'passed' in data:
   assert data.get('failed',0)==0;counts[k]={'passed':data['passed'],'failed':0}
  else:
   assert rows,(k,data)
   # Test suites use either ok or passed; absent status is never a pass.
   failed=[x for x in rows if not x.get('ok',x.get('passed',False))]
   assert not failed,(k,failed);counts[k]={'passed':len(rows),'failed':0}
  shutil.copy2(f,qa/(k+'.json'))
 for name in ['admin-320.png','admin-390.png','admin-1280.png','timed-full-resolution.png','timed-expired.png']:
  p=Path('/data/ui-qa')/name
  if p.exists():shutil.copy2(p,qa/name)
 # Validate every app string reference in both languages.
 native=ROOT/'native/app/src/main';known=[]
 for lang in ['values','values-en']:
  doc=ET.parse(native/'res'/lang/'strings.xml').getroot();ns=[x.get('name') for x in doc if x.tag=='string'];assert len(ns)==len(set(ns));known.append(set(ns))
 for p in (native/'java').rglob('*.kt'):
  for key in set(re.findall(r'(?<!android\.)\bR\.string\.([A-Za-z_0-9]+)',p.read_text())):
   assert all(key in n for n in known),(p.name,key)
 for p in [ROOT/'server.js',*(ROOT/'public').glob('*.js'),*(ROOT/'worker/src').glob('*.js')]:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
 meta=json.loads((ROOT/'public/version.json').read_text());assert meta=={'version':VERSION,'build':BUILD}
 assert json.loads((ROOT/'package.json').read_text())['version']==VERSION
 assert f'APP_VERSION = "{VERSION}"' in (ROOT/'worker/wrangler.toml').read_text()
 assert f"APP_VERSION = '{VERSION}'" in (ROOT/'worker/src/index.js').read_text()
 assert f'versionName = "{VERSION}"' in (ROOT/'native/app/build.gradle.kts').read_text()
 html=(ROOT/'public/index.html').read_text();assert all(v==BUILD for v in re.findall(r'\?v=(\d+)',html))
 assert '?v=13403' not in (ROOT/'public/boot.js').read_text()
 report={'version':VERSION,'build':BUILD,'tests':counts,'android':{'xmlAndStringReferences':'passed','apkCompiled':False,'reason':'Android SDK/Gradle unavailable; Google download DNS unavailable'},'cloudflareLiveDeploymentTested':False,'productionDataModified':False}
 (qa/'SUMMARY.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 stage=Path('/data/final-stage');shutil.rmtree(stage,ignore_errors=True);release=stage/'messenger';release.mkdir(parents=True)
 dirs={'public','worker','install','tools','qa'}
 for p in ROOT.rglob('*'):
  if not p.is_file() or not eligible(p,ROOT):continue
  rel=p.relative_to(ROOT)
  if len(rel.parts)>1 and rel.parts[0] not in dirs:continue
  if len(rel.parts)==1 and p.suffix.lower()=='.zip':continue
  q=release/rel;q.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,q)
 manifest={str(p.relative_to(release)):hashlib.sha256(p.read_bytes()).hexdigest() for p in release.rglob('*') if p.is_file()}
 (release/'RELEASE-MANIFEST.json').write_text(json.dumps({'version':VERSION,'build':BUILD,'files':manifest},indent=2)+'\n')
 out=Path('/data')/f'messenger-{VERSION}.zip';zipdir(release,out,'messenger')
 # Full source embeds this exact ready-to-deploy release, not the old release folder.
 fullstage=stage/'app';fullstage.mkdir()
 for p in ROOT.rglob('*'):
  if p.is_file() and eligible(p,ROOT) and p.suffix.lower()!='.zip':
   rel=p.relative_to(ROOT);q=fullstage/rel;q.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,q)
 (fullstage/'release').mkdir();shutil.copy2(out,fullstage/'release'/out.name)
 full=Path('/data')/f'messenger-fixed-full-{BUILD}.zip';zipdir(fullstage,full,'app')
 # Read both archives, compare every shared source byte, verify nested release.
 with zipfile.ZipFile(out) as z,zipfile.ZipFile(full) as f:
  assert f.read('app/release/'+out.name)==out.read_bytes()
  for rel,h in manifest.items():
   assert hashlib.sha256(z.read('messenger/'+rel)).hexdigest()==h
   assert f.read('app/'+rel)==z.read('messenger/'+rel),(rel,'source/release mismatch')
  assert not any(n.endswith('.apk') for n in f.namelist())
  assert not any(n.endswith('/data.json') or n.endswith('/.secret') for n in z.namelist())
 (Path('/data')/'FINAL-DELIVERY.json').write_text(json.dumps({'report':report,'files':[{'name':p.name,'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [full,out]]},indent=2)+'\n')
 print(Path('/data/FINAL-DELIVERY.json').read_text(),flush=True)
if __name__=='__main__':
 if len(sys.argv)>1 and sys.argv[1]=='pack':pack()
 else:apply()
