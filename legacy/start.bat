@echo off
title SI - Super Intelligent
cd /d "%~dp0"

if not exist .env (
  echo No .env file found. Copy .env.example to .env and add your DEEPSEEK_API_KEY.
  pause
  exit /b 1
)

rem Read PORT from .env (default 3002)
set PORT=3002
for /f "tokens=1,* delims==" %%a in ('findstr /b "PORT=" .env') do set PORT=%%b

rem Start the server hidden in the background, unless it is already running
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue)) { Start-Process node -ArgumentList 'server.js' -WorkingDirectory '%~dp0' -WindowStyle Hidden -RedirectStandardOutput 'server.log' -RedirectStandardError 'server-error.log' }"

rem Wait until the server answers (up to ~15 seconds), then open the browser
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { Invoke-WebRequest http://localhost:%PORT%/api/health -UseBasicParsing -TimeoutSec 1 | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 1"
if errorlevel 1 (
  echo SI failed to start. Details:
  type server-error.log
  pause
  exit /b 1
)

start "" http://localhost:%PORT%
