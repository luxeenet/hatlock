// Granular Multi-Tenant RBAC Permission Engine
// NOTE: Keep pure definitions & evaluators free of top-level prisma/env imports
// so unit tests can import this module cleanly without database bootstrapping.

export interface PermissionDefinition {
  key: string;
  resource: string;
  action: string;
  group: string;
  label: string;
  description: string;
}

export interface RoleTemplate {
  name: string;
  description: string;
  permissions: string[];
}

export const PERMISSION_GROUPS: Array<{ id: string; label: string; description: string }> = [
  { id: 'devices', label: 'Devices & Remote Locks', description: 'Inventory, enrollment, lock/unlock commands, and ownership release.' },
  { id: 'customers', label: 'Customers & KYC', description: 'Borrower profiles, national IDs, and contact records.' },
  { id: 'financing', label: 'Hire Purchase', description: 'Financing contracts, schedules, and discharge certificates.' },
  { id: 'rentals', label: 'Rentals & Leases', description: 'Short- and long-term equipment rental contracts.' },
  { id: 'payments', label: 'Payments & Payouts', description: 'Mobile money collections, disbursements, and gateway configuration.' },
  { id: 'returns', label: 'Returns & Inspection', description: 'Hardware collection workflows and deposit reconciliation.' },
  { id: 'branches', label: 'Branches', description: 'Store locations, offices, and regional inventory allocation.' },
  { id: 'employees', label: 'Team & Field Agents', description: 'Staff accounts, agent assignments, and activation status.' },
  { id: 'agents', label: 'Organization Agents', description: 'Field officers, dealer shops, territories, and commission payouts.' },
  { id: 'roles', label: 'Roles & Permissions', description: 'Custom role templates and granular access matrices.' },
  { id: 'audit', label: 'Audit Logs', description: 'Read-only access to security and compliance audit trails.' },
  { id: 'settings', label: 'Workspace Settings', description: 'Business profile, contact details, and tax credentials.' }
];

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // Devices
  { key: 'devices:read', resource: 'devices', action: 'read', group: 'devices', label: 'View Devices', description: 'Inspect device inventory, telemetry, and status.' },
  { key: 'devices:create', resource: 'devices', action: 'create', group: 'devices', label: 'Register Devices', description: 'Add new hardware units into organization inventory.' },
  { key: 'devices:update', resource: 'devices', action: 'update', group: 'devices', label: 'Edit Devices', description: 'Modify notes, condition, branch assignment, and pricing.' },
  { key: 'devices:delete', resource: 'devices', action: 'delete', group: 'devices', label: 'Retire Devices', description: 'Retire unused hardware from active inventory.' },
  { key: 'devices:lock', resource: 'devices', action: 'lock', group: 'devices', label: 'Lock Devices', description: 'Dispatch signed remote restriction/lock commands.' },
  { key: 'devices:unlock', resource: 'devices', action: 'unlock', group: 'devices', label: 'Unlock Devices', description: 'Restore access to restricted hardware.' },
  { key: 'devices:offline_code', resource: 'devices', action: 'offline_code', group: 'devices', label: 'Offline Unlock Codes', description: 'Generate single-use 12-digit Android offline unlock vouchers.' },
  { key: 'devices:release', resource: 'devices', action: 'release', group: 'devices', label: 'Release Ownership', description: 'Mark device customer-owned and clear Device Owner MDM.' },

  // Customers
  { key: 'customers:read', resource: 'customers', action: 'read', group: 'customers', label: 'View Customers', description: 'View customer profiles, KYC numbers, and contract history.' },
  { key: 'customers:create', resource: 'customers', action: 'create', group: 'customers', label: 'Add Customers', description: 'Onboard new borrowers and KYC records.' },
  { key: 'customers:update', resource: 'customers', action: 'update', group: 'customers', label: 'Edit Customers', description: 'Update phone numbers, addresses, and notes.' },
  { key: 'customers:delete', resource: 'customers', action: 'delete', group: 'customers', label: 'Deactivate Customers', description: 'Archive inactive customer profiles.' },

  // Financing
  { key: 'financing:read', resource: 'financing', action: 'read', group: 'financing', label: 'View Agreements', description: 'View hire purchase agreements and instalment schedules.' },
  { key: 'financing:create', resource: 'financing', action: 'create', group: 'financing', label: 'Create Agreements', description: 'Issue new hire purchase contracts.' },
  { key: 'financing:manage', resource: 'financing', action: 'manage', group: 'financing', label: 'Manage & Certificates', description: 'Approve changes and issue ownership discharge certificates.' },

  // Rentals
  { key: 'rentals:read', resource: 'rentals', action: 'read', group: 'rentals', label: 'View Rentals', description: 'Inspect rental agreements and deposit records.' },
  { key: 'rentals:create', resource: 'rentals', action: 'create', group: 'rentals', label: 'Create Rentals', description: 'Open new equipment rental leases.' },
  { key: 'rentals:manage', resource: 'rentals', action: 'manage', group: 'rentals', label: 'Manage Rentals', description: 'Modify rental terms and handle renewals.' },

  // Payments
  { key: 'payments:read', resource: 'payments', action: 'read', group: 'payments', label: 'View Ledger', description: 'Read reconciled SonicPesa transactions.' },
  { key: 'payments:initiate', resource: 'payments', action: 'initiate', group: 'payments', label: 'Collect Repayments', description: 'Trigger mobile money repayment prompts.' },
  { key: 'payments:payout', resource: 'payments', action: 'payout', group: 'payments', label: 'Dispatch Payouts', description: 'Authorize outgoing vendor/partner disbursements.' },
  { key: 'payments:configure', resource: 'payments', action: 'configure', group: 'payments', label: 'Configure Gateways', description: 'Edit provider API keys and test connectivity.' },

  // Returns
  { key: 'returns:read', resource: 'returns', action: 'read', group: 'returns', label: 'View Returns', description: 'Track pending and completed device returns.' },
  { key: 'returns:create', resource: 'returns', action: 'create', group: 'returns', label: 'Initiate Returns', description: 'Open return workflows for rented hardware.' },
  { key: 'returns:inspect', resource: 'returns', action: 'inspect', group: 'returns', label: 'Inspect & Reconcile', description: 'Grade condition and approve security deposit refunds.' },

  // Branches
  { key: 'branches:read', resource: 'branches', action: 'read', group: 'branches', label: 'View Branches', description: 'Browse branch offices and inventory counts.' },
  { key: 'branches:manage', resource: 'branches', action: 'manage', group: 'branches', label: 'Manage Branches', description: 'Create, edit, and remove store branches.' },

  // Employees
  { key: 'employees:read', resource: 'employees', action: 'read', group: 'employees', label: 'View Team', description: 'View staff directory, agents, and branch assignments.' },
  { key: 'employees:manage', resource: 'employees', action: 'manage', group: 'employees', label: 'Manage Team', description: 'Add, edit, suspend staff and assign custom roles.' },

  // Organization & Field Agents
  { key: 'agents:read', resource: 'agents', action: 'read', group: 'agents', label: 'View Agents', description: 'View field officers, dealer shops, territories, and performance.' },
  { key: 'agents:manage', resource: 'agents', action: 'manage', group: 'agents', label: 'Manage Agents', description: 'Register, edit, suspend agents and set targets or commission rates.' },
  { key: 'agents:commissions', resource: 'agents', action: 'commissions', group: 'agents', label: 'Approve & Pay Commissions', description: 'Approve commissions, mark payouts paid, and record bonuses or clawbacks.' },

  // Roles
  { key: 'roles:read', resource: 'roles', action: 'read', group: 'roles', label: 'View Roles', description: 'Inspect custom roles and permission matrices.' },
  { key: 'roles:manage', resource: 'roles', action: 'manage', group: 'roles', label: 'Manage Roles', description: 'Create, edit, and delete custom organization roles.' },

  // Audit
  { key: 'audit:read', resource: 'audit', action: 'read', group: 'audit', label: 'View Audit Trail', description: 'Review immutable security and operational logs.' },

  // Settings
  { key: 'settings:read', resource: 'settings', action: 'read', group: 'settings', label: 'View Workspace', description: 'View business profile and plan quota limits.' },
  { key: 'settings:manage', resource: 'settings', action: 'manage', group: 'settings', label: 'Edit Workspace', description: 'Update business name, contact info, tax ID, and logo.' }
];

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_CATALOG.map((p) => p.key);
export const VALID_PERMISSION_SET: Set<string> = new Set(ALL_PERMISSION_KEYS);

