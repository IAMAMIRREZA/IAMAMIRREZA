package ir.local.messenger

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.os.Build

class ReviveJob : android.app.job.JobService() {

    override fun onStartJob(params: JobParameters?): Boolean {
        try {
            Store.init(applicationContext)
            if (Store.isLoggedIn && Store.backgroundDelivery) {
                if (!NotifyService.alive) NotifyService.start(applicationContext)
                Watchdog.arm(applicationContext)
            } else {
                cancel(applicationContext)
            }
        } catch (e: Exception) {
        }
        return false
    }

    override fun onStopJob(params: JobParameters?): Boolean = false

    companion object {
        private const val JOB_ID = 4243

        private const val EVERY = 15 * 60 * 1000L

        @JvmStatic
        fun schedule(context: Context) {
            if (!Store.isLoggedIn || !Store.backgroundDelivery) return
            try {
                val js = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
                    js.getPendingJob(JOB_ID) != null
                ) return
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N &&
                    js.allPendingJobs.any { it.id == JOB_ID }
                ) return
                val b = JobInfo.Builder(JOB_ID, ComponentName(context, ReviveJob::class.java))
                    .setPeriodic(EVERY)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                js.schedule(b.build())
            } catch (e: Exception) {
            }
        }

        @JvmStatic
        fun cancel(context: Context) {
            try {
                val js = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
                js.cancel(JOB_ID)
            } catch (e: Exception) {
            }
        }
    }
}
