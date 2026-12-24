# -*- coding: utf-8 -*-
import io, os, sys

ROOT = '/data/app/native/app/src/main'
J = os.path.join(ROOT, 'java/ir/local/messenger')
RES = os.path.join(ROOT, 'res')

MAIN = os.path.join(J, 'MainActivity.kt')
CHAT = os.path.join(J, 'ChatActivity.kt')
PAL = os.path.join(J, 'Palette.kt')
LOGIN = os.path.join(J, 'LoginActivity.kt')
RECOV = os.path.join(J, 'RecoverActivity.kt')
SFA = os.path.join(RES, 'values/strings.xml')
SEN = os.path.join(RES, 'values-en/strings.xml')
LAY_LOGIN = os.path.join(RES, 'layout/activity_login.xml')
LAY_RECOV = os.path.join(RES, 'layout/activity_recover.xml')
LAY_ATT = os.path.join(RES, 'layout/sheet_attach.xml')

fails = []

def read(p):
    return io.open(p, encoding='utf-8', newline='').read()

def write(p, s):
    f = io.open(p, 'w', encoding='utf-8', newline='')
    f.write(s)
    f.close()

def patch(path, pairs, soft=False):
    s = read(path)
    for label, old, new in pairs:
        n = s.count(old)
        if n == 1:
            s = s.replace(old, new)
            print('OK    ' + label)
        elif n == 0 and soft:
            print('SKIP  %-52s (absent)' % label)
        else:
            fails.append('%s (%d)' % (label, n))
            print('FAIL  %-52s (%d matches)' % (label, n))
    write(path, s)

# 1. Private filter chip on Android
patch(MAIN, [
    (u'private chat filter chip',
     u'        keys.add("unread"); labels.add(getString(R.string.filter_unread))\n',
     u'        keys.add("unread"); labels.add(getString(R.string.filter_unread))\n'
     u'        keys.add("private"); labels.add(getString(R.string.filter_private))\n'),
    (u'private chat filter rule',
     u'                filterKey == "unread" -> c.unread > 0\n',
     u'                filterKey == "unread" -> c.unread > 0\n'
     u'                filterKey == "private" -> c.type == "private"\n'),
])

# 2. Strings for the new chip
patch(SFA, [
    (u'private label (fa)',
     u'    <string name="filter_channels">\u06a9\u0627\u0646\u0627\u0644\u200c\u0647\u0627</string>\n',
     u'    <string name="filter_channels">\u06a9\u0627\u0646\u0627\u0644\u200c\u0647\u0627</string>\n'
     u'    <string name="filter_private">\u062e\u0635\u0648\u0635\u06cc</string>\n'),
])
patch(SEN, [
    (u'private label (en)',
     u'    <string name="filter_channels">Channels</string>\r\n',
     u'    <string name="filter_channels">Channels</string>\r\n'
     u'    <string name="filter_private">Private</string>\r\n'),
])

# 3. Deep black (AMOLED) theme
patch(PAL, [
    (u'deep black theme',
     u'            c("#fdf0ff"), c("#c4a3e8"), c("#ff2e88"), c("#3a1a5e"))\n    )\n',
     u'            c("#fdf0ff"), c("#c4a3e8"), c("#ff2e88"), c("#3a1a5e")),\n'
     u'        Theme("amoled", "\u0645\u0634\u06a9\u06cc \u0639\u0645\u06cc\u0642", "Deep Black", true,\n'
     u'            c("#000000"), c("#050505"), c("#0a0a0a"), c("#0d0d0d"), c("#123a3f"),\n'
     u'            c("#f2f4f6"), c("#6f7680"), c("#2ad3c6"), c("#000000"))\n    )\n'),
])

# 4. The logo keeps its own colours instead of being tinted flat white
patch(LAY_LOGIN, [
    (u'login logo is not painted white',
     u'                    android:id="@+id/logo_img"\n'
     u'                    android:layout_width="@dimen/login_mark"\n'
     u'                    android:layout_height="@dimen/login_mark"\n'
     u'                    android:layout_gravity="center"\n'
     u'                    android:src="@drawable/logo_foreground"\n'
     u'                    android:tint="@color/white"\n',
     u'                    android:id="@+id/logo_img"\n'
     u'                    android:layout_width="@dimen/login_mark"\n'
     u'                    android:layout_height="@dimen/login_mark"\n'
     u'                    android:layout_gravity="center"\n'
     u'                    android:src="@drawable/logo_foreground"\n'),
])
patch(LAY_RECOV, [
    (u'recovery logo is not painted white',
     u'                    android:id="@+id/rc_logo"\n'
     u'                    android:layout_width="48dp"\n'
     u'                    android:layout_height="48dp"\n'
     u'                    android:layout_gravity="center"\n'
     u'                    android:src="@drawable/logo_foreground"\n'
     u'                    android:tint="@color/white"\n',
     u'                    android:id="@+id/rc_logo"\n'
     u'                    android:layout_width="48dp"\n'
     u'                    android:layout_height="48dp"\n'
     u'                    android:layout_gravity="center"\n'
     u'                    android:src="@drawable/logo_foreground"\n'),
])

LOGO_FIX = u"""
        /* The mark is excluded from the accent sweep, so a light palette can no
           longer flatten it into a white square. */
        findViewById<android.widget.ImageView>(R.id.%s)?.let { mark ->
            mark.setTag(R.id.tag_accent_skip, true)
            mark.imageTintList = null
            mark.clearColorFilter()
        }
"""

