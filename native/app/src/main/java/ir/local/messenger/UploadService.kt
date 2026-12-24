package ir.local.messenger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

class UploadService : Service() {

    companion object {
        const val CHANNEL_UPLOADS = "uploads_v1"
        const val NOTIF_ID_UPLOAD = 9021
        const val ACTION_START = "ir.local.messenger.UPLOAD_START"
        const val ACTION_CANCEL = "ir.local.messenger.UPLOAD_CANCEL"
        const val ACTION_UPDATE = "ir.local.messenger.UPLOAD_UPDATE"
        const val EXTRA_CHAT_ID = "chatId"

        fun start(ctx: Context) {
            val intent = Intent(ctx, UploadService::class.java).apply {
                action = ACTION_START
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(intent)
                } else {
                    ctx.startService(intent)
                }
            } catch (_: Exception) {}
        }

        fun update(ctx: Context) {
            val intent = Intent(ctx, UploadService::class.java).apply {
                action = ACTION_UPDATE
            }
            try {
                ctx.startService(intent)
            } catch (_: Exception) {}
        }

        fun stop(ctx: Context) {
            try {
                ctx.stopService(Intent(ctx, UploadService::class.java))
            } catch (_: Exception) {}
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == ACTION_CANCEL) {
            val cid = intent.getStringExtra(EXTRA_CHAT_ID)
            if (!cid.isNullOrBlank()) {
                UploadCoordinator.cancel(cid, this)
            }
        }

        if (!UploadCoordinator.hasActiveUploads()) {
            stopForeground(true)
            stopSelf()
            return START_NOT_STICKY
        }

        val notif = buildNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID_UPLOAD, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(NOTIF_ID_UPLOAD, notif)
            }
        } catch (_: Exception) {
            try {
                startForeground(NOTIF_ID_UPLOAD, notif)
            } catch (_: Exception) {}
        }

        return START_STICKY
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL_UPLOADS) == null) {
                val isEn = Ui.locale(this).language == "en"
                val ch = NotificationChannel(
                    CHANNEL_UPLOADS,
                    if (isEn) "Media uploads" else "ارسال رسانه‌ها",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = if (isEn) "Upload progress notifications" else "پیشرفت ارسال فایل‌ها و عکس‌ها"
                    setShowBadge(false)
                    enableLights(false)
                    enableVibration(false)
                    setSound(null, null)
                }
                nm.createNotificationChannel(ch)
            }
        }
    }

    private fun buildNotification(): Notification {
        val isEn = Ui.locale(this).language == "en"
        val totalPct = UploadCoordinator.overallProgress()
        val title = if (isEn) "Uploading media ($totalPct%)" else "در حال ارسال رسانه (${Presence.faNum(totalPct.toString())}٪)"

        val cancelIntent = Intent(this, CancelUploadReceiver::class.java).apply {
            action = "ir.local.messenger.CANCEL_CURRENT_UPLOAD"
        }
        val pFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE else PendingIntent.FLAG_UPDATE_CURRENT
        val cancelPi = PendingIntent.getBroadcast(this, 101, cancelIntent, pFlags)

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(this, 102, openIntent, pFlags)

        return NotificationCompat.Builder(this, CHANNEL_UPLOADS)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle(title)
            .setProgress(100, totalPct, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPi)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                if (isEn) "Cancel" else "لغو",
                cancelPi
            )
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    class CancelUploadReceiver : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (context == null) return
            UploadCoordinator.cancelAll(context)
        }
    }
}
