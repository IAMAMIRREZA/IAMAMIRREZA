# -*- coding: utf-8 -*-
"""Round 6, Android side.

  * Api.kt gains the moderation endpoints.
  * ViewerActivity enters picture-in-picture, and refuses to for secret or
    one-time media.
  * A long press on the chat header of a group or channel opens the new
    management sheet.
  * Every new label lands in values/ (Persian) and values-en/ (English).
"""
import io, os, sys

NAT = '/data/app/native/app/src/main/'
fails = []


def patch(path, pairs):
    p = NAT + path
    src = io.open(p, encoding='utf-8', newline='').read()
    for old, new, label in pairs:
        n = src.count(old)
        if n != 1:
            fails.append('%s (%d)' % (label, n))
            print('FAIL  %-56s (%d matches)' % (label, n))
            continue
        src = src.replace(old, new)
        print('OK    ' + label)
    io.open(p, 'w', encoding='utf-8', newline='').write(src)


# ------------------------------------------------------------------- Api.kt
KICK_OLD = u"""    fun kick(chatId: String, userId: String): JSONObject =
        call("kick", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
        })
"""

KICK_NEW = u"""    fun kick(chatId: String, userId: String): JSONObject =
        call("kick", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
        })

    /* ------------------------------------------------------------------
       Moderation: the removed list, restrictions, invite links, join
       requests and the action trail. The management sheet drives these;
       everything else keeps using the calls above.
       ------------------------------------------------------------------ */

    fun kick(chatId: String, userId: String, ban: Boolean, reason: String = ""): JSONObject =
        call("kick", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("ban", ban)
            if (reason.isNotEmpty()) put("reason", reason)
        })

    fun banned(chatId: String): JSONObject =
        call("banned?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun unban(chatId: String, userId: String, invite: Boolean = false): JSONObject =
        call("unban", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            if (invite) put("invite", true)
        })

    fun restrict(chatId: String, userId: String, rights: JSONObject, until: Long): JSONObject =
        call("restrict", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("rights", rights)
            put("until", until)
        })

    fun unrestrict(chatId: String, userId: String): JSONObject =
        call("restrict", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("clear", true)
        })

    fun links(chatId: String): JSONObject =
        call("links?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun linkAction(chatId: String, action: String, code: String): JSONObject =
        call("links", JSONObject().apply {
            put("chatId", chatId)
            put("action", action)
            put("code", code)
        })

    fun newLink(chatId: String, name: String, limit: Int, expires: Long, approval: Boolean): JSONObject =
        call("links", JSONObject().apply {
            put("chatId", chatId)
            put("action", "create")
            put("name", name)
            put("limit", limit)
            put("expires", expires)
            put("approval", approval)
        })

    fun requests(chatId: String): JSONObject =
        call("requests?chatId=" + URLEncoder.encode(chatId, "UTF-8"))

    fun answerRequest(chatId: String, userId: String, approve: Boolean): JSONObject =
        call("requests", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("approve", approve)
        })

    fun actions(chatId: String, limit: Int = 150): JSONObject =
        call("actions?chatId=" + URLEncoder.encode(chatId, "UTF-8") + "&limit=" + limit)

    fun setAdminRights(chatId: String, userId: String, rights: JSONObject, title: String): JSONObject =
        call("admins", JSONObject().apply {
            put("chatId", chatId)
            put("userId", userId)
            put("rights", rights)
            put("title", title)
        })
"""

patch('java/ir/local/messenger/Api.kt', [
    (KICK_OLD, KICK_NEW, 'moderation endpoints'),
])

# ---------------------------------------------------------------- manifest
MAN_OLD = u"""            android:name=".ViewerActivity"
            android:exported="false"
            android:theme="@style/ViewerTheme"
            android:hardwareAccelerated="true"
            android:configChanges="orientation|screenSize|keyboardHidden" />"""

MAN_NEW = u"""            android:name=".ViewerActivity"
            android:exported="false"
            android:theme="@style/ViewerTheme"
            android:hardwareAccelerated="true"
            android:supportsPictureInPicture="true"
            android:resizeableActivity="true"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|uiMode" />"""

