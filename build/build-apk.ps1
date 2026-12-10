$ErrorActionPreference = 'Stop'

$ROOT = Split-Path -Parent $PSScriptRoot
$ANDROID_DIR = Join-Path $ROOT 'android\app\src\main'
$RES_DIR = Join-Path $ANDROID_DIR 'res'
$JAVA_DIR = Join-Path $ANDROID_DIR 'java'
$MANIFEST = Join-Path $ANDROID_DIR 'AndroidManifest.xml'

# Derive APK version & output filename automatically from package.json
$PKG_VER = ((Get-Content (Join-Path $ROOT 'package.json') -Raw | ConvertFrom-Json).version).Trim()
if ($PKG_VER -match '^(\d+\.\d+\.\d+)(?:-(.+))?$') {
    $VER_BASE = $Matches[1]
    if ($Matches[2]) {
        $preParts = ($Matches[2] -split '[-.]+') | Where-Object { $_ } | ForEach-Object { $_.Substring(0,1).ToUpper() + $_.Substring(1).ToLower() }
        $APP_DISPLAY_VER = "Knit v$VER_BASE $($preParts -join ' ')"
        $APK_FILENAME    = "Knit-v$VER_BASE-$($preParts -join '-').apk"
    } else {
        $APP_DISPLAY_VER = "Knit v$VER_BASE"
        $APK_FILENAME    = "Knit-v$VER_BASE.apk"
    }
} else {
    $APP_DISPLAY_VER = "Knit v$PKG_VER"
    $APK_FILENAME    = "Knit-v$PKG_VER.apk"
}
Write-Host "Building Android APK: $APP_DISPLAY_VER ($APK_FILENAME)..."

# Locate JDK 17+ dynamically (JAVA_HOME -> Adoptium -> PATH)
$JDK_BIN = $null
if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\javac.exe'))) {
    $JDK_BIN = Join-Path $env:JAVA_HOME 'bin'
} else {
    $adoptium = Get-ChildItem 'C:\Program Files\Eclipse Adoptium\jdk-*' -Directory -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | Select-Object -First 1
    if ($adoptium -and (Test-Path (Join-Path $adoptium.FullName 'bin\javac.exe'))) {
        $JDK_BIN = Join-Path $adoptium.FullName 'bin'
    } else {
        $javacCmd = Get-Command javac -ErrorAction SilentlyContinue
        if ($javacCmd) { $JDK_BIN = Split-Path -Parent $javacCmd.Source }
    }
}
if (-not $JDK_BIN) { throw 'JDK 17+ not found! Install Eclipse Adoptium JDK 17 or set $env:JAVA_HOME.' }

# Locate Android SDK dynamically (must actually contain build-tools & platforms)
$SDK_DIR = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    "$env:LOCALAPPDATA\Android\Sdk",
    (Join-Path $env:USERPROFILE 'knit-build-tools\android-sdk')
) | Where-Object { $_ -and (Test-Path (Join-Path $_ 'build-tools')) -and (Test-Path (Join-Path $_ 'platforms')) } | Select-Object -First 1
if (-not $SDK_DIR) { throw 'Android SDK with build-tools & platforms not found! Set $env:ANDROID_HOME or install Android SDK Build-Tools 35.' }

$BT_DIR = @(
    (Join-Path $SDK_DIR 'build-tools\35.0.0'),
    (Get-ChildItem (Join-Path $SDK_DIR 'build-tools') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1 | ForEach-Object { $_.FullName })
) | Where-Object { $_ -and (Test-Path (Join-Path $_ 'aapt2.exe')) } | Select-Object -First 1
if (-not $BT_DIR) { throw "Android SDK build-tools not found under $SDK_DIR." }

$ANDROID_JAR = @(
    (Join-Path $SDK_DIR 'platforms\android-35\android.jar'),
    (Join-Path $SDK_DIR 'platforms\android-34\android.jar')
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $ANDROID_JAR) { throw "android.jar (API 34/35) not found under $SDK_DIR\platforms." }

$AAPT2     = Join-Path $BT_DIR 'aapt2.exe'
$D8        = Join-Path $BT_DIR 'd8.bat'
$D8_JAR    = Join-Path $BT_DIR 'lib\d8.jar'
$ZIPALIGN  = Join-Path $BT_DIR 'zipalign.exe'
$APKSIGNER = Join-Path $BT_DIR 'apksigner.bat'
$JAVA      = Join-Path $JDK_BIN 'java.exe'
$JAVAC     = Join-Path $JDK_BIN 'javac.exe'
$KEYTOOL   = Join-Path $JDK_BIN 'keytool.exe'
$PROGUARD  = Join-Path $ROOT 'android\proguard-rules.pro'

$env:JAVA_HOME = Split-Path -Parent $JDK_BIN
$env:PATH = "$JDK_BIN;$env:PATH"

$WORK = Join-Path $ROOT 'build\apk-work'
if (Test-Path $WORK) { Remove-Item -Recurse -Force $WORK }
New-Item -ItemType Directory -Force -Path $WORK | Out-Null
$GEN_DIR   = Join-Path $WORK 'gen'
$CLS_DIR   = Join-Path $WORK 'classes'
$DEX_DIR   = Join-Path $WORK 'dex'
$DIST_DIR  = Join-Path $ROOT 'dist'
New-Item -ItemType Directory -Force -Path $GEN_DIR, $CLS_DIR, $DEX_DIR, $DIST_DIR | Out-Null

