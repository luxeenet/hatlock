'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  Plus,
  Laptop,
  Smartphone,
  ArrowUpRight
} from '../components/SolarIcons';
import { CollectionsAreaChart, FleetDonutChart } from '../components/Charts';
import { apiDashboard, apiDevices, apiPayments, Device, PaymentTransaction } from '../lib/api';
import { usePermissions } from '../lib/permissions';

function getDeviceStatusBadge(status: string) {
  switch (status) {
    case 'ACTIVE':
      return { cls: 'badge-success', dot: 'bg-[#12B76A]', label: 'Active' };
    case 'RESTRICTED':
      return { cls: 'badge-danger', dot: 'bg-[#F04438]', label: 'Locked' };
    case 'GRACE_PERIOD':
    case 'PAYMENT_DUE':
    case 'RETURN_PENDING':
      return { cls: 'badge-warning', dot: 'bg-[#F79009]', label: status.replace(/_/g, ' ') };
    case 'CUSTOMER_OWNED':
      return { cls: 'badge-info', dot: 'bg-[#2E90FA]', label: 'Owned' };
    default:
      return { cls: 'badge-neutral', dot: 'bg-[#98A2B3]', label: status.replace(/_/g, ' ') };
  }
}

function getPaymentStatusBadge(status: string) {
  if (status === 'SUCCESS' || status === 'COMPLETED') {
    return { cls: 'badge-success', dot: 'bg-[#12B76A]', label: 'Settled' };
  }
  if (status === 'PENDING' || status === 'PROCESSING') {
    return { cls: 'badge-warning', dot: 'bg-[#F79009]', label: 'Pending' };
  }
  if (status === 'FAILED' || status === 'CANCELLED') {
    return { cls: 'badge-danger', dot: 'bg-[#F04438]', label: 'Failed' };
  }
  return { cls: 'badge-neutral', dot: 'bg-[#98A2B3]', label: status };
}

