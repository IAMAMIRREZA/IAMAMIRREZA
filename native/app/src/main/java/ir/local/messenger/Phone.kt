package ir.local.messenger

import java.security.MessageDigest

object Phone {

    class Country(
        val iso: String,
        val fa: String,
        val en: String,
        val dial: String,
        val lengths: IntArray
    ) {
        fun label(): String = if (App.isEnglish()) en else fa
    }

    val LIST: List<Country> = listOf(
        Country("IR", "ایران", "Iran", "98", intArrayOf(10)),
        Country("AF", "افغانستان", "Afghanistan", "93", intArrayOf(9)),
        Country("AE", "امارات متحدهٔ عربی", "United Arab Emirates", "971", intArrayOf(9)),
        Country("DE", "آلمان", "Germany", "49", intArrayOf(10, 11)),
        Country("US", "ایالات متحدهٔ آمریکا", "United States", "1", intArrayOf(10)),
        Country("IT", "ایتالیا", "Italy", "39", intArrayOf(9, 10)),
        Country("AU", "استرالیا", "Australia", "61", intArrayOf(9)),
        Country("ES", "اسپانیا", "Spain", "34", intArrayOf(9)),
        Country("GB", "انگلستان", "United Kingdom", "44", intArrayOf(10)),
        Country("ID", "اندونزی", "Indonesia", "62", intArrayOf(9, 10, 11)),
        Country("BR", "برزیل", "Brazil", "55", intArrayOf(10, 11)),
        Country("BD", "بنگلادش", "Bangladesh", "880", intArrayOf(10)),
        Country("PK", "پاکستان", "Pakistan", "92", intArrayOf(10)),
        Country("TR", "ترکیه", "Turkey", "90", intArrayOf(10)),
        Country("JP", "ژاپن", "Japan", "81", intArrayOf(10)),
        Country("SE", "سوئد", "Sweden", "46", intArrayOf(9)),
        Country("CH", "سوئیس", "Switzerland", "41", intArrayOf(9)),
        Country("SA", "عربستان سعودی", "Saudi Arabia", "966", intArrayOf(9)),
        Country("IQ", "عراق", "Iraq", "964", intArrayOf(10)),
        Country("FR", "فرانسه", "France", "33", intArrayOf(9)),
        Country("QA", "قطر", "Qatar", "974", intArrayOf(8)),
        Country("CA", "کانادا", "Canada", "1", intArrayOf(10)),
        Country("KW", "کویت", "Kuwait", "965", intArrayOf(8)),
        Country("MY", "مالزی", "Malaysia", "60", intArrayOf(9, 10)),
        Country("EG", "مصر", "Egypt", "20", intArrayOf(10)),
        Country("NL", "هلند", "Netherlands", "31", intArrayOf(9)),
        Country("IN", "هند", "India", "91", intArrayOf(10)),
        Country("CN", "چین", "China", "86", intArrayOf(11)),
        Country("RU", "روسیه", "Russia", "7", intArrayOf(10)),
        Country("KR", "کرهٔ جنوبی", "South Korea", "82", intArrayOf(9, 10)),
        Country("OM", "عمان", "Oman", "968", intArrayOf(8)),
        Country("AZ", "آذربایجان", "Azerbaijan", "994", intArrayOf(9)),
        Country("AM", "ارمنستان", "Armenia", "374", intArrayOf(8)),
        Country("GE", "گرجستان", "Georgia", "995", intArrayOf(9)),
        Country("TJ", "تاجیکستان", "Tajikistan", "992", intArrayOf(9)),
        Country("TM", "ترکمنستان", "Turkmenistan", "993", intArrayOf(8)),
        Country("UZ", "ازبکستان", "Uzbekistan", "998", intArrayOf(9)),
        Country("KZ", "قزاقستان", "Kazakhstan", "7", intArrayOf(10)),
        Country("SY", "سوریه", "Syria", "963", intArrayOf(9)),
        Country("LB", "لبنان", "Lebanon", "961", intArrayOf(7, 8)),
        Country("JO", "اردن", "Jordan", "962", intArrayOf(9)),
        Country("BH", "بحرین", "Bahrain", "973", intArrayOf(8)),
        Country("ZA", "آفریقای جنوبی", "South Africa", "27", intArrayOf(9)),
        Country("NG", "نیجریه", "Nigeria", "234", intArrayOf(10)),
        Country("MX", "مکزیک", "Mexico", "52", intArrayOf(10)),
        Country("AR", "آرژانتین", "Argentina", "54", intArrayOf(10)),
        Country("UA", "اوکراین", "Ukraine", "380", intArrayOf(9)),
        Country("PL", "لهستان", "Poland", "48", intArrayOf(9)),
        Country("AT", "اتریش", "Austria", "43", intArrayOf(10, 11)),
        Country("BE", "بلژیک", "Belgium", "32", intArrayOf(9)),
        Country("DK", "دانمارک", "Denmark", "45", intArrayOf(8)),
        Country("NO", "نروژ", "Norway", "47", intArrayOf(8)),
        Country("FI", "فنلاند", "Finland", "358", intArrayOf(9, 10)),
        Country("GR", "یونان", "Greece", "30", intArrayOf(10)),
        Country("PT", "پرتغال", "Portugal", "351", intArrayOf(9)),
        Country("TH", "تایلند", "Thailand", "66", intArrayOf(9)),
        Country("VN", "ویتنام", "Vietnam", "84", intArrayOf(9, 10)),
        Country("PH", "فیلیپین", "Philippines", "63", intArrayOf(10)),
        Country("SG", "سنگاپور", "Singapore", "65", intArrayOf(8)),
        Country("NZ", "نیوزیلند", "New Zealand", "64", intArrayOf(8, 9)),
        Country("IE", "ایرلند", "Ireland", "353", intArrayOf(9))
    )