$RES_ZIP      = Join-Path $WORK 'compiled_res.zip'
$UNSIGNED_APK = Join-Path $WORK 'knit-unsigned.apk'
$PACKED_APK   = Join-Path $WORK 'knit-packed.apk'
$ALIGNED_APK  = Join-Path $WORK 'knit-aligned.apk'
$FINAL_APK    = Join-Path $DIST_DIR $APK_FILENAME
$PACK_SCRIPT  = Join-Path $PSScriptRoot 'pack-apk.mjs'

# Keystore handling — NEVER hardcode release passwords in public source!
# Maintainer releases: place private build\knit-beta.keystore locally and set $env:KNIT_KEYSTORE_PASS.
# Community builds from source: auto-generates a local dev signing keystore in build\knit-dev.keystore.
$RELEASE_KS = if ($env:KNIT_KEYSTORE) { $env:KNIT_KEYSTORE } else { Join-Path $ROOT 'build\knit-beta.keystore' }
$KS_ALIAS   = if ($env:KNIT_KEYSTORE_ALIAS) { $env:KNIT_KEYSTORE_ALIAS } else { 'knit_release' }
$KS_PASS    = $env:KNIT_KEYSTORE_PASS

if ((Test-Path $RELEASE_KS) -and $KS_PASS) {
    $KEYSTORE = $RELEASE_KS
} elseif (Test-Path $RELEASE_KS) {
    throw "Found $RELEASE_KS — please set `$env:KNIT_KEYSTORE_PASS before running build-apk.ps1."
} else {
    $KEYSTORE = Join-Path $ROOT 'build\knit-dev.keystore'
    $KS_ALIAS = 'knit_dev'
    $KS_PASS  = if ($KS_PASS) { $KS_PASS } else { 'android-dev-local' }
    if (-not (Test-Path $KEYSTORE)) {
        Write-Host 'Generating local dev signing keystore (build\knit-dev.keystore — gitignored)...'
        & $KEYTOOL -genkeypair -v `
            -keystore $KEYSTORE `
            -storepass $KS_PASS `
            -keypass $KS_PASS `
            -alias $KS_ALIAS `
            -keyalg RSA -keysize 2048 -validity 10000 `
            -dname 'CN=Knit Local Build, OU=Open Source, O=Knit, L=Local, C=EG'
        if ($LASTEXITCODE -ne 0) { throw 'keytool failed' }
    }
}

Write-Host '[1/6] Compiling Android resources with aapt2...'
& $AAPT2 compile --dir $RES_DIR -o $RES_ZIP
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

Write-Host '[2/6] Linking resources & generating R.java...'
& $AAPT2 link -o $UNSIGNED_APK `
    -I $ANDROID_JAR `
    --manifest $MANIFEST `
    --java $GEN_DIR `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-name $APP_DISPLAY_VER `
    --auto-add-overlay `
    $RES_ZIP
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

Write-Host '[3/6] Compiling Java sources...'
$javaFiles = @(
    Get-ChildItem -Path $GEN_DIR -Recurse -Filter '*.java' | ForEach-Object { $_.FullName }
    Get-ChildItem -Path $JAVA_DIR -Recurse -Filter '*.java' | ForEach-Object { $_.FullName }
)
& $JAVAC --release 11 -encoding UTF-8 -classpath $ANDROID_JAR -d $CLS_DIR @javaFiles
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

Write-Host '[4/6] Shrinking & optimizing Open-Source DEX with Google R8 (zero obfuscation)...'
$classFiles = Get-ChildItem -Path $CLS_DIR -Recurse -Filter '*.class' | ForEach-Object { $_.FullName }
if ((Test-Path $D8_JAR) -and (Test-Path $PROGUARD)) {
    & $JAVA -Xmx1024m -cp $D8_JAR com.android.tools.r8.R8 `
        --release `
        --min-api 24 `
        --lib $ANDROID_JAR `
        --pg-conf $PROGUARD `
        --output $DEX_DIR `
        @classFiles
    if ($LASTEXITCODE -ne 0) { throw 'R8 DEX conversion failed' }
} else {
    & $D8 --release --min-api 24 --lib $ANDROID_JAR --output $DEX_DIR @classFiles
    if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }
}

Write-Host '[5/6] Packaging clean Gradle-standard APK (zero Data Descriptors) & running zipalign...'
& node $PACK_SCRIPT $UNSIGNED_APK (Join-Path $DEX_DIR 'classes.dex') $PACKED_APK
if ($LASTEXITCODE -ne 0) { throw 'pack-apk.mjs failed' }

& $ZIPALIGN -p -f 4 $PACKED_APK $ALIGNED_APK
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

Write-Host "[6/6] Signing & verifying $APK_FILENAME..."
& $APKSIGNER sign `
    --ks $KEYSTORE `
    --ks-key-alias $KS_ALIAS `
    --ks-pass "pass:$KS_PASS" `
    --key-pass "pass:$KS_PASS" `
    --min-sdk-version 24 `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --out $FINAL_APK `
    $ALIGNED_APK
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign failed' }

& $ZIPALIGN -c -v 4 $FINAL_APK
if ($LASTEXITCODE -ne 0) { throw 'zipalign verify failed' }

& $APKSIGNER verify --verbose --min-sdk-version 21 $FINAL_APK
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify failed' }

$sizeKb = [Math]::Round((Get-Item $FINAL_APK).Length / 1KB, 1)
$apkSha = (Get-FileHash $FINAL_APK -Algorithm SHA256).Hash
Write-Host ''
Write-Host "SUCCESS! Built & signed clean Open-Source APK: $FINAL_APK ($sizeKb KB)"
Write-Host "SHA-256: $apkSha"
Write-Host '--- APK Badging ---'
& $AAPT2 dump badging $FINAL_APK | Select-String -Pattern 'package:|application-label|application-icon|sdkVersion|targetSdkVersion'
