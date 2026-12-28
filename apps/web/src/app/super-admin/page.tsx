'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Building2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  Sliders,
  X,
  Search,
  Copy,
  Check,
  KeyRound,
  Users,
  Laptop,
  ShieldCheck
} from '../../components/SolarIcons';
import {
  apiSuperAdmin,
  TenantBusiness,
  CreateTenantPayload,
  CreateTenantResponse
} from '../../lib/api';

type StatusFilter = 'ALL' | 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED';
type PlanTier = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';

const PLAN_OPTIONS: { value: PlanTier; label: string; limit: number; desc: string }[] = [
  { value: 'STARTER', label: 'Starter', limit: 25, desc: 'Up to 25 devices · 1 branch · 5 staff' },
  { value: 'BUSINESS', label: 'Business Pro', limit: 250, desc: 'Up to 250 devices · 10 branches · 50 staff' },
  { value: 'ENTERPRISE', label: 'Enterprise', limit: 10000, desc: 'Up to 10,000 devices · 100 branches · 500 staff' }
];

function getTenantBadge(status: TenantBusiness['status']) {
  if (status === 'ACTIVE') {
    return { cls: 'badge-ok', dot: 'bg-[#059669]', label: 'Active' };
  }
  if (status === 'PENDING_VERIFICATION') {
    return { cls: 'badge-warn', dot: 'bg-[#F59E0B]', label: 'Pending KYC' };
  }
  if (status === 'SUSPENDED') {
    return { cls: 'badge-err', dot: 'bg-[#D92D20]', label: 'Suspended' };
  }
  return { cls: 'badge-err', dot: 'bg-[#D92D20]', label: 'Terminated' };
}

const INITIAL_FORM: CreateTenantPayload = {
  businessName: '',
  businessEmail: '',
  businessPhone: '',
  country: 'Tanzania',
  city: '',
  address: '',
  registrationNumber: '',
  taxNumber: '',
  branchName: 'Head Office',
  planTier: 'BUSINESS',
  customDeviceLimit: null,
  status: 'ACTIVE',
  ownerFirstName: '',
  ownerLastName: '',
  ownerEmail: '',
  ownerPhone: '',
  ownerPassword: ''
};

