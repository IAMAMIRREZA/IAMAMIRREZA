@echo off
title Messenger Server
cd /d "%~dp0"
set "NODE_CMD=node"
if exist "%~dp0bin\node.exe" set "NODE_CMD=%~dp0bin\node.exe"
start "" "http://localhost:3000/status"
"%NODE_CMD%" server.js
pause
