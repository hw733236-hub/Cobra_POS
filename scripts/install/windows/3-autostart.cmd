@echo off
rem Step 3 (optional)  - start Cobra POS automatically with Windows.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0autostart.ps1"
pause
endlocal