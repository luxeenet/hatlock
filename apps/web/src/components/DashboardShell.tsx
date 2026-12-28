'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Laptop,
  CreditCard,
  FileText,
  Users,
  Repeat,
  RotateCcw,
  BarChart3,
  ShieldAlert,
  Bell,
  LogOut,
  Building,
  UserCheck,
  UserPlus,
  Lock,
  User,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  Menu,
  Search,
  Maximize2,
  Minimize2
} from './SolarIcons';
import { apiAudit, apiAuth } from '../lib/api';
import {
  AuthUserInfo,
  AuthPermissionsContext,
  AccessRestricted,
  canAccessRoute,
  checkAnyPermission,
  checkPermission,
  hasWildcardAccess
} from '../lib/permissions';
import { ThemeSwitcherPopover } from './ThemeSwitcher';
import { IdoLogo } from './IdoLogo';

interface NotificationItem {
  id: string;
  title: string;
  desc: string;
  time: string;
  type: 'danger' | 'success' | 'info' | 'warning';
}

const PAGE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/devices': 'Devices',
  '/customers': 'Customers',
  '/financing': 'Hire Purchase',
  '/rentals': 'Rentals',
  '/payments': 'Payments',
  '/returns': 'Returns',
  '/agents': 'Agents',
  '/employees': 'Team & Roles',
  '/branches': 'Branches',
  '/audit-logs': 'Audit Logs',
  '/profile': 'My Account',
  '/guide': 'Operations Guide',
  '/super-admin': 'Platform Admin'
};

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUserInfo | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [permsReady, setPermsReady] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (pathname === '/login') {
      setAuthChecked(true);
      return;
    }

    const token = localStorage.getItem('hatlock_token');
    const storedUser = localStorage.getItem('hatlock_user');

    if (!token || !storedUser) {
      setUser(null);
      router.replace('/login');
      return;
    }

    try {
      const parsedUser: AuthUserInfo = JSON.parse(storedUser);
      setUser(parsedUser);

      if (pathname === '/super-admin' && parsedUser.role !== 'SUPER_ADMIN') {
        router.replace('/');
        return;
      }
    } catch {
      localStorage.removeItem('hatlock_token');
      localStorage.removeItem('hatlock_refresh_token');
      localStorage.removeItem('hatlock_user');
      setUser(null);
      router.replace('/login');
      return;
    }

    setAuthChecked(true);

    let active = true;
    apiAuth
      .getProfile()
      .then((profile) => {
        if (!active) return;
        const bizName = profile.employee?.business?.name;
        const syncedUser: AuthUserInfo = {
          id: profile.id,
          email: profile.email,
          role: profile.role,
          businessId: profile.businessId || profile.employee?.businessId,
          businessName: bizName,
          permissions: profile.permissions || [],
          isWildcardAccess: Boolean(profile.isWildcardAccess),
          customRoles: profile.customRoles || []
        };
        setUser(syncedUser);
        setPermsReady(true);
        try {
          localStorage.setItem('hatlock_user', JSON.stringify(syncedUser));
        } catch {}

        if (checkPermission(syncedUser, 'audit:read')) {
          apiAudit
            .list({ limit: 8 })
            .then((res) => {
              if (!active) return;
              const items: NotificationItem[] = (res.logs || []).slice(0, 8).map((log) => {
                const action = log.action || 'EVENT';
                const isDanger = action === 'RESTRICT' || action === 'SUSPEND' || action === 'DELETE';
                const isSuccess =
                  action === 'UNRESTRICT' || action === 'RESTORE' || action === 'CREATE' || action === 'APPROVE';
                const isWarn = action === 'ISSUE_COMMAND' || action === 'UPDATE';
                const ts = log.createdAt
                  ? new Date(log.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })
                  : '';
                return {
                  id: log.id,
                  title: action.replace(/_/g, ' '),
                  desc: `${log.resource}${log.resourceId ? ` (${log.resourceId.slice(0, 8)})` : ''} · ${
                    log.actor?.email || log.actorRole || 'System'
                  }`,
                  time: ts,
                  type: isDanger ? 'danger' : isSuccess ? 'success' : isWarn ? 'warning' : 'info'
                };
              });
              setNotifications(items);
            })
            .catch(() => {});
        } else {
          setNotifications([]);
        }
      })
      .catch(() => {
        if (active) setPermsReady(true);
      });

    return () => {
      active = false;
    };
  }, [pathname, router]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.();
      } else {
        document.exitFullscreen?.();
      }
    } catch {}
  };

  const handleLogout = () => {
    localStorage.removeItem('hatlock_token');
    localStorage.removeItem('hatlock_refresh_token');
    localStorage.removeItem('hatlock_user');
    setUser(null);
    router.push('/login');
  };

  if (pathname === '/login') {
    return <main className="min-h-screen bg-white text-[#101828]">{children}</main>;
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex flex-col items-center justify-center text-[#667085]">
        <div className="w-5 h-5 border-2 border-[#101828] border-t-transparent rounded-full animate-spin mb-2.5" />
        <p className="text-xs font-medium">Loading workspace…</p>
      </div>
    );
  }

  const canReadAudit = checkPermission(user, 'audit:read');
  const canViewWorkspaceSettings = checkAnyPermission(user, ['settings:read', 'settings:manage']);
  const routeAllowed = canAccessRoute(user, pathname);

  const coreNav = [
    { href: '/', label: 'Overview', icon: BarChart3 },
    { href: '/devices', label: 'Devices', icon: Laptop },
    { href: '/customers', label: 'Customers', icon: Users },
    { href: '/financing', label: 'Hire Purchase', icon: FileText },
    { href: '/rentals', label: 'Rentals', icon: Repeat },
    { href: '/payments', label: 'Payments', icon: CreditCard },
    { href: '/returns', label: 'Returns', icon: RotateCcw }
  ].filter((item) => canAccessRoute(user, item.href));

  const orgNav = [
    { href: '/agents', label: 'Agents', icon: UserCheck },
    { href: '/employees', label: 'Team & Roles', icon: UserPlus },
    { href: '/branches', label: 'Branches', icon: Building },
    { href: '/audit-logs', label: 'Audit Logs', icon: Lock },
    { href: '/profile', label: 'My Account', icon: User },
    { href: '/guide', label: 'User Guide', icon: Info }
  ].filter((item) => canAccessRoute(user, item.href));

  const searchableRoutes = [
    { href: '/', title: 'Overview', category: 'Core', icon: BarChart3, keywords: 'dashboard revenue metrics charts' },
    { href: '/devices', title: 'Devices & Remote Locks', category: 'Core', icon: Laptop, keywords: 'hardware laptops phones imei serial lock' },
    { href: '/customers', title: 'Customers & KYC', category: 'Core', icon: Users, keywords: 'borrowers clients identity national id' },
    { href: '/financing', title: 'Hire Purchase Agreements', category: 'Core', icon: FileText, keywords: 'contracts loans instalments' },
    { href: '/rentals', title: 'Equipment Rentals', category: 'Core', icon: Repeat, keywords: 'leases deposits' },
    { href: '/payments', title: 'Payments & SonicPesa', category: 'Core', icon: CreditCard, keywords: 'transactions sonicpesa mobile money card ledger payout refund' },
    { href: '/returns', title: 'Returns & Inspection', category: 'Core', icon: RotateCcw, keywords: 'refund grading deposit' },
    { href: '/agents', title: 'Field Agents & Dealer Network', category: 'Org', icon: UserCheck, keywords: 'watu field officer dealer shop commission sales rep onboarding' },
    { href: '/employees', title: 'Team, Agents & Roles', category: 'Org', icon: UserPlus, keywords: 'staff agents permissions rbac workspace' },
    { href: '/branches', title: 'Branches', category: 'Org', icon: Building, keywords: 'offices stores locations' },
    { href: '/audit-logs', title: 'Audit Logs', category: 'Org', icon: Lock, keywords: 'security compliance trail' },
    { href: '/profile', title: 'My Account & 2FA', category: 'Account', icon: User, keywords: 'password mfa profile' },
    { href: '/guide', title: 'User Guide & Documentation', category: 'Help', icon: Info, keywords: 'docs guide help manual setup sonicpesa android offline voucher windows agents roles tutorial' },
    { href: '/super-admin', title: 'Platform Admin', category: 'Platform', icon: ShieldAlert, keywords: 'organizations businesses quotas governance' }
  ].filter((item) => canAccessRoute(user, item.href));

  const filteredRoutes = searchableRoutes.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.keywords.includes(q)
    );
  });

  const currentPageTitle = PAGE_TITLES[pathname] || 'Workspace';
  const initials = user?.email ? user.email.slice(0, 2).toUpperCase() : 'AD';
  const roleLabel = user?.role ? user.role.replace(/_/g, ' ') : 'ADMIN';

  const permsContextValue = {
    user,
    ready: permsReady || Boolean(user && Array.isArray(user.permissions)),
    isWildcard: hasWildcardAccess(user),
    hasPermission: (key: string) => checkPermission(user, key),
    hasAnyPermission: (keys: string[]) => checkAnyPermission(user, keys),
    canAccess: (p: string) => canAccessRoute(user, p)
  };

  return (
    <AuthPermissionsContext.Provider value={permsContextValue}>
    <div className="min-h-screen bg-[#F7F8FA] text-[#101828] flex">
      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-[#101828]/40 backdrop-blur-[2px] z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* White Architectural Sidebar */}
      <aside
        className={`w-[236px] bg-white border-r border-[#EAECF0] flex flex-col fixed inset-y-0 z-50 transition-transform duration-200 ease-out lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 h-[52px] border-b border-[#EAECF0] flex items-center justify-between shrink-0">
          <Link href="/" className="flex items-center min-w-0">
            <IdoLogo size="sm" tone="theme" />
          </Link>
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden p-1 rounded-md text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7]"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto">
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[10.5px] font-medium text-[#98A2B3] uppercase tracking-wider">
              Core
            </div>
            {coreNav.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 h-8 px-2.5 rounded-lg text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#F2F4F7] text-[#101828] font-medium'
                      : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <Icon
                    className={`w-[15px] h-[15px] shrink-0 ${
                      isActive ? 'text-[#101828]' : 'text-[#667085]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          {orgNav.length > 0 && (
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[10.5px] font-medium text-[#98A2B3] uppercase tracking-wider">
              {canViewWorkspaceSettings || canReadAudit || canAccessRoute(user, '/employees') ? 'Organization' : 'Account'}
            </div>
            {orgNav.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 h-8 px-2.5 rounded-lg text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#F2F4F7] text-[#101828] font-medium'
                      : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <Icon
                    className={`w-[15px] h-[15px] shrink-0 ${
                      isActive ? 'text-[#101828]' : 'text-[#667085]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
          )}

          {user?.role === 'SUPER_ADMIN' && (
            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[10.5px] font-medium text-[#98A2B3] uppercase tracking-wider">
                Platform
              </div>
              <Link
                href="/super-admin"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 h-8 px-2.5 rounded-lg text-[13px] transition-colors ${
                  pathname === '/super-admin'
                    ? 'bg-[#F2F4F7] text-[#101828] font-medium'
                    : 'text-[#475467] hover:text-[#101828] hover:bg-[#F9FAFB]'
                }`}
              >
                <ShieldAlert
                  className={`w-[15px] h-[15px] shrink-0 ${
                    pathname === '/super-admin' ? 'text-[#101828]' : 'text-[#667085]'
                  }`}
                />
                <span className="truncate">Platform Admin</span>
              </Link>
            </div>
          )}
        </nav>

        {/* Bottom User Profile */}
        <div className="p-2.5 border-t border-[#EAECF0] shrink-0">
          <div className="flex items-center justify-between gap-1">
            <Link
              href="/profile"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-[#F9FAFB] transition-colors min-w-0 flex-1"
            >
              <div className="w-7 h-7 rounded-full bg-[#F2F4F7] border border-[#EAECF0] text-[#344054] font-semibold text-[11px] flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#101828] truncate">
                  {user?.email ? user.email.split('@')[0] : 'Admin'}
                </div>
                <div className="text-[10.5px] text-[#667085] truncate">{roleLabel}</div>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="p-1.5 rounded-lg text-[#667085] hover:text-[#B42318] hover:bg-[#FEF3F2] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:ml-[236px] flex flex-col min-h-screen min-w-0">
        {/* Slim Top Header */}
        <header className="h-[52px] bg-white/95 backdrop-blur-sm border-b border-[#EAECF0] sticky top-0 z-20 flex items-center justify-between px-4 sm:px-6 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden btn-ghost h-8 w-8 p-0"
              aria-label="Toggle Menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 text-[13px] min-w-0">
              <span className="text-[#667085] hidden sm:inline truncate max-w-[160px]">
                {user?.businessName || 'Workspace'}
              </span>
              <span className="text-[#D0D5DD] hidden sm:inline">/</span>
              <span className="font-medium text-[#101828] truncate">{currentPageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Search */}
            <div className="relative hidden sm:block w-52 md:w-64" ref={searchContainerRef}>
              <Search className="w-3.5 h-3.5 text-[#98A2B3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => setIsSearchOpen(true)}
                placeholder="Search pages…"
                className="w-full h-8 pl-8 pr-12 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:bg-white focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/10 transition-all"
              />
              <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-[#667085] bg-white border border-[#EAECF0] rounded">
                ⌘K
              </kbd>

              {isSearchOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-80 bg-white border border-[#EAECF0] shadow-dropdown rounded-xl z-50 overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-[#EAECF0] bg-[#F9FAFB] text-[10.5px] font-medium text-[#667085] flex items-center justify-between">
                    <span>{searchQuery ? `Results (${filteredRoutes.length})` : 'Quick Jump'}</span>
                    <span className="text-[#98A2B3]">ESC</span>
                  </div>
                  <div className="max-h-64 overflow-y-auto p-1">
                    {filteredRoutes.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#667085]">No matching pages.</div>
                    ) : (
                      filteredRoutes.map((route) => {
                        const RouteIcon = route.icon;
                        return (
                          <button
                            key={route.href}
                            type="button"
                            onClick={() => {
                              router.push(route.href);
                              setIsSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between hover:bg-[#F9FAFB] transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <RouteIcon className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                              <span className="text-xs font-medium text-[#101828] truncate">
                                {route.title}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#667085] px-1.5 py-0.5 rounded bg-[#F2F4F7]">
                              {route.category}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <ThemeSwitcherPopover align="right" />

            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn-ghost h-8 w-8 p-0 hidden md:inline-flex"
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              aria-label="Toggle full screen"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Activity / Audit Bell (only for authorized audit readers) */}
            {canReadAudit && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className="btn-ghost h-8 w-8 p-0 relative"
                title="Recent activity"
                aria-label="Recent activity"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669] absolute top-1.5 right-1.5" />
                )}
              </button>

              {isNotificationsOpen && (
                <div className="absolute right-0 mt-1.5 w-80 sm:w-96 rounded-xl bg-white border border-[#EAECF0] shadow-dropdown z-50 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-[#EAECF0] bg-[#F9FAFB] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#101828]">Recent Activity</span>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setNotifications([])}
                        className="text-[11px] text-[#667085] hover:text-[#B42318] inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#EAECF0]">
                    {notifications.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[#667085]">No recent events.</div>
                    ) : (
                      notifications.map((item) => (
                        <div key={item.id} className="px-4 py-3 flex items-start gap-2.5 hover:bg-[#F9FAFB]">
                          <div className="mt-0.5 shrink-0">
                            {item.type === 'danger' && <AlertTriangle className="w-4 h-4 text-[#B42318]" />}
                            {item.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#059669]" />}
                            {item.type === 'warning' && <AlertTriangle className="w-4 h-4 text-[#B54708]" />}
                            {item.type === 'info' && <Info className="w-4 h-4 text-[#175CD3]" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[#101828] truncate">
                                {item.title}
                              </span>
                              <span className="text-[10px] text-[#98A2B3] whitespace-nowrap">
                                {item.time}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#667085] mt-0.5 truncate">{item.desc}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="px-4 py-2 border-t border-[#EAECF0] bg-[#F9FAFB] text-center">
                    <Link
                      href="/audit-logs"
                      onClick={() => setIsNotificationsOpen(false)}
                      className="text-xs font-medium text-[#059669] hover:text-[#047857]"
                    >
                      View audit log
                    </Link>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Profile Menu */}
            <div className="relative" ref={profileDropdownRef}>
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                className="w-8 h-8 rounded-full text-[11px] font-semibold flex items-center justify-center transition-colors"
                style={{
                  backgroundColor: 'var(--btn-primary-bg)',
                  color: 'var(--btn-primary-fg)'
                }}
                aria-label="Account menu"
              >
                {initials}
              </button>

              {isProfileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-[#EAECF0] shadow-dropdown z-50 overflow-hidden divide-y divide-[#EAECF0]">
                  <div className="p-3 bg-[#F9FAFB]">
                    <div className="text-xs font-semibold text-[#101828] truncate">
                      {user?.email ? user.email.split('@')[0] : 'Admin'}
                    </div>
                    <div className="text-[11px] text-[#667085] font-mono truncate">{user?.email}</div>
                    <span className="inline-block mt-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-white text-[#475467] border border-[#EAECF0]">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="p-1 text-xs">
                    <Link
                      href="/profile"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[#344054] hover:bg-[#F9FAFB]"
                    >
                      <User className="w-3.5 h-3.5 text-[#667085]" />
                      Account &amp; 2FA
                    </Link>
                    {canViewWorkspaceSettings && (
                      <Link
                        href="/employees?tab=workspace"
                        onClick={() => setIsProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[#344054] hover:bg-[#F9FAFB]"
                      >
                        <Building className="w-3.5 h-3.5 text-[#667085]" />
                        Workspace Settings
                      </Link>
                    )}
                    {canReadAudit && (
                      <Link
                        href="/audit-logs"
                        onClick={() => setIsProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[#344054] hover:bg-[#F9FAFB]"
                      >
                        <Lock className="w-3.5 h-3.5 text-[#667085]" />
                        Audit Trail
                      </Link>
                    )}
                  </div>

                  <div className="p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[#B42318] hover:bg-[#FEF3F2] text-xs font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Canvas */}
        <main className="flex-1 p-4 sm:p-6 min-w-0 max-w-full">
          {routeAllowed ? children : <AccessRestricted />}
        </main>
      </div>
    </div>
    </AuthPermissionsContext.Provider>
  );
}
