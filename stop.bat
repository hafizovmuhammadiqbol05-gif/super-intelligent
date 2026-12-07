@echo off
set PORT=3002
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue; if ($c) { Stop-Process -Id $c.OwningProcess -Force; Write-Host 'SI stopped.' } else { Write-Host 'SI is not running.' }"
ping -n 3 127.0.0.1 >nul
