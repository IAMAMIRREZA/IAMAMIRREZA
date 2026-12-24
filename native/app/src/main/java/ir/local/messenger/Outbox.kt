package ir.local.messenger

import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread

object Outbox {

    @Volatile private var flushing = false
    var onChange: (() -> Unit)? = null

    private fun queue(): JSONArray = try { JSONArray(Store.outbox) } catch (e: Exception) { JSONArray() }
    private fun store(a: JSONArray) {
        Store.outbox = a.toString()
        try { onChange?.invoke() } catch (e: Exception) { }
    }

    fun size(): Int = queue().length()
    fun isEmpty(): Boolean = size() == 0

    private fun sameChat(a: JSONObject, b: JSONObject): Boolean =
        a.optString("chatId") == b.optString("chatId")

    @Synchronized fun add(t: String, d: JSONObject) {
        val a = queue()
        if (t == "pref" || t == "read" || t == "draft" || t == "profile") {
            for (i in 0 until a.length()) {
                val row = a.optJSONObject(i) ?: continue
                if (row.optString("t") != t) continue
                val od = row.optJSONObject("d") ?: continue
                val hit = if (t == "profile") true else sameChat(od, d)
                if (!hit) continue
                val keys = d.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    od.put(k, d.get(k))
                }
                row.put("at", System.currentTimeMillis())
                store(a)
                return
            }
        }
        if (t == "react" || t == "pinMsg") {
            for (i in a.length() - 1 downTo 0) {
                val row = a.optJSONObject(i) ?: continue
                if (row.optString("t") != t) continue
                val od = row.optJSONObject("d") ?: continue
                if (sameChat(od, d) && od.optInt("seq", -1) == d.optInt("seq", -2)) a.remove(i)
            }
        }
        a.put(JSONObject().apply {
            put("id", "ob" + System.currentTimeMillis() + "_" + a.length())
            put("t", t)
            put("d", d)
            put("at", System.currentTimeMillis())
        })
        store(a)
    }

    fun add(t: String, build: JSONObject.() -> Unit) = add(t, JSONObject().apply(build))

    fun flush(after: ((Boolean) -> Unit)? = null) {
        if (flushing) { after?.invoke(false); return }
        val a = queue()
        if (a.length() == 0) { after?.invoke(true); return }
        if (Store.token.isNullOrBlank()) { after?.invoke(false); return }
        flushing = true
        thread {
            var ok = false
            try {
                val r = Api.batch(a)
                ok = r.optBoolean("ok", false)
                if (ok) {
                    val done = HashSet<String>()
                    r.optJSONArray("applied")?.let { ap -> for (i in 0 until ap.length()) done.add(ap.optString(i)) }
                    r.optJSONArray("failed")?.let { fl -> for (i in 0 until fl.length()) done.add(fl.optString(i)) }
                    val cur = queue()
                    val left = JSONArray()
                    for (i in 0 until cur.length()) {
                        val row = cur.optJSONObject(i) ?: continue
                        if (!done.contains(row.optString("id"))) left.put(row)
                    }
                    store(left)
                    Store.lastSync = System.currentTimeMillis()
                }
            } catch (e: Exception) {
                ok = false
            }
            flushing = false
            android.os.Handler(android.os.Looper.getMainLooper()).post { after?.invoke(ok) }
        }
    }

    fun pending(t: String): List<JSONObject> {
        val a = queue()
        val out = ArrayList<JSONObject>()
        for (i in 0 until a.length()) {
            val row = a.optJSONObject(i) ?: continue
            if (row.optString("t") != t) continue
            val d = row.optJSONObject("d") ?: continue
            out.add(d)
        }
        return out
    }

    fun clear() = store(JSONArray())
}
