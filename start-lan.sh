#!/usr/bin/env bash
# One-click start for a network the phones can reach.
#
#   ./start-lan.sh          # port 3000
#   ./start-lan.sh 8080     # any other port
#
# Nothing outside this machine is contacted: no CDN, no STUN server, no
# package download. Only Node.js has to be installed.
set -u
cd "$(dirname "$0")"
PORT="${1:-${PORT:-3000}}"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Install it first:"
  echo "  Debian/Ubuntu : sudo apt install -y nodejs"
  echo "  RHEL/Alma     : sudo dnf install -y nodejs"
  echo "  Alpine        : sudo apk add nodejs"
  exit 1
fi

major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "$major" -lt 18 ]; then
  echo "Node.js 18 or newer is required; this is $(node -v)."
  exit 1
fi

# Open the port when a firewall is running and we have the rights to do it.
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi active; then
  sudo -n ufw allow "${PORT}/tcp" >/dev/null 2>&1 && echo "ufw: port ${PORT} opened"
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  sudo -n firewall-cmd --add-port="${PORT}/tcp" >/dev/null 2>&1 && echo "firewalld: port ${PORT} opened"
fi

echo ""
echo "Addresses to use:"
echo "  this machine        http://localhost:${PORT}"
node -e '
const os = require("os")
const port = process.argv[1]
for (const [name, list] of Object.entries(os.networkInterfaces() || {})) {
  for (const a of list || []) {
    if (a.family === "IPv4" && !a.internal) {
      console.log("  " + name.padEnd(19) + " http://" + a.address + ":" + port)
    }
  }
}
' "$PORT"
echo ""
echo "Enter one of those in the server field of the app or the browser."
echo "Press Ctrl+C to stop."
echo ""

export PORT
exec node server.js
