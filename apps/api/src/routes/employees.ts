// Employee & Field Agent Management Routes
// Full multi-tenant staff lifecycle with custom role assignments & granular RBAC

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { AuditAction, UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { auditLog } from '../services/audit.js';
import { evaluatePermissions, ensureDefaultTenantRoles } from '../services/permissions.js';
import { requirePermission } from '../middleware/permissions.js';

const optionalBranchIdSchema = z
  .union([z.string().uuid(), z.literal(''), z.null()])
  .optional()
  .transform((val) => (val ? val : null));

const CreateEmployeeSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().transform((e) => e.toLowerCase()),
  password: z.string().min(8).max(128),
  position: z.string().trim().max(100).optional(),
  role: z.enum(['BUSINESS_ADMIN', 'BUSINESS_EMPLOYEE']).default('BUSINESS_EMPLOYEE'),
  branchId: optionalBranchIdSchema,
  phone: z.string().trim().max(40).optional(),
  customRoleIds: z.array(z.string().uuid()).optional().default([])
});

const UpdateEmployeeSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  position: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  role: z.enum(['BUSINESS_ADMIN', 'BUSINESS_EMPLOYEE']).optional(),
  branchId: optionalBranchIdSchema,
  isActive: z.boolean().optional(),
  customRoleIds: z.array(z.string().uuid()).optional(),
  newPassword: z.string().min(8).max(128).optional()
});

function formatEmployeeRecord(emp: any) {
  const customRoles = (emp.roles || []).map((er: any) => ({
    id: er.role.id,
    name: er.role.name,
    description: er.role.description || ''
  }));

  const customPermKeys: string[] = [];
  for (const er of emp.roles || []) {
    for (const rp of er.role.permissions || []) {
      customPermKeys.push(`${rp.permission.resource}:${rp.permission.action}`);
    }
  }

  const evaluated = evaluatePermissions(emp.user.role, customPermKeys);
  const active = Boolean(emp.isActive && emp.user.isActive);

  return {
    id: emp.id,
    userId: emp.userId,
    firstName: emp.firstName,
    lastName: emp.lastName,
    position: emp.position || (emp.user.role === 'BUSINESS_OWNER' ? 'Business Owner' : 'Team Member'),
    email: emp.user.email,
    role: emp.user.role,
    phone: emp.user.phone || '',
    isActive: active,
    createdAt: emp.createdAt,
    lastLoginAt: emp.user.lastLoginAt || null,
    branch: emp.branch || null,
    customRoles,
    effectivePermissions: evaluated.permissions,
    isWildcardAccess: evaluated.isWildcard,
    // Backwards-compatible nested summary
    user: {
      id: emp.user.id,
      email: emp.user.email,
      role: emp.user.role,
      isActive: active
    }
  };
}

