// Granular RBAC Permission Middleware
import { FastifyRequest, FastifyReply } from 'fastify';
import {
  resolveUserEffectivePermissions,
  hasPermissionInSet
} from '../services/permissions.js';

interface CachedPermissions {
  permissions: string[];
  isWildcard: boolean;
  customRoles: Array<{ id: string; name: string }>;
}

export async function getRequestPermissions(request: FastifyRequest): Promise<CachedPermissions | null> {
  const cached = (request as any)._effectivePerms as CachedPermissions | undefined;
  if (cached) return cached;

  const user = (request as any).user as { sub?: string; id?: string; role?: string } | undefined;
  const userId = user?.sub || user?.id;
  if (!user || !userId || !user.role) return null;

  const businessId = (request as any).businessId as string | undefined;
  const resolved = await resolveUserEffectivePermissions(userId, user.role, businessId);
  (request as any)._effectivePerms = resolved;
  return resolved;
}

export async function checkRequestPermission(
  request: FastifyRequest,
  reply: FastifyReply,
  resource: string,
  action: string
): Promise<boolean> {
  const perms = await getRequestPermissions(request);
  if (!perms) {
    reply.status(401).send({ error: 'UNAUTHORIZED', message: 'Authentication required' });
    return false;
  }

  if (!hasPermissionInSet(perms.permissions, resource, action, perms.isWildcard)) {
    const requiredPermission = `${resource}:${action}`;
    reply.status(403).send({
      error: 'FORBIDDEN',
      message: `Missing required permission: ${requiredPermission}`,
      requiredPermission
    });
    return false;
  }

  return true;
}

export function requirePermission(resource: string, action: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const allowed = await checkRequestPermission(request, reply, resource, action);
    if (!allowed) return;
  };
}
