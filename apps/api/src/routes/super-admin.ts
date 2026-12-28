// Luxeenet Super-Admin Platform Routes
// Global tenant management, provisioning, business verification, SaaS quotas, and cross-tenant health

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { UserRole, BusinessStatus, SubscriptionStatus, AuditAction } from '@prisma/client';
import { auditLog } from '../services/audit.js';
import {
  CreateTenantSchema,
  ensurePlanForTenant,
  generateTemporaryPassword,
  normalizeOptionalText,
  PlanTierKey
} from '../services/tenant-provisioning.js';

const BCRYPT_ROUNDS = 12;

const UpdateTenantStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'TERMINATED'])
});

const OverrideQuotaSchema = z.object({
  deviceLimit: z.number().int().positive().max(100000),
  planTier: z.enum(['STARTER', 'BUSINESS', 'ENTERPRISE']).optional()
});

export async function superAdminRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // Require SUPER_ADMIN role
  server.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    const userRole = (request as any).user?.role;
    if (userRole !== UserRole.SUPER_ADMIN) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'Luxeenet Super-Admin privileges required' });
    }
  });

  // Global Platform Overview
  server.get('/overview', {
    schema: {
      tags: ['Super Admin'],
      summary: 'Get global platform-wide statistics across all tenants'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const [
      totalBusinesses,
      activeBusinesses,
      totalDevicesGlobal,
      totalAgreementsGlobal,
      totalPaymentsGlobal
    ] = await Promise.all([
      prisma.business.count(),
      prisma.business.count({ where: { status: BusinessStatus.ACTIVE } }),
      prisma.device.count(),
      prisma.financingAgreement.count(),
      prisma.paymentTransaction.aggregate({
        where: { status: 'COMPLETED' },
        _sum: { amountTZS: true }
      })
    ]);

    return reply.send({
      platform: {
        totalBusinesses,
        activeBusinesses,
        totalDevicesGlobal,
        totalAgreementsGlobal,
        globalGrossVolumeTZS: Number(totalPaymentsGlobal._sum.amountTZS || 0)
      }
    });
  });

  // List all businesses with plan details and primary owner summary
  server.get('/businesses', {
    schema: {
      tags: ['Super Admin'],
      summary: 'List all registered business tenants'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const rawBusinesses = await prisma.business.findMany({
      include: {
        subscription: { include: { plan: true } },
        employees: {
          where: { user: { role: { in: [UserRole.BUSINESS_OWNER, UserRole.SUPER_ADMIN] } } },
          take: 1,
          orderBy: { createdAt: 'asc' },
          select: {
            firstName: true,
            lastName: true,
            user: { select: { email: true, role: true } }
          }
        },
        _count: {
          select: { devices: true, employees: true, customers: true, branches: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const businesses = rawBusinesses.map((b) => {
      const primary = b.employees[0];
      const { employees: _omitted, ...rest } = b;
      return {
        ...rest,
        owner: primary
          ? {
              name: `${primary.firstName} ${primary.lastName}`.trim(),
              email: primary.user.email,
              role: primary.user.role
            }
          : null
      };
    });

    return reply.send({ businesses });
  });

  // Create & provision a new tenant workspace + initial BUSINESS_OWNER login
  server.post('/businesses', {
    schema: {
      tags: ['Super Admin'],
      summary: 'Provision a new tenant business, default branch, subscription plan, and owner account'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const caller = (request as any).user;
    const parse = CreateTenantSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Please review the tenant details and try again.',
        details: parse.error.flatten()
      });
    }

    const data = parse.data;
    const businessEmail = data.businessEmail.trim().toLowerCase();
    const ownerEmail = data.ownerEmail.trim().toLowerCase();
    const registrationNumber = normalizeOptionalText(data.registrationNumber);
    const taxNumber = normalizeOptionalText(data.taxNumber);
    const city = normalizeOptionalText(data.city);
    const address = normalizeOptionalText(data.address);
    const ownerPhone = normalizeOptionalText(data.ownerPhone) || data.businessPhone;
    const branchName = normalizeOptionalText(data.branchName) || 'Head Office';

    // Ensure owner email is not already registered (case-insensitive)
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: ownerEmail, mode: 'insensitive' } },
      select: { id: true }
    });
    if (existingUser) {
      return reply.status(409).send({
        error: 'OWNER_EMAIL_EXISTS',
        message: `A user account with email "${ownerEmail}" already exists.`
      });
    }

    // Ensure registrationNumber is unique when provided
    if (registrationNumber) {
      const existingBusiness = await prisma.business.findUnique({
        where: { registrationNumber },
        select: { id: true }
      });
      if (existingBusiness) {
        return reply.status(409).send({
          error: 'REGISTRATION_NUMBER_EXISTS',
          message: `A tenant with registration number "${registrationNumber}" already exists.`
        });
      }
    }

    const providedPassword = data.ownerPassword && data.ownerPassword.length > 0 ? data.ownerPassword : null;
    const plainPassword = providedPassword || generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
    const isActive = data.status === 'ACTIVE';

    const result = await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          name: data.businessName,
          email: businessEmail,
          phone: data.businessPhone,
          country: data.country,
          city,
          address,
          registrationNumber,
          taxNumber,
          status: data.status as BusinessStatus,
          verifiedAt: isActive ? new Date() : null,
          verifiedBy: isActive ? (caller?.sub || null) : null
        }
      });

      const branch = await tx.branch.create({
        data: {
          businessId: business.id,
          name: branchName,
          address,
          phone: data.businessPhone,
          isActive: true
        }
      });

      const plan = await ensurePlanForTenant(
        tx,
        data.planTier as PlanTierKey,
        data.customDeviceLimit ?? null,
        business.id
      );

      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setDate(now.getDate() + 30);

      const subscription = await tx.subscription.create({
        data: {
          businessId: business.id,
          planId: plan.id,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd
        },
        include: { plan: true }
      });

      const ownerUser = await tx.user.create({
        data: {
          email: ownerEmail,
          phone: ownerPhone,
          passwordHash,
          role: UserRole.BUSINESS_OWNER,
          isActive: true,
          emailVerified: true
        }
      });

      const ownerEmployee = await tx.employee.create({
        data: {
          userId: ownerUser.id,
          businessId: business.id,
          branchId: branch.id,
          firstName: data.ownerFirstName,
          lastName: data.ownerLastName,
          position: 'Business Owner'
        }
      });

      return { business, branch, subscription, ownerUser, ownerEmployee };
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId: result.business.id,
      action: AuditAction.CREATE,
      resource: 'Business',
      resourceId: result.business.id,
      changes: {
        after: {
          name: result.business.name,
          status: result.business.status,
          planTier: data.planTier,
          maxDevices: result.subscription.plan.maxDevices,
          ownerEmail
        }
      }
    });

    return reply.status(201).send({
      business: {
        ...result.business,
        subscription: result.subscription,
        owner: {
          name: `${result.ownerEmployee.firstName} ${result.ownerEmployee.lastName}`.trim(),
          email: result.ownerUser.email,
          role: result.ownerUser.role
        },
        _count: { devices: 0, employees: 1, customers: 0, branches: 1 }
      },
      owner: {
        id: result.ownerUser.id,
        email: result.ownerUser.email,
        firstName: result.ownerEmployee.firstName,
        lastName: result.ownerEmployee.lastName,
        role: UserRole.BUSINESS_OWNER
      },
      credentials: {
        email: ownerEmail,
        password: plainPassword,
        autoGenerated: !providedPassword
      }
    });
  });

  // Update business status (e.g. approve or suspend)
  server.patch('/businesses/:businessId/status', {
    schema: {
      tags: ['Super Admin'],
      summary: 'Change tenant business status'
    }
  }, async (request: FastifyRequest<{ Params: { businessId: string } }>, reply: FastifyReply) => {
    const caller = (request as any).user;
    const { businessId } = request.params;
    const parse = UpdateTenantStatusSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const nextStatus = parse.data.status as BusinessStatus;
    const business = await prisma.business.update({
      where: { id: businessId },
      data: {
        status: nextStatus,
        ...(nextStatus === BusinessStatus.ACTIVE
          ? { verifiedAt: new Date(), verifiedBy: caller?.sub || null }
          : {})
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'Business',
      resourceId: businessId,
      changes: { after: { status: nextStatus } }
    });

    return reply.send({ business });
  });

  // Override business device limit / plan tier without mutating shared Plan rows
  server.patch('/businesses/:businessId/quota', {
    schema: {
      tags: ['Super Admin'],
      summary: 'Override business device limit quota and/or plan tier'
    }
  }, async (request: FastifyRequest<{ Params: { businessId: string } }>, reply: FastifyReply) => {
    const caller = (request as any).user;
    const { businessId } = request.params;
    const parse = OverrideQuotaSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const business = await prisma.business.findUnique({
      where: { id: businessId },
      include: { subscription: { include: { plan: true } } }
    });
    if (!business) {
      return reply.status(404).send({ error: 'BUSINESS_NOT_FOUND', message: 'Tenant business not found.' });
    }

    const tier: PlanTierKey =
      (parse.data.planTier as PlanTierKey | undefined) ||
      (business.subscription?.plan?.plan as PlanTierKey | undefined) ||
      'BUSINESS';

    const updatedSubscription = await prisma.$transaction(async (tx) => {
      const plan = await ensurePlanForTenant(tx, tier, parse.data.deviceLimit, businessId);
      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setDate(now.getDate() + 30);

      return tx.subscription.upsert({
        where: { businessId },
        create: {
          businessId,
          planId: plan.id,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd
        },
        update: {
          planId: plan.id
        },
        include: { plan: true }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'Subscription',
      resourceId: updatedSubscription.id,
      changes: {
        after: {
          planTier: tier,
          planName: updatedSubscription.plan.name,
          deviceLimit: updatedSubscription.plan.maxDevices
        }
      }
    });

    return reply.send({
      status: 'QUOTA_UPDATED',
      deviceLimit: updatedSubscription.plan.maxDevices,
      planTier: tier,
      planName: updatedSubscription.plan.name
    });
  });
}
