@echo off
rem Step 4 (optional): let phones and tablets on the same Wi-Fi use Cobra POS over HTTPS.
rem Needs the shop computer and the phone on the same network. Run 1-setup.cmd first.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp04-mobile-https.ps1" %*
echo.
pause