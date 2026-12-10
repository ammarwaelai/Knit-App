@echo off
setlocal enabledelayedexpansion
set "APP_DIR=%~1"
set "MODE_FLAG=%~2"
if "%APP_DIR%"=="" set "APP_DIR=%~dp0.."
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

:: 1. Stop legacy conflicting instances ONLY during Setup/Uninstall (NEVER kill Knit when called with --keep-running!)
if /I not "%MODE_FLAG%"=="--keep-running" (
    if exist "%APP_DIR%\tools\scrcpy\adb.exe" "%APP_DIR%\tools\scrcpy\adb.exe" kill-server >nul 2>&1
    taskkill /F /T /IM Knit.exe >nul 2>&1
    taskkill /F /T /IM NexusHub.exe >nul 2>&1
    taskkill /F /T /IM WinBridge.exe >nul 2>&1
    taskkill /F /T /IM adb.exe >nul 2>&1
    taskkill /F /T /IM scrcpy.exe >nul 2>&1
    taskkill /F /T /IM ffmpeg.exe >nul 2>&1
    powershell -NoProfile -WindowStyle Hidden -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.ExecutablePath -like '*\Knit\*' -or $_.CommandLine -like '*server.mjs*' -or $_.CommandLine -like '*knit-engine.kbc*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
)

:: 2. Ensure Microsoft Edge WebView2 Runtime is installed (built into Windows 11 and modern Win10; installs silently on older Win10)
set "WV2_OK=0"
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>&1 && set "WV2_OK=1"
if "!WV2_OK!"=="0" reg query "HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" /v pv >nul 2>&1 && set "WV2_OK=1"
if "!WV2_OK!"=="0" (
    if exist "%APP_DIR%\tools\MicrosoftEdgeWebview2Setup.exe" (
        "%APP_DIR%\tools\MicrosoftEdgeWebview2Setup.exe" /silent /install >nul 2>&1
    )
)

:: 3. Grant Windows FrameServer and system services Read+Execute permissions on vcam folder
set "VCAM_DIR=%APP_DIR%\vcam"
if exist "%VCAM_DIR%" (
    icacls "%VCAM_DIR%" /grant "*S-1-5-19:(OI)(CI)(RX)" "*S-1-5-20:(OI)(CI)(RX)" "*S-1-15-2-1:(OI)(CI)(RX)" "*S-1-15-2-2:(OI)(CI)(RX)" "*S-1-5-11:(OI)(CI)(RX)" "*S-1-1-0:(OI)(CI)(RX)" /T >nul 2>&1
)

set "LOG_FILE=%TEMP%\knit-setup-system.log"
echo [%DATE% %TIME%] Knit setup-system start APP_DIR="%APP_DIR%" MODE="%MODE_FLAG%" > "%LOG_FILE%" 2>&1

:: 4. Detect Windows OS Build (Windows 11 = 22000+, Windows 10 < 22000)
set "WIN_BUILD=0"
for /f "tokens=3" %%B in ('reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion" /v CurrentBuildNumber 2^>nul ^| findstr /i CurrentBuildNumber') do set "WIN_BUILD=%%B"
set /a WIN_BUILD_NUM=WIN_BUILD 2>nul
if "!WIN_BUILD_NUM!"=="" set "WIN_BUILD_NUM=0"
echo WIN_BUILD=!WIN_BUILD_NUM! >> "%LOG_FILE%" 2>&1

:: 5. Clean up any leftover legacy "NexusHub Camera" PnP device or old NexusHubMFSource.dll and register strictly ONE "Knit Camera"
powershell -NoProfile -WindowStyle Hidden -Command "$base='HKLM:\SYSTEM\CurrentControlSet\Control\DeviceClasses\{e5323777-f976-4f5b-9b55-b94699c46e44}'; Get-ChildItem $base -ErrorAction SilentlyContinue | ForEach-Object { $k=$_.PSPath; $fn=(Get-ItemProperty \"$k\#GLOBAL\Device Parameters\" -ErrorAction SilentlyContinue).FriendlyName; if ($fn -like '*NexusHub Camera*') { $dev=(Get-ItemProperty $k -ErrorAction SilentlyContinue).DeviceInstance; if ($dev) { pnputil /remove-device \"$dev\" | Out-Null } } }" >> "%LOG_FILE%" 2>&1

if exist "%VCAM_DIR%\NexusHubMFSource.dll" (
    net stop FrameServerMonitor /y >nul 2>&1
    net stop FrameServer /y >nul 2>&1
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\NexusHubMFSource.dll" >nul 2>&1
    del /f /q "%VCAM_DIR%\NexusHubMFSource.dll" >nul 2>&1
)

