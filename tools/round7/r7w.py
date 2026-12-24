# -*- coding: utf-8 -*-
"""Round seven, web side.

Re-applies the round six wiring that a sandbox rollback removed, then adds
this round's work: one download button instead of two, an app lock that can
be limited to a single device, a peek that is not cancelled by a text
selection, secret chats with no copy or forward path, and a one-time photo
that can actually be composed.
"""
import io
import sys

APP = '/data/app/public/app.js'
IDX = '/data/app/public/index.html'
SW = '/data/app/public/sw.js'
LOCK = '/data/app/public/applock.js'
CSS = '/data/app/public/style.css'
E2E = '/data/app/public/e2e-chat.js'
SRV = '/data/app/server.js'
I18N = '/data/app/public/i18n.js'

fails = []


def read(p):
    return io.open(p, encoding='utf-8', newline='').read()


def write(p, s):
    io.open(p, 'w', encoding='utf-8', newline='').write(s)


def patch(path, pairs, soft=False):
    src = read(path)
    for old, new, label in pairs:
        n = src.count(old)
        if n != 1:
            if soft and n == 0:
                print('SKIP  %-52s (absent)' % label)
                continue
            fails.append('%s (%d)' % (label, n))
            print('FAIL  %-52s (%d matches)' % (label, n))
            continue
        src = src.replace(old, new, 1)
        print('OK    %s' % label)
    write(path, src)


def append_once(path, block, marker, label):
    src = read(path)
    if marker in src:
        print('SKIP  %-52s (already present)' % label)
        return
    if not src.endswith('\n'):
        src += '\n'
    write(path, src + block)
    print('OK    %s' % label)


F = u'\ufffd\ufffd'

# ---------------------------------------------------------------- #
# 1. Load order. The management panel and the mini player were built
#    last round but never referenced by the page, which is why neither
#    feature appeared anywhere.
# ---------------------------------------------------------------- #
patch(IDX, [(
    u'<script src="i18n.js?v=13460"></script>',
    u'<script src="groups9.js?v=13460"></script>\n'
    u'<script src="pip9.js?v=13460"></script>\n'
    u'<script src="r7.js?v=13460"></script>\n'
    u'<script src="i18n.js?v=13460"></script>',
    'page loads management, mini player and guards',
)])

patch(SW, [(
    u"'./tg6.js' + V,",
    u"'./tg6.js' + V, './groups9.js' + V, './pip9.js' + V, './r7.js' + V,",
    'the three files are cached offline',
)], soft=True)

# ---------------------------------------------------------------- #
# 2. Text damaged by an earlier patch run.
# ---------------------------------------------------------------- #
patch(APP, [
    (u'\u0644\u06cc\u0646\u06a9 ' + F + u'\u0639\u0648\u062a',
     u'\u0644\u06cc\u0646\u06a9 \u062f\u0639\u0648\u062a',
     'repaired invite link label'),
    (F + u'\u0627 \u06cc\u06a9 \u0636\u0631\u0628\u0647',
     u'\u06cc\u0627 \u06cc\u06a9 \u0636\u0631\u0628\u0647',
     'repaired voice button tooltip'),
], soft=True)

patch(E2E, [
    (u'\u0641\u0631\u0633\u062a' + F + u'\u062f\u0647',
     u'\u0641\u0631\u0633\u062a\u0627\u062f\u0647',
     'repaired secret chat media notice'),
], soft=True)

# ---------------------------------------------------------------- #
# 3. One download button on a media bubble, not two.
# ---------------------------------------------------------------- #
patch(APP, [(
    u"  const a = document.createElement('a')\n"
    u"  a.className = 'med-dl'\n"
    u"  a.href = abs(md.url)\n"
    u"  a.download = md.name || 'file'\n"
    u"  a.title = '\u062f\u0627\u0646\u0644\u0648\u062f'\n"
    u"  a.rel = 'noopener'\n"
    u"  a.innerHTML = icon('download', 16)\n"
    u"  a.onclick = e => e.stopPropagation()\n"
    u"  box.appendChild(a)\n"
    u"  return box",
    u"  /* The bubble used to carry its own download button on top of the one\n"
    u"     the full screen viewer already provides, which left two overlapping\n"
    u"     controls on every photo. The wrapper is kept because the mini player\n"
    u"     badge is positioned against it. */\n"
    u"  return box",
    'media bubble keeps a single download control',
)])

