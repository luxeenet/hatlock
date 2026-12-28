// Device Inventory & Management Routes
// Laptop registration, enrollment code generation, hardware profile viewing, and manual commands

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { DeviceStatus, DeviceOS, AgreementType, AuditAction } from '@prisma/client';
import { issueRestrictionCommand, issueUnrestrictionCommand } from '../services/device-commands.js';
import { requirePermission, checkRequestPermission } from '../middleware/permissions.js';
import { auditLog } from '../services/audit.js';
import {
  computeLaptopReadinessScore,
  formatAutopilotCsv,
  hasActiveDeviceSecret,
  readEncryptedDeviceSecret,
  saveEncryptedDeviceSecret
} from '../services/laptop-vault.js';

const BiosVaultSchema = z.object({
  supervisorPassword: z.string().trim().min(4).max(128).optional().or(z.literal('')),
  biosUsbBootBlocked: z.boolean().default(false),
  notes: z.string().trim().max(300).optional()
});

const DeviceCreateSchema = z.object({
  serialNumber: z.string().min(2),
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  branchId: z.string().uuid().optional(),
  purchasePrice: z.number().positive().optional(),
  condition: z.string().default('EXCELLENT'),
  deviceType: z.string().optional(),
  operatingSystem: z.string().optional(),
  notes: z.string().optional()
});

const CommandDispatchSchema = z.object({
  action: z.enum(['RESTRICT', 'RESTORE']),
  reason: z.string().min(1),
  lockScreenMessage: z.string().optional()
});

