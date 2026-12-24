package ir.local.messenger

import android.content.Context
import java.util.Calendar

object Presence {

    private val FA = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')

    fun faNum(s: String): String {
        if (!Store.faNumbers) return s
        val sb = StringBuilder(s.length)
        for (ch in s) {
            if (ch in '0'..'9') sb.append(FA[ch - '0']) else sb.append(ch)
        }
        return sb.toString()
    }

    private fun two(n: Int): String = if (n < 10) "0" + n else n.toString()

    private fun clock(ms: Long): String {
        val c = Calendar.getInstance()
        c.timeInMillis = ms
        return faNum(two(c.get(Calendar.HOUR_OF_DAY)) + ":" + two(c.get(Calendar.MINUTE)))
    }

    private fun sameDay(a: Long, b: Long): Boolean {
        val ca = Calendar.getInstance()
        val cb = Calendar.getInstance()
        ca.timeInMillis = a
        cb.timeInMillis = b
        return ca.get(Calendar.YEAR) == cb.get(Calendar.YEAR) &&
            ca.get(Calendar.DAY_OF_YEAR) == cb.get(Calendar.DAY_OF_YEAR)
    }

    fun text(ctx: Context, online: Boolean, lastSeen: Long): String {
        if (online) return ctx.getString(R.string.presence_online)
        if (lastSeen <= 0L) return ctx.getString(R.string.presence_unknown)
        val now = System.currentTimeMillis()
        val diff = now - lastSeen
        if (diff < 60_000L) return ctx.getString(R.string.presence_just_now)
        if (diff < 3_600_000L) {
            val mins = (diff / 60_000L).toInt().coerceAtLeast(1)
            return ctx.getString(R.string.presence_minutes, faNum(mins.toString()))
        }
        if (diff < 43_200_000L && sameDay(now, lastSeen)) {
            val hours = (diff / 3_600_000L).toInt().coerceAtLeast(1)
            return if (hours == 1) ctx.getString(R.string.presence_1_hour)
            else ctx.getString(R.string.presence_hours, faNum(hours.toString()))
        }
        if (sameDay(now, lastSeen)) {
            return ctx.getString(R.string.presence_today, clock(lastSeen))
        }
        if (sameDay(now - 86_400_000L, lastSeen)) {
            return ctx.getString(R.string.presence_yesterday, clock(lastSeen))
        }
        val c = Calendar.getInstance()
        c.timeInMillis = lastSeen
        val date = faNum(c.get(Calendar.YEAR).toString() + "/" + two(c.get(Calendar.MONTH) + 1) + "/" + two(c.get(Calendar.DAY_OF_MONTH)))
        return ctx.getString(R.string.presence_at_date, date)
    }

    fun groupText(ctx: Context, members: Int, onlineCount: Int): String {
        val base = ctx.getString(R.string.members_count, faNum(members.toString()))
        if (onlineCount <= 0) return base
        return base + " · " + ctx.getString(R.string.online_count, faNum(onlineCount.toString()))
    }
}
