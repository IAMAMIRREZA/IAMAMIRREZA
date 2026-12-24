package ir.local.messenger

import android.app.Activity
import android.view.View

object LiveSwipeBack {

    fun attach(activity: Activity, targetView: View) {
        val layout = SwipeBackLayout(activity)
        layout.attach(activity, targetView)
    }
}
