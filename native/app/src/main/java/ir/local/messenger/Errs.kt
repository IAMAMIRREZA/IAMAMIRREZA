package ir.local.messenger

object Errs {

    fun tr(raw: String?): String {
        val s = (raw ?: "").trim()
        if (s.isEmpty()) return ""
        if(s=="UPLOAD_OWNERSHIP_REQUIRED")return if(isEn())"This upload could not be verified. Select the original file and send it again." else "مالکیت این بارگذاری تأیید نشد. فایل اصلی را دوباره انتخاب و ارسال کنید."
        if (!isEn()) return s
        EXACT[s]?.let { return it }
        for (w in WRAP) {
            if (s.startsWith(w.first)) return w.second + tr(s.substring(w.first.length))
        }
        var out = s
        var hit = false
        for (f in FRAG) {
            if (out.contains(f.first)) { out = out.replace(f.first, f.second); hit = true }
        }
        return if (hit) latin(out) else s
    }

    private fun isEn(): Boolean = try { App.isEnglish() } catch (e: Throwable) { false }

    private fun latin(s: String): String {
        val b = StringBuilder(s.length)
        for (ch in s) {
            val c = ch.code
            b.append(
                when {
                    c in 0x06F0..0x06F9 -> ('0' + (c - 0x06F0))
                    c in 0x0660..0x0669 -> ('0' + (c - 0x0660))
                    else -> ch
                }
            )
        }
        return b.toString()
    }

    private val WRAP = listOf(
        "ثبت‌نام ناموفق بود: " to "Sign-up failed: ",
        "خطای ثبت‌نام/ورود: " to "Sign-up/login error: "
    )

    private val FRAG = listOf(
        "تلاش بیش از حد؛ " to "Too many attempts — ",
        "حالت آهسته فعال است — " to "Slow mode is on — ",
        " ثانیه صبر کنید" to " seconds to wait",
        " عکس پروفایل" to " profile photos",
        "حداکثر " to "At most "
    )