export const BASELINE_EMPLOYEE_PERMISSIONS: string[] = [
  'devices:read',
  'customers:read',
  'financing:read',
  'rentals:read',
  'payments:read',
  'returns:read',
  'branches:read',
  'settings:read'
];

export const DEFAULT_TENANT_ROLE_TEMPLATES: RoleTemplate[] = [
  {
    name: 'Field Agent',
    description: 'Onboards customers, registers devices, creates contracts, and collects field repayments.',
    permissions: [
      'devices:read',
      'devices:create',
      'customers:read',
      'customers:create',
      'customers:update',
      'financing:read',
      'financing:create',
      'rentals:read',
      'rentals:create',
      'payments:read',
      'payments:initiate',
      'returns:read',
      'returns:create',
      'branches:read'
    ]
  },
  {
    name: 'Branch Manager',
    description: 'Manages daily branch operations, locks/unlocks, offline codes, inspections, and team visibility.',
    permissions: ALL_PERMISSION_KEYS.filter(
      (k) =>
        ![
          'roles:manage',
          'settings:manage',
          'payments:payout',
          'payments:configure',
          'devices:release',
          'agents:commissions'
        ].includes(k)
    )
  },
  {
    name: 'Collections Officer',
    description: 'Handles overdue collections, remote device lock/unlock commands, and offline unlock vouchers.',
    permissions: [
      'devices:read',
      'devices:lock',
      'devices:unlock',
      'devices:offline_code',
      'customers:read',
      'financing:read',
      'rentals:read',
      'payments:read',
      'payments:initiate',
      'audit:read'
    ]
  },
  {
    name: 'Inventory Technician',
    description: 'Registers, updates, and inspects hardware inventory across assigned branches.',
    permissions: [
      'devices:read',
      'devices:create',
      'devices:update',
      'returns:read',
      'returns:create',
      'returns:inspect',
      'branches:read'
    ]
  },
  {
    name: 'Compliance Auditor',
    description: 'Strict read-only oversight across devices, contracts, payments, team, and audit logs.',
    permissions: [
      'devices:read',
      'customers:read',
      'financing:read',
      'rentals:read',
      'payments:read',
      'returns:read',
      'branches:read',
      'employees:read',
      'agents:read',
      'roles:read',
      'audit:read',
      'settings:read'
    ]
  }
];

