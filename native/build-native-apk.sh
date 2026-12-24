#!/usr/bin/env bash
# =====================================================================
#  ساخت APK نیتیو — بدون اندروید استودیو، بدون Gradle از پیش نصب‌شده
#  پیش‌نیاز: فقط Java 17
#  اجرا:   bash build-native-apk.sh
# =====================================================================
set -eu
cd "$(dirname "$0")"

SDK="${ANDROID_SDK_ROOT:-$HOME/android-sdk}"
GRADLE_VER="8.7"
CMDLINE_VER="11076708"
GHOST="dl.google.com"
GRHOST="services.gradle.org"

say () { printf "\n\033[1;36m==> %s\033[0m\n" "$1"; }

say "بررسی Java"
command -v java >/dev/null && command -v javac >/dev/null || { echo "A complete JDK 17 is required (java and javac)."; exit 1; }
java -version 2>&1 | head -1

# ---------- Android SDK ----------
if [ ! -d "$SDK/platforms/android-34" ]; then
  say "دریافت Android SDK (فقط ابزار خط فرمان، حدود ۱۲۰ مگابایت)"
  mkdir -p "$SDK/cmdline-tools"
  T=$(mktemp -d)
  curl -fL --connect-timeout 15 --max-time 600 -o "$T/t.zip" "https://$GHOST/android/repository/commandlinetools-linux-${CMDLINE_VER}_latest.zip"
  unzip -q "$T/t.zip" -d "$T"
  rm -rf "$SDK/cmdline-tools/latest"
  mv "$T/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$T"
  export PATH="$SDK/cmdline-tools/latest/bin:$PATH"
  yes | sdkmanager --licenses >/dev/null 2>&1 || true
  sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0" >/dev/null
fi

export ANDROID_SDK_ROOT="$SDK"
export ANDROID_HOME="$SDK"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$PATH"
echo "sdk.dir=$SDK" > local.properties

# ---------- Gradle ----------
GRADLE_HOME="$HOME/.gradle-dist/gradle-${GRADLE_VER}"
if [ ! -x "$GRADLE_HOME/bin/gradle" ]; then
  say "دریافت Gradle ${GRADLE_VER}"
  mkdir -p "$HOME/.gradle-dist"
  T=$(mktemp -d)
  curl -fL --connect-timeout 15 --max-time 600 -o "$T/g.zip" "https://$GRHOST/distributions/gradle-${GRADLE_VER}-bin.zip"
  unzip -q "$T/g.zip" -d "$HOME/.gradle-dist"
  rm -rf "$T"
fi
GRADLE="$GRADLE_HOME/bin/gradle"

# ---------- کلید امضا ----------
# Signing credentials are private installation state. Preserve them exactly.
[ -f release.keystore ] && [ -f keystore.properties ] || {
  echo "Original release.keystore and keystore.properties are required. Restore your signing backup; no replacement key was generated."
  exit 1
}

# ---------- ساخت ----------
say "ساخت APK نهایی"
"$GRADLE" :app:assembleRelease --no-daemon

OUT="app/build/outputs/apk/release/app-release.apk"
[ -f "$OUT" ] || { echo "Signed release APK was not produced."; exit 1; }
mkdir -p dist
cp "$OUT" dist/messenger-native.apk

say "آماده شد"
ls -lh dist/messenger-native.apk
echo
echo "نصب با کابل:  adb install -r dist/messenger-native.apk"
echo "یا فایل را روی گوشی کپی کنید و بزنید نصب."
