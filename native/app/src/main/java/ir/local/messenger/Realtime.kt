package ir.local.messenger

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.coroutineContext

object Realtime {

    interface Listener {
        fun onEvent(type: String, data: JSONObject)
        fun onConnectionChange(connected: Boolean) {}
    }

    private val listeners = mutableListOf<Listener>()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private var job: Job? = null

    @Volatile
    private var connected = false

    @Volatile
    private var backoff = 1000L

    @Volatile
    private var kicked = false

    @Volatile
    private var netHooked = false

    fun isConnected(): Boolean = connected

    fun addListener(l: Listener) {
        synchronized(listeners) { if (!listeners.contains(l)) listeners.add(l) }
    }

    fun removeListener(l: Listener) {
        synchronized(listeners) { listeners.remove(l) }
    }

    @Suppress("UNUSED_PARAMETER")
    fun start(ignoredScope: CoroutineScope) = start()

    @Synchronized
    fun start() {
        if (job?.isActive == true) return
        job = scope.launch { loop() }
    }

    fun wake() {
        backoff = 1000L
        kicked = true
        start()
    }

    fun watchNetwork(ctx: android.content.Context) {
        if (netHooked) return
        netHooked = true
        try {
            val cm = ctx.applicationContext
                .getSystemService(android.content.Context.CONNECTIVITY_SERVICE)
                as? android.net.ConnectivityManager ?: return
            val cb = object : android.net.ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: android.net.Network) { wake() }
                override fun onCapabilitiesChanged(
                    network: android.net.Network,
                    caps: android.net.NetworkCapabilities
                ) {
                    if (caps.hasCapability(
                            android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED
                        )
                    ) wake()
                }
            }
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
                cm.registerDefaultNetworkCallback(cb)
            } else {
                val req = android.net.NetworkRequest.Builder()
                    .addCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build()
                cm.registerNetworkCallback(req, cb)
            }
        } catch (e: Throwable) {
            netHooked = false
        }
    }

    @Synchronized
    fun stop() {
        job?.cancel()
        job = null
        setConnected(false)
    }

    private suspend fun nap(ms: Long) {
        var left = ms
        while (left > 0 && coroutineContext.isActive) {
            if (kicked) { kicked = false; return }
            val slice = if (left < 250L) left else 250L
            delay(slice)
            left -= slice
        }
    }

    private suspend fun loop() {
        backoff = 1000L
        while (coroutineContext.isActive) {
            if (!Store.isLoggedIn) {
                nap(1500)
                continue
            }
            try {
                val res = Api.updates(Store.pts, 25)
                val wasOffline = !connected
                setConnected(true)
                backoff = 1000L
                kicked = false
                if (!Outbox.isEmpty()) Outbox.flush()
                if (wasOffline) dispatch("sync.online", JSONObject())

                val newPts = res.optLong("pts", Store.pts)
                val updates: JSONArray = res.optJSONArray("updates") ?: JSONArray()
                for (i in 0 until updates.length()) {
                    val u = updates.optJSONObject(i) ?: continue
                    val t = u.optString("t", "")
                    val d = u.optJSONObject("d") ?: JSONObject()
                    if (t == "applock.updated") {
                        try { Store.applyServerLock(d.optJSONObject("lock")) } catch (e: Throwable) {}
                    }
                    if (t.isNotEmpty()) dispatch(t, d)
                }
                if (newPts > 0) Store.pts = newPts

            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                setConnected(false)
                nap(backoff)
                backoff = (backoff * 2).coerceAtMost(8000L)
            }
        }
    }

    private suspend fun dispatch(type: String, data: JSONObject) {
        val snapshot = synchronized(listeners) { listeners.toList() }
        if (snapshot.isEmpty()) return
        withContext(Dispatchers.Main) {
            for (l in snapshot) {
                try { l.onEvent(type, data) } catch (e: Exception) {  }
            }
        }
    }

    private fun setConnected(v: Boolean) {
        if (connected == v) return
        connected = v
        val snapshot = synchronized(listeners) { listeners.toList() }
        if (snapshot.isEmpty()) return
        mainScope.launch {
            for (l in snapshot) {
                try { l.onConnectionChange(v) } catch (e: Exception) { }
            }
        }
    }
}
