'use client';

import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  Laptop,
  PackageCheck,
  Search,
  Plus,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  X,
  ShieldCheck,
  ChevronLeft,
  ChevronRight
} from '../../components/SolarIcons';
import { apiReturns, apiRentals, DeviceReturn, RentalAgreement } from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

export default function ReturnsPage() {
  const { hasPermission } = usePermissions();
  const canCreateReturn = hasPermission('returns:create');
  const canInspectReturn = hasPermission('returns:inspect');

  const [returns, setReturns] = useState<DeviceReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // Initiate Return Modal
  const [isInitiateModalOpen, setIsInitiateModalOpen] = useState(false);
  const [rentalAgreements, setRentalAgreements] = useState<RentalAgreement[]>([]);
  const [selectedRental, setSelectedRental] = useState<RentalAgreement | null>(null);
  const [returnReason, setReturnReason] = useState('END_OF_LEASE');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Complete Inspection Modal
  const [inspectingReturn, setInspectingReturn] = useState<DeviceReturn | null>(null);
  const [inspectionRating, setInspectionRating] = useState('GOOD');
  const [inspectionResult, setInspectionResult] = useState('PASS');
  const [damageNotes, setDamageNotes] = useState('');
  const [repairCost, setRepairCost] = useState('0');
  const [refundAmount, setRefundAmount] = useState('250000');
  const [submittingInspection, setSubmittingInspection] = useState(false);

  const loadReturns = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiReturns.list();
      setReturns(data.returns || []);
    } catch (err: any) {
      console.error('Failed to load device returns:', err);
      setError(err.message || 'Failed to load device returns.');
    } finally {
      setLoading(false);
    }
  };

  const loadRentals = async () => {
    try {
      const data = await apiRentals.list();
      setRentalAgreements(data.rentals || []);
      if (data.rentals?.length > 0) {
        setSelectedRental(data.rentals[0]);
      }
    } catch (err) {
      console.warn('Failed to load rentals:', err);
    }
  };

  useEffect(() => {
    loadReturns();
  }, []);

  const handleOpenInitiateModal = async () => {
    await loadRentals();
    setIsInitiateModalOpen(true);
  };

  const handleInitiateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRental || !selectedRental.device) {
      setError('Please select an active rental agreement.');
      return;
    }
    setSubmittingReturn(true);
    setError(null);

    try {
      const res = await apiReturns.create({
        agreementId: selectedRental.id,
        deviceId: selectedRental.deviceId,
        reason: returnReason,
        conditionNotes: `Return initiated for ${selectedRental.agreementNumber}`
      });

      setSuccessMsg(`Return workflow opened for device ${selectedRental.device.serialNumber}. Physical inspection queued.`);
      setIsInitiateModalOpen(false);
      await loadReturns();
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to initiate return.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleCompleteInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingReturn) return;
    setSubmittingInspection(true);
    setError(null);

    try {
      await apiReturns.inspect(inspectingReturn.id, {
        result: inspectionResult as any,
        conditionRating: inspectionRating as any,
        damageNotes,
        repairCostEstimateTZS: Number(repairCost) || 0,
        refundSecurityDepositTZS: Number(refundAmount) || 0
      });

      setSuccessMsg(
        `Inspection recorded and deposit reconciliation completed.`
      );
      setInspectingReturn(null);
      await loadReturns();
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to complete inspection.');
    } finally {
      setSubmittingInspection(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Returns
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Process rental returns, device inspections, and deposit refunds.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadReturns}
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreateReturn && (
            <button
              onClick={handleOpenInitiateModal}
              className="btn-danger"
            >
              <Plus className="w-3.5 h-3.5" />
              Initiate Return
            </button>
          )}
        </div>
      </div>

      {successMsg && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Returns List */}
      {loading ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-[#EAECF0] text-[#667085]">
          <div className="w-8 h-8 border-2 border-rose-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          Loading returns…
        </div>
      ) : returns.length === 0 ? (
        <div className="glass-panel p-12 text-center rounded-2xl border border-[#EAECF0] text-[#667085]">
          <RotateCcw className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
          <div className="text-base font-semibold text-[#101828]">No return workflows currently open</div>
          <p className="text-xs text-[#667085] mt-1">
            When a rental contract ends or a customer returns leased hardware, click &quot;Initiate Return&quot;.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {returns.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map(ret => {
            const customerName = ret.customer ? `${ret.customer.firstName} ${ret.customer.lastName}` : 'Customer';
            const deviceName = ret.device ? `${ret.device.manufacturer} ${ret.device.model} (${ret.device.serialNumber})` : 'Hardware Device';

            return (
              <div
                key={ret.id}
                className="metis-card p-6 rounded-xl border border-[#EAECF0] hover:border-[#FECDCA] transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
                  <div className="space-y-3 flex-1">
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-[#101828] text-base">
                        Return #{ret.id.slice(0, 8)}
                      </span>
                      {ret.status === 'COMPLETED' ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Inspection Passed & Reconciled
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89] flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Physical Inspection
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-semibold text-[#101828]">
                      {customerName} &bull; <span className="text-[#B42318]">{deviceName}</span>
                    </div>

                    <div className="text-xs text-[#667085] flex flex-wrap gap-4">
                      <span>Requested On: <strong className="text-[#344054]">{new Date(ret.requestedAt).toLocaleDateString()}</strong></span>
                      {ret.inspection && (
                        <span>Condition Rating: <strong className="text-[#059669]">{ret.inspection.conditionRating}</strong></span>
                      )}
                    </div>
                  </div>

                  <div>
                    {ret.status !== 'COMPLETED' ? (
                      canInspectReturn ? (
                        <button
                          onClick={() => {
                            setInspectingReturn(ret);
                            setRefundAmount('250000');
                          }}
                          className="btn-primary"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Inspect & Reconcile
                        </button>
                      ) : (
                        <span className="badge-warn">Pending Inspection</span>
                      )
                    ) : (
                      <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#EAECF0] text-xs font-mono text-[#059669] text-right">
                        Deposit Refunded: TZS {ret.inspection?.refundSecurityDepositTZS?.toLocaleString() || '0'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Pagination Controls */}
          {returns.length > itemsPerPage && (
            <div className="p-4 border-t border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] bg-[#F9FAFB] rounded-xl">
              <div>
                Page <span className="font-semibold text-[#101828]">{currentPage}</span> of{' '}
                <span className="font-semibold text-[#101828]">{Math.ceil(returns.length / itemsPerPage) || 1}</span>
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
                  onClick={() => setCurrentPage(prev => Math.min(Math.ceil(returns.length / itemsPerPage) || 1, prev + 1))}
                  disabled={currentPage === Math.ceil(returns.length / itemsPerPage) || currentPage * itemsPerPage >= returns.length}
                  className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Initiate Return Modal */}
      {isInitiateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-in fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-md p-5 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-[#B42318]" />
                <h3 className="text-base font-bold text-[#101828]">Initiate Hardware Return Workflow</h3>
              </div>
              <button
                onClick={() => setIsInitiateModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleInitiateReturn} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">
                  Select Leased Laptop Agreement *
                </label>
                {rentalAgreements.length === 0 ? (
                  <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                    No active rental agreements found.
                  </div>
                ) : (
                  <select
                    value={selectedRental?.id || ''}
                    onChange={e => {
                      const found = rentalAgreements.find(r => r.id === e.target.value);
                      setSelectedRental(found || null);
                    }}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#D92D20]"
                  >
                    {rentalAgreements.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.agreementNumber} - {r.customer?.firstName} {r.customer?.lastName} ({r.device?.serialNumber})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Return Reason</label>
                <select
                  value={returnReason}
                  onChange={e => setReturnReason(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#D92D20]"
                >
                  <option value="END_OF_LEASE">Contract Concluded (End of Lease)</option>
                  <option value="EARLY_TERMINATION">Early Voluntary Return</option>
                  <option value="HARDWARE_REPOSSESSION">Repossession / Non-Payment</option>
                  <option value="HARDWARE_UPGRADE">Exchange for Hardware Upgrade</option>
                </select>
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsInitiateModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReturn || !selectedRental}
                  className="btn-danger"
                >
                  {submittingReturn ? 'Initiating...' : 'Open Return Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Inspection Modal */}
      {inspectingReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-in fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-md p-5 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-[#059669]" />
                <h3 className="text-base font-bold text-[#101828]">Device Condition Inspection</h3>
              </div>
              <button
                onClick={() => setInspectingReturn(null)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCompleteInspection} className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Inspection Result</label>
                  <select
                    value={inspectionResult}
                    onChange={e => setInspectionResult(e.target.value)}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="PASS">Pass (Clean Return)</option>
                    <option value="PASS_WITH_MINOR_DAMAGE">Pass (Minor Wear/Scratch)</option>
                    <option value="FAIL_SIGNIFICANT_DAMAGE">Fail (Significant Damage)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Condition Rating</label>
                  <select
                    value={inspectionRating}
                    onChange={e => setInspectionRating(e.target.value)}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="EXCELLENT">Excellent (Like New)</option>
                    <option value="GOOD">Good (Normal Wear)</option>
                    <option value="FAIR">Fair (Needs Polish)</option>
                    <option value="POOR">Poor (Requires Repairs)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Repair Cost (TZS)</label>
                  <input
                    type="number"
                    value={repairCost}
                    onChange={e => setRepairCost(e.target.value)}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Refund Security Deposit (TZS)</label>
                  <input
                    type="number"
                    value={refundAmount}
                    onChange={e => setRefundAmount(e.target.value)}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Inspection Damage Notes</label>
                <textarea
                  rows={2}
                  value={damageNotes}
                  onChange={e => setDamageNotes(e.target.value)}
                  placeholder="Checked screen, keyboard, battery health, and charger accessory"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] resize-none"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setInspectingReturn(null)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInspection}
                  className="btn-primary"
                >
                  {submittingInspection ? 'Submitting...' : 'Sign & Complete Inspection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
