import { describe, it, expect } from 'vitest';
import {
  formatAutopilotCsv,
  computeLaptopReadinessScore
} from '../src/services/laptop-vault.js';
import { encryptOfflineSecret, decryptOfflineSecret } from '../src/services/offline-unlock.js';

describe('Laptop 4-Layer Anti-Bypass Security Vault', () => {
  it('formats Microsoft Intune Windows Autopilot CSV with exact header and escaping', () => {
    const csv = formatAutopilotCsv([
      { serialNumber: 'PF3ABC12', windowsProductId: '00330-80000-00000-AA123', hardwareHash: 'T0FBASE64HASH==' },
      { serialNumber: 'DL,9988', hardwareHash: 'HASH"WITH,COMMA' }
    ]);

    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Device Serial Number,Windows Product ID,Hardware Hash');
    expect(lines[1]).toBe('PF3ABC12,00330-80000-00000-AA123,T0FBASE64HASH==');
    expect(lines[2]).toBe('"DL,9988",,"HASH""WITH,COMMA"');
  });

  it('computes BASIC, HARDENED, and FORTRESS laptop readiness tiers accurately', () => {
    const basic = computeLaptopReadinessScore({
      tpmPresent: false,
      secureBoot: false,
      uefiEnabled: false,
      bitlockerEncrypted: false,
      hasBitlockerKey: false,
      winreDisabled: false,
      hasBiosPassword: false,
      biosUsbBootBlocked: false,
      hasAutopilotHash: false
    });
    expect(basic.score).toBe(0);
    expect(basic.level).toBe('BASIC');
    expect(basic.checks).toHaveLength(6);

    const hardened = computeLaptopReadinessScore({
      tpmPresent: true,
      secureBoot: true,
      uefiEnabled: true,
      bitlockerEncrypted: true,
      hasBitlockerKey: true,
      winreDisabled: true,
      hasBiosPassword: false,
      biosUsbBootBlocked: false,
      hasAutopilotHash: false
    });
    expect(hardened.score).toBe(65);
    expect(hardened.level).toBe('HARDENED');

    const fortress = computeLaptopReadinessScore({
      tpmPresent: true,
      secureBoot: true,
      uefiEnabled: true,
      bitlockerEncrypted: true,
      hasBitlockerKey: true,
      winreDisabled: true,
      hasBiosPassword: true,
      biosUsbBootBlocked: true,
      hasAutopilotHash: true
    });
    expect(fortress.score).toBe(100);
    expect(fortress.level).toBe('FORTRESS');
    expect(fortress.checks.every((c) => c.passed)).toBe(true);
  });

  it('round-trips AES-256-GCM encrypted laptop secrets and rejects tampering', () => {
    const key = 'unit-test-encryption-key-32-bytes!!';
    const payload = JSON.stringify({ recoveryKey: '123456-234567-345678-456789-567890-678901-789012-890123' });
    const blob = encryptOfflineSecret(payload, key);

    expect(blob).not.toContain('123456-234567');
    expect(decryptOfflineSecret(blob, key)).toBe(payload);

    // Tamper with ciphertext byte
    const parts = blob.split(':');
    const badCipher = (parts[2][0] === 'a' ? 'b' : 'a') + parts[2].slice(1);
    expect(() => decryptOfflineSecret(`${parts[0]}:${parts[1]}:${badCipher}`, key)).toThrow();
  });
});
