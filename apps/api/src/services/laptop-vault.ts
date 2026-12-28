// Laptop Hardware Security Vault & Readiness Engine
// Stores AES-256-GCM encrypted BitLocker recovery keys, BIOS Supervisor Passwords,
// and Windows Autopilot 4K hardware hashes inside existing DeviceCredential rows
// (zero schema migration required).

import { encryptOfflineSecret, decryptOfflineSecret } from './offline-unlock.js';

export type LaptopSecretType =
  | 'BITLOCKER_RECOVERY_KEY'
  | 'BIOS_SUPERVISOR_PASSWORD'
  | 'AUTOPILOT_HARDWARE_HASH'
  | 'LOCAL_ADMIN_PASSWORD';

export interface AutopilotCsvRow {
  serialNumber: string;
  windowsProductId?: string;
  hardwareHash: string;
}

export interface LaptopReadinessInput {
  tpmPresent: boolean;
  secureBoot: boolean;
  uefiEnabled: boolean;
  bitlockerEncrypted: boolean;
  hasBitlockerKey: boolean;
  winreDisabled: boolean;
  hasBiosPassword: boolean;
  biosUsbBootBlocked: boolean;
  hasAutopilotHash: boolean;
}

export interface LaptopSecurityCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LaptopReadinessResult {
  score: number;
  level: 'FORTRESS' | 'HARDENED' | 'STANDARD' | 'BASIC';
  checks: LaptopSecurityCheck[];
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a Microsoft Intune Windows Autopilot import CSV.
 * Exact required header: Device Serial Number,Windows Product ID,Hardware Hash
 */
export function formatAutopilotCsv(rows: AutopilotCsvRow[]): string {
  const header = 'Device Serial Number,Windows Product ID,Hardware Hash';
  const lines = rows.map((row) =>
    [
      escapeCsvCell(row.serialNumber),
      escapeCsvCell(row.windowsProductId || ''),
      escapeCsvCell(row.hardwareHash)
    ].join(',')
  );
  return [header, ...lines].join('\r\n');
}

/**
 * Computes the 4-layer anti-bypass readiness score (0..100) for a Windows laptop.
 */
export function computeLaptopReadinessScore(input: LaptopReadinessInput): LaptopReadinessResult {
  const checks: LaptopSecurityCheck[] = [
    {
      key: 'tpm',
      label: 'TPM 2.0 Chip',
      passed: Boolean(input.tpmPresent),
      detail: input.tpmPresent ? 'Hardware root of trust active' : 'TPM 2.0 not detected'
    },
    {
      key: 'secure_boot',
      label: 'Secure Boot & UEFI',
      passed: Boolean(input.secureBoot && input.uefiEnabled),
      detail:
        input.secureBoot && input.uefiEnabled
          ? 'Signed bootloaders only'
          : 'Enable UEFI + Secure Boot in BIOS'
    },
    {
      key: 'bitlocker',
      label: 'BitLocker + Key Escrow',
      passed: Boolean(input.bitlockerEncrypted && input.hasBitlockerKey),
      detail:
        input.bitlockerEncrypted && input.hasBitlockerKey
          ? 'SSD encrypted & 48-digit key escrowed'
          : input.bitlockerEncrypted
          ? 'Encrypted, recovery key not yet escrowed'
          : 'Run installer with -EnableBitLocker'
    },
    {
      key: 'winre',
      label: 'Factory Reset (WinRE) Blocked',
      passed: Boolean(input.winreDisabled),
      detail: input.winreDisabled ? 'Reset this PC & Safe Mode disabled' : 'WinRE recovery still enabled'
    },
    {
      key: 'autopilot',
      label: 'Windows Autopilot Hash',
      passed: Boolean(input.hasAutopilotHash),
      detail: input.hasAutopilotHash ? '4K hardware hash captured for CSV export' : 'Not yet captured from MDM CIM'
    },
    {
      key: 'bios',
      label: 'BIOS Supervisor & USB Boot Lock',
      passed: Boolean(input.hasBiosPassword && input.biosUsbBootBlocked),
      detail:
        input.hasBiosPassword && input.biosUsbBootBlocked
          ? 'Firmware password vaulted & USB boot blocked'
          : input.hasBiosPassword
          ? 'Password vaulted — confirm USB Boot disabled'
          : 'Set UEFI Supervisor Password & block USB boot'
    }
  ];

  // Weighted scoring totaling 100
  let score = 0;
  if (input.tpmPresent) score += 15;
  if (input.secureBoot) score += 10;
  if (input.uefiEnabled) score += 5;
  if (input.bitlockerEncrypted) score += 12;
  if (input.hasBitlockerKey) score += 8;
  if (input.winreDisabled) score += 15;
  if (input.hasAutopilotHash) score += 15;
  if (input.hasBiosPassword) score += 10;
  if (input.biosUsbBootBlocked) score += 10;

  const level: LaptopReadinessResult['level'] =
    score >= 90 ? 'FORTRESS' : score >= 65 ? 'HARDENED' : score >= 35 ? 'STANDARD' : 'BASIC';

  return { score, level, checks };
}

export async function saveEncryptedDeviceSecret(
  deviceId: string,
  credentialType: LaptopSecretType,
  payload: Record<string, unknown>
): Promise<string> {
  const [{ prisma }, { env }] = await Promise.all([
    import('../lib/prisma.js'),
    import('../lib/env.js')
  ]);

  const encrypted = encryptOfflineSecret(JSON.stringify(payload), env.ENCRYPTION_KEY);

  await prisma.deviceCredential.updateMany({
    where: {
      deviceId,
      credentialType,
      revokedAt: null
    },
    data: {
      revokedAt: new Date(),
      revokedReason: 'ROTATED'
    }
  });

  const row = await prisma.deviceCredential.create({
    data: {
      deviceId,
      credentialType,
      credentialHash: encrypted
    }
  });

  return row.id;
}

export async function readEncryptedDeviceSecret<T = Record<string, unknown>>(
  deviceId: string,
  credentialType: LaptopSecretType
): Promise<T | null> {
  const [{ prisma }, { env }] = await Promise.all([
    import('../lib/prisma.js'),
    import('../lib/env.js')
  ]);

  const row = await prisma.deviceCredential.findFirst({
    where: {
      deviceId,
      credentialType,
      revokedAt: null
    },
    orderBy: { issuedAt: 'desc' }
  });

  if (!row) return null;
  const plain = decryptOfflineSecret(row.credentialHash, env.ENCRYPTION_KEY);
  return JSON.parse(plain) as T;
}

export async function hasActiveDeviceSecret(
  deviceId: string,
  credentialType: LaptopSecretType
): Promise<boolean> {
  const { prisma } = await import('../lib/prisma.js');
  const count = await prisma.deviceCredential.count({
    where: {
      deviceId,
      credentialType,
      revokedAt: null
    }
  });
  return count > 0;
}