export function evaluatePermissions(
  baseRole: string,
  customRolePermissions: string[]
): { permissions: string[]; isWildcard: boolean } {
  if (baseRole === 'SUPER_ADMIN' || baseRole === 'BUSINESS_OWNER') {
    return {
      permissions: [...ALL_PERMISSION_KEYS],
      isWildcard: true
    };
  }

  const validCustom = Array.from(
    new Set(customRolePermissions.filter((key) => VALID_PERMISSION_SET.has(key)))
  ).sort();

  if (validCustom.length > 0) {
    return {
      permissions: validCustom,
      isWildcard: false
    };
  }

  if (baseRole === 'BUSINESS_ADMIN') {
    return {
      permissions: [...ALL_PERMISSION_KEYS],
      isWildcard: true
    };
  }

  return {
    permissions: [...BASELINE_EMPLOYEE_PERMISSIONS],
    isWildcard: false
  };
}

export function hasPermissionInSet(
  permissions: string[],
  resource: string,
  action: string,
  isWildcard = false
): boolean {
  if (isWildcard) return true;
  const key = `${resource}:${action}`;
  return permissions.includes(key);
}

export function getGroupedPermissionCatalog() {
  return PERMISSION_GROUPS.map((group) => ({
    ...group,
    permissions: PERMISSION_CATALOG.filter((p) => p.group === group.id)
  }));
}

