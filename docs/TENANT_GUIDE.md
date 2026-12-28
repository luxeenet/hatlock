# ido Operations Guide

Welcome to **ido** by Luxeenet — your device financing, repayment tracking, and remote lock management workspace.

- **Admin Dashboard:** `https://ido.luxeenet.com`
- **Customer Self-Service Portal:** `https://ido.luxeenet.com/portal/`
- **In-App Guide:** `https://ido.luxeenet.com/guide`
- **Android Enterprise DPC APK (v2.1.0):** `https://ido.luxeenet.com/downloads/android/HatLockEnterpriseAgent.apk`

---

## 1. Quick Start (First 15 Minutes)

1. **Sign in & change password** — Use the Business Owner email and temporary password provided by your Platform Admin, then open **Settings** to set a permanent password.
2. **Enable Two-Factor Authentication (2FA)** — In **Settings**, scan the TOTP QR code with Google Authenticator or Authy.
3. **Verify Workspace & Branches** — Open **Team & Roles → Workspace** to confirm your business name and support phone number (displayed on locked devices). Add branches under **Branches**.
4. **Connect SonicPesa** — Go to **Payments → SonicPesa Setup**, enter your API Key, Business ID, and Webhook Signing Secret, paste your dedicated Webhook URL into the SonicPesa app, and click **Test Connection**.
5. **Enroll your first device & agreement** — Register a device under **Devices**, provision it, register a customer under **Customers**, and create a Hire Purchase or Rental agreement.

---

## 2. Payments & SonicPesa Setup

Each business connects **its own SonicPesa account** so customer payments settle directly to you.

1. Open the **SonicPesa app → Developers → New key**. Copy your **API Key** (shown once) and **Business ID** (`Siliconie-Container`).
2. In **ido**, open **Payments → SonicPesa Setup** and copy your **Dedicated Webhook URL**:
   ```
   https://ido.luxeenet.com/webhooks/sonicpesa/<your-business-id>
   ```
3. Paste that URL under **Webhooks** in the SonicPesa app and copy the **Webhook Signing Secret** (shown once).
4. Enter all three values in **SonicPesa Setup**, check **Enable SonicPesa**, click **Save Credentials**, and click **Test Connection**.
5. Operations available:
   - **Collect Payment:** Mobile money USSD push (`mobile_money`) or hosted card checkout (`card`).
   - **Check Status:** Click **Check** on any pending transaction to re-query the network directly.
   - **Refund:** Issue full or partial refunds on settled payments.
   - **Payouts:** Disburse commissions or supplier payments directly from your SonicPesa balance (no payout PIN required on Gateway API v1).

> **Important:** Only transactions confirmed as `succeeded` (via signed `X-Siliconie-Signature` callback or manual **Check**) mark an agreement as paid and unlock restricted devices.

---

## 3. Android Enrollment & Remote Locking (DPC v2.1.0)

### Recommended: Zero-Touch Device Owner QR (Factory-Reset Phone)
1. Power on a new or factory-reset Android phone (Android 8.0 through Android 16).
2. On the **Welcome** screen, tap any empty area **6 times** to launch the QR scanner.
3. Connect to Wi-Fi when prompted.
4. Scan the **Device Owner QR** code from **Devices → Enroll**.
5. The **ido** DPC installs automatically, pins the server ECDSA P-256 public key, disables factory reset / safe boot / ADB / unknown sources, blocks Force Stop & Clear Data (Android 11+), auto-grants notification permission (Android 13+), and starts syncing every 30 seconds.

### Alternative: Camera Scan / Manual APK
- Scan the **Camera QR** on the device enroll screen (or download `HatLockEnterpriseAgent.apk`).
- Tap **Open Installed ido App** — the deep link passes your `deviceId`, server URL (`https://ido.luxeenet.com`), and `provisioningToken` automatically.

### Lock & Unlock Behavior
- **Remote Lock (`RESTRICT`):** Launches the fullscreen **ido** lock screen showing outstanding balance, next instalment, agreement reference (1-tap copy), SonicPesa payment instructions, **Check Payment Status**, **Enter Offline Unlock Code**, **Call Support**, **Emergency (112)**, and a secure **Internet / Wi-Fi** connectivity sheet (Android 10+).
- **Offline Grace-Period Auto-Lock:** Even without internet, the app tracks monotonic time and locks automatically if the signed grace period expires.

---

## 4. Offline 12-Digit Unlock Vouchers & Ownership Release

Unlock financed Android phones in zero-connectivity areas using single-use HMAC-SHA256 vouchers:

| Option | Prefix Digit | Duration | Effect |
| --- | --- | --- | --- |
| 24 Hours | `1` | 24h | Temporary offline unlock |
| 3 Days | `2` | 72h | Temporary offline unlock |
| 7 Days | `3` | 168h | Temporary offline unlock |
| 30 Days | `4` | 720h | Temporary offline unlock |
| Permanent | `9` | Permanent | Releases ownership & clears Device Owner |

