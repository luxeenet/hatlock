// Super-Admin Tenant Provisioning Service
// Creates isolated multi-tenant Business workspaces with default Branch,
// Subscription/Plan (never mutating shared Plan rows on custom overrides),
// initial BUSINESS_OWNER User, and linked Employee record.

import * as crypto from 'crypto';
import { z } from 'zod';
import { Prisma, SubscriptionPlan } from '@prisma/client';

export type PlanTierKey = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';

export interface PlanTierDefinition {
  name: string;
  plan: SubscriptionPlan;
  monthlyPriceTZS: number;
  annualPriceTZS: number;
  maxDevices: number;
  maxBranches: number;
  maxEmployees: number;
  features: string[];
}

export const PLAN_TIER_DEFAULTS: Record<PlanTierKey, PlanTierDefinition> = {
  STARTER: {
    name: 'Starter Plan',
    plan: SubscriptionPlan.STARTER,
    monthlyPriceTZS: 120000,
    annualPriceTZS: 1200000,
    maxDevices: 25,
    maxBranches: 1,
    maxEmployees: 5,
    features: ['basic_monitoring', 'automated_lock', 'email_alerts']
  },
  BUSINESS: {
    name: 'Business Pro',
    plan: SubscriptionPlan.BUSINESS,
    monthlyPriceTZS: 350000,
    annualPriceTZS: 3500000,
    maxDevices: 250,
    maxBranches: 10,
    maxEmployees: 50,
    features: ['basic_monitoring', 'automated_lock', 'email_alerts', 'sms_alerts', 'tpm_attestation', 'multi_branch']
  },
  ENTERPRISE: {
    name: 'Enterprise Scale',
    plan: SubscriptionPlan.ENTERPRISE,
    monthlyPriceTZS: 1200000,
    annualPriceTZS: 12000000,
    maxDevices: 10000,
    maxBranches: 100,
    maxEmployees: 500,
    features: ['all_features', 'dedicated_ip', 'custom_sla', 'audit_export', 'custom_integrations']
  }
};

export const CreateTenantSchema = z.object({
  businessName: z.string().trim().min(2).max(150),
  businessEmail: z.string().trim().toLowerCase().email(),
  businessPhone: z.string().trim().min(6).max(40),
  country: z.string().trim().min(2).max(100).default('Tanzania'),
  city: z.string().trim().max(100).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  registrationNumber: z.string().trim().max(100).optional().nullable(),
  taxNumber: z.string().trim().max(100).optional().nullable(),
  branchName: z.string().trim().min(1).max(100).optional().default('Head Office'),
  planTier: z.enum(['STARTER', 'BUSINESS', 'ENTERPRISE']).default('BUSINESS'),
  customDeviceLimit: z.number().int().positive().max(100000).optional().nullable(),
  status: z.enum(['ACTIVE', 'PENDING_VERIFICATION']).default('ACTIVE'),
  ownerFirstName: z.string().trim().min(1).max(80),
  ownerLastName: z.string().trim().min(1).max(80),
  ownerEmail: z.string().trim().toLowerCase().email(),
  ownerPhone: z.string().trim().max(40).optional().nullable(),
  ownerPassword: z
    .string()
    .optional()
    .transform((val) => (val === undefined ? undefined : val.trim()))
    .refine((val) => val === undefined || val === '' || (val.length >= 8 && val.length <= 128), {
      message: 'Password must be between 8 and 128 characters'
    })
});

export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;

/**
 * Normalize optional text input so empty/whitespace strings become null.
 * Prevents unique constraint collisions on nullable fields like `registrationNumber`.
 */
export function normalizeOptionalText(val?: string | null): string | null {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Generate a secure 14-character temporary password containing uppercase,
 * lowercase, and numeric characters.
 */
export function generateTemporaryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const bytes = crypto.randomBytes(14);
  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length]
  ];

  for (let i = 3; i < 14; i++) {
    chars.push(all[bytes[i] % all.length]);
  }

  // Deterministic Fisher-Yates shuffle using additional random bytes
  const shuffleBytes = crypto.randomBytes(chars.length);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

/**
 * Ensure a Plan row exists for a tenant subscription.
 * When `customDeviceLimit` differs from the tier default, creates or updates
 * a tenant-dedicated custom Plan row so shared tier plans are never mutated.
 */
export async function ensurePlanForTenant(
  tx: Prisma.TransactionClient,
  planTier: PlanTierKey,
  customDeviceLimit?: number | null,
  businessIdForCustom?: string
) {
  const defaults = PLAN_TIER_DEFAULTS[planTier];
  const wantsCustom =
    typeof customDeviceLimit === 'number' &&
    customDeviceLimit > 0 &&
    customDeviceLimit !== defaults.maxDevices &&
    Boolean(businessIdForCustom);

  if (!wantsCustom) {
    return tx.plan.upsert({
      where: { name: defaults.name },
      create: {
        name: defaults.name,
        plan: defaults.plan,
        monthlyPriceTZS: defaults.monthlyPriceTZS,
        annualPriceTZS: defaults.annualPriceTZS,
        maxDevices: defaults.maxDevices,
        maxBranches: defaults.maxBranches,
        maxEmployees: defaults.maxEmployees,
        features: defaults.features,
        isActive: true
      },
      update: {}
    });
  }

  const customName = `Custom (${businessIdForCustom!.slice(0, 8)})`;
  return tx.plan.upsert({
    where: { name: customName },
    create: {
      name: customName,
      plan: defaults.plan,
      description: `Custom quota override based on ${defaults.name}`,
      monthlyPriceTZS: defaults.monthlyPriceTZS,
      annualPriceTZS: defaults.annualPriceTZS,
      maxDevices: customDeviceLimit!,
      maxBranches: defaults.maxBranches,
      maxEmployees: defaults.maxEmployees,
      features: defaults.features,
      isActive: true
    },
    update: {
      plan: defaults.plan,
      description: `Custom quota override based on ${defaults.name}`,
      maxDevices: customDeviceLimit!,
      maxBranches: defaults.maxBranches,
      maxEmployees: defaults.maxEmployees,
      features: defaults.features
    }
  });
}
