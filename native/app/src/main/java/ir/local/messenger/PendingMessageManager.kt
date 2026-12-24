package ir.local.messenger

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

object PendingMessageManager {

    private const val PREF_KEY = "pending_messages_queue_v1"
    private val memoryQueue = ConcurrentHashMap<String, ArrayList<JSONObject>>()
    private val inFlight = ConcurrentHashMap.newKeySet<String>()
    var onPendingChanged: ((chatId: String) -> Unit)? = null

    private fun loadQueue(ctx: Context, chatId: String): ArrayList<JSONObject> {
        val cached = memoryQueue[chatId]
        if (cached != null) return cached

        val sp = ctx.getSharedPreferences("messenger.pending." + (Store.userId ?: "0"), Context.MODE_PRIVATE)
        val raw = sp.getString("q_" + chatId, "[]") ?: "[]"
        val list = ArrayList<JSONObject>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                list.add(o)
            }
        } catch (_: Exception) {}
        memoryQueue[chatId] = list
        return list
    }

    private fun saveQueue(ctx: Context, chatId: String, list: ArrayList<JSONObject>) {
        memoryQueue[chatId] = list
        val sp = ctx.getSharedPreferences("messenger.pending." + (Store.userId ?: "0"), Context.MODE_PRIVATE)
        val arr = JSONArray()
        for (o in list) arr.put(o)
        sp.edit().putString("q_" + chatId, arr.toString()).apply()
        onPendingChanged?.invoke(chatId)
    }

    fun remove(ctx: Context, chatId: String, tempId: String) {
        if (tempId.isBlank()) return
        val list = loadQueue(ctx, chatId)
        val removed = list.removeAll { it.optString("id") == tempId || it.optString("clientId") == tempId }
        if (removed) {
            saveQueue(ctx, chatId, list)
        }
    }

    fun pendingFor(ctx: Context, chatId: String): List<ChatActivity.Msg> {
        val list = loadQueue(ctx, chatId)
        val out = ArrayList<ChatActivity.Msg>()
        for (o in list) {
            val at = o.optLong("at", System.currentTimeMillis())
            val text = o.optString("text", "")
            val replyTo = o.optInt("replyTo", 0)
            val tId = o.optString("id").ifBlank { o.optString("clientId", "") }
            val m = ChatActivity.Msg(
                seq = 0,
                authorId = Store.userId ?: "",
                author = Store.userName ?: "",
                text = text,
                at = at,
                out = true,
                replyTo = replyTo,
                pending = true,
                effect = o.optJSONObject("effect"),
                tempId = tId
            )
            out.add(m)
        }
        return out
    }

    fun enqueue(
        ctx: Context,
        chatId: String,
        text: String,
        replyTo: Int = 0,
        isSecret: Boolean = false,
        peerId: String = "",
        effect: JSONObject? = null,
        onComplete: ((success: Boolean, seq: Int, tempId: String) -> Unit)? = null
    ): ChatActivity.Msg {
        val now = System.currentTimeMillis()
        val tempId = "tmp_" + now + "_" + (100..999).random()

        val json = JSONObject().apply {
            put("id", tempId)
            put("clientId", tempId)
            put("chatId", chatId)
            put("text", text)
            put("at", now)
            put("replyTo", replyTo)
            put("isSecret", isSecret)
            put("peerId", peerId)
            if (effect != null) put("effect", effect)
        }

        val list = loadQueue(ctx, chatId)
        list.add(json)
        saveQueue(ctx, chatId, list)

        val optimisticMsg = ChatActivity.Msg(
            seq = 0,
            authorId = Store.userId ?: "",
            author = Store.userName ?: "",
            text = text,
            at = now,
            out = true,
            replyTo = replyTo,
            pending = true,
            effect = effect,
            tempId = tempId
        )

        // Process dispatch on global App.scope so it never cancels if activity exits
        App.scope.launch {
            dispatchMessage(ctx, chatId, json, onComplete)
        }

        return optimisticMsg
    }

    private suspend fun dispatchMessage(
        ctx: Context,
        chatId: String,
        json: JSONObject,
        onComplete: ((success: Boolean, seq: Int, tempId: String) -> Unit)?
    ) {
        val tempId = json.optString("id", "")
        if (tempId.isBlank() || !inFlight.add(tempId)) {
            return
        }

        try {
            val text = json.optString("text", "")
            val replyTo = json.optInt("replyTo", 0)
            val isSecret = json.optBoolean("isSecret", false)
            val peerId = json.optString("peerId", "")
            val effect = json.optJSONObject("effect")

            var success = false
            var sentSeq = 0
            var permanentFailure = false

            for (attempt in 0..2) {
                try {
                    val wire = if (isSecret && peerId.isNotBlank())
                        E2E.sealText(ctx, chatId, peerId, text) else text
                    val res = withContext(Dispatchers.IO) {
                        Api.send(chatId, wire, if (replyTo > 0) replyTo else null, effect = effect, tempId = tempId)
                    }
                    sentSeq = res.optInt("seq", 0)
                    if (sentSeq <= 0) {
                        sentSeq = res.optJSONObject("message")?.optInt("seq", 0) ?: 0
                    }
                    if (sentSeq > 0 || res.has("message") || res.optBoolean("ok", false)) {
                        success = true
                        break
                    }
                } catch (e: Api.ApiError) {
                    // Permanent 4xx errors (blocked, permission denied, invalid chat) should not be retried forever
                    if (e.status in 400..499) {
                        permanentFailure = true
                        break
                    }
                    if (attempt < 2) delay(1200L * (attempt + 1))
                } catch (e: Exception) {
                    if (attempt < 2) delay(1200L * (attempt + 1))
                }
            }

            if (success || permanentFailure) {
                val list = loadQueue(ctx, chatId)
                list.removeAll { it.optString("id") == tempId || it.optString("clientId") == tempId }
                saveQueue(ctx, chatId, list)
                onComplete?.invoke(success, sentSeq, tempId)
            } else {
                onComplete?.invoke(false, 0, tempId)
            }
        } finally {
            inFlight.remove(tempId)
        }
    }

    fun flushAll(ctx: Context) {
        App.scope.launch {
            val sp = ctx.getSharedPreferences("messenger.pending." + (Store.userId ?: "0"), Context.MODE_PRIVATE)
            val allKeys = sp.all.keys.filter { it.startsWith("q_") }
            for (k in allKeys) {
                val cid = k.removePrefix("q_")
                val list = ArrayList(loadQueue(ctx, cid))
                for (item in list) {
                    dispatchMessage(ctx, cid, item, null)
                }
            }
        }
    }
}
