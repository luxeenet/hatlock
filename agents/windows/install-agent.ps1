# ==============================================================================
# ido Windows Laptop Protection Agent v3.0.0 - Hardened Universal Installer
# Developed by Luxeenet
#
# 4-Layer Anti-Bypass Defense:
#   1. Hardware Baseline (TPM 2.0, UEFI/Secure Boot, SSD & RAM serials)
#   2. BitLocker Encryption + Automatic 48-digit Recovery Key Escrow
#   3. Microsoft Windows Autopilot 4K Hardware Hash capture (survives OS wipes)
#   4. WinRE / Safe Mode Disable + SYSTEM-only Vault + Twin Watchdogs
# ==============================================================================

param (
    [Parameter(Mandatory=$false)]
    [string]$DeviceId = "",

    [Parameter(Mandatory=$false)]
    [string]$EnrollmentToken = "",

    [Parameter(Mandatory=$false)]
    [string]$ApiUrl = "https://ido.luxeenet.com",

    [Parameter(Mandatory=$false)]
    [string]$SigningPublicKey = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEek9hvtZIr5RREFhTlL9zLBokaR1kgSU4OHJEtpgzGQdpMTLJn5RdULUazzSmK3HJqnZ9UP77caWxhdxr6Aw39g==",

    [Parameter(Mandatory=$false)]
    [string]$InstallDir = "C:\Program Files\Luxeenet\HatLock",

    [Parameter(Mandatory=$false)]
    [string]$DataDir = "C:\ProgramData\Luxeenet\HatLock",

    [Parameter(Mandatory=$false)]
    [switch]$EnableBitLocker
)

$ErrorActionPreference = "Continue"
$VaultDir = "C:\Windows\System32\GroupPolicy\Machine\Scripts\idoVault"
$AgentVersion = "3.0.0"

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   ido - HARDENED WINDOWS LAPTOP SECURITY AGENT v3.0.0      " -ForegroundColor White
Write-Host "   4-Layer Hardware, BitLocker, Autopilot & Lock Engine     " -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verify Administrative Privileges
$currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "[ERROR] Administrator privileges are required." -ForegroundColor Red
    Write-Host "Right-click Start -> Terminal (Admin) / PowerShell (Admin) and re-run." -ForegroundColor Yellow
    exit 1
}

if (-not $EnrollmentToken -and $DeviceId) {
    $EnrollmentToken = $DeviceId
}

# 2. Collect Complete Hardware Identity Baseline (Motherboard, CPU, SSD, RAM, TPM, UEFI)
Write-Host "[1/7] Collecting hardware baseline (TPM, UEFI, SSD, RAM, Autopilot)..." -ForegroundColor Yellow

$bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
$csp = Get-CimInstance Win32_ComputerSystemProduct -ErrorAction SilentlyContinue
$bb = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue
$proc = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1

$serialNumber = if ($bios -and $bios.SerialNumber) { $bios.SerialNumber.Trim() } else { "UNKNOWN-$env:COMPUTERNAME" }
$manufacturer = if ($cs -and $cs.Manufacturer) { $cs.Manufacturer.Trim() } else { "PC" }
$model = if ($cs -and $cs.Model) { $cs.Model.Trim() } else { "Windows Workstation" }
$systemUUID = if ($csp -and $csp.UUID) { $csp.UUID.Trim() } else { "" }
$mbSerial = if ($bb -and $bb.SerialNumber) { $bb.SerialNumber.Trim() } else { "" }
$cpuId = if ($proc -and $proc.ProcessorId) { $proc.ProcessorId.Trim() } else { "" }

# MAC Addresses
$macList = @()
try {
    $adapters = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue
    foreach ($adapter in $adapters) {
        if ($adapter.MACAddress) { $macList += [string]$adapter.MACAddress }
    }
} catch {}

# SSD / NVMe Serials (for SSD swap tamper detection)
$storageSerials = @()
try {
    $physDisks = Get-PhysicalDisk -ErrorAction SilentlyContinue
    foreach ($d in $physDisks) {
        if ($d.SerialNumber) { $storageSerials += ([string]$d.SerialNumber).Trim() }
    }
} catch {}
if ($storageSerials.Count -eq 0) {
    try {
        $winDisks = Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue
        foreach ($d in $winDisks) {
            if ($d.SerialNumber) { $storageSerials += ([string]$d.SerialNumber).Trim() }
        }
    } catch {}
}

