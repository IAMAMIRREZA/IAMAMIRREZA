#!/bin/sh
# =====================================================================
#  نصابِ یک‌مرحله‌ایِ پیام‌رسان — لینوکس (سرور و دسکتاپ) و مک‌او‌اس
#
#  هیچ پیش‌نیازی جز یک پوسته و curl/wget ندارد: اگر Node نبود، نسخهٔ
#  قابل‌حملش را کنارِ خودِ پروژه باز می‌کند (بدون root، بدون apt، بدون
#  دست‌زدن به Nodeِ سیستم). پروژه هیچ پکیج npm نمی‌خواهد، پس همین کافی است.
#
#  اجرا:
#     sh install/install.sh                # منویِ تعاملی
#     sudo sh install/install.sh --server  # سرویسِ همیشه‌روشنِ systemd
#     sh install/install.sh --desktop      # میان‌بر روی همین کامپیوتر
#     sh install/install.sh --run          # فقط همین حالا بالا بیاور
#     sudo sh install/install.sh --uninstall
# =====================================================================
set -eu

NODE_LINES="v22.x v20.x"
NODE_MIN=18
PORT="${PORT:-3000}"
MODE=""
PREFIX=""
SVC_USER=""
SVC_NAME="messenger"

SELF_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SRC_DIR=$(CDPATH= cd -- "$SELF_DIR/.." && pwd)

# ---------------------------- ابزار ----------------------------------

log ()  { printf '%s\n' "$*"; }
step () { printf '\n==> %s\n' "$*"; }
warn () { printf '   [هشدار] %s\n' "$*" >&2; }
die ()  { printf '\n[خطا] %s\n' "$*" >&2; exit 1; }
have () { command -v "$1" >/dev/null 2>&1; }

usage () {
  cat <<'USAGE'
گزینه‌ها:
  --server            نصب به‌عنوان سرویسِ همیشه‌روشن (systemd، نیاز به root)
  --desktop           نصب روی کامپیوترِ شخصی + میان‌بر
  --run               بدون نصب، همین حالا اجرا کن
  --uninstall         حذفِ سرویس و میان‌برها (داده‌ها دست‌نخورده می‌مانند)
  --dir <مسیر>        مسیرِ نصب (پیش‌فرض: /opt/messenger برای سرور،
                      ~/.local/share/messenger برای دسکتاپ)
  --port <شماره>      پورت (پیش‌فرض ۳۰۰۰)
  --user <کاربر>      کاربرِ سرویس (پیش‌فرض: messenger)
  -h, --help          همین راهنما
USAGE
}
while [ $# -gt 0 ]; do
  case "$1" in
    --server)    MODE=server ;;
    --desktop)   MODE=desktop ;;
    --run)       MODE=run ;;
    --uninstall) MODE=uninstall ;;
    --dir)       PREFIX="${2:-}"; shift ;;
    --port)      PORT="${2:-}"; shift ;;
    --user)      SVC_USER="${2:-}"; shift ;;
    -h|--help)   usage; exit 0 ;;
    *)           die "گزینهٔ ناشناخته: $1  (--help)" ;;
  esac
  shift
done

# دانلود: هر کدام از curl/wget که بود
fetch () {
  if have curl; then curl -fsSL "$1"
  elif have wget; then wget -qO- "$1"
  else die "برای دانلودِ Node به curl یا wget نیاز است"; fi
}
fetch_to () {
  if have curl; then curl -fL -o "$2" "$1"
  elif have wget; then wget -q -O "$2" "$1"
  else die "برای دانلودِ Node به curl یا wget نیاز است"; fi
}

