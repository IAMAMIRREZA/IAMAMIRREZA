# -*- coding: utf-8 -*-
"""Stamps the version, stages a shareable tree, and writes both archives."""
import io, os, re, shutil, subprocess, sys, zipfile

APP = '/data/app'
REL = '/data/rel'
STAGE_ROOT = '/data/stage'
STAGE = STAGE_ROOT + '/messenger'

VERSION = '13.7.1'
CACHE_BUSTER = '13471'
SW_CACHE = 'messenger-shell-v78'

# The release tree carries the application only: no Cloudflare worker, no
# Android sources, no live database, and no uploaded media.
SKIP_DIRS = set(['worker', 'native', 'uploads', 'bugshot', 'release',
                 'node_modules', '.git', '.claude', '.wrangler', 'mobile'])
SKIP_FILES = set(['data.json', '.secret', 'glass.css.v1.bak'])
SKIP_EXT = ('.bak', '.log', '.zip', '.apk', '.keystore', '.jks')

fails = []


def sub(path, pattern, repl, label, expect=None):
    s = io.open(path, encoding='utf-8', newline='').read()
    out, n = re.subn(pattern, repl, s)
    if expect is not None and n != expect:
        fails.append('%s (%d of %d)' % (label, n, expect))
        print('FAIL  %-44s %d of %d' % (label, n, expect))
        return
    io.open(path, 'w', encoding='utf-8', newline='').write(out)
    print('OK    %-44s %d' % (label, n))


print('=== 1. version markers ===')
sub(APP + '/public/index.html', r'\?v=\d+', '?v=' + CACHE_BUSTER,
    'index.html cache buster', 31)
sub(APP + '/public/index.html', r'var BUILD = "[\d.]+"',
    'var BUILD = "%s"' % VERSION, 'index.html build stamp', 1)
sub(APP + '/public/sw.js', r'messenger-shell-v\d+', SW_CACHE,
    'service worker cache name', 1)
sub(APP + '/package.json', r'"version": "[^"]+"',
    '"version": "%s"' % VERSION, 'package.json version', 1)

if fails:
    print('')
    print('FAILED: ' + ', '.join(fails))
    sys.exit(1)

print('')
print('=== 2. staging ===')
if os.path.isdir(STAGE_ROOT):
    shutil.rmtree(STAGE_ROOT)
os.makedirs(STAGE)

copied = 0
for root, dirs, files in os.walk(APP):
    rel = os.path.relpath(root, APP)
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    target = STAGE if rel == '.' else os.path.join(STAGE, rel)
    if not os.path.isdir(target):
        os.makedirs(target)
    for name in files:
        if name in SKIP_FILES or name.endswith(SKIP_EXT):
            continue
        shutil.copy2(os.path.join(root, name), os.path.join(target, name))
        copied += 1
print('OK    staged %d files' % copied)

for name, mode in [('README.md', 0o644), ('install.sh', 0o755),
                   ('install-windows.bat', 0o644)]:
    shutil.copy2(os.path.join(REL, name), os.path.join(STAGE, name))
    os.chmod(os.path.join(STAGE, name), mode)
    print('OK    added %s' % name)