patch(LOGIN, [
    (u'login screen keeps the logo colours',
     u'        setContentView(R.layout.activity_login)\n',
     u'        setContentView(R.layout.activity_login)\n' + (LOGO_FIX % 'logo_img')),
])
patch(RECOV, [
    (u'recovery screen keeps the logo colours',
     u'        setContentView(R.layout.activity_recover)\n',
     u'        setContentView(R.layout.activity_recover)\n' + (LOGO_FIX % 'rc_logo')),
])

# 5. A visible entry point for group management
ADMIN_BTN = u"""    /**
     * Puts a visible management control in the group header. The long press is
     * kept as a shortcut, but it can no longer be the only way in.
     */
    private fun installAdminButton() {
        try {
            if (chatType != "group" && chatType != "channel") return
            val head = findViewById<android.view.ViewGroup>(R.id.chat_head) ?: return
            if (head.findViewWithTag<android.view.View>("gm-entry") != null) return
            val d = resources.displayMetrics.density
            val b = android.widget.ImageView(this)
            b.tag = "gm-entry"
            val side = (34 * d).toInt()
            b.layoutParams = android.view.ViewGroup.LayoutParams(side, side)
            val pad = (7 * d).toInt()
            b.setPadding(pad, pad, pad, pad)
            b.setImageResource(android.R.drawable.ic_menu_manage)
            b.imageTintList = android.content.res.ColorStateList.valueOf(Ui.accent(this))
            b.contentDescription = getString(R.string.ga_title)
            b.background = android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(0x22FFFFFF),
                null,
                null
            )
            b.setOnClickListener { GroupAdmin.open(this, chatId, chatType) }
            head.addView(b)
        } catch (e: Throwable) {
        }
    }

"""

patch(CHAT, [
    (u'management control is installed',
     u'        Ui.insetTop(findViewById(R.id.chat_top))\n',
     u'        Ui.insetTop(findViewById(R.id.chat_top))\n        installAdminButton()\n'),
    (u'management control is built',
     u'    private fun applySecretGuards() {\n',
     ADMIN_BTN + u'    private fun applySecretGuards() {\n'),
])

# 6. One-time photos on Android
ONCE_ROW = u"""
        <LinearLayout
            android:id="@+id/sheet_once"
            android:layout_width="match_parent"
            android:layout_height="58dp"
            android:orientation="horizontal"
            android:gravity="center_vertical"
            android:background="?android:attr/selectableItemBackground"
            android:paddingHorizontal="18dp">

            <ImageView
                android:layout_width="38dp"
                android:layout_height="38dp"
                android:background="@drawable/file_circle"
                android:padding="8dp"
                android:tint="@color/white"
                android:src="@drawable/ic_gallery"
                android:contentDescription="@string/once_photo" />

            <TextView
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginStart="14dp"
                android:text="@string/once_photo"
                android:textColor="@color/text"
                android:textSize="16sp" />

        </LinearLayout>
"""

patch(LAY_ATT, [
    (u'attachment sheet offers a one-time photo',
     u'                android:text="@string/attach_photo"\n'
     u'                android:textColor="@color/text"\n'
     u'                android:textSize="16sp" />\n'
     u'\n'
     u'        </LinearLayout>\n',
     u'                android:text="@string/attach_photo"\n'
     u'                android:textColor="@color/text"\n'
     u'                android:textSize="16sp" />\n'
     u'\n'
     u'        </LinearLayout>\n' + ONCE_ROW),
])

patch(CHAT, [
    (u'one-time state is tracked',
     u'    private var pendingKind = "file"\n',
     u'    private var pendingKind = "file"\n'
     u'    /** Set while the next picked photo should be sent as a one-time view. */\n'
     u'    private var onceArmed = false\n'),
    (u'one-time photo can be picked',
     u'        view.findViewById<View>(R.id.sheet_photo).setOnClickListener {\n'
     u'            dialog.dismiss(); pendingKind = "image"; launchPicker("image/*")\n'
     u'        }\n',
     u'        view.findViewById<View>(R.id.sheet_photo).setOnClickListener {\n'
     u'            dialog.dismiss(); onceArmed = false; pendingKind = "image"; launchPicker("image/*")\n'
     u'        }\n'
     u'        view.findViewById<View>(R.id.sheet_once)?.setOnClickListener {\n'
     u'            dialog.dismiss()\n'
     u'            onceArmed = true\n'
     u'            pendingKind = "image"\n'
     u'            Ui.hint(this, getString(R.string.once_hint))\n'
     u'            launchPicker("image/*")\n'
     u'        }\n'),
    (u'a one-time photo is sent as one-time',
     u'                    if (spoiler && (kind == "image" || kind == "video" || kind == "gif")) put("spoiler", true)\n',
     u'                    if (spoiler && (kind == "image" || kind == "video" || kind == "gif")) put("spoiler", true)\n'
     u'                    if (onceArmed && kind == "image") put("once", true)\n'),
    (u'the one-time switch disarms after sending',
     u'                withContext(Dispatchers.IO) { Api.sendMedia(chatId, caption, media) }\n',
     u'                withContext(Dispatchers.IO) { Api.sendMedia(chatId, caption, media) }\n'
     u'                onceArmed = false\n'),
    (u'no copy, forward or saving inside a secret chat',
     u'        val rowSaveGif = view.findViewById<View>(R.id.menu_save_gif)\n',
     u'        val rowSaveGif = view.findViewById<View>(R.id.menu_save_gif)\n'
     u'        if (isSecret) {\n'
     u'            rowCopy.visibility = View.GONE\n'
     u'            rowForward.visibility = View.GONE\n'
     u'            rowSaveGif?.visibility = View.GONE\n'
     u'        }\n'),
])

print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
