'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Smartphone,
  AlertCircle,
  RefreshCw,
  X,
  Sliders,
  Send,
  Zap,
  Lock,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  ExternalLink,
  Info
} from '../../components/SolarIcons';
import {
  apiPayments,
  apiFinancing,
  apiRentals,
  PaymentTransaction,
  PaymentProviderInfo,
  PayoutRecordItem,
  FinancingAgreement,
  RentalAgreement
} from '../../lib/api';
import { usePermissions } from '../../lib/permissions';

const DEFAULT_BASE_URL = 'https://api.sonicpesa.com/api/v1';
const TRANSITION_BASE_URL = 'https://sysc.sonicpesa.com/api/v1';

function getStatusBadge(status: string) {
  const s = status.toUpperCase();
  if (s === 'COMPLETED' || s === 'SUCCESS' || s === 'SUCCEEDED') {
    return { cls: 'badge-ok', dot: 'bg-[#059669]', label: 'Settled' };
  }
  if (s === 'PENDING' || s === 'PROCESSING' || s === 'SENT') {
    return { cls: 'badge-warn', dot: 'bg-[#F59E0B]', label: 'Pending' };
  }
  if (s === 'REFUNDED') {
    return { cls: 'badge-info', dot: 'bg-[#175CD3]', label: 'Refunded' };
  }
  return { cls: 'badge-err', dot: 'bg-[#D92D20]', label: s === 'CANCELLED' ? 'Cancelled' : 'Failed' };
}

function formatMethodLabel(method?: string, paymentMethod?: string) {
  const raw = String(paymentMethod || method || '').toUpperCase();
  if (raw.includes('CARD')) return 'Card';
  return 'Mobile Money';
}

