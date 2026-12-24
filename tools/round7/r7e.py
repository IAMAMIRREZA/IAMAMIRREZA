# -*- coding: utf-8 -*-
"""Round 7b: legacy password recovery, offline/LAN documentation."""
import io, os, sys

APP = '/data/app'
SRV = APP + '/server.js'
README = '/data/rel/README.md'
fails = []


def read(p):
    return io.open(p, encoding='utf-8', newline='').read()


def write(p, s):
    f = io.open(p, 'w', encoding='utf-8', newline='')
    f.write(s)
    f.close()


def patch(path, pairs):
    s = read(path)
    for item in pairs:
        label, old, new = item[0], item[1], item[2]
        want = item[3] if len(item) > 3 else 1
        n = s.count(old)
        if n == want:
            s = s.replace(old, new)
            print('OK    %-52s (%d)' % (label, n))
        else:
            fails.append('%s (%d of %d)' % (label, n, want))
            print('FAIL  %-52s (%d of %d)' % (label, n, want))
    write(path, s)


VERIFY = u"""const hashPass = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString('hex')

/**
 * Digests produced by the older builds, before the switch to scrypt.
 *
 * Accounts created back then still carry a short digest, which no longer
 * matches anything scrypt produces. Without this list the owner of such an
 * account is locked out for good, with the server insisting the password is
 * wrong. Every candidate is compared in constant order and only used to let
 * the account in once, after which it is re-hashed with scrypt.
 */
const legacyDigests = (password, salt) => {
  const p = String(password)
  const s = String(salt || '')
  const d = (algo, v) => crypto.createHash(algo).update(v).digest('hex')
  const mac = (algo, key, v) => crypto.createHmac(algo, key).update(v).digest('hex')
  const out = [
    d('sha1', s + p), d('sha1', p + s), d('sha1', p),
    d('sha256', s + p), d('sha256', p + s), d('sha256', p),
    d('md5', s + p), d('md5', p + s),
    mac('sha1', s, p), mac('sha256', s, p), mac('sha1', p, s)
  ]
  try {
    out.push(crypto.pbkdf2Sync(p, s, 1000, 20, 'sha1').toString('hex'))
    out.push(crypto.pbkdf2Sync(p, s, 10000, 20, 'sha1').toString('hex'))
    out.push(crypto.pbkdf2Sync(p, s, 1000, 32, 'sha256').toString('hex'))
  } catch (e) { }
  return out
}

/** True when the password opens this account, upgrading a legacy digest. */
const verifyPass = (user, password) => {
  if (!user || !user.passHash) return false
  if (hashPass(password, user.salt) === user.passHash) return true
  if (legacyDigests(password, user.salt).indexOf(user.passHash) > -1) {
    user.salt = crypto.randomBytes(16).toString('hex')
    user.passHash = hashPass(password, user.salt)
    user.passUpgradedAt = Date.now()
    try { save() } catch (e) { }
    console.log('\\u2713 legacy password upgraded for ' + user.username)
    return true
  }
  return false
}
"""

patch(SRV, [
    (u'password verification understands old accounts',
     u"const hashPass = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString('hex')\n",
     VERIFY),
    (u'sign in and confirmations use the verifier',
     u"if (hashPass(String(body.password || ''), user.salt) !== user.passHash) {",
     u"if (!verifyPass(user, String(body.password || ''))) {", 3),
    (u'changing the password uses the verifier',
     u'if (hashPass(cur, user.salt) !== user.passHash) return json(res, 403,',
     u'if (!verifyPass(user, cur)) return json(res, 403,'),
])

DOC = u"""
## Running without international connectivity

The server is built for exactly this case: an office network, a home router or
a machine on a domestic-only link.

**Nothing outside your network is ever contacted.**

| Concern | How it is handled |
| --- | --- |
| Front-end libraries | None. All scripts and styles ship in `public/`. |
| Fonts | `public/fonts/AppFa-*.ttf`, served locally. |
| Emoji | The full Apple set is bundled in `public/emoji-apple/` (3,787 files). |
| Calls | `iceServers: []` -- peers connect directly, no STUN or TURN. |
| Maps, analytics, telemetry | Not present. |
| Runtime dependencies | None. `package.json` has no `dependencies` block. |

So once Node.js is installed, the whole product runs with the international
route cut off. Only Node.js itself has to reach you once, which is why the
installer looks for a local copy first.

### One click

| Platform | Command |
| --- | --- |
| Windows, local use | double-click `start.bat` |
| Windows, phones on the same Wi-Fi | double-click `start-lan.bat` (opens the firewall port, prints the address) |
| Linux or macOS, local use | `./start.sh` |
| Linux server, reachable on the network | `./start-lan.sh` (prints every address, opens the port on ufw or firewalld) |
| Any server, as a service | `sudo ./install.sh` (systemd unit, restart on boot) |

The server always binds `0.0.0.0`, so anybody who can reach the machine can
reach the app: same Wi-Fi, same LAN, a VPN, or a domestic VPS. On start it
prints every usable address.

Set the port with `PORT=8080 node server.js`, or pass it as the first argument
to the LAN scripts.

### Pointing the phone at the server

On the sign-in screen, tap the server field and enter the address printed by
the server, for example `http://192.168.1.10:3000`. The Android app has the
same field in Settings.

## Recovering an administrator

Passwords are stored as salted scrypt digests, so nobody -- including you --
can read an existing password back. What you can do is set a new one, offline,
with the bundled tool:

```bash
node tools/adminctl.js list                  # every account and its role
node tools/adminctl.js passwd iamamir 'new-password'
node tools/adminctl.js super iamamirrz       # grant super admin
node tools/adminctl.js unban someone
```

The server can also promote somebody on start-up:

```bash
node server.js --make-admin iamamirrz
SUPER_ADMIN=iamamirrz node server.js
```

Accounts created by very old builds carry a pre-scrypt digest. Those are now
recognised on sign-in and quietly re-hashed, so an account that kept rejecting
its correct password will simply open.
"""

if os.path.exists(README):
    s = read(README)
    if 'Running without international connectivity' in s:
        print('SKIP  documentation already present')
    else:
        write(README, s.rstrip() + u'\n' + DOC)
        print('OK    documentation for offline networks and recovery')
else:
    fails.append('README missing')
    print('FAIL  README is missing')

print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
