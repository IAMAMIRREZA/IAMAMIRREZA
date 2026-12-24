package ir.local.messenger

import android.app.Activity
import android.content.Context
import android.content.SharedPreferences
import android.text.InputType
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * v14.0.89: locked chats, like the web client (14.0.88).
 *
 * The list never leaves the phone and never names a chat: it keeps
 * SHA-256(salt:chatId) per account, plus a separate password (PBKDF2 with its
 * own salt). Locked chats disappear from the chat list, forwarding and
 * sharing; their notifications only say «new message». The «Locked» tab opens
 * them with the password and they lock again when the app goes to the
 * background. Five wrong passwords start a growing wait (30 s up to 15 min).
 */
object ChatLock {

    /** unlocked for this foreground session */
    @Volatile
    var revealed = false

    private var cacheKey = ""
    private var cacheIds: Set<String> = emptySet()
    private var cacheSalt = ""

    private fun prefs(ctx: Context): SharedPreferences {
        val acct = AppLock.sha256("chatlock:" + Store.lockIdentity).take(24)
        return ctx.applicationContext.getSharedPreferences("chatlock_$acct", Context.MODE_PRIVATE)
    }

    private fun load(ctx: Context): Pair<String, Set<String>> {
        val key = Store.lockIdentity
        if (key == cacheKey && cacheSalt.isNotEmpty()) return cacheSalt to cacheIds
        val p = prefs(ctx)
        var salt = p.getString("salt", "") ?: ""
        if (salt.isEmpty()) {
            salt = AppLock.randHex(16)
            p.edit().putString("salt", salt).apply()
        }
        cacheKey = key
        cacheSalt = salt
        synchronized(memo) { if (memo.size > 4000) memo.clear() }
        cacheIds = HashSet(p.getStringSet("ids", emptySet()) ?: emptySet())
        return salt to cacheIds
    }

    private val memo = HashMap<String, String>()

    private fun idHash(salt: String, chatId: String): String = synchronized(memo) {
        memo.getOrPut("$salt|$chatId") { AppLock.sha256("$salt:$chatId") }
    }

    fun isLocked(ctx: Context, chatId: String?): Boolean {
        if (chatId.isNullOrBlank()) return false
        return try {
            val (salt, ids) = load(ctx)
            ids.isNotEmpty() && ids.contains(idHash(salt, chatId))
        } catch (e: Throwable) {
            false
        }
    }

    /** hidden right now: locked and the locked tab is closed */
    fun hidden(ctx: Context, chatId: String?): Boolean = !revealed && isLocked(ctx, chatId)

    fun any(ctx: Context): Boolean = try {
        load(ctx).second.isNotEmpty()
    } catch (e: Throwable) {
        false
    }

    private fun save(ctx: Context, ids: Set<String>) {
        prefs(ctx).edit().putStringSet("ids", HashSet(ids)).apply()
        cacheIds = HashSet(ids)
    }

    private fun setLocked(ctx: Context, chatId: String, on: Boolean) {
        val (salt, ids) = load(ctx)
        val next = HashSet(ids)
        val h = idHash(salt, chatId)
        if (on) next.add(h) else next.remove(h)
        save(ctx, next)
    }

    /* a short grace keeps file pickers / the camera from re-locking the chat
       the user is attaching from; a real trip away locks everything again */
    private const val GRACE_MS = 30_000L

    @Volatile
    private var leftAt = 0L

    fun onBackground() {
        leftAt = System.currentTimeMillis()
    }

    fun onForeground() {
        val l = leftAt
        leftAt = 0L
        if (l > 0L && System.currentTimeMillis() - l >= GRACE_MS) revealed = false
    }

    /* ------------------------------------------------------- password */

    fun hasPassword(ctx: Context): Boolean = !prefs(ctx).getString("pw", "").isNullOrEmpty()

    private fun derive(pw: String, salt: String): String {
        return try {
            val spec = PBEKeySpec(pw.toCharArray(), salt.toByteArray(Charsets.UTF_8), 20000, 256)
            val f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1")
            val b = f.generateSecret(spec).encoded
            val sb = StringBuilder(b.size * 2)
            for (x in b) {
                val v = x.toInt() and 0xFF
                sb.append("0123456789abcdef"[v shr 4])
                sb.append("0123456789abcdef"[v and 0x0F])
            }
            sb.toString()
        } catch (e: Throwable) {
            AppLock.sha256(salt + pw)
        }
    }

    private fun setPassword(ctx: Context, pw: String) {
        val salt = AppLock.randHex(16)
        prefs(ctx).edit()
            .putString("pwSalt", salt)
            .putString("pw", derive(pw, salt))
            .putInt("fails", 0)
            .putLong("until", 0L)
            .apply()
    }

