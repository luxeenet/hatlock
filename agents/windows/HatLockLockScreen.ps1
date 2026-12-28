# ==============================================================================
# ido Windows Security — Hardened Lock Screen Overlay v3.0.0
# Developed by Luxeenet
#
# - Zero DropShadowEffect (immune to WPF XamlParseException on software GPUs)
# - Low-level keyboard hook blocks Alt+Tab, Alt+F4, Win key, Ctrl+Esc, Alt+Esc
# - Built-in 12-Digit Offline Unlock Voucher verifier (HMAC-SHA256, anti-replay)
# ==============================================================================

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase -ErrorAction SilentlyContinue

$DataDir = "C:\ProgramData\Luxeenet\HatLock"
$ConfigPath = Join-Path $DataDir "config.json"
$FlagPath = Join-Path $DataDir "restricted.flag"
$RestrictionJsonPath = Join-Path $DataDir "restriction.json"
$OfflineStatePath = Join-Path $DataDir "offline_state.json"

# Install Win32 WH_KEYBOARD_LL hook to block escape shortcuts while locked
if (-not ([System.Management.Automation.PSTypeName]'IdoLock.KeyboardGuard').Type) {
    try {
        Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace IdoLock {
    public static class KeyboardGuard {
        private const int WH_KEYBOARD_LL = 13;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int VK_TAB = 0x09;
        private const int VK_ESCAPE = 0x1B;
        private const int VK_F4 = 0x73;
        private const int VK_LWIN = 0x5B;
        private const int VK_RWIN = 0x5C;
        private const int VK_SHIFT = 0x10;
        private const int VK_CONTROL = 0x11;

        private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
        private static LowLevelKeyboardProc _proc = HookCallback;
        private static IntPtr _hookID = IntPtr.Zero;

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        public static void Install() {
            if (_hookID != IntPtr.Zero) return;
            using (Process curProcess = Process.GetCurrentProcess())
            using (ProcessModule curModule = curProcess.MainModule) {
                _hookID = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, GetModuleHandle(curModule.ModuleName), 0);
            }
        }

        public static void Remove() {
            if (_hookID != IntPtr.Zero) {
                UnhookWindowsHookEx(_hookID);
                _hookID = IntPtr.Zero;
            }
        }

        private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
            if (nCode >= 0 && (wParam == (IntPtr)WM_KEYDOWN || wParam == (IntPtr)WM_SYSKEYDOWN)) {
                int vkCode = Marshal.ReadInt32(lParam);
                bool altDown = (Marshal.ReadInt32(lParam, 8) & 0x20) != 0;
                bool ctrlDown = (GetAsyncKeyState(VK_CONTROL) & 0x8000) != 0;
                bool shiftDown = (GetAsyncKeyState(VK_SHIFT) & 0x8000) != 0;

                if (vkCode == VK_LWIN || vkCode == VK_RWIN) return (IntPtr)1;
                if (altDown && (vkCode == VK_TAB || vkCode == VK_ESCAPE || vkCode == VK_F4)) return (IntPtr)1;
                if (ctrlDown && vkCode == VK_ESCAPE) return (IntPtr)1;
                if (ctrlDown && shiftDown && vkCode == VK_ESCAPE) return (IntPtr)1;
            }
            return CallNextHookEx(_hookID, nCode, wParam, lParam);
        }
    }
}
'@ -ErrorAction SilentlyContinue
    } catch {}
}

function Get-EpochMs {
    return [int64][math]::Floor((([DateTime]::UtcNow) - ([DateTime]"1970-01-01T00:00:00Z")).TotalMilliseconds)
}

function ConvertFrom-HexString {
    param([string]$Hex)
    $bytes = New-Object byte[] ($Hex.Length / 2)
    for ($i = 0; $i -lt $bytes.Length; $i++) {
        $bytes[$i] = [Convert]::ToByte($Hex.Substring($i * 2, 2), 16)
    }
    return $bytes
}

