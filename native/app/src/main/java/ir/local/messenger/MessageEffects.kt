package ir.local.messenger

import org.json.JSONObject

/** The identifiers and fallbacks are the web wire protocol, not display labels. */
object MessageEffects {
    data class Effect(val id: String, val fallback: String, val en: String, val fa: String)
    val bubbles = listOf(
        Effect("slam", "slam", "Slam", "کوبش"), Effect("loud", "loud", "Loud", "بلند"),
        Effect("gentle", "gentle", "Gentle", "آرام"), Effect("invisible", "invisible", "Invisible ink", "جوهر نامرئی"),
        Effect("jelly", "loud", "Jelly", "ژله‌ای"), Effect("pop", "slam", "Pop", "ترکیدن"),
        Effect("float", "gentle", "Float", "شناور"), Effect("shake", "slam", "Shake", "لرزش"),
        Effect("glow", "gentle", "Neon glow", "درخشش نئونی"), Effect("flip", "loud", "3D flip", "چرخش سه‌بعدی"),
        Effect("shimmer", "gentle", "Shimmer", "برق")
    )
    val screens = listOf(
        Effect("echo", "echo", "Echo", "پژواک"), Effect("spotlight", "spotlight", "Spotlight", "نورافکن"),
        Effect("balloons", "balloons", "Balloons", "بادکنک"), Effect("confetti", "confetti", "Confetti", "کاغذ رنگی"),
        Effect("love", "love", "Love", "عشق"), Effect("lasers", "lasers", "Lasers", "لیزر"),
        Effect("fireworks", "fireworks", "Fireworks", "آتش‌بازی"), Effect("celebration", "celebration", "Celebration", "جشن"),
        Effect("stars", "stars", "Shooting stars", "شهاب‌باران"), Effect("flame", "flame", "Flame", "آتش"),
        Effect("aurora", "aurora", "Aurora", "شفق قطبی"), Effect("snow", "celebration", "Snow", "برف"),
        Effect("sparkles", "celebration", "Sparkles", "درخشش"), Effect("bubbles", "balloons", "Bubbles", "حباب"),
        Effect("petals", "love", "Petals", "شکوفه"), Effect("emojirain", "confetti", "Emoji rain", "باران ایموجی"),
        Effect("shockwave", "fireworks", "Shockwave", "موج انفجار"), Effect("warp", "stars", "Warp speed", "سرعت نور"),
        Effect("rainbow", "aurora", "Rainbow", "رنگین‌کمان"), Effect("disco", "lasers", "Disco", "دیسکو")
    )
    fun wire(type: String, e: Effect): JSONObject = JSONObject().apply {
        put("type", type); put("name", e.fallback)
        if (e.id != e.fallback) put("style", e.id)
    }
    fun id(obj: JSONObject): String {
        val list = if (obj.optString("type") == "screen") screens else bubbles
        val style = obj.optString("style")
        return if (list.any { it.id == style }) style else obj.optString("name")
    }
}
