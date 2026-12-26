# ==============================================================================
# HatLock Enterprise Android DPC — Reproducible Signed APK Builder
# Uses Android SDK CLI tools (aapt2, javac, d8, zipalign, apksigner)
# Outputs: apps/api/public/downloads/android/HatLockEnterpriseAgent.apk
# ==============================================================================

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path "$ScriptDir\..\..").Path

$SdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$BuildToolsDir = Join-Path $SdkRoot "build-tools\34.0.0"
$PlatformJar = Join-Path $SdkRoot "platforms\android-34\android.jar"

$JavaHome = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Program Files\Java\jdk-17" }
$Javac = Join-Path $JavaHome "bin\javac.exe"
$Keytool = Join-Path $JavaHome "bin\keytool.exe"
$Jar = Join-Path $JavaHome "bin\jar.exe"

$Aapt2 = Join-Path $BuildToolsDir "aapt2.exe"
$D8 = Join-Path $BuildToolsDir "d8.bat"
$ZipAlign = Join-Path $BuildToolsDir "zipalign.exe"
$ApkSigner = Join-Path $BuildToolsDir "apksigner.bat"

foreach ($tool in @($Javac, $Keytool, $Jar, $Aapt2, $D8, $ZipAlign, $ApkSigner, $PlatformJar)) {
    if (-not (Test-Path $tool)) {
        throw "Required Android build tool not found: $tool"
    }
}

$BuildDir = Join-Path $ScriptDir "build"
$CompiledResDir = Join-Path $BuildDir "res-compiled"
$GenDir = Join-Path $BuildDir "gen"
$ClassesDir = Join-Path $BuildDir "classes"
$DexDir = Join-Path $BuildDir "dex"
$OutApkDir = Join-Path $RepoRoot "apps\api\public\downloads\android"
$FinalApk = Join-Path $OutApkDir "HatLockEnterpriseAgent.apk"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path $CompiledResDir, $GenDir, $ClassesDir, $DexDir, $OutApkDir | Out-Null

# 1. Release Keystore (create once locally, never commit private keystore)
$KeystorePath = if ($env:HATLOCK_KEYSTORE_PATH) { $env:HATLOCK_KEYSTORE_PATH } else { Join-Path $ScriptDir "hatlock-release.jks" }
$KeystorePass = if ($env:HATLOCK_KEYSTORE_PASS) { $env:HATLOCK_KEYSTORE_PASS } else { "HatLockProd2026!" }
$KeyAlias = if ($env:HATLOCK_KEY_ALIAS) { $env:HATLOCK_KEY_ALIAS } else { "hatlock" }

if (-not (Test-Path $KeystorePath)) {
    Write-Host "[1/7] Generating release signing keystore..." -ForegroundColor Cyan
    & $Keytool -genkeypair -v `
        -keystore $KeystorePath `
        -storetype PKCS12 `
        -alias $KeyAlias `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -storepass $KeystorePass `
        -keypass $KeystorePass `
        -dname "CN=HatLock Enterprise, OU=MDM, O=Luxeenet, L=Dar es Salaam, C=TZ" | Out-Null
} else {
    Write-Host "[1/7] Using existing signing keystore: $KeystorePath" -ForegroundColor Cyan
}

# 2. Compile Android resources
Write-Host "[2/7] Compiling Android resources with aapt2..." -ForegroundColor Cyan
$ResZip = Join-Path $BuildDir "resources.zip"
& $Aapt2 compile --dir "$ScriptDir\src\main\res" -o $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

# 3. Link manifest + resources & generate R.java
Write-Host "[3/7] Linking manifest and generating R.java..." -ForegroundColor Cyan
$UnalignedApk = Join-Path $BuildDir "unsigned-unaligned.apk"
& $Aapt2 link `
    -o $UnalignedApk `
    -I $PlatformJar `
    --manifest "$ScriptDir\src\main\AndroidManifest.xml" `
    --java $GenDir `
    --auto-add-overlay `
    --min-sdk-version 26 `
    --target-sdk-version 34 `
    --version-code 1 `
    --version-name "1.0.0" `
    $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

