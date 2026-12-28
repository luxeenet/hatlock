// Official SonicPesa Signed Webhook Handler (Multi-Tenant)
// Supports both per-tenant URL (`POST /webhooks/sonicpesa/:businessId`) and fallback (`POST /webhooks/sonicpesa`)
// Verifies `X-Siliconie-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex_of_t_dot_rawBody>` with 5-minute window
// Deduplicates callbacks using Redis key `sonicpesa:cb:<callback_id>`

import { FastifyInstance } from 'fastify';
import { verifySiliconieSignature } from '@hatlock/sonicpesa';
import { AuditAction, TransactionStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import { auditLog } from '../services/audit.js';
import { getTenantSonicPesaConfig, settleSonicPesaTransaction } from '../services/sonicpesa-tenant.js';
import { transitionPaymentTransaction } from '../services/payment-state-machine.js';

export async function sonicpesaWebhookRoutes(server: FastifyInstance) {
  server.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (_req, body, done) => done(null, body)
  );

  const handleWebhook = async (request: any, reply: any) => {
    const rawBuffer = request.body as Buffer;
    const rawBody = Buffer.isBuffer(rawBuffer) ? rawBuffer.toString('utf8') : String(request.body || '');
    const routeBusinessId: string | undefined = request.params?.businessId;

    const eventHeader = String(request.headers['x-siliconie-event'] || '');
    const signatureHeader = String(
      request.headers['x-siliconie-signature'] ||
      request.headers['x-sonicpesa-signature'] ||
      ''
    );

    if (!signatureHeader) {
      logger.warn({ routeBusinessId }, 'SonicPesa webhook: Missing X-Siliconie-Signature header');
      return reply.status(401).send({ error: 'MISSING_SIGNATURE' });
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return reply.status(400).send({ error: 'INVALID_JSON' });
    }

    const callbackId: string | undefined = payload?.id;
    const eventName: string = eventHeader || payload?.event || '';
    const txData = payload?.transaction || {};
    const reference: string | undefined = txData?.reference || payload?.reference || payload?.order_id;
    const kind: string = String(txData?.kind || 'collect').toLowerCase();

    if (!reference) {
      return reply.status(400).send({ error: 'MISSING_REFERENCE' });
    }

    // Resolve tenant businessId for webhook secret lookup
    let targetBusinessId = routeBusinessId || null;
    let matchedPayment = null;
    let matchedPayout = null;

    if (kind === 'pay_out') {
      matchedPayout = await prisma.payoutRecord.findFirst({
        where: {
          ...(targetBusinessId ? { businessId: targetBusinessId } : {}),
          OR: [
            { idempotencyKey: reference },
            ...(txData?.id ? [{ providerReference: txData.id }] : [])
          ]
        }
      });
      if (!targetBusinessId && matchedPayout) {
        targetBusinessId = matchedPayout.businessId;
      }
    } else {
      matchedPayment = await prisma.paymentTransaction.findFirst({
        where: {
          ...(targetBusinessId ? { businessId: targetBusinessId } : {}),
          OR: [
            { transactionReference: reference },
            { idempotencyKey: reference },
            { providerReference: txData?.id || reference },
            ...(txData?.payment ? [{ providerReference: txData.payment }] : [])
          ]
        }
      });
      if (!targetBusinessId && matchedPayment) {
        targetBusinessId = matchedPayment.businessId;
      }
    }

    if (!targetBusinessId) {
      logger.warn({ reference, kind }, 'SonicPesa webhook: Could not resolve tenant for callback');
      return reply.status(200).send({ received: true, ignored: true });
    }

    // Load tenant's own webhook signing secret
    const config = await getTenantSonicPesaConfig(targetBusinessId);
    if (!config.webhookSecret) {
      logger.warn({ businessId: targetBusinessId }, 'SonicPesa webhook: Tenant webhook secret not configured');
      return reply.status(401).send({ error: 'WEBHOOK_SECRET_NOT_CONFIGURED' });
    }

    const isGenuine = verifySiliconieSignature(rawBody, signatureHeader, config.webhookSecret, 300);
    if (!isGenuine) {
      logger.warn({ businessId: targetBusinessId, reference }, 'SonicPesa webhook: Invalid or expired signature');
      return reply.status(401).send({ error: 'INVALID_SIGNATURE' });
    }

    // Deduplicate identical callback IDs using Redis (7-day TTL)
    if (callbackId) {
      try {
        const dedupKey = `sonicpesa:cb:${callbackId}`;
        const setOk = await redis.set(dedupKey, '1', 'EX', 604800, 'NX');
        if (!setOk) {
          logger.info({ callbackId, reference }, 'SonicPesa webhook: Duplicate callback skipped');
          return reply.status(200).send({ received: true, duplicate: true });
        }
      } catch (err: any) {
        logger.warn({ err: err?.message }, 'SonicPesa webhook: Redis dedup unavailable, relying on DB idempotency');
      }
    }

    logger.info({ businessId: targetBusinessId, eventName, kind, reference, status: txData?.status }, 'SonicPesa callback verified');

    // Handle Payout callback
    if (kind === 'pay_out') {
      if (matchedPayout) {
        const payoutStatus = String(txData?.status || '').toLowerCase();
        const mapped =
          payoutStatus === 'succeeded' || eventName === 'payment.succeeded'
            ? 'COMPLETED'
            : payoutStatus === 'failed' || payoutStatus === 'expired' || eventName === 'payment.failed'
            ? 'FAILED'
            : matchedPayout.status;

        await prisma.payoutRecord.update({
          where: { id: matchedPayout.id },
          data: {
            status: mapped,
            ...(txData?.id ? { providerReference: txData.id } : {}),
            ...(txData?.detail ? { notes: txData.detail } : {})
          }
        });

        await auditLog({
          businessId: matchedPayout.businessId,
          action: AuditAction.UPDATE,
          resource: 'PayoutRecord',
          resourceId: matchedPayout.id,
          metadata: { provider: 'SONICPESA', eventName, reference, status: mapped }
        });
      }
      return reply.status(200).send({ received: true, kind: 'pay_out' });
    }

    // Handle Refund callback
    if (kind === 'refund') {
      if (matchedPayment && String(txData?.status || '').toLowerCase() === 'succeeded') {
        const origAmount = Number(matchedPayment.amountTZS || 0);
        const refundAmount = Number(txData?.amount ?? origAmount);
        if (refundAmount >= origAmount && matchedPayment.status === TransactionStatus.COMPLETED) {
          await transitionPaymentTransaction(prisma, matchedPayment.id, TransactionStatus.REFUNDED, {
            providerMetadata: txData
          });
        }
        await auditLog({
          businessId: matchedPayment.businessId,
          action: AuditAction.UPDATE,
          resource: 'PaymentTransaction',
          resourceId: matchedPayment.id,
          metadata: { provider: 'SONICPESA', event: 'refund.succeeded', refundAmount, reference }
        });
      }
      return reply.status(200).send({ received: true, kind: 'refund' });
    }

    // Handle Collection callback (`collect`)
    if (!matchedPayment) {
      logger.warn({ businessId: targetBusinessId, reference }, 'SonicPesa webhook: Transaction not found');
      return reply.status(200).send({ received: true, warning: 'Transaction not found' });
    }

    const result = await settleSonicPesaTransaction(
      matchedPayment.id,
      {
        id: txData?.id,
        reference,
        kind: 'collect',
        status:
          txData?.status ||
          (eventName === 'payment.succeeded' ? 'succeeded' : eventName === 'payment.failed' ? 'failed' : ''),
        amount: txData?.amount,
        currency: txData?.currency,
        method: txData?.method,
        network: txData?.network,
        detail: txData?.detail
      },
      'SONICPESA_WEBHOOK'
    );

    return reply.status(200).send({ received: true, ...result });
  };

  server.post('/', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { hide: true }
  }, handleWebhook);

  server.post<{ Params: { businessId: string } }>('/:businessId', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: { hide: true }
  }, handleWebhook);
}
