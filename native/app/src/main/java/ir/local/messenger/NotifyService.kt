package ir.local.messenger

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import org.json.JSONObject

class NotifyService : Service(), Realtime.Listener {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        alive = true
        Notifier.ensureChannel(this)
        ensureServiceChannel()
        goForeground()
        Realtime.addListener(this)
        Realtime.watchNetwork(applicationContext)
        Realtime.start()
        Realtime.wake()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Store.isLoggedIn) {
            stopSelf()
            return START_NOT_STICKY
        }
        goForeground()
        Realtime.watchNetwork(applicationContext)
        Realtime.start()
        Realtime.wake()
        return START_STICKY
    }

    override fun onDestroy() {
        alive = false
        Realtime.removeListener(this)
        super.onDestroy()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        try {
            if (Store.isLoggedIn && Store.backgroundDelivery) {
                Watchdog.armSoon(applicationContext)
                ReviveJob.schedule(applicationContext)
                start(applicationContext)
            }
        } catch (e: Exception) {
        }
        super.onTaskRemoved(rootIntent)
    }

    private var inForeground = false

    private fun goForeground() {
        if (inForeground) return
        try {
            ServiceCompat.startForeground(
                this,
                SERVICE_NOTIF_ID,
                buildServiceNotification(),
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
            )
            inForeground = true
        } catch (e: Exception) {
        }
    }

    override fun onEvent(type: String, data: JSONObject) {
        if (type == "mention") { notifyMention(data); return }
        if (type != "msg.new") return
        val chatId = data.optString("chatId")
        if (chatId.isBlank() || chatId == Store.activeChatId) return
        val msg = data.optJSONObject("message") ?: return
        if (msg.optBoolean("silent", false)) return
        if (msg.optString("service", "").isNotBlank()) return
        val authorId = msg.optString("authorId")
        if (authorId.isNotBlank() && authorId == Store.userId) return
        if (textMentionsMe(msg.optString("text", ""))) {
            val seq = msg.optInt("seq", 0)
            if (!mentionAlready(chatId, seq)) {
                Notifier.notifyMention(
                    this, chatId, titleOf(chatId),
                    msg.optString("authorName", "").ifBlank { getString(R.string.mention_someone) },
                    previewOf(msg), seq
                )
            }
            return
        }
        if (isMuted(chatId)) return
        val title = titleOf(chatId)
        val body = previewOf(msg)
        val sender = msg.optString("authorName", "").ifBlank { title }
        val avatar = msg.optString("authorAvatar", "").ifBlank { avatarOf(chatId) }
        val act = App.current?.get()
        val sentAt = msg.optLong("sentAt", 0L)
        val isFresh = sentAt == 0L || (System.currentTimeMillis() - sentAt < 15000L)
        val isPrivate = chatTypeOf(chatId) == "private"
        val allowIsland = isPrivate || Store.dynamicIslandGroups
        val audience = Store.dynamicIslandAudience
        val allowAudience = when (audience) {
            1 -> isPrivate
            2 -> Store.dynamicIslandSelectedChats.contains(chatId)
            else -> true
        }
        if (Store.dynamicIslandEnabled && allowAudience && allowIsland && !ChatLock.isLocked(this, chatId) && App.isForeground && isFresh && act != null && !act.isFinishing && !act.isDestroyed && Store.activeChatId != chatId) {
            DynamicIslandView.show(act, chatId, sender, body, avatar.ifBlank { null })
        } else {
            Notifier.notifyMessage(
                this, chatId, title, msg.optString("authorName", ""), body,
                msg.optInt("seq", 0)
            )
        }
    }

    private fun avatarOf(chatId: String): String {
        return try {
            val arr = Cache.loadChats(this) ?: return ""
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                if (c.optString("id") == chatId) {
                    val peer = c.optJSONObject("peer")
                    val av = peer?.optString("avatar", "") ?: ""
                    if (av.isNotBlank()) return av
                    return c.optString("avatar", "")
                }
            }
            ""
        } catch (_: Exception) { "" }
    }

    private fun textMentionsMe(text: String): Boolean {
        val me = Store.userHandle ?: return false
        if (me.isBlank() || text.isBlank()) return false
        var from = 0
        while (true) {
            val i = text.indexOf("@$me", from, ignoreCase = true)
            if (i < 0) return false
            val after = i + 1 + me.length
            val next = if (after < text.length) text[after] else ' '
            if (!(next.isLetterOrDigit() || next == '_')) return true
            from = i + 1
        }
    }

    private fun mentionAlready(chatId: String, seq: Int): Boolean {
        val key = chatId + ':' + seq
        if (seq <= 0) return false
        if (mentionDone.contains(key)) return true
        mentionDone.add(key)
        if (mentionDone.size > 60) mentionDone.remove(mentionDone.first())
        return false
    }

    private val mentionDone = LinkedHashSet<String>()

    private fun notifyMention(data: JSONObject) {
        val chatId = data.optString("chatId")
        if (chatId.isBlank() || chatId == Store.activeChatId) return
        val seq = data.optInt("seq", 0)
        if (seq > 0 && seq <= Store.mentionSeen(chatId)) return
        if (mentionAlready(chatId, seq)) return
        val from = data.optJSONObject("from")
        val who = from?.optString("name", "")?.takeIf { it.isNotBlank() }
            ?: from?.optString("username", "")?.takeIf { it.isNotBlank() }
            ?: getString(R.string.mention_someone)
        val text = Markup.plain(this, data.optString("text", ""))
        Notifier.notifyMention(this, chatId, titleOf(chatId), who, text, seq)
    }

    private fun chatTypeOf(chatId: String): String {
        return try {
            val arr = Cache.loadChats(this) ?: return "private"
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                if (c.optString("id") == chatId) return c.optString("type", "private")
            }
            "private"
        } catch (e: Exception) { "private" }
    }

    private fun isMuted(chatId: String): Boolean {
        return try {
            val arr = Cache.loadChats(this) ?: return false
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                if (c.optString("id") == chatId) return c.optBoolean("muted", false)
            }
            false
        } catch (e: Exception) { false }
    }

    private fun titleOf(chatId: String): String {
        return try {
            val arr = Cache.loadChats(this) ?: return getString(R.string.notif_new_message)
            for (i in 0 until arr.length()) {
                val c = arr.optJSONObject(i) ?: continue
                if (c.optString("id") == chatId) return c.optString("title", getString(R.string.notif_new_message))
            }
            getString(R.string.notif_new_message)
        } catch (e: Exception) { getString(R.string.notif_new_message) }
    }

    private fun previewOf(msg: JSONObject): String {
        val text = msg.optString("text", "")
        if (text.isNotBlank()) return Markup.plain(this, text)
        val media = msg.optJSONObject("media")
        if (media != null) return MainActivity.previewOf(this, msg)
        return ""
    }

    private fun ensureServiceChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(SERVICE_CHANNEL_ID) != null) return
        val channel = android.app.NotificationChannel(
            SERVICE_CHANNEL_ID,
            getString(R.string.notif_service_channel_name),
            NotificationManager.IMPORTANCE_MIN
        )
        channel.description = getString(R.string.notif_service_channel_desc)
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
    }

    private fun buildServiceNotification(): Notification {
        val intent = Intent(this, MainActivity::class.java)
        var flags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
        val pending = PendingIntent.getActivity(this, 0, intent, flags)
        return NotificationCompat.Builder(this, SERVICE_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(Ui.accent(this))
            .setContentTitle(getString(R.string.notif_service_title))
            .setContentText(getString(R.string.notif_service_text))
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setContentIntent(pending)
            .build()
    }

    companion object {
        private const val SERVICE_CHANNEL_ID = "service"
        private const val SERVICE_NOTIF_ID = 1

        @JvmStatic
        @Volatile
        var alive = false
            internal set

        @JvmStatic
        fun start(context: Context) {
            if (!Store.isLoggedIn) return
            if (!Store.backgroundDelivery) return
            Watchdog.arm(context)
            ReviveJob.schedule(context)
            val intent = Intent(context, NotifyService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            } catch (e: Exception) {
                Realtime.watchNetwork(context.applicationContext)
                Realtime.start()
                Realtime.wake()
            }
        }

        @JvmStatic
        fun stop(context: Context) {
            Watchdog.disarm(context)
            ReviveJob.cancel(context)
            try { context.stopService(Intent(context, NotifyService::class.java)) } catch (e: Exception) {}
        }
    }
}
