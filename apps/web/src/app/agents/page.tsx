'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  UserCheck,
  Plus,
  RefreshCw,
  Search,
  Edit2,
  Eye,
  X,
  Save,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  CreditCard,
  Building,
  MapPin,
  Laptop,
  ArrowUpRight
} from '../../components/SolarIcons';
import {
  apiFieldAgents,
  apiBranches,
  apiCustomers,
  apiDevices,
  FieldAgent,
  FieldAgentSummary,
  FieldAgentType,
  FieldAgentStatus,
  CommissionType,
  AgentCommissionItem,
  Branch,
  Customer,
  Device
} from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

type AgentsTab = 'network' | 'commissions' | 'onboard';

const TYPE_LABELS: Record<FieldAgentType, string> = {
  FIELD_OFFICER: 'Field Officer',
  DEALER_SHOP: 'Dealer Shop',
  SALES_REP: 'Sales Rep',
  RECOVERY_AGENT: 'Recovery Agent'
};

function getAgentStatusBadge(status: FieldAgentStatus) {
  switch (status) {
    case 'ACTIVE':
      return { cls: 'badge-success', dot: 'bg-[#12B76A]', label: 'Active' };
    case 'PENDING_KYC':
      return { cls: 'badge-warning', dot: 'bg-[#F79009]', label: 'Pending KYC' };
    case 'SUSPENDED':
      return { cls: 'badge-danger', dot: 'bg-[#F04438]', label: 'Suspended' };
    default:
      return { cls: 'badge-neutral', dot: 'bg-[#98A2B3]', label: 'Terminated' };
  }
}

function getCommissionBadge(status: string) {
  switch (status) {
    case 'PAID':
      return { cls: 'badge-success', dot: 'bg-[#12B76A]', label: 'Paid' };
    case 'APPROVED':
      return { cls: 'badge-info', dot: 'bg-[#2E90FA]', label: 'Approved' };
    case 'CLAWBACK':
      return { cls: 'badge-danger', dot: 'bg-[#F04438]', label: 'Clawback' };
    default:
      return { cls: 'badge-warning', dot: 'bg-[#F79009]', label: 'Pending' };
  }
}