    /** seconds to wait before the next try (0 = may try now) */
    fun waitLeft(ctx: Context): Long {
        val until = prefs(ctx).getLong("until", 0L)
        val left = until - System.currentTimeMillis()
        return if (left > 0) (left + 999) / 1000 else 0
    }

    private fun check(ctx: Context, pw: String): Boolean {
        val p = prefs(ctx)
        val salt = p.getString("pwSalt", "") ?: ""
        val want = p.getString("pw", "") ?: ""
        if (want.isEmpty()) return false
        val ok = derive(pw, salt) == want
        if (ok) {
            p.edit().putInt("fails", 0).putLong("until", 0L).apply()
        } else {
            val fails = p.getInt("fails", 0) + 1
            var until = 0L
            if (fails >= 5) {
                val step = (fails - 5).coerceAtMost(5)
                val sec = (30L shl step).coerceAtMost(900L)
                until = System.currentTimeMillis() + sec * 1000L
            }
            p.edit().putInt("fails", fails).putLong("until", until).apply()
        }
        return ok
    }

    /* -------------------------------------------------------------- UI */

    private fun field(a: Activity, hint: String): EditText {
        val e = EditText(a)
        e.hint = hint
        e.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        e.isSingleLine = true
        e.textDirection = View.TEXT_DIRECTION_LOCALE
        return e
    }

    private fun box(a: Activity, vararg fields: EditText): LinearLayout {
        val d = a.resources.displayMetrics.density
        val b = LinearLayout(a)
        b.orientation = LinearLayout.VERTICAL
        b.setPadding((22 * d).toInt(), (8 * d).toInt(), (22 * d).toInt(), 0)
        for (f in fields) b.addView(f)
        return b
    }

    private fun toast(a: Activity, s: String) {
        try {
            Toast.makeText(a, s, Toast.LENGTH_SHORT).show()
        } catch (e: Throwable) {
        }
    }

    /** asks for the password; [onOk] runs once it is right */
    fun ask(a: Activity, onOk: () -> Unit, onCancel: (() -> Unit)? = null) {
        if (!hasPassword(a)) {
            onOk()
            return
        }
        val wait = waitLeft(a)
        if (wait > 0) {
            toast(a, a.getString(R.string.chatlock_wait, Ui.number(wait.toString())))
            onCancel?.invoke()
            return
        }
        val f = field(a, a.getString(R.string.chatlock_password))
        var done = false
        val dlg = Ui.AccentBuilder(a)
            .setTitle(a.getString(R.string.chatlock_open_title))
            .setView(box(a, f))
            .setPositiveButton(a.getString(R.string.chatlock_open)) { _, _ ->
                val pw = f.text?.toString() ?: ""
                if (check(a, pw)) {
                    done = true
                    revealed = true
                    onOk()
                } else {
                    val w = waitLeft(a)
                    toast(
                        a,
                        if (w > 0) a.getString(R.string.chatlock_wait, Ui.number(w.toString()))
                        else a.getString(R.string.chatlock_wrong)
                    )
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
        dlg?.setOnDismissListener { if (!done) onCancel?.invoke() }
    }

    /** first lock: choose the password (twice) */
    private fun create(a: Activity, onOk: () -> Unit) {
        val f1 = field(a, a.getString(R.string.chatlock_new_password))
        val f2 = field(a, a.getString(R.string.chatlock_repeat))
        Ui.AccentBuilder(a)
            .setTitle(a.getString(R.string.chatlock_setup_title))
            .setMessage(a.getString(R.string.chatlock_setup_sub))
            .setView(box(a, f1, f2))
            .setPositiveButton(a.getString(R.string.chatlock_save)) { _, _ ->
                val p1 = f1.text?.toString() ?: ""
                val p2 = f2.text?.toString() ?: ""
                when {
                    p1.length < 4 -> toast(a, a.getString(R.string.chatlock_short))
                    p1 != p2 -> toast(a, a.getString(R.string.chatlock_mismatch))
                    else -> {
                        setPassword(a, p1)
                        revealed = true
                        onOk()
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    /** lock or unlock one chat from a menu */
    fun toggle(a: Activity, chatId: String, after: () -> Unit) {
        if (chatId.isBlank()) return
        if (isLocked(a, chatId)) {
            ask(a, {
                setLocked(a, chatId, false)
                toast(a, a.getString(R.string.chatlock_removed))
                after()
            })
            return
        }
        val lock = {
            setLocked(a, chatId, true)
            revealed = false
            try {
                Notifier.forget(a, chatId)
            } catch (e: Throwable) {
            }
            toast(a, a.getString(R.string.chatlock_added))
            after()
        }
        if (hasPassword(a)) lock() else create(a, lock)
    }

    fun menuLabel(ctx: Context, chatId: String): String =
        ctx.getString(if (isLocked(ctx, chatId)) R.string.chatlock_menu_off else R.string.chatlock_menu_on)
}
