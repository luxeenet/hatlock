import { describe, it, expect } from 'vitest';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { HardwareIdentitySchema, DEVICE_OS_LIST, DEVICE_TYPES } from '@hatlock/shared';
import {
  extractSpkiBase64,
  signAndroidPolicy,
  verifyAndroidPolicy,
  type AndroidSignedPolicyPayload
} from '../src/services/android-policy.js';
import {
  encryptOfflineSecret,
  decryptOfflineSecret,
  generateOfflineUnlockCode,
  verifyOfflineUnlockCode
} from '../src/services/offline-unlock.js';

describe('Universal MDM & Device Security Tests', () => {
  it('should support universal OS and device type definitions', () => {
    expect(DEVICE_OS_LIST).toContain('WINDOWS');
    expect(DEVICE_OS_LIST).toContain('LINUX');
    expect(DEVICE_OS_LIST).toContain('ANDROID');
    expect(DEVICE_OS_LIST).toContain('IOS');
    expect(DEVICE_OS_LIST).toContain('MACOS');
    expect(DEVICE_OS_LIST).toContain('IPADOS');

    expect(DEVICE_TYPES).toContain('LAPTOP');
    expect(DEVICE_TYPES).toContain('DESKTOP');
    expect(DEVICE_TYPES).toContain('SMARTPHONE');
    expect(DEVICE_TYPES).toContain('TABLET');
  });

  it('should validate Windows hardware identity schema with TPM and Secure Boot', () => {
    const windowsHw = {
      serialNumber: '5CD2348ABC',
      systemUuid: 'c89283f5-7489-493e-a89a-0824b0b8db2c',
      manufacturer: 'HP',
      model: 'EliteBook 840 G8',
      deviceType: 'LAPTOP' as const,
      tpmPresent: true,
      tpmVersion: '2.0',
      secureBootEnabled: true,
      osType: 'WINDOWS' as const,
      osVersion: '10.0.22631',
      agentVersion: '1.0.0'
    };

    const parsed = HardwareIdentitySchema.safeParse(windowsHw);
    expect(parsed.success).toBe(true);
  });

  it('should validate Android smartphone identity with IMEI and Play Integrity', () => {
    const androidHw = {
      serialNumber: 'TECNO-CAMON30-PRO-001',
      systemUuid: 'android_id_abcdef123456',
      manufacturer: 'Tecno',
      model: 'Camon 30 Pro',
      deviceType: 'SMARTPHONE' as const,
      osType: 'ANDROID' as const,
      osVersion: '14.0',
      agentVersion: '1.0.0',
      imei1: '356892110293845',
      imei2: '356892110293846',
      androidId: 'abcdef1234567890',
      screenLockEnabled: true,
      playIntegrityVerdict: 'MEETS_STRONG_INTEGRITY'
    };

    const parsed = HardwareIdentitySchema.safeParse(androidHw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.imei1).toBe('356892110293845');
      expect(parsed.data.playIntegrityVerdict).toBe('MEETS_STRONG_INTEGRITY');
    }
  });

  it('should validate Apple iPhone supervised MDM identity', () => {
    const appleHw = {
      serialNumber: 'F2LXW0ABCDEF',
      systemUuid: '00008030-001234567890002E',
      manufacturer: 'Apple',
      model: 'iPhone 15 Pro',
      deviceType: 'SMARTPHONE' as const,
      osType: 'IOS' as const,
      osVersion: '18.1',
      agentVersion: '1.0.0',
      appleUdid: '00008030-001234567890002E'
    };

    const parsed = HardwareIdentitySchema.safeParse(appleHw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.appleUdid).toBe('00008030-001234567890002E');
    }
  });

  it('should reject invalid hardware identity missing required serial number', () => {
    const invalidHw = {
      serialNumber: '',
      manufacturer: 'Samsung',
      model: 'Galaxy A15',
      deviceType: 'SMARTPHONE',
      osType: 'ANDROID'
    };

    const parsed = HardwareIdentitySchema.safeParse(invalidHw);
    expect(parsed.success).toBe(false);
  });

  it('should sign and verify Android Enterprise policy leases with ECDSA P-256 and reject tampering', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    const wrongKeys = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    const spki = extractSpkiBase64(publicKey);
    expect(spki.length).toBeGreaterThan(80);
    expect(spki).not.toContain('BEGIN PUBLIC KEY');

    const now = Date.now();
    const policy: AndroidSignedPolicyPayload = {
      deviceId: '11111111-2222-3333-4444-555555555555',
      serverTimeEpochMs: now,
      paidUntilEpochMs: now + 86_400_000,
      graceUntilEpochMs: now + 4 * 86_400_000,
      isRestricted: true,
      isReleased: false,
      agreementNumber: 'HP-2026-099',
      agreementType: 'HIRE_PURCHASE',
      businessName: 'Luxeenet',
      businessContact: '+255700000000',
      outstandingBalanceTZS: 250000,
      nextDueAmountTZS: 25000,
      nextDueDateIso: new Date(now + 86_400_000).toISOString(),
      paymentInstructions: 'Pay via HatPesa',
      lockScreenInfo: 'Locked for overdue instalment',
      frpGoogleAccountIds: [],
      policies: {
        disallowFactoryReset: true,
        disallowSafeBoot: true,
        disallowDebugging: true,
        disallowAddUser: true,
        disallowConfigDateTime: true,
        disallowUsbFileTransfer: true,
        disallowCamera: true,
        disallowInstallUnknownSources: true,
        kioskModeEnabled: true,
        kioskPackage: 'com.luxeenet.hatlock.mdm'
      },
      nonce: crypto.randomBytes(16).toString('hex'),
      expiresAtEpochMs: now + 7 * 86_400_000
    };

    const { policyJson, signature } = signAndroidPolicy(policy, privateKey);
    expect(verifyAndroidPolicy(policyJson, signature, publicKey)).toBe(true);

    // Mutating isRestricted or isReleased MUST invalidate signature
    const tamperedRestrict = policyJson.replace('"isRestricted":true', '"isRestricted":false');
    expect(verifyAndroidPolicy(tamperedRestrict, signature, publicKey)).toBe(false);

    const tamperedRelease = policyJson.replace('"isReleased":false', '"isReleased":true');
    expect(verifyAndroidPolicy(tamperedRelease, signature, publicKey)).toBe(false);

    // Wrong public key MUST fail verification
    expect(verifyAndroidPolicy(policyJson, signature, wrongKeys.publicKey)).toBe(false);
  });

  it('should generate, verify, and replay-protect 12-digit offline unlock vouchers and encrypt secrets', () => {
    const deviceId = '11111111-2222-3333-4444-555555555555';
    const secretHex = crypto.randomBytes(32).toString('hex');
    const encKey = 'test_aes_256_gcm_master_key_2026_hatlock';

    // AES-256-GCM round-trip
    const encrypted = encryptOfflineSecret(secretHex, encKey);
    expect(encrypted).not.toContain(secretHex);
    expect(decryptOfflineSecret(encrypted, encKey)).toBe(secretHex);

    // Generate 24H voucher at counter 1
    const code1 = generateOfflineUnlockCode(deviceId, secretHex, '24H', 1);
    expect(code1).toMatch(/^\d{4}-\d{4}-\d{4}$/);
    expect(code1.startsWith('101')).toBe(true);

    const ok1 = verifyOfflineUnlockCode(deviceId, secretHex, code1, 0);
    expect(ok1.valid).toBe(true);
    expect(ok1.durationHours).toBe(24);
    expect(ok1.counter).toBe(1);
    expect(ok1.isPermanent).toBe(false);

    // Replay with lastUsedCounter = 1 MUST fail
    const replay = verifyOfflineUnlockCode(deviceId, secretHex, code1, 1);
    expect(replay.valid).toBe(false);

    // Wrong digit MUST fail
    const wrongCode = code1.slice(0, -1) + (code1.endsWith('0') ? '1' : '0');
    expect(verifyOfflineUnlockCode(deviceId, secretHex, wrongCode, 0).valid).toBe(false);

    // Permanent release voucher at counter 2
    const permCode = generateOfflineUnlockCode(deviceId, secretHex, 'PERMANENT', 2);
    expect(permCode.startsWith('902')).toBe(true);
    const okPerm = verifyOfflineUnlockCode(deviceId, secretHex, permCode, 1);
    expect(okPerm.valid).toBe(true);
    expect(okPerm.isPermanent).toBe(true);
    expect(okPerm.counter).toBe(2);
  });

  it('should bundle a real signed Android DPC APK binary (>10KB with ZIP magic bytes)', () => {
    const candidates = [
      path.resolve(process.cwd(), 'public/downloads/android/HatLockEnterpriseAgent.apk'),
      path.resolve(process.cwd(), 'apps/api/public/downloads/android/HatLockEnterpriseAgent.apk')
    ];
    const apkPath = candidates.find((p) => fs.existsSync(p));
    expect(apkPath).toBeDefined();

    const buf = fs.readFileSync(apkPath!);
    expect(buf.length).toBeGreaterThan(10_000);
    expect(buf[0]).toBe(0x50); // 'P'
    expect(buf[1]).toBe(0x4b); // 'K'
    expect(buf[2]).toBe(0x03);
    expect(buf[3]).toBe(0x04);
  });
});