    fun byIso(iso: String?): Country? = LIST.firstOrNull { it.iso == iso }

    fun guess(): Country {
        try {
            val c = java.util.Locale.getDefault().country
            byIso(c)?.let { return it }
        } catch (e: Throwable) { }
        return LIST[0]
    }

    fun digitsOnly(raw: String?): String {
        if (raw == null) return ""
        val sb = StringBuilder(raw.length)
        for (ch in raw) {
            when (ch) {
                in '0'..'9' -> sb.append(ch)
                in '۰'..'۹' -> sb.append(('0' + (ch - '۰')))
                in '٠'..'٩' -> sb.append(('0' + (ch - '٠')))
            }
        }
        return sb.toString()
    }

    class Result(
        val ok: Boolean,
        val empty: Boolean = false,
        val e164: String = "",
        val national: String = "",
        val iso: String = "",
        val errorRes: Int = 0,
        val lengths: IntArray = IntArray(0),
        val country: String = ""
    )

    fun normalize(country: Country, raw: String?): Result {
        var d = digitsOnly(raw)
        if (d.isEmpty()) return Result(false, errorRes = R.string.phone_enter)
        if (d.startsWith("00" + country.dial)) {
            d = d.substring(2 + country.dial.length)
        } else if (d.startsWith(country.dial) && d.length > country.dial.length) {
            val rest = d.substring(country.dial.length)
            if (country.lengths.contains(rest.trimStart('0').length)) d = rest
        }
        d = d.trimStart('0')
        if (d.isEmpty()) return Result(false, errorRes = R.string.phone_enter)
        if (!country.lengths.contains(d.length)) {
            return Result(
                false,
                errorRes = R.string.phone_bad_length,
                lengths = country.lengths,
                country = country.label()
            )
        }
        return Result(true, e164 = "+" + country.dial + d, national = d, iso = country.iso)
    }

    fun read(country: Country, raw: String?): Result {
        if (digitsOnly(raw).isEmpty()) return Result(true, empty = true)
        return normalize(country, raw)
    }

    fun hash(e164: String): String {
        return try {
            val md = MessageDigest.getInstance("SHA-256")
            md.update(e164.toByteArray(Charsets.UTF_8))
            md.digest().joinToString("") { "%02x".format(it) }
        } catch (e: Throwable) { "" }
    }

    fun errorText(ctx: android.content.Context, r: Result): String {
        if (r.ok || r.errorRes == 0) return ""
        if (r.errorRes == R.string.phone_bad_length) {
            val want = r.lengths.joinToString(
                ctx.getString(R.string.phone_len_or)
            ) { Presence.faNum(it.toString()) }
            return ctx.getString(R.string.phone_bad_length, r.country, want)
        }
        return ctx.getString(r.errorRes)
    }
}
