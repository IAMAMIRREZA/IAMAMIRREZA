package ir.local.messenger

import org.json.JSONArray
import org.json.JSONObject

/**
 * The permission model, mirrored from the server so the native app stops
 * offering actions it is not allowed to perform.
 *
 * Until now the phone drew a full composer for everybody and only found out
 * about a restriction when the send call came back refused. The rules below
 * are the same ones the server enforces, so the interface can hide what the
 * member genuinely cannot do.
 *
 * Chat payload keys vary a little between endpoints, so every lookup accepts
 * the handful of names the server has used rather than assuming one shape.
 */
object Rights {

    val ADMIN = listOf(
        "changeInfo", "postMessages", "editMessages", "deleteMessages",
        "banUsers", "inviteUsers", "pinMessages", "manageCall",
        "addAdmins", "anonymous"
    )

    val MEMBER = listOf(
        "sendMessages", "sendMedia", "sendVoice", "sendStickers",
        "sendPolls", "embedLinks", "addMembers", "pinMessages", "changeInfo"
    )

    /** Which member right a piece of content needs. */
    fun rightForKind(kind: String?): String = when ((kind ?: "text").lowercase()) {
        "voice", "audio_note", "voicenote", "videonote", "video_note" -> "sendVoice"
        "sticker", "gif", "animation" -> "sendStickers"
        "poll" -> "sendPolls"
        "image", "photo", "video", "file", "document", "audio", "media" -> "sendMedia"
        else -> "sendMessages"
    }

    private fun obj(chat: JSONObject?, vararg names: String): JSONObject? {
        if (chat == null) return null
        for (n in names) {
            val o = chat.optJSONObject(n)
            if (o != null) return o
        }
        return null
    }

    private fun arr(chat: JSONObject?, vararg names: String): JSONArray {
        if (chat == null) return JSONArray()
        for (n in names) {
            val a = chat.optJSONArray(n)
            if (a != null) return a
        }
        return JSONArray()
    }

    private fun has(a: JSONArray, id: String): Boolean {
        for (i in 0 until a.length()) if (a.optString(i) == id) return true
        return false
    }

    fun isGroupish(chat: JSONObject?): Boolean {
        val t = chat?.optString("type") ?: return false
        return t == "group" || t == "channel" || t == "super"
    }

    fun creatorId(chat: JSONObject?): String = chat?.optString("creatorId", "") ?: ""

    fun isCreator(chat: JSONObject?, userId: String?): Boolean =
        !userId.isNullOrBlank() && creatorId(chat) == userId

    fun isAdmin(chat: JSONObject?, userId: String?): Boolean {
        if (userId.isNullOrBlank()) return false
        if (isCreator(chat, userId)) return true
        return has(arr(chat, "admins", "adminIds"), userId)
    }

    /** A single admin right. The creator always holds every one of them. */
    fun adminMay(chat: JSONObject?, userId: String?, right: String): Boolean {
        if (userId.isNullOrBlank()) return false
        if (userId == Store.userId && Store.superAdmin) return true
        if (isCreator(chat, userId)) return true
        if (!isAdmin(chat, userId)) return false
        val all = obj(chat, "adminRights", "rights")
        val direct = if (userId == Store.userId) obj(chat, "myRights") else null
        val bag = direct ?: all?.optJSONObject(userId)
            ?: all?.takeIf { candidate -> ADMIN.any { candidate.has(it) } }
        // Defaults only apply to a legacy admin with no row. An explicit row is exact.
        if (bag == null) return right != "addAdmins" && right != "anonymous"
        return bag.optBoolean(right, false)
    }

    /**
     * The restriction row for one member, or null when it has expired.
     * The server stores an optional `until` in seconds or milliseconds.
     */
    fun restrictionOf(chat: JSONObject?, userId: String?): JSONObject? {
        if (userId.isNullOrBlank()) return null
        val row = obj(chat, "restricted", "restrictions")?.optJSONObject(userId)
            ?: (if (userId == Store.userId) obj(chat, "myRestriction") else null)
            ?: return null
        var until = row.optLong("until", 0L)
        if (until in 1..9_999_999_999L) until *= 1000L
        if (until > 0L && until < System.currentTimeMillis()) return null
        return row
    }

