@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

rem =====================================================================
rem   نصابِ پیام‌رسان روی ویندوز — همین فایل را دو بار کلیک کنید.
rem   کارِ اصلی در install.ps1 است؛ این فایل فقط دسترسیِ مدیر می‌گیرد و
rem   ExecutionPolicy را دور می‌زند تا کاربر با هیچ خطایی روبه‌رو نشود.
rem =====================================================================

rem ---------- دسترسی مدیر (برای سرویس و فایروال) ----------
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo برای نصبِ سرویس و بازکردنِ پورت، یک‌بار دسترسی مدیر لازم است.
  echo پنجرهٔ تأیید ویندوز را قبول کنید...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
if errorlevel 1 (
  echo.
  echo [خطا] نصب کامل نشد.
)
pause
