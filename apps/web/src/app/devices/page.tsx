'use client';

import React, { useState, useEffect } from 'react';
import {
  Laptop,
  Smartphone,
  Tablet,
  ShieldCheck,
  Lock,
  Unlock,
  AlertTriangle,
  Search,
  Plus,
  RefreshCw,
  Cpu,
  Key,
  X,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Download,
  Filter,
  CheckCheck,
  Eye,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Clock,
  Wifi,
  WifiOff,
  User,
  Copy,
  Check,
  ExternalLink,
  Zap,
  Terminal
} from 'lucide-react';
import { apiDevices, Device, apiMdm, AndroidProvisioningProfile, API_BASE } from '../../lib/api';

export default function DevicesPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('ALL');
  const [selectedManufacturer, setSelectedManufacturer] = useState('ALL');
  const [selectedPlatform, setSelectedPlatform] = useState('ALL');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Register Device Modal
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [submittingDevice, setSubmittingDevice] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    serialNumber: '',
    manufacturer: 'HP',
    model: '',
    deviceType: 'LAPTOP',
    operatingSystem: 'WINDOWS',
    purchasePrice: 1200000,
    condition: 'EXCELLENT',
    notes: ''
  });

  // Edit Device Modal
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [editForm, setEditForm] = useState({
    model: '',
    condition: 'EXCELLENT',
    purchasePrice: 0,
    notes: ''
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // View Device Details Drawer
  const [detailDevice, setDetailDevice] = useState<Device | null>(null);

  // Command Modal
  const [selectedDevice, setSelectedDevice] = useState<Device | null>(null);
  const [commandModalOpen, setCommandModalOpen] = useState(false);
  const [commandType, setCommandType] = useState<'RESTRICT' | 'RESTORE'>('RESTRICT');
  const [commandReason, setCommandReason] = useState('Scheduled payment defaulted beyond grace period');
  const [executingCommand, setExecutingCommand] = useState(false);

  // Delete / Retire Modal
  const [retiringDevice, setRetiringDevice] = useState<Device | null>(null);
  const [submittingRetire, setSubmittingRetire] = useState(false);

  // Provisioning Modal (Android Enterprise QR / Apple MDM profile)
  const [provisioningDevice, setProvisioningDevice] = useState<Device | null>(null);
  const [provisioningProfile, setProvisioningProfile] = useState<AndroidProvisioningProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [androidTab, setAndroidTab] = useState<'camera' | 'enterprise'>('camera');
  const [activatingProtection, setActivatingProtection] = useState(false);
  const [directActivated, setDirectActivated] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [offlineDuration, setOfflineDuration] = useState<'24H' | '3D' | '7D' | '30D' | 'PERMANENT'>('24H');
  const [generatingOfflineCode, setGeneratingOfflineCode] = useState(false);
  const [offlineVoucher, setOfflineVoucher] = useState<{ code: string; duration: string; counter: number } | null>(null);
  const [copiedOfflineCode, setCopiedOfflineCode] = useState(false);
  const [releasingAndroid, setReleasingAndroid] = useState(false);

  const handleGenerateOfflineCode = async (deviceId: string) => {
    setGeneratingOfflineCode(true);
    setError(null);
    try {
      const res = await apiMdm.generateAndroidOfflineUnlockCode(deviceId, offlineDuration);
      setOfflineVoucher({ code: res.code, duration: res.duration, counter: res.counter });
      setActionSuccess(`Generated offline unlock voucher #${res.counter} (${res.duration}).`);
    } catch (err: any) {
      setError(err.message || 'Failed to generate offline unlock code.');
    } finally {
      setGeneratingOfflineCode(false);
    }
  };

  const handleReleaseAndroidOwnership = async (device: Device) => {
    const confirmed = window.confirm(
      `Release ownership for ${device.manufacturer} ${device.model}? On its next sync, the Android DPC will clear all restrictions and relinquish Device Owner permanently.`
    );
    if (!confirmed) return;

    setReleasingAndroid(true);
    setError(null);
    try {
      await apiMdm.releaseAndroidDevice(device.id);
      setActionSuccess(`Ownership released for ${device.manufacturer} ${device.model}.`);
      setProvisioningDevice(null);
      await loadDevices();
    } catch (err: any) {
      setError(err.message || 'Failed to release device ownership.');
    } finally {
      setReleasingAndroid(false);
    }
  };

  const handleInstantActivate = async () => {
    if (!provisioningDevice) return;
    setActivatingProtection(true);
    try {
      await apiMdm.enrollAndroidDevice({
        deviceId: provisioningDevice.id,
        serialNumber: provisioningDevice.serialNumber,
        manufacturer: provisioningDevice.manufacturer,
        model: provisioningDevice.model
      });
      setDirectActivated(true);
      setActionSuccess(`Protection activated for ${provisioningDevice.manufacturer} ${provisioningDevice.model}!`);
      await loadDevices();
      setTimeout(() => setDirectActivated(false), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to activate device protection.');
    } finally {
      setActivatingProtection(false);
    }
  };

  // Fetch Android Enterprise QR code & provisioning profile on modal open
  useEffect(() => {
    setOfflineVoucher(null);
    if (!provisioningDevice || provisioningDevice.currentOS !== 'ANDROID') {
      setProvisioningProfile(null);
      return;
    }

    let isMounted = true;
    setLoadingProfile(true);
    apiMdm.getAndroidProvisioningProfile(provisioningDevice.id)
      .then(profile => {
        if (isMounted) setProvisioningProfile(profile);
      })
      .catch(err => {
        console.warn('Failed to load Android provisioning profile:', err);
      })
      .finally(() => {
        if (isMounted) setLoadingProfile(false);
      });

    return () => {
      isMounted = false;
    };
  }, [provisioningDevice]);

  const loadDevices = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiDevices.list({
        status: selectedFilter !== 'ALL' ? selectedFilter : undefined,
        manufacturer: selectedManufacturer !== 'ALL' ? selectedManufacturer : undefined,
        platform: selectedPlatform !== 'ALL' ? selectedPlatform : undefined,
        search: searchTerm || undefined
      });
      setDevices(data.devices || []);
      setCurrentPage(1);
    } catch (err: any) {
      console.error('Failed to load devices:', err);
      setError(err.message || 'Failed to load device inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDevices();
  }, [selectedFilter, selectedManufacturer, selectedPlatform]);

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDevice(true);
    setError(null);

    try {
      if (!deviceForm.serialNumber || !deviceForm.manufacturer || !deviceForm.model) {
        throw new Error('Please fill in serial number, manufacturer and model.');
      }

      const res = await apiDevices.create({
        ...deviceForm,
        purchasePrice: Number(deviceForm.purchasePrice) || undefined
      });

      setActionSuccess(`Device ${res.device.model} (${res.device.serialNumber}) registered in inventory.`);
      setIsRegisterModalOpen(false);
      setDeviceForm({
        serialNumber: '',
        manufacturer: 'HP',
        model: '',
        deviceType: 'LAPTOP',
        operatingSystem: 'WINDOWS',
        purchasePrice: 1200000,
        condition: 'EXCELLENT',
        notes: ''
      });
      await loadDevices();
      setTimeout(() => setActionSuccess(null), 5000);
    } catch (err: any) {
      setError(err.message || 'Failed to register device.');
    } finally {
      setSubmittingDevice(false);
    }
  };

  const handleOpenEdit = (device: Device) => {
    setEditingDevice(device);
    setEditForm({
      model: device.model || '',
      condition: device.condition || 'EXCELLENT',
      purchasePrice: device.purchasePrice || 0,
      notes: device.notes || ''
    });
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    setSavingEdit(true);
    setError(null);

    try {
      await apiDevices.update(editingDevice.id, {
        model: editForm.model,
        condition: editForm.condition,
        purchasePrice: Number(editForm.purchasePrice) || undefined,
        notes: editForm.notes
      });

      setActionSuccess(`Hardware profile for ${editingDevice.serialNumber} updated.`);
      setIsEditModalOpen(false);
      setEditingDevice(null);
      await loadDevices();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to update device.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRetireDevice = async () => {
    if (!retiringDevice) return;
    setSubmittingRetire(true);
    setError(null);

    try {
      await apiDevices.delete(retiringDevice.id);
      setActionSuccess(`Device ${retiringDevice.serialNumber} retired successfully.`);
      setRetiringDevice(null);
      await loadDevices();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Failed to retire device.');
    } finally {
      setSubmittingRetire(false);
    }
  };

  const handleExecuteCommand = async () => {
    if (!selectedDevice) return;
    setExecutingCommand(true);
    setError(null);

    try {
      const res = await apiDevices.sendCommand(selectedDevice.id, {
        action: commandType,
        reason: commandReason,
        lockScreenMessage:
          commandType === 'RESTRICT'
            ? 'HatLock Security Policy Enforced: Device restricted due to overdue payment. Please settle instalment to restore immediate access.'
            : 'Account in good standing. Lock released.'
      });

      const rawCmdId = res?.commandId || res?.command?.id || '';
      const shortId = typeof rawCmdId === 'string' && rawCmdId.length >= 8 ? ` (ID: ${rawCmdId.slice(0, 8)})` : '';
      setActionSuccess(
        `Signed ${commandType} command queued${shortId}. Policy is now queued for device enforcement.`
      );
      setCommandModalOpen(false);
      await loadDevices();
      setTimeout(() => setActionSuccess(null), 5000);
    } catch (err: any) {
      setError(err.message || `Failed to dispatch ${commandType} command.`);
    } finally {
      setExecutingCommand(false);
    }
  };

  // Search filtering including IMEI
  const filteredDevices = devices.filter(d => {
    const term = searchTerm.toLowerCase();
    const customer = d.financingAgreements?.[0]?.customer || d.rentalAgreements?.[0]?.customer;
    const custName = customer ? `${customer.firstName} ${customer.lastName}`.toLowerCase() : '';
    const imei1 = d.identity?.imei1?.toLowerCase() || '';
    const imei2 = d.identity?.imei2?.toLowerCase() || '';

    return (
      d.serialNumber.toLowerCase().includes(term) ||
      d.model.toLowerCase().includes(term) ||
      d.manufacturer.toLowerCase().includes(term) ||
      imei1.includes(term) ||
      imei2.includes(term) ||
      custName.includes(term)
    );
  });

  // Pagination calculation
  const totalPages = Math.ceil(filteredDevices.length / itemsPerPage) || 1;
  const paginatedDevices = filteredDevices.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Laptop className="w-6 h-6 text-cyan-400" />
            Universal Fleet & Device Security Hub
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-0.5">
            Cross-brand management for Windows, Linux, Android Enterprise, and Apple MDM with cryptographic locks.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={loadDevices}
            title="Scan & Refresh Devices"
            className="px-3.5 sm:px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs sm:text-sm font-medium border border-slate-700/80 flex items-center gap-2 transition-colors shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Scan Devices
          </button>
          <button
            onClick={() => setIsRegisterModalOpen(true)}
            className="px-3.5 sm:px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-sm active:scale-95 transition-all"
          >
            <Plus className="w-4 h-4" />
            Register Device
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="metis-card p-4 rounded-xl border border-slate-800/80 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search serial, IMEI, model, brand, or borrower..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-900/90 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto text-xs pb-1 sm:pb-0">
            {['ALL', 'AVAILABLE', 'ACTIVE', 'RESTRICTED', 'GRACE_PERIOD', 'CUSTOMER_OWNED'].map(f => (
              <button
                key={f}
                onClick={() => setSelectedFilter(f)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
                  selectedFilter === f
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Secondary Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/60 text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>Brand:</span>
            <select
              value={selectedManufacturer}
              onChange={e => setSelectedManufacturer(e.target.value)}
              className="bg-slate-900 border border-slate-750 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Manufacturers</option>
              <option value="HP">HP</option>
              <option value="Dell">Dell</option>
              <option value="Lenovo">Lenovo</option>
              <option value="Samsung">Samsung</option>
              <option value="Tecno">Tecno</option>
              <option value="Infinix">Infinix</option>
              <option value="Apple">Apple</option>
              <option value="Xiaomi">Xiaomi</option>
              <option value="OPPO">OPPO</option>
              <option value="Asus">Asus</option>
              <option value="Acer">Acer</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Platform:</span>
            <select
              value={selectedPlatform}
              onChange={e => setSelectedPlatform(e.target.value)}
              className="bg-slate-900 border border-slate-750 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="ALL">All Platforms</option>
              <option value="Windows">Windows Service</option>
              <option value="Linux">Linux systemd</option>
              <option value="Android">Android Enterprise</option>
              <option value="Apple">Apple MDM</option>
            </select>
          </div>

          <div className="ml-auto text-slate-400">
            Showing <span className="font-semibold text-white">{filteredDevices.length}</span> devices
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="metis-card rounded-xl border border-slate-800/90 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Loading device inventory from PostgreSQL...
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Laptop className="w-12 h-12 text-slate-600 mx-auto mb-3" />
            <div className="text-base font-semibold text-white">No devices found matching filters</div>
            <p className="text-xs text-slate-400 mt-1">
              Click &quot;Register Device&quot; to onboard your first laptop, smartphone or tablet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900/60 border-b border-slate-800 text-slate-400 text-xs font-semibold uppercase tracking-wider">
                <tr>
                  <th className="p-4 pl-6">Hardware Profile</th>
                  <th className="p-4">OS & Security</th>
                  <th className="p-4">Protection Status</th>
                  <th className="p-4">Borrower / Contract</th>
                  <th className="p-4 text-right pr-6">Management Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {paginatedDevices.map(device => {
                  const activeHP = device.financingAgreements?.[0];
                  const activeRental = device.rentalAgreements?.[0];
                  const activeCustomer = activeHP?.customer || activeRental?.customer;

                  return (
                    <tr key={device.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="p-4 pl-6">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-xl bg-slate-800/80 border border-slate-700/60 text-slate-300 shrink-0">
                            {device.currentOS === 'ANDROID' || device.currentOS === 'IOS' ? (
                              <Smartphone className="w-5 h-5 text-indigo-400" />
                            ) : (
                              <Laptop className="w-5 h-5 text-cyan-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              <span>{device.manufacturer} {device.model}</span>
                              {device.platform && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-normal">
                                  {device.platform.split(' ')[0]}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-cyan-400 flex items-center gap-1.5 mt-0.5">
                              <span>S/N: {device.serialNumber}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-800 border border-slate-700 text-slate-300">
                              {device.currentOS || 'WINDOWS'}
                            </span>
                            {device.confidenceScore !== undefined && (
                              <span
                                className={`text-[11px] font-semibold flex items-center gap-1 ${
                                  device.confidenceScore >= 0.8 ? 'text-emerald-400' : 'text-amber-400'
                                }`}
                                title={`Hardware confidence: ${Math.round((device.confidenceScore || 1) * 100)}%`}
                              >
                                <Cpu className="w-3.5 h-3.5" />
                                {Math.round((device.confidenceScore || 1) * 100)}% Trust
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="text-slate-400">
                              {device.currentOS === 'ANDROID' ? 'Device Owner Kiosk Ready' :
                               device.currentOS === 'IOS' ? 'Supervised Apple MDM' :
                               device.identity?.tpmPresent !== false ? 'TPM 2.0 & BitLocker' : 'Standard Agent'}
                            </span>
                            <span className="text-slate-600">•</span>
                            {device.agentInfo?.isOnline ? (
                              <span className="flex items-center gap-1 text-emerald-400 font-medium" title={`Agent v${device.agentInfo.agentVersion || '2.4.0'} active`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Agent Online
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-slate-400" title="Physical hardware agent not yet connected">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                Agent Offline
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        {device.status === 'ACTIVE' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1 w-fit">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Active (Unlocked)
                          </span>
                        )}
                        {device.status === 'RESTRICTED' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center gap-1 w-fit">
                            <Lock className="w-3.5 h-3.5" />
                            Restricted (Locked)
                          </span>
                        )}
                        {device.status === 'GRACE_PERIOD' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1 w-fit">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Grace Period
                          </span>
                        )}
                        {device.status === 'AVAILABLE' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-300 border border-slate-500/20 flex items-center gap-1 w-fit">
                            In Stock
                          </span>
                        )}
                        {device.status === 'CUSTOMER_OWNED' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center gap-1 w-fit">
                            <CheckCheck className="w-3.5 h-3.5" />
                            Customer Owned
                          </span>
                        )}
                      </td>

                      <td className="p-4 text-xs">
                        {activeCustomer ? (
                          <div>
                            <div className="font-medium text-white">
                              {activeCustomer.firstName} {activeCustomer.lastName}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {activeHP?.agreementNumber || activeRental?.agreementNumber}
                            </div>
                            {activeHP?.remainingBalanceTZS !== undefined && (
                              <div className="text-[11px] text-emerald-400 font-mono font-medium">
                                Bal: TZS {activeHP.remainingBalanceTZS.toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500 italic">Unassigned</span>
                        )}
                      </td>

                      <td className="p-4 pr-6 text-right">
                        <div className="flex items-center justify-end gap-1.5 sm:gap-2">
                          {/* View details */}
                          <button
                            onClick={() => setDetailDevice(device)}
                            title="View Full Hardware Profile"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit device */}
                          <button
                            onClick={() => handleOpenEdit(device)}
                            title="Edit Device Information"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {/* Provisioning / Setup Guide for Any Device Type */}
                          <button
                            onClick={() => {
                              setProvisioningDevice(device);
                              setAndroidTab('camera');
                            }}
                            title="Provisioning & Enrollment Setup"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-400 border border-slate-700 transition-colors"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>

                          {device.status === 'RESTRICTED' ? (
                            <button
                              onClick={() => {
                                setSelectedDevice(device);
                                setCommandType('RESTORE');
                                setCommandModalOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              Restore Access
                            </button>
                          ) : (
                            <button
                              onClick={() => {
                                setSelectedDevice(device);
                                setCommandType('RESTRICT');
                                setCommandModalOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              Lock Device
                            </button>
                          )}

                          {/* Retire / Delete */}
                          <button
                            onClick={() => setRetiringDevice(device)}
                            title="Retire Device"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Toolbar */}
        {!loading && filteredDevices.length > 0 && (
          <div className="p-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 bg-navy-950/40">
            <div>
              Page <span className="font-semibold text-white">{currentPage}</span> of{' '}
              <span className="font-semibold text-white">{totalPages}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition-colors flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition-colors flex items-center gap-1"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Device Details Modal */}
      {detailDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#121927] border border-slate-800 rounded-xl w-full max-w-2xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                  <Laptop className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {detailDevice.manufacturer} {detailDevice.model}
                  </h2>
                  <p className="text-xs font-mono text-cyan-400">S/N: {detailDevice.serialNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setDetailDevice(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 bg-slate-900/90 rounded-lg border border-slate-800">
                  <span className="text-slate-400 font-medium">Status</span>
                  <div className="font-bold text-white mt-0.5">{detailDevice.status}</div>
                </div>
                <div className="p-3 bg-slate-900/90 rounded-lg border border-slate-800">
                  <span className="text-slate-400 font-medium">Platform</span>
                  <div className="font-bold text-white mt-0.5">{detailDevice.currentOS || 'WINDOWS'}</div>
                </div>
                <div className="p-3 bg-slate-900/90 rounded-lg border border-slate-800">
                  <span className="text-slate-400 font-medium">Acquisition Cost</span>
                  <div className="font-bold text-emerald-400 font-mono mt-0.5">
                    TZS {detailDevice.purchasePrice?.toLocaleString() || 'N/A'}
                  </div>
                </div>
              </div>

              {/* Cryptographic & Security Info */}
              <div className="p-4 bg-slate-900/90 rounded-lg border border-slate-800 space-y-2">
                <div className="font-bold text-white text-xs flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Hardware Security Attestation
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-300">
                  <div>TPM 2.0 State: <strong className="text-emerald-400">{detailDevice.identity?.tpmPresent !== false ? 'Present & Bound' : 'None'}</strong></div>
                  <div>Secure Boot: <strong className="text-cyan-400">{detailDevice.identity?.secureBoot ? 'Enabled' : 'Standard'}</strong></div>
                  {detailDevice.identity?.imei1 && (
                    <div>Primary IMEI: <strong className="text-indigo-400 font-mono">{detailDevice.identity.imei1}</strong></div>
                  )}
                  {detailDevice.identity?.playIntegrityVerdict && (
                    <div>Play Integrity: <strong className="text-emerald-400">{detailDevice.identity.playIntegrityVerdict}</strong></div>
                  )}
                  {detailDevice.complianceStatus && (
                    <div>Compliance: <strong className="text-white">{detailDevice.complianceStatus}</strong></div>
                  )}
                </div>
              </div>

              {/* Borrower & Agreement */}
              <div className="p-4 bg-slate-900/90 rounded-lg border border-slate-800 space-y-2">
                <div className="font-bold text-white text-xs flex items-center gap-2">
                  <User className="w-4 h-4 text-amber-400" />
                  Active Borrower & Agreement Assignment
                </div>
                {detailDevice.financingAgreements?.[0] ? (
                  <div className="text-slate-300 space-y-1">
                    <div>Customer: <strong>{detailDevice.financingAgreements[0].customer.firstName} {detailDevice.financingAgreements[0].customer.lastName}</strong></div>
                    <div>Hire Purchase Contract: <span className="font-mono text-indigo-400">{detailDevice.financingAgreements[0].agreementNumber}</span></div>
                    {detailDevice.financingAgreements[0].remainingBalanceTZS !== undefined && (
                      <div>Remaining Balance: <span className="font-mono text-emerald-400">TZS {detailDevice.financingAgreements[0].remainingBalanceTZS.toLocaleString()}</span></div>
                    )}
                  </div>
                ) : detailDevice.rentalAgreements?.[0] ? (
                  <div className="text-slate-300 space-y-1">
                    <div>Customer: <strong>{detailDevice.rentalAgreements[0].customer.firstName} {detailDevice.rentalAgreements[0].customer.lastName}</strong></div>
                    <div>Rental Agreement: <span className="font-mono text-purple-400">{detailDevice.rentalAgreements[0].agreementNumber}</span></div>
                  </div>
                ) : (
                  <div className="text-slate-500 italic">No customer agreement assigned. Ready in warehouse inventory.</div>
                )}
              </div>

              {detailDevice.notes && (
                <div className="p-3 bg-slate-900/90 rounded-lg border border-slate-800 text-slate-300">
                  <span className="text-slate-400 block mb-1 font-medium">Administrative Notes:</span>
                  {detailDevice.notes}
                </div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setDetailDevice(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Device Modal */}
      {isEditModalOpen && editingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#121927] border border-slate-800 rounded-xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white">Edit Hardware Profile</h3>
              </div>
              <button onClick={() => setIsEditModalOpen(false)} className="text-slate-400 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Model Name</label>
                <input
                  type="text"
                  required
                  value={editForm.model}
                  onChange={e => setEditForm({ ...editForm, model: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Physical Condition</label>
                <select
                  value={editForm.condition}
                  onChange={e => setEditForm({ ...editForm, condition: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="EXCELLENT">Brand New / Factory Sealed</option>
                  <option value="GOOD">Refurbished - Grade A</option>
                  <option value="FAIR">Used - Functional</option>
                  <option value="POOR">Needs Maintenance</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Acquisition Cost (TZS)</label>
                <input
                  type="number"
                  value={editForm.purchasePrice}
                  onChange={e => setEditForm({ ...editForm, purchasePrice: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={editForm.notes}
                  onChange={e => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-navy-950 font-bold disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Retire Device Confirmation Modal */}
      {retiringDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-navy-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center gap-3 text-rose-400 mb-3">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-white">Retire Hardware from Fleet</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to retire <strong>{retiringDevice.manufacturer} {retiringDevice.model}</strong> (S/N: {retiringDevice.serialNumber})?
              This will decommission the device from active inventory tracking.
            </p>

            <div className="pt-4 mt-4 border-t border-slate-800 flex justify-end gap-3 text-xs">
              <button
                type="button"
                onClick={() => setRetiringDevice(null)}
                className="px-4 py-2 rounded-xl text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleRetireDevice}
                disabled={submittingRetire}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold disabled:opacity-50"
              >
                {submittingRetire ? 'Retiring...' : 'Confirm Retire'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Device Modal */}
      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-navy-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Laptop className="w-5 h-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Register Universal Fleet Hardware</h2>
              </div>
              <button
                onClick={() => setIsRegisterModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterDevice} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Serial Number or Primary IMEI *
                </label>
                <input
                  type="text"
                  required
                  value={deviceForm.serialNumber}
                  onChange={e => setDeviceForm({ ...deviceForm, serialNumber: e.target.value })}
                  placeholder="e.g. 5CD2348ABC or 356892110293845"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Device Category *</label>
                  <select
                    value={deviceForm.deviceType}
                    onChange={e => {
                      const t = e.target.value;
                      setDeviceForm({
                        ...deviceForm,
                        deviceType: t,
                        operatingSystem: t === 'SMARTPHONE' || t === 'TABLET' ? 'ANDROID' : 'WINDOWS'
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="LAPTOP">Laptop Computer</option>
                    <option value="DESKTOP">Desktop Computer</option>
                    <option value="SMARTPHONE">Android / iPhone Smartphone</option>
                    <option value="TABLET">Tablet Device</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Operating System *</label>
                  <select
                    value={deviceForm.operatingSystem}
                    onChange={e => setDeviceForm({ ...deviceForm, operatingSystem: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="WINDOWS">Windows (10 / 11)</option>
                    <option value="LINUX">Linux (Ubuntu / Fedora / Debian)</option>
                    <option value="ANDROID">Android Enterprise</option>
                    <option value="IOS">Apple iOS / iPadOS</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Manufacturer *</label>
                  <select
                    value={deviceForm.manufacturer}
                    onChange={e => setDeviceForm({ ...deviceForm, manufacturer: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <optgroup label="Computers">
                      <option value="HP">HP</option>
                      <option value="Dell">Dell</option>
                      <option value="Lenovo">Lenovo</option>
                      <option value="Asus">Asus</option>
                      <option value="Acer">Acer</option>
                    </optgroup>
                    <optgroup label="Smartphones & Mobile">
                      <option value="Samsung">Samsung</option>
                      <option value="Tecno">Tecno</option>
                      <option value="Infinix">Infinix</option>
                      <option value="Apple">Apple</option>
                      <option value="Xiaomi">Xiaomi</option>
                      <option value="OPPO">OPPO</option>
                      <option value="Google">Google Pixel</option>
                      <option value="OnePlus">OnePlus</option>
                      <option value="Motorola">Motorola</option>
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Model Name *</label>
                  <input
                    type="text"
                    required
                    value={deviceForm.model}
                    onChange={e => setDeviceForm({ ...deviceForm, model: e.target.value })}
                    placeholder="e.g. Camon 30 Pro or EliteBook 840"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Acquisition Cost (TZS)</label>
                  <input
                    type="number"
                    value={deviceForm.purchasePrice}
                    onChange={e => setDeviceForm({ ...deviceForm, purchasePrice: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Physical Condition</label>
                  <select
                    value={deviceForm.condition}
                    onChange={e => setDeviceForm({ ...deviceForm, condition: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="EXCELLENT">Brand New / Factory Sealed</option>
                    <option value="GOOD">Refurbished - Grade A</option>
                    <option value="FAIR">Used - Functional</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Internal Notes</label>
                <input
                  type="text"
                  value={deviceForm.notes}
                  onChange={e => setDeviceForm({ ...deviceForm, notes: e.target.value })}
                  placeholder="Asset tag, branch allocation, financing tier"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDevice}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-navy-950 text-sm font-bold disabled:opacity-50"
                >
                  {submittingDevice ? 'Saving...' : 'Register Device'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remote Command Modal */}
      {commandModalOpen && selectedDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-navy-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white">Dispatch Cryptographic Command</h3>
              </div>
              <button
                onClick={() => setCommandModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Target Hardware:</span>
                  {selectedDevice.agentInfo?.isOnline ? (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Agent Connected
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      Agent Offline
                    </span>
                  )}
                </div>
                <div className="font-semibold text-white mt-1">
                  {selectedDevice.manufacturer} {selectedDevice.model}
                </div>
                <div className="font-mono text-cyan-400 text-[11px] mt-0.5">
                  S/N: {selectedDevice.serialNumber}
                </div>
              </div>

              {!selectedDevice.agentInfo?.isOnline && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Hardware Agent Not Yet Connected</span>
                  </div>

                  {selectedDevice.currentOS === 'ANDROID' ? (
                    <div className="space-y-2">
                      <p className="text-slate-300 text-[11px] leading-relaxed">
                        The {commandType === 'RESTRICT' ? 'lock' : 'restore'} command will be queued cryptographically. To connect and enforce this on the Android phone, scan the QR code or tap <strong>1-Click Direct Cloud Enrollment</strong>:
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCommandModalOpen(false);
                            setProvisioningDevice(selectedDevice);
                            setAndroidTab('camera');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Open Android Enrollment QR & Setup</span>
                        </button>
                      </div>
                    </div>
                  ) : selectedDevice.currentOS === 'IOS' || selectedDevice.currentOS === 'MACOS' ? (
                    <div className="space-y-2">
                      <p className="text-slate-300 text-[11px] leading-relaxed">
                        The command will be queued cryptographically. To enroll this Apple device with Supervised MDM:
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCommandModalOpen(false);
                          setProvisioningDevice(selectedDevice);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Open Apple Enrollment Setup</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-slate-300 text-[11px] leading-relaxed">
                        The {commandType === 'RESTRICT' ? 'lock' : 'restore'} command will be queued cryptographically. To enforce this directly on the physical {selectedDevice.manufacturer} machine, run this 1-line command in PowerShell (Run as Administrator):
                      </p>
                      <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800">
                        <code className="text-[10px] text-cyan-300 font-mono flex-1 select-all break-all">
                          powershell -ExecutionPolicy Bypass -Command &quot;irm {API_BASE}/downloads/windows/install.ps1?deviceId={selectedDevice.id} | iex&quot;
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(`powershell -ExecutionPolicy Bypass -Command "irm ${API_BASE}/downloads/windows/install.ps1?deviceId=${selectedDevice.id} | iex"`);
                            setCopiedScript(true);
                            setTimeout(() => setCopiedScript(false), 2500);
                          }}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
                          title="Copy 1-line command"
                        >
                          {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedDevice.agentInfo?.isOnline && (
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs flex items-center gap-2 text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Physical hardware agent is <strong>ONLINE</strong>. Lock command will be enforced immediately on the machine.</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Action Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCommandType('RESTRICT')}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                      commandType === 'RESTRICT'
                        ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock Device
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommandType('RESTORE')}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                      commandType === 'RESTORE'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                        : 'border-slate-800 text-slate-400'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Restore Access
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Reason for Command</label>
                <input
                  type="text"
                  value={commandReason}
                  onChange={e => setCommandReason(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCommandModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteCommand}
                  disabled={executingCommand}
                  className={`px-5 py-2 rounded-xl text-navy-950 text-sm font-bold disabled:opacity-50 flex items-center gap-2 ${
                    commandType === 'RESTRICT'
                      ? 'bg-rose-500 hover:bg-rose-400'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  {executingCommand ? 'Signing ECDSA P-256...' : `Sign & Send ${commandType}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Provisioning Modal (Universal for Android, Apple, Windows, Linux) */}
      {provisioningDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in overflow-hidden">
          <div className="bg-navy-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative">
            {/* Modal Header - Pinned at top */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 shrink-0 bg-navy-950/50">
              <div className="flex items-center gap-2 min-w-0">
                {provisioningDevice.currentOS === 'ANDROID' || provisioningDevice.currentOS === 'IOS' ? (
                  <Smartphone className="w-5 h-5 text-indigo-400 shrink-0" />
                ) : (
                  <Laptop className="w-5 h-5 text-cyan-400 shrink-0" />
                )}
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {provisioningDevice.currentOS === 'ANDROID' && 'Android Smartphone Onboarding & MDM'}
                  {provisioningDevice.currentOS === 'IOS' && 'Apple iOS / iPadOS Supervised MDM'}
                  {provisioningDevice.currentOS === 'WINDOWS' && 'Windows Agent Provisioning (TPM 2.0)'}
                  {provisioningDevice.currentOS === 'LINUX' && 'Linux Agent Provisioning (systemd)'}
                  {!['ANDROID', 'IOS', 'WINDOWS', 'LINUX'].includes(provisioningDevice.currentOS) && 'Device Enrollment Setup'}
                </h3>
              </div>
              <button
                onClick={() => setProvisioningDevice(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/60 transition-colors shrink-0 ml-2"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - Scrollable */}
            <div className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs flex-1 min-h-0">
              {/* Target Hardware Info */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Target Device:</div>
                  <div className="font-semibold text-white mt-0.5 truncate">
                    {provisioningDevice.manufacturer} {provisioningDevice.model}{' '}
                    <span className="text-slate-400 font-mono text-[11px] font-normal">
                      (S/N: {provisioningDevice.serialNumber})
                    </span>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  provisioningDevice.status === 'ACTIVE'
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                }`}>
                  {provisioningDevice.status}
                </span>
              </div>

              {/* ----------------- ANDROID ONBOARDING ----------------- */}
              {provisioningDevice.currentOS === 'ANDROID' && (
                <div className="space-y-3">
                  {/* Mode Tab Switcher */}
                  <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setAndroidTab('camera')}
                      className={`flex-1 py-1.5 px-2 rounded-lg font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 ${
                        androidTab === 'camera'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shadow-xs'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Quick Camera Scan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAndroidTab('enterprise')}
                      className={`flex-1 py-1.5 px-2 rounded-lg font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 ${
                        androidTab === 'enterprise'
                          ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 shadow-xs'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Android Enterprise (6-Tap)</span>
                    </button>
                  </div>

                  {androidTab === 'camera' ? (
                    <div className="space-y-3">
                      <div className="text-slate-300 leading-relaxed text-[11.5px]">
                        Scan this QR code with <strong>any standard phone camera</strong> (Samsung Camera, Google Lens, or Barcode scanner) to open the mobile onboarding portal:
                      </div>

                      {/* Scannable Web URL QR Code Container */}
                      <div className="flex flex-col items-center justify-center p-3.5 bg-slate-950 rounded-2xl border border-slate-800">
                        <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                          {loadingProfile ? (
                            <div className="flex flex-col items-center justify-center p-6 text-slate-800">
                              <RefreshCw className="w-7 h-7 animate-spin text-emerald-600 mb-2" />
                              <span className="text-xs font-semibold text-slate-600">Generating QR...</span>
                            </div>
                          ) : (
                            <img
                              src={provisioningProfile?.cameraQrDataUrl || `${API_BASE}/api/v1/mdm/android/camera-qr/${provisioningDevice.id}`}
                              alt={`Camera Scannable Onboarding QR for ${provisioningDevice.model}`}
                              className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-emerald-400 font-medium mt-2 flex items-center gap-1.5 text-center">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Works with standard Android phone camera</span>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-200">Mobile Onboarding Link:</span>
                          <a
                            href={provisioningProfile?.cameraEnrollUrl || `${API_BASE}/api/v1/mdm/android/enroll-view/${provisioningDevice.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium text-[11px]"
                          >
                            <span>Open on this PC</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="p-1.5 bg-slate-900 rounded border border-slate-800 font-mono text-[10px] text-slate-400 truncate select-all">
                          {provisioningProfile?.cameraEnrollUrl || `${API_BASE}/api/v1/mdm/android/enroll-view/${provisioningDevice.id}`}
                        </div>
                      </div>

                      {/* 1-Click Instant Activation for Technicians */}
                      <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-emerald-300 text-xs">Direct Cloud Enrollment</div>
                            <div className="text-[11px] text-slate-400">Activate protection immediately without scanning.</div>
                          </div>
                          <button
                            type="button"
                            onClick={handleInstantActivate}
                            disabled={activatingProtection || directActivated}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-navy-950 font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-60"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>{activatingProtection ? 'Activating...' : directActivated ? '✓ Enrolled' : '1-Click Activate'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-slate-300 leading-relaxed text-[11.5px]">
                        For <strong>unboxed or factory-reset</strong> smartphones as Fully Managed Device Owner:
                      </div>

                      {/* Scannable Android Enterprise DPC JSON QR Code */}
                      <div className="flex flex-col items-center justify-center p-3.5 bg-slate-950 rounded-2xl border border-slate-800">
                        <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                          {loadingProfile ? (
                            <div className="flex flex-col items-center justify-center p-6 text-slate-800">
                              <RefreshCw className="w-7 h-7 animate-spin text-indigo-600 mb-2" />
                              <span className="text-xs font-semibold text-slate-600">Generating DPC QR...</span>
                            </div>
                          ) : (
                            <img
                              src={provisioningProfile?.qrDataUrl || `${API_BASE}/api/v1/mdm/android/provisioning-qr/${provisioningDevice.id}`}
                              alt={`HatLock Device Owner QR Code for ${provisioningDevice.model}`}
                              className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-medium mt-2 flex items-center gap-1.5 text-center">
                          <ShieldCheck className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span>Google Setup Wizard QR Reader (RFC Compliant)</span>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800/80 space-y-1 text-slate-300">
                        <div className="font-semibold text-slate-200 text-xs">Setup Wizard Steps:</div>
                        <ol className="list-decimal pl-4 space-y-0.5 text-slate-400 text-[11px] leading-relaxed">
                          <li>Power on the factory-reset or unboxed Samsung/Android device.</li>
                          <li>On the initial <strong>&quot;Welcome&quot;</strong> screen, tap any blank area <strong>6 times</strong>.</li>
                          <li>Connect to Wi-Fi when prompted.</li>
                          <li>Scan the <strong>Device Owner QR</strong> code above.</li>
                          <li>The HatLock Enterprise Agent installs automatically with kiosk locks.</li>
                        </ol>
                      </div>
                    </div>
                  )}

                  {/* Offline Unlock Voucher Generator (Watu / PayGo Feature) */}
                  <div className="p-3 bg-cyan-500/10 border border-cyan-500/25 rounded-xl space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-cyan-300 text-xs">
                      <Key className="w-3.5 h-3.5" />
                      <span>Offline 12-Digit Unlock Voucher</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Generate a single-use cryptographic code for a borrower whose phone has no internet connection.
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={offlineDuration}
                        onChange={e => setOfflineDuration(e.target.value as any)}
                        className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                      >
                        <option value="24H">24 Hours</option>
                        <option value="3D">3 Days</option>
                        <option value="7D">7 Days</option>
                        <option value="30D">30 Days</option>
                        <option value="PERMANENT">Permanent Release</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleGenerateOfflineCode(provisioningDevice.id)}
                        disabled={generatingOfflineCode}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-navy-950 font-bold text-xs transition-colors disabled:opacity-60"
                      >
                        {generatingOfflineCode ? 'Generating...' : 'Generate Code'}
                      </button>
                    </div>
                    {offlineVoucher && (
                      <div className="flex items-center justify-between gap-2 bg-slate-950 border border-cyan-500/40 rounded-lg px-3 py-2">
                        <div>
                          <div className="font-mono text-sm font-bold tracking-widest text-cyan-300 select-all">
                            {offlineVoucher.code}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Voucher #{offlineVoucher.counter} &bull; {offlineVoucher.duration} &bull; Single-use
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(offlineVoucher.code);
                            setCopiedOfflineCode(true);
                            setTimeout(() => setCopiedOfflineCode(false), 2500);
                          }}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                          title="Copy unlock code"
                        >
                          {copiedOfflineCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Release Device Ownership (Clear Device Owner) */}
                  <div className="p-3 bg-rose-500/5 border border-rose-500/20 rounded-xl flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-rose-300 text-xs">Release Ownership</div>
                      <div className="text-[10.5px] text-slate-400">Marks device CUSTOMER_OWNED and clears Device Owner on next sync.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReleaseAndroidOwnership(provisioningDevice)}
                      disabled={releasingAndroid}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-semibold text-xs whitespace-nowrap disabled:opacity-60"
                    >
                      {releasingAndroid ? 'Releasing...' : 'Release Device'}
                    </button>
                  </div>
                </div>
              )}

              {/* ----------------- APPLE IOS / MACOS ONBOARDING ----------------- */}
              {(provisioningDevice.currentOS === 'IOS' || provisioningDevice.currentOS === 'MACOS') && (
                <div className="space-y-3.5">
                  <div className="text-slate-300 leading-relaxed text-[11.5px]">
                    Scan this QR code with <strong>iPhone / iPad Camera</strong> to install the Apple Supervised MDM configuration profile in Safari:
                  </div>

                  <div className="flex flex-col items-center justify-center p-3.5 bg-slate-950 rounded-2xl border border-slate-800">
                    <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                      <img
                        src={`${API_BASE}/api/v1/mdm/apple/enroll-qr/${provisioningDevice.id}`}
                        alt={`Apple MDM QR Code for ${provisioningDevice.model}`}
                        className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                      />
                    </div>
                    <div className="text-[11px] text-slate-400 font-medium mt-2 flex items-center gap-1.5 text-center">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>Open in iOS Safari to download profile</span>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800/80 space-y-1 text-slate-300">
                    <div className="font-semibold text-slate-200 text-xs">iOS Enrollment Instructions:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-slate-400 text-[11px] leading-relaxed">
                      <li>Point iPhone camera at QR code and tap <strong>&quot;Open in Safari&quot;</strong>.</li>
                      <li>Tap <strong>&quot;Allow&quot;</strong> to download the HatLock configuration profile.</li>
                      <li>Open iOS <strong>Settings &rarr; Profile Downloaded &rarr; Install</strong>.</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* ----------------- WINDOWS ONBOARDING ----------------- */}
              {provisioningDevice.currentOS === 'WINDOWS' && (
                <div className="space-y-3.5">
                  <div className="text-slate-300 leading-relaxed text-[11.5px]">
                    Install the HatLock Windows Service with hardware TPM 2.0 and BitLocker lock binding:
                  </div>

                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-slate-400">
                      <div className="flex items-center gap-1.5 font-medium text-[11px]">
                        <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                        <span>PowerShell (Run as Administrator)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const cmd = `powershell -ExecutionPolicy Bypass -Command "irm ${API_BASE}/downloads/windows/install.ps1?deviceId=${provisioningDevice.id} | iex"`;
                          navigator.clipboard.writeText(cmd);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 3000);
                        }}
                        className="text-cyan-400 hover:text-cyan-300 font-medium text-[11px] flex items-center gap-1"
                      >
                        {copiedScript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedScript ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-2.5 bg-slate-900 rounded-lg text-emerald-400 font-mono text-[11px] overflow-x-auto select-all leading-tight">
powershell -ExecutionPolicy Bypass -Command &quot;irm {API_BASE}/downloads/windows/install.ps1?deviceId={provisioningDevice.id} | iex&quot;
                    </pre>
                  </div>

                  <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800/80 space-y-1 text-slate-300">
                    <div className="font-semibold text-slate-200 text-xs">Windows Instructions:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-slate-400 text-[11px] leading-relaxed">
                      <li>Right-click Start menu and select <strong>Terminal (Admin)</strong> or <strong>PowerShell (Admin)</strong>.</li>
                      <li>Paste the one-line command above and press Enter.</li>
                      <li>The service will bind TPM keys, Secure Boot state, and connect to the dashboard.</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* ----------------- LINUX ONBOARDING ----------------- */}
              {provisioningDevice.currentOS === 'LINUX' && (
                <div className="space-y-3.5">
                  <div className="text-slate-300 leading-relaxed text-[11.5px]">
                    Install the HatLock Linux Agent daemon with systemd and LUKS encryption lock support:
                  </div>

                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-slate-400">
                      <div className="flex items-center gap-1.5 font-medium text-[11px]">
                        <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Bash Terminal (Root / sudo)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const cmd = `curl -fsSL ${API_BASE}/downloads/linux/install.sh | sudo bash -s -- "${provisioningDevice.id}" "${API_BASE}"`;
                          navigator.clipboard.writeText(cmd);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 3000);
                        }}
                        className="text-cyan-400 hover:text-cyan-300 font-medium text-[11px] flex items-center gap-1"
                      >
                        {copiedScript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedScript ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-2.5 bg-slate-900 rounded-lg text-emerald-400 font-mono text-[11px] overflow-x-auto select-all leading-tight">
curl -fsSL {API_BASE}/downloads/linux/install.sh | sudo bash -s -- &quot;{provisioningDevice.id}&quot; &quot;{API_BASE}&quot;
                    </pre>
                  </div>

                  <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800/80 space-y-1 text-slate-300">
                    <div className="font-semibold text-slate-200 text-xs">Linux Instructions:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-slate-400 text-[11px] leading-relaxed">
                      <li>Open a bash shell on the target Linux machine.</li>
                      <li>Paste the curl command and run with sudo privileges.</li>
                      <li>The <code>hatlock-agent.service</code> will be registered and started under systemd.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Action Buttons - Pinned at bottom, always visible */}
            <div className="px-5 py-3 border-t border-slate-800 bg-navy-950/90 shrink-0 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap flex-1 min-w-0">
                {provisioningDevice.currentOS === 'ANDROID' && (
                  <>
                    <a
                      href={androidTab === 'camera'
                        ? (provisioningProfile?.cameraEnrollUrl || `${API_BASE}/api/v1/mdm/android/enroll-view/${provisioningDevice.id}`)
                        : `${API_BASE}/api/v1/mdm/android/provisioning-qr/${provisioningDevice.id}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-slate-700 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{androidTab === 'camera' ? 'Open Portal' : 'Download QR'}</span>
                    </a>

                    <a
                      href={`${API_BASE}/downloads/android/HatLockEnterpriseAgent.apk`}
                      download="HatLockEnterpriseAgent.apk"
                      className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-slate-700 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Download APK</span>
                    </a>
                  </>
                )}

                {(provisioningDevice.currentOS === 'IOS' || provisioningDevice.currentOS === 'MACOS') && (
                  <a
                    href={`${API_BASE}/api/v1/mdm/apple/enroll.mobileconfig?deviceId=${provisioningDevice.id}`}
                    download
                    className="py-2 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold flex items-center justify-center gap-1.5 text-xs transition-colors shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .mobileconfig</span>
                  </a>
                )}

                {provisioningDevice.currentOS === 'WINDOWS' && (
                  <a
                    href={`${API_BASE}/downloads/windows/install.ps1`}
                    download="install-agent.ps1"
                    className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-slate-700 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Download install-agent.ps1</span>
                  </a>
                )}

                {provisioningDevice.currentOS === 'LINUX' && (
                  <a
                    href={`${API_BASE}/downloads/linux/install.sh`}
                    download="install.sh"
                    className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-slate-700 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Download install.sh</span>
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={() => setProvisioningDevice(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