    private val EXACT: Map<String, String> = mapOf(
        "آدرس عکس معتبر نیست" to "Invalid image address",
        "آدرس گیف نامعتبر است" to "Invalid GIF address",
        "ابتدا وارد شوید" to "Log in first",
        "اجازه ندارید" to "You are not allowed to do that",
        "اجازهٔ ارسال پیام در این گفتگو را ندارید" to "You are not allowed to post in this chat",
        "اجازهٔ ساخت لینک دعوت ندارید" to "You cannot create an invite link",
        "اجازهٔ سنجاق کردن ندارید" to "You cannot pin messages here",
        "اجازهٔ ویرایش ندارید" to "You cannot edit this",
        "امکان تماس نیست" to "Calling is not possible",
        "ایموجی نامعتبر" to "Invalid emoji",
        "این بسته خصوصی است" to "This pack is private",
        "این حساب از پیش وجود دارد — وارد شوید" to "This account already exists — log in instead",
        "این حساب مسدود شده است" to "This account is blocked",
        "این شماره قبلاً ثبت شده است" to "That number is already registered",
        "این شناسه رزرو شده است" to "That username is reserved",
        "این شناسه قبلاً گرفته شده است" to "That username is already taken",
        "این عکس پیدا نشد" to "That photo was not found",
        "این نام کاربری قبلاً گرفته شده" to "That username is already taken",
        "این نام گرفته شده است" to "That name is already taken",
        "این کاربر را مسدود کرده‌اید" to "You have blocked this user",
        "این کاربر شما را مسدود کرده است" to "This user has blocked you",
        "این گفتگو قابل ویرایش نیست" to "This chat cannot be edited",
        "برای گفتگو با خودتان از پیام‌های ذخیره‌شده استفاده کنید" to "Use Saved messages to write to yourself",
        "بسته خالی است" to "The pack is empty",
        "بسته یافت نشد" to "Pack not found",
        "بستهٔ پیش‌فرض حذف نمی‌شود" to "The default pack cannot be deleted",
        "تعداد ایموجی بیش از حد مجاز است" to "Too many emoji",
        "تلاش بیش از حد؛ کد تازه بگیرید" to "Too many attempts — request a new code",
        "تماس فقط در گفتگوی خصوصی ممکن است" to "Calls are only possible in a private chat",
        "حجم فایل بیشتر از ۵۰ مگابایت است" to "The file is larger than 50 MB",
        "حداکثر ۱۰ عکس پروفایل" to "At most 10 profile photos",
        "حداکثر ۳ واکنش برای هر پیام" to "At most 3 reactions per message",
        "حداکثر ۳۰ بسته می‌توانید بسازید" to "You can create at most 30 packs",
        "حذف دوطرفه فقط در گفتگوی خصوصی ممکن است" to "Deleting for both sides works only in private chats",
        "حساب شما مسدود شده است" to "Your account has been blocked",
        "خطای داخلی سرور" to "Internal server error",
        "دادهٔ صدا نامعتبر است" to "Invalid audio data",
        "در کانال عمومی ممکن نیست" to "Not possible in the public channel",
        "دسترسی ندارید" to "You do not have access",
        "دلیل گزارش نامعتبر است" to "Invalid report reason",
        "ذخیرهٔ فایل ناموفق بود" to "Could not save the file",
        "رأی‌گیری بسته شده است" to "The poll is closed",
        "رأی‌گیری یافت نشد" to "Poll not found",
        "رمز باید دست‌کم ۴ نویسه باشد" to "The password must be at least 4 characters",
        "رمز تازه حداقل ۴ کاراکتر باشد" to "The new password must be at least 4 characters",
        "رمز تازه دست‌کم ۴ نویسه باشد" to "The new password must be at least 4 characters",
        "رمز دوم حداقل ۴ کاراکتر باشد" to "The two-step password must be at least 4 characters",
        "رمز دومرحله‌ای اشتباه است" to "Wrong two-step password",
        "رمز دومرحله‌ای لازم است" to "A two-step password is required",
        "رمز عبور حداقل ۴ کاراکتر باشد" to "The password must be at least 4 characters",
        "رمز عبور فعلی اشتباه است" to "The current password is wrong",
        "رمز نادرست است" to "Wrong password",
        "سازنده را نمی‌توان حذف کرد" to "The creator cannot be removed",
        "سوپرادمین را نمی‌توان حذف کرد" to "A superadmin cannot be removed",
        "سوپرادمین را نمی‌توان مسدود کرد" to "A superadmin cannot be blocked",
        "شما از این گفتگو محروم شده‌اید" to "You have been banned from this chat",
        "شمارهٔ تلفن نامعتبر است" to "Invalid phone number",
        "شناسه باید ۳ تا ۳۲ حرف انگلیسی، عدد یا زیرخط باشد" to "A username must be 3–32 Latin letters, digits or underscores",
        "شناسه باید ۵ تا ۳۲ نویسه، فقط حروف انگلیسی، عدد و خط زیر باشد" to "A username must be 5–32 characters: Latin letters, digits and underscores only",
        "شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)" to "Usernames allow only Latin letters, digits and _ (3–32 characters)",
        "شناسهٔ عمومی را وارد کنید" to "Enter a public username",
        "عبارت بازیابی نادرست است" to "The recovery phrase is wrong",
        "عبارت بازیابی وجود ندارد" to "There is no recovery phrase",
        "عبارت بازیابی پیدا نشد" to "Recovery phrase not found",
        "عبارت واردشده با عبارت شما یکی نیست" to "The phrase you entered does not match yours",
        "عضو جدیدی انتخاب نشد" to "No new member selected",
        "فایل برچسب نامعتبر است" to "Invalid sticker file",
        "فقط برای گروه و کانال" to "Groups and channels only",
        "فقط در گروه و کانال ممکن است" to "Only possible in groups and channels",
        "فقط سازنده می‌تواند تاریخچه را پاک کند" to "Only the creator can clear the history",
        "فقط سازنده می‌تواند عضو اضافه کند" to "Only the creator can add members",
        "فقط سازنده می‌تواند مدیر تعیین کند" to "Only the creator can appoint admins",
        "فقط سازنده می‌تواند ویرایش کند" to "Only the creator can edit this",
        "فقط سوپرادمین دسترسی دارد" to "Superadmin only",
        "فقط مدیران دسترسی دارند" to "Admins only",
        "فقط مدیران می‌توانند عضو حذف کنند" to "Only admins can remove members",
        "فقط مدیران می‌توانند عنوان بگذارند" to "Only admins can set titles",
        "قطعهٔ صدا بزرگ است" to "The audio chunk is too large",
        "لینک یا نام کاربری را وارد کنید" to "Enter a link or username",
        "متن پیام خالی است" to "The message is empty",
        "متن پیام طولانی است" to "The message is too long",
        "متن پیام نامعتبر است" to "Invalid message text",
        "مخاطب پیدا نشد" to "Contact not found",
        "مسیر مدیریتی یافت نشد" to "Admin route not found",
        "نام باید دست‌کم ۲ نویسه باشد" to "The name must be at least 2 characters",
        "نام بسته لازم است" to "The pack needs a name",
        "نام معتبر وارد کنید" to "Enter a valid name",
        "نام نامعتبر است" to "Invalid name",
        "نام نمایشی را وارد کنید" to "Enter a display name",
        "نام پوشه را وارد کنید" to "Enter a folder name",
        "نام کاربری باید ۳ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد" to "A username must be 3–32 Latin letters, digits or underscores",
        "نام کاربری را وارد کنید" to "Enter a username",
        "نام کاربری یا رمز عبور اشتباه است" to "Wrong username or password",
        "نام کاربری ۵ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد" to "A username must be 5–32 Latin letters, digits or underscores",
        "نام گروه را وارد کنید" to "Enter a group name",
        "نامعتبر" to "Invalid",
        "نشانی تصویر نامعتبر است" to "Invalid image address",
        "نقشهٔ ایموجی نامعتبر است" to "Invalid emoji map",
        "نمی‌توانید دسترسی خودتان را بردارید" to "You cannot revoke your own access",
        "نوع سیگنال نامعتبر" to "Invalid signal type",
        "هر بسته حداکثر ۱۲۰ برچسب دارد" to "A pack can hold at most 120 stickers",
        "هیچ تصویر معتبری در بسته نبود" to "The pack had no valid image",
        "پیام خودتان را نمی‌توانید گزارش کنید" to "You cannot report your own message",
        "پیام زمان‌بندی‌شده یافت نشد" to "Scheduled message not found",
        "پیام یا مقصد انتخاب نشد" to "No message or destination selected",
        "پیام یافت نشد" to "Message not found",
        "پیامی انتخاب نشد" to "No message selected",
        "کاربر عضو نیست" to "That user is not a member",
        "کاربر پیدا نشد" to "User not found",
        "کاربر یافت نشد" to "User not found",
        "کاربری با این نام پیدا نشد" to "No user with that name",
        "کانال عمومی حذف نمی‌شود" to "The public channel cannot be deleted",
        "کانال عمومی را نمی‌توان ترک کرد" to "You cannot leave the public channel",
        "کانال عمومی پاک نمی‌شود" to "The public channel cannot be cleared",
        "کانال عمومی یافت نشد" to "The public channel was not found",
        "کد نامعتبر یا منقضی شده است" to "The code is invalid or expired",
        "گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد" to "The new password must be at least 8 characters",
        "گذرواژهٔ فعلی درست نیست" to "The current password is wrong",
        "گفتگو یافت نشد" to "Chat not found",
        "گفتگوی عمومی حذف نمی‌شود" to "The public chat cannot be deleted",
        "گفتگوی مبدأ یافت نشد" to "The source chat was not found",
        "یافت نشد" to "Not found"
    )
}