patch('AndroidManifest.xml', [
    (MAN_OLD, MAN_NEW, 'viewer may shrink into a corner window'),
])

# ----------------------------------------------------------- ViewerActivity
IMP1_OLD = u"""import android.content.ContentValues
import android.graphics.Bitmap"""
IMP1_NEW = u"""import android.app.PictureInPictureParams
import android.content.ContentValues
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap"""

IMP2_OLD = u"""import android.provider.MediaStore
import android.view.LayoutInflater"""
IMP2_NEW = u"""import android.provider.MediaStore
import android.util.Rational
import android.view.LayoutInflater"""

PIP_OLD = u"""    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_viewer)
        window.setFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )"""

PIP_NEW = u"""    /* ------------------------------------------------------------------
       Picture in picture.

       Media from a secret chat, and a one-time photo, stay put: a corner
       window outlives the guard that keeps such media on screen only while
       it is being looked at, and the system draws its own thumbnail of it.
       ------------------------------------------------------------------ */

    private fun pipAllowed(): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        if (intent.getBooleanExtra("secret", false)) return false
        if (intent.getBooleanExtra("once", false)) return false
        return packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    }

    private fun enterPip() {
        if (!pipAllowed()) {
            android.widget.Toast.makeText(this, getString(R.string.pip_blocked),
                android.widget.Toast.LENGTH_SHORT).show()
            return
        }
        try {
            enterPictureInPictureMode(
                PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .build()
            )
        } catch (e: Exception) {
            /* Some builds refuse the transition; staying full screen is fine. */
        }
    }

    override fun onPictureInPictureModeChanged(inPip: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(inPip, newConfig)
        val shown = if (inPip) View.GONE else View.VISIBLE
        findViewById<View>(R.id.v_top)?.visibility = shown
        findViewById<View>(R.id.v_bottom)?.visibility = shown
        findViewById<View>(R.id.v_caption)?.visibility = shown
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        /* Leaving while a video plays hands it to a corner window, the way a
           phone does with its own player. */
        if (pipAllowed() && !closing && currentIsVideo()) enterPip()
    }

    private fun currentIsVideo(): Boolean {
        return try {
            items.getOrNull(pager.currentItem)?.kind == "video"
        } catch (e: Exception) {
            false
        }
    }

    /** A button beside the save button, in the same row. */
    private fun setupPip() {
        if (!pipAllowed()) return
        val save = findViewById<View>(R.id.viewer_save) ?: return
        val row = save.parent as? ViewGroup ?: return
        val b = TextView(this)
        b.text = getString(R.string.pip_play)
        b.textSize = 12f
        b.setTextColor(android.graphics.Color.WHITE)
        b.setPadding(24, 14, 24, 14)
        b.contentDescription = b.text
        b.setOnClickListener { enterPip() }
        row.addView(b, row.indexOfChild(save))
        Ui.reglass(row)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_viewer)
        window.setFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        setupPip()"""

patch('java/ir/local/messenger/ViewerActivity.kt', [
    (IMP1_OLD, IMP1_NEW, 'viewer imports for the corner window'),
    (IMP2_OLD, IMP2_NEW, 'viewer aspect ratio import'),
    (PIP_OLD, PIP_NEW, 'viewer shrinks into a corner window'),
])

# ------------------------------------------------------------- ChatActivity
ENTRY_OLD = u"""        Ui.insetTop(findViewById(R.id.chat_top))"""
ENTRY_NEW = u"""        Ui.insetTop(findViewById(R.id.chat_top))
        /* A long press on the header opens management, for whoever holds the
           rights to use it. */
        findViewById<View>(R.id.chat_top)?.setOnLongClickListener {
            if (chatType == "group" || chatType == "channel") {
                it.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
                GroupAdmin.open(this, chatId, chatType)
                true
            } else {
                false
            }
        }"""

patch('java/ir/local/messenger/ChatActivity.kt', [
    (ENTRY_OLD, ENTRY_NEW, 'long press on the chat header opens management'),
])

