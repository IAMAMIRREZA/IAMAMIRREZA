package ir.local.messenger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        Store.init(context)
        if (!Store.isLoggedIn) return
        when (action) {
            Intent.ACTION_BOOT_COMPLETED,
            "android.intent.action.QUICKBOOT_POWERON",
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                NotifyService.start(context)
                Watchdog.arm(context)
                ReviveJob.schedule(context)
            }
            "ir.local.messenger.WAKE" -> {
                if (!NotifyService.alive) NotifyService.start(context)
                Watchdog.arm(context)
                ReviveJob.schedule(context)
            }
        }
    }
}