export default function SuperAdminPage() {
  const [tenants, setTenants] = useState<TenantBusiness[]>([]);
  const [platformOverview, setPlatformOverview] = useState({
    totalBusinesses: 0,
    activeBusinesses: 0,
    totalDevicesGlobal: 0,
    totalAgreementsGlobal: 0,
    globalGrossVolumeTZS: 0
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Add Tenant Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [form, setForm] = useState<CreateTenantPayload>(INITIAL_FORM);
  const [ownerEmailTouched, setOwnerEmailTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Credentials Handoff Modal
  const [createdResult, setCreatedResult] = useState<CreateTenantResponse | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | 'all' | null>(null);

  // Quota & Plan Modal
  const [quotaModalTenant, setQuotaModalTenant] = useState<TenantBusiness | null>(null);
  const [quotaPlanTier, setQuotaPlanTier] = useState<PlanTier>('BUSINESS');
  const [deviceQuota, setDeviceQuota] = useState(250);
  const [updatingQuota, setUpdatingQuota] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, tenantsRes] = await Promise.all([
        apiSuperAdmin.overview(),
        apiSuperAdmin.listBusinesses()
      ]);
      if (overviewRes?.platform) setPlatformOverview(overviewRes.platform);
      setTenants(tenantsRes.businesses || []);
    } catch (err: any) {
      setError(err.message || 'Platform Super-Admin privileges required.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.country || '').toLowerCase().includes(q) ||
        (t.city || '').toLowerCase().includes(q) ||
        (t.owner?.email || '').toLowerCase().includes(q) ||
        (t.owner?.name || '').toLowerCase().includes(q)
      );
    });
  }, [tenants, searchQuery, statusFilter]);

  const openAddModal = () => {
    setForm(INITIAL_FORM);
    setOwnerEmailTouched(false);
    setFormError(null);
    setAddModalOpen(true);
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);

    try {
      const payload: CreateTenantPayload = {
        ...form,
        businessName: form.businessName.trim(),
        businessEmail: form.businessEmail.trim().toLowerCase(),
        businessPhone: form.businessPhone.trim(),
        country: form.country?.trim() || 'Tanzania',
        city: form.city?.trim() || undefined,
        address: form.address?.trim() || undefined,
        registrationNumber: form.registrationNumber?.trim() || undefined,
        taxNumber: form.taxNumber?.trim() || undefined,
        branchName: form.branchName?.trim() || 'Head Office',
        customDeviceLimit:
          form.customDeviceLimit && Number(form.customDeviceLimit) > 0
            ? Number(form.customDeviceLimit)
            : null,
        ownerFirstName: form.ownerFirstName.trim(),
        ownerLastName: form.ownerLastName.trim(),
        ownerEmail: form.ownerEmail.trim().toLowerCase(),
        ownerPhone: form.ownerPhone?.trim() || undefined,
        ownerPassword: form.ownerPassword?.trim() || undefined
      };

      const res = await apiSuperAdmin.createBusiness(payload);
      setAddModalOpen(false);
      setCreatedResult(res);
      setStatusMessage(`Business "${res.business.name}" created and ready for onboarding.`);
      await loadData();
    } catch (err: any) {
      setFormError(err.message || 'Unable to create business workspace.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiSuperAdmin.updateStatus(id, nextStatus);
      setStatusMessage(`Business status updated to ${nextStatus === 'ACTIVE' ? 'Active' : 'Suspended'}.`);
      await loadData();
      setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to update business status.');
    }
  };

  const openQuotaModal = (tenant: TenantBusiness) => {
    const existingTier = String(tenant.subscription?.plan?.plan || 'BUSINESS').toUpperCase();
    const validTier: PlanTier =
      existingTier === 'STARTER' || existingTier === 'ENTERPRISE' ? existingTier : 'BUSINESS';
    setQuotaModalTenant(tenant);
    setQuotaPlanTier(validTier);
    setDeviceQuota(
      tenant.subscription?.plan?.maxDevices ||
        PLAN_OPTIONS.find((p) => p.value === validTier)?.limit ||
        250
    );
  };

  const handleUpdateQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotaModalTenant) return;
    setUpdatingQuota(true);
    setError(null);
    try {
      await apiSuperAdmin.updateQuota(quotaModalTenant.id, Number(deviceQuota), quotaPlanTier);
      setStatusMessage(
        `Updated ${quotaModalTenant.name} to ${quotaPlanTier} (${Number(deviceQuota).toLocaleString()} devices).`
      );
      setQuotaModalTenant(null);
      await loadData();
      setTimeout(() => setStatusMessage(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to update business plan and quota.');
    } finally {
      setUpdatingQuota(false);
    }
  };

  const loginUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : 'https://ido.luxeenet.com/login';

  const copyText = async (text: string, field: 'email' | 'password' | 'all') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setError('Copy failed. Please copy manually.');
    }
  };

  const counts = useMemo(
    () => ({
      ALL: tenants.length,
      ACTIVE: tenants.filter((t) => t.status === 'ACTIVE').length,
      PENDING_VERIFICATION: tenants.filter((t) => t.status === 'PENDING_VERIFICATION').length,
      SUSPENDED: tenants.filter((t) => t.status === 'SUSPENDED').length
    }),
    [tenants]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Platform Admin
          </h1>
          <p className="text-[13px] text-[#667085] mt-0.5">
            Create and manage organizations, subscription plans, and device quotas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button onClick={loadData} disabled={loading} className="btn-secondary" title="Refresh businesses">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button onClick={openAddModal} className="btn-primary">
            <Plus className="w-3.5 h-3.5" />
            Add Business
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {statusMessage && (
        <div className="surface-card p-3 border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48] text-[12.5px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="btn-icon" aria-label="Dismiss notice">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="surface-card p-3 border-[#FECDCA] bg-[#FEF3F2] text-[#B42318] text-[12.5px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="btn-icon" aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified Hairline KPI Bar */}
      <div className="surface-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EAECF0]">
        <div className="p-4">
          <div className="text-[11.5px] font-medium text-[#667085] flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            Total Businesses
          </div>
          <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
            {platformOverview.totalBusinesses || tenants.length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] font-medium text-[#667085] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Active Businesses
          </div>
          <div className="text-xl font-semibold text-[#059669] tabular-nums mt-1">
            {platformOverview.activeBusinesses || counts.ACTIVE}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] font-medium text-[#667085] flex items-center gap-1.5">
            <Laptop className="w-3.5 h-3.5" />
            Global Devices
          </div>
          <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
            {platformOverview.totalDevicesGlobal.toLocaleString()}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] font-medium text-[#667085] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            Financing Volume
          </div>
          <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
            TZS {Number(platformOverview.globalGrossVolumeTZS || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F2F4F7] border border-[#EAECF0] w-fit">
          {(
            [
              { key: 'ALL', label: 'All' },
              { key: 'ACTIVE', label: 'Active' },
              { key: 'PENDING_VERIFICATION', label: 'Pending' },
              { key: 'SUSPENDED', label: 'Suspended' }
            ] as { key: StatusFilter; label: string }[]
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)]'
                    : 'text-[#667085] hover:text-[#344054]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] text-[#98A2B3] tabular-nums">{counts[tab.key]}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#98A2B3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search organization or owner..."
            className="input-compact w-full pl-8"
          />
        </div>
      </div>

      {/* Tenant Directory Table */}
      <div className="surface-card overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-[12.5px] text-[#667085]">
            Loading business accounts...
          </div>
        ) : filteredTenants.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Building2 className="w-8 h-8 text-[#98A2B3] mx-auto" />
            <div className="text-[13.5px] font-medium text-[#101828]">
              {tenants.length === 0 ? 'No businesses registered yet' : 'No matching businesses found'}
            </div>
            <p className="text-[12px] text-[#667085]">
              {tenants.length === 0
                ? 'Click Add Business to create your first organization and owner login.'
                : 'Try adjusting your search query or status filter.'}
            </p>
            {tenants.length === 0 && (
              <div className="pt-2">
                <button onClick={openAddModal} className="btn-primary">
                  <Plus className="w-3.5 h-3.5" />
                  Add Business
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="table-header">
                  <th className="py-2.5 px-4">Organization</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Usage</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECF0] text-[12.5px]">
                {filteredTenants.map((tenant) => {
                  const badge = getTenantBadge(tenant.status);
                  const maxDevices = tenant.subscription?.plan?.maxDevices || 250;
                  const deviceCount = tenant._count?.devices || 0;
                  const location = [tenant.city, tenant.country].filter(Boolean).join(', ');
                  return (
                    <tr key={tenant.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#101828]">{tenant.name}</div>
                        <div className="text-[11.5px] text-[#667085]">
                          {tenant.owner?.email || tenant.email}
                          {location ? ` · ${location}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={badge.cls}>
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                          {badge.label}
                        </span>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="badge-info">
                          {tenant.subscription?.plan?.name || 'Business Pro'}
                        </span>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono text-[12px] text-[#101828] tabular-nums">
                          {deviceCount.toLocaleString()} / {maxDevices.toLocaleString()} devices
                        </div>
                        <div className="text-[11px] text-[#667085] tabular-nums">
                          {tenant._count?.branches ?? 1} branch · {tenant._count?.employees || 0} staff ·{' '}
                          {tenant._count?.customers || 0} customers
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openQuotaModal(tenant)}
                            className="btn-secondary"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            Quota
                          </button>

                          {tenant.status === 'ACTIVE' ? (
                            <button
                              onClick={() => handleToggleStatus(tenant.id, tenant.status)}
                              className="btn-danger"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Suspend
                            </button>
                          ) : (
                            <button
                              onClick={() => handleToggleStatus(tenant.id, tenant.status)}
                              className="btn-secondary"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Activate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ADD TENANT MODAL */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)] overflow-y-auto">
          <div className="modal-panel w-full max-w-2xl p-5 my-8 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#101828]">Add New Business</h3>
                <p className="text-[12px] text-[#667085]">
                  Creates an isolated workspace, default branch, subscription plan, and owner login in one step.
                </p>
              </div>
              <button onClick={() => setAddModalOpen(false)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg border border-[#FECDCA] bg-[#FEF3F2] text-[#B42318] text-[12px] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateTenant} className="space-y-5">
              {/* Section 1: Organization Details */}
              <div className="space-y-3">
                <div className="text-[11.5px] font-semibold text-[#667085] uppercase tracking-wider">
                  Organization Details
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.businessName}
                      onChange={(e) => setForm((f) => ({ ...f, businessName: e.target.value }))}
                      placeholder="Mwanga Electronics Ltd"
                      className="input-compact w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Business Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={form.businessEmail}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((f) => ({
                          ...f,
                          businessEmail: val,
                          ...(ownerEmailTouched ? {} : { ownerEmail: val })
                        }));
                      }}
                      placeholder="info@company.co.tz"
                      className="input-compact w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Business Phone *
                    </label>
                    <input
                      type="tel"
                      required
                      value={form.businessPhone}
                      onChange={(e) => setForm((f) => ({ ...f, businessPhone: e.target.value }))}
                      placeholder="+255712345678"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Country</label>
                    <input
                      type="text"
                      value={form.country || ''}
                      onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                      placeholder="Tanzania"
                      className="input-compact w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">City</label>
                    <input
                      type="text"
                      value={form.city || ''}
                      onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                      placeholder="Dar es Salaam"
                      className="input-compact w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Initial Branch Name
                    </label>
                    <input
                      type="text"
                      value={form.branchName || ''}
                      onChange={(e) => setForm((f) => ({ ...f, branchName: e.target.value }))}
                      placeholder="Head Office"
                      className="input-compact w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Registration No. (optional)
                    </label>
                    <input
                      type="text"
                      value={form.registrationNumber || ''}
                      onChange={(e) => setForm((f) => ({ ...f, registrationNumber: e.target.value }))}
                      placeholder="BRELA-123456"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      TIN / Tax No. (optional)
                    </label>
                    <input
                      type="text"
                      value={form.taxNumber || ''}
                      onChange={(e) => setForm((f) => ({ ...f, taxNumber: e.target.value }))}
                      placeholder="123-456-789"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Plan Tier</label>
                    <select
                      value={form.planTier}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, planTier: e.target.value as PlanTier }))
                      }
                      className="input-compact w-full"
                    >
                      {PLAN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.limit.toLocaleString()} devices)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Custom Device Limit (optional)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={form.customDeviceLimit ?? ''}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          customDeviceLimit: e.target.value ? Number(e.target.value) : null
                        }))
                      }
                      placeholder={`Default (${PLAN_OPTIONS.find((p) => p.value === form.planTier)?.limit})`}
                      className="input-compact w-full tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Initial Status</label>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          status: e.target.value as 'ACTIVE' | 'PENDING_VERIFICATION'
                        }))
                      }
                      className="input-compact w-full"
                    >
                      <option value="ACTIVE">Active (Ready immediately)</option>
                      <option value="PENDING_VERIFICATION">Pending KYC Review</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Initial Tenant Owner Login */}
              <div className="pt-4 border-t border-[#EAECF0] space-y-3">
                <div className="text-[11.5px] font-semibold text-[#667085] uppercase tracking-wider flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Initial Business Owner Login
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.ownerFirstName}
                      onChange={(e) => setForm((f) => ({ ...f, ownerFirstName: e.target.value }))}
                      placeholder="Asha"
                      className="input-compact w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Last Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.ownerLastName}
                      onChange={(e) => setForm((f) => ({ ...f, ownerLastName: e.target.value }))}
                      placeholder="Mushi"
                      className="input-compact w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Owner Login Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={form.ownerEmail}
                      onChange={(e) => {
                        setOwnerEmailTouched(true);
                        setForm((f) => ({ ...f, ownerEmail: e.target.value }));
                      }}
                      placeholder="owner@company.co.tz"
                      className="input-compact w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">
                      Owner Phone (optional)
                    </label>
                    <input
                      type="tel"
                      value={form.ownerPhone || ''}
                      onChange={(e) => setForm((f) => ({ ...f, ownerPhone: e.target.value }))}
                      placeholder="Defaults to business phone"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">
                    Initial Password (optional)
                  </label>
                  <input
                    type="text"
                    minLength={8}
                    value={form.ownerPassword || ''}
                    onChange={(e) => setForm((f) => ({ ...f, ownerPassword: e.target.value }))}
                    placeholder="Leave blank to auto-generate a secure password"
                    className="input-compact w-full font-mono"
                    autoComplete="new-password"
                  />
                  <p className="text-[11px] text-[#667085] mt-1">
                    Credentials are shown once after creation so you can share them securely with the business owner.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="btn-primary">
                  <Plus className="w-3.5 h-3.5" />
                  {creating ? 'Creating Business...' : 'Create Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TENANT PROVISIONED CREDENTIALS MODAL */}
      {createdResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)]">
          <div className="modal-panel w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-[#059669] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#101828]">Business Ready</h3>
                  <p className="text-[12px] text-[#667085]">{createdResult.business.name}</p>
                </div>
              </div>
              <button onClick={() => setCreatedResult(null)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-medium text-[#667085] mb-1">Login URL</div>
                <div className="input-compact w-full font-mono text-[11.5px] bg-[#F9FAFB] flex items-center">
                  {loginUrl}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[#667085] mb-1">Owner Login Email</div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={createdResult.credentials.email}
                    className="input-compact w-full font-mono text-[12px] bg-[#F9FAFB]"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(createdResult.credentials.email, 'email')}
                    className="btn-secondary shrink-0"
                  >
                    {copiedField === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[#667085] mb-1">
                  {createdResult.credentials.autoGenerated ? 'Generated Temporary Password' : 'Initial Password'}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={createdResult.credentials.password}
                    className="input-compact w-full font-mono text-[12px] bg-[#F9FAFB]"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(createdResult.credentials.password, 'password')}
                    className="btn-secondary shrink-0"
                  >
                    {copiedField === 'password' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] text-[11.5px] text-[#475467] space-y-1">
                <div className="font-medium text-[#101828]">Next steps for this business owner:</div>
                <ol className="list-decimal list-inside space-y-0.5">
                  <li>Sign in at the URL above and update their password.</li>
                  <li>Configure their SonicPesa keys in Payments → SonicPesa Setup.</li>
                  <li>Add branches, staff roles, field agents, and enroll devices.</li>
                </ol>
              </div>
            </div>

            <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    `ido Workspace: ${createdResult.business.name}\nLogin URL: ${loginUrl}\nEmail: ${createdResult.credentials.email}\nPassword: ${createdResult.credentials.password}`,
                    'all'
                  )
                }
                className="btn-secondary"
              >
                {copiedField === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedField === 'all' ? 'Copied All' : 'Copy All Credentials'}
              </button>
              <button type="button" onClick={() => setCreatedResult(null)} className="btn-primary">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUOTA & PLAN MODAL */}
      {quotaModalTenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)]">
          <div className="modal-panel w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#101828]">Plan &amp; Device Quota</h3>
                <p className="text-[12px] text-[#667085]">{quotaModalTenant.name}</p>
              </div>
              <button onClick={() => setQuotaModalTenant(null)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateQuota} className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">Plan Tier</label>
                <select
                  value={quotaPlanTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as PlanTier;
                    setQuotaPlanTier(nextTier);
                    const found = PLAN_OPTIONS.find((p) => p.value === nextTier);
                    if (found) setDeviceQuota(found.limit);
                  }}
                  className="input-compact w-full"
                >
                  {PLAN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.limit.toLocaleString()} devices)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">
                  Max Enrolled Devices Quota
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={deviceQuota}
                  onChange={(e) => setDeviceQuota(Number(e.target.value))}
                  className="input-compact w-full font-mono tabular-nums"
                />
                <p className="text-[11px] text-[#667085] mt-1">
                  Custom limits apply only to this organization and will not affect other accounts.
                </p>
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button type="button" onClick={() => setQuotaModalTenant(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={updatingQuota} className="btn-primary">
                  {updatingQuota ? 'Saving...' : 'Apply Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
