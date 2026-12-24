package ir.local.messenger

import android.app.ActivityManager
import android.app.Application
import android.content.Context
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat

class App : Application() {

    override fun onCreate() {
        super.onCreate()
        instance = this
        Crash.install(this)
        Store.init(this)
        detected = detectTier()
        tier = if (Store.tierOverride > 0) Store.tierOverride - 1 else detected
        applyTheme(Store.themeMode)
        applyLang(Store.lang)
        // pre-parse the offline chat list on a background thread so the first
        // screen paints from memory even with no LAN server in reach
        Cache.warm(this)
        Media.trimStore(this)
        Crash.guard("emoji-warm") { Emoji.ensure(this) }
        hookScreens()
        if (Store.isLoggedIn) Crash.guard("notify-boot") { NotifyService.start(this) }
        Realtime.watchNetwork(this)
        CallWatch.install(this)
    }

    private fun hookScreens() {
        registerActivityLifecycleCallbacks(object : android.app.Application.ActivityLifecycleCallbacks {
            override fun onActivityCreated(a: android.app.Activity, b: android.os.Bundle?) {}
            override fun onActivityStarted(a: android.app.Activity) {
                if (started == 0) {
                    AppLock.onForeground()
                    ChatLock.onForeground()
                }
                started += 1
                AppLock.gate(a)
            }
            override fun onActivityResumed(a: android.app.Activity) {
                current = java.lang.ref.WeakReference(a)
                try {
                    Ui.paintAccent(a.findViewById<android.view.View>(android.R.id.content))
                    Orient.apply(a)
                    TabBar.sync(a)
                    EmojiInput.sweep(a.findViewById<android.view.View>(android.R.id.content))
                } catch (e: Throwable) {
                }
                try {
                    LiquidGlass.light.resumed(a)
                } catch (e: Throwable) {
                }
            }
            override fun onActivityPaused(a: android.app.Activity) {
                try {
                    LiquidGlass.light.paused()
                } catch (e: Throwable) {
                }
            }
            override fun onActivityStopped(a: android.app.Activity) {
                if (started > 0) started -= 1
                if (started == 0) {
                    AppLock.onBackground()
                    ChatLock.onBackground()
                }
            }

            override fun onActivitySaveInstanceState(a: android.app.Activity, b: android.os.Bundle) {}
            override fun onActivityDestroyed(a: android.app.Activity) {}
        })

        registerComponentCallbacks(object : android.content.ComponentCallbacks {
            override fun onConfigurationChanged(cfg: android.content.res.Configuration) {
                val a = current?.get() ?: return
                a.window?.decorView?.post {
                    try {
                        Orient.apply(a)
                        (a as? Rotates)?.onRotate()
                    } catch (e: Throwable) {
                    }
                }
            }

            override fun onLowMemory() {}
        })
    }

    private fun detectTier(): Int {
        return try {
            val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            val totalMb = mi.totalMem / (1024 * 1024)
            val cpus = Runtime.getRuntime().availableProcessors()
            when {
                am.isLowRamDevice -> TIER_LOW
                totalMb <= 2048 -> TIER_LOW
                totalMb <= 3072 && cpus <= 4 -> TIER_LOW
                totalMb >= 6144 && cpus >= 8 -> TIER_HIGH
                else -> TIER_MID
            }
        } catch (e: Exception) {
            TIER_MID
        }
    }

    companion object {
        const val TIER_LOW = 0
        const val TIER_MID = 1
        const val TIER_HIGH = 2

        var current: java.lang.ref.WeakReference<android.app.Activity>? = null

        @Volatile
        private var started = 0

        val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO + kotlinx.coroutines.SupervisorJob())

        @JvmStatic
        val isForeground: Boolean
            get() = started > 0

        @JvmStatic
        lateinit var instance: App
            private set

        @JvmStatic
        val instanceOrNull: App?
            get() = try { instance } catch (e: Throwable) { null }

        @JvmStatic
        var tier: Int = TIER_MID
            internal set

        /** what the hardware really is, before any manual override */
        @JvmStatic
        var detected: Int = TIER_MID
            internal set

        /** manual tier switch from settings: 0 auto, 1 low, 2 mid, 3 high */
        @JvmStatic
        fun applyTier(pick: Int) {
            Store.tierOverride = pick
            tier = if (pick > 0) pick - 1 else detected
        }

        @JvmStatic
        val messageCap: Int
            get() = when (tier) {
                TIER_LOW -> 120
                TIER_HIGH -> 500
                else -> 250
            }

        @JvmStatic
        val animationsEnabled: Boolean
            get() = tier != TIER_LOW && Store.animationsPref

        @JvmStatic
        fun applyLang(tag: String) {
            val list = if (tag.isBlank()) LocaleListCompat.getEmptyLocaleList()
            else LocaleListCompat.forLanguageTags(tag)
            AppCompatDelegate.setApplicationLocales(list)
        }

        @JvmStatic
        fun isEnglish(): Boolean {
            try {
                val l = AppCompatDelegate.getApplicationLocales().get(0)
                if (l != null) return l.language.startsWith("en")
            } catch (e: Throwable) { }
            val tag = Store.lang
            if (tag.isNotBlank()) return tag.startsWith("en")
            return !java.util.Locale.getDefault().language.startsWith("fa")
        }

        @JvmStatic
        fun applyTheme(mode: Int) {
            AppCompatDelegate.setDefaultNightMode(
                when (mode) {
                    1 -> AppCompatDelegate.MODE_NIGHT_NO
                    2 -> AppCompatDelegate.MODE_NIGHT_YES
                    else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                }
            )
        }
    }
}
