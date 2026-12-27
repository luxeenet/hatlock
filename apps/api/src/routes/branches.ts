// Branch Management Routes
// Allows businesses to create, list, edit, and remove store branches for physical inventory allocation

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { AuditAction } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { auditLog } from '../services/audit.js';
import { requirePermission } from '../middleware/permissions.js';

const BranchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(250).optional(),
  phone: z.string().trim().max(40).optional(),
  isActive: z.boolean().optional()
});

const BranchUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().max(250).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  isActive: z.boolean().optional()
});

export async function branchRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // List branches
  server.get('/', {
    preHandler: [requirePermission('branches', 'read')],
    schema: {
      tags: ['Branches'],
      summary: 'List all branches for current tenant'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const branches = await prisma.branch.findMany({
      where: { businessId },
      include: {
        _count: {
          select: { devices: true, employees: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return reply.send({ branches });
  });

  // Create branch
  server.post('/', {
    preHandler: [requirePermission('branches', 'manage')],
    schema: {
      tags: ['Branches'],
      summary: 'Create a new branch'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const parse = BranchCreateSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const branch = await prisma.branch.create({
      data: {
        name: parse.data.name,
        address: parse.data.address || null,
        phone: parse.data.phone || null,
        isActive: parse.data.isActive ?? true,
        businessId
      },
      include: {
        _count: { select: { devices: true, employees: true } }
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'Branch',
      resourceId: branch.id,
      changes: { after: { name: branch.name, address: branch.address, phone: branch.phone } }
    });

    return reply.status(201).send({ branch });
  });

  // Update branch
  server.patch<{ Params: { branchId: string } }>('/:branchId', {
    preHandler: [requirePermission('branches', 'manage')],
    schema: {
      tags: ['Branches'],
      summary: 'Update branch name, address, phone, or active status'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { branchId } = request.params;

    const parse = BranchUpdateSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.branch.findFirst({
      where: { id: branchId, businessId }
    });
    if (!existing) {
      return reply.status(404).send({ error: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
    }

    const branch = await prisma.branch.update({
      where: { id: branchId },
      data: {
        ...(parse.data.name !== undefined && { name: parse.data.name }),
        ...(parse.data.address !== undefined && { address: parse.data.address || null }),
        ...(parse.data.phone !== undefined && { phone: parse.data.phone || null }),
        ...(parse.data.isActive !== undefined && { isActive: parse.data.isActive })
      },
      include: {
        _count: { select: { devices: true, employees: true } }
      }
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'Branch',
      resourceId: branch.id,
      changes: { after: parse.data }
    });

    return reply.send({ branch });
  });

  // Delete branch
  server.delete<{ Params: { branchId: string } }>('/:branchId', {
    preHandler: [requirePermission('branches', 'manage')],
    schema: {
      tags: ['Branches'],
      summary: 'Delete a branch if no devices are assigned'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { branchId } = request.params;

    const existing = await prisma.branch.findFirst({
      where: { id: branchId, businessId }
    });
    if (!existing) {
      return reply.status(404).send({ error: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
    }

    const deviceCount = await prisma.device.count({ where: { branchId, businessId } });
    if (deviceCount > 0) {
      return reply.status(400).send({
        error: 'BRANCH_NOT_EMPTY',
        message: `Cannot delete branch with ${deviceCount} assigned device(s). Reassign them first.`
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.employee.updateMany({
        where: { branchId, businessId },
        data: { branchId: null }
      });
      await tx.branch.delete({ where: { id: branchId } });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.DELETE,
      resource: 'Branch',
      resourceId: branchId,
      metadata: { deletedName: existing.name }
    });

    return reply.send({ status: 'DELETED', id: branchId });
  });
}
