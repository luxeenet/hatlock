// Device Agent Telemetry & Heartbeat Routes
// Windows & Linux agent health reporting, SSD/RAM swap tamper detection,
// signed ECDSA P-256 policy leases, and offline voucher tracking.

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireDeviceAuth } from '../middleware/device-auth.js';
import { buildSignedAndroidPolicy } from '../services/android-policy.js';

const HeartbeatSchema = z.object({
  deviceId: z.string().uuid(),
  agentVersion: z.string().min(1),
  os: z.enum(['WINDOWS', 'LINUX']),
  osVersion: z.string().optional(),
  uptimeSeconds: z.number().nonnegative().optional(),
  batteryLevel: z.number().min(0).max(100).optional(),
  cpuUsagePercent: z.number().min(0).max(100).optional(),
  memoryUsagePercent: z.number().min(0).max(100).optional(),
  diskFreePercent: z.number().min(0).max(100).optional(),
  isRestricted: z.boolean().optional(),
  winreDisabled: z.boolean().optional(),
  bitlockerStatus: z.string().optional(),
  secureBoot: z.boolean().optional(),
  tpmPresent: z.boolean().optional(),
  storageSerials: z.array(z.string()).optional(),
  ramSerials: z.array(z.string()).optional(),
  ramCapacityGB: z.number().optional(),
  tamperDetected: z.boolean().optional(),
  tamperReason: z.string().optional(),
  lastOfflineCounter: z.number().int().min(0).max(99).optional(),
  offlineOverrideActive: z.boolean().optional()
});

export async function agentRoutes(server: FastifyInstance) {
  // Agent Heartbeat
  server.post('/heartbeat', {
    schema: {
      tags: ['Agent'],
      summary: 'Device agent heartbeat, hardware tamper telemetry, and signed policy sync'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = HeartbeatSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        details: parse.error.flatten()
      });
    }

    const data = parse.data;

    // Authenticate agent using its issued per-device credential
    const authed = await requireDeviceAuth(request, reply, data.deviceId);
    if (!authed) return;

    try {
      const existingIdentity = await prisma.deviceIdentity.findUnique({
        where: { deviceId: data.deviceId }
      });

      // Upsert device agent telemetry
      await prisma.deviceAgent.upsert({
        where: { deviceId: data.deviceId },
        create: {
          deviceId: data.deviceId,
          os: data.os as any,
          agentVersion: data.agentVersion,
          lastSeenAt: new Date(),
          isOnline: true,
          protectionLevel: data.tpmPresent ? 'ADVANCED' : 'STANDARD'
        },
        update: {
          agentVersion: data.agentVersion,
          lastSeenAt: new Date(),
          isOnline: true,
          ...(data.tpmPresent !== undefined
            ? { protectionLevel: data.tpmPresent ? 'ADVANCED' : 'STANDARD' }
            : {})
        }
      });

      // Update live encryption / secure boot flags on DeviceIdentity when reported
      if (existingIdentity && (data.bitlockerStatus || data.secureBoot !== undefined || data.tpmPresent !== undefined)) {
        await prisma.deviceIdentity.update({
          where: { id: existingIdentity.id },
          data: {
            ...(data.bitlockerStatus ? { encryptionStatus: data.bitlockerStatus } : {}),
            ...(data.secureBoot !== undefined ? { secureBoot: data.secureBoot } : {}),
            ...(data.tpmPresent !== undefined ? { tpmPresent: data.tpmPresent } : {})
          }
        });
      }

      // Check for SSD swap mismatch against enrolled storage serials
      const tamperReasons: string[] = [];
      if (data.tamperDetected && data.tamperReason) {
        tamperReasons.push(data.tamperReason);
      }
      if (
        existingIdentity &&
        Array.isArray(data.storageSerials) &&
        data.storageSerials.length > 0 &&
        existingIdentity.storageSerials.length > 0
      ) {
        const anyMatch = data.storageSerials.some((s) => existingIdentity.storageSerials.includes(s));
        if (!anyMatch) {
          tamperReasons.push('SSD_SERIAL_MISMATCH');
        }
      }

      // Record heartbeat snapshot
      await prisma.deviceHeartbeat.create({
        data: {
          deviceId: data.deviceId,
          agentVersion: data.agentVersion,
          os: data.os as any,
          osVersion: data.osVersion,
          uptime: data.uptimeSeconds ? Math.round(data.uptimeSeconds) : undefined,
          batteryPercent: data.batteryLevel,
          cpuPercent: data.cpuUsagePercent,
          memPercent: data.memoryUsagePercent,
          ipAddress: request.ip,
          isRestricted: Boolean(data.isRestricted),
          storageJson: {
            storageSerials: data.storageSerials || null,
            ramSerials: data.ramSerials || null,
            ramCapacityGB: data.ramCapacityGB ?? null,
            bitlockerStatus: data.bitlockerStatus || null,
            winreDisabled: data.winreDisabled ?? null,
            lastOfflineCounter: data.lastOfflineCounter ?? 0,
            offlineOverrideActive: Boolean(data.offlineOverrideActive)
          }
        }
      });

      // Record hardware tamper event & flag device compliance
      if (tamperReasons.length > 0) {
        await prisma.deviceEvent.create({
          data: {
            deviceId: data.deviceId,
            eventType: 'HARDWARE_TAMPER_DETECTED',
            agentVersion: data.agentVersion,
            details: {
              reasons: tamperReasons,
              storageSerials: data.storageSerials || [],
              ramSerials: data.ramSerials || [],
              ramCapacityGB: data.ramCapacityGB ?? null,
              timestamp: new Date().toISOString()
            }
          }
        });
        await prisma.device.update({
          where: { id: data.deviceId },
          data: { complianceStatus: 'TAMPER_SUSPECTED' }
        });
      }

      // Fetch pending signed commands
      const pendingCount = await prisma.deviceCommand.count({
        where: {
          deviceId: data.deviceId,
          status: 'PENDING',
          expiresAt: { gt: new Date() }
        }
      });

      const dev = await prisma.device.findUnique({
        where: { id: data.deviceId },
        select: { status: true }
      });

      const signedPolicy = await buildSignedAndroidPolicy(data.deviceId).catch(() => null);

      return reply.send({
        status: 'OK',
        serverTime: new Date().toISOString(),
        hasPendingCommands: pendingCount > 0,
        deviceStatus: dev?.status || 'AVAILABLE',
        isRestricted: dev?.status === 'RESTRICTED',
        signedPolicy: signedPolicy
          ? {
              policyJson: signedPolicy.policyJson,
              signature: signedPolicy.signature,
              policy: signedPolicy.policy
            }
          : null
      });
    } catch (err: any) {
      server.log.error(err, 'Heartbeat processing failed');
      return reply.status(500).send({ error: 'HEARTBEAT_FAILED', message: err.message });
    }
  });
}
