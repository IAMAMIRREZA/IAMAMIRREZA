/* زبان رابط: فرهنگ فارسی→انگلیسی + جاروی DOM. متن کاربر ترجمه نمی‌شود. */
(function (W, D) {
  'use strict'

  var KEY = 'uiLang'
  var LS = null
  try { LS = W.localStorage } catch (e) { LS = null }

  /* زبانِ سیستم، وقتی کاربر هنوز خودش چیزی انتخاب نکرده.
     `navigator.languages` ترتیبِ اولویتِ واقعیِ کاربر است و `language` تنها
     موردِ اول؛ هر دو دیده می‌شوند تا مرورگرهای قدیمی هم پوشش داده شوند.
     هر چیزی جز فارسی/دری انگلیسی حساب می‌شود، چون رابط فقط این دو را دارد. */
  function systemLang () {
    try {
      var nav = W.navigator || {}
      var t = String((nav.languages && nav.languages.length ? nav.languages[0] : (nav.language || ''))).toLowerCase()
      if (/^(fa|prs)\b/.test(t)) return 'fa'
      return 'en'
    } catch (e) {}
    return 'fa'
  }

  /* انتخابِ صریحِ کاربر بر زبانِ سیستم مقدم است. تفاوتِ «ذخیره‌نشده» و
     «فارسیِ انتخاب‌شده» مهم است: بی این تمایز، کسی که روی دستگاهِ انگلیسی
     عمداً فارسی را برگزیده با هر بار باز کردن انگلیسی می‌گرفت. */
  function lang () {
    try {
      var saved = LS && LS.getItem(KEY)
      if (saved === 'en' || saved === 'fa') return saved
    } catch (e) {}
    return systemLang()
  }

  /* فارسی → انگلیسی. کلید دقیقاً همان متنی است که در رابط دیده می‌شود. */
  var EN = {
    /* سربرگ و فهرست */
    'گفتگوها': 'Chats',
    'جستجو': 'Search',
    'جستجوی گفتگو…': 'Search chats…',
    'جستجوی مخاطب…': 'Search contacts…',
    'یک گفتگو را انتخاب کنید': 'Select a chat',
    'همه': 'All',
    'خوانده‌نشده': 'Unread',
    'خصوصی': 'Private',
    'گروه‌ها': 'Groups',
    'کانال‌ها': 'Channels',
    'بایگانی': 'Archive',
    'پیام جدید': 'New message',
    'گفتگو را شروع کنید': 'Start the conversation',
    'یادداشت‌های شخصی شما': 'Your personal notes',
    'در حال نوشتن': 'typing',
    'آنلاین': 'online',
    'پیش‌نویس: ': 'Draft: ',
    'شما: ': 'You: ',

    /* کادر نوشتن */
    'پیام': 'Message',
    'ارسال': 'Send',
    'پیوست': 'Attach',
    'پاسخ': 'Reply',
    'ویرایش': 'Edit',
    'ویرایش‌شده': 'edited',
    'کپی': 'Copy',
    'هدایت': 'Forward',
    'حذف': 'Delete',
    'سنجاق': 'Pin',
    'انتخاب': 'Select',
    'واکنش': 'React',
    'رونوشت شد': 'Copied',

    /* کانال و دیدگاه‌ها */
    'ارسال دیدگاه': 'Leave a comment',
    'دیدگاه': 'Comment',
    'دیدگاه‌ها': 'Comments',
    'بحث و گفتگو': 'Discussion',
    'گروه بحث و گفتگو': 'Discussion Group',
    'گروه بحث و گفتگو (Comments)': 'Discussion Group (Comments)',
    'این کانال هنوز گروه بحث ندارد': 'This channel does not have a discussion group yet',
    'اتصال گروه بحث و گفتگو': 'Link Discussion Group',
    'گروه بحث متصل': 'Discussion Group Linked',
    'پست‌های کانال در این گروه برای نظردهی قرار می‌گیرند': 'Channel posts will be sent to this group for comments',
    'افزودن امکان ارسال نظر زیر پست‌های کانال': 'Allow members to comment on channel posts',
    'ایجاد یک گروه بحث جدید برای این کانال': 'Create a new discussion group for this channel',
    '➕ ایجاد یک گروه بحث جدید برای این کانال': '➕ Create a new discussion group for this channel',
    'گروه بحث ساخته و به کانال متصل شد': 'Discussion group created and linked to channel',
    'در حال بارگذاری دیدگاه‌ها…': 'Loading comments…',
    'دیدگاه خود را بنویسید…': 'Write a comment…',
    'هنوز دیدگاهی ثبت نشده است. اولین نفری باشید که دیدگاه می‌گذارد!': 'No comments yet. Be the first to comment!',
    'اتصال برقرار نشد': 'Connection failed',
    'مهلت اتصال تمام شد': 'Connection timed out',
    'این کاربر شما را مسدود کرده است': 'This user has blocked you',
    'تلاش دوباره': 'Retry',
    'ارسال با افکت': 'Send with effect',
    'کوبش': 'Slam',
    'بلند': 'Loud',
    'آرام': 'Gentle',
    'جوهر نامرئی': 'Invisible Ink',
    'ارسال با پژواک': 'Send with Echo',
    'ارسال با نورافکن': 'Send with Spotlight',
    'ارسال با بادکنک': 'Send with Balloons',
    'ارسال با کاغذ رنگی': 'Send with Confetti',
    'ارسال با عشق': 'Send with Love',
    'ارسال با لیزر': 'Send with Lasers',
    'ارسال با آتش‌بازی': 'Send with Fireworks',
    'ارسال با جشن': 'Send with Celebration',

    /* منوی گفتگو */
    'سنجاق در فهرست': 'Pin to top',
    'برداشتن از سنجاق': 'Unpin',
    'بی‌صدا کردن': 'Mute',
    'باصدا کردن': 'Unmute',
    'خروج از بایگانی': 'Unarchive',
    'خوانده شد': 'Mark as read',
    'علامت خوانده‌نشده': 'Mark as unread',
    'علامت خوانده‌شده': 'Mark as read',
    'تماس صوتی': 'Voice call',
    'تماس تصویری': 'Video call',
    'مدیریت و دسترسی‌ها': 'Admins and permissions',
    'لینک دعوت': 'Invite link',
    'پاک‌کردن تاریخچه': 'Clear history',
    'مسدود کردن': 'Block',
    'رفع مسدودی': 'Unblock',
    'حذف گفتگو و مسدود کردن': 'Delete chat and block',
    'حذف گفتگو': 'Delete chat',
    'ترک گروه': 'Leave group',
    'ترک کانال': 'Leave channel',
    'حذف برای هر دو طرف': 'Delete for both',
    'حذف برای هر دو': 'Delete for both',
    'گزارش پیام': 'Report message',

    /* تنظیمات */
    'تنظیمات': 'Settings',
    'نام نمایشی': 'Display name',
    'شناسهٔ کاربری': 'Username',
    'درباره': 'About',
    'اعلان‌ها و صداها': 'Notifications and sounds',
    'حریم خصوصی و امنیت': 'Privacy and security',
    'داده و حافظه': 'Data and storage',
    'ظاهر و گفتگوها': 'Appearance and chats',
    'زبان و اعداد': 'Language and numbers',
    'پیام‌های ذخیره‌شده': 'Saved messages',
    'پیوستن با لینک دعوت': 'Join with invite link',
    'سرور و اتصال': 'Server and connection',
    'کلیدهای میانبر': 'Keyboard shortcuts',
    'معرفی ویژگی‌ها': 'Feature tour',
    'دربارهٔ برنامه': 'About this app',
    'خروج از حساب': 'Log out',
    'دستگاه‌ها': 'Devices',
    'نشست‌های فعال': 'Active sessions',
    'پایان نشست': 'End session',
    'پایان همهٔ نشست‌های دیگر': 'End all other sessions',
    'پوشه‌های گفتگو': 'Chat folders',
    'پوشهٔ جدید': 'New folder',
    'ویرایش پوشه': 'Edit folder',
    'نام پوشه': 'Folder name',
    'نشانهٔ پوشه': 'Folder icon',
    'گفتگوهای داخل پوشه': 'Chats in this folder',
    'ذخیره': 'Save',
    'انصراف': 'Cancel',
    'بستن': 'Close',
    'تأیید': 'Confirm',
    'باشه': 'OK',
    'حالت شب': 'Dark mode',
    'صدای اعلان': 'Notification sound',
    'اعلان روی دسکتاپ': 'Desktop notifications',
    'اعلان دسکتاپ': 'Desktop notifications',
    'نمایش متن پیام در اعلان': 'Show message text in notifications',
    'صدای ارسال پیام': 'Send sound',
    'اعلان‌ها': 'Notifications',
    'گفتگوهای بی‌صدا': 'Muted chats',
    'گفتگوی بی‌صدا ندارید': 'No muted chats',
    'روشن‌کردن': 'Unmute',
    'بارگذاری خودکار رسانه': 'Auto-download media',
    'پاک‌کردن حافظهٔ پنهان': 'Clear cache',
    'حجم دادهٔ محلی': 'Local data size',
    'ذخیرهٔ گفتگوها روی این دستگاه': 'Keep chats on this device',
    'پاک‌کردن گفتگوهای ذخیره‌شده': 'Delete saved chats',
    'گرفتن نسخهٔ پشتیبان': 'Download a backup',
    'تغییر گذرواژه': 'Change password',
    'دانلود': 'Download',
    'زبان': 'Language',
    'زبان رابط': 'Interface language',
    'نمایش اعداد': 'Number style',
    'اعداد فارسی (۱۲۳)': 'Persian digits (۱۲۳)',
    'اعداد انگلیسی (123)': 'Latin digits (123)',
    'خودکار (بر پایهٔ زبان)': 'Automatic (follow language)',
    /* برچسبِ گزینهٔ «خودکار» با نامِ زبانِ دستگاه ساخته می‌شود، پس همان تکهٔ
       ثابتش ترجمه می‌شود و جاروی درون‌رشته‌ای بقیه را می‌گیرد. */
    'خودکار (زبان دستگاه: ': 'Automatic (device language: ',
    'فارسی': 'Persian',
    /* ردیف‌های «سبک ایموجی» و «ست ایموجی» در tg10.js ساخته می‌شوند و
       جا افتاده بودند. */
    'سبک ایموجی': 'Emoji style',
    'ست ایموجی': 'Emoji set',
    'رنگی یکسان (فونت همراه برنامه)': 'Uniform colour (bundled font)',
    'پیش‌فرض سیستم': 'System default',
    'اپل (مثل تلگرام)': 'Apple (like Telegram)',
    'Noto — همراه برنامه، آفلاین': 'Noto — bundled, works offline',
    'ست اپل فعال شد': 'Apple set is on',
    'ست همراه برنامه فعال شد': 'Bundled set is on',
    'کاربران، مسدودسازی و گزارش‌ها': 'Users, blocking and reports',
    /* ردیف‌های tg13/tg14. زیرعنوانشان با درصد ساخته می‌شود
       («اکنون ۱۲۸٪»)، پس جاروی درون‌رشته‌ای تکهٔ ثابت را می‌گیرد.
       («بستهٔ ایموجی» پایین‌تر در بخشِ برچسب‌ها هست.) */
    'وارد کردن ست دلخواه، مثلاً ایموجی اپل': 'Import any set you like, e.g. Apple emoji',
    'اندازهٔ ایموجی': 'Emoji size',
    'اکنون ': 'now ',
    'انگلیسی': 'English',

    /* گروه و کانال */
    'گروه جدید': 'New group',
    'کانال جدید': 'New channel',
    'مخاطب جدید': 'New contact',
    'مخاطبین': 'Contacts',
    'اعضا': 'Members',
    'مشترک‌ها': 'Subscribers',
    'افزودن عضو': 'Add member',
    'نام گروه': 'Group name',
    'نام کانال': 'Channel name',
    'ساختن': 'Create',
    'عمومی': 'Public',
    'مالک': 'Owner',
    'مدیر': 'Admin',
    'کسی انتخاب نشده': 'No one selected',
    'چیزی پیدا نشد': 'Nothing found',
    'اطلاعات کاربر': 'User info',
    'اطلاعات گروه': 'Group info',
    'اطلاعات کانال': 'Channel info',
    'تغییر نام': 'Rename',
    'پیوستن به گروه یا کانال': 'Join a group or channel',
    'پیوستن': 'Join',
    'کاربران مسدودشده': 'Blocked users',
    'فهرست خالی است.': 'The list is empty.',

    /* رسانه و رأی‌گیری */
    'عکس': 'Photo',
    'ویدیو': 'Video',
    'فایل': 'File',
    'گیف': 'GIF',
    'برچسب': 'Sticker',
    'استیکر': 'Sticker',
    'پیام صوتی': 'Voice message',
    'پیام تصویری': 'Video message',
    'فایل صوتی': 'Audio file',
    'موسیقی': 'Music',
    'عکس یا ویدیو': 'Photo or video',
    'عکس با ویرایشگر': 'Photo with editor',
    'برچسب‌ها': 'Stickers',
    'ساخت و مدیریت برچسب': 'Create and manage stickers',
    'ذخیره در گیف‌ها': 'Save to my GIFs',
    'هنوز گیفی ذخیره نکرده‌اید.': 'No saved GIFs yet.',
    'با دکمهٔ «افزودن گیف» یک فایل GIF انتخاب کنید یا روی گیف‌های دریافتی گزینهٔ «ذخیره در گیف‌ها» را بزنید.': 'Use “Add a GIF” to pick a file, or tap “Save to my GIFs” on any GIF you receive.',
    'رأی‌گیری': 'Poll',
    'رأی‌گیری جدید': 'New poll',
    'سؤال': 'Question',
    'گزینه‌ها': 'Options',
    'افزودن گزینه': 'Add option',
    'ارسال زمان‌بندی‌شده': 'Scheduled message',
    'ارسال بی‌صدا': 'Send silently',

    /* --- پیوستن با لینک یا شناسه --- */
    'پیوستن با لینک یا شناسه': 'Join with a link or username',
    'شناسهٔ کاربر، شناسهٔ عمومی گروه/کانال، یا لینک دعوت را وارد کنید.': 'Enter a user’s username, a public group/channel username, or an invite link.',
    '@username یا لینک دعوت': '@username or invite link',
    'باز کردن': 'Open',

    /* --- کلیدهای میانبر (صفحهٔ تنظیمات و پنجرهٔ Ctrl+/) --- */
    'کلیدهای میانبر صفحه‌کلید': 'Keyboard shortcuts',
    'جستجوی سراسری': 'Global search',
    'جستجو در همین گفتگو': 'Search in this chat',
    'جست‌وجو در این گفتگو…': 'Search in this chat…',
    'ارسال پیام (قابل تغییر در بخش ظاهر)': 'Send the message (configurable under Appearance)',
    'خط جدید': 'New line',
    'ویرایش آخرین پیام خودتان': 'Edit your last message',
    'بستن پنجره یا لغو پاسخ': 'Close the dialog or cancel the reply',
    'رفتن به آخرین پیام': 'Jump to the last message',

    /* --- دربارهٔ برنامه و سرور --- */
    'نسخهٔ برنامه': 'App version',
    'نسخهٔ API': 'API version',
    'حالت اجرا': 'Runtime',
    'کاملاً محلی / آفلاین': 'Fully local / offline',
    'این پیام‌رسان بدون هیچ وابستگی بیرونی و تنها با Node.js اجرا می‌شود؛ همهٔ داده‌ها روی سرور خودتان می‌ماند.': 'This messenger runs on plain Node.js with no external dependency; all data stays on your own server.',
    'ذخیره و اتصال دوباره': 'Save and reconnect',
    'برای اتصال گوشی‌ها در شبکهٔ داخلی، آی‌پی محلی رایانهٔ سرور را با پورت وارد کنید.': 'To connect phones on the local network, enter the server machine’s local IP with its port.',
    'اتصال به سرور برقرار نشد — تلاش ادامه دارد': 'Could not reach the server — still trying',

    /* --- رسانه و فهرست‌های اطلاعات گفتگو --- */
    'رسانه و فایل': 'Media and files',
    'عکس و ویدیو': 'Photos and videos',
    'فایل‌ها': 'Files',
    'صداها': 'Audio',
    'پیوندها': 'Links',

    /* --- شمارهٔ تلفن و پیدا کردنِ مخاطبین --- */
    'شمارهٔ تلفن': 'Phone number',
    /* ۱۲٫۹۲ — این‌ها در فرهنگ نبودند و جاروی درون‌رشته‌ای نیمه‌کاره‌شان
       می‌کرد: «Phone number (اختیاری)» دقیقاً همان چیزی بود که کاربر در
       رابطِ انگلیسی دید. تطبیقِ کاملِ رشته بر جاروی جزئی مقدم است، پس
       نوشتنِ کلیدِ کاملِ هر عبارت مشکل را ریشه‌ای می‌بندد. */
    'شمارهٔ تلفن (اختیاری)': 'Phone number (optional)',
    'ثبت نشده': 'Not set',
    'دوستانتان می‌توانند با شماره پیدایتان کنند': 'Friends can find you by your number',
    'ثبت نشده — بهتر است ثبتش کنید تا دوستانتان پیدایتان کنند': 'Not set — add it so your friends can find you',
    'شماره‌ای ثبت نکرده‌اید. با ثبتِ شماره، کسانی که شما را در دفترچهٔ تلفن خود دارند می‌توانند پیدایتان کنند و بازیابیِ حساب هم آسان‌تر می‌شود. شماره هرگز به دیگران نشان داده نمی‌شود.': 'You have not added a phone number. With one, people who already have you in their address book can find you, and recovering your account gets easier. Your number is never shown to anyone.',
    'شماره‌ای ثبت نکرده‌اید — از تنظیمات می‌توانید شماره‌تان را اضافه کنید': 'You have not added a phone number — you can add one in Settings',
    'شمارهٔ تلفن‌تان را ثبت کنید': 'Add your phone number',
    'با ثبتِ شماره، کسانی که شما را در دفترچهٔ تلفن خود دارند می‌توانند پیدایتان کنند. شماره هرگز به دیگران نشان داده نمی‌شود و هیچ کد تأییدی هم فرستاده نمی‌شود.': 'With a number, people who already have you in their address book can find you. Your number is never shown to anyone and no verification code is sent.',
    'ثبت شماره': 'Add number',
    'افزودن شماره': 'Add a phone number',
    'ذخیرهٔ شماره': 'Save the number',
    'شماره ذخیره شد': 'Number saved',
    'شماره حذف شد': 'Number removed',
    'شمارهٔ تلفن نامعتبر است': 'Invalid phone number',
    'این شماره قبلاً ثبت شده است': 'That number is already registered',
    'شماره را وارد کنید': 'Enter a number',
    'پیدا شدن با شمارهٔ تلفن': 'Findable by phone number',
    'اگر خاموش باشد، شمارهٔ شما در جستجوی مخاطبین دیده نمی‌شود': 'When off, your number never appears in contact search',
    'هیچ کد تأییدی فرستاده نمی‌شود. شمارهٔ شما هرگز به دیگران نشان داده نمی‌شود؛ فقط کسانی که آن را در دفترچهٔ تلفن خود دارند می‌توانند شما را پیدا کنند.': 'No verification code is sent. Your number is never shown to anyone; only people who already have it in their address book can find you.',
    'پیدا کردن مخاطبین': 'Find contacts',
    'پیدا کردن مخاطبین با شمارهٔ تلفن': 'Find contacts by phone number',
    'شماره‌ها فقط به‌صورت رمزشده (هش) فرستاده می‌شوند و روی سرور ذخیره نمی‌شوند.': 'Numbers are sent only as hashes and are never stored on the server.',
    'شماره‌ها را با خط یا کاما جدا کنید': 'Separate numbers with a newline or comma',
    'شماره‌های بدون کد کشور با کشور زیر سنجیده می‌شوند:': 'Numbers without a country code are read as:',
    'از دفترچهٔ تلفن': 'From the address book',
    'هیچ شمارهٔ معتبری پیدا نشد': 'No valid number found',
    'در حال جستجو…': 'Searching…',
    'هیچ‌کس از این شماره‌ها در پیام‌رسان نیست': 'None of these numbers are on the messenger',
    'مخاطب پیدا شد': 'contacts found',
    'طول شماره برای ': 'For ',
    ' باید ': ' the number must be ',
    ' رقم باشد': ' digits long',
    'چیزی برای نمایش نیست': 'Nothing to show',
    'تغییر عکس': 'Change photo',
    'مشترک جدید': 'New subscriber',
    'عضو جدید': 'New member',
    'فهرست مشترک‌ها فقط برای مدیران دیده می‌شود': 'The subscriber list is visible to admins only',
    'ارسال عکس': 'Send photo',
    'ارسال ویدیو': 'Send video',
    'جستجوی ایموجی (انگلیسی یا فارسی)': 'Search emoji (English or Persian)',
    'پیامی برای واکنش نیست': 'No message to react to',
    'گروه را ترک کرد': 'left the group',
    'عضو شد': 'joined',

    /* --- عبارت‌های آمادهٔ کادرِ نوشتن --- */
    'سلام': 'Hi',
    'ممنونم': 'Thank you',
    'رو چشم': 'Will do',
    'در حال بررسی': 'Looking into it',
    'لطفاً صبر کنید': 'Please wait',
    'تماس می‌گیرم': 'I’ll call you',
    'بعداً پیام می‌دهم': 'I’ll message later',
    'موافقم': 'Agreed',
    'درست است': 'Correct',
    'خواهش می‌کنم': 'You’re welcome',

    /* --- برچسب‌ها --- */
    'ایموجی مرتبط با این برچسب': 'The emoji tied to this sticker',
    'بدون ایموجی': 'No emoji',
    'تبدیل تصویر ناموفق بود': 'Could not convert the image',

    /* --- خروجی گفتگو --- */
    'پیامی برای خروجی نیست': 'There is nothing to export',
    'خروجی گرفته شد': 'Exported',
    'خروجی نگرفت': 'Export failed',
    'کاربری با این شناسه پیدا نشد': 'No user with that username',
    'زمان‌بندی': 'Schedule',
    'متن پیام': 'Message text',
    'زمان‌بندی شد': 'Scheduled',
    'پیام‌های زمان‌بندی‌شده': 'Scheduled messages',
    'در حال آپلود…': 'Uploading…',
    'زیرنویس (اختیاری)': 'Caption (optional)',

    /* ویرایشگر ویدیو (vedit7.js) */
    'ویدیو با ویرایشگر': 'Video with editor',
    'ویرایش ویدیو': 'Edit video',
    'کیفیت': 'Quality',
    'کیفیت اصلی': 'Original quality',
    'تبدیل به گیف': 'Convert to GIF',
    'گیف بی‌صدا و حلقه‌ای فرستاده می‌شود، حداکثر ۱۵ ثانیه': 'GIFs are sent muted and looping, up to 15 seconds',
    '(تقریبی)': '(approx.)',
    'در حال پردازش…': 'Processing…',
    'پردازش ناموفق بود': 'Processing failed',
    'ویرایشگر ویدیو در این مرورگر پشتیبانی نمی‌شود': 'The video editor is not supported in this browser',
    'مرورگر شما ضبط ویدیو را پشتیبانی نمی‌کند': 'Your browser cannot record video',
    'ویدیو خوانده نشد': 'Could not read the video',
    'ابعاد ویدیو خوانده نشد': 'Could not read the video size',
    'ضبط شروع نشد': 'Recording did not start',
    'ضبط با خطا متوقف شد': 'Recording stopped with an error',
    'خروجی خالی شد': 'The output came out empty',
    'پخش برای پردازش ممکن نشد': 'Playback for processing was not possible',

    /* ورود */
    'ورود': 'Log in',
    'ثبت‌نام': 'Sign up',
    'نام کاربری': 'Username',
    'گذرواژه': 'Password',
    'پیام‌رسان': 'Messenger',

    /* معرفی */
    'رد کردن معرفی': 'Skip',
    'بعدی': 'Next',
    'شروع کنید': 'Get started',
    'ورود به برنامه': 'Enter the app',

    /* پیام‌های وضعیت */
    'انجام شد': 'Done',
    'ذخیره شد': 'Saved',
    'پاک شد': 'Cleared',
    'حذف شد': 'Deleted',
    'نشست بسته شد': 'Session ended',
    'اتصال برقرار نشد': 'Could not connect',
    'مهلت اتصال تمام شد': 'Connection timed out',
    'خطا': 'Error',
    'نتیجه‌ای نیست': 'No results',
    /* شمارندهٔ نتیجه‌ها با الحاق ساخته می‌شود (`۳ نتیجه`)، پس واحد با
       فاصلهٔ ابتدایی کلید می‌شود تا جاروی درون‌رشته‌ای بگیردش. */
    ' نتیجه': ' results',
    'واکنش: ': 'Reaction: ',
    'برای تماس، صفحه باید امن باشد (https یا localhost). این نشانی ': 'Calls need a secure page (https or localhost). This address is ',
    'http است، پس مرورگر اجازهٔ میکروفون نمی‌دهد.': 'plain http, so the browser will not grant microphone access.',
    'هنوز چیزی استفاده نکرده‌اید': 'Nothing used yet',
    'اخیر': 'Recent',
    'عبارت‌ها': 'Phrases',
    'لبخند‌ها': 'Smileys',
    'جانوران و طبیعت': 'Animals & nature',
    'خوراکی': 'Food & drink',
    'ورزش و سرگرمی': 'Activity',
    'سفر و مکان': 'Travel & places',
    'اشیا': 'Objects',
    'نمادها': 'Symbols',
    'پرچم‌ها': 'Flags',

    /* ═══════════════════════════════════════════════════════════════ */

    /* ── عمومی و پرتکرار ── */
    'کاربر': 'User',
    'کاربران': 'Users',
    'گفتگو': 'Chat',
    'گروه': 'Group',
    'کانال': 'Channel',
    'عضو': 'member',
    'مشترک': 'subscriber',
    'پیام‌ها': 'Messages',
    'رسانه': 'Media',
    'نام': 'Name',
    'اطلاعات': 'Info',
    'مدیریت': 'Manage',
    'دسترسی': 'Permissions',
    'سوپرادمین': 'Superadmin',
    'پروفایل': 'Profile',
    'امنیت': 'Security',
    'حافظه': 'Storage',
    'حریم خصوصی': 'Privacy',
    'پشتیبان‌گیری': 'Backup',
    'نگهداری': 'Maintenance',
    'آمار': 'Statistics',
    'ابزارها': 'Tools',
    'گزارش‌ها': 'Reports',
    'مدیران': 'Admins',
    'نمایش': 'Show',
    'بازخوانی': 'Refresh',
    'بازگشت': 'Back',
    'برگشت': 'Undo',
    'بازنشانی': 'Reset',
    'افزودن': 'Add',
    'اضافه شد': 'Added',
    'بله': 'Yes',
    'خیر': 'No',
    'لغو': 'Cancel',
    'لغو شد': 'Cancelled',
    'برو': 'Go',
    'بساز': 'Create',
    'رونوشت': 'Copy',
    'کپی کردن': 'Copy',
    'کپی شد': 'Copied',
    'کپی نشد': 'Could not copy',
    'کپی متن': 'Copy text',
    'کپی لینک': 'Copy link',
    'خروج': 'Log out',
    'پاک‌کردن': 'Clear',
    'حذف کن': 'Delete',
    'هرگز': 'Never',
    'خاموش': 'Off',
    'اکنون': 'now',
    'همین حالا': 'just now',
    'دقیقه پیش': 'minutes ago',
    'ساعت پیش': 'hours ago',
    'روز پیش': 'days ago',
    'بیشتر': 'More',
    'پیش‌فرض': 'Default',
    'عادی': 'Normal',
    'تعیین نشده': 'Not set',
    'تنظیم نشده': 'Not set',
    'تنظیم شد': 'Saved',
    'انتخاب شد': 'selected',
    'انتخاب شده': 'selected',
    'بسته شد': 'Closed',
    'در حال بارگذاری…': 'Loading…',
    'در حال بررسی…': 'Checking…',
    'در حال دریافت…': 'Loading…',
    'در حال ارسال…': 'Sending…',
    'در حال ارسال': 'Sending',
    'بارگذاری ناموفق بود': 'Loading failed',
    'بارگذاری ناموفق بود.': 'Loading failed.',
    'بارگیری ناموفق بود': 'Download failed',
    /* «دانلود عکس / دانلود ویدیو / دانلود گیف» با الحاق ساخته می‌شوند
       (tg19.js:kindLabel)، پس همین پیشوند ترجمه می‌شود و جاروی
       درون‌رشته‌ای نامِ نوع را جدا می‌گیرد. */
    'دانلود عکس': 'Download photo',
    'دانلود ویدیو': 'Download video',
    'دانلود گیف': 'Download GIF',
    'دانلود پیام ویدیویی': 'Download video message',
    'دانلود فایل': 'Download file',
    'دانلود ناموفق بود': 'Download failed',
    'دانلود انجام نشد': 'Download failed',
    'آپلود ناموفق بود': 'Upload failed',
    'آپلود لغو شد': 'Upload cancelled',
    'ارسال ناموفق بود': 'Could not send',
    'ارسال لغو شد': 'Sending cancelled',
    'ارسال شد': 'Sent',
    'انجام نشد': 'Failed',
    'دریافت نشد': 'Could not load',
    'باز نشد': 'Could not open',
    'ذخیره نشد': 'Not saved',
    'خطا در بارگذاری': 'Failed to load',
    'در دسترس نیست': 'Not available',
    'api آماده نیست': 'API is not ready',
    'ارتباط با سرور قطع شد': 'Lost connection to the server',
    'کاربر پیدا نشد': 'User not found',
    'کاربری یافت نشد': 'No user found',
    'گفتگویی پیدا نشد': 'No chat found',
    'گفتگویی یافت نشد': 'No chat found',
    'موردی وجود ندارد.': 'Nothing here.',
    'اول یک گفتگو باز کنید': 'Open a chat first',
    'ابتدا یک گفتگو باز کنید': 'Open a chat first',
    'ابتدا یک گفتگو را باز کنید': 'Open a chat first',
    'این گفتگو پیامی ندارد': 'This chat has no messages',

    /* ── ورود، ثبت‌نام، بازیابی ── */
    'ورود به حساب': 'Log in',
    'ساخت حساب': 'Create account',
    'رمز عبور': 'Password',
    'رمز عبور را وارد کنید': 'Enter your password',
    'رمز عبور نادرست است.': 'Wrong password.',
    'نام کاربری را وارد کنید': 'Enter a username',
    'نام کاربری فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)': 'Username: letters, digits and _ only (3–32 characters)',
    'رمز عبور دست‌کم ۴ نویسه باشد': 'Password must be at least 4 characters',
    'پاسخ سرور ناقص بود': 'The server reply was incomplete',
    'پاسخ سرور:': 'Server reply:',
    'بدون پاسخ': 'No reply',
    'آدرس سرور نادرست است': 'The server address is not valid',
    'سرور پاسخ نداد — اینترنت یا آدرس سرور را بررسی کنید': 'The server did not answer — check your connection or the server address',
    'اتصال به سرور برقرار نشد': 'Could not reach the server',
    'خوش آمدید…': 'Welcome…',
    'بدون شماره، بدون ایمیل — فقط یک نام کاربری': 'No phone, no email — just a username',
    'نام نمایشی (مثلاً امیررضا)': 'Display name (e.g. Amirreza)',
    'آدرس سرور': 'Server address',
    'تغییر آدرس سرور': 'Change server address',
    'اگر روی شبکهٔ محلی هستید آدرس سرور خانگی را وارد کنید؛ برای نسخهٔ اینترنتی خالی بگذارید': 'On a local network, enter your home server address; leave empty for the internet version',
    'رمز عبور را فراموش کرده‌اید؟': 'Forgot your password?',
    'بازیابی حساب': 'Recover account',
    'بازیابی حساب با ۱۲ کلمه': 'Recover with your 12 words',
    'بازیابی و ورود': 'Recover and log in',
    'بازیابی': 'Recover',
    'بازیابی در دسترس نیست': 'Recovery is not available',
    'بازیابی انجام نشد': 'Recovery failed',
    'بازیابی ناموفق بود': 'Recovery failed',
    'بازیابی ناموفق بود؛ عبارت یا نام کاربری اشتباه است.': 'Recovery failed — the phrase or username is wrong.',
    'بازگشت به ورود': 'Back to login',
    'نام کاربری و ۱۲ کلمهٔ پشتیبان را وارد کنید تا رمز تازه بسازیم': 'Enter your username and your 12 backup words to set a new password',
    '۱۲ کلمه، با فاصله از هم': '12 words, separated by spaces',
    '۱۲ کلمه را با فاصله وارد کنید': 'Enter the 12 words separated by spaces',
    'کلمه‌ها را با فاصله وارد کنید': 'Enter the words separated by spaces',
    'باید دقیقاً ۱۲ کلمه باشد': 'It must be exactly 12 words',
    'نام کاربری و هر ۱۲ کلمه لازم است': 'The username and all 12 words are required',
    'رمز تازه': 'New password',
    'رمز تازه را وارد کنید': 'Enter the new password',
    'رمز تازه حداقل ۴ کاراکتر باشد': 'The new password must be at least 4 characters',
    'رمز تازه حداقل ۸ کاراکتر باشد.': 'The new password must be at least 8 characters.',
    'حداقل ۸ کاراکتر': 'At least 8 characters',
    'مثلاً ali': 'e.g. ali',
    'عبارت ۱۲ کلمه‌ای': 'Your 12-word phrase',
    'اگر عبارت ۱۲ کلمه‌ای خود را دارید، می‌توانید رمز تازه‌ای تعیین کنید.': 'If you have your 12-word phrase, you can set a new password.',
    'حساب بازیابی شد؛ عبارت تازه را ذخیره کنید': 'Account recovered — save the new phrase',
    'نشست شما منقضی شد — دوباره وارد شوید': 'Your session expired — please log in again',
    'از حساب خارج می‌شوید؟': 'Log out of your account?',

    /* ── عبارت بازیابی و امنیت ── */
    'عبارت بازیابی': 'Recovery phrase',
    'عبارت بازیابی حساب': 'Account recovery phrase',
    'عبارت بازیابی شما فعال و تأییدشده است.': 'Your recovery phrase is active and confirmed.',
    'عبارت بازیابی هنوز تأیید نشده است. اگر آن را ندارید، عبارت تازه بسازید.': 'Your recovery phrase is not confirmed yet. If you do not have it, create a new one.',
    'با ساخت عبارت تازه، عبارت قبلی از کار می‌افتد.': 'Creating a new phrase invalidates the old one.',
    'ساخت عبارت تازه': 'Create a new phrase',
    'تأیید عبارت بازیابی': 'Confirm recovery phrase',
    'عبارت بازیابی تأیید شد': 'Recovery phrase confirmed',
    'عبارت کپی شد': 'Phrase copied',
    'عبارت رونوشت شد': 'Phrase copied',
    'ثبت تأیید ناموفق بود.': 'Could not save the confirmation.',
    'این ۱۲ کلمه تنها راه بازگرداندن حساب شماست اگر رمز را فراموش کنید.': 'These 12 words are the only way to get your account back if you forget your password.',
    'آن را روی کاغذ بنویسید و جای امن نگه دارید. هیچ‌کس دیگری نباید آن را ببیند.': 'Write them on paper and keep them somewhere safe. No one else should see them.',
    'این ۱۲ کلمه تنها راه بازگرداندن حساب شماست اگر رمز عبور را فراموش کنید. آن را روی کاغذ بنویسید و در جای امن نگه دارید. ما نسخهٔ اصلی آن را نگه نمی‌داریم و قابل بازیابی مجدد نیست.': 'These 12 words are the only way to get your account back if you forget your password. Write them on paper and keep them safe. We do not keep a copy and it cannot be recovered.',
    'دانلود فایل پشتیبان': 'Download backup file',
    'یادداشت کردم، ادامه': 'I wrote it down, continue',
    'نوشتم، ادامه': 'I wrote it down, continue',
    'فعلاً رد شود — بعداً از مرکز امنیت انجام می‌دهم': 'Skip for now — I will do it from Security later',
    'فعلاً رد شود': 'Skip for now',
    'برای اطمینان از اینکه عبارت را یادداشت کرده‌اید، کلمات زیر را وارد کنید.': 'To make sure you saved the phrase, type the words below.',
    'برای اطمینان از اینکه عبارت را یادداشت کرده‌اید، کلمه‌های زیر را وارد کنید.': 'To make sure you saved the phrase, type the words below.',
    'کلمهٔ شمارهٔ': 'Word number',
    'کلمهٔ': 'Word',
    'بازگشت به کلمات': 'Back to the words',
    'تأیید و پایان': 'Confirm and finish',
    'کلمات واردشده درست نیست؛ دوباره تلاش کنید': 'Those words are not right — try again',
    'کلمه‌ها درست نیستند؛ دوباره بررسی کنید.': 'Those words are not right — please check again.',
    'حساب شما ایمن شد': 'Your account is secured',
    'حساب خود را ایمن کنید': 'Secure your account',
    'برای اینکه در صورت فراموشی رمز عبور دسترسی خود را از دست ندهید، یک عبارت بازیابی ۱۲ کلمه‌ای بسازید و ذخیره کنید.': 'Create and save a 12-word recovery phrase so you never lose access if you forget your password.',
    'برو به امنیت': 'Go to Security',
    'عبارت بازیابی در مرکز امنیت منتظر شماست': 'Your recovery phrase is waiting in Security',
    'امنیت و ورود': 'Security and login',
    'رمز دومرحله‌ای': 'Two-step password',
    'رمز عبور فعلی': 'Current password',
    'رمز عبور تازه': 'New password',
    'رمز دوم (خالی = غیرفعال)': 'Second password (empty = off)',
    'یادآور (اختیاری)': 'Hint (optional)',
    'فعال است؛ هنگام ورود پس از رمز عبور پرسیده می‌شود.': 'On — it is asked after your password when logging in.',
    'غیرفعال است. با فعال کردن آن، ورود به حساب دو لایه می‌شود.': 'Off. Turning it on adds a second layer to your login.',
    'تغییر یا غیرفعال کردن': 'Change or turn off',
    'فعال کردن': 'Turn on',
    'رمز عبور نادرست است یا رمز دوم کوتاه است.': 'Wrong password, or the second password is too short.',
    'گذرواژهٔ فعلی': 'Current password',
    'گذرواژهٔ تازه': 'New password',
    'دست‌کم ۸ نویسه': 'At least 8 characters',
    'تکرار گذرواژهٔ تازه': 'Repeat the new password',
    'تکرار گذرواژه یکسان نیست': 'The passwords do not match',
    'گذرواژهٔ تازه باید دست‌کم ۸ نویسه باشد': 'The new password must be at least 8 characters',
    'گذرواژه عوض شد': 'Password changed',
    'گذرواژه با الگوریتم scrypt و نمک یکتا ذخیره می‌شود و هرگز به صورت متن ساده نگه‌داری نمی‌شود.': 'Passwords are stored with scrypt and a unique salt, never as plain text.',
    'رمز ورود حساب شما': 'Your account password',
    'دستگاه‌های فعال': 'Active devices',
    'خروج از دستگاه‌های دیگر': 'Log out other devices',
    'خروج از همهٔ دستگاه‌های دیگر': 'Log out of all other devices',
    'دستگاه‌های دیگر خارج شدند': 'Other devices were logged out',
    'خروج از این دستگاه': 'Log out this device',
    'خروج از همه‌جا': 'Log out everywhere',
    'تاریخچهٔ ورود': 'Login history',
    'دستگاه ناشناس': 'Unknown device',
    'دستگاهی ثبت نشده است.': 'No device recorded.',
    'نشست دیگری ثبت نشده است.': 'No other session recorded.',
    'همهٔ نشست‌های دیگر بسته شد': 'All other sessions ended',
    'دستگاه': 'Device',
    '(این دستگاه)': '(this device)',
    '— همین دستگاه': '— this device',
    'شناسهٔ این دستگاه': 'This device ID',
    'وضعیت اتصال': 'Connection status',
    'برخط': 'Online',
    'برون‌خط': 'Offline',

    /* ── تماس ── */
    'دوربین': 'Camera',
    'پذیرفتن': 'Accept',
    'پایان تماس': 'End call',
    'بی‌صدا کردن میکروفون': 'Mute microphone',
    'بازکردن میکروفون': 'Unmute microphone',
    'این تماس فقط صوتی است': 'This is a voice-only call',
    'سرور از تماس پشتیبانی نمی‌کند — نسخهٔ سرور را به‌روز کنید': 'This server does not support calls — update the server',
    'در حال گفتگو': 'In call',
    'در حال اتصال...': 'Connecting…',
    'در حال تماس...': 'Calling…',
    'تماس قطع شد': 'Call dropped',
    'تماس پایان یافت': 'Call ended',
    'تماس رد شد': 'Call declined',
    'تماس تصویری ورودی': 'Incoming video call',
    'تماس صوتی ورودی': 'Incoming voice call',
    'مخاطب در تماس دیگری است': 'They are on another call',
    'دسترسی به میکروفون/دوربین ممکن نشد': 'Could not access the microphone or camera',
    'دسترسی به میکروفون ممکن نیست': 'Could not access the microphone',
    'یک تماس در جریان است': 'A call is already in progress',
    'راه‌اندازی صدای تماس ممکن نشد': 'Could not start call audio',
    'طرف مقابل تصویر ندارد — تماس صوتی برقرار شد': 'They cannot do video — connected as a voice call',

    /* ── ویرایشگر عکس ── */
    'ویرایش تصویر': 'Edit photo',
    'خواندن تصویر ناموفق بود': 'Could not read the image',
    'ساخت تصویر ناموفق بود': 'Could not build the image',
    'چیزی برای برگشت نیست': 'Nothing to undo',
    'فیلترها': 'Filters',
    'تنظیم دقیق': 'Adjust',
    'برش و چرخش': 'Crop and rotate',
    'قلم': 'Draw',
    'متن': 'Text',
    'اصلی': 'Original',
    'شفاف': 'Clear',
    'گرم': 'Warm',
    'سرد': 'Cool',
    'سیاه‌وسفید': 'Mono',
    'فیلم': 'Film',
    'زنده': 'Vivid',
    'ملایم': 'Soft',
    'شب': 'Night',
    'دراماتیک': 'Dramatic',
    'روشنایی': 'Brightness',
    'کنتراست': 'Contrast',
    'اشباع رنگ': 'Saturation',
    'دمای رنگ': 'Warmth',
    'محوشدگی': 'Fade',
    'سایهٔ گوشه': 'Vignette',
    'وضوح': 'Sharpen',
    'تاری': 'Blur',
    'آزاد': 'Free',
    'چرخش چپ': 'Rotate left',
    'چرخش راست': 'Rotate right',
    'آینهٔ افقی': 'Flip horizontal',
    'آینهٔ عمودی': 'Flip vertical',
    'ماژیک': 'Marker',
    'نئون': 'Neon',
    'ساده': 'Plain',
    'حاشیه‌دار': 'Outlined',
    'زمینه‌دار': 'Filled',
    'افزودن متن': 'Add text',
    'متن را بنویسید و بیفزایید…': 'Type your text and add it…',
    'متن خالی است': 'The text is empty',
    'زیرنویس بنویسید…': 'Write a caption…',
    'یک برچسب را برای افزودن روی تصویر انتخاب کنید. با کشیدن جابه‌جا و با لغزنده بزرگ/کوچک می‌شود.': 'Pick a sticker to place on the photo. Drag to move it, use the slider to resize.',
    'برچسبی موجود نیست. از بخش «برچسب‌ها» یک بسته بسازید یا نصب کنید.': 'No stickers yet. Create or install a pack from Stickers.',
    'برای تغییر اندازه بکشید (دوبار کلیک = بازنشانی)': 'Drag to resize (double-click to reset)',

    /* ── پیام: منو و کنش‌ها ── */
    'دیدن عکس': 'View photo',
    'پخش ویدیو': 'Play video',
    'پخش در همین صفحه': 'Play here',
    'باز کردن در مرورگر': 'Open in browser',
    'باز کردن رسانه': 'Open media',
    'نمایش در گفتگو': 'Show in chat',
    'ذخیرهٔ عکس': 'Save photo',
    'ذخیرهٔ ویدیو': 'Save video',
    'ذخیرهٔ صدا': 'Save audio',
    'ذخیرهٔ فایل': 'Save file',
    'افزودن زیرنویس': 'Add caption',
    'ویرایش زیرنویس': 'Edit caption',
    'ویرایش پیام': 'Edit message',
    'حذف برای من': 'Delete for me',
    'حذف فقط برای من': 'Delete for me only',
    'حذف برای همه': 'Delete for everyone',
    'پیام حذف شود؟': 'Delete this message?',
    'پیام حذف شد': 'Message deleted',
    'فقط پیام‌های خودتان قابل حذف است': 'You can only delete your own messages',
    'هدایت (فوروارد)': 'Forward',
    'هدایت به…': 'Forward to…',
    'هدایت شد': 'Forwarded',
    'هدایت‌شده از': 'Forwarded from',
    'سنجاق کردن': 'Pin',
    'برداشتن سنجاق': 'Unpin',
    'سنجاق شد': 'Pinned',
    'از سنجاق برداشته شد': 'Unpinned',
    'پیام سنجاق‌شده': 'Pinned message',
    'کپی پیوند پیام': 'Copy message link',
    'پیوند پیام کپی شد': 'Message link copied',
    'ذخیره به پیام‌های من': 'Save to my messages',
    'در پیام‌های من ذخیره شد': 'Saved to your messages',
    'زمان دقیق': 'Exact time',
    'نمایش بیشتر': 'Show more',
    'نمایش کمتر': 'Show less',
    'نقل‌قول': 'Quote',
    'نقل‌قول اضافه شد': 'Quote added',
    'کد کپی شد': 'Code copied',
    'پاسخ سریع': 'Quick reaction',
    'واکنش دلخواه': 'Custom reaction',
    'پسندیدم': 'Like',
    'دوست داشتم': 'Love',
    'عالی': 'Great',
    'خنده': 'Haha',
    'شگفتی': 'Wow',
    'غم': 'Sad',
    'مهم': 'Important',
    'مخالفم': 'Dislike',
    'ضخیم': 'Bold',
    'کج': 'Italic',
    'خط‌خورده': 'Strikethrough',
    'کد': 'Code',
    'مخفی': 'Spoiler',
    /* کلیدِ اسپویلرِ رسانه — پنجرهٔ زیرنویس و هر دو ویرایشگر */
    'ارسال به‌صورت مخفی': 'Send as spoiler',
    'برای نمایش بزنید': 'Tap to reveal',
    'متن ضخیم': 'Bold text',
    'متن کج': 'Italic text',
    'آخرین پیام': 'Last message',
    'پیام #': 'Message #',
    'برای رفتن به پیام بزنید': 'Tap to jump to the message',
    'پرش به تاریخ': 'Jump to date',
    'تاریخ را انتخاب کنید': 'Pick a date',
    'پیامی برای آن تاریخ در صفحه نیست؛ ابتدا پیام‌های قدیمی را بار کنید': 'No message from that date is loaded — load older messages first',
    'دیده‌شده توسط': 'Seen by',
    'خوانده‌شده توسط': 'Read by',
    'عضو خوانده‌اند': 'members have read it',
    'عضو دیده‌اند': 'members have seen it',
    'هنوز کسی این پیام را نخوانده است': 'No one has read this yet',
    'هنوز کسی ندیده': 'No one has seen it yet',
    'هنوز خوانده نشده': 'Not read yet',
    'هنوز خوانده نشده است': 'Not read yet',
    'فعلاً کسی این پیام را ندیده است': 'No one has seen this yet',
    'دیده در': 'Seen at',
    'دیده‌شده ·': 'Seen ·',
    '· ویرایش': '· edited',
    'دریافت نشد — آفلاین هستید': 'Could not load — you are offline',

    /* ── رأی‌گیری ── */
    'رأی‌گیری ناشناس': 'Anonymous poll',
    'رأی‌گیری آشکار': 'Public poll',
    'ناشناس': 'Anonymous',
    'آزمون': 'Quiz',
    'چندگزینه‌ای': 'Multiple choice',
    'چند پاسخی': 'Multiple answers',
    'حالت آزمون': 'Quiz mode',
    'ثبت رأی': 'Vote',
    'رأی': 'vote',
    'هنوز رأیی ثبت نشده': 'No votes yet',
    'بستن رأی‌گیری': 'Close poll',
    'رأی‌دهندگان:': 'Voters:',
    'نام رأی‌دهندگان نمایش داده نمی‌شود': 'Voter names are hidden',
    'هر نفر می‌تواند چند گزینه را انتخاب کند': 'Each person can pick several options',
    'یک پاسخ درست مشخص کنید': 'Mark one correct answer',
    'پاسخ درست': 'Correct answer',
    'پاسخ درست را مشخص کنید': 'Mark the correct answer',
    'توضیح پاسخ (اختیاری)': 'Answer explanation (optional)',
    'پس از پاسخ دادن نمایش داده می‌شود': 'Shown after answering',
    'گزینه': 'Option',
    'گزینه ۱': 'Option 1',
    'گزینه ۲': 'Option 2',
    'حذف گزینه': 'Remove option',
    'جابه‌جایی': 'Reorder',
    'حداکثر': 'Max',
    'سؤال را بنویسید': 'Write the question',
    'سؤال رأی‌گیری را بنویسید…': 'Write the poll question…',
    'سؤال رأی‌گیری…': 'Poll question…',
    'سؤال و گزینه‌ها را وارد کنید': 'Fill in the question and options',
    'گزینه‌ها نباید تکراری باشند': 'Options must not repeat',
    'دست‌کم دو گزینه لازم است': 'At least two options are required',
    'پیش‌نمایش': 'Preview',
    'ارسال رأی‌گیری': 'Send poll',

    /* ── گروه، کانال، اعضا ── */
    'دربارهٔ گفتگو': 'About this chat',
    'نام کاربری عمومی (بدون @)': 'Public username (without @)',
    'دسترسی اعضا': 'Member permissions',
    'ارسال پیام': 'Send messages',
    'ارسال رسانه و فایل': 'Send media and files',
    'تغییر اطلاعات گفتگو': 'Change chat info',
    'سنجاق کردن پیام': 'Pin messages',
    'حالت آهسته (Slow mode)': 'Slow mode',
    '۱۰ ثانیه': '10 seconds',
    '۳۰ ثانیه': '30 seconds',
    '۱ دقیقه': '1 minute',
    '۵ دقیقه': '5 minutes',
    '۱۵ دقیقه': '15 minutes',
    '۱ ساعت': '1 hour',
    'ذخیرهٔ تنظیمات': 'Save settings',
    'اعضا و مدیران': 'Members and admins',
    'ارتقا به مدیر': 'Promote to admin',
    'سلب مدیریت': 'Remove admin',
    'حذف از گفتگو': 'Remove from chat',
    'اخراج و مسدود': 'Ban',
    'اخراج‌شده‌ها': 'Banned',
    'مسدود': 'Blocked',
    'مسدودشده‌ها': 'Blocked users',
    'مشترک انتخاب شد': 'subscriber selected',
    'نفر انتخاب شد': 'people selected',
    'مخاطبی برای افزودن ندارید': 'You have no contacts to add',
    'ابتدا از بخش مخاطبین کسی را اضافه کنید': 'Add someone from Contacts first',
    'کاربر دیگری برای افزودن نیست': 'No one else to add',
    'در کانال فقط شما می‌توانید پیام بفرستید؛ بقیه فقط می‌خوانند.': 'In a channel only you can post; everyone else just reads.',
    'هرکسی با این شناسه کانال را پیدا می‌کند.': 'Anyone can find the channel with this username.',
    'هرکسی با این شناسه گروه را پیدا می‌کند.': 'Anyone can find the group with this username.',
    'کانال خصوصی فقط با لینک دعوت باز می‌شود.': 'A private channel can only be joined with an invite link.',
    'گروه خصوصی فقط با لینک دعوت باز می‌شود.': 'A private group can only be joined with an invite link.',
    'پیوستن با لینک یا نام کاربری': 'Join with a link or username',
    'لینک دعوت یا نام کاربری عمومی (مثل ‎@news) را وارد کنید.': 'Enter an invite link or a public username (like @news).',
    'لینک دعوت یا ‎@username': 'Invite link or @username',
    'عضو شدید': 'You joined',
    'ساخت لینک تازه (ابطال قبلی)': 'Create a new link (revokes the old one)',
    'لینک تازه ساخته شد': 'A new link was created',
    'هنوز مخاطبی ندارید — با شروع یک گفتگوی خصوصی، آن فرد به‌طور خودکار به مخاطبین اضافه می‌شود.': 'No contacts yet — starting a private chat adds that person automatically.',
    'کپی نام کاربری': 'Copy username',
    'نام کاربری کپی شد': 'Username copied',

    /* ── نامِ دلخواهِ مخاطب (۱۲٫۹۳) ──
       ردیفِ «نام دلخواه برای این مخاطب» در برگهٔ اطلاعاتِ کاربر فارسی
       می‌ماند، چون هیچ‌یک از این رشته‌ها کلید نداشت. متنِ راهنمای مودال با
       الحاقِ نامِ اصلی ساخته می‌شود، پس دو تکه‌اش جدا کلید می‌گیرند و
       چیدمانِ انگلیسی هم رعایت می‌شود (نام در پایانِ جمله می‌آید). */
    'نام دلخواه برای این مخاطب': 'Custom name for this contact',
    'نام دلخواه برای مخاطب': 'Custom name for contact',
    'تغییر نام مخاطب': 'Edit contact name',
    'ویرایش نام مخاطب': 'Edit contact name',
    'فقط شما این نام را می‌بینید': 'Only you can see this name',
    'نام اصلی: ': 'Real name: ',
    'نام مخاطب': 'Contact name',
    'نام مخاطب ذخیره شد': 'Contact name saved',
    'نام اصلی برگشت': 'Back to the real name',
    'این نام را فقط شما می‌بینید. برای بازگشت به نام اصلی («': 'Only you can see this name. Leave the box empty to go back to the real name («',
    '») کادر را خالی بگذارید.': '»).',
    /* ── مسدودسازی از برگهٔ اطلاعات (۱۲٫۹۳) ── */
    'مسدود کردن کاربر': 'Block user',
    'دیگر نمی‌تواند به شما پیام بدهد': 'They can no longer message you',

    /* ── قفلِ برنامه (۱۲٫۹۳) ──
       ترتیبِ کلیدها اهمیتی ندارد چون `tr()` خودش بلندترین را اول می‌آزماید،
       ولی نکتهٔ ظریف این است: «قفل برنامه» تکه‌ای از «قفل برنامه روشن است»
       هم هست، پس رشته‌های بلندتر باید کلیدِ جدا داشته باشند تا جمله نصفه
       ترجمه نشود. */
    'قفل برنامه روشن است': 'App lock is on',
    'قفل برنامه خاموش است': 'App lock is off',
    'قفل برنامه روشن شد': 'App lock turned on',
    'قفل برنامه خاموش شد': 'App lock turned off',
    'قفل برنامه': 'App lock',
    'پوشاندنِ رابط با رمز یا بیومتریک': 'Cover the app with a passcode or biometrics',
    'روشن — اثر انگشت یا چهره': 'On — fingerprint or face',
    'روشن — رمز قفل': 'On — passcode',
    'برای ادامه رمز قفل را وارد کنید': 'Enter your passcode to continue',
    'رمز قفل نادرست است': 'Wrong passcode',
    'با رمز قفل وارد شوید': 'Use your passcode',
    'باز کردن با اثر انگشت یا چهره': 'Unlock with fingerprint or face',
    'با یک رمز، اثر انگشت یا تشخیص چهره جلوی چشمِ کنجکاو را بگیرید':
      'Keep prying eyes out with a passcode, fingerprint or face recognition',
    'باز کردن با اثر انگشت، چهره یا رمز قفل': 'Unlock with fingerprint, face or passcode',
    'باز کردن با رمز قفل': 'Unlock with the passcode',
    'تا وقتی قفل خاموش است، هیچ‌کدام از گزینه‌های زیر اثری ندارند.':
      'While the lock is off, none of the options below have any effect.',
    'راه‌های باز کردن': 'Ways to unlock',
    'تغییر رمز قفل': 'Change passcode',
    'رمز تازهٔ قفل': 'New passcode',
    'رمز قفل برنامه': 'App lock passcode',
    'رمز قفل عوض شد': 'Passcode changed',
    'اثر انگشت و تشخیص چهره': 'Fingerprint and face recognition',
    'باز کردن با اثر انگشت، Touch ID یا Face ID': 'Unlock with fingerprint, Touch ID or Face ID',
    'این دستگاه یا این نشانی حس‌گرِ بیومتریک ندارد':
      'This device or address has no biometric sensor',
    'این دستگاه حس‌گرِ بیومتریک ندارد': 'This device has no biometric sensor',
    'بیومتریک روی این دستگاه ثبت نشده است': 'No biometrics enrolled on this device',
    'بیومتریک فعال شد': 'Biometrics enabled',
    'بیومتریک برداشته شد': 'Biometrics removed',
    'ثبت بیومتریک انجام نشد': 'Could not enrol biometrics',
    'بیومتریک ثبت نشده است': 'Biometrics not enrolled',
    'زمانِ قفل شدن': 'When to lock',
    'قفل خودکار': 'Auto-lock',
    'همین حالا قفل کن': 'Lock now',
    'بی‌درنگ': 'Immediately',
    'پس از ۱ دقیقه': 'After 1 minute',
    'پس از ۵ دقیقه': 'After 5 minutes',
    'پس از ۳۰ دقیقه': 'After 30 minutes',
    'پس از ۱ ساعت': 'After 1 hour',
    'وقتی برنامه پشتِ صحنه می‌رود، پس از این مدت قفل می‌شود.':
      'The app locks this long after it goes to the background.',
    'قفل روی همین دستگاه سنجیده می‌شود و توکنِ ورودِ حساب را عوض نمی‌کند. اگر رمز را فراموش کردید، با خروج از حساب و ورودِ دوباره قفل برداشته می‌شود.':
      'The lock is checked on this device only and does not change your account login. If you forget the passcode, logging out and back in removes the lock.',
    'این رمز روی سرور ذخیره نمی‌شود؛ فقط هشِ آن همگام می‌شود تا قفل روی دستگاه‌های دیگرِ همین حساب هم روشن باشد. فراموشش کنید، تنها راه خروج از حساب و ورودِ دوباره است.':
      'The passcode itself is never stored on the server — only its hash is synced so the lock also applies on your other devices. If you forget it, logging out and back in is the only way.',
    'رمز ۴ تا ۸ رقمی': '4 to 8 digit passcode',
    'تکرار رمز': 'Repeat passcode',
    'رمز باید دست‌کم ۴ رقم باشد': 'The passcode must be at least 4 digits',
    'تکرار رمز یکسان نیست': 'The two passcodes do not match',
    'رمز قفل نامعتبر است': 'Invalid lock passcode',

    /* ── تنظیمات ── */
    'جستجو در تنظیمات': 'Search settings',
    'حساب کاربری': 'Account',
    'ویرایش پروفایل': 'Edit profile',
    'پروفایل ذخیره شد': 'Profile saved',
    'تغییر عکس پروفایل': 'Change profile photo',
    'افزودن عکس پروفایل': 'Add profile photo',
    'عکس پروفایل اضافه شد': 'Profile photo added',
    'عکس به‌روز شد': 'Photo updated',
    'عکس حذف شد': 'Photo removed',
    'عکس اصلی تغییر کرد': 'Main photo changed',
    'برای انتخاب عکس اصلی روی آن بزنید. حداکثر ۸ عکس.': 'Tap a photo to make it your main one. Up to 8 photos.',
    'عکس از ۸': 'photos of 8',
    'هنوز عکسی ندارید': 'No photos yet',
    'چند کلمه دربارهٔ خودتان': 'A few words about you',
    'هر آنچه اینجا بنویسید در نمایهٔ شما برای دیگران دیده می‌شود.': 'Whatever you write here appears on your profile for others.',
    'آدرس عمومی شما برای پیدا شدن': 'Your public address so people can find you',
    'شناسهٔ کنونی شما': 'Your current username',
    'ذخیرهٔ شناسه': 'Save username',
    'شناسه ذخیره شد': 'Username saved',
    'آزاد است — می‌توانید ذخیره کنید': 'Available — you can save it',
    'این شناسه گرفته شده است': 'That username is taken',
    'قالب نادرست است': 'Wrong format',
    '۵ تا ۳۲ نویسه، فقط حروف انگلیسی، عدد و خط زیر. دیگران می‌توانند شما را با همین شناسه در جستجو پیدا کنند.': '5–32 characters: letters, digits and underscore only. Others can find you by this username.',
    'اعلان‌ها روشن شد': 'Notifications are on',
    'اجازهٔ اعلان داده نشد': 'Notification permission was denied',
    'اعلان مرورگر وقتی صفحه باز نیست': 'Browser notifications when the tab is not open',
    'وقتی صفحه در پس‌زمینه است': 'When the tab is in the background',
    'در غیر این صورت فقط «پیام جدید»': 'Otherwise it just says “New message”',
    'پخش صدا هنگام دریافت پیام': 'Play a sound on incoming messages',
    'پخش صدا ممکن نشد': 'Could not play the sound',
    'پخش فایل صوتی ممکن نشد': 'Could not play the audio file',
    'پخش‌کننده در دسترس نیست': 'The player is not available',
    'در حال پخش': 'Now playing',
    'نمایش آخرین بازدید من': 'Show my last seen',
    'اگر خاموش باشد، وضعیت شما پنهان می‌شود': 'When off, your status is hidden',
    'پاک‌کردن همهٔ پیش‌نویس‌ها': 'Delete all drafts',
    'همهٔ پیش‌نویس‌های این دستگاه پاک شوند؟': 'Delete every draft on this device?',
    'پیش‌نویس‌ها پاک شد': 'Drafts deleted',
    'خاموش‌کردن برای شبکه‌های کند': 'Turn off on slow networks',
    'گفتگوها روی این دستگاه ذخیره می‌شوند': 'Chats are kept on this device',
    'ذخیرهٔ محلی خاموش شد و حافظه پاک شد': 'Local storage is off and cleared',
    'باز شدنِ آنی و کارکرد آفلاین. روی رایانهٔ مشترک خاموش کنید.': 'Instant open and offline use. Turn it off on a shared computer.',
    'گفتگوهای ذخیره‌شده روی این دستگاه پاک شوند؟': 'Delete the chats saved on this device?',
    'فقط نسخهٔ این دستگاه پاک می‌شود؛ روی سرور دست نمی‌خورد': 'Only this device’s copy is deleted; the server is untouched',
    'کش برنامه پاک و صفحه بازنشانی می‌شود': 'The app cache is cleared and the page reloads',
    'حافظهٔ پنهان پاک شود؟': 'Clear the cache?',
    'حافظهٔ نهان پاک شد — در حال بارگذاری دوباره': 'Cache cleared — reloading',
    'پاک‌سازی حافظهٔ نهان': 'Clear cache',
    'رفع مشکل نمایش پس از به‌روزرسانی': 'Fixes display problems after an update',
    'کیلوبایت': 'KB',
    'همهٔ گفتگوها و پیام‌های شما در یک فایل JSON': 'All your chats and messages in one JSON file',
    'دریافت نسخهٔ پشتیبان ناموفق بود': 'Could not download the backup',
    'فایل پشتیبان ساخته شد': 'Backup file created',
    'سلام! این یک پیام نمونه است.': 'Hi! This is a sample message.',
    'اندازه و رنگ را همین‌جا ببین 👌': 'See the size and colour right here 👌',
    'روز': 'Day',
    'خودکار (سیستم)': 'Automatic (system)',
    'پوسته': 'Theme',
    'رنگ تأکید': 'Accent colour',
    'رنگ اصلی': 'Primary colour',
    'پس‌زمینهٔ گفتگو': 'Chat wallpaper',
    'انتخاب تصویر برای پس‌زمینه': 'Pick a wallpaper image',
    'نقطه‌چین': 'Dotted',
    'شکل حباب پیام': 'Bubble shape',
    'گرد': 'Rounded',
    'تیز': 'Square',
    'تراکم فهرست': 'List density',
    'فشرده': 'Compact',
    'باز': 'Roomy',
    'اندازهٔ متن': 'Text size',
    'اندازهٔ متن پیام‌ها': 'Message text size',
    'اندازهٔ متن برنامه': 'App text size',
    /* ردیف‌های جاماندهٔ «ظاهر و گفتگوها» و tg13 */
    'گوشه‌های گرد حباب‌ها': 'Rounded bubble corners',
    'چیدمان فشرده': 'Compact layout',
    'فاصلهٔ کمتر بین پیام‌ها': 'Less space between messages',
    'انیمیشن‌ها': 'Animations',
    'ارسال با کلید Enter': 'Send with Enter',
    'در غیر این صورت Enter خط جدید می‌سازد': 'Otherwise Enter starts a new line',
    'شخصی‌سازی پیشرفته': 'Advanced customisation',
    'تبدیل خودکار شکلک': 'Auto-convert text smileys',
    'مثلاً «:)» به ایموجی تبدیل شود': 'For example “:)” becomes an emoji',
    'خروجی گفتگوی باز': 'Export the open chat',
    'ذخیره به‌صورت فایل متنی': 'Save as a text file',
    'کوچک': 'Small',
    'بزرگ': 'Large',
    'افکت شیشه‌ای': 'Glass effect',
    'آواتار گوشه‌دار': 'Square avatars',
    'فونت برنامه': 'App font',
    'فونت سیستم': 'System font',
    'فونت فارسی همراه برنامه': 'Bundled Persian font',
    'فهرست فشرده': 'Compact list',
    'گفتگوهای بیشتر در یک صفحه': 'More chats on one screen',
    'شب آبی': 'Midnight blue',
    'مشکی': 'Black',
    'خاکستری': 'Grey',
    'روشن': 'Light',
    'سبز کلاسیک': 'Classic green',
    'کرم': 'Cream',
    'اسلایدهای انیمیشنی معرفی برنامه': 'Animated intro slides',
    'ایموجی‌ها به سبک اپل نمایش داده می‌شوند': 'Emoji are shown in the Apple style',
    'ایموجی‌ها به سبک سیستم نمایش داده می‌شوند': 'Emoji are shown in the system style',
    'حالت شب خودکار': 'Automatic dark mode',
    'حالت شب خودکار روشن شد': 'Automatic dark mode is on',
    'حالت شب خودکار خاموش شد': 'Automatic dark mode is off',
    'از ساعت ۱۹ تا ۷ بامداد': 'From 7pm to 7am',
    'آمار گفتگوی باز': 'Open chat statistics',
    'تعداد پیام‌ها و فعال‌ترین افراد': 'Message counts and most active people',

    /* ── برچسب و گیف و ایموجی ── */
    'برچسب‌های اخیر': 'Recent stickers',
    'مدیریت برچسب‌ها': 'Manage stickers',
    'بازکردن مدیریت برچسب‌ها': 'Open sticker manager',
    'بسته بسازید، برچسب بیفزایید یا بسته‌های دیگران را نصب کنید.': 'Create a pack, add stickers, or install other people’s packs.',
    'هنوز برچسبی نفرستاده‌اید': 'You have not sent any stickers yet',
    'این بسته خالی است': 'This pack is empty',
    'هنوز برچسبی ندارد': 'No stickers yet',
    'بسته‌های من': 'My packs',
    'کاوش و نصب': 'Browse and install',
    'ساخت بسته': 'Create a pack',
    'بسته ساخته شد': 'Pack created',
    'نام بسته': 'Pack name',
    'نام بسته را بنویسید': 'Write a pack name',
    'مثلاً برچسب‌های تیم ما': 'e.g. Our team stickers',
    'شناسهٔ بسته (انگلیسی)': 'Pack ID (Latin letters)',
    'همهٔ کاربران این سرور بتوانند نصب کنند': 'Let everyone on this server install it',
    'پس از ساخت، تصویرها را افزوده و برای هرکدام یک ایموجی تعیین کنید. پیشنهاد: PNG یا WebP با پس‌زمینهٔ شفاف و اندازهٔ ۵۱۲ پیکسل.': 'After creating it, add images and set an emoji for each. Recommended: PNG or WebP with a transparent background at 512px.',
    'جستجوی نام بسته یا @شناسه': 'Search a pack name or @id',
    'بسته‌ای پیدا نشد': 'No pack found',
    'هنوز بسته‌ای ندارید. از زبانهٔ «ساخت بسته» شروع کنید.': 'No packs yet. Start from the “Create a pack” tab.',
    'نصب‌شده': 'Installed',
    'نصب بسته': 'Install pack',
    'نصب شد': 'Installed',
    'حذف بسته': 'Delete pack',
    'حذف از فهرست من': 'Remove from my list',
    'بازکردن': 'Open',
    'ساختهٔ شما': 'Created by you',
    '· ساختهٔ شما': '· created by you',
    'بستهٔ ایموجی': 'Emoji pack',
    'بستهٔ نصب‌شده:': 'Installed pack:',
    'ایموجی': 'Emoji',
    'می‌توانید هر مجموعه ایموجی دلخواه (مثل ست اپل) را وارد کنید.': 'You can import any emoji set you like (such as the Apple set).',
    'بسته روی سرور ذخیره می‌شود، پس همهٔ دستگاه‌ها همان ایموجی‌ها را می‌بینند.': 'The pack is stored on the server, so every device sees the same emoji.',
    'هیچ فایلی با نام‌گذاری کد یونیکد پیدا نشد': 'No file named after a Unicode code point was found',
    'آپلود هیچ تصویری موفق نبود': 'None of the images uploaded',
    'گیف‌های من': 'My GIFs',
    'افزودن گیف': 'Add a GIF',
    'گیف اضافه شد': 'GIF added',
    'گیف حذف شد': 'GIF removed',
    'گیف به مجموعهٔ شما اضافه شد': 'The GIF was added to your collection',
    'افزودن گیف ناموفق بود': 'Could not add the GIF',
    'ارسال گیف ناموفق بود': 'Could not send the GIF',
    'در حال بارگذاری گیف…': 'Uploading the GIF…',
    'حجم گیف نباید از ۲۰ مگابایت بیشتر باشد': 'A GIF must not be larger than 20 MB',

    /* ── منشن، پیام ویدیویی، وضعیت ── */
    'کاربری با این شناسه وجود ندارد': 'No user with that username',
    'وجود ندارد و تگ نمی‌شود': 'does not exist and will not be tagged',
    'وجود ندارند و تگ نمی‌شوند': 'do not exist and will not be tagged',
    'کسی': 'Someone',
    'شما را در یک پیام تگ کرد': 'mentioned you in a message',
    'نگه دارید برای پیام ویدیویی (کلیک = تغییر به صدا)': 'Hold for a video message (tap to switch to voice)',
    'نگه دارید برای پیام صوتی (کلیک = تغییر به ویدیو)': 'Hold for a voice message (tap to switch to video)',
    'حالت پیام ویدیویی': 'Video message mode',
    'حالت پیام صوتی': 'Voice message mode',
    'برای ارسال رها کنید · برای لغو به بیرون بکشید': 'Release to send · drag away to cancel',
    'برای ضبط، دکمه را نگه دارید': 'Hold the button to record',
    'ضبط ویدیو پشتیبانی نمی‌شود': 'Video recording is not supported',
    'دسترسی به دوربین یا میکروفون ممکن نیست': 'Could not access the camera or microphone',
    'دوربین دیگری در دسترس نیست': 'No other camera is available',
    'تغییر دوربین': 'Switch camera',
    'خیلی کوتاه بود — دوباره بزنید و کمی صبر کنید': 'Too short — tap again and hold a moment',
    'متصل شد': 'Connected',
    'دوباره متصل شد': 'Reconnected',
    'در حال اتصال': 'Connecting',
    'در حال اتصال دوباره': 'Reconnecting',
    'در حال اتصال دوباره…': 'Reconnecting…',
    'اینترنت قطع است': 'You are offline',
    'اتصال اینترنت/شبکه قطع است': 'Your network connection is down',
    'آفلاین — پس از اتصال همگام می‌شود': 'Offline — it will sync once you reconnect',
    'تغییرات آفلاین همگام شد': 'Offline changes synced',
    'صفِ همگام‌سازی پاک شد': 'The sync queue was cleared',
    'برای همگام‌سازی بزنید — دوبار زدن صف را پاک می‌کند': 'Tap to sync — double-tap clears the queue',
    'تغییر در انتظار همگام‌سازی': 'change waiting to sync',
    'انجام نشد — اتصال برقرار نیست': 'Failed — there is no connection',
    'از بایگانی درآمد': 'Unarchived',
    'بایگانی شد': 'Archived',
    /* نوار لغوِ سنجاق و بایگانی */
    'بازگردانی': 'Undo',
    'گفتگو سنجاق شد': 'Chat pinned',
    'سنجاق برداشته شد': 'Chat unpinned',
    'به بایگانی رفت': 'Moved to archive',
    'گفتگو حذف شود؟': 'Delete this chat?',
    'فایل را اینجا رها کنید': 'Drop the file here',
    'پیام‌های سنجاق‌شده': 'Pinned messages',
    'پیام سنجاق‌شده‌ای نیست': 'No pinned messages',
    'پیام‌های خوانده‌نشده': 'Unread messages',
    'اجازهٔ ارسال پیام در این گفتگو را ندارید': 'You are not allowed to post in this chat',
    'تماس فقط در گفتگوی خصوصی ممکن است': 'Calls are only possible in a private chat',
    'درباره (بیو)': 'About (bio)',
    'برای نمایش کلیک کنید': 'Click to reveal',
    'عبارت بازیابی، رمز دومرحله‌ای، دستگاه‌ها': 'Recovery phrase, two-step password, devices',
    'بزرگ‌نمایی': 'Zoom in',
    'کوچک‌نمایی': 'Zoom out',
    'چرخش': 'Rotate',
    'سرعت پخش': 'Playback speed',
    'تمام‌صفحه': 'Full screen',
    'پخش': 'Play',
    'صدا': 'Sound',
    'قبلی': 'Previous',

    /* ── گزارش پیام ── */
    'دلیل گزارش را انتخاب کنید. گزارش شما برای مدیر ارسال می‌شود.': 'Pick a reason. Your report goes to the administrator.',
    'هرزنامه و تبلیغات': 'Spam or advertising',
    'خشونت': 'Violence',
    'محتوای غیراخلاقی': 'Explicit content',
    'آزار کودکان': 'Child abuse',
    'حساب جعلی': 'Fake account',
    'محتوای غیرقانونی': 'Illegal content',
    'مورد دیگر': 'Something else',
    'توضیح بیشتر (اختیاری)': 'More details (optional)',
    'ارسال گزارش': 'Send report',
    'گزارش ثبت شد؛ سپاسگزاریم': 'Report received — thank you',
    'این پیام را قبلاً گزارش کرده‌اید': 'You already reported this message',

    /* ── پنل مدیریت ── */
    'پنل مدیریت': 'Admin panel',
    'پنل مدیریت (سوپرادمین)': 'Admin panel (superadmin)',
    /* ردیف‌ها و پنجره‌های پنل با الحاق ساخته می‌شوند، پس چند کلید تکه‌ای
       هم لازم است (گیومه و جداکننده) — `fragment()` آن‌ها را می‌شناسد. */
    'مسدودسازی': 'Block',
    'مسدود کن': 'Block',
    'مسدودسازی نویسنده': 'Block the author',
    'ارتقا به سوپرادمین': 'Promote to superadmin',
    'سلب دسترسی مدیریت': 'Revoke admin access',
    'ارتقا بده': 'Promote',
    'دسترسی به‌روزرسانی شد': 'Access updated',
    'حذف پیام': 'Delete message',
    'این پیام برای همهٔ اعضای گفتگو حذف می‌شود.': 'This message will be deleted for everyone in the chat.',
    'کاربر برون‌بری شد': 'User exported',
    'بازسازی جداول دیتابیس': 'Rebuild database tables',
    'بررسی انجام شد': 'Check complete',
    'مرحله': 'Step',
    'این سرور به بازسازی جدول نیازی ندارد': 'This server needs no table rebuild',
    'پاک‌کردن کش برنامه': 'Clear the app cache',
    'کش پاک شد؛ برنامه بازخوانی می‌شود': 'Cache cleared — reloading',
    'پاک‌کردن کش ناموفق بود': 'Could not clear the cache',
    'شما': 'You',
    'بدون شناسه': 'No username',
    'عضویت': 'Member since',
    'دلیل مسدودی:': 'Block reason:',
    'گفتگوی خصوصی': 'Private chat',
    'ویرایش کاربر': 'Edit user',
    'شناسه (بدون @)': 'Username (without @)',
    'دربارهٔ من': 'About me',
    'رمز تازه (خالی = بدون تغییر)': 'New password (blank = unchanged)',
    'دست‌کم ۴ نویسه': 'At least 4 characters',
    'تغییر رمز، کاربر را از همهٔ دستگاه‌ها خارج می‌کند.': 'Changing the password logs the user out of every device.',
    'کاربر به‌روزرسانی شد': 'User updated',
    'دلیل (اختیاری)': 'Reason (optional)',
    'مثلاً هرزنامه': 'For example: spam',
    'کاربر بی‌درنگ از همهٔ دستگاه‌ها خارج می‌شود و نمی‌تواند وارد شود.': 'The user is logged out of every device at once and cannot log back in.',
    'کاربر بی‌درنگ از همهٔ دستگاه‌ها خارج می‌شود.': 'The user is logged out of every device at once.',
    'رفع مسدودی شد': 'Unblocked',
    'کاربر مسدود شد و از همهٔ دستگاه‌ها خارج شد': 'The user was blocked and logged out everywhere',
    'خروج اجباری از همهٔ دستگاه‌ها': 'Force log out of every device',
    'خروج اجباری': 'Force log out',
    'همهٔ نشست‌های «': 'Every session of “',
    '» باطل می‌شود و باید دوباره وارد شود.': '” will be revoked and they must log in again.',
    '» به همهٔ کاربران، گزارش‌ها و ابزارهای مدیریتی دسترسی کامل خواهد داشت.': '” will get full access to all users, reports and admin tools.',
    'خارج کن': 'Log out',
    'از همهٔ دستگاه‌ها خارج شد': 'Logged out of every device',
    'حذف کامل حساب': 'Delete the account for good',
    'حذف حساب': 'Delete account',
    'برای تأیید، شناسهٔ کاربر را بنویسید': 'Type the username to confirm',
    'حساب، عضویت‌ها، مخاطبین و گزارش‌های این کاربر برای همیشه حذف می‌شود. بازگشتی ندارد.': 'The account, memberships, contacts and reports of this user are deleted for good. This cannot be undone.',
    'تأیید مطابقت نداشت؛ حذف انجام نشد': 'The confirmation did not match — nothing was deleted',
    'حساب حذف شد': 'Account deleted',
    'باز (': 'Open (',
    'همه (': 'All (',
    'رسیدگی‌شده (': 'Resolved (',
    'گزارش بازی وجود ندارد': 'There are no open reports',
    'گزارشی در این دسته نیست': 'No reports in this category',
    'بدون دلیل': 'No reason given',
    '(رسیدگی‌شده)': '(resolved)',
    'گزارش‌دهنده:': 'Reported by:',
    '· نویسنده:': '· author:',
    '· پیام': '· message',
    '(بدون متن)': '(no text)',
    'توضیح گزارش‌دهنده:': 'Reporter’s note:',
    'رسیدگی شد': 'Marked resolved',
    'دیدن در گفتگو': 'View in chat',
    'نویسنده': 'Author',
    'دلیل': 'Reason',
    'کاربر مسدود شد': 'The user was blocked',
    'حساب شما توسط مدیر مسدود شد': 'An admin blocked your account',
    '— دلیل:': '— reason:',
    'نشست شما توسط مدیر پایان یافت': 'An admin ended your session',
    'به سوپرادمین ارتقا یافتید': 'You were promoted to superadmin',
    'دسترسی مدیریت شما برداشته شد': 'Your admin access was removed',
    'فقط سوپرادمین به این بخش دسترسی دارد': 'Only the superadmin can open this section',
    'پیام امروز': 'messages today',
    'کاربر جدید امروز': 'new users today',
    'گزارش باز': 'open reports',
    'کل گزارش‌ها': 'total reports',
    'دقیقه فعال': 'minutes up',
    'مگابایت حافظه': 'MB of memory',
    'آمار زنده از سرور': 'Live statistics from the server',
    'جستجوی کاربر با نام، شناسه یا آی‌دی': 'Search users by name, username or ID',
    'جستجوی کاربر با شناسه برای افزودن': 'Search by username to add someone',
    'جستجوی گفتگو با عنوان یا آی‌دی': 'Search chats by title or ID',
    'تازه‌واردها': 'Newcomers',
    'کاربر از': 'users of',
    'ذخیره‌شده': 'Saved',
    'این سرور فهرست گفتگوها را پشتیبانی نمی‌کند': 'This server does not support listing chats',
    'باز کردن گفتگو': 'Open chat',
    'باز کردن گفتگو ناموفق بود': 'Could not open the chat',
    'حذف یک پیام با شمارهٔ آن': 'Delete a message by its number',
    'حذف پیام از': 'Delete a message from',
    'پیام برای همهٔ اعضا حذف می‌شود.': 'The message is deleted for everyone.',
    'شمارهٔ پیام درست نیست': 'That message number is not valid',
    'حذف کامل گفتگو': 'Delete the whole chat',
    'گفتگو حذف شد': 'Chat deleted',
    'پیام همگانی': 'Broadcast',
    'ارسال همگانی': 'Send to everyone',
    'ارسال به همه': 'Send to all',
    'متن اعلان همگانی…': 'Broadcast text…',
    'متن زیر به‌نام شما در کانال عمومی منتشر می‌شود و همهٔ کاربران آن را می‌بینند.': 'The text below is posted under your name in the public channel and everyone sees it.',
    'این پیام برای همهٔ کاربران فرستاده می‌شود. مطمئن هستید؟': 'This message goes to every user. Are you sure?',
    'بفرست': 'Send',
    'پیام همگانی ارسال شد': 'Broadcast sent',
    'برون‌بری فهرست کاربران (CSV)': 'Export the user list (CSV)',
    'کاربری برای برون‌بری نیست': 'There is no user to export',
    'آمار گفتگو': 'Chat statistics',
    'پیام‌های بررسی‌شده': 'Messages analysed',
    'پیام رسانه‌ای': 'media messages',
    'مجموع نویسه‌ها': 'Total characters',
    'میانگین طول پیام': 'Average message length',
    'فعال‌ترین افراد': 'Most active people',
    'آمار گرفته نشد': 'Could not load the statistics',
    'خوانده می‌شود و روی همهٔ دستگاه‌ها یکسان است.': 'It is read on the server and identical on every device.',

    /* ── میان‌برها و راهنما ── */
    'پرش سریع بین گفتگوها': 'Quick jump between chats',
    'Ctrl+K پرش سریع': 'Ctrl+K quick jump',
    'همین راهنما': 'This help',
    'بستن پنجرهٔ باز': 'Close the open dialog',
    'دوبار کلیک روی پیام': 'Double-click a message',
    'نام گفتگو یا کاربر را بنویسید…': 'Type a chat or user name…',

    /* ── تکه‌های جمله‌ای ── */
    'از': 'of',
    'نفر از': 'of',
    'عضو ·': 'members ·',
    'پیام ·': 'messages ·',
    '(رسانه)': '(media)',
    'برچسب · @': 'Sticker · @',
    'پاک شود': 'Clear',
    'حذف و مسدود': 'Delete and block',
    'آخرین بازدید نامشخص': 'last seen unknown',
    'آخرین بازدید اخیراً': 'last seen recently',
    'آخرین بازدید': 'last seen',
    'شمارهٔ پیام (۱ تا': 'Message number (1 to',

    /* ── باقیِ رشته‌ها ── */

    /* کنشِ طرفِ مقابل */
    'در حال ضبط صدا': 'recording audio',
    'در حال ضبط ویدیو': 'recording video',
    'در حال فرستادن عکس': 'sending a photo',
    'در حال فرستادن فایل': 'sending a file',

    /* قفلِ ضبطِ صدا */
    'رها کنید تا ارسال شود · برای قفل به بالا بکشید': 'Release to send · swipe up to lock',
    'ضبط قفل است — برای ارسال دکمهٔ ارسال را بزنید': 'Recording locked — press send when ready',
    'پیام صوتی — نگه دارید، یا یک ضربه برای ضبطِ قفل‌شده': 'Voice message — hold, or tap for a locked recording',
    'قفلِ ضبط': 'Lock recording',

    /* تماس — پیام‌های تازهٔ ۱۲٫۸۱ */
    'این مرورگر از تماس پشتیبانی نمی‌کند': 'This browser does not support calls',
    'اجازهٔ میکروفون داده نشد': 'Microphone permission was denied',
    'میکروفون یا دوربینی پیدا نشد': 'No microphone or camera found',

    /* شیشهٔ مایع */
    'شیشهٔ مایع': 'Liquid Glass',
    'مادّهٔ شیشه‌ای با تارِ محیط، نورِ لبه و بازتابِ زنده': 'Glass material with ambient blur, edge light and live reflections',
    'شیشهٔ مایع روشن شد': 'Liquid Glass on',
    'شیشهٔ مایع خاموش شد': 'Liquid Glass off',
    'کیفیتِ شیشه': 'Glass quality',
    'اگر روی دستگاهِ شما کند بود، «کم» را انتخاب کنید': 'If it feels slow on your device, pick “Low”',
    'خودکار': 'Automatic',
    'بالا': 'High',
    'متوسط': 'Medium',
    'کم': 'Low',

    /* پوسته‌های رنگی */
    'پوسته‌های رنگی': 'Colour themes',
    'بازگشت به پوستهٔ پیش‌فرض': 'Back to the default theme',
    'شبِ تلگرام': 'Telegram night',
    'نیلی': 'Indigo',
    'جنگل': 'Forest',
    'شفق': 'Ember',
    'ارغوان': 'Orchid',
    'نیمه‌شب': 'Midnight',
    'کاغذ': 'Paper',
    'مرجانی': 'Lagoon',
    'سنگی': 'Slate',
    'وایس سیتی': 'Vice City',

    /* نسبت‌های برش */
    '۱:۱': '1:1',
    '۳:۴': '3:4',
    '۴:۳': '4:3',
    '۹:۱۶': '9:16',
    '۱۶:۹': '16:9',

    /* معرفی */
    'پیام‌رسان شما': 'Your messenger',
    'یک پیام‌رسان کامل که فقط روی شبکهٔ داخلی شما کار می‌کند — بدون اینترنت، بدون شمارهٔ تلفن.': 'A complete messenger that runs only on your own network — no internet, no phone number.',
    'بسیار سریع': 'Very fast',
    'پیام‌ها در همان لحظه روی همهٔ دستگاه‌ها همگام می‌شوند؛ حتی روی یک مینی‌پی‌سی خانگی.': 'Messages sync instantly across every device — even on a small home PC.',
    'امن و خصوصی': 'Secure and private',
    'داده‌ها فقط روی سرور خودتان می‌مانند. رمزها با scrypt ذخیره می‌شوند و هیچ چیز بیرون نمی‌رود.': 'Your data stays on your own server. Passwords use scrypt and nothing leaves the network.',
    'گروه، کانال، پوشه': 'Groups, channels, folders',
    'گروه‌های بزرگ، کانال با شمارندهٔ بازدید، پوشه‌بندی گفتگوها و دسترسی‌های مدیریتی.': 'Large groups, channels with view counts, chat folders and admin permissions.',
    'برچسب و ایموجی': 'Stickers and emoji',
    'بیش از ۱۲۰۰ ایموجی، واکنش سریع، و ساخت بستهٔ برچسب اختصاصی برای تیم شما.': 'Over 1200 emoji, quick reactions, and custom sticker packs for your team.',
    'تماس صوتی و تصویری': 'Voice and video calls',
    'تماس مستقیم روی شبکهٔ محلی با WebRTC — بدون سرور واسط و بدون اینترنت.': 'Direct calls over your local network with WebRTC — no relay server, no internet.',
    'رد کردن': 'Skip',

    /* پوشه‌ها و زمان‌بندی */
    'مانند تلگرام می‌توانید گفتگوها را دسته‌بندی کنید.': 'Group your chats into folders, just like Telegram.',
    '+ پوشهٔ جدید': '+ New folder',
    'نام پوشه لازم است': 'A folder name is required',
    'زمان ارسال': 'Send time',
    'متن و زمان لازم است': 'Both the text and the time are required',
    'زمان باید در آینده باشد': 'The time must be in the future',
    'ارسال فوری': 'Send now',
    'بسته‌های نصب‌شده و ساخت بستهٔ تازه': 'Installed packs, and creating a new one',

    /* تکه‌های کوتاه */
    'پیش‌نویس:': 'Draft:',
    'شما:': 'You:',
    'بی‌صدا': 'Muted',
    'باصدا': 'Unmuted',
    'بی‌صدا کردن': 'Mute',
    'باصدا کردن': 'Unmute',
    'کانال بی‌صدا شد': 'Channel muted',
    'صدای اعلان‌های کانال وصل شد': 'Channel unmuted',
    'گفتگو بی‌صدا شد': 'Chat muted',
    'اعلان‌های گفتگو فعال شد': 'Chat unmuted',
    'سنجاق در فهرست': 'Pin to top',
    'برداشتن از سنجاق': 'Unpin',
    'سنجاق برداشته شد': 'Unpinned',
    'گفتگو سنجاق شد': 'Pinned',
    'خروج از بایگانی': 'Unarchive',
    'از بایگانی درآمد': 'Unarchived',
    'به بایگانی رفت': 'Archived',
    'علامت خوانده‌نشده': 'Mark as unread',
    'بعداً': 'Later',
    'پیام ویدیویی': 'Video message',
    'عکس بارگیری نشد': 'The photo did not load',
    '— گفتگو': '— chat',
    '— نمایش نمایه': '— view profile',
    'از ۱۲ کلمه': 'of 12 words',
    '۱۲ کلمهٔ پشتیبان خود را به ترتیب وارد کنید. پس از بازیابی، رمز تازه جایگزین می‌شود، دومرحله‌ای خاموش می‌شود و دستگاه‌های دیگر خارج می‌شوند.': 'Enter your 12 backup words in order. After recovery the new password replaces the old one, two-step is turned off, and other devices are logged out.',
    'پوشه‌ای از تصاویر انتخاب کنید که نام هر فایل، کد یونیکد آن ایموجی باشد —': 'Pick a folder of images where each file is named after the emoji’s Unicode code —',
    /* پانوشتِ نسخه با الحاق ساخته می‌شود (نسخه از سرور می‌آید)؛ خودِ
       «پیام‌رسان» بالاتر کلید دارد، پس فقط دنبالهٔ جمله این‌جا می‌آید. */
    ' — بدون وابستگی، مناسب شبکهٔ محلی': ' — dependency-free, built for local networks',

    /* تکه‌های جمله‌ایِ تأییدها (با نامِ گفتگو ساخته می‌شوند) */
    'تاریخچهٔ «': 'The history of “',
    '» برای همه پاک شود؟': '” for everyone?',
    '» مسدود شود؟': '” be blocked?',
    '» حذف و مسدود شود؟': '” be deleted and blocked?',
    'گفتگو با «': 'The chat with “',
    '» برای هر دو نفر پاک شود؟ این کار بازگشت‌پذیر نیست.': '” for both of you? This cannot be undone.',
    'بستهٔ «': 'The pack “',
    '» حذف شود؟': '” be deleted?',
    /* «۱۲ برچسب · @classic» — با شمارنده الحاق می‌شود، پس جمعِ انگلیسی
       باید در همین تکه بیاید؛ کلیدِ تکیِ «برچسب» مفرد است و برای زیرنویسِ
       شمارش‌دار غلط می‌شد. */
    ' برچسب · @': ' stickers · @',
    /* هشدارِ حذفِ بستهٔ دیگران به دستِ سوپرادمین: جمله با الحاق ساخته
       می‌شود، پس هر تکه کلیدِ خودش را دارد. */
    '» ساختهٔ ': '” was created by ',
    'کاربر دیگری': 'another user',
    ' است و برای همه حذف می‌شود. مطمئنید؟': ' and will be deleted for everyone. Are you sure?',
    '· سوپرادمین': '· superadmin',
    'حذف بسته (سوپرادمین)': 'Delete pack (superadmin)',
    'گفتگوی «': 'The chat “',
    '» با همهٔ پیام‌ها و اعضایش برای همیشه حذف می‌شود. این کار بازگشت‌پذیر نیست.': '” will be deleted for good, with all its messages and members. This cannot be undone.',

    /* ══════════════════════════════════════════════════════════════════
       پیام‌های سرور.

       این‌ها از `server.js` و ورکر می‌آیند و کلاینت با `toast(e.message)`
       نشانشان می‌دهد. بی کلید، روی رابطِ انگلیسی همان متنِ فارسی دیده
       می‌شد — «Username یا Password اشتباه است» که کاربر گزارش داد.
       ترجمهٔ سمتِ سرور راهِ درستی نبود: سرور نمی‌داند کاربر کدام زبان را
       انتخاب کرده (اپ اندروید و وب می‌توانند تفاوت داشته باشند).
       ══════════════════════════════════════════════════════════════════ */
    'نام کاربری یا رمز عبور اشتباه است': 'Wrong username or password',
    'این نام کاربری قبلاً گرفته شده': 'That username is already taken',
    'این شناسه قبلاً گرفته شده است': 'That username is already taken',
    'این نام گرفته شده است': 'That name is already taken',
    'این شناسه رزرو شده است': 'That username is reserved',
    'این حساب از پیش وجود دارد — وارد شوید': 'This account already exists — log in instead',
    'این حساب مسدود شده است': 'This account is blocked',
    'حساب شما مسدود شده است': 'Your account has been blocked',
    'رمز نادرست است': 'Wrong password',
    'رمز عبور فعلی اشتباه است': 'The current password is wrong',
    'گذرواژهٔ فعلی درست نیست': 'The current password is wrong',
    'رمز عبور حداقل ۴ کاراکتر باشد': 'The password must be at least 4 characters',
    'رمز باید دست‌کم ۴ نویسه باشد': 'The password must be at least 4 characters',
    'رمز تازه دست‌کم ۴ نویسه باشد': 'The new password must be at least 4 characters',
    'رمز دوم حداقل ۴ کاراکتر باشد': 'The two-step password must be at least 4 characters',
    'رمز دومرحله‌ای اشتباه است': 'Wrong two-step password',
    'رمز دومرحله‌ای لازم است': 'A two-step password is required',
    'نام باید دست‌کم ۲ نویسه باشد': 'The name must be at least 2 characters',
    'نام معتبر وارد کنید': 'Enter a valid name',
    'نام نامعتبر است': 'Invalid name',
    'نام نمایشی را وارد کنید': 'Enter a display name',
    'نام کاربری باید ۳ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد': 'A username must be 3–32 Latin letters, digits or underscores',
    'نام کاربری ۵ تا ۳۲ حرف انگلیسی/عدد/زیرخط باشد': 'A username must be 5–32 Latin letters, digits or underscores',
    'شناسه باید ۳ تا ۳۲ حرف انگلیسی، عدد یا زیرخط باشد': 'A username must be 3–32 Latin letters, digits or underscores',
    'شناسه باید ۵ تا ۳۲ نویسه، فقط حروف انگلیسی، عدد و خط زیر باشد': 'A username must be 5–32 characters: Latin letters, digits and underscores only',
    'شناسه فقط حروف انگلیسی، عدد و _ (۳ تا ۳۲ نویسه)': 'Usernames allow only Latin letters, digits and _ (3–32 characters)',
    'شناسهٔ عمومی را وارد کنید': 'Enter a public username',
    'کاربر یافت نشد': 'User not found',
    'کاربری با این نام پیدا نشد': 'No user with that name',
    'کاربر عضو نیست': 'That user is not a member',
    'مخاطب پیدا نشد': 'Contact not found',
    'ابتدا وارد شوید': 'Log in first',
    'اجازه ندارید': 'You are not allowed to do that',
    'دسترسی ندارید': 'You do not have access',
    'فقط سوپرادمین دسترسی دارد': 'Superadmin only',
    'فقط مدیران دسترسی دارند': 'Admins only',
    'فقط برای گروه و کانال': 'Groups and channels only',
    'فقط در گروه و کانال ممکن است': 'Only possible in groups and channels',
    'فقط سازنده می‌تواند ویرایش کند': 'Only the creator can edit this',
    'فقط سازنده می‌تواند عضو اضافه کند': 'Only the creator can add members',
    'فقط سازنده می‌تواند مدیر تعیین کند': 'Only the creator can appoint admins',
    'فقط سازنده می‌تواند تاریخچه را پاک کند': 'Only the creator can clear the history',
    'فقط مدیران می‌توانند عضو حذف کنند': 'Only admins can remove members',
    'فقط مدیران می‌توانند عنوان بگذارند': 'Only admins can set titles',
    'اجازهٔ ویرایش ندارید': 'You cannot edit this',
    'اجازهٔ سنجاق کردن ندارید': 'You cannot pin messages here',
    'اجازهٔ ساخت لینک دعوت ندارید': 'You cannot create an invite link',
    'سازنده را نمی‌توان حذف کرد': 'The creator cannot be removed',
    'سوپرادمین را نمی‌توان حذف کرد': 'A superadmin cannot be removed',
    'سوپرادمین را نمی‌توان مسدود کرد': 'A superadmin cannot be blocked',
    'نمی‌توانید دسترسی خودتان را بردارید': 'You cannot revoke your own access',
    'شما از این گفتگو محروم شده‌اید': 'You have been banned from this chat',
    'این کاربر را مسدود کرده‌اید': 'You have blocked this user',
    'این کاربر شما را مسدود کرده است': 'This user has blocked you',
    'گفتگو یافت نشد': 'Chat not found',
    'گفتگوی مبدأ یافت نشد': 'The source chat was not found',
    'این گفتگو قابل ویرایش نیست': 'This chat cannot be edited',
    'کانال عمومی حذف نمی‌شود': 'The public channel cannot be deleted',
    'کانال عمومی پاک نمی‌شود': 'The public channel cannot be cleared',
    'گفتگوی عمومی حذف نمی‌شود': 'The public chat cannot be deleted',
    'کانال عمومی را نمی‌توان ترک کرد': 'You cannot leave the public channel',
    'کانال عمومی یافت نشد': 'The public channel was not found',
    'در کانال عمومی ممکن نیست': 'Not possible in the public channel',
    'برای گفتگو با خودتان از پیام‌های ذخیره‌شده استفاده کنید': 'Use Saved messages to write to yourself',
    'حذف دوطرفه فقط در گفتگوی خصوصی ممکن است': 'Deleting for both sides works only in private chats',
    'پیام یافت نشد': 'Message not found',
    'پیامی انتخاب نشد': 'No message selected',
    'پیام یا مقصد انتخاب نشد': 'No message or destination selected',
    'پیام خودتان را نمی‌توانید گزارش کنید': 'You cannot report your own message',
    'پیام زمان‌بندی‌شده یافت نشد': 'Scheduled message not found',
    'متن پیام خالی است': 'The message is empty',
    'متن پیام طولانی است': 'The message is too long',
    'متن پیام نامعتبر است': 'Invalid message text',
    'حالت آهسته فعال است — ': 'Slow mode is on — ',
    'تلاش بیش از حد؛ ': 'Too many attempts — ',
    'تلاش بیش از حد؛ کد تازه بگیرید': 'Too many attempts — request a new code',
    ' ثانیه صبر کنید': ' seconds to wait',
    'کد نامعتبر یا منقضی شده است': 'The code is invalid or expired',
    'عبارت بازیابی نادرست است': 'The recovery phrase is wrong',
    'عبارت بازیابی پیدا نشد': 'Recovery phrase not found',
    'عبارت بازیابی وجود ندارد': 'There is no recovery phrase',
    'عبارت واردشده با عبارت شما یکی نیست': 'The phrase you entered does not match yours',
    'حداکثر ۳ واکنش برای هر پیام': 'At most 3 reactions per message',
    'ایموجی نامعتبر': 'Invalid emoji',
    'رأی‌گیری یافت نشد': 'Poll not found',
    'رأی‌گیری بسته شده است': 'The poll is closed',
    'حجم فایل بیشتر از ۵۰ مگابایت است': 'The file is larger than 50 MB',
    'ذخیرهٔ فایل ناموفق بود': 'Could not save the file',
    'آدرس عکس معتبر نیست': 'Invalid image address',
    'نشانی تصویر نامعتبر است': 'Invalid image address',
    'آدرس گیف نامعتبر است': 'Invalid GIF address',
    'این عکس پیدا نشد': 'That photo was not found',
    'حداکثر ۱۰ عکس پروفایل': 'At most 10 profile photos',
    'فایل برچسب نامعتبر است': 'Invalid sticker file',
    'بسته یافت نشد': 'Pack not found',
    'بسته خالی است': 'The pack is empty',
    'این بسته خصوصی است': 'This pack is private',
    'بستهٔ پیش‌فرض حذف نمی‌شود': 'The default pack cannot be deleted',
    'نام بسته لازم است': 'The pack needs a name',
    'حداکثر ۳۰ بسته می‌توانید بسازید': 'You can create at most 30 packs',
    'هر بسته حداکثر ۱۲۰ برچسب دارد': 'A pack can hold at most 120 stickers',
    'هیچ تصویر معتبری در بسته نبود': 'The pack had no valid image',
    'نقشهٔ ایموجی نامعتبر است': 'Invalid emoji map',
    'تعداد ایموجی بیش از حد مجاز است': 'Too many emoji',
    'دلیل گزارش نامعتبر است': 'Invalid report reason',
    'نام گروه را وارد کنید': 'Enter a group name',
    'نام پوشه را وارد کنید': 'Enter a folder name',
    'عضو جدیدی انتخاب نشد': 'No new member selected',
    'لینک یا نام کاربری را وارد کنید': 'Enter a link or username',
    'امکان تماس نیست': 'Calling is not possible',
    'نوع سیگنال نامعتبر': 'Invalid signal type',
    'دادهٔ صدا نامعتبر است': 'Invalid audio data',
    'قطعهٔ صدا بزرگ است': 'The audio chunk is too large',
    'خطای داخلی سرور': 'Internal server error',
    /* این چهار با یک جزئیاتِ فنی الحاق می‌شوند (پیامِ خامِ خطا یا یک عدد)،
       پس فقط پیشوند/پسوند کلید می‌شود و بقیه دست‌نخورده می‌ماند. */
    'ثبت‌نام ناموفق بود: ': 'Sign-up failed: ',
    'خطای ثبت‌نام/ورود: ': 'Sign-up/login error: ',
    'حداکثر ': 'At most ',
    ' عکس پروفایل': ' profile photos',
    'مسیر مدیریتی یافت نشد': 'Admin route not found',
    'یافت نشد': 'Not found',
    'نامعتبر': 'Invalid',
    /* ---- ۱۳٫۴ — رخنه‌های ترجمه ------------------------------------
       این‌ها رشته‌هایی بودند که در حالتِ انگلیسی فارسی می‌ماندند: بخشی
       متنِ کاملِ یک گره، بخشی «تکه» (با فاصلهٔ آغاز یا پایان) که فقط از
       گذرِ دومِ tr() — یعنی longRe() — رد می‌شود. تکه‌ها را دست‌کاری
       نکنید: همان فاصله‌ها هستند که کلید را واردِ آن الگو می‌کنند. */
    'آخرین بازدید ': 'last seen ',
    ' از ۱۲ کلمه': ' of 12 words',
    ' مخاطب پیدا شد': ' contacts found',
    ' مشترک انتخاب شد': ' subscribers selected',
    ' نفر انتخاب شد': ' people selected',
    ' مشترک': ' subscribers',
    ' آنلاین': ' online',
    ' عضو': ' members',
    ' گروه را ترک کرد': ' left the group',
    ' عضو شد': ' joined',
    'هدایت‌شده از ': 'Forwarded from ',
    ' رأی': ' votes',
    'رأی‌دهندگان: ': 'Voters: ',
    ' گزینه': ' options',
    'گزینه ': 'Option ',
    ' انتخاب شد': ' selected',
    ' پیام حذف شود؟': ' messages — delete them?',
    'سنجاق ': 'Pin ',
    ' از ': ' of ',
    ' عکس از ۸': ' photos of 8',
    ' کیلوبایت': ' KB',
    ' · ساختهٔ شما': ' · created by you',
    ' · سوپرادمین': ' · superadmin',
    'می‌توانید هر مجموعه ایموجی دلخواه (مثل ست اپل) را وارد کنید. ': 'You can import any emoji set you like (such as the Apple set). ',
    'پوشه‌ای از تصاویر انتخاب کنید که نام هر فایل، کد یونیکد آن ایموجی باشد — ': 'Pick a folder of images where each file is named after the emoji’s Unicode code — ',
    'بستهٔ نصب‌شده: ': 'Installed pack: ',
    ' ایموجی': ' emoji',
    ' ارسال پیام': ' Send messages',
    ' کپی نام کاربری': ' Copy username',
    ' تغییر نام مخاطب': ' Edit contact name',
    ' نام دلخواه برای مخاطب': ' Custom name for contact',
    ' رفع مسدودی': ' Unblock',
    ' مسدود کردن کاربر': ' Block user',
    ' نفر از ': ' of ',
    ' عضو خوانده‌اند': ' members have read it',
    ' — گفتگو': ' — chat',
    ' — نمایش نمایه': ' — view profile',
    ' وجود ندارد و تگ نمی‌شود': ' does not exist and will not be tagged',
    ' وجود ندارند و تگ نمی‌شوند': ' do not exist and will not be tagged',
    'کلمهٔ ': 'Word ',
    ' — همین دستگاه': ' — this device',
    ' گفتگو حذف شود؟': ' chats — delete them?',
    ' انتخاب شده': ' selected',
    'در حال ارسال ': 'Sending ',
    'این ۱۲ کلمه تنها راه بازگرداندن حساب شماست اگر رمز را فراموش کنید. ': 'These 12 words are the only way to get your account back if you forget your password. ',
    'کلمهٔ شمارهٔ ': 'Word number ',
    'ارسال ': 'Sent ',
    'ویرایش ': 'Edited ',
    ' عضو دیده‌اند': ' members have seen it',
    'دیده در ': 'Seen at ',
    ' · ویرایش ': ' · edited ',
    'خوانده شد ': 'Read ',
    'دیده‌شده · ': 'Seen · ',
    ' تغییر در انتظار همگام‌سازی': ' changes waiting to sync',
    '؟': '?',
    '»؟': '»?',
    'فقط مالک کانال می‌تواند پیام بفرستد': 'Only the channel owner can post',
    'فایل — هر فرمتی': 'File — any format',
    'کیفیت ارسال': 'Send quality',
    'پخش در گفت‌وگو': 'Plays in the chat',
    'به‌عنوان سند': 'As a document',
    'حجمِ کم‌تر': 'Smaller size',
    'اصل — HD': 'Original — HD',
    'کیفیتِ کامل': 'Full quality',
    'بی‌تغییر می‌رود': 'Sent unchanged',
    'ویرایش عکس': 'Edit photo',
    'شماره کپی شد': 'Number copied',
    'ثبت نشد': 'Enrollment failed',
    'تأیید نشد': 'Verification failed',
    'بزرگ‌ترین ضلع تا ۱۲۸۰ پیکسل — حجمِ کم‌تر، ارسالِ سریع‌تر': 'Longest side up to 1280 px — smaller size, faster upload',
    'بایتِ اصلی، بی هیچ کاهشی': 'Original bytes, no downscaling',
    'عکس به‌عنوان سند می‌رود و در گفت‌وگو باز نمی‌شود': 'The photo is sent as a document and does not open in the chat',
    'کیفیت ارسال عکس': 'Photo send quality',
    'پس‌زمینه تنظیم شد': 'Wallpaper set',
    'از این پس فقط با کلیکِ خودتان نشان داده می‌شوند': 'From now on they only appear when you tap',
    'پیام‌های کوتاهِ پایین صفحه': 'Brief messages at the bottom',
    'خبرهای گذرا را خودکار نشان بده؛ اگر خاموش باشد فقط با کلیک دیده می‌شوند': 'Show transient notices automatically; when off they appear only on tap',
    'آدرس سرور (برای اپ موبایل یا دستگاه دیگر)': 'Server address (for the mobile app or another device)',
    'در حال آماده‌سازی برچسب…': 'Preparing sticker…',
    'افزودن برچسب ناموفق بود': 'Could not add the sticker',
    'افزودن برچسب از تصویر': 'Add sticker from image',
    'مثل': 'like',
    'یا': 'or',
    'در حال آماده‌سازی…': 'Preparing…',
    'در حال بارگذاری': 'Uploading ',
    'بستهٔ سفارشی': 'Custom pack',
    'انجام شد —': 'Done — ',
    'ایموجی نصب شد': ' emoji installed',
    'بستهٔ ایموجی نصب شد': 'Emoji pack installed',
    'خطا در نصب بسته': 'Could not install the pack',
    'انتخاب پوشهٔ ایموجی': 'Choose emoji folder',
    'انتخاب چند فایل': 'Choose multiple files',
    'بسته حذف شد؛ ایموجی پیش‌فرض برگشت': 'Pack removed; default emoji restored',
    'حذف نشد': 'Could not remove',
    'نام اصلی': 'Original name',
    ' مگابایت': ' MB',
    'حجمِ فایل ': 'File size ',
    ' مگابایت است؛ سقفِ ارسال ': ' MB; upload limit ',
    'این رمز روی سرور ذخیره نمی‌شود؛ فقط هشِ آن همگام می‌شود تا قفل روی': 'This code is never stored on the server; only its hash is synced so the lock can also',
    ' دستگاه‌های دیگرِ همین حساب هم روشن باشد. فراموشش کنید، تنها راه': ' be on the other devices of this account. If you forget it, the only way back',
    ' خروج از حساب و ورودِ دوباره است.': ' is to log out and sign in again.',
    'قفل روی همین دستگاه سنجیده می‌شود و توکنِ ورودِ حساب را عوض نمی‌کند.': 'The lock is checked on this device only; it does not change your account login token.',
    ' اگر رمز را فراموش کردید، با خروج از حساب و ورودِ دوباره قفل برداشته می‌شود.': ' If you forget the code, logging out and signing in again removes the lock.',
    'باز کردن با اثر انگشت، چهره یا رمز قفل': 'Unlock with fingerprint, face or the lock code',
    'باز کردن با رمز قفل': 'Unlock with the lock code',
    'رمز ۴ تا ۸ رقمی': '4 to 8 digit code',
    'رمز ۴ رقمی': '4-digit code',
    'رمز ۵ رقمی': '5-digit code',
    'رمز ۶ رقمی': '6-digit code',
    'رمز ۷ رقمی': '7-digit code',
    'رمز ۸ رقمی': '8-digit code',
    '، ': ', ',
    /* ربات سرویس: نام و بیوگرافی‌اش را سرور می‌سازد، پس نه با جاروی DOM
       (که `#chat-title` را معاف کرده) و نه با متنِ ثابتِ کلاینت گرفته
       نمی‌شد. `chatTitle()` در app.js همین دو کلید را صدا می‌زند. */
    'سرویس پیام‌رسان': 'Messenger Service',
    'اعلان‌های امنیتی، کد ورود و خوش‌آمدگویی': 'Security alerts, login codes and welcome messages',

    /* --- secret chat (end-to-end) --- */
    'متنِ این پیام روی این دستگاه نیست': "This message is not stored on this device",
    'طرفِ گفت‌وگو پیدا نشد': "Couldn't find the other side of this chat",
    'رمزنگاری در این مرورگر ممکن نیست': "Encryption isn't available in this browser",
    'در چتِ سرّی فقط متن، عکس، ویدیو و فایل فرستاده می‌شود': "Secret chats can send text, photos, video and files only",
    'این پیام برای چتِ سرّی بلند است': "This message is too long for a secret chat",
    'رمزکردن این پیام نشد': "Couldn't encrypt this message",
    'در حال رمزکردن و فرستادن…': "Encrypting and sending...",
    'فرستادنِ رمزشده نشد': "Encrypted send failed",
    'در حال بازکردن…': "Decrypting...",
    'کلیدِ این پیام را ندارم': "No key for this message",
    'این پیام باز نشد': "Couldn't decrypt this message",
    'در حال بازکردنِ رسانه…': "Decrypting media...",
    'کلیدهای رمز': "Encryption keys",
    'رسانهٔ رمزشده': "Encrypted media",
    'پیامِ رمزشده': "Encrypted message",
    'این گفت‌وگو هنوز کلید ندارد': "This chat has no key yet",
    'شمارهٔ ایمنی': "Safety number",
    'این عدد را با طرفِ مقابل بسنجید — رویاروی یا با تماسِ صوتی. اگر یکی بود، هیچ‌کس میانِ شما نیست.': "Compare this number with the other person, face to face or over a voice call. If they match, nobody is in between.",
    'تأیید برداشته شود': "Remove verification",
    'یکی بود، تأیید می‌کنم': "They match, mark as verified",
    'تأیید برداشته شد': "Verification removed",
    'این گفت‌وگو تأیید شد': "This chat is verified",
    'شمارهٔ ایمنی خوانده نشد': "Couldn't read the safety number",
    'چت سرّی': "Secret chat",
    'پیام‌ها فقط روی همین دستگاه و دستگاهِ طرفِ مقابل باز می‌شوند. سرور کلید ندارد.': "Messages open only on this device and the other person's. The server holds no keys.",
    'شروع': "Start",
    'یک مخاطب برگزینید': "Pick a contact",
    'گروه سرّی': "Secret group",
    'کانال سرّی': "Secret channel",
    'کلیدِ رمز عوض شد — شمارهٔ ایمنی را دوباره بسنجید': "The encryption key changed. Check the safety number again",
    'کانالِ سرّی': "Secret channel",
    'گروهِ سرّی': "Secret group",
    'پیام‌ها با کلیدِ فرستنده رمز می‌شوند و فقط روی دستگاهِ اعضا باز می‌شوند. سرور کلید ندارد، پس این گفت‌وگو نمی‌تواند عمومی باشد.': "Messages are encrypted with a sender key and open only on members' devices. The server holds no keys, so this chat cannot be public.",

    /* group calls, secret-chat handshake, hold-to-record */
    'تماس گروهی': "Group call",
    'تماس تصویری گروهی': "Group video call",
    'پیوستن به تماس گروهی': "Join the group call",
    'تماس گروهی در جریان است': "Group call in progress",
    'تماس گروهی پایان یافت': "The group call ended",
    'تماس گروهی فقط در گروه و کانال است': "Group calls are only available in groups and channels",
    ' نفر در تماس': " in the call",
    'آغازکننده': "Host",
    'درخواست صحبت': "Raise hand",
    'مدیریت تماس': "Manage call",
    'خروج از تماس': "Leave call",
    'باز کردن میکروفون': "Unmute",
    'حذف از تماس': "Remove from call",
    'بی‌صدا کردن همه': "Mute all",
    'پایان تماس برای همه': "End call for everyone",
    'شما از تماس حذف شدید': "You were removed from the call",
    'میکروفون شما توسط مدیر بسته شد': "An admin muted your microphone",
    'تماس برقرار نشد': "Could not start the call",
    'دسترسی به میکروفون ممکن نشد': "Microphone access failed",
    'دسترسی به دوربین ممکن نشد': "Camera access failed",
    'تماس تصویری روی مسیر ساده ادامه می‌یابد': "The video call continues over the simple relay",
    'در انتظارِ آنلاین شدنِ مخاطب — چتِ سرّی پس از آنلاین شدنِ او آماده می‌شود': "Waiting for your contact to come online — the secret chat will be ready as soon as they are",
    'چتِ سرّی آماده شد': "The secret chat is ready",
    'ویدیو پیام — نگه دار برای ضبط': "Video message — hold to record",
    'پیام صوتی — نگه دار برای ضبط': "Voice message — hold to record",

    /* address book */
    'افزودن به مخاطبین': "Add to contacts",
    'حذف از مخاطبین': "Remove from contacts",
    'به مخاطبین اضافه شد': "Added to contacts",
    'از مخاطبین حذف شد': "Removed from contacts",
    'این شخص در مخاطبین شما نیست': "This person is not in your contacts",
    'بستن این پیشنهاد': "Dismiss this suggestion",
    'در مخاطبین شما هست': "In your contacts",

    /* public chats found by link or name */
    'گفتگوهای عمومی': "Public chats",
    'عضو شدن': "Join",

    /* settings, drawer, wallpaper, audio and story additions */
    'پنل مدیریت': "Admin panel",
    'عبارت بازیابی': "Recovery phrase",
    'بسته‌های نصب‌شده و ساخت بستهٔ تازه': "Installed packs & create new pack",
    'حساب‌ها': "Accounts",
    'تا سه حساب روی این دستگاه': "Up to 3 accounts on this device",
    'اسلایدهای انیمیشنی معرفی برنامه': "Animated feature tour slides",
    'بدون وابستگی، مناسب شبکهٔ محلی': "No dependencies, suitable for LAN",
    'تنظیمات پیشرفته، ایموجی و فونت': "Advanced, Emojis & Fonts",
    'اندازهٔ متن برنامه': "App text size",
    'رفع مشکل نمایش پس از به‌روزرسانی': "Fixes display problems after an update",
    'پیشنهاد پس‌زمینه گفتگو': "Chat Wallpaper Suggestion",
    'برای مشاهده و اعمال روی گفتگو کلیک کنید': "Click to view and apply to this chat",
    'اعمال پس‌زمینه': "Apply Wallpaper",
    'شما یک پس‌زمینه تازه برای این گفتگو تنظیم کردید': "You set a new wallpaper for this chat",
    'یک پس‌زمینه تازه برای این گفتگو پیشنهاد داد': "suggested a new wallpaper for this chat",
    'مشاهده و اعمال پس‌زمینه': "View & Apply Wallpaper",
    'پس‌زمینه برای این گفتگو اعمال شد': "Wallpaper applied to this chat",
    'این کاربر ارسال پیام صوتی را در تنظیمات حریم خصوصی محدود کرده است': "This user has restricted voice messages in privacy settings",
    'این کاربر ارسال پیام صوتی و تصویری را در تنظیمات حریم خصوصی محدود کرده است': "This user has restricted voice and video messages in privacy settings",
    'پشتیبان': "Backup",
    'بازگردانی از پشتیبان': "Restore from backup",
    'که قبلاً گرفته‌اید JSON فایل': "Previously exported JSON file",
    'فایل JSON که قبلاً گرفته‌اید': "Previously exported JSON file",
    'تماس‌ها': "Calls",
    'پاک کردن تاریخچه': "Clear history",
    'بی‌پاسخ': "Missed",
    'رد شده': "Declined",
    'ورودی': "Incoming",
    'خروجی': "Outgoing",
    'صوتی': "Voice",
    'تصویری': "Video",
    'هنوز تماسی نداشته‌اید': "No calls yet",
    'مدیریت کانال': "Manage Channel",
    'مدیریت گروه': "Manage Group",
    'اعضا، اختیارات، لینک‌ها و اقدامات': "Members, rights, links & recent actions",
    'پیشنهاد هوشمند ایموجی': "Smart emoji suggestions",
    'نمایش خودکار ایموجی هنگام نوشتن کلمات کوتاه در ابتدای پیام': "Suggest matching emoji for typed words at start of message",
    'ارسال با شفق قطبی': "Send with Aurora",
    'جستجوی اعضا...': "Search members...",
    'کاربری پیدا نشد': "No members found",
    'حذف نشان کاربر': "Remove user badge",
    'انتخاب نشان برای ': "Choose badge for ",
    'نشان طنز / ویژه کاربری': "Funny / custom user badge",
    'نشان تنظیم شد': "Badge set",
    'نشان حذف شد': "Badge removed",
    'ایموجی‌های متحرک': "Animated emojis",
    'پخش انیمیشن برای ایموجی‌های تکی در پیام‌ها': "Play animations for standalone emojis in messages",
    'پخش انیمیشن برای emojiهای تکی در پیام‌ها': "Play animations for standalone emojis in messages",
    'ثبت‌نام، پاک‌سازی و پشتیبان': "Registration, cleanup and backups",
    'مدیریت سرور': "Server management"
  }

  var ATTRS = ['placeholder', 'title', 'aria-label', 'data-ph']
  var SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1 }

  /* ══════════════════════════════════════════════════════════════════ */
  var LONG_RE = null

  /* تکهٔ جمله است؟ — گیومه، جداکننده، یا فاصلهٔ لبه.
     این کلیدها کوتاه‌اند ولی هیچ‌وقت یک کلمهٔ مستقل نیستند، پس جاروی
     درون‌رشته‌ای باید بشناسدشان. سدِ هشت‌حرفی برای جلوگیری از تطبیقِ
     تصادفیِ کلمه‌های کوتاه است و این‌ها از آن دسته نیستند. */
  function fragment (k) {
    return /[«»·]/.test(k) || /^\s|\s$/.test(k)
  }

  function longRe () {
    if (LONG_RE !== null) return LONG_RE
    try {
      var keys = []
      /* «بستهٔ «» هفت حرف است و پیش‌تر از فهرست بیرون می‌ماند، پس جملهٔ
         «بستهٔ «فلان» حذف شود؟» نیمه‌ترجمه می‌شد: بخشِ دوم انگلیسی و
         ابتدای جمله فارسی. */
      for (var k in EN) if (k.length >= 8 || fragment(k)) keys.push(k)
      /* بلندترین‌ها اول، وگرنه یک عبارتِ کوتاه‌ترِ تودرتو زودتر می‌گیرد و
         جملهٔ بلند نیمه‌ترجمه می‌شود */
      keys.sort(function (a, b) { return b.length - a.length })
      var esc = keys.map(function (s) {
        return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      })
      LONG_RE = esc.length ? new RegExp(esc.join('|'), 'g') : false
    } catch (e) { LONG_RE = false }
    return LONG_RE
  }

  var FA = /[؀-ۿ]/

  /* ══════════════════════════════════════════════════════════════════
     نواحیِ «محتوای کاربر» — هرگز ترجمه نمی‌شوند.

     جاروی درون‌رشته‌ای قدرتمند است و همین خطرناکش می‌کند: متنِ پیامِ خودِ
     کاربر هم فارسی است. اگر کسی بنویسد «ذخیره شد» نباید در حبابِ پیام
     «Saved» شود. پس هر گره‌ای که زیرِ یکی از این‌ها باشد دست‌نخورده می‌ماند:
     حبابِ پیام، کادرِ نوشتن، پیش‌نمایشِ فهرست، نامِ گفتگو، زیرنویسِ رسانه.
     ══════════════════════════════════════════════════════════════════ */
  /* v14.0.87: `.pin-body` از این فهرست بیرون آمد. برچسب‌های ثابتِ رابط
     («پیام سنجاق‌شده»، «این شخص در مخاطبین شما نیست») داخلِ همان ظرف‌اند و
     به همین دلیل در حالت انگلیسی فارسی می‌ماندند. متنِ کاربر در آن ظرف فقط
     `#pin-text` (متن پیامِ سنجاق‌شده) و `#cbar-name` (نامِ طرف) است که
     جداگانه محافظت می‌شوند. */
  var USER_SEL = '.bubble, .msg, #input, .ci-last, .ci-title, #chat-title,' +
    ' .ped-capin, .mv8-cap, .reply-ref, #pin-text, #cbar-name, .author,' +
    ' .quote-body, .fwd, [data-no-i18n], .echo-bubble, .imessage-screen-fx, .sfe-preview-box'

  function userContent (node) {
    try {
      var p = node.nodeType === 1 ? node : node.parentNode
      if (!p || !p.closest) return false
      return !!p.closest(USER_SEL)
    } catch (e) { return false }
  }

  function lookup (t) {
    if (!t) return null
    if (EN[t]) return EN[t]
    var t1 = t.replace(/‌/g, ' ')
    if (EN[t1]) return EN[t1]
    var t2 = t.replace(/\s+/g, '‌')
    if (EN[t2]) return EN[t2]
    var t3 = t.replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    if (EN[t3]) return EN[t3]
    return null
  }

  function tr (s) {
    if (!s) return null
    var t = s.trim()
    if (!t) return null
    var hit = lookup(t)
    /* فاصله‌های دو سر حفظ می‌شوند تا چیدمان به‌هم نریزد */
    if (hit) return s.replace(t, hit)
    /* تطبیقِ کامل نشد: جاروی درون‌رشته‌ای */
    if (!FA.test(t) || t.length > 400) return null
    var re = longRe()
    if (!re) return null
    re.lastIndex = 0
    var out = s.replace(re, function (m) { return lookup(m) || m })
    return out === s ? null : out
  }

  function walk (root) {
    if (lang() !== 'en' || !root) return
    /* ویژگی‌ها */
    try {
      var els = root.nodeType === 1 ? [root] : []
      if (root.querySelectorAll) {
        els = els.concat(Array.prototype.slice.call(
          /* `data-ph` هم اضافه شد: متنِ راهنمای کادرِ نوشتنِ غنی
             (tg24.js) در همین ویژگی می‌نشیند، نه در placeholder، چون
             contenteditable آن را ندارد. بی این، «پیام» فارسی می‌ماند. */
          root.querySelectorAll('[placeholder],[title],[aria-label],[data-ph]')
        ))
      }
      for (var i = 0; i < els.length; i++) {
        var el = els[i]
        if (!el.getAttribute) continue
        /* `data-ph` استثناست.
           `userContent` نواحیِ متنِ کاربر را رد می‌کند و `#input` هم در آن
           فهرست است (متنی که کاربر می‌نویسد نباید ترجمه شود). ولی *متنِ
           راهنمای* همان کادر رابط است، نه محتوای کاربر. بی این استثنا،
           «پیام» فارسی می‌ماند — همان چیزی که در تصویرِ کاربر دیده می‌شد. */
        var skipUser = userContent(el)
        for (var a = 0; a < ATTRS.length; a++) {
          if (skipUser && ATTRS[a] !== 'data-ph') continue
          var v = el.getAttribute(ATTRS[a])
          if (!v) continue
          var nv = tr(v)
          if (nv && nv !== v) el.setAttribute(ATTRS[a], nv)
        }
      }
    } catch (e) {}

    /* گره‌های متنی
       v14.0.87: به‌جای بررسیِ `closest` برای تک‌تکِ گره‌های متنی، خودِ
       عنصرهای محتوای کاربر (حباب، کادرِ نوشتن، …) با همهٔ زیرشاخه‌شان یک‌جا
       کنار گذاشته می‌شوند. در گفتگوهای بلند این جارو چند ده برابر سبک‌تر است. */
    try {
      var hits = []
      var okText = function (n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return false
        var p = n.parentNode
        if (!p || SKIP[p.nodeName] || p.isContentEditable) return false
        /* هر گرهِ فارسی نامزد است، نه فقط تطبیقِ کاملِ فرهنگ. */
        var t = n.nodeValue.trim()
        return !!(EN[t] || FA.test(t))
      }
      if (root.nodeType === 3) {
        if (okText(root) && !userContent(root)) hits.push(root)
      } else if (!(root.nodeType === 1 && (SKIP[root.nodeName] || root.isContentEditable || userContent(root)))) {
        var w = D.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: function (n) {
            if (n.nodeType === 1) {
              if (SKIP[n.nodeName] || n.isContentEditable) return NodeFilter.FILTER_REJECT
              /* محتوای خودِ کاربر ترجمه نمی‌شود — کلِ زیرشاخه رد می‌شود */
              if (n.matches && n.matches(USER_SEL)) return NodeFilter.FILTER_REJECT
              return NodeFilter.FILTER_SKIP
            }
            return okText(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
          }
        })
        var node
        while ((node = w.nextNode())) hits.push(node)
      }
      for (var k = 0; k < hits.length; k++) {
        var nv2 = tr(hits[k].nodeValue)
        if (nv2) hits[k].nodeValue = nv2
      }
    } catch (e) {}
  }

  /* v14.0.87: ناظر دیگر برای هر تغییرِ کوچک کلِ صفحه را جارو نمی‌کند؛
     فقط گره‌های تازه و متن‌های عوض‌شده بررسی می‌شوند. جاروی کامل فقط
     وقتی است که صریحاً خواسته شود (بوت، تغییرِ زبان) یا تغییرات خیلی زیاد باشد. */
  var queued = false
  var fullSweep = false
  var pendRecs = []
  function sweepSoon (recs) {
    if (recs && typeof recs.length === 'number' && typeof recs !== 'string') {
      if (lang() !== 'en') return
      if (!fullSweep) {
        for (var i = 0; i < recs.length; i++) pendRecs.push(recs[i])
        if (pendRecs.length > 600) { fullSweep = true; pendRecs = [] }
      }
    } else {
      fullSweep = true
      pendRecs = []
    }
    if (queued) return
    queued = true
    var run = function () {
      queued = false
      if (fullSweep) { fullSweep = false; pendRecs = []; walk(D.body); return }
      var list = pendRecs
      pendRecs = []
      var done = typeof Set === 'function' ? new Set() : null
      for (var r = 0; r < list.length; r++) {
        var rec = list[r]
        if (rec.type === 'characterData') {
          var tn = rec.target
          if (tn && tn.isConnected && !(done && done.has(tn))) { if (done) done.add(tn); walk(tn) }
          continue
        }
        var add = rec.addedNodes
        /* v14.0.89: grids marked data-no-i18n (the emoji panel's ~1800
           buttons) are skipped as a whole instead of node by node */
        var tg = rec.target
        if (tg && tg.nodeType === 1 && tg.hasAttribute('data-no-i18n')) continue
        for (var j = 0; add && j < add.length; j++) {
          var n = add[j]
          if (!n || !n.isConnected || (n.nodeType !== 1 && n.nodeType !== 3)) continue
          if (done) { if (done.has(n)) continue; done.add(n) }
          walk(n)
        }
      }
    }
    if (W.requestAnimationFrame) W.requestAnimationFrame(run)
    else setTimeout(run, 0)
  }

  /* ناظر یک بار بسته می‌شود و برای همیشه می‌ماند؛ خودِ walk وقتی زبان
     فارسی است بی‌اثر است، پس نگه‌داشتنش هزینه‌ای ندارد و به‌محضِ سوئیچ
     به انگلیسی، گره‌های تازه هم ترجمه می‌شوند. */
  var watching = false
  function watch () {
    if (watching) return
    watching = true
    try {
      new MutationObserver(function (recs) { sweepSoon(recs) }).observe(D.body, { childList: true, subtree: true, characterData: true })
    } catch (e) { watching = false }
  }

  function applyDir () {
    var en = lang() === 'en'
    try {
      D.documentElement.setAttribute('lang', en ? 'en' : 'fa')
      D.documentElement.setAttribute('dir', en ? 'ltr' : 'rtl')
      D.body.classList.toggle('lang-en', en)
      /* چند جای رابط `direction: rtl` سخت‌کد دارند (ویرایشگرِ عکس،
         صفحهٔ ورود). با `dir` روی html آن‌ها قرینه نمی‌شوند، پس همان‌جا
         کلاس هم می‌گذاریم و CSS با `body.lang-en` اصلاحشان می‌کند. */
      D.documentElement.classList.toggle('lang-en', en)
    } catch (e) {}
  }

  function setLang (v) {
    /* `system` انتخاب را پاک می‌کند تا از این پس زبانِ دستگاه حرفِ آخر باشد */
    if (v === 'system' || v === '') {
      try { if (LS) LS.removeItem(KEY) } catch (e) {}
      W.location.reload()
      return
    }
    var want = v === 'en' ? 'en' : 'fa'
    try { if (LS) LS.setItem(KEY, want) } catch (e) {}
    /* بازگشت به فارسی نیازِ بارگذاریِ تازه دارد: متن‌های ترجمه‌شده در DOM
       نشسته‌اند و فرهنگِ برعکس نداریم. رفتنِ به انگلیسی درجا انجام می‌شود. */
    applyDir()
    if (want === 'en') {
      /* سوئیچ ساخته می‌شد (و رابط بلافاصله بازسازی می‌شود) فارسی می‌ماند. */
      watch()
      walk(D.body)
      /* رابط پس از سوئیچ بازسازی می‌شود؛ دو جاروی تأخیری تورِ ایمنی‌اند */
      setTimeout(sweepSoon, 60)
      setTimeout(sweepSoon, 400)
      setTimeout(sweepSoon, 1200)
      return
    }
    W.location.reload()
  }

  function boot () {
    applyDir()
    watch()
    if (lang() !== 'en') return
    walk(D.body)
    /* تورِ ایمنی برای گره‌هایی که با تأخیر ساخته می‌شوند */
    setTimeout(sweepSoon, 900)
    setTimeout(sweepSoon, 2600)
  }

  W.I18N = {
    lang: lang,
    setLang: setLang,
    /* `pick` انتخابِ ذخیره‌شده است ('' یعنی پیروی از سیستم) و `system` زبانی
       که دستگاه اعلام می‌کند — صفحهٔ تنظیمات هر دو را برای نشان دادنِ گزینهٔ
       «خودکار» لازم دارد. */
    pick: function () {
      try {
        var s = LS && LS.getItem(KEY)
        return (s === 'en' || s === 'fa') ? s : ''
      } catch (e) { return '' }
    },
    system: systemLang,
    t: function (s) {
      if (lang() !== 'en' || !s) return s
      return lookup(String(s).trim()) || tr(s) || EN[s] || s
    },
    sweep: function () { walk(D.body) },
    dict: EN
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot)
  else boot()
})(window, document)