# 4. Compile Java source files (bytecode target 8 for d8)
Write-Host "[4/7] Compiling Java sources..." -ForegroundColor Cyan
$JavaFiles = @(
    (Get-ChildItem -Path $GenDir -Filter "*.java" -Recurse | Select-Object -ExpandProperty FullName),
    (Get-ChildItem -Path "$ScriptDir\src\main\java" -Filter "*.java" -Recurse | Select-Object -ExpandProperty FullName)
) | ForEach-Object { $_ }

& $Javac --release 8 -cp $PlatformJar -d $ClassesDir $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac compilation failed" }

# 5. Dex bytecode with d8
Write-Host "[5/7] Converting bytecode to classes.dex with d8..." -ForegroundColor Cyan
$ClassFiles = Get-ChildItem -Path $ClassesDir -Filter "*.class" -Recurse | Select-Object -ExpandProperty FullName
$DexJar = Join-Path $BuildDir "classes.jar"
& $Jar cf $DexJar -C $ClassesDir .
if ($LASTEXITCODE -ne 0) { throw "jar creation failed" }

& cmd /c "`"$D8`" --min-api 26 --lib `"$PlatformJar`" --output `"$DexDir`" `"$DexJar`""
if ($LASTEXITCODE -ne 0) { throw "d8 dexing failed" }

# Add classes.dex to APK (using jar uf which preserves zip structure cleanly)
Write-Host "[6/7] Packaging classes.dex and aligning APK..." -ForegroundColor Cyan
Copy-Item -Path $UnalignedApk -Destination (Join-Path $BuildDir "with-dex.zip") -Force
& $Jar uf (Join-Path $BuildDir "with-dex.zip") -C $DexDir classes.dex
if ($LASTEXITCODE -ne 0) { throw "Adding classes.dex failed" }

$AlignedApk = Join-Path $BuildDir "unsigned-aligned.apk"
& $ZipAlign -f -p 4 (Join-Path $BuildDir "with-dex.zip") $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

# 7. Sign APK with v1, v2, and v3 schemes
Write-Host "[7/7] Signing APK with apksigner..." -ForegroundColor Cyan
& cmd /c "`"$ApkSigner`" sign --ks `"$KeystorePath`" --ks-pass `"pass:$KeystorePass`" --key-pass `"pass:$KeystorePass`" --ks-key-alias `"$KeyAlias`" --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out `"$FinalApk`" `"$AlignedApk`""
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

# Verify signature & compute RFC Base64URL SHA-256 certificate checksum
$VerifyOutput = & cmd /c "`"$ApkSigner`" verify --verbose --print-certs `"$FinalApk`""
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

Write-Host ""
Write-Host "=== APK VERIFICATION ===" -ForegroundColor Green
$VerifyOutput | Write-Host

$Sha256Match = ($VerifyOutput | Select-String -Pattern "SHA-256 digest:\s*([0-9a-fA-F]+)" | Select-Object -First 1)
if (-not $Sha256Match) { throw "Could not extract SHA-256 certificate digest from apksigner output" }
$HexDigest = $Sha256Match.Matches[0].Groups[1].Value
$Bytes = for ($i = 0; $i -lt $HexDigest.Length; $i += 2) { [Convert]::ToByte($HexDigest.Substring($i, 2), 16) }
$Base64UrlChecksum = [Convert]::ToBase64String([byte[]]$Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')

$ApkSize = (Get-Item $FinalApk).Length
Write-Host ""
Write-Host "SUCCESS! Signed Android Enterprise DPC APK built:" -ForegroundColor Green
Write-Host "  Path     : $FinalApk" -ForegroundColor White
Write-Host "  Size     : $ApkSize bytes" -ForegroundColor White
Write-Host "  SHA-256  : $HexDigest" -ForegroundColor Cyan
Write-Host "  Checksum : $Base64UrlChecksum" -ForegroundColor Yellow

Set-Content -Path (Join-Path $BuildDir "checksum.txt") -Value $Base64UrlChecksum -NoNewline
