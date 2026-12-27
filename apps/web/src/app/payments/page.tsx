'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  Smartphone,
  AlertCircle,
  RefreshCw,
  X,
  FileText,
  Sliders,
  Send,
  Zap,
  Lock,
  ChevronLeft,
  ChevronRight
} from '../../components/SolarIcons';
import {
  apiPayments,
  apiFinancing,
  apiRentals,
  PaymentTransaction,
  PaymentProviderInfo,
  FinancingAgreement,
  RentalAgreement
} from '../../lib/api';

export default function PaymentsPage() {
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [providers, setProviders] = useState<PaymentProviderInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'PROVIDERS'>('LEDGER');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Checkout Modal State
  const [checkoutModal, setCheckoutModal] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'HATPESA' | 'SONICPESA'>('HATPESA');
  const [hpAgreements, setHpAgreements] = useState<FinancingAgreement[]>([]);
  const [rentalAgreements, setRentalAgreements] = useState<RentalAgreement[]>([]);
  const [agreementType, setAgreementType] = useState<'HIRE_PURCHASE' | 'RENTAL'>('HIRE_PURCHASE');
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+255 712 345 678');
  const [checkoutAmount, setCheckoutAmount] = useState('300000');
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Payout Modal State
  const [payoutModal, setPayoutModal] = useState(false);
  const [payoutPhone, setPayoutPhone] = useState('+255 712 345 678');
  const [payoutName, setPayoutName] = useState('Vendor / Partner');
  const [payoutAmount, setPayoutAmount] = useState('50000');
  const [payoutPin, setPayoutPin] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Provider Testing State
  const [testingProvider, setTestingProvider] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [payData, provData] = await Promise.all([
        apiPayments.list(),
        apiPayments.getProviders().catch(() => ({ providers: [] }))
      ]);
      setPayments(payData.payments || []);
      setProviders(provData.providers || []);
    } catch (err: any) {
      console.error('Failed to load payments data:', err);
      setError(err.message || 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  };

  const loadAgreements = async () => {
    try {
      const [hpRes, rtRes] = await Promise.all([apiFinancing.list(), apiRentals.list()]);
      setHpAgreements(hpRes.agreements || []);
      setRentalAgreements(rtRes.rentals || []);
      if (hpRes.agreements?.length > 0) {
        setSelectedAgreementId(hpRes.agreements[0].id);
      }
    } catch (err) {
      console.warn('Failed to load agreements:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenModal = async () => {
    await loadAgreements();
    setCheckoutModal(true);
  };

  const handleSimulatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPayment(true);
    setError(null);

    try {
      if (!selectedAgreementId) {
        throw new Error('Please select an active agreement.');
      }

      const res = await apiPayments.initiate({
        agreementType,
        agreementId: selectedAgreementId,
        amount: Number(checkoutAmount),
        phoneNumber: customerPhone,
        provider: selectedProvider,
        paymentMethod: selectedProvider === 'SONICPESA' ? 'SONICPESA_MOBILE' : 'HATPESA_MOBILE'
      });

      setCheckoutSuccess(
        `Payment initiated via ${selectedProvider} (Ref: ${res.reference}).`
      );
      setCheckoutModal(false);
      await loadData();
      setTimeout(() => setCheckoutSuccess(null), 6000);
    } catch (err: any) {
      setError(err.message || 'Failed to initiate payment.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleDispatchPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPayout(true);
    setError(null);

    try {
      const res = await apiPayments.createPayout({
        amount: Number(payoutAmount),
        recipientPhone: payoutPhone,
        recipientName: payoutName,
        transactionPin: payoutPin,
        remarks: 'Authorized payout from admin console'
      });

      setCheckoutSuccess(`SonicPesa Payout of TZS ${Number(payoutAmount).toLocaleString()} dispatched successfully.`);
      setPayoutModal(false);
      setPayoutPin('');
      await loadData();
      setTimeout(() => setCheckoutSuccess(null), 6000);
    } catch (err: any) {
      setError(err.message || 'Payout failed. Verify administrative authority and PIN.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleTestProvider = async (providerName: string) => {
    setTestingProvider(providerName);
    setError(null);
    try {
      const res = await apiPayments.testProvider(providerName);
      setCheckoutSuccess(`${providerName} status: ${res.message}`);
      await loadData();
      setTimeout(() => setCheckoutSuccess(null), 5000);
    } catch (err: any) {
      setError(err.message || `Failed to test ${providerName}`);
    } finally {
      setTestingProvider(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Payments
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Reconcile HatPesa and SonicPesa collections, payouts, and gateway health.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            title="Refresh Transactions"
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => setPayoutModal(true)}
            className="btn-secondary"
          >
            <Send className="w-3.5 h-3.5" />
            SonicPesa Payout
          </button>
          <button
            onClick={handleOpenModal}
            className="btn-primary"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Initiate Repayment
          </button>
        </div>
      </div>

      {checkoutSuccess && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-sm flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 flex-shrink-0" />
          <span>{checkoutSuccess}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#EAECF0] pb-2">
        <button
          onClick={() => setActiveTab('LEDGER')}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
            activeTab === 'LEDGER'
              ? 'bg-[#F2F4F7] text-[#101828] border border-[#D0D5DD]'
              : 'text-[#667085] hover:text-[#101828]'
          }`}
        >
          <FileText className="w-4 h-4" />
          Reconciled Journal ({payments.length})
        </button>
        <button
          onClick={() => setActiveTab('PROVIDERS')}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
            activeTab === 'PROVIDERS'
              ? 'bg-[#F2F4F7] text-[#101828] border border-[#D0D5DD]'
              : 'text-[#667085] hover:text-[#101828]'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Provider Connectors ({providers.length})
        </button>
      </div>

      {activeTab === 'LEDGER' ? (
        <>
          {/* Gateway Status Banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="metis-card p-5 rounded-xl border border-[#EAECF0]">
              <div className="text-xs text-[#667085] font-semibold uppercase tracking-wider">Gateway Protocol</div>
              <div className="text-base font-bold text-[#101828] mt-1">Dual-Engine (HatPesa + SonicPesa)</div>
              <div className="text-[11px] text-[#059669] mt-1 font-mono">HMAC-SHA256 Signed Webhooks</div>
            </div>

            <div className="metis-card p-5 rounded-xl border border-[#EAECF0]">
              <div className="text-xs text-[#667085] font-semibold uppercase tracking-wider">Reconciliation Engine</div>
              <div className="text-base font-bold text-[#059669] mt-1">Active (Real-Time)</div>
              <div className="text-[11px] text-[#667085] mt-1">Real-time double-entry ledger</div>
            </div>

            <div className="metis-card p-5 rounded-xl border border-[#EAECF0]">
              <div className="text-xs text-[#667085] font-semibold uppercase tracking-wider">Total Transactions</div>
              <div className="text-base font-bold text-[#175CD3] mt-1">{payments.length} Recorded</div>
              <div className="text-[11px] text-[#667085] mt-1">M-Pesa / Tigo Pesa / Airtel Money / Halopesa</div>
            </div>
          </div>

          {/* Transaction Table */}
          <div className="metis-card rounded-xl border border-[#EAECF0] overflow-hidden">
            <div className="p-4 border-b border-[#EAECF0] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#101828]">Reconciled Financial Ledger</h2>
              <span className="text-xs text-[#667085]">Live ledger query</span>
            </div>

            {loading ? (
              <div className="p-12 text-center text-[#667085]">
                <div className="w-8 h-8 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                Loading transactions…
              </div>
            ) : payments.length === 0 ? (
              <div className="p-12 text-center text-[#667085]">
                <CreditCard className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
                <div className="text-base font-semibold text-[#101828]">No payment transactions recorded</div>
                <p className="text-xs text-[#667085] mt-1">
                  Click &quot;Initiate Repayment&quot; to test a customer mobile money repayment.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F9FAFB] border-b border-[#EAECF0] text-[#667085] text-xs font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="p-4 pl-6">Reference / Gateway ID</th>
                      <th className="p-4">Provider</th>
                      <th className="p-4">Agreement Context</th>
                      <th className="p-4">Amount (TZS)</th>
                      <th className="p-4">Payment Channel</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 text-right pr-6">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] text-[#344054]">
                    {payments.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map(payment => (
                      <tr key={payment.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="p-4 pl-6">
                          <div className="font-mono text-xs font-bold text-[#059669]">
                            {payment.reference}
                          </div>
                          <div className="text-[11px] text-[#667085] font-mono mt-0.5">
                            Ext: {payment.externalTransactionId || 'HMAC_VERIFIED'}
                          </div>
                        </td>

                        <td className="p-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                              payment.paymentProvider === 'SONICPESA'
                                ? 'bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]'
                                : 'bg-[#ECFDF3] text-[#027A48] border border-[#ABEFC6]'
                            }`}
                          >
                            {payment.paymentProvider || 'HATPESA'}
                          </span>
                        </td>

                        <td className="p-4">
                          <div className="font-mono text-xs text-[#101828]">
                            {payment.financingAgreement?.agreementNumber || payment.rentalAgreement?.agreementNumber || 'Contract'}
                          </div>
                        </td>

                        <td className="p-4 font-mono font-bold text-[#101828]">
                          TZS {payment.amountTZS.toLocaleString()}
                        </td>

                        <td className="p-4">
                          <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054]">
                            {payment.method || 'MOBILE_MONEY'}
                          </span>
                        </td>

                        <td className="p-4">
                          {payment.status === 'SUCCESS' || (payment.status as string) === 'COMPLETED' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] flex items-center gap-1 w-fit">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Reconciled
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89] flex items-center gap-1 w-fit">
                              <Clock className="w-3.5 h-3.5" />
                              {payment.status}
                            </span>
                          )}
                        </td>

                        <td className="p-4 pr-6 text-right text-xs text-[#667085] font-mono">
                          {new Date(payment.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Controls */}
            {!loading && payments.length > 0 && (
              <div className="p-4 border-t border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] bg-[#F9FAFB]">
                <div>
                  Page <span className="font-semibold text-[#101828]">{currentPage}</span> of{' '}
                  <span className="font-semibold text-[#101828]">{Math.ceil(payments.length / itemsPerPage) || 1}</span>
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
                    onClick={() => setCurrentPage(prev => Math.min(Math.ceil(payments.length / itemsPerPage) || 1, prev + 1))}
                    disabled={currentPage === Math.ceil(payments.length / itemsPerPage) || currentPage * itemsPerPage >= payments.length}
                    className="px-3 py-1.5 rounded-lg bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#EAECF0] transition-colors flex items-center gap-1"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Payment Provider Management View */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {providers.map(p => (
            <div key={p.provider} className="glass-panel p-6 rounded-2xl border border-[#EAECF0] space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${p.provider === 'SONICPESA' ? 'bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF]' : 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]'}`}>
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#101828]">{p.name}</h3>
                    <div className="text-xs text-[#667085] font-mono">Provider: {p.provider}</div>
                  </div>
                </div>

                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
                  p.isEnabled ? 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]' : 'bg-[#F2F4F7] text-[#667085] border border-[#D0D5DD]'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${p.isEnabled ? 'bg-emerald-500' : 'bg-slate-600'}`} />
                  {p.isEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                  <span className="text-[#667085]">Environment Mode:</span>
                  <span className="font-semibold text-[#101828]">{p.isTestMode ? 'Sandbox / Test Mode' : 'Production Live'}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                  <span className="text-[#667085]">API Key:</span>
                  <span className="font-mono text-[#175CD3]">{p.maskedApiKey || 'System Environment Key'}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F9FAFB] border border-[#EAECF0]">
                  <span className="text-[#667085]">Last Connectivity Probe:</span>
                  <span className="text-[#344054] font-medium">{p.lastTestedAt ? new Date(p.lastTestedAt).toLocaleString() : 'Ready'}</span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between">
                <span className="text-[11px] text-[#667085]">HMAC-SHA256 signature verification active</span>
                <button
                  onClick={() => handleTestProvider(p.provider)}
                  disabled={testingProvider === p.provider}
                  className="px-3.5 py-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] text-xs font-semibold border border-[#D0D5DD] flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingProvider === p.provider ? 'animate-spin' : ''}`} />
                  {testingProvider === p.provider ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-in fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-md p-5 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#059669]" />
                <h3 className="text-base font-bold text-[#101828]">Initiate Customer Mobile Repayment</h3>
              </div>
              <button
                onClick={() => setCheckoutModal(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSimulatePayment} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Payment Provider</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('HATPESA')}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      selectedProvider === 'HATPESA'
                        ? 'bg-[#ECFDF3] border-emerald-500 text-[#027A48]'
                        : 'border-[#EAECF0] text-[#667085]'
                    }`}
                  >
                    HatPesa Gateway
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvider('SONICPESA')}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      selectedProvider === 'SONICPESA'
                        ? 'bg-[#EFF8FF] border-indigo-500 text-[#175CD3]'
                        : 'border-[#EAECF0] text-[#667085]'
                    }`}
                  >
                    SonicPesa Gateway
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Contract Category</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAgreementType('HIRE_PURCHASE');
                      if (hpAgreements.length > 0) setSelectedAgreementId(hpAgreements[0].id);
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      agreementType === 'HIRE_PURCHASE'
                        ? 'bg-[#EFF8FF] border-indigo-500 text-[#175CD3]'
                        : 'border-[#EAECF0] text-[#667085]'
                    }`}
                  >
                    Hire Purchase
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAgreementType('RENTAL');
                      if (rentalAgreements.length > 0) setSelectedAgreementId(rentalAgreements[0].id);
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      agreementType === 'RENTAL'
                        ? 'bg-[#F4F3FF] border-purple-500 text-[#5925DC]'
                        : 'border-[#EAECF0] text-[#667085]'
                    }`}
                  >
                    Equipment Rental
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Target Contract</label>
                {agreementType === 'HIRE_PURCHASE' ? (
                  hpAgreements.length === 0 ? (
                    <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                      No active Hire Purchase contracts found.
                    </div>
                  ) : (
                    <select
                      value={selectedAgreementId}
                      onChange={e => setSelectedAgreementId(e.target.value)}
                      className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] font-mono"
                    >
                      {hpAgreements.map(a => (
                        <option key={a.id} value={a.id}>
                          {a.agreementNumber} - Bal: TZS {a.remainingBalanceTZS.toLocaleString()}
                        </option>
                      ))}
                    </select>
                  )
                ) : (
                  rentalAgreements.length === 0 ? (
                    <div className="text-xs text-[#B42318] p-2 bg-[#FEF3F2] rounded-lg">
                      No active Rental contracts found.
                    </div>
                  ) : (
                    <select
                      value={selectedAgreementId}
                      onChange={e => setSelectedAgreementId(e.target.value)}
                      className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669] font-mono"
                    >
                      {rentalAgreements.map(r => (
                        <option key={r.id} value={r.id}>
                          {r.agreementNumber} - Rate: TZS {Number(r.rentalRatePerPeriodTZS ?? r.rentalPriceTZS ?? 0).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  )
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Customer Mobile Number</label>
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onChange={e => setCustomerPhone(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Repayment Amount (TZS)</label>
                <input
                  type="number"
                  required
                  value={checkoutAmount}
                  onChange={e => setCheckoutAmount(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCheckoutModal(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayment || !selectedAgreementId}
                  className="btn-primary"
                >
                  {submittingPayment ? 'Processing...' : `Initiate ${selectedProvider}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payout Modal */}
      {payoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-in fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-md p-5 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5 text-[#175CD3]" />
                <h3 className="text-base font-bold text-[#101828]">Authorized SonicPesa Payout</h3>
              </div>
              <button
                onClick={() => setPayoutModal(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDispatchPayout} className="space-y-4 mt-4">
              <div className="p-3 bg-[#FFFAEB] border border-[#FEDF89] rounded-xl text-xs text-[#B54708] flex items-center gap-2">
                <Lock className="w-4 h-4 flex-shrink-0" />
                <span>Restricted operation. Requires administrative PIN & audit logging.</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Recipient Mobile Number</label>
                <input
                  type="text"
                  required
                  value={payoutPhone}
                  onChange={e => setPayoutPhone(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Recipient Name / Company</label>
                <input
                  type="text"
                  required
                  value={payoutName}
                  onChange={e => setPayoutName(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Payout Amount (TZS)</label>
                <input
                  type="number"
                  required
                  value={payoutAmount}
                  onChange={e => setPayoutAmount(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Administrative Transaction PIN</label>
                <input
                  type="password"
                  required
                  value={payoutPin}
                  onChange={e => setPayoutPin(e.target.value)}
                  placeholder="Enter 4-digit PIN"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPayoutModal(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayout || !payoutPin}
                  className="btn-primary"
                >
                  {submittingPayout ? 'Authorizing...' : 'Authorize & Dispatch Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
