@echo off
title Messenger - Stop Docker
cd /d "%~dp0"

echo ==============================================================
echo    MESSENGER DOCKER STOPPER
echo ==============================================================
echo.
echo Stopping Messenger container...
docker compose down

echo.
echo Container stopped. Data in volumes is preserved.
echo ==============================================================
pause
