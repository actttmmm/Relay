@echo off
cd /d "%~dp0"
if not exist node_modules (call npm.cmd ci || goto failed)
if not exist dist\index.html (call npm.cmd run build || goto failed)
wscript.exe //NoLogo Relay.vbs
if not errorlevel 1 exit /b 0
:failed
pause