# ---------------------------------------------------------------- #
# 4. Peek. A hold on an avatar started a selection drag, and the
#    selection swallowed the gesture.
# ---------------------------------------------------------------- #
patch(APP, [(
    u"  host.addEventListener('mousedown', function (e) { if (e.button === 0) start() })",
    u"  host.addEventListener('mousedown', function (e) {\n"
    u"    if (e.button !== 0) return\n"
    u"    /* Without this the browser begins selecting the row, and the\n"
    u"       selection cancels the hold before it completes. */\n"
    u"    e.preventDefault()\n"
    u"    start()\n"
    u"  })\n"
    u"  host.addEventListener('mousemove', function (e) { if (e.buttons) { peekMoved = true; stop() } })\n"
    u"  host.addEventListener('dragstart', function (e) { e.preventDefault() })",
    'holding an avatar opens a peek instead of selecting',
)])

# ---------------------------------------------------------------- #
# 5. Secret chats: no copy, no forward, no saving.
# ---------------------------------------------------------------- #
patch(APP, [
    (u"function msgMenu (e, m) {\n"
     u"  const c = S.chats.get(S.active)\n"
     u"  const items = []",
     u"function msgMenu (e, m) {\n"
     u"  const c = S.chats.get(S.active)\n"
     u"  /* A secret message may not leave the conversation by any route the\n"
     u"     application controls. */\n"
     u"  const sealed = !!(c && c.secret)\n"
     u"  const items = []",
     'message menu knows when a chat is secret'),
    (u"  if (m.text) items.push({ icon: 'copy', label: '\u06a9\u067e\u06cc \u0645\u062a\u0646', fn: () => { navigator.clipboard && navigator.clipboard.writeText(m.text); toast('\u06a9\u067e\u06cc \u0634\u062f') } })\n"
     u"  items.push({ icon: 'forward', label: '\u0647\u062f\u0627\u06cc\u062a (\u0641\u0648\u0631\u0648\u0627\u0631\u062f)', fn: () => forwardModal(m) })",
     u"  if (m.text && !sealed) items.push({ icon: 'copy', label: '\u06a9\u067e\u06cc \u0645\u062a\u0646', fn: () => { navigator.clipboard && navigator.clipboard.writeText(m.text); toast('\u06a9\u067e\u06cc \u0634\u062f') } })\n"
     u"  if (!sealed) items.push({ icon: 'forward', label: '\u0647\u062f\u0627\u06cc\u062a (\u0641\u0648\u0631\u0648\u0627\u0631\u062f)', fn: () => forwardModal(m) })",
     'no copy or forward inside a secret chat'),
    (u"    items.push({ icon: 'download', label: lb, fn: () => downloadMedia(m.media) })\n"
     u"    items.push({ icon: 'eye', label: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0631\u0633\u0627\u0646\u0647', fn: () => openMediaChooser(m.media, m.seq) })",
     u"    if (!sealed) items.push({ icon: 'download', label: lb, fn: () => downloadMedia(m.media) })\n"
     u"    items.push({ icon: 'eye', label: '\u0628\u0627\u0632 \u06a9\u0631\u062f\u0646 \u0631\u0633\u0627\u0646\u0647', fn: () => openMediaChooser(m.media, m.seq) })",
     'no media saving inside a secret chat'),
    (u"$('sel-forward').onclick = () => { const ms = selMsgs(); endSel(); if (ms.length) forwardModal(ms) }",
     u"$('sel-forward').onclick = () => {\n"
     u"  if (typeof secretActive === 'function' && secretActive()) { toast(tr('\u062f\u0631 \u0686\u062a\u0650 \u0633\u0631\u0651\u06cc \u0647\u062f\u0627\u06cc\u062a \u0645\u0645\u06a9\u0646 \u0646\u06cc\u0633\u062a')); return }\n"
     u"  const ms = selMsgs(); endSel(); if (ms.length) forwardModal(ms)\n"
     u"}",
     'selection toolbar refuses to forward secret messages'),
])