// ----------------------------------------------------------------------------
// Database-backed helpers (dynamic import to keep module safe for Vitest)
// ----------------------------------------------------------------------------

let catalogSeededInMemory = false;

export async function ensurePermissionCatalog(): Promise<Map<string, string>> {
  const { prisma } = await import('../lib/prisma.js');
  const existing = await prisma.permission.findMany({
    select: { id: true, resource: true, action: true }
  });

  const keyToId = new Map<string, string>();
  for (const row of existing) {
    keyToId.set(`${row.resource}:${row.action}`, row.id);
  }

  if (!catalogSeededInMemory || keyToId.size < PERMISSION_CATALOG.length) {
    for (const def of PERMISSION_CATALOG) {
      if (!keyToId.has(def.key)) {
        const created = await prisma.permission.upsert({
          where: {
            resource_action: {
              resource: def.resource,
              action: def.action
            }
          },
          update: { description: def.description },
          create: {
            resource: def.resource,
            action: def.action,
            description: def.description
          },
          select: { id: true }
        });
        keyToId.set(def.key, created.id);
      }
    }
    catalogSeededInMemory = true;
  }

  return keyToId;
}

export async function ensureDefaultTenantRoles(businessId: string): Promise<void> {
  const { prisma } = await import('../lib/prisma.js');
  const existingCount = await prisma.role.count({
    where: { businessId }
  });

  if (existingCount > 0) return;

  const permMap = await ensurePermissionCatalog();

  await prisma.$transaction(async (tx) => {
    for (const tpl of DEFAULT_TENANT_ROLE_TEMPLATES) {
      const role = await tx.role.create({
        data: {
          name: tpl.name,
          description: tpl.description,
          businessId,
          isSystem: false
        }
      });

      const rpRows = tpl.permissions
        .map((key) => permMap.get(key))
        .filter((id): id is string => Boolean(id))
        .map((permissionId) => ({
          roleId: role.id,
          permissionId
        }));

      if (rpRows.length > 0) {
        await tx.rolePermission.createMany({
          data: rpRows,
          skipDuplicates: true
        });
      }
    }
  });
}

export async function resolveUserEffectivePermissions(
  userId: string,
  baseRole: string,
  businessId?: string
): Promise<{
  permissions: string[];
  isWildcard: boolean;
  customRoles: Array<{ id: string; name: string }>;
}> {
  if (baseRole === 'SUPER_ADMIN' || baseRole === 'BUSINESS_OWNER') {
    const evaluated = evaluatePermissions(baseRole, []);
    return { ...evaluated, customRoles: [] };
  }

  const { prisma } = await import('../lib/prisma.js');
  const employee = await prisma.employee.findFirst({
    where: {
      userId,
      ...(businessId ? { businessId } : {})
    },
    select: {
      roles: {
        select: {
          role: {
            select: {
              id: true,
              name: true,
              businessId: true,
              permissions: {
                select: {
                  permission: {
                    select: {
                      resource: true,
                      action: true
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  });

  const customRoles: Array<{ id: string; name: string }> = [];
  const customKeys: string[] = [];

  for (const er of employee?.roles || []) {
    if (businessId && er.role.businessId && er.role.businessId !== businessId) continue;
    customRoles.push({ id: er.role.id, name: er.role.name });
    for (const rp of er.role.permissions || []) {
      customKeys.push(`${rp.permission.resource}:${rp.permission.action}`);
    }
  }

  const evaluated = evaluatePermissions(baseRole, customKeys);
  return {
    ...evaluated,
    customRoles
  };
}
