$ErrorActionPreference = 'Stop'

$ROOT     = Split-Path -Parent $PSScriptRoot
$STAGE    = Join-Path $ROOT 'build\stage'
$DIST     = Join-Path $ROOT 'dist'
$ICO      = Join-Path $ROOT 'build\assets\knit.ico'
$MANIFEST = Join-Path $ROOT 'native\Knit.exe.manifest'
$CSC      = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

# Derive installer version & output filename automatically from package.json
$PKG_VER = ((Get-Content (Join-Path $ROOT 'package.json') -Raw | ConvertFrom-Json).version).Trim()
if ($PKG_VER -match '^(\d+\.\d+\.\d+)(?:-(.+))?$') {
    $VER_BASE = $Matches[1]
    $VER_NUM  = "$VER_BASE.0"
    if ($Matches[2]) {
        $preParts = ($Matches[2] -split '[-.]+') | Where-Object { $_ } | ForEach-Object { $_.Substring(0,1).ToUpper() + $_.Substring(1).ToLower() }
        $VER_PRE_SPACE = ($preParts -join ' ')
        $VER_PRE_DASH  = ($preParts -join '-')
        $APP_DISPLAY_VER = "Knit v$VER_BASE $VER_PRE_SPACE"
        $APP_FILE_BASE   = "Knit-v$VER_BASE-$VER_PRE_DASH-Setup"
    } else {
        $APP_DISPLAY_VER = "Knit v$VER_BASE"
        $APP_FILE_BASE   = "Knit-v$VER_BASE-Setup"
    }
} else {
    $VER_NUM         = '1.0.1.0'
    $APP_DISPLAY_VER = "Knit v$PKG_VER"
    $APP_FILE_BASE   = "Knit-v$PKG_VER-Setup"
}
Write-Host "Building $APP_DISPLAY_VER ($APP_FILE_BASE.exe)..."

$ISCC = @(
    $env:KNIT_ISCC,
    'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
    'C:\Program Files\Inno Setup 6\ISCC.exe',
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $ISCC) { throw 'Inno Setup 6 (ISCC.exe) not found! Install Inno Setup 6 or set $env:KNIT_ISCC.' }

$NODE_EXE = (Get-Command node -ErrorAction Stop).Source

$FFMPEG_EXE = @(
    $env:KNIT_FFMPEG,
    (Join-Path $env:USERPROFILE 'knit-build-tools\ffmpeg\ffmpeg.exe'),
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\ffmpeg.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $FFMPEG_EXE) {
    $ffCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($ffCmd) { $FFMPEG_EXE = $ffCmd.Source }
}

$CF_EXE = @(
    $env:KNIT_CLOUDFLARED,
    'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    'C:\Program Files\cloudflared\cloudflared.exe',
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $CF_EXE) {
    $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cfCmd) { $CF_EXE = $cfCmd.Source }
}

$SCRCPY_DIR = $env:KNIT_SCRCPY_DIR
if (-not $SCRCPY_DIR -or -not (Test-Path $SCRCPY_DIR)) {
    $wingetScrcpy = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Genymobile.scrcpy_*" -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Get-ChildItem $_.FullName -Directory -Filter 'scrcpy-win*' -ErrorAction SilentlyContinue } |
        Select-Object -First 1
    if ($wingetScrcpy) {
        $SCRCPY_DIR = $wingetScrcpy.FullName
    } else {
        $scCmd = Get-Command scrcpy -ErrorAction SilentlyContinue
        if ($scCmd) { $SCRCPY_DIR = Split-Path -Parent $scCmd.Source }
    }
}

