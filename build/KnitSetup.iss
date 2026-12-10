; Knit — Stylized Dark Sumi-e All-In-One Administrator Installer (Inno Setup 6.7+)
#define MyAppName "Knit"
#ifndef MyAppVersion
  #define MyAppVersion "Knit v1.0.1 Beta"
#endif
#ifndef MyAppFileBase
  #define MyAppFileBase "Knit-v1.0.1-Beta-Setup"
#endif
#ifndef MyAppNumVer
  #define MyAppNumVer "1.0.1.0"
#endif
#define MyAppPublisher "Ammar Wael"
#define MyAppURL "https://github.com/ammarwaelai/Knit-App"
#define MyAppExeName "Knit.exe"
#define VcamMfSha256 GetSHA256OfFile("stage\vcam\KnitCameraSource.dll")
#define VcamDs64Sha256 GetSHA256OfFile("stage\vcam\UnityCaptureFilter64.dll")
#define VcamDs32Sha256 GetSHA256OfFile("stage\vcam\UnityCaptureFilter32.dll")

[Setup]
AppId={{8C4E91E2-74D1-4B18-9F3B-A2E9C0417B01}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename={#MyAppFileBase}
SetupIconFile=assets\knit.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppVersion}
VersionInfoVersion={#MyAppNumVer}
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppNumVer}
VersionInfoProductTextVersion={#MyAppVersion}
VersionInfoDescription={#MyAppVersion} Installer
VersionInfoCompany={#MyAppPublisher}
VersionInfoCopyright=Copyright (c) Ammar Wael — Made In Egypt

; Stylized Sumi-e Night Theme (Forced Dark Mode + Custom Obsidian/Crimson Artwork)
WizardStyle=modern dark polar includetitlebar hidebevels
WizardBackColor=#0D0A0B
WizardImageBackColor=#0B0809
WizardBackImageFile=assets\wizard-bg.png
WizardBackImageOpacity=235
WizardImageFile=assets\wizard-banner.png
WizardSmallImageFile=assets\wizard-small.png
WizardImageStretch=yes
WizardSizePercent=115,115

Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
SetupWindowTitle={#MyAppVersion} — Setup
WelcomeLabel1=Welcome to {#MyAppVersion}
WelcomeLabel2=This installer will set up {#MyAppVersion} on your Windows PC — including everything needed out of the box:%n%n  • Zero-USB Wi-Fi Auto-Connect for Android%n  • Screen-Off 1080p Live Phone Camera & Windows Virtual Webcam%n  • Live Discord Sync, Media Hub, PC Remote & Phone Mirror%n  • Automatic Firewall & Virtual Camera Registration%n%nClick Next to begin installation.
FinishedHeadingLabel={#MyAppVersion} is Ready!
FinishedLabelNoIcons=Knit has been installed and configured on your PC. Open the Knit app on your Android phone on the same Wi-Fi to connect automatically.
FinishedLabel=Knit has been installed and configured on your PC. Open the Knit app on your Android phone on the same Wi-Fi to connect automatically.
BeveledLabel={#MyAppVersion}  •  By Ammar Wael  •  Made In Egypt

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "startup"; Description: "Start Knit automatically with Windows (tray mode)"; GroupDescription: "Startup:"

[InstallDelete]
Type: filesandordirs; Name: "{localappdata}\Knit\AppProfile"
Type: filesandordirs; Name: "{app}\lib"
Type: filesandordirs; Name: "{app}\public"
Type: files; Name: "{app}\knit-engine.kbc"
Type: files; Name: "{app}\NexusHub.exe"
Type: files; Name: "{app}\vcam\NexusHubMFSource.dll"

[Files]
Source: "stage\*"; DestDir: "{app}"; Excludes: "vcam\*.dll"; Flags: ignoreversion recursesubdirs createallsubdirs restartreplace uninsrestartdelete
Source: "stage\vcam\KnitCameraSource.dll"; DestDir: "{app}\vcam"; Check: NeedInstallVcamFile('KnitCameraSource.dll', '{#VcamMfSha256}'); Flags: ignoreversion restartreplace uninsrestartdelete
Source: "stage\vcam\UnityCaptureFilter64.dll"; DestDir: "{app}\vcam"; Check: NeedInstallVcamFile('UnityCaptureFilter64.dll', '{#VcamDs64Sha256}'); Flags: ignoreversion restartreplace uninsrestartdelete
Source: "stage\vcam\UnityCaptureFilter32.dll"; DestDir: "{app}\vcam"; Check: NeedInstallVcamFile('UnityCaptureFilter32.dll', '{#VcamDs32Sha256}'); Flags: ignoreversion restartreplace uninsrestartdelete

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "{#MyAppName}"; ValueData: """{app}\{#MyAppExeName}"" --silent"; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "{sys}\cmd.exe"; Parameters: "/s /c """"{app}\scripts\setup-system.cmd"" ""{app}"""""; StatusMsg: "Registering Knit Virtual Camera & Windows Firewall..."; Flags: runhidden waituntilterminated
Filename: "{app}\{#MyAppExeName}"; Description: "Launch Knit now"; Flags: nowait postinstall skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{sys}\cmd.exe"; Parameters: "/s /c """"{app}\scripts\cleanup-system.cmd"" ""{app}"""""; StatusMsg: "Stopping Knit, ADB & removing Virtual Camera..."; Flags: runhidden waituntilterminated; RunOnceId: "KnitCleanupSystem"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\Knit\AppProfile"

[Code]
function NeedInstallVcamFile(const FileName, ExpectedSha256: String): Boolean;
var
  DestPath, ExistingSha: String;
begin
  Result := True;
  DestPath := ExpandConstant('{app}\vcam\' + FileName);
  if FileExists(DestPath) then
  begin
    try
      ExistingSha := GetSHA256OfFile(DestPath);
      if CompareText(ExistingSha, ExpectedSha256) = 0 then
        Result := False;
    except
      Result := True;
    end;
  end;
end;

procedure StopKnitProcesses(const UnlockVcam: Boolean);
var
  Rc: Integer;
  AdbPath, AppDir, PsCmd: String;
begin
  AppDir := ExpandConstant('{app}');
  AdbPath := AppDir + '\tools\scrcpy\adb.exe';
  if FileExists(AdbPath) then
    Exec(AdbPath, 'kill-server', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM Knit.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM NexusHub.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM WinBridge.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM adb.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM scrcpy.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM ffmpeg.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM cloudflared.exe', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  PsCmd := '-NoProfile -WindowStyle Hidden -Command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq ''node.exe'' -and ($_.ExecutablePath -like ''*\Knit\*'' -or $_.CommandLine -like ''*server.mjs*'' -or $_.CommandLine -like ''*knit-engine.kbc*'')) -or ($_.Name -eq ''msedgewebview2.exe'' -and ($_.CommandLine -like ''*\Knit\WebView2Data*'' -or $_.CommandLine -like ''*--webview-exe-name=Knit.exe*'' -or $_.CommandLine -like ''*\Knit\AppProfile*'')) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"';
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), PsCmd, '', SW_HIDE, ewWaitUntilTerminated, Rc);
  if UnlockVcam then
  begin
    Exec(ExpandConstant('{sys}\net.exe'), 'stop FrameServerMonitor /y', '', SW_HIDE, ewWaitUntilTerminated, Rc);
    Exec(ExpandConstant('{sys}\net.exe'), 'stop FrameServer /y', '', SW_HIDE, ewWaitUntilTerminated, Rc);
  end;
  Sleep(800);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  VcamChanged: Boolean;
begin
  VcamChanged :=
    NeedInstallVcamFile('KnitCameraSource.dll', '{#VcamMfSha256}') or
    NeedInstallVcamFile('UnityCaptureFilter64.dll', '{#VcamDs64Sha256}') or
    NeedInstallVcamFile('UnityCaptureFilter32.dll', '{#VcamDs32Sha256}');
  StopKnitProcesses(VcamChanged);
  // Reset both HKCU & HKLM startup entries before install so the installer's "Start with Windows"
  // checkbox is 100% authoritative on first launch (checked -> ON, unchecked -> OFF in Knit Settings)!
  RegDeleteValue(HKEY_LOCAL_MACHINE, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');
  RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');
  RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run', '{#MyAppName}');
  Result := '';
end;

function InitializeUninstall(): Boolean;
begin
  StopKnitProcesses(True);
  RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');
  RegDeleteValue(HKEY_LOCAL_MACHINE, 'Software\Microsoft\Windows\CurrentVersion\Run', '{#MyAppName}');
  Result := True;
end;
