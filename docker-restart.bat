@echo off
title Messenger - Restart Docker
cd /d "%~dp0"

echo ==============================================================
echo    MESSENGER DOCKER RESTARTER
echo ==============================================================
echo.
echo Restarting Messenger Docker container...
echo.

docker compose restart
if errorlevel 1 (
    echo [!] Standard restart failed, trying compose up...
    docker compose up -d
)

echo.
echo Container Status:
docker ps --filter "name=messenger" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
echo.

curl -s http://localhost:3000/api/ping >nul 2>&1
if not errorlevel 1 (
    echo [OK] Server is responding on port 3000.
) else (
    echo [INFO] Server is starting up...
)

echo.
echo ==============================================================
echo Done! Window will stay open. Press any key to close.
echo ==============================================================
pause
