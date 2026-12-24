package ir.local.messenger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput

/**
 * Local notifications for the LAN server. No Google services involved:
 * the realtime long-polling loop raises them on the device itself.
 */
object Notifier {

    private const val CHANNEL_ID = "messages_v3"
    private const val CHANNEL_SILENT_ID = "messages_silent_v3"
    const val KEY_REPLY = "reply_text"
    private const val SELF = "\u0001"
    private val shown = HashMap<String, Int>()
    private val lines = HashMap<String, MutableList<String>>()
    private val lastSeq = HashMap<String, Int>()
    private var nextId = 1000
    private const val MENTION_OFFSET = 500000
    private const val LOCKED_ID = 0x4C0C4

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        try {
            manager.deleteNotificationChannel("messages")
            manager.deleteNotificationChannel("messages_silent")
            manager.deleteNotificationChannel("messages_v2")
            manager.deleteNotificationChannel("messages_silent_v2")
        } catch (e: Exception) {
        }
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                context.getString(R.string.notif_channel_name),
                NotificationManager.IMPORTANCE_HIGH
            )
            channel.description = context.getString(R.string.notif_channel_desc)
            channel.enableVibration(true)
            channel.vibrationPattern = longArrayOf(0, 250, 200, 250)
            channel.enableLights(true)
            channel.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            channel.setShowBadge(true)
            channel.setBypassDnd(false)
            channel.setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build()
            )
            manager.createNotificationChannel(channel)
        }
        if (manager.getNotificationChannel(CHANNEL_SILENT_ID) == null) {
            val quiet = NotificationChannel(
                CHANNEL_SILENT_ID,
                context.getString(R.string.notif_channel_quiet_name),
                NotificationManager.IMPORTANCE_HIGH
            )
            quiet.description = context.getString(R.string.notif_channel_desc)
            quiet.enableVibration(false)
            quiet.setSound(null, null)
            quiet.setShowBadge(true)
            manager.createNotificationChannel(quiet)
        }
    }

    fun enabled(context: Context): Boolean =
        Store.notificationsEnabled && NotificationManagerCompat.from(context).areNotificationsEnabled()

    private fun idFor(chatId: String): Int = shown[chatId] ?: run {
        nextId += 1
        shown[chatId] = nextId
        nextId
    }

    fun notifyMessage(
        context: Context,
        chatId: String,
        chatTitle: String,
        author: String,
        text: String,
        seq: Int = 0,
        pushLine: Boolean = true
    ) {
        if (!enabled(context)) return
        ensureChannel(context)
        if (ChatLock.isLocked(context, chatId)) {
            if (seq > 0) lastSeq[chatId] = seq
            if (pushLine) lockedNotice(context)
            return
        }

        val id = idFor(chatId)
        if (seq > 0) lastSeq[chatId] = seq

        val intent = Intent(context, ChatActivity::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        intent.putExtra("chatId", chatId)
        intent.putExtra("title", chatTitle)

        var flags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
        val pending = PendingIntent.getActivity(context, id, intent, flags)

        val preview = Store.notifPreview
        var body = if (!preview) context.getString(R.string.notif_new_message)
        else if (author.isBlank()) text else "$author: $text"
        if (!pushLine) {
            body = lines[chatId]?.lastOrNull() ?: body
        }

        val title = if (chatTitle.isBlank()) context.getString(R.string.notif_new_message) else chatTitle
        val channel = if (Store.notifSound) CHANNEL_ID else CHANNEL_SILENT_ID

        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(Ui.accent(context))
            .setColorized(false)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setTicker(body)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setContentIntent(pending)
        if (Store.notifSound && pushLine) {
            builder.setDefaults(Notification.DEFAULT_ALL)
            builder.setVibrate(longArrayOf(0, 250, 200, 250))
            builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
        } else {
            builder.setSilent(true)
        }

        if (preview) {
            val bucket = lines.getOrPut(chatId) { mutableListOf() }
            if (pushLine) bucket.add(body)
            while (bucket.size > 6) bucket.removeAt(0)
            val me = Person.Builder().setName(context.getString(R.string.notif_you)).build()
            val style = NotificationCompat.MessagingStyle(me)
            if (chatTitle.isNotBlank()) style.setConversationTitle(chatTitle)
            style.setGroupConversation(author.isNotBlank())
            for (l in bucket) {
                if (l.startsWith(SELF)) {
                    style.addMessage(l.substring(SELF.length), System.currentTimeMillis(), null as Person?)
                    continue
                }
                val sep = l.indexOf(": ")
                val who = if (sep > 0) l.substring(0, sep) else chatTitle
                val what = if (sep > 0) l.substring(sep + 2) else l
                val from = Person.Builder()
                    .setName(if (who.isBlank()) title else who).build()
                style.addMessage(what, System.currentTimeMillis(), from)
            }
            builder.setStyle(style)
            if (bucket.size > 1) builder.setNumber(bucket.size)
        } else {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(body))
        }

        if (chatId != "__test__") {
            builder.addAction(readAction(context, chatId, id))
            builder.addAction(replyAction(context, chatId, chatTitle, id))
        }

        try {
            NotificationManagerCompat.from(context).notify(id, builder.build())
        } catch (e: SecurityException) {
        } catch (e: Exception) {
        }
    }

    fun notifyMention(
        context: Context,
        chatId: String,
        chatTitle: String,
        who: String,
        text: String,
        seq: Int = 0
    ) {
        if (!enabled(context)) return
        ensureChannel(context)
        if (ChatLock.isLocked(context, chatId)) {
            if (seq > 0) lastSeq[chatId] = seq
            lockedNotice(context)
            return
        }

        val id = idFor(chatId) + MENTION_OFFSET
        if (seq > 0) lastSeq[chatId] = seq

        val intent = Intent(context, ChatActivity::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        intent.putExtra("chatId", chatId)
        intent.putExtra("title", chatTitle)
        var flags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
        val pending = PendingIntent.getActivity(context, id, intent, flags)

        val head = context.getString(R.string.mention_notif_title, who)
        val body = if (Store.notifPreview && text.isNotBlank()) text else head
        val builder = NotificationCompat.Builder(context, if (Store.notifSound) CHANNEL_ID else CHANNEL_SILENT_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(Ui.accent(context))
            .setContentTitle(if (chatTitle.isBlank()) head else chatTitle)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(head + "\n" + body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setTicker(head)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .setAutoCancel(true)
            .setContentIntent(pending)
        if (Store.notifSound) {
            builder.setDefaults(Notification.DEFAULT_ALL)
            builder.setVibrate(longArrayOf(0, 250, 200, 250))
            builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
        }
        builder.addAction(readAction(context, chatId, id))
        builder.addAction(replyAction(context, chatId, chatTitle, id))
        try {
            NotificationManagerCompat.from(context).notify(id, builder.build())
        } catch (e: SecurityException) {
        } catch (e: Exception) {
        }
    }

    private fun readAction(context: Context, chatId: String, id: Int): NotificationCompat.Action {
        val i = Intent(context, NotifyActions::class.java)
            .setAction(NotifyActions.ACTION_READ)
            .putExtra(NotifyActions.EX_CHAT, chatId)
            .putExtra(NotifyActions.EX_SEQ, lastSeq[chatId] ?: 0)
            .putExtra(NotifyActions.EX_ID, id)
        var f = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) f = f or PendingIntent.FLAG_IMMUTABLE
        val pi = PendingIntent.getBroadcast(context, id * 10 + 1, i, f)
        return NotificationCompat.Action.Builder(
            R.drawable.ic_check, context.getString(R.string.notif_action_read), pi
        ).setShowsUserInterface(false).build()
    }

    private fun replyAction(
        context: Context,
        chatId: String,
        chatTitle: String,
        id: Int
    ): NotificationCompat.Action {
        val remote = RemoteInput.Builder(KEY_REPLY)
            .setLabel(context.getString(R.string.notif_action_reply))
            .build()
        val i = Intent(context, NotifyActions::class.java)
            .setAction(NotifyActions.ACTION_REPLY)
            .putExtra(NotifyActions.EX_CHAT, chatId)
            .putExtra(NotifyActions.EX_TITLE, chatTitle)
            .putExtra(NotifyActions.EX_SEQ, lastSeq[chatId] ?: 0)
            .putExtra(NotifyActions.EX_ID, id)
        var f = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) f = f or PendingIntent.FLAG_MUTABLE
        val pi = PendingIntent.getBroadcast(context, id * 10 + 2, i, f)
        return NotificationCompat.Action.Builder(
            R.drawable.ic_send, context.getString(R.string.notif_action_reply), pi
        ).addRemoteInput(remote)
            .setAllowGeneratedReplies(false)
            .setShowsUserInterface(false)
            .build()
    }

    fun appendSent(context: Context, chatId: String, chatTitle: String, text: String) {
        if (!enabled(context)) return
        val bucket = lines.getOrPut(chatId) { mutableListOf() }
        bucket.add(SELF + text)
        while (bucket.size > 6) bucket.removeAt(0)
        notifyMessage(context, chatId, chatTitle, "", text, 0, false)
    }

    fun replyFailed(context: Context, chatId: String, chatTitle: String, text: String) {
        if (!enabled(context)) return
        val bucket = lines.getOrPut(chatId) { mutableListOf() }
        val mine = SELF + text
        val at = bucket.lastIndexOf(mine)
        val warn = SELF + text + "  ⚠️ " + context.getString(R.string.notif_reply_failed)
        if (at >= 0) bucket[at] = warn else bucket.add(warn)
        notifyMessage(context, chatId, chatTitle, "", text, 0, false)
    }

    fun clear(context: Context, chatId: String) {
        lines.remove(chatId)
        val id = shown[chatId] ?: return
        try {
            NotificationManagerCompat.from(context).cancel(id)
        } catch (e: Exception) {
        }
    }

    /** v14.0.89: a chat was just locked - drop everything it showed so far */
    fun forget(context: Context, chatId: String) {
        lines.remove(chatId)
        val id = shown[chatId] ?: return
        try {
            val nm = NotificationManagerCompat.from(context)
            nm.cancel(id)
            nm.cancel(id + MENTION_OFFSET)
        } catch (e: Exception) {
        }
    }

    /**
     * v14.0.89: locked chats never show who wrote or what - one shared,
     * neutral notice that opens the chat list (not the chat).
     */
    private fun lockedNotice(context: Context) {
        try {
            val intent = Intent(context, MainActivity::class.java)
            intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            var flags = PendingIntent.FLAG_UPDATE_CURRENT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
            val pending = PendingIntent.getActivity(context, LOCKED_ID, intent, flags)
            val text = context.getString(R.string.notif_new_message)
            val builder = NotificationCompat.Builder(context, if (Store.notifSound) CHANNEL_ID else CHANNEL_SILENT_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(Ui.accent(context))
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(text)
                .setTicker(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setContentIntent(pending)
            if (Store.notifSound) {
                builder.setDefaults(Notification.DEFAULT_ALL)
                builder.setVibrate(longArrayOf(0, 250, 200, 250))
                builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
            } else {
                builder.setSilent(true)
            }
            NotificationManagerCompat.from(context).notify(LOCKED_ID, builder.build())
        } catch (e: SecurityException) {
        } catch (e: Exception) {
        }
    }
}
