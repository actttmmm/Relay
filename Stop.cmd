@echo off
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop';$u='http://127.0.0.1:32741'; if ((Invoke-RestMethod ($u+'/state')).status.codex) {Invoke-RestMethod ($u+'/action') -Method Post -Headers @{'x-relay'='1'} -Body (ConvertTo-Json @{op='shutdown'}) -ContentType 'application/json'; Start-Sleep -Seconds 2}"
if errorlevel 1 pause
