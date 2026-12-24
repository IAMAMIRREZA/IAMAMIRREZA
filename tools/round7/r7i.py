# -*- coding: utf-8 -*-
"""English for the management panel and the mini player.

The table that carried these entries was lost when the sandbox rolled back,
so the panel would have rendered Persian labels while the rest of the
interface was English. A backup is taken first and the file is restored if
the result is not clean UTF-8, because a damaged dictionary is far worse
than a missing translation.
"""
import io
import re
import shutil
import sys

I18N = '/data/app/public/i18n.js'
ANCHOR = u'var EN = {'

PAIRS = [
    # rights an administrator can hold
    (u'تغییر اطلاعات گفتگو', u'Change chat info'),
    (u'ارسال پیام', u'Send messages'),
    (u'ویرایش پیام دیگران', u'Edit messages of others'),
    (u'حذف پیام دیگران', u'Delete messages of others'),
    (u'حذف و محدود کردن اعضا', u'Remove and restrict members'),
    (u'افزودن عضو و ساخت لینک', u'Add members and create links'),
    (u'سنجاق کردن پیام', u'Pin messages'),
    (u'مدیریت تماس گروهی', u'Manage group calls'),
    (u'افزودن مدیر جدید', u'Add new admins'),
    (u'ارسال ناشناس', u'Send anonymously'),
    # rights every member has by default
    (u'ارسال عکس، فیلم و فایل', u'Send photos, videos and files'),
    (u'ارسال استیکر و گیف', u'Send stickers and GIFs'),
    (u'ارسال نظرسنجی', u'Send polls'),
    (u'پیش‌نمایش پیوند', u'Link previews'),
    (u'افزودن عضو', u'Add members'),
    # audit log
    (u'مدیر شد', u'was promoted to admin'),
    (u'از مدیریت برداشته شد', u'was dismissed as admin'),
    (u'حذف و مسدود شد', u'was removed and banned'),
    (u'حذف شد', u'was removed'),
    (u'رفع مسدودی شد', u'was unbanned'),
    (u'محدود شد', u'was restricted'),
    (u'محدودیت برداشته شد', u'had restrictions lifted'),
    (u'لینک تازه ساخته شد', u'a new link was created'),
    (u'لینک باطل شد', u'a link was revoked'),
    (u'لینک پاک شد', u'a link was deleted'),
    (u'لینک ویرایش شد', u'a link was edited'),
    (u'درخواست پذیرفته شد', u'a join request was approved'),
    (u'درخواست رد شد', u'a join request was declined'),
    # durations
    (u'همیشه', u'Forever'),
    (u'خاموش', u'Off'),
    (u'۱۰ ثانیه', u'10 seconds'),
    (u'۳۰ ثانیه', u'30 seconds'),
    (u'۱ دقیقه', u'1 minute'),
    (u'۵ دقیقه', u'5 minutes'),
    (u'۱۵ دقیقه', u'15 minutes'),
    (u'۱ ساعت', u'1 hour'),
    (u'۱ روز', u'1 day'),
    (u'۱ هفته', u'1 week'),
    (u'۱ ماه', u'1 month'),
    (u'بی‌نهایت', u'Unlimited'),
    (u'بی‌پایان', u'Never'),
    # panel chrome
    (u'مدیریت اعضا و اختیارات', u'Manage members and rights'),
    (u'اعضا', u'Members'),
    (u'مدیران', u'Admins'),
    (u'حذف‌شده‌ها', u'Removed'),
    (u'درخواست‌ها', u'Requests'),
    (u'لینک‌های دعوت', u'Invite links'),
    (u'دسترسی اعضا', u'Member permissions'),
    (u'اقدامات اخیر', u'Recent actions'),
    (u'سازنده', u'Owner'),
    (u'مدیر', u'Admin'),
    (u'عضو', u'Member'),
    (u'محدود شده', u'Restricted'),
    (u'همهٔ اختیارات', u'All rights'),
    (u'ویرایش اختیارات', u'Edit rights'),
    (u'ارتقا به مدیر', u'Promote to admin'),
    (u'سلب مدیریت', u'Dismiss as admin'),
    (u'عنوان دلخواه', u'Custom title'),
    (u'مدت محدودیت', u'Restriction length'),
    (u'اعمال محدودیت', u'Apply restriction'),
    (u'برداشتن محدودیت', u'Lift restriction'),
    (u'حذف و مسدود کردن', u'Remove and ban'),
    (u'فقط حذف، بی‌مسدودی', u'Remove without banning'),
    (u'کسی حذف نشده است', u'Nobody has been removed'),
    (u'رفع مسدودی', u'Unban'),
    (u'بازگرداندن به گفتگو', u'Bring back to the chat'),
    (u'درخواست‌های عضویت', u'Join requests'),
    (u'پذیرش', u'Approve'),
    (u'رد', u'Decline'),
    (u'ساخت لینک تازه', u'Create a new link'),
    (u'نام لینک', u'Link name'),
    (u'سقف تعداد عضو', u'Member limit'),
    (u'مدت اعتبار', u'Expires after'),
    (u'تأیید مدیر پیش از عضویت', u'Admin approval before joining'),
    (u'باطل کردن', u'Revoke'),
    (u'پاک کردن', u'Delete'),
    (u'حالت آهسته', u'Slow mode'),
    (u'هنوز اقدامی ثبت نشده', u'No actions recorded yet'),
    (u'ذخیره اختیارات', u'Save rights'),
    (u'بازگشت', u'Back'),
    (u'در حال بارگذاری…', u'Loading…'),
    (u'کپی شد', u'Copied'),
    (u'لینک اصلی', u'Primary link'),
    (u'اعضای این گفتگو خصوصی است', u'The member list of this chat is private'),
    (u'عضوی یافت نشد', u'No members found'),
    # mini player
    (u'پخش در پنجرهٔ کوچک', u'Play in mini player'),
    (u'اندازه', u'Size'),
    (u'این رسانه فقط در همین گفتگو باز می‌شود', u'This media only opens inside its own chat'),
    # messages the server sends back
    (u'گفتگو یافت نشد', u'Chat not found'),
    (u'اجازه ندارید', u'You do not have permission'),
    (u'کاربر عضو نیست', u'That person is not a member'),
    (u'این کار روی سازنده ممکن نیست', u'This cannot be done to the owner'),
    (u'در کانال عمومی ممکن نیست', u'Not possible in the public channel'),
    (u'حداقل یک اختیار انتخاب کنید', u'Choose at least one right'),
    (u'فقط برای گروه و کانال', u'Groups and channels only'),
    (u'لینک یافت نشد', u'Link not found'),
    (u'درخواستی یافت نشد', u'No such request'),
    (u'این لینک دیگر کار نمی‌کند', u'This link no longer works'),
    (u'شما از این گفتگو محروم شده‌اید', u'You have been banned from this chat'),
    (u'درخواست شما ثبت شد و در انتظار تأیید مدیر است', u'Your request was sent and is waiting for an admin'),
]

