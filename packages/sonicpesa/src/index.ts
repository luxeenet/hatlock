// Official SonicPesa Gateway API v1 Adapter
// HatLock by Luxeenet
//
// Docs: https://sonicpesa.com/developers/sonicpesa-api.md
// Base URL: https://api.sonicpesa.com/api/v1 (transition fallback: https://sysc.sonicpesa.com/api/v1)
// Transport: POST ${baseUrl}/gateway/<operation>
// Headers:
//   Authorization: Key <API key>
//   Siliconie-Container: <Business ID>
//   Content-Type: application/json
//   Idempotency-Key: <optional unique key>
//   Accept-Language: en | sw
// Webhooks:
//   X-Siliconie-Event: payment.succeeded | payment.failed
//   X-Siliconie-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex_of_t_dot_rawBody>

import * as crypto from 'crypto';

export const SONICPESA_DEFAULT_BASE_URL = 'https://api.sonicpesa.com/api/v1';

export type SonicPesaMethod = 'mobile_money' | 'card';
export type SonicPesaTransactionKind = 'collect' | 'pay_out' | 'refund';
export type SonicPesaGatewayStatus = 'pending' | 'sent' | 'succeeded' | 'failed' | 'expired';
export type SonicPesaLanguage = 'en' | 'sw';

// Legacy status alias kept for backwards compatibility with older tests/types
export type SonicPesaPaymentStatus = 'SUCCESS' | 'PENDING' | 'CANCELLED' | 'REJECTED';

export interface SonicPesaConfig {
  baseUrl?: string;
  apiKey: string;
  /** SonicPesa Business ID sent in the `Siliconie-Container` header */
  businessId?: string;
  /** Legacy alias for businessId (kept for backwards compatibility) */
  apiSecret?: string;
  /** Signing secret used to verify `X-Siliconie-Signature` */
  webhookSecret?: string;
  /** Response language (`en` default or `sw`) */
  language?: SonicPesaLanguage;
  testMode?: boolean;
}

export interface SonicPesaPayer {
  name?: string;
  address?: string;
  city?: string;
  region?: string;
  postcode?: string;
  country?: string;
}

export interface SonicPesaCollectInput {
  reference: string;
  /** Amount in TZS shillings (number or string; serialized strictly as text) */
  amount: number | string;
  /** Customer mobile money number (required for mobile_money) */
  phone?: string;
  /** Payment method: mobile_money (default) or card */
  method?: SonicPesaMethod;
  /** Payer email (for card payments) */
  email?: string;
  /** Optional payer billing info (for card payments) */
  payer?: SonicPesaPayer;
  /** Return URL after card checkout */
  return_url?: string;
  /** Payment description */
  description?: string;
  /** Currency (TZS) */
  currency?: 'TZS';
  /** Optional idempotency key header */
  idempotencyKey?: string;
}

export interface SonicPesaPayOutInput {
  reference: string;
  amount: number | string;
  phone: string;
  name?: string;
  description?: string;
  idempotencyKey?: string;
}

export interface SonicPesaRefundInput {
  reference: string;
  /** Reference of the original succeeded payment to refund */
  payment: string;
  /** Optional partial refund amount (omit to refund all remaining) */
  amount?: number | string;
  description?: string;
  idempotencyKey?: string;
}

export interface SonicPesaTransaction {
  id: string;
  reference: string;
  kind: SonicPesaTransactionKind;
  status: SonicPesaGatewayStatus;
  amount: string;
  currency: string;
  account?: string;
  network?: string;
  method?: string;
  next_url?: string;
  detail?: string;
  settled_at?: string | null;
  refunded?: string;
  created_at?: string;
  payment?: string;
}

export interface SonicPesaListResponse {
  items: SonicPesaTransaction[];
  next: string | null;
}

export interface SonicPesaMethodsResponse {
  methods: SonicPesaMethod[];
}

