@echo off
rem Step 2  - start Cobra POS and open the browser.
setlocal enabledelayedexpansion
set "ROOT=%~dp0..\..\.."
set "PORT=3000"
for /f "usebackq tokens=2 delims==" %%A in (`findstr /b /c:"PORT=" "%ROOT%\server\.env" 2^>nul`) do set "PORT=%%A"
set "URL=http://localhost:!PORT!"

echo.
echo   Starting Cobra POS on %URL%
echo   Close this window to stop the server. For a shop, use 3-autostart.cmd instead.
echo.

start "" cmd /c "timeout /t 4 >nul & start %URL%"
call "%~dp0run-server.cmd"
endlocal