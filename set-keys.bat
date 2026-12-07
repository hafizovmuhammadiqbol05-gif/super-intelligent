@echo off
title SI - Set up keys
cd /d "%~dp0"
node scripts\set-key.mjs
echo.
echo If everything shows a green check, restart SI: double-click stop.bat, then start.bat.
pause