$WV2_DIR = @(
    $env:KNIT_WV2_DIR,
    (Join-Path $env:USERPROFILE 'knit-build-tools\webview2\pkg')
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

$WV2_CORE   = if ($WV2_DIR) { Join-Path $WV2_DIR 'lib\net462\Microsoft.Web.WebView2.Core.dll' } else { $null }
$WV2_FORMS  = if ($WV2_DIR) { Join-Path $WV2_DIR 'lib\net462\Microsoft.Web.WebView2.WinForms.dll' } else { $null }
$WV2_LOADER = if ($WV2_DIR) { Join-Path $WV2_DIR 'runtimes\win-x64\native\WebView2Loader.dll' } else { $null }
$WV2_BOOT   = @(
    $env:KNIT_WV2_BOOT,
    (Join-Path $env:USERPROFILE 'knit-build-tools\webview2\MicrosoftEdgeWebview2Setup.exe')
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

foreach ($req in @($ICO, $MANIFEST, $NODE_EXE, $FFMPEG_EXE, $SCRCPY_DIR, $WV2_CORE, $WV2_FORMS, $WV2_LOADER)) {
    if (-not $req -or -not (Test-Path $req)) {
        throw "Missing build dependency: $req (see CONTRIBUTING.md for KNIT_* environment variables)."
    }
}

Write-Host '[1/4] Preparing clean Open-Source staging directory...'
if (Test-Path $STAGE) { Remove-Item -Recurse -Force $STAGE }
New-Item -ItemType Directory -Force -Path $STAGE, $DIST, (Join-Path $STAGE 'native'), (Join-Path $STAGE 'vcam'), (Join-Path $STAGE 'scripts'), (Join-Path $STAGE 'tools\scrcpy') | Out-Null

Write-Host '[2/4] Compiling clean, unobfuscated native WebView2 Knit.exe + WinBridge.exe...'
& powershell -ExecutionPolicy Bypass -File (Join-Path $ROOT 'native\build.ps1')
if ($LASTEXITCODE -ne 0) { throw 'WinBridge.exe compilation failed!' }

$knitExe = Join-Path $STAGE 'Knit.exe'
& $CSC /nologo /optimize+ /debug- /platform:x64 /target:winexe `
    "/win32icon:$ICO" `
    "/win32manifest:$MANIFEST" `
    "/out:$knitExe" `
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Management.dll /r:System.Windows.Forms.dll `
    "/r:$WV2_CORE" `
    "/r:$WV2_FORMS" `
    (Join-Path $ROOT 'native\KnitLauncher.cs')
if ($LASTEXITCODE -ne 0) { throw 'Knit.exe compilation failed!' }

# Copy WebView2 native & managed assemblies right beside Knit.exe
Copy-Item -Force $WV2_CORE   $STAGE
Copy-Item -Force $WV2_FORMS  $STAGE
Copy-Item -Force $WV2_LOADER $STAGE

# Also update project root copy for local convenience (gitignored)
Copy-Item -Force $knitExe    (Join-Path $ROOT 'Knit.exe')
Copy-Item -Force $WV2_CORE   $ROOT
Copy-Item -Force $WV2_FORMS  $ROOT
Copy-Item -Force $WV2_LOADER $ROOT

Write-Host '[3/4] Staging auditable Open-Source Knit server, Virtual Camera, WinBridge, Node.js, FFmpeg & scrcpy/ADB...'
Copy-Item -Force (Join-Path $ROOT 'server.mjs')             $STAGE
Copy-Item -Force (Join-Path $ROOT 'package.json')           $STAGE
Copy-Item -Force (Join-Path $ROOT 'LICENSE')                $STAGE
Copy-Item -Force (Join-Path $ROOT 'THIRD_PARTY_NOTICES.md') $STAGE
Copy-Item -Force (Join-Path $ROOT 'Install-VirtualCam.bat') $STAGE
Copy-Item -Recurse -Force (Join-Path $ROOT 'lib')           (Join-Path $STAGE 'lib')
Copy-Item -Recurse -Force (Join-Path $ROOT 'public')        (Join-Path $STAGE 'public')
Copy-Item -Recurse -Force (Join-Path $ROOT 'node_modules')  (Join-Path $STAGE 'node_modules')
Copy-Item -Force (Join-Path $ROOT 'native\WinBridge.exe')   (Join-Path $STAGE 'native\WinBridge.exe')
Copy-Item -Force (Join-Path $ROOT 'vcam\*.dll')             (Join-Path $STAGE 'vcam')
Copy-Item -Force (Join-Path $ROOT 'build\scripts\*.cmd')    (Join-Path $STAGE 'scripts')

# Bundle self-contained runtime tools
Copy-Item -Force $NODE_EXE   (Join-Path $STAGE 'tools\node.exe')
Copy-Item -Force $FFMPEG_EXE (Join-Path $STAGE 'tools\ffmpeg.exe')
if ($CF_EXE -and (Test-Path $CF_EXE)) {
    Copy-Item -Force $CF_EXE (Join-Path $STAGE 'tools\cloudflared.exe')
} else {
    Write-Warning 'cloudflared.exe not found on build machine — runtime HTTPS GitHub auto-download fallback will handle it.'
}
if ($WV2_BOOT -and (Test-Path $WV2_BOOT)) {
    Copy-Item -Force $WV2_BOOT (Join-Path $STAGE 'tools\MicrosoftEdgeWebview2Setup.exe')
}

$scrcpyFiles = @(
    'adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll',
    'scrcpy.exe', 'scrcpy-server',
    'avcodec-63.dll', 'avformat-63.dll', 'avutil-61.dll', 'swresample-7.dll',
    'SDL3.dll', 'libusb-1.0.dll'
)
foreach ($f in $scrcpyFiles) {
    $src = Join-Path $SCRCPY_DIR $f
    if (Test-Path $src) {
        Copy-Item -Force $src (Join-Path $STAGE "tools\scrcpy\$f")
    }
}

$stagedMb = [Math]::Round(((Get-ChildItem $STAGE -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 2)
Write-Host "Staged Open-Source payload: $stagedMb MB (pre-compression; zero obfuscation)"

Write-Host "[4/4] Building stylized Dark Sumi-e $APP_FILE_BASE.exe (LZMA2/ultra64)..."
$isccOk = $false
for ($try = 1; $try -le 3; $try++) {
    & $ISCC "/DMyAppVersion=$APP_DISPLAY_VER" "/DMyAppFileBase=$APP_FILE_BASE" "/DMyAppNumVer=$VER_NUM" (Join-Path $ROOT 'build\KnitSetup.iss')
    if ($LASTEXITCODE -eq 0) { $isccOk = $true; break }
    if ($try -lt 3) {
        Write-Host "ISCC hit transient file lock (attempt $try/3) — retrying in 2s..."
        Start-Sleep -Seconds 2
    }
}
if (-not $isccOk) { throw 'ISCC compilation failed!' }

$setupExe = Join-Path $DIST "$APP_FILE_BASE.exe"
$setupMb = [Math]::Round((Get-Item $setupExe).Length / 1MB, 2)
$setupSha = (Get-FileHash $setupExe -Algorithm SHA256).Hash
Write-Host ''
Write-Host "SUCCESS! Built clean Open-Source installer: $setupExe ($setupMb MB)"
Write-Host "SHA-256: $setupSha"
