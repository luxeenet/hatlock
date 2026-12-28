'use client';

import React, { createContext, useContext } from 'react';
import Link from 'next/link';
import { Lock } from '../components/SolarIcons';

export interface AuthUserInfo {
  id?: string;
  email?: string;
  role?: string;
  businessId?: string;
  businessName?: string;
  permissions?: string[];
  isWildcardAccess?: boolean;
  customRoles?: Array<{ id: string; name: string }>;
}

export type RouteAccessRule = 'AUTH' | 'SUPER_ADMIN' | string[];

export const ROUTE_ACCESS: Record<string, RouteAccessRule> = {
  '/': 'AUTH',
  '/devices': ['devices:read'],
  '/customers': ['customers:read'],
  '/financing': ['financing:read'],
  '/rentals': ['rentals:read'],
  '/payments': ['payments:read'],
  '/returns': ['returns:read'],
  '/agents': ['agents:read'],
  '/employees': ['employees:read', 'roles:read', 'settings:read', 'settings:manage'],
  '/branches': ['branches:read'],
  '/audit-logs': ['audit:read'],
  '/profile': 'AUTH',
  '/guide': 'AUTH',
  '/super-admin': 'SUPER_ADMIN'
};

export function hasWildcardAccess(user: AuthUserInfo | null): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'BUSINESS_OWNER') return true;
  if (user.isWildcardAccess === true) return true;
  // Backward-compatible fallback for older stored sessions before permissions were synced
  if (user.role === 'BUSINESS_ADMIN' && !Array.isArray(user.permissions)) return true;
  return false;
}

export function checkPermission(user: AuthUserInfo | null, key: string): boolean {
  if (!user) return false;
  if (hasWildcardAccess(user)) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(key);
}

export function checkAnyPermission(user: AuthUserInfo | null, keys: string[]): boolean {
  if (!user) return false;
  if (hasWildcardAccess(user)) return true;
  if (!Array.isArray(user.permissions)) return false;
  return keys.some((k) => user.permissions!.includes(k));
}

export function canAccessRoute(user: AuthUserInfo | null, pathname: string): boolean {
  if (!user) return false;
  const cleanPath = pathname.split('?')[0];
  const rule = ROUTE_ACCESS[cleanPath];
  if (!rule || rule === 'AUTH') return true;
  if (rule === 'SUPER_ADMIN') return user.role === 'SUPER_ADMIN';
  return checkAnyPermission(user, rule);
}

export interface AuthPermissionsContextValue {
  user: AuthUserInfo | null;
  ready: boolean;
  isWildcard: boolean;
  hasPermission: (key: string) => boolean;
  hasAnyPermission: (keys: string[]) => boolean;
  canAccess: (pathname: string) => boolean;
}

export const AuthPermissionsContext = createContext<AuthPermissionsContextValue>({
  user: null,
  ready: false,
  isWildcard: false,
  hasPermission: () => false,
  hasAnyPermission: () => false,
  canAccess: () => false
});

export function usePermissions() {
  return useContext(AuthPermissionsContext);
}

export function AccessRestricted({
  title = 'Access restricted',
  description = 'Your assigned role does not include permission to view this section. Contact your organization administrator if you need access.'
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="max-w-lg mx-auto py-16 px-4">
      <div className="surface-card p-8 text-center space-y-4">
        <div className="w-11 h-11 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-base font-semibold text-[#101828]">{title}</h2>
          <p className="text-[13px] text-[#667085] leading-relaxed">{description}</p>
        </div>
        <div className="pt-2 flex items-center justify-center gap-2">
          <Link href="/" className="btn-primary">
            Back to Overview
          </Link>
          <Link href="/profile" className="btn-secondary">
            My Account
          </Link>
        </div>
      </div>
    </div>
  );
}
