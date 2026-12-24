@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"

rem =====================================================================
rem   ساخت APK نیتیو روی ویندوز
rem   پیش‌نیاز: فقط Java 17
rem   اجرا: دوبار کلیک روی همین فایل
rem =====================================================================

set "SDK=%USERPROFILE%\android-sdk"
set "GRADLE_VER=8.7"
set "CMDLINE_VER=11076708"
set "GHOST=dl.google.com"
set "GRHOST=services.gradle.org"
set "GRADLE_DIR=%USERPROFILE%\.gradle-dist"

echo.
echo ==^> بررسی Java
where java >nul 2>&1
if errorlevel 1 (
  echo.
  echo [خطا] Java پیدا نشد.
  echo از adoptium.net نسخهٔ Temurin 17 را نصب کنید و دوباره امتحان کنید.
  pause
  exit /b 1
)
java -version

rem ---------- Android SDK ----------
if not exist "%SDK%\platforms\android-34" (
  echo.
  echo ==^> دریافت Android SDK ، حدود 120 مگابایت
  if not exist "%SDK%\cmdline-tools" mkdir "%SDK%\cmdline-tools"
  set "TMPZ=%TEMP%\cmdtools.zip"
  curl -fL --connect-timeout 15 --max-time 600 -o "!TMPZ!" "https://%GHOST%/android/repository/commandlinetools-win-%CMDLINE_VER%_latest.zip"
  if errorlevel 1 (
    echo [خطا] دانلود نشد. اتصال اینترنت را بررسی کنید.
    pause
    exit /b 1
  )
  tar -xf "!TMPZ!" -C "%SDK%\cmdline-tools"
  if exist "%SDK%\cmdline-tools\latest" rmdir /s /q "%SDK%\cmdline-tools\latest"
  move "%SDK%\cmdline-tools\cmdline-tools" "%SDK%\cmdline-tools\latest" >nul
  del "!TMPZ!"

  echo ==^> پذیرش لایسنس‌ها و نصب اجزا
  call "%SDK%\cmdline-tools\latest\bin\sdkmanager.bat" --licenses < nul >nul 2>&1
  echo y| call "%SDK%\cmdline-tools\latest\bin\sdkmanager.bat" --licenses >nul 2>&1
  call "%SDK%\cmdline-tools\latest\bin\sdkmanager.bat" "platform-tools" "platforms;android-34" "build-tools;34.0.0"
)

set "ANDROID_SDK_ROOT=%SDK%"
set "ANDROID_HOME=%SDK%"

rem مسیر SDK باید با اسلش رو به جلو نوشته شود
set "SDKESC=%SDK:\=/%"
> local.properties echo sdk.dir=%SDKESC%

rem ---------- Gradle ----------
set "GRADLE=%GRADLE_DIR%\gradle-%GRADLE_VER%\bin\gradle.bat"
if not exist "%GRADLE%" (
  echo.
  echo ==^> دریافت Gradle %GRADLE_VER%
  if not exist "%GRADLE_DIR%" mkdir "%GRADLE_DIR%"
  set "TMPG=%TEMP%\gradle.zip"
  curl -fL --connect-timeout 15 --max-time 600 -o "!TMPG!" "https://%GRHOST%/distributions/gradle-%GRADLE_VER%-bin.zip"
  if errorlevel 1 (
    echo [خطا] دانلود Gradle نشد.
    pause
    exit /b 1
  )
  tar -xf "!TMPG!" -C "%GRADLE_DIR%"
  del "!TMPG!"
)

rem ---------- کلید امضا ----------
rem Preserve original signing identity; never rewrite credential properties.
if not exist "release.keystore" (
  echo Original release.keystore is missing. Restore the signing backup.
  exit /b 1
)
if not exist "keystore.properties" (
  echo Original keystore.properties is missing. Restore the signing backup.
  exit /b 1
)

rem ---------- تست دسترسی به مخزن‌ها ----------
echo.
echo ==^> تست دسترسی به مخزن‌های کتابخانه
set "AGP=com/android/application/com.android.application.gradle.plugin/8.5.2/com.android.application.gradle.plugin-8.5.2.pom"
set "OKREPO="

for %%R in (
  "https://maven.myket.ir"
  "https://maven.aliyun.com/repository/gradle-plugin"
  "https://maven.aliyun.com/repository/google"
  "https://dl.google.com/dl/android/maven2"
) do (
  for /f %%C in ('curl -s -o nul -m 25 -w "%%{http_code}" "%%~R/!AGP!"') do (
    echo    %%C  %%~R
    if "%%C"=="200" if not defined OKREPO set "OKREPO=%%~R"
  )
)

if not defined OKREPO (
  echo.
  echo [خطا] هیچ مخزنی در دسترس نیست.
  echo همهٔ کدهای بالا باید 200 باشند؛ 000 یعنی مسدود یا قطع.
  echo راه حل: وی پی ان را روشن کنید و دوباره امتحان کنید.
  echo.
  pause
  exit /b 1
)

echo.
echo    مخزن سالم: !OKREPO!

rem ---------- ساخت ----------
echo.
echo ==^> ساخت APK نهایی ، بار اول چند دقیقه طول می‌کشد
call "%GRADLE%" :app:assembleRelease --no-daemon --stacktrace > build-log.txt 2>&1
set "RC=%ERRORLEVEL%"
type build-log.txt

if not "%RC%"=="0" (
  echo.
  echo [خطا] بیلد شکست خورد.
  echo لاگ کامل در فایل build-log.txt ذخیره شد.
  echo همان فایل را باز کنید و متنش را بفرستید.
  echo.
  pause
  exit /b 1
)

if not exist dist mkdir dist
if not exist "app\build\outputs\apk\release\app-release.apk" (
  echo Signed release APK was not produced. Check build-log.txt.
  exit /b 1
)
copy /y "app\build\outputs\apk\release\app-release.apk" "dist\messenger-native.apk" >nul

echo.
echo ==^> آماده شد
dir dist\messenger-native.apk
echo.
echo فایل APK در پوشهٔ native\dist است.
echo آن را روی گوشی کپی کنید و بزنید نصب.
echo.
pause
