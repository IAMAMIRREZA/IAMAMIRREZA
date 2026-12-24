package ir.local.messenger

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject

object Store {

    private const val PREF = "messenger.session"
    private lateinit var sp: SharedPreferences

    lateinit var app: Context
        private set

    private fun stopOldAccountPlayback(){val music=AudioHub.mp;val voice=AudioHub.voice;android.os.Handler(android.os.Looper.getMainLooper()).post{AudioHub.release(music);AudioHub.release(voice)}}

    fun init(ctx: Context) {
        app = ctx.applicationContext
        sp = app.getSharedPreferences(PREF, Context.MODE_PRIVATE)
        migrateLegacyLock()
        if (!sp.getBoolean("appleEmojiMigration14096", false)) {
            sp.edit().putBoolean("emojiApple", true).putInt("emojiSet", 1).putBoolean("appleEmojiMigration14096", true).apply()
        }
    }

    fun str(id: Int, vararg args: Any): String = try {
        if (args.isEmpty()) app.getString(id) else app.getString(id, *args)
    } catch (e: Throwable) { "" }

    var server: String
        get() = sp.getString("server", "") ?: ""
        set(v){if(server!=v.trim())stopOldAccountPlayback();sp.edit().putString("server",v.trim()).apply()}

    var token: String?
        get() = sp.getString("token", null)
        set(v) = sp.edit().putString("token", v).apply()

    var userId: String?
        get() = sp.getString("userId", null)
        set(v){if(userId!=v)stopOldAccountPlayback();sp.edit().putString("userId",v).apply()}

    var userName: String?
        get() = sp.getString("userName", null)
        set(v) = sp.edit().putString("userName", v).apply()

    var userHandle: String?
        get() = sp.getString("userHandle", null)
        set(v) = sp.edit().putString("userHandle", v).apply()

    var superAdmin: Boolean
        get() = sp.getBoolean("superAdmin", false)
        set(v) = sp.edit().putBoolean("superAdmin", v).apply()

    var cachedStories: String?
        get() = sp.getString("cachedStories", null)
        set(v) = sp.edit().putString("cachedStories", v).apply()