export default function AgentsPage() {
  const { hasPermission } = usePermissions();
  const canManageAgents = hasPermission('agents:manage');
  const canManageCommissions = hasPermission('agents:commissions');
  const canQuickOnboard = hasPermission('financing:create');

  const [activeTab, setActiveTab] = useState<AgentsTab>('network');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [agents, setAgents] = useState<FieldAgent[]>([]);
  const [summary, setSummary] = useState<FieldAgentSummary>({
    totalAgents: 0,
    activeAgents: 0,
    dealerShops: 0,
    monthlyDeals: 0,
    overallHealthPercent: 100,
    overallAtRiskDeals: 0,
    totalPayableCommissionTZS: 0,
    totalPaidCommissionTZS: 0
  });
  const [commissions, setCommissions] = useState<AgentCommissionItem[]>([]);
  const [commTotals, setCommTotals] = useState({ pendingTZS: 0, approvedTZS: 0, paidTZS: 0 });
  const [branches, setBranches] = useState<Branch[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [availableDevices, setAvailableDevices] = useState<Device[]>([]);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterBranch, setFilterBranch] = useState('ALL');
  const [commFilterAgent, setCommFilterAgent] = useState('ALL');
  const [commFilterStatus, setCommFilterStatus] = useState('ALL');

  // Add/Edit Agent Modal
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<FieldAgent | null>(null);
  const [savingAgent, setSavingAgent] = useState(false);
  const [agentForm, setAgentForm] = useState({
    agentCode: '',
    agentType: 'FIELD_OFFICER' as FieldAgentType,
    status: 'ACTIVE' as FieldAgentStatus,
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    nationalId: '',
    shopName: '',
    territory: '',
    branchId: '',
    commissionType: 'FIXED' as CommissionType,
    commissionRate: 25000,
    monthlyTargetUnits: 15,
    payoutPhone: '',
    notes: '',
    createLoginAccount: false,
    password: ''
  });

  // Agent Detail Modal
  const [detailAgent, setDetailAgent] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Manual Bonus / Clawback Modal
  const [manualCommModal, setManualCommModal] = useState(false);
  const [manualCommForm, setManualCommForm] = useState({
    fieldAgentId: '',
    entryType: 'BONUS' as 'BONUS' | 'CLAWBACK' | 'ADJUSTMENT',
    amountTZS: 25000,
    notes: ''
  });

  // Mark Paid Modal
  const [payingComm, setPayingComm] = useState<AgentCommissionItem | null>(null);
  const [paymentRef, setPaymentRef] = useState('');

  // Watu 1-Step Quick Onboarding Desk
  const [onboardBusy, setOnboardBusy] = useState(false);
  const [onboardResult, setOnboardResult] = useState<{ agreementNumber: string; deviceId: string; commissionTZS: number } | null>(null);
  const [customerMode, setCustomerMode] = useState<'new' | 'existing'>('new');
  const [onboardForm, setOnboardForm] = useState({
    agentId: '',
    customerId: '',
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    idNumber: '',
    city: 'Dar es Salaam',
    address: '',
    deviceId: '',
    totalAmountTZS: 650000,
    downPaymentTZS: 100000,
    paymentFrequency: 'WEEKLY',
    instalmentCount: 16,
    gracePeriodDays: 3
  });

  const showToast = (msg: string) => {
    setSuccess(msg);
    setError(null);
    setTimeout(() => setSuccess(null), 5000);
  };

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [agRes, commRes, brRes, custRes, devRes] = await Promise.all([
        apiFieldAgents.list(),
        apiFieldAgents.listCommissions(),
        apiBranches.list().catch(() => ({ branches: [] })),
        apiCustomers.list().catch(() => ({ customers: [] })),
        apiDevices.list({ status: 'AVAILABLE' }).catch(() => ({ devices: [] }))
      ]);

      const agList = agRes.agents || [];
      setAgents(agList);
      if (agRes.summary) setSummary(agRes.summary);
      setCommissions(commRes.commissions || []);
      if (commRes.totals) setCommTotals(commRes.totals);
      setBranches(brRes.branches || []);
      setCustomers(custRes.customers || []);
      setAvailableDevices(devRes.devices || []);

      const firstActiveAgent = agList.find((a) => a.status === 'ACTIVE');
      setOnboardForm((prev) => ({
        ...prev,
        agentId: prev.agentId || firstActiveAgent?.id || '',
        deviceId: prev.deviceId || devRes.devices?.[0]?.id || '',
        customerId: prev.customerId || custRes.customers?.[0]?.id || ''
      }));
      setManualCommForm((prev) => ({
        ...prev,
        fieldAgentId: prev.fieldAgentId || firstActiveAgent?.id || ''
      }));
    } catch (err: any) {
      setError(err.message || 'Failed to load organization agents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (activeTab === 'onboard' && !canQuickOnboard) setActiveTab('network');
  }, [activeTab, canQuickOnboard]);

  const filteredAgents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return agents.filter((a) => {
      if (filterType !== 'ALL' && a.agentType !== filterType) return false;
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (filterBranch !== 'ALL' && a.branch?.id !== filterBranch) return false;
      if (!q) return true;
      return (
        `${a.firstName} ${a.lastName}`.toLowerCase().includes(q) ||
        a.agentCode.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        (a.shopName || '').toLowerCase().includes(q) ||
        (a.territory || '').toLowerCase().includes(q)
      );
    });
  }, [agents, searchTerm, filterType, filterStatus, filterBranch]);

  const filteredCommissions = useMemo(() => {
    return commissions.filter((c) => {
      if (commFilterAgent !== 'ALL' && c.fieldAgentId !== commFilterAgent) return false;
      if (commFilterStatus !== 'ALL' && c.status !== commFilterStatus) return false;
      return true;
    });
  }, [commissions, commFilterAgent, commFilterStatus]);

  const openAddAgent = () => {
    setEditingAgent(null);
    setAgentForm({
      agentCode: '',
      agentType: 'FIELD_OFFICER',
      status: 'ACTIVE',
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      nationalId: '',
      shopName: '',
      territory: '',
      branchId: branches[0]?.id || '',
      commissionType: 'FIXED',
      commissionRate: 25000,
      monthlyTargetUnits: 15,
      payoutPhone: '',
      notes: '',
      createLoginAccount: false,
      password: ''
    });
    setAgentModalOpen(true);
  };

  const openEditAgent = (a: FieldAgent) => {
    setEditingAgent(a);
    setAgentForm({
      agentCode: a.agentCode,
      agentType: a.agentType,
      status: a.status,
      firstName: a.firstName,
      lastName: a.lastName,
      phone: a.phone,
      email: a.email || '',
      nationalId: a.nationalId || '',
      shopName: a.shopName || '',
      territory: a.territory || '',
      branchId: a.branch?.id || '',
      commissionType: a.commissionType,
      commissionRate: Number(a.commissionRate || 0),
      monthlyTargetUnits: a.monthlyTargetUnits || 15,
      payoutPhone: a.payoutPhone || a.phone,
      notes: a.notes || '',
      createLoginAccount: false,
      password: ''
    });
    setAgentModalOpen(true);
  };

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAgent(true);
    setError(null);
    try {
      if (editingAgent) {
        await apiFieldAgents.update(editingAgent.id, {
          agentCode: agentForm.agentCode.trim() || undefined,
          agentType: agentForm.agentType,
          status: agentForm.status,
          firstName: agentForm.firstName.trim(),
          lastName: agentForm.lastName.trim(),
          phone: agentForm.phone.trim(),
          email: agentForm.email.trim() || null,
          nationalId: agentForm.nationalId.trim() || null,
          shopName: agentForm.shopName.trim() || null,
          territory: agentForm.territory.trim() || null,
          branchId: agentForm.branchId || null,
          commissionType: agentForm.commissionType,
          commissionRate: Number(agentForm.commissionRate) || 0,
          monthlyTargetUnits: Number(agentForm.monthlyTargetUnits) || 15,
          payoutPhone: agentForm.payoutPhone.trim() || null,
          notes: agentForm.notes.trim() || null
        });
        showToast(`Updated agent ${agentForm.firstName} ${agentForm.lastName}.`);
      } else {
        await apiFieldAgents.create({
          agentCode: agentForm.agentCode.trim() || undefined,
          agentType: agentForm.agentType,
          status: agentForm.status,
          firstName: agentForm.firstName.trim(),
          lastName: agentForm.lastName.trim(),
          phone: agentForm.phone.trim(),
          email: agentForm.email.trim() || null,
          nationalId: agentForm.nationalId.trim() || null,
          shopName: agentForm.shopName.trim() || null,
          territory: agentForm.territory.trim() || null,
          branchId: agentForm.branchId || null,
          commissionType: agentForm.commissionType,
          commissionRate: Number(agentForm.commissionRate) || 0,
          monthlyTargetUnits: Number(agentForm.monthlyTargetUnits) || 15,
          payoutPhone: agentForm.payoutPhone.trim() || null,
          notes: agentForm.notes.trim() || null,
          createLoginAccount: agentForm.createLoginAccount,
          ...(agentForm.createLoginAccount ? { password: agentForm.password } : {})
        });
        showToast(`Registered agent ${agentForm.firstName} ${agentForm.lastName}.`);
      }
      setAgentModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to save agent.');
    } finally {
      setSavingAgent(false);
    }
  };

  const handleToggleAgentStatus = async (a: FieldAgent) => {
    const nextStatus: FieldAgentStatus = a.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiFieldAgents.update(a.id, { status: nextStatus });
      showToast(`${a.agentCode} is now ${nextStatus === 'ACTIVE' ? 'active' : 'suspended'}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to update status.');
    }
  };

  const handleOpenDetail = async (agentId: string) => {
    setLoadingDetail(true);
    setDetailAgent({});
    try {
      const res = await apiFieldAgents.get(agentId);
      setDetailAgent(res.agent);
    } catch (err: any) {
      setDetailAgent(null);
      setError(err.message || 'Failed to load agent details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleAddManualCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCommForm.fieldAgentId) return;
    try {
      await apiFieldAgents.addCommission(manualCommForm.fieldAgentId, {
        entryType: manualCommForm.entryType,
        amountTZS: Number(manualCommForm.amountTZS),
        notes: manualCommForm.notes.trim() || undefined
      });
      setManualCommModal(false);
      setManualCommForm((prev) => ({ ...prev, notes: '' }));
      showToast(`${manualCommForm.entryType} recorded.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to record commission.');
    }
  };

  const handleApproveCommission = async (c: AgentCommissionItem) => {
    try {
      await apiFieldAgents.updateCommissionStatus(c.id, { status: 'APPROVED' });
      showToast('Commission approved for payout.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to approve commission.');
    }
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingComm) return;
    try {
      await apiFieldAgents.updateCommissionStatus(payingComm.id, {
        status: 'PAID',
        paymentReference: paymentRef.trim() || null
      });
      setPayingComm(null);
      setPaymentRef('');
      showToast('Commission marked as paid.');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to mark paid.');
    }
  };

  // Quick onboard live preview math
  const selectedOnboardAgent = agents.find((a) => a.id === onboardForm.agentId);
  const onboardFinanced = Math.max(0, Number(onboardForm.totalAmountTZS || 0) - Number(onboardForm.downPaymentTZS || 0));
  const onboardInstalment = Math.round(onboardFinanced / Math.max(1, Number(onboardForm.instalmentCount || 1)));
  const previewCommission = selectedOnboardAgent
    ? selectedOnboardAgent.commissionType === 'PERCENTAGE'
      ? Math.round((Number(onboardForm.totalAmountTZS || 0) * selectedOnboardAgent.commissionRate) / 100)
      : Math.round(selectedOnboardAgent.commissionRate)
    : 0;

  const handleQuickOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardForm.agentId || !onboardForm.deviceId) {
      setError('Select an active agent and an available device.');
      return;
    }
    setOnboardBusy(true);
    setError(null);
    setOnboardResult(null);
    try {
      const payload: any = {
        deviceId: onboardForm.deviceId,
        totalAmountTZS: Number(onboardForm.totalAmountTZS),
        downPaymentTZS: Number(onboardForm.downPaymentTZS),
        paymentFrequency: onboardForm.paymentFrequency,
        instalmentCount: Number(onboardForm.instalmentCount),
        gracePeriodDays: Number(onboardForm.gracePeriodDays)
      };
      if (customerMode === 'existing') {
        payload.customerId = onboardForm.customerId;
      } else {
        payload.newCustomer = {
          firstName: onboardForm.firstName.trim(),
          lastName: onboardForm.lastName.trim(),
          phone: onboardForm.phone.trim(),
          email: onboardForm.email.trim() || undefined,
          idNumber: onboardForm.idNumber.trim(),
          city: onboardForm.city.trim() || undefined,
          address: onboardForm.address.trim() || undefined
        };
      }
      const res = await apiFieldAgents.quickOnboard(onboardForm.agentId, payload);
      setOnboardResult({
        agreementNumber: res.agreement.agreementNumber,
        deviceId: onboardForm.deviceId,
        commissionTZS: Number(res.commission?.commissionAmountTZS || 0)
      });
      showToast(`Sale completed: ${res.agreement.agreementNumber} issued.`);
      setOnboardForm((prev) => ({
        ...prev,
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        idNumber: '',
        address: '',
        deviceId: ''
      }));
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Field onboarding failed.');
    } finally {
      setOnboardBusy(false);
    }
  };

  const activeAgents = agents.filter((a) => a.status === 'ACTIVE');

  return (
    <div className="space-y-5 max-w-[1360px] mx-auto pb-10">
      {/* Open Architectural Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">Agents</h1>
          <p className="text-[13px] text-[#667085] mt-0.5">
            Manage field officers, partner dealer shops, territories, portfolio health, and commissions.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={loadAll} title="Refresh" className="btn-icon">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canQuickOnboard && (
            <button
              type="button"
              onClick={() => setActiveTab('onboard')}
              className="btn-secondary"
            >
              <Laptop className="w-3.5 h-3.5" />
              Field Sale
            </button>
          )}
          {canManageAgents && (
            <button type="button" onClick={openAddAgent} className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              Add Agent
            </button>
          )}
        </div>
      </div>

      {/* Feedback */}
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

      {/* Unified 4-Metric Hairline KPI Strip */}
      <div className="surface-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] overflow-hidden">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#667085]">Active Agents</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1 tabular-nums">
            {summary.activeAgents}
          </div>
          <div className="text-xs text-[#667085] mt-1 tabular-nums">
            {summary.totalAgents} total · {summary.dealerShops} dealer shops
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#667085]">Deals This Month</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1 tabular-nums">
            {summary.monthlyDeals}
          </div>
          <div className="text-xs text-[#667085] mt-1">
            Originated across all routes
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#667085]">Portfolio Health</div>
          <div
            className={`text-2xl font-semibold mt-1 tabular-nums ${
              summary.overallHealthPercent < 80 ? 'text-[#B42318]' : 'text-[#101828]'
            }`}
          >
            {summary.overallHealthPercent}%
          </div>
          <div className="text-xs text-[#667085] mt-1 tabular-nums">
            {summary.overallAtRiskDeals > 0
              ? `${summary.overallAtRiskDeals} locked / overdue deals`
              : 'All agent deals current'}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-[#667085]">Commissions Payable</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1 tabular-nums">
            <span className="text-sm font-medium text-[#667085] mr-1">TZS</span>
            {summary.totalPayableCommissionTZS.toLocaleString()}
          </div>
          <div className="text-xs text-[#667085] mt-1 tabular-nums">
            TZS {summary.totalPaidCommissionTZS.toLocaleString()} paid to date
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#EAECF0] overflow-x-auto">
        {[
          { key: 'network' as const, label: 'Agent Network', count: agents.length, icon: UserCheck },
          { key: 'commissions' as const, label: 'Commissions & Payouts', count: commissions.length, icon: CreditCard },
          ...(canQuickOnboard
            ? [{ key: 'onboard' as const, label: 'Field Onboarding Desk', icon: Laptop }]
            : [])
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#667085] hover:text-[#101828]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
              {tab.count !== undefined && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-[#F2F4F7] text-[10px] text-[#475467] tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================== TAB 1: AGENT NETWORK ===================== */}
      {activeTab === 'network' && (
        <div className="space-y-4">
          <div className="surface-card p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search agent name, code, dealer shop, or territory…"
                className="input-compact pl-8 h-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white border border-[#D0D5DD] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Types</option>
                <option value="FIELD_OFFICER">Field Officer</option>
                <option value="DEALER_SHOP">Dealer Shop</option>
                <option value="SALES_REP">Sales Rep</option>
                <option value="RECOVERY_AGENT">Recovery Agent</option>
              </select>

              <select
                value={filterBranch}
                onChange={(e) => setFilterBranch(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white border border-[#D0D5DD] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white border border-[#D0D5DD] text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="PENDING_KYC">Pending KYC</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="TERMINATED">Terminated</option>
              </select>
            </div>
          </div>

          <div className="surface-card overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs text-[#667085]">Loading agents…</div>
            ) : filteredAgents.length === 0 ? (
              <div className="p-12 text-center">
                <UserCheck className="w-8 h-8 text-[#98A2B3] mx-auto mb-2" />
                <div className="text-sm font-medium text-[#101828]">No agents registered yet</div>
                <p className="text-xs text-[#667085] mt-1 max-w-sm mx-auto">
                  Add field officers, partner dealer shops, or sales reps to track sales, territories, portfolio health, and commissions.
                </p>
                <button type="button" onClick={openAddAgent} className="btn-primary mt-4">
                  <Plus className="w-3.5 h-3.5" />
                  Add First Agent
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="table-header">
                    <tr>
                      <th className="py-2.5 px-4">Agent</th>
                      <th className="py-2.5 px-3">Territory / Shop</th>
                      <th className="py-2.5 px-3">Monthly Target</th>
                      <th className="py-2.5 px-3 text-right">Volume</th>
                      <th className="py-2.5 px-3">Health</th>
                      <th className="py-2.5 px-3 text-right">Payable</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {filteredAgents.map((a) => {
                      const badge = getAgentStatusBadge(a.status);
                      return (
                        <tr key={a.id} className="hover:bg-[#F9FAFB] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#101828]">
                              {a.firstName} {a.lastName}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#667085]">
                              <span className="font-mono">{a.agentCode}</span>
                              <span>·</span>
                              <span>{TYPE_LABELS[a.agentType]}</span>
                              {a.hasLoginAccount && (
                                <span className="px-1.5 py-0 rounded bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF] text-[9.5px] font-medium">
                                  Login
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="text-[#344054] flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-[#98A2B3] shrink-0" />
                              <span className="truncate max-w-[150px]">{a.territory || 'Unassigned'}</span>
                            </div>
                            <div className="text-[11px] text-[#667085] mt-0.5 flex items-center gap-1 truncate max-w-[160px]">
                              <Building className="w-3 h-3 text-[#98A2B3] shrink-0" />
                              {a.shopName || a.branch?.name || 'All Branches'}
                            </div>
                          </td>

                          <td className="py-3 px-3 min-w-[130px]">
                            <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                              <span className="font-medium text-[#101828]">
                                {a.thisMonthDeals} / {a.monthlyTargetUnits}
                              </span>
                              <span className="text-[#667085]">{a.targetProgressPercent}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#F2F4F7] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#059669] transition-all"
                                style={{ width: `${a.targetProgressPercent}%` }}
                              />
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className="font-medium text-[#101828]">
                              TZS {a.totalFinancedVolumeTZS.toLocaleString()}
                            </div>
                            <div className="text-[10.5px] text-[#667085]">
                              {a.totalDeals} deals · {a.customerCount} clients
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="tabular-nums font-medium text-[#101828]">
                              {a.portfolioHealth.healthPercent}%
                            </div>
                            <div className="text-[10.5px] text-[#667085] tabular-nums">
                              {a.portfolioHealth.atRiskCount > 0
                                ? `${a.portfolioHealth.atRiskCount} at risk`
                                : 'Healthy'}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className="font-medium text-[#101828]">
                              TZS {a.payableCommissionTZS.toLocaleString()}
                            </div>
                            <div className="text-[10.5px] text-[#667085]">
                              {a.commissionType === 'PERCENTAGE'
                                ? `${a.commissionRate}% / sale`
                                : `TZS ${a.commissionRate.toLocaleString()} / sale`}
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <span className={badge.cls}>
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              {badge.label}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenDetail(a.id)}
                                title="View profile & portfolio"
                                className="btn-ghost h-7 w-7 p-0"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canManageAgents && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditAgent(a)}
                                    title="Edit agent"
                                    className="btn-ghost h-7 w-7 p-0"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAgentStatus(a)}
                                    title={a.status === 'ACTIVE' ? 'Suspend agent' : 'Activate agent'}
                                    className="btn-ghost h-7 w-7 p-0"
                                  >
                                    {a.status === 'ACTIVE' ? (
                                      <Lock className="w-3.5 h-3.5 text-[#B42318]" />
                                    ) : (
                                      <Unlock className="w-3.5 h-3.5 text-[#059669]" />
                                    )}
                                  </button>
                                </>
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
        </div>
      )}

      {/* ===================== TAB 2: COMMISSIONS & PAYOUTS ===================== */}
      {activeTab === 'commissions' && (
        <div className="space-y-4">
          <div className="surface-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={commFilterAgent}
                onChange={(e) => setCommFilterAgent(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white border border-[#D0D5DD] text-xs text-[#344054]"
              >
                <option value="ALL">All Agents</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agentCode} · {a.firstName} {a.lastName}
                  </option>
                ))}
              </select>

              <select
                value={commFilterStatus}
                onChange={(e) => setCommFilterStatus(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white border border-[#D0D5DD] text-xs text-[#344054]"
              >
                <option value="ALL">All Status</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="PAID">Paid</option>
                <option value="CLAWBACK">Clawback</option>
              </select>

              <span className="text-[11px] text-[#667085] ml-1 tabular-nums">
                Pending: TZS {commTotals.pendingTZS.toLocaleString()} · Approved: TZS {commTotals.approvedTZS.toLocaleString()} · Paid: TZS {commTotals.paidTZS.toLocaleString()}
              </span>
            </div>

            {canManageCommissions && (
              <button
                type="button"
                onClick={() => setManualCommModal(true)}
                disabled={agents.length === 0}
                className="btn-primary shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Bonus / Clawback
              </button>
            )}
          </div>

          <div className="surface-card overflow-hidden">
            {filteredCommissions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#667085]">
                No commission entries recorded yet. Commissions auto-accrue when agents close hire purchase or rental agreements.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="table-header">
                    <tr>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-3">Agent</th>
                      <th className="py-2.5 px-3">Type / Notes</th>
                      <th className="py-2.5 px-3 text-right">Deal Value</th>
                      <th className="py-2.5 px-3 text-right">Commission</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0]">
                    {filteredCommissions.map((c) => {
                      const badge = getCommissionBadge(c.status);
                      return (
                        <tr key={c.id} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 px-4 text-[#667085] tabular-nums whitespace-nowrap">
                            {new Date(c.createdAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric'
                            })}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#101828]">
                              {c.agent ? `${c.agent.firstName} ${c.agent.lastName}` : 'Agent'}
                            </div>
                            <div className="text-[11px] font-mono text-[#667085]">
                              {c.agent?.agentCode} · {c.agent?.payoutPhone || c.agent?.phone}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#344054]">{c.entryType}</div>
                            <div className="text-[11px] text-[#667085] truncate max-w-[220px]">
                              {c.notes || c.paymentReference || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#667085] whitespace-nowrap">
                            {c.dealAmountTZS > 0 ? `TZS ${c.dealAmountTZS.toLocaleString()}` : '—'}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                              c.commissionAmountTZS < 0 ? 'text-[#B42318]' : 'text-[#101828]'
                            }`}
                          >
                            TZS {c.commissionAmountTZS.toLocaleString()}
                          </td>
                          <td className="py-3 px-3">
                            <span className={badge.cls}>
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              {badge.label}
                            </span>
                            {c.paymentReference && (
                              <div className="text-[10px] font-mono text-[#667085] mt-0.5">
                                {c.paymentReference}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {canManageCommissions ? (
                            <div className="inline-flex items-center gap-1.5">
                              {c.status === 'PENDING' && (
                                <button
                                  type="button"
                                  onClick={() => handleApproveCommission(c)}
                                  className="btn-secondary h-7 px-2 text-[11px]"
                                >
                                  Approve
                                </button>
                              )}
                              {(c.status === 'PENDING' || c.status === 'APPROVED') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayingComm(c);
                                    setPaymentRef('');
                                  }}
                                  className="btn-primary h-7 px-2 text-[11px]"
                                >
                                  Mark Paid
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

      {/* ===================== TAB 3: WATU QUICK FIELD ONBOARDING DESK ===================== */}
      {canQuickOnboard && activeTab === 'onboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleQuickOnboard} className="lg:col-span-8 surface-card p-5 space-y-5">
            <div className="pb-3 border-b border-[#EAECF0]">
              <h2 className="text-sm font-semibold text-[#101828]">Field Sale &amp; Onboarding Desk</h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Onboard a borrower, assign an available device, create the instalment schedule, and accrue the agent&apos;s commission in one step.
              </p>
            </div>

            {onboardResult && (
              <div className="p-3.5 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs text-[#027A48] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  Contract <span className="font-mono font-semibold">{onboardResult.agreementNumber}</span> activated. Commission accrued:{' '}
                  <span className="font-semibold tabular-nums">TZS {onboardResult.commissionTZS.toLocaleString()}</span>.
                </div>
                <Link href="/devices" className="btn-secondary h-7 px-2.5 text-[11px] shrink-0">
                  Open Device Lock / QR
                  <ArrowUpRight className="w-3 h-3" />
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Originating Agent *</label>
                <select
                  required
                  value={onboardForm.agentId}
                  onChange={(e) => setOnboardForm({ ...onboardForm, agentId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">Select active agent…</option>
                  {activeAgents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.agentCode} · {a.firstName} {a.lastName} ({TYPE_LABELS[a.agentType]})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Available Device *</label>
                <select
                  required
                  value={onboardForm.deviceId}
                  onChange={(e) => setOnboardForm({ ...onboardForm, deviceId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">Select available device…</option>
                  {availableDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.manufacturer} {d.model} · {d.serialNumber}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Customer KYC Section */}
            <div className="p-4 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#101828]">Borrower KYC</span>
                <div className="inline-flex p-0.5 rounded-lg bg-[#F2F4F7] border border-[#EAECF0]">
                  <button
                    type="button"
                    onClick={() => setCustomerMode('new')}
                    className={`h-6 px-2.5 rounded-md text-[11px] font-medium ${
                      customerMode === 'new' ? 'bg-white text-[#101828] shadow-sm' : 'text-[#667085]'
                    }`}
                  >
                    New Borrower
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode('existing')}
                    className={`h-6 px-2.5 rounded-md text-[11px] font-medium ${
                      customerMode === 'existing' ? 'bg-white text-[#101828] shadow-sm' : 'text-[#667085]'
                    }`}
                  >
                    Existing
                  </button>
                </div>
              </div>

              {customerMode === 'existing' ? (
                <select
                  required
                  value={onboardForm.customerId}
                  onChange={(e) => setOnboardForm({ ...onboardForm, customerId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">Select customer…</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName} · {c.phone}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    placeholder="First name *"
                    value={onboardForm.firstName}
                    onChange={(e) => setOnboardForm({ ...onboardForm, firstName: e.target.value })}
                    className="input-compact"
                  />
                  <input
                    required
                    placeholder="Last name *"
                    value={onboardForm.lastName}
                    onChange={(e) => setOnboardForm({ ...onboardForm, lastName: e.target.value })}
                    className="input-compact"
                  />
                  <input
                    required
                    placeholder="Phone (+255...) *"
                    value={onboardForm.phone}
                    onChange={(e) => setOnboardForm({ ...onboardForm, phone: e.target.value })}
                    className="input-compact font-mono"
                  />
                  <input
                    required
                    placeholder="National ID / NIDA *"
                    value={onboardForm.idNumber}
                    onChange={(e) => setOnboardForm({ ...onboardForm, idNumber: e.target.value })}
                    className="input-compact font-mono"
                  />
                  <input
                    placeholder="Email (optional)"
                    type="email"
                    value={onboardForm.email}
                    onChange={(e) => setOnboardForm({ ...onboardForm, email: e.target.value })}
                    className="input-compact"
                  />
                  <input
                    placeholder="City / Region"
                    value={onboardForm.city}
                    onChange={(e) => setOnboardForm({ ...onboardForm, city: e.target.value })}
                    className="input-compact"
                  />
                </div>
              )}
            </div>

            {/* Financing Terms */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Device Price (TZS)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={onboardForm.totalAmountTZS}
                  onChange={(e) => setOnboardForm({ ...onboardForm, totalAmountTZS: Number(e.target.value) })}
                  className="input-compact tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Down Payment</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={onboardForm.downPaymentTZS}
                  onChange={(e) => setOnboardForm({ ...onboardForm, downPaymentTZS: Number(e.target.value) })}
                  className="input-compact tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Frequency</label>
                <select
                  value={onboardForm.paymentFrequency}
                  onChange={(e) => setOnboardForm({ ...onboardForm, paymentFrequency: e.target.value })}
                  className="input-compact"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="BIWEEKLY">Biweekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#344054] mb-1">Instalments</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  required
                  value={onboardForm.instalmentCount}
                  onChange={(e) => setOnboardForm({ ...onboardForm, instalmentCount: Number(e.target.value) })}
                  className="input-compact tabular-nums"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#EAECF0] flex justify-end">
              <button
                type="submit"
                disabled={onboardBusy || activeAgents.length === 0 || availableDevices.length === 0}
                className="btn-primary"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {onboardBusy ? 'Processing…' : 'Complete Sale & Accrue Commission'}
              </button>
            </div>
          </form>

          {/* Live Summary Card */}
          <div className="lg:col-span-4 surface-card p-5 space-y-4 h-fit">
            <div className="pb-3 border-b border-[#EAECF0]">
              <h3 className="text-sm font-semibold text-[#101828]">Deal Preview</h3>
              <p className="text-[11px] text-[#667085] mt-0.5">Live instalment and commission summary.</p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#667085]">Financed Balance</span>
                <span className="font-medium text-[#101828] tabular-nums">
                  TZS {onboardFinanced.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#667085]">Instalment ({onboardForm.paymentFrequency.toLowerCase()})</span>
                <span className="font-semibold text-[#101828] tabular-nums">
                  TZS {onboardInstalment.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#667085]">Total Periods</span>
                <span className="font-medium text-[#101828] tabular-nums">{onboardForm.instalmentCount}</span>
              </div>
              <div className="pt-2.5 border-t border-[#EAECF0] flex justify-between items-center">
                <span className="text-[#667085]">Agent Commission</span>
                <span className="font-semibold text-[#059669] tabular-nums">
                  TZS {previewCommission.toLocaleString()}
                </span>
              </div>
              {selectedOnboardAgent && (
                <div className="text-[11px] text-[#667085]">
                  Credited to {selectedOnboardAgent.firstName} {selectedOnboardAgent.lastName} ({selectedOnboardAgent.agentCode})
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== ADD / EDIT AGENT MODAL ===================== */}
      {agentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold text-[#101828]">
                {editingAgent ? `Edit Agent · ${editingAgent.agentCode}` : 'Add Organization Agent'}
              </h3>
              <button type="button" onClick={() => setAgentModalOpen(false)} className="btn-ghost h-7 w-7 p-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAgent} className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Agent Type *</label>
                  <select
                    value={agentForm.agentType}
                    onChange={(e) => setAgentForm({ ...agentForm, agentType: e.target.value as FieldAgentType })}
                    className="input-compact"
                  >
                    <option value="FIELD_OFFICER">Field Officer (Front Officer)</option>
                    <option value="DEALER_SHOP">Partner Dealer Shop</option>
                    <option value="SALES_REP">Territory Sales Rep</option>
                    <option value="RECOVERY_AGENT">Recovery / Collections Agent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Agent Code (auto if blank)</label>
                  <input
                    type="text"
                    value={agentForm.agentCode}
                    onChange={(e) => setAgentForm({ ...agentForm, agentCode: e.target.value })}
                    placeholder="e.g. AGT-001"
                    className="input-compact font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">First Name *</label>
                  <input
                    required
                    value={agentForm.firstName}
                    onChange={(e) => setAgentForm({ ...agentForm, firstName: e.target.value })}
                    className="input-compact"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Last Name *</label>
                  <input
                    required
                    value={agentForm.lastName}
                    onChange={(e) => setAgentForm({ ...agentForm, lastName: e.target.value })}
                    className="input-compact"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Phone *</label>
                  <input
                    required
                    value={agentForm.phone}
                    onChange={(e) => setAgentForm({ ...agentForm, phone: e.target.value })}
                    placeholder="+255 7XX XXX XXX"
                    className="input-compact font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">National ID / NIDA</label>
                  <input
                    value={agentForm.nationalId}
                    onChange={(e) => setAgentForm({ ...agentForm, nationalId: e.target.value })}
                    className="input-compact font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Territory / Route</label>
                  <input
                    value={agentForm.territory}
                    onChange={(e) => setAgentForm({ ...agentForm, territory: e.target.value })}
                    placeholder="e.g. Kariakoo / Kinondoni"
                    className="input-compact"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Dealer Shop Name</label>
                  <input
                    value={agentForm.shopName}
                    onChange={(e) => setAgentForm({ ...agentForm, shopName: e.target.value })}
                    placeholder="Optional retail shop"
                    className="input-compact"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Assigned Branch</label>
                  <select
                    value={agentForm.branchId}
                    onChange={(e) => setAgentForm({ ...agentForm, branchId: e.target.value })}
                    className="input-compact"
                  >
                    <option value="">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Payout Mobile Number</label>
                  <input
                    value={agentForm.payoutPhone}
                    onChange={(e) => setAgentForm({ ...agentForm, payoutPhone: e.target.value })}
                    placeholder="Same as phone if blank"
                    className="input-compact font-mono"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Commission Type</label>
                  <select
                    value={agentForm.commissionType}
                    onChange={(e) => setAgentForm({ ...agentForm, commissionType: e.target.value as CommissionType })}
                    className="input-compact"
                  >
                    <option value="FIXED">Fixed (TZS / sale)</option>
                    <option value="PERCENTAGE">% of Deal Value</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">
                    {agentForm.commissionType === 'PERCENTAGE' ? 'Rate (%)' : 'Amount (TZS)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={agentForm.commissionType === 'PERCENTAGE' ? '0.5' : '500'}
                    value={agentForm.commissionRate}
                    onChange={(e) => setAgentForm({ ...agentForm, commissionRate: Number(e.target.value) })}
                    className="input-compact tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Monthly Target</label>
                  <input
                    type="number"
                    min={1}
                    value={agentForm.monthlyTargetUnits}
                    onChange={(e) => setAgentForm({ ...agentForm, monthlyTargetUnits: Number(e.target.value) })}
                    className="input-compact tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Email</label>
                  <input
                    type="email"
                    value={agentForm.email}
                    onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
                    placeholder="agent@company.com"
                    className="input-compact"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#344054] mb-1">Status</label>
                  <select
                    value={agentForm.status}
                    onChange={(e) => setAgentForm({ ...agentForm, status: e.target.value as FieldAgentStatus })}
                    className="input-compact"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="PENDING_KYC">Pending KYC</option>
                    <option value="SUSPENDED">Suspended</option>
                    <option value="TERMINATED">Terminated</option>
                  </select>
                </div>
              </div>

              {!editingAgent && (
                <div className="p-3 rounded-lg border border-[#EAECF0] space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agentForm.createLoginAccount}
                      onChange={(e) => setAgentForm({ ...agentForm, createLoginAccount: e.target.checked })}
                      className="rounded border-[#D0D5DD]"
                    />
                    <span className="text-xs font-medium text-[#101828]">
                      Also create a dashboard login account (Field Agent role)
                    </span>
                  </label>
                  {agentForm.createLoginAccount && (
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={agentForm.password}
                      onChange={(e) => setAgentForm({ ...agentForm, password: e.target.value })}
                      placeholder="Initial password (min 8 chars) *"
                      className="input-compact"
                    />
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button type="button" onClick={() => setAgentModalOpen(false)} className="btn-ghost">
                  Cancel
                </button>
                <button type="submit" disabled={savingAgent} className="btn-primary">
                  <Save className="w-3.5 h-3.5" />
                  {savingAgent ? 'Saving…' : editingAgent ? 'Save Changes' : 'Register Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== AGENT DETAIL MODAL ===================== */}
      {detailAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] flex items-center justify-between shrink-0">
              <div className="text-sm font-semibold text-[#101828]">
                {loadingDetail
                  ? 'Loading agent…'
                  : `${detailAgent.firstName} ${detailAgent.lastName} · ${detailAgent.agentCode}`}
              </div>
              <button type="button" onClick={() => setDetailAgent(null)} className="btn-ghost h-7 w-7 p-0">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!loadingDetail && detailAgent.id && (
              <div className="overflow-y-auto px-5 py-4 space-y-4 text-xs">
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                    <div className="text-[11px] text-[#667085]">Health</div>
                    <div className="text-lg font-semibold text-[#101828] tabular-nums">
                      {detailAgent.portfolioHealth?.healthPercent ?? 100}%
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                    <div className="text-[11px] text-[#667085]">Borrowers</div>
                    <div className="text-lg font-semibold text-[#101828] tabular-nums">
                      {detailAgent.customers?.length || 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                    <div className="text-[11px] text-[#667085]">Deals</div>
                    <div className="text-lg font-semibold text-[#101828] tabular-nums">
                      {(detailAgent.financingAgreements?.length || 0) + (detailAgent.rentalAgreements?.length || 0)}
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#101828] mb-2">Recent Agreements</h4>
                  <div className="rounded-lg border border-[#EAECF0] divide-y divide-[#EAECF0]">
                    {(detailAgent.financingAgreements || []).length === 0 ? (
                      <div className="p-4 text-center text-[#667085]">No financed agreements yet.</div>
                    ) : (
                      detailAgent.financingAgreements.slice(0, 8).map((f: any) => (
                        <div key={f.id} className="px-3 py-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-mono font-medium text-[#101828]">{f.agreementNumber}</div>
                            <div className="text-[11px] text-[#667085]">
                              {f.customer?.firstName} {f.customer?.lastName} · {f.device?.manufacturer} {f.device?.model}
                            </div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-medium text-[#101828]">TZS {Number(f.totalContractualTZS).toLocaleString()}</div>
                            <div className="text-[10.5px] text-[#667085]">{f.status}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== MANUAL BONUS / CLAWBACK MODAL ===================== */}
      {manualCommModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-md p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <h3 className="text-sm font-semibold text-[#101828]">Record Bonus / Clawback</h3>
              <button type="button" onClick={() => setManualCommModal(false)} className="btn-ghost h-7 w-7 p-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddManualCommission} className="space-y-3 mt-4 text-xs">
              <select
                required
                value={manualCommForm.fieldAgentId}
                onChange={(e) => setManualCommForm({ ...manualCommForm, fieldAgentId: e.target.value })}
                className="input-compact"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agentCode} · {a.firstName} {a.lastName}
                  </option>
                ))}
              </select>
              <select
                value={manualCommForm.entryType}
                onChange={(e) => setManualCommForm({ ...manualCommForm, entryType: e.target.value as any })}
                className="input-compact"
              >
                <option value="BONUS">Monthly Bonus (+)</option>
                <option value="ADJUSTMENT">Adjustment (+)</option>
                <option value="CLAWBACK">Default Clawback (-)</option>
              </select>
              <input
                type="number"
                required
                min={1}
                value={manualCommForm.amountTZS}
                onChange={(e) => setManualCommForm({ ...manualCommForm, amountTZS: Number(e.target.value) })}
                placeholder="Amount (TZS)"
                className="input-compact tabular-nums"
              />
              <input
                value={manualCommForm.notes}
                onChange={(e) => setManualCommForm({ ...manualCommForm, notes: e.target.value })}
                placeholder="Reason / reference note"
                className="input-compact"
              />
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setManualCommModal(false)} className="btn-ghost">Cancel</button>
                <button type="submit" className="btn-primary">Save Entry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MARK COMMISSION PAID MODAL ===================== */}
      {payingComm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px]">
          <div className="modal-panel w-full max-w-sm p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <h3 className="text-sm font-semibold text-[#101828]">Mark Commission Paid</h3>
              <button type="button" onClick={() => setPayingComm(null)} className="btn-ghost h-7 w-7 p-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleMarkPaid} className="space-y-3 mt-4 text-xs">
              <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                <div className="font-medium text-[#101828]">
                  {payingComm.agent?.firstName} {payingComm.agent?.lastName} ({payingComm.agent?.agentCode})
                </div>
                <div className="text-[#667085] mt-0.5 tabular-nums">
                  Amount: <strong className="text-[#101828]">TZS {payingComm.commissionAmountTZS.toLocaleString()}</strong>
                </div>
                <div className="text-[#667085] font-mono mt-0.5">
                  Send to: {payingComm.agent?.payoutPhone || payingComm.agent?.phone}
                </div>
              </div>
              <input
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="M-Pesa / Tigo Pesa / Bank ref (optional)"
                className="input-compact font-mono"
              />
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setPayingComm(null)} className="btn-ghost">Cancel</button>
                <button type="submit" className="btn-primary">Confirm Paid</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
