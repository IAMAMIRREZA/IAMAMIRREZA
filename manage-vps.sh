#!/usr/bin/env bash
# =====================================================================
#   Messenger 1-Click Linux VPS Manager (Start / Stop / Restart / Logs)
# =====================================================================

ACTION="${1:-}"

function show_menu() {
    clear
    echo "=============================================================="
    echo "   MESSENGER LINUX VPS MANAGER — مدیریت سرور لینوکس"
    echo "=============================================================="
    echo ""
    echo "   1) وضعیت سرویس (Status)"
    echo "   2) راه‌اندازی مجدد سرور (Restart)"
    echo "   3) شروع به کار سرور (Start)"
    echo "   4) متوقف کردن سرور (Stop)"
    echo "   5) مشاهده لاگ‌های زنده سرور (Live Logs)"
    echo "   6) نمایش آی‌پی و آدرس‌های سرور (Show IPs)"
    echo "   0) خروج (Exit)"
    echo ""
    echo "=============================================================="
    read -p "یک گزینه را انتخاب کنید [0-6]: " opt
    case "$opt" in
        1) sudo systemctl status messenger ;;
        2) sudo systemctl restart messenger && echo "✓ سرور با موفقیت ری‌استارت شد." ;;
        3) sudo systemctl start messenger && echo "✓ سرور با موفقیت روشن شد." ;;
        4) sudo systemctl stop messenger && echo "✓ سرور متوقف شد." ;;
        5) sudo journalctl -u messenger -f ;;
        6) show_ips ;;
        0) exit 0 ;;
        *) echo "گزینه نامعتبر است." ;;
    esac
}

function show_ips() {
    IP=$(curl -s -m 3 https://api.ipify.org || hostname -I | awk '{print $1}')
    echo ""
    echo "آدرس عمومی سرور: http://${IP}:3000"
    echo "داشبورد وضعیت:   http://${IP}:3000/status"
    echo "دانلود اپ:       http://${IP}:3000/dlist/messenger-native.apk"
    echo ""
}

case "$ACTION" in
    start)
        sudo systemctl start messenger
        echo "✓ سرور اجرا شد."
        ;;
    stop)
        sudo systemctl stop messenger
        echo "✓ سرور متوقف شد."
        ;;
    restart)
        sudo systemctl restart messenger
        echo "✓ سرور ری‌استارت شد."
        ;;
    status)
        sudo systemctl status messenger
        ;;
    logs)
        sudo journalctl -u messenger -f
        ;;
    ip)
        show_ips
        ;;
    *)
        show_menu
        ;;
esac
