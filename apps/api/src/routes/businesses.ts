// Business Profile & Tenant Configuration Routes
// Multi-tenant business administration (aligned with Prisma Business model)

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { AuditAction } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { auditLog } from '../services/audit.js';
import { requirePermission } from '../middleware/permissions.js';

const UpdateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(6).max(40).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(100).optional(),
  registrationNumber: z.string().trim().max(100).optional().nullable(),
  taxNumber: z.string().trim().max(100).optional().nullable(),
  logoUrl: z.string().trim().url().optional().nullable().or(z.literal(''))
});

export async function businessRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // Get current business profile + subscription quota & usage counts
  server.get('/me', {
    preHandler: [requirePermission('settings', 'read')],
    schema: {
      tags: ['Business'],
      summary: 'Get current tenant business profile, subscription plan, and usage counts'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    if (!businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'No business context associated with user' });
    }

    const business = await prisma.business.findUnique({
      where: { id: businessId },
      include: {
        branches: { orderBy: { createdAt: 'asc' } },
        subscription: {
          include: {
            plan: true
          }
        },
        _count: {
          select: {
            devices: true,
            employees: true,
            customers: true,
            branches: true
          }
        }
      }
    });

    if (!business) {
      return reply.status(404).send({ error: 'BUSINESS_NOT_FOUND', message: 'Business record not found' });
    }

    return reply.send({ business });
  });

  // Update business profile
  server.patch('/me', {
    preHandler: [requirePermission('settings', 'manage')],
    schema: {
      tags: ['Business'],
      summary: 'Update current tenant business profile'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    if (!businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'No business context' });
    }

    const parse = UpdateBusinessSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const { logoUrl, registrationNumber, taxNumber, address, city, ...rest } = parse.data;
    const updateData: any = { ...rest };
    if (logoUrl !== undefined) updateData.logoUrl = logoUrl ? logoUrl : null;
    if (registrationNumber !== undefined) updateData.registrationNumber = registrationNumber ? registrationNumber : null;
    if (taxNumber !== undefined) updateData.taxNumber = taxNumber ? taxNumber : null;
    if (address !== undefined) updateData.address = address ? address : null;
    if (city !== undefined) updateData.city = city ? city : null;

    const updated = await prisma.business.update({
      where: { id: businessId },
      data: updateData,
      include: {
        branches: { orderBy: { createdAt: 'asc' } },
        subscription: { include: { plan: true } },
        _count: {
          select: {
            devices: true,
            employees: true,
            customers: true,
            branches: true
          }
        }
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'Business',
      resourceId: businessId,
      changes: { after: updateData }
    });

    return reply.send({ business: updated });
  });
}
