// Offline Cryptographic Unlock Voucher System (PayGo 12-Digit Codes)
// Uses HMAC-SHA256 with monotonic per-device counters for zero-connectivity unlock & replay prevention
// Pure crypto helpers have no top-level prisma/env imports so unit tests run cleanly without .env

import * as crypto from 'crypto';

export type OfflineUnlockDuration = '24H' | '3D' | '7D' | '30D' | 'PERMANENT';

export const DURATION_DIGIT_MAP: Record<OfflineUnlockDuration, number> = {
  '24H': 1,
  '3D': 2,
  '7D': 3,
  '30D': 4,
  'PERMANENT': 9
};

export const DURATION_HOURS_MAP: Record<OfflineUnlockDuration, number> = {
  '24H': 24,
  '3D': 72,
  '7D': 168,
  '30D': 720,
  'PERMANENT': 0
};

export const DIGIT_TO_HOURS: Record<number, number> = {
  1: 24,
  2: 72,
  3: 168,
  4: 720,
  9: 0
};

function deriveAesKey(encryptionKey: string): Buffer {
  return crypto.createHash('sha256').update(encryptionKey, 'utf8').digest();
}

export function encryptOfflineSecret(secretHex: string, encryptionKey: string): string {
  const key = deriveAesKey(encryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretHex, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptOfflineSecret(blob: string, encryptionKey: string): string {
  const parts = blob.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted offline secret format');
  }
  const [ivHex, tagHex, cipherHex] = parts;
  const key = deriveAesKey(encryptionKey);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

function computeCheckDigits(deviceId: string, secretHex: string, durationDigit: number, counter: number): string {
  const mac = crypto
    .createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(`${deviceId}:${durationDigit}:${counter}`, 'utf8')
    .digest();

  // Exact 31-bit big-endian positive integer — identical across Node.js and Java without signed overflow
  const val = ((mac[0] & 0x7f) * 16777216) + (mac[1] * 65536) + (mac[2] * 256) + mac[3];
  return String(val % 1_000_000_000).padStart(9, '0');
}

export function generateOfflineUnlockCode(
  deviceId: string,
  secretHex: string,
  duration: OfflineUnlockDuration,
  counter: number
): string {
  if (!Number.isInteger(counter) || counter < 1 || counter > 99) {
    throw new Error('Offline unlock counter must be an integer between 1 and 99');
  }
  const durationDigit = DURATION_DIGIT_MAP[duration];
  const prefix = `${durationDigit}${String(counter).padStart(2, '0')}`;
  const checkDigits = computeCheckDigits(deviceId, secretHex, durationDigit, counter);
  const raw = `${prefix}${checkDigits}`;
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function verifyOfflineUnlockCode(
  deviceId: string,
  secretHex: string,
  code: string,
  lastUsedCounter: number
): { valid: boolean; durationDigit?: number; durationHours?: number; counter?: number; isPermanent?: boolean; reason?: string } {
  const digits = code.replace(/[\s-]+/g, '');
  if (!/^\d{12}$/.test(digits)) {
    return { valid: false, reason: 'Code must contain exactly 12 digits' };
  }

  const durationDigit = Number(digits.slice(0, 1));
  const counter = Number(digits.slice(1, 3));
  const submittedCheck = digits.slice(3, 12);

  if (!(durationDigit in DIGIT_TO_HOURS)) {
    return { valid: false, reason: 'Invalid duration code' };
  }

  if (counter < 1 || counter > 99) {
    return { valid: false, reason: 'Invalid voucher counter' };
  }

  if (counter <= lastUsedCounter) {
    return { valid: false, reason: 'This unlock code has already been used or superseded' };
  }

  const expectedCheck = computeCheckDigits(deviceId, secretHex, durationDigit, counter);
  const a = Buffer.from(submittedCheck, 'utf8');
  const b = Buffer.from(expectedCheck, 'utf8');
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!match) {
    return { valid: false, reason: 'Invalid unlock code' };
  }

  return {
    valid: true,
    durationDigit,
    durationHours: DIGIT_TO_HOURS[durationDigit],
    counter,
    isPermanent: durationDigit === 9
  };
}

interface StoredOfflineSecretPayload {
  enc: string;
  counter: number;
}

export async function getOrCreateOfflineUnlockCredential(
  deviceId: string
): Promise<{ secretHex: string; counter: number; credentialId: string }> {
  const [{ prisma }, { env }] = await Promise.all([
    import('../lib/prisma.js'),
    import('../lib/env.js')
  ]);

  const existing = await prisma.deviceCredential.findFirst({
    where: {
      deviceId,
      credentialType: 'OFFLINE_UNLOCK_SECRET',
      revokedAt: null
    },
    orderBy: { issuedAt: 'desc' }
  });

  if (existing) {
    const parsed: StoredOfflineSecretPayload = JSON.parse(existing.credentialHash);
    const secretHex = decryptOfflineSecret(parsed.enc, env.ENCRYPTION_KEY);
    return { secretHex, counter: parsed.counter || 0, credentialId: existing.id };
  }

  const secretHex = crypto.randomBytes(32).toString('hex');
  const payload: StoredOfflineSecretPayload = {
    enc: encryptOfflineSecret(secretHex, env.ENCRYPTION_KEY),
    counter: 0
  };

  const created = await prisma.deviceCredential.create({
    data: {
      deviceId,
      credentialType: 'OFFLINE_UNLOCK_SECRET',
      credentialHash: JSON.stringify(payload)
    }
  });

  return { secretHex, counter: 0, credentialId: created.id };
}

export async function issueOfflineUnlockCode(
  deviceId: string,
  duration: OfflineUnlockDuration
): Promise<{ code: string; duration: OfflineUnlockDuration; durationHours: number; counter: number; issuedAt: string }> {
  const [{ prisma }, { env }] = await Promise.all([
    import('../lib/prisma.js'),
    import('../lib/env.js')
  ]);

  const cred = await getOrCreateOfflineUnlockCredential(deviceId);
  const nextCounter = cred.counter + 1;

  if (nextCounter > 99) {
    throw Object.assign(
      new Error('Offline unlock code counter exhausted (99/99). Re-enroll the device to rotate its offline secret.'),
      { statusCode: 409 }
    );
  }

  const code = generateOfflineUnlockCode(deviceId, cred.secretHex, duration, nextCounter);
  const updatedPayload: StoredOfflineSecretPayload = {
    enc: encryptOfflineSecret(cred.secretHex, env.ENCRYPTION_KEY),
    counter: nextCounter
  };

  await prisma.deviceCredential.update({
    where: { id: cred.credentialId },
    data: { credentialHash: JSON.stringify(updatedPayload) }
  });

  return {
    code,
    duration,
    durationHours: DURATION_HOURS_MAP[duration],
    counter: nextCounter,
    issuedAt: new Date().toISOString()
  };
}