# نسخهٔ major یک باینریِ node
node_major () { "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }

# Nodeِ مناسب را پیدا کن؛ خروجی روی stdout مسیرِ باینری است
find_node () {
  for c in "$PREFIX/runtime/bin/node" "$SRC_DIR/runtime/bin/node" node nodejs; do
    p=$(command -v "$c" 2>/dev/null || printf '%s' "$c")
    [ -x "$p" ] || continue
    m=$(node_major "$p")
    case "$m" in ''|*[!0-9]*) continue ;; esac
    [ "$m" -ge "$NODE_MIN" ] || continue
    printf '%s' "$p"; return 0
  done
  return 1
}
plat_tuple () {
  os=$(uname -s 2>/dev/null || echo unknown)
  cpu=$(uname -m 2>/dev/null || echo unknown)
  case "$os" in
    Linux)  o=linux ;;
    Darwin) o=darwin ;;
    *) die "این سیستم‌عامل ($os) پشتیبانی نمی‌شود؛ برای ویندوز install\\install.bat را بزنید" ;;
  esac
  case "$cpu" in
    x86_64|amd64) a=x64 ;;
    aarch64|arm64) a=arm64 ;;
    armv7l|armv7)  a=armv7l ;;
    ppc64le) a=ppc64le ;;
    s390x)   a=s390x ;;
    *) die "معماریِ $cpu شناخته نشد؛ Node را دستی نصب کنید و دوباره اجرا کنید" ;;
  esac
  [ "$o" = darwin ] && [ "$a" = armv7l ] && a=arm64
  printf '%s-%s' "$o" "$a"
}

# Nodeِ قابل‌حمل را در <PREFIX>/runtime باز می‌کند. نامِ دقیقِ فایل از
# SHASUMS256.txt همان شاخه خوانده می‌شود تا به نسخهٔ ثابتی گره نخوریم.
install_node () {
  tuple=$(plat_tuple)
  tmp=$(mktemp -d 2>/dev/null || printf '/tmp/msg-node-%s' $$)
  mkdir -p "$tmp"
  got=""
  for line in $NODE_LINES; do
    base="https://nodejs.org/dist/latest-$line"
    log "   جست‌وجوی Node در $base ..."
    name=$(fetch "$base/SHASUMS256.txt" 2>/dev/null \
      | tr -s ' ' ' ' | cut -d' ' -f2- \
      | grep -E "^node-v[0-9.]+-$tuple\.tar\.gz$" | head -n 1 || true)
    [ -n "$name" ] || continue
    log "   دانلودِ $name ..."
    fetch_to "$base/$name" "$tmp/$name" || continue
    [ -s "$tmp/$name" ] || continue
    got="$tmp/$name"; break
  done
  [ -n "$got" ] || die "دانلودِ Node ممکن نشد. اینترنت را بررسی کنید یا Node نسخهٔ $NODE_MIN+ را دستی نصب کنید."
  rm -rf "$PREFIX/runtime"
  mkdir -p "$PREFIX/runtime"
  tar -xzf "$got" -C "$PREFIX/runtime" --strip-components=1 \
    || die "بازکردنِ بستهٔ Node شکست خورد (tar موجود است؟)"
  rm -rf "$tmp"
  [ -x "$PREFIX/runtime/bin/node" ] || die "باینریِ Node پیدا نشد"
  log "   Node آمادهست: $("$PREFIX/runtime/bin/node" -v)"
}
# فایل‌هایی که برای بالا آمدنِ سرور لازم‌اند. فهرست سفید است تا نه
# سورسِ اندروید (چند صد مگ) کوپی شود و نه data.json/.secret روی نصبِ
# قبلی بریزد.
APP_PARTS="server.js server-extras.js media-crypt.js package.json public install worker
API.md CHANGELOG.md DEPLOY.md README.md start.sh start.bat start-lan.bat"

place_files () {
  [ "$PREFIX" = "$SRC_DIR" ] && { log "   پروژه همین‌جاست؛ کوپی لازم نیست"; return 0; }
  mkdir -p "$PREFIX"
  for p in $APP_PARTS; do
    [ -e "$SRC_DIR/$p" ] || continue
    rm -rf "$PREFIX/$p"
    cp -R "$SRC_DIR/$p" "$PREFIX/$p"
  done
  mkdir -p "$PREFIX/uploads"
  # داده‌ها فقط وقتی منتقل می‌شوند که مقصد خالی باشد: نصبِ اولِ روی VPS
  # پایگاهِ داده و کلیدِ امضا را با خودش می‌برد، ولی نصبِ دوباره (به‌روزرسانی)
  # هرگز روی داده‌های موجود نمی‌ریزد.
  for p in data.json .secret; do
    if [ -e "$SRC_DIR/$p" ] && [ ! -e "$PREFIX/$p" ]; then
      cp -p "$SRC_DIR/$p" "$PREFIX/$p"
      log "   $p منتقل شد"
    fi
  done
  if [ -d "$SRC_DIR/uploads" ]; then
    for f in "$SRC_DIR/uploads/"*; do
      [ -e "$f" ] || continue
      b=$(basename "$f")
      if [ ! -e "$PREFIX/uploads/$b" ]; then cp -R "$f" "$PREFIX/uploads/$b"; fi
    done
  fi
  log "   فایل‌ها در $PREFIX نشستند"
}