LICENSE = u"""MIT License

Copyright (c) 2026 Messenger contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""

GITIGNORE = u"""node_modules/
uploads/
data.json
data.json.bak
.secret
*.log
*.zip
*.apk
*.keystore
*.jks
runtime/
.DS_Store
Thumbs.db
"""

io.open(os.path.join(STAGE, 'LICENSE'), 'w', encoding='utf-8', newline='\n').write(LICENSE)
io.open(os.path.join(STAGE, '.gitignore'), 'w', encoding='utf-8', newline='\n').write(GITIGNORE)
print('OK    added LICENSE and .gitignore')

print('')
print('=== 3. archives ===')
release_dir = os.path.join(APP, 'release')
if not os.path.isdir(release_dir):
    os.makedirs(release_dir)
for name in os.listdir(release_dir):
    if name.endswith('.zip'):
        os.remove(os.path.join(release_dir, name))
        print('..    removed stale %s' % name)

RELEASE_ZIP = os.path.join(release_dir, 'messenger-%s.zip' % VERSION)
FULL_ZIP = '/data/messenger-fixed-full-13.zip'
if os.path.exists(FULL_ZIP):
    os.remove(FULL_ZIP)

rc = subprocess.call(['zip', '-q', '-r', '-9', RELEASE_ZIP, 'messenger'], cwd=STAGE_ROOT)
print('%s  release archive (exit %d)' % ('OK   ' if rc == 0 else 'FAIL ', rc))
if rc != 0:
    fails.append('release archive')

rc = subprocess.call(['zip', '-q', '-r', '-9', FULL_ZIP, 'app'], cwd='/data')
print('%s  full archive (exit %d)' % ('OK   ' if rc == 0 else 'FAIL ', rc))
if rc != 0:
    fails.append('full archive')

print('')
print('=== 4. verification ===')


def audit(path, label):
    if not os.path.exists(path):
        fails.append('%s missing' % label)
        print('FAIL  %s is missing' % label)
        return None
    z = zipfile.ZipFile(path)
    names = z.namelist()
    raw = sum(i.file_size for i in z.infolist())
    print('%s' % label)
    print('  file          %s' % os.path.basename(path))
    print('  size          %d bytes (%.1f MB)' % (os.path.getsize(path),
                                                  os.path.getsize(path) / 1048576.0))
    print('  entries       %d' % len(names))
    print('  uncompressed  %.1f MB' % (raw / 1048576.0))
    print('  worker        %d entries' % len([n for n in names if '/worker/' in n]))
    print('  emoji-apple   %d entries' % len([n for n in names if 'emoji-apple/' in n]))
    return names


names = audit(RELEASE_ZIP, 'RELEASE (shareable, worker-free)')
if names:
    for must in ['messenger/README.md', 'messenger/install.sh',
                 'messenger/install-windows.bat', 'messenger/LICENSE',
                 'messenger/server.js']:
        if must in names:
            print('  present       %s' % must)
        else:
            fails.append('release missing ' + must)
            print('  MISSING       %s' % must)
    for never in ['messenger/data.json', 'messenger/.secret']:
        if never in names:
            fails.append('release leaks ' + never)
            print('  LEAKED        %s' % never)
        else:
            print('  absent        %s' % never)

print('')
audit(FULL_ZIP, 'FULL (everything, worker included)')


print('')
print('=== 5. wiring gates ===')


def gate(ok, label):
    if ok:
        print('OK    %s' % label)
    else:
        fails.append(label)
        print('FAIL  %s' % label)


def text(rel):
    p = os.path.join(APP, rel)
    if not os.path.exists(p):
        return ''
    return io.open(p, encoding='utf-8', newline='').read()


idx = text('public/index.html')
sw = text('public/sw.js')
css = text('public/style.css')
for name in ['groups9.js', 'pip9.js', 'r7.js']:
    gate(idx.count(name) >= 1, 'the page loads %s' % name)
    gate(sw.count(name) >= 1, '%s is cached offline' % name)
for rel in ['public/pip9.js', 'public/groups9.js', 'public/r7.js']:
    p = os.path.join(APP, rel)
    gate(os.path.exists(p) and os.path.getsize(p) > 2000, '%s is present' % rel)
gate('.gm-back' in css, 'management styles are present')
gate('.pip-box' in css, 'mini player styles are present')

broken = []
for root, dirs, files in os.walk(os.path.join(APP, 'public')):
    dirs[:] = [d for d in dirs if d not in ('emoji-apple', 'stickers', 'fonts')]
    for f in files:
        if not f.endswith('.js'):
            continue
        p = os.path.join(root, f)
        try:
            body = io.open(p, encoding='utf-8').read()
        except Exception:
            continue
        if body.count(u'\ufffd'):
            broken.append(f)
gate(not broken, 'no damaged characters in scripts (%s)' % (', '.join(broken) or 'clean'))

keys = text('public/i18n.js')
for k in ['Manage members and rights', 'Play in mini player', 'Lock scope',
          'One-time photo', 'Recent actions']:
    gate(k in keys, 'English wording for "%s"' % k)

native = os.path.join(APP, 'native/app/src/main')


def ntext(rel):
    p = os.path.join(native, rel)
    if not os.path.exists(p):
        return ''
    return io.open(p, encoding='utf-8', newline='').read()


gate('filter_private' in ntext('java/ir/local/messenger/MainActivity.kt'),
     'android has the private chat filter')
gate('"amoled"' in ntext('java/ir/local/messenger/Palette.kt'),
     'android has the deep black theme')
chat = ntext('java/ir/local/messenger/ChatActivity.kt')
gate('installAdminButton' in chat, 'android shows the management control')
gate('put("once", true)' in chat, 'android can send a one-time photo')
gate('sheet_once' in ntext('res/layout/sheet_attach.xml'),
     'android attachment sheet has the one-time row')

gate(os.path.exists(os.path.join(APP, 'tools/adminctl.js')), 'the account recovery tool ships')
gate(os.path.exists(os.path.join(APP, 'start-lan.sh')), 'the linux one-click launcher ships')
gate('verifyPass' in io.open(os.path.join(APP, 'server.js'), encoding='utf-8').read(),
     'old passwords are accepted and upgraded')

import collections as _c
_res = os.path.join(APP, 'native/app/src/main/res')
_dupes = []
for _root, _dirs, _files in os.walk(_res):
    for _f in _files:
        if not _f.endswith('.xml'):
            continue
        _s = io.open(os.path.join(_root, _f), encoding='utf-8', newline='').read()
        _items = re.findall(r'<(string|plurals|string-array|color|dimen|bool|integer|style)\s+name="([^"]+)"', _s)
        for _k, _v in _c.Counter(_items).items():
            if _v > 1:
                _dupes.append('%s/%s' % (_f, _k[1]))
gate(not _dupes, 'android resource names are unique (%s)' % (', '.join(_dupes) or 'clean'))

print('')
print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