# ---------------------------------------------------------------- #
# 6. One-time photos could be armed but the flag never reached the
#    server, so every photo was sent as an ordinary one.
# ---------------------------------------------------------------- #
patch(APP, [
    (u"    await sendMessage({\n"
     u"      text: caption || '',\n"
     u"      media: {\n"
     u"        url: up.url, kind, name: file.name || 'file', size: up.size,\n"
     u"        blur: blur || undefined,\n"
     u"        spoiler: spoiler ? true : undefined,",
     u"    /* The one-time switch is consumed here so a single armed send does\n"
     u"       not leak into the next attachment. */\n"
     u"    const oneTime = !!(typeof onceIsArmed === 'function' && onceIsArmed() && (kind === 'image' || kind === 'video'))\n"
     u"    if (oneTime && typeof setOnceArmed === 'function') setOnceArmed(false)\n"
     u"    await sendMessage({\n"
     u"      text: caption || '',\n"
     u"      media: {\n"
     u"        url: up.url, kind, name: file.name || 'file', size: up.size,\n"
     u"        blur: blur || undefined,\n"
     u"        once: oneTime ? true : undefined,\n"
     u"        spoiler: spoiler ? true : undefined,",
     'a one-time attachment is sent as one-time'),
    (u"    { icon: 'image', label: tr('\u0639\u06a9\u0633 \u06cc\u0627 \u0648\u06cc\u062f\u06cc\u0648'), fn: () => pickFile('image/*,video/*') },",
     u"    { icon: 'image', label: tr('\u0639\u06a9\u0633 \u06cc\u0627 \u0648\u06cc\u062f\u06cc\u0648'), fn: () => pickFile('image/*,video/*') },\n"
     u"    { icon: 'lock', label: tr('\u0639\u06a9\u0633 \u06cc\u06a9\u200c\u0628\u0627\u0631\u0645\u0635\u0631\u0641'), fn: () => { if (typeof setOnceArmed === 'function') setOnceArmed(true); pickFile('image/*,video/*') } },",
     'attachment menu can compose a one-time photo'),
])

