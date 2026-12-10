@echo off
setlocal
set "APP_DIR=%~1"
if "%APP_DIR%"=="" set "APP_DIR=%~dp0.."
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

:: 1. Gracefully stop ADB daemon first, then force-terminate ALL Knit & child processes locking C:\Program Files\Knit!
if exist "%APP_DIR%\tools\scrcpy\adb.exe" "%APP_DIR%\tools\scrcpy\adb.exe" kill-server >nul 2>&1
adb kill-server >nul 2>&1

taskkill /F /T /IM Knit.exe >nul 2>&1
taskkill /F /T /IM NexusHub.exe >nul 2>&1
taskkill /F /T /IM WinBridge.exe >nul 2>&1
taskkill /F /T /IM adb.exe >nul 2>&1
taskkill /F /T /IM scrcpy.exe >nul 2>&1
taskkill /F /T /IM ffmpeg.exe >nul 2>&1
taskkill /F /T /IM cloudflared.exe >nul 2>&1

:: Kill ANY remaining process (node.exe, msedgewebview2.exe, etc.) executing from inside Knit's install folder or AppProfile
powershell -NoProfile -WindowStyle Hidden -Command "$dir = $env:APP_DIR; Get-CimInstance Win32_Process | Where-Object { ($_.ExecutablePath -and ($_.ExecutablePath -like ($dir + '\*') -or $_.ExecutablePath -like '*\Knit\*')) -or ($_.CommandLine -and ($_.CommandLine -like '*server.mjs*' -or $_.CommandLine -like '*knit-engine.kbc*' -or $_.CommandLine -like '*\Knit\WebView2Data*' -or $_.CommandLine -like '*--webview-exe-name=Knit.exe*' -or $_.CommandLine -like '*\Knit\AppProfile*' -or $_.CommandLine -like ($dir + '\*'))) } | Where-Object { $_.ProcessId -ne $PID -and $_.Name -notlike 'unins*' -and $_.Name -ne 'cmd.exe' -and $_.Name -ne 'powershell.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

:: 2. Unregister Virtual Camera cleanly and stop Windows Camera FrameServer so ALL DLLs are unlocked for full folder deletion
set "VCAM_DIR=%APP_DIR%\vcam"
set "WINBRIDGE=%APP_DIR%\native\WinBridge.exe"
if exist "%WINBRIDGE%" "%WINBRIDGE%" --unregister-mf-vcam >nul 2>&1
net stop FrameServerMonitor /y >nul 2>&1
net stop FrameServer /y >nul 2>&1
ping -n 3 127.0.0.1 >nul

if exist "%VCAM_DIR%\KnitCameraSource.dll" "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\KnitCameraSource.dll"
if exist "%VCAM_DIR%\NexusHubMFSource.dll" "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\NexusHubMFSource.dll"
if exist "%VCAM_DIR%\UnityCaptureFilter64.dll" "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter64.dll"
if exist "%VCAM_DIR%\UnityCaptureFilter32.dll" "%SystemRoot%\SysWOW64\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter32.dll"

:: Second safety kill in case adb/node respawned during teardown
taskkill /F /T /IM adb.exe >nul 2>&1
taskkill /F /T /IM WinBridge.exe >nul 2>&1
del /f /q "%VCAM_DIR%\KnitCameraSource.dll" >nul 2>&1
del /f /q "%VCAM_DIR%\NexusHubMFSource.dll" >nul 2>&1
del /f /q "%VCAM_DIR%\UnityCaptureFilter64.dll" >nul 2>&1
del /f /q "%VCAM_DIR%\UnityCaptureFilter32.dll" >nul 2>&1

:: 3. Remove Windows Firewall rules added by Knit (and any legacy NexusHub rules)
netsh advfirewall firewall delete rule name="Knit HTTP" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit HTTPS" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit LAN Discovery" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit mDNS" >nul 2>&1
netsh advfirewall firewall delete rule name="NexusHub HTTP" >nul 2>&1
netsh advfirewall firewall delete rule name="NexusHub HTTPS" >nul 2>&1

ping -n 2 127.0.0.1 >nul
exit /b 0
