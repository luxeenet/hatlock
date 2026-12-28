'use client';

import React, { useState, useEffect } from 'react';
import {
  Repeat,
  Shield,
  CheckCircle2,
  AlertCircle,
  Plus,
  RefreshCw,
  X,
  Laptop,
  Users,
  Eye,
  ChevronLeft,
  ChevronRight
} from '../../components/SolarIcons';
import { apiRentals, apiCustomers, apiDevices, apiFieldAgents, RentalAgreement, Customer, Device, FieldAgent } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

export default function RentalsPage() {
  const { hasPermission } = usePermissions();
  const canCreateRental = hasPermission('rentals:create');
  const canReadAgents = hasPermission('agents:read');

  const [rentals, setRentals] = useState<RentalAgreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [agents, setAgents] = useState<FieldAgent[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // View Details Modal
  const [detailRentalId, setDetailRentalId] = useState<string | null>(null);
  const [rentalDetail, setRentalDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    customerId: '',
    deviceId: '',
    rentalRatePerPeriodTZS: 150000,
    paymentFrequency: 'MONTHLY',
    durationPeriods: 3,
    securityDepositTZS: 300000,
    startDate: new Date().toISOString().split('T')[0],
    notes: '',
    fieldAgentId: ''
  });

  const loadRentals = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRentals.list();
      setRentals(data.rentals || []);
      setCurrentPage(1);
    } catch (err: any) {
      console.error('Failed to load rentals:', err);
      setError(err.message || 'Failed to load rental agreements.');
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
    loadRentals();
  }, []);

  const handleOpenCreateModal = async () => {
    await loadDependencies();
    setIsCreateModalOpen(true);
  };

  const handleOpenDetail = async (id: string) => {
    setDetailRentalId(id);
    setLoadingDetail(true);
    try {
      const res = await apiRentals.get(id);
      setRentalDetail(res.rental);
    } catch (err: any) {
      setError(err.message || 'Failed to load rental agreement details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateRental = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (!formData.customerId || !formData.deviceId) {
        throw new Error('Please select both a verified customer and an available laptop.');
      }

      const res = await apiRentals.create({
        ...formData,
        fieldAgentId: formData.fieldAgentId || null,
        startDate: new Date(formData.startDate).toISOString(),
        rentalRatePerPeriodTZS: Number(formData.rentalRatePerPeriodTZS),
        durationPeriods: Number(formData.durationPeriods),
        securityDepositTZS: Number(formData.securityDepositTZS)
      });

      setSuccess(`Rental agreement ${res.rental.agreementNumber} created.`);
      setIsCreateModalOpen(false);
      await loadRentals();
      setTimeout(() => setSuccess(null), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to create rental agreement.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.ceil(rentals.length / itemsPerPage) || 1;
  const paginated = rentals.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Rentals
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Manage equipment leases, periodic rates, and security deposits.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={loadRentals}
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreateRental && (
            <button
              onClick={handleOpenCreateModal}
              className="btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Rental Agreement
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

      {/* Title Retention Notice Banner */}
      <div className="p-4 rounded-2xl bg-[#F9FAFB] border border-[#D9D6FE] flex items-start gap-3">
        <Shield className="w-5 h-5 text-[#6941C6] shrink-0 mt-0.5" />
        <div className="text-xs text-[#5925DC] leading-relaxed">
          <strong className="text-[#101828] font-semibold">Strict Title Retention Clause:</strong> All rental contracts retain full ownership with the business. Upon contract end or cancellation, devices are flagged for physical return and security deposit reconciliation.
        </div>
      </div>

      {/* Rentals List */}
      {loading ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-[#EAECF0] text-[#667085]">
          <div className="w-8 h-8 border-2 border-purple-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          Loading rental agreements…
        </div>
      ) : rentals.length === 0 ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-[#EAECF0] text-[#667085]">
          <Repeat className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
          <div className="text-base font-semibold text-[#101828]">No rental agreements found</div>
          <p className="text-xs text-[#667085] mt-1">
            Click &quot;Create Rental Agreement&quot; to issue a laptop lease with security deposit protection.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {paginated.map(rental => {
            const customerName = rental.customer ? `${rental.customer.firstName} ${rental.customer.lastName}` : 'Customer';
            const deviceName = rental.device ? `${rental.device.manufacturer} ${rental.device.model} (${rental.device.serialNumber})` : 'Hardware Device';
            const rate = Number(rental.rentalPriceTZS ?? rental.rentalRatePerPeriodTZS ?? 0);
            const deposit = Number(rental.securityDepositTZS ?? 0);
            const duration = rental.durationPeriods || (rental._count?.rentalCharges ?? 1);

            return (
              <div
                key={rental.id}
                className="metis-card p-5 sm:p-6 rounded-xl border border-[#EAECF0] flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:border-[#D9D6FE] transition-colors"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className="font-mono font-bold text-[#101828] text-base">
                      {rental.agreementNumber}
                    </span>
                    {rental.status === 'ACTIVE' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]">
                        Active Lease
                      </span>
                    ) : rental.status === 'RETURN_PENDING' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]">
                        Return Pending
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F3FF] text-[#6941C6] border border-[#D9D6FE]">
                        {rental.status}
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-semibold text-[#344054]">
                    {customerName} &bull; <span className="text-[#6941C6]">{deviceName}</span>
                  </div>

                  <div className="text-xs text-[#667085] flex flex-wrap gap-4">
                    <span>
                      Rate:{' '}
                      <strong className="text-[#101828] font-mono">
                        TZS {rate.toLocaleString()} / {rental.paymentFrequency}
                      </strong>
                    </span>
                    <span>
                      Duration: <strong className="text-[#101828]">{duration} periods</strong>
                    </span>
                    <span>
                      Deposit:{' '}
                      <strong className="text-[#059669] font-mono">
                        TZS {deposit.toLocaleString()}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#EAECF0]">
                  <button
                    onClick={() => handleOpenDetail(rental.id)}
                    className="px-3 py-1.5 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] text-xs font-semibold flex items-center gap-1.5 border border-[#D0D5DD]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Details
                  </button>
                  <div className="px-3.5 py-2 rounded-xl bg-[#F9FAFB] border border-[#D9D6FE] text-xs text-[#5925DC] font-medium whitespace-nowrap">
                    Title Retained
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {!loading && rentals.length > 0 && (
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

      {/* View Rental Detail Modal */}
      {detailRentalId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-2xl p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            {loadingDetail || !rentalDetail ? (
              <div className="p-12 text-center text-[#667085]">
                <div className="w-8 h-8 border-2 border-purple-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                Loading lease agreement and charges...
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
                  <div className="flex items-center gap-2.5">
                    <Repeat className="w-5 h-5 text-[#6941C6]" />
                    <div>
                      <h2 className="text-base font-bold text-[#101828] font-mono">
                        {rentalDetail.agreementNumber}
                      </h2>
                      <span className="text-[11px] text-[#667085]">
                        Status: <strong className="text-[#6941C6]">{rentalDetail.status}</strong>
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setDetailRentalId(null);
                      setRentalDetail(null);
                    }}
                    className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4 my-5 text-xs">
                  {/* Financial Terms Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] font-mono">
                    <div>
                      <span className="text-[#667085] block text-[10px]">PERIOD RATE</span>
                      <span className="font-bold text-[#101828] text-sm">
                        TZS {Number(rentalDetail.rentalPriceTZS || rentalDetail.rentalRatePerPeriodTZS || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#667085] block text-[10px]">SECURITY DEPOSIT</span>
                      <span className="font-bold text-[#059669] text-sm">
                        TZS {Number(rentalDetail.securityDepositTZS || 0).toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#667085] block text-[10px]">FREQUENCY</span>
                      <span className="font-bold text-[#6941C6] text-sm">
                        {rentalDetail.paymentFrequency}
                      </span>
                    </div>
                  </div>

                  {/* Customer and Hardware */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0]">
                      <span className="text-[#667085] block mb-1">Lessee Customer</span>
                      <div className="font-bold text-[#101828]">
                        {rentalDetail.customer?.firstName} {rentalDetail.customer?.lastName}
                      </div>
                      <div className="text-[#667085] mt-0.5">Phone: {rentalDetail.customer?.phone}</div>
                    </div>

                    <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0]">
                      <span className="text-[#667085] block mb-1">Rented Hardware</span>
                      <div className="font-bold text-[#101828]">
                        {rentalDetail.device?.manufacturer} {rentalDetail.device?.model}
                      </div>
                      <div className="font-mono text-[#175CD3] mt-0.5">
                        S/N: {rentalDetail.device?.serialNumber}
                      </div>
                    </div>
                  </div>

                  {/* Rental Charges Schedule */}
                  <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] space-y-2">
                    <div className="font-bold text-[#101828] text-xs flex items-center justify-between">
                      <span>Rental Invoices / Charges ({rentalDetail.rentalCharges?.length || 0})</span>
                      <span className="text-[10px] text-[#5925DC] font-medium">
                        Title Remains 100% with Lessor
                      </span>
                    </div>

                    <div className="max-h-48 overflow-y-auto divide-y divide-[#EAECF0]">
                      {rentalDetail.rentalCharges?.map((charge: any) => (
                        <div key={charge.id} className="py-2 flex items-center justify-between text-[11px] font-mono">
                          <div>
                            <span className="font-semibold text-[#344054]">Period #{charge.chargeNumber}</span>
                            <span className="text-[#667085] ml-2">
                              Due: {new Date(charge.dueDate).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[#101828]">TZS {Number(charge.amountTZS).toLocaleString()}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              charge.isPaid
                                ? 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]'
                                : 'bg-[#F2F4F7] text-[#667085]'
                            }`}>
                              {charge.isPaid ? 'PAID' : 'PENDING'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#EAECF0] flex justify-end">
                  <button
                    onClick={() => {
                      setDetailRentalId(null);
                      setRentalDetail(null);
                    }}
                    className="btn-secondary"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Rental Agreement Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-lg p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Repeat className="w-5 h-5 text-[#6941C6]" />
                <h2 className="text-lg font-bold text-[#101828]">Create Equipment Rental Agreement</h2>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRental} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-medium text-[#344054] mb-1">
                  Select Customer (Lessee) *
                </label>
                {customers.length === 0 ? (
                  <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                    No customers found. Please add a customer first.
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
                  Select Device to Rent *
                </label>
                {devices.length === 0 ? (
                  <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                    No available devices found in inventory.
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
                  <label className="block font-medium text-[#344054] mb-1">Rental Rate (TZS per period) *</label>
                  <input
                    type="number"
                    required
                    value={formData.rentalRatePerPeriodTZS}
                    onChange={e => setFormData({ ...formData, rentalRatePerPeriodTZS: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Security Deposit (TZS) *</label>
                  <input
                    type="number"
                    required
                    value={formData.securityDepositTZS}
                    onChange={e => setFormData({ ...formData, securityDepositTZS: Number(e.target.value) })}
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
                    <option value="DAILY">Daily Rent</option>
                    <option value="WEEKLY">Weekly Rent</option>
                    <option value="BIWEEKLY">Bi-Weekly Rent</option>
                    <option value="MONTHLY">Monthly Rent</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#344054] mb-1">Duration (Number of Periods)</label>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={formData.durationPeriods}
                    onChange={e => setFormData({ ...formData, durationPeriods: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#344054] mb-1">Agreement Start Date</label>
                <input
                  type="date"
                  value={formData.startDate}
                  onChange={e => setFormData({ ...formData, startDate: e.target.value })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              {canReadAgents && (
              <div>
                <label className="block font-medium text-[#344054] mb-1">Attributed Agent (Optional — auto-accrues commission)</label>
                <select
                  value={formData.fieldAgentId}
                  onChange={e => setFormData({ ...formData, fieldAgentId: e.target.value })}
                  className="input-compact"
                >
                  <option value="">None — Direct Lease</option>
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
                  {submitting ? 'Generating Lease...' : 'Create Rental Contract'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