# نشانی‌هایی که کاربر می‌تواند در مرورگر بزند
show_urls () {
  log ""
  log "   روی همین دستگاه:  http://localhost:$PORT"
  ips=$( { ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1
           ifconfig 2>/dev/null | awk '/inet /{print $2}' | sed 's/addr://'
         } | grep -v '^127\.' | sort -u )
  for i in $ips; do log "   در شبکهٔ محلی:     http://$i:$PORT"; done
}

port_busy () {
  if have ss; then ss -ltn 2>/dev/null | grep -q ":$PORT[[:space:]]"
  elif have lsof; then lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1
  elif have netstat; then netstat -an 2>/dev/null | grep -q "[.:]$PORT[[:space:]].*LISTEN"
  else return 1; fi
}

open_firewall () {
  if have ufw && ufw status 2>/dev/null | grep -qi active; then
    ufw allow "$PORT"/tcp >/dev/null 2>&1 && log "   ufw: پورت $PORT باز شد" || true
  elif have firewall-cmd && firewall-cmd --state >/dev/null 2>&1; then
    firewall-cmd --permanent --add-port="$PORT"/tcp >/dev/null 2>&1 || true
    firewall-cmd --reload >/dev/null 2>&1 && log "   firewalld: پورت $PORT باز شد" || true
  fi
}
# --------------------------- حالتِ سرور -----------------------------

do_server () {
  [ "$(id -u)" = 0 ] || die "برای سرویسِ همیشه‌روشن root لازم است:  sudo sh install/install.sh --server"
  have systemctl || die "systemd پیدا نشد. روی این سیستم از --desktop یا --run استفاده کنید (یا Docker: install/docker-compose.yml)."
  [ -n "$PREFIX" ] || PREFIX=/opt/messenger
  [ -n "$SVC_USER" ] || SVC_USER=messenger

  step "آماده‌سازیِ کاربرِ سرویس ($SVC_USER)"
  if id "$SVC_USER" >/dev/null 2>&1; then log "   از قبل هست"
  else
    if have useradd; then
      useradd --system --home-dir "$PREFIX" --shell /usr/sbin/nologin "$SVC_USER" 2>/dev/null \
        || useradd -r -d "$PREFIX" -s /bin/false "$SVC_USER"
    elif have adduser; then
      adduser -S -H -h "$PREFIX" -s /sbin/nologin "$SVC_USER"
    else
      SVC_USER=root; warn "ابزارِ ساختِ کاربر نبود؛ سرویس با root اجرا می‌شود"
    fi
    [ "$SVC_USER" = root ] || log "   ساخته شد"
  fi

  step "جای‌گذاریِ فایل‌ها در $PREFIX"
  place_files

  step "بررسیِ Node"
  NODE_BIN=$(find_node || true)
  if [ -z "$NODE_BIN" ]; then log "   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود"; install_node; NODE_BIN="$PREFIX/runtime/bin/node"
  else log "   $NODE_BIN  ($("$NODE_BIN" -v))"; fi

  mkdir -p "$PREFIX/uploads"
  chown -R "$SVC_USER":"$SVC_USER" "$PREFIX" 2>/dev/null || true
  chmod 700 "$PREFIX/.secret" 2>/dev/null || true

  step "نوشتنِ یونیتِ systemd"
  cat > "/etc/systemd/system/$SVC_NAME.service" <<UNIT
[Unit]
Description=Messenger (Node.js)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$SVC_USER
WorkingDirectory=$PREFIX
ExecStart=$NODE_BIN $PREFIX/server.js
Environment=PORT=$PORT
Environment=NODE_ENV=production
Restart=always
RestartSec=3
LimitNOFILE=65535
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable "$SVC_NAME" >/dev/null 2>&1 || true
  systemctl restart "$SVC_NAME"
  open_firewall
  sleep 1
  systemctl --no-pager -l status "$SVC_NAME" 2>/dev/null | head -n 6 || true
  step "تمام شد"
  log "   لاگ:      journalctl -u $SVC_NAME -f"
  log "   خاموش:    systemctl stop $SVC_NAME"
  show_urls
  log ""
  log "   برای دامنه و HTTPS بخشِ ۴ فایلِ DEPLOY.md را ببینید."
}
# ------------------------- حالتِ دسکتاپ ------------------------------

