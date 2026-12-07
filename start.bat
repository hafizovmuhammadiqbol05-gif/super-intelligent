@echo off
title SI - Super Intelligent
cd /d "%~dp0"
set PORT=3002

if not exist .env (
  echo No .env file found. Copy .env.example to .env and add your DEEPSEEK_API_KEY.
  pause & exit /b 1
)
if not exist node_modules (
  echo Installing dependencies, first run only...
  call npm.cmd install || (pause & exit /b 1)
)

rem Already running? Just open the browser.
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if not errorlevel 1 goto open

rem Rebuild only when the code changed since the last build.
powershell -NoProfile -Command "$b = Get-Item .next\BUILD_ID -ErrorAction SilentlyContinue; $n = Get-ChildItem src, drizzle, package.json, next.config.ts -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if ($b -and $b.LastWriteTime -gt $n.LastWriteTime) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo Building SI, this takes about a minute...
  call npm.cmd run build > build.log 2>&1 || (echo Build failed. See build.log & type build.log & pause & exit /b 1)
)

powershell -NoProfile -Command "Start-Process cmd -ArgumentList '/c npm.cmd start > server.log 2> server-error.log' -WorkingDirectory '%~dp0' -WindowStyle Hidden"

powershell -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { try { Invoke-WebRequest http://localhost:%PORT%/api/health -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 500 } }; exit 1"
if errorlevel 1 (
  echo SI failed to start. Details:
  type server-error.log
  pause & exit /b 1
)

:open
start "" http://localhost:%PORT%
