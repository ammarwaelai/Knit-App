@echo off
setlocal enabledelayedexpansion
title Knit v1.0.1 Beta - Virtual Camera and Firewall Setup

>nul 2>&1 "%SYSTEMROOT%\system32\cacls.exe" "%SYSTEMROOT%\system32\config\system"
if '%errorlevel%' NEQ '0' (
    echo Requesting Administrator permission to configure Knit Camera and Firewall...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -Wait"
    exit /b
)

echo ========================================================
echo   Knit v1.0.1 Beta - Virtual Camera and LAN Firewall Setup
echo ========================================================
set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

if exist "%APP_DIR%\scripts\setup-system.cmd" (
    call "%APP_DIR%\scripts\setup-system.cmd" "%APP_DIR%" --keep-running
) else (
    set "VCAM_DIR=%APP_DIR%\vcam"
    if not exist "!VCAM_DIR!" set "VCAM_DIR=%ProgramFiles%\Knit\vcam"
    if exist "!VCAM_DIR!" (
        icacls "!VCAM_DIR!" /grant "*S-1-5-19:(OI)(CI)(RX)" "*S-1-5-20:(OI)(CI)(RX)" "*S-1-15-2-1:(OI)(CI)(RX)" "*S-1-15-2-2:(OI)(CI)(RX)" "*S-1-5-11:(OI)(CI)(RX)" "*S-1-1-0:(OI)(CI)(RX)" /T >nul 2>&1
    )
    set "WIN_BUILD=0"
    for /f "tokens=3" %%B in ('reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion" /v CurrentBuildNumber 2^>nul ^| findstr /i CurrentBuildNumber') do set "WIN_BUILD=%%B"
    set "MF_OK=0"
    if !WIN_BUILD! GEQ 22000 (
        if exist "!VCAM_DIR!\KnitCameraSource.dll" (
            "%SystemRoot%\System32\regsvr32.exe" /s "!VCAM_DIR!\KnitCameraSource.dll"
            if exist "%APP_DIR%\native\WinBridge.exe" (
                "%APP_DIR%\native\WinBridge.exe" --register-mf-vcam >nul 2>&1
                if not errorlevel 1 set "MF_OK=1"
            )
        )
    )
    if "!MF_OK!"=="0" (
        if exist "!VCAM_DIR!\UnityCaptureFilter64.dll" "%SystemRoot%\System32\regsvr32.exe" /s "/i:UnityCaptureName=Knit Camera" "!VCAM_DIR!\UnityCaptureFilter64.dll"
        if exist "!VCAM_DIR!\UnityCaptureFilter32.dll" "%SystemRoot%\SysWOW64\regsvr32.exe" /s "/i:UnityCaptureName=Knit Camera" "!VCAM_DIR!\UnityCaptureFilter32.dll"
    )
    netsh advfirewall firewall delete rule name="Knit HTTP" >nul 2>&1
    netsh advfirewall firewall delete rule name="Knit HTTPS" >nul 2>&1
    netsh advfirewall firewall delete rule name="Knit LAN Discovery" >nul 2>&1
    netsh advfirewall firewall delete rule name="Knit mDNS" >nul 2>&1
    netsh advfirewall firewall add rule name="Knit HTTP" dir=in action=allow protocol=TCP localport=7777 >nul 2>&1
    netsh advfirewall firewall add rule name="Knit HTTPS" dir=in action=allow protocol=TCP localport=7778 >nul 2>&1
    netsh advfirewall firewall add rule name="Knit LAN Discovery" dir=in action=allow protocol=UDP localport=7779 >nul 2>&1
    netsh advfirewall firewall add rule name="Knit mDNS" dir=in action=allow protocol=UDP localport=5353 >nul 2>&1
)

echo.
echo   DONE! Knit Camera and LAN Firewall rules are ready.
echo   (Restart Discord once if it is already open.)
timeout /t 3 >nul
exit /b 0
