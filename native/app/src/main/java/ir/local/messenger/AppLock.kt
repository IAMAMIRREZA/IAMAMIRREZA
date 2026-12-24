package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.CancellationSignal
import java.security.MessageDigest
import java.security.SecureRandom

object AppLock {

    private data class Receipt(val fingerprint:String, var leftAt:Long=0L)
    private val receipts=java.util.concurrent.ConcurrentHashMap<String,Receipt>()
    var unlocked:Boolean
        get() {
            val r=receipts[Store.lockIdentity] ?: return false
            if(r.fingerprint!=Store.lockHash+":"+Store.lockSalt)return false
            if(r.leftAt>0 && (System.currentTimeMillis()-r.leftAt)/1000>=Store.lockAfter){receipts.remove(Store.lockIdentity);return false}
            return true
        }
        set(v){if(v)receipts[Store.lockIdentity]=Receipt(Store.lockHash+":"+Store.lockSalt) else receipts.remove(Store.lockIdentity)}

    @Volatile
    var showing = false


    fun sha256(s: String): String {
        val d = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8))
        val sb = StringBuilder(d.size * 2)
        for (b in d) {
            val v = b.toInt() and 0xFF
            sb.append("0123456789abcdef"[v shr 4])
            sb.append("0123456789abcdef"[v and 0x0F])
        }
        return sb.toString()
    }

    fun randHex(bytes: Int): String {
        val b = ByteArray(bytes)
        SecureRandom().nextBytes(b)
        val sb = StringBuilder(bytes * 2)
        for (x in b) {
            val v = x.toInt() and 0xFF
            sb.append("0123456789abcdef"[v shr 4])
            sb.append("0123456789abcdef"[v and 0x0F])
        }
        return sb.toString()
    }

    fun hashOf(salt: String, pin: String): String = sha256(salt + pin)

    fun verify(pin: String): Boolean {
        val h = Store.lockHash
        if (h.isBlank() || Store.lockSalt.isBlank()) return false
        return hashOf(Store.lockSalt, pin) == h
    }


    fun verifyDuress(pin: String): Boolean {
        val salt = Store.duressSalt
        val hash = Store.duressHash
        return salt.isNotBlank() && hash.isNotBlank() && hashOf(salt, pin) == hash && !verify(pin)
    }

    val AFTERS = intArrayOf(0, 60, 300, 1800, 3600)

    fun afterLabel(ctx: Context, v: Int): String = ctx.getString(
        when (v) {
            60 -> R.string.applock_after_60
            300 -> R.string.applock_after_300
            1800 -> R.string.applock_after_1800
            3600 -> R.string.applock_after_3600
            else -> R.string.applock_after_0
        }
    )


    @Suppress("DEPRECATION")
    fun bioAvailable(ctx: Context): Boolean {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                val bm = ctx.getSystemService(android.hardware.biometrics.BiometricManager::class.java)
                    ?: return false
                return bm.canAuthenticate() == android.hardware.biometrics.BiometricManager.BIOMETRIC_SUCCESS
            }
            if (Build.VERSION.SDK_INT >= 23) {
                if (!ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)) return false
                val fm = ctx.getSystemService(android.hardware.fingerprint.FingerprintManager::class.java)
                    ?: return false
                return fm.isHardwareDetected && fm.hasEnrolledFingerprints()
            }
        } catch (e: Throwable) {
        }
        return false
    }

    @Suppress("DEPRECATION")
    fun bioPrompt(
        a: Activity,
        onOk: () -> Unit,
        onCancel: () -> Unit,
        onFail: (String?) -> Unit
    ): CancellationSignal? {
        if (!bioAvailable(a)) { onFail(null); return null }
        val signal = CancellationSignal()
        try {
            if (Build.VERSION.SDK_INT >= 28) {
                val cb = object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(
                        result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult
                    ) { onOk() }

                    override fun onAuthenticationError(code: Int, msg: CharSequence?) {
                        if (code == 5 /* ERROR_CANCELED */ ||
                            code == 10 /* ERROR_USER_CANCELED */ ||
                            code == 13 /* ERROR_NEGATIVE_BUTTON */
                        ) onCancel() else onFail(msg?.toString())
                    }
                }
                val b = android.hardware.biometrics.BiometricPrompt.Builder(a)
                    .setTitle(a.getString(R.string.applock_bio_prompt_title))
                    .setDescription(a.getString(R.string.applock_bio_prompt_sub))
                b.setNegativeButton(
                    a.getString(R.string.applock_use_pin),
                    a.mainExecutor
                ) { _, _ -> onCancel() }
                b.build().authenticate(signal, a.mainExecutor, cb)
                return signal
            }
            if (Build.VERSION.SDK_INT >= 23) {
                val fm = a.getSystemService(android.hardware.fingerprint.FingerprintManager::class.java)
                if (fm == null) { onFail(null); return null }
                val cb = object : android.hardware.fingerprint.FingerprintManager.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(
                        result: android.hardware.fingerprint.FingerprintManager.AuthenticationResult?
                    ) { onOk() }

                    override fun onAuthenticationError(code: Int, msg: CharSequence?) {
                        if (code == 5 /* ERROR_CANCELED */ || code == 10 /* ERROR_USER_CANCELED */) onCancel()
                        else onFail(msg?.toString())
                    }
                }
                fm.authenticate(null, signal, 0, cb, null)
                return signal
            }
        } catch (e: Throwable) {
            onFail(null)
        }
        return null
    }


    fun onBackground() {
        val now=System.currentTimeMillis()
        receipts.values.forEach{it.leftAt=now}
        if (Store.lockOn) Store.lockLeftAt=now
    }

    fun onForeground() {
        if (!Store.lockOn) return
        val left = Store.lockLeftAt
        if (left <= 0L) return
        Store.lockLeftAt = 0L
        val gone = (System.currentTimeMillis() - left) / 1000L
        if (gone >= Store.lockAfter) unlocked = false
        else receipts[Store.lockIdentity]?.leftAt=0L
    }

    fun shouldLock(): Boolean =
        Store.lockOn && Store.lockHash.isNotBlank() && Store.lockSalt.isNotBlank() && !unlocked

    fun gate(a: Activity) {
        if (!shouldLock() || showing) return
        if (!Store.isLoggedIn) return
        /* An activity that is finishing or already destroyed cannot host the
           lock screen; starting one against it leaves the gate half-open and
           takes the process down with it. */
        if (a.isFinishing) return
        if (Build.VERSION.SDK_INT >= 17 && a.isDestroyed) return
        if (a is AppLockActivity || a is LoginActivity || a is IntroActivity ||
            a is RecoverActivity || a is RecoveryActivity || a is CallActivity
        ) return
        try {
            val i = Intent(a, AppLockActivity::class.java)
            i.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
            a.startActivity(i)
            a.overridePendingTransition(0, 0)
        } catch (e: Throwable) {
        }
    }

    fun enable(pin: String) {
        Store.clearDuress()
        val salt = randHex(16)
        Store.lockSalt = salt
        Store.lockHash = hashOf(salt, pin)
        Store.lockLen = pin.length
        Store.lockScope=Store.lockScope
        Store.lockOn = true
        unlocked = true
    }

    fun disable() {
        Store.clearAppLock()
        unlocked = true
    }
}
