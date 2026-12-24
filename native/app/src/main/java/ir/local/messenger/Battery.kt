package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

object Battery {

    fun unrestricted(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        return try {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } catch (e: Exception) {
            true
        }
    }

    fun prompt(activity: Activity, force: Boolean = false) {
        if (unrestricted(activity)) return
        if (!force && Store.batteryAsked) return
        Store.batteryAsked = true
        try {
            Ui.AccentBuilder(activity, R.style.AppDialog)
                .setTitle(R.string.battery_title)
                .setMessage(R.string.battery_msg)
                .setPositiveButton(R.string.battery_go) { _, _ -> open(activity) }
                .setNegativeButton(R.string.battery_later, null)
                .show()
        } catch (e: Exception) {
            open(activity)
        }
    }

    private fun open(activity: Activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val i = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                i.data = Uri.parse("package:" + activity.packageName)
                activity.startActivity(i)
                return
            } catch (e: Exception) {
            }
            try {
                activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                return
            } catch (e: Exception) {
            }
        }
        try {
            val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            i.data = Uri.parse("package:" + activity.packageName)
            activity.startActivity(i)
        } catch (e: Exception) {
        }
    }
}
