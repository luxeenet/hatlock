'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Info,
  CreditCard,
  Smartphone,
  KeyRound,
  Laptop,
  FileText,
  UserCheck,
  Users,
  ShieldCheck,
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Lock
} from '../../components/SolarIcons';

interface GuideSection {
  id: string;
  title: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
  ctaLabel: string;
  ctaHref: string;
  keywords: string;
  steps?: { heading: string; detail: string }[];
  notes?: { kind: 'info' | 'warn' | 'ok'; text: string }[];
  table?: { headers: string[]; rows: string[][] };
  faqs?: { q: string; a: string }[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'quick-start',
    title: 'Quick Start (First 15 Minutes)',
    summary: 'Follow these five steps right after your organization account is provisioned.',
    icon: CheckCircle2,
    ctaLabel: 'Open Settings',
    ctaHref: '/profile',
    keywords: 'start onboarding login password 2fa branch profile setup first',
    steps: [
      {
        heading: '1. Sign in & update your password',
        detail: 'Sign in with the Business Owner email and temporary password provided by your Platform Admin, then open Settings to set a permanent password.'
      },
      {
        heading: '2. Turn on Two-Factor Authentication (2FA)',
        detail: 'In Settings, scan the TOTP QR code with Google Authenticator or Authy and save your setup. This protects remote locking and payout permissions.'
      },
      {
        heading: '3. Verify your Business Profile & Branches',
        detail: 'Open Team & Roles → Workspace to confirm your business name, support phone number (shown on locked devices), and create each physical shop or branch under Branches.'
      },
      {
        heading: '4. Connect your own SonicPesa credentials',
        detail: 'Go to Payments → SonicPesa Setup, add your API Key, Business ID, and Webhook Signing Secret, paste your dedicated Webhook URL into the SonicPesa app, and click Test Connection.'
      },
      {
        heading: '5. Enroll your first device & agreement',
        detail: 'Register a phone or laptop under Devices, scan the provisioning QR code (or run the Windows PowerShell command), create a customer, and attach a Hire Purchase or Rental agreement.'
      }
    ],
    notes: [
      {
        kind: 'ok',
        text: 'Your organization data is completely private and isolated. Your customers, devices, staff, and SonicPesa settlements belong exclusively to your business.'
      }
    ]
  },
  {
    id: 'sonicpesa',
    title: 'Payments & SonicPesa Setup',
    summary: 'Accept mobile money pushes and card payments directly into your own SonicPesa business balance.',
    icon: CreditCard,
    ctaLabel: 'Open Payments',
    ctaHref: '/payments',
    keywords: 'sonicpesa payment webhook api key business id siliconie container card mobile money payout refund check status',
    steps: [
      {
        heading: 'Get credentials from the SonicPesa app',
        detail: 'Open the SonicPesa app → Developers → tap New key. Copy both the API Key (shown once) and your Business ID from the same screen.'
      },
      {
        heading: 'Register your dedicated Webhook URL',
        detail: 'In ido, go to Payments → SonicPesa Setup and copy your Dedicated Webhook URL (https://ido.luxeenet.com/webhooks/sonicpesa/<your-business-id>). Add it under Webhooks in SonicPesa and copy the signing secret.'
      },
      {
        heading: 'Save & verify connection',
        detail: 'Paste API Key, Business ID, and Webhook Signing Secret into SonicPesa Setup, enable SonicPesa, click Save Credentials, and click Test Connection to verify enabled methods (mobile_money, card).'
      },
      {
        heading: 'Collect payments, check status, refund & pay out',
        detail: 'Use Collect Payment to push a mobile money USSD prompt or generate a hosted card checkout link. Pending rows have an inline Check button to re-query the mobile network. Settled rows support full or partial refunds. Use Payouts to disburse commissions with no payout PIN.'
      }
    ],
    notes: [
      {
        kind: 'warn',
        text: 'Only transactions confirmed as "succeeded" (via signed X-Siliconie-Signature callback or manual Check) settle the agreement and unlock restricted devices. Payments in "sent" status stay Pending.'
      },
      {
        kind: 'info',
        text: 'If you need to target SonicPesa’s transition endpoint during a migration window, click "Use sysc.sonicpesa.com" right in the Base URL field of SonicPesa Setup.'
      }
    ]
  },
  {
    id: 'android',
    title: 'Android Enrollment & Locking',
    summary: 'Deploy the signed ido Android Enterprise DPC app (v2.1.0) with full Device Owner anti-tamper protection.',
    icon: Smartphone,
    ctaLabel: 'Open Devices',
    ctaHref: '/devices',
    keywords: 'android apk qr device owner 6 taps welcome kiosk lock unlock anti tamper frp safe boot factory reset',
    steps: [
      {
        heading: 'Recommended: Zero-Touch Device Owner QR (Factory-Reset Phone)',
        detail: 'Power on a new or factory-reset Android phone (Android 8–16). On the Welcome screen, tap any empty area 6 times to open the QR scanner, connect to Wi-Fi, and scan the Device Owner QR from Devices → Enroll. The ido DPC installs automatically with full Device Owner control.'
      },
      {
        heading: 'Alternative: Camera Scan & Manual APK',
        detail: 'On an already configured phone, scan the Camera QR (or download HatLockEnterpriseAgent.apk from the enroll page) and tap "Open Installed ido App" — the link automatically passes your deviceId, server URL (https://ido.luxeenet.com), and provisioning token.'
      },
      {
        heading: 'Automatic Policy & Offline Grace-Period Enforcement',
        detail: 'The server signs every policy lease with ECDSA P-256. The app enforces factory reset blocking, safe-boot blocking, ADB disabling, unknown-source blocking, Force Stop / Clear Data protection (Android 11+), automatic time lock, and auto-locks offline if the grace period expires.'
      },
      {
        heading: 'Remote Lock & Unlock from the Dashboard',
        detail: 'Use Lock Device (RESTRICT) or Restore Access (UNRESTRICT) on any Android device. While locked, borrowers see their balance, agreement reference (with 1-tap copy), SonicPesa instructions, Call Support, Emergency (112), and a secure Wi-Fi/Internet panel.'
      }
    ],
    notes: [
      {
        kind: 'info',
        text: 'Android DPC automatically grants notification permissions on Android 13–16 when running as Device Owner, ensuring borrowers always receive upcoming payment reminders.'
      }
    ]
  },
  {
    id: 'offline-vouchers',
    title: 'Offline 12-Digit Unlock Vouchers',
    summary: 'Unlock devices in areas with zero internet using single-use cryptographic codes (PayGo style).',
    icon: KeyRound,
    ctaLabel: 'Manage Devices',
    ctaHref: '/devices',
    keywords: 'offline voucher unlock code 12 digit paygo counter release ownership permanent 24h 3d 7d 30d',
    steps: [
      {
        heading: 'Generate a voucher in the dashboard',
        detail: 'Open Devices → Enroll / Manage on the target Android phone. Under "Offline 12-Digit Unlock Voucher", select a duration (24H, 3D, 7D, 30D, or Permanent Release) and click Generate Code.'
      },
      {
        heading: 'Share the code with the borrower',
        detail: 'Read or SMS the formatted XXXX-XXXX-XXXX code to the customer. On either the locked screen or inside the ido app, they tap "Enter Offline Unlock Code" — no Wi-Fi or mobile data is required.'
      },
      {
        heading: 'Understand replay protection & counters',
        detail: 'Each device holds a unique encrypted HMAC-SHA256 secret synced on first enrollment (counter #1 to #99). Every used code advances the counter, so old codes can never be reused. After 5 wrong attempts, code entry locks for 5 minutes.'
      },
      {
        heading: 'Release ownership after final payment',
        detail: 'When a contract is paid off, click "Release Device" in the dashboard (or issue a Permanent voucher). The device transitions to CUSTOMER_OWNED, removes all restrictions, and clears Device Owner on its next sync.'
      }
    ],
    table: {
      headers: ['Option', 'Prefix Digit', 'Duration', 'Effect'],
      rows: [
        ['24 Hours', '1', '24h temporary pass', 'Unlocks device offline for 24 hours'],
        ['3 Days', '2', '72h temporary pass', 'Unlocks device offline for 3 days'],
        ['7 Days', '3', '168h temporary pass', 'Unlocks device offline for 7 days'],
        ['30 Days', '4', '720h temporary pass', 'Unlocks device offline for 30 days'],
        ['Permanent', '9', 'Permanent release', 'Clears Device Owner & releases device permanently']
      ]
    },
    notes: [
      {
        kind: 'warn',
        text: 'A phone must connect to the internet at least once during enrollment to receive its encrypted offline secret. Check "Offline Vouchers: Ready" in the ido Android app diagnostics.'
      }
    ]
  },
  {
    id: 'other-os',
    title: 'Windows Laptops, Apple & Linux',
    summary: '4-layer hardware, firmware, BitLocker, and Autopilot protection so financed laptops cannot be wiped, swapped, or bypassed.',
    icon: Laptop,
    ctaLabel: 'Open Devices',
    ctaHref: '/devices',
    keywords: 'windows laptop bios uefi supervisor password usb boot bitlocker tpm autopilot hash ssd ram swap winre reset safe mode absolute computrace apple ios macos linux',
    steps: [
      {
        heading: 'Layer 1 — UEFI / BIOS Firmware Lockdown (Prevents USB Boot & OS Reinstall)',
        detail: 'Before handing over any laptop, enter BIOS/UEFI (Lenovo F1, Dell F2, HP F10): set a strong Supervisor/Admin Password, disable USB & PXE Network Boot, keep Secure Boot ON, and save the password encrypted in Devices → Enroll → BIOS Supervisor Password Vault.'
      },
      {
        heading: 'Layer 2 — Windows Autopilot 4K Hardware Hash (Survives SSD Swap & Full Wipe)',
        detail: 'The ido v3.0.0 installer automatically captures the motherboard’s 4K Autopilot hash (MDM_DevDetail_Ext01). Click Export Autopilot CSV in Devices → Enroll and import it into Microsoft Intune / Endpoint Manager so even after a full SSD replacement or fresh Windows install, setup forces re-enrollment. For commercial ThinkPad/Latitude/EliteBook fleets, optionally enable Absolute Persistence (Computrace) in BIOS.'
      },
      {
        heading: 'Layer 3 — Hardened ido v3.0.0 Windows Agent',
        detail: 'Run the 1-line admin PowerShell command (with Auto-enable BitLocker checked). It encrypts C: with TPM + escrows the 48-digit BitLocker recovery key, disables Windows Reset/WinRE & Safe Mode (reagentc /disable), monitors SSD & RAM serials for swaps, locks files to SYSTEM-only ACLs with a hidden idoVault backup + twin watchdogs, enforces offline grace-period auto-lock, blocks Alt+Tab/Alt+F4/Win/TaskMgr when locked, and accepts 12-digit Offline Unlock Vouchers.'
      },
      {
        heading: 'Layer 4 — Clean Ownership Release & Apple / Linux',
        detail: 'Once paid off, click Release Laptop (or issue a Permanent offline voucher) to reveal recovery keys for handover, re-enable WinRE recovery, and uninstall the agent cleanly. Apple iOS/macOS uses Camera QR (.mobileconfig); Linux uses the curl | sudo bash systemd installer.'
      }
    ],
    notes: [
      {
        kind: 'warn',
        text: 'Reality check: OS-only software can always be bypassed by swapping the SSD if BIOS USB Boot is left unlocked. Combining BIOS Supervisor Password + Disabled USB Boot + BitLocker + Windows Autopilot closes the physical wipe/swap gap.'
      }
    ]
  },
  {
    id: 'financing-rentals',
    title: 'Customers, Hire Purchase & Rentals',
    summary: 'Register KYC-verified borrowers, generate repayment schedules, and track returns.',
    icon: FileText,
    ctaLabel: 'Open Hire Purchase',
    ctaHref: '/financing',
    keywords: 'customer kyc nida hire purchase rental agreement instalment grace period certificate pdf return inspection deposit',
    steps: [
      {
        heading: 'Create Customer KYC profile',
        detail: 'Add borrowers under Customers with full name, verified mobile money phone number (used for Customer Portal OTP login and SonicPesa pushes), email, and National ID / NIDA number.'
      },
      {
        heading: 'Create Hire Purchase or Rental agreements',
        detail: 'Select the customer, an available device, total value / rental rate, down payment or security deposit, repayment frequency, grace period days, and optionally attribute a Field Agent.'
      },
      {
        heading: 'Issue Ownership Certificates & manage Returns',
        detail: 'Completed Hire Purchase agreements can export an official PDF Ownership Transfer Certificate. For Rentals, use Returns to log device check-in, condition grading, repair estimates, and deposit refunds.'
      }
    ]
  },
  {
    id: 'agents',
    title: 'Field Agents, Dealers & Commissions',
    summary: 'Manage your Watu-style dealer shop and field officer network with automated commissions.',
    icon: UserCheck,
    ctaLabel: 'Open Agents',
    ctaHref: '/agents',
    keywords: 'agent dealer shop field officer sales rep recovery commission quick onboard payout portfolio health',
    steps: [
      {
        heading: 'Register agents & dealer shops',
        detail: 'Under Agents, add Field Officers, Dealer Shops, Sales Reps, or Recovery Agents with their territory, branch, and FIXED or PERCENTAGE commission rule.'
      },
      {
        heading: 'Use 1-Step Quick Onboard',
        detail: 'Click Quick Onboard on any active agent to register a customer, attach a device agreement, and automatically accrue the agent’s commission in a single flow.'
      },
      {
        heading: 'Track portfolio health & pay commissions',
        detail: 'Monitor each agent’s default rate and active portfolio health. Approve earned commissions and disburse them straight to the agent’s mobile money number using SonicPesa Payouts.'
      }
    ]
  },
  {
    id: 'team-security',
    title: 'Team, Custom Roles & Security',
    summary: 'Delegate work safely with granular permissions across 12 modules and complete audit trails.',
    icon: Users,
    ctaLabel: 'Open Team & Roles',
    ctaHref: '/employees',
    keywords: 'team staff employee role permission rbac branch audit log security 2fa mfa',
    steps: [
      {
        heading: 'Create custom RBAC roles',
        detail: 'Open Team & Roles → Roles to build custom roles (for example: Store Clerk, Collections Officer, or Finance Auditor) with exact read/write permissions for devices, offline codes, ownership release, payments, payouts, agents, and settings.'
      },
      {
        heading: 'Invite staff scoped to branches',
        detail: 'Add employees under Team & Roles → Team, assign them a branch and one or more custom roles, and deactivate accounts immediately when staff leave.'
      },
      {
        heading: 'Review Audit Logs',
        detail: 'Every lock/unlock command, offline unlock voucher, ownership release, credential change, payout, and organization update is logged permanently under Audit Logs.'
      }
    ]
  },
  {
    id: 'portal-faq',
    title: 'Customer Portal & Troubleshooting',
    summary: 'Help borrowers self-serve repayments and resolve common field issues quickly.',
    icon: ShieldCheck,
    ctaLabel: 'Open Audit Logs',
    ctaHref: '/audit-logs',
    keywords: 'portal borrower otp receipt faq troubleshoot offline not syncing 401 apk error webhook',
    steps: [
      {
        heading: 'How borrowers use the Customer Portal',
        detail: 'Direct customers to https://ido.luxeenet.com/portal/. They sign in with their registered mobile phone number and a 6-digit OTP, view balances and lock status, pay via SonicPesa Mobile Money or Card, click Check Status on pending payments, and download receipts or CSV history.'
      }
    ],
    faqs: [
      {
        q: 'An Android phone shows "Offline Vouchers: Pending Sync". What do I do?',
        a: 'Connect the phone to Wi-Fi or mobile data and tap "Sync Status & Balance" in the ido app. Once enrolled, it downloads its encrypted HMAC secret and switches to "Ready".'
      },
      {
        q: 'A SonicPesa payment stays Pending after the customer entered their PIN.',
        a: 'Click the inline "Check" button on that row in Payments → Ledger (or "Check Payment Status" in the Customer Portal). This calls gateway.payment.check directly on the network and settles the payment if confirmed succeeded.'
      },
      {
        q: 'Android QR scan says signature checksum mismatch.',
        a: 'Make sure you are using the live QR generated by Devices → Enroll against https://ido.luxeenet.com and that the APK matches the release signing keystore.'
      },
      {
        q: 'How do I transfer a phone to a customer permanently?',
        a: 'Wait until the balance reaches zero (or approve settlement), then click "Release Device" in Devices → Enroll. On the next sync—or using a Permanent offline voucher—the app clears Device Owner and unlocks permanently.'
      }
    ]
  }
];

