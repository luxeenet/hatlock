# ==============================================================================
# ido Windows Security & Anti-Bypass Watchdog Daemon v3.1.0
# Developed by Luxeenet
#
# Runs as NT AUTHORITY\SYSTEM:
#   - Self-heals deleted scripts/config/tasks from hidden SYSTEM-only idoVault
#     and mutually maintains the fileless IdoStore recovery task
#   - Keeps Windows Factory Reset (WinRE) disabled while financed
#   - Detects SSD / RAM swap & deleted-file tampering and reports to ido Cloud
#   - Verifies ECDSA P-256 signed commands & signed policy leases
#   - Enforces offline grace-period auto-lock & supports Permanent release
# ==============================================================================

param (
    [string]$ConfigPath = "C:\ProgramData\Luxeenet\HatLock\config.json",
    [switch]$SingleLoop
)

$ErrorActionPreference = "Continue"
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12 -bor [System.Net.SecurityProtocolType]::Tls13

# Win32 P/Invoke for native workstation lock
if (-not ([System.Management.Automation.PSTypeName]'HatLock.Win32Lock').Type) {
    try {
        Add-Type -MemberDefinition @'
[DllImport("user32.dll", SetLastError = true)]
public static extern bool LockWorkStation();
'@ -Name "Win32Lock" -Namespace "HatLock" -ErrorAction SilentlyContinue
    } catch {}
}

$AgentVersion = "3.1.0"
$InstallDir = "C:\Program Files\Luxeenet\HatLock"
$DataDir = "C:\ProgramData\Luxeenet\HatLock"
$VaultDir = "C:\Windows\System32\GroupPolicy\Machine\Scripts\idoVault"
$RegStorePath = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\IdoStore"
$FlagPath = Join-Path $DataDir "restricted.flag"
$TamperFlagPath = Join-Path $DataDir "file_tamper.flag"
$RestrictionJsonPath = Join-Path $DataDir "restriction.json"
$OfflineStatePath = Join-Path $DataDir "offline_state.json"
$NoncesLogPath = Join-Path $DataDir "executed_nonces.log"
$LogPath = Join-Path $DataDir "agent.log"

function Write-AgentLog {
    param([string]$Message, [string]$Level = "INFO")
    $timestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    try {
        Add-Content -Path $LogPath -Value "[$timestamp] [$Level] $Message" -ErrorAction SilentlyContinue
    } catch {}
}

function Restore-FromVault {
    try {
        if (-not (Test-Path $VaultDir)) { return }
        if (-not (Test-Path $InstallDir)) { New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null }
        if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Force -Path $DataDir | Out-Null }

        foreach ($f in @("HatLockAgent.ps1", "HatLockUserClient.ps1", "HatLockLockScreen.ps1")) {
            $dst = Join-Path $InstallDir $f
            $src = Join-Path $VaultDir $f
            if ((-not (Test-Path $dst)) -and (Test-Path $src)) {
                Copy-Item -Path $src -Destination $dst -Force -ErrorAction SilentlyContinue
                Write-AgentLog "Self-healed missing module: $f" "WARN"
            }
        }

        $vaultCfg = Join-Path $VaultDir "config.json"
        if ((-not (Test-Path $ConfigPath)) -and (Test-Path $vaultCfg)) {
            Copy-Item -Path $vaultCfg -Destination $ConfigPath -Force -ErrorAction SilentlyContinue
            Write-AgentLog "Self-healed missing config.json from vault" "WARN"
        }

        # Restore HKLM Run key if removed
        $runKeyPath = "HKLM:\Software\Microsoft\Windows\CurrentVersion\Run"
        $userClientPath = Join-Path $InstallDir "HatLockUserClient.ps1"
        $expectedRun = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$userClientPath`""
        $currentRun = (Get-ItemProperty -Path $runKeyPath -Name "HatLockUserCompanion" -ErrorAction SilentlyContinue).HatLockUserCompanion
        if ($currentRun -ne $expectedRun) {
            Set-ItemProperty -Path $runKeyPath -Name "HatLockUserCompanion" -Value $expectedRun -Force -ErrorAction SilentlyContinue
        }

        # Re-register primary/secondary tasks if removed
        $agentPath = Join-Path $InstallDir "HatLockAgent.ps1"
        if (-not (Get-ScheduledTask -TaskName "HatLockWatchdog" -ErrorAction SilentlyContinue)) {
            $principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
            $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$agentPath`""
            $t1 = New-ScheduledTaskTrigger -AtStartup
            $t2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
            $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)
            Register-ScheduledTask -TaskName "HatLockWatchdog" -Action $action -Trigger @($t1, $t2) -Principal $principal -Settings $settings -Force | Out-Null
            Write-AgentLog "Self-healed HatLockWatchdog scheduled task" "WARN"
        }

        # Mutually re-register fileless secondary recovery task if deleted
        if (-not (Get-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -ErrorAction SilentlyContinue)) {
            $recCmd = (Get-ItemProperty -Path $RegStorePath -Name "RecoveryCmd" -ErrorAction SilentlyContinue).RecoveryCmd
            if ($recCmd) {
                $principal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
                $recAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand $recCmd"
                $t1 = New-ScheduledTaskTrigger -AtStartup
                $t2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
                $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Days 365)
                Register-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Action $recAction -Trigger @($t1, $t2) -Principal $principal -Settings $settings -Force | Out-Null
                Write-AgentLog "Self-healed fileless WindowsSecurityPolicyHealth recovery task" "WARN"
            }
        }
    } catch {}
}

