# ==============================================================================
# ido Windows Laptop Protection Agent v3.1.0 - Hardened Universal Installer
# Developed by Luxeenet
#
# Anti-Bypass & Anti-Deletion Defense:
#   1. Hardware Baseline (TPM 2.0, UEFI/Secure Boot, SSD & RAM serials)
#   2. BitLocker Encryption + Automatic 48-digit Recovery Key Escrow
#   3. Microsoft Windows Autopilot 4K Hardware Hash capture (survives OS wipes)
#   4. WinRE / Safe Mode Disable + SYSTEM-only Vault + Fileless Registry Store
#      + Self-Contained -EncodedCommand Recovery Task + Optional Standard User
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
    [switch]$EnableBitLocker,

    [Parameter(Mandatory=$false)]
    [switch]$CreateStandardUser,

    [Parameter(Mandatory=$false)]
    [string]$BorrowerUsername = "Borrower",

    [Parameter(Mandatory=$false)]
    [string]$AdminUsername = "IdoAdmin"
)

$ErrorActionPreference = "Continue"
$VaultDir = "C:\Windows\System32\GroupPolicy\Machine\Scripts\idoVault"
$RegStorePath = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\IdoStore"
$AgentVersion = "3.1.0"

function New-StrongRandomPassword {
    param([int]$Length = 16)
    $chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%+=".ToCharArray()
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    $sb = New-Object System.Text.StringBuilder
    for ($i = 0; $i -lt $Length; $i++) {
        [void]$sb.Append($chars[$bytes[$i] % $chars.Length])
    }
    return $sb.ToString()
}

function Compress-FileToBase64 {
    param([string]$Path)
    $raw = [System.IO.File]::ReadAllBytes($Path)
    $ms = New-Object System.IO.MemoryStream
    try {
        $gz = New-Object System.IO.Compression.GZipStream($ms, [System.IO.Compression.CompressionMode]::Compress, $true)
        try {
            $gz.Write($raw, 0, $raw.Length)
        } finally {
            $gz.Dispose()
        }
        return [Convert]::ToBase64String($ms.ToArray())
    } finally {
        $ms.Dispose()
    }
}

