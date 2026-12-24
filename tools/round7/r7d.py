# -*- coding: utf-8 -*-
"""Round 7b: duplicate resources, super admin recovery, LAN readiness."""
import io, json, os, re, sys

APP = '/data/app'
RES = APP + '/native/app/src/main/res'
J = APP + '/native/app/src/main/java/ir/local/messenger'
fails = []


def read(p):
    return io.open(p, encoding='utf-8', newline='').read()


def write(p, s):
    f = io.open(p, 'w', encoding='utf-8', newline='')
    f.write(s)
    f.close()


def patch(path, pairs):
    s = read(path)
    for label, old, new in pairs:
        n = s.count(old)
        if n == 1:
            s = s.replace(old, new)
            print('OK    ' + label)
        else:
            fails.append('%s (%d)' % (label, n))
            print('FAIL  %-52s (%d matches)' % (label, n))
    write(path, s)


# ---------------------------------------------------------------- duplicates
# The call log reused two names that the call screen already owned, which is
# what made mergeReleaseResources refuse the build.
patch(RES + '/values/strings.xml', [
    (u'call log incoming label (fa)',
     u'    <string name="call_incoming">\u0648\u0631\u0648\u062f\u06cc</string>\n',
     u'    <string name="call_log_incoming">\u0648\u0631\u0648\u062f\u06cc</string>\n'),
    (u'call log video label (fa)',
     u'    <string name="call_video">\u062a\u0635\u0648\u06cc\u0631\u06cc</string>\n',
     u'    <string name="call_log_video">\u062a\u0635\u0648\u06cc\u0631\u06cc</string>\n'),
])
patch(RES + '/values-en/strings.xml', [
    (u'call log incoming label (en)',
     u'    <string name="call_incoming">Incoming</string>\r\n',
     u'    <string name="call_log_incoming">Incoming</string>\r\n'),
    (u'call log video label (en)',
     u'    <string name="call_video">Video</string>\r\n',
     u'    <string name="call_log_video">Video</string>\r\n'),
])
patch(J + '/MainActivity.kt', [
    (u'call log uses its own incoming label',
     u'                            else getString(R.string.call_incoming)\n',
     u'                            else getString(R.string.call_log_incoming)\n'),
    (u'call log uses its own video label',
     u'                        if (c.optBoolean("video")) getString(R.string.call_video)\n',
     u'                        if (c.optBoolean("video")) getString(R.string.call_log_video)\n'),
])

# every resource name must now be unique in every file
import collections
dupes = []
for root, dirs, files in os.walk(RES):
    for f in files:
        if not f.endswith('.xml'):
            continue
        p = os.path.join(root, f)
        s = read(p)
        items = re.findall(
            r'<(string|plurals|string-array|integer-array|color|dimen|bool|integer|style)\s+name="([^"]+)"', s)
        for k, v in collections.Counter(items).items():
            if v > 1:
                dupes.append('%s %s' % (os.path.basename(p), k[1]))
if dupes:
    fails.append('duplicate resources: ' + ', '.join(dupes))
    print('FAIL  duplicate resources: ' + ', '.join(dupes))
else:
    print('OK    every resource name is unique')

# --------------------------------------------------------------- super admin
DB = APP + '/data.json'
if os.path.exists(DB):
    db = json.load(io.open(DB, encoding='utf-8'))
    want = 'iamamirrz'
    hit = None
    for u in db.get('users', []):
        if str(u.get('username', '')).lower() == want:
            hit = u
    if hit is None:
        fails.append('%s not found' % want)
        print('FAIL  %s was not found in the database' % want)
    else:
        hit['superAdmin'] = True
        hit['banned'] = False
        io.open(DB, 'w', encoding='utf-8').write(
            json.dumps(db, ensure_ascii=False, indent=2))
        print('OK    %s is a super admin now' % want)
else:
    print('SKIP  no live database in this tree')

print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
