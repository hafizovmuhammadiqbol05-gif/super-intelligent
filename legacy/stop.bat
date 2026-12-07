@echo off
cd /d "%~dp0"
set PORT=3002
for /f "tokens=1,* delims==" %%a in ('findstr /b "PORT=" .env') do set PORT=%%b
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue; if ($c) { Stop-Process -Id $c.OwningProcess -Force; Write-Host 'SI stopped.' } else { Write-Host 'SI is not running.' }"
ping -n 3 127.0.0.1 >nul
