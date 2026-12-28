'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Download,
  AlertCircle,
  Plus,
  ArrowRight,
  RefreshCw,
  X,
  Laptop,
  Users,
  Eye,
  ChevronLeft,
  ChevronRight,
  DollarSign
} from '../../components/SolarIcons';
import { apiFinancing, apiCustomers, apiDevices, apiFieldAgents, FinancingAgreement, Customer, Device, FieldAgent } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

export default function FinancingPage() {
  const { hasPermission } = usePermissions();
  const canCreateFinancing = hasPermission('financing:create');
  const canManageFinancing = hasPermission('financing:manage');
  const canReadAgents = hasPermission('agents:read');

  const [agreements, setAgreements] = useState<FinancingAgreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [agents, setAgents] = useState<FieldAgent[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // View Agreement Detail Modal
  const [detailAgreementId, setDetailAgreementId] = useState<string | null>(null);
  const [agreementDetail, setAgreementDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    customerId: '',
    deviceId: '',
    totalAmountTZS: 1800000,
    downPaymentTZS: 300000,
    paymentFrequency: 'MONTHLY',
    instalmentCount: 6,
    startDate: new Date().toISOString().split('T')[0],
    gracePeriodDays: 3,
    fieldAgentId: ''
  });

  const loadAgreements = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFinancing.list({
        status: statusFilter !== 'ALL' ? statusFilter : undefined
      });
      setAgreements(data.agreements || []);
      setCurrentPage(1);
    } catch (err: any) {
      console.error('Failed to load financing agreements:', err);
      setError(err.message || 'Failed to load financing agreements.');
    } finally {
      setLoading(false);
    }
  };

  const loadDependencies = async () => {
    try {
      const [cRes, dRes, aRes] = await Promise.all([
        apiCustomers.list(),
        apiDevices.list({ status: 'AVAILABLE' }),
        canReadAgents ? apiFieldAgents.list({ status: 'ACTIVE' }).catch(() => ({ agents: [] })) : Promise.resolve({ agents: [] })
      ]);
      setCustomers(cRes.customers || []);
      setDevices(dRes.devices || []);
      setAgents(aRes.agents || []);
      if (cRes.customers?.length > 0 && !formData.customerId) {
        setFormData(prev => ({ ...prev, customerId: cRes.customers[0].id }));
      }
      if (dRes.devices?.length > 0 && !formData.deviceId) {
        setFormData(prev => ({ ...prev, deviceId: dRes.devices[0].id }));
      }
    } catch (err) {
      console.warn('Failed to load dependency dropdowns:', err);
    }
  };

  useEffect(() => {
    loadAgreements();
  }, [statusFilter]);

  const handleOpenCreateModal = async () => {
    await loadDependencies();
    setIsCreateModalOpen(true);
  };

  const handleOpenDetail = async (id: string) => {
    setDetailAgreementId(id);
    setLoadingDetail(true);
    try {
      const res = await apiFinancing.get(id);
      setAgreementDetail(res.agreement);
    } catch (err: any) {
      setError(err.message || 'Failed to load agreement details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (!formData.customerId || !formData.deviceId) {
        throw new Error('Please select both a verified customer and an available laptop.');
      }

      const res = await apiFinancing.create({
        ...formData,
        fieldAgentId: formData.fieldAgentId || null,
        startDate: new Date(formData.startDate).toISOString(),
        totalAmountTZS: Number(formData.totalAmountTZS),
        downPaymentTZS: Number(formData.downPaymentTZS),
        instalmentCount: Number(formData.instalmentCount)
      });

      setSuccess(`Agreement ${res.agreement.agreementNumber} created.`);
      setIsCreateModalOpen(false);
      await loadAgreements();
      setTimeout(() => setSuccess(null), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to create financing agreement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadCertificate = async (agr: { id: string; agreementNumber: string }) => {
    try {
      const blob = await apiFinancing.getCertificate(agr.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ido_Ownership_Certificate_${agr.agreementNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      setSuccess(`Downloaded official cryptographic ownership certificate for ${agr.agreementNumber}.`);
      setTimeout(() => setSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to download certificate.');
    }
  };

  const totalPages = Math.ceil(agreements.length / itemsPerPage) || 1;
  const paginated = agreements.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Hire Purchase
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Track instalment schedules, balances, and ownership discharge certificates.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={loadAgreements}
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreateFinancing && (
            <button
              onClick={handleOpenCreateModal}
              className="btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              Create HP Agreement
            </button>
          )}
        </div>
      </div>

      {success && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto text-xs glass-panel p-3 rounded-xl border border-[#EAECF0] pb-2 sm:pb-3">
        {['ALL', 'ACTIVE', 'OVERDUE', 'GRACE_PERIOD', 'RESTRICTED', 'OWNERSHIP_TRANSFERRED'].map(f => (
          <button
            key={f}
            onClick={() => setStatusFilter(f)}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
              statusFilter === f
                ? 'bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]'
                : 'text-[#667085] hover:text-[#344054] hover:bg-[#F2F4F7]'
            }`}
          >
            {f.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Agreements List */}
      {loading ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-[#EAECF0] text-[#667085]">
          <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          Loading hire purchase agreements…
        </div>
      ) : agreements.length === 0 ? (
        <div className="metis-card p-12 text-center rounded-xl border border-[#EAECF0] text-[#667085]">
          <FileText className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
          <div className="text-base font-semibold text-[#101828]">No agreements found</div>
          <p className="text-xs text-[#667085] mt-1">
            Click &quot;Create HP Agreement&quot; to finance a laptop with an automated instalment plan.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {paginated.map(agr => {
            const total = Number(agr.totalAmountTZS || 0);
            const remaining = Number(agr.remainingBalanceTZS || 0);
            const paid = Math.max(0, total - remaining);
            const progressPercent = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
            const customerName = agr.customer ? `${agr.customer.firstName} ${agr.customer.lastName}` : 'Customer';
            const deviceName = agr.device ? `${agr.device.manufacturer} ${agr.device.model} (${agr.device.serialNumber})` : 'Hardware Device';

            return (
              <div
                key={agr.id}
                className="metis-card p-5 sm:p-6 rounded-xl border border-[#EAECF0] flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:border-[#B2DDFF] transition-colors"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className="font-mono font-bold text-[#101828] text-base">
                      {agr.agreementNumber}
                    </span>
                    {agr.status === 'OWNERSHIP_TRANSFERRED' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Ownership Transferred (Paid in Full)
                      </span>
                    ) : agr.status === 'ACTIVE' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]">
                        In Progress
                      </span>
                    ) : agr.status === 'GRACE_PERIOD' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]">
                        Grace Period
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA]">
                        {agr.status}
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-semibold text-[#344054]">
                    {customerName} &bull; <span className="text-[#175CD3]">{deviceName}</span>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5 max-w-md">
                    <div className="flex justify-between text-xs text-[#667085]">
                      <span>Repayment Progress</span>
                      <span className="font-mono text-[#101828] font-medium">
                        TZS {paid.toLocaleString()} / {total.toLocaleString()} ({progressPercent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F2F4F7] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          agr.status === 'OWNERSHIP_TRANSFERRED' ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Right Action Block */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 sm:gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#EAECF0]">
                  <div className="text-left lg:text-right">
                    <div className="text-xs text-[#667085]">Remaining Balance</div>
                    <div className="text-base sm:text-lg font-bold text-[#101828] font-mono">
                      TZS {remaining.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-[#667085]">
                      {agr.paidInstalmentCount || 0} of {agr.instalmentCount} instalments paid
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleOpenDetail(agr.id)}
                      title="View Schedule & Contract Details"
                      className="px-3 py-1.5 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] text-xs font-semibold flex items-center gap-1.5 border border-[#D0D5DD]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Details
                    </button>

                    {agr.status === 'OWNERSHIP_TRANSFERRED' ? (
                      canManageFinancing ? (
                        <button
                          onClick={() => handleDownloadCertificate(agr)}
                          className="px-3 py-1.5 rounded-xl bg-[#ECFDF3] hover:bg-[#D1FADF] text-[#027A48] border border-[#ABEFC6] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Certificate
                        </button>
                      ) : (
                        <span className="badge-ok">Transferred</span>
                      )
                    ) : (
                      <div className="px-2.5 py-1 rounded-lg bg-[#F2F4F7] text-[11px] font-mono text-[#667085] border border-[#D0D5DD]">
                        Title Retained
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {!loading && agreements.length > 0 && (
        <div className="glass-panel p-4 rounded-xl border border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] bg-[#F9FAFB]">
          <div>
            Page <span className="font-semibold text-[#101828]">{currentPage}</span> of{' '}
            <span className="font-semibold text-[#101828]">{totalPages}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* View Agreement Details Modal */}
      {detailAgreementId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-2xl p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            {loadingDetail || !agreementDetail ? (
              <div className="p-12 text-center text-[#667085]">
                <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                Loading contract and instalment schedule...
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
                  <div className="flex items-center gap-2.5">
                    <FileText className="w-5 h-5 text-[#175CD3]" />
                    <div>
                      <h2 className="text-base font-bold text-[#101828] font-mono">
                        {agreementDetail.agreementNumber}
                      </h2>
                      <span className="text-[11px] text-[#667085]">
                        Status: <strong className="text-[#175CD3]">{agreementDetail.status}</strong>
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setDetailAgreementId(null);
                      setAgreementDetail(null);
                    }}
                    className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4 my-5 text-xs">
                  {/* Financial Terms Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] font-mono">
                    <div>
                      <span className="text-[#667085] block text-[10px]">TOTAL VALUE</span>
                      <span className="font-bold text-[#101828] text-sm">
                        TZS {Number(agreementDetail.purchasePriceTZS || agreementDetail.totalContractualTZS || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#667085] block text-[10px]">DOWN PAYMENT</span>
                      <span className="font-bold text-[#175CD3] text-sm">
                        TZS {Number(agreementDetail.depositAmountTZS || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#667085] block text-[10px]">FINANCED</span>
                      <span className="font-bold text-[#175CD3] text-sm">
                        TZS {Number(agreementDetail.financedBalanceTZS || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#667085] block text-[10px]">INSTALMENT</span>
                      <span className="font-bold text-[#059669] text-sm">
                        TZS {Number(agreementDetail.instalmentAmountTZS || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Customer and Hardware */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0]">
                      <span className="text-[#667085] block mb-1">Borrower</span>
                      <div className="font-bold text-[#101828]">
                        {agreementDetail.customer?.firstName} {agreementDetail.customer?.lastName}
                      </div>
                      <div className="text-[#667085] mt-0.5">Phone: {agreementDetail.customer?.phone}</div>
                    </div>

                    <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0]">
                      <span className="text-[#667085] block mb-1">Financed Hardware</span>
                      <div className="font-bold text-[#101828]">
                        {agreementDetail.device?.manufacturer} {agreementDetail.device?.model}
                      </div>
                      <div className="font-mono text-[#175CD3] mt-0.5">
                        S/N: {agreementDetail.device?.serialNumber}
                      </div>
                    </div>
                  </div>

                  {/* Instalments Schedule Table */}
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
                    <div className="font-bold text-[#101828] text-xs flex items-center justify-between">
                      <span>Repayment Schedule ({agreementDetail.instalments?.length || 0} instalments)</span>
                      <span className="text-[10px] text-[#667085] font-normal">
                        Frequency: {agreementDetail.paymentFrequency}
                      </span>
                    </div>

                    <div className="max-h-48 overflow-y-auto divide-y divide-[#EAECF0]">
                      {agreementDetail.instalments?.map((inst: any) => (
                        <div key={inst.id} className="py-2 flex items-center justify-between text-[11px] font-mono">
                          <div>
                            <span className="font-semibold text-[#344054]">#{inst.instalmentNumber}</span>
                            <span className="text-[#667085] ml-2">
                              Due: {new Date(inst.dueDate).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[#101828]">TZS {Number(inst.totalAmountTZS).toLocaleString()}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              inst.paidAmountTZS >= inst.totalAmountTZS
                                ? 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]'
                                : 'bg-[#F2F4F7] text-[#667085]'
                            }`}>
                              {inst.paidAmountTZS >= inst.totalAmountTZS ? 'PAID' : 'PENDING'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#EAECF0] flex items-center justify-between">
                  {agreementDetail.status === 'OWNERSHIP_TRANSFERRED' && canManageFinancing && (
                    <button
                      onClick={() => handleDownloadCertificate(agreementDetail)}
                      className="px-3 py-1.5 rounded-xl bg-[#ECFDF3] text-[#027A48] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Official Certificate
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setDetailAgreementId(null);
                      setAgreementDetail(null);
                    }}
                    className="ml-auto btn-secondary"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create HP Agreement Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-lg p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#175CD3]" />
                <h2 className="text-lg font-bold text-[#101828]">Create Hire Purchase Agreement</h2>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAgreement} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-medium text-[#344054] mb-1">
                  Select Borrower (KYC Customer) *
                </label>
                {customers.length === 0 ? (
                  <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                    No customers found. Please add a customer in the Customers tab first.
                  </div>
                ) : (
                  <select
                    value={formData.customerId}
                    onChange={e => setFormData({ ...formData, customerId: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName} ({c.idNumber}) - {c.phone}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block font-medium text-[#344054] mb-1">
                  Select Device to Finance *
                </label>
                {devices.length === 0 ? (
                  <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                    No available devices found in inventory. Please register a device first.
                  </div>
                ) : (
                  <select
                    value={formData.deviceId}
                    onChange={e => setFormData({ ...formData, deviceId: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    {devices.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.manufacturer} {d.model} (S/N: {d.serialNumber})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Total Valuation (TZS)</label>
                  <input
                    type="number"
                    required
                    value={formData.totalAmountTZS}
                    onChange={e => setFormData({ ...formData, totalAmountTZS: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Deposit / Down Payment (TZS)</label>
                  <input
                    type="number"
                    value={formData.downPaymentTZS}
                    onChange={e => setFormData({ ...formData, downPaymentTZS: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Payment Frequency</label>
                  <select
                    value={formData.paymentFrequency}
                    onChange={e => setFormData({ ...formData, paymentFrequency: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="DAILY">Daily Collections</option>
                    <option value="WEEKLY">Weekly Collections</option>
                    <option value="BIWEEKLY">Bi-Weekly Collections</option>
                    <option value="MONTHLY">Monthly Instalments</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Number of Instalments</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={formData.instalmentCount}
                    onChange={e => setFormData({ ...formData, instalmentCount: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Start Date</label>
                  <input
                    type="date"
                    value={formData.startDate}
                    onChange={e => setFormData({ ...formData, startDate: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Grace Period (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={formData.gracePeriodDays}
                    onChange={e => setFormData({ ...formData, gracePeriodDays: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              {canReadAgents && (
              <div>
                <label className="block font-medium text-[#344054] mb-1">Attributed Agent (Optional — auto-accrues commission)</label>
                <select
                  value={formData.fieldAgentId}
                  onChange={e => setFormData({ ...formData, fieldAgentId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">None — Direct Sale</option>
                  {agents.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.agentCode} · {a.firstName} {a.lastName}{a.territory ? ` (${a.territory})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              )}

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || customers.length === 0 || devices.length === 0}
                  className="btn-primary"
                >
                  {submitting ? 'Generating Schedules...' : 'Sign Agreement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