    /** The group-wide default for a member right, when the server sent one. */
    private fun groupDefault(chat: JSONObject?, right: String): Boolean {
        val d = obj(chat, "perms", "permissions", "defaults", "memberRights")
            ?: return true
        if (right == "sendVoice" && !d.has(right)) return d.optBoolean("sendMedia", true)
        return d.optBoolean(right, true)
    }

    /**
     * May this user exercise a member right in this chat?
     * Admins are above the group default; an explicit restriction wins for
     * everybody who is not an admin.
     */
    fun may(chat: JSONObject?, userId: String?, right: String): Boolean {
        if (chat == null || userId.isNullOrBlank()) return true
        if (!isGroupish(chat)) return true
        if (userId == Store.userId && Store.superAdmin) return true
        if (isAdmin(chat, userId)) return true

        val row = restrictionOf(chat, userId)
        if (right == "sendVoice" && row != null && !row.has(right) && !row.optBoolean("sendMedia", true)) return false
        if (row != null && row.has(right) && !row.optBoolean(right, true)) return false
        // A restriction with no per-right detail is a full mute.
        if (row != null && !row.has(right) && row.optBoolean("muted", false)) return false

        return groupDefault(chat, right)
    }

    /** Can this user post the given kind of content right now? */
    fun canSend(chat: JSONObject?, userId: String?, kind: String? = "text"): Boolean {
        if (chat == null) return true
        if (blockClosed(chat)) return false
        if (has(arr(chat, "banned"), userId ?: "")) return false
        if (userId == Store.userId && Store.superAdmin) return true
        if (chat.optBoolean("readOnly", false) && !isAdmin(chat, userId)) return false

        // A channel is post-only for its admins.
        if (chat.optString("type") == "channel" && !adminMay(chat, userId, "postMessages")) {
            return false
        }

        val right = rightForKind(kind)
        if (!may(chat, userId, right)) return false
        // Anything richer than text also needs the base right to speak.
        if (right != "sendMessages" && !may(chat, userId, "sendMessages")) return false
        return true
    }

    /** A block in either direction seals the conversation completely. */
    fun blockClosed(chat: JSONObject?): Boolean {
        if (chat == null) return false
        if (chat.optBoolean("blockClosed", false)) return true
        return chat.optBoolean("blocked", false) || chat.optBoolean("blockedByPeer", false)
    }

    fun iBlockedThem(chat: JSONObject?): Boolean = chat?.optBoolean("blocked", false) ?: false

    fun theyBlockedMe(chat: JSONObject?): Boolean =
        chat?.optBoolean("blockedByPeer", false) ?: false

    /** Presence must stay hidden once a block is in place. */
    fun maySeePresence(chat: JSONObject?): Boolean = !blockClosed(chat)

    fun canDeleteAny(chat: JSONObject?, userId: String?): Boolean {
        if (Store.superAdmin) return true
        if (!isGroupish(chat)) return false
        return adminMay(chat, userId, "deleteMessages")
    }

    fun canPin(chat: JSONObject?, userId: String?): Boolean =
        if (isAdmin(chat, userId)) adminMay(chat, userId, "pinMessages")
        else may(chat, userId, "pinMessages")

    fun canInvite(chat: JSONObject?, userId: String?): Boolean =
        if (isAdmin(chat, userId)) adminMay(chat, userId, "inviteUsers")
        else may(chat, userId, "addMembers")

    fun canBan(chat: JSONObject?, userId: String?): Boolean = adminMay(chat, userId, "banUsers")

    fun canChangeInfo(chat: JSONObject?, userId: String?): Boolean =
        if (isAdmin(chat, userId)) adminMay(chat, userId, "changeInfo")
        else may(chat, userId, "changeInfo")