export default function TenantGuidePage() {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(GUIDE_SECTIONS[0].id);

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.keywords.toLowerCase().includes(q) ||
        (s.steps || []).some((st) => st.heading.toLowerCase().includes(q) || st.detail.toLowerCase().includes(q)) ||
        (s.faqs || []).some((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q))
    );
  }, [query]);

  const jumpTo = (id: string) => {
    setActiveId(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Operations Guide
          </h1>
          <p className="text-[13px] text-[#667085] mt-0.5">
            Step-by-step documentation for SonicPesa payments, Android Enterprise locking, offline vouchers, agents, and daily operations.
          </p>
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-3.5 h-3.5 text-[#98A2B3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guide topics..."
            className="input-compact w-full pl-8"
          />
        </div>
      </div>

      {/* Mobile horizontal quick-jump pills */}
      <div className="flex lg:hidden gap-1.5 overflow-x-auto pb-1">
        {filteredSections.map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => jumpTo(sec.id)}
            className={`h-8 px-3 rounded-lg text-[12px] font-medium whitespace-nowrap border transition-colors ${
              activeId === sec.id
                ? 'bg-[#101828] text-white border-[#101828]'
                : 'bg-white text-[#475467] border-[#EAECF0]'
            }`}
          >
            {sec.title.split('(')[0].trim()}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Sticky Table of Contents */}
        <aside className="hidden lg:block surface-card p-3 sticky top-[72px] space-y-0.5">
          <div className="px-2.5 pb-2 text-[10.5px] font-semibold text-[#98A2B3] uppercase tracking-wider">
            On this page
          </div>
          {filteredSections.map((sec) => {
            const IconComp = sec.icon;
            const active = activeId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => jumpTo(sec.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[12.5px] transition-colors ${
                  active
                    ? 'bg-[#F2F4F7] text-[#101828] font-medium'
                    : 'text-[#667085] hover:text-[#101828] hover:bg-[#F9FAFB]'
                }`}
              >
                <IconComp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{sec.title}</span>
              </button>
            );
          })}
          <div className="pt-3 mt-2 border-t border-[#EAECF0] px-2.5 space-y-1.5 text-[11px] text-[#667085]">
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#059669]" />
              <span>Android DPC v2.1.0</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>SonicPesa Gateway v1</span>
            </div>
          </div>
        </aside>

        {/* Guide Content */}
        <div className="lg:col-span-3 space-y-5">
          {filteredSections.length === 0 ? (
            <div className="surface-card p-10 text-center space-y-2">
              <Info className="w-7 h-7 text-[#98A2B3] mx-auto" />
              <div className="text-[13.5px] font-medium text-[#101828]">No matching topics</div>
              <p className="text-[12px] text-[#667085]">Try searching for &quot;SonicPesa&quot;, &quot;QR&quot;, &quot;voucher&quot;, or &quot;agents&quot;.</p>
            </div>
          ) : (
            filteredSections.map((sec) => {
              const IconComp = sec.icon;
              return (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="surface-card p-5 space-y-4 scroll-mt-[72px]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[#EAECF0]">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#F2F4F7] border border-[#EAECF0] flex items-center justify-center text-[#101828] shrink-0">
                        <IconComp className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-[15px] font-semibold text-[#101828]">{sec.title}</h2>
                        <p className="text-[12.5px] text-[#667085] mt-0.5">{sec.summary}</p>
                      </div>
                    </div>
                    <Link href={sec.ctaHref} className="btn-secondary shrink-0">
                      {sec.ctaLabel}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {sec.steps && (
                    <div className="space-y-3">
                      {sec.steps.map((st, idx) => (
                        <div key={idx} className="space-y-0.5">
                          <h3 className="text-[13px] font-semibold text-[#101828]">{st.heading}</h3>
                          <p className="text-[12.5px] text-[#475467] leading-relaxed">{st.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {sec.table && (
                    <div className="overflow-x-auto rounded-lg border border-[#EAECF0]">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="table-header">
                            {sec.table.headers.map((h) => (
                              <th key={h} className="py-2 px-3">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAECF0] text-[12px]">
                          {sec.table.rows.map((row, ri) => (
                            <tr key={ri} className="hover:bg-[#F9FAFB]">
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className={`py-2 px-3 ${ci === 0 ? 'font-medium text-[#101828]' : ci === 1 ? 'font-mono text-[#344054]' : 'text-[#475467]'}`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {sec.faqs && (
                    <div className="space-y-3 pt-1">
                      {sec.faqs.map((faq, fi) => (
                        <div key={fi} className="p-3.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] space-y-1">
                          <div className="text-[12.5px] font-semibold text-[#101828]">{faq.q}</div>
                          <p className="text-[12px] text-[#475467] leading-relaxed">{faq.a}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {sec.notes && sec.notes.length > 0 && (
                    <div className="space-y-2">
                      {sec.notes.map((n, ni) => (
                        <div
                          key={ni}
                          className={`p-3 rounded-lg border text-[12px] flex items-start gap-2 ${
                            n.kind === 'warn'
                              ? 'border-[#FEDF89] bg-[#FFFAEB] text-[#B54708]'
                              : n.kind === 'ok'
                              ? 'border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]'
                              : 'border-[#B2DDFF] bg-[#EFF8FF] text-[#175CD3]'
                          }`}
                        >
                          {n.kind === 'warn' ? (
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          ) : n.kind === 'ok' ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          ) : (
                            <Info className="w-4 h-4 shrink-0 mt-0.5" />
                          )}
                          <span>{n.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
