@echo off
title SI - Check keys
cd /d "%~dp0"
node scripts\check-keys.mjs
pause
