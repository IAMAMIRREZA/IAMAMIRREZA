#!/usr/bin/env bash
# =====================================================================
#   Messenger 1-Click Linux VPS Installer & Service Setup
#   Works on Ubuntu, Debian, CentOS, AlmaLinux, Rocky Linux
# =====================================================================

set -e
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:-3000}"

echo ""
echo "=============================================================="
echo "   MESSENGER 1-CLICK DEDICATED VPS INSTALLER"
echo "   نصب و راه‌اندازی خودکار سرور پیام‌رسان روی VPS (ایران / خارج)"
echo "=============================================================="
echo ""

# 1. Check portable bundled Node.js or system Node
NODE_BIN=""
if [ -f "$ROOT_DIR/bin/node" ]; then
    chmod +x "$ROOT_DIR/bin/node"
    NODE_BIN="$ROOT_DIR/bin/node"
    echo "==> Using bundled offline Node.js: $NODE_BIN"
elif command -v node >/dev/null 2>&1; then
    NODE_BIN="$(command -v node)"
    echo "==> Using system Node.js: $NODE_BIN"
else
    echo "==> Node.js not found. Installing Node.js..."
    if command -v apt-get >/dev/null 2>&1; then
        sudo apt-get update -y
        sudo apt-get install -y curl
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
        sudo apt-get install -y nodejs
    elif command -v dnf >/dev/null 2>&1; then
        sudo dnf install -y nodejs
    elif command -v yum >/dev/null 2>&1; then
        sudo yum install -y nodejs
    fi
    NODE_BIN="$(command -v node)"
fi

# 2. Open Firewall ports
if command -v ufw >/dev/null 2>&1 && ufw status | grep -qw "active"; then
    echo "==> Configuring UFW firewall for port $PORT..."
    sudo ufw allow "${PORT}/tcp" >/dev/null 2>&1 || true
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    echo "==> Configuring Firewalld for port $PORT..."
    sudo firewall-cmd --permanent --add-port="${PORT}/tcp" >/dev/null 2>&1 || true
    sudo firewall-cmd --reload >/dev/null 2>&1 || true
fi

# 3. Create persistent systemd service
SERVICE_FILE="/etc/systemd/system/messenger.service"
echo "==> Creating persistent systemd service ($SERVICE_FILE)..."
sudo bash -c "cat <<EOF > $SERVICE_FILE
[Unit]
Description=Messenger Standalone Server
After=network.target

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=$ROOT_DIR
Environment=PORT=$PORT
Environment=NODE_ENV=production
ExecStart=$NODE_BIN server.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF"

sudo systemctl daemon-reload
sudo systemctl enable messenger.service
sudo systemctl restart messenger.service

# 4. Detect IP
PUBLIC_IP=$(curl -s -m 3 https://api.ipify.org || hostname -I | awk '{print $1}')

echo ""
echo "=============================================================="
echo "   [SUCCESS] MESSENGER SERVER IS LIVE & RUNNING 24/7!"
echo "=============================================================="
echo "   Web Client: http://${PUBLIC_IP}:${PORT}"
echo "   Dashboard:  http://${PUBLIC_IP}:${PORT}/status"
echo "   Android APK: http://${PUBLIC_IP}:${PORT}/dlist/messenger-native.apk"
echo ""
echo "   Commands to control the server:"
echo "     Status:  sudo systemctl status messenger"
echo "     Logs:    sudo journalctl -u messenger -f"
echo "     Restart: sudo systemctl restart messenger"
echo "     Stop:    sudo systemctl stop messenger"
echo "=============================================================="
echo ""
