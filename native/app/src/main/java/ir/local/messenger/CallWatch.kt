package ir.local.messenger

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
import org.json.JSONObject

object CallWatch : Realtime.Listener {

    private const val CHANNEL_ID = "calls_v1"
    private const val NOTIF_ID = 777

    @Volatile
    private var appCtx: Context? = null

    @Volatile
    private var lastCallId = ""

    @JvmStatic
    fun install(context: Context) {
        if (appCtx != null) return
        appCtx = context.applicationContext
        Realtime.addListener(this)
    }

    override fun onEvent(type: String, data: JSONObject) {
        if (type != "call") return
        val ctx = appCtx ?: return
        val kind = data.optString("kind", "")
        val callId = data.optString("callId", "")

        if (kind == "end" || kind == "busy") {
            if (callId.isNotEmpty() && callId == lastCallId) {
                lastCallId = ""
                cancel(ctx)
            }
            return
        }
        if (kind != "ring" && kind != "offer") return
        if (CallActivity.inCall) return
        if (callId.isNotEmpty() && callId == lastCallId) return
        lastCallId = callId

        val chatId = data.optString("chatId", "")
        if (chatId.isBlank()) return
        val from = data.optJSONObject("from")
        val name = from?.optString("name", "") ?: ""
        val peerId = from?.optString("id", "") ?: ""
        val video = data.optBoolean("video", false)

        if (App.isForeground) {
            try {
                CallActivity.startIncoming(ctx, chatId, name, peerId, callId, video)
                return
            } catch (e: Exception) {
            }
        }
        notifyIncoming(ctx, chatId, name, peerId, callId, video)
    }

    private fun notifyIncoming(
        ctx: Context,
        chatId: String,
        name: String,
        peerId: String,
        callId: String,
        video: Boolean
    ) {
        ensureChannel(ctx)
        val full = Intent(ctx, CallActivity::class.java).apply {
            putExtra(CallActivity.EXTRA_CHAT, chatId)
            putExtra(CallActivity.EXTRA_NAME, name)
            putExtra(CallActivity.EXTRA_PEER, peerId)
            putExtra(CallActivity.EXTRA_INCOMING, true)
            putExtra(CallActivity.EXTRA_CALL_ID, callId)
            putExtra(CallActivity.EXTRA_VIDEO, video)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        var flags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
        val pending = PendingIntent.getActivity(ctx, NOTIF_ID, full, flags)

        val title = if (name.isBlank()) ctx.getString(R.string.call_incoming) else name
        val builder = NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_phone)
            .setColor(Ui.accent(ctx))
            .setContentTitle(title)
            .setContentText(ctx.getString(R.string.call_incoming))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setFullScreenIntent(pending, true)
            .addAction(R.drawable.ic_phone, ctx.getString(R.string.call_accept), pending)
        try {
            NotificationManagerCompat.from(ctx).notify(NOTIF_ID, builder.build())
        } catch (e: SecurityException) {
        } catch (e: Exception) {
        }
    }

    @JvmStatic
    fun cancel(ctx: Context) {
        try { NotificationManagerCompat.from(ctx).cancel(NOTIF_ID) } catch (e: Exception) {}
    }

    private fun ensureChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val ch = NotificationChannel(
            CHANNEL_ID,
            ctx.getString(R.string.notif_call_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        )
        ch.description = ctx.getString(R.string.notif_call_channel_desc)
        ch.enableVibration(true)
        ch.vibrationPattern = longArrayOf(0, 700, 500, 700, 500)
        ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        ch.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .build()
        )
        manager.createNotificationChannel(ch)
    }
}