# RAM Serials & Capacity (for RAM removal/swap tamper detection)
$ramSerials = @()
$ramBytes = 0L
try {
    $ramModules = Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue
    foreach ($m in $ramModules) {
        if ($m.SerialNumber) {
            $rs = ([string]$m.SerialNumber).Trim()
            if ($rs -and $rs -ne "00000000") { $ramSerials += $rs }
        }
        if ($m.Capacity) { $ramBytes += [int64]$m.Capacity }
    }
} catch {}
$ramCapacityGB = [math]::Round($ramBytes / 1GB, 1)

# TPM 2.0
$tpmPresent = $false
$tpmVersion = ""
try {
    $tpmInfo = Get-Tpm -ErrorAction SilentlyContinue
    if ($tpmInfo -and $tpmInfo.TpmPresent) { $tpmPresent = $true }
    $tpmCim = Get-CimInstance -Namespace "root\cimv2\Security\MicrosoftTpm" -ClassName Win32_Tpm -ErrorAction SilentlyContinue
    if ($tpmCim -and $tpmCim.SpecVersion) { $tpmVersion = ([string]$tpmCim.SpecVersion).Split(',')[0].Trim() }
} catch {}

# UEFI & Secure Boot
$uefiEnabled = $false
$secureBoot = $false
try {
    $sb = Confirm-SecureBootUEFI -ErrorAction SilentlyContinue
    if ($sb -eq $true) {
        $secureBoot = $true
        $uefiEnabled = $true
    } elseif ($sb -eq $false) {
        $uefiEnabled = $true
    }
} catch {}

# Windows Autopilot 4K Hardware Hash (survives OS reinstalls & SSD swaps when imported into Intune)
$autopilotHash = ""
try {
    $devDetail = Get-CimInstance -Namespace "root/cimv2/mdm/dmmap" -ClassName "MDM_DevDetail_Ext01" -Filter "InstanceID='Ext' AND ParentID='./DevDetail'" -ErrorAction SilentlyContinue
    if ($devDetail -and $devDetail.DeviceHardwareData) {
        $autopilotHash = [string]$devDetail.DeviceHardwareData
    }
} catch {}

# Absolute / Computrace firmware presence check
$absolutePresent = $false
try {
    if (Test-Path "C:\Windows\System32\rpcnetp.exe") { $absolutePresent = $true }
} catch {}

# 3. BitLocker Check, Optional Enablement & Recovery Key Escrow
Write-Host "[2/7] Inspecting BitLocker full-disk encryption & recovery key..." -ForegroundColor Yellow

$bitlockerStatus = "NOT_ENCRYPTED"
$bitlockerRecoveryKey = ""

function Read-BitLockerInfo {
    $status = "NOT_ENCRYPTED"
    $key = ""
    try {
        $out = (& manage-bde.exe -status C: 2>&1) | Out-String
        if ($out -match "Protection On" -or $out -match "Fully Encrypted") {
            $status = "ENCRYPTED_ACTIVE"
        } elseif ($out -match "Encryption in Progress") {
            $status = "ENCRYPTING"
        }
        $prot = (& manage-bde.exe -protectors -get C: 2>&1) | Out-String
        if ($prot -match "(\d{6}-\d{6}-\d{6}-\d{6}-\d{6}-\d{6}-\d{6}-\d{6})") {
            $key = $Matches[1]
        }
    } catch {}
    return @{ Status = $status; Key = $key }
}

$bl = Read-BitLockerInfo
$bitlockerStatus = $bl.Status
$bitlockerRecoveryKey = $bl.Key

if ($EnableBitLocker -and $bitlockerStatus -eq "NOT_ENCRYPTED" -and $tpmPresent) {
    Write-Host "  -> Enabling BitLocker on C: with TPM + Recovery Password protector..." -ForegroundColor Cyan
    try {
        & manage-bde.exe -protectors -add C: -RecoveryPassword | Out-Null
        & manage-bde.exe -protectors -add C: -TPM | Out-Null
        & manage-bde.exe -on C: -SkipHardwareTest | Out-Null
        Start-Sleep -Seconds 2
        $bl2 = Read-BitLockerInfo
        $bitlockerStatus = $bl2.Status
        $bitlockerRecoveryKey = $bl2.Key
    } catch {
        Write-Host "  -> BitLocker enable note: $($_.Exception.Message)" -ForegroundColor DarkYellow
    }
}

# 4. Disable Windows Recovery Environment (WinRE) & Safe Mode Reset While Financed
Write-Host "[3/7] Disabling Factory Reset (WinRE) & Safe Mode recovery..." -ForegroundColor Yellow
$winreDisabled = $false
try {
    & reagentc.exe /disable 2>&1 | Out-Null
    & bcdedit.exe /set "{current}" recoveryenabled no 2>&1 | Out-Null
    & bcdedit.exe /set "{current}" bootstatuspolicy ignoreallfailures 2>&1 | Out-Null
    $reInfo = (& reagentc.exe /info 2>&1) | Out-String
    if ($reInfo -match "Disabled") { $winreDisabled = $true }
} catch {
    Write-Host "  -> WinRE hardening note: $($_.Exception.Message)" -ForegroundColor DarkYellow
}

