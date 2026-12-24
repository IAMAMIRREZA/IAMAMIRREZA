#!/usr/bin/env bash
# Re-applies the whole of round 7 to a freshly unpacked tree.
#
#   unzip -q -o messenger-fixed-full-12.zip -d /data
#   bash /data/app/tools/round7/apply.sh
#
# Every script is idempotent: an already applied patch is reported as absent
# and skipped, so running this twice is harmless.
set -u
cd "$(dirname "$0")"
for s in r7w.py r7i.py r7a.py; do
  if [ -f "$s" ]; then
    echo "=== $s ==="
    python3 "$s" || echo "($s reported failures, review the output above)"
  fi
done
echo "=== build ==="
python3 build.py
