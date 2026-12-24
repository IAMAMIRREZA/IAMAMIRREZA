# -*- coding: utf-8 -*-
"""Bumps the build script to 13.7.0 and adds the wiring gates."""
import io, re, sys

P = '/data/build.py'
s = io.open(P, encoding='utf-8', newline='').read()
fails = []

def rep(label, old, new):
    global s
    n = s.count(old)
    if n == 1:
        s = s.replace(old, new)
        print('OK    ' + label)
    else:
        fails.append('%s (%d)' % (label, n))
        print('FAIL  %-52s (%d matches)' % (label, n))

rep('version markers',
    u"VERSION = '13.6.0'\nCACHE_BUSTER = '13460'\nSW_CACHE = 'messenger-shell-v76'",
    u"VERSION = '13.7.0'\nCACHE_BUSTER = '13470'\nSW_CACHE = 'messenger-shell-v77'")

s2, n = re.subn(r"messenger-fixed-full-11\.zip", "messenger-fixed-full-12.zip", s)
if n >= 1:
    s = s2
    print('OK    full archive name (%d)' % n)
else:
    fails.append('full archive name (0)')
    print('FAIL  full archive name (0 matches)')

GATES = u'''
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
        if body.count(u'\\ufffd'):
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
'''

rep('wiring gates',
    u"print('')\nprint('FAILED: ' + (', '.join(fails) if fails else 'none'))",
    GATES + u"\nprint('')\nprint('FAILED: ' + (', '.join(fails) if fails else 'none'))")

io.open(P, 'w', encoding='utf-8', newline='').write(s)
print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
