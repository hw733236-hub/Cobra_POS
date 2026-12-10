@echo off
rem Runs the built server in this window. Used by 2-start.cmd and the startup task.
setlocal
set "ROOT=%~dp0..\..\.."
cd /d "%ROOT%\server"
if not exist "dist\main.js" (
  echo   dist\main.js is missing  - run 1-setup.cmd first.
  pause
  exit /b 1
)
title Cobra POS
node dist\main.js
if errorlevel 1 (
  echo.
  echo   Server stopped with an error. Check server\.env and that MySQL is running.
  pause
)
endlocal