src = io.open(I18N, encoding='utf-8', newline='').read()
if src.count(ANCHOR) != 1:
    print('FAILED: anchor (%d matches)' % src.count(ANCHOR))
    sys.exit(1)

have = set(re.findall(r"'((?:[^'\\]|\\.)*)'\s*:", src))
have |= set(re.findall(r'"((?:[^"\\]|\\.)*)"\s*:', src))

lines = []
skipped = 0
for fa, en in PAIRS:
    if fa in have or u"'" in fa or u"'" in en:
        skipped += 1
        continue
    have.add(fa)
    lines.append(u"  '%s': '%s'," % (fa, en))

if not lines:
    print('FAILED: none (nothing to add, %d already present)' % skipped)
    sys.exit(0)

shutil.copyfile(I18N, I18N + '.r7bak')
block = u'\n  /* Round 6 restored: management, rights, audit log, mini player. */\n' + u'\n'.join(lines)
out = src.replace(ANCHOR, ANCHOR + block, 1)
io.open(I18N, 'w', encoding='utf-8', newline='').write(out)

back = io.open(I18N, encoding='utf-8', newline='').read()
if back.count(u'\ufffd'):
    shutil.copyfile(I18N + '.r7bak', I18N)
    print('FAILED: replacement characters appeared, file restored')
    sys.exit(1)

print('OK    %d entries added, %d already present' % (len(lines), skipped))
print('FAILED: none')
