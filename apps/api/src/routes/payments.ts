// Payments & Financial Ledger Routes — SonicPesa Only (Official Gateway API v1)
// Supports per-tenant SonicPesa credentials (API Key, Business ID, Signing Secret),
// mobile money & card collections, live network status check, refunds, and payouts.

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { env } from '../lib/env.js';
import { SONICPESA_DEFAULT_BASE_URL, sanitizeSonicPesaReference } from '@hatlock/sonicpesa';
import { AgreementType, TransactionStatus, AuditAction } from '@prisma/client';
import { auditLog } from '../services/audit.js';
import { phoneNumbersMatch } from '../lib/phone.js';
import { transitionPaymentTransaction } from '../services/payment-state-machine.js';
import { requirePermission, checkRequestPermission } from '../middleware/permissions.js';
import {
  createTenantSonicPesaClient,
  getTenantSonicPesaConfig,
  maskSecret,
  settleSonicPesaTransaction
} from '../services/sonicpesa-tenant.js';

const InitiatePaymentSchema = z.object({
  agreementType: z.enum(['HIRE_PURCHASE', 'RENTAL']),
  agreementId: z.string().uuid(),
  amount: z.number().positive(),
  phoneNumber: z.string().min(6).optional().default(''),
  provider: z.enum(['SONICPESA', 'HATPESA']).optional().default('SONICPESA'),
  method: z.enum(['mobile_money', 'card']).optional().default('mobile_money'),
  email: z.string().email().optional().or(z.literal('')),
  returnUrl: z.string().url().optional().or(z.literal('')),
  description: z.string().max(180).optional()
});

const PayoutRequestSchema = z.object({
  amount: z.number().positive(),
  recipientPhone: z.string().min(9),
  recipientName: z.string().min(1).max(120),
  remarks: z.string().max(180).optional()
});

const RefundSchema = z.object({
  amount: z.number().positive().optional(),
  description: z.string().max(180).optional()
});

const ProviderConfigSchema = z.object({
  isEnabled: z.boolean().default(true),
  apiKey: z.string().trim().optional(),
  sonicpesaBusinessId: z.string().trim().optional(),
  webhookSecret: z.string().trim().optional(),
  baseUrl: z.string().trim().url().optional().or(z.literal('')),
  language: z.enum(['en', 'sw']).optional().default('en')
});

