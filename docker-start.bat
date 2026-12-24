@echo off
title Messenger - Start Docker
cd /d "%~dp0"

echo ==============================================================
echo    MESSENGER DOCKER LAUNCHER
echo ==============================================================
echo.

docker info >nul 2>&1
if not errorlevel 1 goto DOCKER_RUNNING

echo [!] Docker Desktop is not running. Starting Docker Desktop...
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" (
    start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
) else (
    start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
)
echo Waiting 15 seconds for Docker engine to initialize...
timeout /t 15 /nobreak >nul

:DOCKER_RUNNING
echo Starting Messenger container...
docker compose up -d

echo.
echo Container Status:
docker ps --filter "name=messenger" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
echo.

start "" "http://localhost:3000/status"

echo ==============================================================
echo Server is running at http://localhost:3000/status
echo To stop run docker-stop.bat
echo To restart run docker-restart.bat
echo ==============================================================
pause