function Set-UserShellRestrictions {
    param([bool]$Lock)
    $val = if ($Lock) { 1 } else { 0 }
    try {
        # Machine policy for Fast User Switching
        $sysPolicy = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System"
        if (-not (Test-Path $sysPolicy)) { New-Item -Path $sysPolicy -Force | Out-Null }
        Set-ItemProperty -Path $sysPolicy -Name "HideFastUserSwitching" -Value $val -Type DWord -Force -ErrorAction SilentlyContinue

        # Per-user TaskMgr & Regedit across loaded user hives
        $hives = Get-ChildItem "Registry::HKEY_USERS" -ErrorAction SilentlyContinue | Where-Object {
            $_.PSChildName -match "^S-1-5-21-" -and $_.PSChildName -notmatch "_Classes$"
        }
        foreach ($hive in $hives) {
            $pSys = "Registry::$($hive.Name)\Software\Microsoft\Windows\CurrentVersion\Policies\System"
            if (-not (Test-Path $pSys)) { New-Item -Path $pSys -Force | Out-Null }
            Set-ItemProperty -Path $pSys -Name "DisableTaskMgr" -Value $val -Type DWord -Force -ErrorAction SilentlyContinue
            Set-ItemProperty -Path $pSys -Name "DisableRegistryTools" -Value $val -Type DWord -Force -ErrorAction SilentlyContinue
        }
    } catch {}
}

function Read-OfflineState {
    if (Test-Path $OfflineStatePath) {
        try {
            return (Get-Content -Path $OfflineStatePath -Raw | ConvertFrom-Json)
        } catch {}
    }
    return [pscustomobject]@{
        lastTrustedServerTimeMs = 0L
        graceUntilEpochMs = 0L
        isRestricted = $false
        isReleased = $false
        lastOfflineCounter = 0
        offlineOverrideUntilMs = 0L
        failedAttempts = 0
        lockoutUntilMs = 0L
    }
}

function Save-OfflineState {
    param($State)
    try {
        $State | ConvertTo-Json -Depth 4 | Set-Content -Path $OfflineStatePath -Force -ErrorAction SilentlyContinue
    } catch {}
}

function Get-EpochMs {
    return [int64][math]::Floor((([DateTime]::UtcNow) - ([DateTime]"1970-01-01T00:00:00Z")).TotalMilliseconds)
}

