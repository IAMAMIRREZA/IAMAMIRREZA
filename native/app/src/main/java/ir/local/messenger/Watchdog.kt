package ir.local.messenger

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

object Watchdog {

    private const val ACTION = "ir.local.messenger.WAKE"
    private const val REQ = 4242

    private const val REQ_SOON = 4244

    private const val EVERY = 6 * 60 * 1000L

    private const val SOON = 12 * 1000L

    private fun intent(context: Context, req: Int = REQ): PendingIntent {
        val i = Intent(context, BootReceiver::class.java).setAction(ACTION)
        var flags = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags = flags or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getBroadcast(context, req, i, flags)
    }

    fun arm(context: Context) {
        if (!Store.isLoggedIn || !Store.backgroundDelivery) return
        try {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val at = System.currentTimeMillis() + EVERY
            val pi = intent(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (e: Exception) {
            try {
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                am.set(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + EVERY, intent(context))
            } catch (e2: Exception) {
            }
        }
    }

    fun armSoon(context: Context) {
        if (!Store.isLoggedIn || !Store.backgroundDelivery) return
        try {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val at = System.currentTimeMillis() + SOON
            val pi = intent(context, REQ_SOON)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } else {
                am.set(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (e: Exception) {
        }
    }

    fun disarm(context: Context) {
        try {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(intent(context))
            am.cancel(intent(context, REQ_SOON))
        } catch (e: Exception) {
        }
    }
}