Write-Host "  -> Model / Serial : $manufacturer $model ($serialNumber)" -ForegroundColor Gray
Write-Host "  -> TPM / UEFI     : $(if ($tpmPresent) { 'TPM ' + $tpmVersion } else { 'None' }) / SecureBoot=$secureBoot" -ForegroundColor Gray
Write-Host "  -> SSDs Detected  : $($storageSerials.Count)  |  RAM: $ramCapacityGB GB ($($ramSerials.Count) stick serial(s))" -ForegroundColor Gray
Write-Host "  -> BitLocker      : $bitlockerStatus (Key Escrowed=$([bool]$bitlockerRecoveryKey))" -ForegroundColor Gray
Write-Host "  -> Autopilot Hash : $(if ($autopilotHash) { 'Captured (' + $autopilotHash.Length + ' chars)' } else { 'Unavailable on this OS edition' })" -ForegroundColor Gray
Write-Host "  -> WinRE Blocked  : $winreDisabled" -ForegroundColor Gray

# 5. Create Protected Directories & Hidden Backup Vault
Write-Host "[4/7] Creating system directories & hidden backup vault..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
New-Item -ItemType Directory -Force -Path $VaultDir | Out-Null

# 6. Enroll with ido Cloud API & Escrow Secrets
Write-Host "[5/7] Enrolling laptop with ido Cloud ($ApiUrl)..." -ForegroundColor Yellow
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12 -bor [System.Net.SecurityProtocolType]::Tls13

$enrollPayload = @{
    enrollmentToken = if ($EnrollmentToken) { $EnrollmentToken } else { $serialNumber }
    os = "WINDOWS"
    osVersion = [System.Environment]::OSVersion.VersionString
    agentVersion = $AgentVersion
    hardware = @{
        manufacturer = $manufacturer
        model = $model
        serialNumber = $serialNumber
        systemUUID = $systemUUID
        motherboardSerial = $mbSerial
        cpuId = $cpuId
        macAddresses = $macList
        storageSerials = $storageSerials
        tpmPresent = $tpmPresent
        tpmVersion = $tpmVersion
        secureBoot = $secureBoot
        uefiEnabled = $uefiEnabled
        bitlockerStatus = $bitlockerStatus
        bitlockerRecoveryKey = $bitlockerRecoveryKey
        autopilotHash = $autopilotHash
        winreDisabled = $winreDisabled
        ramSerials = $ramSerials
        ramCapacityGB = $ramCapacityGB
        absolutePresent = $absolutePresent
    }
} | ConvertTo-Json -Depth 6

$enrolledDeviceId = $DeviceId
$deviceToken = ""
$offlineUnlockSecret = ""
$serverSpki = $SigningPublicKey

try {
    $enrollUrl = "$($ApiUrl.TrimEnd('/'))/api/v1/agent/enroll"
    $enrollRes = Invoke-RestMethod -Uri $enrollUrl -Method POST -Body $enrollPayload -ContentType "application/json" -TimeoutSec 20
    if ($enrollRes -and $enrollRes.data -and $enrollRes.data.deviceId) {
        $enrolledDeviceId = [string]$enrollRes.data.deviceId
        if ($enrollRes.data.deviceToken) { $deviceToken = [string]$enrollRes.data.deviceToken }
        if ($enrollRes.data.offlineUnlockSecret) { $offlineUnlockSecret = [string]$enrollRes.data.offlineUnlockSecret }
        if ($enrollRes.data.signingPublicKeySpki) { $serverSpki = [string]$enrollRes.data.signingPublicKeySpki }
        Write-Host "  -> Laptop enrolled! ID: $enrolledDeviceId" -ForegroundColor Green
    }
} catch {
    Write-Host "  -> Enrollment notice: $($_.Exception.Message)" -ForegroundColor DarkYellow
    if (-not $enrolledDeviceId) { $enrolledDeviceId = $serialNumber }
}

# Write Hardened Config
$configObj = @{
    deviceId = $enrolledDeviceId
    deviceToken = $deviceToken
    offlineUnlockSecret = $offlineUnlockSecret
    serialNumber = $serialNumber
    apiUrl = $ApiUrl
    agentVersion = $AgentVersion
    signingPublicKey = $serverSpki
    storageSerials = $storageSerials
    ramSerials = $ramSerials
    ramCapacityGB = $ramCapacityGB
    installedAt = (Get-Date).ToString("o")
}
$configPath = Join-Path $DataDir "config.json"
$configObj | ConvertTo-Json -Depth 6 | Set-Content -Path $configPath -Force