write_launcher () {
  cat > "$PREFIX/messenger" <<LAUNCH
#!/bin/sh
# راه‌اندازِ پیام‌رسان (ساختهٔ install.sh)
cd "$PREFIX" || exit 1
PORT=$PORT
export PORT
( sleep 1
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "http://localhost:\$PORT"
  elif command -v open >/dev/null 2>&1; then open "http://localhost:\$PORT"; fi ) >/dev/null 2>&1 &
printf 'پیام‌رسان روی http://localhost:%s بالا آمد. برای بستن Ctrl+C.\n' "\$PORT"
exec "$NODE_BIN" server.js
LAUNCH
  chmod +x "$PREFIX/messenger"
}

do_desktop () {
  [ -n "$PREFIX" ] || PREFIX="$HOME/.local/share/messenger"
  step "جای‌گذاریِ فایل‌ها در $PREFIX"
  place_files
  step "بررسیِ Node"
  NODE_BIN=$(find_node || true)
  if [ -z "$NODE_BIN" ]; then log "   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود"; install_node; NODE_BIN="$PREFIX/runtime/bin/node"
  else log "   $NODE_BIN  ($("$NODE_BIN" -v))"; fi

  step "ساختِ میان‌بر"
  write_launcher
  if [ "$(uname -s)" = Darwin ]; then
    cmd="$HOME/Desktop/Messenger.command"
    printf '#!/bin/sh\nexec "%s/messenger"\n' "$PREFIX" > "$cmd"
    chmod +x "$cmd"
    log "   روی میزکار: Messenger.command"
  else
    mkdir -p "$HOME/.local/share/applications" "$HOME/.local/bin"
    ln -sf "$PREFIX/messenger" "$HOME/.local/bin/messenger"
    cat > "$HOME/.local/share/applications/messenger.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Messenger
Name[fa]=پیام‌رسان
Comment=Local messenger server
Exec=$PREFIX/messenger
Icon=$PREFIX/public/icon-192.png
Terminal=true
Categories=Network;InstantMessaging;
DESK
    have update-desktop-database && update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
    log "   در منویِ برنامه‌ها: «پیام‌رسان»"
    log "   در ترمینال:        messenger   (اگر ~/.local/bin در PATH باشد)"
  fi
  step "تمام شد"
  show_urls
}
# ----------------- سرویسِ همیشه‌روشن روی مک (launchd) -----------------

do_launchd () {
  [ -n "$PREFIX" ] || PREFIX="$HOME/.local/share/messenger"
  step "جای‌گذاریِ فایل‌ها در $PREFIX"
  place_files
  step "بررسیِ Node"
  NODE_BIN=$(find_node || true)
  [ -n "$NODE_BIN" ] || { install_node; NODE_BIN="$PREFIX/runtime/bin/node"; }
  log "   $NODE_BIN  ($("$NODE_BIN" -v))"

  step "نوشتنِ LaunchAgent"
  mkdir -p "$HOME/Library/LaunchAgents" "$PREFIX/uploads"
  plist="$HOME/Library/LaunchAgents/ir.local.messenger.plist"
  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ir.local.messenger</string>
  <key>ProgramArguments</key>
  <array><string>$NODE_BIN</string><string>$PREFIX/server.js</string></array>
  <key>WorkingDirectory</key><string>$PREFIX</string>
  <key>EnvironmentVariables</key>
  <dict><key>PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$PREFIX/messenger.log</string>
  <key>StandardErrorPath</key><string>$PREFIX/messenger.log</string>
</dict>
</plist>
PLIST
  launchctl unload "$plist" >/dev/null 2>&1 || true
  launchctl load -w "$plist" || die "بارگذاریِ LaunchAgent شکست خورد"
  step "تمام شد"
  log "   لاگ:    tail -f $PREFIX/messenger.log"
  log "   خاموش:  launchctl unload -w $plist"
  show_urls
}