# ---------------------------------------------------------------- #
# 7. App lock scope. Until now the lock was pushed to the account, so
#    signing in anywhere asked for the same passcode. A device scope is
#    offered alongside that.
# ---------------------------------------------------------------- #
patch(LOCK, [
    (u"  var KEY = 'mrxAppLock'",
     u"  var KEY = 'mrxAppLock'\n"
     u"  /*\n"
     u"   * Scope of the lock.\n"
     u"   *\n"
     u"   * 'account' is the original behaviour: the passcode is stored with the\n"
     u"   * account, so every session asks for it. 'device' keeps the passcode in\n"
     u"   * this browser only and tells the server the account is unlocked, which\n"
     u"   * is what someone wants when the lock is meant to guard a shared\n"
     u"   * computer rather than the account itself.\n"
     u"   *\n"
     u"   * It is deliberately a separate key so the stored lock record keeps the\n"
     u"   * shape older builds expect.\n"
     u"   */\n"
     u"  var SKEY = 'mrxAppLockScope'\n"
     u"  function scopeGet () {\n"
     u"    try { return localStorage.getItem(SKEY) === 'device' ? 'device' : 'account' } catch (e) { return 'account' }\n"
     u"  }\n"
     u"  function scopeSet (v) {\n"
     u"    try { localStorage.setItem(SKEY, v === 'device' ? 'device' : 'account') } catch (e) {}\n"
     u"  }",
     'lock scope is remembered'),
    (u"  function serverState (lock) {\n    if (!lock || !lock.on) {",
     u"  function serverState (lock) {\n"
     u"    /* A device scoped lock is owned by this browser, so nothing the\n"
     u"       account reports may switch it on or off. */\n"
     u"    if (scopeGet() === 'device') return\n"
     u"    if (!lock || !lock.on) {",
     'the account cannot override a device lock'),
    (u"    var body = st.on\n"
     u"      ? { on: true, salt: st.salt, hash: st.hash, after: st.after, bio: st.bio }\n"
     u"      : { on: false }",
     u"    var body = (st.on && scopeGet() !== 'device')\n"
     u"      ? { on: true, salt: st.salt, hash: st.hash, after: st.after, bio: st.bio }\n"
     u"      : { on: false }",
     'a device lock is never published to the account'),
    (u"  function lockedOptions (b, ui, again) {\n    var g2 = ui.block()",
     u"  function lockedOptions (b, ui, again) {\n"
     u"    var gs = ui.block()\n"
     u"    var dev = scopeGet() === 'device'\n"
     u"    var sd = ui.sw(dev, function () {\n"
     u"      var now = scopeGet() === 'device' ? 'account' : 'device'\n"
     u"      scopeSet(now)\n"
     u"      push()\n"
     u"      toast(now === 'device'\n"
     u"        ? '\u0642\u0641\u0644 \u0641\u0642\u0637 \u0631\u0648\u06cc \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647'\n"
     u"        : '\u0642\u0641\u0644 \u0631\u0648\u06cc \u0647\u0645\u0647\u0654 \u062f\u0633\u062a\u06af\u0627\u0647\u200c\u0647\u0627')\n"
     u"      again()\n"
     u"    })\n"
     u"    gs.appendChild(ui.row('shield',\n"
     u"      '\u0641\u0642\u0637 \u0631\u0648\u06cc \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647',\n"
     u"      '\u0631\u0645\u0632 \u0641\u0642\u0637 \u0647\u0645\u06cc\u0646 \u0645\u0631\u0648\u0631\u06af\u0631 \u0631\u0627 \u0642\u0641\u0644 \u0645\u06cc\u200c\u06a9\u0646\u062f\u061b \u0648\u0631\u0648\u062f \u0627\u0632 \u06af\u0648\u0634\u06cc \u0631\u0645\u0632 \u0646\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u062f',\n"
     u"      sd, function () { sd.click() }))\n"
     u"    b.append(ui.header('\u062f\u0627\u0645\u0646\u0647\u0654 \u0642\u0641\u0644'), gs)\n"
     u"    b.appendChild(hint(dev\n"
     u"      ? '\u0642\u0641\u0644 \u0631\u0648\u06cc \u0647\u0645\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647 \u0630\u062e\u06cc\u0631\u0647 \u0634\u062f\u0647 \u0648 \u0628\u0647 \u062d\u0633\u0627\u0628 \u0634\u0645\u0627 \u0641\u0631\u0633\u062a\u0627\u062f\u0647 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f.'\n"
     u"      : '\u0642\u0641\u0644 \u0631\u0648\u06cc \u062d\u0633\u0627\u0628 \u0634\u0645\u0627 \u0630\u062e\u06cc\u0631\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f\u060c \u067e\u0633 \u0647\u0631 \u062f\u0633\u062a\u06af\u0627\u0647\u06cc \u06a9\u0647 \u0628\u0627 \u0622\u0646 \u0648\u0627\u0631\u062f \u0634\u0648\u06cc\u062f \u0631\u0645\u0632 \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u062f.'))\n"
     u"    var g2 = ui.block()",
     'lock scope can be chosen in settings'),
])

