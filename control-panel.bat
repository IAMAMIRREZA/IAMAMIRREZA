@echo off
title Messenger Master Control Panel
cd /d "%~dp0"

:MENU
cls
echo ==============================================================
echo    MESSENGER MASTER CONTROL PANEL
echo ==============================================================
echo.
echo   [1] Start Local Server - Node.js Portable
echo   [2] Start Docker Server - Docker Compose Up
echo   [3] Restart Docker Server - Docker Compose Restart
echo   [4] Stop Docker Server - Docker Compose Down
echo   [5] View Docker Live Logs
echo   [6] Open Windows Firewall Port 3000
echo   [7] Show Network IP Addresses
echo   [8] Open Server Dashboard in Browser
echo   [0] Exit
echo.
echo ==============================================================
set /p opt="Enter choice [0-8]: "

if "%opt%"=="1" goto RUN_LOCAL
if "%opt%"=="2" goto DOCKER_START
if "%opt%"=="3" goto DOCKER_RESTART
if "%opt%"=="4" goto DOCKER_STOP
if "%opt%"=="5" goto DOCKER_LOGS
if "%opt%"=="6" goto FIX_FIREWALL
if "%opt%"=="7" goto SHOW_IPS
if "%opt%"=="8" goto OPEN_DASHBOARD
if "%opt%"=="0" exit /b 0
goto MENU

:RUN_LOCAL
cls
echo Starting local Node server...
set "NODE_CMD=node"
if exist "%~dp0bin\node.exe" set "NODE_CMD=%~dp0bin\node.exe"
netsh advfirewall firewall add rule name="Messenger Server 3000" dir=in action=allow protocol=TCP localport=3000 profile=any >nul 2>&1
start "" "http://localhost:3000/status"
"%NODE_CMD%" server.js
pause
goto MENU

:DOCKER_START
cls
call "%~dp0docker-start.bat"
goto MENU

:DOCKER_RESTART
cls
call "%~dp0docker-restart.bat"
goto MENU

:DOCKER_STOP
cls
call "%~dp0docker-stop.bat"
goto MENU

:DOCKER_LOGS
cls
call "%~dp0docker-logs.bat"
goto MENU

:FIX_FIREWALL
cls
echo Configuring Windows Firewall for Port 3000...
netsh advfirewall firewall delete rule name="Messenger Server 3000" >nul 2>&1
netsh advfirewall firewall add rule name="Messenger Server 3000" dir=in action=allow protocol=TCP localport=3000 profile=any >nul 2>&1
echo [OK] Port 3000 is allowed in Windows Firewall.
pause
goto MENU

:SHOW_IPS
cls
echo ==============================================================
echo    Active Network Adapters and IP Addresses:
echo ==============================================================
powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback' } | Select-Object InterfaceAlias, IPAddress"
echo.
echo Notes:
echo   - 192.168.1.x : Connected to Home Modem (D-Link) - Port Forwarding active.
echo   - 172.20.10.x : Connected to Mobile Hotspot - Inbound ports blocked by carrier (CGNAT).
echo.
pause
goto MENU

:OPEN_DASHBOARD
start "" "http://localhost:3000/status"
goto MENU