export default function DashboardOverview() {
  const { hasPermission } = usePermissions();
  const canReadDevices = hasPermission('devices:read');
  const canCreateDevices = hasPermission('devices:create');
  const canCreateFinancing = hasPermission('financing:create');
  const canReadPayments = hasPermission('payments:read');

  const [loading, setLoading] = useState(true);
  const [recentDevices, setRecentDevices] = useState<Device[]>([]);
  const [allPayments, setAllPayments] = useState<PaymentTransaction[]>([]);
  const [metrics, setMetrics] = useState({
    totalDevices: 0,
    availableDevices: 0,
    activeFinancingCount: 0,
    activeRentalCount: 0,
    restrictedDevices: 0,
    gracePeriodDevices: 0,
    customerOwnedDevices: 0,
    totalCustomers: 0,
    totalRevenueTZS: 0,
    pendingCommandsCount: 0,
    osDistribution: { windows: 0, linux: 0, other: 0 },
    hardwareSecurity: { tpmSecured: 0, standard: 0 }
  });

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [kpiRes, devRes, payRes] = await Promise.allSettled([
        apiDashboard.getMetrics(),
        canReadDevices ? apiDevices.list() : Promise.resolve({ devices: [] }),
        canReadPayments ? apiPayments.list() : Promise.resolve({ payments: [] })
      ]);

      if (kpiRes.status === 'fulfilled' && kpiRes.value?.kpis) {
        const kpis = kpiRes.value.kpis;
        setMetrics({
          totalDevices: kpis.totalDevices ?? 0,
          availableDevices: kpis.availableDevices ?? 0,
          activeFinancingCount: kpis.activeFinancingCount ?? 0,
          activeRentalCount: kpis.activeRentalCount ?? 0,
          restrictedDevices: kpis.restrictedDevices ?? 0,
          gracePeriodDevices: kpis.gracePeriodDevices ?? 0,
          customerOwnedDevices: kpis.customerOwnedDevices ?? 0,
          totalCustomers: kpis.totalCustomers ?? 0,
          totalRevenueTZS: Number(kpis.totalRevenueTZS) || 0,
          pendingCommandsCount: kpis.pendingCommandsCount ?? 0,
          osDistribution: kpis.osDistribution || { windows: 0, linux: 0, other: 0 },
          hardwareSecurity: kpis.hardwareSecurity || { tpmSecured: 0, standard: 0 }
        });
      }

      if (devRes.status === 'fulfilled' && devRes.value?.devices) {
        setRecentDevices(devRes.value.devices.slice(0, 6));
      }

      if (payRes.status === 'fulfilled' && payRes.value?.payments) {
        setAllPayments(payRes.value.payments);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadDevices, canReadPayments]);

  const activeContracts = metrics.activeFinancingCount + metrics.activeRentalCount;
  const attentionCount = metrics.restrictedDevices + metrics.gracePeriodDevices;
  const activeFleetCount = Math.max(
    0,
    metrics.totalDevices -
      metrics.availableDevices -
      metrics.gracePeriodDevices -
      metrics.restrictedDevices -
      metrics.customerOwnedDevices
  );
  const settledPaymentsCount = allPayments.filter(
    (p) => p.status === 'SUCCESS' || (p.status as string) === 'COMPLETED'
  ).length;
  const recentPayments = allPayments.slice(0, 6);

  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });

  const osLine = `${metrics.osDistribution.windows} Win · ${metrics.osDistribution.linux} Linux · ${metrics.osDistribution.other} Mobile`;

  return (
    <div className="space-y-5 max-w-[1360px] mx-auto pb-8">
      {/* Open Architectural Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">Overview</h1>
          <p className="text-[13px] text-[#667085] mt-0.5">{todayLabel}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadDashboardData}
            title="Refresh"
            className="btn-icon"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreateFinancing && (
            <Link href="/financing" className="btn-secondary">
              New Agreement
            </Link>
          )}
          {canCreateDevices && (
            <Link href="/devices" className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              Add Device
            </Link>
          )}
        </div>
      </div>

      {/* Unified 4-Metric Hairline KPI Strip */}
      <div className="surface-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] overflow-hidden">
        {canReadPayments && (
        <div className="p-5">
          <div className="text-xs font-medium text-[#667085]">Total Collections</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1.5 tabular-nums tracking-[-0.02em]">
            {loading ? (
              <div className="h-7 w-32 bg-[#F2F4F7] rounded animate-pulse" />
            ) : (
              <>
                <span className="text-sm font-medium text-[#667085] mr-1">TZS</span>
                {metrics.totalRevenueTZS.toLocaleString()}
              </>
            )}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {settledPaymentsCount} reconciled {settledPaymentsCount === 1 ? 'transaction' : 'transactions'}
          </div>
        </div>
        )}

        <div className="p-5">
          <div className="text-xs font-medium text-[#667085]">Enrolled Fleet</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1.5 tabular-nums tracking-[-0.02em]">
            {loading ? (
              <div className="h-7 w-16 bg-[#F2F4F7] rounded animate-pulse" />
            ) : (
              metrics.totalDevices
            )}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {metrics.availableDevices} available · {activeFleetCount} active
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#667085]">Active Contracts</div>
          <div className="text-2xl font-semibold text-[#101828] mt-1.5 tabular-nums tracking-[-0.02em]">
            {loading ? (
              <div className="h-7 w-16 bg-[#F2F4F7] rounded animate-pulse" />
            ) : (
              activeContracts
            )}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {metrics.activeFinancingCount} HP · {metrics.activeRentalCount} rentals · {metrics.totalCustomers} borrowers
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#667085]">Attention Required</div>
          <div
            className={`text-2xl font-semibold mt-1.5 tabular-nums tracking-[-0.02em] ${
              attentionCount > 0 ? 'text-[#B42318]' : 'text-[#101828]'
            }`}
          >
            {loading ? (
              <div className="h-7 w-16 bg-[#F2F4F7] rounded animate-pulse" />
            ) : (
              attentionCount
            )}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {attentionCount > 0
              ? `${metrics.restrictedDevices} locked · ${metrics.gracePeriodDevices} grace period`
              : 'All enrolled devices compliant'}
          </div>
        </div>
      </div>

      {/* Charts Bento Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {canReadPayments && (
          <div className="lg:col-span-8">
            <CollectionsAreaChart payments={allPayments} />
          </div>
        )}
        <div className={canReadPayments ? 'lg:col-span-4' : 'lg:col-span-12'}>
          <FleetDonutChart
            available={metrics.availableDevices}
            active={activeFleetCount}
            grace={metrics.gracePeriodDevices}
            restricted={metrics.restrictedDevices}
            owned={metrics.customerOwnedDevices}
            osLine={osLine}
            pendingCommands={metrics.pendingCommandsCount}
          />
        </div>
      </div>

      {/* Bottom 2-Column Activity Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Devices */}
        {canReadDevices && (
        <div className="surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#EAECF0] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#101828]">Recent Devices</h2>
            <Link
              href="/devices"
              className="text-xs font-medium text-[#667085] hover:text-[#101828] inline-flex items-center gap-1"
            >
              View all
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentDevices.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#667085]">
              No devices enrolled yet. Add your first device to start tracking.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="table-header">
                  <tr>
                    <th className="py-2.5 px-5">Hardware</th>
                    <th className="py-2.5 px-3">Platform</th>
                    <th className="py-2.5 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0]">
                  {recentDevices.map((d) => {
                    const badge = getDeviceStatusBadge(d.status);
                    const isMobile = d.currentOS === 'ANDROID' || d.currentOS === 'IOS' || d.currentOS === 'IPADOS';
                    return (
                      <tr key={d.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isMobile ? (
                              <Smartphone className="w-4 h-4 text-[#667085] shrink-0" />
                            ) : (
                              <Laptop className="w-4 h-4 text-[#667085] shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-medium text-[#101828] truncate">
                                {d.manufacturer} {d.model}
                              </div>
                              <div className="text-[11px] font-mono text-[#667085] truncate">
                                {d.serialNumber}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#475467] whitespace-nowrap">
                          {d.currentOS}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <span className={badge.cls}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}

        {/* Recent Settlements */}
        {canReadPayments && (
        <div className="surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#EAECF0] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#101828]">Recent Settlements</h2>
            <Link
              href="/payments"
              className="text-xs font-medium text-[#667085] hover:text-[#101828] inline-flex items-center gap-1"
            >
              View ledger
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentPayments.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#667085]">
              No payment settlements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="table-header">
                  <tr>
                    <th className="py-2.5 px-5">Reference</th>
                    <th className="py-2.5 px-3">Provider</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0]">
                  {recentPayments.map((p) => {
                    const badge = getPaymentStatusBadge(String(p.status));
                    return (
                      <tr key={p.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-5">
                          <div className="font-mono text-[11.5px] font-medium text-[#101828] truncate max-w-[150px]">
                            {p.reference || p.externalTransactionId || 'TXN'}
                          </div>
                          <div className="text-[10.5px] text-[#98A2B3]">
                            {new Date(p.createdAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric'
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#475467] whitespace-nowrap">
                          {p.paymentProvider || 'SONICPESA'}
                        </td>
                        <td className="py-3 px-3 text-right font-medium text-[#101828] tabular-nums whitespace-nowrap">
                          TZS {Number(p.amountTZS).toLocaleString()}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <span className={badge.cls}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
