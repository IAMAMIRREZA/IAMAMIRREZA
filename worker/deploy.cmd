@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem =====================================================================
rem   انتشارِ نسخهٔ کلاودفلر از ویندوز — همتای worker\deploy.sh
rem   دو بار کلیک کافی است. wrangler با npx اجرا می‌شود، پس لازم نیست
rem   از قبل نصب باشد.
rem =====================================================================

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [خطا] Node.js پیدا نشد. از nodejs.org نصبش کنید.
  pause
  exit /b 1
)

echo.
echo ==^> ورود به حسابِ کلاودفلر
call npx --yes wrangler@latest whoami >nul 2>&1
if errorlevel 1 call npx --yes wrangler@latest login

echo.
echo ==^> ساختِ جدول‌ها (schema.sql)
call npx --yes wrangler@latest d1 execute messenger-chat-db --remote --file=./schema.sql --yes
if errorlevel 1 (
  echo.
  echo [خطا] اجرای schema نشد. اگر پایگاهِ داده ساخته نشده:
  echo        npx wrangler d1 create messenger-chat-db
  echo    و شناسهٔ چاپ‌شده را در wrangler.toml جای database_id بگذارید.
  pause
  exit /b 1
)

echo.
echo ==^> انتشار
call npx --yes wrangler@latest deploy
if errorlevel 1 (
  echo.
  echo [خطا] انتشار نشد.
  pause
  exit /b 1
)

echo.
echo ==^> تمام شد
echo    نشانیِ workers.dev بالا چاپ شده؛ همان را در اپِ اندروید بدهید.
echo    لاگِ زنده:  npx wrangler tail
pause