set "MF_DLL=%VCAM_DIR%\KnitCameraSource.dll"
set "WINBRIDGE=%APP_DIR%\native\WinBridge.exe"
set "MF_OK=0"

if !WIN_BUILD_NUM! GEQ 22000 (
    if exist "%MF_DLL%" (
        "%SystemRoot%\System32\regsvr32.exe" /s "%MF_DLL%"
        echo regsvr32 MF_DLL exit=!errorlevel! >> "%LOG_FILE%" 2>&1
        if exist "%WINBRIDGE%" (
            "%WINBRIDGE%" --register-mf-vcam >> "%LOG_FILE%" 2>&1
            set "REG_EC=!errorlevel!"
            echo WinBridge --register-mf-vcam exit=!REG_EC! >> "%LOG_FILE%" 2>&1
            if "!REG_EC!"=="0" set "MF_OK=1"
        )
    )
)

:: 6. Windows 11 -> unregister legacy DirectShow so strictly ONE camera exists; Windows 10 (or MF unsupported) -> register 64-bit + 32-bit DirectShow as "Knit Camera"!
if "!MF_OK!"=="1" (
    if exist "%VCAM_DIR%\UnityCaptureFilter64.dll" "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter64.dll"
    if exist "%VCAM_DIR%\UnityCaptureFilter32.dll" "%SystemRoot%\SysWOW64\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter32.dll"
    echo Registered Windows 11 MF Knit Camera >> "%LOG_FILE%" 2>&1
) else (
    if exist "%VCAM_DIR%\KnitCameraSource.dll" "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\KnitCameraSource.dll" >nul 2>&1
    if exist "%VCAM_DIR%\UnityCaptureFilter64.dll" (
        "%SystemRoot%\System32\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter64.dll" >nul 2>&1
        "%SystemRoot%\System32\regsvr32.exe" /s "/i:UnityCaptureName=Knit Camera" "%VCAM_DIR%\UnityCaptureFilter64.dll"
        echo regsvr32 UnityCaptureFilter64 exit=!errorlevel! >> "%LOG_FILE%" 2>&1
    )
    if exist "%VCAM_DIR%\UnityCaptureFilter32.dll" (
        "%SystemRoot%\SysWOW64\regsvr32.exe" /s /u "%VCAM_DIR%\UnityCaptureFilter32.dll" >nul 2>&1
        "%SystemRoot%\SysWOW64\regsvr32.exe" /s "/i:UnityCaptureName=Knit Camera" "%VCAM_DIR%\UnityCaptureFilter32.dll"
        echo regsvr32 UnityCaptureFilter32 exit=!errorlevel! >> "%LOG_FILE%" 2>&1
    )
    :: Double-ensure DirectShow FriendlyName is explicitly "Knit Camera" in both 64-bit and 32-bit registry views
    powershell -NoProfile -WindowStyle Hidden -Command "foreach ($p in @('HKLM:\SOFTWARE\Classes\CLSID\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\Instance\{5C2CD55C-92AD-4999-8666-912BD3E70010}','HKLM:\SOFTWARE\WOW6432Node\Classes\CLSID\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\Instance\{5C2CD55C-92AD-4999-8666-912BD3E70020}','HKLM:\SOFTWARE\Classes\CLSID\{5C2CD55C-92AD-4999-8666-912BD3E70010}','HKLM:\SOFTWARE\WOW6432Node\Classes\CLSID\{5C2CD55C-92AD-4999-8666-912BD3E70020}')) { if (Test-Path $p) { Set-ItemProperty -Path $p -Name 'FriendlyName' -Value 'Knit Camera' -ErrorAction SilentlyContinue } }" >> "%LOG_FILE%" 2>&1
    echo Registered Windows 10 DirectShow Knit Camera >> "%LOG_FILE%" 2>&1
)

:: 7. Open Windows Firewall inbound rules strictly for Local LAN subnets (works even when Windows marks home Ethernet/Wi-Fi as Public, while NEVER exposing ports to the public Internet!)
netsh advfirewall firewall delete rule name="Knit HTTP" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit HTTPS" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit LAN Discovery" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit mDNS" >nul 2>&1
netsh advfirewall firewall add rule name="Knit HTTP" dir=in action=allow protocol=TCP localport=7777 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 >nul 2>&1
netsh advfirewall firewall add rule name="Knit HTTPS" dir=in action=allow protocol=TCP localport=7778 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 >nul 2>&1
netsh advfirewall firewall add rule name="Knit LAN Discovery" dir=in action=allow protocol=UDP localport=7779 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 >nul 2>&1
netsh advfirewall firewall add rule name="Knit mDNS" dir=in action=allow protocol=UDP localport=5353 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12 >nul 2>&1

exit /b 0