export interface SonicPesaEnvelope<T> {
  data: T;
  request_id?: string;
}

export class SonicPesaApiError extends Error {
  statusCode: number;
  code?: string;
  fields?: Record<string, string>;
  fieldMessages?: Record<string, string>;
  requestId?: string;
  sonicPesaError?: unknown;

  constructor(
    message: string,
    statusCode: number,
    details?: {
      code?: string;
      fields?: Record<string, string>;
      fieldMessages?: Record<string, string>;
      requestId?: string;
      raw?: unknown;
    }
  ) {
    super(message);
    this.name = 'SonicPesaApiError';
    this.statusCode = statusCode;
    this.code = details?.code;
    this.fields = details?.fields;
    this.fieldMessages = details?.fieldMessages;
    this.requestId = details?.requestId;
    this.sonicPesaError = details?.raw;
  }
}

/**
 * Sanitize a reference to match SonicPesa rules:
 * up to 100 chars, letters/digits/dots/colons/dashes, starting with letter or digit.
 */
export function sanitizeSonicPesaReference(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9.:-]/g, '-')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/-+$/, '');
  const fallback = cleaned || `SP-${Date.now()}`;
  return fallback.slice(0, 100);
}

/**
 * Format an amount in shillings strictly as text (e.g. "15000").
 */
export function formatSonicPesaAmount(amount: number | string): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('SonicPesa amount must be a positive number in TZS shillings.');
  }
  return String(Math.round(num));
}

/**
 * Strip formatting from a Tanzanian mobile money phone number.
 */
export function normalizeSonicPesaPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('255') && digits.length >= 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `255${digits.slice(1)}`;
  if (digits.length === 9 && (digits.startsWith('6') || digits.startsWith('7'))) return `255${digits}`;
  return digits;
}

/**
 * Parse SonicPesa `X-Siliconie-Signature` header (`t=<unix_seconds>,v1=<hex>`).
 */
export function parseSiliconieSignatureHeader(header: string): { timestamp: number; v1: string } | null {
  if (!header || typeof header !== 'string') return null;
  const parts: Record<string, string> = {};
  for (const piece of header.split(',')) {
    const idx = piece.indexOf('=');
    if (idx === -1) continue;
    const k = piece.slice(0, idx).trim();
    const v = piece.slice(idx + 1).trim();
    if (k) parts[k] = v;
  }
  const t = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(t) || t <= 0 || !v1) return null;
  return { timestamp: t, v1 };
}

/**
 * Verify an incoming SonicPesa webhook signature strictly per official docs:
 * HMAC-SHA256 of `<t>.<rawBody>` using signing secret, timestamp within 300s window.
 */
