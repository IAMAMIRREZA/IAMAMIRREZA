#!/bin/sh
# =====================================================================
#  انتشارِ یک‌مرحله‌ایِ نسخهٔ کلاودفلر (Workers + D1 + KV/R2)
#
#  همان کارهایی که README دستی توضیح می‌دهد، به‌ترتیب و بی‌سؤال:
#     ورود → ساختِ D1 (اگر نبود) → اجرای schema → کلیدِ توکن → deploy
#
#  اجرا:  sh worker/deploy.sh            انتشارِ کامل
#         sh worker/deploy.sh --dev      اجرای محلی روی 8787
#         sh worker/deploy.sh --schema   فقط جدول‌ها را بساز/به‌روز کن
#
#  پیش‌نیاز: Node و npx (خودِ wrangler لازم نیست از قبل نصب باشد؛ با npx
#  اجرا می‌شود تا نسخهٔ سراسری کسی خراب نشود).
# =====================================================================
set -eu

DB_NAME="messenger-chat-db"
SELF_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
MODE="deploy"
case "${1:-}" in
  --dev)    MODE="dev" ;;
  --schema) MODE="schema" ;;
  '')       ;;
  *)        printf 'گزینه‌ها: --dev | --schema\n' >&2; exit 1 ;;
esac

log ()  { printf '%s\n' "$*"; }
step () { printf '\n==> %s\n' "$*"; }
die ()  { printf '\n[خطا] %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || die "Node پیدا نشد. برای نسخهٔ کلاودفلر Node لازم است: sh install/install.sh --run یکی می‌آورد، یا از nodejs.org نصب کنید."
command -v npx  >/dev/null 2>&1 || die "npx پیدا نشد (همراهِ Node می‌آید)"

cd "$SELF_DIR"
[ -f wrangler.toml ] || die "wrangler.toml پیدا نشد؛ این اسکریپت باید داخلِ worker/ بماند"

wr () { npx --yes wrangler@latest "$@"; }

if [ "$MODE" = dev ]; then
  step "اجرای محلی — http://127.0.0.1:8787"
  exec npx --yes wrangler@latest dev
fi

step "ورود به حسابِ کلاودفلر"
if wr whoami >/dev/null 2>&1; then log "   از قبل وارد شده‌اید"
else wr login; fi

step "پایگاهِ دادهٔ D1"
if wr d1 info "$DB_NAME" >/dev/null 2>&1; then
  log "   $DB_NAME موجود است"
else
  log "   ساختِ $DB_NAME ..."
  wr d1 create "$DB_NAME" || die "ساختِ D1 نشد"
  log ""
  log "   [مهم] شناسهٔ چاپ‌شدهٔ بالا را در wrangler.toml جای database_id بگذارید،"
  log "         بعد همین اسکریپت را دوباره اجرا کنید."
  exit 0
fi

step "ساختِ جدول‌ها (schema.sql)"
wr d1 execute "$DB_NAME" --remote --file=./schema.sql --yes >/dev/null \
  || die "اجرای schema.sql نشد"
log "   انجام شد"
if [ "$MODE" = schema ]; then exit 0; fi

step "کلیدِ امضای توکن"
if wr secret list 2>/dev/null | grep -q TOKEN_SECRET; then
  log "   TOKEN_SECRET از قبل ثبت شده"
else
  log "   یک رشتهٔ تصادفی ثبت می‌شود (روی صفحه چاپ نمی‌شود)"
  node -e 'process.stdout.write(require("crypto").randomBytes(48).toString("hex"))' \
    | wr secret put TOKEN_SECRET
fi

step "انتشار"
wr deploy

step "تمام شد"
log "   نشانیِ workers.dev را بالا می‌بینید؛ همان را در اپِ اندروید"
log "   به‌عنوان «آدرس سرور» بدهید."
log ""
log "   لاگِ زنده:  npx wrangler tail"
