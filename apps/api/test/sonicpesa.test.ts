import { describe, it, expect, vi, afterEach } from 'vitest';
import * as crypto from 'crypto';
import {
  SonicPesaClient,
  SONICPESA_DEFAULT_BASE_URL,
  sanitizeSonicPesaReference,
  formatSonicPesaAmount,
  normalizeSonicPesaPhone,
  verifySiliconieSignature,
  SonicPesaApiError
} from '@hatlock/sonicpesa';

describe('SonicPesa Gateway API v1 Integration', () => {
  const mockConfig = {
    baseUrl: SONICPESA_DEFAULT_BASE_URL,
    apiKey: 'sp_key_test_12345',
    businessId: 'biz_container_67890',
    webhookSecret: 'whsec_test_secret_abcde',
    language: 'en' as const
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockFetchOnce(status: number, jsonBody: unknown) {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(jsonBody), {
        status,
        headers: { 'Content-Type': 'application/json' }
      })
    );
    return spy;
  }

  it('initializes client and reports configured status when API key and Business ID exist', () => {
    const client = new SonicPesaClient(mockConfig);
    expect(client.isConfigured()).toBe(true);

    const incomplete = new SonicPesaClient({ apiKey: 'only-key' });
    expect(incomplete.isConfigured()).toBe(false);
  });

  it('formats reference, amount (as text string), and Tanzanian phone numbers', () => {
    expect(sanitizeSonicPesaReference('  #order 1001/a:b.c-d  ')).toBe('order-1001-a:b.c-d');
    expect(sanitizeSonicPesaReference('A'.repeat(150)).length).toBe(100);

    expect(formatSonicPesaAmount(15000)).toBe('15000');
    expect(formatSonicPesaAmount('25000.4')).toBe('25000');
    expect(() => formatSonicPesaAmount(0)).toThrow();
    expect(() => formatSonicPesaAmount(-10)).toThrow();

    expect(normalizeSonicPesaPhone('0754 000 111')).toBe('255754000111');
    expect(normalizeSonicPesaPhone('+255 754-000-111')).toBe('255754000111');
    expect(normalizeSonicPesaPhone('754000111')).toBe('255754000111');
  });

  it('sends exact SonicPesa headers and string amount on gateway.payment.collect', async () => {
    const fetchSpy = mockFetchOnce(200, {
      data: {
        id: '01a2b3',
        reference: 'order-1001',
        kind: 'collect',
        status: 'sent',
        amount: '15000.00',
        currency: 'TZS',
        account: '255754000111',
        method: 'mobile_money',
        next_url: '',
        detail: '',
        settled_at: null,
        refunded: '0.00'
      },
      request_id: 'req_1'
    });

    const client = new SonicPesaClient(mockConfig);
    const result = await client.collect({
      reference: 'order-1001',
      amount: 15000,
      phone: '0754000111',
      description: 'Order 1001',
      idempotencyKey: 'idem-1001'
    });

    expect(result.status).toBe('sent');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.sonicpesa.com/api/v1/gateway/gateway.payment.collect');
    expect(init?.method).toBe('POST');

    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Key ${mockConfig.apiKey}`);
    expect(headers['Siliconie-Container']).toBe(mockConfig.businessId);
    expect(headers['Idempotency-Key']).toBe('idem-1001');
    expect(headers['Accept-Language']).toBe('en');

    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({
      reference: 'order-1001',
      amount: '15000',
      currency: 'TZS',
      method: 'mobile_money',
      phone: '255754000111',
      description: 'Order 1001'
    });
    expect(typeof body.amount).toBe('string');
  });

  it('calls gateway.payment.pay_out without a PIN and serializes amount as string', async () => {
    const fetchSpy = mockFetchOnce(200, {
      data: {
        id: 'po_1',
        reference: 'payout-1',
        kind: 'pay_out',
        status: 'sent',
        amount: '50000.00',
        currency: 'TZS'
      }
    });

    const client = new SonicPesaClient(mockConfig);
    const res = await client.payOut({
      reference: 'payout-1',
      amount: 50000,
      phone: '0712345678',
      name: 'Juma Mushi',
      description: 'Agent commission'
    });

    expect(res.kind).toBe('pay_out');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.sonicpesa.com/api/v1/gateway/gateway.payment.pay_out');
    const body = JSON.parse(String(init?.body));
    expect(body.amount).toBe('50000');
    expect(body.phone).toBe('255712345678');
    expect(body.pin).toBeUndefined();
  });

  it('calls gateway.payment.refund, gateway.payment.check, and gateway.payment.methods', async () => {
    const client = new SonicPesaClient(mockConfig);

    mockFetchOnce(200, {
      data: { id: 'rf_1', reference: 'refund-1', kind: 'refund', status: 'succeeded', amount: '5000.00', currency: 'TZS' }
    });
    const refundRes = await client.refund({ reference: 'refund-1', payment: 'order-1001', amount: 5000, description: 'Partial' });
    expect(refundRes.status).toBe('succeeded');

    const checkSpy = mockFetchOnce(200, {
      data: { id: '01a2b3', reference: 'order-1001', kind: 'collect', status: 'succeeded', amount: '15000.00', currency: 'TZS' }
    });
    const checkRes = await client.check('order-1001');
    expect(checkRes.status).toBe('succeeded');
    expect(checkSpy.mock.calls[0][0]).toBe('https://api.sonicpesa.com/api/v1/gateway/gateway.payment.check');

    mockFetchOnce(200, { data: { methods: ['mobile_money', 'card'] } });
    const conn = await client.testConnection();
    expect(conn.connected).toBe(true);
    expect(conn.methods).toEqual(['mobile_money', 'card']);
  });

  it('parses structured SonicPesaApiError responses with field_messages', async () => {
    mockFetchOnce(422, {
      error: {
        code: 'invalid',
        status: 422,
        message: 'Some fields are not valid.',
        fields: { phone: 'invalid_phone' },
        field_messages: { phone: 'Enter a mobile money number.' },
        request_id: 'req_err_1'
      }
    });

    const client = new SonicPesaClient(mockConfig);
    await expect(
      client.collect({ reference: 'bad-1', amount: 1000, phone: '123' })
    ).rejects.toMatchObject<Partial<SonicPesaApiError>>({
      name: 'SonicPesaApiError',
      statusCode: 422,
      code: 'invalid',
      requestId: 'req_err_1'
    });
  });

  it('verifies X-Siliconie-Signature strictly (t=<unix>,v1=<hmac>) with 300s replay guard', () => {
    const rawBody = JSON.stringify({
      id: '01a2c1',
      event: 'payment.succeeded',
      created_at: '2026-12-23T09:14:25Z',
      transaction: { reference: 'order-1001', kind: 'collect', status: 'succeeded', amount: '15000.00', currency: 'TZS' }
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', mockConfig.webhookSecret)
      .update(`${nowSec}.${rawBody}`)
      .digest('hex');
    const header = `t=${nowSec},v1=${sig}`;

    // Valid fresh signature passes
    expect(verifySiliconieSignature(rawBody, header, mockConfig.webhookSecret, 300, nowSec)).toBe(true);

    // Tampered body fails
    const tampered = rawBody.replace('15000.00', '99999.00');
    expect(verifySiliconieSignature(tampered, header, mockConfig.webhookSecret, 300, nowSec)).toBe(false);

    // Wrong secret fails
    expect(verifySiliconieSignature(rawBody, header, 'wrong_secret', 300, nowSec)).toBe(false);

    // Stale timestamp (>= 300s) fails
    expect(verifySiliconieSignature(rawBody, header, mockConfig.webhookSecret, 300, nowSec + 301)).toBe(false);

    // Malformed / short hex fails cleanly without throwing
    expect(verifySiliconieSignature(rawBody, 'bad-header', mockConfig.webhookSecret, 300, nowSec)).toBe(false);
    expect(verifySiliconieSignature(rawBody, `t=${nowSec},v1=deadbeef`, mockConfig.webhookSecret, 300, nowSec)).toBe(false);

    // Client wrapper uses strict t=,v1= verification
    const client = new SonicPesaClient(mockConfig);
    expect(client.verifyWebhookSignature(rawBody, header)).toBe(true);
    expect(client.verifyWebhookSignature(tampered, header)).toBe(false);
  });
});