    var closeFriends: Set<String>
        get() = sp.getStringSet("close_friends_" + (userId ?: "me"), emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("close_friends_" + (userId ?: "me"), v).apply()

    var pts: Long
        get() = sp.getLong("pts", 0L)
        set(v) = sp.edit().putLong("pts", v).apply()

    /* ---- timed pictures ----
       A timed picture counts down from the first look, not from every look, so
       the moment it must disappear is written down once and read back after
       that. Closing and reopening the picture therefore no longer hands its
       viewer a fresh thirty seconds. */
    private fun timedKey(chatId: String, seq: Int) = "timedEnd:" + server + ":" + userId + ":" + chatId + ":" + seq

    fun timedDeadline(chatId: String, seq: Int, ttlSec: Int): Long {
        if (ttlSec <= 0) return 0L
        val k = timedKey(chatId, seq)
        val have = sp.getLong(k, 0L)
        if (have > 0L) return have
        val at = System.currentTimeMillis() + ttlSec * 1000L
        sp.edit().putLong(k, at).apply()
        return at
    }

    fun clearTimedDeadline(chatId: String, seq: Int) {
        sp.edit().remove(timedKey(chatId, seq)).apply()
    }

    fun setTimedDeadline(chatId: String, seq: Int, at: Long) {
        sp.edit().putLong(timedKey(chatId, seq), at).apply()
    }
    fun timedBurned(chatId: String, seq: Int): Boolean {
        val at = sp.getLong(timedKey(chatId, seq), 0L)
        return sp.getBoolean("timedGone:" + server + ":" + userId + ":" + chatId + ":" + seq, false) ||
            (at > 0L && at <= System.currentTimeMillis())
    }

    fun markTimedBurned(chatId: String, seq: Int) {
        sp.edit().putBoolean("timedGone:" + server + ":" + userId + ":" + chatId + ":" + seq, true).apply()
    }

    var outbox: String
        get() = sp.getString("outbox", "[]") ?: "[]"
        set(v) = sp.edit().putString("outbox", v).apply()

    var lastSync: Long
        get() = sp.getLong("lastSync", 0L)
        set(v) = sp.edit().putLong("lastSync", v).apply()

    var heavyCache: Boolean
        get() = sp.getBoolean("heavyCache", true)
        set(v) = sp.edit().putBoolean("heavyCache", v).apply()

    /** local notifications toggle (phase 5) */
    var notificationsEnabled: Boolean
        get() = sp.getBoolean("notifications", true)
        set(v) = sp.edit().putBoolean("notifications", v).apply()

    var backgroundDelivery: Boolean
        get() = sp.getBoolean("bgDelivery", true)
        set(v) = sp.edit().putBoolean("bgDelivery", v).apply()

    var batteryAsked: Boolean
        get() = sp.getBoolean("batteryAsked", false)
        set(v) = sp.edit().putBoolean("batteryAsked", v).apply()

    var notifPromptSeen: Boolean
        get() = sp.getBoolean("notifPromptSeen", false)
        set(v) = sp.edit().putBoolean("notifPromptSeen", v).apply()

    /** chat currently on screen; notifications skip it */
    var activeChatId: String = ""

    var dynamicIslandEnabled: Boolean
        get() = sp.getBoolean("dynamicIsland", false)
        set(v) = sp.edit().putBoolean("dynamicIsland", v).apply()

    var dynamicIslandPosition: Int
        get() = sp.getInt("dynamicIslandPos", 1)
        set(v) = sp.edit().putInt("dynamicIslandPos", v).apply()

    var dynamicIslandGroups: Boolean
        get() = sp.getBoolean("dynamicIslandGroups", false)
        set(v) = sp.edit().putBoolean("dynamicIslandGroups", v).apply()

    var dynamicIslandHalo: Boolean
        get() = sp.getBoolean("dynamicIslandHalo", false)
        set(v) = sp.edit().putBoolean("dynamicIslandHalo", v).apply()

    var dynamicIslandGlass: Boolean
        get() = sp.getBoolean("dynamicIslandGlass", false)
        set(v) = sp.edit().putBoolean("dynamicIslandGlass", v).apply()

    /** 0: all chats, 1: contacts only, 2: selected only */
    var dynamicIslandAudience: Int
        get() = sp.getInt("dynamicIslandAudience", 0)
        set(v) = sp.edit().putInt("dynamicIslandAudience", v).apply()

    var dynamicIslandSelectedChats: Set<String>
        get() = sp.getStringSet("dynamicIslandSelectedChats", emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("dynamicIslandSelectedChats", v).apply()

    var openReports: Int
        get() = sp.getInt("openReports", 0)
        set(v) = sp.edit().putInt("openReports", v).apply()

    var fxAutoplay: Boolean
        get() = sp.getBoolean("fxAutoplay", true)
        set(v) { sp.edit().putBoolean("fxAutoplay", v).apply() }

    var animatedEmojis: Boolean
        get() = sp.getBoolean("animatedEmojis", true)
        set(v) = sp.edit().putBoolean("animatedEmojis", v).apply()

    var introSeen: Boolean
        get() = sp.getBoolean("introSeen", false)
        set(v) { sp.edit().putBoolean("introSeen", v).apply() }

    var lang: String
        get() = sp.getString("lang", "") ?: ""
        set(v) { sp.edit().putString("lang", v).apply() }

    var themeMode: Int
        get() = sp.getInt("themeMode", 0)
        set(v) { sp.edit().putInt("themeMode", v).apply() }

    /** 0 auto, 1 low, 2 mid, 3 high -- lets the user preview other phones */
    var tierOverride: Int
        get() = sp.getInt("tierOverride", 0)
        set(v) { sp.edit().putInt("tierOverride", v).apply() }

    /** 0 default blue, 1..5 palette picks */
    var accentPick: Int
        get() = sp.getInt("accentPick", 0)
        set(v) { sp.edit().putInt("accentPick", v).apply() }

    var themePick: Int
        get() = sp.getInt("themePick", 0)
        set(v) { sp.edit().putInt("themePick", v).apply() }

    /** corner radius of message bubbles in dp, 4..22 */
    var bubbleRadius: Int
        get() = sp.getInt("bubbleRadius", 18)
        set(v) { sp.edit().putInt("bubbleRadius", v).apply() }

    /** show the chat wallpaper behind the message list */
    var showWallpaper: Boolean
        get() = sp.getBoolean("showWallpaper", true)
        set(v) { sp.edit().putBoolean("showWallpaper", v).apply() }

    var glassMode: Boolean
        get() = sp.getBoolean("glassMode", false)
        set(v) { sp.edit().putBoolean("glassMode", v).apply() }

    var glassOpacity: Int
        get() = sp.getInt("glassOpacity", 88)
        set(v) { sp.edit().putInt("glassOpacity", v.coerceIn(50, 100)).apply() }

    /** Blur is independent of film opacity and lens/refraction strength. */
    var lqBlur: Int
        get() = sp.getInt("lqBlur", 100).coerceIn(0, 160)
        set(v) { sp.edit().putInt("lqBlur", v.coerceIn(0, 160)).apply() }

    /** v14.0.89 Liquid Glass quality: 0 auto, 1 lite, 2 balanced, 3 high, 4 max */
    var lqQuality: Int
        get() = sp.getInt("lqQuality", 0)
        set(v) { sp.edit().putInt("lqQuality", v.coerceIn(0, 4)).apply() }

    /** the highest tier «auto» may use after it measured dropped frames (0 = none) */
    var lqAutoCap: Int
        get() = sp.getInt("lqAutoCap", 0)
        set(v) { sp.edit().putInt("lqAutoCap", v.coerceIn(0, 4)).apply() }

    /** rim light follows the tilt of the phone («max» only) */
    var lqLight: Boolean
        get() = sp.getBoolean("lqLight", true)
        set(v) { sp.edit().putBoolean("lqLight", v).apply() }

    var imgQuality: String
        get() {
            val v = sp.getString("imgQuality", "compress") ?: "compress"
            return if (v == "hd" || v == "file") v else "compress"
        }
        set(v) { sp.edit().putString("imgQuality", v).apply() }

    /** monochrome outgoing bubbles (grey instead of accent) */
    var monoBubble: Boolean
        get() = sp.getBoolean("monoBubble", false)
        set(v) { sp.edit().putBoolean("monoBubble", v).apply() }

    /** 0 round, 1 normal, 2 sharp */
    var bubbleStyle: Int
        get() = sp.getInt("bubbleStyle", 0)
        set(v) { sp.edit().putInt("bubbleStyle", v).apply() }

    /** 0 dense, 1 normal, 2 roomy */
    var listDensity: Int
        get() = sp.getInt("listDensity", 1)
        set(v) { sp.edit().putInt("listDensity", v).apply() }

    var squareAvatars: Boolean
        get() = sp.getBoolean("squareAvatars", false)
        set(v) { sp.edit().putBoolean("squareAvatars", v).apply() }

    var fullScreenChat: Boolean
        get() = sp.getBoolean("fullScreenChat", true)
        set(v) { sp.edit().putBoolean("fullScreenChat", v).apply() }

    var swipeBack: Boolean
        get() = sp.getBoolean("swipeBack", true)
        set(v) { sp.edit().putBoolean("swipeBack", v).apply() }

    /* The "add to contacts" strip is a one-time offer per chat: once waved
       away it stays away, exactly like Telegram's. */
    fun dismissContactBar(chatId: String) {
        if (chatId.isBlank()) return
        sp.edit().putBoolean("cbar:" + chatId, true).apply()
    }

    fun contactBarDismissed(chatId: String): Boolean =
        chatId.isNotBlank() && sp.getBoolean("cbar:" + chatId, false)

    var textSize: Int
        get() = sp.getInt("textSize", 15)
        set(v) { sp.edit().putInt("textSize", v).apply() }

    var fontChoice: String
        get() = sp.getString("fontChoice", "iransans") ?: "iransans"
        set(v) { sp.edit().putString("fontChoice", v).apply() }

    var quickReaction: String
        get() = sp.getString("quickReaction", "❤️") ?: "❤️"
        set(v) { sp.edit().putString("quickReaction", v).apply() }

    var liveSwipeScale: Boolean
        get() = sp.getBoolean("liveSwipeScale", false)
        set(v) { sp.edit().putBoolean("liveSwipeScale", v).apply() }

    var compactMode: Boolean
        get() = sp.getBoolean("compactMode", false)
        set(v) { sp.edit().putBoolean("compactMode", v).apply() }

    var animationsPref: Boolean
        get() = sp.getBoolean("animationsPref", true)
        set(v) { sp.edit().putBoolean("animationsPref", v).apply() }

    var hideLastSeen: Boolean
        get() = sp.getBoolean("hideLastSeen", false)
        set(v) { sp.edit().putBoolean("hideLastSeen", v).apply() }

    var autoDownload: Boolean
        get() = sp.getBoolean("autoDownload", true)
        set(v) { sp.edit().putBoolean("autoDownload", v).apply() }

    var mediaCapMb: Int
        get() = sp.getInt("mediaCapMb", 512)
        set(v) { sp.edit().putInt("mediaCapMb", v).apply() }

    var notifPreview: Boolean
        get() = sp.getBoolean("notifPreview", true)
        set(v) { sp.edit().putBoolean("notifPreview", v).apply() }

    var notifSound: Boolean
        get() = sp.getBoolean("notifSound", true)
        set(v) { sp.edit().putBoolean("notifSound", v).apply() }

    var autoToasts: Boolean
        get() = sp.getBoolean("autoToasts", true)
        set(v) { sp.edit().putBoolean("autoToasts", v).apply() }

    var faNumbers: Boolean
        get() = sp.getBoolean("faNumbers", !App.isEnglish())
        set(v) { sp.edit().putBoolean("faNumbers", v).apply() }

    var emojiApple: Boolean
        get() = sp.getBoolean("emojiApple", true)
        set(v) { sp.edit().putBoolean("emojiApple", v).apply() }

    var smartEmojiSuggest: Boolean
        get() = sp.getBoolean("smartEmojiSuggest", false)
        set(v) { sp.edit().putBoolean("smartEmojiSuggest", v).apply() }

    private fun effectKey(chatId: String, id: String) = "fx_seen_v3:" + AppLock.sha256(lockIdentity + "|" + chatId + "|" + id)
    fun isEffectSeen(chatId: String, seq: Int): Boolean =
        chatId.isNotBlank() && seq > 0 && (sp.getBoolean(effectKey(chatId, "seq:$seq"), false) || sp.getBoolean("fx_seen:${chatId}_$seq", false))
    fun markEffectSeen(chatId: String, seq: Int) {
        if (chatId.isNotBlank() && seq > 0) sp.edit().putBoolean(effectKey(chatId, "seq:$seq"), true).apply()
    }
    fun wasTempEffectSeen(chatId: String, id: String): Boolean =
        chatId.isNotBlank() && id.isNotBlank() && sp.getBoolean(effectKey(chatId, "temp:$id"), false)
    fun markTempEffectSeen(chatId: String, id: String) {
        if (chatId.isNotBlank() && id.isNotBlank()) sp.edit().putBoolean(effectKey(chatId, "temp:$id"), true).apply()
    }

    var emojiSet: Int
        get() = sp.getInt("emojiSet", 1)
        set(v) { sp.edit().putInt("emojiSet", v).apply() }

    var recentEmoji: String
        get() = sp.getString("recentEmoji", "") ?: ""
        set(v) { sp.edit().putString("recentEmoji", v).apply() }

    var wallpaper: String
        get() = sp.getString("wallpaper", "") ?: ""
        set(v) { sp.edit().putString("wallpaper", v.trim()).apply() }

    var wallpaperBlur: Boolean
        get() = sp.getBoolean("wallpaperBlur", false)
        set(v) { sp.edit().putBoolean("wallpaperBlur", v).apply() }

    var wallpaperMotion: Boolean
        get() = sp.getBoolean("wallpaperMotion", false)
        set(v) { sp.edit().putBoolean("wallpaperMotion", v).apply() }

    var wallpaperPatternScale: Float
        get() = sp.getFloat("wallpaperPatternScale", 1.25f)
        set(v) { sp.edit().putFloat("wallpaperPatternScale", v).apply() }

    fun getChatWallpaper(chatId: String): String? {
        if (chatId.isBlank()) return null
        return sp.getString("chat_paper_$chatId", null)
    }

    fun setChatWallpaper(chatId: String, paper: String?) {
        if (chatId.isBlank()) return
        if (paper == null) sp.edit().remove("chat_paper_$chatId").apply()
        else sp.edit().putString("chat_paper_$chatId", paper).apply()
    }

    fun getChatWallpaperBlur(chatId: String): Boolean {
        if (chatId.isBlank()) return wallpaperBlur
        return if (sp.contains("chat_blur_$chatId")) sp.getBoolean("chat_blur_$chatId", false) else wallpaperBlur
    }

    fun setChatWallpaperBlur(chatId: String, blur: Boolean) {
        if (chatId.isBlank()) return
        sp.edit().putBoolean("chat_blur_$chatId", blur).apply()
    }

    fun getChatWallpaperMotion(chatId: String): Boolean {
        if (chatId.isBlank()) return wallpaperMotion
        return if (sp.contains("chat_motion_$chatId")) sp.getBoolean("chat_motion_$chatId", true) else wallpaperMotion
    }

    fun setChatWallpaperMotion(chatId: String, motion: Boolean) {
        if (chatId.isBlank()) return
        sp.edit().putBoolean("chat_motion_$chatId", motion).apply()
    }

    val deviceId: String
        get() {
            val cur = sp.getString("deviceId", null)
            if (cur != null && cur.isNotBlank()) return cur
            val made = java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 16)
            sp.edit().putString("deviceId", made).apply()
            return made
        }

    val isLoggedIn: Boolean
        get() = !token.isNullOrBlank() && server.isNotBlank()

    fun saveSession(json: JSONObject) {
        token = str(json, "token")
        val u = json.optJSONObject("user")
        if (u != null) saveUser(u)
    }

    var userAvatar: String?
        get() = sp.getString("userAvatar", null)
        set(v) { if (v != null) sp.edit().putString("userAvatar", v).apply() else sp.edit().remove("userAvatar").apply() }

    var tabOrder: String
        get() = sp.getString("tabOrder", "") ?: ""
        set(v) { sp.edit().putString("tabOrder", v).apply() }

    fun saveUser(u: JSONObject) {
        userId = str(u, "id")
        userName = str(u, "name")
        userHandle = str(u, "username")
        val av = str(u, "avatar")
        if (av != null) userAvatar = av
        if (u.has("superAdmin")) superAdmin = u.optBoolean("superAdmin", false)
        if (u.has("phone")) phone = u.optString("phone", "")
        if (u.has("phoneCountry")) phoneCountry = u.optString("phoneCountry", "")
        if (u.has("phoneDiscoverable")) phoneDiscoverable = u.optBoolean("phoneDiscoverable", true)
        if (u.has("mustChangePassword")) mustChangePassword = u.optBoolean("mustChangePassword", false)
    }

    var mustChangePassword: Boolean
        get() = sp.getBoolean("mustChangePassword", false)
        set(v) { sp.edit().putBoolean("mustChangePassword", v).apply() }

    private fun str(o: JSONObject, key: String): String? {
        if (!o.has(key) || o.isNull(key)) return null
        val v = o.optString(key, "")
        return if (v.isBlank()) null else v
    }

    fun lastRead(chatId: String): Int = sp.getInt("lr_" + chatId, 0)

    fun setLastRead(chatId: String, seq: Int) {
        sp.edit().putInt("lr_" + chatId, seq).apply()
    }

    fun mentionSeen(chatId: String): Int = sp.getInt("mn_" + chatId, 0)

    fun setMentionSeen(chatId: String, seq: Int) {
        if (seq <= mentionSeen(chatId)) return
        sp.edit().putInt("mn_" + chatId, seq).apply()
    }

    fun reactionSeen(chatId: String): Long = sp.getLong("rx_" + chatId, 0L)

    fun setReactionSeen(chatId: String, at: Long = System.currentTimeMillis()) {
        sp.edit().putLong("rx_" + chatId, at).apply()
    }

    var phone: String
        get() = sp.getString("phone", "") ?: ""
        set(v) { sp.edit().putString("phone", v).apply() }

    var phoneCountry: String
        get() = sp.getString("phoneCountry", "") ?: ""
        set(v) { sp.edit().putString("phoneCountry", v).apply() }

    var phoneDiscoverable: Boolean
        get() = sp.getBoolean("phoneDiscoverable", true)
        set(v) { sp.edit().putBoolean("phoneDiscoverable", v).apply() }

    var phoneNudgeSnooze: Long
        get() = sp.getLong("phoneNudgeSnooze", 0L)
        set(v) { sp.edit().putLong("phoneNudgeSnooze", v).apply() }

    private var aliasCache: JSONObject? = null

    var contactNamesJson: String
        get() = sp.getString("contactNames", "{}") ?: "{}"
        set(v) {
            aliasCache = null
            sp.edit().putString("contactNames", v).apply()
        }

    fun contactNames(): JSONObject {
        val c = aliasCache
        if (c != null) return c
        val parsed = try { JSONObject(contactNamesJson) } catch (e: Exception) { JSONObject() }
        aliasCache = parsed
        return parsed
    }

    fun contactName(userId: String?): String {
        if (userId.isNullOrBlank()) return ""
        return try { contactNames().optString(userId, "") } catch (e: Exception) { "" }
    }

    fun setContactName(userId: String, name: String) {
        if (userId.isBlank()) return
        val o = try { JSONObject(contactNamesJson) } catch (e: Exception) { JSONObject() }
        if (name.isBlank()) o.remove(userId) else o.put(userId, name)
        contactNamesJson = o.toString()
    }

    fun logout() {
        AppLock.unlocked=false
        if (!lockIsDeviceOnly) clearAppLock()
        sp.edit().remove("token").remove("userId").remove("userName").remove("userHandle")
            .remove("superAdmin").remove("pts").remove("contactNames").apply()
        aliasCache = null

    }

    /*
     * ══════════════════════════════════════════════════════════════
     *
     * ══════════════════════════════════════════════════════════════
     */
    /** Locks are keyed to server and account, never globally inherited. */
    val lockIdentity: String get() = server.trimEnd('/') + "|" + (userId ?: "signed-out")
    private fun lockKey(name:String) = "lock:v2:" + AppLock.sha256(lockIdentity).take(32) + ":" + name
    private fun migrateLegacyLock() {
        if(sp.getBoolean("lockMigratedV2",false))return
        val edit=sp.edit()
        if(!sp.getString("userId",null).isNullOrBlank()) {
            for(name in listOf("lockScope","lockOn","lockSalt","lockHash","lockAfter","lockBio","lockLen","lockLeftAt")) {
                if(sp.contains(lockKey(name)))continue
                when(val v=sp.all[name]) {
                    is String -> edit.putString(lockKey(name),v)
                    is Boolean -> edit.putBoolean(lockKey(name),v)
                    is Int -> edit.putInt(lockKey(name),v)
                    is Long -> edit.putLong(lockKey(name),v)
                }
            }
        }
        // Unowned old records remain recoverable but are not assigned on future login.
        edit.putBoolean("lockMigratedV2",true).apply()
    }
    var lockScope: String
        get() = sp.getString(lockKey("lockScope"),"device") ?: "device"
        set(v) { sp.edit().putString(lockKey("lockScope"),v).apply() }
    var lockType: String
        get() = sp.getString(lockKey("lockType"),"pin") ?: "pin"
        set(v) { sp.edit().putString(lockKey("lockType"),v).apply() }
    var lockOn: Boolean
        get() = sp.getBoolean(lockKey("lockOn"),false)
        set(v) { sp.edit().putBoolean(lockKey("lockOn"),v).apply() }
    var lockSalt: String
        get() = sp.getString(lockKey("lockSalt"),"") ?: ""
        set(v) { sp.edit().putString(lockKey("lockSalt"),v).apply() }
    var lockHash: String
        get() = sp.getString(lockKey("lockHash"),"") ?: ""
        set(v) { sp.edit().putString(lockKey("lockHash"),v).apply() }
    var lockAfter: Int
        get() = sp.getInt(lockKey("lockAfter"),0)
        set(v) { sp.edit().putInt(lockKey("lockAfter"),v).apply() }
    var lockBio: Boolean
        get() = sp.getBoolean(lockKey("lockBio"),true)
        set(v) { sp.edit().putBoolean(lockKey("lockBio"),v).apply() }
    var lockLen: Int
        get() = sp.getInt(lockKey("lockLen"),0)
        set(v) { sp.edit().putInt(lockKey("lockLen"),v).apply() }
    var duressSalt: String
        get() = sp.getString(lockKey("duressSalt"), "") ?: ""
        set(v) { sp.edit().putString(lockKey("duressSalt"), v).apply() }
    var duressHash: String
        get() = sp.getString(lockKey("duressHash"), "") ?: ""
        set(v) { sp.edit().putString(lockKey("duressHash"), v).apply() }
    var duressAll: Boolean
        get() = sp.getBoolean(lockKey("duressAll"), false)
        set(v) { sp.edit().putBoolean(lockKey("duressAll"), v).apply() }
    fun setDuress(salt: String, hash: String, all: Boolean) { sp.edit().putString(lockKey("duressSalt"), salt).putString(lockKey("duressHash"), hash).putBoolean(lockKey("duressAll"), all).apply() }
    fun clearDuress() { sp.edit().remove(lockKey("duressSalt")).remove(lockKey("duressHash")).remove(lockKey("duressAll")).apply() }
    var lockLeftAt: Long
        get() = sp.getLong(lockKey("lockLeftAt"),0L)
        set(v) { sp.edit().putLong(lockKey("lockLeftAt"),v).apply() }
    val lockIsDeviceOnly: Boolean get() = lockScope == "device"
    fun clearAppLock() {
        val edit=sp.edit()
        listOf("lockOn","lockSalt","lockHash","lockAfter","lockBio","lockLen","lockLeftAt","lockType","duressSalt","duressHash","duressAll").forEach{edit.remove(lockKey(it))}
        edit.apply()
    }

    fun applyServerLock(lock: JSONObject?) {
        // A device-scoped lock is owned by this handset. The account's
        // server-side lock must not replace it or clear it.
        if (lock == null || !lock.has("on") || userId.isNullOrBlank()) return
        if(!sp.contains(lockKey("lockScope")) && lock.optBoolean("on",false))lockScope="account"
        if (lockIsDeviceOnly) return
        if (!lock.optBoolean("on", false)) {
            if (lockOn) clearAppLock()
            return
        }
        val salt = lock.optString("salt", "")
        val hash = lock.optString("hash", "")
        if (salt.isBlank() || hash.isBlank()) return
        if (lockHash.isNotBlank() && lockHash != hash) { lockLen = 0; clearDuress() }
        lockOn = true
        lockSalt = salt
        lockHash = hash
        lockAfter = lock.optInt("after", 0)
        lockBio = lock.optBoolean("bio", true)
    }
}