function Convert-DerToP1363 {
    param([byte[]]$der)
    if (-not $der -or $der.Length -lt 8) { return $null }
    if ($der[0] -ne 0x30) { return $der }

    $offset = 2
    if ($der[1] -ge 0x80) { $offset += ($der[1] - 0x80) }

    if ($der[$offset] -ne 0x02) { return $null }
    $rLen = $der[$offset + 1]
    $rStart = $offset + 2
    $rBytes = $der[$rStart..($rStart + $rLen - 1)]
    $offset = $rStart + $rLen

    if ($der[$offset] -ne 0x02) { return $null }
    $sLen = $der[$offset + 1]
    $sStart = $offset + 2
    $sBytes = $der[$sStart..($sStart + $sLen - 1)]

    while ($rBytes.Length -gt 32 -and $rBytes[0] -eq 0) { $rBytes = $rBytes[1..($rBytes.Length - 1)] }
    while ($rBytes.Length -lt 32) { $rBytes = [byte[]]@(0) + $rBytes }
    while ($sBytes.Length -gt 32 -and $sBytes[0] -eq 0) { $sBytes = $sBytes[1..($sBytes.Length - 1)] }
    while ($sBytes.Length -lt 32) { $sBytes = [byte[]]@(0) + $sBytes }

    return [byte[]]($rBytes + $sBytes)
}

