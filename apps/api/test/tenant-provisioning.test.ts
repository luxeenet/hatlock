import { describe, it, expect } from 'vitest';
import {
  CreateTenantSchema,
  generateTemporaryPassword,
  normalizeOptionalText,
  PLAN_TIER_DEFAULTS
} from '../src/services/tenant-provisioning.js';

describe('Super-Admin Tenant Provisioning', () => {
  it('validates and normalizes a valid tenant creation payload with defaults', () => {
    const parsed = CreateTenantSchema.safeParse({
      businessName: '  Mwanga Electronics Ltd  ',
      businessEmail: '  OPS@Mwanga.co.tz ',
      businessPhone: '+255712345678',
      ownerFirstName: 'Asha',
      ownerLastName: 'Mushi',
      ownerEmail: '  ASHA@Mwanga.co.tz '
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.businessName).toBe('Mwanga Electronics Ltd');
      expect(parsed.data.businessEmail).toBe('ops@mwanga.co.tz');
      expect(parsed.data.ownerEmail).toBe('asha@mwanga.co.tz');
      expect(parsed.data.country).toBe('Tanzania');
      expect(parsed.data.branchName).toBe('Head Office');
      expect(parsed.data.planTier).toBe('BUSINESS');
      expect(parsed.data.status).toBe('ACTIVE');
    }
  });

  it('rejects invalid owner email or overly short custom password', () => {
    const badEmail = CreateTenantSchema.safeParse({
      businessName: 'Test Biz',
      businessEmail: 'info@test.co.tz',
      businessPhone: '+255700000001',
      ownerFirstName: 'Juma',
      ownerLastName: 'Ali',
      ownerEmail: 'not-an-email'
    });
    expect(badEmail.success).toBe(false);

    const shortPw = CreateTenantSchema.safeParse({
      businessName: 'Test Biz',
      businessEmail: 'info@test.co.tz',
      businessPhone: '+255700000001',
      ownerFirstName: 'Juma',
      ownerLastName: 'Ali',
      ownerEmail: 'juma@test.co.tz',
      ownerPassword: 'short'
    });
    expect(shortPw.success).toBe(false);

    const blankPw = CreateTenantSchema.safeParse({
      businessName: 'Test Biz',
      businessEmail: 'info@test.co.tz',
      businessPhone: '+255700000001',
      ownerFirstName: 'Juma',
      ownerLastName: 'Ali',
      ownerEmail: 'juma@test.co.tz',
      ownerPassword: ''
    });
    expect(blankPw.success).toBe(true);
  });

  it('normalizes blank optional strings to null so unique columns never collide', () => {
    expect(normalizeOptionalText('')).toBeNull();
    expect(normalizeOptionalText('   ')).toBeNull();
    expect(normalizeOptionalText(undefined)).toBeNull();
    expect(normalizeOptionalText(null)).toBeNull();
    expect(normalizeOptionalText('  TIN-12345  ')).toBe('TIN-12345');
  });

  it('generates strong unique temporary passwords with mixed character classes', () => {
    const p1 = generateTemporaryPassword();
    const p2 = generateTemporaryPassword();
    expect(p1.length).toBeGreaterThanOrEqual(14);
    expect(/[A-Z]/.test(p1)).toBe(true);
    expect(/[a-z]/.test(p1)).toBe(true);
    expect(/[0-9]/.test(p1)).toBe(true);
    expect(p1).not.toBe(p2);
  });

  it('defines expected STARTER, BUSINESS, and ENTERPRISE plan tier defaults', () => {
    expect(PLAN_TIER_DEFAULTS.STARTER.maxDevices).toBe(25);
    expect(PLAN_TIER_DEFAULTS.BUSINESS.maxDevices).toBe(250);
    expect(PLAN_TIER_DEFAULTS.ENTERPRISE.maxDevices).toBe(10000);
  });
});