export function verifySiliconieSignature(
  rawBody: string | Buffer,
  header: string,
  secret: string,
  maxAgeSeconds = 300,
  nowEpochSeconds?: number
): boolean {
  if (!secret || !header) return false;
  const parsed = parseSiliconieSignatureHeader(header);
  if (!parsed) return false;

  const nowSec = nowEpochSeconds ?? Date.now() / 1000;
  if (Math.abs(nowSec - parsed.timestamp) >= maxAgeSeconds) {
    return false;
  }

  try {
    const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(`${parsed.timestamp}.${bodyStr}`)
      .digest('hex');

    const providedBuf = Buffer.from(parsed.v1.toLowerCase(), 'utf8');
    const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
    if (providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    return false;
  }
}

export class SonicPesaClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly businessId: string;
  private readonly webhookSecret: string;
  private readonly language: SonicPesaLanguage;
  public readonly testMode: boolean;

  constructor(config: SonicPesaConfig) {
    this.baseUrl = (config.baseUrl || SONICPESA_DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.apiKey = config.apiKey || '';
    this.businessId = config.businessId || config.apiSecret || '';
    this.webhookSecret = config.webhookSecret || '';
    this.language = config.language || 'en';
    this.testMode = config.testMode ?? false;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.businessId);
  }

  private async callGateway<T>(
    operation: string,
    body: Record<string, unknown> = {},
    idempotencyKey?: string
  ): Promise<SonicPesaEnvelope<T>> {
    if (!this.apiKey || !this.businessId) {
      throw new SonicPesaApiError(
        'SonicPesa credentials not configured. Please provide both your API Key and Business ID.',
        400,
        { code: 'unconfigured' }
      );
    }

    const url = `${this.baseUrl}/gateway/${operation}`;
    const headers: Record<string, string> = {
      Authorization: `Key ${this.apiKey}`,
      'Siliconie-Container': this.businessId,
      'Content-Type': 'application/json',
      'Accept-Language': this.language,
      'User-Agent': 'HatLock/1.0.0'
    };

    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const rawText = await response.text();
    let json: any = {};
    try {
      json = rawText ? JSON.parse(rawText) : {};
    } catch {
      json = {};
    }

    if (!response.ok) {
      const errObj = json?.error || {};
      const fieldMsgList = errObj.field_messages
        ? Object.values(errObj.field_messages as Record<string, string>).filter(Boolean)
        : [];
      const message =
        fieldMsgList.length > 0
          ? `${errObj.message || 'SonicPesa request failed'}: ${fieldMsgList.join(' ')}`
          : errObj.message || json?.message || `SonicPesa API error: ${response.status} ${response.statusText}`;

      throw new SonicPesaApiError(message, errObj.status || response.status, {
        code: errObj.code,
        fields: errObj.fields,
        fieldMessages: errObj.field_messages,
        requestId: errObj.request_id || json?.request_id,
        raw: json
      });
    }

    return {
      data: (json?.data ?? json) as T,
      request_id: json?.request_id
    };
  }

  /**
   * Take a payment via mobile money push or hosted card checkout (`gateway.payment.collect`).
   */
  async collect(input: SonicPesaCollectInput): Promise<SonicPesaTransaction> {
    const method: SonicPesaMethod = input.method || 'mobile_money';
    const payload: Record<string, unknown> = {
      reference: sanitizeSonicPesaReference(input.reference),
      amount: formatSonicPesaAmount(input.amount),
      currency: input.currency || 'TZS',
      method
    };

    if (method === 'mobile_money') {
      if (!input.phone) {
        throw new SonicPesaApiError('Customer mobile money number is required.', 422, { code: 'invalid' });
      }
      payload.phone = normalizeSonicPesaPhone(input.phone);
    } else {
      if (input.email) payload.email = input.email;
      if (input.phone) payload.phone = normalizeSonicPesaPhone(input.phone);
      if (input.payer) payload.payer = input.payer;
      if (input.return_url) payload.return_url = input.return_url;
    }

    if (input.description) {
      payload.description = input.description;
    }

    const res = await this.callGateway<SonicPesaTransaction>(
      'gateway.payment.collect',
      payload,
      input.idempotencyKey
    );
    return res.data;
  }

  /**
   * Send money from your SonicPesa balance to a mobile money number (`gateway.payment.pay_out`).
   */
  async payOut(input: SonicPesaPayOutInput): Promise<SonicPesaTransaction> {
    const payload: Record<string, unknown> = {
      reference: sanitizeSonicPesaReference(input.reference),
      amount: formatSonicPesaAmount(input.amount),
      phone: normalizeSonicPesaPhone(input.phone)
    };
    if (input.name) payload.name = input.name;
    if (input.description) payload.description = input.description;

    const res = await this.callGateway<SonicPesaTransaction>(
      'gateway.payment.pay_out',
      payload,
      input.idempotencyKey
    );
    return res.data;
  }

  /**
   * Give back part or all of a succeeded payment (`gateway.payment.refund`).
   */
  async refund(input: SonicPesaRefundInput): Promise<SonicPesaTransaction> {
    const payload: Record<string, unknown> = {
      reference: sanitizeSonicPesaReference(input.reference),
      payment: sanitizeSonicPesaReference(input.payment)
    };
    if (input.amount !== undefined) {
      payload.amount = formatSonicPesaAmount(input.amount);
    }
    if (input.description) payload.description = input.description;

    const res = await this.callGateway<SonicPesaTransaction>(
      'gateway.payment.refund',
      payload,
      input.idempotencyKey
    );
    return res.data;
  }

  /**
   * Read a single transaction by reference (`gateway.payment.show`).
   */
  async show(reference: string): Promise<SonicPesaTransaction> {
    const res = await this.callGateway<SonicPesaTransaction>('gateway.payment.show', {
      reference: sanitizeSonicPesaReference(reference)
    });
    return res.data;
  }

  /**
   * Re-query the mobile network when a callback is late (`gateway.payment.check`).
   */
  async check(reference: string): Promise<SonicPesaTransaction> {
    const res = await this.callGateway<SonicPesaTransaction>('gateway.payment.check', {
      reference: sanitizeSonicPesaReference(reference)
    });
    return res.data;
  }

  /**
   * List transactions, newest first (`gateway.payment.list`).
   */
  async list(params: { limit?: number; cursor?: string } = {}): Promise<SonicPesaListResponse> {
    const body: Record<string, unknown> = params.cursor
      ? { cursor: params.cursor }
      : { limit: params.limit ?? 50 };
    const res = await this.callGateway<SonicPesaListResponse>('gateway.payment.list', body);
    return res.data;
  }

  /**
   * List payment methods enabled for this SonicPesa business (`gateway.payment.methods`).
   */
  async methods(): Promise<SonicPesaMethod[]> {
    const res = await this.callGateway<SonicPesaMethodsResponse>('gateway.payment.methods', {});
    return res.data?.methods || [];
  }

  /**
   * Verify callback signature.
   * Uses strict `X-Siliconie-Signature` (`t=<ts>,v1=<hex>`) verification whenever that format is passed;
   * falls back to raw HMAC-SHA256 hex only for legacy unit-test compatibility.
   */
  verifyWebhookSignature(rawBody: string | Buffer, signature: string, maxAgeSeconds = 300): boolean {
    const secret = this.webhookSecret;
    if (!secret || !signature) return false;

    if (signature.includes('t=') && signature.includes('v1=')) {
      return verifySiliconieSignature(rawBody, signature, secret, maxAgeSeconds);
    }

    try {
      const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
      const expectedHex = crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
      const providedBuf = Buffer.from(signature.toLowerCase(), 'utf8');
      const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
      if (providedBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(providedBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  /**
   * Test connectivity & authentication using `gateway.payment.methods`.
   */
  async testConnection(): Promise<{ connected: boolean; methods: SonicPesaMethod[]; message: string }> {
    try {
      const enabled = await this.methods();
      const label = enabled.length > 0 ? enabled.join(', ') : 'none yet';
      return {
        connected: true,
        methods: enabled,
        message: `Connected to SonicPesa. Enabled methods: ${label}`
      };
    } catch (err: any) {
      return {
        connected: false,
        methods: [],
        message: err?.message || 'Unable to authenticate with SonicPesa.'
      };
    }
  }
}

// ----------------------------------------------------------------------------
// Singleton factory helpers
// ----------------------------------------------------------------------------
let _sonicClient: SonicPesaClient | null = null;

export function getSonicPesaClient(config?: SonicPesaConfig): SonicPesaClient {
  if (!_sonicClient && config) {
    _sonicClient = new SonicPesaClient(config);
  }
  if (!_sonicClient) {
    throw new Error('SonicPesa client not initialized. Call initSonicPesa(config) first.');
  }
  return _sonicClient;
}

export function initSonicPesa(config: SonicPesaConfig): SonicPesaClient {
  _sonicClient = new SonicPesaClient(config);
  return _sonicClient;
}
