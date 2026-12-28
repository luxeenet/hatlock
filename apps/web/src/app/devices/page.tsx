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
} from '../../components/SolarIcons';
import {
  apiDevices,
  Device,
  apiMdm,
  apiLaptopSecurity,
  LaptopSecurityScorecard,
  AndroidProvisioningProfile,
  API_BASE
} from '../../lib/api';
import {
  OTHER_BRAND_VALUE,
  POPULAR_FILTER_BRANDS,
  getBrandsForSelection,
  getModelsForBrand
} from '../../lib/device-catalog';
import { usePermissions } from '../../lib/permissions';

export default function DevicesPage() {
  const { hasPermission } = usePermissions();
  const canCreateDevice = hasPermission('devices:create');
  const canUpdateDevice = hasPermission('devices:update');
  const canDeleteDevice = hasPermission('devices:delete');
  const canLockDevice = hasPermission('devices:lock');
  const canUnlockDevice = hasPermission('devices:unlock');
  const canOfflineCode = hasPermission('devices:offline_code');
  const canReleaseDevice = hasPermission('devices:release');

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
  const [customManufacturer, setCustomManufacturer] = useState('');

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

  // Windows Laptop 4-Layer Security Vault State
  const [laptopScorecard, setLaptopScorecard] = useState<LaptopSecurityScorecard | null>(null);
  const [loadingLaptopScorecard, setLoadingLaptopScorecard] = useState(false);
  const [enableBitLockerFlag, setEnableBitLockerFlag] = useState(true);
  const [createStandardUserFlag, setCreateStandardUserFlag] = useState(true);
  const [biosPasswordInput, setBiosPasswordInput] = useState('');
  const [biosUsbBlockedInput, setBiosUsbBlockedInput] = useState(false);
  const [biosNotesInput, setBiosNotesInput] = useState('');
  const [savingBiosVault, setSavingBiosVault] = useState(false);
  const [revealedSecrets, setRevealedSecrets] = useState<{
    bitlockerRecoveryKey: string | null;
    biosSupervisorPassword: string | null;
    biosNotes: string;
    localAdminUsername?: string | null;
    localAdminPassword?: string | null;
  } | null>(null);
  const [revealingSecrets, setRevealingSecrets] = useState(false);
  const [releasingLaptop, setReleasingLaptop] = useState(false);

  const loadLaptopScorecard = async (deviceId: string) => {
    setLoadingLaptopScorecard(true);
    try {
      const sc = await apiLaptopSecurity.getScorecard(deviceId);
      setLaptopScorecard(sc);
      setBiosUsbBlockedInput(Boolean(sc.biosUsbBootBlocked));
      setBiosNotesInput(sc.biosNotes || '');
    } catch {
      setLaptopScorecard(null);
    } finally {
      setLoadingLaptopScorecard(false);
    }
  };

  const handleSaveBiosVault = async () => {
    if (!provisioningDevice) return;
    setSavingBiosVault(true);
    setError(null);
    try {
      await apiLaptopSecurity.saveBiosVault(provisioningDevice.id, {
        ...(biosPasswordInput.trim() ? { supervisorPassword: biosPasswordInput.trim() } : {}),
        biosUsbBootBlocked: biosUsbBlockedInput,
        notes: biosNotesInput.trim()
      });
      setBiosPasswordInput('');
      setActionSuccess('Saved encrypted BIOS Supervisor Password & USB boot lock status.');
      await loadLaptopScorecard(provisioningDevice.id);
    } catch (err: any) {
      setError(err.message || 'Failed to save BIOS vault entry.');
    } finally {
      setSavingBiosVault(false);
    }
  };

  const handleRevealSecrets = async () => {
    if (!provisioningDevice) return;
    setRevealingSecrets(true);
    setError(null);
    try {
      const sec = await apiLaptopSecurity.revealSecrets(provisioningDevice.id);
      setRevealedSecrets(sec);
    } catch (err: any) {
      setError(err.message || 'Unable to reveal recovery secrets.');
    } finally {
      setRevealingSecrets(false);
    }
  };

  const handleExportAutopilotCsv = async () => {
    if (!provisioningDevice) return;
    setError(null);
    try {
      const blob = await apiLaptopSecurity.downloadAutopilotCsv(provisioningDevice.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ido-Autopilot-${provisioningDevice.serialNumber}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      setActionSuccess(`Exported Windows Autopilot CSV for ${provisioningDevice.serialNumber}.`);
    } catch (err: any) {
      setError(err.message || 'Autopilot hash not available yet.');
    }
  };

  const handleReleaseLaptopOwnership = async (device: Device) => {
    const confirmed = window.confirm(
      `Release ownership for ${device.manufacturer} ${device.model}? On its next sync (or Permanent offline voucher), WinRE recovery will be re-enabled and the agent will uninstall cleanly.`
    );
    if (!confirmed) return;

    setReleasingLaptop(true);
    setError(null);
    try {
      await apiLaptopSecurity.releaseDevice(device.id);
      setActionSuccess(`Ownership released for ${device.manufacturer} ${device.model}.`);
      setProvisioningDevice(null);
      await loadDevices();
    } catch (err: any) {
      setError(err.message || 'Failed to release laptop ownership.');
    } finally {
      setReleasingLaptop(false);
    }
  };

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

  // Fetch Android QR profile or Windows 4-layer security scorecard on modal open
  useEffect(() => {
    setOfflineVoucher(null);
    setRevealedSecrets(null);
    setBiosPasswordInput('');
    if (!provisioningDevice) {
      setProvisioningProfile(null);
      setLaptopScorecard(null);
      return;
    }

    if (provisioningDevice.currentOS === 'WINDOWS') {
      setProvisioningProfile(null);
      loadLaptopScorecard(provisioningDevice.id);
      return;
    }

    setLaptopScorecard(null);
    if (provisioningDevice.currentOS !== 'ANDROID') {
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
      const resolvedManufacturer =
        deviceForm.manufacturer === OTHER_BRAND_VALUE
          ? customManufacturer.trim()
          : deviceForm.manufacturer.trim();

      if (!deviceForm.serialNumber.trim() || !resolvedManufacturer || !deviceForm.model.trim()) {
        throw new Error('Please fill in serial number/IMEI, manufacturer, and model.');
      }

      const res = await apiDevices.create({
        ...deviceForm,
        serialNumber: deviceForm.serialNumber.trim(),
        manufacturer: resolvedManufacturer,
        model: deviceForm.model.trim(),
        purchasePrice: Number(deviceForm.purchasePrice) || undefined
      });

      setActionSuccess(`Device ${res.device.manufacturer} ${res.device.model} (${res.device.serialNumber}) registered in inventory.`);
      setIsRegisterModalOpen(false);
      setCustomManufacturer('');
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
            ? 'ido Security Policy Enforced: Device restricted due to overdue payment. Please settle instalment to restore immediate access.'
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
          <h1 className="text-xl font-semibold text-[#101828] tracking-[-0.02em]">
            Devices
          </h1>
          <p className="text-[#667085] text-[13px] mt-0.5">
            Manage enrolled hardware, enrollment profiles, and remote lock controls.
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            onClick={loadDevices}
            title="Scan & Refresh Devices"
            className="btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Scan Devices
          </button>
          {canCreateDevice && (
            <button
              onClick={() => setIsRegisterModalOpen(true)}
              className="btn-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Device
            </button>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#027A48] text-sm flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="metis-card p-4 rounded-xl border border-[#EAECF0] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#667085] absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search serial, IMEI, model, brand, or borrower..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-[#D0D5DD] rounded-lg text-sm text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:ring-1 focus:ring-emerald-500/20 focus:border-[#059669] transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto text-xs pb-1 sm:pb-0">
            {['ALL', 'AVAILABLE', 'ACTIVE', 'RESTRICTED', 'GRACE_PERIOD', 'CUSTOMER_OWNED'].map(f => (
              <button
                key={f}
                onClick={() => setSelectedFilter(f)}
                className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
                  selectedFilter === f
                    ? 'bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF] font-semibold'
                    : 'text-[#667085] hover:text-[#344054] hover:bg-[#F2F4F7]'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Secondary Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EAECF0] text-xs text-[#667085]">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#667085]" />
            <span>Brand:</span>
            <select
              value={selectedManufacturer}
              onChange={e => setSelectedManufacturer(e.target.value)}
              className="bg-[#F9FAFB] border border-[#D0D5DD] rounded-lg px-2.5 py-1 text-[#344054] focus:outline-none focus:border-[#059669]"
            >
              <option value="ALL">All Manufacturers</option>
              {Array.from(
                new Set([
                  ...POPULAR_FILTER_BRANDS,
                  ...devices.map(d => d.manufacturer).filter(Boolean)
                ])
              )
                .sort((a, b) => a.localeCompare(b))
                .map(brand => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span>Platform:</span>
            <select
              value={selectedPlatform}
              onChange={e => setSelectedPlatform(e.target.value)}
              className="bg-[#F9FAFB] border border-[#D0D5DD] rounded-lg px-2.5 py-1 text-[#344054] focus:outline-none focus:border-[#059669]"
            >
              <option value="ALL">All Platforms</option>
              <option value="Windows">Windows Service</option>
              <option value="Linux">Linux systemd</option>
              <option value="Android">Android Enterprise</option>
              <option value="Apple">Apple MDM</option>
            </select>
          </div>

          <div className="ml-auto text-[#667085]">
            Showing <span className="font-semibold text-[#101828]">{filteredDevices.length}</span> devices
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="metis-card rounded-xl border border-[#EAECF0] overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-[#667085]">
            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            Loading devices…
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="p-12 text-center text-[#667085]">
            <Laptop className="w-12 h-12 text-[#98A2B3] mx-auto mb-3" />
            <div className="text-base font-semibold text-[#101828]">No devices found matching filters</div>
            <p className="text-xs text-[#667085] mt-1">
              Click &quot;Register Device&quot; to onboard your first laptop, smartphone or tablet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F9FAFB] border-b border-[#EAECF0] text-[#667085] text-xs font-semibold uppercase tracking-wider">
                <tr>
                  <th className="p-4 pl-6">Hardware Profile</th>
                  <th className="p-4">OS & Security</th>
                  <th className="p-4">Protection Status</th>
                  <th className="p-4">Borrower / Contract</th>
                  <th className="p-4 text-right pr-6">Management Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAECF0] text-[#344054]">
                {paginatedDevices.map(device => {
                  const activeHP = device.financingAgreements?.[0];
                  const activeRental = device.rentalAgreements?.[0];
                  const activeCustomer = activeHP?.customer || activeRental?.customer;

                  return (
                    <tr key={device.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="p-4 pl-6">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-xl bg-[#F2F4F7] border border-[#EAECF0] text-[#344054] shrink-0">
                            {device.currentOS === 'ANDROID' || device.currentOS === 'IOS' ? (
                              <Smartphone className="w-5 h-5 text-[#175CD3]" />
                            ) : (
                              <Laptop className="w-5 h-5 text-[#175CD3]" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-[#101828] flex items-center gap-1.5">
                              <span>{device.manufacturer} {device.model}</span>
                              {device.platform && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#F2F4F7] text-[#667085] font-normal">
                                  {device.platform.split(' ')[0]}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-[#175CD3] flex items-center gap-1.5 mt-0.5">
                              <span>S/N: {device.serialNumber}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[#F2F4F7] border border-[#D0D5DD] text-[#344054]">
                              {device.currentOS || 'WINDOWS'}
                            </span>
                            {device.confidenceScore !== undefined && (
                              <span
                                className={`text-[11px] font-semibold flex items-center gap-1 ${
                                  device.confidenceScore >= 0.8 ? 'text-[#059669]' : 'text-[#B54708]'
                                }`}
                                title={`Hardware confidence: ${Math.round((device.confidenceScore || 1) * 100)}%`}
                              >
                                <Cpu className="w-3.5 h-3.5" />
                                {Math.round((device.confidenceScore || 1) * 100)}% Trust
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="text-[#667085]">
                              {device.currentOS === 'ANDROID' ? 'Device Owner Kiosk Ready' :
                               device.currentOS === 'IOS' ? 'Supervised Apple MDM' :
                               device.identity?.tpmPresent !== false ? 'TPM 2.0 & BitLocker' : 'Standard Agent'}
                            </span>
                            <span className="text-[#98A2B3]">•</span>
                            {device.agentInfo?.isOnline ? (
                              <span className="flex items-center gap-1 text-[#059669] font-medium" title={`Agent v${device.agentInfo.agentVersion || '2.4.0'} active`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Agent Online
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-[#667085]" title="Physical hardware agent not yet connected">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                Agent Offline
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="p-4">
                        {device.status === 'ACTIVE' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] flex items-center gap-1 w-fit">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Active (Unlocked)
                          </span>
                        )}
                        {device.status === 'RESTRICTED' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA] flex items-center gap-1 w-fit">
                            <Lock className="w-3.5 h-3.5" />
                            Restricted (Locked)
                          </span>
                        )}
                        {device.status === 'GRACE_PERIOD' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89] flex items-center gap-1 w-fit">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Grace Period
                          </span>
                        )}
                        {device.status === 'AVAILABLE' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F2F4F7] text-[#344054] border border-[#EAECF0] flex items-center gap-1 w-fit">
                            In Stock
                          </span>
                        )}
                        {device.status === 'CUSTOMER_OWNED' && (
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F4F3FF] text-[#6941C6] border border-[#D9D6FE] flex items-center gap-1 w-fit">
                            <CheckCheck className="w-3.5 h-3.5" />
                            Customer Owned
                          </span>
                        )}
                      </td>

                      <td className="p-4 text-xs">
                        {activeCustomer ? (
                          <div>
                            <div className="font-medium text-[#101828]">
                              {activeCustomer.firstName} {activeCustomer.lastName}
                            </div>
                            <div className="text-[11px] text-[#667085] font-mono mt-0.5">
                              {activeHP?.agreementNumber || activeRental?.agreementNumber}
                            </div>
                            {activeHP?.remainingBalanceTZS !== undefined && (
                              <div className="text-[11px] text-[#059669] font-mono font-medium">
                                Bal: TZS {activeHP.remainingBalanceTZS.toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#667085] italic">Unassigned</span>
                        )}
                      </td>

                      <td className="p-4 pr-6 text-right">
                        <div className="flex items-center justify-end gap-1.5 sm:gap-2">
                          {/* View details */}
                          <button
                            onClick={() => setDetailDevice(device)}
                            title="View Full Hardware Profile"
                            className="p-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] border border-[#D0D5DD] transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit device */}
                          {canUpdateDevice && (
                            <button
                              onClick={() => handleOpenEdit(device)}
                              title="Edit Device Information"
                              className="p-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] border border-[#D0D5DD] transition-colors"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Provisioning / Setup Guide for Any Device Type */}
                          <button
                            onClick={() => {
                              setProvisioningDevice(device);
                              setAndroidTab('camera');
                            }}
                            title="Provisioning & Enrollment Setup"
                            className="p-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#175CD3] border border-[#D0D5DD] transition-colors"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>

                          {device.status === 'RESTRICTED' ? (
                            canUnlockDevice && (
                              <button
                                onClick={() => {
                                  setSelectedDevice(device);
                                  setCommandType('RESTORE');
                                  setCommandModalOpen(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#ECFDF3] hover:bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                                Restore Access
                              </button>
                            )
                          ) : (
                            canLockDevice && (
                              <button
                                onClick={() => {
                                  setSelectedDevice(device);
                                  setCommandType('RESTRICT');
                                  setCommandModalOpen(true);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#FEF3F2] hover:bg-[#FEF3F2] text-[#B42318] border border-[#FECDCA] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                Lock Device
                              </button>
                            )
                          )}

                          {/* Retire / Delete */}
                          {canDeleteDevice && (
                            <button
                              onClick={() => setRetiringDevice(device)}
                              title="Retire Device"
                              className="p-1.5 rounded-lg text-[#667085] hover:text-[#B42318] hover:bg-[#FEF3F2] transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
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

        {/* Pagination Toolbar */}
        {!loading && filteredDevices.length > 0 && (
          <div className="p-4 border-t border-[#EAECF0] flex items-center justify-between text-xs text-[#667085] bg-[#F9FAFB]">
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
      </div>

      {/* Device Details Modal */}
      {detailDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-2xl p-5 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-[#EFF8FF] border border-[#B2DDFF] text-[#175CD3]">
                  <Laptop className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#101828]">
                    {detailDevice.manufacturer} {detailDevice.model}
                  </h2>
                  <p className="text-xs font-mono text-[#175CD3]">S/N: {detailDevice.serialNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setDetailDevice(null)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 bg-white rounded-lg border border-[#EAECF0]">
                  <span className="text-[#667085] font-medium">Status</span>
                  <div className="font-bold text-[#101828] mt-0.5">{detailDevice.status}</div>
                </div>
                <div className="p-3 bg-white rounded-lg border border-[#EAECF0]">
                  <span className="text-[#667085] font-medium">Platform</span>
                  <div className="font-bold text-[#101828] mt-0.5">{detailDevice.currentOS || 'WINDOWS'}</div>
                </div>
                <div className="p-3 bg-white rounded-lg border border-[#EAECF0]">
                  <span className="text-[#667085] font-medium">Acquisition Cost</span>
                  <div className="font-bold text-[#059669] font-mono mt-0.5">
                    TZS {detailDevice.purchasePrice?.toLocaleString() || 'N/A'}
                  </div>
                </div>
              </div>

              {/* Cryptographic & Security Info */}
              <div className="p-4 bg-white rounded-lg border border-[#EAECF0] space-y-2">
                <div className="font-bold text-[#101828] text-xs flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#059669]" />
                  Hardware Security Attestation
                </div>
                <div className="grid grid-cols-2 gap-2 text-[#344054]">
                  <div>TPM 2.0 State: <strong className="text-[#059669]">{detailDevice.identity?.tpmPresent !== false ? 'Present & Bound' : 'None'}</strong></div>
                  <div>Secure Boot: <strong className="text-[#175CD3]">{detailDevice.identity?.secureBoot ? 'Enabled' : 'Standard'}</strong></div>
                  {detailDevice.identity?.imei1 && (
                    <div>Primary IMEI: <strong className="text-[#175CD3] font-mono">{detailDevice.identity.imei1}</strong></div>
                  )}
                  {detailDevice.identity?.playIntegrityVerdict && (
                    <div>Play Integrity: <strong className="text-[#059669]">{detailDevice.identity.playIntegrityVerdict}</strong></div>
                  )}
                  {detailDevice.complianceStatus && (
                    <div>Compliance: <strong className="text-[#101828]">{detailDevice.complianceStatus}</strong></div>
                  )}
                </div>
              </div>

              {/* Borrower & Agreement */}
              <div className="p-4 bg-white rounded-lg border border-[#EAECF0] space-y-2">
                <div className="font-bold text-[#101828] text-xs flex items-center gap-2">
                  <User className="w-4 h-4 text-[#B54708]" />
                  Active Borrower & Agreement Assignment
                </div>
                {detailDevice.financingAgreements?.[0] ? (
                  <div className="text-[#344054] space-y-1">
                    <div>Customer: <strong>{detailDevice.financingAgreements[0].customer.firstName} {detailDevice.financingAgreements[0].customer.lastName}</strong></div>
                    <div>Hire Purchase Contract: <span className="font-mono text-[#175CD3]">{detailDevice.financingAgreements[0].agreementNumber}</span></div>
                    {detailDevice.financingAgreements[0].remainingBalanceTZS !== undefined && (
                      <div>Remaining Balance: <span className="font-mono text-[#059669]">TZS {detailDevice.financingAgreements[0].remainingBalanceTZS.toLocaleString()}</span></div>
                    )}
                  </div>
                ) : detailDevice.rentalAgreements?.[0] ? (
                  <div className="text-[#344054] space-y-1">
                    <div>Customer: <strong>{detailDevice.rentalAgreements[0].customer.firstName} {detailDevice.rentalAgreements[0].customer.lastName}</strong></div>
                    <div>Rental Agreement: <span className="font-mono text-[#6941C6]">{detailDevice.rentalAgreements[0].agreementNumber}</span></div>
                  </div>
                ) : (
                  <div className="text-[#667085] italic">No customer agreement assigned. Ready in warehouse inventory.</div>
                )}
              </div>

              {detailDevice.notes && (
                <div className="p-3 bg-white rounded-lg border border-[#EAECF0] text-[#344054]">
                  <span className="text-[#667085] block mb-1 font-medium">Administrative Notes:</span>
                  {detailDevice.notes}
                </div>
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-[#EAECF0] flex justify-end">
              <button
                onClick={() => setDetailDevice(null)}
                className="btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Device Modal */}
      {isEditModalOpen && editingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-xl w-full max-w-md p-5 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-[#175CD3]" />
                <h3 className="text-base font-bold text-[#101828]">Edit Hardware Profile</h3>
              </div>
              <button onClick={() => setIsEditModalOpen(false)} className="text-[#667085] hover:text-[#101828] p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block text-[#344054] font-medium mb-1">Model Name</label>
                <input
                  type="text"
                  required
                  value={editForm.model}
                  onChange={e => setEditForm({ ...editForm, model: e.target.value })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-[#344054] font-medium mb-1">Physical Condition</label>
                <select
                  value={editForm.condition}
                  onChange={e => setEditForm({ ...editForm, condition: e.target.value })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                >
                  <option value="EXCELLENT">Brand New / Factory Sealed</option>
                  <option value="GOOD">Refurbished - Grade A</option>
                  <option value="FAIR">Used - Functional</option>
                  <option value="POOR">Needs Maintenance</option>
                </select>
              </div>

              <div>
                <label className="block text-[#344054] font-medium mb-1">Acquisition Cost (TZS)</label>
                <input
                  type="number"
                  value={editForm.purchasePrice}
                  onChange={e => setEditForm({ ...editForm, purchasePrice: Number(e.target.value) })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-[#344054] font-medium mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={editForm.notes}
                  onChange={e => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="btn-primary"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-2xl w-full max-w-md p-6 shadow-modal relative">
            <div className="flex items-center gap-3 text-[#B42318] mb-3">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-[#101828]">Retire Hardware from Fleet</h3>
            </div>
            <p className="text-xs text-[#344054] leading-relaxed">
              Are you sure you want to retire <strong>{retiringDevice.manufacturer} {retiringDevice.model}</strong> (S/N: {retiringDevice.serialNumber})?
              This will decommission the device from active inventory tracking.
            </p>

            <div className="pt-4 mt-4 border-t border-[#EAECF0] flex justify-end gap-3 text-xs">
              <button
                type="button"
                onClick={() => setRetiringDevice(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                onClick={handleRetireDevice}
                disabled={submittingRetire}
                className="btn-danger"
              >
                {submittingRetire ? 'Retiring...' : 'Confirm Retire'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Register Device Modal */}
      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-2xl w-full max-w-lg p-6 shadow-modal relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Laptop className="w-5 h-5 text-[#059669]" />
                <h2 className="text-lg font-bold text-[#101828]">Register Universal Fleet Hardware</h2>
              </div>
              <button
                onClick={() => setIsRegisterModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterDevice} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">
                  Serial Number or Primary IMEI *
                </label>
                <input
                  type="text"
                  required
                  value={deviceForm.serialNumber}
                  onChange={e => setDeviceForm({ ...deviceForm, serialNumber: e.target.value })}
                  placeholder="e.g. 5CD2348ABC or 356892110293845"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] font-mono focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Device Category *</label>
                  <select
                    value={deviceForm.deviceType}
                    onChange={e => {
                      const t = e.target.value;
                      const nextOS =
                        t === 'SMARTPHONE' || t === 'TABLET'
                          ? deviceForm.operatingSystem === 'IOS' ? 'IOS' : 'ANDROID'
                          : deviceForm.operatingSystem === 'LINUX' ? 'LINUX' : 'WINDOWS';
                      const allowed = getBrandsForSelection(t, nextOS);
                      const nextBrand =
                        deviceForm.manufacturer === OTHER_BRAND_VALUE || allowed.includes(deviceForm.manufacturer)
                          ? deviceForm.manufacturer
                          : allowed[0];
                      setDeviceForm({
                        ...deviceForm,
                        deviceType: t,
                        operatingSystem: nextOS,
                        manufacturer: nextBrand,
                        model: nextBrand === deviceForm.manufacturer ? deviceForm.model : ''
                      });
                    }}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="LAPTOP">Laptop Computer</option>
                    <option value="DESKTOP">Desktop Computer</option>
                    <option value="SMARTPHONE">Android / iPhone Smartphone</option>
                    <option value="TABLET">Tablet Device</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Operating System *</label>
                  <select
                    value={deviceForm.operatingSystem}
                    onChange={e => {
                      const nextOS = e.target.value;
                      const nextType =
                        nextOS === 'ANDROID' || nextOS === 'IOS'
                          ? (deviceForm.deviceType === 'TABLET' ? 'TABLET' : 'SMARTPHONE')
                          : (deviceForm.deviceType === 'DESKTOP' ? 'DESKTOP' : 'LAPTOP');
                      const allowed = getBrandsForSelection(nextType, nextOS);
                      const nextBrand =
                        deviceForm.manufacturer === OTHER_BRAND_VALUE || allowed.includes(deviceForm.manufacturer)
                          ? deviceForm.manufacturer
                          : allowed[0];
                      setDeviceForm({
                        ...deviceForm,
                        deviceType: nextType,
                        operatingSystem: nextOS,
                        manufacturer: nextBrand,
                        model: nextBrand === deviceForm.manufacturer ? deviceForm.model : ''
                      });
                    }}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="WINDOWS">Windows (10 / 11)</option>
                    <option value="LINUX">Linux (Ubuntu / Fedora / Debian)</option>
                    <option value="ANDROID">Android Enterprise</option>
                    <option value="IOS">Apple iOS / iPadOS</option>
                  </select>
                </div>
              </div>

              {(() => {
                const brandOptions = getBrandsForSelection(deviceForm.deviceType, deviceForm.operatingSystem);
                const isCustom = deviceForm.manufacturer === OTHER_BRAND_VALUE;
                const activeBrand = isCustom ? customManufacturer.trim() : deviceForm.manufacturer;
                const modelSuggestions = getModelsForBrand(activeBrand);

                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#344054] mb-1">
                          Manufacturer * ({brandOptions.length}+ brands)
                        </label>
                        <select
                          value={deviceForm.manufacturer}
                          onChange={e => {
                            const val = e.target.value;
                            setDeviceForm({ ...deviceForm, manufacturer: val, model: '' });
                            if (val !== OTHER_BRAND_VALUE) setCustomManufacturer('');
                          }}
                          className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                        >
                          {brandOptions.map(brand => (
                            <option key={brand} value={brand}>
                              {brand}
                            </option>
                          ))}
                          <option value={OTHER_BRAND_VALUE}>Other / Custom Brand…</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#344054] mb-1">Model Name *</label>
                        <input
                          type="text"
                          required
                          list="device-model-suggestions"
                          value={deviceForm.model}
                          onChange={e => setDeviceForm({ ...deviceForm, model: e.target.value })}
                          placeholder={
                            modelSuggestions[0]
                              ? `e.g. ${modelSuggestions[0]}`
                              : 'e.g. Spark 30 Pro or Galaxy A16'
                          }
                          className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                        />
                        <datalist id="device-model-suggestions">
                          {modelSuggestions.map(m => (
                            <option key={m} value={m} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    {isCustom && (
                      <div>
                        <label className="block text-xs font-medium text-[#344054] mb-1">
                          Custom Manufacturer Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={customManufacturer}
                          onChange={e => setCustomManufacturer(e.target.value)}
                          placeholder="Enter any phone or laptop brand worldwide"
                          className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                        />
                      </div>
                    )}

                    {modelSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {modelSuggestions.slice(0, 8).map(model => (
                          <button
                            key={model}
                            type="button"
                            onClick={() => setDeviceForm({ ...deviceForm, model })}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                              deviceForm.model === model
                                ? 'bg-[#101828] text-white border-[#101828]'
                                : 'bg-[#F9FAFB] text-[#475467] border-[#EAECF0] hover:bg-[#F2F4F7]'
                            }`}
                          >
                            {model}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Acquisition Cost (TZS)</label>
                  <input
                    type="number"
                    value={deviceForm.purchasePrice}
                    onChange={e => setDeviceForm({ ...deviceForm, purchasePrice: Number(e.target.value) })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#344054] mb-1">Physical Condition</label>
                  <select
                    value={deviceForm.condition}
                    onChange={e => setDeviceForm({ ...deviceForm, condition: e.target.value })}
                    className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="EXCELLENT">Brand New / Factory Sealed</option>
                    <option value="GOOD">Refurbished - Grade A</option>
                    <option value="FAIR">Used - Functional</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Internal Notes</label>
                <input
                  type="text"
                  value={deviceForm.notes}
                  onChange={e => setDeviceForm({ ...deviceForm, notes: e.target.value })}
                  placeholder="Asset tag, branch allocation, financing tier"
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDevice}
                  className="btn-primary"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in">
          <div className="bg-white border border-[#EAECF0] rounded-2xl w-full max-w-md p-6 shadow-modal relative">
            <div className="flex items-center justify-between pb-4 border-b border-[#EAECF0]">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-[#175CD3]" />
                <h3 className="text-base font-semibold text-[#101828]">Device Access Control</h3>
              </div>
              <button
                onClick={() => setCommandModalOpen(false)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#667085]">Target Hardware:</span>
                  {selectedDevice.agentInfo?.isOnline ? (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#059669]">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Agent Connected
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#B54708]">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      Agent Offline
                    </span>
                  )}
                </div>
                <div className="font-semibold text-[#101828] mt-1">
                  {selectedDevice.manufacturer} {selectedDevice.model}
                </div>
                <div className="font-mono text-[#175CD3] text-[11px] mt-0.5">
                  S/N: {selectedDevice.serialNumber}
                </div>
              </div>

              {!selectedDevice.agentInfo?.isOnline && (
                <div className="p-3 bg-[#FFFAEB] border border-[#FEDF89] rounded-xl text-xs space-y-2">
                  <div className="flex items-center gap-1.5 text-[#B54708] font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Hardware Agent Not Yet Connected</span>
                  </div>

                  {selectedDevice.currentOS === 'ANDROID' ? (
                    <div className="space-y-2">
                      <p className="text-[#344054] text-[11px] leading-relaxed">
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
                          className="px-3 py-1.5 rounded-lg bg-[#EFF8FF] hover:bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Open Android Enrollment QR & Setup</span>
                        </button>
                      </div>
                    </div>
                  ) : selectedDevice.currentOS === 'IOS' || selectedDevice.currentOS === 'MACOS' ? (
                    <div className="space-y-2">
                      <p className="text-[#344054] text-[11px] leading-relaxed">
                        The command will be queued cryptographically. To enroll this Apple device with Supervised MDM:
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCommandModalOpen(false);
                          setProvisioningDevice(selectedDevice);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#EFF8FF] hover:bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Open Apple Enrollment Setup</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[#344054] text-[11px] leading-relaxed">
                        The {commandType === 'RESTRICT' ? 'lock' : 'restore'} command will be queued cryptographically. To enforce this directly on the physical {selectedDevice.manufacturer} machine, run this 1-line command in PowerShell (Run as Administrator):
                      </p>
                      <div className="flex items-center gap-2 bg-[#F9FAFB] p-2 rounded-lg border border-[#EAECF0]">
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
                          className="p-1 rounded bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] shrink-0"
                          title="Copy 1-line command"
                        >
                          {copiedScript ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedDevice.agentInfo?.isOnline && (
                <div className="p-2.5 bg-[#ECFDF3] border border-[#ABEFC6] rounded-xl text-xs flex items-center gap-2 text-[#027A48]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Physical hardware agent is <strong>ONLINE</strong>. Lock command will be enforced immediately on the machine.</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Action Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCommandType('RESTRICT')}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                      commandType === 'RESTRICT'
                        ? 'bg-[#FEF3F2] border-rose-500 text-[#B42318]'
                        : 'border-[#EAECF0] text-[#667085]'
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
                        ? 'bg-[#ECFDF3] border-emerald-500 text-[#027A48]'
                        : 'border-[#EAECF0] text-[#667085]'
                    }`}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Restore Access
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#344054] mb-1">Reason for Command</label>
                <input
                  type="text"
                  value={commandReason}
                  onChange={e => setCommandReason(e.target.value)}
                  className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl px-3 py-2 text-sm text-[#101828] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="pt-3 border-t border-[#EAECF0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCommandModalOpen(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteCommand}
                  disabled={executingCommand}
                  className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${
                    commandType === 'RESTRICT'
                      ? 'bg-[#D92D20] hover:bg-[#B42318] text-white'
                      : 'bg-[#101828] hover:bg-[#1D2939] text-white'
                  }`}
                >
                  {executingCommand ? 'Sending command...' : commandType === 'RESTRICT' ? 'Lock Device' : 'Restore Access'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Provisioning Modal (Universal for Android, Apple, Windows, Linux) */}
      {provisioningDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#101828]/40 backdrop-blur-[2px] animate-fade-in overflow-hidden">
          <div className="bg-white border border-[#EAECF0] rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-modal overflow-hidden relative">
            {/* Modal Header - Pinned at top */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EAECF0] shrink-0 bg-[#F9FAFB]">
              <div className="flex items-center gap-2 min-w-0">
                {provisioningDevice.currentOS === 'ANDROID' || provisioningDevice.currentOS === 'IOS' ? (
                  <Smartphone className="w-5 h-5 text-[#175CD3] shrink-0" />
                ) : (
                  <Laptop className="w-5 h-5 text-[#175CD3] shrink-0" />
                )}
                <h3 className="text-sm sm:text-base font-bold text-[#101828] truncate">
                  {provisioningDevice.currentOS === 'ANDROID' && 'Android Smartphone Onboarding & MDM'}
                  {provisioningDevice.currentOS === 'IOS' && 'Apple iOS / iPadOS Supervised MDM'}
                  {provisioningDevice.currentOS === 'WINDOWS' && 'Windows Agent Provisioning (TPM 2.0)'}
                  {provisioningDevice.currentOS === 'LINUX' && 'Linux Agent Provisioning (systemd)'}
                  {!['ANDROID', 'IOS', 'WINDOWS', 'LINUX'].includes(provisioningDevice.currentOS) && 'Device Enrollment Setup'}
                </h3>
              </div>
              <button
                onClick={() => setProvisioningDevice(null)}
                className="text-[#667085] hover:text-[#101828] p-1 rounded-lg hover:bg-[#F2F4F7] transition-colors shrink-0 ml-2"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - Scrollable */}
            <div className="overflow-y-auto px-5 py-4 space-y-3.5 text-xs flex-1 min-h-0">
              {/* Target Hardware Info */}
              <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#667085]">Target Device:</div>
                  <div className="font-semibold text-[#101828] mt-0.5 truncate">
                    {provisioningDevice.manufacturer} {provisioningDevice.model}{' '}
                    <span className="text-[#667085] font-mono text-[11px] font-normal">
                      (S/N: {provisioningDevice.serialNumber})
                    </span>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  provisioningDevice.status === 'ACTIVE'
                    ? 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6]'
                    : 'bg-[#FFFAEB] text-[#B54708] border border-[#FEDF89]'
                }`}>
                  {provisioningDevice.status}
                </span>
              </div>

              {/* ----------------- ANDROID ONBOARDING ----------------- */}
              {provisioningDevice.currentOS === 'ANDROID' && (
                <div className="space-y-3">
                  {/* Mode Tab Switcher */}
                  <div className="flex rounded-xl bg-[#F9FAFB] p-1 border border-[#EAECF0]">
                    <button
                      type="button"
                      onClick={() => setAndroidTab('camera')}
                      className={`flex-1 py-1.5 px-2 rounded-lg font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 ${
                        androidTab === 'camera'
                          ? 'bg-[#ECFDF3] text-[#059669] border border-[#ABEFC6] shadow-xs'
                          : 'text-[#667085] hover:text-[#344054]'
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
                          ? 'bg-[#EFF8FF] text-[#175CD3] border border-[#B2DDFF] shadow-xs'
                          : 'text-[#667085] hover:text-[#344054]'
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Android Enterprise (6-Tap)</span>
                    </button>
                  </div>

                  {androidTab === 'camera' ? (
                    <div className="space-y-3">
                      <div className="text-[#344054] leading-relaxed text-[11.5px]">
                        Scan this QR code with <strong>any standard phone camera</strong> (Samsung Camera, Google Lens, or Barcode scanner) to open the mobile onboarding portal:
                      </div>

                      {/* Scannable Web URL QR Code Container */}
                      <div className="flex flex-col items-center justify-center p-3.5 bg-[#F9FAFB] rounded-2xl border border-[#EAECF0]">
                        <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                          {loadingProfile ? (
                            <div className="flex flex-col items-center justify-center p-6 text-slate-800">
                              <RefreshCw className="w-7 h-7 animate-spin text-emerald-600 mb-2" />
                              <span className="text-xs font-semibold text-[#98A2B3]">Generating QR...</span>
                            </div>
                          ) : (
                            <img
                              src={provisioningProfile?.cameraQrDataUrl || `${API_BASE}/api/v1/mdm/android/camera-qr/${provisioningDevice.id}`}
                              alt={`Camera Scannable Onboarding QR for ${provisioningDevice.model}`}
                              className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-[#059669] font-medium mt-2 flex items-center gap-1.5 text-center">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Works with standard Android phone camera</span>
                        </div>
                      </div>

                      <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#344054]">Mobile Onboarding Link:</span>
                          <a
                            href={provisioningProfile?.cameraEnrollUrl || `${API_BASE}/api/v1/mdm/android/enroll-view/${provisioningDevice.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#175CD3] hover:text-[#175CD3] flex items-center gap-1 font-medium text-[11px]"
                          >
                            <span>Open on this PC</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="p-1.5 bg-[#F9FAFB] rounded border border-[#EAECF0] font-mono text-[10px] text-[#667085] truncate select-all">
                          {provisioningProfile?.cameraEnrollUrl || `${API_BASE}/api/v1/mdm/android/enroll-view/${provisioningDevice.id}`}
                        </div>
                      </div>

                      {/* 1-Click Instant Activation for Technicians */}
                      <div className="p-3 bg-[#ECFDF3] border border-[#ABEFC6] rounded-xl space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-[#027A48] text-xs">Direct Cloud Enrollment</div>
                            <div className="text-[11px] text-[#667085]">Activate protection immediately without scanning.</div>
                          </div>
                          <button
                            type="button"
                            onClick={handleInstantActivate}
                            disabled={activatingProtection || directActivated}
                            className="btn-primary"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>{activatingProtection ? 'Activating...' : directActivated ? 'Enrolled' : '1-Click Activate'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-[#344054] leading-relaxed text-[11.5px]">
                        For <strong>unboxed or factory-reset</strong> smartphones as Fully Managed Device Owner:
                      </div>

                      {/* Scannable Android Enterprise DPC JSON QR Code */}
                      <div className="flex flex-col items-center justify-center p-3.5 bg-[#F9FAFB] rounded-2xl border border-[#EAECF0]">
                        <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                          {loadingProfile ? (
                            <div className="flex flex-col items-center justify-center p-6 text-slate-800">
                              <RefreshCw className="w-7 h-7 animate-spin text-indigo-600 mb-2" />
                              <span className="text-xs font-semibold text-[#98A2B3]">Generating DPC QR...</span>
                            </div>
                          ) : (
                            <img
                              src={provisioningProfile?.qrDataUrl || `${API_BASE}/api/v1/mdm/android/provisioning-qr/${provisioningDevice.id}`}
                              alt={`ido Device Owner QR Code for ${provisioningDevice.model}`}
                              className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-[#667085] font-medium mt-2 flex items-center gap-1.5 text-center">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#175CD3] shrink-0" />
                          <span>Google Setup Wizard QR Reader (RFC Compliant)</span>
                        </div>
                      </div>

                      <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-1 text-[#344054]">
                        <div className="font-semibold text-[#344054] text-xs">Setup Wizard Steps:</div>
                        <ol className="list-decimal pl-4 space-y-0.5 text-[#667085] text-[11px] leading-relaxed">
                          <li>Power on the factory-reset or unboxed Samsung/Android device.</li>
                          <li>On the initial <strong>&quot;Welcome&quot;</strong> screen, tap any blank area <strong>6 times</strong>.</li>
                          <li>Connect to Wi-Fi when prompted.</li>
                          <li>Scan the <strong>Device Owner QR</strong> code above.</li>
                          <li>The ido Enterprise Agent installs automatically with kiosk locks.</li>
                        </ol>
                      </div>
                    </div>
                  )}

                  {/* Offline Unlock Voucher Generator (Watu / PayGo Feature) */}
                  {canOfflineCode && (
                  <div className="p-3 bg-[#EFF8FF] border border-[#B2DDFF] rounded-xl space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#175CD3] text-xs">
                      <Key className="w-3.5 h-3.5" />
                      <span>Offline 12-Digit Unlock Voucher</span>
                    </div>
                    <p className="text-[11px] text-[#667085] leading-relaxed">
                      Generate a single-use cryptographic code for a borrower whose phone has no internet connection.
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        value={offlineDuration}
                        onChange={e => setOfflineDuration(e.target.value as any)}
                        className="flex-1 bg-[#F9FAFB] border border-[#D0D5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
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
                        className="btn-primary"
                      >
                        {generatingOfflineCode ? 'Generating...' : 'Generate Code'}
                      </button>
                    </div>
                    {offlineVoucher && (
                      <div className="flex items-center justify-between gap-2 bg-[#F9FAFB] border border-[#B2DDFF] rounded-lg px-3 py-2">
                        <div>
                          <div className="font-mono text-sm font-bold tracking-widest text-[#175CD3] select-all">
                            {offlineVoucher.code}
                          </div>
                          <div className="text-[10px] text-[#667085]">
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
                          className="p-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054]"
                          title="Copy unlock code"
                        >
                          {copiedOfflineCode ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                  </div>
                  )}

                  {/* Release Device Ownership (Clear Device Owner) */}
                  {canReleaseDevice && (
                  <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] rounded-xl flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#B42318] text-xs">Release Ownership</div>
                      <div className="text-[10.5px] text-[#667085]">Marks device CUSTOMER_OWNED and clears Device Owner on next sync.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReleaseAndroidOwnership(provisioningDevice)}
                      disabled={releasingAndroid}
                      className="px-2.5 py-1.5 rounded-lg bg-[#FEF3F2] hover:bg-[#FEF3F2] border border-[#FDA29B] text-[#B42318] font-semibold text-xs whitespace-nowrap disabled:opacity-60"
                    >
                      {releasingAndroid ? 'Releasing...' : 'Release Device'}
                    </button>
                  </div>
                  )}
                </div>
              )}

              {/* ----------------- APPLE IOS / MACOS ONBOARDING ----------------- */}
              {(provisioningDevice.currentOS === 'IOS' || provisioningDevice.currentOS === 'MACOS') && (
                <div className="space-y-3.5">
                  <div className="text-[#344054] leading-relaxed text-[11.5px]">
                    Scan this QR code with <strong>iPhone / iPad Camera</strong> to install the Apple Supervised MDM configuration profile in Safari:
                  </div>

                  <div className="flex flex-col items-center justify-center p-3.5 bg-[#F9FAFB] rounded-2xl border border-[#EAECF0]">
                    <div className="p-2.5 bg-white rounded-xl shadow-md border border-slate-200 flex items-center justify-center">
                      <img
                        src={`${API_BASE}/api/v1/mdm/apple/enroll-qr/${provisioningDevice.id}`}
                        alt={`Apple MDM QR Code for ${provisioningDevice.model}`}
                        className="w-36 h-36 sm:w-44 sm:h-44 object-contain"
                      />
                    </div>
                    <div className="text-[11px] text-[#667085] font-medium mt-2 flex items-center gap-1.5 text-center">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#175CD3] shrink-0" />
                      <span>Open in iOS Safari to download profile</span>
                    </div>
                  </div>

                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-1 text-[#344054]">
                    <div className="font-semibold text-[#344054] text-xs">iOS Enrollment Instructions:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-[#667085] text-[11px] leading-relaxed">
                      <li>Point iPhone camera at QR code and tap <strong>&quot;Open in Safari&quot;</strong>.</li>
                      <li>Tap <strong>&quot;Allow&quot;</strong> to download the ido configuration profile.</li>
                      <li>Open iOS <strong>Settings &rarr; Profile Downloaded &rarr; Install</strong>.</li>
                    </ol>
                  </div>
                </div>
              )}

              {/* ----------------- WINDOWS ONBOARDING & 4-LAYER SECURITY ----------------- */}
              {provisioningDevice.currentOS === 'WINDOWS' && (() => {
                const psFlags = [
                  enableBitLockerFlag ? '-EnableBitLocker' : '',
                  createStandardUserFlag ? '-CreateStandardUser' : ''
                ].filter(Boolean).join(' ');
                const psBaseUrl = `${API_BASE}/downloads/windows/install.ps1?deviceId=${provisioningDevice.id}`;
                const psCommand = psFlags
                  ? `powershell -ExecutionPolicy Bypass -Command "$s=irm '${psBaseUrl}'; & ([scriptblock]::Create($s)) ${psFlags}"`
                  : `powershell -ExecutionPolicy Bypass -Command "irm '${psBaseUrl}' | iex"`;
                const tamperEvents = (laptopScorecard?.recentEvents || []).filter(
                  (e) => e.eventType === 'HARDWARE_TAMPER_DETECTED' || e.eventType === 'SSD_CHANGE_DETECTED'
                );
                return (
                <div className="space-y-3.5">
                  <div className="text-[#344054] leading-relaxed text-[11.5px]">
                    Deploy the hardened <strong>ido v3.1.0</strong> laptop agent with fileless registry self-healing, standard-user lockdown, BitLocker key escrow, Autopilot 4K hash capture, and WinRE reset blocking:
                  </div>

                  {/* Installer Command Box */}
                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-2">
                    <div className="flex items-center justify-between text-[#667085]">
                      <div className="flex items-center gap-1.5 font-medium text-[11px]">
                        <Terminal className="w-3.5 h-3.5 text-[#175CD3]" />
                        <span>PowerShell (Run as Administrator)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(psCommand);
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 3000);
                        }}
                        className="text-[#175CD3] font-medium text-[11px] flex items-center gap-1"
                      >
                        {copiedScript ? <Check className="w-3 h-3 text-[#059669]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedScript ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-[#344054] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={enableBitLockerFlag}
                        onChange={(e) => setEnableBitLockerFlag(e.target.checked)}
                        className="rounded border-[#D0D5DD]"
                      />
                      Auto-enable BitLocker &amp; escrow 48-digit recovery key
                    </label>
                    <label className="flex items-center gap-2 text-[11px] text-[#344054] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={createStandardUserFlag}
                        onChange={(e) => setCreateStandardUserFlag(e.target.checked)}
                        className="rounded border-[#D0D5DD]"
                      />
                      Create Standard Borrower account &amp; vault Local Admin password (blocks file deletion)
                    </label>
                    <pre className="p-3 bg-[#0C111D] rounded-lg text-emerald-400 font-mono text-[10.5px] overflow-x-auto select-all leading-relaxed border border-[#1D2939]">
{psCommand}
                    </pre>
                  </div>

                  {/* 4-Layer Anti-Bypass Hardware Scorecard */}
                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#101828] text-xs">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                        <span>4-Layer Anti-Bypass Readiness</span>
                      </div>
                      {loadingLaptopScorecard ? (
                        <span className="text-[10.5px] text-[#667085]">Checking...</span>
                      ) : laptopScorecard ? (
                        <span className={
                          laptopScorecard.readiness.level === 'FORTRESS' || laptopScorecard.readiness.level === 'HARDENED'
                            ? 'badge-ok'
                            : laptopScorecard.readiness.level === 'STANDARD'
                            ? 'badge-warn'
                            : 'badge-err'
                        }>
                          {laptopScorecard.readiness.level} · {laptopScorecard.readiness.score}/100
                        </span>
                      ) : null}
                    </div>

                    {laptopScorecard && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {laptopScorecard.readiness.checks.map((chk) => (
                          <div
                            key={chk.key}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-start gap-1.5 ${
                              chk.passed
                                ? 'bg-[#ECFDF3] border-[#ABEFC6] text-[#027A48]'
                                : 'bg-white border-[#EAECF0] text-[#475467]'
                            }`}
                          >
                            {chk.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#059669]" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#98A2B3]" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold leading-tight">{chk.label}</div>
                              <div className="text-[10px] opacity-85 leading-tight mt-0.5">{chk.detail}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {laptopScorecard?.ramCapacityGB && (
                      <div className="text-[10.5px] text-[#667085] pt-1 border-t border-[#EAECF0]">
                        Hardware baseline: {laptopScorecard.ramCapacityGB} GB RAM &bull; {laptopScorecard.storageSerials.length} drive serial(s) tracked
                      </div>
                    )}
                  </div>

                  {tamperEvents.length > 0 && (
                    <div className="p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[11px] text-[#B42318] space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Tamper Alert Detected</span>
                      </div>
                      <div className="font-mono text-[10.5px] break-words">
                        {Array.isArray(tamperEvents[0].details?.reasons)
                          ? tamperEvents[0].details.reasons.join(', ')
                          : tamperEvents[0].eventType}
                      </div>
                      <div className="text-[10px] opacity-85">
                        {new Date(tamperEvents[0].createdAt).toLocaleString()}
                      </div>
                    </div>
                  )}

                  {/* Autopilot CSV + Reveal Recovery Keys */}
                  {(canUpdateDevice || canReleaseDevice) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canUpdateDevice && (
                      <button
                        type="button"
                        onClick={handleExportAutopilotCsv}
                        disabled={!laptopScorecard?.hasAutopilotHash}
                        className="btn-secondary disabled:opacity-50"
                        title="Export Intune Windows Autopilot 4K Hardware Hash CSV"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export Autopilot CSV
                      </button>
                    )}
                    {canReleaseDevice && (
                      <button
                        type="button"
                        onClick={handleRevealSecrets}
                        disabled={
                          revealingSecrets ||
                          (!laptopScorecard?.hasBitlockerKey &&
                            !laptopScorecard?.hasBiosPassword &&
                            !laptopScorecard?.hasLocalAdminPassword)
                        }
                        className="btn-secondary disabled:opacity-50"
                      >
                        <Key className="w-3.5 h-3.5" />
                        {revealingSecrets ? 'Decrypting...' : 'Reveal Recovery Keys'}
                      </button>
                    )}
                  </div>
                  )}

                  {canReleaseDevice && revealedSecrets && (
                    <div className="p-3 rounded-xl bg-[#FFFAEB] border border-[#FEDF89] space-y-1.5 text-[11px] text-[#B54708]">
                      <div className="font-semibold">Escrowed Recovery Keys (Audited Access)</div>
                      <div className="font-mono break-all">
                        BitLocker: <strong>{revealedSecrets.bitlockerRecoveryKey || 'Not escrowed'}</strong>
                      </div>
                      <div className="font-mono break-all">
                        BIOS Supervisor: <strong>{revealedSecrets.biosSupervisorPassword || 'Not vaulted'}</strong>
                      </div>
                      <div className="font-mono break-all">
                        Local Admin:{' '}
                        <strong>
                          {revealedSecrets.localAdminUsername && revealedSecrets.localAdminPassword
                            ? `${revealedSecrets.localAdminUsername} / ${revealedSecrets.localAdminPassword}`
                            : 'Not escrowed'}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* BIOS Supervisor Password Vault */}
                  {canUpdateDevice && (
                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-2">
                    <div className="font-semibold text-[#101828] text-xs flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#344054]" />
                      <span>BIOS Supervisor Password Vault</span>
                    </div>
                    <p className="text-[10.5px] text-[#667085] leading-relaxed">
                      Before handover, set a UEFI Supervisor Password, disable USB / PXE Boot, keep Secure Boot ON, then store it encrypted here.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="password"
                        value={biosPasswordInput}
                        onChange={(e) => setBiosPasswordInput(e.target.value)}
                        placeholder={laptopScorecard?.hasBiosPassword ? 'Saved — blank to keep' : 'UEFI Supervisor Password'}
                        className="input-compact w-full font-mono"
                      />
                      <input
                        type="text"
                        value={biosNotesInput}
                        onChange={(e) => setBiosNotesInput(e.target.value)}
                        placeholder="Notes (e.g. Lenovo F1 setup)"
                        className="input-compact w-full"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-[#344054] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={biosUsbBlockedInput}
                          onChange={(e) => setBiosUsbBlockedInput(e.target.checked)}
                          className="rounded border-[#D0D5DD]"
                        />
                        USB / External Boot Disabled in BIOS
                      </label>
                      <button
                        type="button"
                        onClick={handleSaveBiosVault}
                        disabled={savingBiosVault}
                        className="btn-primary shrink-0"
                      >
                        {savingBiosVault ? 'Saving...' : 'Save Vault'}
                      </button>
                    </div>
                  </div>
                  )}

                  {/* Offline 12-Digit Unlock Voucher Generator */}
                  {canOfflineCode && (
                  <div className="p-3 bg-[#EFF8FF] border border-[#B2DDFF] rounded-xl space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#175CD3] text-xs">
                      <Key className="w-3.5 h-3.5" />
                      <span>Offline 12-Digit Unlock Voucher</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={offlineDuration}
                        onChange={e => setOfflineDuration(e.target.value as any)}
                        className="flex-1 bg-[#F9FAFB] border border-[#D0D5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#344054] focus:outline-none focus:border-[#059669]"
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
                        className="btn-primary"
                      >
                        {generatingOfflineCode ? 'Generating...' : 'Generate Code'}
                      </button>
                    </div>
                    {offlineVoucher && (
                      <div className="flex items-center justify-between gap-2 bg-[#F9FAFB] border border-[#B2DDFF] rounded-lg px-3 py-2">
                        <div>
                          <div className="font-mono text-sm font-bold tracking-widest text-[#175CD3] select-all">
                            {offlineVoucher.code}
                          </div>
                          <div className="text-[10px] text-[#667085]">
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
                          className="p-1.5 rounded-lg bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054]"
                          title="Copy unlock code"
                        >
                          {copiedOfflineCode ? <Check className="w-3.5 h-3.5 text-[#059669]" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                  </div>
                  )}

                  {/* Release Laptop Ownership */}
                  {canReleaseDevice && (
                  <div className="p-3 bg-[#FEF3F2] border border-[#FECDCA] rounded-xl flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#B42318] text-xs">Release Laptop Ownership</div>
                      <div className="text-[10.5px] text-[#667085]">Restores WinRE recovery, unlocks BitLocker keys for handover &amp; removes agent.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReleaseLaptopOwnership(provisioningDevice)}
                      disabled={releasingLaptop}
                      className="btn-danger shrink-0"
                    >
                      {releasingLaptop ? 'Releasing...' : 'Release Laptop'}
                    </button>
                  </div>
                  )}
                </div>
                );
              })()}

              {/* ----------------- LINUX ONBOARDING ----------------- */}
              {provisioningDevice.currentOS === 'LINUX' && (
                <div className="space-y-3.5">
                  <div className="text-[#344054] leading-relaxed text-[11.5px]">
                    Install the ido Linux Agent daemon with systemd and LUKS encryption lock support:
                  </div>

                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-2">
                    <div className="flex items-center justify-between text-[#667085]">
                      <div className="flex items-center gap-1.5 font-medium text-[11px]">
                        <Terminal className="w-3.5 h-3.5 text-[#175CD3]" />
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
                        className="text-[#175CD3] hover:text-[#175CD3] font-medium text-[11px] flex items-center gap-1"
                      >
                        {copiedScript ? <Check className="w-3 h-3 text-[#059669]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedScript ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-3 bg-[#0C111D] rounded-lg text-emerald-400 font-mono text-[11px] overflow-x-auto select-all leading-relaxed border border-[#1D2939]">
curl -fsSL {API_BASE}/downloads/linux/install.sh | sudo bash -s -- &quot;{provisioningDevice.id}&quot; &quot;{API_BASE}&quot;
                    </pre>
                  </div>

                  <div className="p-3 bg-[#F9FAFB] rounded-xl border border-[#EAECF0] space-y-1 text-[#344054]">
                    <div className="font-semibold text-[#344054] text-xs">Linux Instructions:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-[#667085] text-[11px] leading-relaxed">
                      <li>Open a bash shell on the target Linux machine.</li>
                      <li>Paste the curl command and run with sudo privileges.</li>
                      <li>The <code>hatlock-agent.service</code> will be registered and started under systemd.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Action Buttons - Pinned at bottom, always visible */}
            <div className="px-5 py-3 border-t border-[#EAECF0] bg-[#F9FAFB] shrink-0 flex items-center justify-between gap-2">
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
                      className="py-2 px-3 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-[#D0D5DD] shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-[#059669]" />
                      <span>{androidTab === 'camera' ? 'Open Portal' : 'Download QR'}</span>
                    </a>

                    <a
                      href={`${API_BASE}/downloads/android/HatLockEnterpriseAgent.apk`}
                      download="HatLockEnterpriseAgent.apk"
                      className="py-2 px-3 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-[#D0D5DD] shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-[#175CD3]" />
                      <span>Download APK</span>
                    </a>
                  </>
                )}

                {(provisioningDevice.currentOS === 'IOS' || provisioningDevice.currentOS === 'MACOS') && (
                  <a
                    href={`${API_BASE}/api/v1/mdm/apple/enroll.mobileconfig?deviceId=${provisioningDevice.id}`}
                    download
                    className="btn-secondary shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .mobileconfig</span>
                  </a>
                )}

                {provisioningDevice.currentOS === 'WINDOWS' && (
                  <a
                    href={`${API_BASE}/downloads/windows/install.ps1`}
                    download="install-agent.ps1"
                    className="py-2 px-3 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-[#D0D5DD] shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-[#175CD3]" />
                    <span>Download install-agent.ps1</span>
                  </a>
                )}

                {provisioningDevice.currentOS === 'LINUX' && (
                  <a
                    href={`${API_BASE}/downloads/linux/install.sh`}
                    download="install.sh"
                    className="py-2 px-3 rounded-xl bg-[#F2F4F7] hover:bg-[#EAECF0] text-[#344054] font-medium flex items-center justify-center gap-1.5 text-xs transition-colors border border-[#D0D5DD] shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-[#175CD3]" />
                    <span>Download install.sh</span>
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={() => setProvisioningDevice(null)}
                className="btn-secondary shrink-0"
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