    /**
     * Why the composer is closed, in Persian, so the member is told instead of
     * being left with a dead text box.
     */
    fun note(chat: JSONObject?, userId: String?, kind: String? = "text"): String? {
        if (chat == null) return null
        if (App.isEnglish()) {
            if (theyBlockedMe(chat)) return "This user has blocked you"
            if (iBlockedThem(chat)) return "You have blocked this user"
            if (!canSend(chat, userId, kind)) {
                val row = restrictionOf(chat, userId)
                var until = row?.optLong("until", 0L) ?: 0L
                if (until in 1..9_999_999_999L) until *= 1000L
                if (until > 0L) return "Your permissions are restricted until " + dateLabel(until)
                return when (rightForKind(kind)) {
                    "sendVoice" -> "Voice and video messages are not allowed in this chat"
                    "sendMedia" -> "Media messages are not allowed in this chat"
                    "sendStickers" -> "Stickers and GIFs are not allowed in this chat"
                    "sendPolls" -> "Polls are not allowed in this chat"
                    else -> "You cannot send messages in this chat"
                }
            }
            return null
        }

        if (theyBlockedMe(chat)) return "\u0627\u06cc\u0646 \u06a9\u0627\u0631\u0628\u0631 \u0634\u0645\u0627 \u0631\u0627 \u0645\u0633\u062f\u0648\u062f \u06a9\u0631\u062f\u0647 \u0627\u0633\u062a"
        if (iBlockedThem(chat)) return "\u0627\u06cc\u0646 \u06a9\u0627\u0631\u0628\u0631 \u0631\u0627 \u0645\u0633\u062f\u0648\u062f \u06a9\u0631\u062f\u0647\u200c\u0627\u06cc\u062f"

        val row = restrictionOf(chat, userId)
        if (row != null && !canSend(chat, userId, kind)) {
            var until = row.optLong("until", 0L)
            if (until in 1..9_999_999_999L) until *= 1000L
            if (until > 0L) {
                return "\u062f\u0633\u062a\u0631\u0633\u06cc \u0634\u0645\u0627 \u062a\u0627 " +
                    faDigits(dateLabel(until)) +
                    " \u0645\u062d\u062f\u0648\u062f \u0634\u062f\u0647 \u0627\u0633\u062a"
            }
        }

        if (!canSend(chat, userId, kind)) {
            return when (rightForKind(kind)) {
                "sendVoice" -> "\u0627\u0631\u0633\u0627\u0644 \u067e\u06cc\u0627\u0645 \u0635\u0648\u062a\u06cc \u062f\u0631 \u0627\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0633\u062a\u0647 \u0627\u0633\u062a"
                "sendMedia" -> "\u0627\u0631\u0633\u0627\u0644 \u0631\u0633\u0627\u0646\u0647 \u062f\u0631 \u0627\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0633\u062a\u0647 \u0627\u0633\u062a"
                "sendStickers" -> "\u0627\u0631\u0633\u0627\u0644 \u0628\u0631\u0686\u0633\u0628 \u0628\u0633\u062a\u0647 \u0627\u0633\u062a"
                "sendPolls" -> "\u0633\u0627\u062e\u062a \u0646\u0637\u0631\u0633\u0646\u062c\u06cc \u0628\u0633\u062a\u0647 \u0627\u0633\u062a"
                else -> "\u0627\u0631\u0633\u0627\u0644 \u067e\u06cc\u0627\u0645 \u062f\u0631 \u0627\u06cc\u0646 \u06af\u0641\u062a\u06af\u0648 \u0628\u0633\u062a\u0647 \u0627\u0633\u062a"
            }
        }
        return null
    }

    /** Persian digits, kept local so this file has no extra dependency. */
    private fun faDigits(s: String): String {
        val sb = StringBuilder(s.length)
        for (ch in s) {
            sb.append(if (ch in '0'..'9') ('\u06F0' + (ch - '0')) else ch)
        }
        return sb.toString()
    }

    private fun dateLabel(ms: Long): String {
        return try {
            val d = java.util.Date(ms)
            java.text.SimpleDateFormat("yyyy/MM/dd HH:mm", java.util.Locale.US).format(d)
        } catch (e: Throwable) { "" }
    }
}
