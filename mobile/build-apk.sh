#!/usr/bin/env bash
# =============================================================
#  ساخت APK بدون اندروید استودیو — کاملاً خط فرمان
#  پیش‌نیاز: Node.js 18+ و Java 17
#  اجرا:  bash build-apk.sh
# =============================================================
set -e
cd "$(dirname "$0")"

SDK="${ANDROID_SDK_ROOT:-$HOME/android-sdk}"
CMDLINE_VER="11076708"   # command line tools — فقط ~120 مگابایت، نه ۱ گیگ استودیو

say () { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }

# ---------- 1) بررسی پیش‌نیازها ----------
say "بررسی پیش‌نیازها"
command -v node >/dev/null || { echo "Node.js نصب نیست"; exit 1; }
command -v java >/dev/null || { echo "Java 17 نصب نیست"; exit 1; }
JV=$(java -version 2>&1 | head -1)
echo "node $(node -v) | $JV"

# ---------- 2) نصب SDK در صورت نیاز ----------
if [ ! -d "$SDK/platform-tools" ]; then
  say "دریافت Android SDK (فقط ابزار خط فرمان، بدون استودیو)"
  mkdir -p "$SDK/cmdline-tools"
  TMP=$(mktemp -d)
  GHOST="dl.google.com"
  curl -L -o "$TMP/t.zip" \
    "https://$GHOST/android/repository/commandlinetools-linux-${CMDLINE_VER}_latest.zip"
  unzip -q "$TMP/t.zip" -d "$TMP"
  rm -rf "$SDK/cmdline-tools/latest"
  mv "$TMP/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$TMP"
fi

export ANDROID_SDK_ROOT="$SDK"
export ANDROID_HOME="$SDK"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$PATH"

say "پذیرش مجوزها و نصب بسته‌ها"
yes | sdkmanager --licenses >/dev/null 2>&1 || true
sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0" >/dev/null

# ---------- 3) وابستگی‌ها و همگام‌سازی کلاینت ----------
say "نصب وابستگی‌ها"
[ -d node_modules ] || npm install

say "کپی کلاینت وب در www"
node scripts/copy-web.js

if [ ! -d android ]; then
  say "ساخت پروژهٔ اندروید"
  npx cap add android
fi
npx cap sync android

# ---------- 4) کلید امضا ----------
KS="$PWD/release.keystore"
if [ ! -f "$KS" ]; then
  say "ساخت کلید امضا (۱۰ ساله)"
  keytool -genkeypair -v -keystore "$KS" \
    -alias messenger -keyalg RSA -keysize 2048 -validity 3650 \
    -storepass messenger123 -keypass messenger123 \
    -dname "CN=Messenger, OU=Local, O=Local, L=Tehran, C=IR"
fi

# ---------- 5) ساخت خروجی ----------
say "ساخت APK نهایی (release)"
cd android
cat > keystore.properties <<EOF
storeFile=$KS
storePassword=messenger123
keyAlias=messenger
keyPassword=messenger123
EOF
chmod +x gradlew
./gradlew assembleRelease --no-daemon

OUT=$(find app/build/outputs/apk -name '*.apk' | head -1)
cd ..
mkdir -p dist
cp "$OUT" dist/messenger.apk

say "آماده شد: mobile/dist/messenger.apk"
ls -lh dist/messenger.apk
echo
echo "نصب روی گوشی متصل با USB:  adb install -r dist/messenger.apk"
echo "یا فایل را مستقیم روی گوشی کپی کنید و بزنید نصب."
