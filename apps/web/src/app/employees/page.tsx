'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Users,
  UserPlus,
  Shield,
  ShieldCheck,
  Building,
  Search,
  RefreshCw,
  Plus,
  Edit2,
  Trash2,
  X,
  Check,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Copy,
  Save,
  Lock,
  Unlock,
  Sliders
} from '../../components/SolarIcons';
import {
  apiEmployees,
  apiRoles,
  apiBranches,
  apiBusiness,
  Employee,
  CustomRole,
  PermissionGroup,
  Branch,
  BusinessProfile
} from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

type TabKey = 'team' | 'roles' | 'workspace';

const POSITION_PRESETS = [
  'Field Agent',
  'Branch Manager',
  'Collections Officer',
  'Inventory Technician',
  'Accountant',
  'Compliance Auditor'
];

function TeamAndAccessContent() {
  const { hasPermission, hasAnyPermission } = usePermissions();
  const canReadTeam = hasPermission('employees:read');
  const canManageTeam = hasPermission('employees:manage');
  const canReadRoles = hasPermission('roles:read');
  const canManageRoles = hasPermission('roles:manage');
  const canReadBranches = hasPermission('branches:read');
  const canReadWorkspace = hasAnyPermission(['settings:read', 'settings:manage']);
  const canManageWorkspace = hasPermission('settings:manage');

  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialTab: TabKey =
    initialTabParam === 'roles' && canReadRoles
      ? 'roles'
      : initialTabParam === 'workspace' && canReadWorkspace
      ? 'workspace'
      : canReadTeam
      ? 'team'
      : canReadRoles
      ? 'roles'
      : 'workspace';

  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Core data
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [permissionGroups, setPermissionGroups] = useState<PermissionGroup[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [business, setBusiness] = useState<BusinessProfile | null>(null);

  // Team filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterBranch, setFilterBranch] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');

  // Employee modal state
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Employee | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [savingMember, setSavingMember] = useState(false);
  const [memberForm, setMemberForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    position: 'Field Agent',
    password: '',
    branchId: '',
    role: 'BUSINESS_EMPLOYEE' as 'BUSINESS_ADMIN' | 'BUSINESS_EMPLOYEE',
    customRoleIds: [] as string[],
    isActive: true
  });

  // Roles editor state
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissions: [] as string[]
  });

  // Workspace form state
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [workspaceForm, setWorkspaceForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    country: 'Tanzania',
    registrationNumber: '',
    taxNumber: '',
    logoUrl: ''
  });

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'team' && canReadTeam) setActiveTab('team');
    else if (t === 'roles' && canReadRoles) setActiveTab('roles');
    else if (t === 'workspace' && canReadWorkspace) setActiveTab('workspace');
    else if (!canReadTeam && canReadRoles) setActiveTab('roles');
    else if (!canReadTeam && !canReadRoles && canReadWorkspace) setActiveTab('workspace');
  }, [searchParams, canReadTeam, canReadRoles, canReadWorkspace]);

  const showToast = (msg: string) => {
    setSuccess(msg);
    setError(null);
    setTimeout(() => setSuccess(null), 4500);
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [empRes, rolesRes, permRes, branchRes, bizRes] = await Promise.all([
        canReadTeam ? apiEmployees.list().catch(() => ({ employees: [] })) : Promise.resolve({ employees: [] }),
        canReadRoles ? apiRoles.list().catch(() => ({ roles: [] })) : Promise.resolve({ roles: [] }),
        canReadRoles ? apiRoles.getPermissions().catch(() => ({ catalog: [], groups: [] })) : Promise.resolve({ catalog: [], groups: [] }),
        canReadBranches ? apiBranches.list().catch(() => ({ branches: [] })) : Promise.resolve({ branches: [] }),
        canReadWorkspace ? apiBusiness.get().catch(() => ({ business: null })) : Promise.resolve({ business: null })
      ]);

      const loadedEmployees = empRes.employees || [];
      const loadedRoles = rolesRes.roles || [];
      const loadedGroups = permRes.groups || [];
      const loadedBranches = branchRes.branches || [];

      setEmployees(loadedEmployees);
      setRoles(loadedRoles);
      setPermissionGroups(loadedGroups);
      setBranches(loadedBranches);

      if (bizRes?.business) {
        const b = bizRes.business;
        setBusiness(b);
        setWorkspaceForm({
          name: b.name || '',
          email: b.email || '',
          phone: b.phone || '',
          address: b.address || '',
          city: b.city || '',
          country: b.country || 'Tanzania',
          registrationNumber: b.registrationNumber || '',
          taxNumber: b.taxNumber || '',
          logoUrl: b.logoUrl || ''
        });
      }

      if (!isCreatingRole && loadedRoles.length > 0) {
        const keep = selectedRoleId && loadedRoles.find((r) => r.id === selectedRoleId);
        const target = keep || loadedRoles[0];
        setSelectedRoleId(target.id);
        setRoleForm({
          name: target.name,
          description: target.description || '',
          permissions: [...target.permissions]
        });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load team and access settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadTeam, canReadRoles, canReadBranches, canReadWorkspace]);

  const allPermissionKeys = useMemo(() => {
    return permissionGroups.flatMap((g) => g.permissions.map((p) => p.key));
  }, [permissionGroups]);

  // Computed effective permission count preview in Member Modal
  const previewPermissionCount = useMemo(() => {
    if (memberForm.role === 'BUSINESS_ADMIN' && memberForm.customRoleIds.length === 0) {
      return allPermissionKeys.length;
    }
    const set = new Set<string>();
    for (const rid of memberForm.customRoleIds) {
      const roleObj = roles.find((r) => r.id === rid);
      if (roleObj) roleObj.permissions.forEach((p) => set.add(p));
    }
    return set.size || (memberForm.role === 'BUSINESS_EMPLOYEE' ? 8 : allPermissionKeys.length);
  }, [memberForm.role, memberForm.customRoleIds, roles, allPermissionKeys]);

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employees.filter((emp) => {
      if (filterBranch !== 'ALL') {
        if (filterBranch === 'UNASSIGNED' && emp.branch?.id) return false;
        if (filterBranch !== 'UNASSIGNED' && emp.branch?.id !== filterBranch) return false;
      }
      if (filterRole !== 'ALL') {
        const hasCustom = (emp.customRoles || []).some((r) => r.id === filterRole);
        const matchesBase = emp.role === filterRole;
        if (!hasCustom && !matchesBase) return false;
      }
      if (filterStatus === 'ACTIVE' && !emp.isActive) return false;
      if (filterStatus === 'SUSPENDED' && emp.isActive) return false;

      if (!q) return true;
      const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
      return (
        fullName.includes(q) ||
        (emp.email || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q) ||
        (emp.phone || '').toLowerCase().includes(q) ||
        (emp.branch?.name || '').toLowerCase().includes(q)
      );
    });
  }, [employees, searchTerm, filterBranch, filterRole, filterStatus]);

  // Open Create Member Modal
  const openCreateMember = () => {
    setEditingMember(null);
    setShowPassword(false);
    const defaultAgentRole = roles.find((r) => r.name.toLowerCase() === 'field agent');
    setMemberForm({
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      position: 'Field Agent',
      password: '',
      branchId: '',
      role: 'BUSINESS_EMPLOYEE',
      customRoleIds: defaultAgentRole ? [defaultAgentRole.id] : [],
      isActive: true
    });
    setMemberModalOpen(true);
  };

  // Open Edit Member Modal
  const openEditMember = (emp: Employee) => {
    setEditingMember(emp);
    setShowPassword(false);
    setMemberForm({
      firstName: emp.firstName || '',
      lastName: emp.lastName || '',
      email: emp.email || emp.user?.email || '',
      phone: emp.phone || '',
      position: emp.position || '',
      password: '',
      branchId: emp.branch?.id || '',
      role: emp.role === 'BUSINESS_ADMIN' ? 'BUSINESS_ADMIN' : 'BUSINESS_EMPLOYEE',
      customRoleIds: (emp.customRoles || []).map((r) => r.id),
      isActive: emp.isActive
    });
    setMemberModalOpen(true);
  };

  const toggleMemberCustomRole = (roleId: string) => {
    setMemberForm((prev) => ({
      ...prev,
      customRoleIds: prev.customRoleIds.includes(roleId)
        ? prev.customRoleIds.filter((id) => id !== roleId)
        : [...prev.customRoleIds, roleId]
    }));
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMember(true);
    setError(null);
    try {
      if (editingMember) {
        await apiEmployees.update(editingMember.id, {
          firstName: memberForm.firstName.trim(),
          lastName: memberForm.lastName.trim(),
          phone: memberForm.phone.trim() || null,
          position: memberForm.position.trim() || null,
          branchId: memberForm.branchId || null,
          role:
            editingMember.role === 'BUSINESS_OWNER' || editingMember.role === 'SUPER_ADMIN'
              ? undefined
              : memberForm.role,
          isActive: memberForm.isActive,
          customRoleIds: memberForm.customRoleIds,
          ...(memberForm.password.trim() ? { newPassword: memberForm.password.trim() } : {})
        });
        showToast(`Updated ${memberForm.firstName} ${memberForm.lastName}.`);
      } else {
        if (memberForm.password.trim().length < 8) {
          throw new Error('Password must be at least 8 characters long.');
        }
        await apiEmployees.create({
          firstName: memberForm.firstName.trim(),
          lastName: memberForm.lastName.trim(),
          email: memberForm.email.trim(),
          phone: memberForm.phone.trim() || undefined,
          position: memberForm.position.trim() || 'Field Agent',
          password: memberForm.password.trim(),
          branchId: memberForm.branchId || null,
          role: memberForm.role,
          customRoleIds: memberForm.customRoleIds
        });
        showToast(`Created account for ${memberForm.firstName} ${memberForm.lastName}.`);
      }
      setMemberModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save team member.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleToggleMemberActive = async (emp: Employee) => {
    setError(null);
    try {
      const next = !emp.isActive;
      await apiEmployees.update(emp.id, { isActive: next });
      showToast(`${emp.firstName} ${emp.lastName} is now ${next ? 'active' : 'suspended'}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to update account status.');
    }
  };

  // Roles Editor Handlers
  const selectRole = (role: CustomRole) => {
    setIsCreatingRole(false);
    setSelectedRoleId(role.id);
    setRoleForm({
      name: role.name,
      description: role.description || '',
      permissions: [...role.permissions]
    });
  };

  const startNewRole = () => {
    setIsCreatingRole(true);
    setSelectedRoleId(null);
    setRoleForm({
      name: '',
      description: '',
      permissions: ['devices:read', 'customers:read', 'branches:read']
    });
  };

  const duplicateRole = (role: CustomRole) => {
    setIsCreatingRole(true);
    setSelectedRoleId(null);
    setRoleForm({
      name: `${role.name} Copy`,
      description: role.description || '',
      permissions: [...role.permissions]
    });
  };

  const togglePermissionKey = (key: string) => {
    setRoleForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key)
        ? prev.permissions.filter((k) => k !== key)
        : [...prev.permissions, key]
    }));
  };

  const togglePermissionGroup = (group: PermissionGroup) => {
    const keys = group.permissions.map((p) => p.key);
    const allChecked = keys.every((k) => roleForm.permissions.includes(k));
    setRoleForm((prev) => {
      if (allChecked) {
        return { ...prev, permissions: prev.permissions.filter((k) => !keys.includes(k)) };
      }
      return { ...prev, permissions: Array.from(new Set([...prev.permissions, ...keys])) };
    });
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleForm.name.trim()) {
      setError('Role name is required.');
      return;
    }
    setSavingRole(true);
    setError(null);
    try {
      if (isCreatingRole || !selectedRoleId) {
        const res = await apiRoles.create({
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || undefined,
          permissions: roleForm.permissions
        });
        setIsCreatingRole(false);
        setSelectedRoleId(res.role.id);
        showToast(`Created custom role "${res.role.name}".`);
      } else {
        const res = await apiRoles.update(selectedRoleId, {
          name: roleForm.name.trim(),
          description: roleForm.description.trim() || undefined,
          permissions: roleForm.permissions
        });
        showToast(`Updated permissions for "${res.role.name}".`);
      }
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save role.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (role: CustomRole) => {
    if (!confirm(`Delete role "${role.name}"? Assigned members will lose permissions granted only by this role.`)) {
      return;
    }
    setError(null);
    try {
      await apiRoles.delete(role.id);
      if (selectedRoleId === role.id) {
        setSelectedRoleId(null);
        setIsCreatingRole(false);
      }
      showToast(`Deleted role "${role.name}".`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to delete role.');
    }
  };

  // Workspace Settings Save
  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWorkspace(true);
    setError(null);
    try {
      const res = await apiBusiness.update({
        name: workspaceForm.name.trim(),
        email: workspaceForm.email.trim(),
        phone: workspaceForm.phone.trim(),
        address: workspaceForm.address.trim() || null,
        city: workspaceForm.city.trim() || null,
        country: workspaceForm.country.trim() || 'Tanzania',
        registrationNumber: workspaceForm.registrationNumber.trim() || null,
        taxNumber: workspaceForm.taxNumber.trim() || null,
        logoUrl: workspaceForm.logoUrl.trim() || null
      });
      setBusiness(res.business);
      showToast('Workspace profile saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to update workspace settings.');
    } finally {
      setSavingWorkspace(false);
    }
  };

  const activeCount = employees.filter((e) => e.isActive).length;
  const maxDevices = business?.subscription?.plan?.maxDevices || 250;
  const usedDevices = business?._count?.devices || 0;
  const quotaPct = Math.min(100, Math.round((usedDevices / Math.max(1, maxDevices)) * 100));

  const formatBaseRole = (role: string) => {
    if (role === 'SUPER_ADMIN') return 'Super Admin';
    if (role === 'BUSINESS_OWNER') return 'Owner';
    if (role === 'BUSINESS_ADMIN') return 'Admin';
    return 'Staff';
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-10">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-tight">
            Team, Agents &amp; Access Control
          </h1>
          <p className="text-[#667085] text-xs mt-0.5">
            Manage employees and field agents, build custom role permission matrices, and configure your workspace.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadAll}
            title="Refresh"
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {activeTab === 'team' && canManageTeam && (
            <button type="button" onClick={openCreateMember} className="btn-primary">
              <UserPlus className="w-3.5 h-3.5" />
              Add Member
            </button>
          )}
          {activeTab === 'roles' && canManageRoles && (
            <button type="button" onClick={startNewRole} className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              New Role
            </button>
          )}
        </div>
      </div>

      {/* Feedback banners */}
      {success && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Compact Tab Bar */}
      <div className="flex items-center gap-1 border-b border-[#EAECF0] overflow-x-auto">
        {canReadTeam && (
        <button
          type="button"
          onClick={() => setActiveTab('team')}
          className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'team'
              ? 'border-[#101828] text-[#101828]'
              : 'border-transparent text-[#667085] hover:text-[#344054]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Employees &amp; Agents
          <span className="ml-1 px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[10px] text-[#344054] tabular-nums">
            {activeCount}/{employees.length}
          </span>
        </button>
        )}

        {canReadRoles && (
        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'roles'
              ? 'border-[#101828] text-[#101828]'
              : 'border-transparent text-[#667085] hover:text-[#344054]'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          Roles &amp; Permissions
          <span className="ml-1 px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[10px] text-[#344054] tabular-nums">
            {roles.length}
          </span>
        </button>
        )}

        {canReadWorkspace && (
        <button
          type="button"
          onClick={() => setActiveTab('workspace')}
          className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'workspace'
              ? 'border-[#101828] text-[#101828]'
              : 'border-transparent text-[#667085] hover:text-[#344054]'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          Workspace Settings
        </button>
        )}
      </div>

      {/* ===================== TAB 1: EMPLOYEES & FIELD AGENTS ===================== */}
      {canReadTeam && activeTab === 'team' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="metis-card p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, email, position, or phone..."
                className="input-compact pl-8 h-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterBranch}
                onChange={(e) => setFilterBranch(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Branches</option>
                <option value="UNASSIGNED">Unassigned / HQ</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Roles</option>
                <option value="BUSINESS_OWNER">Owner</option>
                <option value="BUSINESS_ADMIN">Admin</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="h-8 px-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="metis-card overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs text-[#667085]">
                <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
                Loading team directory...
              </div>
            ) : filteredEmployees.length === 0 ? (
              <div className="p-10 text-center text-[#667085]">
                <Users className="w-8 h-8 text-[#98A2B3] mx-auto mb-2" />
                <div className="text-sm font-medium text-[#101828]">No matching members found</div>
                <p className="text-xs text-[#667085] mt-1">
                  Add employees or field agents and assign them custom branch and permission roles.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="metis-table-header">
                    <tr>
                      <th className="py-2.5 px-4">Member</th>
                      <th className="py-2.5 px-4">Contact</th>
                      <th className="py-2.5 px-4">Branch</th>
                      <th className="py-2.5 px-4">Access &amp; Custom Roles</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {filteredEmployees.map((emp) => {
                      const initials = `${emp.firstName?.[0] || ''}${emp.lastName?.[0] || ''}`.toUpperCase() || 'TM';
                      const isProtected = emp.role === 'SUPER_ADMIN' || emp.role === 'BUSINESS_OWNER';
                      const permCount = emp.isWildcardAccess
                        ? allPermissionKeys.length
                        : emp.effectivePermissions?.length || 0;

                      return (
                        <tr key={emp.id} className="hover:bg-[#F9FAFB] transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] font-semibold text-[11px] flex items-center justify-center shrink-0">
                                {initials}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-[#101828] truncate">
                                  {emp.firstName} {emp.lastName}
                                </div>
                                <div className="text-[11px] text-[#667085] truncate">
                                  {emp.position || 'Team Member'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-mono text-[11px] text-[#344054] truncate">
                              {emp.email || emp.user?.email}
                            </div>
                            <div className="text-[11px] text-[#667085] mt-0.5 font-mono">
                              {emp.phone || '—'}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-[#344054]">
                            {emp.branch?.name ? (
                              <span className="inline-flex items-center gap-1">
                                <Building className="w-3 h-3 text-[#667085]" />
                                {emp.branch.name}
                              </span>
                            ) : (
                              <span className="text-[#667085]">All Branches</span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                  isProtected
                                    ? 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                                    : emp.role === 'BUSINESS_ADMIN'
                                    ? 'bg-[#EFF8FF] text-[#175CD3] border-[#B2DDFF]'
                                    : 'bg-[#F2F4F7] text-[#344054] border-[#D0D5DD]'
                                }`}
                              >
                                {formatBaseRole(emp.role)}
                              </span>
                              {(emp.customRoles || []).map((cr) => (
                                <span
                                  key={cr.id}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6]"
                                >
                                  {cr.name}
                                </span>
                              ))}
                              <span className="text-[10px] text-[#667085] ml-1 tabular-nums">
                                {emp.isWildcardAccess ? 'Full access' : `${permCount} perms`}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            {emp.isActive ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA]">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                Suspended
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            {canManageTeam ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditMember(emp)}
                                className="btn-secondary h-7 px-2 text-[11px]"
                                title="Edit profile, branch & roles"
                              >
                                <Edit2 className="w-3 h-3" />
                                Edit
                              </button>
                              {!isProtected && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleMemberActive(emp)}
                                  className={`h-7 px-2 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1 transition-colors ${
                                    emp.isActive
                                      ? 'bg-[#FEF3F2] hover:bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]'
                                      : 'bg-[#ECFDF3] hover:bg-[#ECFDF3] text-[#027A48] border-[#ABEFC6]'
                                  }`}
                                  title={emp.isActive ? 'Suspend account' : 'Reactivate account'}
                                >
                                  {emp.isActive ? (
                                    <>
                                      <Lock className="w-3 h-3" />
                                      Suspend
                                    </>
                                  ) : (
                                    <>
                                      <Unlock className="w-3 h-3" />
                                      Activate
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                            ) : (
                              <span className="text-[11px] text-[#98A2B3]">View only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 2: ROLES & PERMISSIONS MATRIX ===================== */}
      {canReadRoles && activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Role List */}
          <div className="lg:col-span-4 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                Custom Roles ({roles.length})
              </span>
              {canManageRoles && (
                <button
                  type="button"
                  onClick={startNewRole}
                  className="text-xs text-[#059669] hover:text-[#027A48] inline-flex items-center gap-1 font-medium"
                >
                  <Plus className="w-3 h-3" />
                  Create
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {roles.map((r) => {
                const isSelected = !isCreatingRole && selectedRoleId === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => selectRole(r)}
                    className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#ECFDF3] border-[#6CE9A6]'
                        : 'bg-white border-[#EAECF0] hover:border-[#D0D5DD]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#101828] truncate flex items-center gap-1.5">
                          <ShieldCheck
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSelected ? 'text-[#059669]' : 'text-[#667085]'
                            }`}
                          />
                          {r.name}
                        </div>
                        <p className="text-[11px] text-[#667085] mt-1 line-clamp-2">
                          {r.description || 'Custom workspace role'}
                        </p>
                      </div>
                      {canManageRoles && (
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => duplicateRole(r)}
                          title="Duplicate role"
                          className="p-1 rounded text-[#667085] hover:text-[#101828] hover:bg-[#F2F4F7]"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        {!r.isSystem && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(r)}
                            title="Delete role"
                            className="p-1 rounded text-[#667085] hover:text-[#B42318] hover:bg-[#FEF3F2]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 mt-2 pt-2 border-t border-[#EAECF0] text-[10.5px] text-[#667085] tabular-nums">
                      <span>{r.permissions.length} permissions</span>
                      <span>{r.employeeCount} assigned</span>
                    </div>
                  </div>
                );
              })}

              {roles.length === 0 && !loading && (
                <div className="p-6 text-center rounded-lg border border-dashed border-[#EAECF0] text-xs text-[#667085]">
                  No custom roles yet. Click &quot;New Role&quot; to create one.
                </div>
              )}
            </div>
          </div>

          {/* Right Permission Matrix Editor */}
          <form onSubmit={handleSaveRole} className="lg:col-span-8 metis-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EAECF0]">
              <div>
                <h2 className="text-sm font-semibold text-[#101828]">
                  {isCreatingRole ? 'Create Custom Role' : `Edit Role: ${roleForm.name || 'Select a role'}`}
                </h2>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  Configure exact permissions granted to any employee or agent holding this role.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRoleForm((prev) => ({ ...prev, permissions: [...allPermissionKeys] }))}
                  className="btn-secondary h-7 px-2 text-[11px]"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRoleForm((prev) => ({
                      ...prev,
                      permissions: allPermissionKeys.filter((k) => k.endsWith(':read'))
                    }))
                  }
                  className="btn-secondary h-7 px-2 text-[11px]"
                >
                  Read Only
                </button>
                <button
                  type="button"
                  onClick={() => setRoleForm((prev) => ({ ...prev, permissions: [] }))}
                  className="btn-ghost h-7 px-2 text-[11px]"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Role Name *</label>
                <input
                  type="text"
                  required
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                  placeholder="e.g. Regional Lock Operator"
                  className="input-compact"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Description</label>
                <input
                  type="text"
                  value={roleForm.description}
                  onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                  placeholder="Brief summary of responsibilities"
                  className="input-compact"
                />
              </div>
            </div>

            {/* Grouped Permission Matrix */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {permissionGroups.map((group) => {
                const groupKeys = group.permissions.map((p) => p.key);
                const selectedInGroup = groupKeys.filter((k) => roleForm.permissions.includes(k)).length;
                const allSelected = selectedInGroup === groupKeys.length && groupKeys.length > 0;

                return (
                  <div
                    key={group.id}
                    className="rounded-lg bg-[#F9FAFB] border border-[#EAECF0] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#EAECF0]">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#344054] truncate">{group.label}</div>
                        <div className="text-[10px] text-[#667085] tabular-nums">
                          {selectedInGroup} of {groupKeys.length} enabled
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => togglePermissionGroup(group)}
                        className="text-[10.5px] font-medium text-[#059669] hover:text-[#027A48] shrink-0"
                      >
                        {allSelected ? 'None' : 'All'}
                      </button>
                    </div>

                    <div className="space-y-1">
                      {group.permissions.map((perm) => {
                        const checked = roleForm.permissions.includes(perm.key);
                        return (
                          <button
                            key={perm.key}
                            type="button"
                            onClick={() => togglePermissionKey(perm.key)}
                            className={`w-full text-left px-2 py-1.5 rounded-md flex items-start gap-2 transition-colors ${
                              checked
                                ? 'bg-[#ECFDF3] text-[#027A48]'
                                : 'hover:bg-[#F2F4F7] text-[#667085]'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 mt-0.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-emerald-500 border-[#101828] text-[#101828]'
                                  : 'border-[#D0D5DD] bg-transparent'
                              }`}
                            >
                              {checked && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium leading-tight">{perm.label}</div>
                              <div className="text-[10px] text-[#667085] leading-tight mt-0.5">
                                {perm.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-between gap-3">
              <span className="text-[11px] text-[#667085] tabular-nums">
                {roleForm.permissions.length} / {allPermissionKeys.length} permissions selected
              </span>
              <button type="submit" disabled={savingRole || !canManageRoles} className="btn-primary disabled:opacity-50">
                <Save className="w-3.5 h-3.5" />
                {!canManageRoles ? 'Read Only' : savingRole ? 'Saving...' : isCreatingRole ? 'Create Role' : 'Save Role Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================== TAB 3: WORKSPACE SETTINGS ===================== */}
      {canReadWorkspace && activeTab === 'workspace' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={handleSaveWorkspace} className="lg:col-span-2 metis-card p-5 space-y-4">
            <div className="pb-3 border-b border-[#EAECF0]">
              <h2 className="text-sm font-semibold text-[#101828]">Organization Profile</h2>
              <p className="text-[11px] text-[#667085] mt-0.5">
                Details shown on financing contracts, customer lock screens, and payment notices.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Business Name *</label>
                <input
                  type="text"
                  required
                  value={workspaceForm.name}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, name: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Contact Email *</label>
                <input
                  type="email"
                  required
                  value={workspaceForm.email}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, email: e.target.value })}
                  className="input-compact font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Support Phone *</label>
                <input
                  type="text"
                  required
                  value={workspaceForm.phone}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, phone: e.target.value })}
                  className="input-compact font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">City</label>
                <input
                  type="text"
                  value={workspaceForm.city}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, city: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Country</label>
                <input
                  type="text"
                  value={workspaceForm.country}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, country: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Street Address</label>
                <input
                  type="text"
                  value={workspaceForm.address}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, address: e.target.value })}
                  className="input-compact"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Registration Number</label>
                <input
                  type="text"
                  value={workspaceForm.registrationNumber}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, registrationNumber: e.target.value })}
                  className="input-compact font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Tax / TIN Number</label>
                <input
                  type="text"
                  value={workspaceForm.taxNumber}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, taxNumber: e.target.value })}
                  className="input-compact font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Logo URL (optional)</label>
                <input
                  type="url"
                  value={workspaceForm.logoUrl}
                  onChange={(e) => setWorkspaceForm({ ...workspaceForm, logoUrl: e.target.value })}
                  placeholder="https://example.com/logo.png"
                  className="input-compact font-mono"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#EAECF0] flex justify-end">
              <button type="submit" disabled={savingWorkspace || !canManageWorkspace} className="btn-primary disabled:opacity-50">
                <Save className="w-3.5 h-3.5" />
                {!canManageWorkspace ? 'Read Only' : savingWorkspace ? 'Saving...' : 'Save Workspace Settings'}
              </button>
            </div>
          </form>

          {/* Plan & Quota Summary */}
          <div className="metis-card p-5 space-y-4 h-fit">
            <div className="pb-3 border-b border-[#EAECF0]">
              <h3 className="text-sm font-semibold text-[#101828]">Plan &amp; Capacity</h3>
              <p className="text-[11px] text-[#667085] mt-0.5">Live organization resource utilization.</p>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#667085]">Status</span>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]">
                  {business?.status || 'ACTIVE'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[#667085]">Subscription Plan</span>
                <span className="font-medium text-[#101828]">
                  {business?.subscription?.plan?.name || 'Enterprise'}
                </span>
              </div>

              <div className="pt-2 border-t border-[#EAECF0] space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#667085]">Enrolled Devices</span>
                  <span className="font-mono text-[#101828] tabular-nums">
                    {usedDevices} / {maxDevices}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#F2F4F7] overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${quotaPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-center">
                  <div className="text-sm font-semibold text-[#101828] tabular-nums">
                    {business?._count?.employees ?? employees.length}
                  </div>
                  <div className="text-[10px] text-[#667085]">Team</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-center">
                  <div className="text-sm font-semibold text-[#101828] tabular-nums">
                    {business?._count?.branches ?? branches.length}
                  </div>
                  <div className="text-[10px] text-[#667085]">Branches</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-center">
                  <div className="text-sm font-semibold text-[#101828] tabular-nums">
                    {business?._count?.customers ?? 0}
                  </div>
                  <div className="text-[10px] text-[#667085]">Customers</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== CREATE / EDIT MEMBER MODAL ===================== */}
      {memberModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#059669]" />
                <h3 className="text-sm font-semibold text-[#101828]">
                  {editingMember ? 'Edit Team Member & Permissions' : 'Add Employee or Field Agent'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMemberModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="overflow-y-auto px-5 py-4 space-y-4 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={memberForm.firstName}
                    onChange={(e) => setMemberForm({ ...memberForm, firstName: e.target.value })}
                    className="input-compact"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={memberForm.lastName}
                    onChange={(e) => setMemberForm({ ...memberForm, lastName: e.target.value })}
                    className="input-compact"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Work Email *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingMember)}
                    value={memberForm.email}
                    onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                    placeholder="agent@company.com"
                    className="input-compact font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Phone</label>
                  <input
                    type="text"
                    value={memberForm.phone}
                    onChange={(e) => setMemberForm({ ...memberForm, phone: e.target.value })}
                    placeholder="+255 7XX XXX XXX"
                    className="input-compact font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Position / Title</label>
                <input
                  type="text"
                  value={memberForm.position}
                  onChange={(e) => setMemberForm({ ...memberForm, position: e.target.value })}
                  placeholder="Field Agent"
                  className="input-compact"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {POSITION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMemberForm({ ...memberForm, position: preset })}
                      className={`px-2 py-0.5 rounded text-[10.5px] border transition-colors ${
                        memberForm.position === preset
                          ? 'bg-[#ECFDF3] text-[#027A48] border-[#6CE9A6]'
                          : 'bg-[#F9FAFB] text-[#667085] border-[#EAECF0] hover:text-[#344054]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">
                    {editingMember ? 'Reset Password (optional)' : 'Initial Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editingMember}
                      minLength={editingMember && !memberForm.password ? undefined : 8}
                      value={memberForm.password}
                      onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                      placeholder={editingMember ? 'Leave blank to keep' : 'Min 8 characters'}
                      className="input-compact pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#344054]"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Assigned Branch</label>
                  <select
                    value={memberForm.branchId}
                    onChange={(e) => setMemberForm({ ...memberForm, branchId: e.target.value })}
                    className="input-compact"
                  >
                    <option value="">All Branches / HQ</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Base Access Level */}
              {(!editingMember ||
                (editingMember.role !== 'BUSINESS_OWNER' && editingMember.role !== 'SUPER_ADMIN')) && (
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Base Access Level</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMemberForm({ ...memberForm, role: 'BUSINESS_EMPLOYEE' })}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        memberForm.role === 'BUSINESS_EMPLOYEE'
                          ? 'bg-[#ECFDF3] border-[#6CE9A6] text-[#101828]'
                          : 'bg-[#F9FAFB] border-[#EAECF0] text-[#667085] hover:text-[#344054]'
                      }`}
                    >
                      <div className="font-medium text-xs">Staff / Agent</div>
                      <div className="text-[10px] text-[#667085] mt-0.5">Controlled by custom roles below</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberForm({ ...memberForm, role: 'BUSINESS_ADMIN' })}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        memberForm.role === 'BUSINESS_ADMIN'
                          ? 'bg-[#EFF8FF] border-[#84CAFF] text-[#101828]'
                          : 'bg-[#F9FAFB] border-[#EAECF0] text-[#667085] hover:text-[#344054]'
                      }`}
                    >
                      <div className="font-medium text-xs">Workspace Admin</div>
                      <div className="text-[10px] text-[#667085] mt-0.5">Full organization access if no role picked</div>
                    </button>
                  </div>
                </div>
              )}

              {/* Custom Role Assignment */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-medium text-[#344054]">
                    Assigned Custom Roles ({memberForm.customRoleIds.length})
                  </label>
                  <span className="text-[10.5px] text-[#059669] tabular-nums">
                    {previewPermissionCount} effective perms
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {roles.map((r) => {
                    const selected = memberForm.customRoleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => toggleMemberCustomRole(r.id)}
                        className={`p-2 rounded-lg border text-left flex items-start gap-2 transition-colors ${
                          selected
                            ? 'bg-[#ECFDF3] border-[#6CE9A6] text-[#101828]'
                            : 'bg-[#F9FAFB] border-[#EAECF0] text-[#667085] hover:border-[#D0D5DD]'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                            selected ? 'bg-emerald-500 border-[#101828] text-[#101828]' : 'border-[#D0D5DD]'
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium truncate">{r.name}</div>
                          <div className="text-[10px] text-[#667085] tabular-nums">
                            {r.permissions.length} permissions
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMemberModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingMember} className="btn-primary">
                  <Save className="w-3.5 h-3.5" />
                  {savingMember ? 'Saving...' : editingMember ? 'Save Changes' : 'Create Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-10 text-center text-xs text-[#667085]">
          <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2.5" />
          Loading team management...
        </div>
      }
    >
      <TeamAndAccessContent />
    </React.Suspense>
  );
}
