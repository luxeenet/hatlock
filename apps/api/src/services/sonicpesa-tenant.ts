// Per-Tenant SonicPesa Configuration & Shared Atomic Settlement Engine
// Each business/tenant stores its own API Key, Business ID (Siliconie-Container),
// Webhook Signing Secret, and Base URL inside PaymentProviderConfig (provider = 'SONICPESA').

import {
  SonicPesaClient,
  SonicPesaLanguage,
  SonicPesaTransaction,
  SONICPESA_DEFAULT_BASE_URL
} from '@hatlock/sonicpesa';
import { AgreementType, AuditAction, TransactionStatus, VerificationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env } from '../lib/env.js';
import { logger } from '../lib/logger.js';
import { auditLog } from './audit.js';
import { recordFinancingPayment } from './financing.js';
import { recordRentalPayment } from './rental.js';
import { issueUnrestrictionCommand } from './device-commands.js';
import { transitionPaymentTransaction } from './payment-state-machine.js';

export interface ResolvedSonicPesaConfig {
  isEnabled: boolean;
  configured: boolean;
  apiKey: string;
  sonicpesaBusinessId: string;
  webhookSecret: string;
  baseUrl: string;
  language: SonicPesaLanguage;
  enabledMethods: string[];
  lastTestedAt: Date | null;
  lastTestStatus: string | null;
  rawMetadata: Record<string, any>;
}