function Test-OfflineVoucherCode {
    param([string]$RawCode)

    if (-not (Test-Path $ConfigPath)) {
        return @{ Valid = $false; Message = "Configuration unavailable." }
    }
    $cfg = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json
    $deviceId = [string]$cfg.deviceId
    $secretHex = [string]$cfg.offlineUnlockSecret
    if (-not $secretHex -or $secretHex.Length -ne 64 -or -not $deviceId) {
        return @{ Valid = $false; Message = "Offline secret not synced yet. Connect to internet once." }
    }

    $state = [pscustomobject]@{
        lastTrustedServerTimeMs = 0L
        graceUntilEpochMs = 0L
        isRestricted = $true
        isReleased = $false
        lastOfflineCounter = 0
        offlineOverrideUntilMs = 0L
        failedAttempts = 0
        lockoutUntilMs = 0L
    }
    if (Test-Path $OfflineStatePath) {
        try { $state = Get-Content -Path $OfflineStatePath -Raw | ConvertFrom-Json } catch {}
    }

    $nowMs = [math]::Max((Get-EpochMs), [int64]$state.lastTrustedServerTimeMs)
    if ([int64]$state.lockoutUntilMs -gt $nowMs) {
        $secs = [math]::Max(1, [math]::Ceiling(([int64]$state.lockoutUntilMs - $nowMs) / 1000))
        return @{ Valid = $false; Message = "Too many wrong attempts. Wait $secs second(s)." }
    }

    $digits = ($RawCode -replace '[\s-]+', '')
    if ($digits -notmatch '^\d{12}$') {
        return @{ Valid = $false; Message = "Enter the full 12-digit voucher code." }
    }

    $durationDigit = [int]$digits.Substring(0, 1)
    $counter = [int]$digits.Substring(1, 2)
    $submittedCheck = $digits.Substring(3, 9)

    $hoursMap = @{ 1 = 24; 2 = 72; 3 = 168; 4 = 720; 9 = 0 }
    if (-not $hoursMap.ContainsKey($durationDigit)) {
        return @{ Valid = $false; Message = "Invalid duration digit." }
    }
    if ($counter -lt 1 -or $counter -gt 99) {
        return @{ Valid = $false; Message = "Invalid voucher counter." }
    }
    if ($counter -le [int]$state.lastOfflineCounter) {
        return @{ Valid = $false; Message = "This voucher code has already been used." }
    }

    $keyBytes = ConvertFrom-HexString -Hex $secretHex
    $hmac = New-Object System.Security.Cryptography.HMACSHA256
    $hmac.Key = $keyBytes
    $msgBytes = [System.Text.Encoding]::UTF8.GetBytes("${deviceId}:${durationDigit}:${counter}")
    $digest = $hmac.ComputeHash($msgBytes)
    $hmac.Dispose()

    # Exact 31-bit big-endian check digit matching Node.js & Android
    $val = ([int64]($digest[0] -band 0x7F) * 16777216L) + ([int64]$digest[1] * 65536L) + ([int64]$digest[2] * 256L) + [int64]$digest[3]
    $expectedCheck = ($val % 1000000000L).ToString("D9")

    if ($submittedCheck -ne $expectedCheck) {
        $attempts = [int]$state.failedAttempts + 1
        if ($attempts -ge 5) {
            $state.failedAttempts = 0
            $state.lockoutUntilMs = $nowMs + 300000L
            $state | ConvertTo-Json -Depth 4 | Set-Content -Path $OfflineStatePath -Force -ErrorAction SilentlyContinue
            return @{ Valid = $false; Message = "Too many failed attempts. Locked for 5 minutes." }
        }
        $state.failedAttempts = $attempts
        $state | ConvertTo-Json -Depth 4 | Set-Content -Path $OfflineStatePath -Force -ErrorAction SilentlyContinue
        $left = 5 - $attempts
        return @{ Valid = $false; Message = "Invalid unlock code ($left attempt(s) left)." }
    }

    $state.lastOfflineCounter = $counter
    $state.failedAttempts = 0
    $state.lockoutUntilMs = 0L
    $state.isRestricted = $false

    if ($durationDigit -eq 9) {
        $state.isReleased = $true
        $state.offlineOverrideUntilMs = 0L
        $msg = "Permanent unlock accepted! Releasing device ownership."
    } else {
        $hours = $hoursMap[$durationDigit]
        $state.offlineOverrideUntilMs = $nowMs + ([int64]$hours * 3600000L)
        $msg = "Device unlocked offline for $hours hours."
    }

    $state | ConvertTo-Json -Depth 4 | Set-Content -Path $OfflineStatePath -Force -ErrorAction SilentlyContinue
    if (Test-Path $FlagPath) { Remove-Item -Path $FlagPath -Force -ErrorAction SilentlyContinue }
    return @{ Valid = $true; Message = $msg }
}

# Load restriction metadata
$reason = "Scheduled instalment payment is overdue beyond the grace period."
$outstanding = "Contact Provider"
$instructions = "Pay via SonicPesa mobile money or card referencing your agreement number."
$support = "support@luxeenet.com"
$deviceDetails = $env:COMPUTERNAME
$agreementNumber = "IDO-SECURED"

