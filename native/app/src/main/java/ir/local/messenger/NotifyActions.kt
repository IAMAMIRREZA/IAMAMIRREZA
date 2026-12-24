package ir.local.messenger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import kotlin.concurrent.thread

class NotifyActions : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        Store.init(context)
        if (!Store.isLoggedIn) return
        val chatId = intent.getStringExtra(EX_CHAT) ?: return
        if (chatId.isBlank()) return
        val title = intent.getStringExtra(EX_TITLE) ?: ""
        val seq = intent.getIntExtra(EX_SEQ, 0)
        val id = intent.getIntExtra(EX_ID, 0)
        val app = context.applicationContext

        when (action) {
            ACTION_READ -> {
                dismiss(app, id, chatId)
                thread {
                    try {
                        if (seq > 0) Api.read(chatId, seq)
                    } catch (e: Exception) {
                        if (seq > 0) Outbox.add("read") {
                            put("chatId", chatId)
                            put("maxSeq", seq)
                        }
                    }
                }
            }
            ACTION_REPLY -> {
                val text = RemoteInput.getResultsFromIntent(intent)
                    ?.getCharSequence(Notifier.KEY_REPLY)?.toString()?.trim() ?: ""
                if (text.isBlank()) return
                Notifier.appendSent(app, chatId, title, text)
                thread {
                    var ok = false
                    var wait = 900L
                    var tries = 0
                    while (!ok && tries < 3) {
                        tries++
                        try {
                            Api.send(chatId, text)
                            ok = true
                        } catch (e: Exception) {
                            if (tries < 3) {
                                try { Thread.sleep(wait) } catch (ie: InterruptedException) { }
                                wait *= 2
                            }
                        }
                    }
                    if (ok && seq > 0) {
                        try { Api.read(chatId, seq) } catch (e: Exception) { }
                    }
                    if (!ok) Notifier.replyFailed(app, chatId, title, text)
                }
            }
        }
    }

    private fun dismiss(context: Context, id: Int, chatId: String) {
        try {
            if (id > 0) NotificationManagerCompat.from(context).cancel(id)
            else Notifier.clear(context, chatId)
        } catch (e: Exception) {
        }
    }

    companion object {
        const val ACTION_READ = "ir.local.messenger.NOTIF_READ"
        const val ACTION_REPLY = "ir.local.messenger.NOTIF_REPLY"
        const val EX_CHAT = "chatId"
        const val EX_TITLE = "title"
        const val EX_SEQ = "seq"
        const val EX_ID = "notifId"
    }
}