export function maskSecret(value?: string | null): string | null {
  if (!value) return null;
  if (value.length <= 8) return '••••••••';
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

export async function getTenantSonicPesaConfig(businessId: string): Promise<ResolvedSonicPesaConfig> {
  const row = await prisma.paymentProviderConfig.findUnique({
    where: { businessId_provider: { businessId, provider: 'SONICPESA' } }
  });

  const meta = (row?.metadata as Record<string, any>) || {};
  const apiKey = row?.apiKey || env.SONICPESA_API_KEY || '';
  const sonicpesaBusinessId =
    meta.sonicpesaBusinessId ||
    row?.apiSecret ||
    env.SONICPESA_BUSINESS_ID ||
    env.SONICPESA_API_SECRET ||
    '';
  const webhookSecret = row?.webhookSecret || env.SONICPESA_WEBHOOK_SECRET || '';
  const baseUrl = (meta.baseUrl || env.SONICPESA_BASE_URL || SONICPESA_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const language: SonicPesaLanguage = meta.language === 'sw' ? 'sw' : 'en';
  const enabledMethods: string[] = Array.isArray(meta.enabledMethods) ? meta.enabledMethods : [];

  return {
    isEnabled: row?.isEnabled ?? true,
    configured: Boolean(apiKey && sonicpesaBusinessId),
    apiKey,
    sonicpesaBusinessId,
    webhookSecret,
    baseUrl,
    language,
    enabledMethods,
    lastTestedAt: row?.lastTestedAt || null,
    lastTestStatus: row?.lastTestStatus || null,
    rawMetadata: meta
  };
}

export async function createTenantSonicPesaClient(businessId: string): Promise<{
  client: SonicPesaClient;
  config: ResolvedSonicPesaConfig;
}> {
  const config = await getTenantSonicPesaConfig(businessId);

  if (!config.isEnabled) {
    const err = new Error('SonicPesa payments are disabled for this workspace. Enable them in Payments → SonicPesa Setup.');
    (err as any).statusCode = 403;
    (err as any).code = 'SONICPESA_DISABLED';
    throw err;
  }

  if (!config.configured) {
    const err = new Error('SonicPesa credentials are not configured yet. Add your API Key and Business ID in Payments → SonicPesa Setup.');
    (err as any).statusCode = 400;
    (err as any).code = 'SONICPESA_NOT_CONFIGURED';
    throw err;
  }

  const client = new SonicPesaClient({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    businessId: config.sonicpesaBusinessId,
    webhookSecret: config.webhookSecret,
    language: config.language
  });

  return { client, config };
}

/**
 * Shared atomic settlement handler invoked by BOTH verified `X-Siliconie-Signature`
 * callbacks AND manual `gateway.payment.check` re-verification.
 */
export async function settleSonicPesaTransaction(
  transactionId: string,
  sonicTxn: Partial<SonicPesaTransaction>,
  source: 'SONICPESA_WEBHOOK' | 'SONICPESA_CHECK'
): Promise<{ settled: boolean; status: TransactionStatus; idempotent?: boolean; error?: string }> {
  const transaction = await prisma.paymentTransaction.findUnique({
    where: { id: transactionId }
  });

  if (!transaction) {
    return { settled: false, status: TransactionStatus.FAILED, error: 'TRANSACTION_NOT_FOUND' };
  }

  if (transaction.status === TransactionStatus.COMPLETED) {
    return { settled: true, status: TransactionStatus.COMPLETED, idempotent: true };
  }

  const rawStatus = String(sonicTxn.status || '').toLowerCase();

  // Still awaiting customer PIN / completion
  if (rawStatus === 'pending' || rawStatus === 'sent' || rawStatus === '') {
    return { settled: false, status: transaction.status };
  }

  // Failed or expired
  if (rawStatus === 'failed' || rawStatus === 'expired') {
    await transitionPaymentTransaction(prisma, transaction.id, TransactionStatus.FAILED, {
      verificationStatus: VerificationStatus.FAILED,
      failReason: sonicTxn.detail || `SonicPesa status: ${rawStatus}`,
      webhookReceivedAt: new Date(),
      providerMetadata: sonicTxn as any
    });
    return { settled: false, status: TransactionStatus.FAILED };
  }

  if (rawStatus !== 'succeeded') {
    return { settled: false, status: transaction.status };
  }

  // Validate amount & currency strictly before settling
  const settledAmount = Number(sonicTxn.amount ?? transaction.amountTZS);
  if (!Number.isFinite(settledAmount) || settledAmount < Number(transaction.amountTZS)) {
    logger.warn(
      { txId: transaction.id, expected: transaction.amountTZS, received: settledAmount },
      'SonicPesa underpayment / amount mismatch'
    );
    await transitionPaymentTransaction(prisma, transaction.id, TransactionStatus.FAILED, {
      verificationStatus: VerificationStatus.FAILED,
      failReason: `Amount mismatch: expected ${transaction.amountTZS}, received ${settledAmount}`,
      webhookReceivedAt: new Date()
    });
    return { settled: false, status: TransactionStatus.FAILED, error: 'AMOUNT_MISMATCH' };
  }

  if (sonicTxn.currency && sonicTxn.currency.toUpperCase() !== transaction.currency) {
    await transitionPaymentTransaction(prisma, transaction.id, TransactionStatus.FAILED, {
      verificationStatus: VerificationStatus.FAILED,
      failReason: `Currency mismatch: expected ${transaction.currency}, received ${sonicTxn.currency}`,
      webhookReceivedAt: new Date()
    });
    return { settled: false, status: TransactionStatus.FAILED, error: 'CURRENCY_MISMATCH' };
  }

  // Atomic settlement transition
  await prisma.$transaction(async (tx) => {
    return transitionPaymentTransaction(tx, transaction.id, TransactionStatus.COMPLETED, {
      verificationStatus: VerificationStatus.VERIFIED,
      reconciliationStatus: 'RECONCILED',
      providerReference: sonicTxn.id || sonicTxn.reference || transaction.providerReference,
      paymentMethod:
        sonicTxn.method === 'card'
          ? 'CARD'
          : sonicTxn.network || 'SONICPESA_MOBILE',
      verifiedAt: new Date(),
      reconciledAt: new Date(),
      webhookReceivedAt: new Date(),
      providerMetadata: sonicTxn as any
    });
  });

  // Update agreement ledger & auto-unlock device
  if (transaction.financingAgreementId) {
    try {
      const result = await recordFinancingPayment(
        transaction.financingAgreementId,
        transaction.businessId,
        settledAmount,
        transaction.id,
        source
      );

      if (
        transaction.deviceId &&
        (result.agreement.status === 'PAYMENT_VERIFICATION' || result.agreement.status === 'ACTIVE')
      ) {
        const agreement = await prisma.financingAgreement.findUnique({
          where: { id: transaction.financingAgreementId }
        });
        if (agreement) {
          await issueUnrestrictionCommand(
            transaction.deviceId,
            transaction.businessId,
            transaction.financingAgreementId,
            AgreementType.HIRE_PURCHASE,
            'SonicPesa payment verified — device restored',
            agreement.agreementNumber,
            source,
            transaction.id
          );
        }
      }
    } catch (err: any) {
      logger.error({ err: err?.message, txId: transaction.id }, 'SonicPesa: Failed to record financing payment');
    }
  } else if (transaction.rentalAgreementId) {
    try {
      await recordRentalPayment(
        transaction.rentalAgreementId,
        transaction.businessId,
        settledAmount,
        transaction.id,
        source
      );

      if (transaction.deviceId) {
        const agreement = await prisma.rentalAgreement.findUnique({
          where: { id: transaction.rentalAgreementId }
        });
        if (agreement) {
          await issueUnrestrictionCommand(
            transaction.deviceId,
            transaction.businessId,
            transaction.rentalAgreementId,
            AgreementType.RENTAL,
            'SonicPesa rental payment verified — device restored',
            agreement.agreementNumber,
            source,
            transaction.id
          );
        }
      }
    } catch (err: any) {
      logger.error({ err: err?.message, txId: transaction.id }, 'SonicPesa: Failed to record rental payment');
    }
  }

  await auditLog({
    businessId: transaction.businessId,
    action: AuditAction.UPDATE,
    resource: 'PaymentTransaction',
    resourceId: transaction.id,
    metadata: {
      provider: 'SONICPESA',
      source,
      sonicId: sonicTxn.id,
      reference: sonicTxn.reference,
      amount: settledAmount,
      currency: sonicTxn.currency || 'TZS',
      reconciled: true
    }
  });

  return { settled: true, status: TransactionStatus.COMPLETED };
}