function Get-FileSha256Hex {
    param([string]$Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.IO.File]::ReadAllBytes($Path)
        $hash = $sha.ComputeHash($bytes)
        return ([BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function Set-IdoStoreAcl {
    param([string]$KeySubPath)
    try {
        $regKey = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($KeySubPath, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::ChangePermissions)
        if (-not $regKey) { return }
        try {
            $acl = New-Object System.Security.AccessControl.RegistrySecurity
            $acl.SetAccessRuleProtection($true, $false)
            $sysSid = New-Object System.Security.Principal.SecurityIdentifier("S-1-5-18")
            $admSid = New-Object System.Security.Principal.SecurityIdentifier("S-1-5-32-544")
            $sysRule = New-Object System.Security.AccessControl.RegistryAccessRule($sysSid, "FullControl", "ContainerInherit,ObjectInherit", "None", "Allow")
            $admRule = New-Object System.Security.AccessControl.RegistryAccessRule($admSid, "ReadKey", "ContainerInherit,ObjectInherit", "None", "Allow")
            $acl.SetOwner($sysSid)
            $acl.AddAccessRule($sysRule)
            $acl.AddAccessRule($admRule)
            $regKey.SetAccessControl($acl)
        } finally {
            $regKey.Close()
        }
    } catch {
        Write-Host "  -> Registry ACL note: $($_.Exception.Message)" -ForegroundColor DarkYellow
    }
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   ido - HARDENED WINDOWS LAPTOP SECURITY AGENT v3.1.0      " -ForegroundColor White
Write-Host "   Fileless Self-Healing, BitLocker, Autopilot & Lock       " -ForegroundColor Cyan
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

# 5. Reset Existing Hardened ACLs (Re-install Safety) & Create Directories
Write-Host "[4/7] Creating system directories & hidden backup vault..." -ForegroundColor Yellow
foreach ($dir in @($InstallDir, $DataDir, $VaultDir)) {
    if (Test-Path $dir) {
        try {
            & attrib.exe -S -H "$dir" 2>&1 | Out-Null
            & takeown.exe /F "$dir" /R /D Y 2>&1 | Out-Null
            & icacls.exe "$dir" /reset /T /C /Q 2>&1 | Out-Null
        } catch {}
    }
}
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
New-Item -ItemType Directory -Force -Path $VaultDir | Out-Null

# Optional Privilege Separation: Create Standard Borrower Account & Vaulted Local Admin
$localAdminUsernameEscrow = ""
$localAdminPasswordEscrow = ""
if ($CreateStandardUser) {
    Write-Host "  -> Configuring Standard Borrower user & vaulted Admin account..." -ForegroundColor Cyan
    try {
        $localAdminUsernameEscrow = $AdminUsername
        $localAdminPasswordEscrow = New-StrongRandomPassword -Length 16
        $secAdminPwd = ConvertTo-SecureString $localAdminPasswordEscrow -AsPlainText -Force
        $existingAdmin = Get-LocalUser -Name $AdminUsername -ErrorAction SilentlyContinue
        if ($existingAdmin) {
            Set-LocalUser -Name $AdminUsername -Password $secAdminPwd -PasswordNeverExpires $true -ErrorAction Stop
        } else {
            New-LocalUser -Name $AdminUsername -Password $secAdminPwd -FullName "ido Recovery Admin" -Description "Vaulted local administrator account" -PasswordNeverExpires -ErrorAction Stop | Out-Null
        }
        $adminGroupMembers = Get-LocalGroupMember -Group "Administrators" -ErrorAction SilentlyContinue
        if (-not ($adminGroupMembers | Where-Object { $_.Name -like "*\$AdminUsername" })) {
            Add-LocalGroupMember -Group "Administrators" -Member $AdminUsername -ErrorAction SilentlyContinue
        }

        $existingBorrower = Get-LocalUser -Name $BorrowerUsername -ErrorAction SilentlyContinue
        if (-not $existingBorrower) {
            $secBorrowerPwd = ConvertTo-SecureString "Borrower123!" -AsPlainText -Force
            New-LocalUser -Name $BorrowerUsername -Password $secBorrowerPwd -FullName "Device Borrower" -Description "Standard user account for daily use" -PasswordNeverExpires -ErrorAction Stop | Out-Null
        }
        $usersGroupMembers = Get-LocalGroupMember -Group "Users" -ErrorAction SilentlyContinue
        if (-not ($usersGroupMembers | Where-Object { $_.Name -like "*\$BorrowerUsername" })) {
            Add-LocalGroupMember -Group "Users" -Member $BorrowerUsername -ErrorAction SilentlyContinue
        }
        Remove-LocalGroupMember -Group "Administrators" -Member $BorrowerUsername -ErrorAction SilentlyContinue
        Write-Host "  -> Ready: '$AdminUsername' (Admin, password escrowed) & '$BorrowerUsername' (Standard User)." -ForegroundColor Green
    } catch {
        Write-Host "  -> Standard user setup note: $($_.Exception.Message)" -ForegroundColor DarkYellow
        $localAdminUsernameEscrow = ""
        $localAdminPasswordEscrow = ""
    }
}

# 6. Enroll with ido Cloud API & Escrow Secrets
Write-Host "[5/7] Enrolling laptop with ido Cloud ($ApiUrl)..." -ForegroundColor Yellow
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12 -bor [System.Net.SecurityProtocolType]::Tls13

$hwPayload = @{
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
if ($localAdminPasswordEscrow) {
    $hwPayload["localAdminUsername"] = $localAdminUsernameEscrow
    $hwPayload["localAdminPassword"] = $localAdminPasswordEscrow
}

$enrollPayload = @{
    enrollmentToken = if ($EnrollmentToken) { $EnrollmentToken } else { $serialNumber }
    os = "WINDOWS"
    osVersion = [System.Environment]::OSVersion.VersionString
    agentVersion = $AgentVersion
    hardware = $hwPayload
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

# 7. Deploy Modules, Build Fileless Registry Store & Apply SYSTEM-Only ACLs
Write-Host "[6/7] Deploying modules, fileless registry store & SYSTEM-only ACLs..." -ForegroundColor Yellow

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

# Build Self-Contained Fileless Recovery Script (zero dependency on disk files)
$recoveryScript = @'
$ErrorActionPreference='SilentlyContinue'
$rk='HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\IdoStore'
if(!(Test-Path $rk)){exit 0}
$st=gp $rk;$id=$st.InstallDir;$dd=$st.DataDir;$vd=$st.VaultDir
if(!$id -or !$dd -or !$vd){exit 0}
$sha=[Security.Cryptography.SHA256]::Create()
function _h($p){if(!(Test-Path $p)){return ''};([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($p)))-replace'-','').ToLowerInvariant()}
function _d($b){$ms=New-Object IO.MemoryStream(,[Convert]::FromBase64String($b));$gz=New-Object IO.Compression.GZipStream($ms,[IO.Compression.CompressionMode]0);$o=New-Object IO.MemoryStream;$gz.CopyTo($o);$gz.Dispose();$ms.Dispose();$o.ToArray()}
$tp=$false
$mp=@(@('Agent','HatLockAgent.ps1',$id),@('UserClient','HatLockUserClient.ps1',$id),@('LockScreen','HatLockLockScreen.ps1',$id),@('Config','config.json',$dd))
foreach($m in $mp){
$bl=$st.($m[0]+'Blob');$eh=$st.($m[0]+'Hash');if(!$bl -or !$eh){continue}
$t1=Join-Path $m[2] $m[1];$t2=Join-Path $vd $m[1]
if((_h $t1)-ne $eh -or (_h $t2)-ne $eh){
ni -ItemType Directory -Force $m[2],$vd|Out-Null;$by=_d $bl
[IO.File]::WriteAllBytes($t1,$by);[IO.File]::WriteAllBytes($t2,$by);$tp=$true
}}
$sha.Dispose()
if($tp){
foreach($x in $id,$dd,$vd){
icacls $x /setowner 'NT AUTHORITY\SYSTEM' /t /c /q|Out-Null
icacls $x /inheritance:r /grant:r 'NT AUTHORITY\SYSTEM:(OI)(CI)F' 'BUILTIN\Administrators:(OI)(CI)RX' 'BUILTIN\Users:(OI)(CI)RX' /t /c /q|Out-Null
icacls $x /deny 'BUILTIN\Users:(OI)(CI)(D,DC,WD,AD,WEA,WA)' /t /c /q|Out-Null
attrib +S +H $x|Out-Null
}
sc (Join-Path $dd 'file_tamper.flag') 'AGENT_FILES_DELETED_AND_RESTORED' -Force
}
$uc=Join-Path $id 'HatLockUserClient.ps1';$ap=Join-Path $id 'HatLockAgent.ps1'
$rK='HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'
$ex='powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$uc+'"'
if((gp $rK 'HatLockUserCompanion').HatLockUserCompanion -ne $ex){sp $rK 'HatLockUserCompanion' $ex -Force}
if(!(Get-ScheduledTask 'HatLockWatchdog')){
$p=New-ScheduledTaskPrincipal 'NT AUTHORITY\SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$a=New-ScheduledTaskAction 'powershell.exe' ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$ap+'"')
$t1=New-ScheduledTaskTrigger -AtStartup;$t2=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
$s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)
Register-ScheduledTask 'HatLockWatchdog' -Action $a -Trigger $t1,$t2 -Principal $p -Settings $s -Force|Out-Null
}
$lv=gwmi Win32_Process|?{$_.CommandLine-like'*HatLockAgent.ps1*'}
if($tp -or !$lv){saps 'powershell.exe' ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$ap+'"') -WindowStyle Hidden}
'@
$recoveryCmdEncoded = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($recoveryScript))

# Populate SYSTEM-protected Registry Backup Store (IdoStore)
$regSubPath = "SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\IdoStore"
try {
    if (Test-Path $RegStorePath) {
        try {
            $rkOwn = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($regSubPath, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::TakeOwnership)
            if ($rkOwn) {
                $admAcl = $rkOwn.GetAccessControl()
                $admSid = New-Object System.Security.Principal.SecurityIdentifier("S-1-5-32-544")
                $admAcl.SetOwner($admSid)
                $admAcl.AddAccessRule((New-Object System.Security.AccessControl.RegistryAccessRule($admSid, "FullControl", "ContainerInherit,ObjectInherit", "None", "Allow")))
                $rkOwn.SetAccessControl($admAcl)
                $rkOwn.Close()
            }
        } catch {}
    } else {
        New-Item -Path $RegStorePath -Force | Out-Null
    }
    Set-ItemProperty -Path $RegStorePath -Name "InstallDir" -Value $InstallDir -Force
    Set-ItemProperty -Path $RegStorePath -Name "DataDir" -Value $DataDir -Force
    Set-ItemProperty -Path $RegStorePath -Name "VaultDir" -Value $VaultDir -Force
    Set-ItemProperty -Path $RegStorePath -Name "RecoveryCmd" -Value $recoveryCmdEncoded -Force
    Set-ItemProperty -Path $RegStorePath -Name "Version" -Value $AgentVersion -Force

    $storeItems = @(
        @{ Key = "Agent"; Path = (Join-Path $InstallDir "HatLockAgent.ps1") },
        @{ Key = "UserClient"; Path = (Join-Path $InstallDir "HatLockUserClient.ps1") },
        @{ Key = "LockScreen"; Path = (Join-Path $InstallDir "HatLockLockScreen.ps1") },
        @{ Key = "Config"; Path = $configPath }
    )
    foreach ($item in $storeItems) {
        if (Test-Path $item.Path) {
            Set-ItemProperty -Path $RegStorePath -Name ($item.Key + "Blob") -Value (Compress-FileToBase64 -Path $item.Path) -Force
            Set-ItemProperty -Path $RegStorePath -Name ($item.Key + "Hash") -Value (Get-FileSha256Hex -Path $item.Path) -Force
        }
    }
    Set-IdoStoreAcl -KeySubPath $regSubPath
    Write-Host "  -> Sealed fileless Registry Store (IdoStore) with SYSTEM-only write ACL" -ForegroundColor Green
} catch {
    Write-Host "  -> Registry Store note: $($_.Exception.Message)" -ForegroundColor DarkYellow
}

# Strict SYSTEM-only ownership & write/delete ACLs + explicit Deny Delete for Users
foreach ($dir in @($InstallDir, $DataDir, $VaultDir)) {
    try {
        & icacls.exe "$dir" /setowner "NT AUTHORITY\SYSTEM" /t /c /q 2>&1 | Out-Null
        & icacls.exe "$dir" /inheritance:r /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)RX" "BUILTIN\Users:(OI)(CI)RX" /t /c /q 2>&1 | Out-Null
        & icacls.exe "$dir" /deny "BUILTIN\Users:(OI)(CI)(D,DC,WD,AD,WEA,WA)" /t /c /q 2>&1 | Out-Null
        & attrib.exe +S +H "$dir" 2>&1 | Out-Null
    } catch {}
}

# 8. Register Primary Watchdog + Fileless Recovery Task + Interactive Companion
Write-Host "[7/7] Registering primary watchdog & fileless recovery task..." -ForegroundColor Yellow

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
    $recoveryAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand $recoveryCmdEncoded"
    $triggerRepeat2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
    Unregister-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Confirm:$false -ErrorAction SilentlyContinue
    Register-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Action $recoveryAction -Trigger @($triggerBoot, $triggerRepeat2) -Principal $principal -Settings $settings -Force | Out-Null
    Write-Host "  -> Registered fileless recovery task: WindowsSecurityPolicyHealth ($($recoveryCmdEncoded.Length) b64 chars)" -ForegroundColor Green
} catch {
    Write-Host "  -> Fileless recovery task note: $($_.Exception.Message)" -ForegroundColor DarkYellow
}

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
Write-Host "   ido LAPTOP PROTECTION v3.1.0 IS NOW ACTIVE               " -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "Hardware  : $manufacturer $model (S/N: $serialNumber)" -ForegroundColor White
Write-Host "Device ID : $enrolledDeviceId" -ForegroundColor Cyan
if ($localAdminPasswordEscrow) {
    Write-Host "Handover  : Admin '$localAdminUsernameEscrow' password was escrowed to ido Cloud." -ForegroundColor Yellow
    Write-Host "            Sign the borrower into '$BorrowerUsername' (Standard User) and remove" -ForegroundColor Yellow
    Write-Host "            Admin rights from any account the customer will use." -ForegroundColor Yellow
}
Write-Host "Next Step : Set UEFI Supervisor Password & disable USB Boot in BIOS," -ForegroundColor Yellow
Write-Host "            then record it in Devices -> Manage -> BIOS Vault." -ForegroundColor Yellow
Write-Host ""
