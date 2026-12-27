// Organization & Field Agents Routes (Watu Simu / Watu Credit-grade model)
// Manages Field Officers, Partner Dealer Shops, Sales Reps, Recovery Agents,
// deal attribution, portfolio health monitoring, commission payouts, and 1-step field onboarding.

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import {
  AuditAction,
  CommissionStatus,
  CommissionType,
  DeviceStatus,
  FieldAgentStatus,
  FieldAgentType,
  PaymentFrequency,
  UserRole
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { auditLog } from '../services/audit.js';
import { requirePermission } from '../middleware/permissions.js';
import { calculateInstalmentDates, generateAgreementNumber } from '../services/financing.js';
import { ensureDefaultTenantRoles } from '../services/permissions.js';
import {
  calculateAgentCommission,
  computeAgentPortfolioHealth,
  generateAgentCode,
  AgentTypeKey
} from '../services/field-agents.js';

const optionalUuidSchema = z
  .union([z.string().uuid(), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

const CreateFieldAgentSchema = z.object({
  agentCode: z.string().trim().min(2).max(30).optional(),
  agentType: z.enum(['FIELD_OFFICER', 'DEALER_SHOP', 'SALES_REP', 'RECOVERY_AGENT']).default('FIELD_OFFICER'),
  status: z.enum(['ACTIVE', 'PENDING_KYC', 'SUSPENDED', 'TERMINATED']).default('ACTIVE'),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(6).max(40),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  nationalId: z.string().trim().max(60).optional().nullable(),
  shopName: z.string().trim().max(120).optional().nullable(),
  territory: z.string().trim().max(120).optional().nullable(),
  branchId: optionalUuidSchema,
  commissionType: z.enum(['FIXED', 'PERCENTAGE']).default('FIXED'),
  commissionRate: z.number().min(0).max(50_000_000).default(15000),
  monthlyTargetUnits: z.number().int().min(1).max(5000).default(15),
  payoutPhone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  createLoginAccount: z.boolean().optional().default(false),
  password: z.string().min(8).max(128).optional()
});

const UpdateFieldAgentSchema = z.object({
  agentCode: z.string().trim().min(2).max(30).optional(),
  agentType: z.enum(['FIELD_OFFICER', 'DEALER_SHOP', 'SALES_REP', 'RECOVERY_AGENT']).optional(),
  status: z.enum(['ACTIVE', 'PENDING_KYC', 'SUSPENDED', 'TERMINATED']).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().min(6).max(40).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  nationalId: z.string().trim().max(60).optional().nullable(),
  shopName: z.string().trim().max(120).optional().nullable(),
  territory: z.string().trim().max(120).optional().nullable(),
  branchId: optionalUuidSchema,
  commissionType: z.enum(['FIXED', 'PERCENTAGE']).optional(),
  commissionRate: z.number().min(0).max(50_000_000).optional(),
  monthlyTargetUnits: z.number().int().min(1).max(5000).optional(),
  payoutPhone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable()
});

const ManualCommissionSchema = z.object({
  entryType: z.enum(['BONUS', 'CLAWBACK', 'ADJUSTMENT']).default('BONUS'),
  amountTZS: z.number().positive(),
  notes: z.string().trim().max(300).optional()
});

const CommissionStatusSchema = z.object({
  status: z.enum(['APPROVED', 'PAID', 'CLAWBACK']),
  paymentReference: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable()
});

const QuickOnboardSchema = z.object({
  customerId: optionalUuidSchema,
  newCustomer: z
    .object({
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().min(1).max(80),
      phone: z.string().trim().min(6).max(40),
      email: z.string().trim().email().optional().or(z.literal('')),
      idNumber: z.string().trim().min(4).max(60),
      address: z.string().trim().max(250).optional(),
      city: z.string().trim().max(100).optional()
    })
    .optional(),
  deviceId: z.string().uuid(),
  totalAmountTZS: z.number().positive(),
  downPaymentTZS: z.number().min(0).default(0),
  paymentFrequency: z.enum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUALLY']).default('WEEKLY'),
  instalmentCount: z.number().int().min(1).max(120).default(12),
  startDate: z.string().datetime().optional(),
  gracePeriodDays: z.number().int().min(0).max(30).default(3)
});

export async function fieldAgentRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // List all agents + live KPIs & portfolio health
  server.get<{
    Querystring: { type?: string; status?: string; branchId?: string; search?: string };
  }>('/', {
    preHandler: [requirePermission('agents', 'read')],
    schema: {
      tags: ['Agents'],
      summary: 'List organization field agents, dealer shops, and live performance metrics'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { type, status, branchId, search } = request.query;

    const where: any = { businessId };
    if (type && type !== 'ALL') where.agentType = type as FieldAgentType;
    if (status && status !== 'ALL') where.status = status as FieldAgentStatus;
    if (branchId && branchId !== 'ALL') where.branchId = branchId;
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { agentCode: { contains: q, mode: 'insensitive' } },
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { shopName: { contains: q, mode: 'insensitive' } },
        { territory: { contains: q, mode: 'insensitive' } }
      ];
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const agents = await prisma.fieldAgent.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        employee: { select: { id: true, userId: true, user: { select: { email: true, isActive: true } } } },
        _count: { select: { customers: true } },
        financingAgreements: {
          select: {
            id: true,
            status: true,
            totalContractualTZS: true,
            createdAt: true
          }
        },
        rentalAgreements: {
          select: {
            id: true,
            status: true,
            totalExpectedTZS: true,
            createdAt: true
          }
        },
        commissions: {
          select: {
            commissionAmountTZS: true,
            status: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    let totalMonthlyDeals = 0;
    let totalPayableCommissionTZS = 0;
    let totalPaidCommissionTZS = 0;
    const allPortfolioStatuses: string[] = [];

    const enriched = agents.map((a) => {
      const hpStatuses = a.financingAgreements.map((f) => String(f.status));
      const rtStatuses = a.rentalAgreements.map((r) => String(r.status));
      const statuses = [...hpStatuses, ...rtStatuses];
      allPortfolioStatuses.push(...statuses);

      const totalDeals = statuses.length;
      const thisMonthDeals =
        a.financingAgreements.filter((f) => new Date(f.createdAt) >= monthStart).length +
        a.rentalAgreements.filter((r) => new Date(r.createdAt) >= monthStart).length;
      totalMonthlyDeals += thisMonthDeals;

      const totalFinancedVolumeTZS =
        a.financingAgreements.reduce((s, f) => s + Number(f.totalContractualTZS || 0), 0) +
        a.rentalAgreements.reduce((s, r) => s + Number(r.totalExpectedTZS || 0), 0);

      let pendingCommissionTZS = 0;
      let approvedCommissionTZS = 0;
      let paidCommissionTZS = 0;

      for (const c of a.commissions) {
        const amt = Number(c.commissionAmountTZS || 0);
        if (c.status === 'PENDING') pendingCommissionTZS += amt;
        else if (c.status === 'APPROVED') approvedCommissionTZS += amt;
        else if (c.status === 'PAID') paidCommissionTZS += amt;
        else if (c.status === 'CLAWBACK') pendingCommissionTZS += amt; // negative entry offsets payable
      }

      const payableTZS = Math.max(0, pendingCommissionTZS + approvedCommissionTZS);
      totalPayableCommissionTZS += payableTZS;
      totalPaidCommissionTZS += paidCommissionTZS;

      const portfolioHealth = computeAgentPortfolioHealth(statuses);
      const targetProgressPercent = Math.min(
        100,
        Math.round((thisMonthDeals / Math.max(1, a.monthlyTargetUnits)) * 100)
      );

      return {
        id: a.id,
        agentCode: a.agentCode,
        agentType: a.agentType,
        status: a.status,
        firstName: a.firstName,
        lastName: a.lastName,
        phone: a.phone,
        email: a.email || '',
        nationalId: a.nationalId || '',
        shopName: a.shopName || '',
        territory: a.territory || '',
        commissionType: a.commissionType,
        commissionRate: Number(a.commissionRate || 0),
        monthlyTargetUnits: a.monthlyTargetUnits,
        payoutPhone: a.payoutPhone || a.phone,
        notes: a.notes || '',
        createdAt: a.createdAt,
        branch: a.branch || null,
        hasLoginAccount: Boolean(a.employeeId),
        loginEmail: a.employee?.user?.email || null,
        customerCount: a._count.customers,
        totalDeals,
        thisMonthDeals,
        targetProgressPercent,
        totalFinancedVolumeTZS,
        portfolioHealth,
        pendingCommissionTZS,
        approvedCommissionTZS,
        payableCommissionTZS: payableTZS,
        paidCommissionTZS
      };
    });

    const overallHealth = computeAgentPortfolioHealth(allPortfolioStatuses);

    return reply.send({
      agents: enriched,
      summary: {
        totalAgents: enriched.length,
        activeAgents: enriched.filter((a) => a.status === 'ACTIVE').length,
        dealerShops: enriched.filter((a) => a.agentType === 'DEALER_SHOP').length,
        monthlyDeals: totalMonthlyDeals,
        overallHealthPercent: overallHealth.healthPercent,
        overallAtRiskDeals: overallHealth.atRiskCount,
        totalPayableCommissionTZS,
        totalPaidCommissionTZS
      }
    });
  });

  // Commission ledger across tenant
  server.get<{
    Querystring: { fieldAgentId?: string; status?: string };
  }>('/commissions/ledger', {
    preHandler: [requirePermission('agents', 'read')],
    schema: {
      tags: ['Agents'],
      summary: 'List agent commissions ledger and payout status'
    }
  }, async (request, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const { fieldAgentId, status } = request.query;

    const where: any = { businessId };
    if (fieldAgentId && fieldAgentId !== 'ALL') where.fieldAgentId = fieldAgentId;
    if (status && status !== 'ALL') where.status = status as CommissionStatus;

    const rows = await prisma.agentCommission.findMany({
      where,
      include: {
        fieldAgent: {
          select: {
            id: true,
            agentCode: true,
            firstName: true,
            lastName: true,
            agentType: true,
            payoutPhone: true,
            phone: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 200
    });

    const commissions = rows.map((c) => ({
      id: c.id,
      fieldAgentId: c.fieldAgentId,
      agent: c.fieldAgent,
      entryType: c.entryType,
      dealAmountTZS: Number(c.dealAmountTZS || 0),
      commissionAmountTZS: Number(c.commissionAmountTZS || 0),
      status: c.status,
      paymentReference: c.paymentReference || null,
      financingAgreementId: c.financingAgreementId || null,
      rentalAgreementId: c.rentalAgreementId || null,
      deviceId: c.deviceId || null,
      notes: c.notes || '',
      approvedAt: c.approvedAt,
      paidAt: c.paidAt,
      createdAt: c.createdAt
    }));

    const totals = commissions.reduce(
      (acc, c) => {
        if (c.status === 'PENDING') acc.pendingTZS += c.commissionAmountTZS;
        else if (c.status === 'APPROVED') acc.approvedTZS += c.commissionAmountTZS;
        else if (c.status === 'PAID') acc.paidTZS += c.commissionAmountTZS;
        return acc;
      },
      { pendingTZS: 0, approvedTZS: 0, paidTZS: 0 }
    );

    return reply.send({ commissions, totals });
  });

  // Get single agent detailed profile
  server.get<{ Params: { agentId: string } }>('/:agentId', {
    preHandler: [requirePermission('agents', 'read')],
    schema: {
      tags: ['Agents'],
      summary: 'Get detailed field agent performance, borrowers, agreements, and commissions'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const { agentId } = request.params;

    const agent = await prisma.fieldAgent.findFirst({
      where: { id: agentId, businessId },
      include: {
        branch: { select: { id: true, name: true } },
        customers: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: { id: true, firstName: true, lastName: true, phone: true, city: true, createdAt: true }
        },
        financingAgreements: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            customer: { select: { firstName: true, lastName: true, phone: true } },
            device: { select: { serialNumber: true, manufacturer: true, model: true, status: true } }
          }
        },
        rentalAgreements: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            customer: { select: { firstName: true, lastName: true, phone: true } },
            device: { select: { serialNumber: true, manufacturer: true, model: true, status: true } }
          }
        },
        commissions: {
          orderBy: { createdAt: 'desc' },
          take: 50
        }
      }
    });

    if (!agent) {
      return reply.status(404).send({ error: 'AGENT_NOT_FOUND', message: 'Agent not found' });
    }

    const statuses = [
      ...agent.financingAgreements.map((f) => String(f.status)),
      ...agent.rentalAgreements.map((r) => String(r.status))
    ];

    return reply.send({
      agent: {
        ...agent,
        commissionRate: Number(agent.commissionRate || 0),
        portfolioHealth: computeAgentPortfolioHealth(statuses),
        financingAgreements: agent.financingAgreements.map((f) => ({
          ...f,
          totalContractualTZS: Number(f.totalContractualTZS || 0),
          purchasePriceTZS: Number(f.purchasePriceTZS || 0),
          depositAmountTZS: Number(f.depositAmountTZS || 0),
          financedBalanceTZS: Number(f.financedBalanceTZS || 0)
        })),
        rentalAgreements: agent.rentalAgreements.map((r) => ({
          ...r,
          rentalPriceTZS: Number(r.rentalPriceTZS || 0),
          totalExpectedTZS: Number(r.totalExpectedTZS || 0)
        })),
        commissions: agent.commissions.map((c) => ({
          ...c,
          dealAmountTZS: Number(c.dealAmountTZS || 0),
          commissionAmountTZS: Number(c.commissionAmountTZS || 0)
        }))
      }
    });
  });

  // Create new organization / field agent (with optional dashboard login account)
  server.post('/', {
    preHandler: [requirePermission('agents', 'manage')],
    schema: {
      tags: ['Agents'],
      summary: 'Register a new field agent, dealer shop, sales rep, or recovery agent'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;

    const parse = CreateFieldAgentSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const data = parse.data;
    const cleanEmail = data.email ? data.email.toLowerCase() : null;

    if (data.branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: data.branchId, businessId },
        select: { id: true }
      });
      if (!branch) {
        return reply.status(400).send({ error: 'INVALID_BRANCH', message: 'Selected branch not found.' });
      }
    }

    if (data.createLoginAccount) {
      if (!cleanEmail) {
        return reply.status(400).send({
          error: 'EMAIL_REQUIRED',
          message: 'An email address is required to create a login account.'
        });
      }
      if (!data.password || data.password.length < 8) {
        return reply.status(400).send({
          error: 'PASSWORD_REQUIRED',
          message: 'A password of at least 8 characters is required to create a login account.'
        });
      }
      const existingUser = await prisma.user.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
        select: { id: true }
      });
      if (existingUser) {
        return reply.status(409).send({
          error: 'EMAIL_EXISTS',
          message: 'A user account with this email already exists.'
        });
      }
      await ensureDefaultTenantRoles(businessId);
    }

    // Generate or validate unique agentCode
    let agentCode = data.agentCode ? data.agentCode.toUpperCase() : null;
    if (agentCode) {
      const dup = await prisma.fieldAgent.findFirst({
        where: { businessId, agentCode },
        select: { id: true }
      });
      if (dup) {
        return reply.status(409).send({
          error: 'AGENT_CODE_EXISTS',
          message: `Agent code "${agentCode}" is already in use.`
        });
      }
    } else {
      const count = await prisma.fieldAgent.count({ where: { businessId } });
      let candidate = generateAgentCode(data.agentType as AgentTypeKey, count);
      let attempt = 1;
      while (
        await prisma.fieldAgent.findFirst({
          where: { businessId, agentCode: candidate },
          select: { id: true }
        })
      ) {
        candidate = generateAgentCode(data.agentType as AgentTypeKey, count + attempt);
        attempt += 1;
      }
      agentCode = candidate;
    }

    const passwordHash = data.createLoginAccount && data.password
      ? await bcrypt.hash(data.password, 12)
      : null;

    const created = await prisma.$transaction(async (tx) => {
      let employeeId: string | null = null;

      if (data.createLoginAccount && cleanEmail && passwordHash) {
        const user = await tx.user.create({
          data: {
            email: cleanEmail,
            phone: data.phone,
            passwordHash,
            role: UserRole.BUSINESS_EMPLOYEE,
            isActive: data.status === 'ACTIVE'
          }
        });

        const emp = await tx.employee.create({
          data: {
            userId: user.id,
            businessId,
            branchId: data.branchId || null,
            firstName: data.firstName,
            lastName: data.lastName,
            position:
              data.agentType === 'DEALER_SHOP'
                ? 'Dealer Shop Partner'
                : data.agentType === 'RECOVERY_AGENT'
                ? 'Recovery Agent'
                : data.agentType === 'SALES_REP'
                ? 'Sales Representative'
                : 'Field Agent',
            isActive: data.status === 'ACTIVE'
          }
        });

        const agentRole = await tx.role.findFirst({
          where: { businessId, name: { equals: 'Field Agent', mode: 'insensitive' } },
          select: { id: true }
        });
        if (agentRole) {
          await tx.employeeRole.create({
            data: { employeeId: emp.id, roleId: agentRole.id, grantedBy: caller?.sub || null }
          });
        }

        employeeId = emp.id;
      }

      return tx.fieldAgent.create({
        data: {
          businessId,
          branchId: data.branchId || null,
          employeeId,
          agentCode: agentCode!,
          agentType: data.agentType as FieldAgentType,
          status: data.status as FieldAgentStatus,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          email: cleanEmail,
          nationalId: data.nationalId || null,
          shopName: data.shopName || null,
          territory: data.territory || null,
          commissionType: data.commissionType as CommissionType,
          commissionRate: data.commissionRate,
          monthlyTargetUnits: data.monthlyTargetUnits,
          payoutPhone: data.payoutPhone || data.phone,
          notes: data.notes || null
        },
        include: { branch: { select: { id: true, name: true } } }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'FieldAgent',
      resourceId: created.id,
      changes: {
        after: {
          agentCode: created.agentCode,
          agentType: created.agentType,
          territory: created.territory,
          hasLoginAccount: Boolean(created.employeeId)
        }
      }
    });

    return reply.status(201).send({
      agent: { ...created, commissionRate: Number(created.commissionRate || 0) }
    });
  });

  // Update agent
  server.patch<{ Params: { agentId: string } }>('/:agentId', {
    preHandler: [requirePermission('agents', 'manage')],
    schema: {
      tags: ['Agents'],
      summary: 'Update field agent details, territory, status, targets, or commission plan'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { agentId } = request.params;

    const parse = UpdateFieldAgentSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.fieldAgent.findFirst({
      where: { id: agentId, businessId },
      include: { employee: { select: { id: true, userId: true } } }
    });
    if (!existing) {
      return reply.status(404).send({ error: 'AGENT_NOT_FOUND', message: 'Agent not found' });
    }

    if (parse.data.branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: parse.data.branchId, businessId },
        select: { id: true }
      });
      if (!branch) {
        return reply.status(400).send({ error: 'INVALID_BRANCH', message: 'Selected branch not found.' });
      }
    }

    const nextCode = parse.data.agentCode ? parse.data.agentCode.toUpperCase() : undefined;
    if (nextCode && nextCode !== existing.agentCode) {
      const dup = await prisma.fieldAgent.findFirst({
        where: { businessId, agentCode: nextCode, id: { not: agentId } },
        select: { id: true }
      });
      if (dup) {
        return reply.status(409).send({ error: 'AGENT_CODE_EXISTS', message: `Agent code "${nextCode}" already exists.` });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const agent = await tx.fieldAgent.update({
        where: { id: agentId },
        data: {
          ...(nextCode !== undefined && { agentCode: nextCode }),
          ...(parse.data.agentType !== undefined && { agentType: parse.data.agentType as FieldAgentType }),
          ...(parse.data.status !== undefined && { status: parse.data.status as FieldAgentStatus }),
          ...(parse.data.firstName !== undefined && { firstName: parse.data.firstName }),
          ...(parse.data.lastName !== undefined && { lastName: parse.data.lastName }),
          ...(parse.data.phone !== undefined && { phone: parse.data.phone }),
          ...(parse.data.email !== undefined && { email: parse.data.email ? parse.data.email.toLowerCase() : null }),
          ...(parse.data.nationalId !== undefined && { nationalId: parse.data.nationalId || null }),
          ...(parse.data.shopName !== undefined && { shopName: parse.data.shopName || null }),
          ...(parse.data.territory !== undefined && { territory: parse.data.territory || null }),
          ...(parse.data.branchId !== undefined && { branchId: parse.data.branchId }),
          ...(parse.data.commissionType !== undefined && { commissionType: parse.data.commissionType as CommissionType }),
          ...(parse.data.commissionRate !== undefined && { commissionRate: parse.data.commissionRate }),
          ...(parse.data.monthlyTargetUnits !== undefined && { monthlyTargetUnits: parse.data.monthlyTargetUnits }),
          ...(parse.data.payoutPhone !== undefined && { payoutPhone: parse.data.payoutPhone || null }),
          ...(parse.data.notes !== undefined && { notes: parse.data.notes || null })
        },
        include: { branch: { select: { id: true, name: true } } }
      });

      // Keep linked login status in sync
      if (parse.data.status !== undefined && existing.employee) {
        const isActive = parse.data.status === 'ACTIVE';
        await tx.employee.update({ where: { id: existing.employee.id }, data: { isActive } });
        await tx.user.update({ where: { id: existing.employee.userId }, data: { isActive } });
        if (!isActive) {
          await tx.refreshToken.updateMany({
            where: { userId: existing.employee.userId, revokedAt: null },
            data: { revokedAt: new Date() }
          });
        }
      }

      return agent;
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action:
        parse.data.status === 'SUSPENDED' || parse.data.status === 'TERMINATED'
          ? AuditAction.SUSPEND
          : AuditAction.UPDATE,
      resource: 'FieldAgent',
      resourceId: agentId,
      changes: { after: parse.data }
    });

    return reply.send({
      agent: { ...updated, commissionRate: Number(updated.commissionRate || 0) }
    });
  });

  // Deactivate / suspend agent safely (preserves attribution history)
  server.delete<{ Params: { agentId: string } }>('/:agentId', {
    preHandler: [requirePermission('agents', 'manage')],
    schema: {
      tags: ['Agents'],
      summary: 'Suspend/deactivate a field agent without losing historical deal attribution'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { agentId } = request.params;

    const existing = await prisma.fieldAgent.findFirst({
      where: { id: agentId, businessId },
      include: { employee: { select: { id: true, userId: true } } }
    });
    if (!existing) {
      return reply.status(404).send({ error: 'AGENT_NOT_FOUND', message: 'Agent not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.fieldAgent.update({
        where: { id: agentId },
        data: { status: FieldAgentStatus.TERMINATED }
      });
      if (existing.employee) {
        await tx.employee.update({ where: { id: existing.employee.id }, data: { isActive: false } });
        await tx.user.update({ where: { id: existing.employee.userId }, data: { isActive: false } });
        await tx.refreshToken.updateMany({
          where: { userId: existing.employee.userId, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.SUSPEND,
      resource: 'FieldAgent',
      resourceId: agentId,
      metadata: { agentCode: existing.agentCode }
    });

    return reply.send({ status: 'TERMINATED', id: agentId });
  });

  // Record manual bonus, clawback, or adjustment
  server.post<{ Params: { agentId: string } }>('/:agentId/commissions', {
    preHandler: [requirePermission('agents', 'commissions')],
    schema: {
      tags: ['Agents'],
      summary: 'Record a manual bonus, clawback, or adjustment commission entry'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { agentId } = request.params;

    const parse = ManualCommissionSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const agent = await prisma.fieldAgent.findFirst({ where: { id: agentId, businessId } });
    if (!agent) {
      return reply.status(404).send({ error: 'AGENT_NOT_FOUND', message: 'Agent not found' });
    }

    const isClawback = parse.data.entryType === 'CLAWBACK';
    const signedAmount = isClawback ? -Math.abs(parse.data.amountTZS) : Math.abs(parse.data.amountTZS);

    const entry = await prisma.agentCommission.create({
      data: {
        businessId,
        fieldAgentId: agentId,
        entryType: parse.data.entryType,
        dealAmountTZS: 0,
        commissionAmountTZS: signedAmount,
        status: isClawback ? CommissionStatus.CLAWBACK : CommissionStatus.APPROVED,
        approvedBy: caller?.sub || null,
        approvedAt: new Date(),
        notes: parse.data.notes || null
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'AgentCommission',
      resourceId: entry.id,
      metadata: { agentCode: agent.agentCode, entryType: parse.data.entryType, amountTZS: signedAmount }
    });

    return reply.status(201).send({
      commission: {
        ...entry,
        dealAmountTZS: Number(entry.dealAmountTZS || 0),
        commissionAmountTZS: Number(entry.commissionAmountTZS || 0)
      }
    });
  });

  // Update commission status (Approve / Mark Paid / Clawback)
  server.patch<{ Params: { commissionId: string } }>('/commissions/:commissionId/status', {
    preHandler: [requirePermission('agents', 'commissions')],
    schema: {
      tags: ['Agents'],
      summary: 'Approve, mark paid, or clawback a commission entry'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { commissionId } = request.params;

    const parse = CommissionStatusSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.agentCommission.findFirst({
      where: { id: commissionId, businessId }
    });
    if (!existing) {
      return reply.status(404).send({ error: 'COMMISSION_NOT_FOUND', message: 'Commission record not found' });
    }

    const updated = await prisma.agentCommission.update({
      where: { id: commissionId },
      data: {
        status: parse.data.status as CommissionStatus,
        ...(parse.data.paymentReference !== undefined && {
          paymentReference: parse.data.paymentReference || null
        }),
        ...(parse.data.notes !== undefined && { notes: parse.data.notes || null }),
        ...(parse.data.status === 'APPROVED' && {
          approvedBy: caller?.sub || null,
          approvedAt: new Date()
        }),
        ...(parse.data.status === 'PAID' && {
          paidAt: new Date(),
          approvedBy: existing.approvedBy || caller?.sub || null,
          approvedAt: existing.approvedAt || new Date()
        })
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'AgentCommission',
      resourceId: commissionId,
      metadata: { nextStatus: parse.data.status, paymentReference: parse.data.paymentReference }
    });

    return reply.send({
      commission: {
        ...updated,
        dealAmountTZS: Number(updated.dealAmountTZS || 0),
        commissionAmountTZS: Number(updated.commissionAmountTZS || 0)
      }
    });
  });

  // Watu Front Officer 1-Step Field Onboarding & Financing Desk
  server.post<{ Params: { agentId: string } }>('/:agentId/quick-onboard', {
    preHandler: [requirePermission('financing', 'create')],
    schema: {
      tags: ['Agents'],
      summary: '1-step Watu-style field sale: register customer (optional) + create HP contract + auto-accrue agent commission'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { agentId } = request.params;

    const parse = QuickOnboardSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const data = parse.data;
    const agent = await prisma.fieldAgent.findFirst({ where: { id: agentId, businessId } });
    if (!agent) {
      return reply.status(404).send({ error: 'AGENT_NOT_FOUND', message: 'Agent not found' });
    }
    if (agent.status !== FieldAgentStatus.ACTIVE) {
      return reply.status(400).send({
        error: 'AGENT_INACTIVE',
        message: 'Only active agents can originate new financed sales.'
      });
    }

    const device = await prisma.device.findFirst({ where: { id: data.deviceId, businessId } });
    if (!device) {
      return reply.status(404).send({ error: 'DEVICE_NOT_FOUND', message: 'Device not found' });
    }
    if (device.status !== DeviceStatus.AVAILABLE && device.status !== DeviceStatus.PENDING_ENROLLMENT) {
      return reply.status(400).send({
        error: 'DEVICE_UNAVAILABLE',
        message: `Device is currently ${device.status} and cannot be financed.`
      });
    }

    if (!data.customerId && !data.newCustomer) {
      return reply.status(400).send({
        error: 'CUSTOMER_REQUIRED',
        message: 'Select an existing borrower or provide new customer KYC details.'
      });
    }

    if (data.downPaymentTZS >= data.totalAmountTZS) {
      return reply.status(400).send({
        error: 'INVALID_DOWN_PAYMENT',
        message: 'Down payment must be less than total device price.'
      });
    }

    const agreementNumber = await generateAgreementNumber(businessId, 'HP');
    const principalToFinance = data.totalAmountTZS - data.downPaymentTZS;
    const instalmentAmount = Math.round(principalToFinance / data.instalmentCount);
    const startDate = data.startDate ? new Date(data.startDate) : new Date();
    const instalmentDates = calculateInstalmentDates(
      startDate,
      data.paymentFrequency as PaymentFrequency,
      data.instalmentCount
    );

    const commissionAmount = calculateAgentCommission(
      agent.commissionType,
      Number(agent.commissionRate || 0),
      data.totalAmountTZS
    );

    const result = await prisma.$transaction(async (tx) => {
      let customerRecord: any;

      if (data.customerId) {
        customerRecord = await tx.customer.findFirst({
          where: { id: data.customerId, businessId }
        });
        if (!customerRecord) {
          throw Object.assign(new Error('Selected customer not found'), { statusCode: 404 });
        }
      } else if (data.newCustomer) {
        customerRecord = await tx.customer.create({
          data: {
            businessId,
            fieldAgentId: agent.id,
            firstName: data.newCustomer.firstName,
            lastName: data.newCustomer.lastName,
            phone: data.newCustomer.phone,
            email: data.newCustomer.email || null,
            nationalId: data.newCustomer.idNumber,
            address: data.newCustomer.address || null,
            city: data.newCustomer.city || null
          }
        });
      }

      const schedule = await tx.paymentSchedule.create({ data: {} });

      const agreement = await tx.financingAgreement.create({
        data: {
          agreementNumber,
          businessId,
          branchId: agent.branchId || device.branchId,
          fieldAgentId: agent.id,
          customerId: customerRecord.id,
          deviceId: device.id,
          purchasePriceTZS: data.totalAmountTZS,
          depositAmountTZS: data.downPaymentTZS,
          financedBalanceTZS: principalToFinance,
          financingChargesTZS: 0,
          totalContractualTZS: data.totalAmountTZS,
          instalmentAmountTZS: instalmentAmount,
          paymentFrequency: data.paymentFrequency as PaymentFrequency,
          startDate,
          expectedCompletionDate: instalmentDates[instalmentDates.length - 1],
          gracePeriodDays: data.gracePeriodDays,
          lateFeeAmountTZS: 0,
          ownershipTransferConditions: { allInstalmentsRequired: true, noOutstandingCharges: true },
          status: 'ACTIVE',
          paymentSchedule: { connect: { id: schedule.id } }
        }
      });

      const instalmentRows = instalmentDates.map((dueDate, idx) => ({
        scheduleId: schedule.id,
        financingAgreementId: agreement.id,
        instalmentNumber: idx + 1,
        dueDate,
        principalAmountTZS: instalmentAmount,
        chargesAmountTZS: 0,
        totalAmountTZS: instalmentAmount,
        paidAmountTZS: 0
      }));
      await tx.instalment.createMany({ data: instalmentRows });

      await tx.device.update({
        where: { id: device.id },
        data: {
          status: DeviceStatus.ACTIVE,
          currentCustomerId: customerRecord.id,
          currentAgreementId: agreement.id,
          currentAgreementType: 'HIRE_PURCHASE'
        }
      });

      const commission =
        commissionAmount > 0
          ? await tx.agentCommission.create({
              data: {
                businessId,
                fieldAgentId: agent.id,
                financingAgreementId: agreement.id,
                deviceId: device.id,
                entryType: 'SALE',
                dealAmountTZS: data.totalAmountTZS,
                commissionAmountTZS: commissionAmount,
                status: CommissionStatus.PENDING,
                notes: `Auto-accrued from HP agreement ${agreementNumber}`
              }
            })
          : null;

      return { customer: customerRecord, agreement, commission };
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'FinancingAgreement',
      resourceId: result.agreement.id,
      metadata: {
        via: 'AGENT_QUICK_ONBOARD',
        agentCode: agent.agentCode,
        agreementNumber,
        commissionAmountTZS: commissionAmount
      }
    });

    return reply.status(201).send({
      customer: result.customer,
      agreement: {
        ...result.agreement,
        purchasePriceTZS: Number(result.agreement.purchasePriceTZS || 0),
        depositAmountTZS: Number(result.agreement.depositAmountTZS || 0),
        financedBalanceTZS: Number(result.agreement.financedBalanceTZS || 0),
        totalContractualTZS: Number(result.agreement.totalContractualTZS || 0),
        instalmentAmountTZS: Number(result.agreement.instalmentAmountTZS || 0)
      },
      commission: result.commission
        ? {
            ...result.commission,
            dealAmountTZS: Number(result.commission.dealAmountTZS || 0),
            commissionAmountTZS: Number(result.commission.commissionAmountTZS || 0)
          }
        : null
    });
  });
}
