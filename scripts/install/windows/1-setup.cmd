@echo off
rem Step 1  - configure and build Cobra POS (safe to run again).
setlocal
cd /d "%~dp0"
echo.
echo   Cobra POS setup
echo   ---------------------------------------------
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
if errorlevel 1 (
  echo.
  echo   Setup stopped. Fix the message above and run 1-setup.cmd again.
  pause
)
endlocal