export async function paymentRoutes(server: FastifyInstance) {
  // --------------------------------------------------------------------------
  // 1. List Payment Transactions (Protected - Business Staff)
  // --------------------------------------------------------------------------
  server.get('/', {
    preHandler: [server.authenticate, requirePermission('payments', 'read')],
    schema: {
      tags: ['Payments'],
      summary: 'List SonicPesa payment transactions for current tenant'
    }
  }, async (request: any, reply: FastifyReply) => {
    const businessId = request.businessId;
    const { customerId, status } = request.query || {};

    const where: any = { businessId };
    if (customerId) where.customerId = customerId;
    if (status) where.status = status;

    const payments = await prisma.paymentTransaction.findMany({
      where,
      include: {
        financingAgreement: { select: { id: true, agreementNumber: true } },
        rentalAgreement: { select: { id: true, agreementNumber: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const normalized = payments.map((p) => ({
      ...p,
      amountTZS: Number(p.amountTZS || 0),
      reference: p.transactionReference,
      method: p.paymentMethod || 'SONICPESA_MOBILE',
      externalTransactionId: p.providerReference || null
    }));

    return reply.send({ payments: normalized });
  });

  // --------------------------------------------------------------------------
  // 2. Initiate Payment via Tenant's Own SonicPesa Account (`gateway.payment.collect`)
  // --------------------------------------------------------------------------
  server.post('/initiate', {
    config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
    schema: {
      tags: ['Payments'],
      summary: 'Initiate SonicPesa mobile money push or card checkout using tenant credentials'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    let authBusinessId: string | null = null;
    let authCustomerId: string | null = null;

    if (request.headers.authorization) {
      try {
        const payload: any = await request.jwtVerify();
        authBusinessId = payload.businessId || null;
        authCustomerId = payload.customerId || null;
        (request as any).user = payload;
        if (payload.businessId) (request as any).businessId = payload.businessId;
      } catch (_) {}
    }

    if (authBusinessId && !authCustomerId) {
      const allowed = await checkRequestPermission(request, reply, 'payments', 'initiate');
      if (!allowed) return;
    }

    const parse = InitiatePaymentSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const { agreementType, agreementId, amount, phoneNumber, method, email, returnUrl, description } = parse.data;

    let businessId = '';
    let customerId = '';
    let customerEmail = email || '';
    let customerName = 'ido Customer';
    let agreementNumber = '';
    let deviceId: string | null = null;
    let customerPhoneOnRecord: string | null = null;

    if (agreementType === 'HIRE_PURCHASE') {
      const where: any = { id: agreementId };
      if (authBusinessId) where.businessId = authBusinessId;
      const hp = await prisma.financingAgreement.findFirst({ where, include: { customer: true } });
      if (!hp) return reply.status(404).send({ error: 'AGREEMENT_NOT_FOUND', message: 'Financing agreement not found' });

      businessId = hp.businessId;
      customerId = hp.customerId;
      agreementNumber = hp.agreementNumber;
      deviceId = hp.deviceId;
      customerPhoneOnRecord = hp.customer?.phone || null;
      if (hp.customer) {
        customerEmail = customerEmail || hp.customer.email || '';
        customerName = `${hp.customer.firstName} ${hp.customer.lastName}`.trim();
      }
    } else {
      const where: any = { id: agreementId };
      if (authBusinessId) where.businessId = authBusinessId;
      const rt = await prisma.rentalAgreement.findFirst({ where, include: { customer: true } });
      if (!rt) return reply.status(404).send({ error: 'AGREEMENT_NOT_FOUND', message: 'Rental agreement not found' });

      businessId = rt.businessId;
      customerId = rt.customerId;
      agreementNumber = rt.agreementNumber;
      deviceId = rt.deviceId;
      customerPhoneOnRecord = rt.customer?.phone || null;
      if (rt.customer) {
        customerEmail = customerEmail || rt.customer.email || '';
        customerName = `${rt.customer.firstName} ${rt.customer.lastName}`.trim();
      }
    }

    const effectivePhone = phoneNumber || customerPhoneOnRecord || '';

    const isStaff = Boolean(authBusinessId && authBusinessId === businessId);
    const isCustomerOwner = Boolean(authCustomerId && authCustomerId === customerId);
    const isPhoneMatched = Boolean(
      customerPhoneOnRecord && effectivePhone && phoneNumbersMatch(effectivePhone, customerPhoneOnRecord)
    );

    if (!isStaff && !isCustomerOwner && !isPhoneMatched) {
      return reply.status(403).send({
        error: 'ACCESS_DENIED',
        message: 'The provided phone number does not match the customer record on this agreement.'
      });
    }

    if (method === 'mobile_money' && effectivePhone.replace(/\D/g, '').length < 9) {
      return reply.status(400).send({
        error: 'INVALID_PHONE',
        message: 'Enter a valid mobile money number (e.g. 0754000111 or 255754000111).'
      });
    }

    // Duplicate submission guard (60s pending lock for identical agreement + amount)
    const recentPending = await prisma.paymentTransaction.findFirst({
      where: {
        OR: [{ financingAgreementId: agreementId }, { rentalAgreementId: agreementId }],
        amountTZS: amount,
        status: TransactionStatus.PENDING,
        createdAt: { gte: new Date(Date.now() - 60 * 1000) }
      }
    });

    if (recentPending) {
      return reply.status(409).send({
        error: 'DUPLICATE_PAYMENT_PENDING',
        message: 'A payment for this agreement is already pending. Confirm it on your phone or check its status.',
        reference: recentPending.transactionReference
      });
    }

    // Resolve THIS tenant's SonicPesa client BEFORE creating a DB row
    let sonicClient;
    try {
      const resolved = await createTenantSonicPesaClient(businessId);
      sonicClient = resolved.client;
    } catch (err: any) {
      return reply.status(err.statusCode || 400).send({
        error: err.code || 'SONICPESA_NOT_CONFIGURED',
        message: err.message
      });
    }

    const reference = sanitizeSonicPesaReference(`SP-${Date.now()}-${Math.floor(Math.random() * 1000)}`);

    const payment = await prisma.paymentTransaction.create({
      data: {
        transactionReference: reference,
        businessId,
        customerId,
        financingAgreementId: agreementType === 'HIRE_PURCHASE' ? agreementId : undefined,
        rentalAgreementId: agreementType === 'RENTAL' ? agreementId : undefined,
        agreementType: agreementType as AgreementType,
        deviceId: deviceId || undefined,
        amountTZS: amount,
        currency: 'TZS',
        paymentProvider: 'SONICPESA',
        paymentMethod: method === 'card' ? 'CARD' : 'SONICPESA_MOBILE',
        idempotencyKey: reference,
        status: TransactionStatus.PENDING
      }
    });

    try {
      const sonicRes = await sonicClient.collect({
        reference,
        amount,
        method,
        phone: effectivePhone || undefined,
        email: customerEmail || undefined,
        payer: method === 'card' ? { name: customerName } : undefined,
        return_url: method === 'card' ? (returnUrl || `${env.API_BASE_URL}/portal/`) : undefined,
        description: description || `ido payment for ${agreementNumber}`,
        currency: 'TZS',
        idempotencyKey: reference
      });

      const updatedPayment = await prisma.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          providerReference: sonicRes.id || sonicRes.payment || reference,
          providerMetadata: sonicRes as any
        }
      });

      return reply.send({
        status: 'INITIATED',
        provider: 'SONICPESA',
        method,
        reference,
        order_id: sonicRes.id || reference,
        gatewayStatus: sonicRes.status,
        nextUrl: sonicRes.next_url || null,
        payment: {
          ...updatedPayment,
          amountTZS: Number(updatedPayment.amountTZS || 0),
          reference: updatedPayment.transactionReference
        },
        gateway: sonicRes
      });
    } catch (err: any) {
      server.log.error({ err: err.message, reference, businessId }, 'SonicPesa collect failed');
      await transitionPaymentTransaction(prisma, payment.id, TransactionStatus.FAILED, {
        failReason: err.message || 'SonicPesa request failed'
      });
      return reply.status(err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502).send({
        error: err.code || 'GATEWAY_ERROR',
        message: err.message || 'SonicPesa payment request failed',
        fields: err.fields,
        reference
      });
    }
  });

  // --------------------------------------------------------------------------
  // 3. Re-Check Payment Status with SonicPesa Network (`gateway.payment.check`)
  // --------------------------------------------------------------------------
  server.post<{ Params: { reference: string } }>('/check/:reference', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      tags: ['Payments'],
      summary: 'Re-query SonicPesa mobile network for a pending transaction and settle if succeeded'
    }
  }, async (request, reply: FastifyReply) => {
    const { reference } = request.params;
    let authBusinessId: string | null = null;
    let authCustomerId: string | null = null;

    if (request.headers.authorization) {
      try {
        const payload: any = await request.jwtVerify();
        authBusinessId = payload.businessId || null;
        authCustomerId = payload.customerId || null;
      } catch (_) {}
    }

    const payment = await prisma.paymentTransaction.findFirst({
      where: {
        OR: [
          { transactionReference: reference },
          { id: reference },
          { providerReference: reference },
          { idempotencyKey: reference }
        ]
      }
    });

    if (!payment) {
      return reply.status(404).send({ error: 'TRANSACTION_NOT_FOUND', message: 'Transaction not found' });
    }

    const isStaff = Boolean(authBusinessId && authBusinessId === payment.businessId);
    const isCustomerOwner = Boolean(authCustomerId && authCustomerId === payment.customerId);
    if (!isStaff && !isCustomerOwner) {
      return reply.status(403).send({ error: 'ACCESS_DENIED', message: 'Authorization required to check this transaction.' });
    }

    try {
      const { client } = await createTenantSonicPesaClient(payment.businessId);
      const sonicTxn = await client.check(payment.transactionReference);
      const outcome = await settleSonicPesaTransaction(payment.id, sonicTxn, 'SONICPESA_CHECK');

      const refreshed = await prisma.paymentTransaction.findUnique({ where: { id: payment.id } });
      return reply.send({
        reference: payment.transactionReference,
        gatewayStatus: sonicTxn.status,
        settled: outcome.settled,
        payment: refreshed
          ? {
              ...refreshed,
              amountTZS: Number(refreshed.amountTZS || 0),
              reference: refreshed.transactionReference
            }
          : null,
        gateway: sonicTxn
      });
    } catch (err: any) {
      return reply.status(err.statusCode || 502).send({
        error: err.code || 'SONICPESA_CHECK_FAILED',
        message: err.message || 'Unable to verify payment status with SonicPesa.'
      });
    }
  });

  // --------------------------------------------------------------------------
  // 4. Refund a Succeeded Payment (`gateway.payment.refund`)
  // --------------------------------------------------------------------------
  server.post<{ Params: { paymentId: string } }>('/:paymentId/refund', {
    preHandler: [server.authenticate, requirePermission('payments', 'payout')],
    schema: {
      tags: ['Payments'],
      summary: 'Refund part or all of a succeeded SonicPesa payment'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { paymentId } = request.params;

    const parse = RefundSchema.safeParse(request.body || {});
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const payment = await prisma.paymentTransaction.findFirst({
      where: {
        businessId,
        OR: [{ id: paymentId }, { transactionReference: paymentId }]
      }
    });

    if (!payment) {
      return reply.status(404).send({ error: 'TRANSACTION_NOT_FOUND', message: 'Payment not found.' });
    }
    if (payment.status !== TransactionStatus.COMPLETED) {
      return reply.status(400).send({ error: 'NOT_REFUNDABLE', message: 'Only completed payments can be refunded.' });
    }

    const origAmount = Number(payment.amountTZS || 0);
    const refundAmount = parse.data.amount ?? origAmount;
    if (refundAmount > origAmount) {
      return reply.status(400).send({ error: 'INVALID_REFUND_AMOUNT', message: 'Refund amount exceeds original payment.' });
    }

    try {
      const { client } = await createTenantSonicPesaClient(businessId);
      const refundRef = sanitizeSonicPesaReference(`RF-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
      const res = await client.refund({
        reference: refundRef,
        payment: payment.transactionReference,
        amount: parse.data.amount,
        description: parse.data.description || `Refund for ${payment.transactionReference}`,
        idempotencyKey: refundRef
      });

      if (refundAmount >= origAmount && res.status === 'succeeded') {
        await transitionPaymentTransaction(prisma, payment.id, TransactionStatus.REFUNDED, {
          providerMetadata: res as any
        });
      }

      await auditLog({
        businessId,
        actorId: caller?.sub,
        actorRole: caller?.role,
        action: AuditAction.UPDATE,
        resource: 'PaymentTransaction',
        resourceId: payment.id,
        metadata: { provider: 'SONICPESA', action: 'REFUND', refundRef, amount: refundAmount, status: res.status }
      });

      return reply.send({ status: 'REFUND_INITIATED', refundReference: refundRef, gateway: res });
    } catch (err: any) {
      return reply.status(err.statusCode || 502).send({
        error: err.code || 'REFUND_FAILED',
        message: err.message || 'SonicPesa refund failed.'
      });
    }
  });

  // --------------------------------------------------------------------------
  // 5. Public Payment Status Check (Customer Portal)
  // --------------------------------------------------------------------------
  server.get('/status/:reference', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: {
      tags: ['Payments'],
      summary: 'Get transaction status by payment reference'
    }
  }, async (request: any, reply: FastifyReply) => {
    const { reference } = request.params || {};
    const queryPhone = request.query?.phone || request.headers?.['x-customer-phone'];

    let authBusinessId: string | null = null;
    let authCustomerId: string | null = null;

    if (request.headers.authorization) {
      try {
        const payload: any = await request.jwtVerify();
        authBusinessId = payload.businessId || null;
        authCustomerId = payload.customerId || null;
      } catch (_) {}
    }

    const payment = await prisma.paymentTransaction.findFirst({
      where: {
        OR: [
          { transactionReference: reference },
          { id: reference },
          { providerReference: reference },
          { idempotencyKey: reference }
        ]
      },
      include: { customer: true }
    });

    if (!payment) {
      return reply.status(404).send({ error: 'TRANSACTION_NOT_FOUND', message: 'Transaction reference not found' });
    }

    const isStaff = Boolean(authBusinessId && authBusinessId === payment.businessId);
    const isCustomerOwner = Boolean(authCustomerId && authCustomerId === payment.customerId);
    const isPhoneVerified = Boolean(queryPhone && payment.customer?.phone && phoneNumbersMatch(queryPhone, payment.customer.phone));

    if (!isStaff && !isCustomerOwner && !isPhoneVerified) {
      return reply.status(403).send({
        error: 'ACCESS_DENIED',
        message: 'Customer verification or authorization required to access transaction details'
      });
    }

    return reply.send({
      payment: {
        id: payment.id,
        transactionReference: payment.transactionReference,
        status: payment.status,
        amountTZS: Number(payment.amountTZS || 0),
        currency: payment.currency,
        paymentProvider: payment.paymentProvider,
        paymentMethod: payment.paymentMethod,
        createdAt: payment.createdAt,
        failReason: payment.failReason
      }
    });
  });

  // --------------------------------------------------------------------------
  // 6. Payment History for Agreement (Customer Portal)
  // --------------------------------------------------------------------------
  server.get('/history/:agreementId', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    schema: {
      tags: ['Payments'],
      summary: 'Get payment history for agreement'
    }
  }, async (request: any, reply: FastifyReply) => {
    const { agreementId } = request.params || {};
    const queryPhone = request.query?.phone || request.headers?.['x-customer-phone'];

    let authBusinessId: string | null = null;
    let authCustomerId: string | null = null;

    if (request.headers.authorization) {
      try {
        const payload: any = await request.jwtVerify();
        authBusinessId = payload.businessId || null;
        authCustomerId = payload.customerId || null;
      } catch (_) {}
    }

    const agreement =
      (await prisma.financingAgreement.findUnique({ where: { id: agreementId }, include: { customer: true } })) ||
      (await prisma.rentalAgreement.findUnique({ where: { id: agreementId }, include: { customer: true } }));

    if (!agreement) {
      return reply.status(404).send({ error: 'AGREEMENT_NOT_FOUND', message: 'Agreement not found' });
    }

    const isStaff = Boolean(authBusinessId && authBusinessId === agreement.businessId);
    const isCustomerOwner = Boolean(authCustomerId && authCustomerId === agreement.customerId);
    const isPhoneVerified = Boolean(queryPhone && agreement.customer?.phone && phoneNumbersMatch(queryPhone, agreement.customer.phone));

    if (!isStaff && !isCustomerOwner && !isPhoneVerified) {
      return reply.status(403).send({
        error: 'ACCESS_DENIED',
        message: 'Customer verification or authorization required to access payment history'
      });
    }

    const payments = await prisma.paymentTransaction.findMany({
      where: {
        OR: [{ financingAgreementId: agreementId }, { rentalAgreementId: agreementId }]
      },
      select: {
        id: true,
        transactionReference: true,
        status: true,
        amountTZS: true,
        currency: true,
        paymentProvider: true,
        paymentMethod: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return reply.send({ payments });
  });

  // --------------------------------------------------------------------------
  // 7. SonicPesa Payouts List & Create (`gateway.payment.pay_out` — no PIN!)
  // --------------------------------------------------------------------------
  server.get('/payouts', {
    preHandler: [server.authenticate, requirePermission('payments', 'payout')],
    schema: {
      tags: ['Payments'],
      summary: 'List outgoing SonicPesa payouts for current tenant'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const rows = await prisma.payoutRecord.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    return reply.send({
      payouts: rows.map((p) => ({
        ...p,
        amountTZS: Number(p.amountTZS || 0)
      }))
    });
  });

  server.post('/payouts/create', {
    preHandler: [server.authenticate, requirePermission('payments', 'payout')],
    schema: {
      tags: ['Payments'],
      summary: 'Send money from tenant SonicPesa balance via gateway.payment.pay_out'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;

    const parse = PayoutRequestSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const { amount, recipientPhone, recipientName, remarks } = parse.data;

    let sonicClient;
    try {
      const resolved = await createTenantSonicPesaClient(businessId);
      sonicClient = resolved.client;
    } catch (err: any) {
      return reply.status(err.statusCode || 400).send({
        error: err.code || 'SONICPESA_NOT_CONFIGURED',
        message: err.message
      });
    }

    const reference = sanitizeSonicPesaReference(`PO-${Date.now()}-${Math.floor(Math.random() * 10000)}`);

    const payoutRecord = await prisma.payoutRecord.create({
      data: {
        businessId,
        provider: 'SONICPESA',
        amountTZS: amount,
        recipientPhone,
        recipientName,
        approvedBy: caller?.sub || null,
        status: 'PENDING',
        idempotencyKey: reference,
        notes: remarks || null
      }
    });

    try {
      const payoutRes = await sonicClient.payOut({
        reference,
        amount,
        phone: recipientPhone,
        name: recipientName,
        description: remarks || `ido payout`,
        idempotencyKey: reference
      });

      const nextStatus =
        payoutRes.status === 'succeeded'
          ? 'COMPLETED'
          : payoutRes.status === 'failed' || payoutRes.status === 'expired'
          ? 'FAILED'
          : 'PENDING';

      await prisma.payoutRecord.update({
        where: { id: payoutRecord.id },
        data: {
          status: nextStatus,
          providerReference: payoutRes.id || reference,
          ...(payoutRes.detail ? { notes: payoutRes.detail } : {})
        }
      });

      await auditLog({
        businessId,
        actorId: caller?.sub,
        actorRole: caller?.role,
        action: AuditAction.CREATE,
        resource: 'PayoutRecord',
        resourceId: payoutRecord.id,
        metadata: { provider: 'SONICPESA', amount, recipientPhone, reference, status: payoutRes.status }
      });

      return reply.send({
        status: 'SUCCESS',
        payoutId: payoutRecord.id,
        reference,
        gateway: payoutRes
      });
    } catch (err: any) {
      await prisma.payoutRecord.update({
        where: { id: payoutRecord.id },
        data: { status: 'FAILED', notes: err.message }
      });

      return reply.status(err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502).send({
        error: err.code || 'PAYOUT_DISPATCH_FAILED',
        message: err.message || 'Failed to dispatch SonicPesa payout.'
      });
    }
  });

  // --------------------------------------------------------------------------
  // 8. SonicPesa Show / Check Helpers (Protected)
  // --------------------------------------------------------------------------
  server.post('/sonicpesa/order-status', {
    preHandler: [server.authenticate, requirePermission('payments', 'read')],
    schema: { tags: ['Payments'], summary: 'Show SonicPesa transaction by reference' }
  }, async (request: any, reply: FastifyReply) => {
    const businessId = request.businessId;
    const reference = request.body?.reference || request.body?.order_id;
    if (!reference) return reply.status(400).send({ error: 'reference is required' });

    try {
      const { client } = await createTenantSonicPesaClient(businessId);
      const txn = await client.show(reference);
      return reply.send({ data: txn });
    } catch (err: any) {
      return reply.status(err.statusCode || 502).send({ error: 'SONICPESA_SHOW_FAILED', message: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 9. Per-Tenant SonicPesa Credentials Management (SonicPesa Only)
  // --------------------------------------------------------------------------
  server.get('/providers', {
    preHandler: [server.authenticate, requirePermission('payments', 'configure')],
    schema: {
      tags: ['Payments'],
      summary: 'Get current tenant SonicPesa configuration and dedicated webhook URL'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const config = await getTenantSonicPesaConfig(businessId);
    const webhookUrl = `${env.API_BASE_URL.replace(/\/+$/, '')}/webhooks/sonicpesa/${businessId}`;

    const providers = [
      {
        provider: 'SONICPESA',
        name: 'SonicPesa Gateway',
        isEnabled: config.isEnabled,
        isTestMode: false,
        configured: config.configured,
        maskedApiKey: maskSecret(config.apiKey),
        sonicpesaBusinessId: config.sonicpesaBusinessId || '',
        hasWebhookSecret: Boolean(config.webhookSecret),
        maskedWebhookSecret: maskSecret(config.webhookSecret),
        baseUrl: config.baseUrl,
        language: config.language,
        enabledMethods: config.enabledMethods,
        webhookUrl,
        lastTestedAt: config.lastTestedAt,
        lastTestStatus: config.lastTestStatus || (config.configured ? 'READY' : 'NOT_CONFIGURED')
      }
    ];

    return reply.send({ providers });
  });

  server.post<{ Params: { provider: string } }>('/providers/:provider/configure', {
    preHandler: [server.authenticate, requirePermission('payments', 'configure')],
    schema: {
      tags: ['Payments'],
      summary: 'Save per-tenant SonicPesa API Key, Business ID, Webhook Signing Secret, and Base URL'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const provider = String(request.params?.provider || '').toUpperCase();

    if (provider !== 'SONICPESA') {
      return reply.status(400).send({ error: 'INVALID_PROVIDER', message: 'Only SONICPESA is supported.' });
    }

    const parse = ProviderConfigSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const data = parse.data;
    const existing = await prisma.paymentProviderConfig.findUnique({
      where: { businessId_provider: { businessId, provider: 'SONICPESA' } }
    });
    const prevMeta = (existing?.metadata as Record<string, any>) || {};
    const nextMeta = {
      ...prevMeta,
      ...(data.sonicpesaBusinessId ? { sonicpesaBusinessId: data.sonicpesaBusinessId } : {}),
      baseUrl: data.baseUrl ? data.baseUrl.replace(/\/+$/, '') : (prevMeta.baseUrl || SONICPESA_DEFAULT_BASE_URL),
      language: data.language || prevMeta.language || 'en'
    };

    const updated = await prisma.paymentProviderConfig.upsert({
      where: { businessId_provider: { businessId, provider: 'SONICPESA' } },
      create: {
        businessId,
        provider: 'SONICPESA',
        isEnabled: data.isEnabled,
        isTestMode: false,
        apiKey: data.apiKey || null,
        apiSecret: data.sonicpesaBusinessId || null,
        webhookSecret: data.webhookSecret || null,
        metadata: nextMeta
      },
      update: {
        isEnabled: data.isEnabled,
        isTestMode: false,
        ...(data.apiKey ? { apiKey: data.apiKey } : {}),
        ...(data.sonicpesaBusinessId ? { apiSecret: data.sonicpesaBusinessId } : {}),
        ...(data.webhookSecret ? { webhookSecret: data.webhookSecret } : {}),
        metadata: nextMeta
      }
    });

    await auditLog({
      businessId,
      actorId: caller?.sub,
      actorRole: caller?.role,
      action: AuditAction.UPDATE,
      resource: 'PaymentProviderConfig',
      resourceId: updated.id,
      metadata: {
        provider: 'SONICPESA',
        isEnabled: updated.isEnabled,
        baseUrl: nextMeta.baseUrl,
        apiKeyUpdated: Boolean(data.apiKey),
        businessIdUpdated: Boolean(data.sonicpesaBusinessId),
        webhookSecretUpdated: Boolean(data.webhookSecret)
      }
    });

    return reply.send({
      message: 'SonicPesa credentials saved.',
      provider: updated.provider,
      isEnabled: updated.isEnabled
    });
  });

  server.post<{ Params: { provider: string } }>('/providers/:provider/test', {
    preHandler: [server.authenticate, requirePermission('payments', 'configure')],
    schema: {
      tags: ['Payments'],
      summary: 'Test tenant SonicPesa API Key and Business ID via gateway.payment.methods'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const provider = String(request.params?.provider || '').toUpperCase();

    if (provider !== 'SONICPESA') {
      return reply.status(400).send({ error: 'INVALID_PROVIDER', message: 'Only SONICPESA is supported.' });
    }

    const existing = await prisma.paymentProviderConfig.findUnique({
      where: { businessId_provider: { businessId, provider: 'SONICPESA' } }
    });
    const prevMeta = (existing?.metadata as Record<string, any>) || {};

    let result: { connected: boolean; methods: string[]; message: string };
    try {
      const { client } = await createTenantSonicPesaClient(businessId);
      result = await client.testConnection();
    } catch (err: any) {
      result = {
        connected: false,
        methods: [],
        message: err.message || 'SonicPesa connection failed.'
      };
    }

    await prisma.paymentProviderConfig.upsert({
      where: { businessId_provider: { businessId, provider: 'SONICPESA' } },
      create: {
        businessId,
        provider: 'SONICPESA',
        lastTestedAt: new Date(),
        lastTestStatus: result.connected ? 'ONLINE' : 'ERROR',
        metadata: { ...prevMeta, enabledMethods: result.methods }
      },
      update: {
        lastTestedAt: new Date(),
        lastTestStatus: result.connected ? 'ONLINE' : 'ERROR',
        metadata: { ...prevMeta, enabledMethods: result.methods }
      }
    });

    return reply.send(result);
  });
}