**How to issue & redeem:**
1. In **Devices → Enroll / Manage**, choose a duration and click **Generate Code**.
2. Share the formatted `XXXX-XXXX-XXXX` code with the borrower.
3. On the locked screen (or inside the **ido** app), the borrower taps **Enter Offline Unlock Code** and types the 12 digits.
4. Each device advances a strict monotonic counter (`#1`–`#99`) so used codes can never be replayed. Five invalid attempts trigger a 5-minute lockout.

> **Prerequisite:** The phone must complete at least one online sync during enrollment to receive its encrypted offline secret (`Offline Vouchers: Ready` in app diagnostics).

---

## 5. Windows Laptops (4-Layer Anti-Bypass Stack), Apple & Linux

OS-only software cannot stop a borrower from removing an SSD or reinstalling Windows unless firmware is locked down too. Follow all four layers in **Devices → Enroll**:

1. **Layer 1 — UEFI / BIOS Firmware Lockdown:** Enter BIOS (Lenovo `F1`, Dell `F2`, HP `F10`), set a strong **Supervisor/Admin Password**, disable **USB / PXE Boot**, keep **Secure Boot ON**, and save the password encrypted in the **BIOS Supervisor Password Vault**.
2. **Layer 2 — Windows Autopilot 4K Hash (Survives SSD Swap & Wipe):** The **ido v3.0.0** installer automatically captures the motherboard's Autopilot hash. Click **Export Autopilot CSV** and upload it to Microsoft Intune so even a fresh SSD or clean Windows install forces re-enrollment. For commercial ThinkPad/Latitude/EliteBook laptops, optionally activate **Absolute Persistence** in BIOS.
3. **Layer 3 — Hardened ido v3.0.0 Agent:** Run the 1-line Administrator PowerShell command (with **Auto-enable BitLocker** enabled). It encrypts `C:` and escrows the 48-digit BitLocker recovery key, disables **Reset this PC / WinRE / Safe Mode** (`reagentc /disable`), tracks SSD & RAM serials for swap tampering, protects files with SYSTEM-only ACLs + hidden `idoVault` + twin watchdogs, enforces offline grace-period auto-lock, blocks `Alt+Tab`/`Alt+F4`/`Win`/TaskMgr while locked, and accepts **12-digit Offline Unlock Vouchers** (`XXXX-XXXX-XXXX`).
4. **Layer 4 — Clean Ownership Release:** When paid off, click **Release Laptop** (or issue a **Permanent** offline voucher), reveal recovery keys for customer handover, and let the agent re-enable WinRE and uninstall cleanly.

- **Apple (iOS / macOS):** Scan the Apple MDM QR code with Camera, open in Safari, download the `.mobileconfig` profile, and install under **Settings → Profile Downloaded → Install**.
- **Linux:** Run the `curl | sudo bash` command from **Devices → Enroll** to install the systemd daemon.

---

## 6. Customers, Hire Purchase & Rentals

- Add borrowers under **Customers** with verified phone number (used for Customer Portal OTP login and SonicPesa pushes) and National ID / NIDA number.
- Create **Hire Purchase** or **Rental** agreements linking a customer, available device, schedule, grace period, and optional Field Agent.
- Download official **PDF Ownership Certificates** on completed Hire Purchase agreements.
- Track equipment check-in, condition grading, and security deposit refunds under **Returns**.

---

## 7. Field Agents, Dealers & Commissions

- Register **Field Officers**, **Dealer Shops**, **Sales Reps**, and **Recovery Agents** under **Agents** with `FIXED` or `PERCENTAGE` commission rates.
- Use **1-Step Quick Onboard** to register a borrower, assign a device agreement, and calculate the agent's commission in one flow.
- Monitor default rates and portfolio health per agent, then disburse approved commissions via **SonicPesa Payouts**.

---

## 8. Team, Custom Roles & Security

- Under **Team & Roles → Roles**, create custom RBAC roles with fine-grained permissions across 12 modules (including locking, offline codes, ownership release, payments, payouts, and agents).
- Assign staff to specific branches under **Team & Roles → Team**.
- Audit every command, voucher, payout, and configuration change under **Audit Logs**.

---

## 9. Customer Portal & Troubleshooting

Borrowers manage their own account at `https://ido.luxeenet.com/portal/` using their registered phone number + 6-digit OTP to view balances, pay via SonicPesa Mobile Money or Card, click **Check Status** on pending payments, and download receipts.

### Common Troubleshooting
- **"Offline Vouchers: Pending Sync":** Connect the phone to internet once and tap **Sync Status & Balance**.
- **Payment stays Pending after PIN entry:** Click **Check** in **Payments → Ledger** (or **Check Payment Status** in the Customer Portal).
- **QR checksum mismatch:** Always scan the live QR generated on `https://ido.luxeenet.com` and verify the APK matches the release signing keystore.
- **Releasing a fully paid phone:** Click **Release Device** in **Devices → Enroll** (or issue a **Permanent** offline voucher).