# 7. Deploy Modules to InstallDir & Mirror to Hidden Vault
Write-Host "[6/7] Deploying protection modules & applying SYSTEM-only ACLs..." -ForegroundColor Yellow

$files = @(
    "HatLockAgent.ps1",
    "HatLockUserClient.ps1",
    "HatLockLockScreen.ps1"
)

foreach ($name in $files) {
    $dest = Join-Path $InstallDir $name
    $localSource = if ($PSScriptRoot) { Join-Path $PSScriptRoot $name } else { "" }
    if ($localSource -and (Test-Path $localSource)) {
        Copy-Item -Path $localSource -Destination $dest -Force
    } else {
        try {
            Invoke-WebRequest -Uri "$($ApiUrl.TrimEnd('/'))/downloads/windows/$name" -OutFile $dest -UseBasicParsing -TimeoutSec 15
        } catch {}
    }
    if (Test-Path $dest) {
        Copy-Item -Path $dest -Destination (Join-Path $VaultDir $name) -Force -ErrorAction SilentlyContinue
    }
}
Copy-Item -Path $configPath -Destination (Join-Path $VaultDir "config.json") -Force -ErrorAction SilentlyContinue

# Strict SYSTEM-only write/delete ACLs (even local Administrators get Read/Execute only!)
foreach ($dir in @($InstallDir, $DataDir, $VaultDir)) {
    try {
        & icacls.exe "$dir" /inheritance:r /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)RX" "BUILTIN\Users:(OI)(CI)RX" /t /c /q 2>&1 | Out-Null
        & attrib.exe +S +H "$dir" 2>&1 | Out-Null
    } catch {}
}

# 8. Register Twin Self-Healing SYSTEM Watchdogs + Interactive Session Companion
Write-Host "[7/7] Registering twin self-healing watchdogs & starting protection..." -ForegroundColor Yellow

$agentScriptPath = Join-Path $InstallDir "HatLockAgent.ps1"
$userClientScriptPath = Join-Path $InstallDir "HatLockUserClient.ps1"

$principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$agentScriptPath`""
$triggerBoot = New-ScheduledTaskTrigger -AtStartup
$triggerRepeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)

try {
    Unregister-ScheduledTask -TaskName "HatLockWatchdog" -Confirm:$false -ErrorAction SilentlyContinue
    Register-ScheduledTask -TaskName "HatLockWatchdog" -Action $action -Trigger @($triggerBoot, $triggerRepeat) -Principal $principal -Settings $settings -Force | Out-Null
    Write-Host "  -> Registered primary SYSTEM watchdog: HatLockWatchdog" -ForegroundColor Green
} catch {}

try {
    $triggerRepeat2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 3)
    Unregister-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Confirm:$false -ErrorAction SilentlyContinue
    Register-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Action $action -Trigger @($triggerBoot, $triggerRepeat2) -Principal $principal -Settings $settings -Force | Out-Null
    Write-Host "  -> Registered secondary recovery task: WindowsSecurityPolicyHealth" -ForegroundColor Green
} catch {}

try {
    $runKeyPath = "HKLM:\Software\Microsoft\Windows\CurrentVersion\Run"
    $runCmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$userClientScriptPath`""
    Set-ItemProperty -Path $runKeyPath -Name "HatLockUserCompanion" -Value $runCmd -Force
    Write-Host "  -> Registered interactive desktop companion in HKLM Run" -ForegroundColor Green
} catch {}

# Restart live processes cleanly
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like "*HatLockAgent.ps1*" -or $_.CommandLine -like "*HatLockUserClient.ps1*"
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

Start-Process "powershell.exe" -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$agentScriptPath`"" -WindowStyle Hidden
Start-Process "powershell.exe" -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$userClientScriptPath`"" -WindowStyle Hidden

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "   ido LAPTOP PROTECTION v3.0.0 IS NOW ACTIVE               " -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "Hardware  : $manufacturer $model (S/N: $serialNumber)" -ForegroundColor White
Write-Host "Device ID : $enrolledDeviceId" -ForegroundColor Cyan
Write-Host "Next Step : Set UEFI Supervisor Password & disable USB Boot in BIOS," -ForegroundColor Yellow
Write-Host "            then record it in Devices -> Manage -> BIOS Vault." -ForegroundColor Yellow
Write-Host ""
