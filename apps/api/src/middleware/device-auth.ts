// Device Agent Token Authentication Middleware
// Verifies per-device bearer credentials stored as SHA-256 hashes in DeviceCredential

import { FastifyRequest, FastifyReply } from 'fastify';
import * as crypto from 'crypto';

export function extractDeviceToken(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const headerToken = request.headers['x-device-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }

  return null;
}

export function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function safeHashEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function verifyDeviceToken(deviceId: string, token: string): Promise<boolean> {
  if (!deviceId || !token) return false;

  const submittedHash = hashDeviceToken(token);
  const now = new Date();
  const { prisma } = await import('../lib/prisma.js');

  const credentials = await prisma.deviceCredential.findMany({
    where: {
      deviceId,
      credentialType: 'DEVICE_TOKEN',
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } }
      ]
    },
    select: { credentialHash: true }
  });

  if (credentials.length === 0) return false;

  return credentials.some((c) => safeHashEquals(c.credentialHash, submittedHash));
}

export async function requireDeviceAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  deviceId: string
): Promise<boolean> {
  const token = extractDeviceToken(request);
  if (!token) {
    reply.status(401).send({
      error: 'DEVICE_AUTH_REQUIRED',
      message: 'Missing device authentication token. Provide Authorization: Bearer <deviceToken>.'
    });
    return false;
  }

  const valid = await verifyDeviceToken(deviceId, token);
  if (!valid) {
    reply.status(401).send({
      error: 'INVALID_DEVICE_TOKEN',
      message: 'Invalid, expired, or revoked device token for this device.'
    });
    return false;
  }

  return true;
}