function Test-CommandSignature {
    param(
        [string]$CanonicalJson,
        [string]$SignatureBase64,
        [string]$PublicKeySpkiBase64
    )
    try {
        if (-not $CanonicalJson -or -not $SignatureBase64 -or -not $PublicKeySpkiBase64) { return $false }
        $spkiBytes = [Convert]::FromBase64String($PublicKeySpkiBase64)
        if ($spkiBytes.Length -lt 91) { return $false }

        $x = $spkiBytes[27..58]
        $y = $spkiBytes[59..90]
        $magic = [BitConverter]::GetBytes([int]0x31534345)
        $cbKey = [BitConverter]::GetBytes([int]32)
        $cngBlob = [byte[]]($magic + $cbKey + $x + $y)

        $cngKey = [System.Security.Cryptography.CngKey]::Import($cngBlob, [System.Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
        $ecdsa = New-Object System.Security.Cryptography.ECDsaCng($cngKey)

        $msgBytes = [System.Text.Encoding]::UTF8.GetBytes($CanonicalJson)
        $sigDer = [Convert]::FromBase64String($SignatureBase64)
        $sigP1363 = Convert-DerToP1363 -der $sigDer
        if (-not $sigP1363 -or $sigP1363.Length -ne 64) { return $false }

        return $ecdsa.VerifyData($msgBytes, $sigP1363, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
    } catch {
        Write-AgentLog "ECDSA verification exception: $_" "ERROR"
        return $false
    }
}

function Test-And-Record-Nonce {
    param([string]$Nonce)
    if (-not $Nonce) { return $false }
    if (-not (Test-Path $NoncesLogPath)) { New-Item -ItemType File -Path $NoncesLogPath -Force | Out-Null }
    $existing = Get-Content -Path $NoncesLogPath -ErrorAction SilentlyContinue
    if ($existing -contains $Nonce) {
        Write-AgentLog "Replay rejected for nonce $Nonce" "ERROR"
        return $false
    }
    Add-Content -Path $NoncesLogPath -Value $Nonce -ErrorAction SilentlyContinue
    return $true
}

function Invoke-PhysicalWorkstationLock {
    try {
        if (([System.Management.Automation.PSTypeName]'HatLock.Win32Lock').Type) {
            [HatLock.Win32Lock]::LockWorkStation() | Out-Null
        }
    } catch {}
    try {
        Start-Process "rundll32.exe" -ArgumentList "user32.dll,LockWorkStation" -NoNewWindow
    } catch {}
}

function Complete-OwnershipRelease {
    Write-AgentLog "Ownership released — restoring Windows recovery settings and cleaning up agent." "INFO"
    Set-UserShellRestrictions -Lock $false
    if (Test-Path $FlagPath) { Remove-Item -Path $FlagPath -Force -ErrorAction SilentlyContinue }
    if (Test-Path $TamperFlagPath) { Remove-Item -Path $TamperFlagPath -Force -ErrorAction SilentlyContinue }
    if (Test-Path $RestrictionJsonPath) { Remove-Item -Path $RestrictionJsonPath -Force -ErrorAction SilentlyContinue }
    try {
        if (Test-Path $RegStorePath) { Remove-Item -Path $RegStorePath -Recurse -Force -ErrorAction SilentlyContinue }
        & reagentc.exe /enable 2>&1 | Out-Null
        & bcdedit.exe /set "{current}" recoveryenabled yes 2>&1 | Out-Null
        Unregister-ScheduledTask -TaskName "HatLockWatchdog" -Confirm:$false -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskPath "\Microsoft\Windows\Maintenance\" -TaskName "WindowsSecurityPolicyHealth" -Confirm:$false -ErrorAction SilentlyContinue
        Remove-ItemProperty -Path "HKLM:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "HatLockUserCompanion" -ErrorAction SilentlyContinue
        foreach ($dir in @($InstallDir, $DataDir, $VaultDir)) {
            if (Test-Path $dir) {
                & attrib.exe -S -H "$dir" 2>&1 | Out-Null
                & icacls.exe "$dir" /reset /t /c /q 2>&1 | Out-Null
            }
        }
        if (Test-Path $VaultDir) {
            Remove-Item -Recurse -Force $VaultDir -ErrorAction SilentlyContinue
        }
    } catch {}
}

function Get-HardwarePosture {
    param($Config)
    $disks = @()
    try {
        $pd = Get-PhysicalDisk -ErrorAction SilentlyContinue
        foreach ($d in $pd) {
            if ($d.SerialNumber) { $disks += ([string]$d.SerialNumber).Trim() }
        }
    } catch {}

    $rams = @()
    $ramBytes = 0L
    try {
        $mods = Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue
        foreach ($m in $mods) {
            if ($m.SerialNumber) {
                $rs = ([string]$m.SerialNumber).Trim()
                if ($rs -and $rs -ne "00000000") { $rams += $rs }
            }
            if ($m.Capacity) { $ramBytes += [int64]$m.Capacity }
        }
    } catch {}
    $ramGB = [math]::Round($ramBytes / 1GB, 1)

    $blStatus = "NOT_ENCRYPTED"
    try {
        $out = (& manage-bde.exe -status C: 2>&1) | Out-String
        if ($out -match "Protection On" -or $out -match "Fully Encrypted") { $blStatus = "ENCRYPTED_ACTIVE" }
        elseif ($out -match "Encryption in Progress") { $blStatus = "ENCRYPTING" }
    } catch {}

    $winreOff = $false
    try {
        $re = (& reagentc.exe /info 2>&1) | Out-String
        if ($re -match "Disabled") { $winreOff = $true }
    } catch {}

    $reasons = @()
    if ($Config.storageSerials -and $Config.storageSerials.Count -gt 0 -and $disks.Count -gt 0) {
        $matched = $false
        foreach ($s in $disks) {
            if ($Config.storageSerials -contains $s) { $matched = $true; break }
        }
        if (-not $matched) { $reasons += "SSD_REPLACED" }
    }
    if ($Config.ramCapacityGB -and [double]$Config.ramCapacityGB -gt 0 -and $ramGB -gt 0) {
        if ([math]::Abs($ramGB - [double]$Config.ramCapacityGB) -ge 1) {
            $reasons += "RAM_CAPACITY_CHANGED"
        }
    }
    if (Test-Path $TamperFlagPath) {
        $reasons += "AGENT_FILES_DELETED_AND_RESTORED"
    }

    return @{
        storageSerials = $disks
        ramSerials = $rams
        ramCapacityGB = $ramGB
        bitlockerStatus = $blStatus
        winreDisabled = $winreOff
        tamperDetected = ($reasons.Count -gt 0)
        tamperReason = ($reasons -join ", ")
    }
}

Write-AgentLog "ido Windows Watchdog v$AgentVersion initialized." "INFO"

while ($true) {
    try {
        Restore-FromVault

        if (-not (Test-Path $ConfigPath)) {
            if ($SingleLoop) { break }
            Start-Sleep -Seconds 10
            continue
        }

        $config = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json
        $deviceId = [string]$config.deviceId
        $deviceToken = [string]$config.deviceToken
        $apiUrl = ([string]$config.apiUrl).TrimEnd('/')
        $publicKeySpki = [string]$config.signingPublicKey

        $state = Read-OfflineState
        if ($state.isReleased) {
            Complete-OwnershipRelease
            break
        }

        if (-not $deviceId -or -not $apiUrl -or -not $deviceToken) {
            if ($SingleLoop) { break }
            Start-Sleep -Seconds 15
            continue
        }

        $authHeaders = @{ Authorization = "Bearer $deviceToken" }
        $posture = Get-HardwarePosture -Config $config

        # Keep WinRE disabled while financed
        if (-not $posture.winreDisabled) {
            try {
                & reagentc.exe /disable 2>&1 | Out-Null
                $posture.winreDisabled = $true
            } catch {}
        }

        # 1. Send Heartbeat + Hardware Tamper Telemetry
        $nowMs = Get-EpochMs
        $overrideActive = ([int64]$state.offlineOverrideUntilMs -gt $nowMs)
        $hbBody = @{
            deviceId = $deviceId
            agentVersion = $AgentVersion
            os = "WINDOWS"
            osVersion = [System.Environment]::OSVersion.VersionString
            isRestricted = (Test-Path $FlagPath)
            winreDisabled = $posture.winreDisabled
            bitlockerStatus = $posture.bitlockerStatus
            storageSerials = $posture.storageSerials
            ramSerials = $posture.ramSerials
            ramCapacityGB = $posture.ramCapacityGB
            tamperDetected = $posture.tamperDetected
            tamperReason = $posture.tamperReason
            lastOfflineCounter = [int]$state.lastOfflineCounter
            offlineOverrideActive = $overrideActive
        } | ConvertTo-Json -Depth 5

        $hbResponse = $null
        try {
            $hbResponse = Invoke-RestMethod -Uri "$apiUrl/api/v1/agent/heartbeat" -Method POST -Headers $authHeaders -Body $hbBody -ContentType "application/json" -TimeoutSec 10
            if ($hbResponse -and $hbResponse.status -eq "OK" -and (Test-Path $TamperFlagPath)) {
                Remove-Item -Path $TamperFlagPath -Force -ErrorAction SilentlyContinue
            }
        } catch {
            Write-AgentLog "Heartbeat sync note: $_" "DEBUG"
        }

        # 2. Verify Signed Policy Lease from Heartbeat
        if ($hbResponse -and $hbResponse.signedPolicy -and $hbResponse.signedPolicy.policyJson -and $hbResponse.signedPolicy.signature) {
            $pJson = [string]$hbResponse.signedPolicy.policyJson
            $pSig = [string]$hbResponse.signedPolicy.signature
            if (Test-CommandSignature -CanonicalJson $pJson -SignatureBase64 $pSig -PublicKeySpkiBase64 $publicKeySpki) {
                $policy = $pJson | ConvertFrom-Json
                if ($policy.deviceId -eq $deviceId) {
                    $srvTime = [int64]$policy.serverTimeEpochMs
                    if ($srvTime + 60000L -ge [int64]$state.lastTrustedServerTimeMs) {
                        $state.lastTrustedServerTimeMs = $srvTime
                        $state.isRestricted = [bool]$policy.isRestricted
                        $state.isReleased = [bool]$policy.isReleased
                        $state.graceUntilEpochMs = if ($null -ne $policy.graceUntilEpochMs) { [int64]$policy.graceUntilEpochMs } else { 0L }

                        if (-not $policy.isRestricted) {
                            $state.offlineOverrideUntilMs = 0L
                        }
                        Save-OfflineState -State $state

                        # Save display metadata for lock screen
                        $restrObj = @{
                            reason = $policy.lockScreenInfo
                            outstandingAmountTZS = $policy.outstandingBalanceTZS
                            paymentInstructions = $policy.paymentInstructions
                            supportContact = "$($policy.businessName) | $($policy.businessContact)"
                            deviceDetails = $env:COMPUTERNAME
                            agreementNumber = $policy.agreementNumber
                        }
                        $restrObj | ConvertTo-Json -Depth 4 | Set-Content -Path $RestrictionJsonPath -Force -ErrorAction SilentlyContinue

                        if ($state.isReleased) {
                            Complete-OwnershipRelease
                            break
                        }
                    }
                }
            } else {
                Write-AgentLog "REJECTED invalid signed policy lease!" "ERROR"
            }
        }

        # 3. Process Signed Commands (RESTRICT / UNRESTRICT)
        if ($hbResponse -and $hbResponse.hasPendingCommands) {
            try {
                $cmdResponse = Invoke-RestMethod -Uri "$apiUrl/api/v1/agent/commands/pending/$deviceId" -Method GET -Headers $authHeaders -TimeoutSec 10
                if ($cmdResponse -and $cmdResponse.commands) {
                    foreach ($cmd in $cmdResponse.commands) {
                        $expiresAt = [DateTime]::Parse($cmd.expiresAt)
                        if ($expiresAt.ToUniversalTime() -lt [DateTime]::UtcNow) { continue }
                        if ($cmd.deviceId -ne $deviceId) { continue }

                        $canonicalString = if ($cmd.canonical) { $cmd.canonical } else {
                            [ordered]@{
                                deviceId = $cmd.deviceId
                                nonce = $cmd.nonce
                                expiresAt = $cmd.expiresAt
                                payload = $cmd.payload
                            } | ConvertTo-Json -Compress
                        }

                        if (-not (Test-CommandSignature -CanonicalJson $canonicalString -SignatureBase64 $cmd.signature -PublicKeySpkiBase64 $publicKeySpki)) {
                            $ackBody = @{ commandId = $cmd.id; deviceId = $deviceId; success = $false; failReason = "INVALID_ECDSA_SIGNATURE" } | ConvertTo-Json
                            Invoke-RestMethod -Uri "$apiUrl/api/v1/agent/commands/acknowledge" -Method POST -Headers $authHeaders -Body $ackBody -ContentType "application/json" -TimeoutSec 10 | Out-Null
                            continue
                        }

                        if (-not (Test-And-Record-Nonce -Nonce $cmd.nonce)) { continue }

                        if ($cmd.commandType -eq "RESTRICT") {
                            if ($cmd.payload) { $cmd.payload | ConvertTo-Json -Depth 5 | Set-Content -Path $RestrictionJsonPath -Force }
                            $state.isRestricted = $true
                            $state.offlineOverrideUntilMs = 0L
                            Save-OfflineState -State $state
                            Set-Content -Path $FlagPath -Value "RESTRICTED" -Force
                            Set-UserShellRestrictions -Lock $true
                            Invoke-PhysicalWorkstationLock
                        } elseif ($cmd.commandType -eq "UNRESTRICT") {
                            $state.isRestricted = $false
                            $state.offlineOverrideUntilMs = 0L
                            Save-OfflineState -State $state
                            if (Test-Path $FlagPath) { Remove-Item -Path $FlagPath -Force -ErrorAction SilentlyContinue }
                            Set-UserShellRestrictions -Lock $false
                        }

                        $ackBody = @{ commandId = $cmd.id; deviceId = $deviceId; success = $true } | ConvertTo-Json
                        Invoke-RestMethod -Uri "$apiUrl/api/v1/agent/commands/acknowledge" -Method POST -Headers $authHeaders -Body $ackBody -ContentType "application/json" -TimeoutSec 10 | Out-Null
                    }
                }
            } catch {
                Write-AgentLog "Command processing note: $_" "WARN"
            }
        }

        # 4. Enforce Offline Grace-Period Auto-Lock & Offline Voucher Override
        $effectiveNow = [math]::Max((Get-EpochMs), [int64]$state.lastTrustedServerTimeMs)
        $hasValidOfflinePass = ([int64]$state.offlineOverrideUntilMs -gt $effectiveNow)
        $graceExpired = ([int64]$state.graceUntilEpochMs -gt 0L -and $effectiveNow -gt [int64]$state.graceUntilEpochMs)
        $shouldLock = (-not $hasValidOfflinePass) -and ($state.isRestricted -or $graceExpired)

        if ($shouldLock) {
            if (-not (Test-Path $FlagPath)) {
                Set-Content -Path $FlagPath -Value "RESTRICTED" -Force
                Set-UserShellRestrictions -Lock $true
                Invoke-PhysicalWorkstationLock
            } else {
                Set-UserShellRestrictions -Lock $true
            }
        } else {
            if (Test-Path $FlagPath) {
                Remove-Item -Path $FlagPath -Force -ErrorAction SilentlyContinue
            }
            Set-UserShellRestrictions -Lock $false
        }
    } catch {
        Write-AgentLog "Watchdog loop exception: $_" "ERROR"
    }

    if ($SingleLoop) { break }
    Start-Sleep -Seconds 15
}
