@echo off
cd /d "%~dp0resources\tools"
where npm.cmd >nul 2>&1 || (echo Install Node.js 26.13.1 or later first. & pause & exit /b 1)
call npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund
if errorlevel 1 (pause & exit /b 1)
echo Restart Relay from the tray to refresh Codex and DeepSeek Harness.
pause