# --------------------------- اجرا و حذف ------------------------------

do_run () {
  [ -n "$PREFIX" ] || PREFIX="$SRC_DIR"
  step "بررسیِ Node"
  NODE_BIN=$(find_node || true)
  if [ -z "$NODE_BIN" ]; then log "   Nodeِ مناسب نبود؛ نسخهٔ قابل‌حمل نصب می‌شود"; install_node; NODE_BIN="$PREFIX/runtime/bin/node"
  else log "   $NODE_BIN  ($("$NODE_BIN" -v))"; fi
  port_busy && warn "پورت $PORT اشغال است؛ اگر بالا نیامد با --port یک شمارهٔ دیگر بدهید"
  mkdir -p "$PREFIX/uploads"
  step "اجرا (برای بستن Ctrl+C)"
  show_urls
  log ""
  cd "$PREFIX"
  PORT="$PORT" exec "$NODE_BIN" server.js
}
do_uninstall () {
  step "حذفِ سرویس و میان‌برها"
  if have systemctl && [ -f "/etc/systemd/system/$SVC_NAME.service" ]; then
    [ "$(id -u)" = 0 ] || die "برای حذفِ سرویس root لازم است:  sudo sh install/install.sh --uninstall"
    systemctl disable --now "$SVC_NAME" >/dev/null 2>&1 || true
    rm -f "/etc/systemd/system/$SVC_NAME.service"
    systemctl daemon-reload
    log "   یونیتِ systemd پاک شد"
  fi
  plist="$HOME/Library/LaunchAgents/ir.local.messenger.plist"
  if [ -f "$plist" ]; then
    launchctl unload -w "$plist" >/dev/null 2>&1 || true
    rm -f "$plist"
    log "   LaunchAgent پاک شد"
  fi
  rm -f "$HOME/.local/share/applications/messenger.desktop" \
        "$HOME/.local/bin/messenger" "$HOME/Desktop/Messenger.command"
  log "   میان‌برها پاک شدند"
  log ""
  log "   داده‌ها دست‌نخورده ماندند. اگر همه را می‌خواهید، خودتان پاک کنید:"
  log "     /opt/messenger   یا   $HOME/.local/share/messenger"
  log "   (data.json و uploads/ و .secret همان‌جا هستند)"
}

# ----------------------------- منو -----------------------------------

menu () {
  cat <<'MENU'

  ================  نصابِ پیام‌رسان  ================
   ۱) سرورِ همیشه‌روشن (systemd / launchd)  ← برای VPS
   ۲) نصب روی این کامپیوتر + میان‌بر
   ۳) فقط همین حالا اجرا کن (بدون نصب)
   ۴) حذفِ سرویس و میان‌برها
   ۵) بیرون
  ==================================================
MENU
  printf '  انتخاب [1-5]: '
  read -r ans || ans=5
  case "$ans" in
    1) MODE=server ;;
    2) MODE=desktop ;;
    3) MODE=run ;;
    4) MODE=uninstall ;;
    *) exit 0 ;;
  esac
}

# ---------------------------- شروع -----------------------------------

log "پیام‌رسان — نصاب  (پورت $PORT)"
[ -f "$SRC_DIR/server.js" ] || die "server.js پیدا نشد؛ install.sh باید داخلِ پوشهٔ پروژه بماند"
[ -n "$MODE" ] || { [ -t 0 ] && menu || MODE=run; }

case "$MODE" in
  server)    if [ "$(uname -s)" = Darwin ]; then do_launchd; else do_server; fi ;;
  desktop)   do_desktop ;;
  run)       do_run ;;
  uninstall) do_uninstall ;;
  *)         usage; exit 1 ;;
esac
