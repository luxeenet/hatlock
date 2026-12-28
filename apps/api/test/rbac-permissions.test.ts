import { describe, it, expect } from 'vitest';
import {
  PERMISSION_CATALOG,
  PERMISSION_GROUPS,
  ALL_PERMISSION_KEYS,
  VALID_PERMISSION_SET,
  DEFAULT_TENANT_ROLE_TEMPLATES,
  BASELINE_EMPLOYEE_PERMISSIONS,
  evaluatePermissions,
  hasPermissionInSet
} from '../src/services/permissions.js';

describe('Granular RBAC Permission Engine', () => {
  it('defines unique permission keys across all 12 modules', () => {
    expect(PERMISSION_GROUPS.length).toBe(12);
    const uniqueKeys = new Set(PERMISSION_CATALOG.map((p) => p.key));
    expect(uniqueKeys.size).toBe(PERMISSION_CATALOG.length);

    const groupIds = new Set(PERMISSION_GROUPS.map((g) => g.id));
    for (const def of PERMISSION_CATALOG) {
      expect(groupIds.has(def.group)).toBe(true);
      expect(def.key).toBe(`${def.resource}:${def.action}`);
    }
  });

  it('ensures every default tenant role template uses only valid permission keys', () => {
    expect(DEFAULT_TENANT_ROLE_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const tpl of DEFAULT_TENANT_ROLE_TEMPLATES) {
      expect(tpl.permissions.length).toBeGreaterThan(0);
      for (const key of tpl.permissions) {
        expect(VALID_PERMISSION_SET.has(key)).toBe(true);
      }
    }
  });

  it('grants wildcard full permissions to SUPER_ADMIN and BUSINESS_OWNER', () => {
    for (const role of ['SUPER_ADMIN', 'BUSINESS_OWNER']) {
      const result = evaluatePermissions(role, []);
      expect(result.isWildcard).toBe(true);
      expect(result.permissions.length).toBe(ALL_PERMISSION_KEYS.length);
      expect(hasPermissionInSet(result.permissions, 'roles', 'manage', result.isWildcard)).toBe(true);
      expect(hasPermissionInSet(result.permissions, 'devices', 'release', result.isWildcard)).toBe(true);
    }
  });

  it('falls back to full access for BUSINESS_ADMIN with no custom roles assigned', () => {
    const result = evaluatePermissions('BUSINESS_ADMIN', []);
    expect(result.isWildcard).toBe(true);
    expect(result.permissions.length).toBe(ALL_PERMISSION_KEYS.length);
  });

  it('scopes BUSINESS_EMPLOYEE and BUSINESS_ADMIN accurately when custom roles are assigned', () => {
    const fieldAgent = DEFAULT_TENANT_ROLE_TEMPLATES.find((r) => r.name === 'Field Agent')!;
    const evalAgent = evaluatePermissions('BUSINESS_EMPLOYEE', [...fieldAgent.permissions, 'invalid:perm']);
    expect(evalAgent.isWildcard).toBe(false);
    expect(evalAgent.permissions.includes('invalid:perm')).toBe(false);
    expect(hasPermissionInSet(evalAgent.permissions, 'customers', 'create')).toBe(true);
    expect(hasPermissionInSet(evalAgent.permissions, 'payments', 'initiate')).toBe(true);
    expect(hasPermissionInSet(evalAgent.permissions, 'devices', 'release')).toBe(false);
    expect(hasPermissionInSet(evalAgent.permissions, 'roles', 'manage')).toBe(false);
    expect(hasPermissionInSet(evalAgent.permissions, 'payments', 'payout')).toBe(false);

    const collections = DEFAULT_TENANT_ROLE_TEMPLATES.find((r) => r.name === 'Collections Officer')!;
    const evalCollections = evaluatePermissions('BUSINESS_ADMIN', collections.permissions);
    expect(evalCollections.isWildcard).toBe(false);
    expect(hasPermissionInSet(evalCollections.permissions, 'devices', 'lock')).toBe(true);
    expect(hasPermissionInSet(evalCollections.permissions, 'devices', 'offline_code')).toBe(true);
    expect(hasPermissionInSet(evalCollections.permissions, 'employees', 'manage')).toBe(false);
  });

  it('gives BUSINESS_EMPLOYEE safe baseline read-only access when no custom roles assigned', () => {
    const result = evaluatePermissions('BUSINESS_EMPLOYEE', []);
    expect(result.isWildcard).toBe(false);
    expect(result.permissions).toEqual(BASELINE_EMPLOYEE_PERMISSIONS);
    expect(hasPermissionInSet(result.permissions, 'devices', 'read')).toBe(true);
    expect(hasPermissionInSet(result.permissions, 'devices', 'lock')).toBe(false);
    expect(hasPermissionInSet(result.permissions, 'settings', 'manage')).toBe(false);
  });

  it('denies organization-critical settings and sensitive actions to Field Agents and baseline employees', () => {
    const fieldAgent = DEFAULT_TENANT_ROLE_TEMPLATES.find((r) => r.name === 'Field Agent')!;
    const evalAgent = evaluatePermissions('BUSINESS_EMPLOYEE', fieldAgent.permissions);
    const evalBaseline = evaluatePermissions('BUSINESS_EMPLOYEE', []);

    const forbiddenForAgents: Array<[string, string]> = [
      ['settings', 'read'],
      ['settings', 'manage'],
      ['payments', 'configure'],
      ['payments', 'payout'],
      ['audit', 'read'],
      ['roles', 'read'],
      ['roles', 'manage'],
      ['employees', 'read'],
      ['employees', 'manage'],
      ['agents', 'read'],
      ['agents', 'manage'],
      ['agents', 'commissions'],
      ['devices', 'lock'],
      ['devices', 'unlock'],
      ['devices', 'release']
    ];

    for (const [resource, action] of forbiddenForAgents) {
      expect(hasPermissionInSet(evalAgent.permissions, resource, action, evalAgent.isWildcard)).toBe(false);
      expect(hasPermissionInSet(evalBaseline.permissions, resource, action, evalBaseline.isWildcard)).toBe(false);
    }
  });
});
