-- ریست سراسری پیام‌ها و چت‌ها
-- حساب‌های کاربران (جدول users) دست نمی‌خورد.
-- قبل از اجرا: یک پشتی‌گیری بگیرید! این کار غیرقابل‌بازگشت است.

DELETE FROM messages;
DELETE FROM reads;
DELETE FROM prefs;
DELETE FROM members;
DELETE FROM chats;

