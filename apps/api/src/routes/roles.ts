// Custom Roles & Granular Permissions Routes
// Multi-tenant RBAC management allowing businesses to tailor staff/agent access matrices

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { AuditAction } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { auditLog } from '../services/audit.js';
import {
  PERMISSION_CATALOG,
  VALID_PERMISSION_SET,
  getGroupedPermissionCatalog,
  ensurePermissionCatalog,
  ensureDefaultTenantRoles
} from '../services/permissions.js';
import { requirePermission } from '../middleware/permissions.js';

const CreateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).optional().nullable(),
  permissions: z.array(z.string()).default([])
});

const UpdateRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(240).optional().nullable(),
  permissions: z.array(z.string()).optional()
});

export async function roleRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // Return full grouped permission catalog
  server.get('/permissions', {
    preHandler: [requirePermission('roles', 'read')],
    schema: {
      tags: ['Roles & Permissions'],
      summary: 'List full canonical permission catalog grouped by module'
    }
  }, async (_request: FastifyRequest, reply: FastifyReply) => {
    return reply.send({
      catalog: PERMISSION_CATALOG,
      groups: getGroupedPermissionCatalog()
    });
  });

  // List custom roles for current tenant (seeds 5 useful templates if none exist)
  server.get('/', {
    preHandler: [requirePermission('roles', 'read')],
    schema: {
      tags: ['Roles & Permissions'],
      summary: 'List custom roles and their assigned permissions for the current tenant'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    if (!businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'No business context' });
    }

    await ensureDefaultTenantRoles(businessId);

    const roles = await prisma.role.findMany({
      where: { businessId },
      include: {
        permissions: {
          include: {
            permission: {
              select: { resource: true, action: true }
            }
          }
        },
        _count: {
          select: { employees: true }
        }
      },
      orderBy: { createdAt: 'asc' }
    });

    const formatted = roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      isSystem: r.isSystem,
      permissions: r.permissions
        .map((rp) => `${rp.permission.resource}:${rp.permission.action}`)
        .sort(),
      employeeCount: r._count.employees,
      createdAt: r.createdAt
    }));

    return reply.send({ roles: formatted });
  });

  // Create custom role
  server.post('/', {
    preHandler: [requirePermission('roles', 'manage')],
    schema: {
      tags: ['Roles & Permissions'],
      summary: 'Create a custom tenant role with selected granular permissions'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;

    const parse = CreateRoleSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.role.findFirst({
      where: {
        businessId,
        name: { equals: parse.data.name, mode: 'insensitive' }
      }
    });

    if (existing) {
      return reply.status(409).send({
        error: 'ROLE_EXISTS',
        message: `A role named "${parse.data.name}" already exists.`
      });
    }

    const validKeys = Array.from(
      new Set(parse.data.permissions.filter((k) => VALID_PERMISSION_SET.has(k)))
    );

    const permMap = await ensurePermissionCatalog();

    const created = await prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          name: parse.data.name,
          description: parse.data.description || null,
          businessId,
          isSystem: false
        }
      });

      const rpData = validKeys
        .map((key) => permMap.get(key))
        .filter((id): id is string => Boolean(id))
        .map((permissionId) => ({
          roleId: role.id,
          permissionId
        }));

      if (rpData.length > 0) {
        await tx.rolePermission.createMany({
          data: rpData,
          skipDuplicates: true
        });
      }

      return role;
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'Role',
      resourceId: created.id,
      changes: { after: { name: created.name, permissionCount: validKeys.length, permissions: validKeys } }
    });

    return reply.status(201).send({
      role: {
        id: created.id,
        name: created.name,
        description: created.description || '',
        isSystem: created.isSystem,
        permissions: validKeys.sort(),
        employeeCount: 0,
        createdAt: created.createdAt
      }
    });
  });

  // Update custom role
  server.patch<{ Params: { roleId: string } }>('/:roleId', {
    preHandler: [requirePermission('roles', 'manage')],
    schema: {
      tags: ['Roles & Permissions'],
      summary: 'Update custom role name, description, or permission matrix'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { roleId } = request.params;

    const parse = UpdateRoleSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const role = await prisma.role.findFirst({
      where: { id: roleId, businessId },
      include: { _count: { select: { employees: true } } }
    });

    if (!role) {
      return reply.status(404).send({ error: 'ROLE_NOT_FOUND', message: 'Role not found' });
    }

    if (parse.data.name && parse.data.name.toLowerCase() !== role.name.toLowerCase()) {
      const duplicate = await prisma.role.findFirst({
        where: {
          businessId,
          id: { not: roleId },
          name: { equals: parse.data.name, mode: 'insensitive' }
        }
      });
      if (duplicate) {
        return reply.status(409).send({
          error: 'ROLE_EXISTS',
          message: `Another role named "${parse.data.name}" already exists.`
        });
      }
    }

    const validKeys = parse.data.permissions
      ? Array.from(new Set(parse.data.permissions.filter((k) => VALID_PERMISSION_SET.has(k)))).sort()
      : undefined;

    const permMap = validKeys !== undefined ? await ensurePermissionCatalog() : null;

    const updated = await prisma.$transaction(async (tx) => {
      const nextRole = await tx.role.update({
        where: { id: roleId },
        data: {
          ...(parse.data.name !== undefined && { name: parse.data.name }),
          ...(parse.data.description !== undefined && { description: parse.data.description || null })
        }
      });

      if (validKeys !== undefined && permMap) {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        const rpData = validKeys
          .map((key) => permMap.get(key))
          .filter((id): id is string => Boolean(id))
          .map((permissionId) => ({
            roleId,
            permissionId
          }));
        if (rpData.length > 0) {
          await tx.rolePermission.createMany({ data: rpData, skipDuplicates: true });
        }
      }

      return nextRole;
    });

    const refreshedPerms = await prisma.rolePermission.findMany({
      where: { roleId },
      include: { permission: { select: { resource: true, action: true } } }
    });

    const finalPerms = refreshedPerms
      .map((rp) => `${rp.permission.resource}:${rp.permission.action}`)
      .sort();

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.UPDATE,
      resource: 'Role',
      resourceId: roleId,
      changes: { after: { name: updated.name, permissionCount: finalPerms.length } }
    });

    return reply.send({
      role: {
        id: updated.id,
        name: updated.name,
        description: updated.description || '',
        isSystem: updated.isSystem,
        permissions: finalPerms,
        employeeCount: role._count.employees,
        createdAt: updated.createdAt
      }
    });
  });

  // Delete custom role
  server.delete<{ Params: { roleId: string } }>('/:roleId', {
    preHandler: [requirePermission('roles', 'manage')],
    schema: {
      tags: ['Roles & Permissions'],
      summary: 'Delete a non-system custom tenant role'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { roleId } = request.params;

    const role = await prisma.role.findFirst({
      where: { id: roleId, businessId }
    });

    if (!role) {
      return reply.status(404).send({ error: 'ROLE_NOT_FOUND', message: 'Role not found' });
    }

    if (role.isSystem) {
      return reply.status(400).send({
        error: 'SYSTEM_ROLE',
        message: 'System roles cannot be deleted.'
      });
    }

    await prisma.role.delete({ where: { id: roleId } });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.DELETE,
      resource: 'Role',
      resourceId: roleId,
      metadata: { deletedName: role.name }
    });

    return reply.send({ status: 'DELETED', id: roleId });
  });
}