export default function PaymentsPage() {
  const { hasPermission } = usePermissions();
  const canInitiate = hasPermission('payments:initiate');
  const canPayout = hasPermission('payments:payout');
  const canConfigure = hasPermission('payments:configure');

  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecordItem[]>([]);
  const [sonicProvider, setSonicProvider] = useState<PaymentProviderInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn'; text: string; url?: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'PAYOUTS' | 'SETUP'>('LEDGER');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Agreements for Collect modal
  const [hpAgreements, setHpAgreements] = useState<FinancingAgreement[]>([]);
  const [rentalAgreements, setRentalAgreements] = useState<RentalAgreement[]>([]);

  // Collect Payment Modal State
  const [collectModal, setCollectModal] = useState(false);
  const [collectMethod, setCollectMethod] = useState<'mobile_money' | 'card'>('mobile_money');
  const [agreementType, setAgreementType] = useState<'HIRE_PURCHASE' | 'RENTAL'>('HIRE_PURCHASE');
  const [selectedAgreementId, setSelectedAgreementId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [collectAmount, setCollectAmount] = useState('15000');
  const [collectDesc, setCollectDesc] = useState('');
  const [submittingCollect, setSubmittingCollect] = useState(false);
  const [cardCheckoutUrl, setCardCheckoutUrl] = useState<string | null>(null);

  // Payout Modal State (No PIN in official SonicPesa Gateway API v1)
  const [payoutModal, setPayoutModal] = useState(false);
  const [payoutPhone, setPayoutPhone] = useState('');
  const [payoutName, setPayoutName] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('50000');
  const [payoutRemarks, setPayoutRemarks] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Refund Modal State
  const [refundTarget, setRefundTarget] = useState<PaymentTransaction | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundDesc, setRefundDesc] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  // Row status check state
  const [checkingRef, setCheckingRef] = useState<string | null>(null);

  // Per-tenant SonicPesa setup form state
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [businessIdInput, setBusinessIdInput] = useState('');
  const [webhookSecretInput, setWebhookSecretInput] = useState('');
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [baseUrlInput, setBaseUrlInput] = useState(DEFAULT_BASE_URL);
  const [languageInput, setLanguageInput] = useState<'en' | 'sw'>('en');
  const [isEnabledInput, setIsEnabledInput] = useState(true);
  const [savingSetup, setSavingSetup] = useState(false);
  const [testingSetup, setTestingSetup] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [payData, provData, payoutData] = await Promise.all([
        apiPayments.list(),
        canConfigure ? apiPayments.getProviders().catch(() => ({ providers: [] })) : Promise.resolve({ providers: [] }),
        canPayout ? apiPayments.listPayouts().catch(() => ({ payouts: [] })) : Promise.resolve({ payouts: [] })
      ]);
      setPayments(payData.payments || []);
      setPayouts(payoutData.payouts || []);

      const sp = (provData.providers || []).find((p) => p.provider === 'SONICPESA') || null;
      setSonicProvider(sp);
      if (sp) {
        setBusinessIdInput(sp.sonicpesaBusinessId || '');
        setBaseUrlInput(sp.baseUrl || DEFAULT_BASE_URL);
        setLanguageInput(sp.language === 'sw' ? 'sw' : 'en');
        setIsEnabledInput(sp.isEnabled);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load SonicPesa ledger.');
    } finally {
      setLoading(false);
    }
  };

  const loadAgreements = async () => {
    try {
      const [hpRes, rtRes] = await Promise.all([apiFinancing.list(), apiRentals.list()]);
      const hps = hpRes.agreements || [];
      const rts = rtRes.rentals || [];
      setHpAgreements(hps);
      setRentalAgreements(rts);
      if (hps.length > 0 && !selectedAgreementId) {
        setSelectedAgreementId(hps[0].id);
        if (hps[0].customer?.phone) setCustomerPhone(hps[0].customer.phone);
        if (hps[0].customer?.email) setCustomerEmail(hps[0].customer.email);
      } else if (rts.length > 0 && !selectedAgreementId) {
        setAgreementType('RENTAL');
        setSelectedAgreementId(rts[0].id);
        if (rts[0].customer?.phone) setCustomerPhone(rts[0].customer.phone);
        if (rts[0].customer?.email) setCustomerEmail(rts[0].customer.email);
      }
    } catch {
      // Non-fatal when agreements endpoint is restricted
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canConfigure, canPayout]);

  useEffect(() => {
    if (activeTab === 'SETUP' && !canConfigure) setActiveTab('LEDGER');
    if (activeTab === 'PAYOUTS' && !canPayout) setActiveTab('LEDGER');
  }, [activeTab, canConfigure, canPayout]);

  const stats = useMemo(() => {
    let settledTotal = 0;
    let pendingCount = 0;
    for (const p of payments) {
      const s = String(p.status).toUpperCase();
      if (s === 'COMPLETED' || s === 'SUCCESS' || s === 'SUCCEEDED') {
        settledTotal += Number(p.amountTZS || 0);
      } else if (s === 'PENDING' || s === 'PROCESSING' || s === 'SENT') {
        pendingCount += 1;
      }
    }
    return { settledTotal, pendingCount, totalCount: payments.length };
  }, [payments]);

  const totalPages = Math.max(1, Math.ceil(payments.length / itemsPerPage));
  const paginatedPayments = payments.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const handleAgreementSelection = (type: 'HIRE_PURCHASE' | 'RENTAL', id: string) => {
    setAgreementType(type);
    setSelectedAgreementId(id);
    const list = type === 'HIRE_PURCHASE' ? hpAgreements : rentalAgreements;
    const match = list.find((a) => a.id === id);
    if (match?.customer?.phone) setCustomerPhone(match.customer.phone);
    if (match?.customer?.email) setCustomerEmail(match.customer.email);
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgreementId) {
      setError('Select an agreement before collecting payment.');
      return;
    }
    setSubmittingCollect(true);
    setError(null);
    setCardCheckoutUrl(null);
    try {
      const res = await apiPayments.initiate({
        agreementType,
        agreementId: selectedAgreementId,
        amount: Number(collectAmount),
        provider: 'SONICPESA',
        method: collectMethod,
        phoneNumber: customerPhone.trim() || undefined,
        email: collectMethod === 'card' ? (customerEmail.trim() || undefined) : undefined,
        description: collectDesc.trim() || undefined
      });

      if (res.nextUrl) {
        setCardCheckoutUrl(res.nextUrl);
        setNotice({
          kind: 'warn',
          text: `Card checkout link ready for reference ${res.reference}. Send the payer to SonicPesa checkout or open it now.`,
          url: res.nextUrl
        });
      } else {
        setNotice({
          kind: 'ok',
          text: `SonicPesa prompt sent (${res.reference}). Status remains Pending until confirmed by callback or status check.`
        });
        setCollectModal(false);
      }
      await loadData();
    } catch (err: any) {
      setError(err.message || 'SonicPesa payment request failed.');
    } finally {
      setSubmittingCollect(false);
    }
  };

  const handleCheckStatus = async (reference: string) => {
    setCheckingRef(reference);
    setError(null);
    try {
      const res = await apiPayments.checkStatus(reference);
      if (res.settled || res.gatewayStatus === 'succeeded') {
        setNotice({ kind: 'ok', text: `Transaction ${reference} confirmed settled on SonicPesa.` });
      } else {
        setNotice({ kind: 'warn', text: `Transaction ${reference} status from SonicPesa: ${res.gatewayStatus}.` });
      }
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to check transaction status.');
    } finally {
      setCheckingRef(null);
    }
  };

  const handleCreatePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPayout(true);
    setError(null);
    try {
      const res = await apiPayments.createPayout({
        amount: Number(payoutAmount),
        recipientPhone: payoutPhone.trim(),
        recipientName: payoutName.trim(),
        remarks: payoutRemarks.trim() || undefined
      });
      setPayoutModal(false);
      setPayoutPhone('');
      setPayoutName('');
      setPayoutRemarks('');
      setActiveTab('PAYOUTS');
      setNotice({ kind: 'ok', text: `SonicPesa payout submitted (${res.reference}).` });
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Payout dispatch failed.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setSubmittingRefund(true);
    setError(null);
    try {
      const parsedAmount = refundAmount.trim() ? Number(refundAmount) : undefined;
      const res = await apiPayments.refund(refundTarget.id, {
        amount: parsedAmount,
        description: refundDesc.trim() || undefined
      });
      setRefundTarget(null);
      setRefundAmount('');
      setRefundDesc('');
      setNotice({ kind: 'ok', text: `Refund initiated (${res.refundReference}).` });
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Refund request failed.');
    } finally {
      setSubmittingRefund(false);
    }
  };

  const handleSaveSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSetup(true);
    setTestFeedback(null);
    setError(null);
    try {
      await apiPayments.configureProvider('SONICPESA', {
        isEnabled: isEnabledInput,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        ...(businessIdInput.trim() ? { sonicpesaBusinessId: businessIdInput.trim() } : {}),
        ...(webhookSecretInput.trim() ? { webhookSecret: webhookSecretInput.trim() } : {}),
        baseUrl: baseUrlInput.trim() || DEFAULT_BASE_URL,
        language: languageInput
      });
      setApiKeyInput('');
      setWebhookSecretInput('');
      setNotice({ kind: 'ok', text: 'SonicPesa credentials saved for your organization.' });
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to save SonicPesa credentials.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingSetup(true);
    setTestFeedback(null);
    try {
      const res = await apiPayments.testProvider('SONICPESA');
      setTestFeedback({ ok: Boolean(res.connected), text: res.message });
      await loadData();
    } catch (err: any) {
      setTestFeedback({ ok: false, text: err.message || 'Connection test failed.' });
    } finally {
      setTestingSetup(false);
    }
  };

  const handleCopyWebhook = async () => {
    if (!sonicProvider?.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(sonicProvider.webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setError('Copy failed. Please highlight and copy the webhook URL manually.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#101828]">Payments</h1>
          <p className="text-[13px] text-[#667085] mt-0.5">
            {canConfigure
              ? 'SonicPesa mobile money & card collections, payouts, refunds, and gateway credentials.'
              : 'SonicPesa payment ledger and collection records.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={loadData}
            disabled={loading}
            className="btn-secondary"
            title="Refresh ledger"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canPayout && (
            <button
              onClick={() => setPayoutModal(true)}
              className="btn-secondary"
            >
              <Send className="w-3.5 h-3.5" />
              Send Payout
            </button>
          )}
          {canInitiate && (
            <button
              onClick={() => {
                setCollectModal(true);
                setCardCheckoutUrl(null);
                loadAgreements();
              }}
              className="btn-primary"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Collect Payment
            </button>
          )}
        </div>
      </div>

      {/* Unconfigured Banner (Admins only) */}
      {canConfigure && !loading && sonicProvider && !sonicProvider.configured && (
        <div className="surface-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#FEDF89] bg-[#FFFAEB]">
          <div className="flex items-center gap-2.5 text-[12.5px] text-[#B54708]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              SonicPesa credentials are not configured for this workspace yet. Add your API Key, Business ID, and Signing Secret to accept payments.
            </span>
          </div>
          <button
            onClick={() => setActiveTab('SETUP')}
            className="btn-secondary shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Open SonicPesa Setup
          </button>
        </div>
      )}

      {/* Feedback Alerts */}
      {error && (
        <div className="surface-card p-3 flex items-center justify-between gap-3 border-[#FECDCA] bg-[#FEF3F2] text-[12.5px] text-[#B42318]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="btn-icon" aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div
          className={`surface-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12.5px] ${
            notice.kind === 'ok'
              ? 'border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]'
              : 'border-[#FEDF89] bg-[#FFFAEB] text-[#B54708]'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {notice.url && (
              <a
                href={notice.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
              >
                Open Card Checkout
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button onClick={() => setNotice(null)} className="btn-icon" aria-label="Dismiss notice">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-[#EAECF0] flex items-center gap-6">
        {[
          { key: 'LEDGER' as const, label: 'Ledger', count: payments.length, icon: CreditCard },
          ...(canPayout ? [{ key: 'PAYOUTS' as const, label: 'Payouts', count: payouts.length, icon: Send }] : []),
          ...(canConfigure ? [{ key: 'SETUP' as const, label: 'SonicPesa Setup', icon: Sliders }] : [])
        ].map((tab) => {
          const IconComp = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`pb-2.5 text-[13px] font-medium flex items-center gap-2 border-b-2 transition-colors ${
                active
                  ? 'border-[#101828] text-[#101828]'
                  : 'border-transparent text-[#667085] hover:text-[#344054]'
              }`}
            >
              <IconComp className="w-4 h-4" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[#F2F4F7] text-[#344054] tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LEDGER */}
      {activeTab === 'LEDGER' && (
        <div className="space-y-4">
          {/* Hairline Summary Bar */}
          <div className="surface-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0]">
            <div className="p-4">
              <div className="text-[11.5px] font-medium text-[#667085]">Total Settled</div>
              <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
                TZS {stats.settledTotal.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#059669] mt-0.5 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified SonicPesa settlements
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11.5px] font-medium text-[#667085]">Pending</div>
              <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
                {stats.pendingCount}
              </div>
              <div className="text-[11px] text-[#667085] mt-0.5">
                Awaiting callback or network check
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11.5px] font-medium text-[#667085]">Transactions</div>
              <div className="text-xl font-semibold text-[#101828] tabular-nums mt-1">
                {stats.totalCount}
              </div>
              <div className="text-[11px] text-[#667085] mt-0.5">
                {sonicProvider?.lastTestStatus === 'ONLINE'
                  ? 'SonicPesa API online'
                  : sonicProvider?.configured
                  ? 'Credentials saved'
                  : 'Setup required'}
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="table-header">
                    <th className="py-2.5 px-4">Reference</th>
                    <th className="py-2.5 px-3">Agreement</th>
                    <th className="py-2.5 px-3">Channel</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0] text-[12.5px]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#667085]">
                        Loading transactions...
                      </td>
                    </tr>
                  ) : paginatedPayments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#667085]">
                        No SonicPesa transactions recorded yet. Use Collect Payment to initiate one.
                      </td>
                    </tr>
                  ) : (
                    paginatedPayments.map((payment) => {
                      const badge = getStatusBadge(String(payment.status));
                      const upperStatus = String(payment.status).toUpperCase();
                      const isPending = upperStatus === 'PENDING' || upperStatus === 'PROCESSING' || upperStatus === 'SENT';
                      const isRefundable = upperStatus === 'COMPLETED' || upperStatus === 'SUCCESS' || upperStatus === 'SUCCEEDED';
                      const agreementNum =
                        payment.financingAgreement?.agreementNumber ||
                        payment.rentalAgreement?.agreementNumber ||
                        'Unlinked';

                      return (
                        <tr key={payment.id} className="hover:bg-[#F9FAFB] transition-colors">
                          <td className="py-3 px-4 font-mono text-[12px] font-medium text-[#101828] whitespace-nowrap">
                            {payment.reference}
                          </td>
                          <td className="py-3 px-3 text-[#344054] font-mono text-[11.5px] whitespace-nowrap">
                            {agreementNum}
                          </td>
                          <td className="py-3 px-3 text-[#475467] whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              {formatMethodLabel(payment.method, payment.paymentMethod) === 'Card' ? (
                                <CreditCard className="w-3.5 h-3.5 text-[#667085]" />
                              ) : (
                                <Smartphone className="w-3.5 h-3.5 text-[#667085]" />
                              )}
                              {formatMethodLabel(payment.method, payment.paymentMethod)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-[#101828] tabular-nums whitespace-nowrap">
                            TZS {Number(payment.amountTZS || 0).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={badge.cls}>
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[#667085] whitespace-nowrap tabular-nums">
                            {new Date(payment.createdAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {isPending && (
                                <button
                                  onClick={() => handleCheckStatus(payment.reference)}
                                  disabled={checkingRef === payment.reference}
                                  className="btn-ghost"
                                  title="Re-query SonicPesa network"
                                >
                                  <RefreshCw className={`w-3.5 h-3.5 ${checkingRef === payment.reference ? 'animate-spin' : ''}`} />
                                  Check
                                </button>
                              )}
                              {canPayout && isRefundable && (
                                <button
                                  onClick={() => {
                                    setRefundTarget(payment);
                                    setRefundAmount(String(payment.amountTZS));
                                    setRefundDesc('');
                                  }}
                                  className="btn-ghost"
                                  title="Issue full or partial refund"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Refund
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {payments.length > itemsPerPage && (
              <div className="px-4 py-2.5 border-t border-[#EAECF0] flex items-center justify-between text-[12px] text-[#667085]">
                <span>
                  Page {currentPage} of {totalPages}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="btn-icon disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="btn-icon disabled:opacity-40"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PAYOUTS */}
      {canPayout && activeTab === 'PAYOUTS' && (
        <div className="surface-card overflow-hidden">
          <div className="p-4 border-b border-[#EAECF0] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-semibold text-[#101828]">Outgoing Payouts</h2>
              <p className="text-[12px] text-[#667085]">
                Disburse commissions or supplier payments directly from your SonicPesa balance via gateway.payment.pay_out.
              </p>
            </div>
            <button onClick={() => setPayoutModal(true)} className="btn-primary shrink-0">
              <Send className="w-3.5 h-3.5" />
              Send Payout
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="table-header">
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECF0] text-[12.5px]">
                {payouts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-[#667085]">
                      No payouts dispatched yet.
                    </td>
                  </tr>
                ) : (
                  payouts.map((po) => {
                    const badge = getStatusBadge(String(po.status));
                    return (
                      <tr key={po.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-4 font-mono text-[12px] font-medium text-[#101828] whitespace-nowrap">
                          {po.idempotencyKey}
                        </td>
                        <td className="py-3 px-3 text-[#344054]">
                          <div>{po.recipientName || 'Recipient'}</div>
                          {po.notes && <div className="text-[11px] text-[#667085]">{po.notes}</div>}
                        </td>
                        <td className="py-3 px-3 font-mono text-[12px] text-[#475467] whitespace-nowrap">
                          {po.recipientPhone}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-[#101828] tabular-nums whitespace-nowrap">
                          TZS {Number(po.amountTZS || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={badge.cls}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#667085] whitespace-nowrap tabular-nums">
                          {new Date(po.createdAt).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SONICPESA SETUP (PER-TENANT CREDENTIALS) */}
      {canConfigure && activeTab === 'SETUP' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          {/* Left: Credentials Form */}
          <form onSubmit={handleSaveSetup} className="lg:col-span-3 surface-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAECF0]">
              <div>
                <h2 className="text-[14px] font-semibold text-[#101828]">SonicPesa API Credentials</h2>
                <p className="text-[12px] text-[#667085] mt-0.5">
                  Isolated to your organization. Payments settle directly into your own SonicPesa business account.
                </p>
              </div>
              <span className={sonicProvider?.configured ? 'badge-ok' : 'badge-warn'}>
                <span className={`w-1.5 h-1.5 rounded-full ${sonicProvider?.configured ? 'bg-[#059669]' : 'bg-[#F59E0B]'}`} />
                {sonicProvider?.configured ? 'Configured' : 'Not configured'}
              </span>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#344054] mb-1">
                API Key <span className="text-[#667085] font-normal">(Authorization: Key ...)</span>
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={sonicProvider?.maskedApiKey ? `Saved (${sonicProvider.maskedApiKey}) — leave blank to keep` : 'Paste your SonicPesa API key'}
                  className="input-compact w-full pr-9 font-mono"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#101828]"
                  aria-label="Toggle API key visibility"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#344054] mb-1">
                Business ID <span className="text-[#667085] font-normal">(Siliconie-Container header)</span>
              </label>
              <input
                type="text"
                value={businessIdInput}
                onChange={(e) => setBusinessIdInput(e.target.value)}
                placeholder="Copy from Developers in the SonicPesa app"
                className="input-compact w-full font-mono"
                autoComplete="off"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#344054] mb-1">
                Webhook Signing Secret <span className="text-[#667085] font-normal">(verifies X-Siliconie-Signature)</span>
              </label>
              <div className="relative">
                <input
                  type={showWebhookSecret ? 'text' : 'password'}
                  value={webhookSecretInput}
                  onChange={(e) => setWebhookSecretInput(e.target.value)}
                  placeholder={
                    sonicProvider?.hasWebhookSecret
                      ? `Saved (${sonicProvider.maskedWebhookSecret}) — leave blank to keep`
                      : 'Paste the signing secret shown once under Webhooks'
                  }
                  className="input-compact w-full pr-9 font-mono"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowWebhookSecret((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#101828]"
                  aria-label="Toggle webhook secret visibility"
                >
                  {showWebhookSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[12px] font-medium text-[#344054]">Gateway Base URL</label>
                  <button
                    type="button"
                    onClick={() =>
                      setBaseUrlInput(
                        baseUrlInput === TRANSITION_BASE_URL ? DEFAULT_BASE_URL : TRANSITION_BASE_URL
                      )
                    }
                    className="text-[11px] font-medium text-[#059669] hover:underline"
                  >
                    Use {baseUrlInput === TRANSITION_BASE_URL ? 'api.sonicpesa.com' : 'sysc.sonicpesa.com'}
                  </button>
                </div>
                <input
                  type="url"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  placeholder={DEFAULT_BASE_URL}
                  className="input-compact w-full font-mono"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">Language</label>
                <select
                  value={languageInput}
                  onChange={(e) => setLanguageInput(e.target.value === 'sw' ? 'sw' : 'en')}
                  className="input-compact w-full"
                >
                  <option value="en">English (en)</option>
                  <option value="sw">Kiswahili (sw)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[12.5px] text-[#344054] pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isEnabledInput}
                onChange={(e) => setIsEnabledInput(e.target.checked)}
                className="rounded border-[#D0D5DD]"
              />
              Enable SonicPesa payments and callbacks for this organization
            </label>

            {testFeedback && (
              <div
                className={`p-3 rounded-lg border text-[12px] flex items-start gap-2 ${
                  testFeedback.ok
                    ? 'border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48]'
                    : 'border-[#FECDCA] bg-[#FEF3F2] text-[#B42318]'
                }`}
              >
                {testFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{testFeedback.text}</span>
              </div>
            )}

            <div className="pt-3 border-t border-[#EAECF0] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingSetup || !sonicProvider?.configured}
                className="btn-secondary"
              >
                <Zap className={`w-3.5 h-3.5 ${testingSetup ? 'animate-pulse' : ''}`} />
                {testingSetup ? 'Testing...' : 'Test Connection'}
              </button>
              <button type="submit" disabled={savingSetup} className="btn-primary">
                <Lock className="w-3.5 h-3.5" />
                {savingSetup ? 'Saving...' : 'Save Credentials'}
              </button>
            </div>
          </form>

          {/* Right: Webhook & Setup Guide */}
          <div className="lg:col-span-2 space-y-4">
            <div className="surface-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold text-[#101828]">Dedicated Webhook URL</h3>
                <span className={sonicProvider?.lastTestStatus === 'ONLINE' ? 'badge-ok' : 'badge-info'}>
                  {sonicProvider?.lastTestStatus || 'READY'}
                </span>
              </div>
              <p className="text-[12px] text-[#667085]">
                Paste this HTTPS callback address into the SonicPesa app under Webhooks. Signatures are verified with HMAC-SHA256 (<span className="font-mono">X-Siliconie-Signature</span>) and a 5-minute replay window.
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={sonicProvider?.webhookUrl || ''}
                  className="input-compact w-full font-mono text-[11.5px] bg-[#F9FAFB]"
                />
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="btn-secondary shrink-0"
                  title="Copy webhook URL"
                >
                  {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedWebhook ? 'Copied' : 'Copy'}
                </button>
              </div>

              {sonicProvider?.enabledMethods && sonicProvider.enabledMethods.length > 0 && (
                <div className="pt-2 border-t border-[#EAECF0]">
                  <div className="text-[11px] font-medium text-[#667085] mb-1.5">Enabled Payment Methods</div>
                  <div className="flex flex-wrap gap-1.5">
                    {sonicProvider.enabledMethods.map((m) => (
                      <span key={m} className="badge-ok">
                        {m === 'card' ? 'Card' : 'Mobile Money'}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {sonicProvider?.lastTestedAt && (
                <div className="text-[11px] text-[#667085]">
                  Last tested: {new Date(sonicProvider.lastTestedAt).toLocaleString()}
                </div>
              )}
            </div>

            <div className="surface-card p-5 space-y-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#101828]">
                <Info className="w-4 h-4 text-[#667085]" />
                SonicPesa Setup Checklist
              </div>
              <ol className="space-y-2 text-[12px] text-[#475467] list-decimal list-inside">
                <li>Open the SonicPesa app, select Developers, and tap New key.</li>
                <li>Copy your Business ID from the same screen.</li>
                <li>Add the Webhook URL above under Webhooks and copy the signing secret.</li>
                <li>Save all three values on the left, then click Test Connection.</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* COLLECT PAYMENT MODAL */}
      {collectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)]">
          <div className="modal-panel w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#101828]">Collect SonicPesa Payment</h3>
                <p className="text-[12px] text-[#667085]">Dispatches gateway.payment.collect using your credentials.</p>
              </div>
              <button onClick={() => setCollectModal(false)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            {cardCheckoutUrl ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg border border-[#ABEFC6] bg-[#ECFDF3] text-[#027A48] text-[12.5px]">
                  SonicPesa created a secure hosted card checkout session. Share or open the link below to complete payment.
                </div>
                <a
                  href={cardCheckoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full justify-center"
                >
                  Open SonicPesa Card Checkout
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setCardCheckoutUrl(null);
                    setCollectModal(false);
                  }}
                  className="btn-secondary w-full justify-center"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleCollectPayment} className="space-y-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">Method</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCollectMethod('mobile_money')}
                      className={collectMethod === 'mobile_money' ? 'btn-primary justify-center' : 'btn-secondary justify-center'}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      Mobile Money
                    </button>
                    <button
                      type="button"
                      onClick={() => setCollectMethod('card')}
                      className={collectMethod === 'card' ? 'btn-primary justify-center' : 'btn-secondary justify-center'}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Card
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Agreement Type</label>
                    <select
                      value={agreementType}
                      onChange={(e) => {
                        const nextType = e.target.value as 'HIRE_PURCHASE' | 'RENTAL';
                        const list = nextType === 'HIRE_PURCHASE' ? hpAgreements : rentalAgreements;
                        handleAgreementSelection(nextType, list[0]?.id || '');
                      }}
                      className="input-compact w-full"
                    >
                      <option value="HIRE_PURCHASE">Hire Purchase</option>
                      <option value="RENTAL">Rental Lease</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Amount (TZS)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={collectAmount}
                      onChange={(e) => setCollectAmount(e.target.value)}
                      className="input-compact w-full tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">Agreement</label>
                  <select
                    required
                    value={selectedAgreementId}
                    onChange={(e) => handleAgreementSelection(agreementType, e.target.value)}
                    className="input-compact w-full"
                  >
                    <option value="">Select agreement...</option>
                    {(agreementType === 'HIRE_PURCHASE' ? hpAgreements : rentalAgreements).map((agr) => (
                      <option key={agr.id} value={agr.id}>
                        {agr.agreementNumber} — {agr.customer ? `${agr.customer.firstName} ${agr.customer.lastName}` : 'Customer'}
                      </option>
                    ))}
                  </select>
                </div>

                {collectMethod === 'mobile_money' ? (
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Mobile Money Number</label>
                    <input
                      type="text"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0754000111 or 255754000111"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[12px] font-medium text-[#344054] mb-1">Payer Email</label>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="payer@example.com"
                      className="input-compact w-full"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">Description (optional)</label>
                  <input
                    type="text"
                    value={collectDesc}
                    onChange={(e) => setCollectDesc(e.target.value)}
                    placeholder="Monthly instalment"
                    className="input-compact w-full"
                  />
                </div>

                <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setCollectModal(false)} className="btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={submittingCollect} className="btn-primary">
                    {submittingCollect ? 'Sending...' : collectMethod === 'card' ? 'Create Card Link' : 'Send Push Prompt'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SEND PAYOUT MODAL (NO PIN) */}
      {payoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)]">
          <div className="modal-panel w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#101828]">Send SonicPesa Payout</h3>
                <p className="text-[12px] text-[#667085]">Transfers funds from your SonicPesa balance. No payout PIN required.</p>
              </div>
              <button onClick={() => setPayoutModal(false)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePayout} className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">Recipient Name</label>
                <input
                  type="text"
                  required
                  value={payoutName}
                  onChange={(e) => setPayoutName(e.target.value)}
                  placeholder="Asha Mushi"
                  className="input-compact w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">Mobile Money Number</label>
                  <input
                    type="text"
                    required
                    value={payoutPhone}
                    onChange={(e) => setPayoutPhone(e.target.value)}
                    placeholder="0754000111"
                    className="input-compact w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#344054] mb-1">Amount (TZS)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    className="input-compact w-full tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">Description (optional)</label>
                <input
                  type="text"
                  value={payoutRemarks}
                  onChange={(e) => setPayoutRemarks(e.target.value)}
                  placeholder="Agent commission payout"
                  className="input-compact w-full"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button type="button" onClick={() => setPayoutModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submittingPayout} className="btn-primary">
                  <Send className="w-3.5 h-3.5" />
                  {submittingPayout ? 'Sending...' : 'Dispatch Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REFUND MODAL */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--modal-backdrop)]">
          <div className="modal-panel w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EAECF0]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#101828]">Refund Payment</h3>
                <p className="text-[12px] text-[#667085] font-mono">{refundTarget.reference}</p>
              </div>
              <button onClick={() => setRefundTarget(null)} className="btn-icon" aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmRefund} className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">
                  Refund Amount (TZS) — max {Number(refundTarget.amountTZS).toLocaleString()}
                </label>
                <input
                  type="number"
                  min={1}
                  max={Number(refundTarget.amountTZS)}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="input-compact w-full tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#344054] mb-1">Reason (optional)</label>
                <input
                  type="text"
                  value={refundDesc}
                  onChange={(e) => setRefundDesc(e.target.value)}
                  placeholder="Overpayment adjustment"
                  className="input-compact w-full"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-2">
                <button type="button" onClick={() => setRefundTarget(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submittingRefund} className="btn-danger">
                  <RotateCcw className="w-3.5 h-3.5" />
                  {submittingRefund ? 'Refunding...' : 'Submit Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
