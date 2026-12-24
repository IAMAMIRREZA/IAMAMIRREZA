@echo off
title Messenger - Docker Logs
cd /d "%~dp0"

echo ==============================================================
echo    MESSENGER DOCKER LIVE LOGS
echo    Press Ctrl+C to exit logs
echo ==============================================================
echo.

docker compose logs -f --tail=100
pause