if (Test-Path $RestrictionJsonPath) {
    try {
        $info = Get-Content -Path $RestrictionJsonPath -Raw | ConvertFrom-Json
        if ($info.reason) { $reason = [string]$info.reason }
        if ($info.outstandingAmountTZS) { $outstanding = "TZS " + ([int64]$info.outstandingAmountTZS).ToString("N0") }
        if ($info.paymentInstructions) { $instructions = [string]$info.paymentInstructions }
        if ($info.supportContact) { $support = [string]$info.supportContact }
        if ($info.deviceDetails) { $deviceDetails = [string]$info.deviceDetails }
        if ($info.agreementNumber) { $agreementNumber = [string]$info.agreementNumber }
    } catch {}
}

$escDeviceDetails = [System.Security.SecurityElement]::Escape($deviceDetails)
$escAgreementNumber = [System.Security.SecurityElement]::Escape($agreementNumber)
$escReason = [System.Security.SecurityElement]::Escape($reason)
$escOutstanding = [System.Security.SecurityElement]::Escape($outstanding)
$escInstructions = [System.Security.SecurityElement]::Escape($instructions)
$escSupport = [System.Security.SecurityElement]::Escape($support)

# Clean WPF XAML — ZERO DropShadowEffect for universal GPU/software rendering compatibility
[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="ido Device Restriction"
        WindowStyle="None"
        WindowState="Maximized"
        Topmost="True"
        ShowInTaskbar="False"
        ResizeMode="NoResize"
        Background="#080C14"
        Cursor="Arrow">
    <Grid VerticalAlignment="Center" HorizontalAlignment="Center" Margin="24">
        <Border Background="#111827"
                CornerRadius="16"
                Padding="36"
                BorderBrush="#1F2937"
                BorderThickness="1"
                Width="660">
            <StackPanel>
                <!-- Header -->
                <StackPanel Orientation="Horizontal" HorizontalAlignment="Center" Margin="0,0,0,12">
                    <Border Background="#0C111D" BorderBrush="#334155" BorderThickness="1" CornerRadius="8" Width="32" Height="32" Margin="0,0,10,0">
                        <TextBlock Text="ido" FontSize="12" FontWeight="Bold" Foreground="#10B981" VerticalAlignment="Center" HorizontalAlignment="Center"/>
                    </Border>
                    <TextBlock Text="ido" FontSize="22" FontWeight="Bold" Foreground="#FFFFFF" VerticalAlignment="Center"/>
                </StackPanel>

                <Border Background="#450A0A" BorderBrush="#DC2626" BorderThickness="1" CornerRadius="12" Padding="14,5" HorizontalAlignment="Center" Margin="0,0,0,18">
                    <TextBlock Text="DEVICE RESTRICTED" FontSize="11" FontWeight="Bold" Foreground="#FCA5A5"/>
                </Border>

                <!-- Balance & Details Panel -->
                <Border Background="#0B1120" CornerRadius="12" Padding="20" Margin="0,0,0,16" BorderBrush="#1F2937" BorderThickness="1">
                    <StackPanel>
                        <TextBlock Text="OUTSTANDING BALANCE" FontSize="10" FontWeight="Bold" Foreground="#64748B" HorizontalAlignment="Center"/>
                        <TextBlock Text="$escOutstanding" FontSize="26" FontWeight="Bold" Foreground="#FFFFFF" HorizontalAlignment="Center" Margin="0,4,0,12"/>

                        <Separator Background="#1F2937" Margin="0,0,0,12"/>

                        <Grid Margin="0,0,0,10">
                            <Grid.ColumnDefinitions>
                                <ColumnDefinition Width="*"/>
                                <ColumnDefinition Width="*"/>
                            </Grid.ColumnDefinitions>
                            <StackPanel Grid.Column="0">
                                <TextBlock Text="WORKSTATION" FontSize="10" FontWeight="Bold" Foreground="#64748B"/>
                                <TextBlock Text="$escDeviceDetails" FontSize="12.5" FontWeight="SemiBold" Foreground="#F1F5F9" Margin="0,2,0,0"/>
                            </StackPanel>
                            <StackPanel Grid.Column="1">
                                <TextBlock Text="AGREEMENT REFERENCE" FontSize="10" FontWeight="Bold" Foreground="#64748B"/>
                                <TextBlock Text="$escAgreementNumber" FontSize="12.5" FontWeight="Bold" Foreground="#34D399" Margin="0,2,0,0"/>
                            </StackPanel>
                        </Grid>

                        <TextBlock Text="$escReason" FontSize="12" Foreground="#CBD5E1" TextWrapping="Wrap" Margin="0,2,0,10"/>

                        <TextBlock Text="HOW TO UNLOCK" FontSize="10" FontWeight="Bold" Foreground="#38BDF8" Margin="0,0,0,2"/>
                        <TextBlock Text="$escInstructions" FontSize="12" Foreground="#CBD5E1" TextWrapping="Wrap" Margin="0,0,0,8"/>

                        <TextBlock Text="SUPPORT: $escSupport" FontSize="11.5" FontWeight="SemiBold" Foreground="#94A3B8"/>
                    </StackPanel>
                </Border>

                <!-- 12-Digit Offline Unlock Voucher Panel -->
                <Border Background="#0B1120" CornerRadius="12" Padding="18" Margin="0,0,0,14" BorderBrush="#1E293B" BorderThickness="1">
                    <StackPanel>
                        <TextBlock Text="OFFLINE 12-DIGIT UNLOCK VOUCHER" FontSize="10" FontWeight="Bold" Foreground="#38BDF8" Margin="0,0,0,6"/>
                        <Grid>
                            <Grid.ColumnDefinitions>
                                <ColumnDefinition Width="*"/>
                                <ColumnDefinition Width="Auto"/>
                            </Grid.ColumnDefinitions>
                            <TextBox x:Name="VoucherInput"
                                     Grid.Column="0"
                                     Height="38"
                                     Padding="10,6"
                                     FontSize="16"
                                     FontFamily="Consolas"
                                     FontWeight="Bold"
                                     Foreground="#FFFFFF"
                                     Background="#111827"
                                     BorderBrush="#334155"
                                     BorderThickness="1"
                                     VerticalContentAlignment="Center"
                                     HorizontalContentAlignment="Center"
                                     MaxLength="14"/>
                            <Button x:Name="ApplyVoucherBtn"
                                    Grid.Column="1"
                                    Content="Unlock Offline"
                                    Height="38"
                                    Padding="18,0"
                                    Margin="10,0,0,0"
                                    FontSize="13"
                                    FontWeight="SemiBold"
                                    Foreground="#052E1E"
                                    Background="#10B981"
                                    BorderThickness="0"
                                    Cursor="Hand"/>
                        </Grid>
                        <TextBlock x:Name="VoucherStatus"
                                   Text="Format: XXXX-XXXX-XXXX  •  Works with zero internet connection"
                                   FontSize="11"
                                   Foreground="#64748B"
                                   Margin="0,8,0,0"/>
                    </StackPanel>
                </Border>

                <TextBlock Text="Automatic payment verification runs every 15 seconds while online."
                           FontSize="11"
                           Foreground="#64748B"
                           HorizontalAlignment="Center"/>
            </StackPanel>
        </Border>
    </Grid>
</Window>
"@

try {
    $reader = New-Object System.Xml.XmlNodeReader $xaml
    $window = [System.Windows.Markup.XamlReader]::Load($reader)

    $voucherInput = $window.FindName("VoucherInput")
    $applyBtn = $window.FindName("ApplyVoucherBtn")
    $voucherStatus = $window.FindName("VoucherStatus")

    if ($applyBtn -and $voucherInput -and $voucherStatus) {
        $applyBtn.Add_Click({
            $res = Test-OfflineVoucherCode -RawCode $voucherInput.Text
            $voucherStatus.Text = $res.Message
            if ($res.Valid) {
                $voucherStatus.Foreground = "#34D399"
                try { [IdoLock.KeyboardGuard]::Remove() } catch {}
                $window.Close()
            } else {
                $voucherStatus.Foreground = "#FCA5A5"
            }
        })
    }

    $window.Add_Loaded({
        if (Test-Path $FlagPath) {
            try { [IdoLock.KeyboardGuard]::Install() } catch {}
        }
    })

    $window.Add_Closing({
        param($sender, $e)
        if (Test-Path $FlagPath) {
            $e.Cancel = $true
        } else {
            try { [IdoLock.KeyboardGuard]::Remove() } catch {}
        }
    })

    $window.Add_Deactivated({
        param($sender, $e)
        if (Test-Path $FlagPath) {
            $sender.Topmost = $true
            $sender.Activate()
        }
    })

    $dispatcherTimer = New-Object System.Windows.Threading.DispatcherTimer
    $dispatcherTimer.Interval = [TimeSpan]::FromSeconds(3)
    $dispatcherTimer.Add_Tick({
        if (-not (Test-Path $FlagPath)) {
            $dispatcherTimer.Stop()
            try { [IdoLock.KeyboardGuard]::Remove() } catch {}
            $window.Close()
        }
    })
    $dispatcherTimer.Start()

    [void]$window.ShowDialog()
} catch {
    try { [IdoLock.KeyboardGuard]::Remove() } catch {}
    try {
        Add-Content -Path (Join-Path $DataDir "lockscreen.err") -Value ("[" + (Get-Date).ToString("o") + "] " + $_.Exception.ToString()) -ErrorAction SilentlyContinue
    } catch {}
}
