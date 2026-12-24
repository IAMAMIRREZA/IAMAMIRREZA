@echo off
title Messenger LAN Server
cd /d "%~dp0"
set "PORT=3000"
if not "%~1"=="" set "PORT=%~1"

set "NODE_CMD=node"
if exist "%~dp0bin\node.exe" set "NODE_CMD=%~dp0bin\node.exe"

netsh advfirewall firewall add rule name="Messenger Server %PORT%" dir=in action=allow protocol=TCP localport=%PORT% profile=any >nul 2>&1

start "" "http://localhost:%PORT%/status"
set PORT=%PORT%
"%NODE_CMD%" server.js
pause
