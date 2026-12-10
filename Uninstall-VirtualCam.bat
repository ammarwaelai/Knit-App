@echo off
title Uninstall Knit Virtual Camera
>nul 2>&1 "%SYSTEMROOT%\system32\cacls.exe" "%SYSTEMROOT%\system32\config\system"
if '%errorlevel%' NEQ '0' (
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs -Wait"
    exit /b
)

echo Removing Windows 11 Media Foundation "Knit Camera"...
"%~dp0native\WinBridge.exe" --unregister-mf-vcam
net stop FrameServerMonitor /y >nul 2>&1
net stop FrameServer /y >nul 2>&1
ping -n 2 127.0.0.1 >nul

if exist "%ProgramFiles%\Knit\vcam\KnitCameraSource.dll" (
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%ProgramFiles%\Knit\vcam\KnitCameraSource.dll"
)
if exist "%ProgramFiles%\Knit\vcam\NexusHubMFSource.dll" (
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%ProgramFiles%\Knit\vcam\NexusHubMFSource.dll"
    del /f /q "%ProgramFiles%\Knit\vcam\NexusHubMFSource.dll" >nul 2>&1
)
if exist "%ProgramFiles%\NexusHub\NexusHubMFSource.dll" (
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%ProgramFiles%\NexusHub\NexusHubMFSource.dll"
    del /f /q "%ProgramFiles%\NexusHub\NexusHubMFSource.dll" >nul 2>&1
)
if exist "%~dp0vcam\UnityCaptureFilter64.dll" (
    "%SystemRoot%\System32\regsvr32.exe" /s /u "%~dp0vcam\UnityCaptureFilter64.dll"
)
if exist "%~dp0vcam\UnityCaptureFilter32.dll" (
    "%SystemRoot%\SysWOW64\regsvr32.exe" /s /u "%~dp0vcam\UnityCaptureFilter32.dll"
)
echo Knit Camera uninstalled cleanly.
timeout /t 3 >nul