export async function deviceRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // List devices for current business
  // List devices
  server.get<{
    Querystring: {
      status?: string;
      branchId?: string;
      search?: string;
      manufacturer?: string;
      platform?: string;
      os?: string;
      complianceStatus?: string;
      deviceType?: string;
      customerId?: string;
      agreementId?: string;
    }
  }>('/', {
    preHandler: [requirePermission('devices', 'read')],
    schema: {
      tags: ['Devices'],
      summary: 'List device inventory with universal multi-brand and platform filters'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { status, branchId, search, manufacturer, platform, os, complianceStatus, deviceType, customerId, agreementId } = request.query;

    const where: any = {};
    if (businessId) where.businessId = businessId;
    if (status) where.status = status as DeviceStatus;
    if (branchId) where.branchId = branchId;
    if (manufacturer) where.manufacturer = { equals: manufacturer, mode: 'insensitive' };
    if (platform) where.platform = { contains: platform, mode: 'insensitive' };
    if (os) where.currentOS = os as DeviceOS;
    if (complianceStatus) where.complianceStatus = complianceStatus;
    if (deviceType) where.deviceType = deviceType as any;
    if (customerId) where.currentCustomerId = customerId;
    if (agreementId) {
      where.OR = [
        { financingAgreements: { some: { id: agreementId } } },
        { rentalAgreements: { some: { id: agreementId } } }
      ];
    }
    if (search) {
      where.OR = [
        { serialNumber: { contains: search, mode: 'insensitive' } },
        { model: { contains: search, mode: 'insensitive' } },
        { manufacturer: { contains: search, mode: 'insensitive' } },
        { assetTag: { contains: search, mode: 'insensitive' } }
      ];
    }

    const devices = await prisma.device.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        agentInfo: true,
        identity: true,
        restrictions: { where: { isActive: true } },
        financingAgreements: {
          where: { status: { notIn: ['COMPLETED', 'TERMINATED', 'CANCELLED', 'OWNERSHIP_TRANSFERRED'] } },
          include: { customer: { select: { id: true, firstName: true, lastName: true, phone: true } } }
        },
        rentalAgreements: {
          where: { status: { notIn: ['COMPLETED', 'TERMINATED', 'CANCELLED', 'EXPIRED', 'RETURNED'] } },
          include: { customer: { select: { id: true, firstName: true, lastName: true, phone: true } } }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const ONLINE_WINDOW_MS = 5 * 60 * 1000;
    const now = Date.now();
    return reply.send({
      devices: devices.map((d) => ({
        ...d,
        agentInfo: d.agentInfo
          ? {
              ...d.agentInfo,
              isOnline: Boolean(
                d.agentInfo.lastSeenAt && now - new Date(d.agentInfo.lastSeenAt).getTime() < ONLINE_WINDOW_MS
              )
            }
          : null
      }))
    });
  });

  // Register device into inventory
  server.post('/', {
    preHandler: [requirePermission('devices', 'create')],
    schema: {
      tags: ['Devices'],
      summary: 'Register new device into inventory'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    // Resolve target businessId with multi-level fallback
    let targetBusinessId = (request as any).businessId || (request.body as any)?.businessId;
    if (!targetBusinessId) {
      const activeBiz = await prisma.business.findFirst({
        where: { status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
        select: { id: true }
      }) || await prisma.business.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { id: true }
      });

      if (activeBiz) {
        targetBusinessId = activeBiz.id;
      } else {
        const defaultBiz = await prisma.business.create({
          data: {
            name: 'Luxeenet Enterprise',
            registrationNumber: 'DAR-TECH-2024-TZ',
            email: 'admin@luxeenet.com',
            phone: '+255700000000',
            address: 'Samora Avenue',
            city: 'Dar es Salaam',
            country: 'Tanzania',
            status: 'ACTIVE'
          }
        });
        targetBusinessId = defaultBiz.id;
      }
    }

    const parse = DeviceCreateSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.device.findFirst({
      where: { serialNumber: parse.data.serialNumber.trim(), businessId: targetBusinessId }
    });

    if (existing) {
      return reply.status(409).send({
        error: 'DUPLICATE_SERIAL',
        message: 'A device with this serial number is already registered in your business inventory'
      });
    }

    const { condition, deviceType, operatingSystem, ...devRest } = parse.data;
    const cleanSerial = devRest.serialNumber.trim();
    const cleanManufacturer = devRest.manufacturer.trim();
    const cleanModel = devRest.model.trim();
    const effectiveType = (deviceType || 'LAPTOP') as any;
    const effectiveOS = (operatingSystem || DeviceOS.UNKNOWN) as DeviceOS;
    const isImeiLike =
      (effectiveType === 'SMARTPHONE' || effectiveType === 'TABLET' || effectiveOS === DeviceOS.ANDROID) &&
      /^\d{14,16}$/.test(cleanSerial);

    const device = await prisma.device.create({
      data: {
        ...devRest,
        serialNumber: cleanSerial,
        manufacturer: cleanManufacturer,
        model: cleanModel,
        physicalCondition: condition,
        deviceType: effectiveType,
        businessId: targetBusinessId,
        status: DeviceStatus.AVAILABLE,
        currentOS: effectiveOS,
        ...(isImeiLike
          ? {
              identity: {
                create: {
                  imei1: cleanSerial,
                  macAddresses: [],
                  storageSerials: []
                }
              }
            }
          : {})
      },
      include: {
        identity: true
      }
    });

    return reply.status(201).send({ device });
  });

  // Get device details
  server.get<{ Params: { deviceId: string } }>('/:deviceId', {
    preHandler: [requirePermission('devices', 'read')],
    schema: {
      tags: ['Devices'],
      summary: 'Get full device specification, hardware identity, and history'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({
      where,
      include: {
        branch: true,
        identity: true,
        agentInfo: true,
        restrictions: { orderBy: { restrictedAt: 'desc' }, take: 5 },
        commands: { orderBy: { issuedAt: 'desc' }, take: 10 },
        events: { orderBy: { occurredAt: 'desc' }, take: 15 },
        financingAgreements: {
          include: {
            customer: true,
            instalments: { orderBy: { instalmentNumber: 'asc' } }
          }
        },
        rentalAgreements: {
          include: {
            customer: true,
            rentalCharges: { orderBy: { chargeNumber: 'asc' } }
          }
        }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const ONLINE_WINDOW_MS = 5 * 60 * 1000;
    const normalizedDevice = {
      ...device,
      agentInfo: device.agentInfo
        ? {
            ...device.agentInfo,
            isOnline: Boolean(
              device.agentInfo.lastSeenAt && Date.now() - new Date(device.agentInfo.lastSeenAt).getTime() < ONLINE_WINDOW_MS
            )
          }
        : null
    };

    return reply.send({ device: normalizedDevice });
  });

  // Manual device restriction or restoration command from dashboard
  server.post<{ Params: { deviceId: string } }>('/:deviceId/command', {
    schema: {
      tags: ['Devices'],
      summary: 'Send manual restrict/restore command to device'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const userId = (request as any).user?.id || (request as any).user?.sub || 'OPERATOR';
    const { deviceId } = request.params;

    const parse = CommandDispatchSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const requiredAction = parse.data.action === 'RESTRICT' ? 'lock' : 'unlock';
    const allowed = await checkRequestPermission(request, reply, 'devices', requiredAction);
    if (!allowed) return;

    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({
      where,
      include: {
        business: true,
        financingAgreements: {
          where: { status: { notIn: ['COMPLETED', 'TERMINATED', 'CANCELLED', 'OWNERSHIP_TRANSFERRED'] } }
        },
        rentalAgreements: {
          where: { status: { notIn: ['COMPLETED', 'TERMINATED', 'CANCELLED', 'EXPIRED', 'RETURNED'] } }
        }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const hp = device.financingAgreements[0];
    const rental = device.rentalAgreements[0];
    const agreementId = hp ? hp.id : rental ? rental.id : 'MANUAL';
    const agreementType = hp ? AgreementType.HIRE_PURCHASE : AgreementType.RENTAL;
    const agreementNumber = hp ? hp.agreementNumber : rental ? rental.agreementNumber : 'MANUAL';

    if (parse.data.action === 'RESTRICT') {
      const command = await issueRestrictionCommand(
        device.id,
        businessId,
        agreementId,
        agreementType,
        {
          type: 'RESTRICT',
          restrictionType: 'OVERLAY_LOCK',
          businessName: device.business.name,
          agreementNumber,
          agreementType: agreementType === AgreementType.HIRE_PURCHASE ? 'HIRE_PURCHASE' : 'RENTAL',
          deviceDetails: `${device.manufacturer} ${device.model}`,
          reason: parse.data.reason,
          outstandingAmountTZS: 0,
          currency: 'TZS',
          paymentInstructions: parse.data.lockScreenMessage || 'Contact business administrator to restore access',
          supportContact: device.business.phone || 'Support',
          recoveryInstructions: 'Please contact support with device serial number.'
        },
        userId
      );
      return reply.send({ status: 'COMMAND_DISPATCHED', command, commandId: command.id });
    } else {
      const command = await issueUnrestrictionCommand(
        device.id,
        businessId,
        agreementId,
        agreementType,
        parse.data.reason,
        agreementNumber,
        userId
      );
      return reply.send({ status: 'COMMAND_DISPATCHED', command, commandId: command.id });
    }
  });

  // Update device details
  server.patch<{ Params: { deviceId: string } }>('/:deviceId', {
    preHandler: [requirePermission('devices', 'update')],
    schema: {
      tags: ['Devices'],
      summary: 'Update device metadata, condition, price or notes'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { deviceId } = request.params;
    const body = request.body as any;

    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({
      where
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const updated = await prisma.device.update({
      where: { id: deviceId },
      data: {
        ...(body.notes !== undefined && { notes: body.notes }),
        ...(body.condition !== undefined && { physicalCondition: body.condition }),
        ...(body.purchasePrice !== undefined && { purchasePrice: body.purchasePrice }),
        ...(body.branchId !== undefined && { branchId: body.branchId }),
        ...(body.model !== undefined && { model: body.model }),
        ...(body.status !== undefined && { status: body.status })
      }
    });

    return reply.send({ device: updated });
  });

  // Retire or remove device
  server.delete<{ Params: { deviceId: string } }>('/:deviceId', {
    preHandler: [requirePermission('devices', 'delete')],
    schema: {
      tags: ['Devices'],
      summary: 'Retire or delete device from inventory'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { deviceId } = request.params;

    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({
      where,
      include: {
        financingAgreements: { where: { status: 'ACTIVE' } },
        rentalAgreements: { where: { status: 'ACTIVE' } }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    if (device.financingAgreements.length > 0 || device.rentalAgreements.length > 0) {
      return reply.status(400).send({
        error: 'DEVICE_IN_USE',
        message: 'Cannot delete device with active financing or rental agreements. Return device first.'
      });
    }

    await prisma.device.update({
      where: { id: deviceId },
      data: { isRetired: true, status: DeviceStatus.RETIRED, retiredAt: new Date() }
    });

    return reply.send({ message: 'Device retired successfully' });
  });

  // --------------------------------------------------------------------------
  // Laptop 4-Layer Hardware Security Scorecard, BIOS Vault & Autopilot Export
  // --------------------------------------------------------------------------
  server.get<{ Params: { deviceId: string } }>('/:deviceId/laptop-security', {
    preHandler: [requirePermission('devices', 'read')],
    schema: {
      tags: ['Devices'],
      summary: 'Get 4-layer hardware security readiness scorecard for a laptop'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({
      where,
      include: {
        identity: true,
        heartbeats: { orderBy: { receivedAt: 'desc' }, take: 1 },
        events: {
          where: { eventType: { in: ['HARDWARE_TAMPER_DETECTED', 'SSD_CHANGE_DETECTED', 'OS_CHANGED', 'BITLOCKER_ESCROWED', 'LOCAL_ADMIN_ESCROWED'] } },
          orderBy: { occurredAt: 'desc' },
          take: 10
        }
      }
    });

    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const latestHbMeta = (device.heartbeats[0]?.storageJson as Record<string, any>) || {};
    const bitlockerStatus = String(latestHbMeta.bitlockerStatus || device.identity?.encryptionStatus || '');
    const bitlockerEncrypted = /encrypt|on|protected|active|full/i.test(bitlockerStatus);
    const winreDisabled = Boolean(latestHbMeta.winreDisabled);

    const [hasBitlockerKey, hasAutopilotHash, hasLocalAdminPassword, biosMeta] = await Promise.all([
      hasActiveDeviceSecret(device.id, 'BITLOCKER_RECOVERY_KEY'),
      hasActiveDeviceSecret(device.id, 'AUTOPILOT_HARDWARE_HASH'),
      hasActiveDeviceSecret(device.id, 'LOCAL_ADMIN_PASSWORD'),
      readEncryptedDeviceSecret<{ supervisorPassword?: string; biosUsbBootBlocked?: boolean; notes?: string }>(
        device.id,
        'BIOS_SUPERVISOR_PASSWORD'
      )
    ]);

    const hasBiosPassword = Boolean(biosMeta?.supervisorPassword);
    const biosUsbBootBlocked = Boolean(biosMeta?.biosUsbBootBlocked);

    const readiness = computeLaptopReadinessScore({
      tpmPresent: Boolean(device.identity?.tpmPresent),
      secureBoot: Boolean(device.identity?.secureBoot),
      uefiEnabled: Boolean(device.identity?.uefiEnabled ?? device.identity?.secureBoot),
      bitlockerEncrypted,
      hasBitlockerKey,
      winreDisabled,
      hasBiosPassword,
      biosUsbBootBlocked,
      hasAutopilotHash
    });

    return reply.send({
      deviceId: device.id,
      serialNumber: device.serialNumber,
      readiness,
      bitlockerStatus: bitlockerStatus || 'UNKNOWN',
      winreDisabled,
      hasBitlockerKey,
      hasBiosPassword,
      hasLocalAdminPassword,
      biosUsbBootBlocked,
      biosNotes: biosMeta?.notes || '',
      hasAutopilotHash,
      storageSerials: device.identity?.storageSerials || [],
      ramCapacityGB: latestHbMeta.ramCapacityGB ?? null,
      recentEvents: device.events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        details: e.details,
        createdAt: e.occurredAt
      }))
    });
  });

  server.post<{ Params: { deviceId: string } }>('/:deviceId/laptop-security/bios-vault', {
    preHandler: [requirePermission('devices', 'update')],
    schema: {
      tags: ['Devices'],
      summary: 'Save encrypted BIOS Supervisor Password & USB boot lock status'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const parse = BiosVaultSchema.safeParse(request.body || {});
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const device = await prisma.device.findFirst({ where });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const existing = await readEncryptedDeviceSecret<{
      supervisorPassword?: string;
      biosUsbBootBlocked?: boolean;
      notes?: string;
    }>(device.id, 'BIOS_SUPERVISOR_PASSWORD');

    const nextPassword = parse.data.supervisorPassword?.trim() || existing?.supervisorPassword || '';

    await saveEncryptedDeviceSecret(device.id, 'BIOS_SUPERVISOR_PASSWORD', {
      supervisorPassword: nextPassword,
      biosUsbBootBlocked: parse.data.biosUsbBootBlocked,
      notes: parse.data.notes ?? existing?.notes ?? '',
      updatedAt: new Date().toISOString()
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId: device.businessId,
      action: AuditAction.UPDATE,
      resource: 'Device',
      resourceId: device.id,
      metadata: { action: 'BIOS_VAULT_UPDATED', biosUsbBootBlocked: parse.data.biosUsbBootBlocked }
    });

    return reply.send({
      status: 'SAVED',
      hasBiosPassword: Boolean(nextPassword),
      biosUsbBootBlocked: parse.data.biosUsbBootBlocked
    });
  });

  server.post<{ Params: { deviceId: string } }>('/:deviceId/laptop-security/reveal-secrets', {
    preHandler: [requirePermission('devices', 'release')],
    schema: {
      tags: ['Devices'],
      summary: 'Decrypt escrowed BitLocker recovery key and BIOS Supervisor Password (audited)'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({ where });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const [bl, bios, localAdmin] = await Promise.all([
      readEncryptedDeviceSecret<{ recoveryKey?: string }>(device.id, 'BITLOCKER_RECOVERY_KEY'),
      readEncryptedDeviceSecret<{ supervisorPassword?: string; notes?: string }>(device.id, 'BIOS_SUPERVISOR_PASSWORD'),
      readEncryptedDeviceSecret<{ username?: string; password?: string }>(device.id, 'LOCAL_ADMIN_PASSWORD')
    ]);

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId: device.businessId,
      action: AuditAction.VIEW,
      resource: 'Device',
      resourceId: device.id,
      metadata: { action: 'REVEALED_LAPTOP_RECOVERY_SECRETS' }
    });

    return reply.send({
      bitlockerRecoveryKey: bl?.recoveryKey || null,
      biosSupervisorPassword: bios?.supervisorPassword || null,
      biosNotes: bios?.notes || '',
      localAdminUsername: localAdmin?.username || null,
      localAdminPassword: localAdmin?.password || null
    });
  });

  server.get<{ Params: { deviceId: string } }>('/:deviceId/laptop-security/autopilot-csv', {
    preHandler: [requirePermission('devices', 'update')],
    schema: {
      tags: ['Devices'],
      summary: 'Export Microsoft Intune Windows Autopilot 4K Hardware Hash CSV'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({ where });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    const ap = await readEncryptedDeviceSecret<{ serialNumber?: string; hardwareHash?: string }>(
      device.id,
      'AUTOPILOT_HARDWARE_HASH'
    );

    if (!ap?.hardwareHash) {
      return reply.status(404).send({
        error: 'AUTOPILOT_HASH_NOT_FOUND',
        message: 'Autopilot hardware hash has not been captured yet. Run the Windows v3.0.0 installer on this laptop.'
      });
    }

    const csv = formatAutopilotCsv([
      {
        serialNumber: ap.serialNumber || device.serialNumber,
        hardwareHash: ap.hardwareHash
      }
    ]);

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId: device.businessId,
      action: AuditAction.EXPORT,
      resource: 'Device',
      resourceId: device.id,
      metadata: { format: 'AUTOPILOT_CSV' }
    });

    const safeSerial = device.serialNumber.replace(/[^A-Za-z0-9_-]/g, '_');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="ido-Autopilot-${safeSerial}.csv"`);
    return reply.send(csv);
  });

  // Generic device ownership release (works for Windows, Linux, and Android)
  server.post<{ Params: { deviceId: string } }>('/:deviceId/release', {
    preHandler: [requirePermission('devices', 'release')],
    schema: {
      tags: ['Devices'],
      summary: 'Release device ownership (CUSTOMER_OWNED) and signal agent to uninstall cleanly'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { deviceId } = request.params;
    const where: any = { id: deviceId };
    if (businessId) where.businessId = businessId;

    const device = await prisma.device.findFirst({ where });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.device.update({
        where: { id: device.id },
        data: { status: DeviceStatus.CUSTOMER_OWNED, complianceStatus: 'RELEASED' }
      });
      await tx.deviceRestriction.updateMany({
        where: { deviceId: device.id, isActive: true },
        data: { isActive: false, liftedAt: new Date(), auditNotes: 'Ownership released by administrator' }
      });
      await tx.deviceEvent.create({
        data: {
          deviceId: device.id,
          eventType: 'DEVICE_OWNERSHIP_RELEASED',
          details: { releasedBy: caller?.sub || 'OPERATOR', releasedAt: new Date().toISOString() }
        }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId: device.businessId,
      action: AuditAction.TRANSFER_OWNERSHIP,
      resource: 'Device',
      resourceId: device.id,
      metadata: { action: 'DEVICE_OWNERSHIP_RELEASED', os: device.currentOS }
    });

    return reply.send({
      status: 'RELEASED',
      deviceId: device.id,
      message: 'Ownership released. On the next sync (or Permanent offline code), the agent will restore recovery settings and uninstall cleanly.'
    });
  });
}