export async function employeeRoutes(server: FastifyInstance) {
  server.addHook('preHandler', server.authenticate);

  // List employees & agents for current tenant
  server.get('/', {
    preHandler: [requirePermission('employees', 'read')],
    schema: {
      tags: ['Employees'],
      summary: 'List employees and field agents for current business with assigned roles'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    if (!businessId) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'No business context' });
    }

    await ensureDefaultTenantRoles(businessId);

    const employees = await prisma.employee.findMany({
      where: { businessId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            phone: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true
          }
        },
        branch: { select: { id: true, name: true } },
        roles: {
          include: {
            role: {
              select: {
                id: true,
                name: true,
                description: true,
                permissions: {
                  select: {
                    permission: { select: { resource: true, action: true } }
                  }
                }
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return reply.send({ employees: employees.map(formatEmployeeRecord) });
  });

  // Create employee / field agent
  server.post('/', {
    preHandler: [requirePermission('employees', 'manage')],
    schema: {
      tags: ['Employees'],
      summary: 'Create a new employee or field agent account with custom role assignments'
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;

    const parse = CreateEmployeeSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: parse.data.email, mode: 'insensitive' } }
    });
    if (existing) {
      return reply.status(409).send({
        error: 'EMAIL_EXISTS',
        message: 'A user with this email address already exists.'
      });
    }

    // Validate branch belongs to tenant
    if (parse.data.branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: parse.data.branchId, businessId },
        select: { id: true }
      });
      if (!branch) {
        return reply.status(400).send({ error: 'INVALID_BRANCH', message: 'Selected branch does not belong to this workspace.' });
      }
    }

    // Validate custom roles belong to tenant
    const requestedRoleIds = Array.from(new Set(parse.data.customRoleIds || []));
    if (requestedRoleIds.length > 0) {
      const validRoles = await prisma.role.findMany({
        where: { id: { in: requestedRoleIds }, businessId },
        select: { id: true }
      });
      if (validRoles.length !== requestedRoleIds.length) {
        return reply.status(400).send({ error: 'INVALID_ROLE', message: 'One or more selected roles do not belong to this workspace.' });
      }
    }

    const passwordHash = await bcrypt.hash(parse.data.password, 12);

    const createdEmployee = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: parse.data.email,
          passwordHash,
          role: parse.data.role as UserRole,
          phone: parse.data.phone || null,
          isActive: true
        }
      });

      const emp = await tx.employee.create({
        data: {
          userId: user.id,
          businessId,
          branchId: parse.data.branchId || null,
          firstName: parse.data.firstName,
          lastName: parse.data.lastName,
          position: parse.data.position || 'Field Agent',
          isActive: true
        }
      });

      if (requestedRoleIds.length > 0) {
        await tx.employeeRole.createMany({
          data: requestedRoleIds.map((roleId) => ({
            employeeId: emp.id,
            roleId,
            grantedBy: caller?.sub || null
          })),
          skipDuplicates: true
        });
      }

      return tx.employee.findUnique({
        where: { id: emp.id },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              phone: true,
              isActive: true,
              lastLoginAt: true,
              createdAt: true
            }
          },
          branch: { select: { id: true, name: true } },
          roles: {
            include: {
              role: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                  permissions: {
                    select: {
                      permission: { select: { resource: true, action: true } }
                    }
                  }
                }
              }
            }
          }
        }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.CREATE,
      resource: 'Employee',
      resourceId: createdEmployee?.id,
      changes: {
        after: {
          email: parse.data.email,
          role: parse.data.role,
          position: parse.data.position || 'Field Agent',
          customRoleIds: requestedRoleIds
        }
      }
    });

    return reply.status(201).send({
      employee: createdEmployee ? formatEmployeeRecord(createdEmployee) : null
    });
  });

  // Update employee / agent profile, branch, password, status, or assigned roles
  server.patch<{ Params: { employeeId: string } }>('/:employeeId', {
    preHandler: [requirePermission('employees', 'manage')],
    schema: {
      tags: ['Employees'],
      summary: 'Update employee profile, branch, status, password, or assigned custom roles'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { employeeId } = request.params;

    const parse = UpdateEmployeeSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: 'VALIDATION_ERROR', details: parse.error.flatten() });
    }

    const existing = await prisma.employee.findFirst({
      where: { id: employeeId, businessId },
      include: { user: { select: { id: true, role: true, isActive: true, email: true } } }
    });

    if (!existing) {
      return reply.status(404).send({ error: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    const isProtectedRole =
      existing.user.role === UserRole.SUPER_ADMIN || existing.user.role === UserRole.BUSINESS_OWNER;

    if (parse.data.isActive === false) {
      if (existing.userId === caller?.sub) {
        return reply.status(400).send({ error: 'CANNOT_DEACTIVATE_SELF', message: 'You cannot suspend your own account.' });
      }
      if (isProtectedRole && caller?.role !== UserRole.SUPER_ADMIN) {
        return reply.status(403).send({ error: 'FORBIDDEN', message: 'Cannot suspend owner or super-admin accounts.' });
      }
    }

    if (parse.data.role && isProtectedRole && caller?.role !== UserRole.SUPER_ADMIN) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'Cannot downgrade owner or super-admin base role.' });
    }

    if (parse.data.branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: parse.data.branchId, businessId },
        select: { id: true }
      });
      if (!branch) {
        return reply.status(400).send({ error: 'INVALID_BRANCH', message: 'Selected branch does not belong to this workspace.' });
      }
    }

    const requestedRoleIds =
      parse.data.customRoleIds !== undefined
        ? Array.from(new Set(parse.data.customRoleIds))
        : undefined;

    if (requestedRoleIds && requestedRoleIds.length > 0) {
      const validRoles = await prisma.role.findMany({
        where: { id: { in: requestedRoleIds }, businessId },
        select: { id: true }
      });
      if (validRoles.length !== requestedRoleIds.length) {
        return reply.status(400).send({ error: 'INVALID_ROLE', message: 'One or more selected roles do not belong to this workspace.' });
      }
    }

    const newPasswordHash = parse.data.newPassword
      ? await bcrypt.hash(parse.data.newPassword, 12)
      : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employeeId },
        data: {
          ...(parse.data.firstName !== undefined && { firstName: parse.data.firstName }),
          ...(parse.data.lastName !== undefined && { lastName: parse.data.lastName }),
          ...(parse.data.position !== undefined && { position: parse.data.position || null }),
          ...(parse.data.branchId !== undefined && { branchId: parse.data.branchId }),
          ...(parse.data.isActive !== undefined && { isActive: parse.data.isActive })
        }
      });

      const userUpdate: any = {};
      if (parse.data.phone !== undefined) userUpdate.phone = parse.data.phone || null;
      if (parse.data.role !== undefined && !isProtectedRole) userUpdate.role = parse.data.role;
      if (parse.data.isActive !== undefined) userUpdate.isActive = parse.data.isActive;
      if (newPasswordHash) userUpdate.passwordHash = newPasswordHash;

      if (Object.keys(userUpdate).length > 0) {
        await tx.user.update({
          where: { id: existing.userId },
          data: userUpdate
        });
      }

      if (parse.data.isActive === false || newPasswordHash) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }

      if (requestedRoleIds !== undefined) {
        await tx.employeeRole.deleteMany({ where: { employeeId } });
        if (requestedRoleIds.length > 0) {
          await tx.employeeRole.createMany({
            data: requestedRoleIds.map((roleId) => ({
              employeeId,
              roleId,
              grantedBy: caller?.sub || null
            })),
            skipDuplicates: true
          });
        }
      }

      return tx.employee.findUnique({
        where: { id: employeeId },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              phone: true,
              isActive: true,
              lastLoginAt: true,
              createdAt: true
            }
          },
          branch: { select: { id: true, name: true } },
          roles: {
            include: {
              role: {
                select: {
                  id: true,
                  name: true,
                  description: true,
                  permissions: {
                    select: {
                      permission: { select: { resource: true, action: true } }
                    }
                  }
                }
              }
            }
          }
        }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action:
        parse.data.isActive === false
          ? AuditAction.SUSPEND
          : parse.data.isActive === true && !existing.user.isActive
          ? AuditAction.RESTORE
          : AuditAction.UPDATE,
      resource: 'Employee',
      resourceId: employeeId,
      changes: {
        after: {
          position: parse.data.position,
          branchId: parse.data.branchId,
          isActive: parse.data.isActive,
          role: parse.data.role,
          customRoleIds: requestedRoleIds,
          passwordReset: Boolean(newPasswordHash)
        }
      }
    });

    return reply.send({
      employee: updated ? formatEmployeeRecord(updated) : null
    });
  });

  // Deactivate employee safely (preserves audit history)
  server.delete<{ Params: { employeeId: string } }>('/:employeeId', {
    preHandler: [requirePermission('employees', 'manage')],
    schema: {
      tags: ['Employees'],
      summary: 'Safely deactivate an employee account and revoke active sessions'
    }
  }, async (request, reply) => {
    const businessId = (request as any).businessId;
    const caller = (request as any).user;
    const { employeeId } = request.params;

    const existing = await prisma.employee.findFirst({
      where: { id: employeeId, businessId },
      include: { user: { select: { id: true, role: true, email: true } } }
    });

    if (!existing) {
      return reply.status(404).send({ error: 'EMPLOYEE_NOT_FOUND', message: 'Employee not found' });
    }

    if (existing.userId === caller?.sub) {
      return reply.status(400).send({ error: 'CANNOT_DELETE_SELF', message: 'You cannot deactivate your own account.' });
    }

    if (existing.user.role === UserRole.SUPER_ADMIN || existing.user.role === UserRole.BUSINESS_OWNER) {
      return reply.status(403).send({ error: 'FORBIDDEN', message: 'Cannot deactivate owner or super-admin accounts.' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { id: employeeId }, data: { isActive: false } });
      await tx.user.update({ where: { id: existing.userId }, data: { isActive: false } });
      await tx.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    });

    await auditLog({
      actorId: caller?.sub,
      actorRole: caller?.role,
      businessId,
      action: AuditAction.SUSPEND,
      resource: 'Employee',
      resourceId: employeeId,
      metadata: { email: existing.user.email, reason: 'Deactivated by administrator' }
    });

    return reply.send({ status: 'DEACTIVATED', id: employeeId });
  });
}