# ---------------------------------------------------------------- #
# 8. Secret chats are bound to a device. A client that sends no device
#    identifier used to see every secret chat, which is the leak that
#    was reported.
# ---------------------------------------------------------------- #
patch(SRV, [(
    u"function secretVisible (chat, userId, deviceId) {\n"
    u"  if (!chat || !chat.secret) return true\n"
    u"  const bound = secretDeviceOf(chat, userId)\n"
    u"  if (!bound || !deviceId) return true\n"
    u"  return bound === deviceId\n"
    u"}",
    u"function secretVisible (chat, userId, deviceId) {\n"
    u"  if (!chat || !chat.secret) return true\n"
    u"  const bound = secretDeviceOf(chat, userId)\n"
    u"  /* Nobody has claimed the chat yet, so every device may still adopt it\n"
    u"     and existing history is not hidden by an upgrade. */\n"
    u"  if (!bound) return true\n"
    u"  /* Claimed. A caller that cannot say which device it is cannot be the\n"
    u"     owner, so the chat stays hidden rather than being listed with\n"
    u"     unreadable bubbles. */\n"
    u"  if (!deviceId) return false\n"
    u"  return bound === deviceId\n"
    u"}",
    'a claimed secret chat is listed on its own device only',
)])

# ---------------------------------------------------------------- #
# 9. Styles for the management panel, the mini player and the guards.
# ---------------------------------------------------------------- #
STYLE = u"""
/* ================= round seven ================= */

/* The chat list is not prose, and selecting it used to cancel a peek. */
#chat-list, .chat-list, .chat-item, .filter-row, .tabbar, .peekable {
  -webkit-user-select: none; user-select: none;
}
.peekable { -webkit-user-drag: none; }

/* The bubble download button was removed in code; this keeps any cached
   markup from showing a second control. */
.med-dl { display: none !important; }

/* ---------- group and channel management ---------- */
.gm-back {
  position: fixed; inset: 0; z-index: 90;
  background: rgba(0,0,0,.5);
  display: grid; place-items: center;
  padding: 20px;
  backdrop-filter: blur(6px);
}
.gm-card {
  width: min(560px, 100%); max-height: min(84vh, 760px);
  display: flex; flex-direction: column;
  background: var(--panel, #17212b);
  color: var(--text, #f5f5f5);
  border: 1px solid var(--stroke, rgba(255,255,255,.08));
  border-radius: 18px; overflow: hidden;
  box-shadow: 0 24px 60px rgba(0,0,0,.45);
  animation: gm-rise .22s cubic-bezier(.16,1,.3,1);
}
@keyframes gm-rise { from { opacity: 0; transform: translateY(14px) scale(.98) } to { opacity: 1; transform: none } }
.gm-head { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--divider, rgba(255,255,255,.07)); }
.gm-title { flex: 1; font-size: 16px; font-weight: 600; }
.gm-x { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: transparent; border: 0; color: var(--sub, #708499); cursor: pointer; }
.gm-x:hover { background: var(--card, rgba(255,255,255,.06)); color: var(--text, #fff); }
.gm-tabs { display: flex; gap: 6px; padding: 10px 12px; overflow-x: auto; border-bottom: 1px solid var(--divider, rgba(255,255,255,.07)); scrollbar-width: none; }
.gm-tabs::-webkit-scrollbar { display: none; }
.gm-tab {
  flex: 0 0 auto; padding: 7px 13px; border-radius: 999px; border: 0; cursor: pointer;
  font-size: 13.5px; background: var(--card, rgba(255,255,255,.06)); color: var(--sub, #708499);
  display: inline-flex; align-items: center; gap: 6px; transition: background .16s ease, color .16s ease;
}
.gm-tab:hover { color: var(--text, #fff); }
.gm-tab.on { background: var(--accent, #5288c1); color: var(--on-accent, #fff); }
.gm-badge { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--danger, #e5484d); color: #fff; font-size: 11px; display: grid; place-items: center; }
.gm-badge.dead { background: var(--sub, #708499); }
.gm-body { flex: 1; overflow-y: auto; padding: 12px 14px 18px; }
.gm-sec { font-size: 12px; font-weight: 600; letter-spacing: .02em; color: var(--accent, #5288c1); margin: 14px 2px 8px; }
.gm-sec:first-child { margin-top: 4px; }
.gm-hint { font-size: 12.5px; line-height: 1.7; color: var(--sub, #708499); margin: 8px 2px 4px; }
.gm-empty { padding: 30px 12px; text-align: center; color: var(--sub, #708499); font-size: 13.5px; }
.gm-load { padding: 26px; text-align: center; color: var(--sub, #708499); font-size: 13px; }
.gm-lb { display: block; font-size: 12.5px; color: var(--sub, #708499); margin: 10px 2px 5px; }
.gm-in {
  width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 11px;
  background: var(--card, rgba(255,255,255,.06)); color: var(--text, #fff);
  border: 1px solid var(--stroke, rgba(255,255,255,.08)); font: inherit; font-size: 14px;
}
.gm-in:focus { outline: none; border-color: var(--accent, #5288c1); }
.gm-row { display: flex; align-items: center; gap: 11px; padding: 9px 6px; border-radius: 12px; }
.gm-row:hover { background: var(--card, rgba(255,255,255,.05)); }
.gm-ava { width: 40px; height: 40px; border-radius: 50%; flex: 0 0 auto; }
.gm-inf { flex: 1; min-width: 0; }
.gm-name { font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gm-sub { font-size: 12px; color: var(--sub, #708499); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.gm-acts { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.gm-b {
  padding: 6px 12px; border-radius: 999px; border: 1px solid var(--stroke, rgba(255,255,255,.1));
  background: transparent; color: var(--text, #fff); font: inherit; font-size: 13px; cursor: pointer;
  transition: background .16s ease, opacity .16s ease;
}
.gm-b:hover { background: var(--card, rgba(255,255,255,.08)); }
.gm-b[disabled] { opacity: .5; cursor: default; }
.gm-b.primary { background: var(--accent, #5288c1); border-color: transparent; color: var(--on-accent, #fff); }
.gm-b.danger { color: var(--danger, #e5484d); border-color: color-mix(in srgb, var(--danger, #e5484d) 40%, transparent); }
.gm-bar { display: flex; gap: 8px; margin-top: 16px; }
.gm-bar .gm-b { flex: 1; text-align: center; padding: 10px 12px; }
.gm-tg { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 8px; border: 0; border-radius: 11px; background: transparent; color: var(--text, #fff); font: inherit; font-size: 14px; cursor: pointer; text-align: start; }
.gm-tg:hover { background: var(--card, rgba(255,255,255,.05)); }
.gm-tg::before {
  content: ''; width: 18px; height: 18px; flex: 0 0 auto; border-radius: 5px;
  background: var(--accent, #5288c1); box-shadow: inset 0 0 0 2px var(--accent, #5288c1);
}
.gm-tg.off::before { background: transparent; box-shadow: inset 0 0 0 2px var(--sub, #708499); }
.gm-tg-t { flex: 1; }
.gm-back-b { margin-bottom: 10px; }
.gm-link { padding: 11px 12px; border-radius: 13px; border: 1px solid var(--stroke, rgba(255,255,255,.08)); margin-bottom: 9px; }
.gm-link.dead { opacity: .55; }
.gm-link-t { font-size: 14px; margin-bottom: 4px; }
.gm-link-u { font-size: 12px; color: var(--accent, #5288c1); word-break: break-all; direction: ltr; text-align: start; }
.gm-link-m { font-size: 11.5px; color: var(--sub, #708499); margin-top: 5px; }
.gm-log { padding: 9px 6px; border-bottom: 1px solid var(--divider, rgba(255,255,255,.05)); }
.gm-log-t { font-size: 13.5px; line-height: 1.6; }
.gm-log-s { font-size: 11.5px; color: var(--sub, #708499); margin-top: 3px; }
.gm-entry {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 12px 14px; margin: 0 0 8px; border: 0; border-radius: 13px;
  background: var(--card, rgba(255,255,255,.06)); color: var(--text, #fff);
  font: inherit; font-size: 14.5px; cursor: pointer; text-align: start;
}
.gm-entry:hover { background: var(--accent, #5288c1); color: var(--on-accent, #fff); }
.gm-entry .gm-badge { margin-inline-start: auto; }

/* ---------- mini player ---------- */
.pip-box {
  position: fixed; z-index: 95; width: 300px;
  border-radius: 15px; overflow: hidden;
  background: var(--panel, #17212b);
  border: 1px solid var(--stroke, rgba(255,255,255,.1));
  box-shadow: 0 18px 44px rgba(0,0,0,.5);
  opacity: 0; transform: scale(.94);
  transition: opacity .18s ease, transform .18s cubic-bezier(.16,1,.3,1);
}
.pip-box.on { opacity: 1; transform: none; }
.pip-box.snapping { transition: left .3s cubic-bezier(.16,1,.3,1), top .3s cubic-bezier(.16,1,.3,1), opacity .18s ease, transform .18s ease; }
.pip-box.dragging { transition: none; cursor: grabbing; }
.pip-head { display: flex; align-items: center; gap: 4px; padding: 7px 9px; cursor: grab; background: var(--card, rgba(255,255,255,.05)); }
.pip-name { flex: 1; min-width: 0; font-size: 12.5px; color: var(--sub, #708499); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pip-ib { width: 26px; height: 26px; border: 0; border-radius: 7px; background: transparent; color: var(--sub, #708499); display: grid; place-items: center; cursor: pointer; }
.pip-ib:hover { background: var(--stroke, rgba(255,255,255,.1)); color: var(--text, #fff); }
.pip-ib.big { color: var(--text, #fff); }
.pip-v { display: block; width: 100%; background: #000; aspect-ratio: 16 / 10; object-fit: contain; cursor: pointer; }
.pip-bar { display: flex; align-items: center; gap: 8px; padding: 7px 9px; }
.pip-t { font-size: 11.5px; color: var(--sub, #708499); font-variant-numeric: tabular-nums; }
.pip-seek { flex: 1; height: 4px; border-radius: 2px; background: var(--stroke, rgba(255,255,255,.14)); cursor: pointer; overflow: hidden; }
.pip-fill { display: block; height: 100%; width: 0; background: var(--accent, #5288c1); }
.pip-badge {
  position: absolute; top: 6px; inset-inline-start: 6px; z-index: 4;
  width: 28px; height: 28px; border-radius: 50%; border: 0;
  display: grid; place-items: center; cursor: pointer;
  background: rgba(0,0,0,.5); color: #fff; opacity: 0;
  transition: opacity .16s ease, background .16s ease;
}
.med-wrap:hover .pip-badge, .mg:hover .pip-badge { opacity: 1; }
@media (pointer: coarse) { .pip-badge { opacity: .9; } }
.pip-badge:hover { background: var(--accent, #5288c1); }
.secret-nodl { display: none !important; }

@media (max-width: 620px) {
  .gm-back { padding: 0; place-items: end stretch; }
  .gm-card { width: 100%; max-height: 92vh; border-radius: 18px 18px 0 0; }
  .pip-box { width: 220px; }
}
@media (max-height: 480px) and (orientation: landscape) {
  .gm-card { max-height: 96vh; }
  .gm-body { padding-bottom: 10px; }
  .pip-box { width: 200px; }
}
"""

