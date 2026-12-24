@echo off
title Messenger Server - پیام‌رسان
cd /d "%~dp0"
set "PORT=3000"

rem بررسی موتور Node پرتابل داخلی یا نود سیستمی
set "NODE_CMD=node"
if exist "%~dp0bin\node.exe" (
  set "NODE_CMD=%~dp0bin\node.exe"
) else (
  where node >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] Node.js not found in bin\ or system path.
    pause
    exit /b 1
  )
)

rem فایروال اختصاصی ویندوز محدود به پورت 3000
netsh advfirewall firewall delete rule name="Messenger Server 3000" >nul 2>&1
netsh advfirewall firewall add rule name="Messenger Server 3000" dir=in action=allow protocol=TCP localport=3000 profile=any >nul 2>&1

start "" "http://localhost:3000/status"
"%NODE_CMD%" server.js
pause
