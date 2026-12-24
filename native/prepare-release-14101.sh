#!/usr/bin/env bash
# Run only in a staging copy. Requires the original release key; never creates one.
set -euo pipefail
cd "$(dirname "$0")"
root=$(cd .. && pwd)
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
[ -n "$sdk" ] || { echo 'Set ANDROID_HOME or ANDROID_SDK_ROOT.' >&2; exit 1; }
buildtools="$sdk/build-tools/34.0.0"
[ -x "$buildtools/apksigner" ] && [ -x "$buildtools/aapt" ] || { echo 'Android build-tools 34.0.0 required.' >&2; exit 1; }
[ -f release.keystore ] && [ -f keystore.properties ] || { echo 'Original release.keystore and keystore.properties are required.' >&2; exit 1; }
bash ./gradlew --no-daemon :app:assembleRelease
apk=app/build/outputs/apk/release/app-release.apk
old="$root/public/dlist/messenger-native.apk"
[ -f "$apk" ] && [ -f "$old" ] || { echo 'Release APK or current reference APK not found.' >&2; exit 1; }
badging=$("$buildtools/aapt" dump badging "$apk" | head -1)
[[ "$badging" == *"name='ir.local.messenger'"* && "$badging" == *"versionCode='14101'"* && "$badging" == *"versionName='14.1.1'"* ]] || { echo 'Wrong package or version in APK.' >&2; exit 1; }
cert() { "$buildtools/apksigner" verify --print-certs "$1" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p'; }
newcert=$(cert "$apk"); oldcert=$(cert "$old")
[ -n "$newcert" ] && [ "$newcert" = "$oldcert" ] || { echo 'Release signing certificate differs from current distributed APK.' >&2; exit 1; }
# Ensure updater markers are exactly as expected before modifying files.
python3 - "$root" --check <<'PY'
from pathlib import Path
import sys, re
root=Path(sys.argv[1])
for path in [root/'server.js',root/'worker/src/index.js']:
 s=path.read_text(); begin=s.index("if (p === '/api/app/update'"); end=begin+re.search(r"\n\s*\}\)", s[begin:]).end(); block=s[begin:end]
 if "version: '14.0.91'" not in block or 'versionCode: 14091' not in block: raise SystemExit('Unexpected updater state: '+str(path))
PY
for dest in "$root/public/dlist/messenger-native.apk" "$root/app/public/dlist/messenger-native.apk" "$root/app/dlist/messenger-native.apk" "$root/native/dist/messenger-native.apk"; do
 mkdir -p "$(dirname "$dest")"; cp "$apk" "$dest.new"; mv "$dest.new" "$dest"
done
python3 - "$root" <<'PY'
from pathlib import Path
import sys, re
root=Path(sys.argv[1])
for path in [root/'server.js',root/'worker/src/index.js']:
 s=path.read_text(); begin=s.index("if (p === '/api/app/update'"); end=begin+re.search(r"\n\s*\}\)", s[begin:]).end(); b=s[begin:end]
 b=b.replace("version: '14.0.91'", "version: '14.1.1'",1).replace('versionCode: 14091','versionCode: 14101',1)
 b=re.sub(r"whatsNew: '[^']*'", lambda _: "whatsNew: '• معرفی ویژگی‌های تازه\\n• حرکت نرم‌تر انتخاب و پروفایل'", b, count=1)
 b=re.sub(r"whatsNewEn: '[^']*'", lambda _: "whatsNewEn: '• Refreshed feature tour\\n• Smoother selection and profile transitions'", b, count=1)
 s=s[:begin]+b+s[end:]; tmp=path.with_suffix(path.suffix+'.new');tmp.write_text(s);tmp.replace(path)
PY
echo 'Signed release staged and verified. Deploy Worker and Node separately after review.'