append_once(CSS, STYLE, '.gm-back', 'styles for the panel, mini player and guards')

# ---------------------------------------------------------------- #
# 10. English for the strings added this round.
# ---------------------------------------------------------------- #
PAIRS = [
    (u'\u062f\u0627\u0645\u0646\u0647\u0654 \u0642\u0641\u0644', u'Lock scope'),
    (u'\u0641\u0642\u0637 \u0631\u0648\u06cc \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647', u'Only on this device'),
    (u'\u0631\u0645\u0632 \u0641\u0642\u0637 \u0647\u0645\u06cc\u0646 \u0645\u0631\u0648\u0631\u06af\u0631 \u0631\u0627 \u0642\u0641\u0644 \u0645\u06cc\u200c\u06a9\u0646\u062f\u061b \u0648\u0631\u0648\u062f \u0627\u0632 \u06af\u0648\u0634\u06cc \u0631\u0645\u0632 \u0646\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u062f',
     u'The passcode locks this browser only; signing in on a phone will not ask for it'),
    (u'\u0642\u0641\u0644 \u0631\u0648\u06cc \u0647\u0645\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647 \u0630\u062e\u06cc\u0631\u0647 \u0634\u062f\u0647 \u0648 \u0628\u0647 \u062d\u0633\u0627\u0628 \u0634\u0645\u0627 \u0641\u0631\u0633\u062a\u0627\u062f\u0647 \u0646\u0645\u06cc\u200c\u0634\u0648\u062f.',
     u'The lock is kept on this device and is not sent to your account.'),
    (u'\u0642\u0641\u0644 \u0631\u0648\u06cc \u062d\u0633\u0627\u0628 \u0634\u0645\u0627 \u0630\u062e\u06cc\u0631\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f\u060c \u067e\u0633 \u0647\u0631 \u062f\u0633\u062a\u06af\u0627\u0647\u06cc \u06a9\u0647 \u0628\u0627 \u0622\u0646 \u0648\u0627\u0631\u062f \u0634\u0648\u06cc\u062f \u0631\u0645\u0632 \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u062f.',
     u'The lock is kept with your account, so every device you sign in with will ask for it.'),
    (u'\u0642\u0641\u0644 \u0641\u0642\u0637 \u0631\u0648\u06cc \u0627\u06cc\u0646 \u062f\u0633\u062a\u06af\u0627\u0647', u'Lock applies to this device only'),
    (u'\u0642\u0641\u0644 \u0631\u0648\u06cc \u0647\u0645\u0647\u0654 \u062f\u0633\u062a\u06af\u0627\u0647\u200c\u0647\u0627', u'Lock applies to every device'),
    (u'\u062f\u0631 \u0686\u062a\u0650 \u0633\u0631\u0651\u06cc \u0647\u062f\u0627\u06cc\u062a \u0645\u0645\u06a9\u0646 \u0646\u06cc\u0633\u062a', u'Forwarding is not possible in a secret chat'),
    (u'\u062a\u0645\u0627\u0645\u200c\u0635\u0641\u062d\u0647', u'Full screen'),
    (u'\u0635\u062f\u0627', u'Sound'),
]

src = read(I18N)
anchor = u'var EN = {'
if src.count(anchor) != 1:
    fails.append('i18n anchor (%d)' % src.count(anchor))
    print('FAIL  i18n anchor (%d matches)' % src.count(anchor))
else:
    import re
    have = set(re.findall(r"'((?:[^'\\]|\\.)*)'\s*:", src))
    have |= set(re.findall(r'"((?:[^"\\]|\\.)*)"\s*:', src))
    lines = []
    skipped = 0
    for fa, en in PAIRS:
        if fa in have or u"'" in fa or u"'" in en:
            skipped += 1
            continue
        have.add(fa)
        lines.append(u"  '%s': '%s'," % (fa, en))
    if lines:
        block = u"\n  /* Round 7: lock scope, secret chat notices, mini player. */\n" + u"\n".join(lines)
        src = src.replace(anchor, anchor + block, 1)
        write(I18N, src)
    print('OK    %d entries added, %d already present' % (len(lines), skipped))

print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