# ------------------------------------------------------------------ strings
STRINGS = [
    ('right_change_info', u'\u062a\u063a\u06cc\u06cc\u0631 \u0627\u0637\u0644\u0627\u0639\u0627\u062a \u06af\u0641\u062a\u06af\u0648', u'Change chat info'),
    ('right_post_messages', u'\u0627\u0631\u0633\u0627\u0644 \u067e\u06cc\u0627\u0645', u'Post messages'),
    ('right_edit_messages', u'\u0648\u06cc\u0631\u0627\u06cc\u0634 \u067e\u06cc\u0627\u0645 \u062f\u06cc\u06af\u0631\u0627\u0646', u'Edit messages of others'),
    ('right_delete_messages', u'\u062d\u0630\u0641 \u067e\u06cc\u0627\u0645 \u062f\u06cc\u06af\u0631\u0627\u0646', u'Delete messages of others'),
    ('right_ban_users', u'\u062d\u0630\u0641 \u0648 \u0645\u062d\u062f\u0648\u062f \u06a9\u0631\u062f\u0646 \u0627\u0639\u0636\u0627', u'Ban and restrict members'),
    ('right_invite_users', u'\u0627\u0641\u0632\u0648\u062f\u0646 \u0639\u0636\u0648 \u0648 \u0633\u0627\u062e\u062a \u0644\u06cc\u0646\u06a9', u'Add members and invite via link'),
    ('right_pin_messages', u'\u0633\u0646\u062c\u0627\u0642 \u06a9\u0631\u062f\u0646 \u067e\u06cc\u0627\u0645', u'Pin messages'),
    ('right_manage_call', u'\u0645\u062f\u06cc\u0631\u06cc\u062a \u062a\u0645\u0627\u0633 \u06af\u0631\u0648\u0647\u06cc', u'Manage group call'),
    ('right_add_admins', u'\u0627\u0641\u0632\u0648\u062f\u0646 \u0645\u062f\u06cc\u0631 \u062c\u062f\u06cc\u062f', u'Add new admins'),
    ('right_anonymous', u'\u0627\u0631\u0633\u0627\u0644 \u0646\u0627\u0634\u0646\u0627\u0633', u'Send anonymously'),

    ('mright_send_messages', u'\u0627\u0631\u0633\u0627\u0644 \u067e\u06cc\u0627\u0645', u'Send messages'),
    ('mright_send_media', u'\u0627\u0631\u0633\u0627\u0644 \u0639\u06a9\u0633\u060c \u0641\u06cc\u0644\u0645 \u0648 \u0641\u0627\u06cc\u0644', u'Send photos, videos and files'),
    ('mright_send_stickers', u'\u0627\u0631\u0633\u0627\u0644 \u0627\u0633\u062a\u06cc\u06a9\u0631 \u0648 \u06af\u06cc\u0641', u'Send stickers and GIFs'),
    ('mright_send_polls', u'\u0627\u0631\u0633\u0627\u0644 \u0646\u0638\u0631\u0633\u0646\u062c\u06cc', u'Send polls'),
    ('mright_embed_links', u'\u067e\u06cc\u0634\u200c\u0646\u0645\u0627\u06cc\u0634 \u067e\u06cc\u0648\u0646\u062f', u'Link previews'),
    ('mright_add_members', u'\u0627\u0641\u0632\u0648\u062f\u0646 \u0639\u0636\u0648', u'Add members'),
    ('mright_pin_messages', u'\u0633\u0646\u062c\u0627\u0642 \u06a9\u0631\u062f\u0646 \u067e\u06cc\u0627\u0645', u'Pin messages'),
    ('mright_change_info', u'\u062a\u063a\u06cc\u06cc\u0631 \u0627\u0637\u0644\u0627\u0639\u0627\u062a \u06af\u0641\u062a\u06af\u0648', u'Change chat info'),

    ('act_promote', u'\u0645\u062f\u06cc\u0631 \u0634\u062f', u'was promoted to admin'),
    ('act_demote', u'\u0627\u0632 \u0645\u062f\u06cc\u0631\u06cc\u062a \u0628\u0631\u062f\u0627\u0634\u062a\u0647 \u0634\u062f', u'was removed from admins'),
    ('act_ban', u'\u062d\u0630\u0641 \u0648 \u0645\u0633\u062f\u0648\u062f \u0634\u062f', u'was removed and banned'),
    ('act_kick', u'\u062d\u0630\u0641 \u0634\u062f', u'was removed'),
    ('act_unban', u'\u0631\u0641\u0639 \u0645\u0633\u062f\u0648\u062f\u06cc \u0634\u062f', u'was unbanned'),
    ('act_restrict', u'\u0645\u062d\u062f\u0648\u062f \u0634\u062f', u'was restricted'),
    ('act_unrestrict', u'\u0645\u062d\u062f\u0648\u062f\u06cc\u062a \u0628\u0631\u062f\u0627\u0634\u062a\u0647 \u0634\u062f', u'restriction was lifted'),
    ('act_link_create', u'\u0644\u06cc\u0646\u06a9 \u062a\u0627\u0632\u0647 \u0633\u0627\u062e\u062a\u0647 \u0634\u062f', u'a new link was created'),
    ('act_link_revoke', u'\u0644\u06cc\u0646\u06a9 \u0628\u0627\u0637\u0644 \u0634\u062f', u'a link was revoked'),
    ('act_link_delete', u'\u0644\u06cc\u0646\u06a9 \u067e\u0627\u06a9 \u0634\u062f', u'a link was deleted'),
    ('act_link_edit', u'\u0644\u06cc\u0646\u06a9 \u0648\u06cc\u0631\u0627\u06cc\u0634 \u0634\u062f', u'a link was edited'),
    ('act_request_approve', u'\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u067e\u0630\u06cc\u0631\u0641\u062a\u0647 \u0634\u062f', u'a request was approved'),
    ('act_request_decline', u'\u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0631\u062f \u0634\u062f', u'a request was declined'),

    ('ga_title', u'\u0645\u062f\u06cc\u0631\u06cc\u062a \u0627\u0639\u0636\u0627 \u0648 \u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a', u'Manage members and rights'),
    ('ga_tab_members', u'\u0627\u0639\u0636\u0627', u'Members'),
    ('ga_tab_admins', u'\u0645\u062f\u06cc\u0631\u0627\u0646', u'Admins'),
    ('ga_tab_removed', u'\u062d\u0630\u0641\u200c\u0634\u062f\u0647\u200c\u0647\u0627', u'Removed'),
    ('ga_tab_requests', u'\u062f\u0631\u062e\u0648\u0627\u0633\u062a\u200c\u0647\u0627', u'Requests'),
    ('ga_tab_links', u'\u0644\u06cc\u0646\u06a9\u200c\u0647\u0627\u06cc \u062f\u0639\u0648\u062a', u'Invite links'),
    ('ga_tab_perms', u'\u062f\u0633\u062a\u0631\u0633\u06cc \u0627\u0639\u0636\u0627', u'Permissions'),
    ('ga_tab_log', u'\u0627\u0642\u062f\u0627\u0645\u0627\u062a \u0627\u062e\u06cc\u0631', u'Recent actions'),

    ('ga_owner', u'\u0633\u0627\u0632\u0646\u062f\u0647', u'Owner'),
    ('ga_admin', u'\u0645\u062f\u06cc\u0631', u'Admin'),
    ('ga_member', u'\u0639\u0636\u0648', u'Member'),
    ('ga_restricted', u'\u0645\u062d\u062f\u0648\u062f \u0634\u062f\u0647', u'Restricted'),
    ('ga_all_rights', u'\u0647\u0645\u0647\u0654 \u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a', u'All rights'),
    ('ga_no_admins', u'\u0647\u0646\u0648\u0632 \u0645\u062f\u06cc\u0631\u06cc \u062c\u0632 \u0633\u0627\u0632\u0646\u062f\u0647 \u0646\u06cc\u0633\u062a', u'No admins yet besides the owner'),
    ('ga_admin_hint', u'\u0647\u0631 \u0645\u062f\u06cc\u0631 \u0641\u0642\u0637 \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f \u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a\u06cc \u0631\u0627 \u0648\u0627\u06af\u0630\u0627\u0631 \u06a9\u0646\u062f \u06a9\u0647 \u062e\u0648\u062f\u0634 \u062f\u0627\u0631\u062f.',
     u'An admin can only hand over rights they hold themselves.'),
    ('ga_rights_n', u'\u0627\u062e\u062a\u06cc\u0627\u0631', u'rights'),
    ('ga_rights', u'\u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a', u'Rights'),

    ('ga_promote', u'\u0627\u0631\u062a\u0642\u0627 \u0628\u0647 \u0645\u062f\u06cc\u0631', u'Promote'),
    ('ga_edit_rights', u'\u0648\u06cc\u0631\u0627\u06cc\u0634 \u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a', u'Edit rights'),
    ('ga_dismiss', u'\u0633\u0644\u0628 \u0645\u062f\u06cc\u0631\u06cc\u062a', u'Dismiss'),
    ('ga_restrict', u'\u0645\u062d\u062f\u0648\u062f \u06a9\u0631\u062f\u0646', u'Restrict'),
    ('ga_remove', u'\u062d\u0630\u0641', u'Remove'),
    ('ga_save', u'\u0630\u062e\u06cc\u0631\u0647', u'Save'),
    ('ga_save_rights', u'\u0630\u062e\u06cc\u0631\u0647\u0654 \u0627\u062e\u062a\u06cc\u0627\u0631\u0627\u062a', u'Save rights'),
    ('ga_back', u'\u0628\u0627\u0632\u06af\u0634\u062a', u'Back'),
    ('ga_done', u'\u0627\u0646\u062c\u0627\u0645 \u0634\u062f', u'Done'),
    ('ga_loading', u'\u062f\u0631 \u062d\u0627\u0644 \u0628\u0627\u0631\u06af\u0630\u0627\u0631\u06cc\u2026', u'Loading\u2026'),

    ('ga_custom_title', u'\u0639\u0646\u0648\u0627\u0646 \u062f\u0644\u062e\u0648\u0627\u0647', u'Custom title'),
    ('ga_custom_title_hint', u'\u0645\u062b\u0644\u0627\u064b \u0645\u062f\u06cc\u0631 \u0641\u0646\u06cc', u'For example Tech Lead'),
    ('ga_custom_title_note', u'\u0627\u06cc\u0646 \u0639\u0646\u0648\u0627\u0646 \u062c\u0627\u06cc \u0648\u0627\u0698\u0647\u0654 \u0645\u062f\u06cc\u0631 \u06a9\u0646\u0627\u0631 \u0646\u0627\u0645 \u0627\u0648 \u0646\u0634\u0627\u0646 \u062f\u0627\u062f\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f.',
     u'This title is shown next to their name in place of the word Admin.'),
    ('ga_pick_right', u'\u062d\u062f\u0627\u0642\u0644 \u06cc\u06a9 \u0627\u062e\u062a\u06cc\u0627\u0631 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f', u'Pick at least one right'),

    ('ga_can_do', u'\u0627\u06cc\u0646 \u06a9\u0627\u0631\u0628\u0631 \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f', u'This member can'),
    ('ga_duration', u'\u0645\u062f\u062a \u0645\u062d\u062f\u0648\u062f\u06cc\u062a', u'Duration'),
    ('ga_duration_note', u'\u067e\u0633 \u0627\u0632 \u0627\u06cc\u0646 \u0645\u062f\u062a\u060c \u0645\u062d\u062f\u0648\u062f\u06cc\u062a \u062e\u0648\u062f\u0628\u0647\u200c\u062e\u0648\u062f \u0628\u0631\u062f\u0627\u0634\u062a\u0647 \u0645\u06cc\u200c\u0634\u0648\u062f',
     u'The restriction lifts itself once this time is up'),
    ('ga_apply', u'\u0627\u0639\u0645\u0627\u0644 \u0645\u062d\u062f\u0648\u062f\u06cc\u062a', u'Apply restriction'),
    ('ga_lift', u'\u0628\u0631\u062f\u0627\u0634\u062a\u0646 \u0645\u062d\u062f\u0648\u062f\u06cc\u062a', u'Lift restriction'),

    ('ga_remove_title', u'\u062d\u0630\u0641 \u0627\u0632 \u06af\u0641\u062a\u06af\u0648', u'Remove from chat'),
    ('ga_reason', u'\u062f\u0644\u06cc\u0644 \u2014 \u0627\u062e\u062a\u06cc\u0627\u0631\u06cc\u060c \u0641\u0642\u0637 \u0645\u062f\u06cc\u0631\u0627\u0646 \u0645\u06cc\u200c\u0628\u06cc\u0646\u0646\u062f',
     u'Reason \u2014 optional, visible to admins only'),
    ('ga_remove_ban', u'\u062d\u0630\u0641 \u0648 \u0645\u0633\u062f\u0648\u062f \u06a9\u0631\u062f\u0646', u'Remove and ban'),
    ('ga_remove_only', u'\u0641\u0642\u0637 \u062d\u0630\u0641\u060c \u0628\u06cc\u200c\u0645\u0633\u062f\u0648\u062f\u06cc', u'Remove without banning'),
    ('ga_remove_note', u'\u06a9\u0633\u06cc \u06a9\u0647 \u0645\u0633\u062f\u0648\u062f \u0634\u0648\u062f \u0628\u0647 \u0641\u0647\u0631\u0633\u062a \u062d\u0630\u0641\u200c\u0634\u062f\u0647\u200c\u0647\u0627 \u0645\u06cc\u200c\u0631\u0648\u062f \u0648 \u062a\u0627 \u0648\u0642\u062a\u06cc \u0645\u062f\u06cc\u0631\u06cc \u0627\u0648 \u0631\u0627 \u0628\u0631\u0646\u06af\u0631\u062f\u0627\u0646\u062f \u0646\u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f \u0628\u0627 \u0644\u06cc\u0646\u06a9 \u0628\u0631\u06af\u0631\u062f\u062f.',
     u'Anyone banned moves to the removed list and cannot rejoin by link until an admin brings them back.'),

    ('ga_no_removed', u'\u06a9\u0633\u06cc \u062d\u0630\u0641 \u0646\u0634\u062f\u0647 \u0627\u0633\u062a', u'Nobody has been removed'),
    ('ga_unban', u'\u0631\u0641\u0639 \u0645\u0633\u062f\u0648\u062f\u06cc', u'Unban'),
    ('ga_bring_back', u'\u0628\u0627\u0632\u06af\u0631\u062f\u0627\u0646\u062f\u0646 \u0628\u0647 \u06af\u0641\u062a\u06af\u0648', u'Bring back'),
    ('ga_by', u'\u0628\u0647\u200c\u062f\u0633\u062a', u'by'),
    ('ga_removed_note', u'\u0631\u0641\u0639 \u0645\u0633\u062f\u0648\u062f\u06cc \u062a\u0646\u0647\u0627 \u0627\u062c\u0627\u0632\u0647\u0654 \u0628\u0631\u06af\u0634\u062a \u0645\u06cc\u200c\u062f\u0647\u062f\u061b \u0628\u0627\u0632\u06af\u0631\u062f\u0627\u0646\u062f\u0646 \u0627\u0648 \u0631\u0627 \u0647\u0645\u06cc\u0646 \u062d\u0627\u0644\u0627 \u0639\u0636\u0648 \u0645\u06cc\u200c\u06a9\u0646\u062f.',
     u'Unban only reopens the door; Bring back adds them as a member right away.'),

    ('ga_requests_title', u'\u062f\u0631\u062e\u0648\u0627\u0633\u062a\u200c\u0647\u0627\u06cc \u0639\u0636\u0648\u06cc\u062a', u'Join requests'),
    ('ga_no_requests', u'\u062f\u0631\u062e\u0648\u0627\u0633\u062a\u06cc \u062f\u0631 \u0627\u0646\u062a\u0638\u0627\u0631 \u0646\u06cc\u0633\u062a', u'No pending requests'),
    ('ga_requests_note', u'\u0627\u06af\u0631 \u0631\u0648\u06cc \u06cc\u06a9 \u0644\u06cc\u0646\u06a9 \u062f\u0639\u0648\u062a \u062a\u0623\u06cc\u06cc\u062f \u0645\u062f\u06cc\u0631 \u0631\u0627 \u0631\u0648\u0634\u0646 \u06a9\u0646\u06cc\u062f\u060c \u062a\u0627\u0632\u0647\u200c\u0648\u0627\u0631\u062f\u0647\u0627 \u0627\u06cc\u0646\u062c\u0627 \u0645\u06cc\u200c\u0622\u06cc\u0646\u062f.',
     u'Turn on admin approval for an invite link and newcomers will queue up here.'),
    ('ga_approve', u'\u067e\u0630\u06cc\u0631\u0634', u'Approve'),
    ('ga_decline', u'\u0631\u062f', u'Decline'),

    ('ga_new_link', u'\u0633\u0627\u062e\u062a \u0644\u06cc\u0646\u06a9 \u062a\u0627\u0632\u0647', u'Create a new link'),
    ('ga_link_name', u'\u0646\u0627\u0645 \u0644\u06cc\u0646\u06a9 \u2014 \u0628\u0631\u0627\u06cc \u062e\u0648\u062f\u062a\u0627\u0646', u'Link name \u2014 for your own reference'),
    ('ga_limit', u'\u0633\u0642\u0641 \u062a\u0639\u062f\u0627\u062f \u0639\u0636\u0648', u'Member limit'),
    ('ga_expires', u'\u0645\u062f\u062a \u0627\u0639\u062a\u0628\u0627\u0631', u'Expires after'),
    ('ga_approval', u'\u062a\u0623\u06cc\u06cc\u062f \u0645\u062f\u06cc\u0631 \u067e\u06cc\u0634 \u0627\u0632 \u0639\u0636\u0648\u06cc\u062a', u'Admin approval before joining'),
    ('ga_create', u'\u0633\u0627\u062e\u062a\u0646 \u0644\u06cc\u0646\u06a9', u'Create link'),
    ('ga_copy', u'\u0631\u0648\u0646\u0648\u0634\u062a', u'Copy'),
    ('ga_copied', u'\u0631\u0648\u0646\u0648\u0634\u062a \u0634\u062f', u'Copied'),
    ('ga_revoke', u'\u0628\u0627\u0637\u0644 \u06a9\u0631\u062f\u0646', u'Revoke'),
    ('ga_delete_link', u'\u067e\u0627\u06a9 \u06a9\u0631\u062f\u0646', u'Delete'),
    ('ga_primary', u'\u0627\u0635\u0644\u06cc', u'Primary'),
    ('ga_primary_link', u'\u0644\u06cc\u0646\u06a9 \u0627\u0635\u0644\u06cc', u'Primary link'),
    ('ga_invite_link', u'\u0644\u06cc\u0646\u06a9 \u062f\u0639\u0648\u062a', u'Invite link'),
    ('ga_revoked', u'\u0628\u0627\u0637\u0644', u'Revoked'),
    ('ga_expired', u'\u0645\u0646\u0642\u0636\u06cc', u'Expired'),
    ('ga_needs_approval', u'\u0628\u0627 \u062a\u0623\u06cc\u06cc\u062f', u'Needs approval'),
    ('ga_until', u'\u062a\u0627', u'until'),
    ('ga_unlimited', u'\u0628\u06cc\u200c\u0646\u0647\u0627\u06cc\u062a', u'Unlimited'),
    ('ga_never', u'\u0628\u06cc\u200c\u067e\u0627\u06cc\u0627\u0646', u'Never'),

    ('ga_default_perms', u'\u0647\u0631 \u0639\u0636\u0648 \u0628\u0647\u200c\u0637\u0648\u0631 \u067e\u06cc\u0634\u200c\u0641\u0631\u0636 \u0645\u06cc\u200c\u062a\u0648\u0627\u0646\u062f', u'By default every member can'),
    ('ga_slow_mode', u'\u062d\u0627\u0644\u062a \u0622\u0647\u0633\u062a\u0647', u'Slow mode'),
    ('ga_slow_note', u'\u06a9\u0645\u06cc\u0646\u0647\u0654 \u0641\u0627\u0635\u0644\u0647 \u0645\u06cc\u0627\u0646 \u062f\u0648 \u067e\u06cc\u0627\u0645 \u0647\u0631 \u0639\u0636\u0648',
     u'Minimum gap between two messages from the same member'),
    ('ga_slow_off', u'\u062e\u0627\u0645\u0648\u0634', u'Off'),
    ('ga_10s', u'\u06f1\u06f0 \u062b\u0627\u0646\u06cc\u0647', u'10 seconds'),
    ('ga_30s', u'\u06f3\u06f0 \u062b\u0627\u0646\u06cc\u0647', u'30 seconds'),
    ('ga_1min', u'\u06f1 \u062f\u0642\u06cc\u0642\u0647', u'1 minute'),
    ('ga_5min', u'\u06f5 \u062f\u0642\u06cc\u0642\u0647', u'5 minutes'),
    ('ga_15min', u'\u06f1\u06f5 \u062f\u0642\u06cc\u0642\u0647', u'15 minutes'),
    ('ga_perms_note', u'\u0645\u062d\u062f\u0648\u062f\u06cc\u062a \u06cc\u06a9 \u0639\u0636\u0648 \u0645\u0634\u062e\u0635 \u0628\u0631 \u0627\u06cc\u0646 \u062a\u0646\u0637\u06cc\u0645 \u067e\u06cc\u0634\u200c\u0641\u0631\u0636 \u0645\u0642\u062f\u0645 \u0627\u0633\u062a.',
     u'A restriction on one member overrides this default.'),

    ('ga_no_actions', u'\u0647\u0646\u0648\u0632 \u0627\u0642\u062f\u0627\u0645\u06cc \u062b\u0628\u062a \u0646\u0634\u062f\u0647', u'No actions recorded yet'),
    ('ga_members_private', u'\u0641\u0647\u0631\u0633\u062a \u0627\u0639\u0636\u0627\u06cc \u0627\u06cc\u0646 \u06a9\u0627\u0646\u0627\u0644 \u062e\u0635\u0648\u0635\u06cc \u0627\u0633\u062a',
     u'The member list of this channel is private'),
    ('ga_no_members', u'\u0639\u0636\u0648\u06cc \u0646\u06cc\u0633\u062a', u'No members'),

    ('ga_forever', u'\u0647\u0645\u06cc\u0634\u0647', u'Forever'),
    ('ga_1h', u'\u06f1 \u0633\u0627\u0639\u062a', u'1 hour'),
    ('ga_1d', u'\u06f1 \u0631\u0648\u0632', u'1 day'),
    ('ga_1w', u'\u06f1 \u0647\u0641\u062a\u0647', u'1 week'),
    ('ga_1m', u'\u06f1 \u0645\u0627\u0647', u'1 month'),

    ('pip_play', u'\u067e\u0646\u062c\u0631\u0647\u0654 \u06a9\u0648\u0686\u06a9', u'Mini player'),
    ('pip_blocked', u'\u0627\u06cc\u0646 \u0631\u0633\u0627\u0646\u0647 \u0641\u0642\u0637 \u062f\u0631 \u0647\u0645\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0648\u062f',
     u'This media only opens inside its own chat'),
]


def add_strings(rel, idx, newline):
    p = NAT + rel
    src = io.open(p, encoding='utf-8', newline='').read()
    added = 0
    rows = []
    for name, fa_s, en in STRINGS:
        if ('name="%s"' % name) in src:
            continue
        v = (fa_s if idx == 1 else en).replace('&', '&amp;').replace('<', '&lt;')
        rows.append(u'    <string name="%s">%s</string>' % (name, v))
        added += 1
    if not rows:
        print('OK    %-52s (already there)' % rel)
        return
    block = newline.join(rows) + newline + u'</resources>'
    if src.count(u'</resources>') != 1:
        fails.append('%s resources tag' % rel)
        print('FAIL  %s resources tag' % rel)
        return
    src = src.replace(u'</resources>', block)
    io.open(p, 'w', encoding='utf-8', newline='').write(src)
    print('OK    %-52s (%d strings)' % (rel, added))


add_strings('res/values/strings.xml', 1, u'\n')
add_strings('res/values-en/strings.xml', 2, u'\r\n')

print()
print('FAILED: ' + (', '.join(fails) if fails else 'none'))
sys.exit(1 if fails else 0)
